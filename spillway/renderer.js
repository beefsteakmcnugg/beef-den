import { alignmentProbePoints, aquariumEffect, artworkDetails, aspectRatio, beatScenes, calibrationPoints, cityEffect, defaultSceneScale, effects, framingDotRadius, framingDots, maxMaskPoints, palettes, phasePatterns, phaseSpan, phaseStart, projectionPatterns, verificationPoints, wallTagPatterns } from './state.js';
import { defaultCity } from './city-context.js';
import { createIllustrationSource } from './illustrations.js';
import { drawWallGuides, drawWallMarkers } from './wall-markers.js';

export function drawCalibrationPattern(canvas, scene) {
  const pattern = scene.scanPattern;
  const gain = scene.scanGain ?? 1;
  const height = 720;
  const width = Math.round(height * aspectRatio(scene));
  const phase = phasePatterns.indexOf(pattern);
  const horizontal = phase >= 0 && phase < 3;
  const wallTag = wallTagPatterns.indexOf(pattern);
  const markerPattern = wallTag >= 0 || ['markers', 'check', 'wall-guides'].includes(pattern);
  canvas.width = horizontal || markerPattern ? width : 1;
  canvas.height = phase >= 3 || markerPattern ? height : 1;
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) return false;
  if (phase >= 0) {
    const pixels = context.createImageData(canvas.width, canvas.height);
    const length = horizontal ? width : height;
    for (let index = 0; index < length; index += 1) {
      const value = 0.45 + 0.33 * Math.cos(phaseStart + (index + 0.5) / length * phaseSpan - phase % 3 * Math.PI * 2 / 3);
      const gray = Math.round(255 * gain * value ** (1 / 2.2));
      pixels.data.set([gray, gray, gray, 255], index * 4);
    }
    context.putImageData(pixels, 0, 0);
    return true;
  }

  context.fillStyle = '#000';
  context.fillRect(0, 0, canvas.width, canvas.height);
  if (wallTag >= 0) {
    drawWallMarkers(context, width, height, gain, { inverse: wallTag % 2 === 1, shifted: wallTag >= 2 });
    return true;
  }
  if (pattern === 'wall-guides') {
    drawWallGuides(context, width, height, gain);
    return true;
  }
  context.globalAlpha = gain;
  if (pattern === 'white') {
    context.fillStyle = '#c4c4c4';
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  const markerColors = ['#ff1410', '#14ff14', '#1730ff', '#ffe617'];
  if (pattern === 'markers') {
    context.strokeStyle = '#9e9e9e';
    context.lineWidth = 6;
    context.strokeRect(0, 0, width, height);
  }
  const spots = pattern === 'markers' ? [...calibrationPoints, ...framingDots] : pattern === 'check' ? verificationPoints : [];
  function dot(x, y, radius, color) {
    context.fillStyle = color;
    context.beginPath();
    context.arc(x * width, y * height, height * radius, 0, Math.PI * 2);
    context.fill();
  }
  spots.forEach(([x, y], index) => {
    const colorCorner = pattern === 'markers' && index < calibrationPoints.length;
    if (colorCorner) {
      dot(x, y, 0.04, '#f0f0f0');
      dot(x, y, 0.027, markerColors[index]);
    } else dot(x, y, pattern === 'markers' ? framingDotRadius : 0.02, pattern === 'markers' ? '#f0f0f0' : '#e0e0e0');
  });
  context.globalAlpha = 1;
  return true;
}

export function drawAlignmentProbe(canvas, scene) {
  canvas.height = 720;
  canvas.width = Math.round(canvas.height * aspectRatio(scene));
  const context = canvas.getContext('2d');
  if (!context) return false;
  function dot(x, y, radius, color) {
    context.fillStyle = color;
    context.beginPath();
    context.arc(x * canvas.width, y * canvas.height, radius * canvas.height, 0, Math.PI * 2);
    context.fill();
  }
  for (const [x, y] of alignmentProbePoints) {
    dot(x, y, 0.019, '#000');
    dot(x, y, 0.010, '#f0f0f0');
  }
  return true;
}

export function drawProjectionOutlines(canvas, scene, outlines) {
  const height = 720;
  const width = Math.round(height * aspectRatio(scene));
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) return false;
  context.fillStyle = '#000';
  context.fillRect(0, 0, width, height);
  context.strokeStyle = '#c7ff5c';
  context.lineWidth = 3.5;
  context.lineJoin = 'round';
  for (const outline of outlines) {
    context.beginPath();
    outline.forEach(([x, y], index) => {
      if (index === 0) context.moveTo(x * width, y * height);
      else context.lineTo(x * width, y * height);
    });
    context.closePath();
    context.stroke();
  }
  return true;
}

const vertexSource = `
attribute vec2 position;
varying vec2 screenPoint;
void main() {
  screenPoint = vec2((position.x + 1.0) * 0.5, (1.0 - position.y) * 0.5);
  gl_Position = vec4(position, 0.0, 1.0);
}
`;

