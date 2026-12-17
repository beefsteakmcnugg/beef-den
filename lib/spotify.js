// Connect Spotify: log in (PKCE, no secret), read your liked songs and playlists,
// and play full songs in the page with the Web Playback SDK (needs Spotify Premium).
// The app is in Spotify's Personal tier: only accounts added under User Management
// in the Spotify developer dashboard can log in.
export const CLIENT_ID = '8234c983235449f6aec8b5d426bc51bc';
const SCOPES = 'streaming user-read-email user-read-private user-library-read playlist-read-private playlist-read-collaborative user-read-playback-state user-modify-playback-state';
const KEY = 'bk-spotify';
const redirect = () => location.origin + location.pathname.replace(/index\.html$/, '');

const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const randomText = n => b64url(crypto.getRandomValues(new Uint8Array(n)));

function saved() { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; } }
function keep(t) { localStorage.setItem(KEY, JSON.stringify(t)); }
export const connected = () => !!saved();
export function disconnect() { localStorage.removeItem(KEY); }

export async function login() {
  const verifier = randomText(64), state = randomText(16);
  sessionStorage.setItem('bk-sp-verifier', verifier);
  sessionStorage.setItem('bk-sp-state', state);
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  const q = new URLSearchParams({client_id: CLIENT_ID, response_type: 'code', redirect_uri: redirect(), scope: SCOPES,
    code_challenge_method: 'S256', code_challenge: challenge, state});
  location.href = 'https://accounts.spotify.com/authorize?' + q;
}

async function tokenRequest(params) {
  const r = await fetch('https://accounts.spotify.com/api/token', {method: 'POST',
    headers: {'content-type': 'application/x-www-form-urlencoded'}, body: new URLSearchParams({client_id: CLIENT_ID, ...params})});
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error_description || j.error || 'Spotify login failed');
  return j;
}

// Call once on page load. Returns true if this load finished a login.
export async function finishLogin() {
  const q = new URLSearchParams(location.search);
  if (!q.has('code') && !q.has('error')) return false;
  const clean = () => history.replaceState(null, '', location.pathname);
  if (q.get('error')) { clean(); throw new Error(q.get('error') === 'access_denied' ? 'Spotify login was cancelled.' : 'Spotify login failed: ' + q.get('error')); }
  if (q.get('state') !== sessionStorage.getItem('bk-sp-state')) { clean(); throw new Error('Spotify login expired. Try again.'); }
  const j = await tokenRequest({grant_type: 'authorization_code', code: q.get('code'), redirect_uri: redirect(), code_verifier: sessionStorage.getItem('bk-sp-verifier') || ''});
  keep({access: j.access_token, refresh: j.refresh_token, until: Date.now() + (j.expires_in - 60) * 1000});
  clean();
  return true;
}

export async function token() {
  const t = saved();
  if (!t) throw new Error('NOT_CONNECTED');
  if (Date.now() < t.until) return t.access;
  const j = await tokenRequest({grant_type: 'refresh_token', refresh_token: t.refresh}).catch(e => { disconnect(); throw e; });
  keep({access: j.access_token, refresh: j.refresh_token || t.refresh, until: Date.now() + (j.expires_in - 60) * 1000});
  return j.access_token;
}

export async function api(path, opts = {}) {
  const r = await fetch(path.startsWith('http') ? path : 'https://api.spotify.com/v1' + path, {...opts,
    headers: {Authorization: 'Bearer ' + await token(), ...(opts.body ? {'content-type': 'application/json'} : {}), ...(opts.headers || {})}});
  if (r.status === 204) return null;
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = (j.error && j.error.message) || ('Spotify error ' + r.status);
    if (r.status === 403 && /user may not be registered|not registered/i.test(msg)) throw new Error('This Spotify account isn\'t on the app\'s user list. The site owner can add it in the Spotify developer dashboard.');
    if (r.status === 403 && /premium/i.test(msg)) throw new Error('Playing full songs needs Spotify Premium.');
    throw new Error(msg);
  }
  return j;
}

export const me = () => api('/me');
const track = t => t && t.id && !t.is_local ? {id: t.id, uri: t.uri, title: t.name, artist: (t.artists || []).map(a => a.name).join(', '),
  firstArtist: (t.artists[0] || {}).name || '', duration: (t.duration_ms || 0) / 1000,
  art: ((t.album && t.album.images) || []).slice(-2)[0]?.url || ''} : null;

