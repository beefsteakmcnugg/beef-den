import { inverseProjection } from './renderer.js';
import { calibrationPoints, effects, maxSurfaces, validCorners } from './state.js';
import { projectPoint } from './calibration.js';

const luminance = (data, offset) => (data[offset] * 54 + data[offset + 1] * 183 + data[offset + 2] * 19) / 256;
const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

function findMarkers(dark, lit) {
  const { width, height, data } = lit;
  const groups = Array.from({ length: 4 }, () => []);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = 4 * (y * width + x);
      const r = Math.max(0, data[i] - dark.data[i]);
      const g = Math.max(0, data[i + 1] - dark.data[i + 1]);
      const b = Math.max(0, data[i + 2] - dark.data[i + 2]);
      const brightest = Math.max(r, g, b);
      if (brightest < 36) continue;
      if (Math.min(r, g) > Math.max(27, b * 1.52) && Math.min(r, g) > brightest * 0.61) groups[3].push([x, y]);
      else if (r > Math.max(g, b) * 1.42) groups[0].push([x, y]);
      else if (g > Math.max(r, b) * 1.42) groups[1].push([x, y]);
      else if (b > Math.max(r, g) * 1.42) groups[2].push([x, y]);
    }
  }
  return groups.map(points => {
    if (points.length < 12 || points.length > width * height * 0.065) return null;
    // Use the densest tile to reject scattered colored spill and display noise.
    const tile = Math.max(8, Math.round(Math.min(width, height) * 0.035));
    const counts = new Map();
    for (const [x, y] of points) {
      const key = Math.floor(x / tile) + ':' + Math.floor(y / tile);
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    const [key] = [...counts].reduce((best, entry) => entry[1] > best[1] ? entry : best);
    const [tileX, tileY] = key.split(':').map(Number);
    const cluster = points.filter(([x, y]) => Math.abs(Math.floor(x / tile) - tileX) <= 1 && Math.abs(Math.floor(y / tile) - tileY) <= 1);
    if (cluster.length < 12) return null;
    const [sumX, sumY] = cluster.reduce(([sx, sy], [x, y]) => [sx + x, sy + y], [0, 0]);
    return [sumX / cluster.length / width, sumY / cluster.length / height];
  });
}

export function cameraToProjector(matrix, x, y) {
  if (matrix.plane) return projectPoint(matrix.plane, [x, y]);
  const [a, d, g, b, e, h, c, f, i] = matrix;
  const scale = g * x + h * y + i;
  const u = (a * x + b * y + c) / scale;
  const v = (d * x + e * y + f) / scale;
  return [calibrationPoints[0][0] + u * (calibrationPoints[1][0] - calibrationPoints[0][0]),
    calibrationPoints[0][1] + v * (calibrationPoints[3][1] - calibrationPoints[0][1])];
}

export function projectCameraCorners(matrix, corners) {
  const projected = corners.map(([x, y]) => cameraToProjector(matrix, x, y));
  return validCorners(projected) ? projected : null;
}

function convexHull(points) {
  const sorted = points.toSorted((a, b) => a[0] - b[0] || a[1] - b[1]);
  function half(sequence) {
    const chain = [];
    for (const point of sequence) {
      while (chain.length > 1 && cross(chain.at(-2), chain.at(-1), point) <= 0) chain.pop();
      chain.push(point);
    }
    return chain.slice(0, -1);
  }
  return [...half(sorted), ...half(sorted.reverse())];
}

function area(points) {
  return Math.abs(points.reduce((sum, [x, y], i) => {
    const [nextX, nextY] = points[(i + 1) % points.length];
    return sum + x * nextY - y * nextX;
  }, 0)) / 2;
}

