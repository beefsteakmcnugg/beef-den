import {PRINTERS, printerId, findPrinter, family, mixCheck} from './data/printers.js';
import {JAY_SPOOLS, INTERESTS, HOLIDAYS} from './data/starter.js';

// ---------- setup ----------
const LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
// Address of the deployed search helper (proxy/worker.js on Cloudflare)
const DEPLOYED_API = 'https://model-finder.beefsteak.workers.dev';
const API = () => (localStorage.getItem('mf_api') || (LOCAL ? 'http://localhost:8787' : DEPLOYED_API)).replace(/\/$/, '');
const KEY = 'modelfinder.v1';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, m => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[m]));
const uid = () => Math.random().toString(36).slice(2, 10);
const icon = {
  match: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/><path d="M12 3v6M12 15v6M3 12h6M15 12h6"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>',
  swipe: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="6" y="3" width="12" height="16" rx="2"/><path d="M3 7v12M21 7v12"/></svg>',
  daily: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
  saved: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>',
  x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 6l12 12M18 6 6 18"/></svg>',
};
const PROFILE_ICONS = ['🧑', '🎄', '🎃', '🐰', '❤️', '🎁', '🛠️', '🧒', '🖨️'];

// ---------- state ----------
function starterProfile() {
  const spools = JAY_SPOOLS.map(s => ({id: uid(), ...s}));
  const pick = n => (spools.find(s => s.name === n) || {}).id || null;
  return {id: uid(), name: 'Jay', icon: '🧑', printer: 'Anycubic Kobra X', spools,
    loaded: [pick('Purple'), pick('Gold'), pick('Neon green, high-speed'), null],
    interests: ['toys', 'useful', 'decor', 'cosplay'], words: ''};
}
function load() {
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.profiles && s.profiles.length) return s; } catch {}
  const p = starterProfile();
  return {profiles: [p], active: p.id, saved: {}, skipped: [], filters: {paid: false, sell: false, maxColors: 0, maxHours: 0}, tab: 'match'};
}
const S = load();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('Storage is full. Remove some printed photos.'); } };
const prof = () => S.profiles.find(p => p.id === S.active) || S.profiles[0];
const printer = () => findPrinter(prof().printer);
const spoolById = id => prof().spools.find(s => s.id === id);
function fitSlots(p = prof()) {
  const n = findPrinter(p.printer).slots;
  p.loaded = (p.loaded || []).slice(0, n);
  while (p.loaded.length < n) p.loaded.push(null);
  p.loaded = p.loaded.map(id => (id && p.spools.some(s => s.id === id)) ? id : null);
}
S.profiles.forEach(p => fitSlots(p));
// 2026-12-17: Jay's spools are PLA unless he said otherwise; fill in blanks saved before that
if (!S.mig1) {
  const starter = new Map(JAY_SPOOLS.map(s => [s.name, s.material]));
  S.profiles.forEach(p => p.spools.forEach(s => { if (!s.material && starter.has(s.name)) s.material = starter.get(s.name); }));
  S.mig1 = true; save();
}

