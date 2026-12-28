import { createCanvasRenderer, createRenderer, drawAlignmentProbe, drawCalibrationPattern, drawCornerGuides, drawProjectionOutlines, invertProjection } from './renderer.js';
import { alignmentProbePoints, aquariumEffect, artworkIdPattern, aspectRatio, beatIntervals, beatScenes, cityEffect, cleanPatch, defaultCorners, defaultScene, defaultSceneScale, effects, maxArtworkBytes, maxMaskPoints, maxPathPoints, maxPaths, maxSurfaces, outputResolutions, palettes, phasePatterns, savedScene, validCorners } from './state.js';
import { frameEffect, scanSurfaces, showsFullProjection } from './scanner.js';
import { containsPoint, findShapeAt, fitToProjection, projectorBoundary, realignLayout, scanRoom, shapeFromSelection, surfaceOutline } from './room-scanner.js';
import { recognizeItem, recognizeRoom, warmRecognition } from './recognition.js';
import { alignmentDrift, calibrateProjection, cameraFrameChange, compareProjectedMarkers, markerFrameDetail, matchAlignmentProbe, matchesWallReference, minimumMarkerDetail,
  projectPoint, projectedHighlights, restoreCameraAutofocus } from './calibration.js';
import { listLayouts, readAlignmentReference, readArtwork, readLibraryCapture, removeLibraryLayout, saveAlignmentReference, saveLibraryLayout, storeArtwork } from './layout-library.js';
import { createBeatDetector } from './beat-detector.js';
import { agreedWallMarkers, calibrateGuidedWall, differenceWallMarkers, guidedWallPoints, loadWallMarkerDetector, readWallMarkers, wallMarkerGains, washedOutMarkers } from './wall-markers.js';
import { cityWeatherState, defaultCity } from './city-context.js';
import { bindCityControls, cityDialog } from './city-controls.js';
import { createIllustrationSource } from './illustrations.js';
import { createMappingOverlay } from './mapping-overlay.js';
import { retouchGeometry, transformCenter, transformCorners } from './transforms.js';

const app = document.querySelector('#app');
const params = new URLSearchParams(location.search);
const isOutput = params.get('view') === 'output';
const phoneLanding = !window.spillwayWeb && !params.get('view') && !params.has('studio') && matchMedia('(pointer: coarse) and (max-width: 1024px)').matches;
const isRemote = params.get('view') === 'remote' || phoneLanding;
const isStudio = !isOutput && !isRemote;
const cameraLink = isRemote && params.get('camera') === '1';
const layoutKey = 'spillway-layout-v1';
const sessionKey = 'spillway-previous-session-v1';
const scene = { ...defaultScene, ...(isStudio ? readLayout() : {}), ...(isOutput ? { mode: 'blackout' } : {}) };
let room = isStudio ? '' : location.hash.slice(1);
let pairingCode = '';
let projectorOnline = false;
let projectorPattern = 'off';
let projectorReportedAt = -Infinity;
let reportedPreview = [];
let localCalibrationAck = '';
let localCalibrationAt = -Infinity;
let renderedPattern = 'off';
let outputSyncNeeded = false;
let redrawVisuals;
let renderedOutlines;
let channel;
let channelVersion = 0;
let revision = -1;
let pending = {};
let sending = null;
let reading = false;
let networkError = isRemote ? null : '';
let outputWindow;
let activeCorner = 0;
let activeSurface = 0;
let activePath = 0;
let drag = null;
const undo = [];
let previousMode = scene.mode === 'blackout' ? 'effect' : scene.mode;
let audio;
let audioTimer;
let audioSelection = 0;
let lastAudioUpdate = 0;
let artworkSelection = 0;
const audioSilence = [0, 0, 0];
const scanTiming = {
  auto: { bands: 210, photo: 420, limit: 2250, interval: 65 },
  slow: { bands: 1150, photo: 1550, limit: 3550, interval: 95 },
  extra: { bands: 2020, photo: 2200, limit: 4200, interval: 100 },
  retry: { bands: 2250, photo: 2550, limit: 4850, interval: 110 },
};
let cameraStream;
let cameraAttempt = 0;
let openCameraLink;
let openSavedReview;
let openLayoutLibrary;

function readLayout() {
  try {
    return cleanPatch(JSON.parse(localStorage.getItem(layoutKey)));
  } catch {
    return {};
  }
}

function saveLayout() {
  try {
    localStorage.setItem(layoutKey, JSON.stringify(savedScene(scene)));
  } catch {
    status('Browser storage is unavailable. Use Export to save a layout.');
  }
}

function status(message) {
  const display = document.querySelector('#notice');
  if (display) display.textContent = message;
}

function networkStatus(error) {
  const message = error || (isRemote ? (projectorOnline ? 'Connected · projector window online' : 'Connected · open the projector window on the HP') : '');
  if (message === networkError) return;
  networkError = message;
  status(message);
}

function apply(patch) {
  let changedLayout = false;
  let changedControls = false;
  const previousPreview = scene.scanPreview;
  for (const [key, value] of Object.entries(patch)) {
    const current = scene[key];
    if (key === 'paths' && sameSettings(value, current)) continue;
    if (key === 'city' && sameSettings(value, current)) continue;
    if (key === 'corners' && cornersEqual(value, current)) continue;
    if ((key === 'surfaces' || key === 'scanPreview') && value.length === current.length && value.every((surface, index) =>
      surface.effect === current[index].effect && surface.shape === current[index].shape && surface.label === current[index].label &&
      (key === 'scanPreview' || sameSettings(surface.city, current[index].city)) &&
      (surface.brightness ?? 1) === (current[index].brightness ?? 1) &&
      surface.sceneScale === current[index].sceneScale && (surface.edge || 'off') === (current[index].edge || 'off') &&
      (surface.edgeWidth ?? 1) === (current[index].edgeWidth ?? 1) && Boolean(surface.edgeOnly) === Boolean(current[index].edgeOnly) &&
      cornersEqual(surface.corners, current[index].corners) &&
      (surface.shape !== 'polygon' || (surface.mask.length === current[index].mask?.length && cornersEqual(surface.mask, current[index].mask))),
    )) continue;
    if (value === current) continue;
    if (key === 'mode' && value === 'blackout') previousMode = current;
    if (audio && (key === 'beatEvery' || key === 'mode' || key === 'scanPattern')) audio.beats = 0;
    scene[key] = value;
    if (key !== 'levels' && key !== 'scanPreview') changedControls = true;
    if (!['levels', 'beatScene', 'scanPattern', 'scanGain', 'scanPreview', 'guides', 'alignGuides', 'guideSurface', 'guideCorner'].includes(key)) changedLayout = true;
  }
  if (changedControls || (isOutput && scene.scanPreview !== previousPreview)) {
    if (changedControls) syncControls();
    if (isOutput) redrawProjector();
  }
  return changedLayout;
}

function sameSettings(first, second) {
  return first === second || JSON.stringify(first) === JSON.stringify(second);
}

function cornersEqual(first, second) {
  return first.every(([x, y], index) => x === second[index][0] && y === second[index][1]);
}

function artworkUrl(id, session = room) {
  return session && id ? 'api/session/' + session + '/art/' + id : '';
}

function artworkStatus(message) {
  const notice = document.querySelector('#album-art-status');
  if (!notice) return;
  notice.textContent = message;
  notice.hidden = !message;
}

async function artworkHash(blob) {
  const hash = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return [...new Uint8Array(hash)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

async function uploadArtwork(id, blob, session = room) {
  const url = artworkUrl(id, session);
  if (url) await request(url, { method: 'PUT', headers: { 'Content-Type': 'image/jpeg' }, body: blob });
}

async function restoreArtwork() {
  const id = scene.artwork, session = room;
  if (!id || !session) return;
  try {
    const blob = await readArtwork(id);
    if (blob && id === scene.artwork && session === room) await uploadArtwork(id, blob, session);
  } catch {
    if (id === scene.artwork && session === room) artworkStatus('Could not send the saved art to the projector. Reconnect and try again.');
  }
}

async function chooseArtwork(file) {
  const selection = ++artworkSelection;
  artworkStatus('Loading album art…');
  let image;
  try {
    if (file.size > 24 * 1024 * 1024 || (file.type && !/^image\/(jpeg|png|webp|avif|gif)$/.test(file.type))) throw new Error('Unsupported image');
    image = await createImageBitmap(file);
    const size = Math.min(image.width, image.height);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 512;
    const context = canvas.getContext('2d', { alpha: false });
    context.drawImage(image, (image.width - size) / 2, (image.height - size) / 2, size, size, 0, 0, 512, 512);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.84));
    if (!blob || blob.size > maxArtworkBytes) throw new Error('Image is too large');
    const id = await artworkHash(blob);
    if (selection !== artworkSelection) return;
    await storeArtwork(id, blob);
    const session = room;
    await uploadArtwork(id, blob, session);
    if (selection !== artworkSelection) return;
    selectEffect(9, { artwork: id });
    if (session !== room) void restoreArtwork();
    artworkStatus('Album art added to Picture disc.');
  } catch {
    if (selection === artworkSelection) artworkStatus('Could not load the art. Try a JPG, PNG, or WebP under 24 MB.');
  } finally {
    image?.close();
  }
}

function change(patch, { persist = true, calibrationRequest } = {}) {
  if (apply(patch) && isStudio && persist) saveLayout();
  if (!room) return;
  Object.assign(pending, patch);
  channel?.postMessage(calibrationRequest ? { ...patch, calibrationRequest } : patch);
}

async function request(path, options) {
  const response = await fetch(path, options);
  const signIn = response.status === 401 || response.status === 403 || (response.ok && !response.headers.get('content-type')?.includes('application/json'));
  if (!response.ok || signIn) {
    const message = signIn ? 'Sign in to ChatGPT in this browser to reconnect Spillway.'
      : response.status === 404 ? 'This projector session ended. In the editor, click Open projector again.' : 'Studio connection unavailable.';
    const error = new Error(message);
    error.httpStatus = signIn ? 401 : response.status;
    throw error;
  }
  return response.json();
}

function enterSession(id) {
  channel?.close();
  room = id;
  revision = -1;
  projectorOnline = false;
  projectorPattern = 'off';
  projectorReportedAt = -Infinity;
  reportedPreview = [];
  localCalibrationAck = '';
  localCalibrationAt = -Infinity;
  if ('BroadcastChannel' in window) {
    channel = new BroadcastChannel('spillway-' + id);
    channel.onmessage = ({ data }) => {
      if (!isOutput && typeof data?.calibrationDisplayed === 'string') {
        localCalibrationAck = data.calibrationDisplayed;
        localCalibrationAt = performance.now();
        return;
      }
      channelVersion += 1;
      const patch = cleanPatch(data);
      for (const key of Object.keys(pending)) delete patch[key];
      for (const key of Object.keys(sending || {})) delete patch[key];
      if (apply(patch) && isStudio) saveLayout();
      if (isOutput && typeof data?.calibrationRequest === 'string' && data.scanPattern !== 'off' && renderedPattern === data.scanPattern) {
        channel.postMessage({ calibrationDisplayed: data.calibrationRequest });
      }
    };
  }
  syncControls();
}

async function createSession() {
  const data = await request('api/session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(savedScene(scene)),
  });
  enterSession(data.id);
  sessionStorage.setItem(sessionKey, data.id);
  void restoreArtwork();
  return data.id;
}

function accept(result, observedChannelVersion) {
  if (typeof result.pairingCode === 'string') pairingCode = result.pairingCode;
  projectorOnline = Boolean(result.projectorOnline);
  projectorPattern = result.projectorPattern || 'off';
  projectorReportedAt = performance.now();
  reportedPreview = Array.isArray(result.scene?.scanPreview) ? result.scene.scanPreview : [];
  if (result.revision <= revision || observedChannelVersion !== channelVersion) return;
  revision = result.revision;
  const patch = cleanPatch(result.scene);
  for (const key of Object.keys(pending)) delete patch[key];
  for (const key of Object.keys(sending || {})) delete patch[key];
  if (apply(patch) && isStudio) saveLayout();
}

async function syncRoom() {
  if (!room || sending || reading) return;
  outputSyncNeeded = false;
  const endpoint = 'api/session/' + room + (isOutput ? '?view=output&pattern=' + renderedPattern : '');
  const observedChannelVersion = channelVersion;
  const shouldSend = Object.keys(pending).length > 0;
  try {
    if (shouldSend) {
      sending = pending;
      pending = {};
      const result = await request(endpoint, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(sending),
      });
      sending = null;
      accept(result, observedChannelVersion);
    } else {
      reading = true;
      accept(await request(endpoint), observedChannelVersion);
    }
    if (isRemote) {
      showRemoteControls(true);
      if (cameraLink && projectorOnline) openCameraLink();
    }
    networkStatus('');
  } catch (error) {
    if (sending) pending = { ...sending, ...pending };
    networkStatus(error.message);
    if (isOutput && [401, 404].includes(error.httpStatus)) {
      document.querySelector('#output-prompt').hidden = false;
    }
    if (error.httpStatus === 404) {
      channel?.close();
      room = '';
      projectorOnline = false;
      projectorPattern = 'off';
      if (isOutput) apply({ mode: 'blackout', scanPattern: 'off' });
      if (isRemote) showRemoteControls(false);
      if (isStudio) {
        sessionStorage.removeItem(sessionKey);
        void createSession().catch(failure => status(failure.message));
      }
    }
  } finally {
    sending = null;
    reading = false;
    if (outputSyncNeeded) queueMicrotask(syncRoom);
  }
}

function reportRenderedPattern(pattern) {
  if (renderedPattern === pattern) return;
  renderedPattern = pattern;
  if (isOutput) {
    outputSyncNeeded = true;
    queueMicrotask(syncRoom);
  }
}

const effectButtons = effects.map((effect, index) => `
  <button type="button" class="preset" data-effect="${index}" data-group="${effect.group || ['Texture', 'Music', 'Light', 'Texture', 'Light', 'Light', 'Texture', 'Music'][index]}" aria-pressed="false">
    <span class="preset-art art-${effect.art}" aria-hidden="true"></span>
    <span class="preset-name">${effect.name}</span>
    <span class="preset-caption">${effect.description}</span>
  </button>`).join('');

