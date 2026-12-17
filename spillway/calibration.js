import { calibrationPoints, framingDots, phaseSpan, phaseStart, verificationPoints } from './state.js';

const twoPi = 2 * Math.PI;
const sqrtThree = Math.sqrt(3);
const channelWeights = [0.213, 0.715, 0.072];
const gammaValues = [1, 1.5, 2.2, 2.8];
const curves = gammaValues.map(gamma => Float32Array.from({ length: 256 }, (_, value) => (value / 255) ** gamma));

function luminance(data, at) {
  return (data[at] * 54 + data[at + 1] * 183 + data[at + 2] * 19) / 256;
}

function contrast(dark, lit, at) {
  let strongest = 0;
  for (let channel = 0; channel < 3; channel += 1) {
    const ambient = dark[at + channel];
    if (ambient < 240) strongest = Math.max(strongest, lit[at + channel] - ambient);
  }
  return Math.max(luminance(lit, at) - luminance(dark, at), strongest * 0.72);
}

function phase(frames, at, curve) {
  let x = 0, y = 0, weight = 0;
  for (let channel = 0; channel < 3; channel += 1) {
    const index = at + channel;
    const a = frames[0][index], b = frames[1][index], c = frames[2][index];
    const maximum = Math.max(a, b, c), minimum = Math.min(a, b, c);
    // A clipped channel or one with almost no contrast cannot tell us its phase.
    if (maximum >= 252 || curve[maximum] - curve[minimum] < 0.015) continue;
    const scale = channelWeights[channel];
    x += scale * (2 * curve[a] - curve[b] - curve[c]);
    y += scale * (curve[b] - curve[c]);
    weight += scale;
  }
  y *= sqrtThree;
  if (!weight || x * x + y * y < 0.0025 * weight * weight) return NaN;
  const angle = (Math.atan2(y, x) + twoPi) % twoPi;
  return (angle - phaseStart) / phaseSpan;
}

export function projectPoint(matrix, [x, y]) {
  const [a, d, g, b, e, h, c, f, i] = matrix;
  const denominator = g * x + h * y + i;
  return [(a * x + b * y + c) / denominator, (d * x + e * y + f) / denominator];
}

export function fitHomography(pairs) {
  const rows = Array.from({ length: 8 }, () => new Float64Array(9));
  for (const [[x, y], [u, v]] of pairs) {
    for (const equation of [[x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]]) {
      for (let j = 0; j < 8; j += 1) for (let k = 0; k < 9; k += 1) rows[j][k] += equation[j] * equation[k];
    }
  }
  for (let i = 0; i < 8; i += 1) {
    let pivot = i;
    for (let j = i + 1; j < 8; j += 1) if (Math.abs(rows[j][i]) > Math.abs(rows[pivot][i])) pivot = j;
    [rows[i], rows[pivot]] = [rows[pivot], rows[i]];
    const scale = rows[i][i];
    if (Math.abs(scale) < 1e-8) return null;
    for (let j = i; j < 9; j += 1) rows[i][j] /= scale;
    for (let j = 0; j < 8; j += 1) {
      if (j === i) continue;
      const scale = rows[j][i];
      for (let k = i; k < 9; k += 1) rows[j][k] -= rows[i][k] * scale;
    }
  }
  const [a, b, c, d, e, f, g, h] = rows.map(row => row[8]);
  return [a, d, g, b, e, h, c, f, 1];
}

function distance(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

function verifiedPlane(pairs, { tolerance = 0.025, minFraction = 0.55, minSpan = 0.34, local = false, anchors = [] } = {}) {
  let best = [], bestError = Infinity;
  let seed = 15823;
  for (let attempt = 0; attempt < (local ? 48 : 96); attempt += 1) {
    const sample = new Set();
    while (sample.size < 4) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      sample.add((seed >>> 8) % pairs.length);
    }
    const matrix = fitHomography([...sample].map(index => pairs[index]));
    if (!matrix) continue;
    const inliers = [];
    let error = 0;
    for (const pair of pairs) {
      const residual = distance(projectPoint(matrix, pair[0]), pair[1]);
      if (!Number.isFinite(residual) || residual > tolerance) continue;
      inliers.push(pair);
      error += residual;
    }
    if (!anchors.every(([point, target]) => distance(projectPoint(matrix, point), target) <= 0.022)) continue;
    if (inliers.length > best.length || (inliers.length === best.length && error < bestError)) {
      best = inliers;
      bestError = error;
    }
  }
  if (best.length < 6 || best.length < pairs.length * minFraction) return null;
  const positions = best.map(pair => pair[local ? 0 : 1]);
  if ([0, 1].some(axis => Math.max(...positions.map(point => point[axis])) - Math.min(...positions.map(point => point[axis])) < minSpan)) return null;
  const matrix = fitHomography([...best, ...anchors, ...anchors]);
  return matrix && anchors.every(([point, target]) => distance(projectPoint(matrix, point), target) <= 0.018) ? matrix : null;
}