const fragmentSource = `
precision highp float;
varying vec2 screenPoint;
uniform mat3 transform;
uniform float time, seed, brightness, aspect, surfaceAspect;
uniform vec3 lowColor, midColor, highColor, sound;
uniform int effect, mode, scan, shape;
uniform float scanGain;
uniform sampler2D pictureArt;
uniform bool hasPictureArt;
uniform sampler2D illustration;
uniform int illustrationMapping;
uniform vec4 illustrationView;
uniform int maskLength;
uniform vec2 mask[${maxMaskPoints + 1}];

float noise(vec2 point) {
  return fract(sin(dot(point, vec2(127.1, 311.7))) * 43758.5453);
}

float cloud(vec2 point) {
  vec2 cell = floor(point), blend = fract(point);
  blend = blend * blend * (3.0 - 2.0 * blend);
  return mix(mix(noise(cell), noise(cell + vec2(1, 0)), blend.x),
             mix(noise(cell + vec2(0, 1)), noise(cell + vec2(1, 1)), blend.x), blend.y);
}

vec3 colorRamp(float intensity) {
  return mix(mix(vec3(0.017, 0.012, 0.038), lowColor, smoothstep(0.0, 0.52, intensity)),
             mix(midColor, highColor, smoothstep(0.7, 1.05, intensity)), smoothstep(0.37, 0.85, intensity));
}

float bandLevel(float position) {
  return mix(mix(sound.x, sound.y, smoothstep(0.0, 0.52, position)), sound.z, smoothstep(0.52, 1.0, position));
}

float lightLine(float distance, float width) {
  return 1.0 - smoothstep(width * 0.55, width, abs(distance));
}

vec3 vinyl(vec2 uv, float t) {
  vec2 p = (uv - 0.5) * 2.0;
  if (shape != 1) p *= vec2(max(surfaceAspect, 1.0), max(1.0 / surfaceAspect, 1.0));
  float r = length(p);
  float a = atan(p.y, p.x);
  float spin = a - t * 3.49;
  vec2 record = r * vec2(cos(spin), sin(spin));
  float grooves = 0.49 + 0.51 * sin(r * 375.0 + 0.4 * sin(spin * 7.0));
  float reflection = pow(max(0.0, cos(a * 2.0 - 0.8 + 0.23 * sin(spin))), 8.0);
  float beam = smoothstep(0.1, 1.0, reflection) * (0.16 + 0.34 * sound.y);
  vec3 disc = mix(vec3(0.042, 0.052, 0.074), midColor, 0.08 + beam) * (0.65 + grooves * 0.55);
  if (effect == 9) {
    float ink = 0.5 + 0.5 * sin(record.x * 10.0 + sin(record.y * 12.0) * 2.5 + r * 8.0);
    disc = mix(lowColor, midColor, ink) * (0.44 + 0.29 * grooves + beam);
  }
  float labelInk = lightLine(record.y + 0.05, 0.045) * step(abs(record.x), 0.23) +
    lightLine(record.y - 0.09, 0.022) * step(abs(record.x + 0.04), 0.14);
  vec3 label = mix(lowColor, midColor, step(0.0, record.x + record.y) * 0.7);
  label = mix(label, highColor, clamp(labelInk * 0.82 + lightLine(r - 0.275, 0.012), 0.0, 1.0));
  disc = mix(disc, label, 1.0 - smoothstep(0.277, 0.285, r));
  if (effect == 9 && hasPictureArt) {
    vec3 picture = texture2D(pictureArt, record * 0.55 + 0.5).rgb;
    disc = picture * (0.78 + grooves * 0.20) + midColor * beam * 0.23;
  }
  disc = mix(disc, vec3(0.01), 1.0 - smoothstep(0.035, 0.049, r));
  float rim = lightLine(r - 0.9, 0.013 + sound.x * 0.022);
  float tick = step(0.72, fract(a * 12.7324));
  float meter = tick * step(0.92, r) * (1.0 - step(0.928 + 0.07 * bandLevel(abs(sin(a))), r));
  return disc * (1.0 - smoothstep(0.9, 0.918, r)) + highColor * rim * (0.24 + sound.x * 0.76) + midColor * meter;
}

float libraryVisual(vec2 uv, vec2 p, float r, float a, float t) {
  float audioLevel = dot(sound, vec3(0.54, 0.30, 0.16));
  if (effect == 10) {
    float sector = fract(a * 7.6394);
    float level = bandLevel(abs(sin(floor(a * 7.6394) * 0.213)));
    return step(0.22, sector) * step(0.22, r) * (1.0 - step(0.28 + level * 0.31, r)) + 0.35 * lightLine(r - 0.21, 0.022);
  } else if (effect == 11) {
    float wave = sin(p.x * 10.0 - t * 3.0) * (0.045 + sound.x * 0.19) + sin(p.x * 28.0 + t * 5.0) * sound.y * 0.07;
    return 0.75 * lightLine(p.y - wave, 0.027) + 0.25 * lightLine(p.y - wave, 0.09) + 0.13 * lightLine(p.y, 0.006);
  } else if (effect == 12) {
    float orbit = 0.25 + 0.22 * sound.x;
    return lightLine(r - orbit, 0.048) * (0.30 + 0.70 * pow(max(0.0, cos(a * 7.0 - t * 2.5)), 3.0));
  } else if (effect == 13) {
    vec2 cell = vec2(24.0, 18.0) * uv;
    return step(0.12, fract(cell.x)) * step(0.22, fract(cell.y)) * step(1.0 - bandLevel(uv.x) * 0.86 - 0.1, uv.y) * (0.45 + 0.55 * (1.0 - uv.y));
  } else if (effect == 14) {
    float driver = clamp(floor(uv.x * 3.0), 0.0, 2.0);
    vec2 cone = vec2(fract(uv.x * 3.0) - 0.5, (uv.y - 0.5) * 1.5);
    float d = length(cone);
    return lightLine(d - 0.37, 0.066) * (0.28 + bandLevel(driver * 0.5) * 0.65) + 0.65 * lightLine(d - 0.16 - bandLevel(driver * 0.5) * 0.11, 0.035);
  } else if (effect == 15) {
    float rings = fract(0.38 / max(0.04, r) + t * 0.7 + sound.x * 0.35);
    return lightLine(rings - 0.5, 0.22) * (0.38 + 0.40 * cos(a * 9.0) + 0.22 * audioLevel);
  } else if (effect == 16 || effect == 25) {
    vec2 q = p * 20.0 + vec2(t * 1.8, t * (effect == 16 ? 0.5 : 2.4));
    float n = noise(floor(q));
    float sparkle = 0.36 + 0.64 * sin(t * 2.4 + n * 28.0);
    return lightLine(length(fract(q) - 0.5), 0.32) * step(effect == 16 ? 0.32 : 0.76, n) * (sparkle + sound.z * 0.4);
  } else if (effect == 17) {
    return max(lightLine(p.y - sin(t * 0.82) * 0.38, 0.060 + sound.x * 0.09),
      0.64 * lightLine(p.x + p.y * 0.55 - sin(t * 0.44) * 0.78, 0.12));
  } else if (effect == 18 || effect == 27) {
    vec2 q = p * (effect == 18 ? 11.0 : 26.0);
    float s = 0.5 + 0.5 * sin(0.9 * floor(q.x) + 0.71 * floor(q.y) - t * 3.0 + sound.x);
    vec2 cell = abs(fract(q) - 0.5);
    return effect == 18 ? s * (1.0 - smoothstep(0.37, 0.48, max(cell.x, cell.y))) : lightLine(length(cell), 0.18 + s * 0.31) * (0.35 + s * 0.65);
  } else if (effect == 19) {
    return lightLine(p.x * 0.55 + p.y * sin(t * 0.7) + 0.32, 0.22 + audioLevel * 0.25) * 0.8 +
      lightLine(p.x * 0.55 - p.y * sin(t * 0.6 + 1.0) - 0.32, 0.26) * 0.55;
  } else if (effect == 20 || effect == 21) {
    float folded = sin(p.x * 4.7 + t * 0.8) * (0.14 + audioLevel * 0.12);
    float stripe = p.y + folded + sin(p.x * 9.0 - t * 0.5) * 0.047;
    return effect == 20 ? lightLine(stripe, 0.31) * (0.45 + 0.55 * cos(stripe * 23.0 - 1.0)) : 0.45 + 0.45 * sin(stripe * 35.0 + sin(stripe * 12.0 + t));
  } else if (effect == 22 || effect == 23) {
    float column = floor(uv.x * 48.0);
    float n = noise(vec2(column, 12.0));
    float y = fract(uv.y * (effect == 22 ? 2.6 : 16.0) - t * (0.5 + n * 1.1) + n * 9.0);
    return pow(y, effect == 22 ? 9.0 : 2.5) * lightLine(fract(uv.x * 48.0) - 0.5, 0.43) * (0.35 + 0.38 * n + 0.27 * sound.z);
  } else if (effect == 24) {
    return cloud(p * 3.5 + vec2(t * 0.2, t * -0.24)) * (0.65 + 0.35 * audioLevel) + 0.22 * cloud(p * 7.4 - t * 0.34);
  }
  return 0.85 * max(lightLine(r - 0.18 - sound.x * 0.06, 0.032),
    max(lightLine(r - 0.33 - sound.y * 0.06, 0.025), lightLine(r - 0.48 - sound.z * 0.06, 0.019)));
}

void main() {
  if (scan != 0) {
    vec3 light = vec3(0.0);
    if (scan == 2) {
      vec2 edge = min(screenPoint, 1.0 - screenPoint);
      if (min(edge.x * aspect, edge.y) < 0.004) light = vec3(0.62);
      ${calibrationPoints.map(([x, y], index) => `
      if (length((screenPoint - vec2(${x}, ${y})) * vec2(aspect, 1.0)) < 0.04) light = vec3(0.941);
      if (length((screenPoint - vec2(${x}, ${y})) * vec2(aspect, 1.0)) < 0.027) light = vec3(${['1.0, 0.08, 0.05', '0.08, 1.0, 0.08', '0.09, 0.19, 1.0', '1.0, 0.9, 0.05'][index]});`).join('')}
      ${framingDots.map(([x, y]) => `
      if (length((screenPoint - vec2(${x.toFixed(6)}, ${y.toFixed(6)})) * vec2(aspect, 1.0)) < ${framingDotRadius}) light = vec3(0.941);`).join('')}
    }
    if (scan == 3) light = vec3(0.77);
    if (scan >= 4 && scan <= 9) {
      float position = scan < 7 ? screenPoint.x : screenPoint.y;
      float stepNumber = float(scan < 7 ? scan - 4 : scan - 7);
      float value = 0.45 + 0.33 * cos(${phaseStart} + position * ${phaseSpan} - stepNumber * 2.09439510239);
      light = vec3(pow(value, 1.0 / 2.2));
    }
    if (scan == 10) {
      ${verificationPoints.map(([x, y]) => `
      if (length((screenPoint - vec2(${x.toFixed(6)}, ${y.toFixed(6)})) * vec2(aspect, 1.0)) < 0.020) light = vec3(0.88);`).join('')}
    }
    gl_FragColor = vec4(light * scanGain, 1.0);
    return;
  }
  vec3 mapped = transform * vec3(screenPoint, 1.0);
  vec2 uv = mapped.xy / mapped.z;
  if (mode == 2 || mapped.z <= 0.0 || uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) discard;
  float maskRadius = length(uv - 0.5);
  if (shape == 1 && maskRadius > 0.5) discard;
  float maskDistance = 1.0;
  if (shape == 2) {
    bool inside = false;
    for (int index = 0; index < ${maxMaskPoints}; ++index) {
      if (index >= maskLength) break;
      vec2 a = mask[index], b = mask[index + 1];
      vec2 delta = b - a;
      if ((a.y > uv.y) != (b.y > uv.y) && uv.x < a.x + (uv.y - a.y) * delta.x / delta.y) inside = !inside;
      if (mode == 1 || mode == 3) {
        float along = clamp(dot(uv - a, delta) / max(0.000001, dot(delta, delta)), 0.0, 1.0);
        maskDistance = min(maskDistance, length(uv - a - along * delta));
      }
    }
    if (!inside) discard;
  }
  if (mode == 3) {
    float edge = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
    if (shape == 1) edge = 0.5 - maskRadius;
    if (shape == 2) edge = maskDistance;
    if (edge > 0.024) discard;
    gl_FragColor = vec4(0.78, 1.0, 0.36, 1.0);
    return;
  }
  vec2 p = (uv - 0.5) * vec2(aspect, 1.0);
  float t = time + seed * 0.129;
  float radius = length(p);
  float angle = atan(p.y, p.x);
  float beat = sound.x;
  float v = 0.0;
  vec3 color;
  if (mode == 1) {
    vec2 lines = abs(fract(uv * vec2(16.0, 9.0) + 0.5) - 0.5);
    float grid = 1.0 - smoothstep(0.015, 0.03, min(lines.x, lines.y));
    float edge = 1.0 - smoothstep(0.004, 0.009, min(min(uv.x, uv.y), min(1.0 - uv.x, 1.0 - uv.y)));
    float center = 1.0 - smoothstep(0.003, 0.005, min(abs(p.x), abs(p.y)));
    color = mix(vec3(0.045, 0.05, 0.07), vec3(0.55, 0.69, 0.86), grid * 0.8);
    if (shape == 1) edge = smoothstep(0.487, 0.498, maskRadius);
    if (shape == 2) edge = 1.0 - smoothstep(0.004, 0.009, maskDistance);
    color = mix(color, vec3(0.76, 0.98, 0.44), max(edge, center * 0.95));
    gl_FragColor = vec4(color, 1);
    return;
  }
  if (illustrationMapping != 0) {
    vec2 artworkPoint = illustrationMapping == 2 ? screenPoint : uv;
    vec2 artworkUv = illustrationView.xy + artworkPoint * illustrationView.zw;
    gl_FragColor = vec4(texture2D(illustration, artworkUv).rgb * brightness, 1.0);
    return;
  }
  if (effect == 0) {
    vec2 q = p * (2.9 + beat * 0.43);
    q += 0.4 * vec2(sin(q.y * 3.7 + t * 0.8), cos(q.x * 2.6 - t * 0.83));
    float liquid = sin(q.x * 4.8 + sin(q.y * 5.2 + t) * 1.55 - t * 0.4);
    float folded = cos(q.y * 6.2 - q.x * 1.3 + t * 0.6);
    float sheen = pow(1.0 - abs(sin(liquid * 2.9 + folded * 1.4)), 3.7);
    v = 0.27 + 0.24 * liquid + 0.17 * folded + sheen * (0.49 + sound.z * 0.16);
  } else if (effect == 1) {
    float rings = cos(radius * (56.0 + beat * 12.0) - t * 4.8 + sin(angle * 7.0 + t) * (1.2 + radius * 3.0));
    v = pow(max(0.0, rings), 4.0) * (0.8 - radius * 0.34) + 0.2 * (1.0 - radius);
  } else if (effect == 2) {
    float distance = max(0.055, p.y + 0.12);
    float row = abs(fract(0.65 / distance + t * 0.8) - 0.5);
    float col = abs(fract(p.x * 2.3 / distance + 0.5) - 0.5);
    float lines = 1.0 - smoothstep(0.01, 0.055, min(row, col));
    float sun = 1.0 - smoothstep(0.13, 0.145, length(p + vec2(0.0, 0.21)));
    v = max(lines * smoothstep(-0.12, 0.01, p.y) * (0.54 + beat * 0.31), sun * (0.57 + 0.32 * sin(p.y * 105.0)));
  } else if (effect == 3) {
    vec2 q = p * 4.5 + vec2(t * 0.22, -t * 0.17);
    q += 2.1 * vec2(cloud(q * 0.74), cloud(q * 0.76 + 14.8));
    v = smoothstep(0.28, 0.91, cloud(q) * 0.63 + cloud(q * 2.3) * 0.26 + cloud(q * 4.9) * 0.11 + beat * 0.13);
  } else if (effect == 4) {
    float edge = abs(fract(angle * 0.9549 + t * 0.18) - 0.5);
    float hex = cos(edge * 1.0472) * radius;
    float band = fract(0.45 / max(0.035, hex) - t * 0.75);
    v = smoothstep(0.14, 0.53, band) * (0.62 + 0.34 * cos(angle * 5.0 + t)) + beat * 0.16;
  } else if (effect == 5) {
    vec2 q = uv * vec2(54.0, 30.0) + vec2(t * 1.4, -t * 1.2);
    vec2 cell = floor(q);
    float rand = noise(cell);
    vec2 dotPosition = vec2(noise(cell + 1.8), noise(cell + 5.2)) * 0.64 + 0.18;
    float sparkle = 0.5 + 0.5 * sin(t * 4.8 + rand * 32.0);
    v = (1.0 - smoothstep(0.02, 0.28, length(fract(q) - dotPosition))) * sparkle * step(0.55, rand);
    v += cloud(p * 4.0 + t * 0.14) * (0.23 + beat * 0.26);
  } else if (effect == 6) {
    float left = sin(length(p + vec2(0.34, 0.05)) * 29.0 - t * 3.8);
    float right = sin(length(p - vec2(0.32, 0.05)) * 33.0 - t * 4.3);
    v = smoothstep(-0.63, 1.45, left + right + beat * 0.41);
  } else if (effect == 7) {
    float bar = floor(uv.x * 32.0);
    float bandSound = mix(sound.x, sound.y, smoothstep(1.0, 15.0, bar));
    bandSound = mix(bandSound, sound.z, smoothstep(14.0, 30.0, bar));
    float height = clamp(0.16 + bandSound * 0.72 + 0.13 * sin(bar * 0.43 + t * 2.0), 0.04, 0.97);
    float line = step(0.14, fract(uv.x * 32.0)) * step(1.0 - height, uv.y);
    v = line * (0.55 + (1.0 - uv.y) * 0.43) + 0.05 + 0.12 * sound.y;
  } else if (effect == 8 || effect == 9) {
    gl_FragColor = vec4(vinyl(uv, t) * brightness, 1.0);
    return;
  } else {
    v = libraryVisual(uv, p, radius, angle, t);
  }
  color = colorRamp(clamp(v, 0.0, 1.0)) * brightness;
  gl_FragColor = vec4(color, 1);
}
`;

