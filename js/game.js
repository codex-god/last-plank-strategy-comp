// Last Plank: one plank a day while the river rises.
(function () {
  'use strict';
  const S = window.Sim;
  const cv = document.getElementById('game');
  const ctx = cv.getContext('2d');
  const VW = 960, VH = 640;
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
  const G = {
    mapIndex: 0, map: null, hover: -1, t: 0,
    deco: [],
  };

  function startMap(k) {
    G.mapIndex = k;
    G.map = S.parseMap(window.MAPS[k]);
    G.deco = makeDeco(G.map);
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
    for (let c = 0; c < S.W; c++) text(S.COLS[c], OX + c * T + T / 2, OY - 18, 16, '#9fb0c8', 'center');
    for (let r = 0; r < S.H; r++) text(String(r + 1), OX + MW + 4, OY + r * T + 16, 16, '#9fb0c8');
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

  function render() {
    ctx.fillStyle = '#1b1f2a'; ctx.fillRect(0, 0, VW, VH);
    if (!G.map) return;
    drawTerrain(G.map);
    drawDeco(G.map);
    drawHouses(G.map);
    drawGridLabels();
    drawHover();
    text('LAST PLANK', OX, 16, 32, '#ffe9a8');
    text(G.map.name, OX + 260, 24, 16, '#cfd8e6');
    panel('panel', 704, OY, 240, MH);
    if (G.hover >= 0) text(describeTile(G.hover), OX, 572, 16, '#cfd8e6');
  }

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
  cv.addEventListener('mousemove', e => { G.hover = tileAt(toView(e)); });
  cv.addEventListener('mouseleave', () => { G.hover = -1; });

  // ---------- loop ----------
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    G.t += dt;
    render();
    requestAnimationFrame(frame);
  }
  loadImages().then(() => { startMap(0); requestAnimationFrame(frame); });
})();
