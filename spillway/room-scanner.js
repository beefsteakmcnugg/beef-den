import { inverseProjection, invertProjection } from './renderer.js';
import { cameraToProjector, frameEffect, projectCameraCorners, scanRecordFrames, scanSurfaces } from './scanner.js';
import { calibrationPoints, maxMaskPoints, maxSurfaces, validCorners } from './state.js';
import { measureFlatSurface, measurePoint, projectPoint } from './calibration.js';

const unitSquare = [[0, 0], [1, 0], [1, 1], [0, 1]];
const circleOutline = segments => Array.from({ length: segments }, (_, index) => {
  const angle = index * 2 * Math.PI / segments;
  return [0.5 + 0.5 * Math.cos(angle), 0.5 + 0.5 * Math.sin(angle)];
});

const roundOutline = circleOutline(maxMaskPoints);
const smoothCircle = circleOutline(64);

export function projectorBoundary(matrix) {
  if (matrix.plane) {
    const inverse = invertProjection(matrix.plane);
    return inverse ? unitSquare.map(point => projectPoint(inverse, point)) : [];
  }
  const inverse = invertProjection(matrix);
  const [offsetX, offsetY] = calibrationPoints[0];
  return inverse ? unitSquare.map(([x, y]) => projectPoint(inverse, [
    (x - offsetX) / (calibrationPoints[1][0] - offsetX),
    (y - offsetY) / (calibrationPoints[3][1] - offsetY),
  ])) : [];
}

export function surfaceOutline(surface, corners = surface.cameraCorners || surface.corners, smooth = false) {
  if (surface.shape === 'square') return corners;
  const reverse = inverseProjection(corners);
  const forward = reverse && invertProjection(reverse);
  const path = surface.shape === 'disc' ? (smooth ? smoothCircle : roundOutline) : surface.mask;
  return forward && path ? path.map(point => projectPoint(forward, point)) : corners;
}

export function containsPoint(polygon, [x, y]) {
  let inside = false;
  for (const [index, [ax, ay]] of polygon.entries()) {
    const [bx, by] = polygon.at(index - 1);
    if ((ay > y) !== (by > y) && x < ax + (y - ay) * (bx - ax) / (by - ay)) inside = !inside;
  }
  return inside;
}

function area(points) {
  return Math.abs(points.reduce((sum, [x, y], index) => {
    const [bx, by] = points.at(index - 1);
    return sum + bx * y - by * x;
  }, 0)) / 2;
}

function bounds(points) {
  const xs = points.map(point => point[0]), ys = points.map(point => point[1]);
  const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys);
  return { left, right, top, bottom };
}

function boxCorners({ left, right, top, bottom }) {
  return [[left, top], [right, top], [right, bottom], [left, bottom]];
}

function toUV(points, { left, right, top, bottom }) {
  return points.map(([x, y]) => [Math.max(0, Math.min(1, (x - left) / (right - left))),
    Math.max(0, Math.min(1, (y - top) / (bottom - top)))]);
}

function simplify(points, maximum) {
  const outline = [...points];
  while (outline.length > maximum) {
    let remove = 0, least = Infinity;
    outline.forEach(([x, y], index) => {
      const [ax, ay] = outline.at(index - 1), [bx, by] = outline[(index + 1) % outline.length];
      const loss = Math.abs((x - ax) * (by - ay) - (y - ay) * (bx - ax));
      if (loss < least) { least = loss; remove = index; }
    });
    outline.splice(remove, 1);
  }
  return outline;
}

function clip(points) {
  for (const [axis, limit] of [[0, 0], [0, 1], [1, 0], [1, 1]]) {
    const inside = point => limit === 0 ? point[axis] >= 0 : point[axis] <= 1;
    points = points.flatMap((point, index, all) => {
      const previous = all.at(index - 1);
      if (inside(point) === inside(previous)) return inside(point) ? [point] : [];
      const t = (limit - previous[axis]) / (point[axis] - previous[axis]);
      const intersection = previous.map((value, direction) => direction === axis ? limit : value + t * (point[direction] - value));
      return inside(point) ? [intersection, point] : [intersection];
    });
  }
  return points;
}