export function inverseProjection(corners) {
  const square = [[0, 0], [1, 0], [1, 1], [0, 1]];
  const rows = square.flatMap(([x, y], index) => {
    const [u, v] = corners[index];
    return [[x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]];
  });
  for (let i = 0; i < 8; i += 1) {
    let pivot = i;
    for (let j = i + 1; j < 8; j += 1) {
      if (Math.abs(rows[j][i]) > Math.abs(rows[pivot][i])) pivot = j;
    }
    [rows[i], rows[pivot]] = [rows[pivot], rows[i]];
    const scale = rows[i][i];
    if (Math.abs(scale) < 1e-8) return null;
    rows[i] = rows[i].map(entry => entry / scale);
    rows.forEach((row, j) => {
      if (j !== i) rows[j] = row.map((entry, k) => entry - row[i] * rows[i][k]);
    });
  }
  const [a, b, c, d, e, f, g, h] = rows.map(row => row[8]);
  const determinant = a * (e - f * h) - b * (d - f * g) + c * (d * h - e * g);
  if (Math.abs(determinant) < 1e-8) return null;
  return [e - f * h, f * g - d, d * h - e * g,
    c * h - b, a - c * g, b * g - a * h,
    b * f - c * e, c * d - a * f, a * e - b * d].map(value => value / determinant);
}

