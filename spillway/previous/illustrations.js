import { cityWeatherState, resolveCity } from './city-context.js';

const pi = Math.PI;
const tau = 2 * pi;
const mod = (value, base) => (value % base + base) % base;

function seeded(seed, salt = 0) {
  let bits = Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(salt, 0x85ebca6b);
  bits = Math.imul(bits ^ bits >>> 16, 0x7feb352d);
  return ((bits ^ bits >>> 15) >>> 0) / 4294967296;
}

function hashText(value) {
  let key = 0;
  for (const letter of value.toLowerCase()) key = Math.imul(31, key) + letter.codePointAt(0) | 0;
  return key;
}

function polygon(ctx, color, points) {
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (const point of points.slice(1)) ctx.lineTo(...point);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

function line(ctx, color, weight, points) {
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (const point of points.slice(1)) ctx.lineTo(...point);
  ctx.strokeStyle = color;
  ctx.lineWidth = weight;
  ctx.stroke();
}

function dot(ctx, color, x, y, radius) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, tau);
  ctx.fillStyle = color;
  ctx.fill();
}

function gradient(ctx, height, colors) {
  const fill = ctx.createLinearGradient(0, 0, 0, height);
  colors.forEach((color, index) => fill.addColorStop(index / (colors.length - 1), color));
  return fill;
}

const cityPalettes = {
  midnight: { sky: ['#101632', '#2b3663', '#645579'], distant: '#30395a', middle: '#485275',
    wall: ['#293758', '#3f4775', '#315574', '#57496e'], edge: '#7a7699', lit: '#ffdba0', street: '#182942', water: '#223b5b', glow: '#ff997e' },
  sunset: { sky: ['#252359', '#ad577f', '#f6a474'], distant: '#625382', middle: '#856385',
    wall: ['#473653', '#68475f', '#474869', '#685679'], edge: '#bd8896', lit: '#ffe3b1', street: '#29243f', water: '#4a3a61', glow: '#ffb66d' },
  daylight: { sky: ['#367caa', '#76adc0', '#fbd8a8'], distant: '#637f9a', middle: '#688da4',
    wall: ['#4c6888', '#697c8e', '#416d77', '#9a737f'], edge: '#bdacaa', lit: '#ffe7ac', street: '#41536b', water: '#377d96', glow: '#ffbb84' },
};

const landmarks = [
  { names: /indianapolis/, name: 'MONUMENT CIRCLE', kind: 'monument' },
  { names: /chicago/, name: 'THE LOOP', kind: 'spires', terrain: 'waterfront' },
  { names: /new york|brooklyn|manhattan/, name: 'EAST RIVER', kind: 'bridge', terrain: 'waterfront' },
  { names: /san francisco|oakland/, name: 'BAY CROSSING', kind: 'bridge', terrain: 'waterfront' },
  { names: /seattle/, name: 'SEATTLE CENTER', kind: 'needle', terrain: 'hills' },
  { names: /los angeles|hollywood/, name: 'OBSERVATORY', kind: 'dome', terrain: 'hills' },
  { names: /st\.? louis|saint louis/, name: 'RIVERFRONT', kind: 'arch', terrain: 'waterfront' },
  { names: /toronto/, name: 'LAKE ONTARIO', kind: 'needle', terrain: 'waterfront' },
  { names: /london/, name: 'WESTMINSTER', kind: 'clock', terrain: 'waterfront' },
  { names: /paris/, name: 'CHAMP DE MARS', kind: 'tower' },
  { names: /sydney/, name: 'THE HARBOUR', kind: 'sails', terrain: 'waterfront' },
  { names: /denver|salt lake city|pittsburgh|asheville/, name: 'THE OVERLOOK', kind: 'dome', terrain: 'hills' },
];

const storefronts = ['RECORDS', 'NIGHT OWL DINER', 'ARCADE', 'FLOWERS', 'BOOKS', 'BIKE SHOP',
  'LATE SHOW', 'NIGHT MARKET', 'BAKERY', 'CORNER RADIO', 'BOTANICA', 'MUSIC HALL', 'COFFEE', 'PHOTO LAB'];

const holidaySigns = {
  winter: 'WINTER LIGHTS', halloween: 'AFTER DARK', newyear: 'HAPPY NEW YEAR', spring: 'IN BLOOM', celebration: 'CITY CELEBRATION',
};

function sign(ctx, title, x, y, width, font, fill, ink) {
  ctx.fillStyle = fill;
  ctx.fillRect(x, y, width, font + 5);
  ctx.font = '700 ' + font + 'px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = ink;
  ctx.fillText(title, x + width / 2, y + (font + 5) / 2, width - 6);
}