export function fitToProjection(matrix, candidate) {
  const { shape, cameraCorners, label, mask, effect } = candidate;
  const cameraOutline = surfaceOutline(candidate);
  const center = cameraCorners.reduce(([x, y], point) => [x + point[0] / 4, y + point[1] / 4], [0, 0]);
  const dense = Boolean(matrix.points);
  const flat = dense && shape === 'square' && measureFlatSurface(matrix, cameraCorners);
  const measurements = dense && shape !== 'square' && cameraOutline.map(point => measurePoint(matrix, point, point.map(
    (value, axis) => value + (center[axis] - value) * 0.045,
  )));
  const observed = measurements ? measurements.filter(point => point.measured).length : 0;
  const reliable = !matrix.plane || Boolean(flat) || observed >= Math.ceil(cameraOutline.length * 0.75);
  const outline = flat || (measurements && reliable ? measurements.map(({ point }) => point) : cameraOutline.map(point => cameraToProjector(matrix, ...point)));
  if (outline.some(point => point.some(value => !Number.isFinite(value)))) return { coverage: 0, surface: null };
  const originalArea = area(outline);
  if (originalArea < 0.0005) return { coverage: 0, surface: null };
  const visible = clip(outline);
  const coverage = Math.min(1, area(visible) / originalArea);
  if (coverage < 0.07 || visible.length < 3) return { coverage, surface: null, reliable: false };
  const corners = dense && shape === 'square' ? (validCorners(outline) ? outline : null) : projectCameraCorners(matrix, cameraCorners);
  if (corners && coverage > 0.999 && (!dense || shape === 'square')) return { coverage, reliable, surface: { shape, corners, mask, label, effect } };
  const box = bounds(visible);
  const clippedCorners = boxCorners(box);
  if (!validCorners(clippedCorners)) return { coverage, surface: null };
  return { coverage, reliable, surface: { shape: 'polygon', corners: clippedCorners,
    mask: toUV(simplify(visible, maxMaskPoints), box), label, effect } };
}

function boxArea({ left, right, top, bottom }) { return (right - left) * (bottom - top); }

function overlap(first, second) {
  return Math.max(0, Math.min(first.right, second.right) - Math.max(first.left, second.left)) *
    Math.max(0, Math.min(first.bottom, second.bottom) - Math.max(first.top, second.top));
}

function semanticShapes(segmentation, prompt = false) {
  if (!segmentation) return [];
  const height = Math.max(1, Math.round(segmentation.height * 200 / Math.max(segmentation.width, segmentation.height)));
  const width = Math.max(1, Math.round(segmentation.width * 200 / Math.max(segmentation.width, segmentation.height)));
  const relevant = prompt ? new Map([['object', 'Shape']]) : new Map([['tv', 'TV'], ['sofa', 'Couch'], ['chair', 'Chair']]);
  const labels = new Map(segmentation.labels.flatMap((label, index) => relevant.has(label) ? [[index, relevant.get(label)]] : []));
  const pixels = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = Math.floor(y * segmentation.height / height) * segmentation.width + Math.floor(x * segmentation.width / width);
      if (labels.has(segmentation.pixels[i])) pixels[y * width + x] = segmentation.pixels[i];
    }
  }
  const queue = new Int32Array(pixels.length);
  const results = [];
  for (let start = 0; start < pixels.length; start += 1) {
    const key = pixels[start];
    if (!key) continue;
    pixels[start] = 0;
    queue[0] = start;
    let count = 1, left = width, right = 0, top = height, bottom = 0;
    for (let i = 0; i < count; i += 1) {
      const index = queue[i];
      const x = index % width, y = Math.floor(index / width);
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
      for (const next of [x ? index - 1 : -1, x < width - 1 ? index + 1 : -1, index - width, index + width]) {
        if (pixels[next] !== key) continue;
        pixels[next] = 0;
        queue[count++] = next;
      }
    }
    if (count < pixels.length * (prompt ? 0.0015 : 0.012) || count > pixels.length * 0.84 ||
        (right - left) / width < (prompt ? 0.025 : 0.085) || (bottom - top) / height < (prompt ? 0.025 : 0.085)) continue;
    const rows = Array.from({ length: right - left + 1 }, () => [height, -1]);
    for (let index = 0; index < count; index += 1) {
      const offset = queue[index], x = offset % width, y = Math.floor(offset / width);
      rows[x - left][0] = Math.min(rows[x - left][0], y);
      rows[x - left][1] = Math.max(rows[x - left][1], y);
    }
    const upper = rows.map(([y], x) => [(left + x) / width, y / height]);
    const lower = rows.map(([, y], x) => [(left + x + 1) / width, (y + 1) / height]).reverse();
    const outline = simplify([...upper, ...lower], maxMaskPoints);
    const box = { left: left / width, right: (right + 1) / width, top: top / height, bottom: (bottom + 1) / height };
    const cameraCorners = boxCorners(box);
    if (!validCorners(cameraCorners)) continue;
    results.push({ shape: 'polygon', label: labels.get(key), cameraCorners, mask: toUV(outline, box), quality: 0.56 });
  }
  return results;
}