const main = `
  <header class="topbar">
    <div class="brand"><span class="brand-mark" aria-hidden="true"></span><div><strong>Spillway</strong><span>Projection studio</span></div></div>
    <div class="top-actions">
      <a class="button secondary" href="?view=remote">Join projector</a>
      <button id="pair" class="button secondary" type="button">Pair a phone</button>
      <button id="project" class="button primary" type="button"><span aria-hidden="true">⛶</span> Open projector</button>
    </div>
  </header>
  <main class="workspace">
    <div class="workspace-title"><div><h1>${isRemote ? 'Remote control' : 'Mapping workspace'}</h1><p id="notice" role="status"></p></div>
    <div class="top-actions"><button id="rescan-button" class="button primary" type="button">Quick map</button><button id="realign-button" class="button secondary" type="button" hidden>Realign wall</button><button id="auto-realign" class="button secondary" type="button" aria-pressed="false" hidden>Auto realign</button><button id="camera-button" class="button secondary" type="button">Scan wall</button><button id="saved-layouts" class="button secondary" type="button">Saved layouts</button><button id="blackout" class="button blackout" type="button" aria-pressed="false"><span aria-hidden="true"></span> Blackout</button></div></div>
    <form id="remote-join" class="panel join-panel" hidden>
      <h2>Join the projector</h2>
      <p>On the HP, open <strong>Pair a phone</strong> to find its code.</p>
      <label for="join-code">Pairing code</label>
      <div class="join-actions"><input id="join-code" placeholder="ABCD-1234-EF56" autocomplete="off" autocapitalize="characters" spellcheck="false" required><button type="submit" class="button primary">Join</button></div>
      <a href="/?studio=1">Open the editor on this device</a>
    </form>
    <div class="work-grid">
      <section class="panel stage-panel" aria-label="Projection preview">
        <div class="panel-bar"><h2>Projection preview</h2><div class="stage-actions"><button type="button" class="button secondary" id="add-shape" aria-expanded="false" aria-controls="shape-tools">Add shape</button><button type="button" class="button secondary" id="draw-route">Draw path</button><button type="button" class="text-button" id="guides-toggle" aria-pressed="false">Show corner guides</button><div class="segmented" aria-label="Preview content">
          <button type="button" data-mode="effect">Visual</button><button type="button" data-mode="grid">Test grid</button>
        </div></div></div>
        <div id="shape-tools" class="shape-tools" hidden>
          <div id="shape-types" class="shape-tools-actions"><button type="button" class="button secondary" data-shape="square">Rectangle</button><button type="button" class="button secondary" data-shape="disc">Oval</button><button type="button" class="button secondary" data-shape="polygon">Custom polygon</button></div>
          <p id="shape-draw-status" role="status" hidden></p>
          <button type="button" class="button primary" id="finish-shape" hidden>Finish shape</button><button type="button" class="text-button" id="cancel-shape">Cancel</button>
        </div>
        <div class="transform-bar" id="transform-bar" role="group" aria-label="Transform selected shape">
          <button class="text-button" type="button" data-transform="move" aria-keyshortcuts="G">Move <kbd>G</kbd></button>
          <button class="text-button" type="button" data-transform="rotate" aria-keyshortcuts="R">Rotate <kbd>R</kbd></button>
          <button class="text-button" type="button" data-transform="resize" aria-keyshortcuts="S">Resize <kbd>S</kbd></button>
          <div id="transform-actions" class="transform-actions" hidden>
            <span id="transform-status" role="status"></span>
            <button class="text-button" type="button" data-transform-step="-1" aria-label="Decrease transform">−</button>
            <button class="text-button" type="button" data-transform-step="1" aria-label="Increase transform">+</button>
            <button class="button primary" type="button" id="finish-transform">Done</button>
            <button class="text-button" type="button" id="cancel-transform">Cancel</button>
          </div>
          <button class="button secondary" type="button" id="retouch-wall" aria-expanded="false" aria-controls="retouch-actions">Retouch wall</button>
        </div>
        <div class="transform-bar retouch-bar" id="retouch-actions" aria-label="Retouch wall" hidden>
          <div class="retouch-steps" aria-label="Nudge whole wall">
            <button class="button secondary" type="button" data-retouch="ArrowLeft" aria-label="Retouch left">←</button>
            <button class="button secondary" type="button" data-retouch="ArrowUp" aria-label="Retouch up">↑</button>
            <button class="button secondary" type="button" data-retouch="ArrowDown" aria-label="Retouch down">↓</button>
            <button class="button secondary" type="button" data-retouch="ArrowRight" aria-label="Retouch right">→</button>
            <button class="button secondary" type="button" data-retouch="ccw" aria-label="Retouch counterclockwise">⟲</button>
            <button class="button secondary" type="button" data-retouch="cw" aria-label="Retouch clockwise">⟳</button>
          </div>
          <label class="check-row"><input id="retouch-guides" type="checkbox" checked> Show outlines</label>
          <span id="retouch-readout" role="status"></span>
          <button class="button primary" type="button" id="finish-retouch">Apply retouch</button>
          <button class="text-button" type="button" id="cancel-retouch">Cancel</button>
        </div>
        <div class="shape-tools" id="route-drawing" hidden>
          <p role="status">Click along the route, then finish the path.</p>
          <button type="button" class="button primary" id="finish-route" disabled>Finish path</button>
          <button type="button" class="text-button" id="cancel-route">Cancel</button>
        </div>
        <div class="stage-space">
          <div id="stage" class="stage">
            <canvas id="canvas" aria-label="Live projection preview"></canvas>
            <canvas id="software-output" aria-label="Live projection preview" hidden></canvas>
            <canvas id="mapping-overlay" aria-hidden="true" hidden></canvas>
            <canvas id="editor-shape-guides" aria-hidden="true"></canvas>
            <div class="handle-layer" tabindex="0" aria-label="Select or draw shapes in the projection preview">
              ${['Top left', 'Top right', 'Bottom right', 'Bottom left'].map((name, index) => `
                <button type="button" class="handle" data-corner="${index}" aria-label="${name} corner">${index + 1}</button>`).join('')}
            </div>
            <p id="render-error" role="alert" hidden></p>
          </div>
        </div>
        <div class="stage-footer"><div class="nudges" aria-label="Nudge selected corner"><span id="corner-caption">Corner 1</span><button class="text-button" type="button" data-nudge="ArrowLeft" aria-label="Nudge left">←</button><button class="text-button" type="button" data-nudge="ArrowUp" aria-label="Nudge up">↑</button><button class="text-button" type="button" data-nudge="ArrowDown" aria-label="Nudge down">↓</button><button class="text-button" type="button" data-nudge="ArrowRight" aria-label="Nudge right">→</button></div><div class="range-grid output-brightness"><label for="brightness">Brightness</label><input type="range" id="brightness" min="0" max="1" step="0.01"><output id="brightness-value" for="brightness"></output></div><span id="aspect-caption">16:9</span></div>
      </section>
      <aside class="panel inspector" aria-label="Mapping and effect controls">
        <section class="control-section">
          <div class="section-heading"><h2>Surface</h2><button type="button" class="text-button" id="reset">Reset corners</button></div>
          <label class="select-row surface-picker" id="surface-row" hidden>Selected shape <select id="surface-picker"></select></label>
          <label class="select-row">Output ratio <select id="aspect"><option>16:9</option><option>4:3</option></select></label>
          <label class="select-row">Output resolution <select id="resolution">${outputResolutions.map(height => `<option value="${height}">${height}p</option>`).join('')}</select></label>
          <label class="select-row">Artwork detail <select id="artwork-detail" aria-label="Artwork detail"><option value="performance">Performance</option><option value="balanced">Balanced</option><option value="high">High</option></select></label>
          <div class="surface-footer"><button class="text-button" id="review-last-scan" type="button" hidden>Review scan</button><button class="text-button" id="save-last-scan" type="button" hidden>Save scan</button><button class="text-button" id="delete-surface" type="button" hidden>Remove shape</button><button class="text-button" id="undo" type="button" disabled>Undo</button></div>
        </section>
        <section class="control-section">
          <div class="section-heading"><h2>Visual settings</h2><button class="text-button" id="shuffle" type="button">Shuffle</button></div>
          <div class="swatches" aria-label="Color palette">
            ${palettes.map((palette, index) => `<button type="button" data-palette="${index}" title="${palette.name}" aria-label="${palette.name}" style="--c1:${palette.colors[0]};--c2:${palette.colors[1]};--c3:${palette.colors[2]}"></button>`).join('')}
          </div>
          <div class="range-grid">
            <label for="speed">Speed</label><input type="range" id="speed" min="0" max="2" step="0.05"><output id="speed-value" for="speed"></output>
          </div>
          <div class="range-grid shape-brightness" id="shape-brightness-row" hidden><label for="shape-brightness">Shape brightness</label><input type="range" id="shape-brightness" min="0" max="1" step="0.01"><output id="shape-brightness-value" for="shape-brightness"></output></div>
        </section>
        <section class="control-section">
          <div class="section-heading"><h2>Artwork and edges</h2></div>
          <div class="range-grid detail-range"><label id="scene-scale-label" for="scene-scale">Scene size</label><input id="scene-scale" type="range" min="0.45" max="1.3" step="0.05"><output id="scene-scale-readout" for="scene-scale"></output></div>
          <div class="scene-size-actions"><p id="scene-scale-target"></p><button type="button" class="text-button" id="fit-small-frames">Fit small frames</button></div>
          <div id="edge-settings" hidden>
            <label class="select-row">Edge effect <select id="edge-effect" aria-label="Edge effect"><option value="off">Off</option><option value="glow">Glow</option><option value="lights">String lights</option><option value="melt">Melt over the edge</option></select></label>
            <div id="edge-amount" hidden>
              <div class="range-grid detail-range"><label for="edge-width">Edge width</label><input id="edge-width" type="range" min="0.35" max="2" step="0.05"><output id="edge-width-readout" for="edge-width"></output></div>
              <label class="check-row"><input id="edge-only" type="checkbox"> Edge only</label>
            </div>
          </div>
        </section>
        <section class="control-section path-section" id="path-settings" hidden>
          <div class="section-heading"><h2>Paths</h2><button id="remove-path" type="button" class="text-button">Remove path</button></div>
          <label class="select-row">Selected path <select id="path-picker" aria-label="Selected path"></select></label>
          <label class="select-row">Actors <select id="path-actor" aria-label="Path actors"><option value="cars">Racecars</option><option value="runners">Runners</option><option value="train">Train</option></select></label>
          <label class="select-row">Track <select id="path-track" aria-label="Path track"><option value="rail">Track</option><option value="lights">String lights</option><option value="off">Invisible</option></select></label>
          <label class="check-row"><input id="path-loop" type="checkbox"> Close the loop</label>
          <div class="range-grid detail-range"><label for="path-speed">Travel speed</label><input id="path-speed" type="range" min="0.15" max="2" step="0.05"><output id="path-speed-readout" for="path-speed"></output></div>
          <div class="range-grid detail-range"><label for="path-size">Actor size</label><input id="path-size" type="range" min="0.4" max="2" step="0.05"><output id="path-size-readout" for="path-size"></output></div>
          <button id="edit-path" type="button" class="text-button">Edit path points</button>
        </section>
        <section class="control-section audio-section">
          <div class="section-heading"><h2>Audio input</h2><div class="meter" aria-label="Audio levels"><i></i><i></i><i></i></div></div>
          <div class="audio-actions">
            <button type="button" class="button secondary" id="microphone">Use mic</button>
            <button type="button" class="button secondary" id="tab-audio" hidden>Share audio</button>
            <label class="button secondary upload-button" for="audio-file">Load track</label><input class="visually-hidden" id="audio-file" type="file" accept="audio/*">
          </div>
          <p id="audio-label" role="status" hidden></p>
          <button type="button" class="text-button" id="stop-audio" hidden>Stop audio</button>
          <div class="range-grid audio-range"><label for="response">Sensitivity</label><input type="range" id="response" min="0" max="3" step="0.05"><output id="response-value" for="response"></output></div>
        </section>
        <section class="control-section music-section">
          <div class="section-heading"><h2>Music scenes</h2></div>
          <div class="select-row"><label for="beat-every">Beat scenes</label><select id="beat-every">${beatIntervals.map(count => `<option value="${count}">${count ? `Every ${count} beats` : 'Off'}</option>`).join('')}</select></div>
          <p id="beat-scene-status" role="status" hidden></p>
          <div class="layout-actions artwork-actions"><label class="button secondary upload-button" for="album-art">Add album art</label><input class="visually-hidden" id="album-art" type="file" accept="image/png,image/jpeg,image/webp,image/avif,image/gif"><button id="remove-art" type="button" class="text-button" hidden>Remove art</button></div>
          <p id="album-art-status" role="status" hidden></p>
        </section>
        <section class="control-section layout-section">
          <div class="section-heading"><h2>Layout</h2><span>Saved on this device</span></div>
          <div class="layout-actions"><button type="button" class="text-button" id="save-layout">Save layout</button><button type="button" class="text-button" id="export">Export</button><label for="import" class="text-button upload-button">Import</label><input id="import" class="visually-hidden" type="file" accept=".json,application/json"></div>
        </section>
      </aside>
    </div>
    <section class="library" aria-label="Visual library">
      <div class="library-title"><h2>Visual library</h2><span id="effect-target-all" class="apply-all" hidden>Effects apply to all shapes</span><label class="apply-all" id="apply-all-row" hidden><input type="checkbox" id="apply-all"> Apply to all shapes</label></div>
      <div class="city-feature" id="city-feature">
        <div class="city-feature-content"><h3>Scrolling city</h3><p id="city-feature-status" role="status">A shared city across your wall.</p>
          <div class="city-feature-actions"><button id="use-city" class="button primary" type="button">Use city</button><button id="open-city" class="button secondary" type="button">City settings</button></div>
        </div>
      </div>
      <div class="library-tools">
        <div class="segmented library-filters" aria-label="Filter visuals">${['All', 'Scenes', 'Music', 'Light', 'Texture'].map(group => `<button type="button" data-filter="${group}" aria-pressed="${group === 'All'}">${group}</button>`).join('')}</div>
        <input type="search" id="visual-search" aria-label="Search visuals" placeholder="Search visuals" autocomplete="off">
      </div>
      <div class="preset-grid">${effectButtons}</div>
      <p id="visual-empty" hidden>No visuals match your search.</p>
    </section>
  </main>
  ${cityDialog}
  <dialog id="layout-library">
    <div class="dialog-body"><div class="section-heading"><h2>Saved layouts</h2><button type="button" class="text-button" id="close-layout-library">Close</button></div>
      <form id="layout-save-form" hidden><label for="layout-name">Name</label><div class="join-actions"><input id="layout-name" required maxlength="64"><button class="button primary" type="submit">Save</button></div></form>
      <p id="layout-library-status" role="status"></p><ul id="layout-library-list"></ul>
    </div>
  </dialog>
  <dialog id="pair-dialog">
    <div class="dialog-body"><div class="section-heading"><h2>Pair a phone</h2><button type="button" class="text-button" id="close-pair">Close</button></div>
      <p>Scan the code with your iPhone or iPad to control this session.</p>
      <img id="pair-qr" width="192" height="192" alt="QR code for the remote control">
      <div class="pair-code"><span>Pairing code</span><strong id="pair-code"></strong></div>
      <label for="pair-url">Session link</label><input type="url" id="pair-url" readonly>
      <button type="button" class="button primary" id="copy-pair">Copy link</button>
      <p id="pair-notice" role="status"></p>
    </div>
  </dialog>
  <dialog id="scan-dialog">
    <div class="dialog-body"><div class="section-heading"><h2 id="scan-heading">Scan the room</h2><button type="button" class="text-button" id="close-scan">Close</button></div>
      <p id="scan-instructions">Frame the whole projection. Keep the camera and projector still while the pattern changes.</p>
      <div class="select-row" id="camera-source-row" hidden><label for="camera-source">Camera</label><select id="camera-source"></select></div>
      <div id="scan-target-row" class="scan-target-row" hidden>
        <label>Scan target <select id="scan-target"><option value="auto">Room shapes</option><option value="frames">Framed records</option><option value="mixed">Records and sleeves</option></select></label>
        <label id="scan-count-row">Expected frames <select id="scan-count"><option value="0">Auto</option>${Array.from({ length: 8 }, (_, index) => `<option${index === 2 ? ' selected' : ''}>${index + 1}</option>`).join('')}</select></label>
      </div>
      <div id="camera-frame" class="camera-frame"><video id="camera-preview" playsinline muted autoplay></video>
        <canvas id="wall-guide-photo" aria-label="Camera photo with numbered calibration crosses" aria-describedby="scan-notice" hidden></canvas>
        <div id="scan-review-image" hidden><canvas id="scan-review" aria-label="Camera image with detected frame outlines"></canvas>
          <div id="scan-review-handles" hidden>${['Top left', 'Top right', 'Bottom right', 'Bottom left'].map((position, index) => `<button type="button" class="handle" aria-label="${position} review corner" data-review-corner="${index}">${index + 1}</button>`).join('')}</div>
          <button id="scan-review-move" type="button" class="handle" aria-label="Move the whole outline" hidden>✥</button>
        </div>
      </div>
      <fieldset class="camera-framing" id="camera-framing" aria-label="Camera framing" hidden>
        <div class="camera-zoom"><label for="camera-zoom">Camera zoom</label><input type="range" id="camera-zoom" min="1" max="3" value="1" step="0.05"><output id="camera-zoom-value" for="camera-zoom">1×</output></div>
        <div class="select-row"><label for="scan-timing">Pattern timing</label><select id="scan-timing"><option value="steady">Automatic</option><option value="slow">Extra slow</option></select></div>
        <div class="camera-frame-actions"><button class="button secondary" type="button" id="camera-wide">Reset to 1×</button><button class="button secondary" type="button" id="camera-markers" aria-pressed="false">Show framing markers</button><button class="button secondary" type="button" id="camera-restart">Restart camera</button></div>
        <div id="marker-brightness-controls" hidden>
          <div class="camera-zoom"><label for="marker-brightness">Marker brightness</label><input type="range" id="marker-brightness" min="4" max="90" value="56" step="1"><output id="marker-brightness-value" for="marker-brightness">56%</output></div>
          <button id="auto-marker-brightness" class="text-button" type="button" aria-pressed="true">Auto brightness</button>
        </div>
      </fieldset>
      <div class="camera-frame-actions">
        <button id="scan-start" type="button" class="button primary" disabled>Scan for frames</button>
        <button id="scan-wall-markers" type="button" class="button secondary" disabled>Scan with wall markers</button>
        <button id="scan-click-guides" type="button" class="button secondary" disabled>Calibrate by clicking</button>
      </div>
      <div id="wall-guide-actions" class="camera-frame-actions" hidden>
        <button id="undo-guide-point" type="button" class="button secondary" disabled>Undo last point</button>
        <button id="retake-guide-photo" type="button" class="button secondary">Retake photo</button>
        <button id="cancel-wall-guide" type="button" class="button secondary">Cancel alignment</button>
      </div>
      <div id="scan-review-controls" class="scan-review-controls" hidden>
        <p>Drag the center grip to move an outline. Drag a numbered corner to reshape it.</p>
        <div class="scan-review-actions"><label>Selected <select id="scan-review-pick"></select></label><button id="scan-review-prompt" class="text-button" type="button" aria-pressed="false">Pick item</button><button id="scan-review-remove" class="text-button" type="button">Remove selected</button><button id="scan-review-add" class="text-button" type="button">Mark corners</button></div>
        <div class="scan-review-actions review-adjustments">
          <button id="scan-review-zoom" class="button secondary" type="button" aria-pressed="false">Zoom to shape</button>
          <div class="nudges" role="group" aria-label="Move the whole outline">${[['Left', '←'], ['Up', '↑'], ['Down', '↓'], ['Right', '→']].map(([direction, arrow]) => `<button class="text-button" type="button" data-review-nudge="Arrow${direction}" aria-label="Move outline ${direction.toLowerCase()}">${arrow}</button>`).join('')}</div>
          <button class="text-button" type="button" data-review-resize="0.95">Smaller</button><button class="text-button" type="button" data-review-resize="1.05">Larger</button>
          <button id="scan-review-undo" class="text-button" type="button">Undo edit</button>
        </div>
        <div class="scan-review-actions"><button id="scan-review-apply" class="button primary" type="button">Apply frame outlines</button><button id="scan-review-preview" class="button secondary" type="button" aria-pressed="false">Preview on projector</button><button id="save-review-scan" class="button secondary" type="button">Save scan</button><button id="scan-back-to-camera" class="button secondary" type="button">Back to camera</button></div>
      </div>
      <p id="scan-notice" role="status"></p>
      <button id="scan-reconnect-projector" class="button secondary" type="button" hidden>Reconnect projector</button>
      <p id="camera-permission-help" hidden></p>
      <button id="camera-retry" type="button" class="button secondary" hidden>Retry camera</button>
      <div id="camera-handoff" class="camera-handoff" hidden>
        <p id="camera-handoff-instructions"></p>
        <label for="camera-link-url">Camera link</label>
        <div class="join-actions"><input id="camera-link-url" type="url" readonly><button id="camera-link-copy" type="button" class="button secondary">Copy link</button></div>
        <a id="camera-link-open" class="button secondary" target="_blank" rel="noopener noreferrer">Open camera page</a>
        <p id="camera-link-notice" role="status"></p>
      </div>
    </div>
  </dialog>`;

if (isOutput) {
  document.body.classList.add('output-page');
  document.title = 'Spillway Projector Output';
  app.innerHTML = `<main class="output-shell"><div class="output-stage"><canvas id="canvas" aria-label="Projection output"></canvas><canvas id="software-output" aria-label="Projection output" hidden></canvas><canvas id="mapping-overlay" aria-hidden="true" hidden></canvas><canvas id="alignment-probe" aria-hidden="true" hidden></canvas><canvas id="calibration-output" aria-hidden="true" hidden></canvas><canvas id="corner-guides" aria-hidden="true" hidden></canvas></div>
    <div id="output-prompt"><p id="notice" role="status">Move this window to the projector display, then go fullscreen.</p>
    <button class="button primary" id="fullscreen" type="button">Enter fullscreen</button>
    <button class="text-button" type="button" id="projector-graphics">Use compatible graphics</button>
    <button class="text-button" type="button" id="hide-output-prompt">Hide controls</button></div></main>`;
} else {
  app.innerHTML = main;
  if (isRemote) {
    document.body.classList.add('remote-page');
    document.querySelector('.top-actions').remove();
    document.querySelector('.layout-section').remove();
    document.querySelector('.audio-section').remove();
    document.querySelector('.music-section').remove();
    showRemoteControls(false);
    document.querySelector('#remote-join').addEventListener('submit', event => {
      event.preventDefault();
      void joinByCode(document.querySelector('#join-code').value);
    });
  }
  openCameraLink = bindCamera();
}

function showRemoteControls(connected) {
  document.querySelector('#remote-join').hidden = connected;
  document.querySelector('.work-grid').hidden = !connected;
  document.querySelector('.library').hidden = !connected;
  document.querySelector('#blackout').hidden = !connected;
  document.querySelector('#camera-button').hidden = !connected;
  document.querySelector('#rescan-button').hidden = !connected;
  document.querySelector('#saved-layouts').hidden = !connected;
}

async function joinByCode(rawCode) {
  const code = rawCode.replace(/[\s-]/g, '').toUpperCase();
  if (!/^[0-9A-F]{12}$/.test(code)) return status('Enter the 12-character code shown on the HP.');
  const button = document.querySelector('#remote-join button');
  button.disabled = true;
  status('Connecting to the projector…');
  try {
    const { id } = await request('api/join/' + code);
    enterSession(id);
    history.replaceState(null, '', '?view=remote' + (cameraLink ? '&camera=1' : '') + '#' + id);
    await syncRoom();
  } catch (error) {
    status(error.httpStatus === 404 ? 'That code is unavailable. Check Pair a phone on the HP for the current code.' : error.message);
    networkError = null;
  } finally {
    button.disabled = false;
  }
}

const canvas = document.querySelector('#canvas');
const softwareOutput = document.querySelector('#software-output');
const calibrationOutput = document.querySelector('#calibration-output');
const cornerGuides = document.querySelector('#corner-guides');
const stage = document.querySelector('#stage');
let updateShapeGuides;
const handles = [...document.querySelectorAll('[data-corner]')];
const presetButtons = [...document.querySelectorAll('[data-effect]')];
const palettesButtons = [...document.querySelectorAll('[data-palette]')];
const modeButtons = [...document.querySelectorAll('[data-mode]')];
const sliders = ['speed', 'brightness', 'response'].map(name => ({
  name, input: document.querySelector('#' + name), value: document.querySelector('#' + name + '-value'),
})).filter(control => control.input);

function syncControls() {
  const ratio = aspectRatio(scene);
  if (isOutput) {
    document.documentElement.style.setProperty('--ratio', ratio);
    drawCornerGuides(cornerGuides, scene);
    return;
  }
  stage.style.aspectRatio = ratio;
  activeSurface = Math.min(activeSurface, Math.max(0, scene.surfaces.length - 1));
  const surface = scene.surfaces[activeSurface];
  const corners = surface?.corners || scene.corners;
  const canAdjust = Boolean(surface) || !scene.surfaces.length;
  handles.forEach((handle, index) => {
    const [x, y] = corners[index];
    handle.style.left = (x * 100) + '%';
    handle.style.top = (y * 100) + '%';
    handle.classList.toggle('active', index === activeCorner);
    handle.hidden = !canAdjust;
  });
  const effect = surface?.effect ?? (scene.surfaces.length ?
    (scene.surfaces.every(item => item.effect === scene.surfaces[0].effect) ? scene.surfaces[0].effect : undefined) : scene.effect);
  presetButtons.forEach(button => button.setAttribute('aria-pressed', Number(button.dataset.effect) === effect));
  palettesButtons.forEach(button => button.setAttribute('aria-pressed', Number(button.dataset.palette) === scene.palette));
  modeButtons.forEach(button => button.setAttribute('aria-pressed', button.dataset.mode === scene.mode));
  sliders.forEach(({ name, input, value }) => {
    input.value = scene[name];
    value.value = name === 'brightness' ? Math.round(scene[name] * 100) + '%' : scene[name].toFixed(2) + '×';
  });
  document.querySelector('#aspect').value = scene.aspect;
  document.querySelector('#resolution').value = scene.resolution;
  document.querySelector('#artwork-detail').value = scene.artworkDetail;
  document.querySelectorAll('[data-transform]').forEach(button => { button.disabled = !canAdjust; });
  const scope = visualTargetsAll();
  const canScaleScene = scope && scene.surfaces.length
    ? scene.surfaces.some(surface => effects[surface.effect].illustration)
    : Boolean(effects[surface?.effect ?? scene.effect].illustration);
  const scale = (scope ? scene.sceneScale : surface?.sceneScale ?? scene.sceneScale) ?? defaultSceneScale;
  const scaleInput = document.querySelector('#scene-scale');
  scaleInput.value = scale;
  scaleInput.disabled = !canScaleScene;
  document.querySelector('#fit-small-frames').disabled = !canScaleScene;
  document.querySelector('#scene-scale-readout').value = canScaleScene ? Math.round(scale * 100) + '%' : '—';
  document.querySelector('#scene-scale-target').textContent = !canScaleScene ? 'Available with an illustrated scene.' :
    scope && scene.surfaces.length ? 'Changes illustrated scenes across the wall.' : 'Changes content inside the outline.';
  document.querySelector('#edge-settings').hidden = !scene.surfaces.length;
  const edgeSurface = surface || scene.surfaces[0];
  document.querySelector('#edge-effect').value = edgeSurface?.edge || 'off';
  document.querySelector('#edge-amount').hidden = !edgeSurface?.edge || edgeSurface.edge === 'off';
  const edgeWidth = edgeSurface?.edgeWidth ?? 1;
  document.querySelector('#edge-width').value = edgeWidth;
  document.querySelector('#edge-width-readout').value = Math.round(edgeWidth * 100) + '%';
  document.querySelector('#edge-only').checked = Boolean(edgeSurface?.edgeOnly);
  const paths = scene.paths || [];
  document.querySelector('#path-settings').hidden = !paths.length;
  const pathPicker = document.querySelector('#path-picker');
  activePath = Math.max(0, Math.min(activePath, paths.length - 1));
  if (pathPicker.options.length !== paths.length) pathPicker.replaceChildren(...paths.map((_, index) => new Option('Path ' + (index + 1), index)));
  pathPicker.value = activePath;
  const path = paths[activePath];
  if (path) {
    for (const key of ['actor', 'track', 'speed', 'size']) document.querySelector('#path-' + key).value = path[key];
    document.querySelector('#path-loop').checked = path.loop;
    document.querySelector('#path-loop').disabled = path.points.length < 3;
    document.querySelector('#path-speed-readout').value = path.speed.toFixed(2) + '×';
    document.querySelector('#path-size-readout').value = Math.round(path.size * 100) + '%';
  }
  document.querySelector('#aspect-caption').textContent = scene.aspect;
  document.querySelector('#use-city').textContent = scene.surfaces.length ? 'City on all shapes' : 'Use city';
  document.querySelector('#apply-all-row').hidden = scene.surfaces.length < 2 || !surface;
  document.querySelector('#effect-target-all').hidden = !scene.surfaces.length || Boolean(surface);
  document.querySelector('#shape-brightness-row').hidden = !surface;
  const shapeBrightness = surface?.brightness ?? 1;
  document.querySelector('#shape-brightness').value = shapeBrightness;
  document.querySelector('#shape-brightness-value').value = Math.round(shapeBrightness * 100) + '%';
  document.querySelector('#corner-caption').textContent = 'Corner ' + (activeCorner + 1);
  document.querySelectorAll('[data-nudge]').forEach(button => { button.disabled = !canAdjust; });
  const guideButton = document.querySelector('#guides-toggle');
  guideButton.setAttribute('aria-pressed', scene.guides);
  guideButton.textContent = scene.guides ? 'Hide corner guides' : 'Show corner guides';
  document.querySelector('#blackout').setAttribute('aria-pressed', scene.mode === 'blackout');
  document.querySelector('#undo').disabled = undo.length === 0;
  document.querySelector('#reset').hidden = Boolean(scene.surfaces.length);
  document.querySelector('#delete-surface').hidden = !surface;
  document.querySelector('#surface-row').hidden = !scene.surfaces.length;
  document.querySelector('#realign-button').hidden = !scene.surfaces.length;
  document.querySelector('#auto-realign').hidden = !scene.surfaces.length;
  const picker = document.querySelector('#surface-picker');
  picker.replaceChildren(new Option('No shape selected', -1), ...scene.surfaces.map((surface, index) => new Option(surfaceName(surface) + ' ' + (index + 1), index)));
  picker.value = activeSurface;
  updateShapeGuides?.();
  if (isStudio) {
    document.querySelector('#beat-every').value = scene.beatEvery;
    document.querySelector('#remove-art').hidden = !scene.artwork;
    updateBeatStatus();
  }
}

