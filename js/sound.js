/* ─────────────────────────────────────────────
   声音引擎 · 离线合成，零素材零依赖
   所有声音由振荡器 / 噪声缓冲 / 滤波器 / 包络生成，
   不加载任何音频文件，不发起网络请求。
   ───────────────────────────────────────────── */
(function (global) {
  'use strict';

  /* ── 内部状态 ── */
  let ac = null;              // AudioContext
  let master = null;          // 主增益
  let current = null;         // 当前场景节点组
  let currentId = null;
  let volume = 0.8;           // 0..1，感知曲线后再映射到 gain
  let toneId = 'wood';        // 当前提示音音色
  let breathNode = null;      // 呼吸脉冲节点组
  let previewTimer = null;
  let disposed = false;
  let resumePromise = null;   // resume() 的 Promise，供自测等待 running
  const noiseBufs = {};       // 噪声缓冲按类型缓存

  /* ── 小工具 ── */
  function clamp01(v) { return Math.max(0, Math.min(1, v)); }
  function volCurve(v) { return v <= 0 ? 0 : Math.pow(v, 2.2); }

  function sceneById(id) {
    for (let i = 0; i < SCENES.length; i++) {
      if (SCENES[i].id === id) return SCENES[i];
    }
    return null;
  }

  /* ── 噪声缓冲：白噪 / 棕噪 / 粉噪（一阶近似） ── */
  function makeNoise(type) {
    const len = ac.sampleRate * 2;
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const d = buf.getChannelData(0);
    if (type === 'brown') {
      let last = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        last = (last + 0.02 * w) / 1.02;
        d[i] = last * 2.5;
      }
    } else if (type === 'pink') {
      /* Paul Kellet 粉色噪声近似 */
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + w * 0.0555179;
        b1 = 0.99332 * b1 + w * 0.0750759;
        b2 = 0.96900 * b2 + w * 0.1538520;
        b3 = 0.86650 * b3 + w * 0.3104856;
        b4 = 0.55000 * b4 + w * 0.5329522;
        b5 = -0.7616 * b5 - w * 0.0168980;
        d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
        b6 = w * 0.115926;
      }
    } else {
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  function noiseSource(type) {
    if (!noiseBufs[type]) noiseBufs[type] = makeNoise(type);
    const s = ac.createBufferSource();
    s.buffer = noiseBufs[type];
    s.loop = true;
    return s;
  }

  /* ── 场景节点组的生命周期 ── */
  function createScene(level) {
    const bus = ac.createGain();
    bus.gain.value = 0.0001;
    bus.connect(master);
    return {
      bus: bus,
      level: level,
      sources: [],
      timers: [],
      disposed: false
    };
  }

  function track(sc, node) { sc.sources.push(node); return node; }

  function later(sc, fn, ms) {
    const t = setTimeout(function () { fn(); }, ms);
    sc.timers.push(t);
    return t;
  }

  function disposeScene(sc) {
    if (!sc || sc.disposed) return;
    sc.disposed = true;
    for (let i = 0; i < sc.timers.length; i++) clearTimeout(sc.timers[i]);
    sc.timers.length = 0;
    for (let i = 0; i < sc.sources.length; i++) {
      try {
        const n = sc.sources[i];
        if (n.stop) n.stop();
        n.disconnect();
      } catch (e) { /* 节点已断开 */ }
    }
    sc.sources.length = 0;
    try { sc.bus.disconnect(); } catch (e) { /* 已断开 */ }
  }

  /* 慢速 LFO：调制某个 AudioParam 的上下浮动 */
  function mod(sc, param, rate, depth) {
    const o = ac.createOscillator();
    o.frequency.value = rate;
    const g = ac.createGain();
    g.gain.value = depth;
    o.connect(g);
    g.connect(param);
    o.start();
    track(sc, o);
    return o;
  }

  /* 声像（不支持时退回单声道直连） */
  function panOut(node, sc, pan) {
    if (ac.createStereoPanner) {
      const p = ac.createStereoPanner();
      p.pan.value = pan;
      node.connect(p);
      p.connect(sc.bus);
      return p;
    }
    node.connect(sc.bus);
    return null;
  }

  /* ════════════════════════════════════════════
     场景合成
     ════════════════════════════════════════════ */

  /* 雨：高频碎噪雨幕 + 低频雨身 + 随机雨滴 + 偶发远雷 */
  function buildRain(sc) {
    /* 雨幕：白噪经带通，截止频率缓慢游走 */
    const n1 = noiseSource('white');
    const bp1 = ac.createBiquadFilter();
    bp1.type = 'bandpass';
    bp1.frequency.value = 2400;
    bp1.Q.value = 0.6;
    const g1 = ac.createGain();
    g1.gain.value = 0.15;
    n1.connect(bp1); bp1.connect(g1); g1.connect(sc.bus);
    n1.start(); track(sc, n1);
    mod(sc, bp1.frequency, 0.08, 500);

    /* 雨身：棕噪低通垫底，避免雨听起来发飘 */
    const n2 = noiseSource('brown');
    const lp2 = ac.createBiquadFilter();
    lp2.type = 'lowpass';
    lp2.frequency.value = 500;
    const g2 = ac.createGain();
    g2.gain.value = 0.10;
    n2.connect(lp2); lp2.connect(g2); g2.connect(sc.bus);
    n2.start(); track(sc, n2);

    /* 雨滴：泊松式随机触发，每滴一次短促带通脆响 */
    function drop() {
      if (sc.disposed) return;
      const t = ac.currentTime;
      const d = ac.createBufferSource();
      d.buffer = noiseBufs.white;
      const bp = ac.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 900 + Math.random() * 2600;
      bp.Q.value = 8;
      const dg = ac.createGain();
      dg.gain.setValueAtTime(0.0001, t);
      dg.gain.exponentialRampToValueAtTime(0.04 + Math.random() * 0.05, t + 0.005);
      dg.gain.exponentialRampToValueAtTime(0.0001, t + 0.05 + Math.random() * 0.05);
      d.connect(bp); bp.connect(dg);
      panOut(dg, sc, (Math.random() * 2 - 1) * 0.6);
      d.start(t); d.stop(t + 0.15);
      later(sc, drop, 60 + Math.random() * 280);
    }
    later(sc, drop, 200);

    /* 远雷：低频棕噪长包络，十余秒到数十秒一次 */
    function thunder() {
      if (sc.disposed) return;
      const t = ac.currentTime;
      const n = noiseSource('brown');
      const lp = ac.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 140;
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.07, t + 0.8);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 2.5 + Math.random() * 1.5);
      n.connect(lp); lp.connect(g); g.connect(sc.bus);
      n.start(t); n.stop(t + 4.5);
      later(sc, thunder, 15000 + Math.random() * 25000);
    }
    later(sc, thunder, 12000);
  }

  /* 炉火：低频棕噪暖床 + 随机噼啪瞬态 */
  function buildEmber(sc) {
    const n = noiseSource('brown');
    const lp = ac.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 280;
    const g = ac.createGain();
    g.gain.value = 0.22;
    n.connect(lp); lp.connect(g); g.connect(sc.bus);
    n.start(); track(sc, n);
    mod(sc, g.gain, 0.07, 0.05);

    function crackle() {
      if (sc.disposed) return;
      const t = ac.currentTime;
      const d = ac.createBufferSource();
      d.buffer = noiseBufs.brown;
      const bp = ac.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 700 + Math.random() * 1800;
      bp.Q.value = 3;
      const dg = ac.createGain();
      const peak = 0.06 + Math.random() * 0.09;
      dg.gain.setValueAtTime(0.0001, t);
      dg.gain.exponentialRampToValueAtTime(peak, t + 0.003);
      dg.gain.exponentialRampToValueAtTime(0.0001, t + 0.03 + Math.random() * 0.05);
      d.connect(bp); bp.connect(dg); dg.connect(sc.bus);
      d.start(t); d.stop(t + 0.12);
      later(sc, crackle, 150 + Math.random() * 900);
    }
    later(sc, crackle, 300);
  }

  /* 风过竹林：粉噪带通缓飘 + 声像游走 + 竹叶高频沙沙 */
  function buildWind(sc) {
    const n = noiseSource('pink');
    const bp = ac.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 600;
    bp.Q.value = 1.2;
    const g = ac.createGain();
    g.gain.value = 0.20;
    n.connect(bp); bp.connect(g);
    const p = panOut(g, sc, 0);
    n.start(); track(sc, n);
    mod(sc, bp.frequency, 0.1, 250);
    mod(sc, g.gain, 0.06, 0.09);
    if (p) mod(sc, p.pan, 0.08, 0.5);

    /* 竹叶：高通白噪，贴着风声起伏 */
    const n2 = noiseSource('white');
    const hp = ac.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 3200;
    const g2 = ac.createGain();
    g2.gain.value = 0.028;
    n2.connect(hp); hp.connect(g2); g2.connect(sc.bus);
    n2.start(); track(sc, n2);
  }

  /* 夜：低频棕噪 rumble + 极轻双低鸣 + 远处闷雷 */
  function buildNight(sc) {
    const n = noiseSource('brown');
    const lp = ac.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 130;
    const g = ac.createGain();
    g.gain.value = 0.18;
    n.connect(lp); lp.connect(g); g.connect(sc.bus);
    n.start(); track(sc, n);

    const o1 = ac.createOscillator();
    o1.frequency.value = 55;
    const o2 = ac.createOscillator();
    o2.frequency.value = 82.4;
    o2.detune.value = 4;
    const og = ac.createGain();
    og.gain.value = 0.028;
    o1.connect(og); o2.connect(og); og.connect(sc.bus);
    o1.start(); o2.start();
    track(sc, o1); track(sc, o2);

    function rumble() {
      if (sc.disposed) return;
      const t = ac.currentTime;
      const r = noiseSource('brown');
      const rlp = ac.createBiquadFilter();
      rlp.type = 'lowpass';
      rlp.frequency.value = 110;
      const rg = ac.createGain();
      rg.gain.setValueAtTime(0.0001, t);
      rg.gain.exponentialRampToValueAtTime(0.06, t + 1.2);
      rg.gain.exponentialRampToValueAtTime(0.0001, t + 3.5 + Math.random() * 2.5);
      r.connect(rlp); rlp.connect(rg); rg.connect(sc.bus);
      r.start(t); r.stop(t + 6.5);
      later(sc, rumble, 20000 + Math.random() * 30000);
    }
    later(sc, rumble, 15000);
  }

  /* 古琴/筝：Karplus-Strong 拨弦，五声音阶随机游走，长衰减 */
  const SCALE = [293.66, 329.63, 369.99, 440.0, 493.88, 587.33, 659.25];

  function pluck(sc, freq, peak, hold) {
    const t = ac.currentTime;
    const delay = ac.createDelay(2);
    delay.delayTime.value = 1 / freq;
    const low = ac.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = 2400;
    const fb = ac.createGain();
    fb.gain.value = 0.982;
    const out = ac.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(peak, t + 0.012);
    out.gain.exponentialRampToValueAtTime(0.0001, t + hold);
    /* 激励：短噪声脉冲进入延迟线，反馈回路自然延音 */
    const exc = ac.createBufferSource();
    exc.buffer = noiseBufs.white;
    exc.connect(delay);
    delay.connect(low);
    low.connect(fb);
    fb.connect(delay);
    low.connect(out);
    out.connect(sc.bus);
    exc.start(t);
    exc.stop(t + 0.06);
  }

  function buildZheng(sc) {
    /* 极轻的棕噪垫底，让琴声不至于悬在空气里 */
    const n = noiseSource('brown');
    const lp = ac.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 180;
    const g = ac.createGain();
    g.gain.value = 0.05;
    n.connect(lp); lp.connect(g); g.connect(sc.bus);
    n.start(); track(sc, n);

    let idx = 3;
    function note() {
      if (sc.disposed) return;
      /* 随机游走：多半相邻移动，偶尔跨一步 */
      let step = Math.random() < 0.5 ? -1 : 1;
      if (Math.random() < 0.15) step += Math.random() < 0.5 ? -1 : 1;
      idx = Math.max(0, Math.min(SCALE.length - 1, idx + step));
      const f = SCALE[idx] * (1 + (Math.random() * 0.004 - 0.002));
      pluck(sc, f, 0.15, 3.5);
      /* 偶尔接一个泛音，像按弦后的余韵 */
      if (Math.random() < 0.25) {
        later(sc, function () {
          if (!sc.disposed) pluck(sc, f * 2, 0.05, 2.0);
        }, 260);
      }
      later(sc, note, 2500 + Math.random() * 4500);
    }
    later(sc, note, 800);
  }

  const SCENES = [
    { id: 'rain',   name: '雨',     desc: '雨幕碎噪、滴落与远雷',     level: 0.7, build: buildRain },
    { id: 'ember',  name: '炉火',   desc: '低频暖床与随机噼啪',       level: 0.7, build: buildEmber },
    { id: 'wind',   name: '风过竹林', desc: '风声缓飘、声像游走、叶沙沙', level: 0.7, build: buildWind },
    { id: 'night',  name: '夜',     desc: '低频 rumble、低鸣与远处闷雷', level: 0.7, build: buildNight },
    { id: 'zheng',  name: '古琴',   desc: '五声音阶拨弦，长衰减余韵',   level: 0.8, build: buildZheng }
  ];

  /* ════════════════════════════════════════════
     提示音合成
     ════════════════════════════════════════════ */

  const TONES = ['wood', 'crystal', 'bell', 'brush', 'none'];

  /* 包络：起音极短，释放自然 */
  function env(g, t, attack, peak, decay) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
  }

  /* 木鱼/梆子：短噪声体 + 下滑正弦 */
  function playWood(cue, t) {
    const d = noiseSource('brown');
    const bp = ac.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1500;
    bp.Q.value = 2;
    const g = ac.createGain();
    env(g, t, 0.002, cue.peak, 0.09);
    const o = ac.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(cue.f * 0.8, t);
    o.frequency.exponentialRampToValueAtTime(cue.f * 0.6, t + 0.07);
    const og = ac.createGain();
    og.gain.value = 0.5;
    d.connect(bp); bp.connect(g);
    o.connect(og); og.connect(g);
    g.connect(master);
    d.start(t); d.stop(t + 0.15);
    o.start(t); o.stop(t + 0.12);
  }

  /* 玻璃杯：基音 + 二、三次谐波，清透长衰减 */
  function playCrystal(cue, t) {
    const parts = [[1, 0.5], [2, 0.22], [3, 0.1]];
    for (let i = 0; i < parts.length; i++) {
      const o = ac.createOscillator();
      o.type = 'sine';
      o.frequency.value = cue.f * parts[i][0];
      const g = ac.createGain();
      env(g, t, 0.004, cue.peak * parts[i][1], 0.9 + parts[i][0] * 0.2);
      o.connect(g); g.connect(master);
      o.start(t); o.stop(t + 1.4);
    }
  }

  /* 小钟：非谐波分音（2.76 / 5.4），衰减各不相同 */
  function playBell(cue, t) {
    const parts = [[1, 0.45, 1.2], [2.76, 0.2, 0.7], [5.4, 0.08, 0.35]];
    for (let i = 0; i < parts.length; i++) {
      const o = ac.createOscillator();
      o.type = 'sine';
      o.frequency.value = cue.f * parts[i][0];
      const g = ac.createGain();
      env(g, t, 0.003, cue.peak * parts[i][1], parts[i][2]);
      o.connect(g); g.connect(master);
      o.start(t); o.stop(t + parts[i][2] + 0.1);
    }
  }

  /* 毛笔划纸：噪声带通扫频，宽而软 */
  function playBrush(cue, t) {
    const d = noiseSource('white');
    const bp = ac.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.5;
    bp.frequency.setValueAtTime(600, t);
    bp.frequency.exponentialRampToValueAtTime(2400, t + 0.35);
    const g = ac.createGain();
    env(g, t, 0.05, cue.peak, 0.45);
    d.connect(bp); bp.connect(g); g.connect(master);
    d.start(t); d.stop(t + 0.5);
  }

  function playTone(id, cue, t) {
    if (id === 'crystal') playCrystal(cue, t);
    else if (id === 'bell') playBell(cue, t);
    else if (id === 'brush') playBrush(cue, t);
    else if (id !== 'none') playWood(cue, t);
  }

  /* cue 语义：done 落定、next 提示、start 起计、tick 轻滴、soft 轻提醒 */
  const CUES = {
    done:  { f: 523.25, f2: 783.99, peak: 0.11, dur: 0.35 },
    next:  { f: 659.25, f2: 0,      peak: 0.09, dur: 0.18 },
    start: { f: 440.0,  f2: 587.33, peak: 0.09, dur: 0.20 },
    tick:  { f: 880.0,  f2: 0,      peak: 0.05, dur: 0.05 },
    soft:  { f: 392.0,  f2: 523.25, peak: 0.08, dur: 0.40 }
  };

  /* ════════════════════════════════════════════
     呼吸脉冲：10 秒一循环，4 秒吸、6 秒呼
     ════════════════════════════════════════════ */

  function breathCycle() {
    if (!breathNode || breathNode.stopped) return;
    const t = ac.currentTime;
    const g = breathNode.g;
    g.gain.cancelScheduledValues(t);
    g.gain.setValueAtTime(g.gain.value, t);
    g.gain.linearRampToValueAtTime(0.022, t + 4);   /* 吸气 */
    g.gain.linearRampToValueAtTime(0.006, t + 10);  /* 呼气 */
    breathNode.timer = setTimeout(breathCycle, 10000);
  }

  function startBreath() {
    if (!ac || breathNode) return;
    try {
      const n = noiseSource('brown');
      const lp = ac.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 400;
      const g = ac.createGain();
      g.gain.value = 0.006;
      n.connect(lp); lp.connect(g); g.connect(master);
      n.start();
      breathNode = { n: n, g: g, timer: null, stopped: false };
      breathCycle();
    } catch (e) { /* 静默 */ }
  }

  function stopBreath() {
    if (!breathNode) return;
    const b = breathNode;
    breathNode = null;
    b.stopped = true;
    if (b.timer) clearTimeout(b.timer);
    try {
      const t = ac.currentTime;
      b.g.gain.cancelScheduledValues(t);
      b.g.gain.setValueAtTime(b.g.gain.value, t);
      b.g.gain.linearRampToValueAtTime(0.0001, t + 0.6);
      setTimeout(function () {
        try { b.n.stop(); b.n.disconnect(); b.g.disconnect(); } catch (e) { /* 已断开 */ }
      }, 700);
    } catch (e) { /* 静默 */ }
  }

  /* ════════════════════════════════════════════
     公共 API
     ════════════════════════════════════════════ */

  function ready() {
    return !disposed && ac && master;
  }

  function init() {
    try {
      if (disposed) { disposed = false; resumePromise = null; }
      if (!ac) {
        const AC = global.AudioContext || global.webkitAudioContext;
        if (!AC) { Sound.ok = false; return; }
        ac = new AC();
        master = ac.createGain();
        master.gain.value = volCurve(volume);
        master.connect(ac.destination);
      }
      if (ac.state === 'suspended') {
        resumePromise = ac.resume();
        if (resumePromise && resumePromise.catch) {
          resumePromise.catch(function () { /* 等待下一次手势 */ });
        }
      }
      Sound.ok = true;
    } catch (e) {
      Sound.ok = false;
    }
  }

  function setScene(id) {
    if (!ready()) return;
    /* 空 id 表示「安静」：淡出并停止当前场景 */
    if (!id) { stop(); return; }
    const def = sceneById(id);
    if (!def) return;
    try {
      const now = ac.currentTime;
      if (current && currentId === id) return;

      /* 旧场景线性淡出，避免爆音 */
      if (current) {
        const old = current;
        old.bus.gain.cancelScheduledValues(now);
        old.bus.gain.setValueAtTime(old.bus.gain.value, now);
        old.bus.gain.linearRampToValueAtTime(0.0001, now + 1.0);
        setTimeout(function () { disposeScene(old); }, 1100);
      }

      const sc = createScene(def.level);
      def.build(sc);
      sc.bus.gain.setValueAtTime(0.0001, now);
      sc.bus.gain.exponentialRampToValueAtTime(def.level, now + 1.2);
      current = sc;
      currentId = id;
    } catch (e) { /* 静默：绝不让音频异常抛到全局 */ }
  }

  function stop() {
    if (!ready()) return;
    try {
      const now = ac.currentTime;
      if (current) {
        const old = current;
        old.bus.gain.cancelScheduledValues(now);
        old.bus.gain.setValueAtTime(old.bus.gain.value, now);
        old.bus.gain.linearRampToValueAtTime(0.0001, now + 0.8);
        setTimeout(function () { disposeScene(old); }, 900);
      }
      current = null;
      currentId = null;
      stopBreath();
    } catch (e) { /* 静默 */ }
  }

  function setVolume(v) {
    volume = clamp01(Number(v) || 0);
    if (!ready()) return;
    try {
      /* 感知曲线后直接落定目标，避免旧包络残留造成忽大忽小 */
      master.gain.cancelScheduledValues(ac.currentTime);
      master.gain.value = volCurve(volume);
    } catch (e) { /* 静默 */ }
  }

  function setTone(id) {
    toneId = TONES.indexOf(id) >= 0 ? id : 'wood';
  }

  function cue(kind) {
    if (!ready()) return;
    try {
      const c = CUES[kind] || CUES.soft;
      const t = ac.currentTime + 0.01;
      playTone(toneId, c, t);
      if (c.f2) {
        playTone(toneId, { f: c.f2, peak: c.peak * 0.8, dur: c.dur }, t + 0.12);
      }
    } catch (e) { /* 静默 */ }
  }

  function breath(on) {
    if (!ready()) return;
    if (on) startBreath();
    else stopBreath();
  }

  function preview(id) {
    if (!ready()) return;
    if (previewTimer) { clearTimeout(previewTimer); previewTimer = null; }
    const def = sceneById(id);
    if (def) {
      const backup = currentId;
      setScene(id);
      previewTimer = setTimeout(function () {
        previewTimer = null;
        if (backup) setScene(backup);
        else stop();
      }, 3000);
    } else {
      /* 试听音色：临时用 soft 提示音走一遍 */
      const saved = toneId;
      toneId = id;
      cue('soft');
      toneId = saved;
    }
  }

  function dispose() {
    try {
      stop();
      if (ac) {
        const p = ac.close();
        if (p && p.catch) p.catch(function () { /* 已关闭 */ });
      }
    } catch (e) { /* 静默 */ }
    ac = null;
    master = null;
    current = null;
    currentId = null;
    breathNode = null;
    resumePromise = null;
    disposed = true;
    Sound.ok = false;
  }

  /* 自测用内部读数，不面向业务 */
  function debugState() { return ac ? ac.state : 'closed'; }
  function debugMaster() { return master ? master.gain.value : 0; }
  function debugActive() { return current ? current.sources.length : 0; }

  global.Sound = {
    ok: false,
    init: init,
    scenes: SCENES.map(function (s) { return { id: s.id, name: s.name, desc: s.desc }; }),
    tones: TONES.slice(),
    setScene: setScene,
    scene: function () { return currentId; },
    stop: stop,
    setVolume: setVolume,
    volume: function () { return volume; },
    setTone: setTone,
    cue: cue,
    breath: breath,
    preview: preview,
    dispose: dispose,
    _state: debugState,
    _masterGain: debugMaster,
    _activeCount: debugActive,
    _resume: function () { return resumePromise || Promise.resolve(); }
  };
})(this);
