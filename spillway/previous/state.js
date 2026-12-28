import { cleanCity, defaultCity } from './city-context.js';

export const effects = [
  { name: 'Liquid chrome', description: 'Molten reflections', art: 'chrome' },
  { name: 'Signal bloom', description: 'Radiating interference', art: 'bloom' },
  { name: 'Laser grid', description: 'Retro perspective lines', art: 'grid' },
  { name: 'Ink drift', description: 'Slow-moving clouds', art: 'ink' },
  { name: 'Prism tunnel', description: 'Geometric color bands', art: 'prism' },
  { name: 'Night sparks', description: 'A field of moving lights', art: 'spark' },
  { name: 'Ripple field', description: 'Two colliding waves', art: 'ripple' },
  { name: 'Spectrum', description: 'Audio-reactive columns', art: 'spectrum' },
  { name: 'Vinyl spin', description: 'Spinning grooves with a bass-reactive rim', group: 'Music', art: 'vinyl' },
  { name: 'Picture disc', description: 'Color swirls on a spinning record', group: 'Music', art: 'vinyl' },
  { name: 'Radial EQ', description: 'Frequency bands around a ring', group: 'Music', art: 'bloom' },
  { name: 'Tape scope', description: 'An audio-driven waveform trace', group: 'Music', art: 'ripple' },
  { name: 'Bass orbit', description: 'Bass pushes a circle of light', group: 'Music', art: 'prism' },
  { name: 'LED stack', description: 'Segmented mixer meters', group: 'Music', art: 'spectrum' },
  { name: 'Speaker cones', description: 'Three drivers pulse with three bands', group: 'Music', art: 'bloom' },
  { name: 'Beat tunnel', description: 'Bass opens a tunnel of rings', group: 'Light', art: 'prism' },
  { name: 'Mirrorball', description: 'Moving spots from a disco ball', group: 'Light', art: 'spark' },
  { name: 'Neon scan', description: 'Sweeping bands of neon light', group: 'Light', art: 'grid' },
  { name: 'Luma tiles', description: 'A syncopated light wall', group: 'Light', art: 'prism' },
  { name: 'Searchlights', description: 'Crossing washes of stage light', group: 'Light', art: 'bloom' },
  { name: 'Aurora', description: 'Soft ribbons across the surface', group: 'Texture', art: 'ink' },
  { name: 'Marbled silk', description: 'Flowing marbled lines', group: 'Texture', art: 'chrome' },
  { name: 'Rain glass', description: 'Water trails over misted glass', group: 'Texture', art: 'ink' },
  { name: 'Pixel drift', description: 'Falling columns of pixels', group: 'Texture', art: 'grid' },
  { name: 'Soft focus', description: 'Floating pools of color', group: 'Texture', art: 'bloom' },
  { name: 'Star lanes', description: 'A moving field of stars', group: 'Light', art: 'spark' },
  { name: 'Frequency rings', description: 'Three rings for bass, mids, and highs', group: 'Music', art: 'bloom' },
  { name: 'Halftone', description: 'A stretched print-dot pattern', group: 'Texture', art: 'prism' },
  { name: 'Scrolling city', description: 'One moving neighborhood across your shapes', group: 'Scenes', art: 'city', illustration: 'city' },
  { name: 'Moon coast', description: 'A sailboat under a moonlit tide', group: 'Scenes', art: 'ink', illustration: 'moon-coast' },
  { name: 'Desert signal', description: 'A radio tower over moving dunes', group: 'Scenes', art: 'chrome', illustration: 'desert-signal' },
  { name: 'Deep current', description: 'A shoal of fish in shafts of light', group: 'Scenes', art: 'ink', illustration: 'deep-current' },
  { name: 'Ember garden', description: 'Fireflies and bass-lit flowers', group: 'Scenes', art: 'spark', illustration: 'ember-garden' },
  { name: 'Cassette deck', description: 'Spinning reels and audio meters', group: 'Music', art: 'vinyl', illustration: 'cassette-deck' },
  { name: 'Stained glass', description: 'Turning panes of colored glass', group: 'Texture', art: 'prism', illustration: 'stained-glass' },
  { name: 'Meteor trails', description: 'Shooting stars with audio-reactive tails', group: 'Light', art: 'spark', illustration: 'meteor-trails' },
  { name: 'Glass aquarium', description: 'Colorful fish cross a planted tank', group: 'Scenes', art: 'ink', illustration: 'aquarium' },
  { name: 'Melting mural', description: 'A printed mural sags into colorful drips', group: 'Texture', art: 'chrome', illustration: 'melting-mural' },
  { name: 'Lantern parade', description: 'Paper lanterns float over a river', group: 'Scenes', art: 'spark', illustration: 'lantern-parade' },
  { name: 'Mini racetrack', description: 'A dusk race on a miniature oval', group: 'Scenes', art: 'grid', illustration: 'racetrack' },
  { name: 'Freight at midnight', description: 'A train winds past lit signal towers', group: 'Scenes', art: 'prism', illustration: 'freight' },
  { name: 'Record terrarium', description: 'Grooves become rings of moss and flowers', group: 'Music', art: 'vinyl', illustration: 'terrarium' },
];

