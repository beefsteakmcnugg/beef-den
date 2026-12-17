// Shared by the web versions of Brinneoke and Afterglow.
// Lyrics come from LRCLIB (https://lrclib.net), album art from the iTunes Search API,
// video titles from YouTube oEmbed. All three allow requests straight from a browser.

const LRC = 'https://lrclib.net/api';

/** Strip "(Official Video)", "[Lyrics]", "| Topic" and similar from a video title. */
export function cleanTitle(s = '') {
  return s
    .replace(/[([](?:official|lyrics?|audio|music|hd|hq|4k|visuali[sz]er|video|explicit|clean|remaster(?:ed)?)[^)\]]*[)\]]/gi, '')
    .replace(/\b(?:official (?:music )?video|lyric video|lyrics|official audio)\b/gi, '')
    .replace(/\s*[|│].*$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** "Artist - Song ft. Someone" -> { artist, track } */
export function splitArtist(s = '') {
  const m = s.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  if (!m) return { artist: '', track: s.trim() };
  return { artist: m[1].trim(), track: m[2].replace(/\s+(?:ft\.?|feat\.?|featuring)\s.*$/i, '').trim() };
}

export async function search(q) {
  const r = await fetch(`${LRC}/search?q=${encodeURIComponent(q)}`);
  if (!r.ok) throw new Error('Lyrics search is not answering right now.');
  const list = await r.json();
  return list
    .filter(x => (x.syncedLyrics || x.plainLyrics) && !x.instrumental)
    .sort((a, b) => !!b.syncedLyrics - !!a.syncedLyrics);
}

/** Best guess for a known artist + track (+ optional duration in seconds). */
export async function find(artist, track, duration) {
  if (artist && track) {
    try {
      const u = new URL(`${LRC}/get`);
      u.searchParams.set('artist_name', artist);
      u.searchParams.set('track_name', track);
      if (duration) u.searchParams.set('duration', Math.round(duration));
      const r = await fetch(u);
      if (r.ok) { const j = await r.json(); if (j.syncedLyrics) return j; }
    } catch { /* fall back to search */ }
  }
  const list = await search(`${artist} ${track}`.trim());
  if (!list.length) return null;
  const want = (track || '').toLowerCase();
  return list.find(x => x.syncedLyrics && x.trackName.toLowerCase().includes(want)) || list[0];
}

/**
 * Turn an LRCLIB record into lines: { t, end, sungEnd, text, words:[{t,text}], precise }.
 * Enhanced LRC (<mm:ss.xx> word tags) gives real word timing; otherwise words are spread
 * across the line by length, which reads well for the colour sweep.
 */
export function parse(rec) {
  if (!rec) return { lines: [], synced: false, wordTimed: false };
  if (!rec.syncedLyrics) {
    return { synced: false, wordTimed: false, lines: (rec.plainLyrics || '').split(/\r?\n/).map(text => ({ t: NaN, text: text.trim(), words: [] })) };
  }
  const lines = [];
  for (const raw of rec.syncedLyrics.split(/\r?\n/)) {
    const tags = [...raw.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
    if (!tags.length) continue;
    const body = raw.replace(/\[\d+:\d+(?:\.\d+)?\]/g, '');
    const words = [];
    for (const m of body.matchAll(/<(\d+):(\d+(?:\.\d+)?)>\s*([^<]*)/g)) if (m[3].trim()) words.push({ t: +m[1] * 60 + +m[2], text: m[3].trim() });
    const text = body.replace(/<\d+:\d+(?:\.\d+)?>/g, '').replace(/\s+/g, ' ').trim();
    for (const tg of tags) lines.push({ t: +tg[1] * 60 + +tg[2], text, words: words.length ? words.map(w => ({ ...w })) : null });
  }
  lines.sort((a, b) => a.t - b.t);
  let wordTimed = false;
  lines.forEach((L, i) => {
    L.end = i + 1 < lines.length ? lines[i + 1].t : L.t + 6;
    if (!L.text) { L.words = []; L.sungEnd = L.t; return; }
    if (L.words) { L.precise = wordTimed = true; L.sungEnd = Math.min(L.end, L.words[L.words.length - 1].t + 0.7); return; }
    const parts = L.text.split(' ');
    const sung = Math.min(L.end - L.t, Math.max(1.2, L.text.length * 0.075));
    const total = parts.reduce((s, w) => s + w.length + 1, 0);
    let acc = 0;
    L.words = parts.map(w => { const o = { t: L.t + sung * acc / total, text: w }; acc += w.length + 1; return o; });
    L.sungEnd = L.t + sung;
  });
  return { lines, synced: true, wordTimed };
}

/** Index of the line being sung (or last sung) at time t; -1 before the first line. */
export function lineAt(lines, t) {
  let lo = 0, hi = lines.length - 1, ans = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (lines[m].t <= t) { ans = m; lo = m + 1; } else hi = m - 1; }
  return ans;
}

/** 0..1 fill for each word of a line at time t. */
export function wordFill(line, t) {
  const w = line.words || [];
  return w.map((word, i) => {
    const next = i + 1 < w.length ? w[i + 1].t : line.sungEnd;
    const dur = Math.max(0.12, next - word.t);
    return Math.max(0, Math.min(1, (t - word.t) / dur));
  });
}

export async function albumArt(artist, track) {
  try {
    const r = await fetch(`https://itunes.apple.com/search?entity=song&limit=1&term=${encodeURIComponent(`${artist} ${track}`)}`);
    const j = await r.json();
    const u = j.results && j.results[0] && j.results[0].artworkUrl100;
    return u ? u.replace('100x100bb', '600x600bb') : '';
  } catch { return ''; }
}

export function ytId(url) {
  const m = String(url).match(/(?:youtu\.be\/|[?&]v=|shorts\/|embed\/|live\/)([\w-]{11})/);
  return m ? m[1] : null;
}

export async function ytInfo(id) {
  const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent('https://www.youtube.com/watch?v=' + id)}`);
  if (!r.ok) throw new Error('That video could not be found, or it does not allow embedding.');
  const j = await r.json();
  return { title: j.title, author: j.author_name, thumb: `https://i.ytimg.com/vi/${id}/hqdefault.jpg` };
}

