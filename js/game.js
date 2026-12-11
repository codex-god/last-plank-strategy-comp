// Last Plank: one plank a day while the river rises.
(function () {
  'use strict';
  const S = window.Sim;
  const SND = window.Sound;
  const cv = document.getElementById('game');
  const mainCtx = cv.getContext('2d');
  let ctx = mainCtx;
  const VW = 960, VH = 640;
  const off = document.createElement('canvas'); off.width = VW; off.height = VH;
  const offCtx = off.getContext('2d'); offCtx.imageSmoothingEnabled = false;
  const T = 48;                 // drawn tile size (16px art at 3x)
  const OX = 16, OY = 72;       // map origin
  const MW = S.W * T, MH = S.H * T;

  // ---------- assets ----------
  const IMG = {};
  const imgList = {
    town: 'assets/img/tiny-town.png', dungeon: 'assets/img/tiny-dungeon.png', battle: 'assets/img/tiny-battle.png',
    panel: 'assets/img/panel-brown.png', panelTan: 'assets/img/panel-tan.png', panelInlay: 'assets/img/panel-tan-inlay.png',
    panelPressed: 'assets/img/panel-brown-pressed.png', panelBlue: 'assets/img/panel-blue.png', panelYellow: 'assets/img/panel-yellow.png',
    flame: 'assets/img/flame_02.png', smoke: 'assets/img/smoke_04.png', circle: 'assets/img/circle_05.png', star: 'assets/img/star_06.png',
  };
  function loadImages() {
    return Promise.all(Object.entries(imgList).map(([k, src]) => new Promise(res => {
      const im = new Image(); im.onload = () => { IMG[k] = im; res(); }; im.onerror = () => res(); im.src = src;
    })));
  }
  const SHEET_COLS = { town: 12, dungeon: 12, battle: 18 };
  function spr(sheet, n, x, y, size, alpha) {
    const im = IMG[sheet]; if (!im) return;
    const c = SHEET_COLS[sheet];
    if (alpha !== undefined) ctx.globalAlpha = alpha;
    ctx.drawImage(im, (n % c) * 16, Math.floor(n / c) * 16, 16, 16, x, y, size || T, size || T);
    if (alpha !== undefined) ctx.globalAlpha = 1;
  }
  // nine-slice panel from the Kenney Pixel UI pack (6px source border)
  function panel(name, x, y, w, h, scale) {
    const im = IMG[name]; if (!im) return;
    const s = scale || 2, b = 6, sw = im.width, sh = im.height, d = b * s;
    const sx = [0, b, sw - b], sws = [b, sw - 2 * b, b];
    const sy = [0, b, sh - b], shs = [b, sh - 2 * b, b];
    const dx = [x, x + d, x + w - d], dws = [d, w - 2 * d, d];
    const dy = [y, y + d, y + h - d], dhs = [d, h - 2 * d, d];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++)
      ctx.drawImage(im, sx[c], sy[r], sws[c], shs[r], dx[c], dy[r], dws[c], dhs[r]);
  }
  function text(str, x, y, size, color, align, font) {
    ctx.font = (size || 16) + 'px ' + (font || 'KMini');
    ctx.textAlign = align || 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillText(str, x + 1, y + 2);
    ctx.fillStyle = color || '#fff';
    ctx.fillText(str, x, y);
  }

  // ---------- canvas scaling ----------
  function fit() {
    const s = Math.min(window.innerWidth / VW, window.innerHeight / VH);
    cv.style.width = Math.floor(VW * s) + 'px';
    cv.style.height = Math.floor(VH * s) + 'px';
  }
  window.addEventListener('resize', fit);
  fit();
  ctx.imageSmoothingEnabled = false;

  // ---------- state ----------
  const USE_INFO = {
    bridge: { name: 'Bridge', key: '1', icon: ['dungeon', 79],
      tip: 'A walkway over water. At dusk, families with a dry road or bridge to the hill walk out.' },
    levee: { name: 'Levee', key: '2', icon: ['town', 72],
      tip: 'Lifts one tile by 2. The water does not vanish: it fills the next-lowest ground.' },
    raft: { name: 'Raft', key: '3', icon: ['dungeon', 66],
      tip: 'Tie it to a house. If that house floods, 2 of its people float to the hill.' },
    fire: { name: 'Signal fire', key: '4', icon: ['town', 106],
      tip: 'Burn the plank. The river rises +' + S.FIRE_WATER + ' tonight, but upstream sends ' + S.FIRE_PLANKS + ' extra planks in two dawns.' },
  };
  const G = {
    mapIndex: 0, map: null, hover: -1, t: 0, deco: [],
    phase: 'title', day: 1, placements: [], use: 'bridge', st: null, planks: 1, msg: '', msgT: 0,
    parts: [], shake: 0, pops: {}, rain: [], rainK: 0.4,
    result: null, shadow: null, shadowRun: null, showShadow: false, dusk: null, campers: [], floats: [], card: null, fast: false,
  };

  // High water: the same village with every crest 20% higher.
  function highWater(def) {
    return Object.assign({}, def, { crest: def.crest.map(c => Math.round(c * 1.2)),
      shadow: def.hard.shadow, best: def.hard.best, bestWeek: def.hard.bestWeek });
  }
  const starKey = k => 'lastplank.stars.' + (G.hard ? 'hard.' : '') + k;
  function startMap(k) {
    G.mapIndex = k;
    G.map = S.parseMap(G.hard ? highWater(window.MAPS[k]) : window.MAPS[k]);
    G.deco = makeDeco(G.map);
    G.day = 1; G.placements = []; G.phase = 'plan'; G.result = null;
    G.dusk = null; G.campers = []; G.floats = []; G.fast = false;
    G.card = { t: 0, title: 'DAY 1', sub: 'The river brings ' + G.map.crest[0] + ' tiles of water tonight' };
    G.shadow = null; G.shadowRun = null;
    G.guide = k === 0 && !G.hard && !guideDone() ? { step: 0, t: 0 } : null;
    const map = G.map;
    setTimeout(() => {
      if (G.map !== map) return;
      G.shadow = window.Planner.prune(map, window.Planner.fromDef(map) || window.Planner.shadowPlan(map, 4));
      G.shadowRun = S.run(map, G.shadow);
    }, 30);
    refresh();
  }

  function today() { return G.placements.filter(p => p.day === G.day); }
  function refresh() {
    G.st = S.stateAt(G.map, G.placements, G.day);
    G.planks = S.planksForDay(G.placements, G.day) - today().length;
    G.runSoFar = S.run(G.map, G.placements.filter(p => p.day < G.day), G.day - 1);
    G.base = S.run(G.map, G.placements, G.day).days[G.day - 1];
    G.fcCache = {};
  }
  // What tonight looks like if the current plank goes on tile i.
  function forecast(i) {
    if (G.phase !== 'plan' || i < 0 || G.planks <= 0) return null;
    if (G.use === 'fire' && G.day > S.DAYS - 2) return null;
    if (!S.canPlace(G.map, G.st, G.use, i)) return null;
    const key = G.use + i;
    if (!G.fcCache[key]) {
      const pl = G.placements.concat([{ day: G.day, use: G.use, i }]);
      G.fcCache[key] = S.run(G.map, pl, G.day).days[G.day - 1];
    }
    return G.fcCache[key];
  }
  function forecastText(rec, base) {
    const m = G.map, parts = [];
    const walk = rec.walked.map(w => m.houses[w.house].name);
    if (walk.length) parts.push(walk.join(', ') + ' walk to the hill');
    const drown = rec.drowned.map(k => m.houses[k].name + ' -' + m.houses[k].people);
    if (drown.length) parts.push('floods: ' + drown.join(', '));
    const raft = rec.rafted.map(k => m.houses[k].name);
    if (raft.length) parts.push('raft carries ' + raft.join(', '));
    if (base && base !== rec) {
      const pushed = [], kept = [];
      for (let j = 0; j < S.N; j++) {
        if (rec.wet[j] && !base.wet[j]) pushed.push(S.coord(j));
        if (!rec.wet[j] && base.wet[j]) kept.push(S.coord(j));
      }
      if (kept.length) parts.push('keeps ' + kept.slice(0, 3).join(' ') + ' dry');
      if (pushed.length) parts.push('pushes water onto ' + pushed.slice(0, 3).join(' '));
    }
    return parts.length ? parts.join('.  ') + '.' : 'nobody walks and no house floods.';
  }
  function shadowIdle() {
    const lastDay = G.shadow.reduce((m, p) => Math.max(m, p.day), 0);
    return lastDay && lastDay < G.day - 1 ? 'The shadow\'s week is set: its last plank that mattered was day ' + lastDay
      : 'Yesterday the shadow saw no plank worth spending';
  }
  function shadowNotLost(day) { return G.map.total - (G.shadowRun && day >= 1 ? G.shadowRun.days[day - 1].lost : 0); }
  // people the river takes tonight if the day ends as planned now
  function atRisk(rec) {
    let n = 0;
    for (const k of rec.drowned) n += G.map.houses[k].people;
    for (const k of rec.rafted) n += Math.max(0, G.map.houses[k].people - S.RAFT_SEATS);
    return n;
  }
  function shadowPlanks(day) { return G.shadow ? G.shadow.filter(p => p.day === day) : []; }
  function say(m) { G.msg = m; G.msgT = 3; }

  function place(i) {
    if (G.phase !== 'plan' || i < 0) return false;
    if (G.planks <= 0) { SND.play('error', { vol: 0.6 }); say('No planks left today. Press Space to end the day.'); return false; }
    if (G.use === 'fire' && G.day > S.DAYS - 2) { say('Too late for a signal fire: the planks would arrive after the flood.'); return false; }
    if (!S.canPlace(G.map, G.st, G.use, i)) { SND.play('error', { vol: 0.6 }); say(whyNot(G.use, i)); return false; }
    G.placements.push({ day: G.day, use: G.use, i });
    refresh();
    woodBurst(i); G.shake = Math.max(G.shake, 3);
    if (G.use === 'bridge' || G.use === 'levee') { SND.play('hammer' + (1 + (i % 3)), { vary: 0.1 }); SND.play('hammer' + (1 + ((i + 1) % 3)), { vary: 0.1, delay: 0.16, vol: 0.8 }); }
    else if (G.use === 'raft') SND.play('plank', { vary: 0.1 });
    else { SND.whoosh(); SND.play('thud', { vol: 0.5 }); }
    return true;
  }
  function whyNot(use, i) {
    const m = G.map;
    if (m.h[i] === S.HILL) return 'The hill is already safe.';
    if (G.st.struct[i]) return 'Something already stands on ' + S.coord(i) + '.';
    const hs = m.houseAt[i];
    if (use === 'raft') return hs < 0 ? 'Rafts are tied to houses.' : 'Nobody is home at the ' + m.houses[hs].name + ' house.';
    if (hs >= 0) return 'That is a house. Rafts go on houses.';
    if (use === 'levee') return 'A levee cannot stand in the river channel.';
    if (use === 'fire') return 'A signal fire needs dry ground.';
    return 'Cannot place that here.';
  }
  function undo() {
    if (G.phase !== 'plan') return;
    const t = today();
    if (!t.length) return;
    G.placements.splice(G.placements.lastIndexOf(t[t.length - 1]), 1);
    refresh();
    SND.play('undo');
  }
  const FOLK = [85, 86, 87, 88, 98, 99, 100, 109, 112, 97];
  function endDay() {
    if (G.phase !== 'plan') return;
    finishGuide();
    if (G.planks > 0) say(G.planks > 1 ? 'Your unspent planks washed away.' : 'Your unspent plank washed away.');
    const run = S.run(G.map, G.placements, G.day);
    const rec = run.days[G.day - 1];
    const prev = G.st.wet;
    const newTiles = rec.order.filter(i => !prev[i]);
    const dryTiles = [];
    for (let i = 0; i < S.N; i++) if (prev[i] && !rec.wet[i] && G.map.h[i] !== S.RIVER) dryTiles.push(i);
    const walkers = rec.walked.map((w, k) => ({ house: w.house, path: w.path, start: 0.25 + k * 0.18, sprite: FOLK[w.house % FOLK.length], done: false }));
    const walkEnd = walkers.reduce((m, w) => Math.max(m, w.start + (w.path.length - 1) / WALK_SPEED), 0.4);
    const floodStart = walkEnd + 0.3, floodDur = Math.min(2.2, 0.5 + newTiles.length * 0.06);
    G.dusk = {
      t: 0, rec, prev, newTiles, dryTiles, walkers, floodStart, floodDur, revealed: new Uint8Array(S.N),
      sunk: new Set(), rafts: [], end: floodStart + floodDur + 0.9, struct: S.structures(G.map, G.placements),
    };
    G.phase = 'dusk';
    G.rainK = Math.min(1, 0.5 + G.map.crest[G.day - 1] / 60);
    if (G.map.crest[G.day - 1] === Math.max.apply(null, G.map.crest)) { G.shake = 10; say('The crest arrives tonight.'); }
    SND.play('bell', { vol: 0.55 });
    SND.rainLevel(0.11);
  }
  const WALK_SPEED = 7;
  function nearestHill(i) {
    let best = -1, bd = 1e9;
    for (let j = 0; j < S.N; j++) if (G.map.h[j] === S.HILL) {
      const d = Math.abs(j % S.W - i % S.W) + Math.abs(Math.floor(j / S.W) - Math.floor(i / S.W));
      if (d < bd) { bd = d; best = j; }
    }
    return best;
  }
  function updateDusk(dt) {
    const D = G.dusk; if (!D) return;
    D.t += dt * (G.fast ? 5 : G.day > 1 ? 2.2 : 1); // the first night plays slow, later ones brisk
    for (const w of D.walkers) {
      if (!w.left && D.t >= w.start) { w.left = true; SND.play('safe', { vol: 0.7, delay: 0.05 }); float(tileX(w.house >= 0 ? G.map.houses[w.house].i : 0) + T / 2, tileY(G.map.houses[w.house].i), '+' + G.map.houses[w.house].people + ' safe', '#9be38f'); }
      if (!w.done && D.t >= w.start + (w.path.length - 1) / WALK_SPEED) { w.done = true; G.campers.push({ i: campSpot(w.path[w.path.length - 1]), sprite: w.sprite, k: G.campers.length }); }
    }
    if (D.walkers.some(w => w.left && !w.done)) SND.play('step' + Math.floor(Math.random() * 4), { gap: 0.14, vol: 0.5, vary: 0.2 });
    if (D.t >= D.floodStart) {
      const f = Math.min(1, (D.t - D.floodStart) / D.floodDur);
      const n = Math.floor(f * D.newTiles.length + 1e-6);
      for (let k = 0; k < n; k++) {
        const i = D.newTiles[k];
        if (D.revealed[i]) continue;
        D.revealed[i] = 1;
        const hs = G.map.houseAt[i];
        SND.splash(false); ring(i, false);
        if (hs >= 0 && D.rec.drowned.includes(hs)) { D.sunk.add(hs); SND.splash(true); ring(i, true); G.shake = Math.max(G.shake, 7); SND.play('drown', { vol: 0.45, gap: 1.5 }); float(tileX(i) + T / 2, tileY(i), '-' + G.map.houses[hs].people, '#ff8a7a'); }
        if (hs >= 0 && D.rec.rafted.includes(hs)) {
          const H = G.map.houses[hs];
          D.rafts.push({ from: i, to: nearestHill(i), t0: D.t, hs });
          SND.splash(false); SND.play('safe', { vol: 0.7 });
          float(tileX(i) + T / 2, tileY(i), '+' + Math.min(S.RAFT_SEATS, H.people) + ' rafted', '#9be38f');
          if (H.people > S.RAFT_SEATS) float(tileX(i) + T / 2, tileY(i) + 18, '-' + (H.people - S.RAFT_SEATS), '#ff8a7a');
        }
      }
    }
    if (D.t >= D.end) finishDusk();
  }
  function finishDusk() {
    const D = G.dusk;
    for (const r of D.rafts) G.campers.push({ i: campSpot(r.to), sprite: FOLK[r.hs % FOLK.length], k: G.campers.length, raft: true });
    G.dusk = null; G.fast = false;
    if (G.day >= S.DAYS) { enterResults(); return; }
    G.day++;
    G.phase = 'plan';
    refresh();
    const mine = G.map.total - (G.runSoFar.days.length ? G.runSoFar.days[G.runSoFar.days.length - 1].lost : 0), sh = shadowNotLost(G.day - 1);
    const sp = shadowPlanks(G.day - 1).map(p => USE_INFO[p.use].name.toLowerCase() + (p.use === 'fire' ? '' : ' on ' + S.coord(p.i))).join(' and ');
    SND.play('dawn', { vol: 0.6 });
    G.rainK = Math.min(1, 0.2 + G.map.crest[G.day - 1] / 80);
    SND.rainLevel(0.05 + 0.012 * G.map.crest[G.day - 1] / 4);
    G.card = { t: 0, title: 'DAY ' + G.day, sub: 'The river brings ' + G.map.crest[G.day - 1] + ' tiles of water tonight',
      sub2: 'Not lost so far:  you ' + mine + '  /  shadow ' + sh, sub3: G.shadow ? (sp ? 'Yesterday the shadow spent its plank: ' + sp : shadowIdle()) : '' };
  }
  // spread families over the hill: the free hill tile nearest to where they arrive
  function campSpot(i) {
    const used = new Map();
    for (const c of G.campers) used.set(c.i, (used.get(c.i) || 0) + 1);
    let best = i, bd = 1e9;
    for (let j = 0; j < S.N; j++) if (G.map.h[j] === S.HILL) {
      const d = Math.abs(j % S.W - i % S.W) + Math.abs(Math.floor(j / S.W) - Math.floor(i / S.W)) + 3 * (used.get(j) || 0);
      if (d < bd) { bd = d; best = j; }
    }
    return best;
  }
  function float(x, y, str, col) { G.floats.push({ x, y, str, col, t: 0 }); }

  // ---------- guided first day (Mill Bend) ----------
  const ABBOT = 1 * S.W + 4; // E2
  const GUIDE = [
    { say: 'Point at the map (on a touch screen, tap once). Dashed blue tiles are where the river reaches tonight.' },
    { say: 'A red ! marks a house the river takes tonight. Point at the Abbot house, E2.', tile: ABBOT },
    { say: 'Press 2 for a levee and point at tiles near the river. Orange = water pushed there instead, green = kept dry.' },
    { say: 'A levee only moves the water. Press 3 for a raft and click the Abbot house: if it floods, the raft floats 2 to the hill.', tile: ABBOT },
    { say: 'Plank spent. Press Space or END DAY to end the day and watch the river rise.' },
  ];
  function guideDone() { try { return localStorage.getItem('lastplank.guided') === '1'; } catch (e) { return false; } }
  function updateGuide(dt) {
    const g = G.guide;
    if (!g || G.phase !== 'plan' || G.card || G.paused) return;
    const next = () => { g.step++; g.t = 0; SND.play('click', { vol: 0.5 }); };
    if (today().length && g.step < 4) { g.step = 4; g.t = 0; return; }
    if (g.step === 0) { if (G.hover >= 0) g.t += dt; if (g.t > 0.9) next(); }
    else if (g.step === 1) { if (G.hover === ABBOT) g.t += dt; if (g.t > 0.5) next(); }
    else if (g.step === 2) { if (G.use === 'levee' && forecast(G.hover)) g.t += dt; if (g.t > 1.2) next(); }
  }
  function finishGuide() {
    if (!G.guide) return;
    G.guide = null;
    try { localStorage.setItem('lastplank.guided', '1'); } catch (e) { /* storage may be blocked */ }
  }
  function drawGuide() {
    const g = G.guide; if (!g || G.phase !== 'plan' || G.card) return;
    const st = GUIDE[g.step], pulse = 0.5 + 0.5 * Math.sin(G.t * 5);
    if (st.tile !== undefined) {
      const x = tileX(st.tile), y = tileY(st.tile);
      ctx.strokeStyle = 'rgba(255,214,90,' + (0.5 + 0.5 * pulse) + ')'; ctx.lineWidth = 3;
      ctx.strokeRect(x - 3 - pulse * 3, y - 3 - pulse * 3, T + 6 + pulse * 6, T + 6 + pulse * 6);
    }
    ctx.fillStyle = 'rgba(20,16,10,0.88)'; ctx.fillRect(212, 4, 680, 50);
    ctx.strokeStyle = '#ffd27a'; ctx.lineWidth = 2; ctx.strokeRect(212, 4, 680, 50);
    text((g.step + 1) + '/' + GUIDE.length, 882, 8, 16, '#a88c66', 'right');
    wrapClip(st.say, 220, 10, 620, '#ffd27a');
  }

  function cycleUse(dir) {
    const k = S.USES.indexOf(G.use);
    G.use = S.USES[(k + dir + S.USES.length) % S.USES.length];
  }

  // deterministic decoration: trees on the hill and high ground, tufts on meadows
  function makeDeco(map) {
    const d = new Array(S.N).fill(-1);
    let seed = 7 + map.name.length * 13;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const trees = [4, 5, 16, 28, 3, 27];
    for (let i = 0; i < S.N; i++) {
      const h = map.h[i], r = rnd();
      if (map.houseAt[i] >= 0) continue;
      if (h === S.HILL) d[i] = r < 0.45 ? trees[Math.floor(rnd() * trees.length)] : (r < 0.6 ? 2 : -1);
      else if (h >= 4) d[i] = r < 0.35 ? trees[Math.floor(rnd() * 3)] : -1;
      else if (h === 3) d[i] = r < 0.18 ? 2 : -1;
      else if (h === 1) d[i] = r < 0.3 ? 1 : -1;
    }
    return d;
  }

  const tileX = i => OX + (i % S.W) * T;
  const tileY = i => OY + Math.floor(i / S.W) * T;

  // ---------- effects ----------
  function woodBurst(i) {
    const cx = tileX(i) + T / 2, cy = tileY(i) + T / 2;
    for (let k = 0; k < 12; k++) {
      const a = Math.random() * Math.PI * 2, v = 60 + Math.random() * 140;
      G.parts.push({ kind: 'chip', x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120, t: 0, life: 0.7 + Math.random() * 0.4,
        sx: 16 * (79 % 12) + Math.floor(Math.random() * 12), sy: 16 * Math.floor(79 / 12) + 4 + Math.floor(Math.random() * 8), r: Math.random() * 6, vr: (Math.random() - 0.5) * 14 });
    }
    G.pops[i] = 0;
  }
  function ring(i, big) {
    G.parts.push({ kind: 'ring', x: tileX(i) + T / 2, y: tileY(i) + T / 2, t: 0, life: big ? 0.9 : 0.5, size: big ? 90 : 46 });
    if (big) for (let k = 0; k < 8; k++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2, v = 90 + Math.random() * 120;
      G.parts.push({ kind: 'drop', x: tileX(i) + T / 2, y: tileY(i) + T / 2, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, life: 0.6 });
    }
  }
  function smoke(x, y) {
    G.parts.push({ kind: 'smoke', x: x + (Math.random() - 0.5) * 10, y, vx: (Math.random() - 0.5) * 10 + 8, vy: -30 - Math.random() * 20, t: 0, life: 1.6 + Math.random() * 0.6, r: Math.random() * 6 });
  }
  function updateFx(dt) {
    for (const p of G.parts) {
      p.t += dt;
      if (p.kind === 'chip' || p.kind === 'drop') { p.vy += 520 * dt; p.x += p.vx * dt; p.y += p.vy * dt; if (p.r !== undefined) p.r += p.vr * dt; }
      if (p.kind === 'smoke') { p.x += p.vx * dt; p.y += p.vy * dt; }
    }
    G.parts = G.parts.filter(p => p.t < p.life);
    for (const k in G.pops) { G.pops[k] += dt; if (G.pops[k] > 0.4) delete G.pops[k]; }
    G.shake = Math.max(0, G.shake - dt * 18);
    if (G.phase === 'plan' || G.phase === 'dusk') {
      for (const p of G.placements) if (p.use === 'fire' && p.day === G.day && Math.random() < dt * 6) smoke(tileX(p.i) + T / 2, tileY(p.i) - 10);
    }
    // rain
    const want = Math.floor(40 + 140 * G.rainK);
    while (G.rain.length < want) G.rain.push({ x: Math.random() * VW, y: Math.random() * VH, v: 500 + Math.random() * 300 });
    if (G.rain.length > want) G.rain.length = want;
    for (const r of G.rain) { r.y += r.v * dt; r.x -= r.v * 0.22 * dt; if (r.y > VH) { r.y = -10; r.x = Math.random() * (VW + 100); } }
  }
  function drawFx() {
    for (const p of G.parts) {
      const f = p.t / p.life;
      if (p.kind === 'chip') {
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.globalAlpha = 1 - f * f;
        ctx.drawImage(IMG.dungeon, p.sx, p.sy, 4, 3, -6, -4, 12, 9);
        ctx.restore();
      } else if (p.kind === 'ring' && G.ringImg) {
        const s = p.size * (0.3 + 0.7 * f);
        ctx.globalAlpha = 0.8 * (1 - f); ctx.drawImage(G.ringImg, p.x - s / 2, p.y - s / 2, s, s); ctx.globalAlpha = 1;
      } else if (p.kind === 'drop' && G.ringImg) {
        ctx.globalAlpha = 1 - f; ctx.drawImage(G.ringImg, p.x - 4, p.y - 4, 8, 8); ctx.globalAlpha = 1;
      } else if (p.kind === 'smoke' && G.smokeImg) {
        const s = 20 + 40 * f;
        ctx.globalAlpha = 0.45 * (1 - f); ctx.drawImage(G.smokeImg, p.x - s / 2, p.y - s / 2, s, s); ctx.globalAlpha = 1;
      }
    }
  }
  function drawRain() {
    ctx.save();
    ctx.beginPath(); ctx.rect(OX, OY, MW, MH); ctx.clip();
    ctx.strokeStyle = 'rgba(200,225,255,0.28)'; ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (const r of G.rain) { ctx.moveTo(r.x, r.y); ctx.lineTo(r.x - 4, r.y + 16); }
    ctx.stroke();
    ctx.restore();
  }

  // ---------- drawing ----------
  const SHADE = { 1: 'rgba(25,45,60,0.42)', 2: 'rgba(30,50,20,0.2)', 3: 'rgba(0,0,0,0)', 4: 'rgba(255,250,200,0.10)', 5: 'rgba(255,250,200,0.18)' };

  function drawTerrain(map, wet) {
    for (let i = 0; i < S.N; i++) {
      const x = tileX(i), y = tileY(i), h = map.h[i];
      if (h === S.RIVER) continue;
      spr('town', 0, x, y);
      if (h === S.HILL) { ctx.fillStyle = 'rgba(255,245,170,0.3)'; ctx.fillRect(x, y, T, T); }
      else { ctx.fillStyle = SHADE[h]; ctx.fillRect(x, y, T, T); }
    }
    // terrace edges: a dark lip where the ground steps down
    for (let i = 0; i < S.N; i++) {
      const h = map.h[i]; if (h === S.RIVER) continue;
      const x = tileX(i), y = tileY(i), col = i % S.W, row = Math.floor(i / S.W);
      const hh = j => map.h[j] === S.HILL ? 6 : map.h[j];
      const me = hh(i);
      ctx.fillStyle = 'rgba(40,30,20,0.45)';
      if (row < S.H - 1 && map.h[i + S.W] !== S.RIVER && hh(i + S.W) < me) ctx.fillRect(x, y + T - 4, T, 4);
      if (col < S.W - 1 && map.h[i + 1] !== S.RIVER && hh(i + 1) < me) ctx.fillRect(x + T - 3, y, 3, T);
      if (col > 0 && map.h[i - 1] !== S.RIVER && hh(i - 1) < me) ctx.fillRect(x, y, 3, T);
      ctx.fillStyle = 'rgba(255,255,230,0.18)';
      if (row > 0 && map.h[i - S.W] !== S.RIVER && hh(i - S.W) < me) ctx.fillRect(x, y, T, 3);
    }
    // river channel
    for (let i = 0; i < S.N; i++) if (map.h[i] === S.RIVER) drawWater(i, 1, 0);
  }

  function drawWater(i, alpha, depth) {
    const x = tileX(i), y = tileY(i);
    spr('battle', 37, x, y, T, alpha);
    const ph = Math.sin(G.t * 2.2 + (i % S.W) * 0.7 + Math.floor(i / S.W) * 1.3);
    ctx.fillStyle = 'rgba(255,255,255,' + (0.05 + 0.05 * ph) * alpha + ')';
    ctx.fillRect(x, y, T, T);
    if (depth) { ctx.fillStyle = 'rgba(20,60,120,' + 0.18 * alpha + ')'; ctx.fillRect(x, y, T, T); }
  }

  function drawDeco(map) {
    for (let i = 0; i < S.N; i++) if (G.deco[i] >= 0) spr('town', G.deco[i], tileX(i), tileY(i));
  }

  function drawHouses(map) {
    for (const hs of map.houses) {
      const x = tileX(hs.i), y = tileY(hs.i);
      spr('town', hs.id % 2 ? 63 : 67, x, y);
      badge(x + T - 14, y - 2, String(hs.people), '#ffe9a8');
    }
  }
  function badge(x, y, str, col) {
    ctx.fillStyle = 'rgba(30,22,20,0.85)';
    ctx.beginPath(); ctx.arc(x + 7, y + 8, 9, 0, Math.PI * 2); ctx.fill();
    text(str, x + 7, y + 1, 16, col, 'center');
  }

  function drawGridLabels() {
    for (let c = 0; c < S.W; c++) text(S.COLS[c], OX + c * T + T / 2, OY - 16, 16, '#9fb0c8', 'center');
    for (let r = 0; r < S.H; r++) text(String(r + 1), OX + MW + 4, OY + r * T + 16, 16, '#9fb0c8');
  }

  function drawForecast() {
    if (G.phase !== 'plan' || G.card) return;
    const hyp = forecast(G.hover);
    const rec = hyp || G.base, base = G.base;
    const pulse = 0.5 + 0.5 * Math.sin(G.t * 4);
    for (let i = 0; i < S.N; i++) {
      if (G.map.h[i] === S.RIVER || !rec.wet[i] || G.st.wet[i]) continue;
      const x = tileX(i), y = tileY(i);
      ctx.fillStyle = 'rgba(90,170,255,' + (0.22 + 0.12 * pulse) + ')';
      ctx.fillRect(x, y, T, T);
      ctx.setLineDash([6, 4]); ctx.strokeStyle = 'rgba(160,215,255,0.9)'; ctx.lineWidth = 2;
      ctx.strokeRect(x + 3, y + 3, T - 6, T - 6); ctx.setLineDash([]);
    }
    if (hyp) for (let i = 0; i < S.N; i++) {
      const x = tileX(i), y = tileY(i);
      if (hyp.wet[i] && !base.wet[i]) { ctx.strokeStyle = 'rgba(255,140,60,' + (0.6 + 0.4 * pulse) + ')'; ctx.lineWidth = 3; ctx.strokeRect(x + 2, y + 2, T - 4, T - 4); }
      if (!hyp.wet[i] && base.wet[i]) { ctx.strokeStyle = 'rgba(140,240,120,0.95)'; ctx.lineWidth = 3; ctx.strokeRect(x + 2, y + 2, T - 4, T - 4); }
    }
    // paths families will walk at dusk
    ctx.fillStyle = 'rgba(160,255,140,0.9)';
    for (const w of rec.walked) for (let k = 0; k < w.path.length; k++) {
      const i = w.path[k];
      const o = Math.sin(G.t * 6 - k) * 2;
      ctx.fillRect(tileX(i) + T / 2 - 3, tileY(i) + T / 2 - 3 + o, 6, 6);
    }
    for (const k of rec.drowned) {
      const hs = G.map.houses[k];
      const bx = tileX(hs.i) + 2, by = tileY(hs.i) - 4 - pulse * 3;
      ctx.fillStyle = '#c8322a'; ctx.beginPath(); ctx.arc(bx + 9, by + 9, 10, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#ffe0c0'; ctx.lineWidth = 2; ctx.stroke();
      text('!', bx + 9, by + 1, 16, '#fff', 'center');
    }
    if (hyp) {
      const x = tileX(G.hover), y = tileY(G.hover);
      if (G.use === 'raft') spr('dungeon', 66, x + T / 2, y + T / 2, T / 2, 0.75);
      else { const ic = USE_INFO[G.use].icon; spr(ic[0], ic[1], x, y, T, 0.6); }
    }
    G.fcText = (hyp ? USE_INFO[G.use].name + ' on ' + S.coord(G.hover) + ': ' : 'Tonight as it stands: ') + forecastText(rec, hyp ? base : null);
  }

  function drawShadow() {
    const sr = G.shadowRun; if (!sr || !G.showShadow) return;
    const d = G.day;
    const wet = d >= 2 ? sr.days[d - 2].wet : null;
    const struct = S.structures(G.map, G.shadow.filter(p => p.day <= (G.phase === 'plan' ? d - 1 : d)));
    ctx.fillStyle = 'rgba(40,20,70,0.35)'; ctx.fillRect(OX, OY, MW, MH);
    for (let i = 0; i < S.N; i++) {
      const x = tileX(i), y = tileY(i);
      if (wet && wet[i] && G.map.h[i] !== S.RIVER) {
        ctx.fillStyle = 'rgba(150,110,255,0.35)'; ctx.fillRect(x, y, T, T);
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    for (let i = 0; i < S.N; i++) if (struct[i]) {
      ctx.globalAlpha = 0.75;
      const ic = struct[i] === 'bridge' ? ['dungeon', 79] : struct[i] === 'levee' ? ['town', 72] : ['dungeon', 66];
      spr(ic[0], ic[1], tileX(i) + 6, tileY(i) + 6, T - 12);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = '#c9a6ff'; ctx.lineWidth = 2; ctx.strokeRect(tileX(i) + 4, tileY(i) + 4, T - 8, T - 8);
    }
    const status = d >= 2 ? sr.days[d - 2].status : null;
    if (status) for (const hs of G.map.houses) {
      const st = status[hs.id];
      if (st !== 'home') text(st === 'lost' ? 'x' : 'v', tileX(hs.i) + 6, tileY(hs.i) + T - 20, 16, st === 'lost' ? '#ff9a9a' : '#d6b8ff');
    }
    text('SHADOW TOWN', OX + MW - 8, OY + 6, 16, '#e2d0ff', 'right');
  }

  function drawHover() {
    if (G.hover < 0) return;
    const x = tileX(G.hover), y = tileY(G.hover);
    ctx.strokeStyle = 'rgba(255,240,180,0.9)'; ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, y + 1, T - 2, T - 2);
  }

  function describeTile(i) {
    const m = G.map, h = m.h[i];
    const where = S.coord(i);
    if (h === S.RIVER) return where + '  river channel';
    if (h === S.HILL) return where + '  the hill: families are safe here';
    const hs = m.houseAt[i];
    if (hs >= 0) { const H = m.houses[hs]; return where + '  ' + H.name + ' house, ' + H.people + ' people, ground ' + h; }
    return where + '  ground height ' + h;
  }

  function drawStanding(map, wet) {
    for (let i = 0; i < S.N; i++) if (wet[i] && map.h[i] !== S.RIVER) drawWater(i, 0.82, 1);
  }

  function drawStructures(map, struct, alpha) {
    for (let i = 0; i < S.N; i++) {
      const s = struct[i]; if (!s) continue;
      const x = tileX(i), y = tileY(i);
      const pop = G.pops[i] !== undefined && ctx === mainCtx ? G.pops[i] : -1;
      if (pop >= 0) {
        const k = 1 + 0.35 * Math.sin(Math.min(1, pop / 0.4) * Math.PI) ;
        ctx.save(); ctx.translate(x + T / 2, y + T / 2); ctx.scale(k, k); ctx.translate(-x - T / 2, -y - T / 2);
      }
      if (s === 'bridge') {
        const horiz = (i % S.W > 0 && struct[i - 1] === 'bridge') || (i % S.W < S.W - 1 && struct[i + 1] === 'bridge') ||
          !((i >= S.W && struct[i - S.W] === 'bridge') || (i < S.N - S.W && struct[i + S.W] === 'bridge'));
        spr('dungeon', horiz ? 79 : 67, x, y, T, alpha);
      } else if (s === 'levee') {
        spr('town', 72, x, y, T, alpha);
      } else if (s === 'raft') {
        spr('dungeon', 66, x + T / 2, y + T / 2, T / 2, alpha);
      }
      if (pop >= 0) ctx.restore();
    }
  }

  function drawFires(day) {
    for (const p of G.placements) if (p.use === 'fire' && p.day === day) {
      const x = tileX(p.i), y = tileY(p.i);
      spr('town', 106, x, y);
      if (IMG.flame) {
        const f = 1 + 0.12 * Math.sin(G.t * 12 + p.i);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.85;
        ctx.drawImage(G.fireFlame || IMG.flame, x + T / 2 - 18 * f, y - 6 - 8 * f, 36 * f, 44 * f);
        ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
      }
    }
  }

  function drawHousesState(map, status, wet) {
    for (const hs of map.houses) {
      const x = tileX(hs.i), y = tileY(hs.i), st = status[hs.id];
      if (st === 'lost') { spr('town', hs.id % 2 ? 63 : 67, x, y + 10, T, 0.35); continue; }
      spr('town', hs.id % 2 ? 63 : 67, x, y);
      if (st === 'home') badge(x + T - 14, y - 2, String(hs.people), '#ffe9a8');
      else badge(x + T - 14, y - 2, 'v', '#9be38f');
    }
  }

  function drawPanel() {
    const px = 704, py = OY, pw = 240;
    panel('panel', px, py, pw, MH);
    text(G.map.name.toUpperCase(), px + 16, py + 10, 16, '#f2dcb3');
    if (G.hard) text('HIGH', px + pw - 16, py + 10, 16, '#ff9a8a', 'right');
    text('DAY ' + G.day + ' OF ' + S.DAYS, px + 16, py + 26, 16, '#ffe9a8');
    // planks
    text('PLANKS', px + 16, py + 46, 16, '#f2dcb3');
    for (let k = 0; k < G.planks; k++) spr('dungeon', 79, px + 90 + k * 30, py + 38, 32);
    if (G.planks === 0) text('none left', px + 92, py + 46, 16, '#c9a77a');
    // crest chart
    text('RIVER, TILES OF WATER', px + 16, py + 80, 16, '#f2dcb3');
    const maxV = Math.max.apply(null, G.map.crest) + S.FIRE_WATER;
    for (let d = 1; d <= S.DAYS; d++) {
      const fires = G.placements.filter(p => p.day === d && p.use === 'fire').length;
      const v = G.map.crest[d - 1] + fires * S.FIRE_WATER;
      const bh = Math.round(60 * v / maxV), bx = px + 18 + (d - 1) * 30, by = py + 164 - bh;
      ctx.fillStyle = d === G.day ? '#7fd0ff' : d < G.day ? '#4a6a88' : '#5b8fc0';
      ctx.fillRect(bx, by, 22, bh);
      if (fires) { ctx.fillStyle = '#ff9a3c'; ctx.fillRect(bx, by, 22, Math.round(60 * fires * S.FIRE_WATER / maxV)); }
      text(String(v), bx + 11, by - 16, 16, d === G.day ? '#fff' : '#d8c6a4', 'center');
      text(String(d), bx + 11, py + 168, 16, d === G.day ? '#ffe9a8' : '#a88c66', 'center');
    }
    // families
    text('FAMILIES', px + 16, py + 194, 16, '#f2dcb3');
    const status = G.st.status;
    G.map.houses.forEach((hs, k) => {
      const y = py + 214 + k * 20, st = status[hs.id];
      const col = st === 'lost' ? '#e08070' : st === 'home' ? '#fff3d6' : '#9be38f';
      const lab = st === 'home' ? 'at home' : st === 'walked' ? 'on the hill' : st === 'rafted' ? 'rafted out' : 'lost';
      text(hs.name + ' ' + hs.people, px + 16, y, 16, col);
      text(lab, px + pw - 16, y, 16, col, 'right');
    });
    // the race the results table scores: people not lost so far, you against the shadow
    const tot = G.map.total;
    const lost = G.runSoFar && G.runSoFar.days.length ? G.runSoFar.days[G.runSoFar.days.length - 1].lost : 0;
    text('NOT LOST, OF ' + tot, px + 16, py + MH - 88, 16, '#f2dcb3');
    text('YOU ' + (tot - lost), px + 16, py + MH - 66, 16, '#ffe9a8');
    text(G.shadowRun ? 'SHADOW ' + shadowNotLost(G.day - 1) : 'SHADOW ...', px + pw - 16, py + MH - 66, 16, '#d6b8ff', 'right');
    const risk = G.phase === 'plan' && G.base ? atRisk(G.base) : 0;
    if (G.phase === 'dusk') text('THE RIVER IS RISING', px + 16, py + MH - 40, 16, '#9fd8ff');
    else text('AT RISK TONIGHT ' + risk, px + 16, py + MH - 40, 16, risk ? '#ff9a8a' : '#9be38f');
    text('TAB', px + pw - 16, py + MH - 40, 16, G.showShadow ? '#fff' : '#a88c66', 'right');
  }

  function drawUseBar() {
    S.USES.forEach((u, k) => {
      const x = OX + k * 120, y = 566, sel = G.use === u;
      panel(sel ? 'panelYellow' : 'panelPressed', x, y, 112, 56);
      const ic = USE_INFO[u].icon; spr(ic[0], ic[1], x + 8, y + 8, 40);
      text(USE_INFO[u].key, x + 98, y + 6, 16, sel ? '#3a2a10' : '#f2dcb3', 'right');
      text(USE_INFO[u].name.split(' ').pop(), x + 52, y + 28, 16, sel ? '#3a2a10' : '#fff3d6');
    });
    const tip = USE_INFO[G.use].tip;
    wrap(tip, OX + 488, 568, 312, 16, '#cfd8e6');
    const [bx, by, bw, bh] = ENDBTN, dusk = G.phase === 'dusk';
    panel(dusk ? 'panelPressed' : 'panelBlue', bx, by, bw, bh);
    text(dusk ? 'SKIP' : 'END DAY', bx + bw / 2, by + 10, 16, '#fff', 'center');
    text('space', bx + bw / 2, by + 30, 16, '#d8e6ff', 'center');
  }
  const ENDBTN = [824, 566, 120, 56];
  const inBox = (p, b) => p.x >= b[0] && p.x < b[0] + b[2] && p.y >= b[1] && p.y < b[1] + b[3];
  function wrap(str, x, y, w, size, col) {
    ctx.font = size + 'px KMini';
    const words = str.split(' '); let line = '', yy = y;
    for (const wd of words) {
      const t = line ? line + ' ' + wd : wd;
      if (ctx.measureText(t).width > w && line) { text(line, x, yy, size, col); line = wd; yy += size + 4; }
      else line = t;
    }
    if (line) text(line, x, yy, size, col);
    return yy + size + 4;
  }

  function drawDuskWater(D) {
    const fadeOut = Math.max(0, 1 - Math.max(0, D.t - D.floodStart) / 0.6);
    for (let i = 0; i < S.N; i++) {
      if (G.map.h[i] === S.RIVER) continue;
      if (D.prev[i] && D.rec.wet[i]) drawWater(i, 0.82, 1);
      else if (D.prev[i]) drawWater(i, 0.82 * fadeOut, 1);
    }
    const f = Math.min(1, Math.max(0, (D.t - D.floodStart) / D.floodDur)) * D.newTiles.length;
    for (let k = 0; k < D.newTiles.length; k++) {
      const a = Math.max(0, Math.min(1, f - k));
      if (a > 0) drawWater(D.newTiles[k], 0.82 * a, 1);
    }
  }
  function drawDuskHouses(D) {
    const status = G.st.status;
    for (const hs of G.map.houses) {
      const x = tileX(hs.i), y = tileY(hs.i), st = status[hs.id];
      const walker = D.walkers.find(w => w.house === hs.id);
      if (st === 'lost' || D.sunk.has(hs.id)) {
        spr('town', hs.id % 2 ? 63 : 67, x, y + 10, T, 0.35); continue;
      }
      spr('town', hs.id % 2 ? 63 : 67, x, y);
      if (st === 'home' && !(walker && walker.left) && !D.rafts.some(r => r.hs === hs.id)) badge(x + T - 14, y - 2, String(hs.people), '#ffe9a8');
      else badge(x + T - 14, y - 2, 'v', '#9be38f');
    }
    for (const r of D.rafts) {
      const k = Math.min(1, (D.t - r.t0) / 1.2), e = k * k * (3 - 2 * k);
      const x = tileX(r.from) + (tileX(r.to) - tileX(r.from)) * e, y = tileY(r.from) + (tileY(r.to) - tileY(r.from)) * e;
      spr('dungeon', 66, x + 4, y + 14 + Math.sin(G.t * 6) * 2, 40);
      spr('dungeon', FOLK[r.hs % FOLK.length], x + 8, y + 2, 32);
    }
  }
  function drawWalkers(D) {
    for (const w of D.walkers) {
      if (!w.left || w.done) continue;
      const pos = (D.t - w.start) * WALK_SPEED, k = Math.min(w.path.length - 1, Math.floor(pos)), f = pos - k;
      const a = w.path[k], b = w.path[Math.min(w.path.length - 1, k + 1)];
      const x = tileX(a) + (tileX(b) - tileX(a)) * f, y = tileY(a) + (tileY(b) - tileY(a)) * f;
      const hop = Math.abs(Math.sin(pos * Math.PI)) * 6;
      spr('dungeon', w.sprite, x + 8, y + 6 - hop, 32);
    }
  }
  function drawCampers() {
    for (const c of G.campers) {
      const ox = (c.k * 13) % 24, oy = (c.k * 7) % 14;
      spr('dungeon', c.sprite, tileX(c.i) + 4 + ox, tileY(c.i) + 4 + oy + Math.sin(G.t * 3 + c.k) * 1.5, 28);
    }
  }
  function drawFloats() {
    for (const f of G.floats) {
      const a = Math.max(0, 1 - f.t / 1.6);
      ctx.globalAlpha = a;
      text(f.str, f.x, f.y - f.t * 28, 16, f.col, 'center');
      ctx.globalAlpha = 1;
    }
  }
  function drawCard() {
    const c = G.card; if (!c) return;
    const a = c.t < 0.25 ? c.t / 0.25 : c.t > 1.5 ? Math.max(0, 1 - (c.t - 1.5) / 0.4) : 1;
    ctx.globalAlpha = a;
    panel('panel', OX + MW / 2 - 310, OY + MH / 2 - 56, 620, c.sub3 ? 150 : c.sub2 ? 120 : 104);
    text(c.title, OX + MW / 2, OY + MH / 2 - 40, 32, '#ffe9a8', 'center');
    text(c.sub, OX + MW / 2, OY + MH / 2 + 6, 16, '#fff3d6', 'center');
    if (c.sub2) text(c.sub2, OX + MW / 2, OY + MH / 2 + 28, 16, '#d6b8ff', 'center');
    if (c.sub3) text(c.sub3, OX + MW / 2, OY + MH / 2 + 56, 16, '#c9b0ef', 'center');
    ctx.globalAlpha = 1;
  }

  function drawHeights() {
    for (let i = 0; i < S.N; i++) {
      const h = G.map.h[i]; if (h === S.RIVER || h === S.HILL) continue;
      text(String(h), tileX(i) + 4, tileY(i) + T - 18, 16, '#fff6c8');
    }
  }
  // two lines at most, smaller text if needed
  function wrapClip(str, x, y, w, col) {
    ctx.font = '16px KMini';
    const words = str.split(' '); const lines = []; let line = '';
    for (const wd of words) { const t = line ? line + ' ' + wd : wd; if (ctx.measureText(t).width > w && line) { lines.push(line); line = wd; } else line = t; }
    if (line) lines.push(line);
    lines.slice(0, 2).forEach((l, k) => text(k === 1 && lines.length > 2 ? l + '...' : l, x, y + k * 20, 16, col));
  }
  function render() {
    ctx.fillStyle = '#1b1f2a'; ctx.fillRect(0, 0, VW, VH);
    if (G.phase === 'title') { drawTitle(); return; }
    if (!G.map) return;
    const D = G.dusk;
    if (G.phase === 'results') { drawResults(); return; }
    const st = G.st;
    ctx.save();
    if (G.shake > 0) ctx.translate((Math.random() - 0.5) * G.shake, (Math.random() - 0.5) * G.shake);
    const struct = D ? D.struct : st.struct;
    drawTerrain(G.map);
    for (let i = 0; i < S.N; i++) if (G.deco[i] >= 0 && !struct[i]) spr('town', G.deco[i], tileX(i), tileY(i));
    if (D) drawDuskWater(D); else drawStanding(G.map, st.wet);
    drawStructures(G.map, struct);
    drawFires(G.day);
    if (D) drawDuskHouses(D); else drawHousesState(G.map, st.status, st.wet);
    drawCampers();
    if (D) drawWalkers(D);
    if (D) {
      const a = Math.min(0.32, D.t * 0.4) * (D.t > D.end - 0.5 ? Math.max(0, (D.end - D.t) / 0.5) : 1);
      ctx.fillStyle = 'rgba(12,18,48,' + a + ')'; ctx.fillRect(OX, OY, MW, MH);
    }
    drawFx();
    drawRain();
    drawFloats();
    ctx.restore();
    drawGridLabels();
    if (!G.showShadow) drawForecast();
    drawShadow();
    drawHover();
    if (G.heights) drawHeights();
    text('LAST PLANK', OX, 12, 32, '#ffe9a8');
    if (G.phase === 'dusk' && !G.fast) text(G.day > 1 ? 'SPACE OR CLICK: SKIP AHEAD' : 'NIGHT FALLS.  SPACE OR CLICK: SKIP AHEAD', 220, 18, 16, '#9fb0c8');
    if (G.guide) drawGuide();
    else if (G.phase === 'plan' && !G.card) {
      const tip = G.mapIndex === 0 && G.day <= TIPS.length && G.hover < 0 ? TIPS[G.day - 1] : null;
      if (tip) wrapClip(tip, 220, 10, 660, '#ffd27a');
      else if (G.fcText) wrapClip(G.fcText, 220, 10, 660, '#9fd8ff');
    }
    if (G.paused) drawPause();
    drawPanel();
    drawUseBar();
    if (G.msgT > 0) text(G.msg, OX + MW / 2, OY + MH - 30, 16, '#ffd27a', 'center');
    else if (G.hover >= 0) text(describeTile(G.hover), OX + 4, OY + MH - 24, 16, '#fff3d6');
    drawCard();
  }

  // ---------- results ----------
  function enterResults() {
    G.phase = 'results';
    G.result = S.run(G.map, G.placements);
    if (!G.shadowRun) { G.shadow = window.Planner.prune(G.map, window.Planner.fromDef(G.map) || window.Planner.shadowPlan(G.map, 4)); G.shadowRun = S.run(G.map, G.shadow); }
    const mine = G.result.saved, sh = G.shadowRun.saved, tot = G.map.total;
    G.bestKnown = Math.max(G.map.def.best || 0, sh);
    G.stars = mine * 2 < tot ? 0 : mine < sh ? 1 : mine < G.bestKnown ? 2 : 3;
    G.scrub = 1; G.scrubT = 0; G.scrubAuto = true;
    G.diag = null; G.viewBest = false;
    G.bestPlan = window.Planner.fromDef(G.map, 'bestWeek') || G.shadow;
    G.bestRun = S.run(G.map, G.bestPlan);
    try {
      const key = starKey(G.mapIndex);
      if (G.stars > (+localStorage.getItem(key) || 0)) localStorage.setItem(key, String(G.stars));
    } catch (e) { /* storage may be blocked in an iframe */ }
    setTimeout(() => { if (G.phase === 'results') G.diag = diagnose(); }, 60);
    SND.play(G.stars >= 2 ? 'win' : 'lose', { vol: 0.7 });
    SND.rainLevel(0.03);
  }

  const useWord = u => u === 'fire' ? 'signal fire' : u;
  function names(list) {
    const n = list.map(k => G.map.houses[k].name);
    return n.length <= 1 ? n.join('') : n.slice(0, -1).join(', ') + ' and ' + n[n.length - 1];
  }
  function diagnose() {
    const m = G.map, P = G.placements, mineRun = G.result, mine = mineRun.saved, sh = G.shadowRun.saved;
    const lines = [];
    const best = P.length ? window.Planner.bestSwap(m, P) : null;
    if (best && best.gain > 0) {
      const p = P[best.k], a = best.alt, altRun = S.run(m, best.placements);
      const gone = m.houses.filter(hs => mineRun.status[hs.id] === 'lost' && altRun.status[hs.id] !== 'lost').map(hs => hs.id);
      let why = '';
      if (p.use === 'levee') {
        const drownedHere = [];
        for (const k of gone) for (const d of mineRun.days) if (d.drowned.includes(k) && !altRun.days[d.day - 1].wet[m.houses[k].i]) drownedHere.push(k);
        if (drownedHere.length) why = 'pushed the water into the ' + names(drownedHere) + ' house' + (drownedHere.length > 1 ? 's' : '');
        else {
          let pushed = -1;
          for (const d of mineRun.days) if (d.day >= p.day) { for (let i = 0; i < S.N; i++) if (d.wet[i] && !altRun.days[d.day - 1].wet[i] && m.houseAt[i] < 0) { pushed = i; break; } if (pushed >= 0) break; }
          why = pushed >= 0 ? 'sent the crest onto ' + S.coord(pushed) : 'held back water that would have done less harm';
        }
      } else if (p.use === 'bridge') {
        const used = mineRun.days.some(d => d.walked.some(w => w.path.includes(p.i)));
        why = used ? 'carried fewer people than it could have' : 'went into a crossing nobody walked';
      } else if (p.use === 'raft') {
        const hs = m.houseAt[p.i], st = mineRun.status[hs];
        why = st === 'rafted' ? 'carried only ' + Math.min(S.RAFT_SEATS, m.houses[hs].people) + ' of the ' + m.houses[hs].name + 's' : 'was never needed';
      } else {
        why = 'raised the river by ' + S.FIRE_WATER + ' that night';
      }
      let alt = 'a ' + useWord(a.use) + (a.use === 'fire' ? '' : ' on ' + S.coord(a.i));
      const walkedAlt = [];
      for (const d of altRun.days) for (const w of d.walked) if (mineRun.status[w.house] !== 'walked') walkedAlt.push({ k: w.house, day: d.day });
      let eff;
      if (a.use === 'bridge' && walkedAlt.length) eff = 'would have let the ' + names(walkedAlt.map(x => x.k)) + ' famil' + (walkedAlt.length > 1 ? 'ies' : 'y') + ' walk out on day ' + walkedAlt[0].day;
      else if (a.use === 'levee' && gone.length) eff = 'would have kept the ' + names(gone) + ' house' + (gone.length > 1 ? 's' : '') + ' dry';
      else if (a.use === 'raft') eff = 'would have carried two of the ' + m.houses[m.houseAt[a.i]].name + 's to the hill';
      else if (a.use === 'fire') eff = 'would have brought ' + S.FIRE_PLANKS + ' more planks on day ' + (a.day + 2);
      else eff = 'would have changed what the river did next';
      lines.push('Day ' + p.day + ': your ' + useWord(p.use) + (p.use === 'fire' ? '' : ' on ' + S.coord(p.i)) + ' ' + why + '.');
      lines.push('Instead, ' + alt + ' ' + eff + ': ' + best.v + ' safe, ' + (best.gain > 0 ? '+' + best.gain : '') + '.');
    } else if (P.length) {
      const vals = window.Planner.plankValues(m, P);
      let k = 0; vals.forEach((v, n) => { if (v > vals[k]) k = n; });
      lines.push('No single plank could have been better spent this run.');
      if (vals[k] > 0) lines.push('Your best plank: day ' + P[k].day + ', ' + useWord(P[k].use) + (P[k].use === 'fire' ? '' : ' on ' + S.coord(P[k].i)) + ', worth ' + vals[k] + ' people.');
    } else lines.push('You never spent a plank. The river did as it pleased.');
    // what the shadow did differently
    const sv = window.Planner.plankValues(m, G.shadow);
    let sk = 0; sv.forEach((v, n) => { if (v > sv[sk]) sk = n; });
    const sp = G.shadow[sk];
    if (sp && sv[sk] > 0) lines.push((sh > mine ? 'The shadow won with ' : 'The shadow leaned on ') + 'its day ' + sp.day + ' ' + useWord(sp.use) + (sp.use === 'fire' ? '' : ' on ' + S.coord(sp.i)) + ', worth ' + sv[sk] + ' people.');
    const bk = G.bestRun.saved;
    lines.push(mine >= bk ? 'You matched the best week anyone has found here (' + bk + ' safe). Press B to compare it with yours.'
      : 'Second run? The best known week saves ' + bk + '. Press B to watch it night by night.');
    return lines;
  }

  function worldAt(run, placements, night) {
    if (night === 0) return { wet: S.run(G.map, [], 0).finalWet, struct: [], status: G.map.houses.map(() => 'home') };
    const d = run.days[night - 1];
    return { wet: d.wet, struct: S.structures(G.map, placements.filter(p => p.day <= night)), status: d.status };
  }
  function drawWorldSmall(w, x, y, label, col) {
    ctx = offCtx;
    ctx.clearRect(0, 0, VW, VH);
    drawTerrain(G.map);
    for (let i = 0; i < S.N; i++) if (G.deco[i] >= 0 && !w.struct[i]) spr('town', G.deco[i], tileX(i), tileY(i));
    drawStanding(G.map, w.wet);
    drawStructures(G.map, w.struct);
    drawHousesState(G.map, w.status, w.wet);
    ctx = mainCtx;
    ctx.drawImage(off, OX, OY, MW, MH, x, y, MW / 2, MH / 2);
    ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.strokeRect(x - 2, y - 2, MW / 2 + 4, MH / 2 + 4);
    text(label, x, y - 22, 16, col);
  }
  const RB = { retry: [16, 572, 180, 52], next: [208, 572, 220, 52], best: [440, 572, 260, 52] };
  const BEST_COL = '#ffd24a';
  // the right-hand timeline: the shadow's week, or the best week known
  function rightWeek() {
    return G.viewBest ? { plan: G.bestPlan, run: G.bestRun, name: 'BEST WEEK', col: BEST_COL } : { plan: G.shadow, run: G.shadowRun, name: 'SHADOW', col: '#d6b8ff' };
  }
  function toggleBest() {
    G.viewBest = !G.viewBest; G.scrub = 1; G.scrubT = 0; G.scrubAuto = true;
    SND.play('switch');
  }
  function drawResults() {
    const m = G.map, mine = G.result.saved, sh = G.shadowRun.saved;
    text('THE CREST HAS PASSED', OX, 12, 32, '#ffe9a8');
    text(m.name.toUpperCase() + (G.hard ? '   HIGH WATER, +20%' : ''), OX + 2, 48, 16, '#9fb0c8');
    for (let k = 0; k < 3; k++) {
      const x = 520 + k * 44, on = k < G.stars;
      ctx.globalAlpha = on ? 1 : 0.25;
      if (G.goldStar) ctx.drawImage(G.goldStar, x, 6, 44, 44);
      ctx.globalAlpha = 1;
    }
    text(['TRY AGAIN', 'HALF THE VILLAGE SAFE', mine > sh ? 'BEAT YOUR SHADOW' : 'MATCHED YOUR SHADOW', 'BEST WEEK FOUND'][G.stars], 660, 12, 16, '#ffe9a8');
    text('BEST KNOWN: ' + G.bestKnown + ' SAFE', 660, 32, 16, '#9fb0c8');
    const n = G.scrub;
    const alive = (r, d) => m.total - r.days[d - 1].lost;
    drawWorldSmall(worldAt(G.result, G.placements, n), 16, 100, 'YOU   ' + alive(G.result, n) + ' OF ' + m.total + ' NOT LOST', '#ffe9a8');
    const R = rightWeek();
    drawWorldSmall(worldAt(R.run, R.plan, n), 368, 100, R.name + '   ' + alive(R.run, n) + ' NOT LOST', R.col);
    // scrubber
    for (let d = 1; d <= S.DAYS; d++) {
      const x = 16 + (d - 1) * 50, y = 352, on = d === n;
      panel(on ? 'panelYellow' : 'panelPressed', x, y, 44, 36);
      text(String(d), x + 22, y + 10, 16, on ? '#3a2a10' : '#f2dcb3', 'center');
    }
    if (G.viewBest) {
      const pl = G.bestPlan.filter(p => p.day === n).map(p => useWord(p.use) + (p.use === 'fire' ? '' : ' on ' + S.coord(p.i)));
      text('DAY ' + n + ': ' + (pl.length ? pl.join(', ') : 'no plank needed').toUpperCase(), 370, 362, 16, BEST_COL);
    } else text('NIGHT  (LEFT / RIGHT)', 370, 362, 16, '#9fb0c8');
    // per-night table
    panel('panel', 720, 76, 224, 312);
    text(G.viewBest ? 'NIGHT   YOU    BEST' : 'NIGHT   YOU  SHADOW', 736, 90, 16, '#f2dcb3');
    text('people not lost', 736, 110, 16, '#d8c6a4');
    for (let d = 1; d <= S.DAYS; d++) {
      const y = 114 + d * 26, a = alive(G.result, d), b = alive(R.run, d);
      text(String(d), 752, y, 16, d === n ? '#fff' : '#d8c6a4');
      text(String(a), 830, y, 16, a > b ? '#9be38f' : '#fff3d6', 'right');
      text(String(b), 908, y, 16, b > a ? R.col : '#fff3d6', 'right');
    }
    text('SAFE ' + mine + '  /  ' + R.run.saved, 736, 330, 16, '#ffe9a8');
    text('OF ' + m.total + ' PEOPLE', 736, 352, 16, '#d8c6a4');
    // diagnosis
    panel('panelTan', 16, 400, 928, 156);
    text('WHY IT WENT THE WAY IT DID', 36, 414, 16, '#6b4a2a');
    if (!G.diag) text('Reading the river...', 36, 444, 16, '#4a3420');
    else { let y = 440; for (const l of G.diag) y = wrapDark(l, 36, y, 888); }
    for (const [k, r] of Object.entries(RB)) {
      panel(k === 'next' ? 'panelYellow' : k === 'best' && G.viewBest ? 'panelBlue' : 'panel', r[0], r[1], r[2], r[3]);
      const label = k === 'retry' ? 'R  RETRY' : k === 'next' ? 'N  NEXT VILLAGE' : G.viewBest ? 'B  BACK TO SHADOW' : 'B  WATCH BEST WEEK';
      text(label, r[0] + r[2] / 2, r[1] + 18, 16, k === 'next' ? '#3a2a10' : '#fff3d6', 'center');
    }
    text('T  title', 936, 590, 16, '#9fb0c8', 'right');
  }
  function wrapDark(str, x, y, w) {
    ctx.font = '16px KMini';
    const words = str.split(' '); let line = '', yy = y;
    for (const wd of words) {
      const t = line ? line + ' ' + wd : wd;
      if (ctx.measureText(t).width > w && line) { ctx.fillStyle = '#3a2614'; ctx.textAlign = 'left'; ctx.fillText(line, x, yy); line = wd; yy += 20; }
      else line = t;
    }
    if (line) { ctx.fillStyle = '#3a2614'; ctx.textAlign = 'left'; ctx.fillText(line, x, yy); }
    return yy + 24;
  }
  function updateResults(dt) {
    if (G.phase !== 'results' || !G.scrubAuto) return;
    G.scrubT += dt;
    if (G.scrubT > 0.9) { G.scrubT = 0; if (G.scrub < S.DAYS) G.scrub++; else G.scrubAuto = false; }
  }
  function resultsClick(p) {
    for (let d = 1; d <= S.DAYS; d++) {
      const x = 16 + (d - 1) * 50;
      if (p.x >= x && p.x < x + 44 && p.y >= 352 && p.y < 388) { G.scrub = d; G.scrubAuto = false; return; }
    }
    const inR = r => p.x >= r[0] && p.x < r[0] + r[2] && p.y >= r[1] && p.y < r[1] + r[3];
    if (inR(RB.retry)) startMap(G.mapIndex);
    else if (inR(RB.next)) startMap((G.mapIndex + 1) % window.MAPS.length);
    else if (inR(RB.best)) toggleBest();
  }

  const MUTE = [900, 10, 44, 40];
  function inMute(p) { return p.x >= MUTE[0] && p.x < MUTE[0] + MUTE[2] && p.y >= MUTE[1] && p.y < MUTE[1] + MUTE[3]; }
  function drawMute() {
    const [x, y] = MUTE;
    ctx.fillStyle = '#cfd8e6';
    ctx.fillRect(x + 8, y + 14, 8, 12);
    ctx.beginPath(); ctx.moveTo(x + 16, y + 14); ctx.lineTo(x + 26, y + 6); ctx.lineTo(x + 26, y + 34); ctx.lineTo(x + 16, y + 26); ctx.fill();
    ctx.strokeStyle = '#cfd8e6'; ctx.lineWidth = 2;
    if (SND.muted) { ctx.strokeStyle = '#ff8a7a'; ctx.beginPath(); ctx.moveTo(x + 30, y + 12); ctx.lineTo(x + 40, y + 28); ctx.moveTo(x + 40, y + 12); ctx.lineTo(x + 30, y + 28); ctx.stroke(); }
    else { ctx.beginPath(); ctx.arc(x + 27, y + 20, 7, -0.9, 0.9); ctx.stroke(); ctx.beginPath(); ctx.arc(x + 27, y + 20, 12, -0.9, 0.9); ctx.stroke(); }
  }

  // ---------- title, pause, credits ----------
  function bestStars(k) { try { return +localStorage.getItem(starKey(k)) || 0; } catch (e) { return 0; } }
  const HARDBTN = [24, 588, 300, 40];
  function toggleHard() { G.hard = !G.hard; SND.play('switch'); }
  const CARD = k => [40 + k * 300, 300, 280, 150];
  function drawTitle() {
    if (!G.titleMap) { G.titleMap = S.parseMap(window.MAPS[1]); G.titleDeco = makeDeco(G.titleMap); }
    const keep = [G.map, G.deco]; G.map = G.titleMap; G.deco = G.titleDeco;
    ctx.save(); ctx.translate(144, 0);
    drawTerrain(G.map);
    for (let i = 0; i < S.N; i++) if (G.deco[i] >= 0) spr('town', G.deco[i], tileX(i), tileY(i));
    drawHousesState(G.map, G.map.houses.map(() => 'home'), []);
    ctx.restore();
    G.map = keep[0]; G.deco = keep[1];
    drawRain();
    ctx.fillStyle = 'rgba(14,18,30,0.72)'; ctx.fillRect(0, 0, VW, VH);
    text('LAST PLANK', VW / 2, 52, 64, '#ffe9a8', 'center');
    text('One plank a day. The river keeps the change.', VW / 2, 128, 24, '#cfd8e6', 'center');
    const lines = [
      'The river is rising for seven nights. Each dawn you get exactly one plank.',
      'Build a bridge, raise a levee, tie a raft, or burn it as a signal fire.',
      'A levee does not stop water. It sends it somewhere else.',
      'A shadow reeve plays the same flood in another timeline. Beat your shadow.',
    ];
    lines.forEach((l, k) => text(l, VW / 2, 172 + k * 24, 16, '#fff3d6', 'center'));
    window.MAPS.forEach((m, k) => {
      const [x, y, w, h] = CARD(k), hov = G.titleHover === k;
      panel(hov ? 'panelYellow' : 'panel', x, y - (hov ? 4 : 0), w, h);
      const dy = y - (hov ? 4 : 0), dark = hov ? '#3a2a10' : '#fff3d6';
      text((k + 1) + '  ' + m.name.toUpperCase(), x + 16, dy + 14, 24, hov ? '#3a2a10' : '#ffe9a8');
      ctx.save(); ctx.globalAlpha = 1;
      let yy = dy + 48; const words = m.blurb.split(' '); let line = '';
      ctx.font = '16px KMini';
      for (const wd of words) { const t = line ? line + ' ' + wd : wd; if (ctx.measureText(t).width > w - 32 && line) { text(line, x + 16, yy, 16, dark); line = wd; yy += 20; } else line = t; }
      if (line) text(line, x + 16, yy, 16, dark);
      ctx.restore();
      const st = bestStars(k);
      for (let s = 0; s < 3; s++) { ctx.globalAlpha = s < st ? 1 : 0.25; if (G.goldStar) ctx.drawImage(G.goldStar, x + w - 112 + s * 32, dy + h - 42, 32, 32); }
      ctx.globalAlpha = 1;
      text(m.houses.length + ' families', x + 16, dy + h - 30, 16, hov ? '#3a2a10' : '#d8c6a4');
    });
    text('Mouse: hover to forecast, click to place.  1-4, Q/E or right-click: plank use.  Space: end the day.', VW / 2, 488, 16, '#9fb0c8', 'center');
    text('Z: undo   Tab: shadow town   H: heights   M: sound   Esc: pause', VW / 2, 512, 16, '#9fb0c8', 'center');
    text('Click a village to begin. Sound is on.', VW / 2, 556, 16, '#ffd27a', 'center');
    panel(G.hard ? 'panelBlue' : 'panelPressed', HARDBTN[0], HARDBTN[1], HARDBTN[2], HARDBTN[3]);
    text('X  HIGH WATER: ' + (G.hard ? 'ON, +20%' : 'OFF'), HARDBTN[0] + 14, HARDBTN[1] + 12, 16, G.hard ? '#fff' : '#f2dcb3');
    text('C  CREDITS', VW - 24, VH - 30, 16, '#9fb0c8', 'right');
    if (G.credits) drawCredits();
  }
  function drawCredits() {
    ctx.fillStyle = 'rgba(10,12,20,0.85)'; ctx.fillRect(0, 0, VW, VH);
    panel('panelTan', 160, 90, 640, 460);
    const L = ['CREDITS', '', 'Art, sound and fonts by Kenney (kenney.nl), CC0:', 'Tiny Town, Tiny Dungeon, Tiny Battle, Pixel UI Pack,',
      'Particle Pack, Impact Sounds, Interface Sounds,', 'Music Jingles, Kenney Fonts.', '', 'Rain and splashes are synthesized in the browser.', '',
      'Design and code: made for the 2026 Strategy Game Competition.', '', 'Click or press any key to close.'];
    L.forEach((l, k) => { ctx.font = (k ? 16 : 24) + 'px KMini'; ctx.fillStyle = '#3a2614'; ctx.textAlign = 'center'; ctx.fillText(l, VW / 2, 120 + k * 30); });
  }
  function drawPause() {
    ctx.fillStyle = 'rgba(10,12,20,0.75)'; ctx.fillRect(0, 0, VW, VH);
    panel('panel', VW / 2 - 200, 220, 400, 180);
    text('PAUSED', VW / 2, 244, 32, '#ffe9a8', 'center');
    text('Esc  resume', VW / 2, 296, 16, '#fff3d6', 'center');
    text('R  restart this village', VW / 2, 322, 16, '#fff3d6', 'center');
    text('T  back to the title', VW / 2, 348, 16, '#fff3d6', 'center');
  }
  function titleClick(p) {
    if (G.credits) { G.credits = false; return; }
    for (let k = 0; k < window.MAPS.length; k++) {
      const [x, y, w, h] = CARD(k);
      if (p.x >= x && p.x < x + w && p.y >= y && p.y < y + h) { SND.play('confirm'); startMap(k); return; }
    }
    if (p.x > VW - 160 && p.y > VH - 50) G.credits = true;
    else if (inBox(p, HARDBTN)) toggleHard();
  }
  function toTitle() { G.phase = 'title'; G.paused = false; G.map = null; G.credits = false; }

  // ---------- input ----------
  function toView(e) {
    const r = cv.getBoundingClientRect();
    return { x: (e.clientX - r.left) * VW / r.width, y: (e.clientY - r.top) * VH / r.height };
  }
  function tileAt(p) {
    const c = Math.floor((p.x - OX) / T), r = Math.floor((p.y - OY) / T);
    if (c < 0 || r < 0 || c >= S.W || r >= S.H) return -1;
    return r * S.W + c;
  }
  cv.addEventListener('mousemove', e => {
    const p = toView(e);
    G.hover = G.phase === 'title' ? -1 : tileAt(p);
    G.titleHover = -1;
    if (G.phase === 'title') for (let k = 0; k < window.MAPS.length; k++) { const [x, y, w, h] = CARD(k); if (p.x >= x && p.x < x + w && p.y >= y && p.y < y + h) G.titleHover = k; }
  });
  cv.addEventListener('mouseleave', () => { G.hover = -1; });
  // touch only counts as a user gesture on release, so sound starts there
  cv.addEventListener('pointerup', () => SND.unlock());
  cv.addEventListener('contextmenu', e => e.preventDefault());
  // Pointer input: a mouse places on click and forecasts on hover. A finger has
  // no hover, so the first tap on a tile shows its forecast and a second tap on
  // the same tile places the plank.
  cv.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'mouse') e.preventDefault();
    cv.focus();
    if (e.pointerType === 'mouse') SND.unlock();
    if (inMute(toView(e))) { SND.setMuted(!SND.muted); return; }
    if (G.phase === 'title') { titleClick(toView(e)); return; }
    if (G.paused) { G.paused = false; return; }
    const p = toView(e);
    if (G.phase === 'results') { resultsClick(p); return; }
    if (G.phase === 'dusk') { G.fast = true; return; }
    if (inBox(p, ENDBTN)) { endDay(); return; }
    if (inBox(p, [704 + 160, OY + MH - 48, 80, 32])) { G.showShadow = !G.showShadow; SND.play('switch'); return; }
    if (e.button === 2) { cycleUse(1); SND.play('click'); return; }
    for (let k = 0; k < S.USES.length; k++) {
      const x = OX + k * 120, y = 566;
      if (p.x >= x && p.x < x + 112 && p.y >= y && p.y < y + 56) { G.use = S.USES[k]; SND.play('click'); return; }
    }
    const i = tileAt(p);
    if (i < 0) return;
    if (e.pointerType !== 'mouse' && G.hover !== i) { G.hover = i; SND.play('click', { vol: 0.4 }); return; }
    place(i);
  });
  window.addEventListener('keydown', e => {
    const k = e.key.toLowerCase();
    SND.unlock();
    if (k === 'm') { SND.setMuted(!SND.muted); return; }
    if (G.phase === 'title') {
      if (G.credits) { G.credits = false; return; }
      if (k >= '1' && k <= String(window.MAPS.length)) { SND.play('confirm'); startMap(+k - 1); }
      else if (k === 'enter' || k === ' ') { e.preventDefault(); SND.play('confirm'); startMap(0); }
      else if (k === 'c') G.credits = true;
      else if (k === 'x') toggleHard();
      if (k === 'tab') e.preventDefault();
      return;
    }
    if (k === 'escape') { G.paused = !G.paused; return; }
    if (G.paused) {
      if (k === 'r') { G.paused = false; startMap(G.mapIndex); }
      else if (k === 't') toTitle();
      if (k === 'tab' || k === ' ') e.preventDefault();
      return;
    }
    if (G.phase === 'results') {
      if (k === 'arrowleft') { G.scrub = Math.max(1, G.scrub - 1); G.scrubAuto = false; }
      else if (k === 'arrowright') { G.scrub = Math.min(S.DAYS, G.scrub + 1); G.scrubAuto = false; }
      else if (k === 'r') startMap(G.mapIndex);
      else if (k === 'b') toggleBest();
      else if (k === 'n' || k === 'enter') startMap((G.mapIndex + 1) % window.MAPS.length);
      else if (k === 't' || k === 'escape') toTitle();
      if (k === 'tab' || k === ' ') e.preventDefault();
      return;
    }
    if (k === ' ' || k === 'enter') { e.preventDefault(); if (G.phase === 'dusk') G.fast = true; else endDay(); }
    else if (k >= '1' && k <= '4') { G.use = S.USES[+k - 1]; SND.play('click'); }
    else if (k === 'q') { cycleUse(-1); SND.play('click'); }
    else if (k === 'e') { cycleUse(1); SND.play('click'); }
    else if (k === 'z') undo();
    else if (k === 'r') startMap(G.mapIndex);
    else if (k === 'h') G.heights = !G.heights;
    else if (k === 'tab') { e.preventDefault(); G.showShadow = !G.showShadow; SND.play('switch'); }
  });

  // ---------- loop ----------
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    G.t += dt;
    if (G.msgT > 0) G.msgT -= dt;
    if (!G.paused) updateDusk(dt);
    updateGuide(dt);
    updateFx(dt);
    updateResults(dt);
    for (const f of G.floats) f.t += dt;
    G.floats = G.floats.filter(f => f.t < 1.6);
    if (G.card) { G.card.t += dt; if (G.card.t > 1.9) G.card = null; }
    render();
    drawMute();
    SND.tick();
    requestAnimationFrame(frame);
  }
  function tint(im, col) {
    const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
    const x = c.getContext('2d'); x.drawImage(im, 0, 0);
    x.globalCompositeOperation = 'source-atop'; x.fillStyle = col; x.fillRect(0, 0, c.width, c.height);
    return c;
  }
  const TIPS = [
    'Each dawn brings one plank. Unspent planks wash away. A red ! marks a house the river takes tonight.',
    'At dusk, families walk to the hill if a dry road or bridge links them. Every wet tile on the way needs a plank.',
    'A levee lifts one tile, but the same water lands elsewhere: orange outlines show where it gets pushed.',
    'Tab shows the shadow town: another reeve, the same flood, different planks. Beat your shadow.',
  ];
  loadImages().then(() => {
    if (IMG.star) G.goldStar = tint(IMG.star, '#ffd24a');
    if (IMG.flame) G.fireFlame = tint(IMG.flame, '#ff9a3c');
    if (IMG.circle) G.ringImg = tint(IMG.circle, '#d8efff');
    if (IMG.smoke) G.smokeImg = tint(IMG.smoke, '#8a8f9a'); requestAnimationFrame(frame); });
})();
