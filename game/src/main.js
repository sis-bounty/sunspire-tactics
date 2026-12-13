// SUNSPIRE TACTICS — an original turn-based tactics game.
// Four heroes of the Dawn Banner cross three bright battle maps to defeat
// the Cinder Horde and its Pyre King. Every unit acts in initiative order:
// move on blue tiles, strike enemies inside your range, spend a signature
// ability, use forests and hills, and watch for counterattacks.
// Mouse: click tiles, enemies, allies and buttons.
// Keyboard: arrows/WASD move the cursor, Enter confirms, 1 ability,
// Space waits, Tab inspects the next hero, M mutes, R restarts a map.

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const W = 1280, H = 720;
const COLS = 10, ROWS = 7, TILE = 76;
const BX = 26, BY = 82;                 // board origin
const PX = 806, PW = 448;               // right panel
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot') || '';
let seed = Number(params.get('seed') || 7) >>> 0;
function rng() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
function rand(a, b) { return a + rng() * (b - a); }
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function dist(a, b) { return Math.abs(a.x - b.x) + Math.abs(a.y - b.y); }
function key(x, y) { return x + ',' + y; }
function tileCenter(x, y) { return { x: BX + x * TILE + TILE / 2, y: BY + y * TILE + TILE / 2 }; }

// ---------------------------------------------------------------- terrain
// . grass   R road   F forest (+defense)   H hill (+attack)   W water
// B bridge  # stone wall (blocked)         S sun shrine (heals its holder)
const TERRAIN = {
  '.': { name: 'Meadow', def: 0 },
  'R': { name: 'Old Road', def: 0 },
  'F': { name: 'Pine Forest', def: 2 },
  'H': { name: 'Sunny Hill', def: 1, atk: 2 },
  'W': { name: 'River', def: 0, blocked: true },
  'B': { name: 'Wooden Bridge', def: 0 },
  '#': { name: 'Stone Wall', def: 0, blocked: true },
  'S': { name: 'Sun Shrine', def: 1, heal: 5 },
};

const MAPS = [
  {
    name: '1 · Meadow Gate', goal: 'Defeat the Cinder patrol!',
    rows: [
      '..F....F..',
      '.RRR..F...',
      '..R.F..H..',
      'RRRRRRRRR.',
      '..R..F....',
      '.F..H..F..',
      '....S.....',
    ],
    heroes: [[1, 3], [0, 2], [0, 4], [1, 5]],
    foes: [['imp', 7, 2], ['imp', 8, 4], ['spitter', 9, 3], ['brute', 8, 3], ['imp', 7, 5]],
  },
  {
    name: '2 · River Ford', goal: 'Cross the river. Break the hex line!',
    rows: [
      '..F.W..F..',
      '.H..W...F.',
      '....W.H...',
      'RRR.BRRR..',
      '..F.W..F..',
      '.F..W.S...',
      '....W..H..',
    ],
    heroes: [[1, 3], [0, 2], [0, 4], [1, 5]],
    foes: [['imp', 6, 3], ['spitter', 8, 2], ['shaman', 9, 4], ['brute', 7, 4], ['imp', 6, 5], ['spitter', 9, 1]],
  },
  {
    name: '3 · Sunspire Keep', goal: 'Slay the PYRE KING!',
    rows: [
      '.F..##..F.',
      '....#S....',
      '.H......H.',
      'RRR....RRR',
      '..F....F..',
      '.F..HH..F.',
      '....SS....',
    ],
    heroes: [[1, 3], [0, 2], [0, 4], [1, 5]],
    foes: [['king', 8, 3], ['brute', 7, 2], ['shaman', 9, 5], ['spitter', 9, 1], ['imp', 6, 4], ['imp', 6, 2], ['brute', 7, 5]],
  },
];

// ------------------------------------------------------------------- units
const HERO_DEFS = [
  { kind: 'knight', name: 'BRAM', role: 'Knight', hp: 34, atk: 10, move: 4, range: 1, speed: 6,
    color: '#2563eb', light: '#93c5fd', ability: 'Shield Slam', abilityText: 'Range 1 · +5 dmg · STUNS the foe' },
  { kind: 'archer', name: 'WREN', role: 'Archer', hp: 24, atk: 9, move: 4, range: 3, speed: 9,
    color: '#059669', light: '#6ee7b7', ability: 'Piercing Arrow', abilityText: 'Range 4 · +4 dmg · ignores forest' },
  { kind: 'mage', name: 'SOLA', role: 'Sun Mage', hp: 22, atk: 10, move: 3, range: 3, speed: 7,
    color: '#d97706', light: '#fcd34d', ability: 'Sunfire Burst', abilityText: 'Range 3 · 3×3 blast · 9 dmg to all foes' },
  { kind: 'cleric', name: 'MIRA', role: 'Cleric', hp: 25, atk: 7, move: 4, range: 2, speed: 8,
    color: '#db2777', light: '#f9a8d4', ability: 'Dawn Heal', abilityText: 'Range 3 · heal an ally for 16' },
];
const FOE_DEFS = {
  imp:     { name: 'Cinder Imp',   hp: 16, atk: 7,  move: 4, range: 1, speed: 8, color: '#dc2626', light: '#fca5a5' },
  brute:   { name: 'Ash Brute',    hp: 30, atk: 11, move: 3, range: 1, speed: 4, color: '#7c2d12', light: '#fdba74' },
  spitter: { name: 'Ember Spitter',hp: 18, atk: 8,  move: 3, range: 3, speed: 7, color: '#ea580c', light: '#fed7aa' },
  shaman:  { name: 'Hex Shaman',   hp: 20, atk: 8,  move: 3, range: 3, speed: 6, color: '#9333ea', light: '#d8b4fe' },
  king:    { name: 'PYRE KING',    hp: 58, atk: 14, move: 3, range: 2, speed: 5, color: '#991b1b', light: '#fbbf24', boss: true },
};

let uid = 1;
function makeHero(def, x, y, saved) {
  return { id: uid++, side: 'hero', kind: def.kind, name: def.name, role: def.role,
    x, y, px: x, py: y, maxHp: def.hp + (saved?.bonusHp || 0),
    hp: saved ? clamp(saved.hp, 1, def.hp + (saved.bonusHp || 0)) : def.hp,
    atk: def.atk + (saved?.bonusAtk || 0), move: def.move + (saved?.bonusMove || 0),
    range: def.range, speed: def.speed, color: def.color, light: def.light,
    ability: def.ability, abilityText: def.abilityText, cd: 0, stun: 0,
    bonusHp: saved?.bonusHp || 0, bonusAtk: saved?.bonusAtk || 0, bonusMove: saved?.bonusMove || 0,
    flash: 0, bob: rng() * 6.28 };
}
function makeFoe(kind, x, y) {
  const d = FOE_DEFS[kind];
  return { id: uid++, side: 'foe', kind, name: d.name, role: d.boss ? 'Boss of the Cinder Horde' : 'Cinder Horde',
    x, y, px: x, py: y, maxHp: d.hp, hp: d.hp, atk: d.atk, move: d.move, range: d.range,
    speed: d.speed, color: d.color, light: d.light, boss: !!d.boss, cd: 0, stun: 0, flash: 0, bob: rng() * 6.28 };
}

// ------------------------------------------------------------------- state
const G = {
  screen: 'title',        // title | play | upgrade | victory | defeat
  mapIndex: 0, units: [], queue: [], active: null,
  moved: false, acted: false, mode: 'basic',   // basic | ability
  cursor: { x: 1, y: 3 }, hover: null, inspect: null,
  round: 1, log: [], floats: [], particles: [], shake: 0,
  busy: false, muted: false, time: 0, kills: 0, turnsTaken: 0,
  savedHeroes: null, message: '', messageT: 0, forecast: null,
};
function terrainAt(x, y) { return TERRAIN[MAPS[G.mapIndex].rows[y][x]]; }
function unitAt(x, y) { return G.units.find(u => u.hp > 0 && u.x === x && u.y === y); }
function alive(side) { return G.units.filter(u => u.hp > 0 && u.side === side); }
function say(text) {
  G.log.unshift(text); G.log = G.log.slice(0, 5);
  statusEl.textContent = text;
}
function banner(text) { G.message = text; G.messageT = 2.2; }

function startMap(index, keepHeroes) {
  G.mapIndex = index;
  const map = MAPS[index];
  const heroes = HERO_DEFS.map((d, i) =>
    makeHero(d, map.heroes[i][0], map.heroes[i][1], keepHeroes ? G.savedHeroes?.[i] : null));
  const foes = map.foes.map(([k, x, y]) => makeFoe(k, x, y));
  G.units = [...heroes, ...foes];
  G.round = 1; G.screen = 'play'; G.busy = false;
  G.floats = []; G.particles = []; G.log = [];
  say(map.name + ' — ' + map.goal);
  say('Blue tiles = move · red ring = can attack');
  buildQueue();
  nextTurn();
}
function saveHeroes(healFrac) {
  G.savedHeroes = HERO_DEFS.map((d, i) => {
    const u = G.units.find(x => x.side === 'hero' && x.kind === d.kind);
    const maxHp = d.hp + (u?.bonusHp || 0);
    return { hp: Math.min(maxHp, Math.max(6, Math.round((u?.hp || 6) + maxHp * healFrac))),
      bonusHp: u?.bonusHp || 0, bonusAtk: u?.bonusAtk || 0, bonusMove: u?.bonusMove || 0 };
  });
}
function buildQueue() {
  G.queue = G.units.filter(u => u.hp > 0)
    .sort((a, b) => b.speed - a.speed || (a.side === 'hero' ? -1 : 1) || a.id - b.id)
    .map(u => u.id);
}
function activeUnit() { return G.units.find(u => u.id === G.active && u.hp > 0); }