function landmark(ctx, kind, x, base, colors) {
  ctx.save();
  ctx.translate(x, base);
  const shade = colors.wall[0], edge = colors.edge;
  ctx.fillStyle = shade;
  if (kind === 'bridge') {
    ctx.fillRect(-9, -136, 8, 136);
    ctx.fillRect(43, -136, 8, 136);
    ctx.fillRect(-71, -45, 181, 8);
    ctx.beginPath();
    ctx.moveTo(-68, -45); ctx.quadraticCurveTo(-24, -61, -5, -136);
    ctx.quadraticCurveTo(21, -14, 47, -136); ctx.quadraticCurveTo(68, -64, 107, -45);
    ctx.strokeStyle = edge; ctx.lineWidth = 2; ctx.stroke();
    for (let dx = -60; dx < 100; dx += 11) {
      const height = 42 + Math.max(0, 79 - 2.7 * Math.min(Math.abs(dx - 47), Math.abs(dx + 5)));
      line(ctx, edge, 0.8, [[dx, -45], [dx, -height]]);
    }
  } else if (kind === 'arch') {
    ctx.beginPath(); ctx.moveTo(-55, 0); ctx.bezierCurveTo(-27, -183, 27, -183, 55, 0);
    ctx.strokeStyle = edge; ctx.lineWidth = 8; ctx.stroke();
    ctx.strokeStyle = shade; ctx.lineWidth = 4; ctx.stroke();
  } else if (kind === 'dome') {
    ctx.fillRect(-52, -46, 104, 46);
    ctx.beginPath(); ctx.arc(0, -45, 41, pi, tau); ctx.fill();
    line(ctx, edge, 2, [[-47, -45], [47, -45]]);
    for (let dx = -36; dx <= 36; dx += 12) line(ctx, edge, 2, [[dx, -40], [dx, -1]]);
  } else if (kind === 'needle') {
    polygon(ctx, shade, [[-12, 0], [-3, -103], [-22, -110], [-24, -119], [23, -119], [19, -109], [4, -103], [13, 0]]);
    line(ctx, edge, 2, [[0, -150], [0, -119]]);
    line(ctx, colors.lit, 2, [[-20, -117], [21, -117]]);
  } else if (kind === 'sails') {
    polygon(ctx, shade, [[-54, 0], [-61, -26], [-29, -98], [-10, -39], [13, -124], [34, -37], [50, -81], [67, -27], [66, 0]]);
    line(ctx, edge, 2, [[-61, -26], [66, -26]]);
  } else if (kind === 'tower') {
    polygon(ctx, shade, [[-43, 0], [-15, -61], [-4, -139], [-2, -150], [2, -150], [4, -139], [15, -61], [43, 0], [25, 0], [16, -31], [-16, -31], [-25, 0]]);
    for (const [half, height] of [[23, -45], [13, -83], [7, -118]]) line(ctx, colors.lit, 2, [[-half, height], [half, height]]);
  } else {
    const monument = kind === 'monument', clock = kind === 'clock';
    const half = monument ? 10 : clock ? 13 : 19;
    ctx.fillRect(-half, -119, half * 2, 119);
    ctx.fillRect(-half - 13, -15, half * 2 + 26, 15);
    polygon(ctx, shade, [[-half - 3, -118], [0, -155], [half + 3, -118]]);
    if (kind === 'spires') {
      line(ctx, edge, 2, [[-8, -119], [-8, -157]]);
      line(ctx, edge, 2, [[8, -119], [8, -163]]);
    }
    line(ctx, edge, 2, [[-half + 3, -112], [-half + 3, -16]]);
    if (clock) dot(ctx, colors.lit, 0, -99, 7);
    if (monument) {
      dot(ctx, colors.lit, 0, -145, 3);
      line(ctx, colors.lit, 1.5, [[-3, -143], [3, -147]]);
    }
  }
  ctx.restore();
}

function skyline(ctx, width, base, scroll, seed, color, size, hills) {
  const start = Math.floor(scroll / size);
  ctx.fillStyle = color;
  ctx.fillRect(0, base, width, 30);
  for (let index = start - 2; index < start + width / size + 2; index += 1) {
    const x = index * size - scroll;
    const high = 8 + seeded(index + seed, 5) * (hills ? 105 : 83);
    if (hills) polygon(ctx, color, [[x - size, base], [x + size * 0.5, base - high], [x + size * 2, base]]);
    else {
      const w = size * (0.55 + seeded(index + seed, 7) * 0.43);
      ctx.fillRect(x, base - high, w, high + 1);
      if (index % 4 === 0) ctx.fillRect(x + w * 0.28, base - high - 7, w * 0.44, 8);
    }
  }
}

function streetBlock(ctx, x, base, index, seed, colors, detail, city, local, atmosphere) {
  const key = index + seed;
  const width = 97, height = 43 + Math.floor(seeded(key, 5) * 64);
  const wall = colors.wall[Math.floor(seeded(key, 9) * colors.wall.length)];
  const top = base - height;
  const district = Math.floor(index / 9);
  if (mod(index, 9) === 1 + Math.floor(seeded(district + seed, 41) * 6)) {
    landmark(ctx, local?.kind || 'clock', x + 50, base, colors);
    sign(ctx, local?.name || city || 'TOWN SQUARE', x + 5, base - 16, 94, 8, colors.street, colors.lit);
    return;
  }
  ctx.fillStyle = wall;
  ctx.fillRect(x + 2, top, width, height);
  polygon(ctx, colors.street, [[x + width - 8, top - 5], [x + width + 7, top + 4], [x + width + 7, base], [x + width - 8, base]]);
  const roof = seeded(key, 12);
  if (roof > 0.7) {
    polygon(ctx, colors.street, [[x - 1, top], [x + 37, top - 26], [x + width - 2, top]]);
    ctx.fillStyle = wall; ctx.fillRect(x + 47, top - 23, 19, 10);
  } else if (roof > 0.44) {
    ctx.fillStyle = wall;
    ctx.fillRect(x + 10, top - 9, 72, 11);
    ctx.fillRect(x + 27, top - 17, 40, 9);
    ctx.fillRect(x + 43, top - 23, 9, 8);
  } else if (roof > 0.26) {
    ctx.fillStyle = colors.street;
    for (let dx = 8; dx < 83; dx += 26) polygon(ctx, colors.street, [[x + dx, top], [x + dx, top - 12], [x + dx + 24, top]]);
  }
  line(ctx, colors.edge, 2, [[x, top], [x + width - 8, top]]);
  for (let y = top + 10, row = 0; y < base - 27; y += 15, row += 1) {
    for (let column = 0; column < 5; column += 1) {
      const left = x + 10 + column * 16;
      ctx.fillStyle = seeded(key, 20 + row * 8 + column) > 0.34 ? colors.lit : colors.street;
      ctx.fillRect(left, y, 7 + (key & 1), 9);
      ctx.fillStyle = wall;
      ctx.fillRect(left + 3, y, 1, 9);
    }
  }
  const note = atmosphere.event || holidaySigns[atmosphere.season];
  const title = mod(index, 7) === 4 && note ? note.toUpperCase() :
    storefronts[Math.floor(seeded(key, 84) * storefronts.length)];
  sign(ctx, title, x + 6, base - 26, 82, 8, colors.street, mod(index, 3) === 0 ? colors.glow : colors.lit);
  ctx.fillStyle = colors.lit;
  ctx.fillRect(x + 13, base - 11, 24, 8);
  ctx.fillRect(x + 48, base - 11, 30, 8);
  if (detail === 'halloween') {
    for (const dx of [8, 86]) {
      dot(ctx, '#ff924e', x + dx, base - 3, 4.2);
      line(ctx, colors.street, 1.5, [[x + dx - 2, base - 3], [x + dx + 2, base - 3]]);
    }
  } else if (detail === 'winter' || detail === 'spring' || atmosphere.event) {
    for (let lamp = 0; lamp < 6; lamp += 1) {
      const dx = 8 + lamp * 15, y = top + 3 + Math.sin(lamp * pi / 5) * 4;
      dot(ctx, lamp % 2 ? '#ff9db5' : '#b0ecd2', x + dx, y, detail === 'spring' ? 3.1 : 1.9);
    }
    if (detail === 'winter' && atmosphere.weather === 'snow') line(ctx, '#e4daec', 2.8, [[x + 1, top - 1], [x + width - 8, top - 1]]);
  }
}