function enclosingBox(hull) {
  let best;
  for (let index = 0; index < hull.length; index += 1) {
    const [dx, dy] = hull[(index + 1) % hull.length].map((value, axis) => value - hull[index][axis]);
    const length = Math.hypot(dx, dy);
    const cosine = dx / length;
    const sine = dy / length;
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    for (const [x, y] of hull) {
      const u = x * cosine + y * sine;
      const v = -x * sine + y * cosine;
      left = Math.min(left, u); right = Math.max(right, u);
      top = Math.min(top, v); bottom = Math.max(bottom, v);
    }
    const width = right - left, height = bottom - top;
    if (!best || width * height < best.area) {
      const corners = [[left, top], [right, top], [right, bottom], [left, bottom]].map(([u, v]) => [
        u * cosine - v * sine, u * sine + v * cosine,
      ]);
      best = { width, height, area: width * height, corners };
    }
  }
  return best;
}

function reduceToQuad(hull) {
  const corners = [...hull];
  while (corners.length > 4) {
    let remove = 0;
    let smallest = Infinity;
    corners.forEach((point, index) => {
      const loss = cross(corners.at(index - 1), point, corners[(index + 1) % corners.length]);
      if (loss < smallest) {
        smallest = loss;
        remove = index;
      }
    });
    corners.splice(remove, 1);
  }
  return corners;
}

function orderCorners(corners) {
  const first = corners.reduce((best, point, index) => point[0] + point[1] < corners[best][0] + corners[best][1] ? index : best, 0);
  return [...corners.slice(first), ...corners.slice(0, first)];
}

function candidatesFromMask(gray, inside, width, height, cutoff, bright) {
  const length = gray.length;
  const mask = new Uint8Array(length);
  for (let i = 0; i < length; i += 1) mask[i] = inside[i] && (bright ? gray[i] > cutoff : gray[i] < cutoff) ? 1 : 0;
  const queue = new Int32Array(length);
  const candidates = [];
  for (let start = 0; start < length; start += 1) {
    if (!mask[start]) continue;
    queue[0] = start;
    mask[start] = 0;
    let count = 1;
    let left = width, right = 0, top = height, bottom = 0;
    const edges = [];
    let boundary = false;
    for (let read = 0; read < count; read += 1) {
      const offset = queue[read];
      const x = offset % width, y = Math.floor(offset / width);
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
      for (const next of [x > 0 ? offset - 1 : -1, x < width - 1 ? offset + 1 : -1,
        y > 0 ? offset - width : -1, y < height - 1 ? offset + width : -1]) {
        if (next === -1 || !inside[next]) boundary = true;
        else if (mask[next]) {
          queue[count++] = next;
          mask[next] = 0;
        }
      }
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1 ||
          (bright ? gray[offset - 1] <= cutoff || gray[offset + 1] <= cutoff ||
            gray[offset - width] <= cutoff || gray[offset + width] <= cutoff :
            gray[offset - 1] >= cutoff || gray[offset + 1] >= cutoff ||
            gray[offset - width] >= cutoff || gray[offset + width] >= cutoff)) edges.push([x, y]);
    }
    if (boundary || count < length * 0.0025 || count > length * 0.4 ||
        Math.min(right - left, bottom - top) < Math.min(width, height) * 0.065) continue;
    const hull = convexHull(edges);
    if (hull.length < 4) continue;
    const box = enclosingBox(hull);
    const enclosed = area(hull);
    const fill = enclosed / box.area;
    if (Math.min(box.width, box.height) / Math.max(box.width, box.height) < 0.36 || count / enclosed < 0.57) continue;
    const quad = reduceToQuad(hull);
    const shape = area(quad) / enclosed > 0.935 ? 'square' : 'disc';
    if (fill < 0.67 || (shape === 'disc' && fill > 0.895)) continue;
    const polygon = shape === 'square' ? quad : box.corners;
    const center = [(left + right) / 2, (top + bottom) / 2];
    const corners = orderCorners(polygon.map(point => point.map((value, axis) => center[axis] + (value - center[axis]) * 0.96)));
    candidates.push({ center, corners, shape, score: enclosed * (count / enclosed) * (shape === 'square' ? 1.1 : 1) });
  }
  return candidates;
}

function median(histogram, total) {
  let count = 0;
  return histogram.findIndex(bin => (count += bin) >= total / 2);
}