export function invertProjection(matrix) {
  const [a, d, g, b, e, h, c, f, i] = matrix;
  const determinant = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  if (Math.abs(determinant) < 1e-9) return null;
  return [e * i - f * h, f * g - d * i, d * h - e * g, c * h - b * i,
    a * i - c * g, b * g - a * h, b * f - c * e, c * d - a * f, a * e - b * d].map(value => value / determinant);
}

function drawCanvasEffect(context, size, effect, time, colors, levels, artwork) {
  const [low, mid, high] = colors;
  const [bass, mids, treble] = levels;
  const center = size / 2;
  const beam = 0.38 + bass * 0.5;
  function circle(x, y, radius) {
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
  }
  context.fillStyle = '#05060b';
  context.fillRect(0, 0, size, size);
  context.lineCap = 'round';
  if (effect === 8 || effect === 9) {
    const radius = size * 0.45;
    context.save();
    circle(center, center, radius);
    context.clip();
    context.translate(center, center);
    context.rotate(time * 3.49);
    const gradient = context.createLinearGradient(-radius, 0, radius, 0);
    gradient.addColorStop(0, effect === 9 ? low : '#252836');
    gradient.addColorStop(1, effect === 9 ? mid : '#090d17');
    context.fillStyle = gradient;
    context.fillRect(-radius, -radius, radius * 2, radius * 2);
    if (effect === 9 && artwork) context.drawImage(artwork, -radius, -radius, radius * 2, radius * 2);
    context.strokeStyle = effect === 9 ? '#15172a55' : '#9da4bd3d';
    context.lineWidth = 1;
    for (let index = 6; index < 31; index += 1) { circle(0, 0, radius * index / 31); context.stroke(); }
    if (!(effect === 9 && artwork)) {
      context.fillStyle = mid;
      circle(0, 0, radius * 0.29);
      context.fill();
      context.fillStyle = high;
      context.fillRect(-radius * 0.2, -radius * 0.1, radius * 0.31, radius * 0.06);
    }
    context.fillStyle = '#05060b';
    circle(0, 0, size * 0.023);
    context.fill();
    context.restore();
    context.strokeStyle = high;
    context.lineWidth = 1.5 + bass * 5;
    circle(center, center, radius);
    context.stroke();
  } else if ([7, 10, 13, 14].includes(effect)) {
    const count = effect === 14 ? 3 : effect === 10 ? 40 : 24;
    for (let index = 0; index < count; index += 1) {
      const level = levels[Math.min(2, Math.floor(index * 3 / count))];
      const intensity = 0.12 + level * 0.72 + (Math.sin(index * 1.2 + time * 3) + 1) * 0.075;
      context.fillStyle = index % 3 === 1 ? mid : high;
      if (effect === 10) {
        context.save(); context.translate(center, center); context.rotate(index * Math.PI * 2 / count);
        context.fillRect(size * 0.19, 0, size * 0.27 * intensity, size * 0.019); context.restore();
      } else if (effect === 14) {
        const x = size * (index + 0.5) / 3;
        circle(x, center, size * 0.14); context.fill();
        context.fillStyle = low; circle(x, center, size * (0.04 + intensity * 0.09)); context.fill();
      } else {
        const x = index * size / count;
        const top = size * (1 - intensity);
        if (effect === 7) context.fillRect(x, top, size / count * 0.7, size - top);
        else for (let y = size - 7; y > top; y -= 10) context.fillRect(x, y, size / count * 0.77, 6);
      }
    }
  } else if ([1, 4, 6, 12, 15, 26].includes(effect)) {
    const rings = effect === 26 ? 3 : effect === 12 ? 2 : 8;
    for (let index = 0; index < rings; index += 1) {
      const radial = (index + 0.5 + (time * 0.45) % 1) / (rings + 0.6);
      const radius = size * (effect === 15 ? radial ** 2 : radial) * (0.47 + bass * 0.1);
      const x = center + (effect === 6 ? Math.sin(index * 2.4) * size * 0.17 : 0);
      context.strokeStyle = index % 2 === 0 ? high : mid;
      context.lineWidth = 1 + beam * ((index % 3) + 2);
      if (effect === 4) {
        context.beginPath();
        for (let edge = 0; edge <= 6; edge += 1) {
          const angle = edge * Math.PI / 3 + time * 0.55 + index * 0.11;
          context.lineTo(x + Math.cos(angle) * radius, center + Math.sin(angle) * radius);
        }
      } else circle(x, center, radius);
      context.stroke();
    }
  } else if ([2, 17, 19].includes(effect)) {
    const gradient = context.createLinearGradient(0, 0, size, size);
    gradient.addColorStop(0, low); gradient.addColorStop(1, high);
    context.strokeStyle = gradient;
    context.lineWidth = 2 + beam * 3;
    const lines = effect === 2 ? 13 : effect === 17 ? 6 : 3;
    for (let index = 0; index < lines; index += 1) {
      const phase = ((index / lines + time * 0.22) % 1 + 1) % 1;
      context.beginPath();
      if (effect === 2) { context.moveTo(center, size * 0.38); context.lineTo(size * (index / (lines - 1)), size); }
      else { context.moveTo(0, phase * size); context.lineTo(size, (effect === 19 ? 1 - phase : phase) * size); }
      context.stroke();
      if (effect === 2) { context.beginPath(); context.moveTo(0, size * (0.44 + phase ** 2 * 0.56)); context.lineTo(size, size * (0.44 + phase ** 2 * 0.56)); context.stroke(); }
    }
  } else if ([5, 16, 18, 23, 25, 27].includes(effect)) {
    const count = effect === 18 || effect === 27 ? 9 : 13;
    const spacing = size / count;
    for (let y = 0; y < count; y += 1) for (let x = 0; x < count; x += 1) {
      const light = Math.sin(x * (2.41 + effect * 0.013) + y * (7.37 - effect * 0.043) + time * (effect === 23 ? 4.1 : 2.2));
      if (light < (effect === 25 ? 0.62 : -0.17)) continue;
      context.globalAlpha = Math.min(1, 0.26 + (light + 1) * 0.3 + treble * 0.25);
      context.fillStyle = (x + y) % 3 ? mid : high;
      const diameter = spacing * (effect === 18 ? 0.77 : 0.25 + (light + 1) * 0.2);
      const left = spacing * (x + 0.12), top = spacing * (y + 0.12);
      if (effect === 18 || effect === 23) context.fillRect(left, top, diameter, diameter);
      else { circle(left + spacing * 0.35, top + spacing * 0.35, diameter / 2); context.fill(); }
    }
    context.globalAlpha = 1;
  } else {
    const gradient = context.createLinearGradient(0, 0, size, size);
    gradient.addColorStop(0, low); gradient.addColorStop(0.57, mid); gradient.addColorStop(1, high);
    context.strokeStyle = gradient;
    context.lineWidth = effect === 11 ? 3.8 : effect === 24 ? 18 : effect === 21 ? 3 : 9;
    const lines = effect === 11 ? 1 : effect === 0 || effect === 21 ? 11 : 7;
    for (let index = 0; index < lines; index += 1) {
      context.globalAlpha = effect === 11 ? 1 : 0.31 + 0.64 * index / lines;
      context.beginPath();
      for (let x = 0; x <= size; x += size / 48) {
        const wobble = Math.sin(x / size * (effect === 21 ? 12 : 5.7 + effect * 0.08) + time * 1.4 + index * 0.53);
        const ripple = Math.sin(x / size * (effect === 11 ? 24 : 13) - time * 2.8 + index);
        const y = size * (effect === 11 ? 0.5 : (index + 0.5) / lines) + wobble * size * (0.028 + beam * 0.125) + ripple * size * (0.013 + mids * 0.048);
        if (effect === 22) context.lineTo(y, x); else context.lineTo(x, y);
      }
      context.stroke();
    }
    context.globalAlpha = 1;
  }
}