function cropPhoto(frame, box, maxSide) {
  const x = Math.max(0, Math.floor(box.left * frame.width)), y = Math.max(0, Math.floor(box.top * frame.height));
  const width = Math.min(frame.width, Math.ceil(box.right * frame.width)) - x;
  const height = Math.min(frame.height, Math.ceil(box.bottom * frame.height)) - y;
  if (width < 32 || height < 32) return null;
  const scale = Math.min(1, maxSide / Math.max(width, height));
  const columns = Math.round(width * scale), rows = Math.round(height * scale);
  const data = new Uint8ClampedArray(columns * rows * 4);
  if (scale === 1) {
    for (let row = 0; row < height; row += 1) {
      const start = ((y + row) * frame.width + x) * 4;
      data.set(frame.data.subarray(start, start + width * 4), row * width * 4);
    }
  } else {
    for (let row = 0; row < rows; row += 1) for (let column = 0; column < columns; column += 1) {
      const at = ((y + Math.floor((row + 0.5) * height / rows)) * frame.width + x + Math.floor((column + 0.5) * width / columns)) * 4;
      const to = (row * columns + column) * 4;
      for (let channel = 0; channel < 4; channel += 1) data[to + channel] = frame.data[at + channel];
    }
  }
  return { frame: { width: columns, height: rows, data }, x: x / frame.width, y: y / frame.height, sx: width / frame.width, sy: height / frame.height };
}

function zoomedFrames(white, dark, matrix, box, point) {
  const crop = cropPhoto(white, box, 896), ambient = cropPhoto(dark, box, 896);
  if (!crop || !ambient) return [];
  const { x, y, sx, sy } = crop;
  const [a, d, g, b, e, h, c, f, i] = matrix.plane;
  const cropped = { plane: [a * sx, d * sx, g * sx, b * sy, e * sy, h * sy, a * x + b * y + c, d * x + e * y + f, g * x + h * y + i] };
  const focus = point?.map((value, axis) => (value - (axis ? y : x)) / (axis ? sy : sx));
  const results = scanRecordFrames(crop.frame, ambient.frame, cropped, point ? 1 : 0, { includeOutside: true, maxRatio: 4.2, focus, small: true });
  return results.map(candidate => ({ ...candidate, cameraCorners: candidate.cameraCorners.map(([u, v]) => [x + u * sx, y + v * sy]) }));
}