function findLightSpots(dark, white, check) {
  const { width, height } = check;
  const mask = new Uint8Array(width * height);
  for (let index = 0; index < mask.length; index += 1) {
    const at = index * 4;
    const projected = contrast(dark.data, white.data, at);
    mask[index] = contrast(dark.data, check.data, at) > Math.max(16, 0.34 * projected) ? 1 : 0;
  }
  const queue = new Int32Array(mask.length);
  const spots = [];
  for (let start = 0; start < mask.length; start += 1) {
    if (!mask[start]) continue;
    mask[start] = 0;
    queue[0] = start;
    let count = 1, left = width, right = 0, top = height, bottom = 0;
    let sumX = 0, sumY = 0, sum = 0;
    for (let i = 0; i < count; i += 1) {
      const index = queue[i], x = index % width, y = Math.floor(index / width);
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
      const weight = contrast(dark.data, check.data, index * 4);
      sumX += (x + 0.5) * weight; sumY += (y + 0.5) * weight; sum += weight;
      for (const next of [x ? index - 1 : -1, x === width - 1 ? -1 : index + 1, index - width, index + width]) {
        if (!mask[next]) continue;
        mask[next] = 0;
        queue[count++] = next;
      }
    }
    const spotWidth = right - left + 1, spotHeight = bottom - top + 1;
    if (count < 7 || count > mask.length * 0.008 || left === 0 || top === 0 || right === width - 1 || bottom === height - 1 ||
      count < spotWidth * spotHeight * 0.32 || Math.min(spotWidth, spotHeight) / Math.max(spotWidth, spotHeight) < 0.26) continue;
    spots.push([sumX / sum / width, sumY / sum / height]);
  }
  return spots;
}

function matchSpots(spots, targets, curve, xFrames, yFrames, width, height) {
  const results = new Map();
  for (const camera of spots) {
    const at = (Math.floor(camera[1] * height) * width + Math.floor(camera[0] * width)) * 4;
    const raw = [phase(xFrames, at, curve), phase(yFrames, at, curve)];
    if (!raw.every(Number.isFinite)) continue;
    let target, error = 0.067;
    for (const point of targets) {
      const residual = distance(raw, point);
      if (residual < error) { error = residual; target = point; }
    }
    if (!target || (results.get(target)?.error ?? Infinity) < error) continue;
    results.set(target, { camera, raw, target, error });
  }
  return [...results.values()];
}

