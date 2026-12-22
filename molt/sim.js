// MOLT game rules. No graphics or sound in here: the game steps forward and reports events.
export const RX = 16, RZ = 10.4, SEG = 0.62, DS = 0.08, NEST_R = 1.75, TAU = Math.PI * 2;
export const PLAIN = 0, FIRE = 1, FROST = 2, THORN = 3, STORM = 4;
export const LAST_WAVE = 10;

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const wrap = a => { a = (a + Math.PI) % TAU; return (a < 0 ? a + TAU : a) - Math.PI; };
const hyp = Math.hypot;

export const FOES = {
  spider: { hp: 2, spd: 2.5, r: .42, score: 10, chew: 1, every: .7, cost: 1 },
  bug: { hp: 9, spd: 1.75, r: .72, score: 40, chew: 4, every: .9, cost: 4 },
  slime: { hp: 16, spd: 1.1, r: .85, score: 60, chew: 5, every: 1.1, cost: 6 },
  blob: { hp: 3, spd: 1.9, r: .45, score: 15, chew: 1, every: .8, cost: 1 },
  thief: { hp: 2.6, spd: 2.9, r: .45, score: 40, chew: 1, every: .7, cost: 2 },
  rival: { hp: 200, spd: 3.3, r: 1.15, score: 3000, chew: 16, every: .8, cost: 0 },
  boss: { hp: 170, spd: 1.35, r: 1.5, score: 1500, chew: 16, every: .8, cost: 0 },
};

export const MODS = {
  dark: { name: 'Blackout', text: 'Follow the glow' },
  swarm: { name: 'Swarm', text: 'All spiders, all at once' },
  rush: { name: 'Crystal rush', text: 'Crystals everywhere. Get long' },
};
const BIG = { boss: 1, rival: 1 };

// Where things crawl in from, as angles around the cave wall.
export const HOLES = [.35, 1.25, 2.2, 3.05, 4.1, 5.2].map(a => ({ a, x: Math.cos(a) * (RX + .4), z: Math.sin(a) * (RZ + .4) }));

export const GUNS = {
  [FIRE]: { range: 4.6, cd: 1.35, dmg: 2, speed: 9 },
  [FROST]: { range: 4.6, cd: 1.15, dmg: .8, speed: 10 },
  [THORN]: { range: 6, cd: .85, dmg: 1.5, speed: 17 },
  [STORM]: { range: 5, cd: 1.6, dmg: 1.8, speed: 0 },
};

export const MUTATIONS = {
  jaw: { name: 'Wider Jaw', text: 'Ram for 5 more damage, and enemies turn green sooner.', max: 4, color: 0xe2474f, w: 3 },
  hide: { name: 'Thick Hide', text: 'Shed skin takes 60% more chewing before it breaks.', max: 3, color: 0xa9845c, w: 3 },
  ember: { name: 'Hot Glands', text: 'Fire hits 50% harder and spreads wider.', max: 3, color: 0xff6a24, w: 2 },
  rime: { name: 'Deep Freeze', text: 'Frost hits 50% harder and slows for longer.', max: 3, color: 0x58cfff, w: 2 },
  barb: { name: 'Long Barbs', text: 'Thorns reach 25% farther and go through one more enemy.', max: 3, color: 0xffd34a, w: 2 },
  storm: { name: 'Storm Gland', text: 'Storm crystals start growing in the cave. Lightning jumps between enemies.', max: 1, color: 0xb066ff, w: 3 },
  arc: { name: 'Live Wire', text: 'Lightning jumps to 2 more enemies.', max: 2, color: 0xc78bff, w: 2, needs: 'storm' },
  nova: { name: 'Violent Molt', text: 'Shedding blasts nearby enemies back and does 4 damage.', max: 3, color: 0x9be04a, w: 3 },
  keep: { name: 'Keep the Good Bits', text: 'You hold on to 3 more segments when you shed.', max: 2, color: 0x6fae5e, w: 2 },
  slick: { name: 'Slick Belly', text: 'Move 10% faster and turn 15% sharper.', max: 3, color: 0x4fd6b0, w: 2 },
  heart: { name: 'Second Heart', text: 'One more heart, and you heal all the way up.', max: 3, color: 0xff5d7a, w: 2 },
  clutch: { name: 'Fresh Clutch', text: 'Lay 2 new eggs in the nest.', max: 4, color: 0xffe3b0, w: 2 },
  rot: { name: 'Volatile Skin', text: 'Skin that gets chewed through explodes for 4 damage.', max: 3, color: 0xc4d62f, w: 2 },
  gut: { name: 'Double Stomach', text: '35% chance that a crystal grows 2 segments.', max: 2, color: 0xd98a6a, w: 2 },
  leech: { name: 'Leech', text: 'Heal a heart for every 15 enemies you eat.', max: 2, color: 0xb0203a, w: 2 },
  rapid: { name: 'Twitchy Nerves', text: 'All your crystals fire 20% faster.', max: 4, color: 0xf2f29a, w: 3 },
  phase: { name: 'Slippery', text: 'Your first crash into skin each wave costs nothing.', max: 1, color: 0xbfd2ff, w: 2 },
};