function nextTurn() {
  if (checkEnd()) return;
  while (G.queue.length) {
    const id = G.queue.shift();
    const u = G.units.find(x => x.id === id && x.hp > 0);
    if (!u) continue;
    G.active = u.id; G.moved = false; G.acted = false; G.mode = 'basic';
    G.cursor = { x: u.x, y: u.y }; G.inspect = u; G.forecast = null;
    const t = terrainAt(u.x, u.y);
    if (t.heal && u.hp < u.maxHp) {
      const healed = Math.min(t.heal, u.maxHp - u.hp);
      u.hp += healed; addFloat(u, '+' + healed + ' shrine', '#16a34a');
    }
    if (u.cd > 0) u.cd--;
    if (u.stun > 0) {
      u.stun--; addFloat(u, 'STUNNED — turn skipped', '#7c3aed');
      say(u.name + ' is stunned and loses the turn!');
      G.busy = true; setTimeout(() => { G.busy = false; nextTurn(); }, SHOT ? 10 : 750);
      return;
    }
    say((u.side === 'hero' ? '▶ ' : '▷ ') + u.name + "'s turn" +
        (u.side === 'hero' ? ' — move, then strike!' : ' — the horde moves…'));
    if (u.side === 'foe') { G.busy = true; setTimeout(() => enemyAct(u), 620); }
    return;
  }
  G.round++; buildQueue(); banner('ROUND ' + G.round);
  say('— Round ' + G.round + ' —');
  nextTurn();
}
function checkEnd() {
  if (G.screen !== 'play') return true;
  if (alive('foe').length === 0) {
    G.busy = false;
    if (G.mapIndex >= MAPS.length - 1) {
      G.screen = 'victory'; banner('VICTORY!');
      say('The Pyre King falls. The Sunspire shines again!');
      burst(640, 300, '#fbbf24', 90); burst(400, 360, '#38bdf8', 50); burst(880, 360, '#f472b6', 50);
      playTone(523, .16); setTimeout(() => playTone(659, .16), 140); setTimeout(() => playTone(784, .3), 280);
    } else {
      saveHeroes(0.45);
      G.screen = 'upgrade'; banner('MAP CLEARED!');
      say('Map cleared! Heroes rest (+45% HP). Choose a blessing.');
      playTone(659, .18); setTimeout(() => playTone(880, .26), 150);
    }
    return true;
  }
  if (alive('hero').length === 0) {
    G.screen = 'defeat'; G.busy = false; banner('THE BANNER FALLS…');
    say('All heroes are down. Press R to retry the map.');
    playTone(196, .4, 'sawtooth');
    return true;
  }
  return false;
}

// ---------------------------------------------------------------- movement
// Breadth-first reachability: water and walls block; allies can be passed
// through but not landed on; enemies block the path entirely.
function reachable(u) {
  const seen = new Map([[key(u.x, u.y), { x: u.x, y: u.y, cost: 0, from: null }]]);
  const frontier = [{ x: u.x, y: u.y, cost: 0 }];
  while (frontier.length) {
    const cur = frontier.shift();
    if (cur.cost >= u.move) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = cur.x + dx, y = cur.y + dy;
      if (x < 0 || y < 0 || x >= COLS || y >= ROWS || seen.has(key(x, y))) continue;
      if (terrainAt(x, y).blocked) continue;
      const occ = unitAt(x, y);
      if (occ && occ.side !== u.side) continue;
      seen.set(key(x, y), { x, y, cost: cur.cost + 1, from: key(cur.x, cur.y) });
      frontier.push({ x, y, cost: cur.cost + 1 });
    }
  }
  const out = new Map();
  for (const [k, v] of seen) if (!unitAt(v.x, v.y)) out.set(k, v);
  return out;
}
function pathTo(u, tx, ty) {
  const seen = new Map([[key(u.x, u.y), null]]);
  const q = [{ x: u.x, y: u.y }];
  while (q.length) {
    const cur = q.shift();
    if (cur.x === tx && cur.y === ty) break;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = cur.x + dx, y = cur.y + dy;
      if (x < 0 || y < 0 || x >= COLS || y >= ROWS || seen.has(key(x, y))) continue;
      if (terrainAt(x, y).blocked) continue;
      const occ = unitAt(x, y);
      if (occ && occ.side !== u.side) continue;
      seen.set(key(x, y), key(cur.x, cur.y)); q.push({ x, y });
    }
  }
  if (!seen.has(key(tx, ty))) return null;
  const path = []; let k = key(tx, ty);
  while (k) { const [x, y] = k.split(',').map(Number); path.unshift({ x, y }); k = seen.get(k); }
  return path;
}
function animateMove(u, path, done) {
  if (!path || path.length < 2) { done && done(); return; }
  G.busy = true; playTone(330, .06, 'triangle');
  let i = 1;
  const step = () => {
    const from = path[i - 1], to = path[i], t0 = performance.now();
    const tick = (now) => {
      const t = clamp((now - t0) / 130, 0, 1);
      u.px = from.x + (to.x - from.x) * t;
      u.py = from.y + (to.y - from.y) * t - Math.sin(t * Math.PI) * 0.16;
      if (t < 1) requestAnimationFrame(tick);
      else {
        u.x = to.x; u.y = to.y; u.px = to.x; u.py = to.y; i++;
        if (i < path.length) step();
        else { G.busy = false; done && done(); }
      }
    };
    requestAnimationFrame(tick);
  };
  step();
}
function heroMoveTo(u, x, y) {
  const reach = reachable(u);
  if (!reach.has(key(x, y))) return false;
  const path = pathTo(u, x, y);
  G.moved = true; G.cursor = { x, y };
  animateMove(u, path, () => {
    say(u.name + ' moves to ' + terrainAt(x, y).name + '. ' +
        (G.acted ? 'Press SPACE to wait.' : 'Now strike a red-ringed foe!'));
    maybeAutoEnd(u);
  });
  return true;
}