function cityAtmosphere(ctx, width, height, time, weather, theme, colors) {
  if (weather === 'clouds' || weather === 'fog' || weather === 'storm') {
    for (let index = 0; index < 4; index += 1) {
      const x = mod(index * 214 + time * (3 + index * 0.8), width + 230) - 115;
      const y = weather === 'fog' ? height * (0.53 + index * 0.09) : 37 + index * 22;
      ctx.fillStyle = weather === 'fog' ? '#b6cadc2e' : '#a7abca42';
      ctx.beginPath();
      ctx.ellipse(x, y, 113, weather === 'fog' ? 15 : 12, 0, 0, tau);
      ctx.fill();
    }
  }
  if (weather === 'rain' || weather === 'storm' || weather === 'snow') {
    const snow = weather === 'snow';
    ctx.beginPath();
    for (let index = 0; index < Math.ceil(width / 9); index += 1) {
      const x = mod(index * 59 + time * (snow ? 8 : 36) + Math.sin(index * 7 + time) * 8, width + 22) - 10;
      const y = mod(index * 31 + time * ((snow ? 16 : 175) + seeded(index, 12) * (snow ? 16 : 90)), height);
      if (snow) { ctx.moveTo(x + 1.5, y); ctx.arc(x, y, 1.5, 0, tau); }
      else { ctx.moveTo(x, y); ctx.lineTo(x - 4, y + 12); }
    }
    ctx.fillStyle = '#f9e6f0b8';
    ctx.strokeStyle = '#bac9f184';
    ctx.lineWidth = 1;
    if (snow) ctx.fill(); else ctx.stroke();
  }
  if (theme === 'newyear' || theme === 'celebration') {
    for (let firework = 0; firework < 3; firework += 1) {
      const phase = mod(time + firework * 1.4, 5.3);
      if (phase > 2.7) continue;
      const cycle = Math.floor((time + firework * 1.4) / 5.3);
      const x = width * (0.16 + (firework + seeded(cycle, firework + 1)) * 0.22);
      const y = height * (0.15 + seeded(cycle, 20 + firework) * 0.19);
      ctx.globalAlpha = 0.72 * (1 - phase / 2.7);
      for (let point = 0; point < 21; point += 1) {
        const angle = (point + firework) * tau / 21;
        const radius = phase * (16 + seeded(point, 8) * 12);
        dot(ctx, point % 3 ? colors.lit : colors.glow, x + radius * Math.cos(angle), y + radius * Math.sin(angle), 1.5);
      }
      ctx.globalAlpha = 1;
    }
  }
}

