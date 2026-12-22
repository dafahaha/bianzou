/* ─────────────────────────────────────────────
   提醒 · 通知 + 声音 + 免打扰
   全部可在设置里单独开关；节假日可整日静默
   ───────────────────────────────────────────── */
(function (global) {
  'use strict';

  const FIRED_KEY = 'bianzou.fired';
  let ac = null;
  let timer = null;
  let getStateFn = null;

  /* ── 声音：WebAudio 合成，不用任何音频文件 ── */
  function ctx() {
    if (!ac) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ac = new AC();
    }
    if (ac.state === 'suspended') ac.resume();
    return ac;
  }

  function tone(freq, start, dur, gain, type) {
    const c = ctx();
    if (!c) return;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type || 'sine';
    o.frequency.value = freq;
    g.gain.setValueAtTime(0, start);
    g.gain.linearRampToValueAtTime(gain, start + 0.014);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    o.connect(g); g.connect(c.destination);
    o.start(start); o.stop(start + dur + 0.05);
  }

  /* 两声木质清音：一声 C，一声 G */
  function chime(kind) {
    const c = ctx();
    if (!c) return;
    const t = c.currentTime + 0.02;
    if (kind === 'soft') {
      tone(880, t, 0.9, 0.10);
      tone(1318.5, t + 0.10, 1.1, 0.05);
    } else if (kind === 'done') {
      tone(1567.98, t, 0.5, 0.06);
      tone(1046.5, t + 0.09, 0.7, 0.05);
    } else {
      tone(783.99, t, 1.2, 0.13);
      tone(1174.66, t + 0.13, 1.4, 0.07);
      tone(587.33, t + 0.02, 1.6, 0.05);
    }
  }

  /* ── 通知 ── */
  function supported() { return 'Notification' in window; }
  function permission() { return supported() ? Notification.permission : 'unsupported'; }

  async function requestPermission() {
    if (!supported()) return 'unsupported';
    if (Notification.permission === 'granted') return 'granted';
    try { return await Notification.requestPermission(); }
    catch (e) { return 'denied'; }
  }

  function show(title, body, tag) {
    if (!supported() || Notification.permission !== 'granted') return false;
    try {
      const n = new Notification(title, {
        body,
        tag: tag || 'bianzou',
        icon: 'icons/icon-192.png',
        badge: 'icons/icon-192.png',
        silent: true,
        renotify: true
      });
      n.onclick = () => { window.focus(); n.close(); };
      return true;
    } catch (e) {
      return false;
    }
  }

  /* ── 已提醒记录 ── */
  function firedSet() {
    try { return new Set(JSON.parse(localStorage.getItem(FIRED_KEY) || '[]')); }
    catch (e) { return new Set(); }
  }
  function markFired(key) {
    const s = firedSet();
    s.add(key);
    const arr = [...s].slice(-300);
    localStorage.setItem(FIRED_KEY, JSON.stringify(arr));
  }
  function hasFired(key) { return firedSet().has(key); }

  /* ── 免打扰判定 ── */
  function silentNow(s) {
    if (!s) return true;
    if (s.dnd) return true;
    const today = D.today();
    if ((s.quietDates || []).indexOf(today) !== -1) return true;
    if (s.quietWeekend && D.isWeekend(today)) return true;
    return false;
  }

  /* ── 触发一次块提醒 ── */
  function fireBlock(date, blockId, opts) {
    const s = Store.setting;
    const st = Store.state.settings;
    if (silentNow(st)) return;
    const list = Store.blockEntries(date, blockId);
    const open = list.filter(e => !e.done);
    if (!open.length) return;

    const b = Store.blockOf(blockId);
    const preview = open.slice(0, 3).map(e => '· ' + e.title).join('\n');
    const more = open.length > 3 ? `\n…还有 ${open.length - 3} 条` : '';

    if (st.notify) show(`${b.name} · ${open.length} 件事`, preview + more, `bz-${date}-${blockId}`);
    if (st.sound && !(opts && opts.silentSound)) chime('soft');
  }

  /* ── 定时检查 ── */
  function check(now) {
    const st = Store.state.settings;
    if (!st.notify && !st.sound) return;
    const d = now || new Date();
    const date = D.toStr(d);
    const hhmm = D.pad(d.getHours()) + ':' + D.pad(d.getMinutes());

    for (const b of Store.BLOCKS) {
      if (hhmm !== b.from) continue;
      const key = `${date}|${b.id}`;
      if (hasFired(key)) continue;
      const open = Store.blockEntries(date, b.id).filter(e => !e.done);
      if (!open.length) continue;
      markFired(key);
      fireBlock(date, b.id);
    }
  }

  function start() {
    if (timer) clearInterval(timer);
    /* 每 20 秒扫一次，容错断电/休眠 */
    timer = setInterval(() => check(), 20000);
    setTimeout(() => check(), 1200);
  }

  /* 关掉提醒时把定时器清干净，别留着空转 */
  function stop() {
    if (timer) { clearInterval(timer); timer = null; }
  }

  /* 开关改了就地重启，不用杀进程重进 */
  function sync() {
    try {
      const st = (Store.state && Store.state.settings) || {};
      const want = !!(st.notify || st.sound);
      if (want) start(); else stop();
      return want;
    } catch (e) { return false; }
  }

  /* ── 打开时的补提醒 ── */
  function missed(date) {
    const now = new Date();
    const nowM = now.getHours() * 60 + now.getMinutes();
    const toMin = s => { const p = s.split(':'); return (+p[0]) * 60 + (+p[1]); };
    const out = [];
    for (const b of Store.BLOCKS) {
      /* 这一块刚开始 90 分钟内还算"正在进行"，不催 */
      if (nowM < toMin(b.from) + 90) continue;
      const open = Store.blockEntries(date, b.id).filter(e => !e.done);
      if (!open.length) continue;
      const key = `${date}|${b.id}`;
      if (hasFired(key)) continue;
      if (silentNow(Store.state.settings)) continue;
      out.push({ block: b, count: open.length, titles: open.map(e => e.title) });
    }
    return out;
  }

  function markAllFired(date) {
    for (const b of Store.BLOCKS) markFired(`${date}|${b.id}`);
  }

  global.Notify = {
    supported, permission, requestPermission, show, chime,
    start, stop, sync, check, fireBlock, missed, markAllFired, silentNow
  };
})(window);