export const aquariumEffect = effects.findIndex(effect => effect.illustration === 'aquarium');
export const cityEffect = effects.findIndex(effect => effect.illustration === 'city');
export const outputResolutions = [480, 720, 1080, 1440];
export const beatIntervals = [0, 4, 8, 16];
export const beatScenes = [
  { name: 'Records', palette: 1, effects: [9, 8, 9] },
  { name: 'Club lights', palette: 5, effects: [17, 16, 15] },
  { name: 'Spectrum wall', palette: 2, effects: [10, 13, 26] },
  { name: 'Afterglow', palette: 0, effects: [20, 12, 24] },
];
export const artworkIdPattern = /^[a-f0-9]{64}$/;
export const maxArtworkBytes = 262144;

export const palettes = [
  { name: 'Ultraviolet', colors: ['#7351ff', '#e16aff', '#70e5ff'] },
  { name: 'Ember', colors: ['#ff552f', '#ffb65e', '#fff1a9'] },
  { name: 'Lagoon', colors: ['#05af98', '#32ebcc', '#bafcf5'] },
  { name: 'Monochrome', colors: ['#71839a', '#a6bfd6', '#eef6ff'] },
  { name: 'Acid', colors: ['#85a331', '#dbff5b', '#fcffd1'] },
  { name: 'After hours', colors: ['#3946db', '#785cff', '#ff689b'] },
];

export const defaultCorners = [[0.13, 0.14], [0.87, 0.14], [0.87, 0.86], [0.13, 0.86]];
export const calibrationPoints = [[0.12, 0.14], [0.88, 0.14], [0.88, 0.86], [0.12, 0.86]];
export const framingDots = [
  ...Array.from({ length: 16 }, (_, index) => {
    const row = Math.floor(index / 4), column = index % 4;
    return [0.22 + column * 0.187 + ((row * 7 + column * 3) % 5 - 2) * 0.007,
      0.24 + row * 0.172 + ((column * 7 + row * 3) % 5 - 2) * 0.007];
  }),
  [0.073, 0.337], [0.926, 0.314], [0.081, 0.682], [0.932, 0.661], [0.477, 0.073], [0.516, 0.927],
];
export const framingDotRadius = 0.024;
export const phasePatterns = ['x0', 'x1', 'x2', 'y0', 'y1', 'y2'];
export const wallTagPatterns = ['wall-tags', 'wall-tags-inverse', 'wall-tags-shifted', 'wall-tags-shifted-inverse'];
export const projectionPatterns = ['off', 'dark', 'markers', 'white', ...phasePatterns, 'check', 'outline', 'probe', ...wallTagPatterns, 'wall-guides'];
export const alignmentProbePoints = [[0.055, 0.10], [0.26, 0.065], [0.53, 0.072], [0.79, 0.063], [0.94, 0.13],
  [0.95, 0.48], [0.94, 0.85], [0.73, 0.93], [0.48, 0.94], [0.22, 0.93], [0.055, 0.84], [0.054, 0.52]];