export const POWERS = {
  frenzy: { name: 'Frenzy', text: 'Eat anything. Nothing can hurt you', color: 0xff3b30, time: 7 },
  ghost: { name: 'Ghost', text: 'Slide through skin. Enemies still hurt', color: 0x9fc4ff, time: 10 },
  chill: { name: 'Cold Snap', text: 'Every enemy is frozen', color: 0x55e0ff, time: 4.5 },
  feast: { name: 'Feast', text: '6 new segments', color: 0xffa53a, time: 0 },
  meat: { name: 'Meat', text: '+1 heart', color: 0xff6f8e, time: 0 },
};

export class Game {
  constructor(seed = 1) {
    this.s = seed >>> 0;
    this.t = 0; this.wave = 0; this.score = 0; this.best = 0; this.over = false; this.won = false;
    this.hp = 3; this.maxHp = 3; this.eggs = 6; this.maxEggs = 6;
    this.ups = {}; this.order = [];
    this.x = 0; this.z = 5; this.a = Math.PI / 2; this.want = null; this.inv = 1; this.dash = 0; this.shedCd = 0; this.mouth = 0;
    this.segs = [0, 0, 0, 0]; this.gun = [0, 0, 0, 0];
    this.trail = []; for (let i = 400; i > 0; i--) this.trail.push([this.x - i * DS, this.z]);
    this.husks = []; this.foes = []; this.shots = []; this.food = []; this.drops = [];
    this.fx = {}; this.combo = 0; this.comboT = 0; this.eaten = 0; this.kills = 0; this.foodT = 0; this.free = false; this.dropWave = 0;
    this.queue = []; this.waveT = 0; this.waveLen = 1; this.active = false; this.ev = []; this.sheds = 0; this.longest = 4; this.id = 0; this.hitBy = {}; this.mod = null; this.saved = 0;
  }
  rnd() { this.s = (this.s + 0x6D2B79F5) >>> 0; let t = this.s; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }
  up(k) { return this.ups[k] || 0; }
  emit(k, d = {}) { this.ev.push({ k, ...d }); }
  get speed() { return 5.6 * (1 + .1 * this.up('slick')) * (this.fx.frenzy ? 1.35 : 1) * (this.dash > 0 ? 1.45 : 1); }
  get turn() { return 4.3 * (1 + .15 * this.up('slick')) * (this.dash > 0 ? 1.2 : 1); }
  get bite() { return this.fx.frenzy ? 999 : 3 + 3 * this.up('jaw'); }
  // Ramming: your weight is the weapon, and your tail is the armor.
  get ram() { return 8 + .5 * Math.min(this.segs.length, 24) + 5 * this.up('jaw'); }
  get armored() { return this.segs.length > 3; }
  get keepLen() { return 3 + 3 * this.up('keep'); }
  get canShed() { return this.shedCd <= 0 && this.segs.length >= this.keepLen + 3; }

  // Position d units behind the head, along the path it took.
  at(d) {
    const T = this.trail, n = T.length, l = T[n - 1], off = hyp(this.x - l[0], this.z - l[1]);
    if (d <= off) { const k = off ? d / off : 0; return [this.x + (l[0] - this.x) * k, this.z + (l[1] - this.z) * k]; }
    const f = (d - off) / DS, i = Math.min(n - 2, Math.floor(f)), k = Math.min(1, f - i), a = T[n - 1 - i], b = T[n - 2 - i];
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
  }
  segPos(i) { return this.at((i + 1) * SEG); }