/* ---------- playback sources: all share time(), playing, duration, play(), pause(), seek(t) ---------- */

/** No audio here: the song plays somewhere else and this just keeps time. */
export class ClockSource {
  constructor(duration = 0) { this.base = 0; this.start = null; this.duration = duration; this.kind = 'clock'; }
  time() { const t = this.start == null ? this.base : this.base + (performance.now() - this.start) / 1000; return this.duration ? Math.min(t, this.duration) : t; }
  get playing() { return this.start != null; }
  play() { if (this.start == null) this.start = performance.now(); }
  pause() { this.base = this.time(); this.start = null; }
  seek(t) { this.base = Math.max(0, t); if (this.start != null) this.start = performance.now(); }
  destroy() {}
}

/** A file picked from the device. */
export class FileSource {
  constructor(file) { this.kind = 'file'; this.url = URL.createObjectURL(file); this.el = new Audio(this.url); this.el.preload = 'auto'; }
  time() { return this.el.currentTime; }
  get playing() { return !this.el.paused; }
  get duration() { return this.el.duration || 0; }
  play() { return this.el.play(); }
  pause() { this.el.pause(); }
  seek(t) { this.el.currentTime = Math.max(0, t); }
  destroy() { this.el.pause(); URL.revokeObjectURL(this.url); }
}

let ytApi;
function loadYT() {
  return ytApi || (ytApi = new Promise(res => {
    if (window.YT && window.YT.Player) return res();
    window.onYouTubeIframeAPIReady = res;
    const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; document.head.appendChild(s);
  }));
}

/** A YouTube video embedded on the page. Time is smoothed between the player's updates. */
export class YouTubeSource {
  static async create(host, id) {
    await loadYT();
    const s = new YouTubeSource();
    await new Promise(res => {
      s.p = new YT.Player(host, { videoId: id, width: '100%', height: '100%', playerVars: { playsinline: 1, rel: 0, autoplay: 1 }, events: { onReady: res, onStateChange: e => s.onState && s.onState(e.data), onError: e => { s.error = e.data; s.onError && s.onError(e.data); } } });
    });
    return s;
  }
  constructor() { this.kind = 'youtube'; this.lv = 0; this.lt = 0; }
  time() {
    const v = (this.p.getCurrentTime && this.p.getCurrentTime()) || 0, now = performance.now();
    if (v !== this.lv) { this.lv = v; this.lt = now; }
    return this.playing ? this.lv + Math.min(0.5, (now - this.lt) / 1000) : v;
  }
  get playing() { return this.p.getPlayerState && this.p.getPlayerState() === 1; }
  get duration() { return (this.p.getDuration && this.p.getDuration()) || 0; }
  play() { this.p.playVideo(); }
  pause() { this.p.pauseVideo(); }
  seek(t) { this.p.seekTo(Math.max(0, t), true); }
  destroy() { try { this.p.destroy(); } catch {} }
}

export const fmt = s => { s = Math.max(0, s || 0); return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`; };
