// Flood, walking and scoring rules. Pure functions so the same code runs the
// player's world, the shadow world and every counterfactual.
(function (root) {
  'use strict';
  const W = 14, H = 10, N = W * H;
  const DAYS = 7;
  const RIVER = 0, HILL = 9;
  const FIRE_WATER = 6;   // a signal fire raises the river this much that night
  const LEVEE_RISE = 2;  // a plank levee lifts its tile this much
  const FIRE_PLANKS = 2;
  const RAFT_SEATS = 2;   // a one-plank raft carries two people  // and brings this many extra planks two dawns later
  const USES = ['bridge', 'levee', 'raft', 'fire'];

  const COLS = 'ABCDEFGHIJKLMN';
  function coord(i) { return COLS[i % W] + (Math.floor(i / W) + 1); }

  function parseMap(def) {
    const h = new Array(N);
    for (let y = 0; y < H; y++) {
      const row = def.grid[y];
      if (row.length !== W) throw new Error(def.name + ' row ' + y + ' has ' + row.length + ' tiles');
      for (let x = 0; x < W; x++) {
        const c = row[x];
        h[y * W + x] = c === '~' ? RIVER : c === '^' ? HILL : +c;
      }
    }
    const houses = def.houses.map((hs, k) => ({ id: k, i: hs[1] * W + hs[0], name: hs[2], people: hs[3] }));
    const houseAt = new Int16Array(N).fill(-1);
    houses.forEach(hs => { houseAt[hs.i] = hs.id; });
    const nbr = [];
    for (let i = 0; i < N; i++) {
      const x = i % W, y = Math.floor(i / W), list = [];
      if (x > 0) list.push(i - 1);
      if (x < W - 1) list.push(i + 1);
      if (y > 0) list.push(i - W);
      if (y < H - 1) list.push(i + W);
      nbr.push(list);
    }
    const total = houses.reduce((s, hs) => s + hs.people, 0);
    return { def, name: def.name, h, houses, houseAt, nbr, crest: def.crest, total };
  }

  function planksForDay(placements, day) {
    let n = 1;
    for (const p of placements) if (p.use === 'fire' && p.day === day - 2) n += FIRE_PLANKS;
    return n;
  }

  // Structures standing after the given placements.
  function structures(map, placements) {
    const s = new Array(N).fill(null);
    for (const p of placements) if (p.use !== 'fire') s[p.i] = p.use;
    return s;
  }

  // Night flood: the river carries a fixed number of tiles of water. It fills
  // the lowest reachable land first, spreading out from the channel. A levee
  // does not remove water, it only lifts a tile, so the same volume lands on
  // the next-lowest tiles it can reach, and a big enough crest tops it.
  function flood(map, struct, volume) {
    const wet = new Uint8Array(N);
    const order = [];
    const seen = new Uint8Array(N);
    const heap = []; // [h, seq, i]
    let seq = 0;
    const push = i => { seen[i] = 1; heap.push([map.h[i] + (struct[i] === 'levee' ? LEVEE_RISE : 0), seq++, i]); siftUp(heap, heap.length - 1); };
    for (let i = 0; i < N; i++) if (map.h[i] === RIVER) { wet[i] = 1; seen[i] = 1; }
    for (let i = 0; i < N; i++) if (map.h[i] === RIVER) {
      for (const j of map.nbr[i]) if (!seen[j] && open(map, struct, j)) push(j);
    }
    let left = volume;
    while (left > 0 && heap.length) {
      const [, , i] = popMin(heap);
      wet[i] = 1; order.push(i); left--;
      for (const j of map.nbr[i]) if (!seen[j] && open(map, struct, j)) push(j);
    }
    return { wet, order, spill: left };
  }
  function open(map, struct, i) { return map.h[i] !== HILL && map.h[i] !== RIVER; }
  function less(a, b) { return a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]); }
  function siftUp(hp, k) { while (k > 0) { const p = (k - 1) >> 1; if (!less(hp[k], hp[p])) break; [hp[k], hp[p]] = [hp[p], hp[k]]; k = p; } }
  function popMin(hp) {
    const top = hp[0], last = hp.pop();
    if (hp.length) {
      hp[0] = last; let k = 0;
      for (;;) {
        const l = 2 * k + 1, r = l + 1; let m = k;
        if (l < hp.length && less(hp[l], hp[m])) m = l;
        if (r < hp.length && less(hp[r], hp[m])) m = r;
        if (m === k) break; [hp[k], hp[m]] = [hp[m], hp[k]]; k = m;
      }
    }
    return top;
  }

  function walkable(map, struct, wet, i) {
    if (struct[i] === 'bridge') return true;
    if (map.h[i] === RIVER) return false;
    return !wet[i];
  }

  // Breadth-first search from the hill. Returns parent links so a family can
  // follow the path, or -1 for tiles that cannot reach the hill.
  function hillPaths(map, struct, wet) {
    const parent = new Int16Array(N).fill(-2);
    const q = [];
    for (let i = 0; i < N; i++) if (map.h[i] === HILL) { parent[i] = -1; q.push(i); }
    for (let k = 0; k < q.length; k++) {
      const i = q[k];
      for (const j of map.nbr[i]) if (parent[j] === -2 && walkable(map, struct, wet, j)) { parent[j] = i; q.push(j); }
    }
    return parent;
  }
  function pathFrom(parent, i) {
    const p = [i];
    while (parent[p[p.length - 1]] >= 0) p.push(parent[p[p.length - 1]]);
    return p;
  }

  // Run the whole flood with a list of placements {day, use, i}.
  // Returns one record per day: what stood that day, who walked at dusk,
  // what the night flood covered and who was lost or rafted out.
  function run(map, placements, upto) {
    const last = upto === undefined ? DAYS : upto;
    const status = map.houses.map(() => 'home'); // home | walked | rafted | lost
    let wetPrev = new Uint8Array(N);
    for (let i = 0; i < N; i++) if (map.h[i] === RIVER) wetPrev[i] = 1;
    const days = [];
    let saved = 0, lost = 0;
    for (let d = 1; d <= last; d++) {
      const today = placements.filter(p => p.day <= d);
      const struct = structures(map, today);
      const fires = placements.filter(p => p.day === d && p.use === 'fire').length;
      // Dusk: families with a dry road (or bridge) to the hill walk out.
      const parent = hillPaths(map, struct, wetPrev);
      const walked = [];
      for (const hs of map.houses) {
        if (status[hs.id] !== 'home') continue;
        if (parent[hs.i] !== -2) {
          status[hs.id] = 'walked'; saved += hs.people;
          walked.push({ house: hs.id, path: pathFrom(parent, hs.i) });
        }
      }
      // Night: the river rises.
      const volume = map.crest[d - 1] + FIRE_WATER * fires;
      const fl = flood(map, struct, volume);
      const rafted = [], drowned = [];
      for (const hs of map.houses) {
        if (status[hs.id] !== 'home' || !fl.wet[hs.i]) continue;
        if (struct[hs.i] === 'raft') {
          const k = Math.min(RAFT_SEATS, hs.people);
          status[hs.id] = 'rafted'; saved += k; lost += hs.people - k; rafted.push(hs.id);
        }
        else { status[hs.id] = 'lost'; lost += hs.people; drowned.push(hs.id); }
      }
      days.push({ day: d, struct, standing: wetPrev, walked, volume, wet: fl.wet, order: fl.order,
        rafted, drowned, status: status.slice(), saved, lost });
      wetPrev = fl.wet;
    }
    // After the last night, families whose homes stayed dry held out.
    let held = 0;
    if (last === DAYS) for (const hs of map.houses) if (status[hs.id] === 'home') held += hs.people;
    return { days, saved: saved + held, held, lost, status: status.slice(), finalWet: wetPrev };
  }

  // State at the start of a day: standing water and structures.
  function stateAt(map, placements, day) {
    const before = placements.filter(p => p.day < day);
    const r = day > 1 ? run(map, before, day - 1) : null;
    const wet = r ? r.days[day - 2].wet : run(map, [], 0).finalWet;
    const status = r ? r.days[day - 2].status : map.houses.map(() => 'home');
    return { wet, status, struct: structures(map, placements.filter(p => p.day <= day)) };
  }

  function canPlace(map, st, use, i) {
    const h = map.h[i];
    if (h === HILL) return false;
    if (st.struct[i]) return false;
    const house = map.houseAt[i];
    switch (use) {
      case 'bridge': return house < 0;
      case 'levee': return house < 0 && h !== RIVER;
      case 'raft': return house >= 0 && st.status[house] === 'home';
      case 'fire': return house < 0 && h !== RIVER && !st.wet[i];
    }
    return false;
  }

  root.Sim = { W, H, N, DAYS, RIVER, HILL, USES, FIRE_WATER, FIRE_PLANKS, LEVEE_RISE, RAFT_SEATS, COLS, coord,
    parseMap, planksForDay, structures, flood, hillPaths, pathFrom, run, stateAt, canPlace, walkable };
})(typeof window !== 'undefined' ? window : globalThis);