function drawCity(ctx, width, height, time, seed, config, atmosphere, horizon) {
  const colors = cityPalettes[atmosphere.look];
  const city = config.name.toUpperCase();
  const local = landmarks.find(item => item.names.test(config.name.toLowerCase()));
  const terrain = config.terrain === 'auto' ? local?.terrain || 'downtown' : config.terrain;
  const key = hashText(config.name + config.country) + seed;
  const waterfront = terrain === 'waterfront', hills = terrain === 'hills';
  const base = height * (horizon - (waterfront ? 0.05 : 0));
  const sunX = width * (0.7 + 0.05 * Math.sin(time * 0.008));
  ctx.fillStyle = gradient(ctx, height, colors.sky);
  ctx.fillRect(0, 0, width, height);
  if (atmosphere.look === 'midnight') {
    for (let i = 0; i < Math.max(36, width / 8); i += 1) {
      const x = mod(seeded(i + key, 2) * width - time * 0.8, width);
      const y = seeded(i + key, 3) * height * 0.53;
      dot(ctx, i % 6 === 0 ? '#ffe1b9' : '#a9b5d7', x, y, i % 9 === 0 ? 1.35 : 0.7);
    }
  }
  dot(ctx, colors.glow + '27', sunX, height * 0.29, 38);
  dot(ctx, atmosphere.look === 'sunset' ? '#ffcd88' : '#f7e4bb', sunX, height * 0.29, 28);
  skyline(ctx, width, base - 23, time * 3.4, key, colors.distant, 29, hills);
  skyline(ctx, width, base - 9, time * 8.5, key + 700, colors.middle, 38, false);
  ctx.fillStyle = colors.street;
  ctx.fillRect(0, base - 4, width, height - base + 4);
  const scroll = time * 21;
  const block = 106;
  const first = Math.floor(scroll / block);
  for (let index = first - 1; index < first + width / block + 2; index += 1) {
    const x = index * block - scroll;
    streetBlock(ctx, x, base, index, key, colors, atmosphere.season, city, local, atmosphere);
  }
  ctx.fillStyle = colors.edge;
  ctx.fillRect(0, base, width, 2);
  if (waterfront) {
    ctx.fillStyle = colors.water;
    ctx.fillRect(0, base + 25, width, height - base - 25);
    for (let index = 0; index < width / 8; index += 1) {
      const x = mod(index * 37 - time * 15, width), y = base + 29 + seeded(index + key, 13) * (height - base - 30);
      ctx.fillStyle = index % 7 === 0 ? colors.glow + '9a' : colors.edge + '62';
      ctx.fillRect(x, y, 4 + seeded(index, 21) * 22, 1.5);
    }
  } else {
    for (let x = -mod(scroll, 38); x < width; x += 38) line(ctx, colors.edge + '95', 1, [[x, base + 28], [x + 20, base + 28]]);
  }
  for (let i = 0; i < 3; i += 1) {
    const x = mod(time * (31 + i * 6) + i * 197, width + 125) - 65;
    const y = base + (i % 2 ? 17 : 7);
    const tram = i === 0;
    ctx.fillStyle = tram ? colors.glow : i === 1 ? '#aabfd4' : '#b8a0d0';
    ctx.fillRect(x, y, tram ? 48 : 22, tram ? 11 : 7);
    ctx.fillStyle = colors.street;
    for (let wx = 4; wx < (tram ? 43 : 20); wx += 8) ctx.fillRect(x + wx, y + 2, 5, 3);
    dot(ctx, colors.lit, x + (tram ? 47 : 21), y + 4, 2);
  }
  cityAtmosphere(ctx, width, height, time, atmosphere.weather, atmosphere.season, colors);
}

function moonCoast(ctx, width, height, time) {
  ctx.fillStyle = gradient(ctx, height, ['#131d43', '#374c78', '#d48693']);
  ctx.fillRect(0, 0, width, height);
  const high = height * 0.66;
  dot(ctx, '#ffeebe35', width * 0.68, height * 0.31, 52);
  dot(ctx, '#ffdda4', width * 0.68, height * 0.31, 43);
  polygon(ctx, '#252544', [[0, high], [0, high - 38], [width * 0.15, high - 19], [width * 0.27, high - 49], [width * 0.38, high - 8], [width, high]]);
  ctx.fillStyle = gradient(ctx, height, ['#221e44', '#417695', '#3c5e8b']);
  ctx.fillRect(0, high, width, height - high);
  for (let i = 0; i < 83; i += 1) {
    const x = mod(seeded(i, 2) * width + time * (3 + seeded(i, 8) * 5), width);
    const y = high + seeded(i, 3) * (height - high), reflection = Math.abs(x / width - 0.68) < 0.1 + (y - high) / height;
    ctx.fillStyle = reflection ? '#ffc48ba6' : '#90c6d266';
    ctx.fillRect(x, y, 4 + seeded(i, 5) * 24, 1.6);
  }
  const boat = mod(time * 12, width + 98) - 49;
  polygon(ctx, '#192137', [[boat - 15, high + 24], [boat + 34, high + 24], [boat + 22, high + 30], [boat - 5, high + 30]]);
  polygon(ctx, '#fbd1ac', [[boat + 10, high - 19], [boat + 10, high + 19], [boat - 9, high + 19]]);
}

function desertSignal(ctx, width, height, time) {
  ctx.fillStyle = gradient(ctx, height, ['#391e47', '#a04453', '#f6b272']);
  ctx.fillRect(0, 0, width, height);
  dot(ctx, '#ffcf8a', width * 0.53, height * 0.48, 51);
  for (let layer = 0; layer < 4; layer += 1) {
    const points = [[0, height]];
    for (let x = 0; x <= width + 12; x += 10) {
      const phase = (x + time * (0.8 + layer * 1.3)) * (0.013 - layer * 0.001);
      points.push([x, height * (0.53 + 0.11 * layer) + 22 * Math.sin(phase + layer) + 8 * Math.sin(phase * 2.9)]);
    }
    points.push([width, height]);
    polygon(ctx, ['#9e4a62', '#72394e', '#583350', '#33243e'][layer], points);
  }
  const x = width * 0.77, y = height * 0.65;
  line(ctx, '#e4a080', 2, [[x - 14, y + 58], [x, y - 42], [x + 14, y + 58]]);
  for (let i = 0; i < 3; i += 1) {
    const r = mod(time * 22 + i * 25, 75);
    ctx.beginPath(); ctx.arc(x, y - 42, r, -pi * 0.8, -pi * 0.2);
    ctx.strokeStyle = '#ffd7ab'; ctx.globalAlpha = 1 - r / 75; ctx.stroke();
  }
  ctx.globalAlpha = 1;
  dot(ctx, '#ffe2a8', x, y - 42, 3);
}

