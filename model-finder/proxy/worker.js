// Model Finder search helper. Runs as a Cloudflare Worker (free plan) or locally with dev-server.mjs.
// The model sites don't allow requests from other web pages, so the app asks this helper instead.
//   GET /search?q=dragon&src=all|printables|makerworld&page=0
//   GET /detail?src=makerworld&id=424787
//   GET /img?u=<photo address on Printables or MakerWorld>  (so the app can read the photo's colors)
//   GET /yt?q=artist song  (Brinneoke: YouTube videos that can play in a page; needs the YT_KEY secret)
// Every answer is plain JSON with an Access-Control-Allow-Origin header for the allowed sites.

const ALLOWED = [
  'https://beefsteakmcnugg.github.io',
  'https://beefsteak.studio',
  'https://www.beefsteak.studio',
];
const LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
// Identify honestly. If a site blocks this helper, the app shows a link to that site instead.
const UA = 'ModelFinder/1.0 (+https://beefsteakmcnugg.github.io/beef-den/model-finder/)';
// Photo hosts the app may read colors from
const IMG_HOSTS = ['media.printables.com', 'makerworld.bblmw.com', 'public-cdn.bblmw.com'];
const PAGE = 24;

function cors(origin) {
  const ok = origin && (ALLOWED.includes(origin) || LOCAL.test(origin));
  return ok ? {'Access-Control-Allow-Origin': origin, 'Vary': 'Origin'} : {};
}
function json(body, status, origin, maxAge = 0) {
  return new Response(JSON.stringify(body), {status, headers: {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': maxAge ? `public, max-age=${maxAge}` : 'no-store',
    ...cors(origin),
  }});
}

async function printables(q, page) {
  const query = `query($q:String!,$l:Int!,$o:Int!){searchPrints2(query:$q,limit:$l,offset:$o){totalCount items{
    id name slug premium price likesCount downloadCount license{abbreviation} user{publicUsername} image{filePath}}}}`;
  const r = await fetch('https://api.printables.com/graphql/', {
    method: 'POST',
    headers: {'content-type': 'application/json', 'user-agent': UA},
    body: JSON.stringify({query, variables: {q, l: PAGE, o: page * PAGE}}),
  });
  if (!r.ok) {
    const wait = r.headers.get('retry-after');
    const body = (await r.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 120);
    throw new Error('Printables ' + r.status + (wait ? ' retry-after ' + wait : '') + (body ? ': ' + body : ''));
  }
  const j = await r.json();
  const items = (j.data && j.data.searchPrints2 && j.data.searchPrints2.items) || [];
  return items.map(p => ({
    src: 'printables', id: String(p.id), title: p.name,
    url: `https://www.printables.com/model/${p.id}-${p.slug}`,
    img: p.image ? 'https://media.printables.com/' + p.image.filePath : '',
    free: !p.premium && !p.price, price: p.price || null, club: !!p.premium,
    license: p.license ? p.license.abbreviation : '',
    likes: p.likesCount || 0, downloads: p.downloadCount || 0,
    by: p.user ? p.user.publicUsername : '',
  }));
}

async function makerworld(q, page) {
  const u = `https://makerworld.com/api/v1/search-service/select/design2?keyword=${encodeURIComponent(q)}&limit=${PAGE}&offset=${page * PAGE}`;
  const r = await fetch(u, {headers: {'user-agent': UA, 'accept': 'application/json'}});
  if (!r.ok) throw new Error('MakerWorld ' + r.status);
  const j = await r.json();
  return (j.hits || []).filter(h => !h.nsfw).map(h => ({
    src: 'makerworld', id: String(h.id), title: h.title,
    url: `https://makerworld.com/en/models/${h.id}-${h.slug}`,
    img: h.cover || '',
    free: !h.isExclusive && !h.is_point_redeemable, points: !!h.is_point_redeemable, exclusive: !!h.isExclusive,
    license: h.license || '',
    likes: h.likeCount || 0, downloads: h.downloadCount || 0, prints: h.printCount || 0,
    by: h.designCreator ? h.designCreator.name : '',
    tags: (h.tags || []).slice(0, 8),
  }));
}

async function makerworldDetail(id) {
  const r = await fetch(`https://makerworld.com/api/v1/design-service/design/${encodeURIComponent(id)}`,
    {headers: {'user-agent': UA, 'accept': 'application/json'}});
  if (!r.ok) throw new Error('MakerWorld ' + r.status);
  const j = await r.json();
  const profiles = (j.instances || []).map(i => ({
    title: i.title || '',
    grams: Number(i.weight) || 0,
    minutes: i.prediction ? Math.round(i.prediction / 60) : 0,
    plates: ((i.extention && i.extention.modelInfo && i.extention.modelInfo.plates) || []).length || null,
    colors: (i.instanceFilaments || []).map(f => ({
      hex: (f.color || '').slice(0, 7).toUpperCase(), type: f.type || '', grams: Number(f.usedG) || 0,
    })),
    printers: [i.extention && i.extention.modelInfo && i.extention.modelInfo.compatibility]
      .concat((i.extention && i.extention.modelInfo && i.extention.modelInfo.otherCompatibility) || [])
      .filter(Boolean).map(c => c.devProductName),
  })).filter(p => p.colors.length);
  return {
    src: 'makerworld', id: String(j.id), license: j.license || '',
    paid: !!(j.paidSetting && j.paidSetting.isPaid), points: !!j.isPointRedeemable,
    categories: (j.categories || []).map(c => c.name),
    pictures: ((j.designExtension && j.designExtension.design_pictures) || []).map(p => p.url).slice(0, 6),
    profiles,
  };
}