export const phaseStart = 0.48;
export const phaseSpan = Math.PI * 2 - phaseStart * 2;
export const verificationPoints = Array.from({ length: 24 }, (_, index) => {
  const row = Math.floor(index / 6), column = index % 6;
  return [0.085 + column * 0.165 + ((row * 13 + column * 7) % 5 - 2) * 0.007,
    0.12 + row * 0.253 + ((column * 11 + row * 3) % 5 - 2) * 0.01];
});
export const maxSurfaces = 8;
export const maxPaths = 5;
export const maxPathPoints = 32;
export const edgeStyles = ['off', 'glow', 'lights', 'melt'];
export const pathActors = ['cars', 'runners', 'train'];
export const pathTracks = ['off', 'rail', 'lights'];
export const defaultSceneScale = 0.72;
export const artworkDetails = { performance: 270, balanced: 450, high: 720 };

function sceneScale(value) {
  if (Number.isFinite(value)) return Math.min(1.3, Math.max(0.45, value));
}
export const maxMaskPoints = 16;
const surfaceLabels = ['Rectangle', 'Round surface', 'Frame', 'TV', 'Couch', 'Chair'];

export const defaultScene = {
  corners: defaultCorners, effect: 0, palette: 0, speed: 0.8, response: 1,
  brightness: 0.9, mode: 'effect', aspect: '16:9', resolution: 720, seed: 0, levels: [0, 0, 0],
  artwork: '', sceneScale: defaultSceneScale, artworkDetail: 'balanced', paths: [], city: defaultCity, beatEvery: 0, beatScene: 0,
  surfaces: [], scanPattern: 'off', scanGain: 1, scanPreview: [],
  guides: false, alignGuides: false, guideSurface: 0, guideCorner: 0,
};

export function validCorners(points) {
  if (!Array.isArray(points) || points.length !== 4 || points.some(
    point => !Array.isArray(point) || point.length !== 2 || point.some(
      value => !Number.isFinite(value) || value < 0 || value > 1,
    ),
  )) return false;

  return points.every(([x, y], index) => {
    const [nextX, nextY] = points[(index + 1) % 4];
    const [endX, endY] = points[(index + 2) % 4];
    return (nextX - x) * (endY - nextY) - (nextY - y) * (endX - nextX) > 0.0005;
  });
}

function validMask(points) {
  return Array.isArray(points) && points.length >= 3 && points.length <= maxMaskPoints && points.every(
    point => Array.isArray(point) && point.length === 2 && point.every(value => Number.isFinite(value) && value >= 0 && value <= 1),
  );
}