export function calibrateProjection(dark, white, phaseImages, check, framing) {
  const { width, height } = dark;
  const photos = [white, ...phaseImages, check, ...(framing ? [framing] : [])];
  if (phaseImages.length !== 6 || photos.some(frame => !frame || frame.width !== width || frame.height !== height)) return null;
  const frames = phaseImages.map(frame => frame.data);
  const xFrames = frames.slice(0, 3), yFrames = frames.slice(3);
  const groups = [{ spots: findLightSpots(dark, white, check), targets: verificationPoints }];
  if (framing) groups.push({ spots: findLightSpots(dark, white, framing), targets: [...calibrationPoints, ...framingDots] });
  const options = curves.flatMap(curve => {
    const sets = groups.map(({ spots, targets }) => matchSpots(spots, targets, curve, xFrames, yFrames, width, height));
    // Test the combined set first when it adds evidence. Either exposure can
    // still carry the calibration if glare or a moving obstruction spoils the other.
    const candidates = sets.every(set => set.length) && sets.length > 1 ? [sets.flat(), ...sets] : sets;
    return candidates.map(matches => ({ curve, matches, score: matches.reduce((sum, match) => sum + 1 - match.error * 10, 0) }));
  }).sort((a, b) => b.score - a.score);
  let winning, plane, correction;
  for (const option of options) {
    if (option.matches.length < 6) continue;
    plane = verifiedPlane(option.matches.map(({ camera, target }) => [camera, target]));
    correction = verifiedPlane(option.matches.map(({ raw, target }) => [raw, target]));
    if (plane && correction) { winning = option; break; }
  }
  if (!winning) return null;
  const curve = winning.curve;
  const matches = winning.matches.filter(({ raw, target }) => distance(projectPoint(correction, raw), target) <= 0.025);
  const points = new Float32Array(width * height * 2).fill(NaN);
  for (let index = 0; index < width * height; index += 1) {
    const at = index * 4;
    if (contrast(dark.data, white.data, at) < 9) continue;
    const raw = [phase(xFrames, at, curve), phase(yFrames, at, curve)];
    if (!raw.every(value => value >= -0.06 && value <= 1.06)) continue;
    const [u, v] = projectPoint(correction, raw);
    if (u >= -0.035 && u <= 1.035 && v >= -0.035 && v <= 1.035) {
      points[index * 2] = u;
      points[index * 2 + 1] = v;
    }
  }
  return { plane, points, width, height, verified: matches.length, spots: matches.map(({ camera, target }) => [camera, target]) };
}

function median(values) {
  return values.sort((a, b) => a - b)[Math.floor(values.length / 2)];
}

export function measurePoint(calibration, point, inside = point, radii = [3, 6, 10]) {
  const { width, height, points, plane } = calibration;
  const position = projectPoint(plane, point);
  const x = Math.round(inside[0] * width - 0.5), y = Math.round(inside[1] * height - 0.5);
  for (const radius of radii) {
    const du = [], dv = [];
    for (let row = Math.max(0, y - radius); row <= Math.min(height - 1, y + radius); row += 2) {
      for (let column = Math.max(0, x - radius); column <= Math.min(width - 1, x + radius); column += 2) {
        const at = 2 * (row * width + column);
        if (!Number.isFinite(points[at])) continue;
        const [u, v] = projectPoint(plane, [(column + 0.5) / width, (row + 0.5) / height]);
        du.push(points[at] - u);
        dv.push(points[at + 1] - v);
      }
    }
    if (du.length < 6) continue;
    const ux = median(du), vy = median(dv);
    const spread = Math.max(median(du.map(value => Math.abs(value - ux))), median(dv.map(value => Math.abs(value - vy))));
    if (spread < 0.018) return { point: [position[0] + ux, position[1] + vy], measured: true };
  }
  return { point: position, measured: false };
}