function canvasPath(points) {
  const path = new Path2D();
  points.forEach(([x, y], index) => { if (index === 0) path.moveTo(x, y); else path.lineTo(x, y); });
  path.closePath();
  return path;
}

function textureMesh(corners, width, height, size) {
  const inverse = inverseProjection(corners);
  const matrix = inverse && invertProjection(inverse);
  if (!matrix) return [];
  const project = ([x, y]) => {
    const w = matrix[2] * x + matrix[5] * y + matrix[8];
    return [width * (matrix[0] * x + matrix[3] * y + matrix[6]) / w,
      height * (matrix[1] * x + matrix[4] * y + matrix[7]) / w];
  };
  const pieces = [];
  const count = Math.abs(matrix[2]) + Math.abs(matrix[5]) < Math.abs(matrix[8]) * 0.005 ? 1 : 3;
  const step = 1 / count;
  for (let row = 0; row < count; row += 1) for (let col = 0; col < count; col += 1) {
    const u = col * step, v = row * step;
    const a = project([u, v]), b = project([u + step, v]);
    const c = project([u + step, v + step]), d = project([u, v + step]);
    const triangle = (origin, right, down, x, y, direction, vertices) => {
      const xx = (right[0] - origin[0]) / (size * step * direction);
      const xy = (right[1] - origin[1]) / (size * step * direction);
      const yx = (down[0] - origin[0]) / (size * step * direction);
      const yy = (down[1] - origin[1]) / (size * step * direction);
      const center = vertices.reduce(([px, py], [ax, ay]) => [px + ax / 3, py + ay / 3], [0, 0]);
      const clip = count === 1 ? null : canvasPath(vertices.map(point => {
        const dx = point[0] - center[0], dy = point[1] - center[1];
        const padding = 1 / Math.max(1, Math.hypot(dx, dy));
        return [point[0] + dx * padding, point[1] + dy * padding];
      }));
      pieces.push({ clip, transform: [xx, xy, yx, yy, origin[0] - (xx * x + yx * y) * size, origin[1] - (xy * x + yy * y) * size] });
    };
    triangle(a, b, d, u, v, 1, [a, b, d]);
    if (count > 1) triangle(c, d, b, u + step, v + step, -1, [c, d, b]);
  }
  return pieces;
}