export async function liked(offset = 0) {
  const j = await api(`/me/tracks?limit=50&offset=${offset}`);
  return {items: j.items.map(i => track(i.track)).filter(Boolean), next: j.next ? offset + 50 : null, total: j.total};
}
export async function playlists(offset = 0) {
  const j = await api(`/me/playlists?limit=50&offset=${offset}`);
  return {items: j.items.filter(Boolean).map(p => ({id: p.id, name: p.name, count: (p.tracks || p.items || {}).total || 0, art: (p.images || [])[0]?.url || ''})), next: j.next ? offset + 50 : null};
}
export async function playlistTracks(id, offset = 0) {
  const j = await api(`/playlists/${id}/tracks?limit=50&offset=${offset}`);
  return {items: j.items.map(i => track(i.track || i.item)).filter(Boolean), next: j.next ? offset + 50 : null};
}
export async function searchTracks(q) {
  const j = await api(`/search?type=track&limit=20&q=${encodeURIComponent(q)}`);
  return (j.tracks && j.tracks.items || []).map(track).filter(Boolean);
}

// ---------- player ----------
let sdk;
function loadSdk() {
  return sdk || (sdk = new Promise((res, rej) => {
    if (window.Spotify && window.Spotify.Player) return res();
    window.onSpotifyWebPlaybackSDKReady = res;
    const s = document.createElement('script'); s.src = 'https://sdk.scdn.co/spotify-player.js';
    s.onerror = () => { sdk = null; rej(new Error('Could not load the Spotify player')); };
    document.head.appendChild(s);
  }));
}
let shared = null;
async function device() {
  if (shared) return shared;
  // Spotify's player needs Widevine (copy protection). Some browsers and in-app browsers don't have it.
  try { await navigator.requestMediaKeySystemAccess('com.widevine.alpha', [{audioCapabilities: [{contentType: 'audio/mp4; codecs="mp4a.40.2"'}]}]); }
  catch { throw new Error('This browser can\'t play Spotify songs. Open Brinneoke in Chrome, Edge or Firefox, or use Search a song.'); }
  await loadSdk();
  const player = new window.Spotify.Player({name: 'Brinneoke', volume: 0.8, getOAuthToken: cb => token().then(cb).catch(() => cb(''))});
  shared = new Promise((res, rej) => {
    player.addListener('ready', ({device_id}) => res({player, id: device_id}));
    player.addListener('initialization_error', e => rej(new Error('This browser can\'t play Spotify here: ' + e.message)));
    player.addListener('authentication_error', () => { disconnect(); rej(new Error('Spotify login expired. Connect again.')); });
    player.addListener('account_error', () => rej(new Error('Playing full songs needs Spotify Premium.')));
    player.connect().then(ok => ok || rej(new Error('Could not connect the Spotify player')));
    setTimeout(() => rej(new Error('The Spotify player took too long to start. Try again.')), 15000);
  }).catch(e => { shared = null; throw e; });
  return shared;
}

// Start the player early (opening the library) so the first song starts quickly
export const warm = () => device().catch(() => {});

// Same shape as the other sources in lyrics.js: time(), playing, duration, play(), pause(), seek(t)
export class SpotifyPlayerSource {
  static async create(t) {
    const d = await device();
    if (d.player.activateElement) await d.player.activateElement().catch(() => {});
    const s = new SpotifyPlayerSource(d, t);
    d.player.removeListener('player_state_changed');
    d.player.addListener('player_state_changed', st => s.update(st));
    await api(`/me/player/play?device_id=${d.id}`, {method: 'PUT', body: JSON.stringify({uris: [t.uri]})});
    return s;
  }
  constructor(d, t) { this.kind = 'spotifysdk'; this.d = d; this.t = t; this.pos = 0; this.at = performance.now(); this.paused = true; this.dur = t.duration; }
  update(st) { if (!st) return; this.pos = st.position / 1000; this.at = performance.now(); this.paused = st.paused; this.dur = st.duration / 1000 || this.dur; this.onUpdate && this.onUpdate(this); }
  time() { return this.paused ? this.pos : this.pos + (performance.now() - this.at) / 1000; }
  get playing() { return !this.paused; }
  get duration() { return this.dur; }
  play() { this.paused = false; this.at = performance.now(); return this.d.player.resume(); }
  pause() { this.pos = this.time(); this.paused = true; return this.d.player.pause(); }
  seek(t) { this.pos = Math.max(0, t); this.at = performance.now(); return this.d.player.seek(Math.round(this.pos * 1000)); }
  destroy() { if (this.d) this.d.player.pause().catch(() => {}); }
}