function deepCurrent(ctx, width, height, time) {
  ctx.fillStyle = gradient(ctx, height, ['#17465e', '#123753', '#090f35']);
  ctx.fillRect(0, 0, width, height);
  for (let index = 0; index < 7; index += 1) {
    const x = width * seeded(index + 2, 8) + Math.sin(time * 0.3 + index) * 28;
    polygon(ctx, '#63e3cb12', [[x, 0], [x + 19, 0], [x + 145, height], [x + 81, height]]);
  }
  for (let index = 0; index < 7; index += 1) {
    const x = mod(seeded(index, 3) * width + time * (7 + index * 1.7), width + 90) - 45;
    const y = height * (0.26 + seeded(index, 5) * 0.55) + Math.sin(time + index) * 5;
    const s = 0.57 + seeded(index, 9) * 0.7, color = ['#69e3d0', '#97bcff', '#d59cf0'][index % 3];
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
    ctx.beginPath(); ctx.ellipse(0, 0, 21, 9, 0, 0, tau);
    ctx.fillStyle = color + 'b5'; ctx.fill();
    polygon(ctx, color + '80', [[-15, 0], [-32, -12], [-29, 11]]);
    dot(ctx, '#12304a', 12, -1, 1.8);
    ctx.restore();
  }
  for (let i = 0; i < 42; i += 1) {
    dot(ctx, '#b3f9e35e', seeded(i, 31) * width, mod(seeded(i, 22) * height - time * 12, height), 1 + i % 3);
  }
}

function emberGarden(ctx, width, height, time, levels) {
  ctx.fillStyle = gradient(ctx, height, ['#241932', '#391942', '#141629']);
  ctx.fillRect(0, 0, width, height);
  for (let i = 0; i < Math.ceil(width / 24); i += 1) {
    const x = i * 25 + 11, y = height * (0.43 + seeded(i, 9) * 0.42);
    const sway = Math.sin(time * 1.1 + i * 3.1) * 11, top = x + sway;
    ctx.beginPath(); ctx.moveTo(x, height); ctx.quadraticCurveTo(x - sway * 1.3, y + 36, top, y);
    ctx.strokeStyle = i % 2 ? '#7c8f6a' : '#9e827a'; ctx.lineWidth = 1.75; ctx.stroke();
    const radius = 5 + seeded(i, 15) * 10 + levels[0] * 3;
    const color = ['#f39186', '#ffba7f', '#e49cd5', '#fa756d'][i % 4];
    for (let petal = 0; petal < 5; petal += 1) {
      const angle = petal * tau / 5 + time * 0.14 + i;
      dot(ctx, color + 'c5', top + Math.cos(angle) * radius * 0.58, y + Math.sin(angle) * radius * 0.58, radius * 0.48);
    }
    dot(ctx, '#ffdb8c', top, y, 2.6);
  }
  for (let i = 0; i < 34; i += 1) {
    const x = mod(seeded(i, 23) * width + time * 11, width);
    const y = height - mod(seeded(i, 35) * height + time * (13 + seeded(i, 2) * 22), height);
    dot(ctx, i % 4 ? '#f9b348aa' : '#ffdfb8', x, y, i % 4 ? 1 : 2);
  }
}

function cassetteDeck(ctx, width, height, time, levels) {
  ctx.fillStyle = gradient(ctx, height, ['#29264b', '#201936', '#11172c']);
  ctx.fillRect(0, 0, width, height);
  const w = Math.min(width * 0.86, 368), h = height * 0.63, left = (width - w) / 2, top = height * 0.23;
  ctx.fillStyle = '#d69274';
  ctx.fillRect(left, top, w, h);
  ctx.fillStyle = '#563f58';
  ctx.fillRect(left + 5, top + 5, w - 10, h - 10);
  ctx.fillStyle = '#efb88b';
  ctx.fillRect(left + 10, top + 10, w - 20, h * 0.63);
  for (let stripe = 0; stripe < 3; stripe += 1) {
    ctx.fillStyle = ['#a55764', '#dc805d', '#e79f5a'][stripe];
    ctx.fillRect(left + 10, top + h * 0.16 + stripe * 6, w - 20, 5);
  }
  const y = top + h * 0.49, radius = Math.min(w * 0.105, h * 0.2);
  ctx.fillStyle = '#24263b';
  ctx.fillRect(left + w * 0.18, y - radius, w * 0.64, radius * 2);
  for (const place of [0.31, 0.69]) {
    const x = left + w * place;
    dot(ctx, '#a8676d', x, y, radius * 0.86);
    dot(ctx, '#f4d49d', x, y, radius * 0.55);
    for (let peg = 0; peg < 6; peg += 1) {
      const angle = peg * tau / 6 + time * (2 + place) + levels[0] * 1.1;
      dot(ctx, '#413a54', x + Math.cos(angle) * radius * 0.39, y + Math.sin(angle) * radius * 0.39, radius * 0.1);
    }
    dot(ctx, '#24263b', x, y, radius * 0.2);
  }
  for (let bar = 0; bar < 12; bar += 1) {
    const strength = 0.13 + levels[Math.floor(bar / 4)] * 0.76 + Math.sin(time * 6.7 + bar) * 0.058;
    ctx.fillStyle = bar < 8 ? '#b9f39f' : '#ffc175';
    ctx.fillRect(left + w * (0.2 + bar * 0.051), top + h * 0.88 - h * strength / 4, w * 0.026, h * strength / 4);
  }
}

function stainedGlass(ctx, width, height, time, colors) {
  ctx.fillStyle = '#151627'; ctx.fillRect(0, 0, width, height);
  const sides = 12, rings = 5, radius = Math.min(width, height) * 0.75;
  for (let ring = rings; ring >= 1; ring -= 1) {
    for (let side = 0; side < sides; side += 1) {
      const a = side / sides * tau + time * (0.1 + ring * 0.009), b = a + tau / sides;
      const r = radius * ring / rings, inner = radius * (ring - 1) / rings;
      const point = (angle, distance) => [width * 0.5 + Math.cos(angle) * distance * 1.55, height * 0.5 + Math.sin(angle) * distance];
      const boundary = [point(a, inner), point(a - 0.07, r), point((a + b) / 2, r * 1.12), point(b - 0.07, r), point(b, inner)];
      const opacity = 125 + Math.round((0.5 + 0.5 * Math.sin(time * 0.9 + side + ring)) * 130);
      polygon(ctx, colors[(side + ring) % colors.length] + opacity.toString(16).padStart(2, '0'), boundary);
      line(ctx, '#201e36', 3, [...boundary, boundary[0]]);
    }
  }
}