export function calibrateCamera(dark, markers) {
  const positions = findMarkers(dark, markers);
  if (positions.some(point => !point) || !validCorners(positions) || area(positions) < 0.075) return null;
  return inverseProjection(positions);
}

export function showsFullProjection(matrix) {
  const corners = [[0, 0], [1, 0], [1, 1], [0, 1]];
  const visible = corners.map(([x, y]) => cameraToProjector(matrix, x, y));
  return corners.every(target => visible.every((point, index) =>
    cross(point, visible[(index + 1) % 4], target) >= -0.015,
  ));
}

function edgeField(gray, inside, width, height) {
  const horizontal = new Int16Array(gray.length);
  const vertical = new Int16Array(gray.length);
  const strength = new Float32Array(gray.length);
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const i = y * width + x;
      if (!inside[i] || !inside[i - width - 1] || !inside[i + width + 1] || !inside[i - width + 1] || !inside[i + width - 1]) continue;
      const dx = gray[i - width + 1] - gray[i - width - 1] + 2 * (gray[i + 1] - gray[i - 1]) + gray[i + width + 1] - gray[i + width - 1];
      const dy = gray[i + width - 1] - gray[i - width - 1] + 2 * (gray[i + width] - gray[i - width]) + gray[i + width + 1] - gray[i - width + 1];
      horizontal[i] = dx;
      vertical[i] = dy;
      strength[i] = Math.hypot(dx, dy);
    }
  }
  return { horizontal, vertical, strength, width, height };
}

function outlineMask(edges, inside, threshold = 56) {
  const { horizontal, vertical, strength, width, height } = edges;
  const mask = new Uint8Array(strength.length);
  for (let y = 2; y < height - 2; y += 1) {
    for (let x = 2; x < width - 2; x += 1) {
      const i = y * width + x;
      if (strength[i] < threshold) continue;
      const ax = Math.abs(horizontal[i]), ay = Math.abs(vertical[i]);
      const step = 2.4 * ay < ax ? 1 : 2.4 * ax < ay ? width : width + Math.sign(horizontal[i] * vertical[i]);
      if (strength[i] < strength[i - step] || strength[i] < strength[i + step]) continue;
      // A one-pixel bridge joins the sides of thin or slightly broken frame borders.
      for (const neighbor of [i, i - 1, i + 1, i - width, i + width]) mask[neighbor] = inside[neighbor];
    }
  }
  return mask;
}

function frameHulls(mask, inside, width, height, maxRatio, small) {
  const hulls = [];
  const queue = new Int32Array(mask.length);
  const minimumSide = Math.max(small ? 16 : 20, Math.min(width, height) * (small ? 0.028 : 0.065));
  for (let start = 0; start < mask.length; start += 1) {
    if (!mask[start]) continue;
    queue[0] = start;
    mask[start] = 0;
    let count = 1, left = width, right = 0, top = height, bottom = 0;
    let clipped = false;
    for (let read = 0; read < count; read += 1) {
      const index = queue[read];
      const x = index % width, y = Math.floor(index / width);
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
      if (x === 0 || x === width - 1 || y === 0 || y === height - 1) { clipped = true; continue; }
      if (!inside[index - 1] || !inside[index + 1] || !inside[index - width] || !inside[index + width]) clipped = true;
      for (const neighbor of [index - 1, index + 1, index - width - 1, index - width, index - width + 1,
        index + width - 1, index + width, index + width + 1]) {
        if (!mask[neighbor]) continue;
        queue[count++] = neighbor;
        mask[neighbor] = 0;
      }
    }
    if (clipped || count < minimumSide * 2 || Math.min(right - left, bottom - top) < minimumSide ||
        Math.max(right - left, bottom - top) > Math.min(right - left, bottom - top) * maxRatio) continue;
    const rows = Array.from({ length: bottom - top + 1 }, () => [width, -1]);
    for (let index = 0; index < count; index += 1) {
      const offset = queue[index];
      const x = offset % width;
      const row = rows[Math.floor(offset / width) - top];
      row[0] = Math.min(row[0], x);
      row[1] = Math.max(row[1], x);
    }
    const hull = convexHull(rows.flatMap(([first, last], y) => last < 0 ? [] : [[first, y + top], [last, y + top]]));
    if (hull.length >= 4) hulls.push(hull);
  }
  return hulls;
}