function currentCorners() {
  return scene.surfaces[activeSurface]?.corners || scene.corners;
}

function surfaceName(surface) {
  return surface.label || (surface.shape === 'disc' ? 'Round surface' : 'Shape');
}

const directions = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

function translateCorners(corners, [dx, dy]) {
  const movement = [dx, dy].map((delta, axis) => {
    const values = corners.map(point => point[axis]);
    return Math.max(-Math.min(...values), Math.min(1 - Math.max(...values), delta));
  });
  return corners.map(([x, y]) => [Math.min(1, Math.max(0, x + movement[0])), Math.min(1, Math.max(0, y + movement[1]))]);
}

function updateSurface(patch) {
  return scene.surfaces.map((surface, index) => index === activeSurface ? { ...surface, ...patch } : surface);
}

function moveCorner(index, x, y) {
  if (scene.surfaces.length && activeSurface < 0) return;
  const corners = currentCorners().map((point, i) => i === index
    ? [Math.min(1, Math.max(0, x)), Math.min(1, Math.max(0, y))]
    : point);
  if (validCorners(corners)) change(scene.surfaces.length ? { surfaces: updateSurface({ corners }) } : { corners }, { persist: false });
}

function rememberLayout(layout = { corners: scene.corners, surfaces: scene.surfaces, paths: scene.paths }) {
  undo.push({ layout, selected: activeSurface, path: activePath });
  if (undo.length > 40) undo.shift();
}

function setMode(mode) {
  if (mode !== 'blackout') previousMode = mode;
  change({ mode });
}

function focusCorner(index) {
  activeCorner = index;
  if (scene.guides) change({ guideCorner: index, guideSurface: Math.max(0, activeSurface) }, { persist: false });
  syncControls();
}

function selectSurface(index) {
  activeSurface = index;
  if (index < 0 && scene.guides) change({ guides: false }, { persist: false });
  focusCorner(activeCorner);
}

function nudgeCorner(index, direction, step) {
  focusCorner(index);
  const [dx, dy] = direction;
  const before = currentCorners();
  const layout = { corners: scene.corners, surfaces: scene.surfaces };
  moveCorner(index, before[index][0] + dx * step, before[index][1] + dy * step);
  if (currentCorners() !== before) {
    rememberLayout(layout);
    if (isStudio) saveLayout();
    syncControls();
  }
}

function toggleBlackout() {
  if (scene.mode === 'blackout') setMode(previousMode);
  else {
    previousMode = scene.mode;
    change({ mode: 'blackout', scanPattern: 'off' });
  }
}

function targetsAllShapes() {
  return activeSurface < 0 || document.querySelector('#apply-all').checked;
}

function visualTargetsAll() {
  const selected = scene.surfaces[activeSurface];
  if (!selected || targetsAllShapes()) return true;
  if (selected.edgeOnly) return false;
  if (selected.effect === aquariumEffect) return scene.surfaces.some(surface => surface !== selected && surface.effect === aquariumEffect && !surface.edgeOnly);
  return selected.effect === cityEffect && !selected.city && scene.city.layout !== 'fit' &&
    scene.surfaces.some(surface => surface !== selected && surface.effect === cityEffect && !surface.city && !surface.edgeOnly);
}

function joinCityScene(surface) {
  const { city, ...shared } = surface;
  return { ...shared, effect: cityEffect };
}

function selectEffect(effect, extra = {}, index = targetsAllShapes() ? -1 : activeSurface) {
  const { city, ...otherSettings } = extra;
  const visuals = !scene.surfaces.length ? { effect } : index < 0
    ? { effect, surfaces: scene.surfaces.map(surface => effect === cityEffect ? joinCityScene(surface) : { ...surface, effect }) } : { surfaces: scene.surfaces.map((surface, position) => position === index
      ? { ...surface, effect, ...(city ? { city } : {}) } : surface) };

  if (audio) audio.beats = 0;
  change({ ...visuals, ...otherSettings, ...(index < 0 && city ? { city } : {}), mode: 'effect', guides: false, beatScene: 0, scanPattern: 'off', scanPreview: [] });
  if (scene.brightness === 0) status('Raise Brightness below the projection preview to see the effect.');
  previousMode = 'effect';
}

function bindControls() {
  document.querySelectorAll('[data-nudge]').forEach(button => button.addEventListener('click', event => {
    nudgeCorner(activeCorner, directions[button.dataset.nudge], event.shiftKey ? 0.02 : 0.0025);
  }));
  document.querySelector('#guides-toggle').addEventListener('click', () => {
    if (!scene.guides && scene.surfaces.length && activeSurface < 0) selectSurface(0);
    change({ guides: !scene.guides, guideCorner: activeCorner, guideSurface: Math.max(0, activeSurface) }, { persist: false });
  });
  const layer = stage.querySelector('.handle-layer');
  const shapeGuides = document.querySelector('#editor-shape-guides');
  const addShape = document.querySelector('#add-shape');
  const shapeTools = document.querySelector('#shape-tools');
  const shapeTypes = document.querySelector('#shape-types');
  const shapeStatus = document.querySelector('#shape-draw-status');
  const finishShape = document.querySelector('#finish-shape');
  let moving;
  let transform;
  let retouch;
  let pointer;
  let routePoints;
  let editingPath = -1;
  let routeDrag;
  const routeTools = document.querySelector('#route-drawing');
  const finishRoute = document.querySelector('#finish-route');
  const transformActions = document.querySelector('#transform-actions');
  const transformNotice = document.querySelector('#transform-status');
  const transformButtons = [...document.querySelectorAll('[data-transform]')];
  let drawingType;
  let shapeDrag;
  let polygonPoints = [];
  function stagePoint(event) {
    const bounds = stage.getBoundingClientRect();
    return [(event.clientX - bounds.left) / bounds.width, (event.clientY - bounds.top) / bounds.height]
      .map(value => Math.max(0, Math.min(1, value)));
  }

  function shapeBox(first, last) {
    let [left, top] = first.map((value, axis) => Math.min(value, last[axis]));
    let [right, bottom] = first.map((value, axis) => Math.max(value, last[axis]));
    if (Math.hypot(right - left, bottom - top) < 0.012) {
      const width = 0.20, height = drawingType === 'disc' ? width * aspectRatio(scene) : 0.23;
      left = Math.max(0, Math.min(1 - width, first[0] - width / 2));
      top = Math.max(0, Math.min(1 - height, first[1] - height / 2));
      right = left + width;
      bottom = top + height;
    }
    return [[left, top], [right, top], [right, bottom], [left, bottom]];
  }

  updateShapeGuides = () => {
    const width = stage.clientWidth, height = stage.clientHeight;
    if (!width || !height) return;
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    const pixelWidth = Math.round(width * scale), pixelHeight = Math.round(height * scale);
    if (shapeGuides.width !== pixelWidth) shapeGuides.width = pixelWidth;
    if (shapeGuides.height !== pixelHeight) shapeGuides.height = pixelHeight;
    const context = shapeGuides.getContext('2d');
    if (!context) return;
    context.setTransform(scale, 0, 0, scale, 0, 0);
    context.clearRect(0, 0, width, height);
    context.lineJoin = 'round';
    function trace(points, selected, closed = true) {
      if (!points.length) return;
      context.beginPath();
      points.forEach(([x, y], index) => index ? context.lineTo(x * width, y * height) : context.moveTo(x * width, y * height));
      if (closed) context.closePath();
      context.setLineDash(selected ? [] : [4, 4]);
      context.strokeStyle = '#080a0c';
      context.lineWidth = selected ? 3 : 2.3;
      context.stroke();
      context.strokeStyle = selected ? '#e1ff40' : '#bbbfcce0';
      context.lineWidth = selected ? 1.7 : 1;
      context.stroke();
    }
    scene.surfaces.forEach((surface, index) => trace(surfaceOutline(surface), index === activeSurface && !drawingType && !routePoints));
    if (routePoints?.length) {
      trace(routePoints, true, false);
      context.fillStyle = '#ffe8a7';
      for (const [x, y] of routePoints) {
        context.beginPath(); context.arc(x * width, y * height, 4, 0, Math.PI * 2); context.fill();
      }
    }
    if (shapeDrag) trace(surfaceOutline({ shape: drawingType, corners: shapeBox(shapeDrag.start, shapeDrag.end) }), true);
    if (polygonPoints.length) {
      trace(polygonPoints, true, false);
      context.fillStyle = '#e1ff40';
      for (const [x, y] of polygonPoints) {
        context.beginPath();
        context.arc(x * width, y * height, 3.5, 0, Math.PI * 2);
        context.fill();
      }
    }
  };
  new ResizeObserver(() => updateShapeGuides()).observe(stage);

  function dismissShapeTools() {
    drawingType = undefined;
    shapeDrag = undefined;
    polygonPoints = [];
    shapeTools.hidden = true;
    addShape.setAttribute('aria-expanded', 'false');
    layer.classList.remove('drawing');
    updateShapeGuides();
  }

  function addDrawnShape(surface) {
    if (scene.surfaces.length >= maxSurfaces) {
      status('This layout has ' + maxSurfaces + ' shapes. Remove one before adding another.');
      dismissShapeTools();
      return;
    }
    if (!validCorners(surface.corners)) {
      shapeStatus.textContent = 'Draw a larger shape so it has enough room to project.';
      return;
    }
    const effect = scene.surfaces[activeSurface]?.effect ?? scene.effect;
    rememberLayout();
    activeSurface = scene.surfaces.length;
    change({ surfaces: [...scene.surfaces, { ...surface, effect }], mode: 'effect', scanPattern: 'off', scanPreview: [], guides: false });
    dismissShapeTools();
  }

  function finishPolygon() {
    if (polygonPoints.length < 3) return;
    const edgeSide = ([x, y], [ax, ay], [bx, by]) => (bx - ax) * (y - ay) - (by - ay) * (x - ax);
    for (let first = 0; first < polygonPoints.length - 2; first += 1) {
      const a = polygonPoints[first], b = polygonPoints[first + 1];
      for (let second = first + 2; second < polygonPoints.length; second += 1) {
        if (first === 0 && second === polygonPoints.length - 1) continue;
        const c = polygonPoints[second], d = polygonPoints[(second + 1) % polygonPoints.length];
        if (edgeSide(c, a, b) * edgeSide(d, a, b) < 0 && edgeSide(a, c, d) * edgeSide(b, c, d) < 0) {
          shapeStatus.textContent = 'The edges cross. Press Backspace to undo a corner, or cancel and redraw.';
          layer.focus();
          return;
        }
      }
    }
    const xs = polygonPoints.map(point => point[0]), ys = polygonPoints.map(point => point[1]);
    const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys);
    const corners = [[left, top], [right, top], [right, bottom], [left, bottom]];
    const area = Math.abs(polygonPoints.reduce((sum, [x, y], index) => {
      const [priorX, priorY] = polygonPoints.at(index - 1);
      return sum + priorX * y - priorY * x;
    }, 0)) / 2;
    if (area <= 0.0005 || !validCorners(corners)) {
      shapeStatus.textContent = 'Choose corners around a larger area.';
      return;
    }
    addDrawnShape({ shape: 'polygon', corners, mask: polygonPoints.map(([x, y]) => [(x - left) / (right - left), (y - top) / (bottom - top)]) });
  }

  addShape.addEventListener('click', () => {
    finishTransform(false);
    finishRetouch(false);
    closeRoute();
    if (!shapeTools.hidden) return dismissShapeTools();
    if (scene.surfaces.length >= maxSurfaces) return status('This layout has ' + maxSurfaces + ' shapes. Remove one before adding another.');
    shapeTools.hidden = false;
    shapeTypes.hidden = false;
    shapeStatus.hidden = true;
    finishShape.hidden = true;
    addShape.setAttribute('aria-expanded', 'true');
    shapeTypes.querySelector('button').focus();
  });
  shapeTypes.querySelectorAll('button').forEach(button => button.addEventListener('click', () => {
    drawingType = button.dataset.shape;
    shapeTypes.hidden = true;
    shapeStatus.hidden = false;
    shapeStatus.textContent = drawingType === 'polygon' ? 'Click around the outline, then choose Finish shape.' : 'Drag to draw, or click to place a shape.';
    finishShape.hidden = drawingType !== 'polygon';
    finishShape.disabled = true;
    layer.classList.add('drawing');
    layer.focus();
    updateShapeGuides();
  }));
  finishShape.addEventListener('click', finishPolygon);
  document.querySelector('#cancel-shape').addEventListener('click', () => { dismissShapeTools(); addShape.focus(); });
  layer.addEventListener('keydown', event => {
    if (event.key === 'Enter' && drawingType === 'polygon') {
      event.preventDefault();
      finishPolygon();
    } else if (event.key === 'Backspace' && drawingType === 'polygon') {
      event.preventDefault();
      polygonPoints.pop();
      finishShape.disabled = polygonPoints.length < 3;
      shapeStatus.textContent = 'Click around the outline, then choose Finish shape.';
      updateShapeGuides();
    }
  });
  function routeButtons() {
    finishRoute.disabled = (routePoints?.length || 0) < 2 ||
      !routePoints.some((point, index) => index > 0 && Math.hypot(point[0] - routePoints[0][0], point[1] - routePoints[0][1]) > 0.008);
    updateShapeGuides();
  }

  function closeRoute() {
    routePoints = undefined;
    routeDrag = undefined;
    editingPath = -1;
    routeTools.hidden = true;
    if (!drawingType) layer.classList.remove('drawing');
    updateShapeGuides();
  }

  function beginRoute(index = -1) {
    finishTransform(false);
    finishRetouch(false);
    dismissShapeTools();
    if (index < 0 && scene.paths.length >= maxPaths) return status('Remove a path before adding another.');
    editingPath = index;
    routePoints = index < 0 ? [] : [...scene.paths[index].points];
    routeTools.hidden = false;
    routeTools.querySelector('p').textContent = index < 0 ? 'Click along the route, then finish the path.' :
      'Drag a dot to move it. Press Backspace to remove the last point.';
    layer.classList.add('drawing');
    layer.focus({ preventScroll: true });
    routeButtons();
  }

  function finishPath() {
    if (!routePoints || finishRoute.disabled) return;
    rememberLayout();
    const paths = [...scene.paths];
    if (editingPath < 0) {
      activePath = paths.length;
      paths.push({ points: routePoints, actor: 'cars', track: 'lights', loop: false, speed: 0.7, size: 1 });
    } else {
      if (!paths[editingPath]) return closeRoute();
      activePath = editingPath;
      paths[editingPath] = { ...paths[editingPath], points: routePoints };
    }
    closeRoute();
    change({ paths, mode: 'effect', scanPattern: 'off', scanPreview: [] });
  }

  document.querySelector('#draw-route').addEventListener('click', () => routePoints ? closeRoute() : beginRoute());
  document.querySelector('#edit-path').addEventListener('click', () => beginRoute(activePath));
  document.querySelector('#cancel-route').addEventListener('click', closeRoute);
  finishRoute.addEventListener('click', finishPath);

  function shapeAt(index) {
    return index === -1 ? scene.corners : scene.surfaces[index]?.corners;
  }

  function shapePatch(index, corners) {
    return index === -1 ? { corners } : { surfaces: scene.surfaces.map((surface, position) =>
      position === index ? { ...surface, corners } : surface) };
  }

  function readTransform() {
    const { mode, axis, numeric, amount } = transform;
    const degrees = amount[0] * 180 / Math.PI;
    const value = mode === 'rotate' ? Math.round(degrees * 10) / 10 + '°' :
      mode === 'resize' ? Math.round((1 + (axis === 1 ? amount[1] : amount[0])) * 100) + '%' :
      Math.round(amount[0] * scene.resolution * aspectRatio(scene)) + ', ' + Math.round(amount[1] * scene.resolution) + ' px';
    transformNotice.textContent = numeric ? numeric + (mode === 'rotate' ? '°' : mode === 'move' ? ' px' : '×') :
      value + (axis === null ? '' : axis === 0 ? ' · X' : ' · Y');
  }

  function beginTransform(mode) {
    finishRetouch(false);
    if ((scene.surfaces.length && activeSurface < 0) || drag || moving) return;
    if (transform) finishTransform(false);
    dismissShapeTools();
    closeRoute();
    const index = scene.surfaces.length ? activeSurface : -1;
    const original = shapeAt(index);
    if (!original) return;
    transform = { mode, index, original, last: original, pointer, axis: null, amount: [0, 0], numeric: '' };
    transformButtons.forEach(button => button.setAttribute('aria-pressed', button.dataset.transform === mode));
    transformActions.hidden = false;
    layer.classList.add('transforming');
    layer.focus({ preventScroll: true });
    readTransform();
  }

  function transformIsCurrent() {
    const current = shapeAt(transform.index);
    return current && cornersEqual(current, transform.last);
  }

  function applyTransform(amount) {
    if (!transformIsCurrent()) { finishTransform(true); return; }
    const corners = transformCorners(transform.original, transform.mode, amount, aspectRatio(scene));
    transform.amount = amount;
    transform.last = corners;
    change(shapePatch(transform.index, corners), { persist: false });
    readTransform();
  }

  function finishTransform(commit) {
    if (!transform) return;
    const current = transformIsCurrent();
    const { index, original, last } = transform;
    transform = undefined;
    transformButtons.forEach(button => button.setAttribute('aria-pressed', 'false'));
    transformActions.hidden = true;
    layer.classList.remove('transforming');
    if (!current || cornersEqual(original, last)) return;
    if (!commit) change(shapePatch(index, original), { persist: false });
    else {
      rememberLayout(shapePatch(index, original));
      if (isStudio) saveLayout();
      syncControls();
    }
  }

  function numericAmount(raw) {
    const { mode, axis } = transform;
    const amount = Number(raw);
    if (mode === 'rotate') return [Math.max(-3600, Math.min(3600, amount)) * Math.PI / 180, 0];
    if (mode === 'resize') {
      const scale = Math.max(0.05, Math.min(8, amount)) - 1;
      return [axis === 1 ? 0 : scale, axis === 0 ? 0 : scale];
    }
    return axis === 1 ? [0, amount / scene.resolution] : [amount / (scene.resolution * aspectRatio(scene)), 0];
  }

  function stepTransform(direction, axis, fine = false) {
    const { mode, amount } = transform;
    transform.numeric = '';
    const [x, y] = amount;
    const step = fine ? 0.25 : 1;
    if (mode === 'rotate') applyTransform([x + direction * Math.PI / 36 * step, 0]);
    else if (mode === 'resize') applyTransform([transform.axis === 1 ? 0 : x + direction * 0.05 * step,
      transform.axis === 0 ? 0 : y + direction * 0.05 * step]);
    else applyTransform([x + (axis ? 0 : direction * step / scene.resolution / aspectRatio(scene)),
      y + (axis ? direction * step / scene.resolution : 0)]);
  }

  transformButtons.forEach(button => button.addEventListener('click', () => beginTransform(button.dataset.transform)));
  document.querySelector('#finish-transform').addEventListener('click', () => finishTransform(true));
  document.querySelector('#cancel-transform').addEventListener('click', () => finishTransform(false));
  document.querySelectorAll('[data-transform-step]').forEach(button => button.addEventListener('click', () =>
    stepTransform(Number(button.dataset.transformStep), transform.axis ?? 0)));
  window.addEventListener('pointermove', event => {
    if (!stage.contains(event.target)) {
      if (!transform) pointer = undefined;
      return;
    }
    pointer = stagePoint(event);
    if (!transform || transform.numeric) return;
    if (!transform.pointer) { transform.pointer = pointer; return; }
    const aspect = aspectRatio(scene);
    const { mode, axis, original, pointer: anchor } = transform;
    const delta = pointer.map((value, i) => value - anchor[i]);
    let amount;
    if (mode === 'move') amount = [axis === 1 ? 0 : delta[0], axis === 0 ? 0 : delta[1]];
    else {
      const center = transformCenter(original);
      const vector = point => [point[0] - center[0], point[1] - center[1]].map((value, i) => i ? value : value * aspect);
      const initial = vector(anchor), moved = vector(pointer);
      if (mode === 'rotate') {
        const angle = Math.hypot(...initial) < 0.02 ? delta[0] * 7 :
          Math.atan2(initial[0] * moved[1] - initial[1] * moved[0], initial[0] * moved[0] + initial[1] * moved[1]);
        amount = [event.shiftKey ? Math.round(angle / (Math.PI / 12)) * (Math.PI / 12) : angle, 0];
      } else {
        const spread = Math.hypot(...initial);
        const base = axis === null ? spread : Math.abs(initial[axis]);
        const position = axis === null ? Math.hypot(...moved) : Math.abs(moved[axis]);
        let scale = base < 0.02 ? delta[axis ?? 0] * 3 : position / base - 1;
        if (event.shiftKey) scale = Math.round(scale * 10) / 10;
        amount = [axis === 1 ? 0 : scale, axis === 0 ? 0 : scale];
      }
    }
    applyTransform(amount);
  });

  const retouchBar = document.querySelector('#retouch-actions');
  const retouchButton = document.querySelector('#retouch-wall');
  const retouchGuides = document.querySelector('#retouch-guides');
  const retouchReadout = document.querySelector('#retouch-readout');

  function getWallGeometry() {
    return { quads: scene.surfaces.length ? scene.surfaces.map(surface => surface.corners) : [scene.corners],
      paths: scene.paths.map(path => path.points) };
  }

  function makeWallPatch(geometry) {
    return {
      ...(scene.surfaces.length ? { surfaces: scene.surfaces.map((surface, index) => ({ ...surface, corners: geometry.quads[index] })) }
        : { corners: geometry.quads[0] }),
      paths: scene.paths.map((path, index) => ({ ...path, points: geometry.paths[index] })),
    };
  }

  function retouchIsCurrent() {
    return sameSettings(getWallGeometry(), retouch.last);
  }

  function retouchStatus() {
    const angle = Math.round(retouch.rotation * 1800 / Math.PI) / 10;
    retouchReadout.textContent = retouch.x + ' px X · ' + retouch.y + ' px Y · ' + angle + '°';
  }

  function finishRetouch(commit) {
    if (!retouch) return;
    const { original, last } = retouch;
    const current = retouchIsCurrent();
    retouch = undefined;
    retouchBar.hidden = true;
    retouchButton.setAttribute('aria-expanded', 'false');
    change({ alignGuides: false }, { persist: false });
    if (!current || sameSettings(original, last)) return;
    if (!commit) change(makeWallPatch(original), { persist: false });
    else {
      rememberLayout(makeWallPatch(original));
      if (isStudio) saveLayout();
      syncControls();
    }
  }

  function nudgeWall(direction, boost = false) {
    if (!retouchIsCurrent()) { finishRetouch(true); return; }
    const step = boost ? 5 : 1;
    if (direction in directions) {
      const [x, y] = directions[direction];
      retouch.x += x * step;
      retouch.y += y * step;
    } else retouch.rotation += (direction === 'cw' ? 1 : -1) * step * Math.PI / 1800;
    const aspect = aspectRatio(scene);
    const offset = [retouch.x / (scene.resolution * aspect), retouch.y / scene.resolution];
    retouch.last = retouchGeometry(retouch.original, offset, retouch.rotation, aspect);
    change(makeWallPatch(retouch.last), { persist: false });
    retouchStatus();
  }

  retouchButton.addEventListener('click', () => {
    if (retouch) { finishRetouch(false); return; }
    finishTransform(false);
    closeRoute();
    dismissShapeTools();
    const original = getWallGeometry();
    retouch = { original, last: original, x: 0, y: 0, rotation: 0 };
    retouchButton.setAttribute('aria-expanded', 'true');
    retouchBar.hidden = false;
    change({ alignGuides: retouchGuides.checked }, { persist: false });
    retouchStatus();
    layer.focus({ preventScroll: true });
  });
  document.querySelectorAll('[data-retouch]').forEach(button => button.addEventListener('click', event => nudgeWall(button.dataset.retouch, event.shiftKey)));
  retouchGuides.addEventListener('change', () => change({ alignGuides: retouchGuides.checked }, { persist: false }));
  document.querySelector('#finish-retouch').addEventListener('click', () => finishRetouch(true));
  document.querySelector('#cancel-retouch').addEventListener('click', () => finishRetouch(false));

  document.addEventListener('keydown', event => {
    if (document.querySelector('dialog[open]') || event.altKey || event.metaKey || event.ctrlKey) return;
    const key = event.key.toLowerCase();
    if (event.target.closest?.('input, select, textarea, [contenteditable]')) return;
    if (retouch) {
      if (key === 'escape' || key === 'enter') finishRetouch(key === 'enter');
      else if (event.key in directions) nudgeWall(event.key, event.shiftKey);
      else if (key === '[' || key === ']') nudgeWall(key === ']' ? 'cw' : 'ccw', event.shiftKey);
      else return;
      event.preventDefault();
    } else if (transform) {
      if (key === 'escape' || key === 'enter') finishTransform(key === 'enter');
      else if (key === 'x' || key === 'y') {
        if (transform.mode === 'rotate') return;
        transform.axis = transform.axis === (key === 'x' ? 0 : 1) ? null : key === 'x' ? 0 : 1;
        if (transform.numeric && Number.isFinite(Number(transform.numeric))) applyTransform(numericAmount(transform.numeric));
        else readTransform();
      } else if (/^[0-9.-]$/.test(key) || key === 'backspace') {
        const next = key === 'backspace' ? transform.numeric.slice(0, -1) : transform.numeric + key;
        if (/^-?\d{0,6}(\.\d{0,3})?$/.test(next)) {
          transform.numeric = next;
          if (next && Number.isFinite(Number(next))) applyTransform(numericAmount(next));
          else readTransform();
        }
      } else if (event.key in directions) {
        const [x, y] = directions[event.key];
        stepTransform(x || y, x ? 0 : 1, event.shiftKey);
      } else return;
      event.preventDefault();
    } else if (routePoints && ['escape', 'enter', 'backspace'].includes(key)) {
      if (key === 'escape') closeRoute();
      else if (key === 'enter') finishPath();
      else { routePoints.pop(); routeButtons(); }
      event.preventDefault();
    } else if (key === 'escape') {
      if (!shapeTools.hidden) dismissShapeTools();
      else if (scene.surfaces.length && activeSurface >= 0) selectSurface(-1);
    } else if (!drawingType && !routePoints && ['g', 'r', 's'].includes(key) && !event.repeat) {
      beginTransform({ g: 'move', r: 'rotate', s: 'resize' }[key]);
      if (transform) event.preventDefault();
    }
  }, true);

  layer.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !event.isPrimary || retouch) return;
    if (transform) {
      if (event.pointerType === 'touch') {
        transform.pointer = stagePoint(event);
        transform.touch = event.pointerId;
        layer.setPointerCapture(event.pointerId);
      } else finishTransform(true);
      return;
    }
    if (event.target !== layer) return;
    const point = stagePoint(event);
    if (routePoints) {
      const near = routePoints.findIndex(p => Math.hypot((p[0] - point[0]) * stage.clientWidth, (p[1] - point[1]) * stage.clientHeight) < 12);
      if (near >= 0) {
        routeDrag = { id: event.pointerId, index: near };
        layer.setPointerCapture(event.pointerId);
      } else if (routePoints.length < maxPathPoints) {
        routePoints.push(point);
        routeButtons();
      }
      return;
    }
    if (drawingType === 'polygon') {
      if (polygonPoints.length >= maxMaskPoints || polygonPoints.some(([x, y]) => Math.hypot(point[0] - x, point[1] - y) < 0.006)) return;
      polygonPoints.push(point);
      finishShape.disabled = polygonPoints.length < 3;
      if (polygonPoints.length === maxMaskPoints) shapeStatus.textContent = 'All corners placed. Choose Finish shape.';
      updateShapeGuides();
      return;
    }
    if (drawingType) {
      shapeDrag = { id: event.pointerId, start: point, end: point };
      layer.setPointerCapture(event.pointerId);
      updateShapeGuides();
      return;
    }
    const surfaces = scene.surfaces.length ? scene.surfaces : [{ shape: 'square', corners: scene.corners }];
    const selected = surfaces.findLastIndex(surface => containsPoint(surfaceOutline(surface), point));
    if (selected < 0) {
      if (scene.surfaces.length) selectSurface(-1);
      return;
    }
    selectSurface(selected);
    moving = { id: event.pointerId, point, corners: currentCorners(), layout: { corners: scene.corners, surfaces: scene.surfaces } };
    layer.setPointerCapture(event.pointerId);
  });
  layer.addEventListener('pointermove', event => {
    if (routeDrag?.id === event.pointerId) {
      routePoints[routeDrag.index] = stagePoint(event);
      routeButtons();
      return;
    }
    if (shapeDrag?.id === event.pointerId) {
      shapeDrag.end = stagePoint(event);
      updateShapeGuides();
      return;
    }
    if (moving?.id !== event.pointerId) return;
    const point = stagePoint(event);
    const corners = translateCorners(moving.corners, point.map((value, axis) => value - moving.point[axis]));
    change(scene.surfaces.length ? { surfaces: updateSurface({ corners }) } : { corners }, { persist: false });
  });
  layer.addEventListener('pointerup', event => {
    if (transform?.touch === event.pointerId) { finishTransform(true); return; }
    if (shapeDrag?.id !== event.pointerId) return;
    const corners = shapeBox(shapeDrag.start, stagePoint(event));
    shapeDrag = undefined;
    addDrawnShape({ shape: drawingType, corners, label: drawingType === 'disc' ? 'Round surface' : 'Rectangle' });
    updateShapeGuides();
  });
  layer.addEventListener('lostpointercapture', event => {
    if (routeDrag?.id === event.pointerId) routeDrag = undefined;
    if (transform?.touch === event.pointerId) finishTransform(false);
    if (shapeDrag?.id === event.pointerId) {
      shapeDrag = undefined;
      updateShapeGuides();
    }
    if (moving?.id !== event.pointerId) return;
    if (!cornersEqual(currentCorners(), moving.corners)) {
      rememberLayout(moving.layout);
      if (isStudio) saveLayout();
    }
    moving = undefined;
    syncControls();
  });
  handles.forEach((handle, index) => {
    handle.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0 || transform || retouch) return;
      const bounds = stage.getBoundingClientRect();
      const corners = currentCorners();
      const [x, y] = corners[index];
      focusCorner(index);
      drag = { id: event.pointerId, corners, layout: { corners: scene.corners, surfaces: scene.surfaces }, x: event.clientX - (bounds.left + x * bounds.width), y: event.clientY - (bounds.top + y * bounds.height) };
      handle.setPointerCapture(event.pointerId);
    });
    handle.addEventListener('pointermove', event => {
      if (drag?.id !== event.pointerId) return;
      const bounds = stage.getBoundingClientRect();
      moveCorner(index, (event.clientX - bounds.left - drag.x) / bounds.width, (event.clientY - bounds.top - drag.y) / bounds.height);
    });
    function release(event) {
      if (drag?.id !== event.pointerId) return;
      if (currentCorners() !== drag.corners) {
        rememberLayout(drag.layout);
        if (isStudio) saveLayout();
      }
      drag = null;
      syncControls();
    }
    handle.addEventListener('lostpointercapture', release);
    handle.addEventListener('focus', () => focusCorner(index));
    handle.addEventListener('keydown', event => {
      const direction = directions[event.key];
      if (!direction) return;
      event.preventDefault();
      nudgeCorner(index, direction, event.shiftKey ? 0.02 : 0.0025);
    });
  });
  presetButtons.forEach(button => button.addEventListener('click', () => selectEffect(Number(button.dataset.effect))));
  const filters = [...document.querySelectorAll('[data-filter]')];
  const visualSearch = document.querySelector('#visual-search');
  let group = 'All';
  function filterVisuals() {
    const search = visualSearch.value.trim().toLowerCase();
    for (const preset of presetButtons) {
      const { name, description } = effects[Number(preset.dataset.effect)];
      preset.hidden = (group !== 'All' && group !== preset.dataset.group) ||
        (search !== '' && !(name + ' ' + description + ' ' + preset.dataset.group).toLowerCase().includes(search));
    }
    document.querySelector('#visual-empty').hidden = presetButtons.some(preset => !preset.hidden);
  }
  filters.forEach(button => button.addEventListener('click', () => {
    group = button.dataset.filter;
    filters.forEach(filter => filter.setAttribute('aria-pressed', filter === button));
    filterVisuals();
  }));
  visualSearch.addEventListener('input', filterVisuals);
  const openCity = bindCityControls({
    context() {
      const surface = scene.surfaces[activeSurface];
      return { city: scene.city, mapped: Boolean(scene.surfaces.length), all: targetsAllShapes(),
        selected: surface && { index: activeSurface, corners: surface.corners, city: surface.city, label: surfaceName(surface) + ' ' + (activeSurface + 1) } };
    },
    apply(city, selected) {
      const current = selected && scene.surfaces[selected.index];
      if (selected && (!current || !cornersEqual(current.corners, selected.corners))) return false;
      selectEffect(cityEffect, { city }, selected?.index ?? -1);
      return true;
    },
    joinWall(selected) {
      const current = scene.surfaces[selected.index];
      if (!current || !cornersEqual(current.corners, selected.corners)) return false;
      change({ surfaces: scene.surfaces.map((surface, index) => index === selected.index ? joinCityScene(surface) : surface),
        mode: 'effect', scanPattern: 'off', scanPreview: [], guides: false });
      return true;
    },
  });
  document.querySelector('#open-city').addEventListener('click', openCity);
  document.querySelector('#use-city').addEventListener('click', () => selectEffect(cityEffect, {}, -1));
  const cityStatus = document.querySelector('#city-feature-status');
  function showCityStatus() {
    const city = scene.surfaces[activeSurface]?.city ?? scene.city;
    const conditions = cityWeatherState(city);
    const place = city.name || 'A shared city across your wall';
    const detail = conditions.type ? (city.weather === 'auto' ? 'Live ' : '') + conditions.type :
      conditions.loading ? 'Loading local weather…' : conditions.failed ? 'Live weather unavailable' : '';
    const text = detail ? place + ' · ' + detail : place;
    if (cityStatus.textContent !== text) cityStatus.textContent = text;
  }
  showCityStatus();
  setInterval(showCityStatus, 1800);
  palettesButtons.forEach(button => button.addEventListener('click', () => {
    if (audio) audio.beats = 0;
    change({ palette: Number(button.dataset.palette), beatScene: 0 });
  }));
  modeButtons.forEach(button => button.addEventListener('click', () => {
    const mode = button.dataset.mode;
    previousMode = mode;
    change({ mode, guides: mode === 'grid' && (!scene.surfaces.length || activeSurface >= 0), guideCorner: activeCorner,
      guideSurface: Math.max(0, activeSurface), scanPattern: 'off', scanPreview: [] });
  }));
  sliders.forEach(({ name, input }) => input.addEventListener('input', () => change({ [name]: Number(input.value) })));
  document.querySelector('#shape-brightness').addEventListener('input', event => {
    if (scene.surfaces.length) change({ surfaces: updateSurface({ brightness: Number(event.target.value) }) });
  });
  document.querySelector('#aspect').addEventListener('change', event => change({ aspect: event.target.value }));
  document.querySelector('#resolution').addEventListener('change', event => change({ resolution: Number(event.target.value) }));
  document.querySelector('#artwork-detail').addEventListener('change', event => change({ artworkDetail: event.target.value }));
  document.querySelector('#apply-all').addEventListener('change', syncControls);
  function setSceneScale(sceneScale) {
    if (!visualTargetsAll()) { change({ surfaces: updateSurface({ sceneScale }) }); return; }
    const overrides = targetsAllShapes() && scene.surfaces.some(surface => surface.sceneScale !== undefined);
    change(overrides ? { sceneScale, surfaces: scene.surfaces.map(({ sceneScale: previous, ...surface }) => surface) } : { sceneScale });
  }
  document.querySelector('#scene-scale').addEventListener('input', event => setSceneScale(Number(event.target.value)));
  document.querySelector('#fit-small-frames').addEventListener('click', () => setSceneScale(0.55));
  function setEdge(patch) {
    change({ surfaces: targetsAllShapes() ? scene.surfaces.map(surface => ({ ...surface, ...patch })) : updateSurface(patch) });
  }
  document.querySelector('#edge-effect').addEventListener('change', event => {
    const edge = event.target.value;
    setEdge({ edge, ...(edge === 'off' ? { edgeOnly: false } : {}) });
  });
  document.querySelector('#edge-width').addEventListener('input', event => setEdge({ edgeWidth: Number(event.target.value) }));
  document.querySelector('#edge-only').addEventListener('change', event => setEdge({ edgeOnly: event.target.checked }));
  document.querySelector('#path-picker').addEventListener('change', event => { activePath = Number(event.target.value); syncControls(); });
  for (const control of ['actor', 'track', 'loop', 'speed', 'size']) {
    const input = document.querySelector('#path-' + control);
    input.addEventListener(input.type === 'range' ? 'input' : 'change', () => {
      if (!scene.paths[activePath]) return;
      const value = input.type === 'checkbox' ? input.checked : input.type === 'range' ? Number(input.value) : input.value;
      change({ paths: scene.paths.map((path, index) => index === activePath ? { ...path, [control]: value } : path) });
    });
  }
  document.querySelector('#remove-path').addEventListener('click', () => {
    if (routePoints) closeRoute();
    rememberLayout();
    change({ paths: scene.paths.filter((_, index) => index !== activePath) });
  });
  document.querySelector('#blackout').addEventListener('click', toggleBlackout);
  document.querySelector('#shuffle').addEventListener('click', () => change({
    palette: (scene.palette + 1 + Math.floor(Math.random() * (palettes.length - 1))) % palettes.length,
    seed: (scene.seed + 1 + Math.floor(Math.random() * 999)) % 1000,
  }));
  document.querySelector('#reset').addEventListener('click', () => {
    rememberLayout();
    change({ corners: defaultCorners });
  });
  document.querySelector('#surface-picker').addEventListener('change', event => {
    finishTransform(false);
    selectSurface(Number(event.target.value));
  });
  document.querySelector('#delete-surface').addEventListener('click', () => {
    if (!scene.surfaces[activeSurface]) return;
    rememberLayout();
    const surfaces = scene.surfaces.filter((_, index) => index !== activeSurface);
    activeSurface = -1;
    change({ surfaces, guides: false });
  });
  document.querySelector('#undo').addEventListener('click', () => {
    const previous = undo.pop();
    if (!previous) return;
    activeSurface = previous.selected;
    activePath = previous.path;
    change(previous.layout);
  });
  openLayoutLibrary = bindLayoutLibrary();
  if (isStudio) bindStudio();
}