function meteorTrails(ctx, width, height, time, levels, colors) {
  ctx.fillStyle = gradient(ctx, height, ['#182046', '#222454', '#622f61']);
  ctx.fillRect(0, 0, width, height);
  for (let index = 0; index < 100; index += 1) {
    dot(ctx, index % 6 ? '#abb6e2b0' : '#ffe7b5', seeded(index, 3) * width, seeded(index, 6) * height, index % 6 ? 0.8 : 1.5);
  }
  for (let index = 0; index < 7; index += 1) {
    const a = mod(time * (0.37 + index * 0.027) + index * 0.39, 1.9);
    if (a > 1) continue;
    const x = (a * 1.46 - 0.23) * width, y = seeded(index, 5) * 42 + a * height * 0.74;
    const length = 46 + levels[0] * 88 + index * 9;
    const trail = ctx.createLinearGradient(x - length, y - length * 0.46, x, y);
    trail.addColorStop(0, colors[index % 3] + '00'); trail.addColorStop(1, '#fff3cc');
    line(ctx, trail, 1.5 + levels[0] * 2, [[x - length, y - length * 0.46], [x, y]]);
    dot(ctx, '#fff3cc', x, y, 2 + levels[0]);
  }
}

function glassAquarium(ctx, width, height, time, horizon, levels) {
  ctx.fillStyle = gradient(ctx, height, ['#16567b', '#17657a', '#1c314e']);
  ctx.fillRect(0, 0, width, height);
  const bed = height * Math.min(0.88, horizon + 0.06);
  for (let i = 0; i < width / 46; i += 1) {
    const x = i * 46 + 13, drift = Math.sin(time * 0.56 + i * 2.1) * 17;
    polygon(ctx, '#a6f3ef1d', [[x, 0], [x + 16, 0], [x + 87 + drift, bed], [x + 44 + drift, bed]]);
  }
  const sand = [[0, height]];
  for (let x = 0; x <= width + 12; x += 12) sand.push([x, bed + Math.sin(x * 0.03) * 7 + Math.sin(x * 0.009) * 10]);
  polygon(ctx, '#5e7e79', [...sand, [width, height]]);
  for (let i = 0; i < width / 45; i += 1) {
    const x = i * 45 + 13, color = ['#3d9f83', '#6572a1', '#6cb98e', '#d08283'][i % 4];
    for (let leaf = 0; leaf < 6; leaf += 1) {
      const y = bed + 14 - seeded(i, leaf + 11) * 70, sway = Math.sin(time * 1.14 + i + leaf) * 11;
      ctx.beginPath();
      ctx.moveTo(x, bed + 15);
      ctx.quadraticCurveTo(x + (leaf - 2) * 12, y + 17, x + sway + (leaf - 2) * 8, y);
      ctx.strokeStyle = color; ctx.lineWidth = 2 + leaf % 3; ctx.stroke();
      dot(ctx, color, x + sway + (leaf - 2) * 8, y, 2.6);
    }
  }
  const fish = ['#f4b36a', '#f18189', '#91e0d5', '#bcc1fc', '#fff1a3'];
  const count = Math.max(7, Math.ceil(width / 43));
  for (let i = 0; i < count; i += 1) {
    const direction = i % 3 === 0 ? -1 : 1, pace = 11 + seeded(i, 12) * 26;
    const x = mod(seeded(i, 5) * width + time * pace * direction, width + 106) - 53;
    const y = bed * (0.29 + seeded(i, 4) * 0.55) + Math.sin(time * 1.5 + i) * 7;
    const size = 0.55 + seeded(i, 8) * 1.04 + levels[0] * 0.06, pigment = fish[i % fish.length];
    ctx.save();
    ctx.translate(x, y); ctx.scale(size * direction, size);
    const wag = Math.sin(time * 8 + i * 2) * 5;
    polygon(ctx, pigment + 'bc', [[-15, 1], [-34 + wag, -11], [-30 + wag, 10]]);
    ctx.beginPath(); ctx.ellipse(0, 0, 22, 10, 0, 0, tau);
    const scales = ctx.createLinearGradient(0, -9, 0, 9);
    scales.addColorStop(0, '#fff0be'); scales.addColorStop(0.31, pigment); scales.addColorStop(1, '#816b90');
    ctx.fillStyle = scales; ctx.fill();
    for (const dx of [-8, -2, 4]) line(ctx, '#fff5d073', 1.1, [[dx, -7], [dx + 3, -2], [dx, 5]]);
    dot(ctx, '#152b42', 13, -2.2, 2.15);
    dot(ctx, '#ffffff', 13.5, -3, 0.55);
    ctx.restore();
  }
  for (let i = 0; i < width / 9; i += 1) {
    const x = seeded(i, 33) * width + Math.sin(time * 0.8 + i) * 8;
    const y = bed + 12 - mod(seeded(i, 7) * bed + time * (13 + seeded(i, 2) * 14), bed + 12);
    ctx.beginPath(); ctx.arc(x, y, 1.5 + i % 4 * 0.63, 0, tau);
    ctx.strokeStyle = '#d9f9ec87'; ctx.lineWidth = 0.8; ctx.stroke();
  }
}