export function scanRoom(white, dark, matrix, segmentation, expected = 0, photos = null, framesOnly = false) {
  const acceptCorners = cameraCorners => fitToProjection(matrix, { shape: 'square', cameraCorners }).coverage > 0;
  const rectangles = scanRecordFrames(white, dark, matrix, expected, { includeOutside: true, maxRatio: framesOnly ? 2.6 : 4.2, acceptCorners });
  const canAdd = rectangles.length < (expected || maxSurfaces);
  if (matrix.plane && photos && canAdd && (photos.white.width > white.width || !rectangles.length ||
      (expected && rectangles.length < expected) || boxArea(bounds(projectorBoundary(matrix))) < 0.7)) {
    const beam = bounds(projectorBoundary(matrix));
    const box = { left: beam.left - 0.045, right: beam.right + 0.045, top: beam.top - 0.045, bottom: beam.bottom + 0.045 };
    for (const candidate of zoomedFrames(photos.white, photos.dark, matrix, box)) {
      const fit = bounds(candidate.cameraCorners);
      if (acceptCorners(candidate.cameraCorners) && !rectangles.some(other => overlap(fit, bounds(other.cameraCorners)) > 0.62 * boxArea(fit))) rectangles.push(candidate);
      if (rectangles.length >= (expected || maxSurfaces)) break;
    }
  }
  rectangles.forEach((candidate, index) => { candidate.label = framesOnly ? 'Frame' : 'Rectangle'; candidate.effect = frameEffect(index); });
  if (framesOnly) return rectangles.slice(0, expected || maxSurfaces);
  const rounds = scanSurfaces(white, matrix, true).filter(shape => shape.shape === 'disc' && !rectangles.some(rectangle =>
    overlap(bounds(rectangle.cameraCorners), bounds(shape.cameraCorners)) > 0.53 * boxArea(bounds(shape.cameraCorners)),
  )).map(candidate => ({ ...candidate, label: 'Round surface', quality: 0.68 }));
  const shapes = [...rectangles, ...rounds];
  for (const semantic of semanticShapes(segmentation)) {
    if (fitToProjection(matrix, semantic).coverage === 0) continue;
    const box = bounds(semantic.cameraCorners);
    const owner = shapes.find(candidate => {
      const other = bounds(candidate.cameraCorners);
      const shared = overlap(box, other);
      return shared > 0.6 * Math.min(boxArea(box), boxArea(other)) && shared > 0.46 * Math.max(boxArea(box), boxArea(other));
    });
    if (semantic.label === 'TV' && owner?.shape === 'square') owner.label = 'TV';
    else {
      for (let index = shapes.length - 1; index >= 0; index -= 1) {
        const other = bounds(shapes[index].cameraCorners);
        if (overlap(box, other) > boxArea(other) * 0.65 && boxArea(other) < boxArea(box) * 1.2) shapes.splice(index, 1);
      }
      shapes.push(semantic);
    }
  }
  return shapes.slice(0, maxSurfaces).sort((a, b) => bounds(a.cameraCorners).left - bounds(b.cameraCorners).left)
    .map((candidate, index) => ({ ...candidate, effect: frameEffect(index) }));
}

export function findShapeAt(white, dark, matrix, point, known = []) {
  const matches = known.filter(candidate => containsPoint(surfaceOutline(candidate), point));
  if (matches.length) return matches.sort((a, b) => area(surfaceOutline(a)) - area(surfaceOutline(b)))[0];
  if (matrix.plane) for (const radius of [0.12, 0.24, 0.42]) {
    const box = { left: point[0] - radius, right: point[0] + radius, top: point[1] - radius, bottom: point[1] + radius };
    const [candidate] = zoomedFrames(white, dark, matrix, box, point);
    if (candidate) return { ...candidate, label: 'Rectangle' };
  }
  const [rectangle] = scanRecordFrames(white, dark, matrix, 1, { includeOutside: true, maxRatio: 4.2, focus: point });
  return rectangle ? { ...rectangle, label: 'Rectangle' } : null;
}

export function shapeFromSelection(mask, point) {
  return semanticShapes(mask, true).filter(candidate => containsPoint(surfaceOutline(candidate), point))
    .sort((a, b) => area(surfaceOutline(a)) - area(surfaceOutline(b)))[0] || null;
}

export function realignLayout(reference, calibration, surfaces, paths) {
  if (reference.frames.length !== surfaces.length) return null;
  const aligned = [];
  for (const [index, frame] of reference.frames.entries()) {
    const fit = fitToProjection(calibration, frame);
    if (!fit.surface || !fit.reliable || fit.coverage < 0.995) return null;
    // Retain the user's look and per-shape settings. The camera establishes the new geometry.
    const { corners, shape, mask } = fit.surface;
    aligned.push({ ...surfaces[index], corners, shape, mask });
  }
  const transform = reference.plane && invertProjection(reference.plane);
  if (paths.length && !transform) return null;
  const movedPaths = paths.map(path => ({
    ...path, points: path.points.map(point => projectPoint(calibration.plane, projectPoint(transform, point))),
  }));
  if (movedPaths.some(path => path.points.some(point => point.some(value => !Number.isFinite(value) || value < 0 || value > 1)))) return null;
  return { surfaces: aligned, paths: movedPaths };
}