function bindStudio() {
  document.querySelector('#project').addEventListener('click', () => openProjectorWindow());
  const dialog = document.querySelector('#pair-dialog');
  document.querySelector('#pair').addEventListener('click', () => {
    if (window.spillwayWeb) return status('Pairing a phone needs Spillway running on a computer. In the web version, use Open projector on this device.');
    if (!room || !pairingCode) return status('The preview session is still connecting.');
    document.querySelector('#pair-qr').src = 'api/session/' + room + '/qr?origin=' + encodeURIComponent(location.origin);
    document.querySelector('#pair-url').value = location.origin + location.pathname + '?view=remote&code=' + pairingCode;
    document.querySelector('#pair-code').textContent = pairingCode.match(/.{4}/g).join('-');
    document.querySelector('#pair-notice').textContent = '';
    dialog.showModal();
  });
  document.querySelector('#close-pair').addEventListener('click', () => dialog.close());
  document.querySelector('#copy-pair').addEventListener('click', async () => {
    const input = document.querySelector('#pair-url');
    try {
      await navigator.clipboard.writeText(input.value);
      document.querySelector('#pair-notice').textContent = 'Link copied.';
    } catch {
      input.select();
      document.querySelector('#pair-notice').textContent = 'Copy the selected session link.';
    }
  });
  document.querySelector('#microphone').addEventListener('click', event => withAudioButton(event.currentTarget, beginMic));
  const shareAudio = document.querySelector('#tab-audio');
  if (navigator.mediaDevices?.getDisplayMedia) {
    shareAudio.hidden = false;
    shareAudio.addEventListener('click', () => withAudioButton(shareAudio, beginSharedAudio));
  }
  document.querySelector('#audio-file').addEventListener('change', event => {
    const file = event.target.files[0];
    if (file) void beginTrack(file);
    event.target.value = '';
  });
  document.querySelector('#stop-audio').addEventListener('click', stopAudio);
  document.querySelector('#beat-every').addEventListener('change', event => change({ beatEvery: Number(event.target.value), beatScene: 0 }));
  document.querySelector('#album-art').addEventListener('change', event => {
    const file = event.target.files[0];
    if (file) void chooseArtwork(file);
    event.target.value = '';
  });
  document.querySelector('#remove-art').addEventListener('click', () => {
    artworkSelection += 1;
    change({ artwork: '' });
    artworkStatus('Album art removed.');
  });
  document.querySelector('#save-layout').addEventListener('click', () => openLayoutLibrary({ layout: savedScene(scene) }));
  document.querySelector('#export').addEventListener('click', exportLayout);
  document.querySelector('#import').addEventListener('change', importLayout);
}

function openProjectorWindow(reconnect = false) {
  if (!room) {
    status('Spillway is still connecting. Try Open projector in a moment.');
    return false;
  }
  const url = '?view=output' + (reconnect ? '&reconnect=' + Date.now() : '') + '#' + room;
  outputWindow = window.open(url, 'spillway-output-' + room, 'popup,width=1000,height=640');
  if (!outputWindow) {
    status('Allow pop-ups for Spillway, then click Open projector again.');
    return false;
  }
  outputWindow.focus();
  return true;
}

function bindLayoutLibrary() {
  const dialog = document.querySelector('#layout-library');
  const list = document.querySelector('#layout-library-list');
  const form = document.querySelector('#layout-save-form');
  const name = document.querySelector('#layout-name');
  const notice = document.querySelector('#layout-library-status');
  const save = form.querySelector('button');
  let draft;

  function action(label, task) {
    const button = document.createElement('button');
    button.className = 'text-button';
    button.type = 'button';
    button.textContent = label;
    button.addEventListener('click', task);
    return button;
  }

  async function refreshEntries(emptyMessage = 'No saved layouts on this device.') {
    try {
      const entries = await listLayouts();
      list.replaceChildren(...entries.map(entry => {
        const row = document.createElement('li');
        const title = document.createElement('strong');
        const actions = document.createElement('div');
        title.textContent = entry.name;
        actions.className = 'layout-actions';
        if (entry.layout) actions.append(action('Load layout', () => {
          rememberLayout(savedScene(scene));
          activeSurface = 0;
          change({ ...savedScene(defaultScene), ...savedScene(cleanPatch(entry.layout)), scanPattern: 'off', scanPreview: [], guides: false, beatScene: 0 });
          void restoreArtwork();
          dialog.close();
          status('Loaded ' + entry.name + '.');
        }));
        if (entry.hasCapture) actions.append(action('Review photo', async () => {
          try {
            const capture = await readLibraryCapture(entry.id);
            if (!capture) throw new Error('Missing scan photo');
            dialog.close();
            openSavedReview(capture);
          } catch {
            notice.textContent = 'Could not reopen this scan photo.';
          }
        }));
        actions.append(action('Delete', async () => {
          if (!window.confirm('Delete the saved copy of “' + entry.name + '”?')) return;
          try {
            await removeLibraryLayout(entry.id);
            await refreshEntries();
          } catch {
            notice.textContent = 'Could not delete this saved layout.';
          }
        }));
        row.append(title, actions);
        return row;
      }));
      notice.textContent = entries.length || draft ? '' : emptyMessage;
    } catch {
      notice.textContent = 'Saved layouts are unavailable in this browser.';
    }
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const title = name.value.trim();
    if (!draft || !title) return;
    const entry = draft;
    save.disabled = true;
    try {
      await saveLibraryLayout(title, entry.layout, entry.capture);
      if (draft === entry) dialog.close();
      status('Saved ' + title + ' on this device.');
      if (entry.onSaved) entry.onSaved(title);
    } catch {
      notice.textContent = 'Could not save this layout. Check that this browser allows local storage.';
    } finally {
      save.disabled = false;
    }
  });
  document.querySelector('#close-layout-library').addEventListener('click', () => dialog.close());
  document.querySelector('#saved-layouts').addEventListener('click', () => openLayoutLibrary());
  return (entry = null) => {
    draft = entry;
    form.hidden = !draft;
    name.value = '';
    notice.textContent = '';
    list.replaceChildren();
    list.hidden = Boolean(draft);
    dialog.showModal();
    if (draft) name.focus();
    else void refreshEntries();
  };
}

