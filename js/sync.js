/* ─────────────────────────────────────────────
   同步 · 手机与电脑共用一份数据
   规则很土但够用：整份文档比时间戳，新的赢。
   服务端就是 server.mjs 的 /api/sync（家里那台电脑，
   以后换成云上一台小机器也一样，改一下地址即可）。
   ───────────────────────────────────────────── */
(function (global) {
  'use strict';

  let timer = null;
  let busy = false;
  let lastAt = 0;
  let lastState = 'idle';   // idle | ok | err | off
  let lastErr = '';
  let lastNotice = 0;

  /* 站点可能挂在子目录下（GitHub Pages 的 /bianzou/），
     所以默认地址要带上当前目录，否则会打到域名根的 /api/sync */
  function here() {
    try {
      const p = location.pathname.replace(/[^/]*$/, '');
      return location.origin + p.replace(/\/+$/, '');
    } catch (e) { return location.origin; }
  }

  function cfg() {
    const s = (global.Store && Store.state.settings) || {};
    const url = (s.syncUrl || '').trim().replace(/\/+$/, '') || here();
    return { on: !!s.syncOn, url };
  }

  function localAt() {
    const m = (Store.state.meta || {});
    return Number(m.updatedAt) || 0;
  }

  function status() {
    return { state: lastState, at: lastAt, err: lastErr, busy };
  }

  async function once(force) {
    const c = cfg();
    if (!c.on) { lastState = 'off'; return null; }
    if (busy) return null;
    busy = true;
    try {
      const body = JSON.stringify({
        at: localAt(),
        device: Store.device(),
        doc: JSON.parse(Store.exportJSON())
      });
      const r = await fetch(c.url + '/api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body
      });
      if (!r.ok) throw new Error('服务器 ' + r.status);
      const j = await r.json();
      if (!j || typeof j.at === 'undefined') throw new Error('返回看不懂');
      const remoteAt = Number(j.at) || 0;
      const me = Store.state;
      const mineEmpty = (!me.entries || !me.entries.length) && (!me.items || !me.items.length);
      /* 对方更新，或我这儿还是空的：以对方为准 */
      if (j.doc && (remoteAt > localAt() || mineEmpty)) {
        if (!mineEmpty && remoteAt > localAt() && Date.now() - lastNotice > 60000) {
          lastNotice = Date.now();
          if (global.UI && UI.toast) UI.toast('另一台更新了 · 已经换成它那份');
        }
        Store.applyRemote(j.doc);
        lastAt = remoteAt;
      } else {
        lastAt = localAt();
      }
      lastState = 'ok';
      lastErr = '';
      return j;
    } catch (e) {
      lastState = 'err';
      lastErr = String((e && e.message) || e);
      return null;
    } finally {
      busy = false;
    }
  }

  function start() {
    stop();
    timer = setInterval(() => {
      if (document.visibilityState === 'visible') once();
    }, 8000);
    once();
  }

  function stop() {
    if (timer) { clearInterval(timer); timer = null; }
    clearTimeout(deb); deb = null;
  }

  function restart() { start(); }

  /* 本地一改，过一会儿推一次（不等轮询） */
  let deb = null;
  function schedule() {
    if (!cfg().on) return;
    clearTimeout(deb);
    deb = setTimeout(() => once(), 1200);
  }

  global.Sync = { once, start, stop, restart, schedule, status, localAt };
})(window);
