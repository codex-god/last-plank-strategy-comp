// Sound: Kenney samples plus a synthesized rain bed and splashes.
// Sound is on by default; the browser lets audio start on the first click or key.
(function (root) {
  'use strict';
  const NAMES = ['hammer1', 'hammer2', 'hammer3', 'plank', 'thud', 'bell', 'step0', 'step1', 'step2', 'step3',
    'click', 'switch', 'error', 'undo', 'safe', 'confirm', 'dawn', 'win', 'lose', 'drown',
    'pizzi_01', 'pizzi_02', 'pizzi_04', 'pizzi_05', 'pizzi_10', 'pizzi_11', 'pizzi_12'];
  const BED = ['pizzi_01', 'pizzi_04', 'pizzi_02', 'pizzi_05', 'pizzi_10', 'pizzi_11', 'pizzi_12', 'pizzi_04'];
  const A = { ctx: null, master: null, sfx: null, music: null, buf: {}, raw: {}, muted: false, started: false,
    rain: null, rainGain: null, bedAt: 0, bedIdx: 0, last: {} };

  // fetch the files early so the first click only has to decode them
  NAMES.forEach(n => {
    fetch('assets/sfx/' + n + '.ogg').then(r => r.ok ? r.arrayBuffer() : null).then(b => { if (b) A.raw[n] = b; }).catch(() => {});
  });

  function unlock() {
    if (A.started) { if (A.ctx && A.ctx.state === 'suspended') A.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    A.started = true;
    A.ctx = new AC();
    A.master = A.ctx.createGain(); A.master.gain.value = A.muted ? 0 : 0.9; A.master.connect(A.ctx.destination);
    A.sfx = A.ctx.createGain(); A.sfx.gain.value = 0.8; A.sfx.connect(A.master);
    A.music = A.ctx.createGain(); A.music.gain.value = 0.32;
    const lp = A.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2400;
    A.music.connect(lp); lp.connect(A.master);
    if (A.ctx.state === 'suspended') A.ctx.resume();
    const decodeAll = () => NAMES.forEach(n => {
      if (A.buf[n] || !A.raw[n]) return;
      const raw = A.raw[n]; A.raw[n] = null;
      A.ctx.decodeAudioData(raw).then(b => { A.buf[n] = b; }).catch(() => {});
    });
    decodeAll();
    // files still in flight get decoded as they land
    let tries = 0;
    const iv = setInterval(() => { decodeAll(); if (++tries > 40) clearInterval(iv); }, 250);
    startRain();
    A.bedAt = A.ctx.currentTime + 1.2;
  }

  function play(name, opts) {
    if (!A.ctx || !A.buf[name]) return;
    const o = opts || {};
    const now = A.ctx.currentTime;
    if (o.gap && A.last[name] && now - A.last[name] < o.gap) return;
    A.last[name] = now;
    const s = A.ctx.createBufferSource(); s.buffer = A.buf[name];
    s.playbackRate.value = o.rate || (o.vary ? 1 + (Math.random() - 0.5) * o.vary : 1);
    const g = A.ctx.createGain(); g.gain.value = o.vol === undefined ? 1 : o.vol;
    s.connect(g); g.connect(o.music ? A.music : A.sfx);
    s.start(now + (o.delay || 0));
  }

  function noiseBuffer(sec) {
    const n = Math.floor(A.ctx.sampleRate * sec), b = A.ctx.createBuffer(1, n, A.ctx.sampleRate), d = b.getChannelData(0);
    let last = 0;
    for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = w * 0.6 + last * 3; }
    return b;
  }
  function startRain() {
    const src = A.ctx.createBufferSource(); src.buffer = noiseBuffer(3); src.loop = true;
    const hp = A.ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 900;
    const lp = A.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 6000;
    A.rainGain = A.ctx.createGain(); A.rainGain.gain.value = 0.05;
    src.connect(hp); hp.connect(lp); lp.connect(A.rainGain); A.rainGain.connect(A.master);
    src.start();
    A.rain = src;
  }
  function rainLevel(v) {
    if (!A.rainGain) return;
    A.rainGain.gain.setTargetAtTime(v, A.ctx.currentTime, 0.8);
  }
  // a splash: a band of noise sweeping down, with a low thump for big ones
  function splash(big) {
    if (!A.ctx) return;
    const now = A.ctx.currentTime;
    if (!big && A.last.splash && now - A.last.splash < 0.07) return;
    A.last.splash = now;
    const src = A.ctx.createBufferSource(); src.buffer = A.splashBuf || (A.splashBuf = noiseBuffer(1));
    const bp = A.ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.2;
    bp.frequency.setValueAtTime(big ? 1800 : 2600 + Math.random() * 800, now);
    bp.frequency.exponentialRampToValueAtTime(big ? 300 : 700, now + (big ? 0.6 : 0.25));
    const g = A.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(big ? 0.9 : 0.25, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, now + (big ? 0.8 : 0.3));
    src.connect(bp); bp.connect(g); g.connect(A.sfx);
    src.start(now, Math.random() * 0.3, 1);
    if (big) play('thud', { vol: 0.8, rate: 0.7 });
  }
  function whoosh() {
    if (!A.ctx) return;
    const now = A.ctx.currentTime;
    const src = A.ctx.createBufferSource(); src.buffer = A.splashBuf || (A.splashBuf = noiseBuffer(1));
    const bp = A.ctx.createBiquadFilter(); bp.type = 'lowpass';
    bp.frequency.setValueAtTime(300, now); bp.frequency.exponentialRampToValueAtTime(3000, now + 0.5);
    const g = A.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now); g.gain.exponentialRampToValueAtTime(0.6, now + 0.3); g.gain.exponentialRampToValueAtTime(0.0001, now + 0.9);
    src.connect(bp); bp.connect(g); g.connect(A.sfx);
    src.start(now);
  }
  // music: Kenney pizzicato phrases chained on a slow clock
  function tick() {
    if (!A.ctx || A.muted) return;
    const now = A.ctx.currentTime;
    if (now + 0.2 < A.bedAt) return;
    const n = BED[A.bedIdx % BED.length];
    const b = A.buf[n];
    if (!b) { A.bedAt = now + 0.5; return; }
    play(n, { music: true, vol: 0.8 });
    A.bedIdx++;
    A.bedAt = now + b.duration + (A.bedIdx % 4 === 0 ? 2.6 : 0.9);
  }
  function setMuted(m) {
    A.muted = m;
    if (A.master) A.master.gain.setTargetAtTime(m ? 0 : 0.9, A.ctx.currentTime, 0.05);
  }

  root.Sound = { unlock, play, splash, whoosh, rainLevel, tick, setMuted, get muted() { return A.muted; }, get started() { return A.started; }, get loaded() { return Object.keys(A.buf).length; }, get state() { return A.ctx ? A.ctx.state : 'none'; } };
})(window);
