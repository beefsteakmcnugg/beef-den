// Spillway's session server, running inside the page. It answers the same routes as server.mjs, so the
// studio, the projector window and any remote tab in this browser share one session through localStorage.
import { cleanPatch, defaultScene, maxArtworkBytes } from './state.js';

const base = new URL('./api/', location.href).pathname;
const roomLifetime = 8 * 60 * 60 * 1000;
const realFetch = window.fetch.bind(window);
const artCache = 'caches' in window ? caches.open('spillway-art-v1') : null;
const memoryArt = new Map();

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const b64url = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const pairingCode = id => [...atob(id.replace(/-/g, '+').replace(/_/g, '/'))].map(c => c.charCodeAt(0).toString(16).padStart(2, '0')).join('').slice(0, 12).toUpperCase();
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');

// The studio writes the room; the projector writes only its own presence, so the two never overwrite each other.
const roomKey = id => 'spillway-room:' + id, outKey = id => 'spillway-out:' + id;
const read = key => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} };

for (let i = localStorage.length - 1; i >= 0; i--) {
  const key = localStorage.key(i);
  if (!key?.startsWith('spillway-room:')) continue;
  const room = read(key);
  if (!room || Date.now() - room.touched > roomLifetime) { localStorage.removeItem(key); localStorage.removeItem(key.replace('room:', 'out:')); }
}

function openRoom(scene) {
  return {
    scene: { ...defaultScene, ...cleanPatch(scene), levels: [0, 0, 0], beatScene: 0, alignGuides: false, scanPattern: 'off', scanGain: 1, scanPreview: [] },
    revision: 0, touched: Date.now(), audioAt: 0, scanAt: 0,
  };
}

async function bodyJson(init) {
  const b = init.body;
  return !b ? {} : typeof b === 'string' ? JSON.parse(b) : JSON.parse(await new Response(b).text());
}

async function handle(url, init) {
  const method = (init.method || 'GET').toUpperCase();
  const path = url.pathname.slice(base.length - 1);
  if (method === 'POST' && path === '/session') {
    const id = b64url(crypto.getRandomValues(new Uint8Array(18)));
    write(roomKey(id), openRoom(await bodyJson(init)));
    return json(201, { id });
  }
  const join = path.match(/^\/join\/([0-9A-F]{12})$/);
  if (method === 'GET' && join) {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith('spillway-room:') && pairingCode(key.slice(14)) === join[1]) return json(200, { id: key.slice(14) });
    }
    return json(404, { error: 'This pairing code is unavailable.' });
  }
  const art = path.match(/^\/session\/([A-Za-z0-9_-]{24})\/art\/([a-f0-9]{64})$/);
  if (art) {
    const [, roomId, imageId] = art;
    if (!read(roomKey(roomId))) return json(404, { error: 'Session unavailable.' });
    const key = location.origin + base + 'art/' + roomId + '/' + imageId;
    if (method === 'PUT') {
      const bytes = new Uint8Array(await new Response(init.body).arrayBuffer());
      const n = bytes.length;
      if (n > maxArtworkBytes || n < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[n - 2] !== 0xff || bytes[n - 1] !== 0xd9 ||
          hex(await crypto.subtle.digest('SHA-256', bytes)) !== imageId) return json(400, { error: 'Invalid JPEG.' });
      const stored = new Response(bytes, { headers: { 'Content-Type': 'image/jpeg' } });
      if (artCache) await (await artCache).put(key, stored); else memoryArt.set(key, bytes);
      return json(201, { id: imageId });
    }
    if (method === 'GET') {
      const hit = artCache ? await (await artCache).match(key) : memoryArt.has(key) && new Response(memoryArt.get(key), { headers: { 'Content-Type': 'image/jpeg' } });
      return hit || json(404, { error: 'Artwork unavailable.' });
    }
    return json(405, { error: 'Method unavailable.' });
  }
  const match = path.match(/^\/session\/([A-Za-z0-9_-]{24})(\/qr)?$/);
  const id = match && match[1];
  const room = id && read(roomKey(id));
  if (!room) return json(404, { error: 'Session unavailable. Open a new link from the studio.' });
  if (match[2]) return json(404, { error: 'Phone pairing needs Spillway running on a computer.' });
  room.touched = Date.now();
  const out = read(outKey(id)) || { outputAt: 0, projectorPattern: 'off' };
  if (method === 'GET' && url.searchParams.get('view') === 'output') {
    write(outKey(id), { outputAt: Date.now(), projectorPattern: cleanPatch({ scanPattern: url.searchParams.get('pattern') }).scanPattern || 'off' });
    const current = read(roomKey(id)) || room;
    if (expire(current)) write(roomKey(id), current);
    return json(200, respondWith(id, current, read(outKey(id))));
  }
  if (method === 'PATCH') {
    const patch = cleanPatch(await bodyJson(init));
    const fresh = read(roomKey(id)) || room;
    Object.assign(fresh.scene, patch);
    if (!fresh.scene.beatEvery) fresh.scene.beatScene = 0;
    if (patch.levels) fresh.audioAt = Date.now();
    if (patch.scanPattern) fresh.scanAt = Date.now();
    fresh.revision += 1;
    fresh.touched = Date.now();
    expire(fresh);
    write(roomKey(id), fresh);
    return json(200, respondWith(id, fresh, out));
  }
  if (method !== 'GET') return json(405, { error: 'Method unavailable.' });
  if (expire(room)) write(roomKey(id), room);
  return json(200, respondWith(id, room, out));
}

// same timeouts as the server: audio levels fall silent and scan patterns switch off when nobody refreshes them
function expire(room) {
  let changed = false;
  if (room.audioAt && Date.now() - room.audioAt > 1500) {
    room.scene.levels = [0, 0, 0]; room.scene.beatScene = 0; room.audioAt = 0; room.revision += 1; changed = true;
  }
  if (room.scene.scanPattern !== 'off' && Date.now() - room.scanAt > 8000) {
    room.scene.scanPattern = 'off'; room.scene.scanPreview = []; room.revision += 1; changed = true;
  }
  return changed;
}

function respondWith(id, room, out) {
  return {
    scene: room.scene, revision: room.revision, pairingCode: pairingCode(id),
    projectorOnline: Date.now() - (out?.outputAt || 0) < 5000, projectorPattern: out?.projectorPattern || 'off',
  };
}

window.fetch = (input, init = {}) => {
  const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url, location.href);
  if (url.origin === location.origin && url.pathname.startsWith(base)) return handle(url, init).catch(() => json(400, { error: 'Could not read the request.' }));
  return realFetch(input, init);
};

// The projector draws artwork from an image address; hand it a local copy instead of a server URL.
const artUrls = new Map();
window.spillwayArt = path => {
  if (!path) return '';
  const known = artUrls.get(path);
  if (known !== undefined) return known || '';
  artUrls.set(path, null);
  window.fetch(path).then(async r => {
    if (!r.ok) throw new Error();
    artUrls.set(path, URL.createObjectURL(await r.blob()));
  }).catch(() => setTimeout(() => artUrls.delete(path), 1500));
  return '';
};