export function measureFlatSurface(calibration, cameraCorners) {
  const left = Math.min(...cameraCorners.map(point => point[0]));
  const top = Math.min(...cameraCorners.map(point => point[1]));
  const width = Math.max(...cameraCorners.map(point => point[0])) - left;
  const height = Math.max(...cameraCorners.map(point => point[1])) - top;
  const normalize = ([x, y]) => [(x - left) / width, (y - top) / height];
  const square = [[0, 0], [1, 0], [1, 1], [0, 1]];
  const corners = cameraCorners.map(normalize);
  const fromSquare = fitHomography(square.map((point, index) => [point, corners[index]]));
  const toSquare = fitHomography(corners.map((point, index) => [point, square[index]]));
  if (!fromSquare || !toSquare) return null;
  const radius = Math.max(2, Math.min(4, Math.floor(Math.min(width * calibration.width, height * calibration.height) * 0.09)));
  const samples = [];
  function addSample(x, y) {
    const local = projectPoint(fromSquare, [x, y]);
    const camera = [left + local[0] * width, top + local[1] * height];
    const { point, measured } = measurePoint(calibration, camera, camera, [radius]);
    if (measured) samples.push([local, point]);
  }
  const interior = [0.18, 0.34, 0.5, 0.66, 0.82];
  for (const x of interior) for (const y of interior) addSample(x, y);
  const anchors = (calibration.spots || []).map(([camera, target]) => [normalize(camera), target]).filter(([local]) =>
    projectPoint(toSquare, local).every(value => value > 0.11 && value < 0.89),
  );
  const model = samples.length >= 9 && verifiedPlane(samples, { tolerance: 0.009, minFraction: 0.72, minSpan: 0.37, local: true, anchors });
  const predicted = cameraCorners.map(point => projectPoint(calibration.plane, point));
  if (model) {
    const projected = corners.map(point => projectPoint(model, point));
    // An interior fit can extrapolate wildly if the available points are nearly collinear.
    const plausible = projected.every(([ax, ay], index) => {
      const next = (index + 1) % 4;
      const [bx, by] = projected[next], [cx, cy] = projected[(index + 2) % 4];
      const turn = (bx - ax) * (cy - by) - (by - ay) * (cx - bx);
      const ratio = distance(projected[index], projected[next]) / distance(predicted[index], predicted[next]);
      return turn > 0.00001 && ratio >= 0.48 && ratio <= 2.15;
    });
    if (plausible) return projected;
  }
  // Use a single offset if the measured light supports it. This also lets a
  // partially lit shape keep its measured position as its unlit edge is clipped.
  for (const value of interior) {
    addSample(value, 0.085); addSample(value, 0.915);
    addSample(0.085, value); addSample(0.915, value);
  }
  const baseline = ([x, y]) => projectPoint(calibration.plane, [left + x * width, top + y * height]);
  const offsets = samples.map(([local, target]) => {
    const [u, v] = baseline(local);
    return { local, delta: [target[0] - u, target[1] - v] };
  });
  if (offsets.length < 7) return null;
  const offset = [0, 1].map(axis => median(offsets.map(({ delta }) => delta[axis])));
  const inliers = offsets.filter(({ delta }) => distance(delta, offset) < 0.013);
  if (inliers.length < Math.max(7, offsets.length * 0.68)) return null;
  const shifted = point => baseline(point).map((value, axis) => value + offset[axis]);
  function beyondBeam(axis, value) {
    const point = [0.5, 0.5];
    point[axis] = value;
    return shifted(projectPoint(fromSquare, point)).some(coordinate => coordinate < -0.006 || coordinate > 1.006);
  }
  for (const axis of [0, 1]) {
    const positions = inliers.map(({ local }) => projectPoint(toSquare, local)[axis]);
    const min = Math.min(...positions), max = Math.max(...positions);
    if (max - min < 0.24 || (min > 0.29 && !beyondBeam(axis, 0.08)) || (max < 0.71 && !beyondBeam(axis, 0.92))) return null;
  }
  if (anchors.some(([local, target]) => distance(shifted(local), target) > 0.018)) return null;
  return corners.map(shifted);
}

// Camera exposure can change the brightness between frames without moving any edges.
export function cameraFrameChange(previous, current) {
  if (previous.width !== current.width || previous.height !== current.height) return null;
  const { width, height, data } = current;
  const step = Math.max(3, Math.floor(Math.min(width, height) / 27));
  const before = [], after = [];
  for (let row = 1; row < height; row += step) for (let column = 1; column < width; column += step) {
    const at = (row * width + column) * 4;
    before.push(luminance(previous.data, at));
    after.push(luminance(data, at));
  }
  if (!before.length) return null;
  const first = [...before].sort((a, b) => a - b);
  const second = [...after].sort((a, b) => a - b);
  const low = Math.floor(before.length * 0.15), high = Math.floor(before.length * 0.85);
  const range = first[high] - first[low];
  const gain = range > 10 ? Math.min(1.8, Math.max(0.55, (second[high] - second[low]) / range)) : 1;
  const middle = Math.floor(before.length / 2);
  const offset = second[middle] - first[middle] * gain;
  let raw = 0, normalized = 0, shifted = 0, different = 0;
  for (let index = 0; index < before.length; index += 1) {
    const difference = Math.abs(before[index] - after[index]);
    const residual = Math.abs(before[index] * gain + offset - after[index]);
    raw += difference;
    normalized += residual;
    if (difference > 15) different += 1;
    if (residual > 12) shifted += 1;
  }
  return {
    raw: raw / before.length, normalized: normalized / before.length,
    different: different / before.length, shifted: shifted / before.length,
  };
}