function surfaceRatio(corners, outputAspect) {
  const edge = (a, b) => Math.hypot((corners[a][0] - corners[b][0]) * outputAspect, corners[a][1] - corners[b][1]);
  return (edge(0, 1) + edge(2, 3)) / (edge(1, 2) + edge(3, 0));
}

export function cityViews(scene, surfaces, outputAspect, effect = cityEffect) {
  const views = new Map();
  const layout = effect === aquariumEffect ? 'panels' : scene.city?.layout || defaultCity.layout;
  if (layout === 'fit' || !scene.surfaces.length) return views;
  const panels = surfaces.filter(surface => surface.effect === effect && !surface.edgeOnly && (effect !== cityEffect || !surface.city));
  if (panels.length < 2) return views;
  if (layout === 'wall') {
    const points = panels.flatMap(surface => surface.corners);
    const xs = points.map(point => point[0]), ys = points.map(point => point[1]);
    const left = Math.min(...xs), top = Math.min(...ys);
    const w = Math.max(...xs) - left, h = Math.max(...ys) - top;
    const view = { bounds: [left, top, w, h], horizon: 0.74, ratio: w * outputAspect / h, uv: [-left / w, -top / h, 1 / w, 1 / h] };
    for (const surface of panels) views.set(surface, view);
  } else {
    const center = (surface, axis) => surface.corners.reduce((sum, point) => sum + point[axis] / 4, 0);
    panels.sort((a, b) => center(a, 0) - center(b, 0) || center(a, 1) - center(b, 1));
    const ratios = panels.map(surface => surfaceRatio(surface.corners, outputAspect));
    const ratio = ratios.reduce((sum, width) => sum + width, 0);
    const horizon = panels.some(surface => surface.shape === 'disc') ? 0.67 : 0.75;
    let left = 0;
    for (const [index, surface] of panels.entries()) {
      const width = ratios[index] / ratio;
      views.set(surface, { ratio, horizon, uv: [left, 0, width, 1] });
      left += width;
    }
  }
  return views;
}

function sceneViews(scene, surfaces, outputAspect) {
  return new Map([
    ...cityViews(scene, surfaces, outputAspect),
    ...cityViews(scene, surfaces, outputAspect, aquariumEffect),
  ]);
}

function effectFor(surface, index, look) {
  return look && ![cityEffect, aquariumEffect].includes(surface.effect) ? look.effects[index % look.effects.length] : surface.effect;
}

function illustratedFrame(source, effect, surface, scene, time, view, colors, levels, sample, outputHeight) {
  const ratio = view?.ratio ?? surfaceRatio(surface.corners, aspectRatio(scene));
  return source(effects[effect].illustration, time * scene.speed, ratio, {
    city: surface.city || scene.city || defaultCity, seed: scene.seed, colors, levels, sample,
    scale: (view ? scene.sceneScale : surface.sceneScale ?? scene.sceneScale) ?? defaultSceneScale,
    horizon: view?.horizon ?? (surface.shape === 'disc' ? 0.66 : 0.75),
    detail: sample ? 270 : Math.min(artworkDetails[scene.artworkDetail] || artworkDetails.balanced, outputHeight * 1.35),
  });
}