async function exportLayout() {
  const layout = savedScene(scene);
  if (layout.artwork) {
    try {
      const blob = await readArtwork(layout.artwork);
      if (blob) layout.artworkData = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
      });
    } catch { /* The layout can still be exported without its local picture. */ }
  }
  const link = document.createElement('a');
  link.download = 'spillway-layout.json';
  link.href = URL.createObjectURL(new Blob([JSON.stringify(layout, null, 2)], { type: 'application/json' }));
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

async function importLayout(event) {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  try {
    if (file.size > 65536 + Math.ceil(maxArtworkBytes * 4 / 3)) throw new Error('File too large');
    const layout = JSON.parse(await file.text());
    const patch = savedScene(cleanPatch(layout));
    if (!patch.corners) throw new Error('Missing corners');
    if (typeof layout.artworkData === 'string' && artworkIdPattern.test(patch.artwork || '')) {
      const header = 'data:image/jpeg;base64,';
      if (!layout.artworkData.startsWith(header)) throw new Error('Invalid picture');
      const bytes = Uint8Array.from(atob(layout.artworkData.slice(header.length)), character => character.charCodeAt(0));
      if (bytes.length > maxArtworkBytes || bytes[0] !== 255 || bytes[1] !== 216) throw new Error('Invalid picture');
      const blob = new Blob([bytes], { type: 'image/jpeg' });
      if (await artworkHash(blob) !== patch.artwork) throw new Error('Picture does not match the layout');
      await storeArtwork(patch.artwork, blob);
    }
    rememberLayout();
    change({ surfaces: [], paths: [], sceneScale: defaultSceneScale, artworkDetail: 'balanced', artwork: '', city: defaultCity, beatScene: 0, ...patch });
    void restoreArtwork();
    status('Layout imported.');
  } catch {
    status('Choose a valid Spillway layout JSON file.');
  }
}

