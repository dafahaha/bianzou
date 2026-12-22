/* ─────────────────────────────────────────────
   择时算法 · 传统历法内核
   纯本地推算，不联网、不依赖数据表
   包含：日干支 / 年干支 / 月建(节气) / 建除十二神 / 十二时辰黄黑道
   说明：节气采用寿星公式近似（±1日），用于趣味择时足够。
   ───────────────────────────────────────────── */
(function (global) {
  'use strict';

  const GAN = ['甲','乙','丙','丁','戊','己','庚','辛','壬','癸'];
  const ZHI = ['子','丑','寅','卯','辰','巳','午','未','申','酉','戌','亥'];

  /* 五块时间 → 对应时辰（子=0） */
  const BLOCK_BRANCHES = {
    dawn:  [3, 4],      // 卯 辰 → 早 06:00-09:00
    am:    [5],         // 巳      → 上午 09:00-12:00
    noon:  [6],         // 午      → 中午 12:00-14:00
    pm:    [8, 9],      // 申 酉   → 下午 14:00-18:00
    eve:   [10, 11]     // 戌 亥   → 晚上 18:00-23:00
  };

  /* 十二神（黄黑道），按顺序轮转 */
  const GODS = [
    { n:'青龙', lucky:true,  d:'诸事顺遂，宜谋为' },
    { n:'明堂', lucky:true,  d:'宜见贵、议事、求财' },
    { n:'天刑', lucky:false, d:'慎争讼，不宜动土' },
    { n:'朱雀', lucky:false, d:'防口舌，不宜签约' },
    { n:'金匮', lucky:true,  d:'宜纳财、置物、收藏' },
    { n:'天德', lucky:true,  d:'福德之日，宜祈福行善' },
    { n:'白虎', lucky:false, d:'忌远行，宜静守' },
    { n:'玉堂', lucky:true,  d:'宜文书、求学、会友' },
    { n:'天牢', lucky:false, d:'事宜守成，不宜开创' },
    { n:'玄武', lucky:false, d:'防暗昧、遗失，宜谨慎' },
    { n:'司命', lucky:true,  d:'宜祭祀、安宅、养身' },
    { n:'勾陈', lucky:false, d:'忌争执，宜缓不宜急' }
  ];

  /* 青龙所临时辰（按日支） */
  const QINGLONG_START = [8, 10, 0, 2, 4, 6, 8, 10, 0, 2, 4, 6];

  /* 建除十二神 */
  const JIANCHU = [
    { n:'建', s: 1.0, d:'宜出行、上任、见贵' },
    { n:'除', s: 1.0, d:'宜除旧、扫舍、疗病' },
    { n:'满', s: 0.5, d:'宜祭祀、结亲，忌服药' },
    { n:'平', s: 0.0, d:'宜修整、平治，忌大事' },
    { n:'定', s: 1.0, d:'宜安床、议约、定盟' },
    { n:'执', s: 0.0, d:'宜执捉、修造，忌搬迁' },
    { n:'破', s:-1.5, d:'诸事不宜，忌开市嫁娶' },
    { n:'危', s:-1.0, d:'忌登高、行船，宜守' },
    { n:'成', s: 1.5, d:'宜成事、开市、入学' },
    { n:'收', s: 0.5, d:'宜收敛、纳财、纳畜' },
    { n:'开', s: 1.5, d:'宜开市、出行、求医' },
    { n:'闭', s:-1.0, d:'宜闭藏，忌开市、出行' }
  ];

  /* ── 儒略日 / 干支 ── */
  function jdn(y, m, d) {
    const a = Math.floor((14 - m) / 12);
    const y2 = y + 4800 - a;
    const m2 = m + 12 * a - 3;
    return d + Math.floor((153 * m2 + 2) / 5) + 365 * y2 +
      Math.floor(y2 / 4) - Math.floor(y2 / 100) + Math.floor(y2 / 400) - 32045;
  }

  /* 日干支：以 1949-10-01（甲子日）为锚 */
  const ANCHOR_JDN = jdn(1949, 10, 1);

  function dayGZ(y, m, d) {
    const diff = jdn(y, m, d) - ANCHOR_JDN;
    const idx = ((diff % 60) + 60) % 60;
    return { idx, gan: GAN[idx % 10], zhi: ZHI[idx % 12], ganIdx: idx % 10, zhiIdx: idx % 12, name: GAN[idx % 10] + ZHI[idx % 12] };
  }

  /* ── 节气（节，非中气）近似日 ── */
  const JIE_C = [
    { m:1,  c:5.4055, zhi:1,  n:'小寒' },  // 小寒 → 丑月
    { m:2,  c:3.87,   zhi:2,  n:'立春' },  // 立春 → 寅月
    { m:3,  c:5.63,   zhi:3,  n:'惊蛰' },
    { m:4,  c:4.81,   zhi:4,  n:'清明' },
    { m:5,  c:5.52,   zhi:5,  n:'立夏' },
    { m:6,  c:5.678,  zhi:6,  n:'芒种' },
    { m:7,  c:7.108,  zhi:7,  n:'小暑' },
    { m:8,  c:7.5,    zhi:8,  n:'立秋' },
    { m:9,  c:7.646,  zhi:9,  n:'白露' },
    { m:10, c:8.318,  zhi:10, n:'寒露' },
    { m:11, c:7.438,  zhi:11, n:'立冬' },
    { m:12, c:7.18,   zhi:0,  n:'大雪' }
  ];

  function jieDay(year, item) {
    const c = item.c, yy = year % 100;
    const base = (item.m <= 2) ? (yy - 1) : yy;   // 小寒/立春用上一年余数
    const d = Math.floor(base * 0.2422 + c) - Math.floor((base - 1) / 4);
    return d;
  }

  /* 月建地支：以最近的"节"为界 */
  function monthZhi(y, m, d) {
    let zhi = 2; // 默认寅
    for (const it of JIE_C) {
      const jd = jieDay(y, it);
      if (m > it.m || (m === it.m && d >= jd)) zhi = it.zhi;
    }
    return zhi;
  }

  /* 年干支：以立春为界 */
  function yearGZ(y, m, d) {
    const lichun = jieDay(y, JIE_C[1]);
    const yy = (m < 2 || (m === 2 && d < lichun)) ? y - 1 : y;
    const idx = ((yy - 4) % 60 + 60) % 60;
    return { idx, gan: GAN[idx % 10], zhi: ZHI[idx % 12], ganIdx: idx % 10, name: GAN[idx % 10] + ZHI[idx % 12] };
  }

  /* 月干支（五虎遁） */
  function monthGZ(y, m, d) {
    const yg = yearGZ(y, m, d);
    const mz = monthZhi(y, m, d);
    const off = ((mz - 2) % 12 + 12) % 12;          // 寅=0
    const start = (yg.ganIdx % 5) * 2 + 2;
    const gi = (start + off) % 10;
    return { gan: GAN[gi], zhi: ZHI[mz], name: GAN[gi] + ZHI[mz] };
  }

  function parse(dateStr) {
    const [y, m, d] = dateStr.split('-').map(Number);
    return { y, m, d };
  }

  /* ── 某一日的完整历法信息 ── */
  function dayInfo(dateStr) {
    const { y, m, d } = parse(dateStr);
    const dgz = dayGZ(y, m, d);
    const mz = monthZhi(y, m, d);
    const jcIdx = ((dgz.zhiIdx - mz) % 12 + 12) % 12;
    const jc = JIANCHU[jcIdx];
    const ygz = yearGZ(y, m, d);
    const mgz = monthGZ(y, m, d);
    return {
      date: dateStr,
      day: dgz,               // {gan,zhi,zhiIdx,name}
      year: ygz,
      month: mgz,
      monthZhi: mz,
      jianchu: { n: jc.n, s: jc.s, d: jc.d, idx: jcIdx },
      jdn: jdn(y, m, d)
    };
  }

  /* ── 某日某时辰的神煞 ── */
  function hourGod(dayZhiIdx, branch) {
    const start = QINGLONG_START[dayZhiIdx];
    const gi = ((branch - start) % 12 + 12) % 12;
    return { idx: gi, ...GODS[gi] };
  }

  /* ── 五块时间的择时评分 ── */
  function blockScore(dateStr, blockId) {
    const info = dayInfo(dateStr);
    const branches = BLOCK_BRANCHES[blockId] || [6];
    let best = null;
    const all = [];
    for (const b of branches) {
      const god = hourGod(info.day.zhiIdx, b);
      let s = god.lucky ? 2 : -2;
      s += info.jianchu.s * 0.6;
      const rec = { branch: b, zhiName: ZHI[b], god, score: s };
      all.push(rec);
      if (!best || s > best.score) best = rec;
    }
    /* 日期本身的整体气运 */
    const dayBias = info.jianchu.s * 0.4;
    return {
      blockId, score: +(best.score + dayBias).toFixed(2),
      best, all, info
    };
  }

  /* ── 给用户看的解释文本 ── */
  function explain(dateStr, blockId, blockName) {
    const r = blockScore(dateStr, blockId);
    const i = r.info;
    const g = r.best.god;
    return {
      score: r.score,
      lines: [
        `<b>${i.day.name}日</b> · ${i.year.name}年 ${i.month.name}月`,
        `建除：<b>${i.jianchu.n}日</b> — ${i.jianchu.d}`,
        `时辰：<b>${r.best.zhiName}时</b> · ${g.n}（${g.lucky ? '黄道' : '黑道'}）— ${g.d}`
      ],
      god: g, jianchu: i.jianchu, day: i.day
    };
  }

  /* 在候选池里挑分最高的一块 */
  function pickBest(dateStr, pool) {
    let best = null;
    for (const b of pool) {
      const s = blockScore(dateStr, b);
      if (!best || s.score > best.score) best = s;
    }
    return best;
  }

  /* 在候选日期 × 候选块 里挑最优（用于"摇出来的一周"） */
  function pickBestSlot(dates, pool) {
    let best = null;
    for (const d of dates) {
      for (const b of pool) {
        const s = blockScore(d, b);
        if (!best || s.score > best.score) best = { ...s, date: d };
      }
    }
    return best;
  }

  global.Almanac = {
    GAN, ZHI, BLOCK_BRANCHES, GODS, JIANCHU,
    jdn, dayGZ, dayInfo, hourGod, blockScore, explain, pickBest, pickBestSlot
  };
})(window);