// ------------------------------------------------------------------ combat
function damageCalc(att, def, opts = {}) {
  let dmg = att.atk + (opts.bonus || 0);
  if (terrainAt(att.x, att.y).atk) dmg += terrainAt(att.x, att.y).atk;
  if (!opts.ignoreDef) dmg -= terrainAt(def.x, def.y).def || 0;
  return Math.max(1, Math.round(dmg));
}
function addFloat(u, text, color) {
  const c = tileCenter(u.x, u.y);
  G.floats.push({ x: c.x, y: c.y - 52, text, color, t: 0 });
}
function burst(x, y, color, n) {
  for (let i = 0; i < n; i++) {
    const a = rng() * 6.28, s = rand(40, 260);
    G.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 90,
      life: rand(.45, 1.05), t: 0, color, r: rand(2.5, 6) });
  }
}
function hitUnit(att, def, opts = {}) {
  const crit = rng() < 0.15;
  let dmg = damageCalc(att, def, opts);
  if (crit) dmg = Math.round(dmg * 1.5);
  def.hp -= dmg; def.flash = 1; G.shake = Math.max(G.shake, crit ? 9 : 5);
  const c = tileCenter(def.x, def.y);
  burst(c.x, c.y - 10, crit ? '#fbbf24' : '#ef4444', crit ? 26 : 15);
  addFloat(def, (crit ? 'CRIT ' : '') + '-' + dmg, crit ? '#d97706' : '#dc2626');
  playTone(crit ? 880 : 520, .1, 'square');
  say(att.name + ' hits ' + def.name + ' for ' + dmg + (crit ? ' — CRITICAL!' : '') +
      ' (' + Math.max(0, def.hp) + '/' + def.maxHp + ' HP)');
  if (def.hp <= 0) {
    def.hp = 0; burst(c.x, c.y, def.color, 34);
    addFloat(def, def.side === 'foe' ? 'DEFEATED!' : 'DOWN!', '#111827');
    say(def.name + (def.side === 'foe' ? ' is defeated! 💥' : ' has fallen!'));
    if (def.side === 'foe') G.kills++;
    playTone(160, .28, 'sawtooth');
  }
  return dmg;
}
function counterattack(att, def) {
  if (def.hp <= 0 || att.hp <= 0) return;
  if (dist(att, def) > def.range) return;
  const dmg = Math.max(1, Math.round(damageCalc(def, att) * 0.5));
  att.hp -= dmg; att.flash = 1;
  addFloat(att, 'counter -' + dmg, '#7c3aed');
  say(def.name + ' counterattacks for ' + dmg + '!');
  if (att.hp <= 0) { att.hp = 0; say(att.name + ' falls to the counterattack!'); if (att.side === 'foe') G.kills++; }
}
function abilityRange(u) {
  if (u.kind === 'knight') return 1;
  if (u.kind === 'archer') return 4;
  return 3; // mage + cleric
}
function targetsFor(u) {
  const r = G.mode === 'ability' && u.side === 'hero' ? abilityRange(u) : u.range;
  return G.units.filter(v => v.hp > 0 && v.id !== u.id && dist(u, v) <= r &&
    (u.kind === 'cleric' || v.side !== u.side));
}
function heroAttack(u, target) {
  if (G.acted || G.busy) return;
  const ability = G.mode === 'ability';
  if (ability && u.cd > 0) { say(u.ability + ' recharges in ' + u.cd + ' turns.'); return; }
  // Cleric: clicking an ally heals instead of attacking.
  if (u.kind === 'cleric' && target.side === 'hero') {
    const amount = ability ? 16 : 8;
    if (target.hp >= target.maxHp) { say(target.name + ' is already at full HP.'); return; }
    target.hp = Math.min(target.maxHp, target.hp + amount);
    addFloat(target, '+' + amount + ' HP', '#16a34a');
    const c = tileCenter(target.x, target.y); burst(c.x, c.y - 14, '#4ade80', 20);
    say('MIRA heals ' + target.name + ' for ' + amount + ' HP ✨');
    playTone(740, .16, 'sine');
    finishAction(u, ability); return;
  }
  if (target.side === 'hero') { say('That is an ally! Only MIRA can target allies (to heal).'); return; }
  if (ability && u.kind === 'mage') {
    // Sunfire Burst: 3x3 around the clicked tile.
    let hitAny = false;
    for (const v of alive('foe')) {
      if (Math.abs(v.x - target.x) <= 1 && Math.abs(v.y - target.y) <= 1) {
        v.hp -= 9; v.flash = 1; hitAny = true;
        addFloat(v, '-9 SUNFIRE', '#d97706');
        const c = tileCenter(v.x, v.y); burst(c.x, c.y - 10, '#f59e0b', 22);
        if (v.hp <= 0) { v.hp = 0; G.kills++; say(v.name + ' burns away in the Sunfire! 💥'); }
      }
    }
    G.shake = 10; playTone(240, .3, 'sawtooth');
    say(hitAny ? 'SOLA unleashes SUNFIRE BURST! 🔥' : 'Sunfire scorches empty ground.');
    finishAction(u, true); return;
  }
  const bonus = ability ? (u.kind === 'knight' ? 5 : u.kind === 'archer' ? 4 : 0) : 0;
  hitUnit(u, target, { bonus, ignoreDef: ability && u.kind === 'archer' });
  if (ability && u.kind === 'knight' && target.hp > 0) {
    target.stun = 1; addFloat(target, 'STUNNED!', '#7c3aed');
    say(target.name + ' is stunned by the Shield Slam!');
  }
  if (!ability || u.kind !== 'knight') counterattack(u, target);
  finishAction(u, ability);
}
function finishAction(u, usedAbility) {
  G.acted = true; G.turnsTaken++;
  if (usedAbility) u.cd = 3;
  G.mode = 'basic'; G.forecast = null;
  if (!maybeAutoEnd(u)) say(u.name + ' acted. Move with blue tiles, or SPACE to wait.');
}
function maybeAutoEnd(u) {
  if (checkEnd()) return true;
  if (G.moved && G.acted && activeUnit() === u) {
    G.busy = true;
    setTimeout(() => { G.busy = false; nextTurn(); }, SHOT ? 10 : 520);
    return true;
  }
  return false;
}
function endHeroTurn() {
  const u = activeUnit();
  if (!u || u.side !== 'hero' || G.busy || G.screen !== 'play') return;
  G.turnsTaken++;
  say(u.name + ' waits, banner held high.');
  nextTurn();
}

// ---------------------------------------------------------------- enemy AI
function enemyAct(u) {
  if (u.hp <= 0 || G.screen !== 'play') { G.busy = false; nextTurn(); return; }
  const heroes = alive('hero');
  if (!heroes.length) { G.busy = false; checkEnd(); return; }
  // Hex Shaman mends a wounded ally first.
  if (u.kind === 'shaman') {
    const hurt = alive('foe').filter(v => v.id !== u.id && v.hp < v.maxHp * 0.6)
      .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
    if (hurt && dist(u, hurt) <= 3) {
      hurt.hp = Math.min(hurt.maxHp, hurt.hp + 10);
      addFloat(hurt, '+10 hex-mend', '#9333ea');
      say('Hex Shaman mends ' + hurt.name + ' for 10 HP.');
      playTone(392, .16, 'sine');
      return finishEnemy(u);
    }
  }
  // Choose the reachable tile + target with the best expected outcome:
  // prefer a kill, then the weakest hero, then closing distance.
  const reach = reachable(u);
  reach.set(key(u.x, u.y), { x: u.x, y: u.y, cost: 0 });
  let best = null;
  for (const tile of reach.values()) {
    for (const h of heroes) {
      const d = Math.abs(tile.x - h.x) + Math.abs(tile.y - h.y);
      if (d <= u.range) {
        const dmg = damageCalc({ ...u, x: tile.x, y: tile.y }, h);
        const score = 1000 + dmg * 10 + (dmg >= h.hp ? 500 : 0) - h.hp +
          (h.kind === 'cleric' ? 25 : 0) + (terrainAt(tile.x, tile.y).def || 0) * 6 - tile.cost;
        if (!best || score > best.score) best = { tile, target: h, score };
      }
    }
  }
  if (!best) {
    // No attack in reach: advance toward the nearest hero.
    let bestTile = { x: u.x, y: u.y }, bestScore = -1e9;
    for (const tile of reach.values()) {
      const nearest = Math.min(...heroes.map(h => Math.abs(tile.x - h.x) + Math.abs(tile.y - h.y)));
      const score = -nearest * 10 + (terrainAt(tile.x, tile.y).def || 0) * 4 - tile.cost * 0.1;
      if (score > bestScore) { bestScore = score; bestTile = tile; }
    }
    best = { tile: bestTile, target: null };
  }
  const path = pathTo(u, best.tile.x, best.tile.y);
  G.busy = false;
  animateMove(u, path, () => {
    if (best.target && best.target.hp > 0) {
      if (u.boss && rng() < 0.45) {
        // Pyre King: flame slam splashes every hero beside the target.
        say('PYRE KING slams the ground in flame! 🔥');
        G.shake = 12; playTone(150, .35, 'sawtooth');
        for (const h of alive('hero')) {
          if (Math.abs(h.x - best.target.x) <= 1 && Math.abs(h.y - best.target.y) <= 1) {
            h.hp -= 8; h.flash = 1; addFloat(h, '-8 FLAME SLAM', '#dc2626');
            if (h.hp <= 0) { h.hp = 0; say(h.name + ' falls in the flames!'); }
          }
        }
      } else {
        hitUnit(u, best.target);
        counterattack(u, best.target);
      }
    } else say(u.name + ' advances through the ' + terrainAt(u.x, u.y).name + '.');
    finishEnemy(u);
  });
}
function finishEnemy(u) {
  G.busy = true;
  setTimeout(() => { G.busy = false; if (!checkEnd()) nextTurn(); }, 640);
}

// ------------------------------------------------------------------- audio
let audio = null;
function playTone(freq, dur = .12, type = 'triangle') {
  if (G.muted || SHOT) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(.12, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(.001, audio.currentTime + dur);
    o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + dur);
  } catch (e) { /* sound is a garnish, never a blocker */ }
}

// ----------------------------------------------------------------- drawing
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function text(str, x, y, size, color, align = 'left', weight = 800) {
  ctx.font = weight + ' ' + size + 'px "Trebuchet MS","Segoe UI",sans-serif';
  ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}