// ---------- color math ----------
function lab(hex) {
  const h = String(hex || '#808080').replace('#', '');
  let [r, g, b] = [0, 2, 4].map(i => parseInt(h.substr(i, 2), 16) / 255);
  [r, g, b] = [r, g, b].map(v => v > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92);
  let x = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047, y = r * 0.2126 + g * 0.7152 + b * 0.0722, z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883;
  [x, y, z] = [x, y, z].map(v => v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
const dE = (a, b) => { const p = lab(a), q = lab(b); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };
const quality = d => d < 15 ? 'good' : d < 32 ? 'close' : 'miss';
const QWORD = {good: 'match', close: 'close match', miss: "you don't have this color"};

// Match each model color to a different spool from the pool (closest first).
function planFor(colors, pool) {
  const pairs = [];
  colors.forEach((c, i) => pool.forEach(s => pairs.push({i, s, d: dE(c.hex, s.hex)})));
  pairs.sort((a, b) => a.d - b.d);
  const rows = colors.map(c => ({model: c, spool: null, d: 99}));
  const used = new Set();
  for (const p of pairs) if (!rows[p.i].spool && !used.has(p.s.id)) { rows[p.i].spool = p.s; rows[p.i].d = p.d; used.add(p.s.id); }
  rows.forEach(r => r.q = r.spool ? quality(r.d) : 'miss');
  const score = rows.reduce((t, r) => t + Math.min(r.d, 60), 0) / Math.max(1, rows.length);
  return {rows, score, missing: rows.filter(r => r.q === 'miss')};
}
// Best print profile of a model for this pool and printer.
// Judges the model as designed: its most colorful profile that fits the printer, not a
// one-color fallback (a black-and-white helmet must need black and white).
function mergeColors(colors) {
  const out = [];
  for (const c of colors) {
    const same = out.find(o => dE(o.hex, c.hex) < 8);
    if (same) same.grams += c.grams || 0; else out.push({...c, grams: c.grams || 0});
  }
  return out;
}
function bestPlan(detail, pool, slots) {
  const profs = (detail.profiles || []).map(p => ({...p, colors: mergeColors(p.colors || [])})).filter(p => p.colors.length);
  if (!profs.length) return null;
  const fitting = profs.filter(p => p.colors.length <= slots);
  const target = fitting.length ? Math.max(...fitting.map(p => p.colors.length)) : Math.min(...profs.map(p => p.colors.length));
  let best = null;
  for (const pr of profs.filter(p => p.colors.length === target)) {
    const plan = planFor(pr.colors, pool);
    plan.profile = pr;
    plan.fits = pr.colors.length <= slots;
    const mix = mixCheck(printer(), plan.rows.map(r => r.spool && r.spool.material).filter(Boolean));
    plan.mixBad = !!(mix && mix.level === 'warn');
    plan.ok = plan.fits && !plan.missing.length && !plan.mixBad;
    // more matched colors ranks higher, so multicolor matches come first
    plan.rank = plan.score - 6 * (pr.colors.length - plan.missing.length) + (plan.fits ? 0 : 100) + plan.missing.length * 25 + (plan.mixBad ? 60 : 0);
    if (!best || plan.rank < best.rank) best = plan;
  }
  return best;
}

// ---------- network ----------
const detailCache = new Map();
async function api(path) {
  const base = API();
  if (!base) throw new Error('NOAPI');
  const r = await fetch(base + path);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Search failed (' + r.status + ')');
  return j;
}
async function search(q, page = 0) {
  const j = await api(`/search?q=${encodeURIComponent(q)}&page=${page}`);
  return j.items || [];
}
// Site color data when there is some (MakerWorld), otherwise colors read from the photo.
async function detail(item) {
  const k = item.src + ':' + item.id;
  if (!detailCache.has(k)) detailCache.set(k, (async () => {
    let d = {profiles: []};
    if (item.src === 'makerworld') d = await api(`/detail?src=makerworld&id=${item.id}`).catch(() => d);
    if (!d.profiles || !d.profiles.length) {
      const colors = await photoColors(item.img).catch(() => []);
      if (colors.length) d = {...d, profiles: [{title: 'Colors from photo', grams: 0, minutes: 0, fromPhoto: true, colors}]};
    }
    return d;
  })());
  return detailCache.get(k);
}
// Main colors in a model photo: skip the background (the color along the edges), group similar pixels.
async function photoColors(url) {
  if (!url || !API()) return [];
  const r = await fetch(API() + '/img?u=' + encodeURIComponent(url));
  if (!r.ok) return [];
  const bmp = await createImageBitmap(await r.blob());
  const N = 64, c = document.createElement('canvas'); c.width = c.height = N;
  const x = c.getContext('2d', {willReadFrequently: true}); x.drawImage(bmp, 0, 0, N, N);
  const px = x.getImageData(0, 0, N, N).data;
  const hex = i => '#' + [px[i], px[i + 1], px[i + 2]].map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase();
  const border = new Map();
  for (let p = 0; p < N; p++) for (const [cx, cy] of [[p, 0], [p, N - 1], [0, p], [N - 1, p]]) {
    const i = (cy * N + cx) * 4, k = (px[i] >> 5) + ',' + (px[i + 1] >> 5) + ',' + (px[i + 2] >> 5);
    const e = border.get(k) || {n: 0, h: hex(i)}; e.n++; border.set(k, e);
  }
  const bg = [...border.values()].sort((a, b) => b.n - a.n).filter((e, i) => i === 0 || e.n > N * 0.6).map(e => e.h);
  const buckets = new Map(); let total = 0;
  for (let y = 4; y < N - 4; y++) for (let xx = 4; xx < N - 4; xx++) {
    const i = (y * N + xx) * 4;
    if (px[i + 3] < 200) continue;
    const h = hex(i);
    if (bg.some(b => dE(b, h) < 14)) continue;
    const k = (px[i] >> 4) + ',' + (px[i + 1] >> 4) + ',' + (px[i + 2] >> 4);
    const e = buckets.get(k) || {n: 0, r: 0, g: 0, b: 0}; e.n++; e.r += px[i]; e.g += px[i + 1]; e.b += px[i + 2]; buckets.set(k, e); total++;
  }
  if (total < 60) return [];
  const toHex = e => '#' + [e.r, e.g, e.b].map(v => Math.round(v / e.n).toString(16).padStart(2, '0')).join('').toUpperCase();
  const groups = [];
  for (const e of [...buckets.values()].sort((a, b) => b.n - a.n)) {
    // photo shading makes one filament look like several shades, so group generously
    const h = toHex(e), g = groups.find(g => dE(g.hex, h) < 28);
    if (g) { g.n += e.n; } else groups.push({hex: h, n: e.n});
  }
  return groups.filter(g => g.n / total >= 0.07).slice(0, 4).map(g => ({hex: g.hex, type: '', grams: 0, share: g.n / total}));
}
async function pool(list, n, fn) {
  const out = []; let i = 0;
  await Promise.all(Array.from({length: n}, async () => { while (i < list.length) { const k = i++; out[k] = await fn(list[k]); } }));
  return out;
}
const OTHER_SITES = q => [
  ['Thingiverse', `https://www.thingiverse.com/search?q=${encodeURIComponent(q)}&type=things`],
  ['Cults3D', `https://cults3d.com/en/search?q=${encodeURIComponent(q)}`],
  ['Yeggi', `https://www.yeggi.com/q/${encodeURIComponent(q).replace(/%20/g, '+')}/`],
  ['Anycubic Makeronline', `https://www.makeronline.com/en/search?keyword=${encodeURIComponent(q)}`],
  ['Thangs', `https://thangs.com/search/${encodeURIComponent(q)}`],
];

// ---------- filters ----------
const keyOf = it => it.src + ':' + it.id;
const SITE = {makerworld: 'MakerWorld', printables: 'Printables'};
const sellable = lic => !!lic && !/NC|STANDARD|SDFL|PERSONAL/i.test(lic);
function passes(it, plan) {
  const f = S.filters;
  if (!f.paid && !it.free) return false;
  if (f.sell && !sellable(it.license)) return false;
  if (plan && plan.profile) {
    if (f.maxColors && plan.profile.colors.length > f.maxColors) return false;
    if (f.maxHours && plan.profile.minutes > f.maxHours * 60) return false;
  }
  return true;
}
function filterBar() {
  const f = S.filters;
  return `<div class="row" style="margin:6px 0 12px">
    <button class="chip ${f.paid ? '' : 'on'}" data-f="paid">${f.paid ? 'Free and paid' : 'Free only'}</button>
    <button class="chip ${f.maxColors ? 'on' : ''}" data-f="maxColors">${f.maxColors ? '≤ ' + f.maxColors + ' colors' : 'Any colors'}</button>
    <button class="chip ${f.maxHours ? 'on' : ''}" data-f="maxHours">${f.maxHours ? '≤ ' + f.maxHours + ' h' : 'Any time'}</button>
    <button class="chip ${f.sell ? 'on' : ''}" data-f="sell">${f.sell ? 'Can sell prints' : 'Any license'}</button>
  </div>`;
}
const CYCLE = {maxColors: [0, 1, 2, 3, 4], maxHours: [0, 2, 4, 8, 12]};
function bindFilters(root, rerun) {
  root.querySelectorAll('[data-f]').forEach(b => b.onclick = () => {
    const k = b.dataset.f;
    if (k === 'paid' || k === 'sell') S.filters[k] = !S.filters[k];
    else { const c = CYCLE[k]; S.filters[k] = c[(c.indexOf(S.filters[k]) + 1) % c.length]; }
    save(); rerun();
  });
}

// ---------- shared bits ----------
const fmtTime = m => !m ? '' : m < 60 ? m + ' min' : (m / 60).toFixed(m < 600 ? 1 : 0).replace(/\.0$/, '') + ' h';
const swatch = (s, cls = 'dot') => `<span class="${cls}${s && s.clear ? ' clear' : ''}" style="background:${esc(s ? s.hex : 'transparent')}"></span>`;
const priceTag = it => it.free ? '<span class="tag free">Free</span>' : `<span class="tag paid">${it.points ? 'Points' : it.club ? 'Club' : it.price ? '$' + esc(it.price) : 'Paid'}</span>`;
function wasteGrams(pr) {
  // Rough: each extra color adds purge waste; about 40% of the model's weight per extra color, at least 5 g.
  const n = pr.colors.length;
  return n < 2 || !pr.grams ? 0 : Math.max(5, Math.round(pr.grams * 0.4 * (n - 1)));
}
function planHtml(plan, {loadedMode}) {
  if (!plan) return '<div class="note plain">No color info for this model. Pick your own colors in the slicer.</div>';
  const pr = plan.profile, p = printer(), out = [];
  out.push(`<div class="sub">${pr.fromPhoto ? 'Colors read from the photo, so check them in the slicer' : `${pr.colors.length} color${pr.colors.length > 1 ? 's' : ''}${pr.minutes ? ' · ' + fmtTime(pr.minutes) : ''}${pr.grams ? ' · ' + pr.grams + ' g' : ''}`}</div>`);
  out.push('<ul class="plan">' + plan.rows.map((r, i) => {
    const slot = r.spool ? prof().loaded.indexOf(r.spool.id) : -1;
    const miss = r.q === 'miss';
    const who = !r.spool ? '<span>No spool</span>'
      : miss ? `<span class="sub">closest: ${esc(r.spool.name)}</span>`
      : swatch(r.spool) + `<span>${slot >= 0 ? 'Slot ' + (slot + 1) + ': ' : 'Load '}${esc(r.spool.name)}</span>`;
    const word = miss ? (loadedMode ? 'not loaded' : "you don't have it") : QWORD[r.q];
    return `<li>${swatch({hex: r.model.hex})}<span class="arrow">→</span>${who}<span class="q-${r.q}" style="margin-left:auto;font-size:12px;white-space:nowrap">${word}</span></li>`;
  }).join('') + '</ul>');
  if (!plan.fits) out.push(`<div class="note warn">Needs ${pr.colors.length} colors; the ${esc(p.name)} loads ${p.slots}.</div>`);
  const mats = plan.rows.map(r => r.spool && r.spool.material).filter(Boolean);
  const mix = mixCheck(p, mats);
  if (mix) out.push(`<div class="note ${mix.level === 'warn' ? 'warn' : 'info'}">${esc(mix.text)}</div>`);
  const short = plan.rows.filter(r => r.spool && r.spool.left != null && r.model.grams > r.spool.left);
  if (short.length) out.push(`<div class="note warn">Not enough left: ${short.map(r => esc(r.spool.name) + ' (needs ' + r.model.grams + ' g, about ' + r.spool.left + ' g left)').join(', ')}.</div>`);
  const w = wasteGrams(pr);
  if (w) out.push(`<div class="sub" style="margin-top:6px">Color changes waste about ${w} g extra (rough estimate).</div>`);
  return out.join('');
}
function card(it, plan, opts = {}) {
  const saved = !!S.saved[keyOf(it)];
  return `<article class="card" data-key="${esc(keyOf(it))}">
    <img class="img" src="${esc(it.img)}" alt="${esc(it.title)}" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.visibility='hidden'">
    <div class="body">
      <div class="row" style="justify-content:space-between;flex-wrap:nowrap;gap:10px"><h3>${esc(it.title)}</h3>${priceTag(it)}</div>
      <div class="sub">${SITE[it.src] || esc(it.src)}${it.by ? ' · ' + esc(it.by) : ''}${it.license ? ' · ' + esc(it.license) : ''}</div>
      ${opts.noPlan ? '' : planHtml(plan, opts)}
      <div class="links">
        <a href="${esc(it.url)}" target="_blank" rel="noopener">Open on ${SITE[it.src] || 'site'} ↗</a>
        <button data-act="save">${saved ? 'Saved ✓' : 'Save'}</button>
        ${plan && opts.canLoad ? '<button data-act="load">Load these colors</button>' : ''}
        <button data-act="more">Details</button>
      </div>
    </div></article>`;
}
function bindCards(root, getItem) {
  root.querySelectorAll('.card[data-key]').forEach(c => {
    const k = c.dataset.key, g = getItem(k);
    if (!g) return;
    c.querySelectorAll('[data-act]').forEach(b => b.onclick = () => {
      const a = b.dataset.act;
      if (a === 'save') { toggleSave(g.it, g.plan); b.textContent = S.saved[k] ? 'Saved ✓' : 'Save'; }
      if (a === 'load') { loadPlan(g.plan); }
      if (a === 'more') openDetail(g.it);
    });
  });
}
function planSummary(plan) {
  return plan ? {colors: plan.rows.map(r => ({hex: r.model.hex, grams: r.model.grams, spool: r.spool ? r.spool.name : null, spoolHex: r.spool ? r.spool.hex : null})), minutes: plan.profile.minutes, grams: plan.profile.grams} : null;
}
function toggleSave(it, plan) {
  const k = keyOf(it);
  if (S.saved[k]) delete S.saved[k];
  else S.saved[k] = {it, plan: planSummary(plan), at: Date.now(), profile: prof().name};
  save();
}
function loadPlan(plan) {
  const p = prof(), slots = printer().slots;
  const ids = plan.rows.map(r => r.spool && r.spool.id).filter(Boolean).slice(0, slots);
  p.loaded = ids.concat(Array(slots).fill(null)).slice(0, slots);
  save(); toast('Loaded: ' + ids.map(id => spoolById(id).name).join(', ')); render();
}
function toast(msg) {
  let t = $('#toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.setAttribute('role', 'status'); t.style.cssText = 'position:fixed;left:50%;bottom:86px;transform:translateX(-50%);background:#2e2939;border:1px solid var(--line);padding:9px 14px;border-radius:10px;z-index:30;font-size:14px;max-width:90vw'; document.body.appendChild(t); }
  t.textContent = msg; t.hidden = false; clearTimeout(t._h); t._h = setTimeout(() => t.hidden = true, 2600);
}
function noApiNote(q) {
  return `<div class="note info">Live search isn't connected on this copy yet. Search the sites directly:</div>
    <div class="links">${OTHER_SITES(q || 'articulated dragon').concat([['Printables', `https://www.printables.com/search/models?q=${encodeURIComponent(q || '')}`], ['MakerWorld', `https://makerworld.com/en/search/models?keyword=${encodeURIComponent(q || '')}`]]).map(([n, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${n} ↗</a>`).join('')}</div>`;
}
const errHtml = (e, q) => e.message === 'NOAPI' ? noApiNote(q) : `<div class="note warn">${esc(e.message)}</div>`;

// Words to search for this profile (interests + holiday + its own words)
function profileWords() {
  const p = prof(), words = [];
  INTERESTS.filter(i => p.interests.includes(i.id)).forEach(i => words.push(...i.words));
  (p.words || '').split(',').map(s => s.trim()).filter(Boolean).forEach(w => words.push(w, w, w));
  return words.length ? words : INTERESTS[0].words;
}
const holiday = (d = new Date()) => HOLIDAYS.find(h => h.months.includes(d.getMonth()));
function seeded(seed) { let s = seed; return () => (s = (s * 9301 + 49297) % 233280) / 233280; }
function pickWords(n, rnd = Math.random) {
  const all = profileWords(), out = new Set();
  while (out.size < Math.min(n, new Set(all).size)) out.add(all[Math.floor(rnd() * all.length)]);
  return [...out];
}

// Search several words, fetch color details, and rank against a spool pool.
// queries: [{w, page}]. seen: keys already shown (skipped on "Show more").
async function findMatches({queries, poolSpools, status, limit = 24, seen = new Set()}) {
  const lists = await Promise.all(queries.map(q => search(q.w, q.page).catch(e => { if (e.message === 'NOAPI') throw e; return []; })));
  const items = [], here = new Set();
  for (let k = 0; lists.some(l => k < l.length); k++) for (const l of lists) {
    const it = l[k]; if (!it) continue;
    const key = keyOf(it);
    if (!here.has(key) && !seen.has(key)) { here.add(key); items.push(it); }
  }
  const pick = items.filter(it => passes(it) && !S.skipped.includes(keyOf(it))).slice(0, limit);
  status && status(`Checking colors on ${pick.length} models…`);
  const slots = printer().slots;
  const all = await pool(pick, 6, async it => ({it, plan: bestPlan(await detail(it), poolSpools, slots)}));
  all.forEach(r => seen.add(keyOf(r.it)));
  const withPlan = all.filter(r => r.plan && passes(r.it, r.plan)).sort((a, b) => a.plan.rank - b.plan.rank);
  return {ok: withPlan.filter(r => r.plan.ok), near: withPlan.filter(r => !r.plan.ok), none: all.filter(r => !r.plan), checked: all.length};
}
// A results list: full matches, then close ones and no-color ones folded away, then Show more.
function resultsHtml(m, opts) {
  const near = m.near.slice().sort((a, b) => a.plan.rank - b.plan.rank);
  return `${m.ok.length ? m.ok.map(r => card(r.it, r.plan, opts)).join('') : `<div class="note plain">None of the ${m.checked} models checked so far ${opts.loadedMode ? 'use only your loaded colors' : 'match your spools'}. Tap Show more to check more.</div>`}
    ${near.length ? `<details style="margin:8px 0"><summary class="sub" style="cursor:pointer;padding:6px 0">Close, but need a color you ${opts.loadedMode ? "haven't loaded" : "don't have"} (${near.length})</summary>${near.map(r => card(r.it, r.plan, opts)).join('')}</details>` : ''}
    ${m.none.length ? `<details style="margin:8px 0"><summary class="sub" style="cursor:pointer;padding:6px 0">No color info (${m.none.length})</summary><div class="grid2" style="margin-top:8px">${m.none.map(r => mini(r.it)).join('')}</div></details>` : ''}
    <div class="row" style="margin:14px 0"><button class="pri" data-more style="flex:1">Show more</button></div>
    <p class="sub">Checked ${m.checked} models · searched ${[...new Set(m.queries.map(q => q.w))].map(esc).join(', ')}</p>`;
}
function bindResults(root, m, onMore) {
  const all = new Map([...m.ok, ...m.near, ...m.none].map(r => [keyOf(r.it), r]));
  bindCards(root, k => all.get(k));
  bindMinis(root, k => all.get(k) && all.get(k).it);
  const b = root.querySelector('[data-more]');
  if (b) b.onclick = () => { b.disabled = true; b.innerHTML = '<span class="spin"></span> Finding more…'; onMore(); };
}
// Next batch: next page of the same words plus one new word.
function moreQueries(m) {
  const used = new Set(m.queries.map(q => q.w));
  const next = m.queries.filter(q => q.last).map(q => ({w: q.w, page: q.page + 1, last: true}));
  const fresh = pickWords(6).find(w => !used.has(w));
  if (fresh) next.push({w: fresh, page: 0, last: true});
  m.queries.forEach(q => q.last = false);
  return next;
}
async function runBatch(m, queries, out, opts, rerender) {
  try {
    const r = await findMatches({queries, poolSpools: m.pool(), seen: m.seen, status: t => { const s = out.querySelector('[data-more]'); if (s) s.innerHTML = `<span class="spin"></span> ${esc(t)}`; else out.innerHTML = `<p class="sub"><span class="spin"></span> ${esc(t)}</p>`; }});
    m.queries.push(...queries);
    m.ok.push(...r.ok); m.near.push(...r.near); m.none.push(...r.none); m.checked += r.checked;
    rerender();
  } catch (e) { out.innerHTML = errHtml(e, queries[0] && queries[0].w); }
}

// ---------- views ----------
const TABS = [['match', 'Match'], ['search', 'Search'], ['swipe', 'Swipe'], ['daily', 'Daily'], ['saved', 'Saved']];
function render() {
  const p = prof(), pr = printer();
  $('#printerBtn').innerHTML = '🖨 ' + esc(pr.name) + ' ▾';
  $('#profileBtn').innerHTML = esc(p.icon) + ' ' + esc(p.name);
  $('#tabs').innerHTML = TABS.map(([id, label]) => `<button data-tab="${id}" ${S.tab === id ? 'aria-current="page"' : ''}>${icon[id]}${label}</button>`).join('');
  $('#tabs').querySelectorAll('button').forEach(b => b.onclick = () => { S.tab = b.dataset.tab; save(); render(); scrollTo(0, 0); });
  ({match: viewMatch, search: viewSearch, swipe: viewSwipe, daily: viewDaily, saved: viewSaved})[S.tab]();
}

let lastMatch = null;
function viewMatch() {
  const p = prof(), pr = printer(), v = $('#view');
  const loadedSpools = p.loaded.map(spoolById).filter(Boolean);
  const mix = mixCheck(pr, loadedSpools.map(s => s.material));
  const unknown = loadedSpools.filter(s => !s.material);
  v.innerHTML = `
    <div class="row" style="justify-content:space-between"><h2 style="margin:0">Loaded in your ${esc(pr.name)}</h2><span class="sub">${pr.slots} slot${pr.slots > 1 ? 's' : ''}</span></div>
    <div class="slots" style="--n:${Math.min(pr.slots, 5)};margin-top:10px">${p.loaded.map((id, i) => { const s = spoolById(id); return `<button class="slot" data-slot="${i}" aria-label="Slot ${i + 1}: ${s ? esc(s.name) : 'empty'}">${s ? swatch(s, 'sw') : '<span class="sw empty"></span>'}<b>${s ? esc(s.name) : 'Empty'}</b>Slot ${i + 1}</button>`; }).join('')}</div>
    ${mix ? `<div class="note ${mix.level === 'warn' ? 'warn' : 'info'}">${esc(mix.text)}</div>` : ''}
    ${unknown.length ? `<div class="note plain">Material not set for ${unknown.map(s => esc(s.name)).join(', ')}. <a href="#" id="fixMat">Set it</a> so mixed-material warnings work.</div>` : ''}
    ${modeSwitch('matchMode')}
    <div class="row" style="margin:10px 0 4px"><button class="pri" id="go" style="flex:1">${S.matchMode === 'all' ? 'Find prints from all my spools' : 'Find prints with what\'s loaded'}</button></div>
    <div class="row" style="margin-top:6px"><button class="ghost sub" id="spoolsBtn">Your spools (${p.spools.length}) ›</button></div>
    ${filterBar()}
    <div id="results"></div>`;
  v.querySelectorAll('[data-slot]').forEach(b => b.onclick = () => openSlot(+b.dataset.slot));
  $('#spoolsBtn').onclick = openSpools;
  const fm = $('#fixMat'); if (fm) fm.onclick = e => { e.preventDefault(); openSpools(); };
  bindModeSwitch(v, 'matchMode', () => { lastMatch = null; viewMatch(); });
  $('#go').onclick = () => runMatch();
  bindFilters(v, () => { viewMatch(); if (lastMatch) runMatch(); });
  if (lastMatch && lastMatch.profile === p.id && lastMatch.mode === S.matchMode) showMatch();
}
// "Loaded colors" vs "All my spools" switch, shared by Match and Search
const MODES = {matchMode: [['loaded', 'Loaded colors'], ['all', 'All my spools']], searchMode: [['any', 'Any colors'], ['loaded', 'Loaded colors'], ['all', 'All my spools']]};
const modeSwitch = key => `<div class="row" role="group" aria-label="Match colors to" style="margin-top:12px"><span class="sub">Match to</span>${MODES[key].map(([v, l]) => `<button class="chip ${S[key] === v ? 'on' : ''}" data-mode="${v}" aria-pressed="${S[key] === v}">${l}</button>`).join('')}</div>`;
function bindModeSwitch(root, key, after) { root.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => { S[key] = b.dataset.mode; save(); after(); }); }
const poolFor = mode => mode === 'loaded' ? prof().loaded.map(spoolById).filter(Boolean) : prof().spools;
if (!S.matchMode) S.matchMode = 'loaded';
if (!S.searchMode) S.searchMode = 'loaded';

function runMatch() {
  const p = prof(), out = $('#results'), mode = S.matchMode;
  if (!poolFor(mode).length) { out.innerHTML = '<div class="note info">Load at least one spool first: tap a slot.</div>'; return; }
  const h = holiday();
  const words = pickWords(3).concat(h ? [h.words[0]] : []);
  lastMatch = {mode, profile: p.id, queries: [], seen: new Set(), ok: [], near: [], none: [], checked: 0, pool: () => poolFor(mode)};
  out.innerHTML = `<p class="sub"><span class="spin"></span> Searching for ${words.map(esc).join(', ')}…</p>`;
  runBatch(lastMatch, words.map(w => ({w, page: 0, last: true})), out, {}, showMatch);
}
function showMatch() {
  const out = $('#results'), m = lastMatch; if (!out || !m) return;
  const opts = {loadedMode: m.mode === 'loaded', canLoad: m.mode === 'all'};
  out.innerHTML = `<h2>${m.mode === 'loaded' ? 'Uses only what\'s loaded' : 'You can print these with your spools'} (${m.ok.length})</h2>
    <p class="sub"><a href="#" id="again">Start over with new ideas</a></p>
    ${resultsHtml(m, opts)}
    <h2>Search other sites</h2><div class="links">${OTHER_SITES(m.queries[0] ? m.queries[0].w : 'flexi').map(([n, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${n} ↗</a>`).join('')}</div>`;
  $('#again').onclick = e => { e.preventDefault(); runMatch(); };
  bindResults(out, m, () => runBatch(m, moreQueries(m), out, opts, showMatch));
}
const mini = it => `<button class="mini" data-mini="${esc(keyOf(it))}"><img src="${esc(it.img)}" alt="" loading="lazy" referrerpolicy="no-referrer"><span>${esc(it.title)}</span></button>`;
function bindMinis(root, get) { root.querySelectorAll('[data-mini]').forEach(b => b.onclick = () => { const it = get(b.dataset.mini); it && openDetail(it); }); }

// Search: with "Any colors" a photo grid; with Loaded or All, only models your colors can print.
let lastSearch = null;
function viewSearch() {
  const v = $('#view');
  v.innerHTML = `<form id="sf" class="row" style="flex-wrap:nowrap"><input id="q" type="search" placeholder="articulated dragon" value="${esc(lastSearch ? lastSearch.q : '')}" style="flex:1" aria-label="Search models"><button class="pri">Search</button></form>
    ${modeSwitch('searchMode')}${filterBar()}<div id="sr"></div>`;
  $('#sf').onsubmit = e => { e.preventDefault(); const q = $('#q').value.trim(); if (!q) { $('#sr').innerHTML = '<p class="sub" style="color:var(--bad)">Type what you want to print.</p>'; return; } runSearch(q); };
  bindModeSwitch(v, 'searchMode', () => { const q = lastSearch && lastSearch.q; viewSearch(); if (q) runSearch(q); });
  bindFilters(v, () => { const q = lastSearch && lastSearch.q; viewSearch(); if (q) runSearch(q); });
  if (lastSearch) showSearch();
}
async function runSearch(q) {
  const out = $('#sr'), mode = S.searchMode;
  out.innerHTML = '<p class="sub"><span class="spin"></span> Searching…</p>';
  if (mode === 'any') {
    try { lastSearch = {q, mode, page: 0, items: await search(q)}; showSearch(); }
    catch (e) { out.innerHTML = errHtml(e, q); }
    return;
  }
  if (!poolFor(mode).length) { out.innerHTML = '<div class="note info">Load at least one spool first, or switch to All my spools.</div>'; return; }
  lastSearch = {q, mode, queries: [], seen: new Set(), ok: [], near: [], none: [], checked: 0, pool: () => poolFor(mode)};
  runBatch(lastSearch, [{w: q, page: 0, last: true}, {w: q, page: 1, last: false}], out, {}, showSearch);
}
function showSearch() {
  const out = $('#sr'), m = lastSearch; if (!out || !m) return;
  const others = `<h2>Same search on other sites</h2><div class="links">${OTHER_SITES(m.q).map(([n, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${n} ↗</a>`).join('')}</div>`;
  if (m.mode === 'any') {
    const items = m.items.filter(it => passes(it));
    out.innerHTML = `${items.length ? `<div class="grid2">${items.map(mini).join('')}</div>` : '<div class="empty">No models match these filters.</div>'}
      <div class="row" style="margin:14px 0"><button class="pri" id="more" style="flex:1">Show more</button></div>${others}`;
    bindMinis(out, k => m.items.find(it => keyOf(it) === k));
    $('#more').onclick = async e => {
      e.target.disabled = true; e.target.innerHTML = '<span class="spin"></span> Finding more…';
      try { const have = new Set(m.items.map(keyOf)); m.page++; (await search(m.q, m.page)).forEach(it => have.has(keyOf(it)) || m.items.push(it)); }
      catch (err) { toast(err.message === 'NOAPI' ? 'Live search isn\'t connected' : err.message); }
      showSearch();
    };
    return;
  }
  const opts = {loadedMode: m.mode === 'loaded', canLoad: m.mode === 'all'};
  out.innerHTML = `<h2>${m.mode === 'loaded' ? 'Uses only what\'s loaded' : 'You can print these with your spools'} (${m.ok.length})</h2>${resultsHtml(m, opts)}${others}`;
  bindResults(out, m, () => {
    const last = Math.max(...m.queries.map(q => q.page));
    m.queries.forEach(q => q.last = false);
    runBatch(m, [{w: m.q, page: last + 1, last: true}, {w: m.q, page: last + 2, last: false}], out, opts, showSearch);
  });
}

let deck = [], deckBusy = false;
async function fillDeck() {
  if (deckBusy) return; deckBusy = true;
  try {
    const words = pickWords(2);
    const lists = await Promise.all(words.map(w => search(w, Math.floor(Math.random() * 3))));
    const have = new Set(deck.map(keyOf));
    lists.flat().sort(() => Math.random() - 0.5).forEach(it => { const k = keyOf(it); if (!have.has(k) && !S.saved[k] && !S.skipped.includes(k) && passes(it)) { have.add(k); deck.push(it); } });
  } finally { deckBusy = false; }
}
async function viewSwipe() {
  const v = $('#view');
  if (!deck.length) {
    v.innerHTML = '<p class="sub"><span class="spin"></span> Finding models…</p>';
    try { await fillDeck(); } catch (e) { v.innerHTML = errHtml(e); return; }
    if (S.tab !== 'swipe') return;
  }
  const it = deck[0];
  if (!it) { v.innerHTML = '<div class="empty">Out of ideas for now. <button id="more">Find more</button></div>'; $('#more').onclick = () => viewSwipe(); return; }
  v.innerHTML = `<p class="sub" style="margin-top:0">Swipe right to save, left to skip. Colors are matched to your loaded spools.</p>
    <div class="swipe" id="sw">${card(it, null, {noPlan: true})}</div>
    <div id="swplan"></div>
    <div class="bigbtns"><button id="skip" aria-label="Skip">${icon.x}</button><button id="keep" aria-label="Save" style="color:var(--ac2)">${icon.saved}</button></div>`;
  const plan = {v: null};
  detail(it).then(d => {
    if (deck[0] !== it || !$('#swplan')) return;
    // use what's loaded if it works, otherwise the best from all spools
    const a = bestPlan(d, prof().loaded.map(spoolById).filter(Boolean), printer().slots), b = bestPlan(d, prof().spools, printer().slots);
    const useLoaded = a && !a.missing.length;
    plan.v = useLoaded ? a : b || a;
    $('#swplan').innerHTML = plan.v ? `<div class="card"><div class="body"><div class="sub" style="margin-bottom:4px">${useLoaded ? 'Works with what\'s loaded' : 'From all your spools'}</div>${planHtml(plan.v, {loadedMode: useLoaded})}</div></div>` : '';
  });
  const next = keep => {
    const k = keyOf(it);
    if (keep) { if (!S.saved[k]) toggleSave(it, plan.v); toast('Saved'); }
    else { S.skipped.push(k); S.skipped = S.skipped.slice(-500); save(); }
    deck.shift(); if (deck.length < 4) fillDeck().catch(() => {});
    viewSwipe();
  };
  $('#skip').onclick = () => next(false);
  $('#keep').onclick = () => next(true);
  bindCards(v, () => ({it, plan: plan.v}));
  // drag to swipe
  const el = $('#sw .card'); let x0 = null, dx = 0;
  el.addEventListener('pointerdown', e => { if (e.target.closest('a,button')) return; x0 = e.clientX; el.style.transition = 'none'; el.setPointerCapture(e.pointerId); });
  el.addEventListener('pointermove', e => { if (x0 == null) return; dx = e.clientX - x0; el.style.transform = `translateX(${dx}px) rotate(${dx / 25}deg)`; });
  el.addEventListener('pointerup', () => { if (x0 == null) return; x0 = null; el.style.transition = ''; if (Math.abs(dx) > 90) next(dx > 0); else el.style.transform = ''; dx = 0; });
}

async function viewDaily() {
  const v = $('#view'), d = new Date(), day = d.toISOString().slice(0, 10);
  const h = holiday(d);
  v.innerHTML = `<h2>Today's picks</h2><p class="sub">${h ? esc(h.label) + ' ideas plus your interests. ' : ''}New picks every day, matched to all your spools.</p>${filterBar()}<div id="dr"><p class="sub"><span class="spin"></span> Loading today's picks…</p></div>`;
  bindFilters(v, () => viewDaily());
  const rnd = seeded(Number(day.replace(/-/g, '')) % 233280);
  const words = (h ? [h.words[Math.floor(rnd() * h.words.length)]] : []).concat(pickWords(2, rnd));
  const m = {queries: [], seen: new Set(), ok: [], near: [], none: [], checked: 0, pool: () => prof().spools};
  const show = () => {
    if (S.tab !== 'daily' || !$('#dr')) return;
    $('#dr').innerHTML = resultsHtml(m, {canLoad: true});
    bindResults($('#dr'), m, () => runBatch(m, moreQueries(m), $('#dr'), {}, show));
  };
  runBatch(m, words.map(w => ({w, page: 0, last: true})), $('#dr'), {}, show);
}

function viewSaved() {
  const v = $('#view');
  const all = Object.entries(S.saved).sort((a, b) => b[1].at - a[1].at);
  const todo = all.filter(([, s]) => !s.printed), done = all.filter(([, s]) => s.printed);
  const row = ([k, s]) => `<div class="it" data-k="${esc(k)}">
      <img src="${esc(s.printed && s.printed.photo || s.it.img)}" alt="" referrerpolicy="no-referrer" style="width:64px;height:64px;object-fit:cover;border-radius:10px;background:var(--s2)">
      <div class="grow"><b>${esc(s.it.title)}</b>
        <span class="sub">${SITE[s.it.src] || ''}${s.plan && s.plan.minutes ? ' · ' + fmtTime(s.plan.minutes) : ''}${s.printed ? ' · ' + '★'.repeat(s.printed.rating || 0) : ''}</span>
        ${s.plan ? `<div>${s.plan.colors.map(c => `<span class="dot" style="background:${esc(c.spoolHex || c.hex)}" title="${esc(c.spool || 'missing')}"></span>`).join(' ')}</div>` : ''}
      </div><button data-open>Open</button></div>`;
  const shop = shoppingList();
  v.innerHTML = `<h2>To print (${todo.length})</h2>${todo.length ? `<div class="list">${todo.map(row).join('')}</div>` : '<div class="empty">Save models from Match, Swipe or Daily and they show up here.</div>'}
    ${shop.length ? `<h2>Shopping list</h2><p class="sub">Colors your saved models need that you don't have.</p><div id="shop">${shop.map(c => `<div class="it" style="display:flex;gap:10px;align-items:center;padding:6px 0">${swatch({hex: c.hex})}<span class="grow">${esc(c.for)}</span><button data-buy="${esc(c.hex)}">Find spool</button></div>`).join('')}</div>` : ''}
    <h2>Printed (${done.length})</h2>${done.length ? `<div class="list">${done.map(row).join('')}</div>` : '<div class="empty">Mark a model as printed to add your photo and rating.</div>'}`;
  v.querySelectorAll('[data-open]').forEach(b => b.onclick = () => openSaved(b.closest('[data-k]').dataset.k));
  v.querySelectorAll('[data-buy]').forEach(b => b.onclick = () => openBuy(b.dataset.buy));
}
function shoppingList() {
  const out = [], have = prof().spools;
  for (const s of Object.values(S.saved)) {
    if (s.printed || !s.plan) continue;
    for (const c of s.plan.colors) {
      if (Math.min(...have.map(h => dE(h.hex, c.hex))) < 32) continue;
      if (out.some(o => dE(o.hex, c.hex) < 15)) continue;
      out.push({hex: c.hex, for: s.it.title});
    }
  }
  return out;
}

// ---------- sheets ----------
function sheet(title, html, onBind) {
  const root = $('#sheet');
  root.innerHTML = `<div class="sheet-bg" id="sbg"><div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="sheet-h"><h2>${esc(title)}</h2><button class="ghost" id="sx" aria-label="Close">${icon.x.replace('<svg', '<svg width="20" height="20"')}</button></div><div id="sb">${html}</div></div></div>`;
  const close = () => { root.innerHTML = ''; document.removeEventListener('keydown', esc_); };
  const esc_ = e => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', esc_);
  $('#sx').onclick = close;
  $('#sbg').onclick = e => { if (e.target.id === 'sbg') close(); };
  onBind && onBind($('#sb'), close);
  $('#sx').focus();
  return close;
}

function openPrinter() {
  let brand = '', q = '';
  const draw = (b) => {
    const list = PRINTERS.filter(p => (!brand || p.brand === brand) && (!q || printerId(p).toLowerCase().includes(q)));
    b.querySelector('#plist').innerHTML = list.map(p => `<div class="it"><span style="font-size:20px">🖨</span><div class="grow"><b>${esc(printerId(p))}</b><span class="sub">${p.slots} color${p.slots > 1 ? 's' : ''}${p.note ? ' · ' + esc(p.note) : ''}${p.mix === 'any' ? ' · mixes materials' : ''}</span></div>${printerId(p) === prof().printer ? '<span class="q-good">✓</span>' : `<button data-p="${esc(printerId(p))}">Choose</button>`}</div>`).join('') || '<div class="empty">No printers match.</div>';
    b.querySelectorAll('[data-p]').forEach(x => x.onclick = () => { prof().printer = x.dataset.p; fitSlots(); save(); lastMatch = null; closeIt(); render(); toast('Printer: ' + x.dataset.p); });
  };
  const brands = [...new Set(PRINTERS.map(p => p.brand))];
  const closeIt = sheet('Choose printer', `<input id="pq" type="search" placeholder="Kobra" style="width:100%;margin-bottom:10px" aria-label="Search printers">
    <div class="row" id="pb" style="margin-bottom:6px"><button class="chip on" data-b="">All</button>${brands.map(b => `<button class="chip" data-b="${esc(b)}">${esc(b)}</button>`).join('')}</div>
    <div class="list" id="plist"></div><p class="sub">Colors means how many spools it can load at once. Mixed-material warnings follow each printer's support.</p>`, b => {
    b.querySelector('#pq').oninput = e => { q = e.target.value.trim().toLowerCase(); draw(b); };
    b.querySelectorAll('[data-b]').forEach(x => x.onclick = () => { brand = x.dataset.b; b.querySelectorAll('[data-b]').forEach(y => y.classList.toggle('on', y === x)); draw(b); });
    draw(b);
  });
}

function openSlot(i) {
  const p = prof();
  sheet(`Slot ${i + 1}`, `<div class="list">${p.spools.map(s => `<div class="it">${swatch(s, 'sw')}<div class="grow"><b>${esc(s.name)}</b><span class="sub">${esc([s.brand, s.material || 'material not set', s.left == null ? '' : s.left + ' g left'].filter(Boolean).join(' · '))}</span></div><button data-s="${s.id}">${p.loaded[i] === s.id ? 'Loaded' : 'Load'}</button></div>`).join('')}</div>
    <div class="row" style="margin-top:12px"><button id="unl">Empty this slot</button><button id="addS">Add a spool</button></div>`, (b, close) => {
    b.querySelectorAll('[data-s]').forEach(x => x.onclick = () => { const id = x.dataset.s; p.loaded = p.loaded.map(v => v === id ? null : v); p.loaded[i] = id; save(); close(); render(); });
    b.querySelector('#unl').onclick = () => { p.loaded[i] = null; save(); close(); render(); };
    b.querySelector('#addS').onclick = () => openAddSpool();
  });
}

const AMOUNTS = [['New / full', 1000], ['Almost full', 800], ['Half', 500], ['Low', 200], ['Unknown', null]];
const MATERIALS = ['', 'PLA', 'PETG', 'TPU 95A', 'TPU 68D', 'ABS', 'ASA', 'PVA', 'Other'];
function openSpools() {
  const p = prof();
  sheet('Your spools', `<div class="row" style="margin-bottom:8px"><button class="pri" id="add">Add filament</button></div>
    <div class="list">${p.spools.map(s => `<div class="it" data-id="${s.id}">${swatch(s, 'sw')}<div class="grow"><b>${esc(s.name)}</b><span class="sub">${esc(s.brand || 'Brand not set')}${s.approx ? ' · color approximate' : ''}</span>
      <div class="row" style="margin-top:4px"><select data-m aria-label="Material">${MATERIALS.map(m => `<option value="${m}" ${(s.material || '') === m ? 'selected' : ''}>${m || 'Material?'}</option>`).join('')}</select>
      <select data-l aria-label="Amount left">${AMOUNTS.map(([n, g]) => `<option value="${g}" ${s.left === g ? 'selected' : ''}>${n}</option>`).join('')}</select></div></div>
      <button data-del aria-label="Remove ${esc(s.name)}">✕</button></div>`).join('')}</div>`, (b, close) => {
    b.querySelector('#add').onclick = () => openAddSpool();
    b.querySelectorAll('[data-id]').forEach(r => {
      const s = p.spools.find(x => x.id === r.dataset.id);
      r.querySelector('[data-m]').onchange = e => { s.material = e.target.value; save(); render(); };
      r.querySelector('[data-l]').onchange = e => { s.left = e.target.value === 'null' ? null : +e.target.value; save(); };
      r.querySelector('[data-del]').onclick = () => { if (!confirm(`Remove ${s.name} from your spools?`)) return; p.spools = p.spools.filter(x => x !== s); fitSlots(); save(); r.remove(); render(); };
    });
  });
}

let FIL = null;
async function filaments() {
  if (!FIL) FIL = fetch('data/filaments.json').then(r => r.json());
  return FIL;
}
async function openAddSpool(prefill) {
  const close = sheet('Add filament', '<p class="sub"><span class="spin"></span> Loading brands…</p>');
  let db;
  try { db = await filaments(); } catch { $('#sb').innerHTML = '<div class="note warn">Couldn\'t load the filament list. Check your connection.</div>'; return; }
  const brands = db.brands.map(b => b[0]);
  let bi = Math.max(0, brands.indexOf(prefill && prefill.brand || 'Anycubic')), li = 0, ci = -1, amount = 1000;
  { const B = db.brands[bi][1], k = B.findIndex(l => /pla basic/i.test(l[0])), k2 = B.findIndex(l => l[1] === 'PLA'); li = k >= 0 ? k : Math.max(0, k2); }
  if (prefill) { const B = db.brands[bi][1]; li = Math.max(0, B.findIndex(l => l[0] === prefill.line)); ci = B[li][2].findIndex(c => c[0] === prefill.color); }
  const b = $('#sb');
  b.innerHTML = `<div class="row" style="margin-bottom:10px"><button id="scan">📷 Scan barcode</button><input id="gtin" inputmode="numeric" placeholder="Barcode number" style="flex:1" aria-label="Barcode number"><button id="gtinGo">Find</button></div>
    <div id="scanMsg"></div>
    <div class="row" style="flex-wrap:nowrap;margin-bottom:10px"><select id="br" style="flex:1" aria-label="Brand">${brands.map((n, i) => `<option value="${i}">${esc(n)}</option>`).join('')}</select><select id="ln" style="flex:1" aria-label="Filament type"></select></div>
    <div class="swatches" id="cols"></div>
    <div id="pickd" class="note plain" style="margin-top:12px">Pick a color.</div>
    <p class="sub" style="margin:10px 0 4px">Amount left</p>
    <div class="row" id="amt">${AMOUNTS.map(([n, g]) => `<button class="chip ${g === amount ? 'on' : ''}" data-g="${g}">${n}</button>`).join('')}</div>
    <button class="pri" id="addIt" style="width:100%;margin-top:14px">Add to your spools</button>
    <details style="margin-top:14px"><summary class="sub">Not listed? Add your own color</summary>
      <div class="row" style="margin-top:8px"><input id="cn" placeholder="Midnight sapphire glitter" style="flex:1" aria-label="Color name"><input id="cb" placeholder="Brand" style="width:110px" aria-label="Brand"></div>
      <div class="row" style="margin-top:8px"><input id="ch" type="color" value="#1b2a5e" aria-label="Color" style="width:56px;padding:2px"><select id="cm" aria-label="Material">${MATERIALS.map(m => `<option value="${m}">${m || 'Material?'}</option>`).join('')}</select><button id="addOwn">Add</button></div>
    </details>
    <p class="sub" style="margin-top:14px">Colors from the <a href="https://github.com/SimplyPrint/open-filament-database" target="_blank" rel="noopener">Open Filament Database</a>.</p>`;
  const lines = () => db.brands[bi][1];
  const drawLines = () => { b.querySelector('#ln').innerHTML = lines().map((l, i) => `<option value="${i}" ${i === li ? 'selected' : ''}>${esc(l[0])} (${esc(l[1])})</option>`).join(''); };
  const drawCols = () => {
    const L = lines()[li];
    b.querySelector('#cols').innerHTML = L[2].map((c, i) => `<button aria-pressed="${i === ci}" data-c="${i}"><span class="sw" style="background:${esc(c[1])}"></span>${esc(c[0])}</button>`).join('');
    b.querySelectorAll('[data-c]').forEach(x => x.onclick = () => { ci = +x.dataset.c; drawCols(); });
    const c = L[2][ci];
    b.querySelector('#pickd').innerHTML = c ? `<span class="dot" style="background:${esc(c[1])}"></span> ${esc(brands[bi])} ${esc(L[0])} ${esc(c[0])} · ${esc(c[1])}${c[3] ? ` · <a href="${esc(c[3])}" target="_blank" rel="noopener">Store page ↗</a>` : ''}` : 'Pick a color.';
  };
  b.querySelector('#br').value = bi;
  b.querySelector('#br').onchange = e => { bi = +e.target.value; li = Math.max(0, lines().findIndex(l => l[1] === 'PLA')); ci = -1; drawLines(); drawCols(); };
  b.querySelector('#ln').onchange = e => { li = +e.target.value; ci = -1; drawCols(); };
  b.querySelectorAll('[data-g]').forEach(x => x.onclick = () => { amount = x.dataset.g === 'null' ? null : +x.dataset.g; b.querySelectorAll('[data-g]').forEach(y => y.classList.toggle('on', y === x)); });
  drawLines(); drawCols();
  const addSpool = s => { prof().spools.push({id: uid(), ...s}); save(); toast('Added ' + s.name); render(); openSpools(); };
  b.querySelector('#addIt').onclick = () => {
    const L = lines()[li], c = L[2][ci];
    if (!c) { b.querySelector('#pickd').innerHTML = '<span style="color:var(--bad)">Pick a color first.</span>'; return; }
    addSpool({name: c[0] + (/silk/i.test(L[0]) ? ' silk' : ''), brand: brands[bi], material: L[1] === 'TPU' ? 'TPU' : L[1], line: L[0], hex: c[1], left: amount, clear: /clear|transparent|translucent/i.test(c[0] + L[0])});
  };
  b.querySelector('#addOwn').onclick = () => {
    const n = b.querySelector('#cn').value.trim();
    if (!n) { b.querySelector('#cn').focus(); b.querySelector('#cn').placeholder = 'Enter a color name'; return; }
    addSpool({name: n, brand: b.querySelector('#cb').value.trim(), material: b.querySelector('#cm').value, hex: b.querySelector('#ch').value.toUpperCase(), left: amount, approx: true});
  };
  // barcode: phone camera photo -> BarcodeDetector (Chrome on Android), or type the number
  const findGtin = code => {
    code = String(code).replace(/\D/g, '');
    for (let i = 0; i < db.brands.length; i++) for (let j = 0; j < db.brands[i][1].length; j++) {
      const k = db.brands[i][1][j][2].findIndex(c => c[2] && String(c[2]).replace(/\D/g, '') === code);
      if (k >= 0) { bi = i; li = j; ci = k; b.querySelector('#br').value = i; drawLines(); drawCols(); b.querySelector('#scanMsg').innerHTML = '<div class="note plain">Found it. Check the color and add it.</div>'; return; }
    }
    b.querySelector('#scanMsg').innerHTML = `<div class="note info">Barcode ${esc(code)} isn't in the list yet. Pick the brand and color below.</div>`;
  };
  b.querySelector('#gtinGo').onclick = () => { const v = b.querySelector('#gtin').value.trim(); if (!v) { b.querySelector('#scanMsg').innerHTML = '<div class="note info">Type the number under the barcode.</div>'; return; } findGtin(v); };
  b.querySelector('#scan').onclick = () => {
    if (!('BarcodeDetector' in window)) { b.querySelector('#scanMsg').innerHTML = '<div class="note info">This browser can\'t read barcodes. Type the number under the barcode instead.</div>'; return; }
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*'; inp.capture = 'environment';
    inp.onchange = async () => {
      try {
        const bmp = await createImageBitmap(inp.files[0]);
        const codes = await new window.BarcodeDetector({formats: ['ean_13', 'upc_a', 'ean_8', 'code_128']}).detect(bmp);
        if (!codes.length) { b.querySelector('#scanMsg').innerHTML = '<div class="note info">No barcode found. Try a closer, sharper photo.</div>'; return; }
        b.querySelector('#gtin').value = codes[0].rawValue; findGtin(codes[0].rawValue);
      } catch { b.querySelector('#scanMsg').innerHTML = '<div class="note info">Couldn\'t read that photo.</div>'; }
    };
    inp.click();
  };
}

async function openDetail(it) {
  sheet(it.title, '<p class="sub"><span class="spin"></span> Loading…</p>');
  const d = await detail(it);
  const sb = $('#sb'); if (!sb) return;
  const slots = printer().slots;
  const loaded = prof().loaded.map(spoolById).filter(Boolean);
  const pL = loaded.length ? bestPlan(d, loaded, slots) : null;
  const pA = bestPlan(d, prof().spools, slots);
  const pics = (d.pictures && d.pictures.length ? d.pictures : [it.img]).filter(Boolean);
  const printers = pA && pA.profile.printers && pA.profile.printers.length ? pA.profile.printers : [];
  sb.innerHTML = `<div style="display:flex;gap:8px;overflow-x:auto;scroll-snap-type:x mandatory;margin:0 -16px 10px;padding:0 16px">${pics.map(u => `<img src="${esc(u)}" alt="" referrerpolicy="no-referrer" style="height:220px;border-radius:12px;scroll-snap-align:start;background:var(--s2)">`).join('')}</div>
    <div class="row">${priceTag(it)}<span class="sub">${SITE[it.src] || ''}${it.by ? ' · ' + esc(it.by) : ''}</span></div>
    <p class="sub">${it.license ? 'License: ' + esc(it.license) + (sellable(it.license) ? ' (you can sell prints)' : ' (no selling prints)') : 'License not listed'}${it.downloads ? ' · ' + it.downloads.toLocaleString() + ' downloads' : ''}</p>
    ${pA ? `${pL ? `<h2>With your loaded colors</h2>${planHtml(pL, {loadedMode: true})}` : ''}<h2>Best from all your spools</h2>${planHtml(pA, {})}${pA ? '<button id="ld" style="margin-top:8px">Load these colors</button>' : ''}<div id="buyMissing"></div>` : planHtml(null, {})}
    <h2>Print it</h2>
    <p class="sub">Download the file on ${SITE[it.src] || 'the site'}, then open it in Anycubic Slicer Next (or your printer's slicer) and set each color to the slot shown above.${printers.length ? ' Profiles on this model were made for: ' + esc(printers.slice(0, 4).join(', ')) + (printers.length > 4 ? ' and more' : '') + '.' : ''}</p>
    <div class="links"><a href="${esc(it.url)}" target="_blank" rel="noopener">Open on ${SITE[it.src] || 'site'} ↗</a><button id="sv">${S.saved[keyOf(it)] ? 'Saved ✓' : 'Save'}</button></div>`;
  sb.querySelector('#sv').onclick = e => { toggleSave(it, pL || pA); e.target.textContent = S.saved[keyOf(it)] ? 'Saved ✓' : 'Save'; };
  const ld = sb.querySelector('#ld'); if (ld) ld.onclick = () => { loadPlan(pA); };
  if (pA && pA.missing.length) {
    const m = sb.querySelector('#buyMissing');
    m.innerHTML = `<div class="note info">Missing ${pA.missing.length} color${pA.missing.length > 1 ? 's' : ''}. ${pA.missing.map(r => `<button data-buy="${esc(r.model.hex)}" style="margin:4px 4px 0 0">${swatch({hex: r.model.hex})} Find a spool</button>`).join('')}</div>`;
    m.querySelectorAll('[data-buy]').forEach(x => x.onclick = () => openBuy(x.dataset.buy));
  }
}

async function openBuy(hex) {
  sheet('Closest spools to buy', '<p class="sub"><span class="spin"></span> Looking…</p>');
  const db = await filaments();
  const mat = 'PLA', found = [];
  for (const [brand, lines] of db.brands) for (const [line, m, cols] of lines) {
    if (family(m) !== mat) continue;
    for (const c of cols) if (c[3]) found.push({brand, line, name: c[0], hex: c[1], url: c[3], d: dE(c[1], hex) - (brand === 'Anycubic' ? 4 : 0)});
  }
  found.sort((a, b) => a.d - b.d);
  const top = found.slice(0, 8);
  $('#sb').innerHTML = `<p class="sub">Needed color ${swatch({hex})} ${esc(hex)}. PLA, closest first (Anycubic gets a small edge).</p><div class="list">${top.map(f => `<div class="it">${swatch(f, 'sw')}<div class="grow"><b>${esc(f.brand)} ${esc(f.line)} ${esc(f.name)}</b><span class="sub">${esc(f.hex)} · ${quality(f.d) === 'good' ? 'very close' : 'close'}</span></div><a href="${esc(f.url)}" target="_blank" rel="noopener">Store ↗</a></div>`).join('')}</div>`;
}

function openSaved(k) {
  const s = S.saved[k]; if (!s) return;
  let rating = s.printed ? s.printed.rating : 0, photo = s.printed ? s.printed.photo : '';
  sheet(s.it.title, `<img src="${esc(photo || s.it.img)}" id="ph" alt="" referrerpolicy="no-referrer" style="width:100%;border-radius:12px;aspect-ratio:4/3;object-fit:cover;background:var(--s2)">
    ${s.plan ? `<ul class="plan">${s.plan.colors.map(c => `<li>${swatch({hex: c.hex})}<span class="arrow">→</span>${c.spool ? swatch({hex: c.spoolHex}) + esc(c.spool) : '<span class="q-miss">no spool</span>'}<span class="sub" style="margin-left:auto">${c.grams} g</span></li>`).join('')}</ul>` : ''}
    <div class="links"><a href="${esc(s.it.url)}" target="_blank" rel="noopener">Open on ${SITE[s.it.src] || 'site'} ↗</a><button id="det">Details</button><button id="rm">Remove</button></div>
    <h2>${s.printed ? 'Printed ' + new Date(s.printed.at).toLocaleDateString() : 'Mark as printed'}</h2>
    <div class="stars" role="radiogroup" aria-label="Rating">${[1, 2, 3, 4, 5].map(n => `<button data-r="${n}" class="${n <= rating ? 'on' : ''}" aria-label="${n} star${n > 1 ? 's' : ''}">★</button>`).join('')}</div>
    <div class="row" style="margin-top:8px"><button id="pho">📷 Add your photo</button><button class="pri" id="done">${s.printed ? 'Update' : 'Mark printed'}</button></div>`, (b, close) => {
    b.querySelectorAll('[data-r]').forEach(x => x.onclick = () => { rating = +x.dataset.r; b.querySelectorAll('[data-r]').forEach(y => y.classList.toggle('on', +y.dataset.r <= rating)); });
    b.querySelector('#pho').onclick = () => {
      const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
      inp.onchange = async () => { photo = await shrink(inp.files[0]); b.querySelector('#ph').src = photo; };
      inp.click();
    };
    b.querySelector('#done').onclick = () => {
      s.printed = {at: s.printed ? s.printed.at : Date.now(), rating, photo};
      // count the filament as used
      if (s.plan && !s.used) { s.plan.colors.forEach(c => { const sp = prof().spools.find(x => x.name === c.spool); if (sp && sp.left != null) sp.left = Math.max(0, sp.left - c.grams); }); s.used = true; }
      save(); close(); render(); toast('Marked printed. Spool amounts updated.');
    };
    b.querySelector('#rm').onclick = () => { if (!confirm('Remove this saved model?')) return; delete S.saved[k]; save(); close(); render(); };
    b.querySelector('#det').onclick = () => openDetail(s.it);
  });
}
async function shrink(file, max = 480) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.75);
}

