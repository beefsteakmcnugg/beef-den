import { fitHomography, projectPoint } from './calibration.js';
import { calibrationPoints, validCorners } from './state.js';

// Entries from the ARUCO_MIP_36h12 dictionary, in projection order.
const markerCodes = [
  [0, 0xd2b63a09d], [17, 0x4c1669406], [41, 0xb3c02b646],
  [62, 0x192d25e5f], [93, 0x459752cf2], [118, 0x7850e7749],
  [145, 0x8d3409e0d], [172, 0xb2e9cb729], [208, 0x64265f7d],
];

function markerLayout(columns, rows, size) {
  return new Map(markerCodes.map(([id, code], index) => [id, {
    id, bits: code.toString(2).padStart(36, '0'), size,
    center: [columns[index % 3], rows[Math.floor(index / 3)]],
  }]));
}

const standardMarkers = markerLayout([0.145, 0.5, 0.855], [0.145, 0.5, 0.855], 0.17);
const shiftedMarkers = markerLayout([0.20, 0.51, 0.82], [0.22, 0.43, 0.78], 0.23);
export const wallMarkerGains = [0.56, 0.36, 0.24, 0.16, 0.08, 0.04];
export const guidedWallPoints = [...calibrationPoints, [0.5, 0.5]];

function gray(level, gain) {
  const channel = Math.round(level * gain).toString(16).padStart(2, '0');
  return '#' + channel.repeat(3);
}

function markerCorners(marker, aspect) {
  const [x, y] = marker.center;
  const halfWidth = marker.size / (2 * aspect), halfHeight = marker.size / 2;
  return [[x - halfWidth, y - halfHeight], [x + halfWidth, y - halfHeight],
    [x + halfWidth, y + halfHeight], [x - halfWidth, y + halfHeight]];
}

export function drawWallMarkers(context, width, height, gain = 1, { inverse = false, shifted = false } = {}) {
  const light = gray(237, gain);
  const bright = inverse ? '#000' : light;
  const dark = inverse ? light : '#000';
  context.fillStyle = gray(80, gain);
  context.fillRect(0, 0, width, height);
  for (const marker of (shifted ? shiftedMarkers : standardMarkers).values()) {
    const size = marker.size * height, cell = size / 8;
    const [left, top] = markerCorners(marker, width / height)[0];
    const x = left * width, y = top * height;
    context.fillStyle = bright;
    context.fillRect(x - cell, y - cell, size + cell * 2, size + cell * 2);
    context.fillStyle = dark;
    context.fillRect(x, y, size, size);
    context.fillStyle = bright;
    for (let row = 0; row < 6; row += 1) {
      for (let col = 0; col < 6; col += 1) {
        if (marker.bits[row * 6 + col] === '1') context.fillRect(x + (col + 1) * cell, y + (row + 1) * cell, cell, cell);
      }
    }
  }
}

export function drawWallGuides(context, width, height, gain) {
  const radius = height * 0.042;
  context.fillStyle = '#000';
  context.fillRect(0, 0, width, height);
  context.lineWidth = height * 0.007;
  context.strokeStyle = gray(245, gain);
  context.fillStyle = gray(245, gain);
  context.font = 'bold ' + Math.round(height * 0.047) + 'px system-ui';
  context.textAlign = 'left';
  context.textBaseline = 'middle';
  guidedWallPoints.forEach(([u, v], index) => {
    const x = u * width, y = v * height;
    context.beginPath();
    context.arc(x, y, radius, 0, 2 * Math.PI);
    context.moveTo(x - radius * 0.52, y);
    context.lineTo(x + radius * 0.52, y);
    context.moveTo(x, y - radius * 0.52);
    context.lineTo(x, y + radius * 0.52);
    context.stroke();
    context.fillText(String(index + 1), x + radius * 1.3, y);
  });
}

export function calibrateGuidedWall(points, image) {
  if (points.length !== guidedWallPoints.length || !validCorners(points.slice(0, 4))) return null;
  const positions = points.slice(0, 4);
  const bounds = [0, 1].map(axis => {
    const values = positions.map(point => point[axis]);
    return Math.max(...values) - Math.min(...values);
  });
  if (bounds.some(span => span < 0.2)) return null;
  const pairs = points.map((point, index) => [point, guidedWallPoints[index]]);
  const outline = fitHomography(pairs.slice(0, 4));
  if (!outline || errorAt(outline, pairs[4]) > 0.038) return null;
  const plane = fitHomography(pairs);
  if (!plane || pairs.some(pair => errorAt(plane, pair) > 0.026)) return null;
  return { plane, planar: true, width: image.width, height: image.height, verified: 5, spots: pairs };
}

let detectorPromise;
export function loadWallMarkerDetector() {
  if (detectorPromise) return detectorPromise;
  async function load() {
    for (const url of ['vision/wall-marker-cv.js', 'vision/wall-marker-detector.js']) {
      await new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = url;
        script.onload = resolve;
        script.onerror = () => { script.remove(); reject(new Error('The wall marker reader couldn’t load. Refresh Spillway and try again.')); };
        document.head.append(script);
      });
    }
    return new globalThis.AR.Detector({ dictionaryName: 'ARUCO_MIP_36h12', maxHammingDistance: 3 });
  }
  detectorPromise = load().catch(error => {
    detectorPromise = undefined;
    throw error;
  });
  return detectorPromise;
}