function bindCamera() {
  const dialog = document.querySelector('#scan-dialog');
  const video = document.querySelector('#camera-preview');
  const preview = document.querySelector('#camera-frame');
  const framingControls = document.querySelector('#camera-framing');
  const targetRow = document.querySelector('#scan-target-row');
  const scanHeading = document.querySelector('#scan-heading');
  const scanInstructions = document.querySelector('#scan-instructions');
  const scanTarget = document.querySelector('#scan-target');
  const scanCount = document.querySelector('#scan-count');
  const reviewCanvas = document.querySelector('#scan-review');
  const reviewImage = document.querySelector('#scan-review-image');
  const reviewControls = document.querySelector('#scan-review-controls');
  const reviewPicker = document.querySelector('#scan-review-pick');
  const reviewHandles = document.querySelector('#scan-review-handles');
  const moveReview = document.querySelector('#scan-review-move');
  const zoomReview = document.querySelector('#scan-review-zoom');
  const undoReview = document.querySelector('#scan-review-undo');
  const reviewNudges = [...document.querySelectorAll('[data-review-nudge]')];
  const reviewSizes = [...document.querySelectorAll('[data-review-resize]')];
  const applyReview = document.querySelector('#scan-review-apply');
  const previewReview = document.querySelector('#scan-review-preview');
  const addReview = document.querySelector('#scan-review-add');
  const removeReview = document.querySelector('#scan-review-remove');
  const promptReview = document.querySelector('#scan-review-prompt');
  const zoomInput = document.querySelector('#camera-zoom');
  const zoomValue = document.querySelector('#camera-zoom-value');
  const markersButton = document.querySelector('#camera-markers');
  const start = document.querySelector('#scan-start');
  const markerScan = document.querySelector('#scan-wall-markers');
  const guidedScan = document.querySelector('#scan-click-guides');
  const guidePhoto = document.querySelector('#wall-guide-photo');
  const guideActions = document.querySelector('#wall-guide-actions');
  const undoGuide = document.querySelector('#undo-guide-point');
  const retakeGuide = document.querySelector('#retake-guide-photo');
  const brightnessControls = document.querySelector('#marker-brightness-controls');
  const brightnessInput = document.querySelector('#marker-brightness');
  const brightnessValue = document.querySelector('#marker-brightness-value');
  const autoBrightness = document.querySelector('#auto-marker-brightness');
  const notice = document.querySelector('#scan-notice');
  const reconnect = document.querySelector('#scan-reconnect-projector');
  const permissionHelp = document.querySelector('#camera-permission-help');
  const retry = document.querySelector('#camera-retry');
  const handoff = document.querySelector('#camera-handoff');
  const handoffInstructions = document.querySelector('#camera-handoff-instructions');
  const link = document.querySelector('#camera-link-url');
  const openLink = document.querySelector('#camera-link-open');
  const linkNotice = document.querySelector('#camera-link-notice');
  const picker = document.querySelector('#camera-source');
  const pickerRow = document.querySelector('#camera-source-row');
  const rescan = document.querySelector('#rescan-button');
  const realignButton = document.querySelector('#realign-button');
  const watchButton = document.querySelector('#auto-realign');
  const reviewLast = document.querySelector('#review-last-scan');
  const saveLastScan = document.querySelector('#save-last-scan');
  const saveReviewScan = document.querySelector('#save-review-scan');
  const preferenceKey = 'spillway-scan-camera-v1';
  const targetKey = 'spillway-scan-target-v1';
  const timingKey = 'spillway-scan-timing-v1';
  const timing = document.querySelector('#scan-timing');
  let preference = '';
  try {
    preference = localStorage.getItem(preferenceKey) || '';
    const saved = JSON.parse(localStorage.getItem(targetKey));
    if (localStorage.getItem(timingKey) === 'slow') timing.value = 'slow';
    if (['mixed', 'frames'].includes(saved?.mode)) scanTarget.value = saved.mode;
    if (Number.isInteger(saved?.count) && saved.count >= 0 && saved.count <= 8) scanCount.value = saved.count;
  } catch { /* Camera and scan choices remain available in the dialog. */ }
  let openedFromLink = false;
  const wide = { zoom: 1, x: 0.5, y: 0.5 };
  const phoneCapture = matchMedia('(pointer: coarse)').matches;
  const appleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const windows = /Windows/.test(navigator.userAgent);
  let framing = wide;
  let framingTimer = null, brightnessOverride = null, guidance;
  let framingGain = wallMarkerGains[0], framingChangedAt = 0;
  let outlineTimer = null;
  let outlineRequest = null;
  let scanAttempt;
  let review;
  let lastScan;
  let alignmentReference, realigning = false, watchTimer, watchProbe = 0;
  let watchOpening = false, watchActive = false, watchRunning = false;
  let watchBaseline, sustainedDrift = 0, watchScan = false;
  const readReference = readAlignmentReference().then(reference => { alignmentReference ??= reference; }).catch(() => undefined);
  const layoutGeometry = surfaces => surfaces.map(({ shape, corners, mask }) => [shape, corners, mask]);
  function referenceMatchesLayout(reference) {
    return reference && sameSettings(reference.geometry, layoutGeometry(scene.surfaces));
  }

  function recordAlignment(capture, frames, surfaces) {
    if (!capture?.matrix?.plane || frames.length !== surfaces.length) return;
    const { image, dark, aspect, matrix } = capture;
    alignmentReference = {
      image, dark, aspect, plane: matrix.plane, camera: capture.camera || preference,
      frames: structuredClone(frames), geometry: layoutGeometry(surfaces),
    };
    void saveAlignmentReference(alignmentReference).catch(() => undefined);
  }
  let reviewPointer;
  let reviewBodyDrag;
  let reviewDragged = false;
  let panStart;

  function updateTarget() {
    document.querySelector('#scan-count-row').hidden = scanTarget.value !== 'frames';
    start.textContent = realigning ? 'Realign saved shapes' : scanTarget.value === 'frames' ? 'Scan for frames' : scanTarget.value === 'auto' ? 'Map room shapes' : 'Scan and build scene';
    if (scanTarget.value === 'auto' && cameraStream) warmRecognition();
  }
  scanTarget.addEventListener('change', updateTarget);
  timing.addEventListener('change', () => {
    try { localStorage.setItem(timingKey, timing.value); } catch { /* Keep the choice for this tab. */ }
  });
  updateTarget();

  function lockScanControls(locked) {
    start.disabled = locked;
    markerScan.disabled = locked;
    markerScan.hidden = realigning;
    guidedScan.disabled = locked;
    guidedScan.hidden = realigning;
    picker.disabled = locked;
    scanTarget.disabled = locked;
    scanCount.disabled = locked;
    framingControls.disabled = locked;
    setFraming(framing);
  }

  function clearReview() {
    stopOutlinePreview();
    review = undefined;
    reviewPointer = undefined;
    reviewBodyDrag = undefined;
    reviewDragged = false;
    video.hidden = false;
    reviewImage.hidden = true;
    dialog.classList.remove('reviewing');
    reviewControls.hidden = true;
    reviewHandles.hidden = true;
    start.hidden = false;
    markerScan.hidden = realigning;
    guidedScan.hidden = realigning;
    scanHeading.textContent = realigning ? 'Realign wall' : 'Scan the room';
    scanInstructions.hidden = false;
    preview.classList.remove('mark-frame');
  }

  function applicableFits() {
    return review.fits.filter(({ surface }) => surface);
  }

  function outlineIsVisible() {
    if (!outlineRequest) return false;
    if (localCalibrationAck === outlineRequest.id && performance.now() - localCalibrationAt < 6500) return true;
    return projectorOnline && projectorPattern === 'outline' && projectorReportedAt >= outlineRequest.startedAt + 200 &&
      reportedPreview.length === outlineRequest.surfaces.length && outlineRequest.surfaces.every((surface, index) => {
        const reported = reportedPreview[index];
        return surface.shape === reported.shape && cornersEqual(surface.corners, reported.corners) &&
          (surface.shape !== 'polygon' || (surface.mask.length === reported.mask?.length && cornersEqual(surface.mask, reported.mask)));
      });
  }

  function syncReviewActions() {
    const fits = applicableFits();
    const estimated = review.requirePreview || fits.some(({ reliable }) => !reliable);
    previewReview.disabled = !fits.length || Boolean(review.points) || review.aspect !== scene.aspect;
    applyReview.disabled = previewReview.disabled || (outlineTimer !== null ? !outlineIsVisible() : estimated);
    applyReview.textContent = estimated ? 'Apply previewed outlines' : fits.some(({ coverage }) => coverage < 0.999) ? 'Apply visible outlines'
      : review.room ? 'Apply shapes' : 'Apply frame outlines';
  }

  function stopOutlinePreview() {
    if (outlineTimer === null) return;
    clearInterval(outlineTimer);
    outlineTimer = null;
    outlineRequest = null;
    previewReview.setAttribute('aria-pressed', 'false');
    previewReview.textContent = 'Preview on projector';
    if (scene.scanPattern === 'outline') change({ scanPattern: 'off', scanPreview: [] });
    syncReviewActions();
  }

  function updateOutlinePreview(heartbeat = false) {
    const fits = applicableFits();
    if (!fits.length || review.points || review.aspect !== scene.aspect || scene.mode === 'blackout') return stopOutlinePreview();
    const surfaces = fits.map(({ surface }) => surface);
    const same = outlineRequest && surfaces.length === outlineRequest.surfaces.length &&
      surfaces.every((surface, index) => surface === outlineRequest.surfaces[index]);
    if (same && !heartbeat) return;
    if (!same) {
      outlineRequest = { id: crypto.randomUUID(), surfaces, startedAt: performance.now(), confirmed: false, expired: false };
      notice.textContent = 'Waiting for the projector to show the outlines…';
      syncReviewActions();
    }
    outlineRequest.lastSent = performance.now();
    change({ scanPattern: 'outline', scanGain: 1, scanPreview: surfaces }, { calibrationRequest: outlineRequest.id });
    void syncRoom();
  }

  function checkOutlinePreview() {
    if (!outlineRequest) return;
    if (performance.now() - outlineRequest.lastSent >= 3500) updateOutlinePreview(true);
    if (!outlineRequest) return;
    const confirmed = outlineIsVisible();
    if (confirmed && !outlineRequest.confirmed) {
      outlineRequest.confirmed = true;
      reconnect.hidden = true;
      notice.textContent = 'The projector shows the outlines that Apply will use.';
      syncReviewActions();
    } else if (!confirmed && (outlineRequest.confirmed || (!outlineRequest.expired && performance.now() - outlineRequest.startedAt >= 7500))) {
      outlineRequest.confirmed = false;
      outlineRequest.expired = true;
      reconnect.hidden = !isStudio;
      notice.textContent = isStudio ? 'The projector hasn’t confirmed the outline preview. Choose Reconnect projector.'
        : 'The projector hasn’t confirmed the outline preview. Reopen the projector window from the editor.';
      syncReviewActions();
    }
  }

  function reviewStatus() {
    const count = review.frames.length;
    if (!count) return 'Click an item inside the blue projector boundary to add an outline.';
    if (review.aspect !== scene.aspect) return 'The projection format changed. Scan again at the current format.';
    const found = review.expected >= count ? count + ' of ' + review.expected : String(count);
    const fits = applicableFits();
    const noun = review.room ? (count === 1 ? ' shape.' : ' shapes.') : (count === 1 ? ' frame.' : ' frames.');
    const skipped = count > fits.length ? ' Red outlines have too little usable coverage.' : '';
    const partial = fits.some(({ coverage }) => coverage < 0.999) ? ' Shapes at the beam edge will be clipped.' : '';
    const check = fits.some(({ reliable }) => !reliable) ? ' Dashed outlines use estimated alignment. Check them with Preview on projector before applying.' :
      review.requirePreview ? ' Preview the outlines on the projector before applying.' : '';
    return 'Found ' + found + noun + skipped + partial + check;
  }

  function drawReview() {
    const context = reviewCanvas.getContext('2d');
    const { width, height } = review.image;
    context.putImageData(review.image, 0, 0);
    const active = review.frames[review.selected];
    const points = review.points;
    review.fits = review.frames.map(frame => {
      const cached = review.fitCache.get(frame);
      if (cached?.corners === frame.cameraCorners) return cached.fit;
      const fit = fitToProjection(review.matrix, frame);
      review.fitCache.set(frame, { corners: frame.cameraCorners, fit });
      return fit;
    });
    reviewPicker.disabled = !review.frames.length || Boolean(points);
    removeReview.disabled = !active || Boolean(points);
    addReview.disabled = !points && review.frames.length >= maxSurfaces;
    syncReviewActions();
    reviewHandles.hidden = !active || Boolean(points);
    moveReview.hidden = reviewHandles.hidden;
    zoomReview.disabled = !active || Boolean(points);
    undoReview.disabled = !review.edits.length || Boolean(points);
    saveReviewScan.disabled = Boolean(points) || !review.frames.length;
    [...reviewNudges, ...reviewSizes].forEach(button => { button.disabled = !active || Boolean(points); });
    addReview.textContent = points ? 'Cancel marking' : 'Mark corners';
    promptReview.disabled = Boolean(points) || review.frames.length >= maxSurfaces;
    promptReview.setAttribute('aria-pressed', Boolean(review.picking));
    preview.classList.toggle('mark-frame', Boolean(points));
    context.lineJoin = 'round';
    function trace(corners, color, closed, dashed = false) {
      if (!corners.length) return;
      context.beginPath();
      corners.forEach(([x, y], index) => index ? context.lineTo(x * width, y * height) : context.moveTo(x * width, y * height));
      if (closed) context.closePath();
      context.strokeStyle = '#0a0b0d';
      context.lineWidth = 5;
      context.setLineDash(dashed ? [8, 6] : []);
      context.stroke();
      context.strokeStyle = color;
      context.lineWidth = 2.4;
      context.stroke();
      context.setLineDash([]);
    }
    trace(review.boundary, '#7bd2ff', true, true);
    review.frames.forEach((frame, index) => {
      const { cameraCorners } = frame;
      const fit = review.fits[index];
      const color = !fit.surface ? '#ff7365' : !fit.reliable || fit.coverage < 0.999 ? '#ffc66b' : index === review.selected ? '#e1ff40' : '#fff';
      trace(surfaceOutline(frame), color, true, Boolean(fit.surface && !fit.reliable));
      const [x, y] = cameraCorners.reduce(([x, y], [a, b]) => [x + a * width / 4, y + b * height / 4], [0, 0]);
      context.fillStyle = '#16191e';
      context.fillRect(x - 11, y - 11, 22, 22);
      context.fillStyle = '#fff';
      context.font = 'bold 13px system-ui';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(String(index + 1), x, y + 1);
    });
    if (points) {
      trace(points, '#e1ff40', false);
      for (const [x, y] of points) {
        context.beginPath();
        context.arc(x * width, y * height, 4, 0, Math.PI * 2);
        context.fillStyle = '#e1ff40';
        context.fill();
      }
    }
    if (active) {
      [...reviewHandles.children].forEach((handle, index) => {
        const [x, y] = active.cameraCorners[index];
        handle.style.left = x * 100 + '%';
        handle.style.top = y * 100 + '%';
      });
      const [x, y] = outlineCenter(active.cameraCorners);
      moveReview.style.left = x * 100 + '%';
      moveReview.style.top = y * 100 + '%';
    }
    if (outlineTimer !== null) updateOutlinePreview();
  }

  function syncReview() {
    reviewPicker.replaceChildren(new Option('No shape selected', -1),
      ...review.frames.map((surface, index) => new Option(surfaceName(surface) + ' ' + (index + 1), index)));
    reviewPicker.value = review.selected;
    updateReviewZoom();
    drawReview();
  }

  function showReview(capture) {
    const { image, matrix } = capture;
    review = { ...capture, frames: structuredClone(capture.frames), selected: capture.frames.length ? 0 : -1,
      boundary: projectorBoundary(matrix), fitCache: new WeakMap(), edits: [] };
    dialog.classList.add('reviewing');
    video.hidden = true;
    start.hidden = true;
    markerScan.hidden = true;
    guidedScan.hidden = true;
    scanHeading.textContent = capture.room ? 'Review room shapes' : 'Review frame outlines';
    scanInstructions.hidden = true;
    targetRow.hidden = true;
    pickerRow.hidden = true;
    framingControls.hidden = true;
    reviewCanvas.width = image.width;
    reviewCanvas.height = image.height;
    preview.style.setProperty('--camera-ratio', image.width / image.height);
    reviewImage.hidden = false;
    reviewControls.hidden = false;
    syncReview();
    notice.textContent = reviewStatus();
  }

  function reviewPoint(event) {
    const bounds = reviewCanvas.getBoundingClientRect();
    return [Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)),
      Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height))];
  }

  function outlineCenter(corners) {
    return corners.reduce(([x, y], [a, b]) => [x + a / 4, y + b / 4], [0, 0]);
  }

  function updateReviewZoom() {
    const corners = review.frames[review.selected]?.cameraCorners;
    const zoomed = Boolean(review.zoomed && corners);
    const span = zoomed ? Math.max(...[0, 1].map(axis => {
      const values = corners.map(point => point[axis]);
      return Math.max(...values) - Math.min(...values);
    })) : 1;
    const zoom = zoomed ? Math.max(1, Math.min(4, 0.82 / span)) : 1;
    const [x, y] = zoomed ? outlineCenter(corners).map(value => Math.max(0.5 / zoom, Math.min(1 - 0.5 / zoom, value))) : [0.5, 0.5];
    reviewImage.style.transform = `translate(${(0.5 - x) * zoom * 100}%, ${(0.5 - y) * zoom * 100}%) scale(${zoom})`;
    reviewImage.style.setProperty('--grip-scale', 1 / zoom);
    zoomReview.textContent = zoomed ? 'Fit photo' : 'Zoom to shape';
    zoomReview.setAttribute('aria-pressed', zoomed);
  }

  function rememberReviewEdit() {
    review.request = (review.request || 0) + 1;
    review.edits.push({ frames: structuredClone(review.frames), selected: review.selected });
    if (review.edits.length > 25) review.edits.shift();
  }

  function setReviewCorners(corners, gesture) {
    const frame = review?.frames[review.selected];
    if (!frame || !validCorners(corners) || cornersEqual(corners, frame.cameraCorners)) return;
    if (!gesture?.changed) rememberReviewEdit();
    if (gesture) gesture.changed = true;
    frame.cameraCorners = corners;
    drawReview();
    notice.textContent = reviewStatus();
  }

  function moveReviewCorner(index, point, gesture) {
    const corners = review.frames[review.selected].cameraCorners.map((current, corner) => corner === index ? point : current);
    setReviewCorners(corners, gesture);
  }

  function nudgeOutline(direction, large) {
    const corners = review.frames[review.selected].cameraCorners;
    setReviewCorners(translateCorners(corners, direction.map(value => value * (large ? 0.012 : 0.0025))));
  }

  zoomReview.addEventListener('click', () => {
    review.zoomed = !review.zoomed;
    updateReviewZoom();
  });
  undoReview.addEventListener('click', () => {
    const edit = review.edits.pop();
    if (!edit) return;
    review.request = (review.request || 0) + 1;
    Object.assign(review, edit);
    syncReview();
    notice.textContent = reviewStatus();
  });
  reviewNudges.forEach(button => button.addEventListener('click', event => nudgeOutline(directions[button.dataset.reviewNudge], event.shiftKey)));
  reviewSizes.forEach(button => button.addEventListener('click', () => {
    const corners = review.frames[review.selected].cameraCorners;
    const center = outlineCenter(corners);
    const scale = Number(button.dataset.reviewResize);
    setReviewCorners(corners.map(point => point.map((value, axis) => center[axis] + (value - center[axis]) * scale)));
  }));

  [...reviewHandles.children].forEach((handle, index) => {
    handle.addEventListener('pointerdown', event => {
      if (event.button !== 0 || !event.isPrimary) return;
      const point = reviewPoint(event);
      const corner = review.frames[review.selected].cameraCorners[index];
      reviewPointer = { id: event.pointerId, offset: corner.map((value, axis) => value - point[axis]) };
      handle.setPointerCapture(event.pointerId);
    });
    handle.addEventListener('pointermove', event => {
      if (reviewPointer?.id !== event.pointerId) return;
      const point = reviewPoint(event).map((value, axis) => Math.max(0, Math.min(1, value + reviewPointer.offset[axis])));
      moveReviewCorner(index, point, reviewPointer);
    });
    handle.addEventListener('lostpointercapture', () => { reviewPointer = undefined; });
    handle.addEventListener('keydown', event => {
      const step = directions[event.key];
      if (!step) return;
      event.preventDefault();
      const corner = review.frames[review.selected].cameraCorners[index];
      moveReviewCorner(index, corner.map((value, axis) => value + step[axis] * (event.shiftKey ? 0.012 : 0.0025)));
    });
  });
  function selectReviewFrame(index) {
    if (review.selected === index) return;
    review.selected = index;
    if (index < 0) review.zoomed = false;
    syncReview();
  }
  reviewPicker.addEventListener('change', () => {
    review.request = (review.request || 0) + 1;
    selectReviewFrame(Number(reviewPicker.value));
  });
  removeReview.addEventListener('click', () => {
    if (!review.frames[review.selected]) return;
    rememberReviewEdit();
    review.frames.splice(review.selected, 1);
    review.selected = Math.min(review.selected, review.frames.length - 1);
    syncReview();
    notice.textContent = reviewStatus();
  });
  addReview.addEventListener('click', () => {
    review.picking = false;
    review.points = review.points ? undefined : [];
    if (review.points) review.zoomed = false;
    updateReviewZoom();
    drawReview();
    notice.textContent = review.points ? 'Click the top-left corner of the frame.' : reviewStatus();
  });
  promptReview.addEventListener('click', () => {
    review.picking = !review.picking;
    if (review.picking) review.zoomed = false;
    updateReviewZoom();
    drawReview();
    notice.textContent = review.picking ? 'Click inside the item you want to add.' : reviewStatus();
  });

  function beginReviewMove(event) {
    reviewDragged = false;
    reviewBodyDrag = { id: event.pointerId, point: reviewPoint(event), corners: review.frames[review.selected].cameraCorners };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  moveReview.addEventListener('pointerdown', event => {
    if (event.button === 0 && event.isPrimary) beginReviewMove(event);
  });
  moveReview.addEventListener('keydown', event => {
    const direction = directions[event.key];
    if (!direction) return;
    event.preventDefault();
    nudgeOutline(direction, event.shiftKey);
  });
  reviewCanvas.addEventListener('pointerdown', event => {
    if (!review || review.points || review.picking || event.button !== 0 || !event.isPrimary) return;
    reviewDragged = false;
    const point = reviewPoint(event);
    const index = review.frames.findLastIndex(frame => containsPoint(surfaceOutline(frame), point));
    if (index < 0) return;
    if (review.selected !== index) {
      review.request = (review.request || 0) + 1;
      selectReviewFrame(index);
    }
    beginReviewMove(event);
  });
  reviewImage.addEventListener('pointermove', event => {
    if (reviewBodyDrag?.id !== event.pointerId) return;
    const delta = reviewPoint(event).map((value, axis) => value - reviewBodyDrag.point[axis]);
    if (!reviewDragged && Math.hypot(...delta) < 0.006) return;
    reviewDragged = true;
    setReviewCorners(translateCorners(reviewBodyDrag.corners, delta), reviewBodyDrag);
  });
  reviewImage.addEventListener('lostpointercapture', event => {
    if (reviewBodyDrag?.id === event.pointerId) reviewBodyDrag = undefined;
  });
  reviewCanvas.addEventListener('click', async event => {
    if (!review) return;
    if (reviewDragged) { reviewDragged = false; return; }
    if (!review.points) {
      const point = reviewPoint(event);
      const view = review;
      const request = view.request = (view.request || 0) + 1;
      if (!review.picking && review.frames.some(frame => containsPoint(surfaceOutline(frame), point))) return;
      selectReviewFrame(-1);
      if (review.frames.length >= maxSurfaces) return;
      const known = review.picking ? [] : review.candidates;
      let candidate = findShapeAt(review.image, review.dark, review.matrix, point, known);
      if (!candidate || review.picking) {
        notice.textContent = 'Finding the outline around your click…';
        const mask = await recognizeItem(view.image, point);
        if (review !== view || view.request !== request) return;
        candidate = shapeFromSelection(mask, point) || candidate;
      }
      if (candidate) {
        if (fitToProjection(review.matrix, candidate).coverage === 0) {
          notice.textContent = 'That item is outside the projector beam.';
          return;
        }
        review.picking = false;
        rememberReviewEdit();
        review.selected = review.frames.length;
        review.frames.push({ ...structuredClone(candidate), effect: frameEffect(review.selected) });
        syncReview();
        notice.textContent = reviewStatus();
      } else notice.textContent = 'No clear outline around that point. Click farther inside the item or use Mark corners.';
      return;
    }
    review.points.push(reviewPoint(event));
    if (review.points.length < 4) {
      drawReview();
      notice.textContent = 'Click the ' + ['top-left', 'top-right', 'bottom-right', 'bottom-left'][review.points.length] + ' corner.';
      return;
    }
    const cameraCorners = review.points;
    if (validCorners(cameraCorners)) {
      const frame = { cameraCorners, effect: frameEffect(review.frames.length), shape: 'square', label: 'Frame' };
      review.points = undefined;
      if (fitToProjection(review.matrix, frame).coverage === 0) {
        drawReview();
        notice.textContent = 'That item is outside the projector beam.';
        return;
      }
      rememberReviewEdit();
      review.selected = review.frames.length;
      review.frames.push(frame);
      syncReview();
      notice.textContent = reviewStatus();
    } else {
      review.points = [];
      drawReview();
      notice.textContent = 'Click four corners starting at top-left and moving clockwise.';
    }
  });
  previewReview.addEventListener('click', () => {
    if (outlineTimer !== null) {
      stopOutlinePreview();
      notice.textContent = reviewStatus();
      return;
    }
    if (scene.mode === 'blackout') {
      notice.textContent = 'Turn off Blackout to see the outlines.';
      return;
    }
    if (!projectorOnline) {
      reconnect.hidden = !isStudio;
      notice.textContent = 'The projector window is disconnected. Reconnect it to preview the outlines.';
      return;
    }
    if (review.aspect !== scene.aspect) {
      notice.textContent = reviewStatus();
      return;
    }
    outlineTimer = setInterval(checkOutlinePreview, 180);
    previewReview.setAttribute('aria-pressed', 'true');
    previewReview.textContent = 'Hide projector preview';
    updateOutlinePreview();
  });
  applyReview.addEventListener('click', () => {
    if (!projectorOnline || scene.mode === 'blackout') {
      notice.textContent = 'Open the projector window and turn off Blackout to apply the outlines.';
      return;
    }
    if (review.aspect !== scene.aspect) {
      notice.textContent = reviewStatus();
      return;
    }
    const fits = applicableFits();
    if ((outlineTimer !== null && !outlineIsVisible()) || (outlineTimer === null && (review.requirePreview || fits.some(({ reliable }) => !reliable)))) {
      notice.textContent = 'Wait for the preview to appear on the wall, then apply if the outlines line up.';
      return;
    }
    const surfaces = fits.map(({ surface }) => surface);
    if (!surfaces.length) return;
    lastScan = { ...lastScan, frames: structuredClone(review.frames) };
    const clipped = fits.some(({ coverage }) => coverage < 0.999);
    const coverage = (surfaces.length < review.frames.length ? ' Skipped shapes with too little projector coverage.' : '') +
      (clipped ? ' Edge-crossing shapes were limited to their lit portions.' : '');
    const keptFrames = review.frames.filter((_, index) => review.fits[index].surface);
    commitScan(surfaces, coverage || review.coverage, review, keptFrames);
  });
  reviewLast.addEventListener('click', () => {
    if (!lastScan) return;
    dialog.showModal();
    showReview(lastScan);
  });
  saveLastScan.addEventListener('click', () => {
    if (lastScan) openLayoutLibrary({ layout: savedScene(scene), capture: lastScan });
  });
  saveReviewScan.addEventListener('click', () => {
    const { image, dark, matrix, frames, candidates, expected, coverage, room: roomScan, aspect, camera, requirePreview } = review;
    const capture = { image, dark, matrix, frames, candidates, expected, coverage, room: roomScan, aspect, camera, requirePreview };
    const fits = applicableFits();
    const layout = !requirePreview && fits.length && fits.every(({ reliable }) => reliable)
      ? { ...savedScene(scene), surfaces: fits.map(({ surface }) => surface), aspect, mode: 'effect' } : null;
    const view = review;
    openLayoutLibrary({ layout, capture, onSaved: title => {
      if (view === review) notice.textContent = 'Saved ' + title + ' on this device.';
    } });
  });
  openSavedReview = capture => {
    if (dialog.open) closeDialog();
    lastScan = capture;
    reviewLast.hidden = false;
    saveLastScan.hidden = true;
    dialog.showModal();
    showReview(capture);
  };
  document.querySelector('#scan-back-to-camera').addEventListener('click', () => {
    clearReview();
    if (!cameraStream) { void prepareCamera(); return; }
    updatePreviewRatio();
    targetRow.hidden = false;
    pickerRow.hidden = !picker.options.length;
    framingControls.hidden = false;
    lockScanControls(false);
    notice.textContent = 'Check the camera framing, then scan again.';
  });

  function setFraming({ zoom, x, y }) {
    const inset = 0.5 / zoom;
    x = Math.max(inset, Math.min(1 - inset, x));
    y = Math.max(inset, Math.min(1 - inset, y));
    framing = { zoom, x, y };
    zoomInput.value = zoom;
    zoomValue.value = `${Number(zoom.toFixed(2))}×`;
    zoomInput.setAttribute('aria-valuetext', zoomValue.value);
    video.style.transform = `translate(${(0.5 - x) * zoom * 100}%, ${(0.5 - y) * zoom * 100}%) scale(${zoom})`;
    preview.classList.toggle('can-pan', zoom > 1 && !framingControls.disabled);
  }

  function updatePreviewRatio() {
    if (video.videoWidth && video.videoHeight) preview.style.setProperty('--camera-ratio', video.videoWidth / video.videoHeight);
  }
  video.addEventListener('resize', updatePreviewRatio);
  zoomInput.addEventListener('input', () => setFraming({ ...framing, zoom: Number(zoomInput.value) }));
  document.querySelector('#camera-wide').addEventListener('click', () => setFraming(wide));
  preview.addEventListener('pointerdown', event => {
    if (review || framing.zoom === 1 || framingControls.disabled || !event.isPrimary || event.button !== 0) return;
    panStart = { pointer: event.pointerId, x: event.clientX, y: event.clientY, framing };
    preview.setPointerCapture(event.pointerId);
  });
  preview.addEventListener('pointermove', event => {
    if (panStart?.pointer !== event.pointerId || framingControls.disabled) return;
    const { width, height } = preview.getBoundingClientRect();
    const { zoom, x, y } = panStart.framing;
    setFraming({ zoom, x: x - (event.clientX - panStart.x) / (width * zoom), y: y - (event.clientY - panStart.y) / (height * zoom) });
  });
  preview.addEventListener('lostpointercapture', () => { panStart = null; });

  function stopFramingMarkers(restore = true) {
    if (framingTimer === null) return;
    clearInterval(framingTimer);
    framingTimer = null;
    markersButton.setAttribute('aria-pressed', false);
    markersButton.textContent = 'Show framing markers';
    brightnessControls.hidden = true;
    if (restore && scene.scanPattern === 'wall-tags') change({ scanPattern: 'off', scanGain: 1 });
  }

  function showMarkerBrightness(gain) {
    brightnessInput.value = Math.round(gain * 100);
    brightnessValue.value = brightnessInput.value + '%';
    autoBrightness.setAttribute('aria-pressed', String(brightnessOverride === null));
  }

  function setFramingBrightness(gain) {
    framingGain = gain;
    framingChangedAt = performance.now();
    showMarkerBrightness(gain);
    if (framingTimer !== null) change({ scanPattern: 'wall-tags', scanGain: gain });
  }

  brightnessInput.addEventListener('input', () => {
    brightnessOverride = Number(brightnessInput.value) / 100;
    setFramingBrightness(brightnessOverride);
  });
  autoBrightness.addEventListener('click', () => {
    brightnessOverride = null;
    setFramingBrightness(wallMarkerGains[0]);
  });

  markersButton.addEventListener('click', async () => {
    if (framingTimer !== null) return stopFramingMarkers();
    if (!projectorOnline || scene.mode === 'blackout' || scene.scanPattern !== 'off') {
      notice.textContent = 'Show framing markers when the projector is online and ready.';
      return;
    }
    markersButton.disabled = true;
    const attempt = cameraAttempt;
    try {
      const detector = await loadWallMarkerDetector();
      if (cameraAttempt !== attempt || scanAttempt === attempt || !dialog.open) return;
      const measure = cameraCapture(video, wide, phoneCapture ? 720 : 960);
      let nextSend = 0;
      const ambient = grabCameraFrame(video, measure);
      let brightnessAttempts = 0;
      setFramingBrightness(brightnessOverride ?? wallMarkerGains[0]);
      change({ scanPattern: 'wall-tags', scanGain: framingGain });
      markersButton.setAttribute('aria-pressed', 'true');
      markersButton.textContent = 'Hide framing markers';
      brightnessControls.hidden = false;
      notice.textContent = 'Aim the webcam at the full pattern.';
      framingTimer = setInterval(() => {
        if (scene.scanPattern !== 'wall-tags' || scene.mode === 'blackout' || !video.videoWidth) return stopFramingMarkers(false);
        const frame = grabCameraFrame(video, measure);
        const result = readWallMarkers(detector, frame, aspectRatio(scene));
        const hot = washedOutMarkers(frame, ambient);
        const now = performance.now();
        if (now - framingChangedAt < 650) return;
        const levels = [...wallMarkerGains, 0.76];
        if (framingGain === wallMarkerGains[0]) brightnessAttempts = 0;
        if (brightnessOverride === null && !result.calibration && now - framingChangedAt > 1700 && brightnessAttempts < levels.length - 1) {
          const level = levels[++brightnessAttempts];
          if (level !== 0.76 || !hot) {
            setFramingBrightness(level);
            return;
          }
        }
        if (now >= nextSend) {
          change({ scanPattern: 'wall-tags', scanGain: framingGain });
          nextSend = now + 3200;
        }
        const counted = result.count ? result.count + ' of 9 markers readable.' : 'No wall markers readable yet.';
        notice.textContent = counted + (result.calibration ? ' Enough spread across the wall to scan.' :
          ' Scan with wall markers can try another pattern and remove steady room light.');
      }, 650);
    } catch (error) {
      if (cameraAttempt === attempt) notice.textContent = error.message;
    } finally {
      markersButton.disabled = false;
    }
  });

  function showCameraHandoff() {
    if (!room || !pairingCode) return;
    const url = new URL(location.pathname, location.origin);
    url.searchParams.set('view', 'remote');
    url.searchParams.set('code', pairingCode);
    url.searchParams.set('camera', '1');
    link.value = url.href;
    openLink.href = url.href;
    openLink.hidden = cameraLink;
    const browser = appleMobile ? 'Safari' : 'Chrome';
    handoffInstructions.textContent = 'Open this link directly in ' + browser + ' to connect the camera to this projector session.';
    linkNotice.textContent = '';
    handoff.hidden = false;
  }

  function showCameraPermissionHelp(viewBlocked) {
    notice.textContent = viewBlocked ? 'This window can’t request camera access.' : 'Camera permission was blocked.';
    permissionHelp.textContent = appleMobile
      ? 'In Safari, open the page menu, choose Website Settings, and set Camera to Allow. Then tap Retry camera.'
      : 'In Chrome, click the site controls icon to the left of the address and allow Camera. Then choose Retry camera.' +
        (windows ? ' If Camera is already allowed, turn on desktop app access in Windows Settings → Privacy & security → Camera.' : '');
    permissionHelp.hidden = false;
    retry.hidden = viewBlocked;
    showCameraHandoff();
  }

  function releaseCamera() {
    cameraStream?.getTracks().forEach(track => track.stop());
    cameraStream = null;
    video.srcObject = null;
  }

  async function openStream(attempt, deviceId) {
    releaseCamera();
    const source = deviceId ? { deviceId: { exact: deviceId } } : {};
    if (isRemote && !deviceId) source.facingMode = { ideal: 'environment' };
    let stream;
    try {
      const width = phoneCapture ? 1280 : 1920;
      const height = phoneCapture ? 720 : 1080;
      stream = await navigator.mediaDevices.getUserMedia({
        video: { ...source, width: { ideal: width }, height: { ideal: height }, frameRate: { ideal: 24, max: 30 } }, audio: false,
      });
    } catch (error) {
      if (!['OverconstrainedError', 'NotReadableError', 'AbortError'].includes(error.name)) throw error;
      await pause(200);
      if (cameraAttempt !== attempt) return false;
      stream = await navigator.mediaDevices.getUserMedia({ video: deviceId ? source : true, audio: false });
    }
    if (cameraAttempt !== attempt) {
      stream.getTracks().forEach(track => track.stop());
      return false;
    }
    cameraStream = stream;
    video.srcObject = stream;
    await video.play();
    if (cameraAttempt !== attempt) return false;
    const recovered = await restoreCameraAutofocus(stream.getVideoTracks()[0]);
    if (recovered) await pause(350);
    updatePreviewRatio();
    return cameraAttempt === attempt;
  }

  function videoDevices() {
    if (!navigator.mediaDevices.enumerateDevices) return Promise.resolve([]);
    return navigator.mediaDevices.enumerateDevices().then(devices => devices.filter(
      device => device.kind === 'videoinput' && device.deviceId && device.deviceId !== 'default',
    )).catch(() => []);
  }

  function setCameraChoices(choices, active) {
    picker.replaceChildren(...choices.map((device, index) => new Option(device.label || 'Camera ' + (index + 1), device.deviceId)));
    pickerRow.hidden = choices.length === 0;
    if (active) picker.value = active;
  }

  async function prepareCamera(deviceId = '', quick = false) {
    const attempt = ++cameraAttempt;
    clearReview();
    lockScanControls(true);
    framingControls.hidden = true;
    targetRow.hidden = true;
    stopFramingMarkers();
    retry.hidden = true;
    retry.textContent = 'Retry camera';
    permissionHelp.hidden = true;
    handoff.hidden = true;
    notice.textContent = 'Opening camera…';
    if (!realigning && (quick || scanTarget.value === 'auto')) warmRecognition();
    try {
      const policy = document.permissionsPolicy || document.featurePolicy;
      if (policy?.allowsFeature?.('camera') === false || !navigator.mediaDevices?.getUserMedia) {
        showCameraPermissionHelp(true);
        return;
      }
      const available = await videoDevices();
      if (cameraAttempt !== attempt) return;
      const preferred = deviceId || available.find(device => device.deviceId === preference)?.deviceId ||
        available.find(device => /\bkiyo\b/i.test(device.label))?.deviceId;
      setCameraChoices(available, preferred);
      if (!await openStream(attempt, preferred)) return;
      const choices = await videoDevices();
      if (cameraAttempt !== attempt) return;
      let active = cameraStream.getVideoTracks()[0].getSettings().deviceId || preferred;
      const desired = !deviceId && (choices.find(device => device.deviceId === preference) || choices.find(device => /\bkiyo\b/i.test(device.label)));
      setCameraChoices(choices, active);
      if (desired && desired.deviceId !== active) {
        if (!await openStream(attempt, desired.deviceId)) return;
        active = desired.deviceId;
      }
      if (active) picker.value = active;
      if (preference && active !== preference) setFraming(wide);
      preference = active || '';
      lockScanControls(false);
      framingControls.hidden = false;
      targetRow.hidden = realigning;
      notice.textContent = realigning ? 'Leave the webcam aimed at the same wall.' : 'Aim at the wall, then start the scan.';
      if (quick || realigning) {
        lockScanControls(true);
        notice.textContent = 'Giving the camera a moment to settle…';
        await pause(700);
        if (cameraAttempt === attempt) void scanWall();
      }
    } catch (error) {
      if (cameraAttempt !== attempt) return;
      releaseCamera();
      picker.disabled = false;
      if (error.name === 'NotAllowedError' || error.name === 'SecurityError' || error.name === 'PermissionDeniedError') {
        showCameraPermissionHelp(false);
        return;
      }
      retry.hidden = false;
      notice.textContent = cameraErrorMessage(error);
    }
  }

  function openDialog(quick = false, waitForClick = false, realign = false) {
    if (!projectorOnline) return status('Open projector from the Spillway editor on the HP, then start the scan.');
    if (scene.mode === 'blackout') return status('Turn off Blackout to scan the wall.');
    stopProbe();
    pickerRow.hidden = true;
    targetRow.hidden = true;
    framingControls.hidden = true;
    permissionHelp.hidden = true;
    handoff.hidden = true;
    reconnect.hidden = true;
    realigning = realign;
    if (quick && !realign) scanTarget.value = 'auto';
    updateTarget();
    dialog.showModal();
    if (waitForClick) {
      start.disabled = true;
      retry.textContent = 'Connect camera';
      retry.hidden = false;
      notice.textContent = 'Connected to the projector. Choose Connect camera and allow access in this browser.';
    } else {
      void prepareCamera('', quick);
    }
  }

  document.querySelector('#camera-button').addEventListener('click', () => openDialog());
  reconnect.addEventListener('click', () => {
    notice.textContent = openProjectorWindow(true)
      ? review ? 'Move the projector window to the projector display and go fullscreen.' : 'Move the projector window to the projector display and go fullscreen. Then start the scan again.'
      : 'Allow Spillway to open a projector window in this browser, then choose Reconnect projector again.';
  });
  rescan.addEventListener('click', () => openDialog(true));
  realignButton.addEventListener('click', async () => {
    await readReference;
    if (!referenceMatchesLayout(alignmentReference)) {
      status('Scan and apply this layout once to set its camera reference for Realign wall.');
      return;
    }
    openDialog(true, false, true);
  });
  function stopProbe() {
    watchProbe += 1;
    watchRunning = false;
    if (scene.scanPattern === 'probe') change({ scanPattern: 'off' });
  }

  function stopWatching(message) {
    clearInterval(watchTimer);
    watchActive = false;
    watchBaseline = undefined;
    sustainedDrift = 0;
    stopProbe();
    watchButton.setAttribute('aria-pressed', 'false');
    if (watchOpening) cameraAttempt += 1;
    if (!dialog.open) releaseCamera();
    status(message);
  }

  async function watchWall() {
    if (!watchActive || watchRunning || watchOpening || dialog.open || !projectorOnline ||
      scene.mode === 'blackout' || scene.scanPattern !== 'off') return;
    if (!referenceMatchesLayout(alignmentReference)) {
      stopWatching('Auto realign paused because the layout changed. Apply a new scan to set its camera reference.');
      return;
    }
    watchRunning = true;
    const probe = ++watchProbe;
    const isCurrent = () => watchActive && watchProbe === probe && !dialog.open && projectorOnline && scene.mode !== 'blackout';
    let runScan = false;
    try {
      if (!cameraStream) {
        watchOpening = true;
        try {
          const attempt = ++cameraAttempt;
          if (!await openStream(attempt, alignmentReference.camera || preference)) return;
        } finally {
          watchOpening = false;
        }
      }
      if (!isCurrent() || !video.videoWidth) return;
      const camera = cameraCapture(video, wide, phoneCapture ? 480 : 640);
      const baseline = grabCameraFrame(video, camera);
      const transform = invertProjection(alignmentReference.plane);
      if (!transform) return;
      const expected = alignmentProbePoints.map(point => projectPoint(transform, point));
      const token = crypto.randomUUID();
      change({ scanPattern: 'probe' }, { calibrationRequest: token });
      void syncRoom();
      const startedAt = performance.now();
      let spots;
      while (isCurrent() && performance.now() - startedAt < 1900) {
        await pause(160);
        if (!isCurrent()) return;
        if (performance.now() - startedAt < 280 || (localCalibrationAck !== token && projectorPattern !== 'probe')) continue;
        spots = matchAlignmentProbe(baseline, grabCameraFrame(video, camera), expected);
        if (spots) break;
      }
      if (spots && isCurrent()) {
        const drift = alignmentDrift(watchBaseline || expected, spots);
        if (!watchBaseline && drift !== null && drift < 0.006) watchBaseline = spots;
        const shifted = drift !== null && drift >= (watchBaseline ? 0.004 : 0.006);
        sustainedDrift = shifted ? sustainedDrift + 1 : 0;
        runScan = sustainedDrift >= 2;
      } else sustainedDrift = 0;
    } catch {
      if (isCurrent()) stopWatching('Auto realign couldn’t read the webcam. Check the camera connection and try again.');
    } finally {
      if (watchProbe === probe) stopProbe();
    }
    if (runScan && watchActive && !dialog.open) {
      sustainedDrift = 0;
      watchScan = true;
      openDialog(true, false, true);
    }
  }

  watchButton.addEventListener('click', async () => {
    if (watchActive) { stopWatching('Auto realign is off.'); return; }
    await readReference;
    if (watchActive) return;
    if (!referenceMatchesLayout(alignmentReference)) {
      status('Scan and apply this layout once before turning on Auto realign.');
      return;
    }
    if (!projectorOnline || scene.mode === 'blackout') {
      status('Open the projector and turn off Blackout before starting Auto realign.');
      return;
    }
    watchActive = true;
    watchButton.setAttribute('aria-pressed', 'true');
    status('Auto realign is on. Small dots briefly appear near the edges while it checks for drift.');
    watchTimer = setInterval(watchWall, 5500);
    void watchWall();
  });

  retry.addEventListener('click', () => void prepareCamera(picker.value));
  document.querySelector('#camera-restart').addEventListener('click', () => void prepareCamera(picker.value || preference));
  document.querySelector('#camera-link-copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(link.value);
      linkNotice.textContent = 'Camera link copied. Paste it into ' + (appleMobile ? 'Safari' : 'Chrome') + '.';
    } catch {
      link.select();
      linkNotice.textContent = 'Press Ctrl+C to copy the selected link.';
    }
  });
  picker.addEventListener('change', () => void prepareCamera(picker.value));
  document.querySelector('#close-scan').addEventListener('click', closeDialog);
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    if (review && (review.points || review.picking || review.selected >= 0)) {
      if (review.points || review.picking) {
        review.request = (review.request || 0) + 1;
        review.points = undefined;
        review.picking = false;
        drawReview();
      } else selectReviewFrame(-1);
      notice.textContent = reviewStatus();
      return;
    }
    closeDialog();
  });
  function closeDialog() {
    const wasScanning = scanAttempt === cameraAttempt;
    cameraAttempt += 1;
    scanAttempt = undefined;
    realigning = false;
    watchScan = false;
    stopFramingMarkers();
    stopGuidance();
    releaseCamera();
    if (wasScanning && scene.scanPattern !== 'off') change({ scanPattern: 'off' });
    clearReview();
    dialog.close();
  }
  start.addEventListener('click', () => void scanWall());
  markerScan.addEventListener('click', () => void scanWall('markers'));
  guidedScan.addEventListener('click', () => void scanWall('guided'));

  function drawGuidance() {
    const { image, points } = guidance;
    const context = guidePhoto.getContext('2d');
    context.putImageData(image, 0, 0);
    const radius = Math.max(8, Math.round(image.height * 0.018));
    context.font = 'bold ' + radius + 'px system-ui';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    points.forEach(([u, v], index) => {
      const x = u * image.width, y = v * image.height;
      context.beginPath();
      context.arc(x, y, radius, 0, 2 * Math.PI);
      context.fillStyle = '#082323';
      context.fill();
      context.lineWidth = Math.max(2, radius * 0.2);
      context.strokeStyle = '#a3ffff';
      context.stroke();
      context.fillStyle = '#fff';
      context.fillText(String(index + 1), x, y);
    });
    undoGuide.disabled = !points.length;
    notice.textContent = 'Click the center of projected marker ' + (points.length + 1) + ' in this photo.';
  }

  function stopGuidance(calibration = null) {
    if (!guidance) return;
    const { timer, resolve } = guidance;
    guidance = undefined;
    clearInterval(timer);
    guidePhoto.hidden = true;
    guideActions.hidden = true;
    video.hidden = false;
    updatePreviewRatio();
    resolve(calibration);
  }

  function chooseGuidedPoints(image, camera, stillScanning) {
    return new Promise(resolve => {
      const timer = setInterval(() => {
        if (!stillScanning() || scene.scanPattern !== 'wall-guides') stopGuidance();
        else change({ scanPattern: 'wall-guides' });
      }, 2400);
      guidance = { image, camera, points: [], timer, resolve };
      retakeGuide.disabled = false;
      video.hidden = true;
      guidePhoto.hidden = false;
      guidePhoto.width = image.width;
      guidePhoto.height = image.height;
      preview.style.setProperty('--camera-ratio', image.width / image.height);
      guideActions.hidden = false;
      drawGuidance();
    });
  }

  guidePhoto.addEventListener('click', event => {
    if (!guidance) return;
    const bounds = guidePhoto.getBoundingClientRect();
    const point = [(event.clientX - bounds.left) / bounds.width, (event.clientY - bounds.top) / bounds.height];
    guidance.points.push(point);
    if (guidance.points.length < guidedWallPoints.length) {
      drawGuidance();
      return;
    }
    const calibration = calibrateGuidedWall(guidance.points, guidance.image);
    if (calibration) {
      stopGuidance(calibration);
      return;
    }
    guidance.points.pop();
    notice.textContent = 'The center check didn’t line up. Click the center of marker 5 again, or undo a corner.';
  });
  undoGuide.addEventListener('click', () => {
    if (!guidance) return;
    guidance.points.pop();
    drawGuidance();
  });
  retakeGuide.addEventListener('click', async () => {
    const current = guidance;
    if (!current) return;
    retakeGuide.disabled = true;
    await nextCameraFrame(video);
    if (guidance !== current) return;
    current.image = grabCameraFrame(video, current.camera);
    current.points = [];
    retakeGuide.disabled = false;
    drawGuidance();
  });
  document.querySelector('#cancel-wall-guide').addEventListener('click', () => stopGuidance());

  function commitScan(surfaces, coverage, capture, frames) {
    rememberLayout();
    activeSurface = 0;
    change({ scanPattern: 'off', scanPreview: [], surfaces, mode: 'effect', guides: false, beatScene: 0 });
    saveLastScan.hidden = false;
    recordAlignment(capture, frames, surfaces);
    try {
      localStorage.setItem(targetKey, JSON.stringify({ mode: scanTarget.value, count: Number(scanCount.value) }));
      if (preference) localStorage.setItem(preferenceKey, preference);
    } catch { /* Keep the active choices in memory. */ }
    closeDialog();
    status('Mapped ' + surfaces.length + (surfaces.length === 1 ? ' shape.' : ' shapes.') + coverage);
  }

  async function scanWall(mode = 'measured') {
    const attempt = cameraAttempt;
    if (scanAttempt === attempt) return;
    const aspect = scene.aspect;
    const reference = realigning ? alignmentReference : null;
    const findFrames = scanTarget.value === 'frames';
    const automatic = scanTarget.value === 'auto';
    const expectedFrames = Number(scanCount.value);
    const extraSlow = timing.value === 'slow';
    scanAttempt = attempt;
    reconnect.hidden = true;
    stopFramingMarkers();
    lockScanControls(true);
    let completed = false;
    try {
      if (reference?.camera && preference && reference.camera !== preference) {
        throw new Error('Realign wall needs the webcam used for the original scan. Select it and try again.');
      }
      const measure = cameraCapture(video, wide, phoneCapture ? 480 : 640);
      const photo = cameraCapture(video, wide, phoneCapture ? 960 : 1280);
      const scanPatterns = ['dark', 'check', ...phasePatterns, 'check', 'white'];
      let calibration, exposures, photos, markerState, reason, wallError;
      const passes = extraSlow ? [scanTiming.extra, scanTiming.retry] : [scanTiming.auto, scanTiming.slow];
      let gain = 1;
      const heldStill = () => cameraAttempt === attempt && scene.mode !== 'blackout' && scene.aspect === aspect;
      function assertScanActive() {
        if (cameraAttempt !== attempt) return false;
        if (scene.mode === 'blackout') throw new Error('Turn off Blackout to restart the scan.');
        if (scene.aspect !== aspect) throw new Error('The projection format changed. Scan again at the current format.');
        return true;
      }
      async function expose(pattern, profile, lastFrame, label, readFrame) {
        if (!assertScanActive()) return null;
        notice.textContent = label;
        const calibrationRequest = crypto.randomUUID();
        const requestedAt = performance.now();
        change({ scanPattern: pattern, scanGain: gain }, { calibrationRequest });
        const confirmed = () => localCalibrationAck === calibrationRequest ||
          (projectorReportedAt >= requestedAt && projectorPattern === pattern);
        const deadline = requestedAt + 8600;
        let retryAt = requestedAt + 2000;
        while (!confirmed() && performance.now() < deadline && heldStill()) {
          await pause(50);
          if (heldStill() && !confirmed() && performance.now() >= retryAt) {
            retryAt += 2000;
            change({ scanPattern: pattern, scanGain: gain }, { calibrationRequest });
          }
        }
        if (!assertScanActive()) return null;
        if (!confirmed()) {
          reconnect.hidden = !isStudio;
          throw new Error(projectorOnline
            ? 'The projector didn’t confirm the calibration pattern. Use Reconnect projector, then run the scan again.'
            : 'The projector window disconnected. Open it from the editor, then run the scan again.');
        }
        const detailed = pattern === 'dark' || pattern === 'white' || pattern === 'wall-guides';
        const capture = readFrame ? await readFrame() :
          await readSettledCameraFrames(video, measure, detailed ? photo : null, lastFrame, pattern, profile, heldStill);
        if (!assertScanActive()) return null;
        return capture;
      }
      const wallProfile = { bands: 350, photo: 480, limit: 2700, interval: 70 };
      async function captureGuidedWall() {
        gain = brightnessOverride ?? 0.36;
        const dark = await expose('dark', wallProfile, null, 'Taking a room reference before alignment…');
        if (!dark) return;
        const guideProfile = { ...wallProfile, photo: 1050, limit: 4300 };
        const pattern = await expose('wall-guides', guideProfile, dark.frame, 'Photographing the five numbered crosses…');
        if (!pattern) return;
        const picked = await chooseGuidedPoints(pattern.detailed, photo, heldStill);
        if (!assertScanActive()) return;
        if (!picked) {
          wallError = 'Click alignment stopped. The current layout is still active.';
          return;
        }
        gain = Math.max(0.30, Math.min(gain, 0.60));
        const clean = await expose('white', wallProfile, pattern.frame, 'Taking a clean wall photo…');
        if (!clean) return;
        if (!clean.arrived) {
          wallError = 'The webcam didn’t receive the clean wall photo. Reconnect projector and try again.';
          return;
        }
        exposures = { dark: dark.frame, white: clean.frame };
        photos = { dark: dark.detailed, white: clean.detailed };
        calibration = picked;
        markerState = 'uncertain';
      }

      async function captureWallMarkers() {
        const detector = await loadWallMarkerDetector().catch(error => { wallError = error.message; return null; });
        if (!detector || !assertScanActive()) return;
        const profile = wallProfile;
        if (!exposures?.dark || !photos?.dark) {
          gain = 0.56;
          const dark = await expose('dark', profile, null, 'Taking a room reference before the wall marker scan…');
          if (!dark) return;
          exposures = { dark: dark.frame };
          photos = { dark: dark.detailed };
        }
        let bestCount = 0, clipped = false;
        const aspectValue = aspectRatio(scene);
        const inspect = (frame, shifted) => {
          const result = readWallMarkers(detector, frame, aspectValue, shifted);
          bestCount = Math.max(bestCount, result.count);
          return result;
        };
        const directLevels = [...new Set([brightnessOverride ?? wallMarkerGains[0], ...wallMarkerGains])];
        let result;
        for (const [index, level] of directLevels.slice(0, 2).entries()) {
          gain = level;
          const markerCamera = index ? photo : measure;
          result = await expose('wall-tags', profile, null, 'Reading wall markers at ' + Math.round(level * 100) + '% brightness…', async () => {
            await pause(460);
            const deadline = performance.now() + (extraSlow ? 3000 : 1600);
            let previous, previousTime = -Infinity;
            while (heldStill() && performance.now() < deadline) {
              const time = await nextCameraFrame(video);
              if (!heldStill()) return null;
              if (time > previousTime) {
                const frame = grabCameraFrame(video, markerCamera);
                const read = inspect(frame);
                const measuredFrame = markerCamera === measure ? frame : grabCameraFrame(video, measure);
                clipped ||= washedOutMarkers(measuredFrame, exposures.dark);
                if (agreedWallMarkers(previous, read)) return { calibration: read.calibration, frame: measuredFrame };
                previous = read.calibration ? read : null;
                previousTime = time;
              }
              await pause(110);
            }
            return {};
          });
          if (!result || result.calibration) break;
        }
        if (!result || !assertScanActive()) return;
        if (!result.calibration) {
          const pairProfile = extraSlow ? { bands: 900, limit: 2900, interval: 100 } : { bands: 530, limit: 1850, interval: 80 };
          const levels = [...new Set([brightnessOverride ?? (clipped ? 0.24 : 0.36), 0.16, 0.08, 0.04, clipped ? 0.36 : 0.76])];
          for (const [index, level] of levels.entries()) {
            gain = level;
            const shifted = index > 0;
            const pattern = shifted ? 'wall-tags-shifted' : 'wall-tags';
            const message = (shifted ? 'Trying larger markers in new positions' : 'Subtracting room light from the markers') +
              ' at ' + Math.round(level * 100) + '% brightness…';
            const first = await expose(pattern, pairProfile, null, message);
            if (!first) return;
            const inverse = await expose(pattern + '-inverse', pairProfile, first.frame, message);
            if (!inverse) return;
            const difference = differenceWallMarkers(first.frame, inverse.frame);
            if (!difference) continue;
            const initial = inspect(difference, shifted);
            if (!initial.calibration) continue;
            const repeated = await expose(pattern, pairProfile, inverse.frame, 'Verifying the recovered marker positions…');
            if (!repeated) return;
            const next = differenceWallMarkers(repeated.frame, inverse.frame);
            if (!next) continue;
            const confirmed = inspect(next, shifted);
            if (agreedWallMarkers(initial, confirmed)) {
              result = { calibration: confirmed.calibration, frame: repeated.frame };
              break;
            }
          }
        }
        if (!result.calibration) {
          wallError = bestCount
            ? 'Spillway read up to ' + bestCount + ' of 9 markers, but couldn’t verify enough spread across the wall. Check that the webcam sees the full beam.'
            : 'Spillway couldn’t recover any markers from the camera. Check the live view for focus or glare and try Calibrate by clicking if you can see the crosses.';
          return;
        }
        gain = Math.max(0.18, Math.min(gain, clipped ? 0.36 : 0.60));
        const clean = await expose('white', profile, result.frame, 'Taking a clean wall photo…');
        if (!clean) return;
        if (!clean.arrived || readWallMarkers(detector, clean.frame, aspectValue).count >= 3) {
          wallError = 'The markers lined up, but the clean camera photo didn’t arrive. Check the projector connection and try again.';
          return;
        }
        exposures.white = clean.frame;
        photos.white = clean.detailed;
        calibration = result.calibration;
        markerState = 'uncertain';
      }

      if (mode === 'guided') await captureGuidedWall();
      if (mode === 'markers') await captureWallMarkers();
      for (const [pass, profile] of (mode === 'measured' ? passes : []).entries()) {
        exposures = {};
        photos = {};
        let previous, firstMarkers, timedOut = false, softMarkers = false;
        for (const [index, pattern] of scanPatterns.entries()) {
          const step = (pass > 0 ? gain < 1 ? 'Retrying with dimmer patterns' : 'Rechecking alignment at a slower pace'
            : 'Measuring projector alignment') + ' (' + (index + 1) + ' of ' + scanPatterns.length + ').';
          const capture = await expose(pattern, profile, previous, step);
          if (!capture) return;
          timedOut ||= !capture.arrived;
          softMarkers ||= capture.soft;
          previous = capture.frame;
          if (pattern === 'check' && !firstMarkers) firstMarkers = capture.frame;
          else exposures[pattern] = capture.frame;
          if (capture.detailed) photos[pattern] = capture.detailed;
        }
        markerState = softMarkers ? 'uncertain' :
          compareProjectedMarkers(exposures.dark, exposures.white, firstMarkers, exposures.check);
        if (markerState !== 'moved') {
          notice.textContent = 'Checking the captured marker alignment…';
          const bands = phasePatterns.map(pattern => exposures[pattern]);
          calibration = calibrateProjection(exposures.dark, exposures.white, bands, exposures.check);
          if (!calibration && markerState === 'uncertain') {
            calibration = calibrateProjection(exposures.dark, exposures.white, bands, firstMarkers);
          }
          if (!calibration) {
            const fallback = await expose('markers', profile, previous, 'Checking additional framing markers…');
            if (!fallback) return;
            calibration = calibrateProjection(exposures.dark, exposures.white, bands, exposures.check, fallback.frame);
          }
        }
        change({ scanPattern: 'off', scanGain: 1 });
        void syncRoom();
        if (calibration) break;
        reason = markerState === 'moved' ? markerState : softMarkers ? 'soft' : timedOut ? 'timing' : 'markers';
        const nextGain = exposures.dark && exposures.white && projectedHighlights(exposures.dark, exposures.white) > 0.07 ? 0.64 : gain;
        if (!reference && pass === 0) {
          await captureWallMarkers();
          if (!assertScanActive()) return;
          if (calibration) break;
        }
        gain = nextGain;
      }
      if (!assertScanActive()) return;
      if (!calibration) {
        if (wallError) throw new Error(wallError);
        if (reason === 'moved') throw new Error('Spillway measured a shift between the two marker images. Wait for the mount and webcam focus to settle, then scan again.');
        if (reason === 'soft') throw new Error('The camera image stayed soft during calibration. Choose Restart camera and wait for the wall to look sharp in the preview.');
        if (reason === 'timing') throw new Error('The camera didn’t capture each new pattern in time. Choose Extra slow and try again.');
        throw new Error('The camera couldn’t verify the projected pattern. Use Show framing markers to check the camera view.');
      }
      change({ scanPattern: 'off', scanGain: 1 });
      void syncRoom();
      const capture = { image: photos.white, dark: photos.dark, matrix: calibration, aspect, camera: preference };
      if (reference) {
        if (!referenceMatchesLayout(reference)) throw new Error('The layout changed during calibration. Use Scan wall to set a new reference.');
        if (markerState !== 'steady' || !matchesWallReference(reference, capture, reference.frames.map(frame => surfaceOutline(frame)))) {
          throw new Error('Spillway couldn’t verify the original wall from this camera view. The current mapping is still active. Check the webcam angle or use Scan wall.');
        }
        const aligned = realignLayout(reference, calibration, scene.surfaces, scene.paths);
        if (!aligned) throw new Error('Spillway couldn’t fully measure a saved shape or path. Check that the beam covers your whole layout, then retry.');
        rememberLayout();
        change({ ...aligned, scanPattern: 'off', scanGain: 1, scanPreview: [], guides: false });
        recordAlignment(capture, reference.frames, aligned.surfaces);
        watchBaseline = undefined;
        sustainedDrift = 0;
        const automaticCorrection = watchScan;
        lastScan = { ...capture, frames: structuredClone(reference.frames), candidates: reference.frames, expected: reference.frames.length, coverage: '', room: true };
        reviewLast.hidden = false;
        saveLastScan.hidden = false;
        closeDialog();
        status((automaticCorrection ? 'Auto realigned ' : 'Realigned ') + aligned.surfaces.length + (aligned.surfaces.length === 1 ? ' shape.' : ' shapes.'));
        completed = true;
        return;
      }
      const coverage = calibration.planar ? ' Wall marker alignment uses one plane.' :
        !showsFullProjection(calibration) ? ' Part of the beam is outside the camera view.' : ' Review the scan to adjust an item.';
      const { white, dark } = exposures;
      let candidates;
      if (automatic) {
        notice.textContent = 'Finding surfaces in the calibrated image…';
        const segmentation = await recognizeRoom(frameLight(dark) < 55 ? white : dark);
        if (cameraAttempt !== attempt) return;
        if (scene.mode === 'blackout') throw new Error('Turn off Blackout to restart the scan.');
        candidates = scanRoom(white, dark, calibration, segmentation, 0, photos);
      } else if (findFrames) {
        candidates = scanRoom(white, dark, calibration, null, expectedFrames, photos, true);
      } else {
        candidates = scanSurfaces(white, calibration, true);
      }
      const fits = candidates.map(candidate => fitToProjection(calibration, candidate));
      candidates = candidates.filter((_, index) => fits[index].coverage > 0);
      const inBeam = fits.filter(({ coverage }) => coverage > 0);
      if (scene.aspect !== aspect) throw new Error('The projection format changed. Scan again at the current format.');
      lastScan = { ...capture, frames: structuredClone(candidates), candidates,
        expected: findFrames ? expectedFrames : 0, coverage, room: !findFrames, requirePreview: calibration.planar || markerState !== 'steady' };
      reviewLast.hidden = false;
      saveLastScan.hidden = true;
      const canApply = markerState === 'steady' && !scene.surfaces.length && (automatic || !findFrames) && candidates.length && inBeam.every(({ surface, reliable }, index) =>
        surface && reliable && (candidates[index].quality ?? 0.8) >= 0.74 && candidates[index].shape === 'square',
      );
      if (canApply) {
        const clipped = inBeam.some(fit => fit.coverage < 0.999);
        commitScan(inBeam.map(({ surface }) => surface), clipped ? ' Edge-crossing shapes were limited to their lit portions.' : coverage,
          lastScan, candidates);
      } else showReview(lastScan);
      scanAttempt = undefined;
      completed = true;
    } catch (error) {
      if (cameraAttempt === attempt) {
        notice.textContent = error.message;
        if (watchScan) { watchScan = false; stopWatching('Auto realign paused. Check the scan message.'); }
      }
    } finally {
      if (!completed && cameraAttempt === attempt) {
        scanAttempt = undefined;
        change({ scanPattern: 'off', scanGain: 1 });
        lockScanControls(false);
      }
    }
  }
  return () => {
    if (openedFromLink) return;
    openedFromLink = true;
    openDialog(false, true);
  };
}

