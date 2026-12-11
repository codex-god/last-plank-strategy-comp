// The shadow reeve: a beam search over plank placements, plus the
// counterfactual check used by the results screen.
(function (root) {
  'use strict';
  const S = root.Sim;

  function candidates(map, placements, day) {
    const st = S.stateAt(map, placements, day);
    const base = S.run(map, placements);
    const touched = new Uint8Array(S.N);
    for (const d of base.days) for (let i = 0; i < S.N; i++) if (d.wet[i]) {
      touched[i] = 1; for (const j of map.nbr[i]) touched[j] = 1;
    }
    const out = [];
    for (let i = 0; i < S.N; i++) {
      if (!touched[i]) continue;
      if (S.canPlace(map, st, 'bridge', i)) out.push({ day, use: 'bridge', i });
      if (S.canPlace(map, st, 'levee', i)) out.push({ day, use: 'levee', i });
    }
    for (const hs of map.houses) {
      if (st.status[hs.id] === 'home' && base.status[hs.id] === 'lost' && S.canPlace(map, st, 'raft', hs.i))
        out.push({ day, use: 'raft', i: hs.i });
    }
    if (day <= S.DAYS - 2) {
      const f = fireTile(map, st);
      if (f >= 0) out.push({ day, use: 'fire', i: f });
    }
    return out;
  }

  function fireTile(map, st) {
    for (let i = 0; i < S.N; i++) {
      if (map.h[i] === S.HILL || map.h[i] === S.RIVER) continue;
      if (map.nbr[i].some(j => map.h[j] === S.HILL) && S.canPlace(map, st, 'fire', i)) return i;
    }
    for (let i = 0; i < S.N; i++) if (S.canPlace(map, st, 'fire', i)) return i;
    return -1;
  }

  // Families still at risk who could reach the hill if the shadow spends its
  // coming planks on bridge tiles: counted at half value so the search will
  // start a crossing before it pays off.
  function bridgeHope(map, placements, day, result) {
    if (day >= S.DAYS) return 0;
    const dayRec = result.days[day - 1];
    const struct = S.structures(map, placements);
    const cost = new Int16Array(S.N).fill(999);
    const dq = [];
    for (let i = 0; i < S.N; i++) if (map.h[i] === S.HILL) { cost[i] = 0; dq.push(i); }
    // 0-1 BFS with a simple bucket queue
    const buckets = [dq];
    for (let c = 0; c < buckets.length; c++) {
      const b = buckets[c];
      for (let k = 0; k < b.length; k++) {
        const i = b[k];
        if (cost[i] !== c) continue;
        for (const j of map.nbr[i]) {
          const w = S.walkable(map, struct, dayRec.wet, j) ? 0 : 1;
          if (c + w < cost[j]) {
            cost[j] = c + w;
            (buckets[c + w] = buckets[c + w] || []).push(j);
          }
        }
      }
    }
    let hope = 0;
    for (const hs of map.houses) {
      if (result.status[hs.id] !== 'lost') continue;
      if (dayRec.status[hs.id] !== 'home') continue;
      // the night this family is lost if nothing changes
      let lostNight = S.DAYS;
      for (const d of result.days) if (d.drowned.includes(hs.id)) { lostNight = d.day; break; }
      const k = cost[hs.i];
      if (k <= lostNight - day) hope += hs.people * (0.55 - 0.05 * k);
    }
    return hope;
  }

  function score(map, placements, day) {
    const r = S.run(map, placements);
    return r.saved + bridgeHope(map, placements, day, r);
  }

  function shadowPlan(map, width) {
    const B = width || 10;
    let beam = [{ placements: [], v: 0 }];
    for (let day = 1; day <= S.DAYS; day++) {
      // planks can differ per beam entry (signal fires), so expand per entry
      let done = beam.map(b => ({ placements: b.placements, left: S.planksForDay(b.placements, day) }));
      let finished = [];
      while (done.length) {
        const next = [];
        const seen = new Set();
        for (const b of done) {
          const cands = candidates(map, b.placements, day);
          if (!cands.length) { finished.push({ placements: b.placements }); continue; }
          for (const c of cands) {
            const pl = b.placements.concat([c]);
            const key = pl.map(p => p.day + p.use + p.i).sort().join(',');
            if (seen.has(key)) continue;
            seen.add(key);
            next.push({ placements: pl, left: b.left - 1, v: score(map, pl, day) });
          }
        }
        next.sort((a, b) => b.v - a.v);
        const keep = next.slice(0, B);
        finished = finished.concat(keep.filter(b => b.left <= 0));
        done = keep.filter(b => b.left > 0);
      }
      finished.forEach(b => { b.v = score(map, b.placements, day); });
      finished.sort((a, b) => b.v - a.v);
      beam = finished.slice(0, B);
    }
    beam.forEach(b => { b.v = S.run(map, b.placements).saved; });
    beam.sort((a, b) => b.v - a.v);
    return beam[0].placements;
  }

  // Replay a history with one placement swapped. Later placements that no
  // longer fit (their tile is taken) are dropped.
  function replaySwap(map, placements, k, alt) {
    const out = [];
    for (let n = 0; n < placements.length; n++) {
      const p = n === k ? alt : placements[n];
      const st = S.stateAt(map, out, p.day);
      if (S.canPlace(map, st, p.use, p.i)) out.push(p);
    }
    return out;
  }

  // Best single change to the player's history.
  function bestSwap(map, placements) {
    const mine = S.run(map, placements).saved;
    let best = null;
    for (let k = 0; k < placements.length; k++) {
      const p = placements[k];
      const before = placements.slice(0, k);
      const cands = candidates(map, before, p.day);
      for (const c of cands) {
        if (c.use === p.use && c.i === p.i) continue;
        const alt = replaySwap(map, placements, k, c);
        const v = S.run(map, alt).saved;
        if (!best || v > best.v) best = { k, alt: c, placements: alt, v, gain: v - mine };
      }
    }
    return best;
  }

  // The value of each of the player's planks: what is lost without it.
  function plankValues(map, placements) {
    const mine = S.run(map, placements).saved;
    return placements.map((p, k) => {
      const without = placements.filter((_, n) => n !== k);
      return mine - S.run(map, without).saved;
    });
  }

  // Drop planks that change nothing, one at a time, so the shadow's week
  // reads as a set of real decisions.
  function prune(map, plan) {
    let pl = plan.slice();
    const goal = S.run(map, pl).saved;
    for (let k = pl.length - 1; k >= 0; k--) {
      const without = pl.filter((_, n) => n !== k);
      if (S.run(map, without).saved >= goal) pl = without;
    }
    return pl;
  }
  function fromDef(map, key) {
    const list = map.def[key || 'shadow'];
    if (!list) return null;
    return list.map(([day, use, c]) => ({ day, use, i: (+c.slice(1) - 1) * S.W + S.COLS.indexOf(c[0]) }));
  }

  root.Planner = { prune, fromDef, candidates, shadowPlan, bestSwap, plankValues, replaySwap, fireTile };
})(typeof window !== 'undefined' ? window : globalThis);