function drawBackground() {
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#38bdf8'); sky.addColorStop(.55, '#7dd3fc'); sky.addColorStop(1, '#bbf7d0');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
  // sun + clouds + far hills, all behind the board
  ctx.fillStyle = '#fde047'; ctx.beginPath(); ctx.arc(1218, 44, 34, 0, 6.29); ctx.fill();
  ctx.fillStyle = 'rgba(253,224,71,.35)'; ctx.beginPath(); ctx.arc(1218, 44, 52, 0, 6.29); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.9)';
  for (const [x, y, s] of [[120, 34, 1], [430, 22, .7], [760, 38, .85]]) {
    ctx.beginPath();
    ctx.ellipse(x, y, 52 * s, 17 * s, 0, 0, 6.29);
    ctx.ellipse(x + 34 * s, y + 5 * s, 38 * s, 13 * s, 0, 0, 6.29); ctx.fill();
  }
  ctx.fillStyle = '#4ade80';
  ctx.beginPath(); ctx.ellipse(180, 742, 420, 90, 0, Math.PI, 6.29); ctx.fill();
  ctx.fillStyle = '#22c55e';
  ctx.beginPath(); ctx.ellipse(1080, 748, 460, 100, 0, Math.PI, 6.29); ctx.fill();
}
function drawTopBar() {
  ctx.fillStyle = '#0f2a5c'; rr(14, 10, 1252, 60, 16); ctx.fill();
  ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 3; rr(14, 10, 1252, 60, 16); ctx.stroke();
  text('☀ SUNSPIRE TACTICS', 34, 41, 34, '#ffffff');
  const map = MAPS[G.mapIndex];
  text(map.name + '   ·   ROUND ' + G.round, 520, 41, 22, '#fde68a');
  text(map.goal, 1246, 41, 20, '#bae6fd', 'right');
}
function drawTile(x, y) {
  const px = BX + x * TILE, py = BY + y * TILE;
  const ch = MAPS[G.mapIndex].rows[y][x];
  const checker = (x + y) % 2 === 0;
  let base = checker ? '#86efac' : '#4ade80';
  if (ch === 'R' || ch === 'B') base = checker ? '#fde68a' : '#fcd34d';
  if (ch === 'W') base = checker ? '#38bdf8' : '#0ea5e9';
  if (ch === '#') base = '#94a3b8';
  if (ch === 'H') base = checker ? '#bef264' : '#a3e635';
  if (ch === 'S') base = '#fef3c7';
  ctx.fillStyle = base; rr(px + 2, py + 2, TILE - 4, TILE - 4, 10); ctx.fill();
  ctx.strokeStyle = 'rgba(21,101,52,.35)'; ctx.lineWidth = 1.5;
  rr(px + 2, py + 2, TILE - 4, TILE - 4, 10); ctx.stroke();
  const cx = px + TILE / 2, cy = py + TILE / 2;
  if (ch === 'F') {                       // pine trees
    for (const [ox, oy, s] of [[-16, 8, 1], [14, 12, .8], [0, -12, .9]]) {
      ctx.fillStyle = '#92400e'; ctx.fillRect(cx + ox - 3 * s, cy + oy + 8 * s, 6 * s, 10 * s);
      ctx.fillStyle = '#15803d';
      ctx.beginPath(); ctx.moveTo(cx + ox, cy + oy - 24 * s);
      ctx.lineTo(cx + ox - 15 * s, cy + oy + 12 * s); ctx.lineTo(cx + ox + 15 * s, cy + oy + 12 * s);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#22c55e';
      ctx.beginPath(); ctx.moveTo(cx + ox, cy + oy - 24 * s);
      ctx.lineTo(cx + ox - 8 * s, cy + oy + 2 * s); ctx.lineTo(cx + ox + 8 * s, cy + oy + 2 * s);
      ctx.closePath(); ctx.fill();
    }
  } else if (ch === 'H') {                // hill
    ctx.fillStyle = '#65a30d';
    ctx.beginPath(); ctx.ellipse(cx, cy + 16, 30, 17, 0, Math.PI, 6.29); ctx.fill();
    ctx.fillStyle = '#84cc16';
    ctx.beginPath(); ctx.ellipse(cx - 6, cy + 12, 20, 12, 0, Math.PI, 6.29); ctx.fill();
    text('▲', cx, cy - 8, 18, '#3f6212', 'center');
  } else if (ch === 'W') {                // river waves
    ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 3;
    for (const oy of [-14, 2, 18]) {
      ctx.beginPath();
      for (let i = 0; i <= 4; i++) {
        const wx = px + 10 + i * 14, wy = cy + oy + (i % 2 ? -4 : 4);
        i === 0 ? ctx.moveTo(wx, wy) : ctx.lineTo(wx, wy);
      }
      ctx.stroke();
    }
  } else if (ch === 'B') {                // bridge planks
    ctx.fillStyle = '#b45309';
    for (let i = 0; i < 4; i++) ctx.fillRect(px + 6, py + 8 + i * 17, TILE - 12, 11);
    ctx.fillStyle = '#92400e'; ctx.fillRect(px + 4, py + 4, 7, TILE - 8); ctx.fillRect(px + TILE - 11, py + 4, 7, TILE - 8);
  } else if (ch === '#') {                // stone wall
    ctx.fillStyle = '#64748b'; rr(px + 6, py + 10, TILE - 12, TILE - 20, 6); ctx.fill();
    ctx.strokeStyle = '#475569'; ctx.lineWidth = 2;
    for (let i = 1; i < 3; i++) { ctx.beginPath(); ctx.moveTo(px + 6, py + 10 + i * 18); ctx.lineTo(px + TILE - 6, py + 10 + i * 18); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(cx, py + 10); ctx.lineTo(cx, py + 28); ctx.moveTo(cx - 16, py + 28); ctx.lineTo(cx - 16, py + 46);
    ctx.moveTo(cx + 16, py + 46); ctx.lineTo(cx + 16, py + TILE - 10); ctx.stroke();
  } else if (ch === 'S') {                // sun shrine
    ctx.fillStyle = '#f59e0b'; ctx.beginPath(); ctx.arc(cx, cy - 6, 15, 0, 6.29); ctx.fill();
    ctx.strokeStyle = '#d97706'; ctx.lineWidth = 4;
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * 19, cy - 6 + Math.sin(a) * 19);
      ctx.lineTo(cx + Math.cos(a) * 27, cy - 6 + Math.sin(a) * 27); ctx.stroke();
    }
    ctx.fillStyle = '#a8a29e'; ctx.fillRect(cx - 18, cy + 16, 36, 9);
  } else if ((x * 7 + y * 13) % 5 === 0) { // meadow flowers
    for (const [ox, oy, c] of [[-18, -14, '#f472b6'], [16, 10, '#ffffff'], [4, -22, '#facc15']]) {
      ctx.fillStyle = c; ctx.beginPath(); ctx.arc(cx + ox, cy + oy, 4, 0, 6.29); ctx.fill();
      ctx.fillStyle = '#f59e0b'; ctx.beginPath(); ctx.arc(cx + ox, cy + oy, 1.8, 0, 6.29); ctx.fill();
    }
  }
}
function drawHighlights() {
  const u = activeUnit();
  if (G.screen !== 'play' || !u || u.side !== 'hero' || G.busy) return;
  // attack-range wash
  if (!G.acted) {
    const r = G.mode === 'ability' ? abilityRange(u) : u.range;
    ctx.fillStyle = G.mode === 'ability' ? 'rgba(245,158,11,.20)' : 'rgba(239,68,68,.13)';
    for (let x = 0; x < COLS; x++) for (let y = 0; y < ROWS; y++) {
      if (Math.abs(x - u.x) + Math.abs(y - u.y) <= r && !(x === u.x && y === u.y)) {
        rr(BX + x * TILE + 5, BY + y * TILE + 5, TILE - 10, TILE - 10, 9); ctx.fill();
      }
    }
  }
  // move tiles
  if (!G.moved) {
    for (const t of reachable(u).values()) {
      if (t.x === u.x && t.y === u.y) continue;
      ctx.fillStyle = 'rgba(37,99,235,.34)';
      rr(BX + t.x * TILE + 5, BY + t.y * TILE + 5, TILE - 10, TILE - 10, 9); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.95)';
      ctx.beginPath(); ctx.arc(BX + t.x * TILE + TILE / 2, BY + t.y * TILE + TILE / 2, 6, 0, 6.29); ctx.fill();
    }
  }
  // Sunfire 3x3 preview under the cursor
  if (G.mode === 'ability' && u.kind === 'mage' && !G.acted) {
    ctx.fillStyle = 'rgba(249,115,22,.5)';
    ctx.strokeStyle = '#ea580c'; ctx.lineWidth = 3;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      const x = G.cursor.x + dx, y = G.cursor.y + dy;
      if (x < 0 || y < 0 || x >= COLS || y >= ROWS) continue;
      rr(BX + x * TILE + 3, BY + y * TILE + 3, TILE - 6, TILE - 6, 9); ctx.fill(); ctx.stroke();
    }
  }
  // target rings
  if (!G.acted) {
    const pulse = 3 + Math.sin(G.time * 6) * 1.6;
    for (const t of targetsFor(u)) {
      const c = tileCenter(t.x, t.y);
      ctx.strokeStyle = t.side === 'hero' ? '#16a34a' : '#dc2626'; ctx.lineWidth = pulse;
      ctx.beginPath(); ctx.arc(c.x, c.y + 4, 33, 0, 6.29); ctx.stroke();
      text(t.side === 'hero' ? '✚' : '⚔', c.x + 27, c.y - 30, 21, t.side === 'hero' ? '#16a34a' : '#dc2626', 'center');
    }
  }
  // cursor
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 4;
  rr(BX + G.cursor.x * TILE + 3, BY + G.cursor.y * TILE + 3, TILE - 6, TILE - 6, 10); ctx.stroke();
  ctx.strokeStyle = '#0f2a5c'; ctx.lineWidth = 1.6;
  rr(BX + G.cursor.x * TILE + 6, BY + G.cursor.y * TILE + 6, TILE - 12, TILE - 12, 8); ctx.stroke();
}