function straightSide(edges, start, end, faint) {
  const dx = end[0] - start[0], dy = end[1] - start[1];
  const length = Math.hypot(dx, dy);
  const nx = -dy / length, ny = dx / length;
  const radius = Math.max(3, Math.min(8, Math.round(length * 0.055)));
  const samples = Math.min(52, Math.max(18, Math.round(length / 2)));
  const responses = Array.from({ length: samples }, (_, step) => {
    const t = (step + 0.5) / samples;
    const px = start[0] + t * dx, py = start[1] + t * dy;
    const strength = new Float32Array(radius * 2 + 1);
    for (let offset = -radius; offset <= radius; offset += 1) {
      const x = Math.round(px + nx * offset), y = Math.round(py + ny * offset);
      if (x < 1 || y < 1 || x >= edges.width - 1 || y >= edges.height - 1) continue;
      const index = y * edges.width + x;
      const aligned = Math.abs(edges.horizontal[index] * nx + edges.vertical[index] * ny);
      if (aligned >= (faint ? 22 : 45) && aligned >= 0.82 * edges.strength[index]) {
        strength[offset + radius] = Math.min(1, aligned / (faint ? 56 : 160));
      }
    }
    return strength;
  });
  // Fit one line across the side. Picking a separate edge at each sample can
  // jump between the inner and outer rim, particularly where glass reflects light.
  let best = -Infinity, first = 0, last = 0;
  const slopeLimit = Math.min(radius * 1.5, length * 0.12);
  for (let a = -radius; a <= radius; a += 1) {
    for (let b = -radius; b <= radius; b += 1) {
      if (Math.abs(a - b) > slopeLimit) continue;
      let score = -0.037 * (a + b) / radius * samples;
      for (let step = 0; step < samples; step += 1) {
        const position = a + (b - a) * (step + 0.5) / samples;
        const offset = Math.round(position) + radius;
        const response = responses[step];
        const hit = Math.max(response[offset], (response[offset - 1] || 0) * 0.74, (response[offset + 1] || 0) * 0.74);
        if (hit) score += 0.65 + 0.35 * hit;
      }
      if (score > best) { best = score; first = a; last = b; }
    }
  }
  let sumT = 0, sumD = 0, sumTD = 0, sumTT = 0, count = 0;
  const thirds = [0, 0, 0];
  for (let step = 0; step < samples; step += 1) {
    const t = (step + 0.5) / samples;
    const position = first + (last - first) * t;
    const offset = Math.round(position) + radius;
    const response = responses[step];
    let matched = offset;
    for (const neighbor of [offset - 1, offset + 1]) {
      if ((response[neighbor] || 0) * 0.74 > response[matched]) matched = neighbor;
    }
    if (!response[matched]) continue;
    const distance = matched - radius;
    sumT += t; sumD += distance; sumTD += t * distance; sumTT += t * t;
    count += 1;
    thirds[Math.floor(t * 3)] += 1;
  }
  const coverage = count / samples;
  if (coverage < (faint ? 0.76 : 0.58) || thirds.some(value => value < samples * (faint ? 0.17 : 0.1))) return null;
  const slope = (count * sumTD - sumT * sumD) / Math.max(1e-8, count * sumTT - sumT * sumT);
  const intercept = (sumD - slope * sumT) / count;
  if (Math.abs(slope) > slopeLimit + 1) return null;
  return { coverage, start: [start[0] + nx * intercept, start[1] + ny * intercept],
    vector: [dx + nx * slope, dy + ny * slope] };
}

function intersectSides(first, second) {
  const [ax, ay] = first.vector, [bx, by] = second.vector;
  const [x, y] = first.start;
  const dx = second.start[0] - x, dy = second.start[1] - y;
  const divisor = ax * by - ay * bx;
  if (Math.abs(divisor) < 0.001) return null;
  const t = (dx * by - dy * bx) / divisor;
  return [x + t * ax, y + t * ay];
}