  startWave() {
    const n = ++this.wave, boss = n % 5 === 0, q = []; this.free = !!this.up('phase'); this.dropWave = 0;
    const holes = [...HOLES.keys()].sort(() => this.rnd() - .5).slice(0, Math.min(6, 1 + Math.ceil(n / 2)));
    let budget = boss ? 10 + n * 2 : 8 + n * (n < 3 ? 4.5 : 11); const len = boss ? 40 : 17 + n * 1.6, big = [];
    if (n === 2) big.push('bug'); if (n === 3) big.push('bug', 'slime', 'bug');
    if (n > 3) { let b = budget * .62; while (b > 4) { const k = this.rnd() < .55 ? 'bug' : 'slime'; big.push(k); b -= FOES[k].cost; } }
    for (const k of big) budget -= FOES[k].cost;
    this.mod = !boss && n > 2 && this.rnd() < .6 ? Object.keys(MODS)[Math.floor(this.rnd() * 3)] : null;
    if (this.mod === 'swarm') { big.length = 0; budget = 10 + n * 5; }
    if (n > 2 && !boss) for (let i = 0, c = 1 + Math.floor(n / 4); i < c; i++) q.push({ t: 4 + i * 5 + this.rnd() * 4, k: 'thief', h: holes[Math.floor(this.rnd() * holes.length)] });
    const elite = n > 5 ? Math.min(.45, (n - 5) * .08) : 0;
    big.forEach((k, i) => q.push({ t: 3 + (i + .3 * this.rnd()) / big.length * (len - 5), k, h: holes[i % holes.length], elite: this.rnd() < elite }));
    const packs = Math.max(1, Math.round(Math.max(4, budget) / 4));
    for (let p = 0, left = Math.max(4, Math.round(budget)); p < packs && left > 0; p++) {
      const c = Math.min(left, p === packs - 1 ? left : 4), t = 1 + p / packs * (len - 4), h = holes[Math.floor(this.rnd() * holes.length)];
      for (let i = 0; i < c; i++) q.push({ t: t + i * .32, k: 'spider', h }); left -= c;
    }
    if (boss) q.push({ t: 1.5, k: n % 10 ? 'boss' : 'rival', h: holes[0] });
    q.sort((a, b) => a.t - b.t); this.queue = q; this.total = q.length; this.waveT = 0; this.waveLen = len; this.active = true;
    this.emit('wave', { n, boss: boss ? (n % 10 ? 'boss' : 'rival') : null, holes, mod: this.mod });
  }
  spawn(k, x, z, elite = false) {
    const f = FOES[k], g = 1 + .24 * Math.max(0, this.wave - 1), hp = (f.hp <= 3 ? Math.min(3, f.hp * (1 + .1 * Math.max(0, this.wave - 4))) : f.hp * g) * (elite ? 2.2 : 1) * (k === 'boss' ? (this.wave > 5 ? 1.25 : .8) : 1);
    const e = { id: ++this.id, k, x, z, hp, max: hp, r: f.r * (elite ? 1.2 : 1), spd: f.spd * (.92 + this.rnd() * .16) * (1 + .015 * this.wave), a: Math.atan2(-x, -z), slow: 0, chill: 0, cd: 0, kx: 0, kz: 0, age: 0, hit: 0, eat: 0, elite, act: 0, call: 6, ph: this.rnd() * 9, touch: 0, chewing: false };
    if (k === 'rival') { e.mode = 'circle'; e.think = 5; e.tail = 0; e.dir = this.rnd() < .5 ? 1 : -1; e.trail = []; for (let i = 0; i < 260; i++) e.trail.push([x + x / RX * (26 - i * .1), z + z / RX * (26 - i * .1)]); for (let i = 1; i <= 22; i++) e.body = [...(e.body || []), e.trail[259 - i * 8]]; }
    this.foes.push(e); return e;
  }

  shed() {
    if (!this.canShed || this.over) return false;
    const keep = this.keepLen, hpMul = 1 + .6 * this.up('hide'), list = [];
    for (let i = keep; i < this.segs.length; i++) {
      const [x, z] = this.segPos(i), hp = (5 + this.wave * .7) * hpMul;
      list.push({ x, z, el: this.segs[i], hp, max: hp, cd: this.rnd() * .6, mult: 1, run: 1, hit: 0, dead: false });
    }
    for (let i = 0; i < list.length;) { let j = i; while (j < list.length && list[j].el === list[i].el) j++; const run = j - i; for (let q = i; q < j; q++) { list[q].run = run; list[q].mult = list[i].el ? 1 + .25 * (Math.min(run, 5) - 1) : 1; } i = j; }
    const path = []; const d0 = keep * SEG + .3, d1 = this.segs.length * SEG + .3; for (let d = d0; d <= d1; d += SEG / 4) path.push(this.at(d));
    const bestRun = Math.max(0, ...list.filter(s => s.el).map(s => s.run)), husk = { id: ++this.id, segs: list, path, born: this.t, life: 55, dirty: true };
    this.husks.push(husk); this.segs.length = keep; this.gun.length = keep; this.shedCd = .7; this.dash = .55; this.inv = Math.max(this.inv, .6); this.sheds++;
    this.emit('shed', { husk, n: list.length, run: bestRun });
    const nv = this.up('nova');
    if (nv) { for (const e of this.foes) { for (let i = 0; i < list.length; i += 2) { const s = list[i], d = this.near(e, s.x, s.z); if (d < 2.1 + nv * .3) { this.push(e, s.x, s.z, 9); this.damage(e, 4 * nv, 'nova'); break; } } } this.emit('nova', { list }); }
    return true;
  }
  // Gap from a point to the closest part of an enemy. Long enemies can be hit anywhere along the body.
  near(e, x, z) {
    let d = hyp(e.x - x, e.z - z) - e.r; this.nx = e.x; this.nz = e.z;
    if (e.body) for (const b of e.body) { const q = hyp(b[0] - x, b[1] - z) - .75; if (q < d) { d = q; this.nx = b[0]; this.nz = b[1]; } }
    return d;
  }
  push(e, x, z, f) { if (e.k === 'rival') return; const d = hyp(e.x - x, e.z - z) || 1, m = e.k === 'boss' ? .15 : e.k === 'slime' ? .6 : 1; e.kx += (e.x - x) / d * f * m; e.kz += (e.z - z) / d * f * m; }