function drawUnit(u) {
  const c = tileCenter(u.px, u.py);
  const bob = Math.sin(G.time * 3 + u.bob) * 2;
  const cx = c.x, cy = c.y + bob;
  const s = u.boss ? 1.28 : 1;
  const isActive = u.id === G.active && G.screen === 'play';
  // shadow + team ring
  ctx.fillStyle = 'rgba(0,0,0,.25)';
  ctx.beginPath(); ctx.ellipse(cx, c.y + 30, 27 * s, 8, 0, 0, 6.29); ctx.fill();
  ctx.strokeStyle = u.side === 'hero' ? '#1d4ed8' : '#b91c1c';
  ctx.lineWidth = isActive ? 5 : 3;
  ctx.fillStyle = u.side === 'hero' ? 'rgba(191,219,254,.9)' : 'rgba(254,202,202,.9)';
  ctx.beginPath(); ctx.ellipse(cx, c.y + 28, 29 * s, 11, 0, 0, 6.29); ctx.fill(); ctx.stroke();
  if (isActive) {
    text('▼', cx, cy - 58 * s + Math.sin(G.time * 6) * 3, 24, '#f59e0b', 'center');
  }
  ctx.save(); ctx.translate(cx, cy); ctx.scale(s, s);
  const flash = u.flash > 0;
  const body = flash ? '#ffffff' : u.color, light = flash ? '#fee2e2' : u.light;
  const skin = u.side === 'hero' ? '#ffdbac' : '#fca5a5';
  // cloak / body
  ctx.fillStyle = body;
  ctx.beginPath(); ctx.moveTo(-17, 26); ctx.quadraticCurveTo(-19, -6, -9, -14);
  ctx.lineTo(9, -14); ctx.quadraticCurveTo(19, -6, 17, 26); ctx.closePath(); ctx.fill();
  ctx.fillStyle = light; ctx.fillRect(-4, -12, 8, 36);
  // head
  ctx.fillStyle = skin; ctx.beginPath(); ctx.arc(0, -24, 13, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#1f2937';
  ctx.beginPath(); ctx.arc(-4.5, -25, 1.9, 0, 6.29); ctx.arc(4.5, -25, 1.9, 0, 6.29); ctx.fill();
  ctx.strokeStyle = '#1f2937'; ctx.lineWidth = 1.8;
  ctx.beginPath();
  if (u.side === 'hero') ctx.arc(0, -20, 5, .25, Math.PI - .25);
  else { ctx.moveTo(-5, -18); ctx.lineTo(5, -18); }
  ctx.stroke();
  if (u.kind === 'knight') {
    ctx.fillStyle = '#cbd5e1'; ctx.beginPath(); ctx.arc(0, -27, 14, Math.PI, 6.29); ctx.fill();
    ctx.fillRect(-14, -28, 28, 5);
    ctx.fillStyle = '#ef4444'; ctx.beginPath(); ctx.ellipse(0, -43, 5, 11, .35, 0, 6.29); ctx.fill();
    // shield + sword
    ctx.fillStyle = '#fbbf24'; ctx.beginPath();
    ctx.moveTo(-30, -8); ctx.lineTo(-14, -12); ctx.lineTo(-14, 8); ctx.quadraticCurveTo(-22, 22, -30, 12);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#92400e'; ctx.lineWidth = 2; ctx.stroke();
    text('☀', -22, 1, 15, '#92400e', 'center');
    ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(18, 8); ctx.lineTo(33, -18); ctx.stroke();
    ctx.strokeStyle = '#92400e'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(14, 2); ctx.lineTo(23, 12); ctx.stroke();
  } else if (u.kind === 'archer') {
    ctx.fillStyle = '#065f46'; ctx.beginPath(); ctx.arc(0, -26, 15, Math.PI * .95, Math.PI * 2.05); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-15, -26); ctx.lineTo(0, -46); ctx.lineTo(15, -26); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#92400e'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(24, -2, 20, -1.25, 1.25); ctx.stroke();
    ctx.strokeStyle = '#f8fafc'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(30, -21); ctx.lineTo(30, 17); ctx.stroke();
    ctx.strokeStyle = '#78350f'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(8, -2); ctx.lineTo(34, -2); ctx.stroke();
    ctx.fillStyle = '#e2e8f0'; ctx.beginPath();
    ctx.moveTo(38, -2); ctx.lineTo(31, -6); ctx.lineTo(31, 2); ctx.closePath(); ctx.fill();
  } else if (u.kind === 'mage') {
    ctx.fillStyle = '#b45309';
    ctx.beginPath(); ctx.moveTo(-17, -31); ctx.lineTo(4, -58); ctx.lineTo(16, -31); ctx.closePath(); ctx.fill();
    ctx.fillRect(-19, -34, 38, 6);
    text('★', 1, -42, 14, '#fde047', 'center');
    ctx.strokeStyle = '#92400e'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(24, 24); ctx.lineTo(28, -26); ctx.stroke();
    ctx.fillStyle = '#fbbf24'; ctx.beginPath(); ctx.arc(28, -32, 9, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#fff7ed'; ctx.beginPath(); ctx.arc(25, -35, 3.4, 0, 6.29); ctx.fill();
  } else if (u.kind === 'cleric') {
    ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.ellipse(0, -42, 12, 4.5, 0, 0, 6.29); ctx.stroke();
    ctx.fillStyle = '#fbcfe8'; ctx.beginPath(); ctx.arc(0, -28, 14, Math.PI, 6.29); ctx.fill();
    ctx.strokeStyle = '#a16207'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(24, 24); ctx.lineTo(24, -22); ctx.stroke();
    ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(24, -34); ctx.lineTo(24, -16); ctx.moveTo(15, -27); ctx.lineTo(33, -27); ctx.stroke();
    text('✚', 0, 4, 17, '#be185d', 'center');
  } else if (u.kind === 'imp') {
    ctx.fillStyle = '#7f1d1d';
    for (const dir of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(dir * 8, -34); ctx.lineTo(dir * 20, -48); ctx.lineTo(dir * 15, -30);
      ctx.closePath(); ctx.fill();
    }
    ctx.strokeStyle = '#991b1b'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(16, 4); ctx.lineTo(31, -12); ctx.stroke();
    ctx.fillStyle = '#fbbf24'; ctx.beginPath(); ctx.arc(33, -15, 6, 0, 6.29); ctx.fill();
  } else if (u.kind === 'brute') {
    ctx.fillStyle = '#57534e'; ctx.fillRect(-16, -40, 32, 10);
    ctx.fillStyle = '#d6d3d1';
    for (const dir of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(dir * 14, -36); ctx.lineTo(dir * 27, -44); ctx.lineTo(dir * 17, -28);
      ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = '#78716c'; ctx.beginPath(); ctx.arc(-24, 2, 11, 0, 6.29); ctx.arc(24, 2, 11, 0, 6.29); ctx.fill();
    ctx.strokeStyle = '#44403c'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(24, 6); ctx.lineTo(36, -20); ctx.stroke();
    ctx.fillStyle = '#a8a29e'; rr(27, -34, 20, 16, 4); ctx.fill();
  } else if (u.kind === 'spitter') {
    ctx.fillStyle = '#9a3412'; ctx.beginPath(); ctx.ellipse(0, -38, 10, 13, 0, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#fdba74'; ctx.beginPath(); ctx.arc(0, -20, 7, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#f97316'; ctx.beginPath(); ctx.arc(27, -14, 9, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#fde047'; ctx.beginPath(); ctx.arc(27, -14, 4.5, 0, 6.29); ctx.fill();
  } else if (u.kind === 'shaman') {
    ctx.fillStyle = '#581c87';
    ctx.beginPath(); ctx.moveTo(-16, -30); ctx.lineTo(0, -54); ctx.lineTo(16, -30); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#e9d5ff'; ctx.beginPath(); ctx.ellipse(0, -24, 11, 13, 0, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#581c87';
    ctx.beginPath(); ctx.arc(-4, -26, 2.4, 0, 6.29); ctx.arc(4, -26, 2.4, 0, 6.29); ctx.fill();
    ctx.strokeStyle = '#4c1d95'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(25, 24); ctx.lineTo(25, -24); ctx.stroke();
    ctx.fillStyle = '#c084fc'; ctx.beginPath(); ctx.arc(25, -31, 8, 0, 6.29); ctx.fill();
  } else if (u.kind === 'king') {
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.moveTo(-16, -34); ctx.lineTo(-16, -50); ctx.lineTo(-7, -40); ctx.lineTo(0, -54);
    ctx.lineTo(7, -40); ctx.lineTo(16, -50); ctx.lineTo(16, -34); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#92400e'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#111827'; ctx.beginPath(); ctx.ellipse(0, -8, 13, 17, 0, 0, 6.29); ctx.fill();
    text('♛', 0, 8, 22, '#fbbf24', 'center');
    ctx.strokeStyle = '#7f1d1d'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(22, 16); ctx.lineTo(34, -22); ctx.stroke();
    ctx.fillStyle = '#f97316'; ctx.beginPath(); ctx.arc(35, -28, 11, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#fde047'; ctx.beginPath(); ctx.arc(35, -28, 5.5, 0, 6.29); ctx.fill();
  }
  if (u.stun > 0) text('💫', 20, -40, 20, '#7c3aed', 'center');
  ctx.restore();
  // name + HP bar (big, thumbnail-readable)
  const bw = u.boss ? 92 : 68;
  ctx.fillStyle = 'rgba(15,42,92,.88)'; rr(cx - bw / 2, c.y - 56 * s, bw, 17, 7); ctx.fill();
  text(u.name, cx, c.y - 47 * s, u.boss ? 14 : 12.5, '#ffffff', 'center');
  ctx.fillStyle = 'rgba(17,24,39,.85)'; rr(cx - bw / 2, c.y + 34, bw, 13, 6); ctx.fill();
  const frac = clamp(u.hp / u.maxHp, 0, 1);
  ctx.fillStyle = frac > .5 ? '#22c55e' : frac > .25 ? '#f59e0b' : '#ef4444';
  if (frac > 0) { rr(cx - bw / 2 + 2, c.y + 36, (bw - 4) * frac, 9, 4); ctx.fill(); }
  text(u.hp + '/' + u.maxHp, cx, c.y + 40.5, 10.5, '#ffffff', 'center');
}
function drawBoard() {
  ctx.save();
  if (G.shake > 0) ctx.translate(rand(-G.shake, G.shake) * .5, rand(-G.shake, G.shake) * .5);
  ctx.fillStyle = '#14532d'; rr(BX - 10, BY - 10, COLS * TILE + 20, ROWS * TILE + 20, 20); ctx.fill();
  ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 3;
  rr(BX - 10, BY - 10, COLS * TILE + 20, ROWS * TILE + 20, 20); ctx.stroke();
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) drawTile(x, y);
  drawHighlights();
  const sorted = [...G.units].filter(u => u.hp > 0).sort((a, b) => a.py - b.py);
  for (const u of sorted) drawUnit(u);
  ctx.restore();
}

let buttons = [];
function button(id, x, y, w, h, label, sub, fill, enabled = true) {
  buttons.push({ id, x, y, w, h, enabled });
  ctx.fillStyle = enabled ? fill : '#9ca3af'; rr(x, y, w, h, 13); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 2.5; rr(x, y, w, h, 13); ctx.stroke();
  text(label, x + w / 2, y + (sub ? h / 2 - 11 : h / 2), 21, '#ffffff', 'center');
  if (sub) text(sub, x + w / 2, y + h / 2 + 15, 14.5, 'rgba(255,255,255,.92)', 'center', 700);
}
function drawPanel() {
  ctx.fillStyle = 'rgba(255,251,235,.96)'; rr(PX, BY - 10, PW, ROWS * TILE + 20, 20); ctx.fill();
  ctx.strokeStyle = '#d97706'; ctx.lineWidth = 3; rr(PX, BY - 10, PW, ROWS * TILE + 20, 20); ctx.stroke();
  const u = G.inspect && G.inspect.hp > 0 ? G.inspect : activeUnit();
  const act = activeUnit();
  text('⚔ BATTLE PANEL', PX + 22, BY + 14, 21, '#92400e');
  text('Heroes ' + alive('hero').length + '  ·  Foes ' + alive('foe').length,
    PX + PW - 22, BY + 14, 19, '#b91c1c', 'right');
  if (!u) return;
  // inspected / active unit card
  ctx.fillStyle = u.color; rr(PX + 18, BY + 34, PW - 36, 104, 16); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.22)'; rr(PX + 18, BY + 34, PW - 36, 40, 16); ctx.fill();
  text((u.side === 'hero' ? '🛡 ' : '🔥 ') + u.name, PX + 38, BY + 62, 32, '#ffffff');
  text(u.role + (act && u.id === act.id ? '  ·  ACTIVE TURN' : ''), PX + 38, BY + 94, 18, '#fef3c7');
  text(u.hp + ' HP', PX + PW - 38, BY + 62, 30, '#ffffff', 'right');
  text('/ ' + u.maxHp, PX + PW - 38, BY + 94, 17, '#fef3c7', 'right');
  ctx.fillStyle = 'rgba(0,0,0,.35)'; rr(PX + 38, BY + 112, PW - 76, 15, 7); ctx.fill();
  ctx.fillStyle = '#4ade80';
  rr(PX + 40, BY + 114, (PW - 80) * clamp(u.hp / u.maxHp, 0, 1), 11, 5); ctx.fill();
  // stat chips: move / range / attack / speed — the tactics at a glance
  const stats = [['👣 MOVE', u.move], ['🎯 RANGE', u.range], ['⚔ ATTACK', u.atk], ['⚡ SPEED', u.speed]];
  stats.forEach(([label, v], i) => {
    const x = PX + 18 + i * ((PW - 36) / 4);
    ctx.fillStyle = '#ffffff'; rr(x + 3, BY + 150, (PW - 36) / 4 - 6, 62, 12); ctx.fill();
    ctx.strokeStyle = '#fcd34d'; ctx.lineWidth = 2; rr(x + 3, BY + 150, (PW - 36) / 4 - 6, 62, 12); ctx.stroke();
    text(label, x + (PW - 36) / 8, BY + 168, 14.5, '#92400e', 'center');
    text(String(v), x + (PW - 36) / 8, BY + 194, 27, '#111827', 'center');
  });
  const terr = terrainAt(u.x, u.y);
  text('Standing on: ' + terr.name +
    (terr.def ? '  (+' + terr.def + ' defense)' : '') +
    (terr.atk ? '  (+' + terr.atk + ' attack)' : '') +
    (terr.heal ? '  (heals ' + terr.heal + '/turn)' : ''),
    PX + 22, BY + 232, 17, '#365314');
  if (u.side === 'hero') {
    text('★ ' + u.ability + (u.cd > 0 ? '  (ready in ' + u.cd + ')' : '  READY!'),
      PX + 22, BY + 260, 20, u.cd > 0 ? '#9ca3af' : '#b45309');
    text(u.abilityText, PX + 22, BY + 284, 16.5, '#57534e', 'left', 700);
  } else {
    const note = u.boss ? 'Flame Slam splashes heroes beside his target!'
      : u.kind === 'shaman' ? 'Mends wounded allies. Kill him early!'
      : u.kind === 'brute' ? 'Slow, tough, hits like a falling gate.'
      : u.kind === 'spitter' ? 'Spits embers from range 3.'
      : 'Fast little menace. Counterattacks sting.';
    text(note, PX + 22, BY + 266, 17.5, '#991b1b');
  }
  // forecast / hint box
  ctx.fillStyle = '#eff6ff'; rr(PX + 18, BY + 300, PW - 36, 66, 13); ctx.fill();
  ctx.strokeStyle = '#93c5fd'; ctx.lineWidth = 2; rr(PX + 18, BY + 300, PW - 36, 66, 13); ctx.stroke();
  if (G.forecast) {
    text(G.forecast[0], PX + 34, BY + 322, 19, '#1e3a8a');
    text(G.forecast[1], PX + 34, BY + 346, 16.5, '#b91c1c', 'left', 700);
  } else if (act && act.side === 'hero') {
    text(G.mode === 'ability' ? '★ ABILITY MODE — click a glowing target'
      : G.acted ? 'Action spent — move, or SPACE to wait'
      : G.moved ? 'Moved! Click a red-ringed foe to strike'
      : 'Click a BLUE tile to move · red ring to attack',
      PX + 34, BY + 322, 18.5, '#1e3a8a');
    text('Foes counterattack at half damage if you are in their range.',
      PX + 34, BY + 346, 15.5, '#475569', 'left', 700);
  } else {
    text('The Cinder Horde is taking its turn…', PX + 34, BY + 333, 19, '#991b1b');
  }
  // action buttons
  const heroTurn = act && act.side === 'hero' && !G.busy && G.screen === 'play';
  button('ability', PX + 18, BY + 380, (PW - 48) / 2, 64,
    '★ ABILITY [1]', heroTurn ? (act.cd > 0 ? 'recharging ' + act.cd : act.ability) : '—',
    G.mode === 'ability' ? '#b45309' : '#d97706', heroTurn && !G.acted && act.cd === 0);
  button('wait', PX + 30 + (PW - 48) / 2, BY + 380, (PW - 48) / 2, 64,
    '⏳ WAIT [Space]', 'end this turn', '#2563eb', heroTurn);
  // battle log
  text('📜 BATTLE LOG', PX + 22, BY + 466, 16, '#92400e');
  G.log.slice(0, 3).forEach((line, i) => {
    const clipped = line.length > 52 ? line.slice(0, 52) + '…' : line;
    text(clipped, PX + 22, BY + 490 + i * 21, 15, i === 0 ? '#111827' : '#78716c', 'left', i === 0 ? 800 : 600);
  });
}
function drawTurnOrder() {
  const y = BY + ROWS * TILE + 24;
  ctx.fillStyle = 'rgba(15,42,92,.94)'; rr(14, y, 1252, 72, 16); ctx.fill();
  ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 2.5; rr(14, y, 1252, 72, 16); ctx.stroke();
  text('TURN ORDER →', 34, y + 36, 20, '#fde68a');
  const order = [];
  const act = activeUnit();
  if (act) order.push(act);
  for (const id of G.queue) {
    const u = G.units.find(x => x.id === id && x.hp > 0);
    if (u && (!act || u.id !== act.id)) order.push(u);
  }
  order.slice(0, 11).forEach((u, i) => {
    const x = 192 + i * 66;
    const isAct = act && u.id === act.id;
    ctx.fillStyle = u.color; rr(x, y + 10, 58, 52, 12); ctx.fill();
    if (isAct) { ctx.strokeStyle = '#fde047'; ctx.lineWidth = 4; rr(x, y + 10, 58, 52, 12); ctx.stroke(); }
    text(u.name.slice(0, 6), x + 29, y + 27, 13, '#ffffff', 'center');
    text(u.hp + '♥', x + 29, y + 47, 14, '#fef3c7', 'center');
    if (i < Math.min(order.length, 11) - 1) text('›', x + 62, y + 36, 18, '#93c5fd', 'center');
  });
  text('Arrows+Enter · 1 ability · Space wait · M ' + (G.muted ? 'unmute' : 'mute'),
    1246, y + 36, 15.5, '#bae6fd', 'right', 700);
}
function drawFloatsAndParticles(dt) {
  for (const p of G.particles) {
    p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 420 * dt;
    ctx.globalAlpha = clamp(1 - p.t / p.life, 0, 1);
    ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.29); ctx.fill();
  }
  ctx.globalAlpha = 1;
  G.particles = G.particles.filter(p => p.t < p.life);
  for (const f of G.floats) {
    f.t += dt; f.y -= 42 * dt;
    ctx.globalAlpha = clamp(1.25 - f.t, 0, 1);
    ctx.font = '900 23px "Trebuchet MS",sans-serif'; ctx.textAlign = 'center';
    ctx.lineWidth = 5; ctx.strokeStyle = '#ffffff';
    ctx.strokeText(f.text, f.x, f.y); ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;
  G.floats = G.floats.filter(f => f.t < 1.25);
}
function overlayPanel(w, h) {
  ctx.fillStyle = 'rgba(15,42,92,.55)'; ctx.fillRect(0, 0, W, H);
  const x = (W - w) / 2, y = (H - h) / 2;
  ctx.fillStyle = '#fffbeb'; rr(x, y, w, h, 26); ctx.fill();
  ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 5; rr(x, y, w, h, 26); ctx.stroke();
  return { x, y };
}
function drawOverlays() {
  if (G.screen === 'title') {
    const { x, y } = overlayPanel(760, 500);
    text('☀ SUNSPIRE TACTICS', W / 2, y + 66, 56, '#0f2a5c', 'center');
    text('Turn-based banner battles on a bright little battlefield', W / 2, y + 112, 21, '#b45309', 'center');
    const lines = [
      'Four heroes. Three maps. One very rude Pyre King.',
      '',
      '👣  Click BLUE tiles to move each hero in turn order',
      '⚔  Click a red-ringed foe inside your RANGE to strike',
      '★  Every hero has a signature ability (key 1)',
      '🌲  Forests give defense · hills boost attack · shrines heal',
      '↩  Foes counterattack — and the shaman mends his friends!',
    ];
    lines.forEach((l, i) => text(l, W / 2, y + 158 + i * 34, 20, '#1f2937', 'center', 700));
    button('start', W / 2 - 170, y + 408, 340, 66, '▶  START BATTLE', 'Meadow Gate awaits', '#16a34a');
  } else if (G.screen === 'upgrade') {
    const { x, y } = overlayPanel(920, 420);
    text('🏆 MAP CLEARED!', W / 2, y + 58, 46, '#0f2a5c', 'center');
    text('The banner rests (+45% HP). Choose ONE blessing for every hero:', W / 2, y + 104, 20, '#b45309', 'center');
    const cards = [
      ['upgrade-hp', '❤ +8 MAX HP', 'Tougher heroes,\nlonger battles won', '#dc2626'],
      ['upgrade-atk', '⚔ +2 ATTACK', 'Every strike and\ncounter hits harder', '#d97706'],
      ['upgrade-move', '👣 +1 MOVE', 'Outflank the horde,\nreach the shaman', '#2563eb'],
    ];
    cards.forEach(([id, label, sub, fill], i) => {
      const cx = x + 36 + i * 292;
      button(id, cx, y + 150, 264, 190, label, '', fill);
      sub.split('\n').forEach((l, j) => text(l, cx + 132, y + 258 + j * 28, 18, '#ffffff', 'center', 700));
      text('press ' + (i + 1), cx + 132, y + 368, 15, '#92400e', 'center', 700);
    });
  } else if (G.screen === 'victory') {
    const { x, y } = overlayPanel(780, 430);
    text('👑 VICTORY!', W / 2, y + 70, 60, '#b45309', 'center');
    text('The Pyre King is defeated and the Sunspire shines again!', W / 2, y + 126, 22, '#1f2937', 'center');
    text('Foes defeated: ' + G.kills + '    ·    Hero turns taken: ' + G.turnsTaken +
      '    ·    Heroes standing: ' + alive('hero').length + '/4',
      W / 2, y + 176, 21, '#0f2a5c', 'center');
    text(alive('hero').map(u => u.name + ' ' + u.hp + '♥').join('   ·   ') || '—',
      W / 2, y + 218, 20, '#16a34a', 'center');
    button('again', W / 2 - 180, y + 268, 360, 68, '↻  PLAY AGAIN', 'a fresh campaign', '#16a34a');
  } else if (G.screen === 'defeat') {
    const { x, y } = overlayPanel(700, 380);
    text('🌧 THE BANNER FALLS', W / 2, y + 74, 46, '#991b1b', 'center');
    text('The Cinder Horde holds ' + MAPS[G.mapIndex].name + '… for now.', W / 2, y + 130, 21, '#1f2937', 'center');
    text('Tip: keep MIRA behind BRAM, stun brutes, snipe the shaman.', W / 2, y + 172, 19, '#57534e', 'center', 700);
    button('retry', W / 2 - 180, y + 220, 360, 68, '↻  RETRY THIS MAP', 'heroes restored', '#dc2626');
  }
  if (G.messageT > 0 && G.screen === 'play') {
    ctx.globalAlpha = clamp(G.messageT, 0, 1);
    ctx.fillStyle = 'rgba(15,42,92,.92)'; rr(W / 2 - 220, 300, 440, 74, 18); ctx.fill();
    ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 3; rr(W / 2 - 220, 300, 440, 74, 18); ctx.stroke();
    text(G.message, W / 2, 338, 40, '#fde68a', 'center');
    ctx.globalAlpha = 1;
  }
}

// ------------------------------------------------------------------- input
function updateForecast() {
  const u = activeUnit();
  G.forecast = null;
  if (!u || u.side !== 'hero' || G.acted || G.screen !== 'play') return;
  const t = unitAt(G.cursor.x, G.cursor.y);
  if (!t || t.id === u.id) return;
  const r = G.mode === 'ability' ? abilityRange(u) : u.range;
  if (dist(u, t) > r) return;
  if (u.kind === 'cleric' && t.side === 'hero') {
    G.forecast = ['✚ Heal ' + t.name + ' for ' + (G.mode === 'ability' ? 16 : 8) + ' HP',
      t.name + ': ' + t.hp + ' → ' + Math.min(t.maxHp, t.hp + (G.mode === 'ability' ? 16 : 8)) + ' HP'];
    return;
  }
  if (t.side === 'hero') return;
  if (G.mode === 'ability' && u.kind === 'mage') {
    const caught = alive('foe').filter(v => Math.abs(v.x - t.x) <= 1 && Math.abs(v.y - t.y) <= 1).length;
    G.forecast = ['🔥 Sunfire Burst on ' + t.name, caught + ' foe(s) in the 3×3 blast take 9 dmg'];
    return;
  }
  const bonus = G.mode === 'ability' ? (u.kind === 'knight' ? 5 : u.kind === 'archer' ? 4 : 0) : 0;
  const dmg = damageCalc(u, t, { bonus, ignoreDef: G.mode === 'ability' && u.kind === 'archer' });
  const counter = t.hp > dmg && dist(u, t) <= t.range && !(G.mode === 'ability' && u.kind === 'knight')
    ? Math.max(1, Math.round(damageCalc(t, u) * 0.5)) : 0;
  G.forecast = ['⚔ ' + u.name + ' → ' + t.name + ': ' + dmg + ' dmg' + (dmg >= t.hp ? ' — KILL!' : ''),
    counter ? '↩ ' + t.name + ' counters for ' + counter : 'No counterattack. Clean strike!'];
}
function pressTile(x, y) {
  if (G.screen !== 'play' || G.busy) return;
  const u = activeUnit();
  if (!u || u.side !== 'hero') return;
  G.cursor = { x, y };
  const t = unitAt(x, y);
  if (t) G.inspect = t;
  updateForecast();
  if (t && t.id !== u.id && !G.acted) {
    const r = G.mode === 'ability' ? abilityRange(u) : u.range;
    if (dist(u, t) <= r && (t.side !== 'hero' || u.kind === 'cleric')) {
      heroAttack(u, t); updateForecast(); return;
    }
    if (t.side !== 'hero') say(t.name + ' is out of range (' + dist(u, t) + ' away, range ' + r + '). Move closer!');
    return;
  }
  if (!G.moved && !t) heroMoveTo(u, x, y);
  else if (t && t.id === u.id) say(u.name + ' ready — blue tiles move, red rings attack, ★ is the ability.');
}
function doButton(id) {
  playTone(660, .07);
  if (id === 'start') { G.kills = 0; G.turnsTaken = 0; G.savedHeroes = null; startMap(0, false); }
  else if (id === 'again') { G.kills = 0; G.turnsTaken = 0; G.savedHeroes = null; startMap(0, false); }
  else if (id === 'retry') { startMap(G.mapIndex, true); }
  else if (id === 'ability') {
    const u = activeUnit();
    if (u && u.side === 'hero' && !G.acted && u.cd === 0) {
      G.mode = G.mode === 'ability' ? 'basic' : 'ability';
      say(G.mode === 'ability' ? '★ ' + u.ability + ' — ' + u.abilityText : 'Basic attack mode.');
      updateForecast();
    }
  }
  else if (id === 'wait') endHeroTurn();
  else if (id.startsWith('upgrade-')) {
    for (const s of G.savedHeroes) {
      if (id === 'upgrade-hp') { s.bonusHp += 8; s.hp += 8; }
      if (id === 'upgrade-atk') s.bonusAtk += 2;
      if (id === 'upgrade-move') s.bonusMove += 1;
    }
    say('Blessing chosen! Marching to ' + MAPS[G.mapIndex + 1].name + '…');
    startMap(G.mapIndex + 1, true);
  }
}
function canvasPos(ev) {
  const rect = canvas.getBoundingClientRect();
  return { x: (ev.clientX - rect.left) * W / rect.width, y: (ev.clientY - rect.top) * H / rect.height };
}
canvas.addEventListener('pointermove', (ev) => {
  const p = canvasPos(ev);
  const tx = Math.floor((p.x - BX) / TILE), ty = Math.floor((p.y - BY) / TILE);
  if (tx >= 0 && tx < COLS && ty >= 0 && ty < ROWS) {
    G.cursor = { x: tx, y: ty }; G.hover = { x: tx, y: ty };
    const t = unitAt(tx, ty);
    if (t) G.inspect = t;
    updateForecast();
  }
});
canvas.addEventListener('pointerdown', (ev) => {
  const p = canvasPos(ev);
  for (const b of buttons) {
    if (b.enabled && p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) {
      doButton(b.id); return;
    }
  }
  const tx = Math.floor((p.x - BX) / TILE), ty = Math.floor((p.y - BY) / TILE);
  if (tx >= 0 && tx < COLS && ty >= 0 && ty < ROWS) pressTile(tx, ty);
});
window.addEventListener('keydown', (ev) => {
  const k = ev.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) ev.preventDefault();
  if (k === 'm') { G.muted = !G.muted; say(G.muted ? 'Sound off.' : 'Sound on.'); return; }
  if (G.screen === 'title' && (k === 'enter' || k === ' ')) return doButton('start');
  if (G.screen === 'victory' && k === 'enter') return doButton('again');
  if (G.screen === 'defeat' && (k === 'enter' || k === 'r')) return doButton('retry');
  if (G.screen === 'upgrade') {
    if (k === '1') return doButton('upgrade-hp');
    if (k === '2') return doButton('upgrade-atk');
    if (k === '3') return doButton('upgrade-move');
    return;
  }
  if (G.screen !== 'play') return;
  if (k === 'r') { startMap(G.mapIndex, true); return; }
  const moves = { arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1],
    arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0] };
  if (moves[k]) {
    G.cursor.x = clamp(G.cursor.x + moves[k][0], 0, COLS - 1);
    G.cursor.y = clamp(G.cursor.y + moves[k][1], 0, ROWS - 1);
    const t = unitAt(G.cursor.x, G.cursor.y);
    if (t) G.inspect = t;
    updateForecast(); playTone(440, .04);
  }
  else if (k === 'enter') pressTile(G.cursor.x, G.cursor.y);
  else if (k === '1') doButton('ability');
  else if (k === ' ') endHeroTurn();
  else if (k === 'tab') {
    ev.preventDefault();
    const heroes = alive('hero');
    const i = heroes.findIndex(u => G.inspect && u.id === G.inspect.id);
    G.inspect = heroes[(i + 1) % heroes.length];
    G.cursor = { x: G.inspect.x, y: G.inspect.y };
    updateForecast();
  }
});