function meltingMural(ctx, width, height, time, colors) {
  ctx.fillStyle = gradient(ctx, height, ['#1d1b37', '#3a2750', '#281c42']);
  ctx.fillRect(0, 0, width, height);
  const w = Math.min(width * 0.82, 364), left = (width - w) / 2;
  const top = height * 0.16, bottom = height * 0.63;
  for (let band = 0; band < 7; band += 1) {
    const rows = [];
    for (let p = 0; p <= 54; p += 1) {
      const u = p / 54;
      const x = left + u * w;
      const melt = (Math.sin(p * 0.84 + time * 1.2) * 0.5 + 0.5) ** 5;
      const wave = Math.sin(u * 15 - time * 1.3 + band * 0.34) * (2 + band * 0.3);
      rows.push([x, top + (bottom - top) * band / 7 + wave + (melt * (band / 6) ** 2) * height * 0.24]);
    }
    polygon(ctx, colors[band % 3] + (band % 2 ? 'e7' : 'bf'), [...rows, ...rows.slice().reverse().map(([x, y]) => [x, y + height * 0.105])]);
  }
  const x = left + w * 0.63, y = top + height * 0.142;
  dot(ctx, '#ffd490', x, y, height * 0.105);
  for (let i = 0; i < 18; i += 1) {
    const x = left + seeded(i, 3) * w, age = mod(time * (0.38 + seeded(i, 9) * 0.31) + seeded(i, 4), 1);
    dot(ctx, colors[i % 3] + 'd9', x, bottom + age * height * 0.39, 2 + seeded(i, 23) * 3);
  }
}

function lanternParade(ctx, width, height, time) {
  ctx.fillStyle = gradient(ctx, height, ['#241e52', '#694574', '#235b7a']);
  ctx.fillRect(0, 0, width, height);
  for (let i = 0; i < 5; i += 1) {
    const x = i * width / 4, h = 43 + seeded(i, 11) * 35;
    polygon(ctx, '#272641', [[x - width * 0.2, height * 0.72], [x, height * 0.72 - h], [x + width * 0.24, height * 0.72]]);
  }
  for (let i = 0; i < Math.ceil(width / 38); i += 1) {
    const x = mod(i * 63 - time * (12 + seeded(i, 82) * 8), width + 82) - 41;
    const y = height * (0.21 + seeded(i, 5) * 0.39) + Math.sin(time * 1.7 + i) * 5;
    const r = 7 + seeded(i, 88) * 9, color = ['#ffab80', '#fa767e', '#ffc77b'][i % 3];
    dot(ctx, color + '36', x, y, r * 2.2);
    ctx.beginPath(); ctx.roundRect(x - r * 0.73, y - r, r * 1.46, r * 2, r * 0.56);
    ctx.fillStyle = color; ctx.fill();
    line(ctx, '#ffedb5b0', 1, [[x - r * 0.28, y - r], [x - r * 0.34, y + r]]);
    line(ctx, '#ffedb5b0', 1, [[x + r * 0.28, y - r], [x + r * 0.34, y + r]]);
    ctx.fillStyle = color + '6d'; ctx.fillRect(x - r * 0.5, height * 0.79 + seeded(i, 5) * height * 0.14, r, 2);
  }
}

function miniRace(ctx, width, height, time, levels, colors) {
  ctx.fillStyle = gradient(ctx, height, ['#21485c', '#295473', '#17283f']);
  ctx.fillRect(0, 0, width, height);
  const x = width / 2, y = height * 0.53, rx = width * 0.34, ry = height * 0.28;
  function oval() { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, -0.08, 0, tau); }
  ctx.lineWidth = 32; ctx.strokeStyle = '#ee9888'; oval(); ctx.stroke();
  ctx.lineWidth = 27; ctx.strokeStyle = '#252939'; oval(); ctx.stroke();
  ctx.lineWidth = 1.5; ctx.strokeStyle = '#dcd4c3'; ctx.setLineDash([5, 5]); oval(); ctx.stroke(); ctx.setLineDash([]);
  for (let i = 0; i < 3; i += 1) {
    const a = mod(time * (0.69 + i * 0.08) + i * 1.9, tau), px = Math.cos(a) * (rx + i * 4 - 5), py = Math.sin(a) * (ry + i * 4 - 5);
    ctx.save(); ctx.translate(x + px + py * 0.08, y + py - px * 0.08);
    ctx.rotate(Math.atan2(Math.cos(a) * ry, -Math.sin(a) * rx) - 0.08);
    ctx.fillStyle = colors[i]; ctx.beginPath(); ctx.roundRect(-10, -4, 20, 8, 2.5); ctx.fill();
    ctx.fillStyle = '#182b40'; ctx.fillRect(-3, -3, 7, 6);
    ctx.fillStyle = '#fff1c3'; ctx.fillRect(8, -3.2, 3 + levels[0] * 3, 1.8); ctx.fillRect(8, 1.4, 3 + levels[0] * 3, 1.8);
    ctx.restore();
  }
}

function freightAtNight(ctx, width, height, time) {
  ctx.fillStyle = gradient(ctx, height, ['#131a3c', '#304b69', '#57537a']);
  ctx.fillRect(0, 0, width, height);
  dot(ctx, '#ffd1a8', width * 0.74, height * 0.23, 27);
  skyline(ctx, width, height * 0.69, time * 2.3, 136, '#363f5e', 57, true);
  skyline(ctx, width, height * 0.79, time * 6.2, 844, '#252e53', 34, true);
  const track = height * 0.69;
  line(ctx, '#8d8398', 3, [[0, track + 14], [width, track + 14]]);
  for (let x = -mod(time * 18, 13); x < width; x += 13) line(ctx, '#39465b', 2, [[x, track + 14], [x - 6, track + 18]]);
  const front = mod(time * 33, width + 354);
  for (let i = 0; i < 6; i += 1) {
    const x = front - i * 46 - 44, body = i ? ['#985572', '#5c789b', '#a5695e'][i % 3] : '#d0806e';
    ctx.fillStyle = body; ctx.fillRect(x, track - 15, 42, 24);
    for (const wx of [7, 16, 25, 34]) {
      ctx.fillStyle = i ? '#eac98a' : '#fbe7b1'; ctx.fillRect(x + wx, track - 9, 5, 6);
    }
    for (const wx of [6, 35]) dot(ctx, '#233248', x + wx, track + 9, 3.5);
  }
  for (let i = 0; i < width / 103; i += 1) {
    const x = mod(i * 118 - time * 11, width + 51);
    line(ctx, '#26334c', 3.2, [[x, track + 28], [x, track - 39]]);
    dot(ctx, '#ff877b50', x, track - 36, 9);
    dot(ctx, '#ff877b', x, track - 36, 3.5);
  }
}

