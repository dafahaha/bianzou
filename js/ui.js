/* ─────────────────────────────────────────────
   界面 · 渲染与交互
   核心动作只有三个：写 / 动 / 抹
   ───────────────────────────────────────────── */
(function (global) {
  'use strict';

  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];

  let view = { date: D.today() };
  let editingEntryId = null;
  let editingItemId = null;

  /* ── 小工具 ── */
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  let toastTimer = null;
  function toast(msg, actionLabel, actionFn) {
    const t = $('#toast');
    t.innerHTML = esc(msg) + (actionLabel ? '　<b style="text-decoration:underline;text-underline-offset:2px;font-weight:400">' + esc(actionLabel) + '</b>' : '');
    t.classList.add('on');
    clearTimeout(toastTimer);
    if (actionLabel && actionFn) {
      t.style.pointerEvents = 'auto';
      t.onclick = () => { t.classList.remove('on'); t.onclick = null; actionFn(); };
    } else {
      t.style.pointerEvents = 'none';
      t.onclick = null;
    }
    toastTimer = setTimeout(() => {
      t.classList.remove('on');
      t.onclick = null;
      t.style.pointerEvents = 'none';
    }, actionLabel ? 4600 : 2200);
  }

  /* ── 抽屉 ── */
  function openSheet(id) {
    $$('.sheet').forEach(s => s.classList.remove('on'));
    const el = $('#' + id);
    if (el) {
      el.classList.add('on');
      el.setAttribute('aria-hidden', 'false');
      $('#scrim').classList.add('on');
      document.body.classList.add('sheet-open');
    }
  }
  function closeSheets() {
    $$('.sheet').forEach(s => { s.classList.remove('on'); s.setAttribute('aria-hidden', 'true'); });
    $('#scrim').classList.remove('on');
    document.body.classList.remove('sheet-open');
  }

  /* 通用面板 */
  function panel(title, html, mount) {
    $('#confirmTitle').textContent = title;
    const body = $('#confirmBody');
    body.innerHTML = html;
    openSheet('confirmSheet');
    body.scrollTop = 0;
    if (mount) mount(body);
  }

  /* ── 顶栏 ── */
  function renderTop() {
    const c = D.cnDate(view.date);
    let gz = '';
    try { gz = Almanac.dayInfo(view.date).day.name + '日'; } catch (e) {}
    $('#dNum').textContent = c.d;
    $('#dWeek').textContent = '周' + c.w;
    $('#dMonth').textContent = gz + (view.date === D.today() ? '' : ' · 非今日');
    const n = Store.inbox().length;
    $('#inboxCount').textContent = n;
    $('#inboxBtn').classList.toggle('hot', n > 0);

    /* 今日之印：顶栏一枚小印，当天做得越多，印泥越浓 */
    const sb = $('#sealBtn');
    if (sb) {
      const on = Store.modOn('seal') && view.date === D.today();
      sb.hidden = !on;
      if (on) {
        const st = Store.dayStats(view.date);
        const fill = st.total ? st.done / st.total : 0;
        const c = D.cnDate(view.date);
        sb.innerHTML = `<i>${c.d}</i>`;
        sb.style.setProperty('--ink-press', (0.34 + fill * 0.66).toFixed(2));
        sb.title = '今日之印 · 做完 ' + st.done + '/' + st.total;
      }
    }
  }

  /* ── 条目 ── */
  function itemSub(e) {
    const bits = [];
    if (e.itemId) {
      const it = Store.state.items.find(x => x.id === e.itemId);
      if (it) {
        if (it.mode === 'rhythm') bits.push(Rhythm.describe(it));
        if (it.mode === 'random') bits.push('随机 · ' + ((it.random && it.random.method === 'almanac') ? '择时' : '骰子'));
      }
    }
    if (e.float && Store.modOn('float')) bits.push('择日 · ' + e.float.days + ' 天');
    if (e.steps && e.steps.length) {
      const open = Store.firstOpenStep(e);
      bits.push(e.steps.filter(s => s.done).length + '/' + e.steps.length + ' 步' + (!e.done && open ? ' · ' + open : ''));
    }
    if (e.postponed >= 2 && !e.done) bits.push('拖了 ' + e.postponed + ' 次');
    if (e.ifThen && Store.modOn('if')) bits.push('如果…就…');
    if (e.est && Store.modOn('time')) bits.push('估 ' + fmtMin(e.est));
    if (e.done && e.actual && Store.modOn('time')) bits.push('实 ' + fmtMin(e.actual));
    if (e.log && (e.log.text || (e.log.tags || []).length)) bits.push('已记');
    if (e.primary) bits.push('<span class="tag-c">重点</span>');
    if (!bits.length) return '';
    return '<div class="item-sub">' + bits.map(b => b.charAt(0) === '<' ? b : esc(b)).join(' · ') + '</div>';
  }

  function itemHTML(e) {
    return `<div class="item${e.done ? ' done' : ''}${e.primary ? ' primary' : ''}" data-id="${e.id}">
      <button class="dot-hit" data-act="done" aria-label="完成"></button>
      <div class="item-main" data-act="open">
        <div class="item-title">${esc(e.title)}</div>
        ${itemSub(e)}
      </div>
    </div>`;
  }

  /* 今天状态：一天一下，用来找规律 */
  function renderMood(date) {
    if (!Store.modOn('mood')) return '';
    if (date !== D.today()) return '';
    if (Store.moodOf(date)) return '';
    return `<div class="mood">
      <span>今天状态</span>
      <button data-mood="1">好</button>
      <button data-mood="2">一般</button>
      <button data-mood="3">差</button>
    </div>`;
  }

  /* ── 常用模板：一句点进去，不重复输入 ── */
  function renderTpl() {
    const bar = $('#tplBar');
    if (!bar) return;
    const list = Store.modOn('tpl') ? Store.templates() : [];
    const root = document.documentElement;
    if (!list.length) { bar.innerHTML = ''; bar.hidden = true; root.style.setProperty('--tpl-h', '0px'); return; }
    bar.hidden = false;
    root.style.setProperty('--tpl-h', '44px');
    bar.innerHTML = list.slice(0, 8).map(t =>
      `<button class="tpl" data-tpl="${esc(t.title)}">${esc(t.title)}${Store.modOn('time') && t.est ? '<i>' + fmtMin(t.est) + '</i>' : ''}</button>`).join('');
  }

  /* ── 搜索 ── */
  function openSearch(q0) {
    const hitsHTML = q => Store.search(q).map(h => {
      const c = h.e.date ? D.cnDate(h.e.date) : null;
      return `<div class="sr-item" data-id="${h.e.id}">
        <div class="sr-t">${esc(h.e.title)}</div>
        <div class="sr-m">${c ? c.m + '/' + c.d + ' · ' + Store.blockOf(h.e.block).name + ' · ' : '便签堆 · '}${h.where}${h.e.done ? ' · 已完成' : ''}</div>
      </div>`;
    }).join('') || `<div class="hint">没找到。换个词，或者到便签堆里看看。</div>`;
    panel('找一件事', `
      <div class="field"><input type="text" id="srIn" placeholder="标题、备注、记下的话都能搜" value="${esc(q0 || '')}" /></div>
      <div id="srList">${q0 ? hitsHTML(q0) : '<div class="hint">输入两个字就会开始找。</div>'}</div>
    `, body => {
      const inp = body.querySelector('#srIn');
      const list = body.querySelector('#srList');
      const run = () => { list.innerHTML = inp.value.trim() ? hitsHTML(inp.value) : '<div class="hint">输入两个字就会开始找。</div>'; };
      inp.oninput = run;
      inp.focus();
      list.onclick = ev => {
        const it = ev.target.closest('.sr-item');
        if (!it) return;
        const e = Store.state.entries.find(x => x.id === it.dataset.id);
        if (!e) return;
        closeSheets();
        if (e.date) { view.date = e.date; renderAll(); }
        setTimeout(() => openAction(e.id), 180);
      };
    });
  }
  /* ── 现在这一格：只看眼下的两三件（或一件） ── */
  let oneTurn = 0;
  function nowBlock() {
    const now = new Date();
    const hhmm = D.pad(now.getHours()) + ':' + D.pad(now.getMinutes());
    let b = Store.BLOCKS.find(x => hhmm >= x.from && hhmm < x.to);
    if (!b) b = hhmm < '06:00' ? Store.BLOCKS[0] : Store.BLOCKS[Store.BLOCKS.length - 1];
    return b;
  }

  function renderNow(date) {
    if (!Store.modOn('now')) return '';
    if (date !== D.today()) return '';
    const b = nowBlock();
    const undone = Store.blockEntries(date, b.id).filter(e => !e.done);
    if (!undone.length) return '';
    const tm = Store.timer();
    const one = Store.modOn('one');
    const guard = one ? Math.min(undone.length, 1) : 3;
    const start = one ? (oneTurn % undone.length) : 0;
    const top = one
      ? [undone[start]]
      : undone.slice(0, 3);
    const rest = undone.length - top.length;
    const rows = top.map(e => {
      const running = tm && tm.id === e.id;
      const mins = running ? Math.max(1, Math.round((Date.now() - tm.at) / 60000)) : 0;
      const step = Store.firstOpenStep(e);
      const meta = running
        ? '<b>进行中 ' + mins + ' 分钟</b>'
        : [step ? '第一步：' + esc(step) : '', (e.est && Store.modOn('time') ? '估 ' + fmtMin(e.est) : ''), (e.ifThen && Store.modOn('if') ? esc(e.ifThen) : ''), (e.postponed >= 2 ? '拖了 ' + e.postponed + ' 次' : '')].filter(Boolean).join(' · ');
      return `<div class="now-item" data-id="${e.id}">
        <button class="now-dot" data-act="done" aria-label="完成"></button>
        <div class="now-main" data-act="open">
          <div class="now-t">${esc(e.title)}</div>
          <div class="now-m">${meta || '&nbsp;'}</div>
        </div>
        ${Store.modOn('focus') ? `<button class="now-still" data-act="still" aria-label="入静">静</button>` : ''}
        ${Store.modOn('timer') ? `<button class="now-go" data-act="timer">${running ? '停' : '开始'}</button>` : ''}
      </div>`;
    }).join('');
    return `<div class="now">
      <div class="now-h"><span>现在 · ${b.name}</span><span class="now-n">${undone.length} 件${rest > 0 ? ' · 只挑前 ' + top.length + ' 件' : ''}</span></div>
      ${rows}
      ${rest > 0 && one ? `<div class="now-more" data-act="next">换一件（后面还有 ${rest} 件）</div>` : ''}
      ${rest > 0 && !one ? `<div class="now-more" data-act="more">还有 ${rest} 件，不着急就先放着</div>` : ''}
    </div>`;
  }

  /* ── 今日表 ── */
  function renderDay() {
    const date = view.date;
    const html = Store.BLOCKS.map(b => {
      const list = Store.blockEntries(date, b.id);
      const open = list.filter(e => !e.done).length;
      const load = Store.modOn('load') ? Store.blockLoadCal(date, b.id) : { n: 0, mins: 0, cal: 0 };
      const span = (Number(b.to.slice(0, 2)) - Number(b.from.slice(0, 2))) * 60;
      const over = Store.modOn('load') && load.cal > span * 0.8;
      const inner = list.length
        ? list.map(itemHTML).join('')
        : '<div class="ph"></div>';
      return `<section class="block" data-block="${b.id}">
        <div class="block-head${over ? ' over' : ''}">
          <span class="block-name">${b.name}</span>
          <span class="block-time">${b.from}–${b.to}</span>
          ${load.cal ? `<span class="block-load" title="按你实际的用时习惯折算">${over ? '塞不下了 · ' : ''}${fmtMin(load.cal)}</span>` : ''}
          ${open && !over ? `<span class="block-count">${open}</span>` : ''}
        </div>
        <div class="list${list.length ? '' : ' empty-placeholder'}">${list.length ? inner : ''}</div>
      </section>`;
    }).join('');
    $('#day').innerHTML = renderMood(date) + renderEmpty(date) + renderNow(date) + html;
  }

  /* 空的一天：不摆一堆空块给人看，先给三个真能点出来的例子 */
  function renderEmpty(date) {
    if (Store.entriesOn(date).length) return '';
    const eg = [
      ['喝水 每天', '每天一条，铺满未来两周'],
      ['背单词 早 1,3,2,4', '按 1·3·2·4 的天数间隔变奏'],
      ['买菜 下午', '就今天下午'],
      ['体检 半个月内', '不急，它挑最空的一天']
    ];
    return `<div class="day-empty">
      <p class="de-l">${date === D.today() ? '今天还空着。' : '这一天还空着。'}</p>
      <p class="de-s">在下面写一句就行。也可以先点一个，看它怎么长出来 ——</p>
      <div class="de-chips">
        ${eg.map(([t, d]) => `<button data-eg="${esc(t)}"><b>${esc(t)}</b><i>${esc(d)}</i></button>`).join('')}
      </div>
    </div>`;
  }

  /* ── 便签堆 ── */
  function renderInbox() {
    const list = Store.inbox();
    const body = $('#inboxBody');
    if (!list.length) {
      body.innerHTML = `<div class="empty">
        <div class="big">便签堆是空的</div>
        想到什么，在下面直接写一句<br/>不用管哪天、几点
      </div>`;
      return;
    }
    body.innerHTML = list.map((e, i) => `
      <div class="note" data-id="${e.id}">
        <div class="note-b">
          <div class="note-t">${esc(e.title)}${e.est && Store.modOn('time') ? ' <span class="tag-c">' + fmtMin(e.est) + '</span>' : ''}</div>
          <div class="note-m">${timeAgo(e.createdAt)}${e.float && Store.modOn('float') ? ' · 已择日 ' + esc(e.float.days) + ' 天' : ''}</div>
        </div>
        <div class="note-acts">
          ${Store.modOn('float') ? '<button class="btn-sm" data-act="urgent">挑日子</button>' : ''}
          <button class="btn-sm" data-act="place">安排</button>
          <button class="btn-sm" data-act="del" style="border-color:transparent;color:#B23A2F">删</button>
        </div>
      </div>`).join('');
  }

  function timeAgo(ts) {
    const d = Math.floor((Date.now() - ts) / 60000);
    if (d < 1) return '刚刚';
    if (d < 60) return d + ' 分钟前';
    if (d < 1440) return Math.floor(d / 60) + ' 小时前';
    return Math.floor(d / 1440) + ' 天前';
  }

  /* ── 总渲染 ── */
  function renderAll() {
    renderTop();
    renderDay();
    renderInbox();
    renderTpl();
    renderBanner();
  }

  /* ── 补提醒横幅 ── */
  function renderBanner() {
    const b = $('#banner');
    const miss = D.today() === view.date ? Notify.missed(view.date) : [];
    if (!miss.length) { b.hidden = true; return; }
    const total = miss.reduce((a, x) => a + x.count, 0);
    b.hidden = false;
    b.innerHTML = `<span><b>${total} 件</b>已经过点了还没动 · ${miss.map(x => x.block.name).join('、')}</span>
      <button data-act="dismiss-banner">知道了</button>`;
  }

  /* ═══════════ 交互 ═══════════ */

  /* 完成 / 打开 */
  /* 落定：勾掉那一瞬间，一点墨在圆点上晕开。
     不喧哗，但让人知道「这一下落住了」。 */
  function popDone(id, kind) {
    try {
      const host = document.querySelector('.' + (kind || 'item') + '[data-id="' + id + '"]');
      if (!host) return;
      host.classList.add('pop');
      const b = document.createElement('span');
      b.className = 'pop-blot';
      b.setAttribute('aria-hidden', 'true');
      host.appendChild(b);
      setTimeout(() => { host.classList.remove('pop'); if (b.parentNode) b.parentNode.removeChild(b); }, 640);
    } catch (e) {}
  }

  async function onItemDone(id, el) {
    const e = Store.state.entries.find(x => x.id === id);
    if (!e) return;
    const tm = Store.timer();
    Store.toggleDone(id);
    if (!e.done) popDone(id, 'item');
    if (!e.done && Store.setting('sound')) {
      if (window.Sound && Sound.ok && Store.modOn('ambience')) { try { Sound.init(); Sound.cue('done'); } catch (err) {} }
      else Notify.chime('done');
    }
    if (e.done) {
      Store.markFirstDone(e.date || D.today());
      if (tm && tm.id === id) {
        const m = Store.stopTimer();
        toast('做完 · 计时记了 ' + fmtMin(m));
        /* 事件触发的下一步：不靠整点通知，也不靠你回去看表 */
        setTimeout(() => {
          const b = nowBlock();
          const next = Store.blockEntries(view.date, b.id).filter(x => !x.done)[0];
          if (!next) return;
          if (Store.modOn('timer')) {
            toast('下一件 · ' + next.title, '开始', () => {
              Store.startTimer(next.id); renderAll(); toast('计时开始了');
            });
          } else {
            toast('下一件 · ' + next.title, '看', () => openAction(next.id));
          }
        }, 2600);
      } else {
        setTimeout(() => askActual(e), 280);
      }
    }
  }

  /* 预估校准提示：把数据变成一句人话 */
  function estHint(e) {
    const r = Store.estRatio();
    if (!r) return '';
    if (r >= 1.15) return `<div class="hint est-hint">你最近估得偏短：实际一般是预估的 ${r} 倍</div>`;
    if (r <= 0.85) return `<div class="hint est-hint">你最近估得偏长：实际一般是预估的 ${r} 倍</div>`;
    return `<div class="hint est-hint">估得挺准（实际 ÷ 预估 ≈ ${r}）</div>`;
  }

  function openAction(id) {
    const e = Store.state.entries.find(x => x.id === id);
    if (!e) return;
    const srcItem = e.itemId ? Store.state.items.find(x => x.id === e.itemId) : null;
    const isRandom = srcItem && srcItem.mode === 'random';
    const tm = Store.timer();
    const blocks = Store.BLOCKS.map(b =>
      `<button data-move="${b.id}" class="${e.block === b.id ? 'on' : ''}">${b.name}</button>`).join('');

    const html = `
      ${Store.modOn('focus') && !e.done ? `<button class="btn btn-solid" data-flag="still" style="margin-bottom:14px">入静 · 只做这一件</button>` : ''}
      ${srcItem ? `<div class="row" data-flag="rule" style="cursor:pointer">
        <div class="row-label">
          <b>来自「${esc(srcItem.title)}」这条规则</b>
          <span>${isRandom ? '随机 · 每周 ' + ((srcItem.random && srcItem.random.perWeek) || 1) + ' 次' : esc(Rhythm.describe(srcItem))} · 改这里，未来一起改</span>
        </div>
        <div class="row-act">›</div>
      </div>` : ''}
      <div class="field">
        <div class="field-label">${esc(D.cnDate(e.date || D.today()).m)}月${esc(D.cnDate(e.date || D.today()).d)}日 · 移到</div>
        <div class="seg">${blocks}</div>
      </div>
      ${!srcItem && !e.done ? `<button class="btn btn-line" data-repeat="1" style="margin-bottom:12px">这件事会重复 · 排成变奏</button>` : ''}
      ${isRandom && Store.modOn('almanac') ? `<div class="field"><div class="seg"><button data-flag="almanac">为什么是这一格</button></div></div>` : ''}
      <div class="field">
        <div class="field-label">日期</div>
        <div class="seg">
          <button data-day="0">今天</button>
          <button data-day="1">明天</button>
          <button data-day="2">后天</button>
          ${e.date ? '<button data-unplace="1">放回便签堆</button>' : ''}
        </div>
      </div>
      <div class="field">
        <div class="seg">
          <button data-flag="done">${e.done ? '标为未做' : '标记完成'}</button>
          <button data-flag="primary">${e.primary ? '取消重点' : '设为重点'}</button>
          <button data-flag="edit">改文字</button>
        </div>
      </div>
      <div class="field">
        <div class="field-label">拆成几步（一步一行，现在只做第一步）</div>
        <div class="seg" id="stepSeg">
          ${(e.steps || []).map((s, i) => `<button data-step="${i}" class="${s.done ? 'on' : ''}">${s.done ? '✓ ' : ''}${esc(s.t)}</button>`).join('')}
          <button data-step-edit="1">${(e.steps || []).length ? '改' : '拆一下'}</button>
        </div>
      </div>
      ${Store.modOn('time') ? `<div class="field">
        <div class="field-label">预估多久（半小时一格）</div>
        <div class="seg" id="estSeg">${[30, 60, 90, 120].map(m => `<button data-est="${m}" class="${e.est === m ? 'on' : ''}">${fmtMin(m)}</button>`).join('')}</div>
        ${estHint(e)}
      </div>` : ''}
      ${Store.modOn('if') ? `<div class="field">
        <div class="field-label">如果…就…（到点不用想，照着做）</div>
        <input type="text" id="ifIn" placeholder="例：一到下午就先下楼走 10 分钟" value="${esc(e.ifThen || '')}" />
      </div>` : ''}
      <div class="field">
        <div class="seg">
          ${Store.modOn('timer') ? `<button data-flag="timer">${tm && tm.id === e.id ? '停计时 · 已 ' + fmtMin(Math.max(1, Math.round((Date.now() - tm.at) / 60000))) : '开始计时'}</button>` : ''}
          <button data-flag="log">记一笔</button>
        </div>
      </div>
      ${Store.modOn('time') ? `<div class="field">
        <div class="field-label">实际用了</div>
        <div class="seg" id="actSeg">
          ${[30, 60, 90, 120].map(m => `<button data-act-m="${m}" class="${e.actual === m ? 'on' : ''}">${fmtMin(m)}</button>`).join('')}
          ${e.actual ? '<button data-act-m="0">清空</button>' : ''}
        </div>
      </div>` : ''}
      ${e.float && Store.modOn('float') ? `<button class="btn btn-line" id="reFloat" style="margin-bottom:8px">换一天 · 还在 ${e.float.days} 天窗口里挑</button>` : ''}
      <button class="btn btn-red" data-flag="del" style="margin-top:8px">${srcItem ? '删这一次 / 删整条' : '删除'}</button>
    `;

    panel('这条', html, body => {
      const ifIn = body.querySelector('#ifIn');
      if (ifIn) {
        ifIn.onchange = () => {
          const v = ifIn.value.trim();
          Store.updateEntry(e.id, { ifThen: v });
          toast(v ? '记住了 · 到点照着做' : '清掉了');
        };
      }
      body.onclick = ev => {
        if (ev.target.closest('[data-repeat]')) {
          const origin = e;
          closeSheets();
          setTimeout(() => openRhythmEditor(null, { title: origin.title, block: origin.block, est: origin.est, fromEntry: origin.id }), 170);
          return;
        }
        const st = ev.target.closest('[data-step]');
        if (st) {
          Store.toggleStep(e.id, Number(st.dataset.step));
          closeSheets(); renderAll();
          toast('动了一步');
          return;
        }
        if (ev.target.closest('[data-step-edit]')) {
          const text = (e.steps || []).map(s => s.t).join('\n');
          closeSheets();
          setTimeout(() => panel('拆成几步', `
            <div class="hint" style="margin:0 0 10px">一步一行。写「打开文档找上次的版本」比写「写方案」更能帮你动起来。</div>
            ${Store.modOn('aistep') ? `<button class="btn btn-line" id="stAI" style="margin-bottom:10px">卡住了 · 让它替我拆</button>` : ''}
            <div class="field"><textarea id="stIn" placeholder="打开文件&#10;找上次版本&#10;只改第三节" style="min-height:120px">${esc(text)}</textarea></div>
            <button class="btn btn-solid" id="stSave">存下</button>
          `, b2 => {
            b2.querySelector('#stSave').onclick = () => {
              Store.setSteps(e.id, b2.querySelector('#stIn').value.split('\n'));
              closeSheets(); renderAll(); toast('拆好了 · 现在只显示第一步');
            };
            const ai = b2.querySelector('#stAI');
            if (ai) ai.onclick = async () => {
              const ta = b2.querySelector('#stIn');
              ai.disabled = true;
              ai.textContent = '在想…';
              try {
                const ctx = [e.note || '', e.ifThen ? '触发：' + e.ifThen : '', e.est ? '预估 ' + fmtMin(e.est) : ''].filter(Boolean).join('；');
                let steps;
                try {
                  steps = await AI.breakdown(e.title, ctx);
                } catch (err) {
                  /* 连不上模型不该是一个死路：给一个能立刻改的本地三步 */
                  steps = AI.localSteps(e.title);
                  ta.value = steps.join('\n');
                  ai.textContent = '再拆一次';
                  toast('没连上模型 · 先给你一个本地模板，随手改成你的');
                  ai.disabled = false;
                  return;
                }
                if (!steps.length) throw new Error('没拆出来');
                ta.value = steps.join('\n');
                ai.textContent = '再拆一次';
                toast('拆成 ' + steps.length + ' 步 · 觉得不对就改它');
              } catch (err) {
                ta.value = AI.localSteps(e.title).join('\n');
                ai.textContent = '再拆一次';
                toast('这台设备没连上模型 · 先给你三步，随手改');
              }
              ai.disabled = false;
            };
          }), 160);
          return;
        }
        const t = ev.target.closest('button');
        if (!t) {
          const r = ev.target.closest('[data-flag="rule"]');
          if (r && srcItem) { closeSheets(); setTimeout(() => openRule(srcItem.id, e), 150); }
          return;
        }
        if (t.dataset.move) {
          Store.placeEntry(e.id, e.date || D.today(), t.dataset.move);
          closeSheets(); toast('已移到' + Store.blockOf(t.dataset.move).name); return;
        }
        if (t.dataset.day !== undefined) {
          const d = D.addDays(D.today(), Number(t.dataset.day));
          Store.placeEntry(e.id, d, e.block || 'am');
          view.date = d;
          closeSheets(); renderAll(); toast('已安排到 ' + D.cnDate(d).m + '月' + D.cnDate(d).d + '日'); return;
        }
        if (t.dataset.unplace) {
          Store.unplaceEntry(e.id); closeSheets(); toast('已放回便签堆'); return;
        }
        if (t.dataset.est !== undefined) {
          const m = Number(t.dataset.est);
          Store.setEst(e.id, e.est === m ? 0 : m);
          closeSheets(); toast(m && e.est !== m ? '预估 ' + fmtMin(m) : '清掉了预估'); return;
        }
        if (t.dataset.actM !== undefined) {
          const m = Number(t.dataset.actM);
          Store.setActual(e.id, m);
          closeSheets(); toast(m ? '实际 ' + fmtMin(m) : '清空了实际'); return;
        }
        if (t.id === 'reFloat') {
          const r = Store.placeFloat(e.id, (e.float && e.float.days) || 3, e.block);
          closeSheets(); view.date = r.date; renderAll();
          toast('换到 ' + D.cnDate(r.date).m + '/' + D.cnDate(r.date).d + ' · ' + Store.blockOf(r.block).name);
          return;
        }
        const f = t.dataset.flag;
        if (f === 'almanac') { closeSheets(); setTimeout(() => openAlmanac(e.date || D.today(), e.block), 60); return; }
        if (f === 'still') { closeSheets(); setTimeout(() => { if (window.Focus) Focus.open(e.id); }, 220); return; }
        if (f === 'done') { Store.toggleDone(e.id); closeSheets(); return; }
        if (f === 'timer') {
          const cur = Store.timer();
          if (cur && cur.id === e.id) {
            const m = Store.stopTimer();
            closeSheets(); toast('停 · 记了 ' + fmtMin(m));
          } else {
            Store.startTimer(e.id);
            closeSheets(); toast('开始计时，做完点一下就停');
          }
          return;
        }
        if (f === 'primary') { Store.updateEntry(e.id, { primary: !e.primary }); closeSheets(); return; }
        if (f === 'edit') { closeSheets(); openEditor(e.id); return; }
        if (f === 'log') { closeSheets(); setTimeout(() => openLog(e.id), 150); return; }
        if (f === 'del') {
          if (!srcItem) { Store.snap('删掉一条'); Store.removeEntry(e.id); closeSheets(); undoToast('删掉'); renderAll(); return; }
          const n = Store.futureCount(srcItem.id, 30);
          closeSheets();
          setTimeout(() => panel('删到哪一步', `
            <button class="btn btn-line" data-k="one" style="margin-bottom:8px">只跳过这一次 · 其他日子照旧</button>
            <button class="btn btn-red" data-k="all">整条删掉「${esc(srcItem.title)}」· 未来 ${n} 件一起没</button>
            <div class="hint" style="margin-top:12px">只删单条会被规则重新长出来，所以这里给的是「跳过」。</div>
          `, b => {
            b.onclick = ev2 => {
              const t2 = ev2.target.closest('button'); if (!t2) return;
              if (t2.dataset.k === 'one') { Store.skipDate(srcItem.id, e.date || D.today()); toast('这一次跳过了'); }
              else { Store.snap('删掉整条规则'); Store.removeItem(srcItem.id); undoToast('整条删掉'); }
              closeSheets(); renderAll();
            };
          }), 160);
        }
      };
    });
  }

  /* 单条编辑 */
  function openEditor(id) {
    const e = Store.state.entries.find(x => x.id === id);
    if (!e) return;
    editingEntryId = id;
    $('#editorTitle').textContent = '改文字';
    $('#editorBody').innerHTML = `
      <div class="field">
        <div class="field-label">内容</div>
        <input type="text" id="edTitle" value="${esc(e.title)}" />
      </div>
      <div class="field">
        <div class="field-label">备注</div>
        <textarea id="edNote" placeholder="补充一句">${esc(e.note || '')}</textarea>
      </div>
      <button class="btn btn-solid" id="edSave">保存</button>
    `;
    openSheet('editorSheet');
    setTimeout(() => { const i = $('#edTitle'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 320);
    $('#edSave').onclick = () => {
      const t = $('#edTitle').value.trim();
      if (!t) { toast('不能是空的'); return; }
      Store.updateEntry(id, { title: t, note: $('#edNote').value.trim() });
      closeSheets();
    };
  }

  /* 便签快速安排 */
  function openPlace(id) {
    const e = Store.state.entries.find(x => x.id === id);
    if (!e) return;
    const blocks = Store.BLOCKS.map(b => `<button data-move="${b.id}">${b.name}</button>`).join('');
    const days = [0, 1, 2, 3].map(i => {
      const d = D.addDays(D.today(), i);
      const c = D.cnDate(d);
      return `<button data-day="${i}">${i === 0 ? '今天' : i === 1 ? '明天' : c.m + '/' + c.d}</button>`;
    }).join('');

    panel('放进哪一格', `
      <div class="field">
        <div class="field-label">哪天</div>
        <div class="seg" id="daySeg">${days}<button data-pick-date="1">选日期</button></div>
      </div>
      <div class="field">
        <div class="field-label">哪一块</div>
        <div class="seg">${blocks}</div>
      </div>
      <div class="hint">先点日期，再点时间块，一步完成。</div>
    `, body => {
      let day = 0;
      body.querySelector('#daySeg').addEventListener('click', ev => {
        const t = ev.target.closest('button');
        if (!t) return;
        if (t.dataset.pickDate) {
          const inp = document.createElement('input');
          inp.type = 'date'; inp.value = D.today();
          inp.style.cssText = 'position:fixed;opacity:0;pointer-events:none';
          document.body.appendChild(inp);
          inp.showPicker && inp.showPicker();
          inp.onchange = () => {
            if (inp.value) { Store.placeEntry(e.id, inp.value, 'am'); view.date = inp.value; closeSheets(); renderAll(); toast('已安排'); }
            inp.remove();
          };
          return;
        }
        [...body.querySelectorAll('#daySeg button')].forEach(b => b.classList.remove('on'));
        t.classList.add('on');
        day = Number(t.dataset.day) || 0;
      });
      body.querySelectorAll('[data-move]').forEach(b => {
        b.onclick = () => {
          const d = D.addDays(D.today(), day);
          Store.placeEntry(e.id, d, b.dataset.move);
          view.date = d;
          closeSheets(); renderAll();
          toast('已放进 ' + D.cnDate(d).m + '月' + D.cnDate(d).d + '日 ' + Store.blockOf(b.dataset.move).name);
        };
      });
    });
  }

  /* ═══════════ 节奏库 ═══════════ */
  function openRhythmList() {
    const items = Store.items().filter(i => i.mode !== 'once');
    const rows = items.map(it => {
      const nextKeys = Object.keys(it.rolls || {}).filter(k => /^\d{4}-\d{2}-\d{2}$/.test(k) && k >= D.today()).sort();
      const next = it.mode === 'rhythm' ? Rhythm.upcoming(it, D.today(), 1)[0] : nextKeys[0];
      const desc = it.mode === 'rhythm' ? Rhythm.describe(it) : '随机 · 每周 ' + ((it.random && it.random.perWeek) || 1) + ' 次';
      const n = Store.futureCount(it.id, 30);
      return `<div class="row" data-item="${it.id}">
        <div class="row-label">
          <b>${esc(it.title)}${it.paused ? ' <span class="tag-c">已停</span>' : ''}</b>
          <span>${desc} · ${it.paused ? '暂停中' : (next ? '下次 ' + D.cnDate(next).m + '/' + D.cnDate(next).d + ' · 还有 ' + n + ' 件' : '暂无排布')}</span>
        </div>
        <div class="row-act">›</div>
      </div>`;
    }).join('');

    $('#editorTitle').textContent = '节奏库';
    $('#editorBody').innerHTML = `
      ${items.length ? rows : '<div class="empty"><div class="big">还没有变奏的事</div>会重复的、规律不规则的事放这里</div>'}
      <div style="margin-top:18px">
        <button class="btn btn-solid" id="newRhythm">＋ 新建一条</button>
      </div>
      <div class="hint" style="margin-top:14px">
        变奏：填一串间隔如 1,3,2,4，它按这个节奏循环，不用管日历。<br/>
        随机：给一个候选时间池，每次由骰子或时辰择定。
      </div>
    `;
    openSheet('editorSheet');
    $('#newRhythm').onclick = () => openRhythmEditor(null);
    $('#editorBody').querySelectorAll('[data-item]').forEach(r => {
      r.onclick = () => openRhythmEditor(r.dataset.item);
    });
  }

  function openRhythmEditor(itemId, preset) {
    const it = itemId ? Store.state.items.find(x => x.id === itemId) : null;
    const pre = preset || {};
    const mode = it ? it.mode : (pre.mode || 'rhythm');
    const r = (it && it.rhythm) || { type: 'sequence', seq: [1, 3, 2, 4], interval: 2, cycleLen: 14, offsets: [0, 3, 7, 10], anchor: D.today(), block: pre.block || 'am' };
    const rnd = (it && it.random) || { pool: ['pm', 'eve'], perWeek: 3, method: 'almanac' };

    const blockChips = (sel, multi) => Store.BLOCKS.map(b =>
      `<button data-b="${b.id}" class="${(multi ? sel.includes(b.id) : sel === b.id) ? 'on' : ''}">${b.name}</button>`).join('');

    const isCycle = mode === 'rhythm' && it && it.rhythm && it.rhythm.type === 'cycle';
    const curMode0 = mode === 'random' ? 'random'
      : (it && it.rhythm && it.rhythm.type) ? it.rhythm.type
      : 'sequence';

    const html = `
      <div class="field">
        <div class="field-label">名称</div>
        <input type="text" id="rTitle" value="${it ? esc(it.title) : esc(pre.title || '')}" placeholder="比如：背单词" />
      </div>

      <div class="field">
        <div class="field-label">点一下就成型，剩下的自己调</div>
        <div class="seg" id="tplSeg">
          <button data-tpl="daily">每天</button>
          <button data-tpl="every3">隔三天</button>
          <button data-tpl="seq">变奏 1·3·2·4</button>
          <button data-tpl="workday">工作日</button>
          <button data-tpl="weekend">周末</button>
          <button data-tpl="rand3">每周三次</button>
        </div>
      </div>

      <div class="field">
        <div class="field-label">节奏</div>
        <div class="seg" id="modeSeg">
          <button data-mode="sequence" class="${curMode0 === 'sequence' ? 'on' : ''}">变奏序列</button>
          <button data-mode="interval" class="${curMode0 === 'interval' ? 'on' : ''}">固定间隔</button>
          <button data-mode="cycle" class="${curMode0 === 'cycle' ? 'on' : ''}">点日子</button>
          <button data-mode="random" class="${curMode0 === 'random' ? 'on' : ''}">随机</button>
        </div>
      </div>

      <div id="paneSeq" class="pane" ${curMode0 !== 'sequence' ? 'hidden' : ''}>
        <div class="field">
          <div class="field-label">间隔序列（隔几天一次）</div>
          <input class="seq-input" id="rSeq" value="${(r.seq || [1, 3, 2, 4]).join(',')}" placeholder="1,3,2,4" inputmode="numeric" />
          <div class="seq-preview" id="seqPv"></div>
          <div class="hint">1,3,2,4 = 隔1天→隔3天→隔2天→隔4天，然后从头再来。</div>
        </div>
      </div>

      <div id="paneInt" class="pane" ${curMode0 !== 'interval' ? 'hidden' : ''}>
        <div class="field">
          <div class="field-label">每几天一次</div>
          <input class="seq-input" id="rInt" value="${r.interval || 2}" inputmode="numeric" />
        </div>
      </div>

      <div id="paneCycle" class="pane" ${curMode0 !== 'cycle' ? 'hidden' : ''}>
        <div class="field">
          <div class="field-label">一周里哪几天</div>
          <div class="strip" id="cycStrip">
            ${['一', '二', '三', '四', '五', '六', '日'].map((w, i) =>
              `<button data-d="${i}" class="${isCycle && (it.rhythm.offsets || []).includes(i) ? 'on' : ''}">${w}</button>`).join('')}
          </div>
          <div class="hint">点几下就成：周一到周五是「工作日」，单双周某几天也随你点。</div>
        </div>
      </div>

      <div id="paneRnd" class="pane" ${curMode0 !== 'random' ? 'hidden' : ''}>
        <div class="field">
          <div class="field-label">候选时间池（可多选）</div>
          <div class="seg" id="poolSeg">${blockChips(rnd.pool, true)}</div>
        </div>
        <div class="field">
          <div class="field-label">每周落几次</div>
          <input class="seq-input" id="rPerWeek" value="${rnd.perWeek || 3}" inputmode="numeric" />
        </div>
        <div class="field">
          <div class="field-label">定档方式</div>
          <div class="seg" id="methodSeg">
            <button data-m="dice" class="${rnd.method === 'dice' ? 'on' : ''}">摇骰子</button>
            <button data-m="almanac" class="${rnd.method === 'almanac' ? 'on' : ''}">按时辰择吉</button>
          </div>
          <div class="hint">择时会比较候选格的黄黑道与建除，挑分最高的一格落进去。</div>
        </div>
      </div>

      <div class="field" id="blockField" ${curMode0 === 'random' ? 'hidden' : ''}>
        <div class="field-label">落在哪一块</div>
        <div class="seg" id="blockSeg">${blockChips(r.block || 'am', false)}</div>
      </div>

      <div class="field">
        <div class="field-label">未来 14 天长这样</div>
        <div class="seq-preview" id="rPv"></div>
      </div>

      <div style="display:flex;gap:8px;margin-top:6px">
        <button class="btn btn-solid" id="rSave" style="flex:1">${it ? '保存并重排' : '生成'}</button>
        ${it ? '<button class="btn btn-line" id="rDel" style="color:#B23A2F">删除</button>' : ''}
      </div>
    `;

    $('#editorTitle').textContent = it ? '编辑变奏' : '新建变奏';
    $('#editorBody').innerHTML = html;
    openSheet('editorSheet');

    let curMode = curMode0;
    let curBlock = r.block || 'am';
    let pool = [...(rnd.pool || ['pm', 'eve'])];
    let cycleOffsets = new Set(isCycle ? (it.rhythm.offsets || []) : []);

    const body = $('#editorBody');
    const anchorOf = () => (it && it.rhythm && it.rhythm.anchor) || D.today();

    function setMode(m) {
      curMode = m;
      [...body.querySelectorAll('#modeSeg button')].forEach(b => b.classList.toggle('on', b.dataset.mode === m));
      $('#paneSeq').hidden = m !== 'sequence';
      $('#paneInt').hidden = m !== 'interval';
      $('#paneCycle').hidden = m !== 'cycle';
      $('#paneRnd').hidden = m !== 'random';
      $('#blockField').hidden = m === 'random';
    }

    function syncStrip() {
      body.querySelectorAll('#cycStrip button').forEach(b => {
        b.classList.toggle('on', cycleOffsets.has(Number(b.dataset.d)));
      });
    }

    function pvSeq() {
      const seq = Rhythm.parseSeq($('#rSeq').value);
      const pv = $('#seqPv');
      if (!seq.length) { pv.innerHTML = '<i>填数字</i>'; return; }
      const norm = Rhythm.normalize({ type: 'sequence', seq, anchor: D.today() });
      const L = norm.L, offs = norm.offsets;
      let html = '';
      for (let i = 0; i < Math.min(L, 21); i++) html += `<i class="${offs.includes(i) ? 'red' : ''}">${i + 1}</i>`;
      html += `<i>${L}天一轮</i>`;
      pv.innerHTML = html;
    }

    /* 未来 14 天预演 —— 填参数时就能看到它长成什么样 */
    function renderPv() {
      const pv = $('#rPv');
      if (!pv) return;

      if (curMode === 'random') {
        const n = Math.max(1, Number($('#rPerWeek').value) || 1);
        const mEl = body.querySelector('#methodSeg .on');
        const m = mEl ? mEl.dataset.m : 'almanac';
        pv.innerHTML = `<i class="red">每周 ${n} 次 · ${m === 'dice' ? '摇骰子' : '按时辰择吉'}</i>` +
          `<i>候选 ${pool.map(id => Store.blockOf(id).name).join(' · ')}</i>`;
        return;
      }

      const anchor = anchorOf();
      let temp = null;
      if (curMode === 'interval') {
        temp = { rhythm: { type: 'interval', interval: Math.max(1, Number($('#rInt').value) || 1), anchor, block: curBlock } };
      } else if (curMode === 'sequence') {
        const seq = Rhythm.parseSeq($('#rSeq').value);
        if (seq.length) temp = { rhythm: { type: 'sequence', seq, anchor, block: curBlock } };
      } else if (curMode === 'cycle') {
        const offs = [...cycleOffsets].sort((a, b) => a - b);
        if (offs.length) temp = { rhythm: { type: 'cycle', cycleLen: 7, offsets: offs, anchor, block: curBlock } };
      }
      if (!temp) { pv.innerHTML = '<i>还没定节奏</i>'; return; }

      let html = '', n = 0;
      for (let i = 0; i < 14; i++) {
        const d = D.addDays(D.today(), i);
        const on = Rhythm.hits(temp, d);
        if (on) n++;
        html += `<i class="${on ? 'red' : ''}">${D.cnDate(d).d}</i>`;
      }
      html += `<i>共 ${n} 次</i>`;
      pv.innerHTML = html;
    }

    pvSeq();
    renderPv();

    /* 快捷模板 */
    body.querySelector('#tplSeg').onclick = ev => {
      const t = ev.target.closest('button'); if (!t) return;
      const k = t.dataset.tpl;
      if (k === 'daily') { setMode('interval'); $('#rInt').value = 1; }
      if (k === 'every3') { setMode('interval'); $('#rInt').value = 3; }
      if (k === 'seq') { setMode('sequence'); $('#rSeq').value = '1,3,2,4'; pvSeq(); }
      if (k === 'workday') { setMode('cycle'); cycleOffsets = new Set([0, 1, 2, 3, 4]); syncStrip(); }
      if (k === 'weekend') { setMode('cycle'); cycleOffsets = new Set([5, 6]); syncStrip(); }
      if (k === 'rand3') { setMode('random'); $('#rPerWeek').value = 3; }
      renderPv();
      const ti = $('#rTitle'); if (ti && !ti.value) ti.focus();
    };

    body.querySelector('#modeSeg').onclick = ev => {
      const t = ev.target.closest('button'); if (!t) return;
      setMode(t.dataset.mode);
      renderPv();
    };

    body.querySelector('#blockSeg').onclick = ev => {
      const t = ev.target.closest('button'); if (!t) return;
      curBlock = t.dataset.b;
      [...body.querySelectorAll('#blockSeg button')].forEach(b => b.classList.toggle('on', b === t));
      renderPv();
    };

    body.querySelector('#cycStrip').onclick = ev => {
      const t = ev.target.closest('button'); if (!t) return;
      const d = Number(t.dataset.d);
      if (cycleOffsets.has(d)) cycleOffsets.delete(d); else cycleOffsets.add(d);
      syncStrip();
      renderPv();
    };

    $('#rSeq').addEventListener('input', () => { pvSeq(); renderPv(); });
    $('#rInt').addEventListener('input', renderPv);
    $('#rPerWeek').addEventListener('input', renderPv);

    $('#poolSeg').onclick = ev => {
      const t = ev.target.closest('button'); if (!t) return;
      const id = t.dataset.b;
      if (pool.includes(id)) { if (pool.length === 1) return; pool = pool.filter(x => x !== id); t.classList.remove('on'); }
      else { pool.push(id); t.classList.add('on'); }
      renderPv();
    };

    $('#methodSeg').onclick = ev => {
      const t = ev.target.closest('button'); if (!t) return;
      [...body.querySelectorAll('#methodSeg button')].forEach(b => b.classList.toggle('on', b === t));
      renderPv();
    };

    $('#rSave').onclick = () => {
      const title = $('#rTitle').value.trim();
      if (!title) { toast('先给个名字'); const ti = $('#rTitle'); ti && ti.focus(); return; }

      const data = { title, archived: false };
      const anchor = anchorOf();

      if (curMode === 'random') {
        const mEl = body.querySelector('#methodSeg .on');
        data.mode = 'random';
        data.random = { pool: [...pool], perWeek: Math.max(1, Number($('#rPerWeek').value) || 1), method: mEl ? mEl.dataset.m : 'almanac' };
        data.block = pool[0];
        data.rhythm = null;
        data.rolls = {};
      } else if (curMode === 'interval') {
        data.mode = 'rhythm';
        data.rhythm = { type: 'interval', interval: Math.max(1, Number($('#rInt').value) || 1), anchor, block: curBlock };
        data.block = curBlock;
      } else if (curMode === 'cycle') {
        const offs = [...cycleOffsets].sort((a, b) => a - b);
        if (!offs.length) { toast('先点几天'); return; }
        data.mode = 'rhythm';
        data.rhythm = { type: 'cycle', cycleLen: 7, offsets: offs, anchor, block: curBlock };
        data.block = curBlock;
      } else {
        const seq = Rhythm.parseSeq($('#rSeq').value);
        if (!seq.length) { toast('间隔序列不能空'); return; }
        data.mode = 'rhythm';
        data.rhythm = { type: 'sequence', seq, anchor, block: curBlock };
        data.block = curBlock;
      }

      /* 规则本身没变就别重排（免得把你手动挪过的格子冲掉） */
      const coreOf = rr => rr ? [rr.type, (rr.seq || []).join(','), rr.interval || '', rr.cycleLen || '', (rr.offsets || []).join(',')].join('|') : '';
      const sameRule = it && (
        (curMode === 'random' && it.mode === 'random' && JSON.stringify(it.random) === JSON.stringify(data.random)) ||
        (curMode !== 'random' && it.mode === 'rhythm' && coreOf(it.rhythm) === coreOf(data.rhythm))
      );
      if (sameRule && it.title === title && it.block === data.block) {
        closeSheets(); toast('没改动'); return;
      }
      /* 只有标题/块变了、节奏没变：保留原来的锚点，日期不乱跳 */
      if (sameRule && it.rhythm) data.rhythm.anchor = it.rhythm.anchor;

      let item = it;
      if (it) {
        Store.updateItem(it.id, data);
        Store.state.entries.filter(e => e.itemId === it.id && !e.done).forEach(e => { e.title = title; });
        /* 未来的旧实例清掉，按新规则重排 */
        const today = D.today();
        Store.state.entries = Store.state.entries.filter(
          e => !(e.itemId === it.id && e.date && e.date >= today && !e.done)
        );
        Store.commit();
      } else {
        /* 从「这条」进来的：名字、块、预估都带过来，不用重打一遍 */
        if (pre.est) data.est = pre.est;
        item = Store.addItem(data);
      }

      Store.ensureDays(D.today(), 15);

      /* 原来那条一次性的，如果今天这一格已经由规则长出来了，就收掉，免得出现两条一样的 */
      if (!it && pre.fromEntry) {
        const origin = Store.state.entries.find(x => x.id === pre.fromEntry);
        if (origin) {
          const covered = Store.state.entries.some(x => x.itemId === item.id && x.date === (origin.date || D.today()));
          if (covered) Store.removeEntry(pre.fromEntry);
        }
      }
      const n = countIn(item.id, 15);

      closeSheets();
      toast(it ? `已重排 · 未来 15 天 ${n} 次` : `已生成 · 未来 15 天 ${n} 次`);
      renderAll();
    };

    if (it) {
      $('#rDel').onclick = () => {
        Store.removeItem(it.id);
        closeSheets();
        toast('已从节奏库移除');
        renderAll();
      };
    }
  }

  /* ═══════════ 一条规则：改名 / 换块 / 跳过一次 / 暂停 / 整条删 ═══════════ */
  /* 链条上漏了几天：补一次，不算失败，也不用从头再来 */
  function gapRow(it) {
    const gaps = Store.chainGaps(it.id, 7);
    if (!gaps.length) return '';
    const d = D.cnDate(gaps[0]);
    return `<button class="btn btn-line" id="ruGap" style="margin-top:8px">过去 7 天漏了 ${gaps.length} 次 · 把 ${d.m}/${d.d} 那次补到今天</button>
      <div class="hint">漏了不用从头算，也不用内疚。补一次，链条接上就行。</div>`;
  }

  function openRule(itemId, entry) {    const it = Store.state.items.find(x => x.id === itemId);
    if (!it) return;
    const isRandom = it.mode === 'random';
    const n = Store.futureCount(it.id, 30);
    const desc = isRandom
      ? '随机 · 每周 ' + ((it.random && it.random.perWeek) || 1) + ' 次'
      : Rhythm.describe(it);
    const blocks = Store.BLOCKS.map(b =>
      `<button data-b="${b.id}" class="${it.block === b.id ? 'on' : ''}">${b.name}</button>`).join('');
    const en = entry ? D.cnDate(entry.date || D.today()) : null;

    const html = `
      <div class="field">
        <div class="field-label">名称（改完，未来的标题一起改）</div>
        <input type="text" id="ruTitle" value="${esc(it.title)}" />
      </div>
      <div class="field">
        <div class="field-label">落在哪一块（点一下，未来的位置一起换）</div>
        <div class="seg" id="ruBlocks">${blocks}</div>
      </div>
      <div class="row" id="ruRhythm" style="cursor:pointer">
        <div class="row-label">
          <b>${esc(desc)}</b>
          <span>未来 30 天还有 ${n} 件 · 点这里改节奏（会按新规则重排）</span>
        </div>
        <div class="row-act">›</div>
      </div>
      ${en ? `<button class="btn btn-line" id="ruSkip" style="margin-top:12px">${en.m}/${en.d} 这一天不要了，别的日子照旧</button>` : ''}
      ${gapRow(it)}
      <div style="display:flex;gap:8px;margin-top:8px">
        <button class="btn btn-line" id="ruPause" style="flex:1">${it.paused ? '启用这条' : '暂停这条'}</button>
        <button class="btn btn-red" id="ruDel" style="flex:1">删掉整条</button>
      </div>
      <div class="hint" style="margin-top:12px">
        ${it.paused ? '这条现在是停着的，表里不会长出新的一格。' : '暂停 = 先不长新的，历史记录都留着；删掉整条 = 规则和未来没做的全没。'}
      </div>
    `;

    panel('这条规则', html, body => {
      const ti = body.querySelector('#ruTitle');
      const commitTitle = () => {
        const v = ti.value.trim();
        if (!v || v === it.title) return;
        Store.applyRule(it.id, { title: v });
        renderAll();
      };
      ti.addEventListener('change', commitTitle);
      ti.addEventListener('blur', commitTitle);

      body.querySelector('#ruBlocks').onclick = ev => {
        const t = ev.target.closest('button'); if (!t) return;
        [...body.querySelectorAll('#ruBlocks button')].forEach(b => b.classList.toggle('on', b === t));
        Store.applyRule(it.id, { block: t.dataset.b });
        renderAll();
        toast('未来 ' + Store.futureCount(it.id, 30) + ' 件一起移到了' + Store.blockOf(t.dataset.b).name);
      };

      body.querySelector('#ruRhythm').onclick = () => {
        commitTitle();
        closeSheets();
        setTimeout(() => openRhythmEditor(it.id), 160);
      };

      const sk = body.querySelector('#ruSkip');
      if (sk) sk.onclick = () => {
        commitTitle();
        Store.skipDate(it.id, entry.date || D.today());
        closeSheets(); renderAll(); toast('这一天去掉了');
      };

      const gapBtn = body.querySelector('#ruGap');
      if (gapBtn) {
        gapBtn.onclick = () => {
          const gaps = Store.chainGaps(it.id, 7);
          if (!gaps.length) { closeSheets(); return; }
          const e = Store.addNote(it.title);
          Store.placeEntry(e.id, D.today(), it.block || 'am');
          if (it.est) Store.setEst(e.id, it.est);
          closeSheets(); renderAll();
          toast('补到今天 · ' + (it.block ? Store.blockOf(it.block).name : '上午'));
        };
      }

      body.querySelector('#ruPause').onclick = () => {
        commitTitle();
        if (it.paused) { Store.resumeItem(it.id); toast('已启用，未来 15 天重新排好了'); }
        else { Store.pauseItem(it.id); toast('已暂停，不再长新的'); }
        closeSheets(); renderAll();
      };

      const del = body.querySelector('#ruDel');
      del.onclick = () => {
        if (!del.dataset.armed) {
          del.dataset.armed = '1';
          del.textContent = '再点一下：整条 + 未来 ' + n + ' 件全没';
          return;
        }
        Store.removeItem(it.id);
        closeSheets(); renderAll(); toast('整条已删');
      };
    });
  }

  /* ═══════════ 用时 / 记录 / 择日 / 统计 ═══════════ */
  function fmtMin(m) {
    if (!m) return '—';
    if (m % 60 === 0) return (m / 60) + ' 时';
    if (m < 60) return m + ' 分';
    return (Math.round(m / 6) / 10) + ' 时';
  }

  let qTimer = null;
  function hideQBar() {
    const b = $('#qbar');
    if (b) { b.hidden = true; b.innerHTML = ''; }
    clearTimeout(qTimer);
  }

  /* 勾完之后问一句用了多久，问完就走，不挡事 */
  function askActual(entry) {
    const e = typeof entry === 'string' ? Store.state.entries.find(x => x.id === entry) : entry;
    if (!e) return;
    const bar = $('#qbar');
    if (!bar) return;
    const chips = [30, 60, 90, 120].map(m => `<button data-m="${m}">${fmtMin(m)}</button>`).join('');
    const pre = e.est ? `<button class="solid" data-m="${e.est}">就 ${fmtMin(e.est)}</button>` : '';
    const nb = nowBlock();
    const next = Store.modOn('now')
      ? Store.blockEntries(D.today(), nb.id).filter(x => !x.done && x.id !== e.id)[0]
      : null;
    const nextLine = next
      ? `<div class="qbar-n">下一件 · ${esc(next.title)}${Store.modOn('timer') ? ` <button data-go="${next.id}">开始</button>` : ''}</div>`
      : '';
    bar.innerHTML = `<div class="qbar-in">
      <div class="qbar-t">「${esc(e.title)}」做完了 · 用了多久</div>
      <div class="qbar-r">${chips}${pre}<button data-log="1">记一笔</button><button data-x="1">不了</button></div>
      ${nextLine}
    </div>`;
    bar.hidden = false;
    clearTimeout(qTimer);
    qTimer = setTimeout(hideQBar, 15000);
    bar.onclick = ev => {
      const t = ev.target.closest('button'); if (!t) return;
      if (t.dataset.x) { hideQBar(); return; }
      if (t.dataset.go) {
        Store.startTimer(t.dataset.go);
        hideQBar(); renderAll();
        toast('计时开始了 · 只做这一件');
        return;
      }
      if (t.dataset.log) { hideQBar(); openLog(e.id); return; }
      const m = Number(t.dataset.m);
      if (m > 0) { Store.setActual(e.id, m); toast('记下 ' + fmtMin(m)); }
      hideQBar();
    };
  }

  const LOG_TAGS = ['顺利', '卡住了', '走神', '太累', '临时有事', '有新想法'];

  function openLog(id) {
    const e = Store.state.entries.find(x => x.id === id);
    if (!e) return;
    const cur = (e.log && e.log.tags) || [];
    panel('记一笔 · ' + e.title, `
      <div class="field">
        <div class="field-label">现在想得起来的</div>
        <textarea id="lgText" placeholder="做到哪一步、哪儿卡住、下次怎么改">${esc((e.log && e.log.text) || '')}</textarea>
      </div>
      <div class="field">
        <div class="field-label">顺手点两个</div>
        <div class="seg" id="lgTags">${LOG_TAGS.map(t => `<button data-t="${t}" class="${cur.indexOf(t) >= 0 ? 'on' : ''}">${t}</button>`).join('')}</div>
      </div>
      <button class="btn btn-solid" id="lgSave">存下</button>
    `, b => {
      const picked = new Set(cur);
      b.querySelector('#lgTags').onclick = ev => {
        const t = ev.target.closest('button'); if (!t) return;
        const k = t.dataset.t;
        if (picked.has(k)) { picked.delete(k); t.classList.remove('on'); }
        else { picked.add(k); t.classList.add('on'); }
      };
      b.querySelector('#lgSave').onclick = () => {
        const text = b.querySelector('#lgText').value.trim();
        Store.addLog(id, { text, tags: [...picked] });
        closeSheets(); renderAll(); toast('记下了');
      };
    });
  }

  /* 挑日子：只给紧急程度，剩下的交给它 */
  function openUrgency(id) {
    const e = Store.state.entries.find(x => x.id === id);
    if (!e) return;
    const opts = [[3, '三天内'], [5, '五天内'], [7, '一周内'], [15, '半个月内']];
    panel('挑个日子', `
      <div class="hint" style="margin-bottom:14px">「${esc(e.title)}」有多急？点了就替你挑这几天里最空的一天。</div>
      <div class="seg" id="urgSeg">${opts.map(o => `<button data-d="${o[0]}">${o[1]}</button>`).join('')}</div>
      <div class="hint">挑中的那天会标「择日」，一眼看得出是系统插的，随时能拖走。</div>
    `, b => {
      b.querySelector('#urgSeg').onclick = ev => {
        const t = ev.target.closest('button'); if (!t) return;
        const r = Store.placeFloat(e.id, Number(t.dataset.d), e.block || null);
        closeSheets();
        view.date = r.date;
        renderAll();
        toast('放到 ' + D.cnDate(r.date).m + '/' + D.cnDate(r.date).d + ' · ' + Store.blockOf(r.block).name + '，那天最空');
      };
    });
  }

  /* 一块塞满了怎么办 */
  function openBlockLoad(date, blockId) {
    const b = Store.blockOf(blockId);
    if (!b) return;
    const load = Store.blockLoadCal(date, blockId);
    const span = (Number(b.to.slice(0, 2)) - Number(b.from.slice(0, 2))) * 60;
    const list = Store.blockEntries(date, blockId).filter(e => !e.done);
    const kn = load.k && load.k !== 1 ? `（按你平时多用 ${load.k} 倍折算，原始预估 ${fmtMin(load.mins)}）` : '';
    panel(b.name + '这块塞满了', `
      <div class="hint" style="margin-bottom:14px">${b.from}–${b.to} 一共 ${fmtMin(span)}，照你的实际速度要花 ${fmtMin(load.cal)}、${load.n} 件${kn}。人一次扛不了这么多，挑一个走法：</div>
      <button class="btn btn-line" id="bl3" style="margin-bottom:8px">这块只留前 3 件，其余摊到后三天</button>
      <button class="btn btn-line" id="blHeavy" style="margin-bottom:8px">把这里最重的一件挪到明天最空的一格</button>
      <button class="btn btn-line" id="blMine">我自己看，先不动</button>
    `, body => {
      body.querySelector('#blMine').onclick = closeSheets;
      body.querySelector('#bl3').onclick = () => {
        const n = Store.keepTop(date, blockId, 3, 3);
        closeSheets(); renderAll();
        toast(n ? `挪走 ${n} 件到后三天` : '本来就不多');
      };
      body.querySelector('#blHeavy').onclick = () => {
        const heavy = list.slice().sort((x, y) => (y.est || 30) - (x.est || 30))[0];
        if (!heavy) { closeSheets(); return; }
        const r = Store.placeFloat(heavy.id, 2, heavy.block);
        closeSheets(); renderAll();
        toast('挪到 ' + D.cnDate(r.date).m + '/' + D.cnDate(r.date).d + ' · ' + Store.blockOf(r.block).name);
      };
    });
  }

  /* ── 能力开关：功能先体验，用顺了再收 ── */
  function modsLine() {
    const m = Store.mods();
    const on = Store.MODULES.filter(x => m[x.id]).length;
    const p = Store.presetOf();
    const name = p ? (Store.PRESETS.find(x => x.id === p) || {}).name : '';
    return `${on} / ${Store.MODULES.length} 项开着${name ? ' · 当前是「' + name + '」' : ''}`;
  }

  function openMods() {
    const m = Store.mods();
    const cur = Store.presetOf();
    const presets = Store.PRESETS.map(p =>
      `<button data-preset="${p.id}" class="${cur === p.id ? 'on' : ''}">${p.name}</button>`).join('');
    const rows = Store.MODULES.map(x => `
      <div class="mod" data-mod="${x.id}">
        <div class="mod-b">
          <div class="mod-n">${x.name}<span class="mod-t">${x.tier}</span></div>
          <div class="mod-l">${x.line}</div>
        </div>
        <div class="switch ${m[x.id] ? 'on' : ''}"></div>
      </div>`).join('');
    panel('能力', `
      <div class="hint" style="margin:0 0 12px">功能先体验，用顺了就留着，用不上就关掉。关掉的东西不会消失，只是不出现。</div>
      <div class="seg" id="modPreset" style="margin-bottom:16px">${presets}</div>
      ${rows}
      <div class="hint">带依赖的会自动带上：开计时会一并打开预估，关预估计时也会跟着关掉。</div>
    `, body => {
      body.onclick = ev => {
        const p = ev.target.closest('[data-preset]');
        if (p) {
          Store.applyPreset(p.dataset.preset);
          if (window.Notify && Notify.sync) Notify.sync();
          openMods(); renderAll();
          toast('切到「' + (Store.PRESETS.find(x => x.id === p.dataset.preset) || {}).name + '」');
          return;
        }
        const row = ev.target.closest('[data-mod]');
        if (row) {
          const id = row.dataset.mod;
          const on = !Store.mods()[id];
          Store.setMod(id, on);
          /* 提醒与提示音的开关要当场生效，不能等下次打开 App */
          if (window.Notify && Notify.sync) Notify.sync();
          if (!on && window.Sound && Sound.ok) {
            try { Sound.breath(false); Sound.setScene(''); } catch (e) {}
          }
          const def = Store.MODULES.find(x => x.id === id);
          openMods(); renderAll();
          toast(def.name + (on ? ' 开了' : ' 关了'));
        }
      };
    });
  }

  /* ── 每周小报：三行话，不让人做作业 ── */
  function openWeekly() {
    const ws = Store.weekStart(D.today());
    const lw = D.addDays(ws, -7), lwEnd = D.addDays(ws, -1);
    const now = Store.stats(ws, D.today());
    const prev = Store.stats(lw, lwEnd);
    const rate = now.total ? Math.round(now.done / now.total * 100) : 0;
    const busiest = now.days.slice().sort((a, b) => b.total - a.total)[0];
    const moods = Object.keys(Store.state.meta && Store.state.meta.moods || {}).filter(d => d >= ws && d <= D.today()).map(d => Store.moodOf(d));
    const badDays = moods.filter(v => v === 3).length;
    const r = Store.estRatio();

    const l1 = now.total
      ? `这周排了 ${now.total} 件，做完 ${now.done} 件（${rate}%）${prev.total ? '，上周是 ' + Math.round(prev.done / (prev.total || 1) * 100) + '%' : ''}。最挤的是 ${D.cnDate(busiest.date).m}/${D.cnDate(busiest.date).d}，${busiest.total} 件。`
      : '这周还没排事。要么真闲，要么还没记。';
    const l2 = now.actual
      ? `实际干了 ${(now.actual / 60).toFixed(1)} 小时` + (r ? `，预估${r > 1.05 ? '偏短' : r < 0.95 ? '偏长' : '挺准'}（实际约 ${r} 倍）` : '') + '。'
      : '这周的用时还没记，估准不准暂时看不出来。';
    const l3 = moods.length
      ? `状态：好 ${moods.filter(v => v === 1).length} 天 · 一般 ${moods.filter(v => v === 2).length} 天 · 差 ${badDays} 天${now.logCount ? '，顺手记了 ' + now.logCount + ' 笔' : ''}。`
      : (now.logCount ? `记了 ${now.logCount} 笔。` : '这周没打卡，也没记两笔。');
    const ag = Store.activation(14);
    const gaps = Store.items().reduce((a, it) => a + (it.mode === 'once' ? 0 : Store.chainGaps(it.id, 7).length), 0);
    const l4 = [
      ag ? `打开到动手，中位 ${ag.mins} 分钟（${ag.n} 天有数）` : '',
      gaps ? `变奏链条上漏了 ${gaps} 次` : ''
    ].filter(Boolean).join(' · ');
    let tip = '';
    if (rate && rate < 50) tip = '建议：下周少排三成，先把完成率拉回来。';
    else if (r && r > 1.25) tip = '建议：预估乘 ' + r + ' 再排，别按理想时间算。';
    else if (badDays >= 2) tip = '建议：状态差的那几天留一格空着，别排满。';
    else if (rate >= 80) tip = '完成率挺高，可以加一点难度。';

    const text = [l1, l2, l3, l4, tip].filter(Boolean).join('\n');
    panel('这周小报', `
      <div class="weekly">
        <div class="wk-d">${D.cnDate(ws).m}月${D.cnDate(ws).d}日 – 今天</div>
        <p>${l1}</p><p>${l2}</p><p>${l3}</p>
        ${l4 ? `<p class="wk-mild">${l4}</p>` : ''}
        ${tip ? `<p class="wk-tip">${tip}</p>` : ''}
      </div>
      ${Store.modOn('ai') ? `<div class="weekly-say" id="wkSay"><button class="btn btn-line" id="wkAI">让它替我说一句实话</button></div>` : ''}
      <div class="seg" style="margin-top:16px">
        <button data-wk="copy">复制这三行</button>
        <button data-wk="stats">看细的</button>
      </div>
    `, body => {
      body.onclick = ev => {
        const t = ev.target.closest('[data-wk]');
        if (!t) return;
        if (t.dataset.wk === 'copy') {
          const done = () => toast('复制好了');
          if (navigator.clipboard) navigator.clipboard.writeText(text).then(done, fallbackCopy.bind(null, text, done));
          else fallbackCopy(text, done);
        }
        if (t.dataset.wk === 'stats') { closeSheets(); setTimeout(openStats, 150); }
      };
      const ai = body.querySelector('#wkAI');
      if (ai) ai.onclick = async () => {
        const box = body.querySelector('#wkSay');
        ai.disabled = true; ai.textContent = '在想…';
        try {
          const facts = [
            `排了 ${now.total} 件，做完 ${now.done} 件（完成率 ${rate}%）`,
            prev.total ? `上周完成率 ${Math.round(prev.done / (prev.total || 1) * 100)}%` : '上周没数据',
            now.actual ? `实际 ${(now.actual / 60).toFixed(1)} 小时` : '没记用时',
            r ? `实际约是预估的 ${r} 倍` : '',
            moods.length ? `状态：好 ${moods.filter(v => v === 1).length} 天、一般 ${moods.filter(v => v === 2).length} 天、差 ${badDays} 天` : '没打卡',
            ag ? `打开到第一件，中位 ${ag.mins} 分钟` : '',
            gaps ? `变奏链条漏了 ${gaps} 次` : '',
            busiest && busiest.total ? `最挤的一天 ${D.cnDate(busiest.date).m}/${D.cnDate(busiest.date).d} 有 ${busiest.total} 件` : '',
            now.logCount ? `写了 ${now.logCount} 笔记` : ''
          ].filter(Boolean).join('；');
          const line = await AI.review(facts, { done: now.done, total: now.total, mins: now.actual || 0, busiestBlock: busiest && busiest.block ? Store.blockOf(busiest.block).name : '' });
          const localTag = AI.lastLocal ? '<i class="wk-local">本地拼的 · 没连上模型</i>' : '';
          box.innerHTML = '<p class="wk-ai">' + esc(line) + '</p>' + localTag + '<button class="btn btn-line" data-wk="saycopy">把这句也复制走</button>';
          body.onclick = ev2 => {
            const t2 = ev2.target.closest('[data-wk]');
            if (!t2) return;
            if (t2.dataset.wk === 'saycopy') {
              const done = () => toast('复制好了');
              const all = text + '\n' + line;
              if (navigator.clipboard) navigator.clipboard.writeText(all).then(done, fallbackCopy.bind(null, all, done));
              else fallbackCopy(all, done);
            }
            if (t2.dataset.wk === 'copy') {
              const done = () => toast('复制好了');
              if (navigator.clipboard) navigator.clipboard.writeText(text).then(done, fallbackCopy.bind(null, text, done));
              else fallbackCopy(text, done);
            }
            if (t2.dataset.wk === 'stats') { closeSheets(); setTimeout(openStats, 150); }
          };
        } catch (err) {
          ai.disabled = false;
          ai.textContent = '再说一句';
          toast('这次没说成，再点一下试试');
        }
      };
    });
  }

  /* ── 把 SVG 画成一张能发出去的图 ──
     全程在本地画布上，不发一个字节。 */
  function svgToImage(svg, w, h) {
    return new Promise((res, rej) => {
      try {
        let s = String(svg || '');
        if (!s) { rej(new Error('空的')); return; }
        if (s.indexOf('xmlns') === -1) s = s.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
        const img = new Image();
        img.onload = () => res(img);
        img.onerror = () => rej(new Error('画不出来'));
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s);
      } catch (e) { rej(e); }
    });
  }

  /* 纸上的一张卡：底 + 图 + 日期 + 一句话 */
  async function cardPNG(opt) {
    const dark = document.documentElement.dataset.theme === 'dark';
    const W = opt.w || 720, H = opt.h || 900;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    g.fillStyle = dark ? '#151413' : '#FAF8F3';
    g.fillRect(0, 0, W, H);

    const ink = dark ? '#EDE7DC' : '#1C1B19';
    const ink3 = dark ? '#7C766D' : '#A8A49C';

    /* 极细的内框：像纸边 */
    g.strokeStyle = dark ? 'rgba(237,231,220,.10)' : 'rgba(28,27,25,.10)';
    g.lineWidth = 1;
    g.strokeRect(28.5, 28.5, W - 57, H - 57);

    if (opt.svg) {
      try {
        const img = await svgToImage(opt.svg, opt.svgW || 240, opt.svgH || 240);
        const dw = opt.drawW || 240, dh = opt.drawH || 240;
        g.drawImage(img, (W - dw) / 2, opt.drawY || 150, dw, dh);
      } catch (e) {}
    }

    g.textAlign = 'center';
    g.fillStyle = ink;
    g.font = '500 40px "Songti SC","Noto Serif SC",Georgia,serif';
    g.fillText(opt.title || '', W / 2, opt.titleY || (H - 250));
    if (opt.sub) {
      g.fillStyle = ink3;
      g.font = '22px -apple-system,"PingFang SC","Noto Sans SC",sans-serif';
      g.fillText(opt.sub, W / 2, (opt.titleY || (H - 250)) + 46);
    }
    if (opt.foot) {
      g.fillStyle = ink3;
      g.font = '18px -apple-system,"PingFang SC","Noto Sans SC",sans-serif';
      g.fillText(opt.foot, W / 2, H - 66);
    }
    return c.toDataURL('image/png');
  }

  /* 存图：手机能分享就分享，不能就下载 */
  function savePng(dataUrl, name) {
    try {
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      toast('图存下了 · 在下载里');
    } catch (e) { toast('这台设备不让存图'); }
  }

  async function sharePng(dataUrl, name) {
    try {
      const blob = await (await fetch(dataUrl)).blob();
      const file = new File([blob], name, { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: '变奏' });
        return;
      }
    } catch (e) {}
    savePng(dataUrl, name);
  }

  /* ── 环境声：合成的，不占流量，断网也能响 ── */
  function openAmbience() {
    const ok = !!(window.Sound && Sound.ok);
    const scenes = (window.Sound && Sound.scenes) || [];
    const cur = Store.setting('focusScene') === undefined ? 'rain' : Store.setting('focusScene');
    const vol = Store.setting('ambVol') == null ? 0.7 : Store.setting('ambVol');
    panel('环境声', `
      <div class="hint" style="margin:0 0 14px">
        全部是现场合成的：没有音频文件，不联网，一首歌都不下载。开一次要走一点电。
      </div>
      ${ok ? '' : `<button class="btn btn-line" id="ambInit" style="margin-bottom:12px">这台设备还没解锁声音 · 点这里解锁</button>`}
      <div class="amb-grid">
        ${scenes.map(s => `<button data-amb="${esc(s.id)}" class="${cur === s.id ? 'on' : ''}">
          <b>${esc(s.name)}</b><i>${esc(s.desc || '')}</i></button>`).join('')}
        ${`<button data-amb="" class="${cur === '' ? 'on' : ''}"><b>关掉</b><i>什么都不放</i></button>`}
      </div>
      <div class="field" style="margin-top:16px">
        <div class="field-label">音量 <span id="ambVolVal">${Math.round(vol * 100)}%</span></div>
        <input type="range" id="ambVol" min="0" max="100" value="${Math.round(vol * 100)}" class="range" />
      </div>
      <div class="hint">专注（入静）时默认放这个。没有声音也不影响任何功能。</div>
    `, body => {
      body.onclick = ev => {
        const b = ev.target.closest('[data-amb]');
        if (b) {
          const id = b.dataset.amb;
          Store.set('focusScene', id);
          try {
            if (window.Sound) {
              Sound.init();
              if (id) Sound.setScene(id); else Sound.setScene('');
            }
          } catch (e) {}
          body.querySelectorAll('[data-amb]').forEach(x => x.classList.toggle('on', x === b));
          toast(id ? '放起来了 · ' + ((scenes.find(s => s.id === id) || {}).name || '') : '声音停了');
        }
        if (ev.target.id === 'ambInit') {
          try { if (window.Sound) { Sound.init(); toast(Sound.ok ? '解锁了' : '这台设备不放声音'); } } catch (e) {}
          openAmbience();
        }
      };
      const rg = body.querySelector('#ambVol');
      if (rg) rg.oninput = () => {
        const v = Number(rg.value) / 100;
        Store.set('ambVol', v);
        body.querySelector('#ambVolVal').textContent = rg.value + '%';
        try { if (window.Sound && Sound.setVolume) Sound.setVolume(v); } catch (e) {}
      };
    });
  }

  /* ── 收摊：晚上把没做完的一条一条安置好 ──
     不做完不等于失败。给它一个明确的去处，第二天才不背债。 */
  function openShutdown() {
    const t = D.today();
    const undone = Store.entriesOn(t).filter(e => !e.done);
    const doneN = Store.entriesOn(t).filter(e => e.done).length;
    if (!undone.length) {
      toast('今天清完了 · ' + doneN + ' 件');
      if (Store.modOn('seal')) setTimeout(() => openSeal(t), 320);
      return;
    }
    const tomorrow = D.addDays(t, 1);
    let i = 0, moved = 0, dropped = 0, kept = 0;
    const droppedList = [];

    function render() {
      if (i >= undone.length) return summary();
      const e = undone[i];
      const left = undone.length - i;
      panel('收摊', `
        <div class="sd-count">${i + 1} / ${undone.length}${i ? ' · 还剩 ' + left + ' 件' : ''}</div>
        <div class="sd-title">${esc(e.title)}</div>
        <div class="sd-meta">${Store.blockOf(e.block).name}${e.est && Store.modOn('time') ? ' · 估 ' + fmtMin(e.est) : ''}${e.postponed ? ' · 拖了 ' + e.postponed + ' 次' : ''}</div>
        <div class="hint" style="margin:12px 0 16px;line-height:1.8">
          没做完不算失败。给它一个去处，就不用再想它。
        </div>
        <div class="sd-acts">
          <button class="sd-btn sd-solid" data-sd="tomorrow">挪到明天</button>
          <button class="sd-btn" data-sd="keep">先留着</button>
          <button class="sd-btn" data-sd="drop">放掉这次</button>
        </div>
        <div class="sd-all"><button data-sd="all">剩下的全挪到明天</button></div>
      `, body => {
        body.onclick = ev => {
          const b = ev.target.closest('[data-sd]');
          if (!b) return;
          const k = b.dataset.sd;
          if (k === 'tomorrow') {
            Store.snap('挪到明天');
            Store.placeEntry(e.id, tomorrow, e.block);
            Store.updateEntry(e.id, { postponed: (e.postponed || 0) + 1 });
            moved++; i++; render();
            return;
          }
          if (k === 'drop') {
            Store.snap('放掉一次');
            Store.updateEntry(e.id, { done: true, doneAt: null, dropped: true });
            droppedList.push(e.title);
            dropped++; i++; render();
            return;
          }
          if (k === 'keep') { kept++; i++; render(); return; }
          if (k === 'all') {
            Store.snap('剩下的挪到明天');
            undone.slice(i).forEach(x => {
              Store.placeEntry(x.id, tomorrow, x.block);
              Store.updateEntry(x.id, { postponed: (x.postponed || 0) + 1 });
            });
            moved += undone.length - i;
            i = undone.length;
            render();
          }
        };
      });
    }

    function summary() {
      const parts = [];
      if (doneN) parts.push('做完 ' + doneN + ' 件');
      if (moved) parts.push('挪走 ' + moved + ' 件');
      if (dropped) parts.push('放掉 ' + dropped + ' 件');
      if (kept) parts.push('留下 ' + kept + ' 件带着睡');
      const line = parts.join('，') + '。';
      const st = Store.dayStats(t);
      const fill = st.total ? st.done / st.total : 0;
      panel('收好了', `
        ${Store.modOn('seal') && window.Ink ? `<div class="seal-big">${Ink.seal(t, fill, { size: 116, theme: document.documentElement.dataset.theme })}</div>` : ''}
        <div class="sd-sum">${esc(line)}</div>
        ${kept ? '<div class="hint" style="text-align:center">留下的那些，明天它们还在。不用现在决定。</div>' : ''}
        <div class="seg" style="margin-top:20px">
          <button data-sd="ok">收好了</button>
          ${Store.modOn('dayline') ? '<button data-sd="line">看今天这条线</button>' : ''}
        </div>
      `, body => {
        body.onclick = ev => {
          const b = ev.target.closest('[data-sd]');
          if (!b) return;
          if (b.dataset.sd === 'line') {
            const one = dropped === 1;
            closeSheets();
            setTimeout(() => { openDayline(t); if (one) undoToast('放掉了 1 件'); }, 120);
            return;
          }
          closeSheets(); renderAll();
        };
      });
    }

    render();
  }

  /* ── 今日之印 ── */
  function openSeal(date) {
    const d = date || view.date;
    const st = Store.dayStats(d);
    const fill = st.total ? st.done / st.total : 0;
    const theme = document.documentElement.dataset.theme;
    const c = D.cnDate(d);
    const big = window.Ink ? Ink.seal(d, fill, { size: 116, theme }) : '';
    const pct = Math.round(fill * 100);
    const st2 = st.dropped ? ` · 放下 ${st.dropped}` : '';
    const canOut = st.total > 0 && st.done > 0;   /* 一件没做完时，这张纸先别导出 */
    panel('今日之印', `
      ${big ? `<div class="seal-big">${big}</div>` : '<div class="hint">这台设备画不出印章</div>'}
      <div class="seal-line">${c.m} 月 ${c.d} 日 · 周${c.w}</div>
      <div class="seal-stat">${st.total ? `今天做完 <b>${st.done}</b> / ${st.total} 件${st2} · 印泥落 ${pct}%` : '今天还没有事落进来'}</div>
      <div class="seal-acts"${canOut ? '' : ' hidden'}>
        <button data-s="save" class="seal-primary">存成一张图</button>
        <button data-s="share">发出去</button>
      </div>
      <div class="hint" style="text-align:center;margin:14px 0 4px">
        ${canOut ? '同一枚印永远属于同一个日子。日子过去，就不再重复。' : (st.total ? '今天还没做完一件 —— 印泥落下来，这枚印才值得存。' : '记一件，这一天就有印了。')}
      </div>
    `, body => {
      const file = '变奏-印-' + d + '.png';
      const make = () => cardPNG({
        svg: big, drawW: 300, drawH: 300, drawY: 140,
        title: c.m + ' 月 ' + c.d + ' 日',
        sub: st.total ? `做完 ${st.done} 件 · 共 ${st.total} 件` : '空着也是过',
        foot: '变奏 · 今日之印',
        titleY: 560
      });
      body.onclick = async ev => {
        const t = ev.target.closest('[data-s]');
        if (!t) return;
        const url = await make();
        if (t.dataset.s === 'save') savePng(url, file);
        else sharePng(url, file);
      };
    });
  }

  /* ── 一天的流水：把今天画成一条线 ── */
  function openDayline(date) {
    const d = date || view.date;
    const all = Store.entriesOn(d).slice().sort((a, b) => {
      const ba = Store.BLOCKS.findIndex(x => x.id === a.block);
      const bb = Store.BLOCKS.findIndex(x => x.id === b.block);
      if (ba !== bb) return ba - bb;
      return (a.order || 0) - (b.order || 0);
    });
    if (!all.length) { toast('这一天还没落事'); return; }
    const dropped = all.filter(e => e.dropped).length;
    const list = all.filter(e => !e.dropped);   /* 放下的不进这条线 */
    const theme = document.documentElement.dataset.theme;
    /* 每条的横坐标就是「一天里的几点」：做完的取真实完成时刻，没做的取所在块的位置 */
    const items = list.map(e => {
      let at = 0;
      if (e.done && e.doneAt) {
        const dt = new Date(e.doneAt);
        at = dt.getHours() + dt.getMinutes() / 60;
      } else {
        const b = Store.blockOf(e.block);
        const from = Number(String(b.from || '06:00').split(':')[0]);
        const to = Number(String(b.to || '23:00').split(':')[0]);
        const same = list.filter(x => x.block === e.block);
        const idx = same.indexOf(e);
        at = from + (to - from) * ((idx + 0.5) / Math.max(1, same.length));
      }
      return { at: Math.max(0, Math.min(24, at)), done: !!e.done, title: e.title, block: e.block };
    });
    const w = 340, h = 96;
    const svg = window.Ink ? Ink.dayline(items, { width: w, height: h, theme }) : '';
    const done = list.filter(e => e.done).length;
    const c = D.cnDate(d);
    panel('今天这条线', `
      <div class="dayline-wrap">${svg || '<div class="hint">画不出来</div>'}</div>
      <div class="dayline-legend">
        <span><i class="dl-on"></i>做完 ${done}</span>
        <span><i class="dl-off"></i>没动 ${list.length - done}</span>
        ${dropped ? `<span><i class="dl-off"></i>放下 ${dropped}</span>` : ''}
      </div>
      <div class="dayline-list">
        ${list.map(e => `<div class="dl-row ${e.done ? 'on' : ''}"><span>${esc(Store.blockOf(e.block).name)}</span><b>${esc(e.title)}</b></div>`).join('')}
      </div>
      <div class="seal-acts">
        <button data-dl="save" class="seal-primary">存成一张图</button>
        <button data-dl="share">发出去</button>
      </div>
    `, body => {
      const file = '变奏-流水-' + d + '.png';
      const make = () => cardPNG({
        svg, drawW: 560, drawH: 158, drawY: 200,
        title: c.m + ' 月 ' + c.d + ' 日',
        sub: `做完 ${done} 件，还剩 ${list.length - done} 件`,
        foot: '变奏 · 一天的流水',
        titleY: 520, w: 720, h: 720
      });
      body.onclick = async ev => {
        const t = ev.target.closest('[data-dl]');
        if (!t) return;
        const url = await make();
        if (t.dataset.dl === 'save') savePng(url, file);
        else sharePng(url, file);
      };
    });
  }

  /* ── 外观 ── */
  function applyTheme() {
    const t = Store.setting('theme') || 'auto';
    const dark = t === 'dark' || (t === 'auto' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    const m = document.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute('content', dark ? '#141312' : '#FAF8F3');
    /* 纸纹：真烘出来的可平铺图，烘好之前先用纯底色顶住 */
    if (window.Paper) window.Paper.apply(document.documentElement, dark ? 'dark' : 'light');
  }

  /* ── 下载 / 复制 ── */
  function download(name, text, mime) {
    try {
      const blob = new Blob([text], { type: (mime || 'text/plain') + ';charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = name;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 900);
      toast('已存成 ' + name);
    } catch (err) {
      fallbackCopy(text, () => toast('浏览器不让下载，已经复制到剪贴板'));
    }
  }

  /* ── 删了能撤 ── */
  function undoToast(label) {
    toast('已' + (label || '删掉'), '撤销', () => {
      const l = Store.undoLast();
      renderAll();
      toast(l ? '回来了' : '没得撤销');
    });
  }

  /* ── 常用模板 ── */
  function openTemplates() {
    const list = Store.templates();
    const rows = list.length
      ? list.map(t => `<div class="tpl-row" data-t="${esc(t.title)}">
          <div class="tpl-b"><b>${esc(t.title)}</b><span>${Store.blockOf(t.block).name}${t.est ? ' · 估 ' + fmtMin(t.est) : ''}</span></div>
          <button class="btn-sm" data-del-t="${esc(t.title)}" style="border-color:transparent;color:#B23A2F">删</button>
        </div>`).join('')
      : '<div class="hint">还没有。加几个每天都要做的事：刷牙、遛狗、吃药、拉伸。</div>';
    panel('常用模板', `
      <div class="hint" style="margin:0 0 12px">存在这儿的东西，一点就录进今天，不用再打字。</div>
      ${rows}
      <div class="field" style="margin-top:16px">
        <div class="field-label">新加一个</div>
        <input type="text" id="tplT" placeholder="例：遛狗 20 分钟" />
      </div>
      <div class="field">
        <div class="field-label">放哪一块</div>
        <div class="seg" id="tplB">${Store.BLOCKS.map(b => `<button data-b="${b.id}" class="${b.id === 'am' ? 'on' : ''}">${b.name}</button>`).join('')}</div>
      </div>
      <div class="field">
        <div class="field-label">大概多久</div>
        <div class="seg" id="tplE">${[0, 15, 30, 60].map(m => `<button data-e="${m}" class="${m === 0 ? 'on' : ''}">${m ? fmtMin(m) : '不填'}</button>`).join('')}</div>
      </div>
      <button class="btn btn-solid" id="tplAdd">加进去</button>
    `, body => {
      let blk = 'am', est = 0;
      body.querySelector('#tplB').onclick = ev => {
        const t = ev.target.closest('button'); if (!t) return;
        blk = t.dataset.b;
        [...body.querySelectorAll('#tplB button')].forEach(b => b.classList.toggle('on', b === t));
      };
      body.querySelector('#tplE').onclick = ev => {
        const t = ev.target.closest('button'); if (!t) return;
        est = Number(t.dataset.e);
        [...body.querySelectorAll('#tplE button')].forEach(b => b.classList.toggle('on', b === t));
      };
      body.querySelector('#tplAdd').onclick = () => {
        const v = body.querySelector('#tplT').value.trim();
        if (!v) { toast('先写一句'); return; }
        Store.addTemplate({ title: v, block: blk, est });
        openTemplates(); renderAll();
        toast('加好了 · 底部就会多一个');
      };
      body.querySelectorAll('[data-del-t]').forEach(b => {
        b.onclick = () => { Store.removeTemplate(b.dataset.delT); openTemplates(); renderAll(); toast('删了'); };
      });
    });
  }

  /* ── 导出 / 打印 ── */
  function openExport() {
    const today = D.today();
    panel('导出', `
      <div class="hint" style="margin:0 0 14px">想要凭据、想换工具、想给别人看，都从这儿走。</div>
      <button class="btn btn-line" id="exMd" style="margin-bottom:8px;width:100%">Markdown · 近一周与接下来一周</button>
      <button class="btn btn-line" id="exCsv" style="margin-bottom:8px;width:100%">CSV · 近 30 天（能进 Excel）</button>
      <button class="btn btn-line" id="exIcs" style="margin-bottom:8px;width:100%">日历 .ics · 未来 7 天（导入系统日历，到点系统闹钟响）</button>
      <button class="btn btn-line" id="exCopy" style="width:100%">复制今天这张表</button>
      <div class="hint" style="margin-top:12px">.ics 这条路是给“手机后台不让我响”兜底的：系统日历的闹钟是系统级的，冻结也照响。</div>
    `, body => {
      body.querySelector('#exMd').onclick = () => download('变奏-' + today + '.md', Store.mdText(D.addDays(today, -7), D.addDays(today, 7)), 'text/markdown');
      body.querySelector('#exCsv').onclick = () => download('变奏-' + today + '.csv', Store.csvText(D.addDays(today, -30), D.addDays(today, 7)), 'text/csv');
      body.querySelector('#exIcs').onclick = () => download('变奏-' + today + '.ics', Store.icsText(7), 'text/calendar');
      body.querySelector('#exCopy').onclick = () => {
        fallbackCopy(Store.mdText(today, today), () => toast('今天这张表复制好了'));
      };
    });
  }

  /* 统计 + 复盘 */
  function openStats() {
    let range = 0;
    $('#editorTitle').textContent = '统计与复盘';
    const body = $('#editorBody');
    openSheet('editorSheet');

    function winOf(r) {
      const today = D.today(), ws = Store.weekStart(today);
      if (r === 0) return { from: ws, to: today, label: '本周' };
      if (r === 1) return { from: D.addDays(ws, -7), to: D.addDays(ws, -1), label: '上周' };
      if (r === 2) return { from: D.addDays(today, -6), to: today, label: '近 7 天' };
      return { from: D.addDays(today, -29), to: today, label: '近 30 天' };
    }

    function barsHTML(rows, max) {
      const m = Math.max(1, max || 1);
      return `<div class="bars">${rows.map(r => {
        const th = Math.round((r.total || 0) / m * 100);
        const dh = Math.round((r.done || 0) / m * 100);
        return `<div class="b"><div class="col">
          <i class="dim" style="height:${Math.max(0, th - dh)}%"></i>
          <i style="height:${dh}%"></i>
        </div><em>${r.label}</em></div>`;
      }).join('')}</div>`;
    }

    function draw() {
      const w = winOf(range);
      const st = Store.stats(w.from, w.to);
      const rate = st.total ? Math.round(st.done / st.total * 100) : 0;
      const today = D.today();
      const dayRows = st.days.map(d => {
        const c = D.cnDate(d.date);
        return {
          date: d.date,
          total: d.total,
          done: d.done,
          label: st.days.length > 10 ? (c.d % 5 === 0 ? c.d : '') : c.d
        };
      });
      const maxDay = Math.max(1, ...dayRows.map(d => d.total));

      const blk = Store.BLOCKS.map(b => {
        const v = st.byBlock[b.id] || { total: 0, done: 0 };
        const pct = st.total ? Math.round(v.total / st.total * 100) : 0;
        return `<div class="blk-row"><div class="nm">${b.name}</div>
          <div class="track"><i style="width:${pct}%"></i></div>
          <div class="vv">${v.done}/${v.total}</div></div>`;
      }).join('');

      const ahead = Store.loadAhead(14);
      const maxAhead = Math.max(1, ...ahead.map(a => a.n));
      const aheadBars = `<div class="bars">${ahead.map(a => {
        const c = D.cnDate(a.date);
        return `<div class="b"><div class="col"><i style="height:${Math.round(a.n / maxAhead * 100)}%"></i></div><em>${c.d}</em></div>`;
      }).join('')}</div>`;

      const logs = Store.logsBetween(w.from, w.to).slice().reverse().slice(0, 12);
      const logHTML = logs.length ? logs.map(e => {
        const l = e.log || {};
        const c = D.cnDate(e.date);
        return `<div class="log-item">
          <div class="lt">${c.m}/${c.d} · ${Store.blockOf(e.block).name} · ${esc(e.title)}</div>
          ${l.text ? `<div class="lx">${esc(l.text)}</div>` : ''}
          ${(l.tags || []).length ? `<div class="lg">${l.tags.map(t => `<b>${esc(t)}</b>`).join('')}</div>` : ''}
        </div>`;
      }).join('') : `<div class="hint">这段时间还没有记录。勾完任务时点「记一笔」，写下卡在哪、下次怎么改。</div>`;

      const dev = st.actual && st.doneEst ? Math.round((st.actual / st.doneEst - 1) * 100) : null;

      body.innerHTML = `
        <div class="seg" id="stSeg">
          <button data-r="0" class="${range === 0 ? 'on' : ''}">本周</button>
          <button data-r="1" class="${range === 1 ? 'on' : ''}">上周</button>
          <button data-r="2" class="${range === 2 ? 'on' : ''}">近 7 天</button>
          <button data-r="3" class="${range === 3 ? 'on' : ''}">近 30 天</button>
        </div>

        <div class="stat-grid" style="margin-top:20px">
          <div class="stat-cell"><b>${st.done}<i>/${st.total}</i></b><span>完成 / 计划</span></div>
          <div class="stat-cell"><b>${rate}<i>%</i></b><span>完成率</span></div>
          <div class="stat-cell"><b>${fmtMin(st.actual)}</b><span>实际用时（${st.done} 条）</span></div>
        </div>

        <div class="field" style="margin-top:18px">
          <div class="field-label">${w.label} · 每天的量</div>
          ${barsHTML(dayRows, maxDay)}
          <div class="hint">深色是做完的，浅色是计划了没做的。</div>
        </div>

        <div class="field">
          <div class="field-label">时间：预估 ${fmtMin(st.doneEst)} / 实际 ${fmtMin(st.actual)}${dev === null ? '' : ' · ' + (dev >= 0 ? '多用了 ' : '省下 ') + Math.abs(dev) + '%'}</div>
          <div class="hint" style="margin-top:4px">只算做完了、又填了用时的那些。${st.done && !st.doneEst ? '这些条目还没填预估，填了才看得出来你估得准不准。' : ''}</div>
        </div>

        <div class="field">
          <div class="field-label">各块分布</div>
          ${blk}
        </div>

        ${(() => {
          const a = Store.activation(30);
          if (!a) return `<div class="field"><div class="field-label">启动摩擦</div><div class="hint">还没量到。每天第一次打开应用、勾掉第一件事，这里就会开始记「打开到动手隔了多久」。</div></div>`;
          return `<div class="field">
            <div class="field-label">启动摩擦 · 打开到第一件勾掉，中位 ${a.mins} 分钟</div>
            <div class="hint">这个数是「想开始」的成本，不是效率。超过 60 分钟通常说明表太长或者第一件太重——把它拆小、或者切「一次一件」。</div>
          </div>`;
        })()}

        <div class="field">
          <div class="field-label">未来 14 天 · 有多满</div>
          ${aheadBars}
          <div class="hint">柱高 = 那天有几件没做的。挑日子就是往矮的地方插。</div>
        </div>

        <div class="field">
          <div class="field-label">${w.label}记下的（${st.logCount}）</div>
          ${logHTML}
        </div>

        <div style="display:flex;gap:8px;margin-top:18px">
          <button class="btn btn-line" id="stCopy" style="flex:1">复制这段复盘</button>
          <button class="btn btn-line" id="stClose" style="flex:1">关掉</button>
        </div>
        <div class="hint" style="padding-bottom:20px">复制出去，粘到任何地方都能看。</div>
      `;

      body.querySelector('#stSeg').onclick = ev => {
        const t = ev.target.closest('button'); if (!t) return;
        range = Number(t.dataset.r);
        draw();
      };
      body.querySelector('#stClose').onclick = () => closeSheets();
      body.querySelector('#stCopy').onclick = () => {
        const lines = [
          `变奏 · ${w.label}（${w.from} ~ ${w.to}）`,
          `完成 ${st.done}/${st.total} · ${rate}%`,
          `预估 ${fmtMin(st.doneEst)} / 实际 ${fmtMin(st.actual)}`,
          '— 每天 —'
        ];
        st.days.forEach(d => {
          const c = D.cnDate(d.date);
          lines.push(`${c.m}/${c.d}  ${d.done}/${d.total}`);
        });
        const lg = Store.logsBetween(w.from, w.to);
        if (lg.length) {
          lines.push('— 记录 —');
          lg.forEach(e => {
            const l = e.log || {};
            const c = D.cnDate(e.date);
            lines.push(`${c.m}/${c.d} ${e.title}：${l.text || ''}${(l.tags || []).length ? ' 【' + l.tags.join('/') + '】' : ''}`);
          });
        }
        const text = lines.join('\n');
        const done = () => toast('复盘已复制');
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(done, () => { fallbackCopy(text); done(); });
        } else { fallbackCopy(text); done(); }
      };
    }

    draw();
  }

  function fallbackCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e) {}
    document.body.removeChild(ta);
  }

  /* ═══════════ 设置 ═══════════ */
  function syncText() {
    if (!window.Sync) return '这台设备不支持';
    const st = Sync.status();
    if (!Store.setting('syncOn')) return '未开启';
    if (st.state === 'err') return '连不上：' + st.err;
    if (st.at) {
      const d = new Date(st.at);
      return '上次 ' + D.pad(d.getHours()) + ':' + D.pad(d.getMinutes()) + ':' + D.pad(d.getSeconds());
    }
    return '还没对过';
  }

  function ambLabel() {
    const id = Store.setting('focusScene');
    if (id === '') return '关着 · 入静时不出声';
    const want = id === undefined || id === null ? 'rain' : id;
    const list = (window.Sound && Sound.scenes) || [];
    const n = list.filter(x => x.id === want)[0];
    return (n ? n.name : '雨') + ' · 入静时自动放';
  }

  function renderMore() {
    const s = Store.state.settings;
    const perm = Notify.permission();
    const permText = perm === 'granted' ? '已开启' : perm === 'denied' ? '被浏览器拒绝了' : perm === 'unsupported' ? '此浏览器不支持' : '未开启';
    const silentToday = (s.quietDates || []).includes(D.today());

    const sw = (on, k) => `<div class="switch ${on ? 'on' : ''}" data-sw="${k}"></div>`;

    $('#moreBody').innerHTML = `
      <div class="row" data-act="mods">
        <div class="row-label"><b>能力</b><span>${modsLine()}</span></div>
        <div class="row-act">›</div>
      </div>
      <div class="row" data-act="search">
        <div class="row-label"><b>找一件事</b><span>标题、备注、记下的话都能搜</span></div>
        <div class="row-act">搜</div>
      </div>
      <div class="row" data-act="templates">
        <div class="row-label"><b>常用模板</b><span>${Store.templates().length ? Store.templates().length + ' 个 · 底部一点就录进今天' : '把每天都要做的事存起来'}</span></div>
        <div class="row-act">›</div>
      </div>

      <div class="sec-title">外观</div>
      <div class="row">
        <div class="row-label"><b>深浅</b><span>${(Store.setting('theme') || 'auto') === 'auto' ? '跟着系统走' : (Store.setting('theme') === 'dark' ? '一直深色' : '一直浅色')}</span></div>
        <div class="seg" id="themeSeg">
          <button data-th="auto" class="${(Store.setting('theme') || 'auto') === 'auto' ? 'on' : ''}">自动</button>
          <button data-th="light" class="${Store.setting('theme') === 'light' ? 'on' : ''}">浅</button>
          <button data-th="dark" class="${Store.setting('theme') === 'dark' ? 'on' : ''}">深</button>
        </div>
      </div>

      <div class="sec-title">提醒</div>
      <div class="row">
        <div class="row-label"><b>弹窗通知</b><span>每块时间开始时，弹出这一块要做的事</span></div>
        ${sw(s.notify, 'notify')}
      </div>
      <div class="row">
        <div class="row-label"><b>提示音</b><span>一声木质清音，不刺耳</span></div>
        ${sw(s.sound, 'sound')}
      </div>
      ${Store.modOn('ambience') ? `<div class="row" data-act="ambience">
        <div class="row-label"><b>环境声</b><span>${ambLabel()}</span></div>
        <div class="row-act">›</div>
      </div>` : ''}
      <div class="row">
        <div class="row-label"><b>免打扰</b><span>全静。想自己看表时打开</span></div>
        ${sw(s.dnd, 'dnd')}
      </div>
      <div class="row">
        <div class="row-label"><b>今天整天静默</b><span>${silentToday ? '今天已静默' : '节假日里用这个'}</span></div>
        <div class="row-act ${silentToday ? 'c' : ''}" data-act="quiet-today">${silentToday ? '取消' : '开启'}</div>
      </div>
      <div class="row">
        <div class="row-label"><b>周末自动静默</b><span>周六周日不响，自己看表</span></div>
        ${sw(s.quietWeekend, 'quietWeekend')}
      </div>
      <div class="row">
        <div class="row-label"><b>通知权限</b><span>${permText}</span></div>
        <div class="row-act ${perm === 'granted' ? '' : 'c'}" data-act="ask-perm">${perm === 'granted' ? '—' : '授权'}</div>
      </div>
      <div class="row">
        <div class="row-label"><b>试一下</b><span>放一声、弹一次，确认能听见</span></div>
        <div class="row-act" data-act="test">测试</div>
      </div>

      <div class="sec-title">变奏</div>
      ${Store.modOn('stats') ? `<div class="row" data-act="stats">
        <div class="row-label"><b>统计与复盘</b><span>每天多少、完成率、预估准不准、记下的话</span></div>
        <div class="row-act">看</div>
      </div>` : ''}
      ${Store.modOn('weekly') ? `<div class="row" data-act="weekly">
        <div class="row-label"><b>每周小报</b><span>三行话，一分钟看完这周</span></div>
        <div class="row-act">生成</div>
      </div>` : ''}
      ${Store.modOn('seal') ? `<div class="row" data-act="seal">
        <div class="row-label"><b>今日之印</b><span>每天一枚印，做完多少印泥就多浓</span></div>
        <div class="row-act">看</div>
      </div>` : ''}
      ${Store.modOn('shutdown') ? `<div class="row" data-act="shutdown">
        <div class="row-label"><b>收摊</b><span>把今天没做完的一条条安置好</span></div>
        <div class="row-act">开始</div>
      </div>` : ''}
      ${Store.modOn('dayline') ? `<div class="row" data-act="dayline">
        <div class="row-label"><b>今天这条线</b><span>一天画成一条墨线，能存成一张图</span></div>
        <div class="row-act">看</div>
      </div>` : ''}
      <div class="row" data-act="rhythm">
        <div class="row-label"><b>会重复的事（节奏库）</b><span>${Store.items().filter(i => i.mode !== 'once').length} 条在跑 · 变奏 / 每周几次 / 周末</span></div>
        <div class="row-act">›</div>
      </div>
      ${Store.modOn('almanac') ? `<div class="row">
        <div class="row-label"><b>择时参考</b><span>随机任务默认按时辰吉凶定档</span></div>
        ${sw(s.almanacOn, 'almanacOn')}
      </div>` : ''}

      ${Store.modOn('sync') ? `<div class="sec-title">同步</div>
      <div class="row">
        <div class="row-label"><b>手机与电脑同步</b><span>${s.syncOn ? '开着，每 8 秒对一次' : '关着，只存在这台设备'}</span></div>
        ${sw(s.syncOn, 'syncOn')}
      </div>
      <div class="row">
        <div class="row-label"><b>同步地址</b><span>${s.syncUrl ? esc(s.syncUrl) : '默认就是当前这个地址'}</span></div>
        <div class="row-act" data-act="sync-url">改</div>
      </div>
      <div class="row">
        <div class="row-label"><b>现在对一次</b><span id="syncStat">${syncText()}</span></div>
        <div class="row-act" data-act="sync-now">同步</div>
      </div>` : ''}

      <div class="sec-title">数据</div>
      ${window.__bzCanInstall ? `<div class="row">
        <div class="row-label"><b>装到桌面</b><span>变成一个独立窗口：没有地址栏，任务栏有自己图标</span></div>
        <div class="row-act c" data-act="install">安装</div>
      </div>` : ''}
      <div class="row" data-act="export">
        <div class="row-label"><b>导出备份</b><span>存成一个文件，换设备也不丢</span></div>
        <div class="row-act">导出</div>
      </div>
      <div class="row" data-act="exfmt">
        <div class="row-label"><b>导出成别的样子</b><span>Markdown / CSV / 日历 .ics</span></div>
        <div class="row-act">›</div>
      </div>
      <div class="row">
        <div class="row-label"><b>这台设备的地址</b><span>${esc(location.origin)}</span></div>
        <div class="row-act" data-act="copy-url">复制</div>
      </div>
      <div class="row" data-act="import">
        <div class="row-label"><b>导入</b><span>从备份文件恢复</span></div>
        <div class="row-act">导入</div>
      </div>
      <div class="row" data-act="wipe">
        <div class="row-label"><b style="color:#B23A2F">清空全部</b><span>不可恢复</span></div>
        <div class="row-act c">清空</div>
      </div>

      <div class="sec-title">关于</div>
      <div class="hint" style="padding-bottom:20px">
        变奏 v1 · 本地优先：没有网也能写、能看、能响提醒；开了同步才和另一台对一次。<br/>
        提醒与声音均可单独开关；关机或长时间不打开时，系统可能暂停浏览器的定时器，重新打开会把漏掉的提醒补给你。
      </div>
    `;
  }

  function bindMore() {
    $('#moreBody').addEventListener('click', ev => {
      const th = ev.target.closest('[data-th]');
      if (th) {
        Store.set('theme', th.dataset.th);
        applyTheme();
        renderMore();
        return;
      }
      const sw = ev.target.closest('[data-sw]');
      if (sw) {
        const k = sw.dataset.sw;
        Store.set(k, !Store.state.settings[k]);
        if (k === 'syncOn' && window.Sync) {
          Store.state.settings.syncOn ? Sync.restart() : Sync.stop();
        }
        if ((k === 'notify' || k === 'sound') && window.Notify && Notify.sync) Notify.sync();
        renderMore();
        return;
      }
      const act = ev.target.closest('[data-act]');
      if (!act) return;
      const a = act.dataset.act;

      if (a === 'quiet-today') {
        const q = new Set(Store.state.settings.quietDates || []);
        const t = D.today();
        q.has(t) ? q.delete(t) : q.add(t);
        Store.set('quietDates', [...q]);
        renderMore(); return;
      }
      if (a === 'ask-perm') {
        Notify.requestPermission().then(p => {
          renderMore();
          toast(p === 'granted' ? '通知已开启' : '没拿到权限，去浏览器设置里放行');
        });
        return;
      }
      if (a === 'test') {
        Notify.chime();
        Notify.show('这是变奏的提醒', '· 上午 10 点开会\n· 买牛奶', 'bz-test');
        toast('放了声音，也弹了通知');
        return;
      }
      if (a === 'rhythm') { openRhythmList(); return; }
      if (a === 'search') { openSearch(''); return; }
      if (a === 'templates') { openTemplates(); return; }
      if (a === 'exfmt') { openExport(); return; }
      if (a === 'install') {
        if (window.__bzInstall && window.__bzInstall()) return;
        toast('浏览器没给安装框 · 用 Edge 右上「…」→ 应用 → 安装此站点');
        return;
      }
      if (a === 'copy-url') {
        fallbackCopy(location.origin, () => toast('地址复制好了 · 手机连同一个 WiFi 就能开'));
        return;
      }
      if (a === 'mods') { openMods(); return; }
      if (a === 'weekly') { openWeekly(); return; }
      if (a === 'seal') { openSeal(); return; }
      if (a === 'ambience') { openAmbience(); return; }
      if (a === 'shutdown') { openShutdown(); return; }
      if (a === 'dayline') { openDayline(); return; }
      if (a === 'stats') { openStats(); return; }
      if (a === 'sync-url') {
        panel('同步地址', `
          <div class="field">
            <div class="field-label">服务器地址</div>
            <input type="text" id="syUrl" value="${esc(Store.state.settings.syncUrl || location.origin)}" placeholder="http://192.168.2.6:5173" />
          </div>
          <div class="hint">留空就用当前这个地址。以后把服务放到云上，把这里换成那个域名，两台设备填同一个。</div>
          <button class="btn btn-solid" id="sySave" style="margin-top:12px">保存</button>
        `, b => {
          b.querySelector('#sySave').onclick = () => {
            Store.set('syncUrl', b.querySelector('#syUrl').value.trim());
            closeSheets();
            if (window.Sync) Sync.restart();
            renderMore();
            toast('地址保存了');
          };
        });
        return;
      }
      if (a === 'sync-now') {
        if (!window.Sync) { toast('这台设备不支持同步'); return; }
        act.textContent = '…';
        Sync.once(true).then(() => {
          renderMore();
          const st = Sync.status();
          toast(st.state === 'ok' ? '已经对上了' : '连不上：' + (st.err || '看看地址和开关'));
        });
        return;
      }
      if (a === 'export') {
        const blob = new Blob([Store.exportJSON()], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a2 = document.createElement('a');
        a2.href = url;
        a2.download = '变奏备份-' + D.today() + '.json';
        a2.click();
        setTimeout(() => URL.revokeObjectURL(url), 3000);
        toast('已导出');
        return;
      }
      if (a === 'import') {
        const inp = document.createElement('input');
        inp.type = 'file'; inp.accept = '.json,application/json';
        inp.onchange = () => {
          const f = inp.files && inp.files[0];
          if (!f) return;
          const rd = new FileReader();
          rd.onload = () => {
            try {
              Store.importJSON(String(rd.result));
              renderAll(); renderMore();
              toast('已恢复');
            } catch (e) { toast('这个文件读不出来'); }
          };
          rd.readAsText(f);
        };
        inp.click();
        return;
      }
      if (a === 'wipe') {
        panel('确认清空', `<div class="hint" style="margin-bottom:16px">所有便签、今日表、节奏库都会消失，且不可恢复。</div>
          <button class="btn btn-red" id="doWipe">我确定</button>`, b => {
          b.querySelector('#doWipe').onclick = () => {
            Store.wipe(); closeSheets(); renderAll(); toast('已清空');
          };
        });
        return;
      }
    });
  }

  /* ═══════════ 批量录入 ═══════════ */
  function countIn(itemId, n) {
    let c = 0;
    for (let i = 0; i < n; i++) {
      const d = D.addDays(D.today(), i);
      c += Store.entriesOn(d).filter(e => e.itemId === itemId).length;
    }
    return c;
  }

  function ruleLabel(p) {
    const r = p.rule;
    if (!r) {
      if (p.weekDay != null) return '周' + ['日','一','二','三','四','五','六'][p.weekDay];
      if (p.dateOffset != null) return ['今天', '明天', '后天', '大后天'][p.dateOffset] || '某天';
      return '进便签堆';
    }
    if (r.kind === 'interval') {
      if (r.interval === 1) return '每天';
      if (r.interval === 2) return '隔天';
      if (r.interval === 7) return '每周';
      if (r.interval === 14) return '每两周';
      if (r.interval === 30) return '每月';
      return `每 ${r.interval} 天`;
    }
    if (r.kind === 'sequence') return '变奏 ' + r.seq.join('·');
    if (r.kind === 'cycle') {
      if (r.cycleLen === 7 && r.offsets.join() === '0,1,2,3,4') return '工作日';
      if (r.cycleLen === 7 && r.offsets.join() === '5,6') return '周末';
      if (r.cycleLen === 7 && r.offsets.length === 1) return '每周' + ['日', '一', '二', '三', '四', '五', '六'][r.offsets[0]];
      return `${r.cycleLen} 天轮 ${r.offsets.length} 次`;
    }
    if (r.kind === 'random') return `每周 ${r.perWeek} 次 · ${r.method === 'almanac' ? '择时' : '骰子'}`;
    return '';
  }

  function openBatch(prefill) {
    panel('批量录入', `
      <div class="hint" style="margin:0 0 10px;color:var(--ink-2)">
        一行一条，写得越随意越好：<br/>
        <span style="color:var(--ink)">背单词 早 1,3,2,4</span> · <span style="color:var(--ink)">喝水 每天</span><br/>
        <span style="color:var(--ink)">健身 每周3次 择时</span> · <span style="color:var(--ink)">交房租 明天 下午</span>
      </div>
      <textarea id="bulkIn" class="seq-input" style="min-height:150px;line-height:1.9;letter-spacing:0" placeholder="一行一条…"></textarea>
      <div class="seq-preview" id="bulkPv" style="margin-top:10px"></div>
      <div id="bulkCount" class="hint"></div>
      <button class="btn btn-solid" id="bulkGo" style="margin-top:14px">一次生成</button>
    `, body => {
      const ta = body.querySelector('#bulkIn');
      const pv = body.querySelector('#bulkPv');
      const cnt = body.querySelector('#bulkCount');
      ta.value = prefill || '';
      if (prefill) setTimeout(() => ta.focus(), 300);

      function parseAll() {
        return ta.value.split(/\r?\n/).map(l => l.trim()).filter(Boolean)
          .map(l => AI.parseQuick(l)).filter(Boolean);
      }
      function chipText(p) {
        const parts = [p.title];
        if (p.rule && p.rule.kind === 'random') {
          parts.push(p.block ? Store.blockOf(p.block).name : '下午或晚上');
        } else if (p.block) {
          parts.push(Store.blockOf(p.block).name);
        }
        parts.push(ruleLabel(p));
        return parts.join(' · ');
      }
      function refresh() {
        const list = parseAll();
        pv.innerHTML = list.map(p =>
          `<i class="${p.rule ? 'red' : ''}">${esc(chipText(p))}</i>`
        ).join('') || '<i>还没写</i>';
        const rules = list.filter(p => p.rule).length;
        cnt.textContent = list.length ? `共 ${list.length} 条，其中 ${rules} 条会变成节奏` : '';
      }
      ta.oninput = refresh;
      refresh();

      body.querySelector('#bulkGo').onclick = () => {
        const list = parseAll();
        if (!list.length) { toast('先写点什么'); return; }
        let r = 0, t = 0;
        list.forEach(p => {
          const res = AI.buildFromRule(p);
          if (res.kind === 'rhythm' || res.kind === 'random') r++;
          else t++;
        });
        closeSheets();
        renderAll();
        toast(`生成 ${r} 条节奏、${t} 条任务`);
      };
    });
  }

  /* ═══════════ 整理 ═══════════ */
  function openOrganize() {
    const notes = Store.inbox();
    if (!notes.length) { toast('便签堆是空的'); return; }

    panel('一键整理', `
      <div id="orgBody">
        <div class="empty"><div class="big">正在整理…</div></div>
      </div>
    `, async body => {
      const host = body.querySelector('#orgBody');
      let plan = null;
      let usedAI = false;

      /* 先本地规则 */
      plan = AI.localOrganize(notes);

      /* 有网络和代理就上模型 */
      try {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 22000);
        const aiPlan = await AI.remoteOrganize(notes, Store.BLOCKS);
        clearTimeout(t);
        if (aiPlan && aiPlan.length) { plan = aiPlan; usedAI = true; }
      } catch (e) {
        /* 静默退回本地 */
      }

      renderPlan(host, plan, usedAI, notes);
    });
  }

  function renderPlan(host, plan, usedAI, notes) {
    const rows = plan.map((p, i) => `
      <label class="row" data-i="${i}" style="cursor:pointer">
        <input type="checkbox" checked data-chk="${i}" style="width:18px;height:18px;accent-color:#B23A2F;flex:none" />
        <div class="row-label">
          <b style="${p.dupes && p.dupes.length ? '' : ''}">${esc(p.title)}</b>
          <span>${Store.blockOf(p.block).name}${p.primary ? ' · 重点' : ''}${p.reason ? ' · ' + esc(p.reason) : ''}${p.dupes && p.dupes.length ? ' · 并了 ' + p.dupes.length + ' 条重复' : ''}</span>
        </div>
      </label>`).join('');

    host.innerHTML = `
      <div class="hint" style="margin-bottom:10px">
        ${usedAI ? '模型整理完成，' : '本地规则整理，'}共 ${plan.length} 条。勾掉的不会放进去。
      </div>
      <div style="max-height:46dvh;overflow-y:auto;margin:0 -4px">${rows}</div>
      <div style="display:flex;gap:8px;margin-top:16px">
        <button class="btn btn-solid" id="acceptAll" style="flex:1">全部放进今天</button>
        <button class="btn btn-line" id="acceptSel">只放勾的</button>
      </div>
      <div class="hint">被合并掉的重复便签也会一起清掉。</div>
    `;

    function accept(ids) {
      const day = view.date;
      let n = 0;
      ids.forEach(i => {
        const p = plan[i];
        if (!p) return;
        const e = Store.addNote(p.title);
        Store.placeEntry(e.id, day, p.block);
        if (p.primary) Store.updateEntry(e.id, { primary: true });
        const ids2 = Array.isArray(p.from) ? p.from : [];
        ids2.forEach(idx => {
          const src = notes[idx - 1];
          if (src) Store.removeEntry(src.id);
        });
        (p.dupes || []).forEach(id => Store.removeEntry(id));
        n++;
      });
      closeSheets();
      renderAll();
      toast(`放进去了 ${n} 条`);
    }

    host.querySelector('#acceptAll').onclick = () => accept(plan.map((_, i) => i));
    host.querySelector('#acceptSel').onclick = () => {
      const sel = [...host.querySelectorAll('[data-chk]')].filter(c => c.checked).map(c => Number(c.dataset.chk));
      if (!sel.length) { toast('一条都没勾'); return; }
      accept(sel);
    };
  }

  /* ═══════════ 日课 · 择时的解释面 ═══════════ */
  function openAlmanac(date, focus) {
    let info;
    try { info = Almanac.dayInfo(date); } catch (e) { toast('这天算不出来'); return; }
    const c = D.cnDate(date);

    const rows = Store.BLOCKS.map(b => {
      const s = Almanac.blockScore(date, b.id);
      const g = s.best.god;
      const w = Math.max(2, Math.min(50, Math.abs(s.score) / 3.5 * 50));
      const bar = s.score >= 0
        ? `<i style="position:absolute;left:50%;top:0;height:2px;width:${w}%;background:var(--ink);opacity:.5;border-radius:2px"></i>`
        : `<i style="position:absolute;right:50%;top:0;height:2px;width:${w}%;background:var(--cinnabar);opacity:.55;border-radius:2px"></i>`;
      const hot = focus === b.id;
      return `<div class="row" style="${hot ? 'background:var(--cinnabar-soft);margin:0 -8px;padding-left:8px;padding-right:8px;border-radius:8px;border-bottom-color:transparent' : ''}">
        <div class="row-label">
          <b>${b.name} <span style="font-size:11px;color:var(--ink-3);font-weight:400">${s.best.zhiName}时 · ${g.n}${g.lucky ? ' 黄道' : ' 黑道'}</span></b>
          <span>${g.d}</span>
          <div style="height:2px;background:var(--rule);margin-top:8px;position:relative;border-radius:2px">
            ${bar}
            <b style="position:absolute;left:50%;top:-2px;margin-left:-.5px;width:1px;height:6px;background:var(--ink-4)"></b>
          </div>
        </div>
        <div class="row-act" style="font-variant-numeric:tabular-nums;color:${g.lucky ? 'var(--ink)' : 'var(--cinnabar)'}">${s.score > 0 ? '+' : ''}${s.score}</div>
      </div>`;
    }).join('');

    panel('这一天的日课', `
      <div class="roll-card" style="margin-top:0">
        <div class="rc-eyebrow">${c.m}月${c.d}日 · 周${c.w}</div>
        <div class="rc-main">${info.day.name}日</div>
        <div class="rc-sub">${info.year.name}年 · ${info.month.name}月 · ${info.jianchu.n}日</div>
      </div>
      <div class="sec-title" style="margin-top:4px">建除</div>
      <div class="hint" style="margin:0 0 6px;color:var(--ink-2)">${info.jianchu.d}</div>
      <div class="sec-title">五个时间块的时辰</div>
      ${rows}
      <div class="disclaimer">按传统历法推算：日干支以甲子日为锚，月建按节气，<br/>吉凶取十二神黄黑道与建除。仅供趣味编排参考。</div>
    `);
  }

  /* ═══════════ 日期面板 ═══════════ */
  function openDatePicker() {
    const t = D.today();
    const days = [];
    for (let i = -3; i <= 10; i++) {
      const d = D.addDays(t, i);
      const c = D.cnDate(d);
      days.push(`<button data-d="${d}" class="${d === view.date ? 'on' : ''}">${i === 0 ? '今' : c.d}<i style="display:block;font-style:normal;font-size:9px;opacity:.55">周${c.w}</i></button>`);
    }
    panel('看哪天', `
      <div class="field">
        <div class="seg" style="display:grid;grid-template-columns:repeat(7,1fr);gap:5px">${days.join('')}</div>
      </div>
      <div class="field">
        <div class="seg">
          <button data-d="${t}">回到今天</button>
          <button data-cal="1">今日日课</button>
          <button data-pick="1">选别的日期</button>
        </div>
      </div>
    `, body => {
      body.onclick = ev => {
        const b = ev.target.closest('button'); if (!b) return;
        if (b.dataset.cal) { closeSheets(); setTimeout(() => openAlmanac(view.date), 60); return; }
        if (b.dataset.pick) {
          const inp = document.createElement('input');
          inp.type = 'date'; inp.value = view.date;
          inp.style.cssText = 'position:fixed;opacity:0;pointer-events:none';
          document.body.appendChild(inp);
          inp.showPicker && inp.showPicker();
          inp.onchange = () => {
            if (inp.value) { goDate(inp.value); closeSheets(); }
            inp.remove();
          };
          return;
        }
        if (b.dataset.d) { goDate(b.dataset.d); closeSheets(); }
      };
    });
  }

  function goDate(d) {
    view.date = d;
    Store.ensureDay(d);
    renderAll();
  }

  /* ═══════════ 绑定 ═══════════ */
  function init() {
    /* 记一次「什么时候打开」：用来量启动摩擦 */
    Store.markOpen(D.today());

    /* 外观 */
    applyTheme();
    if (window.matchMedia) {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      if (mq.addEventListener) mq.addEventListener('change', applyTheme);
    }

    /* 顶栏 */
    const sBtn = $('#searchBtn');
    if (sBtn) sBtn.onclick = () => openSearch('');
    const sealBtn = $('#sealBtn');
    if (sealBtn) sealBtn.onclick = () => openSeal(view.date);
    const tBar = $('#tplBar');
    if (tBar) {
      tBar.onclick = ev => {
        const b = ev.target.closest('[data-tpl]');
        if (!b) return;
        const e = Store.useTemplate(b.dataset.tpl);
        renderAll();
        if (e) toast('记下了 · 今天' + Store.blockOf(e.block).name);
      };
    }

    /* 快捷键：Cmd/Ctrl+K 搜、/ 记、Esc 收起 */
    document.addEventListener('keydown', ev => {
      const tag = (ev.target && ev.target.tagName) || '';
      const typing = tag === 'INPUT' || tag === 'TEXTAREA';
      if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'k') {
        ev.preventDefault(); openSearch(''); return;
      }
      if (ev.key === 'Escape') { closeSheets(); hideQBar(); return; }
      if (!typing && ev.key === '/') { ev.preventDefault(); const q = $('#quickInput'); if (q) q.focus(); }
    });

    /* 顶栏 */
    $('#dateBtn').onclick = openDatePicker;
    $('#moreBtn').onclick = () => { renderMore(); openSheet('moreSheet'); };
    $('#inboxBtn').onclick = () => { renderInbox(); openSheet('inboxSheet'); };

    /* 关闭 */
    $('#scrim').onclick = closeSheets;
    $$('[data-close]').forEach(b => b.onclick = closeSheets);

    /* 输入 */
    const inp = $('#quickInput');
    const send = $('#addBtn');
    function quickAdd(v0) {
      const v = String(v0 == null ? inp.value : v0).trim();
      if (!v) return;

      /* 粘了多行 → 走批量 */
      if (v.indexOf('\n') !== -1) { inp.value = ''; openBatch(v); return; }

      const p = AI.parseQuick(v);
      if (!p) return;
      const r = AI.buildFromRule(p);
      inp.value = '';
      renderAll();

      if (r.kind === 'rhythm') {
        const n = countIn(r.item.id, 15);
        toast(`「${p.title}」进节奏了 · 未来 15 天 ${n} 次`, '撤销', () => { Store.removeItem(r.item.id); renderAll(); });
      } else if (r.kind === 'random') {
        const n = Object.keys(r.item.rolls || {}).filter(k => /^\d{4}-\d{2}-\d{2}$/.test(k)).length;
        toast(`「${p.title}」本周落 ${n} 次 · ${p.rule.method === 'almanac' ? '按时辰择' : '摇骰子'}`, '撤销', () => { Store.removeItem(r.item.id); renderAll(); });
      } else if (r.kind === 'task') {
        const c = D.cnDate(r.date);
        toast(`已放到 ${c.m}月${c.d}日 ${Store.blockOf(p.block || 'am').name}${p.est ? ' · ' + fmtMin(p.est) : ''}`, '撤销', () => { Store.removeEntry(r.entry.id); renderAll(); });
      } else if (r.kind === 'float') {
        const c = D.cnDate(r.date);
        toast(`${p.floatDays} 天里挑了 ${c.m}/${c.d} ${Store.blockOf(r.entry.block).name}（那天最空）`, '撤销', () => { Store.removeEntry(r.entry.id); renderAll(); });
      } else {
        toast('记下了', '安排', () => openPlace(r.entry.id));
      }
    }
    function doAdd() { quickAdd(inp.value); }
    /* 空状态里的示例：点一下就真的长出来，不是把字填进输入框 */
    window.__quickAdd = quickAdd;
    send.onclick = doAdd;
    inp.addEventListener('keydown', ev => {
      if (ev.key === 'Enter') { ev.preventDefault(); doAdd(); }
    });

    /* 今日表：点条目 */
    $('#day').addEventListener('click', ev => {
      const eg = ev.target.closest('[data-eg]');
      if (eg) { if (window.__quickAdd) window.__quickAdd(eg.dataset.eg); return; }
      const moodBtn = ev.target.closest('[data-mood]');
      if (moodBtn) {
        const v = Number(moodBtn.dataset.mood);
        Store.setMood(D.today(), v);
        renderAll();
        if (v === 3) {
          toast('状态差就少扛点', '摊开', () => {
            const n = Store.spreadDay(D.today(), 2, 3);
            renderAll();
            toast(n ? `挪走 ${n} 件，每块只留 2 件` : '本来就不多，留着吧');
          });
        } else if (v === 1) {
          toast('好状态，把最费脑的那件放现在这一格');
        } else {
          toast('记下了');
        }
        return;
      }
      const nowItem = ev.target.closest('.now-item');
      if (nowItem) {
        const id = nowItem.dataset.id;
        const a = ev.target.closest('[data-act]');
        const k = a ? a.dataset.act : '';
        if (k === 'done') { onItemDone(id); return; }
        if (k === 'still') { if (window.Focus) Focus.open(id); return; }
        if (k === 'timer') {
          const tm = Store.timer();
          if (tm && tm.id === id) {
            const m = Store.stopTimer();
            toast('记了 ' + fmtMin(m));
            renderAll();
          } else {
            Store.startTimer(id);
            toast('开始计时 · 做完点一下');
            renderAll();
          }
          return;
        }
        openAction(id);
        return;
      }
      if (ev.target.closest('[data-act="next"]')) {
        oneTurn++;
        renderAll();
        return;
      }
      if (ev.target.closest('.now-more')) {
        const b = nowBlock();
        const rest = Store.blockEntries(view.date, b.id).filter(e => !e.done).slice(3);
        if (rest.length) openAction(rest[0].id);
        return;
      }
      const head = ev.target.closest('.block-head');
      if (head && head.classList.contains('over')) {
        openBlockLoad(view.date, ev.target.closest('.block').dataset.block);
        return;
      }
      const item = ev.target.closest('.item');
      if (!item) return;
      const id = item.dataset.id;
      const act = ev.target.closest('[data-act]');
      if (act && act.dataset.act === 'done') { onItemDone(id); return; }
      openAction(id);
    });

    /* 左滑删除 */
    bindSwipe();

    /* 便签堆 */
    $('#inboxBody').addEventListener('click', ev => {
      const b = ev.target.closest('[data-act]');
      if (!b) return;
      const note = ev.target.closest('.note');
      if (!note) return;
      const id = note.dataset.id;
      if (b.dataset.act === 'place') openPlace(id);
      if (b.dataset.act === 'urgent') openUrgency(id);
      if (b.dataset.act === 'del') {
        const e = Store.state.entries.find(x => x.id === id);
        Store.removeEntry(id);
        toast('已删除', '撤销', () => {
          if (e) { Store.state.entries.push(e); Store.commit(); renderAll(); }
        });
      }
    });

    /* 整理 / 批量 */
    $('#inboxSheet').querySelector('.sheet-head').addEventListener('click', ev => {
      if (ev.target.id === 'aiBtn') openOrganize();
      if (ev.target.id === 'bulkBtn') openBatch('');
    });

    /* 补提醒横幅 */
    $('#banner').addEventListener('click', ev => {
      if (ev.target.dataset.act === 'dismiss-banner') {
        Notify.markAllFired(D.today());
        renderBanner();
      }
    });

    /* 设置 */
    bindMore();

    /* 快捷键：桌面按 / 聚焦输入 */
    document.addEventListener('keydown', ev => {
      if (ev.key === '/' && document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'TEXTAREA') {
        ev.preventDefault(); $('#quickInput').focus();
      }
      if (ev.key === 'Escape') closeSheets();
    });

    /* 数据变更 → 重绘（避免自身触发循环，统一在这里） */
    Store.sub(() => { renderTop(); renderDay(); renderBanner(); });

    renderAll();
  }

  /* ── 左滑删除 ── */
  function bindSwipe() {
    let startX = 0, startY = 0, cur = null, dx = 0, active = false;

    const day = $('#day');
    day.addEventListener('pointerdown', ev => {
      const item = ev.target.closest('.item');
      if (!item) return;
      if (ev.target.closest('[data-act="done"]')) return;
      cur = item; startX = ev.clientX; startY = ev.clientY; dx = 0; active = false;
    });

    day.addEventListener('pointermove', ev => {
      if (!cur) return;
      const mx = ev.clientX - startX;
      const my = ev.clientY - startY;
      if (!active) {
        if (Math.abs(mx) > 10 && Math.abs(mx) > Math.abs(my) * 1.4) { active = true; cur.classList.add('swiping'); }
        else if (Math.abs(my) > 10) { cur = null; return; }
      }
      if (active) {
        dx = Math.min(0, mx);
        cur.style.transform = `translateX(${dx}px)`;
      }
    });

    function end() {
      if (!cur) return;
      const el = cur; const d = dx;
      el.classList.remove('swiping');
      el.style.transform = '';
      cur = null;
      if (d < -72) {
        const id = el.dataset.id;
        const e = Store.state.entries.find(x => x.id === id);
        el.classList.add('gone');
        setTimeout(() => {
          Store.removeEntry(id);
          toast('已删除', '撤销', () => { if (e) { Store.state.entries.push(e); Store.commit(); } });
        }, 180);
      }
    }
    day.addEventListener('pointerup', end);
    day.addEventListener('pointercancel', end);
    day.addEventListener('pointerleave', end);
  }

  global.UI = { init, renderAll, goDate, openOrganize, openPlace, openEditor, openBatch, openRhythmList, openRhythmEditor, openRule, openStats, openLog, openUrgency, openAction, openBlockLoad, openMods, openWeekly, openSearch, openTemplates, openExport, applyTheme, askActual, hideQBar, openAlmanac, panel, openSheet, closeSheets, toast, openSeal, openDayline, openShutdown, openAmbience, get view() { return view; } };
})(window);
