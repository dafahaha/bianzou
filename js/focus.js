/* ─────────────────────────────────────────────
   入静 · 全屏只留一件事
   ─────────────────────────────────────────────
   番茄钟用倒计时制造压迫，Forest 要你花钱种树。
   这里什么都不催：世界收起来，只剩一行字、一点声音、
   一枚正在呼吸的点。做完就落一枚印，做不完也照实记下。
   ───────────────────────────────────────────── */
(function (global) {
  'use strict';

  let cur = null;        // { id, title, at, tick, wake }
  let root = null;
  let tickTimer = null;
  let elbow = null;      // 长按才出来的环境声面板计时器

  const SCENES = [
    { id: '', name: '安静', desc: '不放声音' },
    { id: 'rain', name: '雨', desc: '窗外下雨' },
    { id: 'ember', name: '炉火', desc: '木柴噼啪' },
    { id: 'wind', name: '风', desc: '风过竹林' },
    { id: 'night', name: '夜', desc: '远处有雷' },
    { id: 'zheng', name: '琴', desc: '偶有拨弦' }
  ];

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function hasSound() { return !!(global.Sound && global.Sound.ok); }
  function scene() {
    const v = Store.setting('focusScene');
    return v === undefined || v === null ? 'rain' : v;
  }

  /* 申请屏幕常亮：专注时手机不该黑屏 —— 这是网页能做的最实在的一件事 */
  async function lockWake() {
    try {
      if (!('wakeLock' in navigator) || !navigator.wakeLock) return null;
      return await navigator.wakeLock.request('screen');
    } catch (e) { return null; }
  }

  function elapsedMin() {
    if (!cur) return 0;
    return Math.max(0, Math.round((Date.now() - cur.at) / 60000));
  }

  /* ── 建 DOM（只建一次，之后复用） ── */
  function build() {
    if (root) return root;
    root = document.createElement('div');
    root.className = 'focus';
    root.id = 'focusRoot';
    root.hidden = true;
    root.innerHTML = [
      '<div class="focus-paper" aria-hidden="true"></div>',
      '<div class="focus-top">',
      '  <span class="focus-block" id="fxBlock"></span>',
      '  <button class="focus-more" id="fxMore" aria-label="环境声">',
      '    <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/></svg>',
      '  </button>',
      '</div>',
      '<div class="focus-body">',
      '  <div class="focus-title" id="fxTitle"></div>',
      '  <div class="focus-sub" id="fxSub"></div>',
      '  <div class="focus-breath" id="fxBreath" aria-hidden="true"><i></i><b></b></div>',
      '  <div class="focus-elapsed" id="fxElapsed"></div>',
      '</div>',
      '<div class="focus-acts">',
      '  <button class="fx-done" data-fx="done">做完了</button>',
      '  <button class="fx-out" data-fx="out">先出去</button>',
      '</div>',
      '<div class="focus-scenes" id="fxScenes" hidden></div>',
      '<div class="focus-seal" id="fxSeal" aria-hidden="true"></div>'
    ].join('');
    document.body.appendChild(root);

    root.addEventListener('click', ev => {
      const b = ev.target.closest('[data-fx]');
      if (b) {
        const f = b.dataset.fx;
        if (f === 'done') finish();
        else if (f === 'out') leave();
        return;
      }
      if (ev.target.closest('#fxMore')) { toggleScenes(); return; }
      const s = ev.target.closest('[data-fxscene]');
      if (s) { pickScene(s.dataset.fxscene); return; }
    });

    /* 纸：优先用 Paper 烘的真纸纹，退回去用 Ink 的平铺图 */
    try {
      const p = root.querySelector('.focus-paper');
      const dark = document.documentElement.getAttribute('data-theme') === 'dark';
      const th = dark ? 'dark' : 'light';
      if (p) {
        const u = (global.Paper && Paper.url(th)) || (global.Ink && Ink.paper ? Ink.paper(th) : '');
        if (u) p.style.backgroundImage = 'url("' + u + '")';
      }
    } catch (e) {}

    document.addEventListener('keydown', ev => {
      if (root.hidden) return;
      if (ev.key === 'Escape') { ev.preventDefault(); leave(); }
      if (ev.key === 'Enter') { ev.preventDefault(); finish(); }
    });
    return root;
  }

  function renderScenes() {
    const box = root.querySelector('#fxScenes');
    if (!box) return;
    const ok = hasSound();
    box.innerHTML = SCENES.map(s => {
      const on = scene() === s.id;
      const dis = s.id && !ok ? ' disabled' : '';
      return '<button data-fxscene="' + esc(s.id) + '" class="' + (on ? 'on' : '') + '"' + dis + '>' +
        '<b>' + esc(s.name) + '</b><i>' + esc(s.desc) + '</i></button>';
    }).join('') + (ok ? '' : '<div class="fx-tip">这台设备没给出声音（可能是浏览器还没让你碰屏幕）。点一下页面再试。</div>');
  }

  function toggleScenes() {
    const box = root.querySelector('#fxScenes');
    if (!box) return;
    if (box.hidden) { renderScenes(); box.hidden = false; }
    else box.hidden = true;
  }

  function pickScene(id) {
    try { Store.set('focusScene', id); } catch (e) {}
    try {
      if (global.Sound) {
        if (id) { Sound.init(); Sound.setScene(id); }
        else Sound.setScene('');
      }
    } catch (e) {}
    renderScenes();
  }

  /* ── 进入 ── */
  function open(entryId) {
    if (!entryId) return;
    const e = Store.state.entries.find(x => x.id === entryId);
    if (!e) return;
    if (cur) close(true);

    build();
    cur = { id: e.id, title: e.title, at: Date.now(), wake: null };

    const b = Store.blockOf(e.block);
    root.querySelector('#fxBlock').textContent = b ? b.name : '';
    root.querySelector('#fxTitle').textContent = e.title;

    const step = Store.firstOpenStep ? Store.firstOpenStep(e) : null;
    const est = e.est && Store.modOn('time') ? '估 ' + fmt(e.est) : '';
    /* 这一行要能回答「我现在该做什么、大概要多久」，
       什么都没有时也要给一个能立刻动手的最低承诺 */
    const sub = [
      step ? '第一步：' + step : '',
      est,
      !step && !est ? (e.note ? String(e.note).slice(0, 40) : '先做五分钟，做不下去就出去') : ''
    ].filter(Boolean).join(' · ');
    root.querySelector('#fxSub').textContent = sub;

    root.querySelector('#fxElapsed').textContent = '刚刚开始';
    root.querySelector('#fxScenes').hidden = true;
    root.querySelector('#fxSeal').innerHTML = '';
    root.classList.remove('done');
    root.hidden = false;
    document.documentElement.classList.add('focus-on');
    requestAnimationFrame(() => { if (root) root.classList.add('show'); });

    /* 开始计时（能力开着才记，关着也不影响专注本身） */
    try { if (Store.modOn('timer')) Store.startTimer(e.id); } catch (err) {}

    /* 声音 */
    try {
      if (global.Sound && Store.modOn('ambience')) {
        Sound.init();
        const v = Store.setting('ambVol');
        if (Sound.setVolume) Sound.setVolume(v == null ? 0.7 : v);
        const s = scene();
        if (s) Sound.setScene(s); else Sound.setScene('');
        if (Store.setting('focusBreath') !== false && Sound.breath) Sound.breath(true);
      }
    } catch (err) {}

    /* 常亮 */
    lockWake().then(w => { if (w && cur) cur.wake = w; });
    setTimeout(() => {
      if (!cur || cur.wake) return;
      const el = root.querySelector('#fxElapsed');
      if (el && el.textContent === '刚刚开始') el.textContent = '刚刚开始 · 这台设备不让屏幕常亮';
    }, 6000);

    tickTimer = setInterval(() => {
      if (!cur) return;
      const m = elapsedMin();
      const el = root.querySelector('#fxElapsed');
      if (el) el.textContent = m < 1 ? '刚刚开始' : '已经在这里 ' + m + ' 分钟';
    }, 20000);

    return root;
  }

  function fmt(m) {
    if (!m) return '';
    m = Math.round(m);
    if (m < 60) return m + ' 分';
    const h = Math.floor(m / 60), mm = m % 60;
    if (!mm) return h + ' 时';
    if (mm === 30) return h + ' 时半';
    return h + ' 时 ' + mm + ' 分';
  }

  /* ── 做完：落一枚印，墨先晕开 ── */
  function finish() {
    if (!cur) return;
    const id = cur.id;
    const mins = Math.max(1, elapsedMin());

    try { if (Store.modOn('timer')) Store.stopTimer(); } catch (e) {}
    try {
      const e = Store.state.entries.find(x => x.id === id);
      if (e && !e.done) {
        Store.toggleDone(id);
        if (Store.markFirstDone) Store.markFirstDone(D.today());
      }
      Store.updateEntry(id, { focusMin: ((Store.state.entries.find(x => x.id === id) || {}).focusMin || 0) + mins });
    } catch (e) {}

    /* 墨晕 */
    root.classList.add('done');
    const sealBox = root.querySelector('#fxSeal');
    try {
      const t = D.today();
      const st = Store.dayStats ? Store.dayStats(t) : { total: 1, done: 1 };
      const fill = st.total ? st.done / st.total : 1;
      if (global.Ink && Ink.seal) sealBox.innerHTML = Ink.seal(t, fill);
    } catch (e) {}

    try { if (global.Sound) Sound.cue('done'); } catch (e) {}

    setTimeout(() => {
      const n = (Store.dayStats ? Store.dayStats(D.today()).done : 0);
      say('今天第 ' + n + ' 件 · ' + mins + ' 分钟');
      close(false, true);
    }, 1450);
  }

  /* ── 出去：不惩罚，只记下已经待了多久 ── */
  function leave() {
    if (!cur) return;
    const mins = elapsedMin();
    try {
      if (Store.modOn('timer')) {
        const t = Store.timer && Store.timer();
        if (t && t.id === cur.id) Store.stopTimer();
      }
      if (mins >= 1) {
        const e = Store.state.entries.find(x => x.id === cur.id);
        if (e && !e.done) {
          Store.updateEntry(cur.id, { focusMin: (e.focusMin || 0) + mins });
        }
      }
    } catch (e) {}
    if (mins >= 5) say('记下了 · 待了 ' + mins + ' 分钟');
    close(false);
  }

  function say(msg) {
    try {
      if (global.UI && UI.toast) { UI.toast(msg); return; }
    } catch (e) {}
    const t = document.querySelector('#toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(t._fxT);
    t._fxT = setTimeout(() => t.classList.remove('on'), 2600);
  }

  function close(silent, afterDone) {
    clearInterval(tickTimer); tickTimer = null;
    try { if (cur && cur.wake) { cur.wake.release(); cur.wake = null; } } catch (e) {}
    try {
      if (global.Sound && Store.modOn('ambience')) {
        Sound.breath(false);
        Sound.setScene('');
      }
    } catch (e) {}
    if (root) {
      root.classList.remove('show');
      root.hidden = true;
      root.classList.remove('done');
    }
    document.documentElement.classList.remove('focus-on');
    cur = null;
    if (!silent && global.UI && UI.renderAll) setTimeout(() => UI.renderAll(), 20);
  }

  global.Focus = {
    open,
    close: leave,
    current: () => (cur ? cur.id : null),
    elapsed: elapsedMin,
    hasSound
  };
})(this);