export function cleanPatch(value) {
  const patch = {};
  if (!value || typeof value !== 'object') return patch;
  const ranges = { effect: effects.length - 1, palette: palettes.length - 1, seed: 999, guideSurface: maxSurfaces - 1, guideCorner: 3, beatScene: beatScenes.length };
  for (const [name, max] of Object.entries(ranges)) {
    if (Number.isInteger(value[name]) && value[name] >= 0 && value[name] <= max) patch[name] = value[name];
  }
  for (const [name, max] of Object.entries({ speed: 2, response: 3, brightness: 1 })) {
    if (Number.isFinite(value[name])) patch[name] = Math.min(max, Math.max(0, value[name]));
  }
  if (validCorners(value.corners)) patch.corners = value.corners;
  if (['effect', 'grid', 'blackout'].includes(value.mode)) patch.mode = value.mode;
  if (['16:9', '4:3'].includes(value.aspect)) patch.aspect = value.aspect;
  if (outputResolutions.includes(value.resolution)) patch.resolution = value.resolution;
  if (beatIntervals.includes(value.beatEvery)) patch.beatEvery = value.beatEvery;
  if (typeof value.artwork === 'string' && (value.artwork === '' || artworkIdPattern.test(value.artwork))) patch.artwork = value.artwork;
  const city = cleanCity(value.city);
  if (city) patch.city = city;
  if (sceneScale(value.sceneScale) !== undefined) patch.sceneScale = sceneScale(value.sceneScale);
  if (Object.hasOwn(artworkDetails, value.artworkDetail)) patch.artworkDetail = value.artworkDetail;
  if (Array.isArray(value.paths) && value.paths.length <= maxPaths && value.paths.every(path =>
    path && Array.isArray(path.points) && path.points.length >= 2 && path.points.length <= maxPathPoints &&
    path.points.every(point => Array.isArray(point) && point.length === 2 &&
      point.every(coordinate => Number.isFinite(coordinate) && coordinate >= 0 && coordinate <= 1)) &&
    pathActors.includes(path.actor) && pathTracks.includes(path.track),
  )) {
    patch.paths = value.paths.map(({ points, actor, track, loop, speed, size }) => ({
      points, actor, track, loop: loop === true,
      speed: Number.isFinite(speed) ? Math.min(2, Math.max(0.15, speed)) : 0.7,
      size: Number.isFinite(size) ? Math.min(2, Math.max(0.4, size)) : 1,
    }));
  }
  if (typeof value.alignGuides === 'boolean') patch.alignGuides = value.alignGuides;
  if (typeof value.guides === 'boolean') patch.guides = value.guides;
  if (Number.isFinite(value.scanGain)) patch.scanGain = Math.max(0.04, Math.min(1, value.scanGain));
  if (projectionPatterns.includes(value.scanPattern)) patch.scanPattern = value.scanPattern;
  for (const key of ['surfaces', 'scanPreview']) {
    const surfaces = value[key];
    if (Array.isArray(surfaces) && surfaces.length <= maxSurfaces && surfaces.every(surface =>
      surface && ['disc', 'square', 'polygon'].includes(surface.shape) && validCorners(surface.corners) &&
      (surface.shape !== 'polygon' || validMask(surface.mask)) &&
      Number.isInteger(surface.effect) && surface.effect >= 0 && surface.effect < effects.length,
    )) {
      patch[key] = surfaces.map(({ shape, corners, effect, label, mask, brightness, city, sceneScale: scale, edge, edgeWidth, edgeOnly }) => {
        const cityOverride = key === 'surfaces' && cleanCity(city);
        return {
          shape, corners, effect, ...(surfaceLabels.includes(label) ? { label } : {}), ...(shape === 'polygon' ? { mask } : {}),
          ...(cityOverride ? { city: cityOverride } : {}),
          ...(key === 'surfaces' && sceneScale(scale) !== undefined ? { sceneScale: sceneScale(scale) } : {}),
          ...(key === 'surfaces' && edgeStyles.includes(edge) ? {
            edge, edgeWidth: Number.isFinite(edgeWidth) ? Math.min(2, Math.max(0.35, edgeWidth)) : 1,
            edgeOnly: edge !== 'off' && edgeOnly === true,
          } : {}),
          ...(Number.isFinite(brightness) ? { brightness: Math.max(0, Math.min(1, brightness)) } : {}),
        };
      });
    }
  }
  if (Array.isArray(value.levels) && value.levels.length === 3 && value.levels.every(Number.isFinite)) {
    patch.levels = value.levels.map(level => Math.max(0, Math.min(1, level)));
  }
  return patch;
}

export function savedScene(scene) {
  const { levels, beatScene, scanPattern, scanGain, scanPreview, guides, alignGuides, guideSurface, guideCorner, ...persistent } = scene;
  return persistent;
}

export function aspectRatio(scene) {
  return scene.aspect === '4:3' ? 4 / 3 : 16 / 9;
}