function recordTerrarium(ctx, width, height, time, levels) {
  ctx.fillStyle = gradient(ctx, height, ['#2b213b', '#253e47', '#17313d']);
  ctx.fillRect(0, 0, width, height);
  const x = width * 0.5, y = height * 0.5, radius = Math.min(width, height) * 0.425;
  dot(ctx, '#193140', x, y, radius);
  ctx.strokeStyle = '#b5f1b875'; ctx.lineWidth = 0.7;
  for (let ring = 1; ring < 26; ring += 1) {
    ctx.beginPath(); ctx.arc(x, y, radius * (0.24 + ring * 0.027), 0, tau); ctx.stroke();
  }
  for (let plant = 0; plant < 18; plant += 1) {
    const a = plant * tau / 18 + time * 0.29, r = radius * (0.61 + seeded(plant, 11) * 0.24);
    const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r, sway = 3.5 + levels[0] * 8;
    const color = ['#80ca88', '#d6f586', '#ff9c97', '#ce8de0'][plant % 4];
    for (let petal = 0; petal < 5; petal += 1) {
      const t = petal * tau / 5 + a;
      dot(ctx, color + 'd8', px + Math.cos(t) * sway, py + Math.sin(t) * sway, sway * 0.55);
    }
    dot(ctx, '#ffdc9b', px, py, 2.4);
  }
  dot(ctx, '#f0bd96', x, y, radius * 0.22);
  dot(ctx, '#243a48', x, y, radius * 0.062);
}

const painters = { 'moon-coast': moonCoast, 'desert-signal': desertSignal, 'deep-current': deepCurrent,
  'ember-garden': emberGarden, 'cassette-deck': cassetteDeck, 'stained-glass': stainedGlass, 'meteor-trails': meteorTrails, 'melting-mural': meltingMural, 'lantern-parade': lanternParade,
  racetrack: miniRace, freight: freightAtNight, terrarium: recordTerrarium };

const samples = { look: 'sunset', season: 'off', event: '', weather: 'clear' };

export function createIllustrationSource() {
  const frames = new Map();
  const climates = new Map();
  return (key, seconds, outputAspect, { city, seed, colors, levels, sample, scale = 0.72, horizon = 0.75, detail = 270 }) => {
    const ratio = Math.min(key === 'city' || key === 'aquarium' ? 4 : 2.1, Math.max(0.76, Math.round(outputAspect * 12) / 12));
    const fps = detail > 500 ? 16 : 21;
    const frame = Math.floor(seconds * fps);
    const height = Math.round(detail / 12) * 12, width = Math.round(height * ratio);
    const worldScale = height / 270 * scale;
    const worldWidth = width / worldScale, worldHeight = height / worldScale;
    let atmosphere = samples;
    if (key === 'city' && !sample) {
      const now = Date.now(), status = cityWeatherState(city, now);
      const moment = Math.floor(now / 20_000);
      const climateKey = JSON.stringify(city) + ':' + moment + ':' + status.type;
      if (!climates.has(climateKey)) {
        if (climates.size >= 40) climates.clear();
        atmosphere = resolveCity(city, status, new Date(now));
        climates.set(climateKey, atmosphere);
      } else atmosphere = climates.get(climateKey);
    }
    // Equal looks can share a texture across masks of the same aspect.
    const styleKey = key + ':' + ratio + ':' + height + ':' + scale + ':' + horizon + ':' + seed + ':' + (key === 'city'
      ? JSON.stringify([city.name, city.country, city.terrain, atmosphere.look, atmosphere.season, atmosphere.weather, atmosphere.event])
      : colors.join(','));
    let cached = frames.get(styleKey);
    if (!cached) {
      let pixels = width * height + [...frames.values()].reduce((sum, item) => sum + item.canvas.width * item.canvas.height, 0);
      while (frames.size && (frames.size >= 18 || pixels > 9_000_000)) {
        const key = frames.keys().next().value, oldest = frames.get(key);
        pixels -= oldest.canvas.width * oldest.canvas.height;
        frames.delete(key);
      }
      const canvas = document.createElement('canvas');
      canvas.width = width; canvas.height = height;
      cached = { canvas, ctx: canvas.getContext('2d', { alpha: false }), frame: -Infinity, version: 0 };
      frames.set(styleKey, cached);
    }
    const sound = ['cassette-deck', 'ember-garden', 'meteor-trails', 'aquarium', 'racetrack', 'terrarium'].includes(key) ? levels.map(level => Math.round(level * 24)).join(',') : '';
    if (cached.frame === frame && cached.sound === sound) return cached;
    cached.frame = frame;
    cached.sound = sound;
    cached.version += 1;
    const time = frame / fps;
    cached.ctx.setTransform(worldScale, 0, 0, worldScale, 0, 0);
    if (key === 'city') drawCity(cached.ctx, worldWidth, worldHeight, time, seed, city, atmosphere, horizon);
    else if (key === 'aquarium') glassAquarium(cached.ctx, worldWidth, worldHeight, time, horizon, levels);
    else painters[key](cached.ctx, worldWidth, worldHeight, time, levels, colors);
    return cached;
  };
}