  damage(e, n, by) {
    if (e.hp <= 0) return; e.hp -= n; e.hit = .12; if (n >= 1.4) this.emit('dmg', { x: e.x, z: e.z, n: Math.round(n), by });
    if (e.hp <= 0) this.kill(e, by);
  }
  kill(e, by) {
    if (by === 'ram') by = 'bite';
    e.hp = 0; e.dead = true; this.kills++; const f = FOES[e.k], ate = by === 'bite';
    if (ate) { this.combo++; this.comboT = 4.5; this.eaten++; const lv = this.up('leech'); if (lv && this.eaten % (lv > 1 ? 10 : 15) === 0) this.heal(); }
    const pts = Math.round(f.score * (e.elite ? 2 : 1) * (1 + Math.min(20, this.combo) * .1)); this.score += pts;
    this.emit('kill', { foe: e, by, pts, combo: this.combo });
    if (e.egg) { this.eggs++; this.saved++; this.emit('eggback', { x: e.x, z: e.z }); }
    if (e.k === 'slime') for (let i = 0; i < 3; i++) { const a = this.rnd() * TAU, b = this.spawn('blob', e.x + Math.cos(a) * .6, e.z + Math.sin(a) * .6); b.kx = Math.cos(a) * 5; b.kz = Math.sin(a) * 5; }
    if (ate && f.hp > 3) this.grow(PLAIN);
    if (BIG[e.k]) { this.drop('meat', e.x, e.z); for (let i = 0; i < 5; i++) this.addFood(e.x + this.rnd() * 5 - 2.5, e.z + this.rnd() * 5 - 2.5); }
    else if (this.dropWave < 2 && this.rnd() < (f.hp <= 3 ? .035 : .14)) { this.dropWave++; const p = this.hp < this.maxHp ? ['frenzy', 'ghost', 'chill', 'feast', 'meat', 'meat'] : ['frenzy', 'ghost', 'chill', 'feast']; this.drop(p[Math.floor(this.rnd() * p.length)], e.x, e.z); }
  }
  drop(k, x, z) { const m = Math.max(1, hyp(x / (RX - 1.5), z / (RZ - 1.5))); this.drops.push({ k, x: x / m, z: z / m, life: 14, age: 0 }); }
  heal() { if (this.hp < this.maxHp) { this.hp++; this.emit('heal'); } }
  grow(el) { if (this.segs.length >= 60) return; this.segs.splice(0, 0, el); this.gun.splice(0, 0, .3); this.longest = Math.max(this.longest, this.segs.length); this.emit('grow', { el }); }
  hurt(why) {
    if (this.inv > 0 || this.fx.frenzy || this.over) return false;
    if (this.free && (why === 'skin' || why === 'self')) { this.free = false; this.inv = 1; this.emit('slip'); return true; }
    this.hp--; this.inv = 1.9; this.combo = 0; this.hitBy[why] = (this.hitBy[why] || 0) + 1; this.emit('hurt', { why }); if (this.hp <= 0) this.end(why); return true;
  }
  end(why) { this.over = true; this.why = why; this.emit('over', { why }); }

  addFood(x, z) {
    if (x === undefined) for (let i = 0; i < 24; i++) {
      const a = this.rnd() * TAU, q = Math.sqrt(.12 + this.rnd() * .7); x = Math.cos(a) * q * (RX - 1.2); z = Math.sin(a) * q * (RZ - 1.2);
      if (hyp(x, z) > 3 && hyp(x - this.x, z - this.z) > 2.5 && !this.husks.some(h => h.segs.some(s => !s.dead && hyp(s.x - x, s.z - z) < 1.3)) && !this.food.some(f => hyp(f.x - x, f.z - z) < 1.6)) break;
    }
    const m = Math.max(1, hyp(x / (RX - 1.2), z / (RZ - 1.2))); x /= m; z /= m;
    const el = 1 + Math.floor(this.rnd() * (this.up('storm') ? 4 : 3)); this.food.push({ x, z, el, age: 0, id: ++this.id });
  }
  take(id) {
    this.ups[id] = this.up(id) + 1; this.order.push(id);
    if (id === 'heart') { this.maxHp++; this.hp = this.maxHp; }
    if (id === 'clutch') { this.eggs += 2; this.maxEggs = Math.max(this.maxEggs, this.eggs); }
    this.emit('mutate', { id });
  }
  offers() {
    const pool = Object.keys(MUTATIONS).filter(k => this.up(k) < MUTATIONS[k].max && (!MUTATIONS[k].needs || this.up(MUTATIONS[k].needs)) && !(k === 'heart' && this.maxHp >= 6)), out = [];
    while (out.length < 3 && pool.length) { let t = pool.reduce((a, k) => a + MUTATIONS[k].w, 0) * this.rnd(), i = 0; while ((t -= MUTATIONS[pool[i]].w) > 0 && i < pool.length - 1) i++; out.push(pool.splice(i, 1)[0]); }
    return out;
  }
  power(k) {
    const p = POWERS[k]; if (p.time) this.fx[k] = p.time;
    if (k === 'meat') this.heal(); if (k === 'feast') { const el = 1 + Math.floor(this.rnd() * (this.up('storm') ? 4 : 3)); for (let i = 0; i < 6; i++) this.grow(el); }
    this.emit('power', { id: k });
  }