export async function restoreCameraAutofocus(track) {
  try {
    if (track?.getSettings?.().focusMode !== 'manual' || !track.getCapabilities?.().focusMode?.includes('continuous')) return false;
    const { focusMode, focusDistance, advanced = [], ...capture } = track.getConstraints?.() || {};
    const otherConstraints = advanced.map(({ focusMode, focusDistance, ...constraints }) => constraints)
      .filter(constraints => Object.keys(constraints).length);
    await track.applyConstraints({ ...capture, advanced: [...otherConstraints, { focusMode: 'continuous' }] });
    return track.getSettings().focusMode === 'continuous';
  } catch {
    return false;
  }
}

export const minimumMarkerDetail = 0.105;

export function markerFrameDetail(frame) {
  const { width, height, data } = frame;
  const stride = width * 4;
  let fine = 0, coarse = 0, edges = 0;
  for (let y = 4; y < height - 4; y += 3) for (let x = 4; x < width - 4; x += 3) {
    const at = y * stride + x * 4;
    const spread = Math.abs(luminance(data, at - 16) - luminance(data, at + 16)) +
      Math.abs(luminance(data, at - 4 * stride) - luminance(data, at + 4 * stride));
    if (spread < 24) continue;
    const center = luminance(data, at);
    fine += Math.abs(2 * center - luminance(data, at - 4) - luminance(data, at + 4)) +
      Math.abs(2 * center - luminance(data, at - stride) - luminance(data, at + stride));
    coarse += spread;
    edges += 1;
  }
  return edges >= 12 ? fine / coarse : null;
}

export function projectedHighlights(dark, white) {
  let illuminated = 0, hot = 0;
  for (let at = 0; at < white.data.length; at += 32) {
    if (contrast(dark.data, white.data, at) < 24) continue;
    illuminated += 1;
    if (Math.min(white.data[at], white.data[at + 1], white.data[at + 2]) >= 244) hot += 1;
  }
  return illuminated ? hot / illuminated : 0;
}

export function compareProjectedMarkers(dark, white, earlier, later) {
  if ([dark, white, earlier].some(frame => frame.width !== later.width || frame.height !== later.height)) return 'uncertain';
  const first = findLightSpots(dark, white, earlier), last = findLightSpots(dark, white, later);
  if (Math.min(first.length, last.length) < 6) return 'uncertain';

  const pixels = (a, b) => Math.hypot((a[0] - b[0]) * later.width, (a[1] - b[1]) * later.height);
  const nearest = (point, spots) => {
    let closest, separation = Math.min(later.width, later.height) * 0.12;
    for (const spot of spots) {
      const gap = pixels(point, spot);
      if (gap < separation) { closest = spot; separation = gap; }
    }
    return closest;
  };
  const shared = first.flatMap(point => {
    const match = nearest(point, last);
    return match && nearest(match, first) === point ? [[point, match]] : [];
  });
  if (shared.length < Math.max(6, Math.ceil(Math.min(first.length, last.length) * 0.6))) return 'uncertain';

  const imageSpan = Math.min(later.width, later.height);
  const stationaryTolerance = Math.max(1.6, imageSpan * 0.005);
  const stable = shared.filter(([a, b]) => pixels(a, b) <= stationaryTolerance);
  if (stable.length >= Math.max(6, Math.ceil(shared.length * 0.72))) return 'steady';

  const transform = verifiedPlane(shared, { tolerance: Math.max(0.004, 1.9 / imageSpan), minFraction: 0.8, minSpan: 0.26 });
  if (!transform) return 'uncertain';
  const inliers = shared.filter(([a, b]) => pixels(projectPoint(transform, a), b) <= stationaryTolerance * 1.7);
  if (inliers.length < Math.max(6, Math.ceil(shared.length * 0.8))) return 'uncertain';

  // Autofocus can change magnification. A small zoom around the camera center is ambiguous.
  const center = [0.5, 0.5];
  const peripheral = inliers.filter(([a]) => distance(a, center) > 0.16);
  if (peripheral.length >= 6) {
    const zoom = median(peripheral.map(([a, b]) => pixels(b, center) / pixels(a, center)));
    if (zoom >= 0.93 && zoom <= 1.07 && peripheral.filter(([a, b]) =>
      pixels(a.map((value, axis) => center[axis] + (value - center[axis]) * zoom), b) <= stationaryTolerance * 1.4,
    ).length >= Math.ceil(peripheral.length * 0.8)) return 'uncertain';
  }

  const motion = median(inliers.map(([a, b]) => pixels(a, b)));
  return motion > Math.max(3, imageSpan * 0.009) ? 'moved' : 'uncertain';
}