function errorAt(matrix, [camera, target]) {
  const measured = projectPoint(matrix, camera);
  const error = Math.hypot(measured[0] - target[0], measured[1] - target[1]);
  return Number.isFinite(error) ? error : Infinity;
}

function coversWall(groups) {
  const points = groups.map(group => group.marker.center);
  for (let a = 0; a < points.length; a += 1) for (let b = a + 1; b < points.length; b += 1) {
    const [x, y] = points[a];
    const dx = points[b][0] - x, dy = points[b][1] - y;
    for (let c = b + 1; c < points.length; c += 1) {
      const area = Math.abs(dx * (points[c][1] - y) - dy * (points[c][0] - x));
      if (area >= 0.09) return true;
    }
  }
  return false;
}

export function readWallMarkers(detector, image, aspect, shifted = false) {
  const knownMarkers = shifted ? shiftedMarkers : standardMarkers;
  const candidates = detector.detect(image).filter(({ id, corners, hammingDistance }) =>
    knownMarkers.has(id) && hammingDistance <= 2 && corners.every(({ x, y }, index) => {
      const after = corners[(index + 1) % 4];
      return Number.isFinite(x) && Number.isFinite(y) && Math.hypot(after.x - x, after.y - y) >= 15;
    }));
  const groups = candidates.filter(({ id }) => candidates.filter(candidate => candidate.id === id).length === 1)
    .map(({ id, corners }) => {
      const marker = knownMarkers.get(id);
      const projector = markerCorners(marker, aspect);
      return { marker, pairs: corners.map(({ x, y }, index) => [[x / image.width, y / image.height], projector[index]]) };
    });
  let best = [], lowestError = Infinity;
  for (let a = 0; a < groups.length; a += 1) for (let b = a + 1; b < groups.length; b += 1) {
    const plane = fitHomography([...groups[a].pairs, ...groups[b].pairs]);
    if (!plane) continue;
    const inliers = groups.filter(group => group.pairs.every(pair => errorAt(plane, pair) <= 0.018));
    if (inliers.length < 4 || !coversWall(inliers)) continue;
    const error = inliers.flatMap(group => group.pairs).reduce((sum, pair) => sum + errorAt(plane, pair), 0);
    if (inliers.length > best.length || (inliers.length === best.length && error < lowestError)) {
      best = inliers;
      lowestError = error;
    }
  }
  const pairs = best.flatMap(group => group.pairs);
  const plane = pairs.length ? fitHomography(pairs) : null;
  if (!plane || pairs.some(pair => errorAt(plane, pair) > 0.016)) return { count: groups.length, calibration: null };
  return { count: groups.length, calibration: { plane, planar: true, width: image.width, height: image.height,
    verified: best.length, spots: pairs }, positions: new Map(best.map(({ marker, pairs }) => [marker.id, pairs.map(pair => pair[0])])) };
}

export function agreedWallMarkers(first, second) {
  if (!first?.calibration || !second.calibration) return false;
  const { width, height } = second.calibration;
  if (first.calibration.width !== width || first.calibration.height !== height) return false;
  let common = 0, matching = 0;
  for (const [id, corners] of second.positions) {
    const before = first.positions.get(id);
    if (!before) continue;
    common += 1;
    const sum = corners.reduce((distance, [x, y], index) =>
      distance + Math.hypot((x - before[index][0]) * width, (y - before[index][1]) * height), 0);
    if (sum / corners.length <= Math.max(1.8, height * 0.005)) matching += 1;
  }
  return matching >= 4 && matching >= Math.ceil(common * 0.8);
}

export function washedOutMarkers(image, ambient) {
  let hot = 0, samples = 0;
  const reference = ambient?.width === image.width && ambient?.height === image.height ? ambient.data : null;
  for (let offset = 0; offset < image.data.length; offset += 48) {
    samples += 1;
    let clipped = 0, alreadyClipped = 0;
    for (let channel = 0; channel < 3; channel += 1) {
      clipped += image.data[offset + channel] >= 248;
      alreadyClipped += reference?.[offset + channel] >= 248;
    }
    if (clipped >= 2 && alreadyClipped < 2) hot += 1;
  }
  return hot > samples * 0.024;
}

export function differenceWallMarkers(normal, inverse) {
  if (normal.width !== inverse.width || normal.height !== inverse.height) return null;
  // The surround stays constant in both patterns. Its typical RGB change lets
  // us remove global shifts in camera exposure and white balance.
  const offsets = [0, 1, 2].map(channel => {
    const histogram = new Uint32Array(511);
    let samples = 0;
    for (let at = channel; at < normal.data.length; at += 124) {
      histogram[normal.data[at] - inverse.data[at] + 255] += 1;
      samples += 1;
    }
    for (let index = 0; index < histogram.length; index += 1) {
      samples -= histogram[index] * 2;
      if (samples <= 0) return index - 255;
    }
    return 0;
  });
  const data = new Uint8ClampedArray(normal.data.length);
  for (let at = 0; at < data.length; at += 4) {
    let strongest = 0;
    for (let channel = 0; channel < 3; channel += 1) {
      const delta = normal.data[at + channel] - inverse.data[at + channel] - offsets[channel];
      if (Math.abs(delta) > Math.abs(strongest)) strongest = delta;
    }
    const value = Math.abs(strongest) < 3 ? 128 : 128 + strongest * 7;
    data[at] = data[at + 1] = data[at + 2] = value;
    data[at + 3] = 255;
  }
  return { width: normal.width, height: normal.height, data };
}