  fire(el, x, z, mult, live) {
    const g = GUNS[el], range = g.range * (el === THORN ? 1 + .25 * this.up('barb') : 1); let best = null, bd = range, bx = 0, bz = 0;
    for (const e of this.foes) { if (e.dead || e.age < .4) continue; const d = this.near(e, x, z); if (d < bd) { bd = d; best = e; bx = this.nx; bz = this.nz; } }
    if (!best) return .15;
    const dmg = g.dmg * mult * (1 + .06 * (this.wave - 1)) * (el === FIRE ? 1 + .5 * this.up('ember') : el === FROST ? 1 + .5 * this.up('rime') : 1);
    if (el === STORM) {
      let from = [x, z], cur = best, jumps = 2 + 2 * this.up('arc'); const hit = new Set(), pts = [[x, z]];
      while (cur && jumps-- >= 0) { hit.add(cur); from = cur === best ? [bx, bz] : [cur.x, cur.z]; pts.push(from); this.damage(cur, dmg, 'storm'); let n = null, nd = 3.6; for (const e of this.foes) { if (e.dead || hit.has(e)) continue; const d = hyp(e.x - from[0], e.z - from[1]); if (d < nd) { nd = d; n = e; } } cur = n; }
      this.emit('zap', { pts });
    } else {
      const lead = bd / g.speed, tx = bx + (best.vx || 0) * lead, tz = bz + (best.vz || 0) * lead, d = hyp(tx - x, tz - z) || 1;
      this.shots.push({ x, z, vx: (tx - x) / d * g.speed, vz: (tz - z) / d * g.speed, el, dmg, life: (range + 2) / g.speed, pierce: el === THORN ? this.up('barb') : 0, hit: new Set() }); this.emit('shot', { el, x, z });
    }
    return g.cd * (live ? 2.1 : 1) / (1 + .2 * this.up('rapid')) * (.92 + this.rnd() * .16);
  }