// ------------------------------------------------------- screenshot staging
// ?shot=cover|fire|boss|victory stages a real mid-battle moment of the game
// itself (same units, same rules) so screenshots show actual gameplay.
function stageShot() {
  if (SHOT === 'cover') {
    startMap(0, false);
    const byKind = k => G.units.find(u => u.kind === k);
    // a battle already joined: heroes advanced, foes wounded
    Object.assign(byKind('knight'), { x: 4, y: 3, px: 4, py: 3, hp: 27 });
    Object.assign(byKind('archer'), { x: 4, y: 2, px: 4, py: 2, hp: 24 });
    Object.assign(byKind('mage'), { x: 3, y: 4, px: 3, py: 4, hp: 19 });
    Object.assign(byKind('cleric'), { x: 3, y: 5, px: 3, py: 5, hp: 25 });
    const foes = alive('foe');
    Object.assign(foes[0], { x: 6, y: 2, px: 6, py: 2, hp: 9 });
    Object.assign(foes[3], { x: 6, y: 3, px: 6, py: 3, hp: 21 });
    G.round = 2; G.active = byKind('archer').id;
    G.queue = G.units.filter(u => u.hp > 0 && u.id !== G.active)
      .sort((a, b) => b.speed - a.speed).map(u => u.id);
    G.moved = false; G.acted = false; G.mode = 'basic';
    G.inspect = byKind('archer'); G.cursor = { x: 6, y: 2 };
    G.log = ['▶ WREN\'s turn — move, then strike!',
      'BRAM hits Ash Brute for 9 (21/30 HP)',
      'Blue tiles = move · red ring = can attack'];
    updateForecast();
  } else if (SHOT === 'fire') {
    startMap(1, false);
    const byKind = k => G.units.find(u => u.kind === k);
    Object.assign(byKind('knight'), { x: 5, y: 3, px: 5, py: 3, hp: 24 });
    Object.assign(byKind('archer'), { x: 3, y: 2, px: 3, py: 2, hp: 18 });
    Object.assign(byKind('mage'), { x: 5, y: 4, px: 5, py: 4, hp: 22 });
    Object.assign(byKind('cleric'), { x: 3, y: 5, px: 3, py: 5, hp: 21 });
    const foes = alive('foe');
    Object.assign(foes[0], { x: 7, y: 4, px: 7, py: 4, hp: 12 });
    Object.assign(foes[3], { x: 7, y: 3, px: 7, py: 3, hp: 26 });
    Object.assign(foes[4], { x: 7, y: 5, px: 7, py: 5, hp: 16 });
    G.round = 3; G.active = byKind('mage').id; G.mode = 'ability';
    G.queue = G.units.filter(u => u.hp > 0 && u.id !== G.active)
      .sort((a, b) => b.speed - a.speed).map(u => u.id);
    G.inspect = byKind('mage'); G.cursor = { x: 7, y: 4 };
    G.log = ['★ SOLA readies SUNFIRE BURST!',
      'Hex Shaman mends Ash Brute for 10 HP.',
      'Cross the river. Break the hex line!'];
    updateForecast();
  } else if (SHOT === 'boss') {
    startMap(2, false);
    const byKind = k => G.units.find(u => u.kind === k);
    Object.assign(byKind('knight'), { x: 6, y: 3, px: 6, py: 3, hp: 29 });
    Object.assign(byKind('archer'), { x: 5, y: 2, px: 5, py: 2, hp: 20 });
    Object.assign(byKind('mage'), { x: 5, y: 4, px: 5, py: 4, hp: 17 });
    Object.assign(byKind('cleric'), { x: 4, y: 5, px: 4, py: 5, hp: 23 });
    Object.assign(byKind('king'), { x: 7, y: 3, px: 7, py: 3, hp: 41 });
    G.round = 4; G.active = byKind('knight').id; G.mode = 'basic';
    G.queue = G.units.filter(u => u.hp > 0 && u.id !== G.active)
      .sort((a, b) => b.speed - a.speed).map(u => u.id);
    G.inspect = byKind('knight'); G.cursor = { x: 7, y: 3 };
    G.log = ['▶ BRAM\'s turn — the PYRE KING is in reach!',
      'PYRE KING slams the ground in flame! 🔥',
      'Slay the PYRE KING!'];
    updateForecast();
  } else if (SHOT === 'victory') {
    startMap(2, false);
    const byKind = k => G.units.find(u => u.kind === k);
    Object.assign(byKind('knight'), { x: 6, y: 3, px: 6, py: 3, hp: 18 });
    Object.assign(byKind('archer'), { x: 5, y: 2, px: 5, py: 2, hp: 14 });
    Object.assign(byKind('mage'), { x: 5, y: 4, px: 5, py: 4, hp: 11 });
    Object.assign(byKind('cleric'), { x: 4, y: 5, px: 4, py: 5, hp: 20 });
    for (const f of alive('foe')) f.hp = 0;
    G.kills = 18; G.turnsTaken = 41; G.round = 6;
    G.screen = 'victory';
    G.log = ['The Pyre King falls. The Sunspire shines again!'];
    burst(300, 220, '#fbbf24', 40); burst(980, 220, '#38bdf8', 40);
  }
}

// -------------------------------------------------------------------- loop
let last = performance.now();
function frame(now) {
  const dt = Math.min(.05, (now - last) / 1000); last = now;
  G.time += dt;
  if (G.messageT > 0) G.messageT -= dt;
  if (G.shake > 0) G.shake = Math.max(0, G.shake - dt * 26);
  for (const u of G.units) if (u.flash > 0) u.flash = Math.max(0, u.flash - dt * 5);
  buttons = [];
  drawBackground();
  drawTopBar();
  drawBoard();
  drawPanel();
  drawTurnOrder();
  drawFloatsAndParticles(dt);
  drawOverlays();
  requestAnimationFrame(frame);
}
if (SHOT) stageShot();
else { startMap(0, false); G.screen = 'title'; }
requestAnimationFrame(frame);