export function createCanvasRenderer(canvas, outlineOf) {
  const context = canvas.getContext('2d', { alpha: false });
  const source = document.createElement('canvas');
  const size = 192;
  const illustration = createIllustrationSource();
  source.width = source.height = size;
  const paint = source.getContext('2d', { alpha: false });
  if (!context || !paint) throw new Error('Canvas graphics are unavailable on this display.');
  let meshes = new WeakMap();
  let imageUrl = '', artwork;
  return {
    setArtwork(url) {
      if (url === imageUrl) return;
      imageUrl = url;
      artwork = undefined;
      if (!url) return;
      const image = new Image();
      image.onload = () => { if (imageUrl === url) artwork = image; };
      image.onerror = () => { if (imageUrl === url) setTimeout(() => { if (imageUrl === url) imageUrl = ''; }, 1500); };
      image.src = url;
    },
    draw(scene, seconds, requestedHeight, illustrationTime = seconds, sample = false) {
      const height = Math.min(requestedHeight, 720);
      const width = Math.round(height * aspectRatio(scene));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        meshes = new WeakMap();
      }
      context.fillStyle = '#000';
      context.fillRect(0, 0, width, height);
      if (scene.mode === 'blackout') return;
      const look = scene.mode === 'effect' && scene.beatEvery ? beatScenes[scene.beatScene - 1] : null;
      const colors = palettes[look?.palette ?? scene.palette].colors;
      const levels = scene.levels.map(level => Math.min(1, level * scene.response));
      const surfaces = scene.surfaces.length ? scene.surfaces : [{ shape: 'square', corners: scene.corners, effect: scene.effect }];
      const views = scene.mode === 'effect' ? sceneViews(scene, surfaces, width / height) : new Map();
      for (const [index, surface] of surfaces.entries()) {
        const silhouette = canvasPath(outlineOf(surface).map(([x, y]) => [x * width, y * height]));
        if (scene.mode === 'grid') {
          context.fillStyle = '#253142'; context.fill(silhouette);
          context.strokeStyle = '#beff6e'; context.lineWidth = 2; context.stroke(silhouette);
          continue;
        }
        if (surface.edgeOnly) continue;
        const { corners } = surface;
        const effect = effectFor(surface, index, look);
        const view = views.get(surface);
        const illustrationFrame = effects[effect].illustration
          ? illustratedFrame(illustration, effect, surface, scene, illustrationTime, view, colors, levels, sample, requestedHeight).canvas : null;
        if (view?.bounds) {
          const [x, y, w, h] = view.bounds;
          context.save();
          context.clip(silhouette);
          context.globalAlpha = scene.brightness * (surface.brightness ?? 1);
          context.drawImage(illustrationFrame, x * width, y * height, w * width, h * height);
          context.restore();
          continue;
        }
        if (!meshes.has(corners)) meshes.set(corners, textureMesh(corners, width, height, 1));
        const [left, , w] = view?.uv ?? [0, 0, 1, 1];
        if (!illustrationFrame) drawCanvasEffect(paint, size, effect, seconds * scene.speed + index * 0.22 + scene.seed * 0.015, colors, levels, artwork);
        context.save();
        context.clip(silhouette);
        context.globalAlpha = scene.brightness * (surface.brightness ?? 1);
        for (const { clip, transform } of meshes.get(corners)) {
          context.save();
          if (clip) context.clip(clip);
          context.setTransform(...transform);
          if (illustrationFrame) context.drawImage(illustrationFrame, left * illustrationFrame.width, 0,
            w * illustrationFrame.width, illustrationFrame.height, 0, 0, 1, 1);
          else context.drawImage(source, 0, 0, 1, 1);
          context.restore();
        }
        context.restore();
      }
    },
  };
}

function shader(gl, type, source) {
  const compiled = gl.createShader(type);
  gl.shaderSource(compiled, source);
  gl.compileShader(compiled);
  if (!gl.getShaderParameter(compiled, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(compiled));
  return compiled;
}

function colorVector(hex) {
  return [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16) / 255);
}

const colorVectors = palettes.map(palette => palette.colors.map(colorVector));

export function drawCornerGuides(canvas, scene) {
  const visible = scene.guides && scene.mode !== 'blackout' && scene.scanPattern === 'off';
  canvas.hidden = !visible;
  if (!visible) return;
  const { width, height } = canvas.getBoundingClientRect();
  if (!width || !height) return;
  const scale = Math.min(2, devicePixelRatio || 1);
  const pixelWidth = Math.round(width * scale);
  const pixelHeight = Math.round(height * scale);
  if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
  if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
  const context = canvas.getContext('2d');
  context.setTransform(scale, 0, 0, scale, 0, 0);
  context.clearRect(0, 0, width, height);
  const surface = scene.surfaces[Math.min(scene.guideSurface, scene.surfaces.length - 1)];
  const points = (surface?.corners || scene.corners).map(([x, y]) => [x * width, y * height]);
  const center = points.reduce(([x, y], point) => [x + point[0] / 4, y + point[1] / 4], [0, 0]);
  const size = Math.max(10, Math.min(19, Math.min(width, height) * 0.025));
  context.lineJoin = 'round';
  context.lineCap = 'round';
  function stroke(color, thickness) {
    context.strokeStyle = '#0a0b0c';
    context.lineWidth = thickness + 4;
    context.stroke();
    context.strokeStyle = color;
    context.lineWidth = thickness;
    context.stroke();
  }
  context.beginPath();
  points.forEach(([x, y], index) => index ? context.lineTo(x, y) : context.moveTo(x, y));
  context.closePath();
  context.setLineDash(surface && surface.shape !== 'square' ? [8, 8] : []);
  stroke('#f5f7ff', 2);
  context.setLineDash([]);
  points.forEach(([x, y], index) => {
    const focused = index === scene.guideCorner;
    const color = focused ? '#e1ff40' : '#fff';
    const radius = size * (focused ? 1.14 : 1);
    context.beginPath();
    context.arc(x, y, radius * 0.56, 0, Math.PI * 2);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      context.moveTo(x + dx * radius * 0.27, y + dy * radius * 0.27);
      context.lineTo(x + dx * radius, y + dy * radius);
    }
    stroke(color, focused ? 3 : 2);
    const labelRadius = Math.max(10, size * 0.7);
    const dx = center[0] - x;
    const dy = center[1] - y;
    const distance = Math.hypot(dx, dy) || 1;
    const labelX = Math.max(labelRadius + 4, Math.min(width - labelRadius - 4, x - dx / distance * size * 2.1));
    const labelY = Math.max(labelRadius + 4, Math.min(height - labelRadius - 4, y - dy / distance * size * 2.1));
    context.beginPath();
    context.arc(labelX, labelY, labelRadius, 0, Math.PI * 2);
    context.fillStyle = color;
    context.fill();
    context.strokeStyle = '#0a0b0c';
    context.lineWidth = 2.5;
    context.stroke();
    context.fillStyle = '#101113';
    context.font = 'bold ' + Math.round(labelRadius * 1.28) + 'px system-ui';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(String(index + 1), labelX, labelY + 1);
  });
}