function cameraErrorMessage(error) {
  if (error.name === 'NotFoundError' || error.name === 'OverconstrainedError') {
    return isStudio
      ? 'Chrome couldn’t find that webcam. Plug the Kiyo directly into the HP, check it in the Windows Camera app, then close Camera and retry here.'
      : 'This camera is unavailable. Choose another camera and retry.';
  }
  if (error.name === 'NotReadableError' || error.name === 'AbortError') {
    return isStudio
      ? 'Chrome found the webcam but couldn’t open it. Close the Windows Camera app, Razer Synapse preview, or any call using the camera, then retry.'
      : 'The camera couldn’t start. Close other apps or tabs using it and retry.';
  }
  return 'The browser couldn’t start the camera' + (error.name ? ' (' + error.name + ').' : '.') + ' Choose another camera or retry.';
}

function pause(milliseconds) {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}

function frameLight(frame) {
  let total = 0, count = 0;
  for (let index = 0; index < frame.data.length; index += 256) {
    total += (frame.data[index] + frame.data[index + 1] + frame.data[index + 2]) / 3;
    count += 1;
  }
  return total / count;
}

function cameraCapture(video, framing, maxSize) {
  const cropWidth = video.videoWidth / framing.zoom;
  const cropHeight = video.videoHeight / framing.zoom;
  const x = video.videoWidth * framing.x - cropWidth / 2;
  const y = video.videoHeight * framing.y - cropHeight / 2;
  const reduction = Math.min(1, maxSize / Math.max(cropWidth, cropHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(cropWidth * reduction));
  canvas.height = Math.max(1, Math.round(cropHeight * reduction));
  return { context: canvas.getContext('2d', { willReadFrequently: true }), crop: [x, y, cropWidth, cropHeight] };
}

function nextCameraFrame(video) {
  if (typeof video.requestVideoFrameCallback !== 'function') return Promise.resolve(video.currentTime);
  return new Promise(resolve => {
    const callback = video.requestVideoFrameCallback((_, metadata) => { clearTimeout(timer); resolve(metadata.mediaTime ?? video.currentTime); });
    const timer = setTimeout(() => { video.cancelVideoFrameCallback(callback); resolve(video.currentTime); }, 350);
  });
}

function grabCameraFrame(video, { context, crop }) {
  const { width, height } = context.canvas;
  context.drawImage(video, ...crop, 0, 0, width, height);
  return context.getImageData(0, 0, width, height);
}

async function readSettledCameraFrames(video, measure, photo, lastPattern, pattern, profile, stillScanning) {
  const deadline = performance.now() + profile.limit;
  const marker = pattern === 'check' || pattern === 'markers';
  await pause(photo ? profile.photo : marker ? Math.max(profile.bands, 550) : profile.bands);
  let previous, previousTime = -Infinity, arrived = !lastPattern;
  let stable = [], sharpest, frame;
  while (stillScanning()) {
    const frameTime = await nextCameraFrame(video);
    if (!stillScanning()) return null;
    if (frameTime > previousTime || !frame) {
      frame = grabCameraFrame(video, measure);
      if (!arrived) {
        const difference = cameraFrameChange(lastPattern, frame);
        const broadChange = marker || pattern.startsWith('wall-') || pattern === 'white' || pattern === 'dark';
        arrived = Boolean(difference && (difference.normalized >= (marker ? 1.15 : 2) || difference.shifted >= (marker ? 0.012 : 0.022) ||
          (broadChange && (difference.raw >= 3 || difference.different >= 0.023))));
      }
      const change = previous && cameraFrameChange(previous, frame);
      if (!arrived || (change && change.raw > 5.5 && (change.normalized > 4.5 || change.shifted > 0.075))) {
        stable = [];
        sharpest = undefined;
      }
      if (arrived) {
        const detail = marker ? markerFrameDetail(frame) : null;
        if (detail !== null && (!sharpest || detail > sharpest.detail)) sharpest = { frame, detail };
        stable.push({ frame, detail });
        if (stable.length > 3) stable.shift();
      }
      previous = frame;
      previousTime = frameTime;
    }
    const markerReady = !marker || stable.filter(({ detail }) => detail !== null && detail >= minimumMarkerDetail).length >= 2;
    if ((stable.length === 3 && markerReady) || performance.now() >= deadline) {
      if (marker && sharpest) frame = sharpest.frame;
      else if (stable.length === 3) {
        const [a, b, c] = stable.map(sample => sample.frame.data);
        const pixels = new Uint8ClampedArray(c.length);
        for (let index = 0; index < c.length; index += 1) {
          pixels[index] = a[index] + b[index] + c[index] - Math.min(a[index], b[index], c[index]) - Math.max(a[index], b[index], c[index]);
        }
        frame = new ImageData(pixels, frame.width, frame.height);
      }
      return { frame, arrived, soft: marker && Boolean(sharpest) && sharpest.detail < minimumMarkerDetail,
        detailed: photo && grabCameraFrame(video, photo) };
    }
    await pause(profile.interval);
  }
  return null;
}


function audioStatus(message, active = false) {
  const label = document.querySelector('#audio-label');
  label.textContent = message;
  label.hidden = !message;
  document.querySelector('#stop-audio').hidden = !active;
  updateBeatStatus();
}

function updateBeatStatus() {
  const label = document.querySelector('#beat-scene-status');
  if (!label) return;
  label.hidden = !scene.beatEvery;
  label.textContent = !audio ? 'Start audio to switch on the beat.' : beatScenes[scene.beatScene - 1]?.name || 'Listening for beats…';
}

function disposeAudio(input) {
  if (!input) return;
  input.stream?.getTracks().forEach(track => track.stop());
  if (input.element) {
    input.element.pause();
    input.element.removeAttribute('src');
  }
  if (input.url) URL.revokeObjectURL(input.url);
  void input.context.close();
}

function stopAudio() {
  audioSelection += 1;
  clearInterval(audioTimer);
  disposeAudio(audio);
  audio = null;
  change({ levels: audioSilence, beatScene: 0 });
  updateMeter();
  audioStatus('');
}

function monitorAudio(input, message) {
  audio = input;
  audioTimer = setInterval(() => sampleAudio(performance.now()), 32);
  audioStatus(message, true);
}

async function withAudioButton(button, action) {
  button.disabled = true;
  try {
    await action();
  } finally {
    button.disabled = false;
  }
}

function newAudio() {
  const context = new AudioContext();
  const analyser = context.createAnalyser();
  analyser.fftSize = 1024;
  analyser.smoothingTimeConstant = 0.45;
  return { context, analyser, bins: new Uint8Array(analyser.frequencyBinCount), detectBeat: createBeatDetector(), beats: 0, lastBeat: -Infinity, sampledAt: -Infinity };
}

async function beginMic() {
  stopAudio();
  const selection = audioSelection;
  if (!navigator.mediaDevices?.getUserMedia) return audioStatus('Microphone access needs HTTPS or localhost.');
  let input;
  try {
    input = newAudio();
    await input.context.resume();
    input.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    if (selection !== audioSelection) return disposeAudio(input);
    input.context.createMediaStreamSource(input.stream).connect(input.analyser);
    monitorAudio(input, 'Listening to the room');
  } catch {
    disposeAudio(input);
    if (selection === audioSelection) audioStatus('Microphone unavailable. Check browser permissions or load a track.');
  }
}

async function beginSharedAudio() {
  stopAudio();
  const selection = audioSelection;
  let input;
  try {
    input = newAudio();
    input.stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
    if (selection !== audioSelection) return disposeAudio(input);
    const tracks = input.stream.getAudioTracks();
    if (!tracks.length) {
      disposeAudio(input);
      return audioStatus('No audio was shared. Choose the music tab and turn on Share tab audio.');
    }
    input.context.createMediaStreamSource(input.stream).connect(input.analyser);
    for (const track of input.stream.getTracks()) track.addEventListener('ended', () => {
      if (audio === input) stopAudio();
    }, { once: true });
    await input.context.resume();
    if (selection !== audioSelection || tracks.every(track => track.readyState === 'ended')) return disposeAudio(input);
    monitorAudio(input, 'Listening to shared audio');
  } catch {
    disposeAudio(input);
    if (selection === audioSelection) audioStatus('Share a music tab with audio, use the mic, or load a track.');
  }
}

async function beginTrack(file) {
  stopAudio();
  const selection = audioSelection;
  let input;
  try {
    input = newAudio();
    input.url = URL.createObjectURL(file);
    input.element = new Audio(input.url);
    input.element.loop = true;
    input.context.createMediaElementSource(input.element).connect(input.analyser);
    input.analyser.connect(input.context.destination);
    await Promise.all([input.element.play(), input.context.resume()]);
    if (selection !== audioSelection) return disposeAudio(input);
    monitorAudio(input, file.name);
  } catch {
    disposeAudio(input);
    if (selection === audioSelection) audioStatus('Could not play this file. Try MP3, WAV, or AAC.');
  }
}

function updateMeter() {
  document.querySelectorAll('.meter i').forEach((bar, index) => {
    bar.style.setProperty('--level', scene.levels[index]);
  });
}

function sampleAudio(now) {
  if (!audio || (!scene.beatEvery && now - audio.sampledAt < 90)) return;
  audio.sampledAt = now;
  const { analyser, bins, context } = audio;
  analyser.getByteFrequencyData(bins);
  const frequencyPerBin = context.sampleRate / analyser.fftSize;
  const levels = [[45, 220], [220, 2400], [2400, 8500]].map(([low, high]) => {
    const start = Math.max(1, Math.floor(low / frequencyPerBin));
    const end = Math.min(bins.length, Math.ceil(high / frequencyPerBin));
    let sum = 0;
    for (let i = start; i < end; i += 1) sum += bins[i];
    return Math.min(1, sum / Math.max(1, end - start) / 185);
  });
  const patch = {};
  if (scene.beatEvery && audio.detectBeat(now, levels[0], levels[1]) && scene.mode === 'effect' && ['off', 'probe'].includes(scene.scanPattern) && !document.querySelector('#scan-dialog').open) {
    if (now - audio.lastBeat > 2300) audio.beats = 0;
    audio.lastBeat = now;
    audio.beats += 1;
    if (audio.beats >= scene.beatEvery) {
      audio.beats = 0;
      patch.beatScene = scene.beatScene % beatScenes.length + 1;
    }
  }
  if (now - lastAudioUpdate >= 90 || patch.beatScene) {
    lastAudioUpdate = now;
    change({ ...patch, levels });
    updateMeter();
  }
}

function showRenderError(error) {
  const target = document.querySelector('#render-error');
  if (target) {
    target.hidden = false;
    target.textContent = error.message;
  } else {
    if (isOutput) document.querySelector('#output-prompt').hidden = false;
    status(error.message);
  }
}

function redrawProjector() {
  const preview = scene.scanPattern === 'outline' ? scene.scanPreview : undefined;
  const probe = document.querySelector('#alignment-probe');
  const watching = scene.mode !== 'blackout' && scene.scanPattern === 'probe';
  if (watching && (probe.hidden || probe.dataset.aspect !== scene.aspect)) {
    probe.hidden = !drawAlignmentProbe(probe, scene);
    probe.dataset.aspect = scene.aspect;
  } else if (!watching) probe.hidden = true;
  const pattern = watching || scene.mode === 'blackout' || (preview && !preview.length) ? 'off' : scene.scanPattern;
  const wasCalibrating = !calibrationOutput.hidden;
  if (pattern !== 'off') {
    const key = pattern + ':' + scene.aspect + ':' + scene.scanGain;
    if (!wasCalibrating || calibrationOutput.dataset.frame !== key || preview !== renderedOutlines) {
      const painted = pattern === 'outline'
        ? drawProjectionOutlines(calibrationOutput, scene, preview.map(surface => surfaceOutline(surface)))
        : drawCalibrationPattern(calibrationOutput, scene);
      if (painted) {
        calibrationOutput.dataset.frame = key;
        renderedOutlines = preview;
        calibrationOutput.hidden = false;
        document.querySelector('#mapping-overlay').hidden = true;
        document.body.classList.add('output-overlay-active');
        reportRenderedPattern(pattern);
        return;
      }
    } else return;
  }
  if (wasCalibrating) {
    calibrationOutput.hidden = true;
    renderedOutlines = undefined;
    document.body.classList.remove('output-overlay-active');
    reportRenderedPattern('off');
  }
  if (watching && !probe.hidden) reportRenderedPattern('probe');
  redrawVisuals?.(wasCalibrating);
}

function runRenderer() {
  let renderer;
  let safe = false;
  let lastFrame = -Infinity;
  let lastStatic;
  let lastOutlines;
  const camera = document.querySelector('#scan-dialog');
  const graphics = document.querySelector('#projector-graphics');
  const preferenceKey = 'spillway-compatible-graphics';
  const decorative = createMappingOverlay(document.querySelector('#mapping-overlay'), surface => surfaceOutline(surface, surface.corners, true));
  let preferSafe = false;
  try { preferSafe = isOutput && localStorage.getItem(preferenceKey) === 'true'; } catch { /* Use automatic graphics selection. */ }

  function setRenderer(compatible) {
    let next;
    if (!compatible) {
      try {
        next = createRenderer(canvas);
      } catch {
        compatible = true;
      }
    }
    if (compatible) next = createCanvasRenderer(softwareOutput, surfaceOutline);
    renderer = next;
    safe = compatible;
    lastStatic = undefined;
    canvas.hidden = safe;
    softwareOutput.hidden = !safe;
    if (graphics) {
      graphics.textContent = safe ? 'Try WebGL graphics' : 'Use compatible graphics';
      if (safe) status('Compatible graphics active. Go fullscreen to hide the controls.');
      else status('Move this window to the projector display, then go fullscreen.');
      try { localStorage.setItem(preferenceKey, String(safe)); } catch { /* Keep the choice in this window. */ }
    }
  }

  function draw() {
    if (!renderer || camera?.open || (calibrationOutput && !calibrationOutput.hidden)) return;
    const probing = scene.scanPattern === 'probe';
    const renderedScene = probing ? { ...scene, scanPattern: 'off' } : scene;
    const staticFrame = scene.mode === 'blackout' || renderedScene.scanPattern !== 'off'
      ? scene.mode + ':' + scene.scanPattern + ':' + scene.scanGain + ':' + scene.aspect + ':' + scene.resolution : undefined;
    const outlines = scene.scanPattern === 'outline' ? scene.scanPreview : undefined;
    if (staticFrame && staticFrame === lastStatic && outlines === lastOutlines) return;
    try {
      renderer.setArtwork(window.spillwayArt(artworkUrl(scene.artwork)));
      const now = Date.now();
      const time = (now - Date.UTC(2026, 0, 1)) / 1000;
      renderer.draw(renderedScene, now % 18_000_000 / 1000, isOutput ? scene.resolution : Math.min(440, Math.max(320, Math.round(stage.clientHeight))), time);
      const output = safe ? softwareOutput : canvas;
      decorative(renderedScene, output.width, output.height, time);
      reportRenderedPattern(scene.mode === 'blackout' || (outlines && !outlines.length) ? 'off' : scene.scanPattern);
      lastStatic = staticFrame;
      lastOutlines = outlines;
    } catch (error) {
      if (!safe) {
        try { setRenderer(true); draw(); } catch (fallbackError) { showRenderError(fallbackError); }
      } else {
        renderer = null;
        showRenderError(error);
      }
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    if (now - lastFrame < (safe ? 42 : 32)) return;
    lastFrame = now;
    draw();
  }

  try {
    setRenderer(preferSafe);
  } catch (error) {
    showRenderError(error);
  }
  if (isOutput) redrawVisuals = draw;
  requestAnimationFrame(frame);
  graphics?.addEventListener('click', () => {
    try { setRenderer(!safe); draw(); } catch (error) { showRenderError(error); }
  });
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    if (safe) return;
    try { setRenderer(true); draw(); } catch (error) { showRenderError(error); }
  });
}