  step(dt) {
    if (this.over) return; this.t += dt; this.waveT += this.active ? dt : 0;
    for (const k of ['inv', 'dash', 'shedCd', 'comboT', 'mouth']) this[k] = Math.max(0, this[k] - dt); if (!this.comboT) this.combo = 0;
    for (const k in this.fx) { this.fx[k] -= dt; if (this.fx[k] <= 0) { delete this.fx[k]; this.emit('fxend', { id: k }); if (k !== 'chill') this.inv = Math.max(this.inv, .8); } }
    this.moveWorm(dt); this.feed(dt); this.guns(dt); this.moveShots(dt); this.moveFoes(dt); this.rotHusks(dt);
    this.foes = this.foes.filter(e => !e.dead);
    if (this.active) {
      while (this.queue.length && this.queue[0].t <= this.waveT) { const q = this.queue.shift(), h = HOLES[q.h]; this.emit('spawn', { foe: this.spawn(q.k, h.x + this.rnd() - .5, h.z + this.rnd() - .5, q.elite) }); }
      if (!this.queue.length && !this.foes.length && !this.over) { this.active = false; const bonus = this.eggs * 50 + this.wave * 50; this.score += bonus; if (this.wave === LAST_WAVE) this.won = true; this.shots.length = 0; this.emit('clear', { n: this.wave, bonus }); }
    }
  }
  moveWorm(dt) {
    if (this.want !== null) { const d = wrap(this.want - this.a), m = this.turn * dt; this.a += clamp(d, -m, m); }
    this.x += Math.sin(this.a) * this.speed * dt; this.z += Math.cos(this.a) * this.speed * dt;
    const rx = RX - .9, rz = RZ - .9, f = hyp(this.x / rx, this.z / rz);
    if (f > 1) { this.x /= f; this.z /= f; this.slide(this.x / rx / rx, this.z / rz / rz, dt); }
    const n = hyp(this.x, this.z), nr = NEST_R + .55; if (n < nr) { const nx = this.x / n, nz = this.z / n; this.x = nx * nr; this.z = nz * nr; this.slide(-nx, -nz, dt); }
    this.a = wrap(this.a);
    let l = this.trail[this.trail.length - 1], d = hyp(this.x - l[0], this.z - l[1]);
    while (d >= DS) { const k = DS / d; l = [l[0] + (this.x - l[0]) * k, l[1] + (this.z - l[1]) * k]; this.trail.push(l); d = hyp(this.x - l[0], this.z - l[1]); }
    if (this.trail.length > 1400) this.trail.splice(0, 700);
    if (this.fx.ghost || this.fx.frenzy) return;
    for (const h of this.husks) for (const s of h.segs) if (!s.dead && hyp(s.x - this.x, s.z - this.z) < .74) { if (this.inv <= 0 && this.hurt('skin')) this.breakSeg(h, s, false); return; }
    for (let i = 6; i < this.segs.length; i++) { const p = this.segPos(i); if (hyp(p[0] - this.x, p[1] - this.z) < .56) { this.hurt('self'); return; } }
  }
  // Turn along a wall instead of stopping dead. (nx,nz) points into the wall.
  slide(nx, nz, dt) { const L = hyp(nx, nz); nx /= L; nz /= L; const dx = Math.sin(this.a), dz = Math.cos(this.a), into = dx * nx + dz * nz; if (into <= 0) return; const tx = -nz, tz = nx, s = dx * tx + dz * tz >= 0 ? 1 : -1, t = Math.atan2(tx * s, tz * s), d = wrap(t - this.a); this.a += clamp(d, -9 * dt, 9 * dt); }
  feed(dt) {
    this.foodT -= dt; if (this.foodT <= 0) { const rush = this.active && this.mod === 'rush'; this.foodT = rush ? .55 : this.active ? 1.7 : 1.2; if (this.food.length < (rush ? 14 : 6)) this.addFood(); }
    for (const f of this.food) { f.age += dt; const d = hyp(f.x - this.x, f.z - this.z); if (d < 2) this.mouth = Math.max(this.mouth, .15); if (d < .98) { f.eaten = true; this.score += 5; this.grow(f.el); if (this.rnd() < .35 * this.up('gut')) this.grow(f.el); this.emit('eat', { el: f.el, x: f.x, z: f.z }); } }
    this.food = this.food.filter(f => !f.eaten);
    for (const p of this.drops) { p.age += dt; p.life -= dt; if (hyp(p.x - this.x, p.z - this.z) < 1.15) { p.life = 0; this.power(p.k); } } this.drops = this.drops.filter(p => p.life > 0);
  }
  guns(dt) {
    if (!this.foes.length) return;
    for (let i = 0; i < this.segs.length; i++) if (this.segs[i] && (this.gun[i] -= dt) <= 0) { const p = this.segPos(i); this.gun[i] = this.fire(this.segs[i], p[0], p[1], 1, true); }
    for (const h of this.husks) for (const s of h.segs) if (!s.dead && s.el && (s.cd -= dt) <= 0) s.cd = this.fire(s.el, s.x, s.z, s.mult, false);
  }
  moveShots(dt) {
    for (const s of this.shots) {
      s.x += s.vx * dt; s.z += s.vz * dt; s.life -= dt;
      for (const e of this.foes) {
        if (e.dead || s.hit.has(e) || this.near(e, s.x, s.z) > .2) continue; s.hit.add(e); this.emit('hit', { el: s.el, x: s.x, z: s.z });
        if (s.el === FROST) { e.slow = 2 + .8 * this.up('rime'); }
        if (s.el === FIRE) { const R = 1.3 + .3 * this.up('ember'); for (const o of this.foes) if (!o.dead && this.near(o, s.x, s.z) < R) this.damage(o, o === e ? s.dmg : s.dmg * .6, 'fire'); } else this.damage(e, s.dmg, s.el === FROST ? 'frost' : 'thorn');
        if (s.pierce-- <= 0) { s.life = 0; break; }
      }
    }
    this.shots = this.shots.filter(s => s.life > 0);
  }
  moveFoes(dt) {
    const F = this.foes, chill = this.fx.chill > 0;
    for (const e of F) {
      if (e.dead) continue; e.age += dt; e.hit = Math.max(0, e.hit - dt); e.slow = Math.max(0, e.slow - dt); e.touch = Math.max(0, e.touch - dt); e.cd = Math.max(0, e.cd - dt); e.chewing = false; e.stop = false;
      if (e.k === 'rival') { this.moveRival(e, dt, chill); if (this.over) return; continue; }
      const base = FOES[e.k]; let tx = 0, tz = 0;
      if (e.egg) { tx = e.home.x; tz = e.home.z; if (hyp(tx - e.x, tz - e.z) < 1) { e.dead = true; this.emit('escaped', { x: e.x, z: e.z }); this.checkNest(); if (this.over) return; continue; } }
      if (e.k === 'boss') {
        e.call -= chill ? 0 : dt; if (e.call <= 0) { e.call = e.hp < e.max / 2 ? 5.5 : 8; e.act = 1.1; const n = 3 + Math.floor(this.wave / 5); for (let i = 0; i < n; i++) { const a = i / n * TAU, b = this.spawn('spider', e.x + Math.cos(a) * 1.6, e.z + Math.sin(a) * 1.6); b.kx = Math.cos(a) * 6; b.kz = Math.sin(a) * 6; } this.emit('call', { foe: e }); }
        e.act = Math.max(0, e.act - dt); if (Math.floor((e.age + 3) / 6) % 2) { tx = this.x; tz = this.z; }
      }
      const dx = tx - e.x, dz = tz - e.z, d = hyp(dx, dz) || 1; let sp = e.spd * (e.slow ? .45 : 1) * (chill ? 0 : 1) * (e.act > 0 ? .1 : 1) * (e.egg ? .8 : 1);
      if (e.k === 'boss' && (tx || tz)) sp *= 1.55;
      const wob = e.k === 'spider' || e.k === 'thief' ? Math.sin(e.age * 3 + e.ph) * .55 : Math.sin(e.age * 1.2 + e.ph) * .18; let ux = dx / d, uz = dz / d; const c = Math.cos(wob), s = Math.sin(wob); let vx = (ux * c - uz * s) * sp, vz = (ux * s + uz * c) * sp;
      const nd = hyp(e.x, e.z);
      if (nd < NEST_R + e.r * .6 && !e.egg) {
        vx = vz = 0; e.stop = true; if (!chill && this.eggs > 0) { e.eat += dt; e.chewing = true; }
        if (e.eat > (e.k === 'boss' ? 3.4 : e.k === 'thief' ? .8 : 1.5) && this.eggs > 0) { e.eat = 0; this.eggs--; if (e.k === 'thief') { e.egg = true; e.home = HOLES.reduce((a, b) => hyp(b.x - e.x, b.z - e.z) < hyp(a.x - e.x, a.z - e.z) ? b : a); this.emit('stolen', { foe: e }); continue; } this.emit('egg', { x: e.x, z: e.z, left: this.eggs }); if (e.k !== 'boss') { e.dead = true; this.emit('burrow', { foe: e }); } this.checkNest(); if (this.over) return; continue; }
      }
      let blocked = null, bh = null;
      for (const h of this.husks) { for (const q of h.segs) { if (q.dead) continue; const ax = e.x - q.x, az = e.z - q.z, r = e.r * .8 + .42; if (Math.abs(ax) < r && Math.abs(az) < r) { const g = hyp(ax, az) || .01; if (g < r) { e.x += ax / g * (r - g); e.z += az / g * (r - g); const into = -(vx * ax + vz * az) / g; if (into > 0) { vx += ax / g * into; vz += az / g * into; if (!blocked) { blocked = q; bh = h; } } } } } }
      if (blocked && !chill) { vx *= .55; vz *= .55; e.chewing = true; if (e.cd <= 0) { e.cd = base.every; blocked.hp -= base.chew * (e.elite ? 1.6 : 1); blocked.hit = .15; this.emit('chew', { x: blocked.x, z: blocked.z }); if (blocked.hp <= 0) this.breakSeg(bh, blocked, true); } }
      e.vx = vx; e.vz = vz; e.x += (vx + e.kx) * dt; e.z += (vz + e.kz) * dt; const dk = Math.exp(-6 * dt); e.kx *= dk; e.kz *= dk;
      if (hyp(vx, vz) > .15) e.a += clamp(wrap(Math.atan2(vx, vz) - e.a), -7 * dt, 7 * dt); else if (e.stop) e.a += clamp(wrap(Math.atan2(-e.x, -e.z) - e.a), -7 * dt, 7 * dt);
      // the living body: it blocks, and big ones tear pieces off the tail
      if (!this.fx.ghost && !this.fx.frenzy) for (let i = 1; i < this.segs.length; i++) { const p = this.segPos(i), ax = e.x - p[0], az = e.z - p[1], r = e.r * .8 + .4; if (Math.abs(ax) > r || Math.abs(az) > r) continue; const g = hyp(ax, az) || .01; if (g < r) { e.x += ax / g * (r - g); e.z += az / g * (r - g); if (base.chew > 1 && e.cd <= 0 && !chill && this.segs.length > 3 && i > 2) { e.cd = 1.3; this.segs.pop(); this.gun.pop(); this.emit('torn', { x: p[0], z: p[1] }); } break; } }
      // the mouth
      const hd = hyp(e.x - this.x, e.z - this.z); if (hd < e.r + 1.5) this.mouth = Math.max(this.mouth, .12);
      if (hd < e.r + .68 && e.touch <= 0 && e.age > .3) {
        if (e.hp <= this.bite) { this.emit('chomp', { foe: e }); this.kill(e, 'bite'); }
        else {
          e.touch = .7; e.cd = Math.max(e.cd, 1.3); const n = this.ram, paid = !BIG[e.k] && this.armored, tail = this.segPos(this.segs.length - 1); this.push(e, this.x, this.z, 15);
          if (paid) { this.segs.pop(); this.gun.pop(); } else this.hurt(BIG[e.k] ? e.k : 'short');
          this.emit('ram', { foe: e, paid, n, x: this.x, z: this.z, tx: tail[0], tz: tail[1] }); this.damage(e, n, 'ram'); if (this.over) return;
        }
      }
    }
    for (let i = 0; i < F.length; i++) for (let j = i + 1; j < F.length; j++) { const a = F[i], b = F[j]; if (a.body || b.body) continue; const r = (a.r + b.r) * .85, dx = b.x - a.x, dz = b.z - a.z; if (Math.abs(dx) > r || Math.abs(dz) > r) continue; const d = hyp(dx, dz) || .01; if (d < r) { const p = (r - d) / 2, wa = b.r / (a.r + b.r) * 2, wb = 2 - wa; a.x -= dx / d * p * wa; a.z -= dz / d * p * wa; b.x += dx / d * p * wb; b.z += dz / d * p * wb; } }
  }
  // Out of eggs only counts once no thief is still carrying one.
  checkNest() { if (this.eggs <= 0 && !this.foes.some(e => e.egg && !e.dead)) this.end('nest'); }
  moveRival(e, dt, chill) {
    e.tail = Math.max(0, e.tail - dt); e.think -= chill ? 0 : dt; const n = hyp(e.x, e.z) || 1;
    if (e.think <= 0) { e.mode = e.mode !== 'circle' ? 'circle' : this.rnd() < .5 ? 'hunt' : 'nest'; e.think = { circle: 4.5, hunt: 3.4, nest: 8 }[e.mode]; if (e.mode === 'circle') e.dir = this.rnd() < .5 ? 1 : -1; else this.emit('call', { foe: e }); }
    const want = e.mode === 'hunt' ? Math.atan2(this.x - e.x, this.z - e.z) : e.mode === 'nest' ? Math.atan2(-e.x, -e.z) : Math.atan2(e.x, e.z) + e.dir * (Math.PI / 2 + (n - 7) * .28), sp = e.spd * (chill ? 0 : 1) * (e.slow ? .7 : 1) * (e.mode === 'hunt' ? 1.4 : 1) * (e.crush ? .45 : 1), m = 2.3 * dt * (chill ? 0 : 1);
    e.a += clamp(wrap(want - e.a), -m, m); e.x += Math.sin(e.a) * sp * dt; e.z += Math.cos(e.a) * sp * dt; const f = hyp(e.x / (RX - 1), e.z / (RZ - 1)); if (f > 1 && e.age > 3) { e.x /= f; e.z /= f; }
    const q = hyp(e.x, e.z), nr = NEST_R + .9; if (q < nr) { e.x *= nr / q; e.z *= nr / q; if (e.mode === 'nest' && this.eggs > 0) { this.eggs--; e.mode = 'circle'; e.think = 6; this.emit('egg', { x: e.x, z: e.z, left: this.eggs }); this.checkNest(); if (this.over) return; } }
    const T = e.trail; let l = T[T.length - 1], d = hyp(e.x - l[0], e.z - l[1]); while (d >= .1) { const k = .1 / d; l = [l[0] + (e.x - l[0]) * k, l[1] + (e.z - l[1]) * k]; T.push(l); d = hyp(e.x - l[0], e.z - l[1]); } if (T.length > 700) T.splice(0, 300);
    const len = 8 + Math.round(14 * e.hp / e.max); e.body = []; for (let i = 1; i <= len; i++) e.body.push(T[Math.max(0, T.length - 1 - i * 8)]);
    e.crush = false; if (!chill) for (const h of this.husks) for (const s of h.segs) if (!s.dead && hyp(s.x - e.x, s.z - e.z) < 1.35) { e.crush = true; s.hp -= 26 * dt; s.hit = .1; if (this.rnd() < dt * 6) this.emit('chew', { x: s.x, z: s.z }); if (s.hp <= 0) this.breakSeg(h, s, true); }
    const tip = e.body[len - 1], td = hyp(tip[0] - this.x, tip[1] - this.z), fr = this.fx.frenzy; if (td < 2.4) this.mouth = Math.max(this.mouth, .12);
    if ((td < 1.4 || fr && this.near(e, this.x, this.z) < .6) && e.tail <= 0) { e.tail = .45; this.grow(PLAIN); this.emit('chomp', { foe: e, tail: true }); this.damage(e, Math.min(40, this.ram * 1.5), 'tail'); if (e.dead) return; }
    if (!fr) { for (let i = 0; i < len - 3; i++) if (hyp(e.body[i][0] - this.x, e.body[i][1] - this.z) < 1.02) { this.hurt('rival'); break; } if (hyp(e.x - this.x, e.z - this.z) < e.r + .6 && e.touch <= 0) { e.touch = .8; this.hurt('rival'); this.emit('ram', { foe: e, paid: false, n: this.ram, x: this.x, z: this.z }); this.damage(e, this.ram, 'ram'); } }
  }
  breakSeg(h, s, chewed, old) {
    if (s.dead) return; s.dead = true; h.dirty = true; this.emit('break', { x: s.x, z: s.z, el: s.el, chewed, old }); const r = this.up('rot');
    if (r && chewed) { this.emit('rot', { x: s.x, z: s.z }); for (const e of this.foes) if (!e.dead && this.near(e, s.x, s.z) < 2.1) { this.damage(e, 4 * r, 'rot'); this.push(e, s.x, s.z, 5); } }
  }
  rotHusks(dt) {
    for (const h of this.husks) { if (this.active) h.life -= dt; for (const s of h.segs) s.hit = Math.max(0, s.hit - dt); if (h.life <= 0) { const s = h.segs.find(q => !q.dead); if (s) { h.life = .12; this.breakSeg(h, s, false, true); } } }
    this.husks = this.husks.filter(h => h.segs.some(s => !s.dead) || (h.gone = true, this.emit('huskgone', { husk: h }), false));
  }
}