function openProfiles() {
  const draw = (b, close) => {
    b.innerHTML = `<div class="list">${S.profiles.map(p => `<div class="it"><span style="font-size:24px">${esc(p.icon)}</span><div class="grow"><b>${esc(p.name)}</b><span class="sub">${esc(findPrinter(p.printer).name)} · ${p.spools.length} spools${p.words ? ' · ' + esc(p.words) : ''}</span></div>
      ${p.id === S.active ? '<span class="q-good">Active</span>' : `<button data-use="${p.id}">Use</button>`}<button data-edit="${p.id}">Edit</button></div>`).join('')}</div>
      <button class="pri" id="newP" style="width:100%;margin-top:12px">New profile</button>
      <p class="sub" style="margin-top:12px">Make one per printer, person, or holiday. Each keeps its own printer, spools, loaded colors and interests.</p>
      <details style="margin-top:8px"><summary class="sub">Search helper address</summary><div class="row" style="margin-top:8px"><input id="apiU" placeholder="https://model-finder.example.workers.dev" value="${esc(localStorage.getItem('mf_api') || '')}" style="flex:1" aria-label="Search helper address"><button id="apiS">Save</button></div><p class="sub">Leave empty to use the built-in one.</p></details>`;
    b.querySelectorAll('[data-use]').forEach(x => x.onclick = () => { S.active = x.dataset.use; lastMatch = null; deck = []; save(); close(); render(); toast('Profile: ' + prof().name); });
    b.querySelectorAll('[data-edit]').forEach(x => x.onclick = () => editProfile(S.profiles.find(p => p.id === x.dataset.edit)));
    b.querySelector('#newP').onclick = () => editProfile(null);
    b.querySelector('#apiS').onclick = () => { const v = b.querySelector('#apiU').value.trim(); v ? localStorage.setItem('mf_api', v) : localStorage.removeItem('mf_api'); toast('Saved'); };
  };
  sheet('Profiles', '', draw);
}
function editProfile(p) {
  const isNew = !p, cur = prof();
  const h = holiday();
  const tmp = p ? {...p} : {name: '', icon: '🎁', printer: cur.printer, interests: [...cur.interests], words: ''};
  sheet(isNew ? 'New profile' : 'Edit profile', `
    <label class="sub" for="pn">Name</label><input id="pn" value="${esc(tmp.name)}" placeholder="${h ? esc(h.label) : 'Christmas'}" style="width:100%;margin:4px 0 10px">
    <div class="sub">Icon</div><div class="row" id="pi" style="margin:4px 0 10px">${PROFILE_ICONS.map(i => `<button class="chip ${i === tmp.icon ? 'on' : ''}" data-i="${i}">${i}</button>`).join('')}</div>
    <label class="sub" for="pp">Printer</label><select id="pp" style="width:100%;margin:4px 0 10px">${PRINTERS.map(x => `<option ${printerId(x) === tmp.printer ? 'selected' : ''}>${esc(printerId(x))}</option>`).join('')}</select>
    <div class="sub">Likes to print</div><div class="row" id="pint" style="margin:4px 0 10px">${INTERESTS.map(i => `<button class="chip ${tmp.interests.includes(i.id) ? 'on' : ''}" data-int="${i.id}">${esc(i.label)}</button>`).join('')}</div>
    <label class="sub" for="pw">Extra search words, comma separated</label><input id="pw" value="${esc(tmp.words)}" placeholder="christmas, snowflake" style="width:100%;margin:4px 0 10px">
    ${isNew ? `<label class="row" style="margin:6px 0 12px"><input type="checkbox" id="pc" checked> Copy spools from ${esc(cur.name)}</label>` : ''}
    <div id="perr"></div>
    <div class="row"><button class="pri" id="psave" style="flex:1">Save profile</button>${!isNew && S.profiles.length > 1 ? '<button id="pdel">Delete</button>' : ''}</div>`, (b, close) => {
    b.querySelectorAll('[data-i]').forEach(x => x.onclick = () => { tmp.icon = x.dataset.i; b.querySelectorAll('[data-i]').forEach(y => y.classList.toggle('on', y === x)); });
    b.querySelectorAll('[data-int]').forEach(x => x.onclick = () => { const id = x.dataset.int; tmp.interests = tmp.interests.includes(id) ? tmp.interests.filter(v => v !== id) : tmp.interests.concat(id); x.classList.toggle('on'); });
    b.querySelector('#psave').onclick = () => {
      const name = b.querySelector('#pn').value.trim();
      if (!name) { b.querySelector('#perr').innerHTML = '<p class="sub" style="color:var(--bad)">Enter a name.</p>'; b.querySelector('#pn').focus(); return; }
      Object.assign(tmp, {name, printer: b.querySelector('#pp').value, words: b.querySelector('#pw').value.trim()});
      if (isNew) {
        const copy = b.querySelector('#pc').checked;
        const np = {id: uid(), ...tmp, spools: copy ? cur.spools.map(s => ({...s, id: uid()})) : [], loaded: []};
        S.profiles.push(np); S.active = np.id; fitSlots(np);
      } else { Object.assign(p, tmp); fitSlots(p); }
      lastMatch = null; deck = []; save(); close(); render(); toast('Profile saved');
    };
    const del = b.querySelector('#pdel');
    if (del) del.onclick = () => { if (!confirm(`Delete the ${p.name} profile?`)) return; S.profiles = S.profiles.filter(x => x !== p); if (S.active === p.id) S.active = S.profiles[0].id; save(); close(); render(); };
  });
}

// ---------- start ----------
$('#printerBtn').onclick = openPrinter;
$('#profileBtn').onclick = openProfiles;
render();
if ('serviceWorker' in navigator && !LOCAL) navigator.serviceWorker.register('sw.js').catch(() => {});
