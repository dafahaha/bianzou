/* ─────────────────────────────────────────────
   启动
   ───────────────────────────────────────────── */
(function () {
  'use strict';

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
    if (window.Sync) Sync.start();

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

    /* 首次进入：不弹泡，第一屏就写着怎么用（空状态里的四条示例） */
    if (!localStorage.getItem('bianzou.seen')) {
      localStorage.setItem('bianzou.seen', '1');
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
