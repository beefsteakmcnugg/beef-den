import { validCorners } from './state.js';

export function transformCenter(corners) {
  return corners.reduce(([x, y], point) => [x + point[0] / 4, y + point[1] / 4], [0, 0]);
}

export function transformCorners(corners, mode, amount, aspect) {
  const [cx, cy] = transformCenter(corners);
  function at(fraction) {
    const [a, b] = amount.map(value => (mode === 'resize' ? Math.max(-0.98, value) : value) * fraction);
    if (mode === 'move') return corners.map(([x, y]) => [x + a, y + b]);
    const sin = Math.sin(a), cos = Math.cos(a);
    return corners.map(([x, y]) => {
      const px = (x - cx) * aspect, py = y - cy;
      return mode === 'rotate'
        ? [cx + (px * cos - py * sin) / aspect, cy + px * sin + py * cos]
        : [cx + (x - cx) * (1 + a), cy + py * (1 + b)];
    });
  }
  const desired = at(1);
  if (validCorners(desired)) return desired;
  // Stop on the projection boundary without bending the four corners independently.
  let left = 0, right = 1, fitted = corners;
  for (let i = 0; i < 18; i += 1) {
    const mid = (left + right) / 2;
    const candidate = at(mid);
    if (validCorners(candidate)) {
      left = mid;
      fitted = candidate;
    } else right = mid;
  }
  return fitted;
}

export function retouchGeometry(layout, offset, rotation, aspect) {
  const points = [...layout.quads.flat(), ...layout.paths.flat()];
  if (!points.length) return layout;
  function at(amount) {
    const sine = Math.sin(rotation * amount), cosine = Math.cos(rotation * amount);
    return points.map(([x, y]) => {
      const px = (x - 0.5) * aspect, py = y - 0.5;
      return [0.5 + (px * cosine - py * sine) / aspect + offset[0] * amount,
        0.5 + px * sine + py * cosine + offset[1] * amount];
    });
  }
  function valid(moved) {
    return moved.every(point => point.every(value => value >= 0 && value <= 1));
  }
  let adjusted = at(1);
  if (!valid(adjusted)) {
    let low = 0, high = 1;
    adjusted = points;
    for (let index = 0; index < 18; index += 1) {
      const middle = (low + high) / 2, candidate = at(middle);
      if (valid(candidate)) {
        low = middle;
        adjusted = candidate;
      } else high = middle;
    }
  }
  let offsetIndex = 0;
  const reshape = polyline => {
    const start = offsetIndex;
    offsetIndex += polyline.length;
    return adjusted.slice(start, offsetIndex);
  };
  return { quads: layout.quads.map(reshape), paths: layout.paths.map(reshape) };
}
