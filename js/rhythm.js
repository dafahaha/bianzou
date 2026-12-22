/* ─────────────────────────────────────────────
   节奏器 · 变奏的核心
   三种节奏统一为「周期 L + 偏移集合」的数学形式：
     interval  每 N 天        → L=N,  offsets=[0]
     sequence  间隔序列 1,3,2,4 → L=sum, offsets=累计和
     cycle     手点日子        → L=N,  offsets=点中的格子
   命中判断 O(1)，改节奏即时生效，不需要遍历日历。
   ───────────────────────────────────────────── */
(function (global) {
  'use strict';

  /* ── 日期工具 ── */
  function pad(n) { return String(n).padStart(2, '0'); }
  function toStr(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parse(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
  function today() { return toStr(new Date()); }
  function addDays(s, n) { const d = parse(s); d.setDate(d.getDate() + n); return toStr(d); }
  function diffDays(a, b) { // b - a
    return Math.round((parse(b) - parse(a)) / 86400000);
  }
  const WEEK = ['日', '一', '二', '三', '四', '五', '六'];
  function weekday(s) { return WEEK[parse(s).getDay()]; }
  function cnDate(s) {
    const d = parse(s);
    return { m: d.getMonth() + 1, d: d.getDate(), w: WEEK[d.getDay()] };
  }
  function isWeekend(s) { const w = parse(s).getDay(); return w === 0 || w === 6; }

  const D = { pad, toStr, parse, today, addDays, diffDays, weekday, cnDate, isWeekend, WEEK };

  /* ── 节奏 → 数学形式 ── */
  function normalize(r) {
    if (!r) return null;
    let L = 1, offsets = [0];
    let anchor = r.anchor || today();

    if (r.type === 'interval') {
      L = Math.max(1, Math.round(r.interval || 1));
      offsets = [0];
    } else if (r.type === 'sequence') {
      const seq = (r.seq || []).map(x => Math.max(1, Math.round(x))).filter(x => x > 0);
      if (!seq.length) return null;
      L = seq.reduce((a, b) => a + b, 0);
      offsets = [0];
      let acc = 0;
      for (let i = 0; i < seq.length - 1; i++) {
        acc += seq[i];
        offsets.push(acc);
      }
    } else if (r.type === 'cycle') {
      L = Math.max(1, Math.round(r.cycleLen || 7));
      offsets = [...new Set((r.offsets || [0]).map(x => ((x % L) + L) % L))].sort((a, b) => a - b);
      /* 7 天轮：偏移量按"周几"理解，锚点对齐到该周周一 */
      if (L === 7) {
        const d = parse(anchor);
        const w = (d.getDay() + 6) % 7;
        d.setDate(d.getDate() - w);
        anchor = toStr(d);
      }
    }
    return { L, offsets, anchor, type: r.type };
  }

  /* 某天是否命中 */
  function hits(item, dateStr) {
    const n = normalize(item.rhythm);
    if (!n) return false;
    const d = diffDays(n.anchor, dateStr);
    if (d < 0) return false;
    return n.offsets.indexOf(d % n.L) !== -1;
  }

  /* 从某日起，接下来 n 次命中的日期 */
  function upcoming(item, fromDate, n) {
    const norm = normalize(item.rhythm);
    if (!norm) return [];
    const out = [];
    let cur = diffDays(norm.anchor, fromDate) < 0 ? norm.anchor : fromDate;
    let guard = 0;
    while (out.length < n && guard < 4000) {
      const d = diffDays(norm.anchor, cur);
      if (d >= 0 && norm.offsets.indexOf(d % norm.L) !== -1) out.push(cur);
      cur = addDays(cur, 1);
      guard++;
    }
    return out;
  }

  /* 从一个序列算出可读描述 */
  function describeSeq(seq) {
    const s = (seq || []).filter(x => x > 0);
    if (!s.length) return '';
    const L = s.reduce((a, b) => a + b, 0);
    return `每 ${L} 天一轮，共 ${s.length} 次`;
  }

  function describe(item) {
    const r = item.rhythm;
    if (!r) return '';
    if (r.type === 'interval') return r.interval === 1 ? '每天' : `每 ${r.interval} 天`;
    if (r.type === 'sequence') return `变奏 ${(r.seq || []).join('·')}`;
    if (r.type === 'cycle') {
      const off = (r.offsets || []).slice().sort((a, b) => a - b);
      if (r.cycleLen === 7 && off.join() === '0,1,2,3,4') return '工作日';
      if (r.cycleLen === 7 && off.join() === '5,6') return '周末';
      if (r.cycleLen === 7) return '周' + off.map(i => '一二三四五六日'[i]).join('·');
      return `${r.cycleLen} 天轮 ${off.length} 次`;
    }
    return '';
  }

  /* 手点周期 → 拼出完整的一轮日期（给预览用） */
  function cycleDates(anchor, L, offsets) {
    const out = [];
    for (let i = 0; i < L; i++) out.push({ date: addDays(anchor, i), on: offsets.indexOf(i) !== -1 });
    return out;
  }

  /* 把一段"人话"解析成序列：支持 "1,3,2,4" "1 3 2 4" "隔1天隔3天" */
  function parseSeq(text) {
    if (!text) return [];
    const nums = String(text).match(/\d+/g);
    if (!nums) return [];
    return nums.map(Number).filter(n => n > 0 && n < 366);
  }

  global.D = D;
  global.Rhythm = { normalize, hits, upcoming, describe, describeSeq, cycleDates, parseSeq };
})(window);
