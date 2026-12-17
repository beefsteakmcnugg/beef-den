import { palettes } from './state.js';

const across = (value, length) => (value % length + length) % length;
const bulbs = ['#ff8e64', '#fff19e', '#8ff0bb', '#73deff', '#f6a3ff'];

function trace(path, points, close) {
  path.moveTo(...points[0]);
  for (const point of points.slice(1)) path.lineTo(...point);
  if (close) path.closePath();
}

export function pathGeometry(points, loop, width, height) {
  const pixels = points.map(([x, y]) => [x * width, y * height]);
  if (loop && pixels.length > 2) pixels.push(pixels[0]);
  let length = 0;
  const segments = [];
  for (let index = 1; index < pixels.length; index += 1) {
    const start = pixels[index - 1], end = pixels[index];
    const dx = end[0] - start[0], dy = end[1] - start[1], distance = Math.hypot(dx, dy);
    if (distance < 0.01) continue;
    segments.push({ start, dx, dy, distance, from: length, to: length + distance });
    length += distance;
  }
  return { length, pixels, segments };
}

export function atDistance(geometry, distance) {
  const position = Math.min(geometry.length, Math.max(0, distance));
  const segment = geometry.segments.find(item => position < item.to) || geometry.segments.at(-1);
  if (!segment) return;
  const fraction = (position - segment.from) / segment.distance;
  return [segment.start[0] + fraction * segment.dx, segment.start[1] + fraction * segment.dy,
    Math.atan2(segment.dy, segment.dx)];
}

function circle(context, x, y, radius, color) {
  context.fillStyle = color;
  context.beginPath();
  context.arc(x, y, radius, 0, Math.PI * 2);
  context.fill();
}

function stringLights(context, geometry, size, time) {
  const count = Math.max(3, Math.min(72, Math.round(geometry.length / (size * 4))));
  for (let index = 0; index < count; index += 1) {
    const point = atDistance(geometry, (index + 0.5) * geometry.length / count);
    if (!point) break;
    const [x, y] = point, color = bulbs[index % bulbs.length];
    circle(context, x, y, size * (1.24 + 0.3 * Math.sin(index + time * 2.5)), color + '42');
    circle(context, x, y, size * 0.71, color);
    circle(context, x - size * 0.14, y - size * 0.2, size * 0.22, '#fff8ed');
  }
}

function stroke(context, path, size, color) {
  context.lineWidth = size;
  context.strokeStyle = color;
  context.stroke(path);
}

function decorateEdge(context, geometry, style, size, seconds, palette) {
  const path = new Path2D();
  trace(path, geometry.pixels, true);
  if (style === 'glow') {
    stroke(context, path, size * 3.6, palette[0] + '62');
    stroke(context, path, size * 2.3, palette[1] + 'a0');
    stroke(context, path, size * 1.0, palette[2]);
  } else if (style === 'lights') {
    stroke(context, path, size * 0.7, '#99b6ae');
    stringLights(context, geometry, size * 1.1, seconds);
  } else if (style === 'melt') {
    stroke(context, path, size * 1.8, palette[0]);
    stroke(context, path, size * 0.75, palette[2]);
    const xs = geometry.pixels.map(point => point[0]);
    const left = Math.min(...xs), right = Math.max(...xs);
    for (let index = 0; index < 19; index += 1) {
      const x = left + (right - left) * (index + 0.5) / 19;
      let base = -Infinity;
      for (const { start: [ax, ay], dx, dy } of geometry.segments) {
        if (dx && (x - ax) / dx >= 0 && (x - ax) / dx <= 1) base = Math.max(base, ay + dy * (x - ax) / dx);
      }
      if (!Number.isFinite(base)) continue;
      const pulse = 0.2 + 0.8 * (0.5 + 0.5 * Math.sin(seconds * (1.45 + index % 4 * 0.12) + index * 2.76));
      const tail = size * (3 + index % 5) * pulse;
      const gradient = context.createLinearGradient(x, base, x, base + tail);
      gradient.addColorStop(0, palette[2]);
      gradient.addColorStop(0.48, palette[1]);
      gradient.addColorStop(1, palette[0] + '82');
      context.beginPath();
      context.moveTo(x, base - 1);
      context.quadraticCurveTo(x - size * 0.25, base + tail * 0.36, x + Math.sin(index + seconds) * size * 0.45, base + tail);
      context.lineWidth = size * (0.55 + index % 3 * 0.25);
      context.strokeStyle = gradient;
      context.stroke();
    }
  }
}

function car(context, color) {
  context.fillStyle = '#171a2e';
  for (const x of [-8, 5]) for (const y of [-6.8, 3.8]) context.fillRect(x, y, 4.2, 3);
  context.fillStyle = color;
  context.beginPath();
  context.roundRect(-10, -5, 20, 10, 3);
  context.fill();
  context.fillStyle = '#23253f';
  context.fillRect(-3, -3.3, 6.6, 6.6);
  context.fillStyle = '#fff1ab';
  context.fillRect(8, -3.6, 2.5, 2.4);
  context.fillRect(8, 1.2, 2.5, 2.4);
}

function runner(context, color, time) {
  const stride = Math.sin(time * 14) * 4;
  context.lineWidth = 1.8;
  context.strokeStyle = color;
  context.beginPath();
  context.moveTo(-0.8, -5); context.lineTo(-1, 2);
  context.lineTo(-stride, 9);
  context.moveTo(-1, 2); context.lineTo(stride, 8);
  context.moveTo(-1, -4); context.lineTo(stride, -0.5); context.lineTo(stride + 2, -3.4);
  context.stroke();
  circle(context, 0.9, -8, 3, '#fff2bc');
  circle(context, 1.3, -9.5, 2.4, color);
}