function fillThumbnails() {
  if (!presetButtons.length) return;
  let thumb = document.createElement('canvas');
  let renderer;
  const firstFrame = 8.2;
  const noMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const corners = [[0, 0], [1, 0], [1, 1], [0, 1]];
  function makeCompatible() {
    renderer?.close?.();
    thumb.remove();
    thumb = document.createElement('canvas');
    renderer = createCanvasRenderer(thumb, surfaceOutline);
  }
  try { renderer = createRenderer(thumb); } catch { makeCompatible(); }

  function render(index, time, height) {
    const palette = (index + Math.floor(index / palettes.length)) % palettes.length;
    const sample = { ...defaultScene, effect: index, palette, corners, brightness: 1,
      levels: [0.4 + Math.sin(time * 2.2) * 0.18, 0.36 + Math.sin(time * 3.7) * 0.15, 0.39], speed: 0.9 };
    try { renderer.draw(sample, time, height, time, true); } catch {
      makeCompatible();
      renderer.draw(sample, time, height, time, true);
    }
  }

  const feature = document.querySelector('#city-feature');
  const makeHero = createIllustrationSource();
  const hero = makeHero('city', firstFrame, 3.8, { city: defaultCity, seed: 7, sample: true });
  feature.style.setProperty('--city-art', 'url(' + hero.canvas.toDataURL('image/webp', 0.88) + ')');

  let hovered, animation, stamp = -Infinity, started;
  function movePreview(now) {
    if (!hovered || hovered.hidden) { stop(); return; }
    if (now - stamp > 72) {
      started ??= now;
      const index = Number(hovered.dataset.effect);
      render(index, firstFrame + index * 0.71 + (now - started) / 1000, 105);
      const art = hovered.querySelector('.preset-art');
      if (thumb.parentNode !== art) art.append(thumb);
      stamp = now;
    }
    animation = requestAnimationFrame(movePreview);
  }
  function stop() {
    cancelAnimationFrame(animation);
    thumb.remove();
    hovered = undefined;
    started = undefined;
    stamp = -Infinity;
  }
  const pointerHasHover = matchMedia('(hover: hover)');
  const visible = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      visible.unobserve(target);
      const index = Number(target.dataset.effect);
      const art = target.querySelector('.preset-art');
      render(index, firstFrame + index * 0.71, 105);
      art.style.backgroundImage = 'url(' + thumb.toDataURL('image/webp', 0.86) + ')';
    }
  }, { rootMargin: '200px' });
  for (const button of presetButtons) {
    visible.observe(button);
    function start() {
      if (noMotion.matches || hovered === button) return;
      stop();
      hovered = button;
      animation = requestAnimationFrame(movePreview);
    }
    button.addEventListener('pointerenter', event => { if (pointerHasHover.matches && event.pointerType !== 'touch') start(); });
    button.addEventListener('pointerleave', () => { if (hovered === button && !button.matches(':focus-visible')) stop(); });
    button.addEventListener('focus', () => { if (button.matches(':focus-visible')) start(); });
    button.addEventListener('blur', () => { if (hovered === button && !button.matches(':hover')) stop(); });
  }
  noMotion.addEventListener('change', () => { if (noMotion.matches) stop(); });
}

async function initialize() {
  if (isStudio) {
    const existing = sessionStorage.getItem(sessionKey);
    if (existing) {
      try {
        const result = await request('api/session/' + existing);
        enterSession(existing);
        accept(result, channelVersion);
        void restoreArtwork();
      } catch (error) {
        if (error.httpStatus !== 404) throw error;
        await createSession();
      }
    } else {
      await createSession();
    }
  } else if (/^[A-Za-z0-9_-]{24}$/.test(room)) {
    enterSession(room);
    await syncRoom();
  } else if (isRemote && params.has('code')) {
    await joinByCode(params.get('code'));
  } else {
    room = '';
    if (isOutput) status('Open this window from a Spillway studio session.');
  }
  setInterval(syncRoom, 125);
}

if (isOutput) {
  const prompt = document.querySelector('#output-prompt');
  new ResizeObserver(() => drawCornerGuides(cornerGuides, scene)).observe(cornerGuides.parentElement);
  document.querySelector('#fullscreen').addEventListener('click', async () => {
    try {
      await document.documentElement.requestFullscreen();
      prompt.hidden = true;
    } catch {
      status('Use your browser’s fullscreen command, then choose Hide controls.');
    }
  });
  document.querySelector('#hide-output-prompt').addEventListener('click', () => { prompt.hidden = true; });
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) prompt.hidden = false; });
} else {
  bindControls();
  requestAnimationFrame(fillThumbnails);
}
syncControls();
runRenderer();
void initialize().catch(error => status(error.message));