function imageLightAt(image, point) {
  const [x, y] = point;
  if (x < 0 || y < 0 || x >= 1 || y >= 1) return NaN;
  return luminance(image.data, (Math.floor(y * image.height) * image.width + Math.floor(x * image.width)) * 4);
}

function edgeSignal(image, point, normal) {
  return imageLightAt(image, point.map((value, axis) => value + normal[axis])) -
    imageLightAt(image, point.map((value, axis) => value - normal[axis]));
}

// Verify the camera is still looking at the same physical edges independently of projector position.
export function matchesWallReference(reference, current, cameraFrames) {
  const { dark, image } = reference;
  if (!dark || !image || !current.dark || !current.image ||
    Math.abs(image.width / image.height - current.image.width / current.image.height) > 0.035) return false;
  const axes = [image.width, image.height], span = Math.max(2.5, Math.min(...axes) * 0.006);
  return cameraFrames.every(corners => {
    let edges = 0, matchedEdges = 0;
    for (const [index, first] of corners.entries()) {
      const last = corners[(index + 1) % corners.length];
      const dx = (last[0] - first[0]) * axes[0], dy = (last[1] - first[1]) * axes[1];
      const length = Math.hypot(dx, dy);
      if (length < 8) continue;
      const normal = [dy / length * span / axes[0], -dx / length * span / axes[1]];
      let samples = 0, matched = 0;
      for (const fraction of [0.18, 0.29, 0.40, 0.50, 0.61, 0.72, 0.83]) {
        const point = first.map((value, axis) => value + (last[axis] - value) * fraction);
        const ambient = edgeSignal(dark, point, normal);
        const lit = edgeSignal(image, point, normal);
        const useAmbient = Math.abs(ambient) >= 9;
        const expected = useAmbient ? ambient : lit;
        if (!Number.isFinite(expected) || Math.abs(expected) < 11) continue;
        samples += 1;
        const observed = edgeSignal(useAmbient ? current.dark : current.image, point, normal);
        if (Number.isFinite(observed) && observed * Math.sign(expected) >= Math.max(5, Math.abs(expected) * 0.22)) matched += 1;
      }
      if (samples >= 3) {
        edges += 1;
        if (matched >= Math.ceil(samples * 0.7)) matchedEdges += 1;
      }
    }
    return edges >= 3 && matchedEdges >= Math.max(3, Math.ceil(edges * 0.75));
  });
}

export function matchAlignmentProbe(before, after, expected) {
  const spots = findLightSpots(before, after, after);
  if (spots.length < 6 || spots.length > 90) return null;
  const assigned = new Set();
  const observed = expected.map(point => {
    let best, error = 0.054;
    for (const spot of spots) {
      if (assigned.has(spot)) continue;
      const residual = distance(point, spot);
      if (residual < error) { best = spot; error = residual; }
    }
    if (best) assigned.add(best);
    return best || null;
  });
  const pairs = observed.flatMap((spot, index) => spot ? [[expected[index], spot]] : []);
  const transform = pairs.length >= 6 && verifiedPlane(pairs, { tolerance: 0.004, minFraction: 0.78, minSpan: 0.28 });
  if (!transform) return null;
  return observed.map((spot, index) => spot && distance(projectPoint(transform, expected[index]), spot) <= 0.004 ? spot : null);
}

export function alignmentDrift(baseline, current) {
  const pairs = current.flatMap((point, index) => point && baseline[index] ? [[baseline[index], point]] : []);
  if (pairs.length < 6) return null;
  const transform = verifiedPlane(pairs, { tolerance: 0.003, minFraction: 0.8, minSpan: 0.28 });
  if (!transform) return null;
  return median(pairs.map(([from]) => distance(from, projectPoint(transform, from))));
}