function squareGeometry(points, maxRatio) {
  const sides = points.map(([x, y], index) => {
    const next = points[(index + 1) % 4];
    return [next[0] - x, next[1] - y];
  });
  const lengths = sides.map(side => Math.hypot(...side));
  const minLength = Math.min(...lengths);
  if (minLength < 15 || minLength / Math.max(...lengths) < 1 / maxRatio) return false;
  return points.every((point, index) => {
    const [ax, ay] = sides[index], [bx, by] = sides[(index + 1) % 4];
    return cross(point, points[(index + 1) % 4], points[(index + 2) % 4]) > 0 &&
      Math.abs(ax * bx + ay * by) / (lengths[index] * lengths[(index + 1) % 4]) < 0.75;
  });
}

function fitFrame(hull, edges, matrix, maxRatio, includeOutside, focused, small, faint) {
  const initial = reduceToQuad(hull);
  if (area(initial) / area(hull) < 0.885 || !squareGeometry(initial, maxRatio)) return null;
  const sides = initial.map((point, index) => straightSide(edges, point, initial[(index + 1) % 4], faint));
  if (sides.some(side => !side)) return null;
  const fitted = sides.map((side, index) => intersectSides(sides.at(index - 1), side));
  if (fitted.some(point => !point) || !squareGeometry(fitted, maxRatio)) return null;
  const size = area(fitted);
  const fraction = size / (edges.width * edges.height);
  if (fraction < (small ? 0.0011 : 0.004) || fraction > (focused ? 0.85 : 0.59)) return null;
  const cameraCorners = orderCorners(fitted).map(([x, y]) => [x / edges.width, y / edges.height]);
  const corners = projectCameraCorners(matrix, cameraCorners);
  if (!validCorners(cameraCorners) || (!corners && !includeOutside)) return null;
  if (!corners && !focused && !cameraCorners.some(point => cameraToProjector(matrix, ...point).every(value => value >= -0.32 && value <= 1.32))) return null;
  const center = fitted.reduce(([x, y], point) => [x + point[0] / 4, y + point[1] / 4], [0, 0]);
  const quality = sides.reduce((sum, side) => sum + side.coverage, 0) / 4;
  return { cameraCorners, corners, center, size, quality, score: size ** 0.75 * (0.85 + quality * 0.15) };
}