export function createRenderer(canvas) {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false });
  if (!gl) throw new Error('WebGL is unavailable. Enable graphics acceleration in your browser.');
  const program = gl.createProgram();
  gl.attachShader(program, shader(gl, gl.VERTEX_SHADER, vertexSource));
  gl.attachShader(program, shader(gl, gl.FRAGMENT_SHADER, fragmentSource));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, 'position');
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
  const locations = Object.fromEntries(
    ['transform', 'time', 'seed', 'brightness', 'aspect', 'surfaceAspect', 'lowColor', 'midColor', 'highColor', 'sound', 'effect', 'mode', 'scan', 'scanGain', 'shape', 'pictureArt', 'hasPictureArt', 'illustration', 'illustrationMapping', 'illustrationView']
      .map(name => [name, gl.getUniformLocation(program, name)]),
  );
  locations.mask = gl.getUniformLocation(program, 'mask[0]');
  locations.maskLength = gl.getUniformLocation(program, 'maskLength');
  const transforms = new WeakMap();
  const masks = new WeakMap();
  const artworkTexture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, artworkTexture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.uniform1i(locations.pictureArt, 0);
  gl.uniform1i(locations.illustration, 1);
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.activeTexture(gl.TEXTURE0);
  const illustration = createIllustrationSource();
  const uploaded = new Map();
  function useIllustration(frame) {
    gl.activeTexture(gl.TEXTURE1);
    let entry = uploaded.get(frame);
    if (!entry) {
      let pixels = frame.canvas.width * frame.canvas.height +
        [...uploaded.keys()].reduce((sum, item) => sum + item.canvas.width * item.canvas.height, 0);
      while (uploaded.size && (uploaded.size >= 18 || pixels > 9_000_000)) {
        const oldest = uploaded.keys().next().value;
        gl.deleteTexture(uploaded.get(oldest).texture);
        uploaded.delete(oldest);
        pixels -= oldest.canvas.width * oldest.canvas.height;
      }
      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, frame.canvas);
      entry = { texture, version: frame.version };
      uploaded.set(frame, entry);
    } else {
      gl.bindTexture(gl.TEXTURE_2D, entry.texture);
      if (entry.version !== frame.version) {
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, frame.canvas);
        entry.version = frame.version;
      }
    }
    gl.activeTexture(gl.TEXTURE0);
  }
  let artworkUrl = '', artworkReady = false, retryArtworkAt = Infinity, artworkRetries = 0;
  gl.clearColor(0, 0, 0, 1);
  return {
    setArtwork(url) {
      if (url !== artworkUrl) {
        artworkUrl = url;
        artworkReady = false;
        artworkRetries = 0;
        retryArtworkAt = 0;
      }
      if (!url || artworkReady || performance.now() < retryArtworkAt || artworkRetries >= 4) return;
      artworkRetries += 1;
      retryArtworkAt = Infinity;
      const image = new Image();
      image.onload = () => {
        if (artworkUrl !== url) return;
        gl.bindTexture(gl.TEXTURE_2D, artworkTexture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
        artworkReady = true;
      };
      image.onerror = () => { if (artworkUrl === url) retryArtworkAt = performance.now() + 1400; };
      image.src = url;
    },
    draw(scene, time, height, illustrationTime = time, sample = false) {
      if (gl.isContextLost()) throw new Error('Projector WebGL context lost.');
      const width = Math.round(height * aspectRatio(scene));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      gl.viewport(0, 0, width, height);
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (scene.mode === 'blackout') return;
      gl.uniform1f(locations.aspect, aspectRatio(scene));
      const outline = scene.scanPattern === 'outline';
      const scan = outline ? 0 : Math.max(0, projectionPatterns.indexOf(scene.scanPattern));
      gl.uniform1i(locations.scan, scan);
      gl.uniform1f(locations.scanGain, scene.scanGain ?? 1);
      if (scan) {
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        gl.flush();
        return;
      }
      const liveScene = scene.mode === 'effect' && !outline && scene.beatEvery ? beatScenes[scene.beatScene - 1] : null;
      const [low, middle, high] = colorVectors[liveScene?.palette ?? scene.palette];
      gl.uniform1i(locations.hasPictureArt, artworkReady ? 1 : 0);
      gl.uniform1f(locations.time, time * scene.speed);
      gl.uniform3fv(locations.lowColor, low);
      gl.uniform3fv(locations.midColor, middle);
      gl.uniform3fv(locations.highColor, high);
      const levels = scene.levels.map(level => Math.min(1, level * scene.response));
      gl.uniform3fv(locations.sound, levels);
      gl.uniform1i(locations.mode, outline ? 3 : { effect: 0, grid: 1, blackout: 2 }[scene.mode]);
      gl.enable(gl.SCISSOR_TEST);
      const surfaces = outline ? scene.scanPreview : scene.surfaces.length ? scene.surfaces : [{ corners: scene.corners, effect: scene.effect }];
      const showArt = scene.mode === 'effect' && !outline;
      const views = showArt ? sceneViews(scene, surfaces, width / height) : new Map();
      for (const [index, surface] of surfaces.entries()) {
        const { corners } = surface;
        if (showArt && surface.edgeOnly) continue;
        const effect = effectFor(surface, index, liveScene);
        if (!transforms.has(corners)) transforms.set(corners, inverseProjection(corners));
        const matrix = transforms.get(corners);
        if (!matrix) continue;
        const minX = Math.floor(Math.min(...corners.map(point => point[0])) * width);
        const maxX = Math.ceil(Math.max(...corners.map(point => point[0])) * width);
        const minY = Math.floor((1 - Math.max(...corners.map(point => point[1]))) * height);
        const maxY = Math.ceil((1 - Math.min(...corners.map(point => point[1]))) * height);
        gl.scissor(minX, minY, maxX - minX, maxY - minY);
        gl.uniformMatrix3fv(locations.transform, false, matrix);
        gl.uniform1f(locations.seed, scene.seed + index * 3);
        gl.uniform1f(locations.brightness, scene.brightness * (surface.brightness ?? 1));
        if (effect === 8 || effect === 9) gl.uniform1f(locations.surfaceAspect, surfaceRatio(corners, width / height));
        const view = views.get(surface);
        if (showArt && effects[effect].illustration) {
          const colors = palettes[liveScene?.palette ?? scene.palette].colors;
          useIllustration(illustratedFrame(illustration, effect, surface, scene, illustrationTime, view, colors, levels, sample, height));
          gl.uniform1i(locations.illustrationMapping, view?.bounds ? 2 : 1);
          gl.uniform4fv(locations.illustrationView, view?.uv ?? [0, 0, 1, 1]);
        } else gl.uniform1i(locations.illustrationMapping, 0);
        gl.uniform1i(locations.effect, effect);
        const shape = surface.shape === 'polygon' ? 2 : surface.shape === 'disc' ? 1 : 0;
        gl.uniform1i(locations.shape, shape);
        if (shape === 2) {
          if (!masks.has(surface.mask)) masks.set(surface.mask, new Float32Array([surface.mask.at(-1), ...surface.mask].flat()));
          gl.uniform1i(locations.maskLength, surface.mask.length);
          gl.uniform2fv(locations.mask, masks.get(surface.mask));
        }
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      gl.disable(gl.SCISSOR_TEST);
      if (outline) gl.flush();
    },
    close() { gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}