function train(context, color, index) {
  context.fillStyle = index ? color : '#d1677e';
  context.beginPath();
  context.roundRect(-9, -4.5, 18, 9, 2);
  context.fill();
  for (const x of [-5, 0, 5]) circle(context, x, -0.7, 1.6, '#fff4ac');
  context.fillStyle = '#303954';
  context.fillRect(-9, 3.2, 18, 1.6);
}

function drawRoute(context, geometry, path, height, time, colors, bass) {
  const scale = height / 540;
  if (geometry.length < 5 * scale) return;
  const line = new Path2D();
  trace(line, geometry.pixels, false);
  if (path.track === 'rail') {
    stroke(context, line, Math.max(1, scale * 5), '#83a2b495');
    stroke(context, line, Math.max(0.7, scale * 2.4), '#303954');
    context.setLineDash([scale * 5, scale * 5]);
    stroke(context, line, scale, '#fff3be');
    context.setLineDash([]);
  } else if (path.track === 'lights') {
    stroke(context, line, scale * 1.1, '#94a9a5');
    stringLights(context, geometry, scale * 3.4, time);
  }
  const count = Math.max(1, Math.min(3, Math.floor(geometry.length / (scale * 77 * path.size))));
  const loop = path.loop && path.points.length > 2;
  for (let index = count - 1; index >= 0; index -= 1) {
    const progress = time * path.speed * height * 0.16 - index * Math.min(geometry.length / count, scale * 67);
    const phase = across(progress, geometry.length * (loop ? 1 : 2));
    const reverse = !loop && phase >= geometry.length;
    const [x, y, angle] = atDistance(geometry, reverse ? 2 * geometry.length - phase : phase);
    context.save();
    const offset = path.actor === 'runners' && !loop ? scale * 5 * (0.5 + Math.sin(time * 7 + index) * 0.5) : 0;
    context.translate(x, y - offset);
    const direction = angle + (reverse ? Math.PI : 0);
    if (path.actor !== 'runners') context.rotate(direction);
    const size = scale * path.size * (1 + bass * 0.19);
    context.scale(path.actor === 'runners' && Math.cos(direction) < 0 ? -size : size, size);
    if (path.actor === 'cars') car(context, colors[(index + 1) % colors.length]);
    else if (path.actor === 'runners') runner(context, colors[(index + 1) % colors.length], time + index * 0.52);
    else train(context, colors[(index + 1) % colors.length], index);
    context.restore();
  }
}

export function createMappingOverlay(canvas, outlineOf) {
  const context = canvas.getContext('2d');
  const cachedGeometry = new WeakMap();
  let dimensions = '';
  function geometry(points, loop, width, height, key = points) {
    const cached = cachedGeometry.get(key);
    if (cached?.dimensions === dimensions && cached.loop === loop) return cached.data;
    const data = pathGeometry(points, loop, width, height);
    cachedGeometry.set(key, { dimensions, loop, data });
    return data;
  }
  return (scene, width, height, seconds) => {
    const alignment = scene.mode !== 'blackout' && scene.scanPattern === 'off' && scene.alignGuides;
    const decorative = scene.mode === 'effect' && scene.scanPattern === 'off' && scene.brightness > 0 && (scene.paths?.length || scene.surfaces.some(surface => surface.edge && surface.edge !== 'off'));
    canvas.hidden = !decorative && !alignment;
    if (canvas.hidden || !context) return;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    dimensions = width + 'x' + height;
    context.clearRect(0, 0, width, height);
    context.lineCap = 'round';
    context.lineJoin = 'round';
    const colors = palettes[scene.palette].colors;
    const time = seconds * scene.speed;
    for (const surface of decorative ? scene.surfaces : []) {
      if (!surface.edge || surface.edge === 'off') continue;
      const points = outlineOf(surface);
      const contour = geometry(points, true, width, height, surface.corners);
      const outside = new Path2D();
      outside.rect(0, 0, width, height);
      trace(outside, contour.pixels, true);
      context.save();
      context.clip(outside, 'evenodd');
      context.globalAlpha = scene.brightness * (surface.brightness ?? 1);
      const size = Math.max(height * 0.0025, Math.min(height * 0.009, contour.length / 220)) * (surface.edgeWidth ?? 1);
      decorateEdge(context, contour, surface.edge, size, time, colors);
      context.restore();
    }
    context.globalAlpha = scene.brightness;
    for (const path of decorative ? scene.paths || [] : []) {
      const route = geometry(path.points, path.loop, width, height);
      drawRoute(context, route, path, height, time, colors, Math.min(1, scene.levels[0] * scene.response));
    }
    context.globalAlpha = 1;
    if (alignment) {
      const shapes = scene.surfaces.length ? scene.surfaces : [{ shape: 'square', corners: scene.corners }];
      const size = Math.max(1, height / 550);
      for (const surface of shapes) {
        const path = new Path2D();
        const contour = outlineOf(surface).map(([x, y]) => [x * width, y * height]);
        trace(path, contour, true);
        stroke(context, path, size * 3.4, '#071424');
        stroke(context, path, size * 1.4, '#aeffd9');
        for (const [x, y] of contour.length === 4 ? contour : []) circle(context, x, y, size * 3, '#fff1be');
      }
    }
  };
}
