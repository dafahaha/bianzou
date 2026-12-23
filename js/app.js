/* ─────────────────────────────────────────────
   启动
   ───────────────────────────────────────────── */
(function () {
  'use strict';

  /* 这层壳是不是挂在 GitHub Pages 上（手机上的永久入口就是它） */
  const ON_PAGES = /(^|\.)github\.io$/i.test(location.hostname);

  function boot() {
    Store.load();

    /* 今天该长出来的条目 */
    const t = D.today();
    Store.ensureDay(t);

    UI.init();

    /* 晚上问一次收摊：没做完的不该留到明天变成债务。
       一天只问一次，问了不改你的东西。 */
    function shutdownNudge() {
      try {
        if (!Store.modOn('shutdown')) return;
        const now = new Date().getHours();
        if (now < 20) return;
        const t = D.today();
        if (Store.setting('lastShutdownPrompt') === t) return;
        const undone = Store.entriesOn(t).filter(e => !e.done).length;
        if (!undone) return;
        Store.set('lastShutdownPrompt', t);
        setTimeout(() => UI.toast('今天还剩 ' + undone + ' 件没动', '收摊', () => UI.openShutdown()), 1400);
      } catch (e) {}
    }

    shutdownNudge();
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') shutdownNudge();
    });

    /* 提醒定时器（页面活着的时候准点响） */
    if (Store.state.settings.notify || Store.state.settings.sound) Notify.start();

    /* 存盘出过事就说一句人话：坏数据的原始内容已经另存，写满要早点导出 */
    const se = Store.lastError();
    if (se === 'corrupt') {
      setTimeout(() => UI.toast('上次的记录没读出来 · 原文已另存，可先导出备份'), 1600);
    } else if (se === 'quota') {
      setTimeout(() => UI.toast('存储满了 · 这次没存上，先去导出备份'), 1200);
    }
    setInterval(() => {
      const e = Store.lastError();
      if (e === 'quota') UI.toast('存储满了 · 这次没存上，先去导出备份', '导出', () => UI.openExport());
      else if (e === 'corrupt') UI.toast('刚才那份数据读不出来 · 已留备份');
    }, 5000);

    /* 每次回到前台：补生成 + 补提醒 + 跟对方对一次 */
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        const now = D.today();
        Store.ensureDay(now);
        if (window.Sync) Sync.once();
        if (Store.setting('dailyBrief')) {
          const n = Store.inbox().length;
          if (n > 0) UI.toast(`便签堆里还有 ${n} 条没安排`, '整理', () => UI.openOrganize());
        }
        UI.renderAll();
      }
    });

    /* 本地一改就顺手推一次 */
    Store.sub(() => { if (window.Sync) Sync.schedule(); });

    /* 扫码进来（?join=1）：这是台新设备，直接把同步打开、地址填成本机来源，
       省掉「设置 → 同步 → 开」。已经有数据/本来就开着的设备不动。
       但如果是从那层永久外壳（github.io）进来的，本机来源不是电脑，别填错。 */
    try {
      const q = new URLSearchParams(location.search);
      if (q.get('join') === '1' && !Store.setting('syncOn') && !ON_PAGES) {
        Store.set('syncOn', true);
        Store.set('syncUrl', location.origin);
        if (window.UI && UI.toast) UI.toast('已连上电脑那份 · 正在取回来');
      }
    } catch (e) {}

    /* 从那层永久外壳打开时，先问一句「电脑现在在哪」：
       线上 tunnel.json 里写着当前隧道地址，隧道换了域名也能自己跟上。 */
    async function findHost() {
      if (!ON_PAGES) return false;
      try {
        const r = await fetch('tunnel.json?t=' + Date.now(), { cache: 'no-store' });
        if (!r.ok) return false;
        const j = await r.json();
        const u = String((j && j.url) || '').trim().replace(/\/+$/, '');
        if (!u) return false;
        const cur = String(Store.setting('syncUrl') || '').trim().replace(/\/+$/, '');
        if (cur === u && Store.setting('syncOn')) return false;
        const moved = !!cur && cur !== u;
        Store.set('syncUrl', u);
        if (!Store.setting('syncOn')) Store.set('syncOn', true);
        if (moved) UI.toast('电脑换了地址 · 已自己跟上');
        return true;
      } catch (e) { return false; }
    }

    findHost().then(() => { if (window.Sync) Sync.start(); });

    /* 跨过零点自动翻页 */
    let lastDay = D.today();
    setInterval(() => {
      const now = D.today();
      if (now !== lastDay) {
        lastDay = now;
        Store.ensureDay(now);
        if (UI.view.date !== now) UI.goDate(now);
        else UI.renderAll();
      }
    }, 30000);

    /* PWA：有新版本就用一句话告诉你，别偷偷换掉 */
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('sw.js').then(reg => {
          const ask = w => {
            if (!w) return;
            w.addEventListener('statechange', () => {
              if (w.state === 'installed' && navigator.serviceWorker.controller) {
                UI.toast('有新版本了', '换成新版', () => { w.postMessage({ type: 'skip' }); setTimeout(() => location.reload(), 300); });
              }
            });
          };
          if (reg.waiting && navigator.serviceWorker.controller) {
            UI.toast('有新版本了', '换成新版', () => { reg.waiting.postMessage({ type: 'skip' }); setTimeout(() => location.reload(), 300); });
          }
          reg.addEventListener('updatefound', () => ask(reg.installing));
          if (reg.update) reg.update().catch(() => {});
        }).catch(() => {});
      });
    }

    /* 断网 / 回来：说一声，但别吓人 —— 离线是本分，不是故障 */
    window.addEventListener('offline', () => UI.toast('断网了 · 照写不误，回来自己会同步'));
    window.addEventListener('online', () => {
      UI.toast('回来了 · 正在同步');
      if (window.Sync) Sync.once();
    });

    /* 装到桌面：浏览器允许时，设置里会多一行「安装」，点一下就成一个没有地址栏的独立应用 */
    window.addEventListener('beforeinstallprompt', e => {
      e.preventDefault();
      window.__bzPrompt = e;
      window.__bzCanInstall = true;
      try { UI.renderAll(); } catch (err) {}
      UI.toast('可以装到桌面了', '装', () => window.__bzInstall && window.__bzInstall());
    });
    window.__bzInstall = () => {
      const p = window.__bzPrompt;
      if (!p) return false;
      try { p.prompt(); } catch (err) { return false; }
      window.__bzPrompt = null;
      window.__bzCanInstall = false;
      return true;
    };
    window.addEventListener('appinstalled', () => {
      window.__bzCanInstall = false;
      window.__bzPrompt = null;
      UI.toast('装好了 · 以后从桌面图标进就是独立窗口');
    });

    /* 首次进入：不弹泡，第一屏就写着怎么用（空状态里的四条示例） */
    if (!localStorage.getItem('bianzou.seen')) {
      localStorage.setItem('bianzou.seen', '1');
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