export function scanRecordFrames(white, dark, matrix, expected, { includeOutside = false, maxRatio = 2.6, focus = null, small = false, acceptCorners } = {}) {
  const { width, height } = white;
  const inside = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const [u, v] = cameraToProjector(matrix, x / width, y / height);
      if (u > 0.017 && u < 0.983 && v > 0.017 && v < 0.983) inside[y * width + x] = 1;
    }
  }
  const candidates = [];
  const faintRegions = [];
  const regions = [{ frame: white, region: inside }];
  if (includeOutside) {
    const wide = new Uint8Array(inside.length);
    for (let y = 1; y < height - 1; y += 1) {
      for (let x = 1; x < width - 1; x += 1) {
        wide[y * width + x] = 1;
      }
    }
    regions.push({ frame: dark, region: wide });
  } else regions.push({ frame: dark, region: inside });
  function findFrames(mask, edges, region, found, faint = false) {
    for (const hull of frameHulls(mask, region, width, height, maxRatio + 0.3, small)) {
      const match = fitFrame(hull, edges, matrix, maxRatio, includeOutside, Boolean(focus), small, faint);
      if (match && (!focus || match.cameraCorners.every((point, index) => cross(point, match.cameraCorners[(index + 1) % 4], focus) >= 0))) found.push(match);
    }
  }
  for (const { frame, region } of regions) {
    const gray = new Uint8Array(inside.length);
    const histogram = new Uint32Array(256);
    let count = 0;
    for (let index = 0; index < gray.length; index += 1) {
      if (!region[index]) continue;
      const value = Math.round(luminance(frame.data, index * 4));
      gray[index] = value;
      histogram[value] += 1;
      count += 1;
    }
    if (!count) continue;
    faintRegions.push({ gray, region });
    const edges = edgeField(gray, region, width, height);
    const background = median(histogram, count);
    const masks = [outlineMask(edges, region)];
    for (const delta of [-34, -17, 17, 34]) {
      masks.push(region.map((value, index) => value && (delta < 0 ? gray[index] < background + delta : gray[index] > background + delta) ? 1 : 0));
    }
    for (const mask of masks) findFrames(mask, edges, region, candidates);
  }
  const selected = [];
  const limit = expected || maxSurfaces;
  function selectFrames(found) {
    for (const candidate of found.sort((a, b) => b.score - a.score)) {
      if (selected.some(frame => Math.hypot(frame.center[0] - candidate.center[0], frame.center[1] - candidate.center[1]) <
        0.5 * Math.sqrt(Math.max(frame.size, candidate.size)))) continue;
      if (acceptCorners && !acceptCorners(candidate.cameraCorners)) continue;
      selected.push(candidate);
      if (selected.length >= limit) break;
    }
  }
  selectFrames(candidates);
  if (selected.length < limit) {
    const faint = [];
    for (const { gray, region } of faintRegions) {
      // Smooth single-pixel sensor noise before looking for continuous faint sides.
      const smoothed = gray.slice();
      for (let y = 1; y < height - 1; y += 1) for (let x = 1; x < width - 1; x += 1) {
        const index = y * width + x;
        const sides = gray[index - 1] + gray[index + 1] + gray[index - width] + gray[index + width];
        const corners = gray[index - width - 1] + gray[index - width + 1] + gray[index + width - 1] + gray[index + width + 1];
        smoothed[index] = (gray[index] * 4 + 2 * sides + corners) / 16;
      }
      const edges = edgeField(smoothed, region, width, height);
      findFrames(outlineMask(edges, region, 34), edges, region, faint, true);
    }
    selectFrames(faint);
  }
  return selected.sort((a, b) => a.center[0] - b.center[0]).map(({ cameraCorners, corners, quality }, index) => ({
    shape: 'square', cameraCorners, corners, quality, effect: frameEffect(index),
  }));
}

export function frameEffect(index) {
  return [0, 1, 6, 4, 3, 7, 2, 5][index % effects.length];
}

export function scanSurfaces(white, matrix, includeCamera = false) {
  const { width, height, data } = white;
  const gray = new Uint8Array(width * height);
  const inside = new Uint8Array(gray.length);
  const histogram = new Uint32Array(256);
  let count = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = y * width + x;
      const [u, v] = cameraToProjector(matrix, x / width, y / height);
      if (u < 0.015 || u > 0.985 || v < 0.015 || v > 0.985) continue;
      gray[i] = luminance(data, i * 4);
      inside[i] = 1;
      histogram[gray[i]] += 1;
      count += 1;
    }
  }
  const background = median(histogram, count);
  const candidates = [23, 43].flatMap(delta => [
    ...candidatesFromMask(gray, inside, width, height, background - delta, false),
    ...candidatesFromMask(gray, inside, width, height, background + delta, true),
  ]).sort((a, b) => b.score - a.score);
  const selected = [];
  for (const candidate of candidates) {
    if (selected.some(({ center, score }) => Math.hypot(center[0] - candidate.center[0], center[1] - candidate.center[1]) < Math.sqrt(score) * 0.48)) continue;
    const cameraCorners = candidate.corners.map(([x, y]) => [x / width, y / height]);
    const corners = cameraCorners.map(point => cameraToProjector(matrix, ...point));
    if (!validCorners(corners)) continue;
    selected.push({ ...candidate, corners, cameraCorners });
    if (selected.length === maxSurfaces) break;
  }
  return selected.sort((a, b) => a.center[0] - b.center[0]).map(({ shape, corners, cameraCorners }, index) => ({
    shape, corners, effect: frameEffect(index), ...(includeCamera ? { cameraCorners } : {}),
  }));
}
