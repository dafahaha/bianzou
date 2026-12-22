/* ─────────────────────────────────────────────
   数据层 · 本地优先
   localStorage 持久化，无网络依赖，离线100%可用
   ───────────────────────────────────────────── */
(function (global) {
  'use strict';

  const KEY = 'bianzou.v1';

  const BLOCKS = [
    { id: 'dawn', name: '早',   from: '06:00', to: '09:00', hours: [6, 9] },
    { id: 'am',   name: '上午', from: '09:00', to: '12:00', hours: [9, 12] },
    { id: 'noon', name: '中午', from: '12:00', to: '14:00', hours: [12, 14] },
    { id: 'pm',   name: '下午', from: '14:00', to: '18:00', hours: [14, 18] },
    { id: 'eve',  name: '晚上', from: '18:00', to: '23:00', hours: [18, 23] }
  ];
  const BLOCK_MAP = Object.fromEntries(BLOCKS.map(b => [b.id, b]));

  const DEFAULTS = {
    notify: true,
    sound: true,
    dnd: false,
    dailyBrief: true,
    almanacOn: true,
    quietWeekend: false,
    rollTiming: 'open',     // open=当天摇 | pre=提前摇一周
    quietDates: [],
    deepseekKey: '',
    lastOpen: '',
    syncOn: false,
    syncUrl: '',
    focusScene: 'rain',
    focusBreath: true
  };

  let state = { v: 1, items: [], entries: [], settings: { ...DEFAULTS }, meta: {} };
  const listeners = [];
  let saveTimer = null;

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  /* ── 能力开关：功能先体验，觉得好就留着，不用就关 ── */
  const MODULES = [
    { id: 'now', name: '现在这一格', line: '今天只看眼下的前三件，不用扫全表', tier: '轻' },
    { id: 'one', name: '一次一件', line: '「现在」只放一件，做完再换', tier: '轻', dep: ['now'], off: true },
    { id: 'focus', name: '入静', line: '全屏只留一件，收起世界再做', tier: '轻', dep: ['now'] },
    { id: 'ambience', name: '环境声', line: '雨 / 炉火 / 风 / 夜 / 琴，合成的，不占流量', tier: '趣', dep: ['focus'] },
    { id: 'seal', name: '今日之印', line: '每天一枚印，完成多少印泥就多浓', tier: '趣' },
    { id: 'shutdown', name: '收摊', line: '晚上把没做完的安置好，第二天不背债', tier: '轻' },
    { id: 'dayline', name: '一天的流水', line: '一天画成一条墨线，能存成图', tier: '重' },
    { id: 'float', name: '挑日子', line: '只给紧急程度，它挑最空的那天', tier: '轻' },
    { id: 'tpl', name: '常用模板', line: '每天都要做的事，一点就录', tier: '轻' },
    { id: 'time', name: '预估与实际', line: '半小时一格，估完再对答案', tier: '轻' },
    { id: 'timer', name: '计时', line: '开始 / 停，真实时长自动记', tier: '轻', dep: ['time'] },
    { id: 'if', name: '如果…就…', line: '写一句触发条件，到点不用想', tier: '轻' },
    { id: 'mood', name: '状态打卡', line: '好 / 一般 / 差，差就少扛点', tier: '轻' },
    { id: 'load', name: '块容量', line: '这块排了多少分钟，塞不下就说', tier: '轻', dep: ['time'] },
    { id: 'stats', name: '统计与复盘', line: '每天多少、估得准不准、当时怎么想', tier: '重' },
    { id: 'weekly', name: '每周小报', line: '三行话，一分钟看完一周', tier: '重', dep: ['stats'] },
    { id: 'almanac', name: '择时', line: '时辰黄黑道，随机任务落位用得上', tier: '趣' },
    { id: 'ai', name: '大模型整理', line: '便签堆一键压成整理稿', tier: '重' },
    { id: 'aistep', name: 'AI 拆步', line: '卡住的时候，让它把这件事拆成三步', tier: '重', dep: ['ai'] },
    { id: 'sync', name: '同步', line: '手机和电脑同一份', tier: '重' }
  ];

  /* 三档阵型：先都开着体验，用顺了再往下收 */
  const PRESETS = [
    { id: 'full', name: '全套', line: '所有能力都开着，先体验', on: MODULES.filter(x => !x.off).map(x => x.id) },
    { id: 'daily', name: '日常', line: '只看现在、挑日子、用时与统计', on: ['now', 'float', 'time', 'timer', 'load', 'stats', 'mood'] },
    { id: 'bare', name: '只记事', line: '速记 + 五块 + 提醒，别的都不出现', on: [] }
  ];

  /* ── 持久化 ── */
  var lastErr = '';          /* 'corrupt' | 'quota' | '' —— 给 UI 一句人话 */
  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const p = JSON.parse(raw);
        if (!p || typeof p !== 'object') throw new Error('结构不对');
        state = {
          v: 1,
          items: Array.isArray(p.items) ? p.items : [],
          entries: Array.isArray(p.entries) ? p.entries : [],
          settings: { ...DEFAULTS, ...(p.settings || {}) },
          meta: p.meta || {}
        };
      }
    } catch (e) {
      /* 存盘坏了：先把原始内容原样另存一份，再空着起来。
         绝不覆盖——用户的历史哪怕读不出来，也得有机会捞回去。 */
      try {
        const raw = localStorage.getItem(KEY);
        if (raw) {
          localStorage.setItem(KEY + '.corrupt-' + Date.now(), raw);
          lastErr = 'corrupt';
        }
      } catch (e2) {}
      console.warn('读取失败，已另存原始数据', e);
    }
    return state;
  }

  function write() {
    const json = JSON.stringify(state);
    localStorage.setItem(KEY, json);
  }

  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 60);
  }

  function saveNow() {
    clearTimeout(saveTimer);
    try {
      write();
      return true;
    } catch (e) {
      lastErr = 'quota';
      console.error('保存失败', e);
      emit();
      return false;
    }
  }

  function lastError() { const v = lastErr; lastErr = ''; return v; }

  function emit() { listeners.forEach(fn => { try { fn(state); } catch (e) { console.error(e); } }); }

  /* 每次改动打上时间戳，同步时用它比谁新 */
  let DEV = null;
  function device() {
    if (DEV) return DEV;
    try { DEV = localStorage.getItem('bianzou.dev'); } catch (e) {}
    if (!DEV) { DEV = uid(); try { localStorage.setItem('bianzou.dev', DEV); } catch (e) {} }
    return DEV;
  }
  function touch() {
    state.meta = state.meta || {};
    /* 只增不减：对方时钟快一点也不会把本地的新改动压回去 */
    state.meta.updatedAt = Math.max(Date.now(), (Number(state.meta.updatedAt) || 0) + 1);
    state.meta.device = device();
  }
  function commit() { touch(); save(); emit(); }
  /* 自动生成的日子：存盘、刷新界面，但不打时间戳 —— 别把"新设备第一次同步"顶掉对方的数据 */
  function commitQuiet() { save(); emit(); }

  /* 从别处（另一台设备）取回整份数据：不重新打时间戳，免得来回推 */
  function applyRemote(doc) {
    if (!doc || !Array.isArray(doc.entries)) return false;
    const localS = state.settings || {};
    state = {
      v: 1,
      items: Array.isArray(doc.items) ? doc.items : [],
      entries: doc.entries,
      settings: { ...DEFAULTS, ...(doc.settings || {}) },
      meta: doc.meta || {}
    };
    state.settings.syncOn = localS.syncOn;
    state.settings.syncUrl = localS.syncUrl;
    saveNow(); emit();
    return true;
  }
  function sub(fn) { listeners.push(fn); }

  /* ── 条目 ── */
  function entriesOn(date) {
    return state.entries.filter(e => e.date === date);
  }
  function inbox() {
    return state.entries.filter(e => !e.date && !e.done);
  }
  function blockEntries(date, blockId) {
    return state.entries
      .filter(e => e.date === date && e.block === blockId)
      .sort((a, b) => (a.order || 0) - (b.order || 0));
  }

  function nextOrder(date, blockId) {
    const list = blockEntries(date, blockId);
    return list.length ? (list[list.length - 1].order || 0) + 1 : 0;
  }

  function makeEntry({ title, note, itemId, date, block, primary, est }) {
    return {
      id: uid(),
      itemId: itemId || null,
      title: (title || '').trim(),
      note: note || '',
      date: date || null,
      block: block || null,
      order: date && block ? nextOrder(date, block) : 0,
      done: false,
      primary: !!primary,
      est: est || null,
      actual: null,
      log: null,
      float: null,
      createdAt: Date.now()
    };
  }

  function addNote(title, note) {
    const e = makeEntry({ title, note });
    state.entries.push(e);
    commit();
    return e;
  }

  function placeEntry(id, date, blockId) {
    const e = state.entries.find(x => x.id === id);
    if (!e) return;
    if (e.date === date && e.block === blockId) return;
    if (e.date) e.postponed = (e.postponed || 0) + 1;
    e.date = date;
    e.block = blockId;
    e.order = nextOrder(date, blockId);
    commit();
  }

  function unplaceEntry(id) {
    const e = state.entries.find(x => x.id === id);
    if (!e) return;
    e.date = null; e.block = null; e.order = 0;
    commit();
  }

  function toggleDone(id) {
    const e = state.entries.find(x => x.id === id);
    if (!e) return;
    e.done = !e.done;
    e.doneAt = e.done ? Date.now() : null;
    commit();
  }

  function removeEntry(id) {
    state.entries = state.entries.filter(e => e.id !== id);
    commit();
  }

  function updateEntry(id, patch) {
    const e = state.entries.find(x => x.id === id);
    if (!e) return;
    Object.assign(e, patch);
    commit();
  }

  function reorder(date, blockId, orderedIds) {
    orderedIds.forEach((id, i) => {
      const e = state.entries.find(x => x.id === id);
      if (e) e.order = i;
    });
    commit();
  }

  /* ── 任务定义（节奏/随机） ── */
  function addItem(data) {
    const it = {
      id: uid(),
      title: '',
      note: '',
      mode: 'rhythm',
      block: 'am',
      rhythm: null,
      random: null,
      rolls: {},
      archived: false,
      createdAt: Date.now(),
      ...data
    };
    state.items.push(it);
    commit();
    return it;
  }

  function updateItem(id, patch) {
    const it = state.items.find(x => x.id === id);
    if (!it) return;
    Object.assign(it, patch);
    commit();
  }

  function removeItem(id) {
    state.items = state.items.filter(x => x.id !== id);
    state.entries = state.entries.filter(e => e.itemId !== id);
    commit();
  }

  /* ── 整条规则：改名 / 换块 / 跳过一次 / 暂停 / 未来计数 ── */

  /* 改规则本身，并把今天及以后没做完的实例一起改（不用一条条改） */
  function applyRule(id, patch) {
    const it = state.items.find(x => x.id === id);
    if (!it) return;
    const today = D.today();
    if (patch.title != null) it.title = patch.title;
    if (patch.block != null) {
      it.block = patch.block;
      if (it.rhythm) it.rhythm.block = patch.block;
    }
    if (patch.note != null) it.note = patch.note;
    state.entries.forEach(e => {
      if (e.itemId !== id || e.done) return;
      if (!e.date || e.date < today) return;
      if (patch.title != null) e.title = patch.title;
      if (patch.block != null) e.block = patch.block;
      if (patch.note != null) e.note = patch.note;
    });
    commit();
  }

  /* 只跳过这一次：记下这一天，别又长出来 */
  function skipDate(itemId, date) {
    const it = state.items.find(x => x.id === itemId);
    if (!it) return;
    it.skip = it.skip || [];
    if (!it.skip.includes(date)) it.skip.push(date);
    state.entries = state.entries.filter(e => !(e.itemId === itemId && e.date === date && !e.done));
    if (it.rolls && it.rolls[date]) delete it.rolls[date];
    commit();
  }

  /* 暂停 / 启用：整条规则先歇着，历史留着 */
  function pauseItem(id) {
    const it = state.items.find(x => x.id === id);
    if (!it) return;
    it.paused = true;
    const today = D.today();
    state.entries = state.entries.filter(e => !(e.itemId === id && e.date && e.date >= today && !e.done));
    commit();
  }

  function resumeItem(id) {
    const it = state.items.find(x => x.id === id);
    if (!it) return;
    it.paused = false;
    if (it.rhythm) it.rhythm.anchor = D.today();
    commit();
    ensureDays(D.today(), 15);
  }

  /* 这条规则今天及以后还管着几件 */
  function futureCount(id, days) {
    const today = D.today();
    let n = 0;
    for (const e of state.entries) {
      if (e.itemId !== id || e.done || !e.date) continue;
      if (e.date < today) continue;
      if (days && e.date >= D.addDays(today, days)) continue;
      n++;
    }
    return n;
  }

  function items() { return state.items.filter(i => !i.archived); }

  /* ── 随机任务：摇 -- */
  const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'];
  function weekStart(date) {
    const d = D.parse(date);
    const w = (d.getDay() + 6) % 7; // 周一=0
    d.setDate(d.getDate() - w);
    return D.toStr(d);
  }

  function candidatesInWeek(ws) {
    return [0, 1, 2, 3, 4, 5, 6].map(i => D.addDays(ws, i));
  }

  function poolIds(item) {
    const p = (item.random && item.random.pool) || [];
    return p.length ? p : [item.block || 'am'];
  }

  function rollOne(item, dates, used) {
    const pool = poolIds(item);
    const method = (item.random && item.random.method) || 'dice';
    if (method === 'almanac' && global.Almanac) {
      let best = null;
      for (const d of dates) {
        for (const b of pool) {
          const key = d + '|' + b;
          if (used.has(key)) continue;
          const s = Almanac.blockScore(d, b);
          if (!best || s.score > best.score) best = { date: d, blockId: b, score: s.score, why: s };
        }
      }
      return best;
    }
    const avail = [];
    for (const d of dates) for (const b of pool) {
      if (!used.has(d + '|' + b)) avail.push({ date: d, blockId: b });
    }
    if (!avail.length) return null;
    return avail[Math.floor(Math.random() * avail.length)];
  }

  function ensureRolls(item, date) {
    const ws = weekStart(date);
    item.rolls = item.rolls || {};
    if (item.rolls.__week === ws) return;
    /* 清掉过期的一周 */
    const fresh = {};
    const perWeek = Math.max(1, Math.min(7, (item.random && item.random.perWeek) || 1));
    const dates = candidatesInWeek(ws);
    const used = new Set();        // date|block
    const usedDates = new Set();   // 一天只落一次，散开在一周里
    for (let i = 0; i < perWeek; i++) {
      const avail = dates.filter(d => !usedDates.has(d));
      if (!avail.length) break;
      const pick = rollOne(item, avail, used);
      if (!pick) break;
      used.add(pick.date + '|' + pick.blockId);
      usedDates.add(pick.date);
      fresh[pick.date] = pick.blockId;
      (fresh.__why = fresh.__why || {})[pick.date] = pick.score || 0;
    }
    fresh.__week = ws;
    item.rolls = fresh;
  }

  function reroll(item, date) {
    const ws = weekStart(date);
    item.rolls = {};
    ensureRolls(item, date);
    commit();
  }

  /* ── 每日生成 ── */
  function ensureDay(date) {
    let changed = false;

    /* 节奏任务 */
    for (const it of items()) {
      if (it.mode !== 'rhythm' || !it.rhythm) continue;
      if (it.paused) continue;
      if (it.endDay && date > it.endDay) continue;
      if ((it.skip || []).includes(date)) continue;
      if (!Rhythm.hits(it, date)) continue;
      const exists = state.entries.some(e => e.itemId === it.id && e.date === date);
      if (!exists) {
        state.entries.push(makeEntry({
          title: it.title, note: it.note, itemId: it.id,
          date, block: it.block || 'am', est: it.est || null
        }));
        changed = true;
      }
    }

    /* 随机任务 */
    for (const it of items()) {
      if (it.mode !== 'random' || !it.random) continue;
      if (it.paused) continue;
      if ((it.skip || []).includes(date)) continue;
      ensureRolls(it, date);
      const b = it.rolls && it.rolls[date];
      if (!b) continue;
      const exists = state.entries.some(e => e.itemId === it.id && e.date === date);
      if (!exists) {
        state.entries.push(makeEntry({
          title: it.title, note: it.note, itemId: it.id,
          date, block: b, est: it.est || null
        }));
        changed = true;
      }
    }

    if (changed) commitQuiet();
    return changed;
  }

  /* 一次铺开未来 n 天 */
  function ensureDays(from, n) {
    let changed = false;
    for (let i = 0; i < n; i++) {
      if (ensureDay(D.addDays(from, i))) changed = true;
    }
    return changed;
  }

  /* ── 用时与记录 ── */
  function setEst(id, mins) {
    const e = state.entries.find(x => x.id === id);
    if (!e) return;
    e.est = mins ? Math.max(0, Math.round(mins)) : null;
    commit();
  }
  function setActual(id, mins) {
    const e = state.entries.find(x => x.id === id);
    if (!e) return;
    e.actual = mins ? Math.max(0, Math.round(mins)) : null;
    commit();
  }
  function addLog(id, patch) {
    const e = state.entries.find(x => x.id === id);
    if (!e) return;
    e.log = { ...(e.log || {}), ...patch, at: Date.now() };
    commit();
  }

  /* ── 择日：在一个窗口里挑最空的那天（不替你决定哪天，只挑轻的） ── */
  function dayLoad(date) {
    const list = entriesOn(date).filter(e => !e.done);
    let mins = 0;
    for (const e of list) mins += (e.est || 30);
    return { n: list.length, mins };
  }

  function placeFloat(id, days, block) {
    const e = state.entries.find(x => x.id === id);
    if (!e) return { date: null };
    const today = D.today();
    const span = Math.max(1, Math.min(60, Math.round(days || 3)));
    const cands = [];
    for (let i = 0; i < span; i++) {
      const d = D.addDays(today, i);
      cands.push({ d, w: dayLoad(d).n + dayLoad(d).mins / 120 });
    }
    const min = Math.min(...cands.map(c => c.w));
    /* 和"最空"差不多的那天都算候选，随机挑 —— 别每天都塞到同一格 */
    const light = cands.filter(c => c.w <= min + 0.34);
    const pick = light[Math.floor(Math.random() * light.length)] || cands[0];
    e.float = { days: span, due: D.addDays(today, span - 1), picked: pick.d, at: Date.now() };
    e.date = pick.d;
    e.block = block || e.block || 'pm';
    e.order = nextOrder(e.date, e.block);
    commit();
    return { date: e.date, block: e.block, days: span };
  }

  /* ── 统计 ── */
  function stats(from, to) {
    const days = [];
    let cur = from, guard = 0;
    while (cur <= to && guard++ < 400) {
      const list = entriesOn(cur).filter(e => !e.dropped);   /* 放下的不算进这一天 */
      const done = list.filter(e => e.done);
      days.push({
        date: cur,
        total: list.length,
        done: done.length,
        est: list.reduce((a, e) => a + (e.est || 0), 0),
        actual: done.reduce((a, e) => a + (e.actual || 0), 0),
        doneEst: done.reduce((a, e) => a + (e.est || 0), 0)
      });
      cur = D.addDays(cur, 1);
    }
    const total = days.reduce((a, d) => a + d.total, 0);
    const done = days.reduce((a, d) => a + d.done, 0);
    const est = days.reduce((a, d) => a + d.est, 0);
    const actual = days.reduce((a, d) => a + d.actual, 0);
    const doneEst = days.reduce((a, d) => a + d.doneEst, 0);
    const byBlock = {};
    BLOCKS.forEach(b => { byBlock[b.id] = { total: 0, done: 0 }; });
    state.entries.forEach(e => {
      if (!e.date || e.date < from || e.date > to || e.dropped) return;
      const k = e.block || 'am';
      byBlock[k] = byBlock[k] || { total: 0, done: 0 };
      byBlock[k].total++;
      if (e.done) byBlock[k].done++;
    });
    const logCount = state.entries.filter(e => e.date >= from && e.date <= to && e.log && (e.log.text || (e.log.tags || []).length)).length;
    return { days, total, done, est, actual, doneEst, byBlock, logCount };
  }

  /* 未来 n 天负载（给"择日"和"未来一览"看） */
  function loadAhead(n) {
    const out = [];
    for (let i = 0; i < n; i++) {
      const d = D.addDays(D.today(), i);
      const l = dayLoad(d);
      out.push({ date: d, n: l.n, mins: l.mins });
    }
    return out;
  }

  /* 有记录的那些（复盘用） */
  function logsBetween(from, to) {
    return state.entries
      .filter(e => e.date && e.date >= from && e.date <= to && e.log && (e.log.text || (e.log.tags || []).length && (e.log.tags || []).length))
      .sort((a, b) => (a.date + a.block).localeCompare(b.date + b.block));
  }

  /* ── 计时：点了"开始"才算时间，比事后回忆准 ── */
  function timer() {
    const t = state.meta && state.meta.timer;
    return t && state.entries.some(e => e.id === t.id) ? t : null;
  }
  function startTimer(id) {
    state.meta = state.meta || {};
    state.meta.timer = { id, at: Date.now() };
    commit();
  }
  function stopTimer() {
    const t = timer();
    if (!t) return 0;
    const mins = Math.max(1, Math.round((Date.now() - t.at) / 60000));
    const e = state.entries.find(x => x.id === t.id);
    if (e) e.actual = mins;
    state.meta.timer = null;
    commit();
    return mins;
  }
  function cancelTimer() {
    state.meta = state.meta || {};
    state.meta.timer = null;
    commit();
  }

  /* ── 状态：每天一下，用来找规律 ── */
  function setMood(date, v) {
    state.meta = state.meta || {};
    state.meta.moods = state.meta.moods || {};
    if (v) state.meta.moods[date] = v; else delete state.meta.moods[date];
    commit();
  }
  function moodOf(date) {
    return (state.meta && state.meta.moods && state.meta.moods[date]) || 0;
  }

  /* ── 预估校准：同类任务你平均多用/省多少 ── */
  function estRatio() {
    const now = Date.now();
    const rs = state.entries
      .filter(e => e.est && e.actual && e.done && e.actual > 0 && e.est >= 15)
      .filter(e => !e.doneAt || now - e.doneAt < 90 * 864e5)
      .map(e => e.actual / e.est)
      .sort((a, b) => a - b);
    if (rs.length < 5) return null;
    return Math.round(rs[Math.floor(rs.length / 2)] * 100) / 100;
  }

  /* 这一块排了多少分钟 */
  function blockLoad(date, blockId) {
    const list = blockEntries(date, blockId).filter(e => !e.done);
    let mins = 0;
    list.forEach(e => { mins += (e.est || 30); });
    return { n: list.length, mins };
  }

  /* 交不动了：只留 n 件，其余摊到后几天最空的地方 */
  function keepTop(date, blockId, keep, spreadDays) {
    const list = blockEntries(date, blockId).filter(e => !e.done);
    const drop = list.slice(keep);
    drop.forEach(e => {
      const span = spreadDays || 3;
      const cands = [];
      for (let i = 1; i <= span; i++) {
        const d = D.addDays(date, i);
        const l = dayLoad(d);
        cands.push({ d, w: l.n + l.mins / 120 });
      }
      const min = Math.min(...cands.map(c => c.w));
      const light = cands.filter(c => c.w <= min + 0.34);
      const pick = light[Math.floor(Math.random() * light.length)] || cands[0];
      e.date = pick.d;
      e.block = e.block || 'am';
      e.order = nextOrder(e.date, e.block);
    });
    commit();
    return drop.length;
  }

  /* 今天状态不行：每块只留 keep 件，其余摊到后几天 */
  function spreadDay(date, keep, days) {
    const span = days || 3;
    let moved = 0;
    for (const b of BLOCKS) {
      const list = blockEntries(date, b.id).filter(e => !e.done);
      list.slice(keep || 2).forEach(e => {
        const cands = [];
        for (let i = 1; i <= span; i++) {
          const d = D.addDays(date, i);
          const l = dayLoad(d);
          cands.push({ d, w: l.n + l.mins / 120 });
        }
        const min = Math.min(...cands.map(c => c.w));
        const light = cands.filter(c => c.w <= min + 0.34);
        const pick = light[Math.floor(Math.random() * light.length)] || cands[0];
        e.date = pick.d;
        e.order = nextOrder(e.date, e.block);
        moved++;
      });
    }
    if (moved) commit();
    return moved;
  }

  /* ── 认知度量：从打开到第一件完成，隔了多久（启动摩擦） ── */
  function markOpen(date) {
    state.meta = state.meta || {};
    const m = state.meta.met = state.meta.met || {};
    const d = m[date] || (m[date] = {});
    if (!d.openAt) { d.openAt = Date.now(); commit(); }
  }
  function markFirstDone(date) {
    state.meta = state.meta || {};
    const m = state.meta.met = state.meta.met || {};
    const d = m[date];
    if (d && d.openAt && !d.firstDoneAt) {
      d.firstDoneAt = Date.now();
      commit();
    }
  }
  function dayLag(date) {
    const d = state.meta && state.meta.met && state.meta.met[date];
    if (!d || !d.openAt || !d.firstDoneAt) return null;
    return Math.max(0, Math.round((d.firstDoneAt - d.openAt) / 60000));
  }
  /* 最近 n 天「打开 → 第一件事勾掉」的中位数：越小说明越好启动 */
  function activation(days) {
    const span = days || 14;
    const out = [];
    for (let i = 0; i < span; i++) {
      const v = dayLag(D.addDays(D.today(), -i));
      if (v !== null) out.push(v);
    }
    if (!out.length) return null;
    out.sort((a, b) => a - b);
    return { n: out.length, mins: out[Math.floor((out.length - 1) / 2)] };
  }

  /* 变奏链条上漏掉的日子（过去 n 天，含没做的） */
  function chainGaps(itemId, days) {
    const it = items().find(x => x.id === itemId);
    if (!it) return [];
    const span = days || 7;
    const out = [];
    for (let i = span; i >= 1; i--) {
      const d = D.addDays(D.today(), -i);
      if ((it.skip || []).includes(d)) continue;
      if (!Rhythm.hits(it, d)) continue;
      const hit = state.entries.find(e => e.itemId === itemId && e.date === d && e.done);
      if (!hit) out.push(d);
    }
    return out;
  }

  /* 预估校准系数：样本不足按 1 算 */
  function calib() {
    const r = estRatio();
    return r || 1;
  }

  /* 加上校准之后的块负载：塞不下是按"你实际会花的时间"算的 */
  function blockLoadCal(date, blockId) {
    const raw = blockLoad(date, blockId);
    const k = calib();
    return { n: raw.n, mins: raw.mins, cal: Math.round(raw.mins * k), k };
  }

  /* ── 撤销：只保留最近一次破坏性操作 ── */
  let lastSnap = null;
  function snap(label) {
    lastSnap = {
      label: label || '刚才那步',
      at: Date.now(),
      entries: JSON.parse(JSON.stringify(state.entries)),
      items: JSON.parse(JSON.stringify(state.items))
    };
  }
  function undoLast() {
    if (!lastSnap) return null;
    state.entries = lastSnap.entries;
    state.items = lastSnap.items;
    const l = lastSnap.label;
    lastSnap = null;
    commit();
    return l;
  }
  function canUndo() { return !!lastSnap; }

  /* ── 常用模板：一句话存下来，下次一下点进去 ── */
  function templates() {
    return (state.settings.templates || []).slice();
  }
  function addTemplate(t) {
    if (!t || !t.title) return;
    const list = templates().filter(x => x.title !== t.title);
    list.push({ title: t.title.trim(), block: t.block || 'am', est: t.est || 0 });
    state.settings.templates = list.slice(-8);
    commit();
  }
  function removeTemplate(title) {
    state.settings.templates = templates().filter(x => x.title !== title);
    commit();
  }
  function useTemplate(title, date) {
    const t = templates().find(x => x.title === title);
    if (!t) return null;
    const e = addNote(t.title);
    placeEntry(e.id, date || D.today(), t.block);
    if (t.est) setEst(e.id, t.est);
    return e;
  }

  /* ── 子步骤：大任务拆小，只做第一步 ── */
  function setSteps(id, lines) {
    const e = state.entries.find(x => x.id === id);
    if (!e) return;
    const arr = (lines || []).map(s => String(s).trim()).filter(Boolean);
    const old = e.steps || [];
    e.steps = arr.map(t => {
      const hit = old.find(o => o.t === t);
      return { t, done: hit ? !!hit.done : false };
    });
    commit();
  }
  function toggleStep(id, i) {
    const e = state.entries.find(x => x.id === id);
    if (!e || !e.steps || !e.steps[i]) return;
    e.steps[i].done = !e.steps[i].done;
    if (e.steps.every(s => s.done)) { /* 全做完不自动收口，交给人 */ }
    commit();
  }
  function firstOpenStep(e) {
    if (!e || !e.steps) return '';
    const s = e.steps.find(x => !x.done);
    return s ? s.t : '';
  }

  /* ── 高效时段：你一般在几点把事情做完 ── */
  function hourStats(days) {
    const span = days || 30;
    const from = D.addDays(D.today(), -(span - 1));
    const buckets = new Array(24).fill(0);
    let n = 0;
    state.entries.forEach(e => {
      if (!e.done || !e.doneAt) return;
      if (!e.date || e.date < from) return;
      const h = new Date(e.doneAt).getHours();
      buckets[h]++;
      n++;
    });
    let best = -1, bestN = 0;
    buckets.forEach((c, h) => { if (c > bestN) { bestN = c; best = h; } });
    return { buckets, n, bestHour: bestN ? best : null, bestN };
  }

  /* ── 导出：Markdown / CSV / 日历 ── */
  function mdText(from, to) {
    const a = from || D.addDays(D.today(), -7), b = to || D.addDays(D.today(), 7);
    const out = ['# 变奏 · ' + a + ' → ' + b, ''];
    for (let d = a; d <= b; d = D.addDays(d, 1)) {
      const list = entriesOn(d);
      if (!list.length) continue;
      const c = D.cnDate(d);
      out.push('## ' + c.m + '月' + c.d + '日 · ' + c.w);
      BLOCKS.forEach(bk => {
        const sub = list.filter(e => e.block === bk.id);
        if (!sub.length) return;
        out.push('**' + bk.name + '**');
        sub.forEach(e => {
          out.push('- ' + (e.done ? '[x] ' : '[ ] ') + e.title + (e.est ? '（估 ' + Math.round(e.est) + ' 分）' : '') + (e.actual ? ' 实 ' + Math.round(e.actual) + ' 分' : ''));
          if (e.note) out.push('  - ' + e.note);
          if (e.log && e.log.text) out.push('  - 记录：' + e.log.text);
        });
      });
      out.push('');
    }
    return out.join('\n');
  }
  function csvText(from, to) {
    const a = from || D.addDays(D.today(), -30), b = to || D.addDays(D.today(), 7);
    const rows = [['日期', '时段', '标题', '完成', '预估分钟', '实际分钟', '记录', '耗时']];
    for (let d = a; d <= b; d = D.addDays(d, 1)) {
      entriesOn(d).forEach(e => {
        rows.push([
          d,
          (BLOCK_MAP[e.block] || {}).name || '',
          e.title,
          e.done ? '是' : '否',
          e.est || '',
          e.actual || '',
          (e.log && e.log.text) || '',
          (e.log && (e.log.tags || []).length) ? e.log.tags.join('/') : ''
        ]);
      });
    }
    return rows.map(r => r.map(x => '"' + String(x).replace(/"/g, '""') + '"').join(',')).join('\r\n');
  }
  /* 把未来几天排好的事写进系统日历：到点由系统闹钟响，绕开浏览器后台限制 */
  function icsText(days) {
    const span = days || 7;
    const pad = n => (n < 10 ? '0' + n : '' + n);
    const stamp = dt => '' + dt.getFullYear() + pad(dt.getMonth() + 1) + pad(dt.getDate()) + 'T' + pad(dt.getHours()) + pad(dt.getMinutes()) + '00';
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//bianzou//CN', 'CALSCALE:GREGORIAN'];
    for (let i = 0; i < span; i++) {
      const d = D.addDays(D.today(), i);
      entriesOn(d).filter(e => !e.done).forEach(e => {
        const b = blockOf(e.block);
        const sp = b.from.split(':'), ep = b.to.split(':');
        const s = new Date(d); s.setHours(+sp[0], +sp[1], 0, 0);
        const en = new Date(d); en.setHours(+ep[0], +ep[1], 0, 0);
        lines.push('BEGIN:VEVENT');
        lines.push('UID:' + e.id + '@bianzou');
        lines.push('DTSTAMP:' + stamp(new Date()));
        lines.push('DTSTART:' + stamp(s));
        lines.push('DTEND:' + stamp(en));
        lines.push('SUMMARY:' + e.title.replace(/[,;]/g, ' '));
        lines.push('BEGIN:VALARM');
        lines.push('TRIGGER:-PT5M');
        lines.push('ACTION:DISPLAY');
        lines.push('DESCRIPTION:' + e.title.replace(/[,;]/g, ' '));
        lines.push('END:VALARM');
        lines.push('END:VEVENT');
      });
    }
    lines.push('END:VCALENDAR');
    return lines.join('\r\n');
  }

  /* ── 搜：标题、备注、记录 ── */
  function search(q) {
    const s = (q || '').trim();
    if (!s) return [];
    const low = s.toLowerCase();
    const out = [];
    state.entries.forEach(e => {
      const inTitle = (e.title || '').toLowerCase().indexOf(low) >= 0;
      const inNote = (e.note || '').toLowerCase().indexOf(low) >= 0;
      const inLog = (e.log && e.log.text || '').toLowerCase().indexOf(low) >= 0;
      const inStep = (e.steps || []).some(s => (s.t || '').toLowerCase().indexOf(low) >= 0);
      if (!inTitle && !inNote && !inLog && !inStep) return;
      out.push({ e, where: inTitle ? '标题' : inStep ? '拆的步' : inNote ? '备注' : '记录' });
    });
    out.sort((a, b) => (b.e.date || '').localeCompare(a.e.date || ''));
    return out.slice(0, 60);
  }

  /* ── 设置 ── */
  function set(key, val) {
    state.settings[key] = val;
    commit();
  }
  function setting(key) { return state.settings[key]; }

  /* ── 能力开关 ── */
  function mods() {
    const m = state.settings.mods;
    const out = {};
    for (const x of MODULES) out[x.id] = m ? m[x.id] !== false : !x.off;
    return out;
  }
  function modOn(id) { return mods()[id] !== false; }
  function setMod(id, on) {
    const cur = mods();
    cur[id] = !!on;
    if (on) {
      const def = MODULES.find(x => x.id === id);
      if (def && def.dep) def.dep.forEach(d => { cur[d] = true; });
    } else {
      let changed = true;
      while (changed) {
        changed = false;
        for (const x of MODULES) {
          if (cur[x.id] && x.dep && x.dep.some(d => !cur[d])) { cur[x.id] = false; changed = true; }
        }
      }
    }
    state.settings.mods = cur;
    commit();
  }
  function applyPreset(pid) {
    const p = PRESETS.find(x => x.id === pid);
    if (!p) return;
    const out = {};
    for (const x of MODULES) out[x.id] = p.on.indexOf(x.id) >= 0;
    state.settings.mods = out;
    commit();
  }
  function presetOf() {
    const cur = mods();
    const hit = PRESETS.filter(p => MODULES.every(x => cur[x.id] === (p.on.indexOf(x.id) >= 0)));
    return hit.length ? hit[0].id : '';
  }

  /* ── 导出 / 导入 ── */
  function exportJSON() {
    return JSON.stringify({ ...state, exportedAt: new Date().toISOString() }, null, 2);
  }
  function importJSON(text) {
    const p = JSON.parse(text);
    if (!p || !Array.isArray(p.entries)) throw new Error('格式不对');
    state.items = p.items || [];
    state.entries = p.entries;
    state.settings = { ...DEFAULTS, ...(p.settings || {}) };
    saveNow(); emit();
  }
  function wipe() {
    state = { v: 1, items: [], entries: [], settings: { ...DEFAULTS }, meta: {} };
    saveNow(); emit();
  }

  /* ── 算法辅助：最早/最晚 ── */
  function blockOf(id) { return BLOCK_MAP[id] || BLOCK_MAP.am; }

  /* 完成口径要分清三件事：真做完 / 主动放下 / 还欠着。
     放下的不算「做完」，但也不该被当成负债压在人身上。 */
  function dayStats(date) {
    const list = entriesOn(date);
    const done = list.filter(e => e.done && !e.dropped).length;
    const dropped = list.filter(e => e.done && e.dropped).length;
    return {
      total: list.length,
      done,
      dropped,
      open: list.filter(e => !e.done).length
    };
  }

  global.Store = {
    KEY, BLOCKS, BLOCK_MAP, WEEKDAYS,
    load, save, saveNow, lastError, sub, commit, device, applyRemote,
    entriesOn, inbox, blockEntries, dayStats,
    addNote, placeEntry, unplaceEntry, toggleDone, removeEntry, updateEntry, reorder,
    addItem, updateItem, removeItem, items,
    applyRule, skipDate, pauseItem, resumeItem, futureCount,
    setEst, setActual, addLog, placeFloat, dayLoad, loadAhead, stats, logsBetween,
    timer, startTimer, stopTimer, cancelTimer, setMood, moodOf, estRatio, blockLoad, keepTop, spreadDay,
    MODULES, PRESETS, mods, modOn, setMod, applyPreset, presetOf,
    markOpen, markFirstDone, dayLag, activation, chainGaps, calib, blockLoadCal,
    snap, undoLast, canUndo, templates, addTemplate, removeTemplate, useTemplate,
    setSteps, toggleStep, firstOpenStep, hourStats, mdText, csvText, icsText, search,
    ensureDay, ensureDays, ensureRolls, reroll, weekStart, poolIds,
    set, setting, blockOf,
    exportJSON, importJSON, wipe,
    get state() { return state; }
  };
})(window);