// YouTube Data API search. Each search costs 100 of the free 10,000 daily units, so answers are cached for a week.
async function youtube(q, key) {
  if (!key) throw new Error('YouTube search is not set up yet');
  const p = new URLSearchParams({part: 'snippet', type: 'video', videoEmbeddable: 'true', maxResults: '10', q, key});
  const r = await fetch('https://www.googleapis.com/youtube/v3/search?' + p);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const reason = j.error && j.error.errors && j.error.errors[0] && j.error.errors[0].reason;
    throw new Error(reason === 'quotaExceeded' ? 'YouTube search is used up for today. Try again tomorrow.' : 'YouTube error ' + r.status);
  }
  const unescape = s => String(s || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  return (j.items || []).filter(i => i.id && i.id.videoId).map(i => ({id: i.id.videoId, title: unescape(i.snippet.title),
    channel: unescape(i.snippet.channelTitle), thumb: (i.snippet.thumbnails && (i.snippet.thumbnails.medium || i.snippet.thumbnails.default) || {}).url || ''}));
}

async function handle(request, env = {}) {
  const origin = request.headers.get('Origin') || '';
  if (request.method === 'OPTIONS') return new Response(null, {status: 204, headers: {...cors(origin), 'Access-Control-Allow-Methods': 'GET'}});
  const url = new URL(request.url);
  try {
    if (url.pathname === '/search') {
      const q = (url.searchParams.get('q') || '').trim().slice(0, 100);
      if (!q) return json({error: 'Enter a search word'}, 400, origin);
      const page = Math.max(0, Math.min(20, parseInt(url.searchParams.get('page') || '0', 10) || 0));
      const src = url.searchParams.get('src') || 'all';
      const jobs = [];
      if (src === 'all' || src === 'makerworld') jobs.push(['makerworld', makerworld(q, page)]);
      if (src === 'all' || src === 'printables') jobs.push(['printables', printables(q, page)]);
      const settled = await Promise.allSettled(jobs.map(j => j[1]));
      const lists = [], errors = {};
      settled.forEach((s, i) => s.status === 'fulfilled' ? lists.push(s.value) : (errors[jobs[i][0]] = String(s.reason && s.reason.message || s.reason)));
      // interleave the sites so one doesn't bury the other
      const items = [];
      for (let k = 0; lists.some(l => k < l.length); k++) lists.forEach(l => l[k] && items.push(l[k]));
      // don't keep answers where a site failed, so the next try asks it again
      return json({items, errors}, 200, origin, Object.keys(errors).length ? 0 : 600);
    }
    if (url.pathname === '/yt') {
      const q = (url.searchParams.get('q') || '').trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 100);
      if (!q) return json({error: 'Enter a song'}, 400, origin);
      return json({items: await youtube(q, env.YT_KEY)}, 200, origin, 604800);
    }
    if (url.pathname === '/detail') {
      const src = url.searchParams.get('src'), id = url.searchParams.get('id') || '';
      if (!/^\d{1,12}$/.test(id)) return json({error: 'Bad id'}, 400, origin);
      if (src === 'makerworld') return json(await makerworldDetail(id), 200, origin, 3600);
      return json({src, id, profiles: []}, 200, origin, 3600);
    }
    if (url.pathname === '/img') {
      // passes a model photo through with CORS so the app can read its colors
      let u;
      try { u = new URL(url.searchParams.get('u') || ''); } catch { return json({error: 'Bad image address'}, 400, origin); }
      if (u.protocol !== 'https:' || !IMG_HOSTS.includes(u.hostname)) return json({error: 'Image host not allowed'}, 400, origin);
      const r = await fetch(u.toString(), {headers: {'user-agent': UA}});
      // some photo hosts label images as plain files; accept those when the address is an image file
      let type = r.headers.get('content-type') || '';
      if (!type.startsWith('image/') && /octet-stream/.test(type) && /\.(png|jpe?g|webp|gif)$/i.test(u.pathname)) type = 'image/' + u.pathname.split('.').pop().toLowerCase().replace('jpg', 'jpeg');
      if (!r.ok || !type.startsWith('image/')) return json({error: 'Image ' + r.status}, 502, origin);
      return new Response(r.body, {status: 200, headers: {'content-type': type, 'cache-control': 'public, max-age=86400', ...cors(origin)}});
    }
    if (url.pathname === '/') return json({ok: true, name: 'Model Finder search helper'}, 200, origin);
    return json({error: 'Not found'}, 404, origin);
  } catch (e) {
    return json({error: String(e && e.message || e)}, 502, origin);
  }
}

export default {
  async fetch(request, env, ctx) {
    // Cloudflare: reuse cached answers for repeat searches
    const cache = typeof caches !== 'undefined' && caches.default;
    if (cache && request.method === 'GET') {
      // the answer carries the caller's origin, so cache per origin
      const k = new URL(request.url);
      k.searchParams.set('__origin', request.headers.get('Origin') || '');
      const key = new Request(k.toString());
      const hit = await cache.match(key);
      if (hit) return hit;
      const res = await handle(request, env);
      if (res.ok && ctx && !/no-store/.test(res.headers.get('cache-control') || '')) ctx.waitUntil(cache.put(key, res.clone()));
      return res;
    }
    return handle(request, env);
  },
};
