// 逻辑自检：节奏数学 + 择时内核
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const ctx = {
  window: {}, console, Date, Math, JSON,
  localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
  setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {}
};
ctx.window = ctx;
ctx.global = ctx;
vm.createContext(ctx);

for (const f of ['js/almanac.js', 'js/rhythm.js', 'js/store.js', 'js/ai.js']) {
  vm.runInContext(readFileSync(f, 'utf8'), ctx, { filename: f });
}

const { D, Rhythm, Almanac, AI } = ctx;
let pass = 0, fail = 0;
function eq(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) { pass++; } else { fail++; console.log('FAIL', name, '\n  got ', got, '\n  want', want); }
}

/* 1. 变奏序列 1,3,2,4 从 2026-12-22 起 */
const item = { rhythm: { type: 'sequence', seq: [1, 3, 2, 4], anchor: '2026-12-22' } };
eq('seq hits', Rhythm.upcoming(item, '2026-12-22', 8), [
  '2026-12-22', '2026-12-23', '2026-12-26', '2026-12-28',
  '2027-01-01', '2027-01-02', '2027-01-05', '2027-01-07'
]);

/* 2. 命中判断 */
eq('hit today', Rhythm.hits(item, '2026-12-22'), true);
eq('miss 12-24', Rhythm.hits(item, '2026-12-24'), false);
eq('hit 12-26', Rhythm.hits(item, '2026-12-26'), true);

/* 3. 固定间隔 */
const i2 = { rhythm: { type: 'interval', interval: 3, anchor: '2026-12-22' } };
eq('interval', Rhythm.upcoming(i2, '2026-12-22', 3), ['2026-12-22', '2026-12-25', '2026-12-28']);

/* 4. 干支 */
eq('dayGZ 2026-12-22', Almanac.dayInfo('2026-12-22').day.name, '庚午');
eq('dayGZ 2000-01-01', Almanac.dayInfo('2000-01-01').day.name, '戊午');
eq('dayGZ 1949-10-01', Almanac.dayInfo('1949-10-01').day.name, '甲子');

/* 5. 月建 / 年 */
eq('monthZhi 2026-12-22', Almanac.dayInfo('2026-12-22').monthZhi, 0);   // 子月
eq('year 2026', Almanac.dayInfo('2026-12-22').year.name, '丙午');

/* 6. 建除 */
const info = Almanac.dayInfo('2026-12-22');
console.log('  建除:', info.jianchu.n, info.jianchu.d);

/* 7. 五块择时排序 */
const pool = ['dawn', 'am', 'noon', 'pm', 'eve'];
const scores = pool.map(b => [b, Almanac.blockScore('2026-12-22', b).score]);
console.log('  今日五块分数:', scores.map(s => s[0] + ':' + s[1]).join('  '));
const ex = Almanac.explain('2026-12-22', 'pm', '下午');
console.log('  解释:', ex.lines.map(l => l.replace(/<[^>]+>/g, '')).join(' | '));

/* 8. 形状检查 */
eq('score is number', typeof Almanac.pickBest('2026-12-22', ['pm', 'eve']).score, 'number');

/* 9. 一句话解析 */
const q1 = AI.parseQuick('背单词 早 1,3,2,4');
eq('q1.title', q1.title, '背单词');
eq('q1.block', q1.block, 'dawn');
eq('q1.rule', q1.rule, { kind: 'sequence', seq: [1, 3, 2, 4] });

const q2 = AI.parseQuick('喝水 每天');
eq('q2.title', q2.title, '喝水');
eq('q2.rule', q2.rule, { kind: 'interval', interval: 1 });

const q3 = AI.parseQuick('健身 每周3次 择时');
eq('q3.title', q3.title, '健身');
eq('q3.rule', q3.rule, { kind: 'random', perWeek: 3, method: 'almanac' });

const q4 = AI.parseQuick('交房租 明天 下午');
eq('q4.title', q4.title, '交房租');
eq('q4.dateOffset', q4.dateOffset, 1);
eq('q4.block', q4.block, 'pm');

const q5 = AI.parseQuick('隔两天 洗床单');
eq('q5.title', q5.title, '洗床单');
eq('q5.rule', q5.rule, { kind: 'interval', interval: 2 });

const q6 = AI.parseQuick('复盘 每晚');
eq('q6.block', q6.block, 'eve');
eq('q6.rule', q6.rule, { kind: 'interval', interval: 1 });

const q7 = AI.parseQuick('浇花 周末');
eq('q7.rule', q7.rule, { kind: 'cycle', cycleLen: 7, offsets: [5, 6] });

const q8 = AI.parseQuick('买个西瓜');
eq('q8.rule', q8.rule, null);
eq('q8.title', q8.title, '买个西瓜');

const q9 = AI.parseQuick('每周三次 跑步');
eq('q9.title', q9.title, '跑步');
eq('q9.rule.perWeek', q9.rule.perWeek, 3);

/* 9b. 中文时长单位（真实语料 corpus-test 暴露的缺陷） */
eq('q10 分钟', AI.parseQuick('喝水 2分钟').est, 2);
eq('q11 分钟', AI.parseQuick('拉伸 20 分钟').est, 20);
eq('q12 半小时', AI.parseQuick('洗澡 半小时').est, 30);
eq('q13 一刻钟', AI.parseQuick('冥想 一刻钟').est, 15);
eq('q14 两小时', AI.parseQuick('写周报 两小时').est, 120);
eq('q15 分数小时', AI.parseQuick('跑步 1.5小时').est, 90);
eq('q16 分钟不过标题', AI.parseQuick('喝水 5分钟').title, '喝水');

/* 9c. 频率节奏：隔天 / 每月 / 每周三 / 天天（不能被「今天天气」骗） */
eq('q17 隔天', AI.parseQuick('隔天 浇花').rule, { kind: 'interval', interval: 2 });
eq('q18 每月', AI.parseQuick('每月 交房租').rule, { kind: 'interval', interval: 30 });
eq('q19 每周三', AI.parseQuick('每周三 开会').rule, { kind: 'cycle', cycleLen: 7, offsets: [3] });
eq('q20 每两周', AI.parseQuick('每两周 换床单').rule, { kind: 'interval', interval: 14 });
eq('q21 天天', AI.parseQuick('天天 喝水').rule, { kind: 'interval', interval: 1 });
eq('q22 今天天气不是节奏', AI.parseQuick('今天天气真好').rule, null);

/* 9d. 时刻与生活节点落块 */
eq('q23 钟点 7:40', AI.parseQuick('7:40 起床洗漱').block, 'dawn');
eq('q24 钟点 15点', AI.parseQuick('15点 开会').block, 'pm');
eq('q25 起床', AI.parseQuick('起床 喝水').block, 'dawn');
eq('q26 上班前', AI.parseQuick('上班前 看邮件').block, 'am');
eq('q27 睡前', AI.parseQuick('睡前 复盘').block, 'eve');

/* 9e. 「三天后」是具体日期，不是「三天内」的浮动窗口 */
const q28 = AI.parseQuick('三天后 交材料');
eq('q28.dateOffset', q28.dateOffset, 3);
eq('q28.floatDays', q28.floatDays, null);
eq('q29 三天内仍是窗口', AI.parseQuick('三天内 交材料').floatDays, 3);

/* 9f. 钱不是时长（第二轮审计 N1：价格 15 块 曾被当成 7.5 小时） */
eq('q30 块钱不是时长', AI.parseQuick('交水费 15 块').est, null);
eq('q31 钱不进预估也不丢事', AI.parseQuick('晚饭 20 块').title, '晚饭 20 块');
eq('q32 格仍是半小时', AI.parseQuick('整理房间 三天内 3格').est, 90);

/* 9g. 今早/今晚/明早/明晚（第二轮审计 N5） */
const q33 = AI.parseQuick('今晚 交周报');
eq('q33 今晚 dateOffset', q33.dateOffset, 0);
eq('q33 今晚 block', q33.block, 'eve');
const q34 = AI.parseQuick('明早 跑步');
eq('q34 明早 dateOffset', q34.dateOffset, 1);
eq('q34 明早 block', q34.block, 'dawn');
const q35 = AI.parseQuick('明天下午 开会');
eq('q35 明天下午 block', q35.block, 'pm');
eq('q35 明天下午 title', q35.title, '开会');

/* ── 规则层：改名 / 换块 / 跳过 / 暂停 一次改全部 ── */
const { Store } = ctx;
const today = D.today();
Store.wipe();

const it1 = Store.addItem({
  title: '背单词', mode: 'rhythm', block: 'dawn',
  rhythm: { type: 'sequence', seq: [1, 3, 2, 4], anchor: today, block: 'dawn' }
});
Store.ensureDays(today, 15);
const n0 = Store.futureCount(it1.id, 30);
eq('铺开后有若干件', n0 >= 3, true);

/* 改名：未来所有实例一起改 */
Store.applyRule(it1.id, { title: '背单词 20 个' });
const titles = Store.state.entries.filter(e => e.itemId === it1.id && e.date >= today && !e.done).map(e => e.title);
eq('改名后实例标题全同步', [...new Set(titles)], ['背单词 20 个']);

/* 换块：未来所有实例一起换，规则默认块也换 */
Store.applyRule(it1.id, { block: 'eve' });
const blocks = Store.state.entries.filter(e => e.itemId === it1.id && e.date >= today && !e.done).map(e => e.block);
eq('换块后实例块全同步', [...new Set(blocks)], ['eve']);
eq('规则默认块也换了', it1.rhythm.block, 'eve');

/* 跳过一次：删掉后不会被 ensureDay 重新长出来 */
const d2 = D.addDays(today, 1);
eq('明天本来有', Store.entriesOn(d2).filter(e => e.itemId === it1.id).length, 1);
Store.skipDate(it1.id, d2);
eq('跳过即消失', Store.entriesOn(d2).filter(e => e.itemId === it1.id).length, 0);
Store.ensureDays(today, 15);
eq('再铺也不会复活', Store.entriesOn(d2).filter(e => e.itemId === it1.id).length, 0);

/* 暂停：未来清空且不再生成；启用：重新长出来 */
Store.pauseItem(it1.id);
eq('暂停后未来为 0', Store.futureCount(it1.id, 30), 0);
Store.ensureDays(today, 15);
eq('暂停期间不生成', Store.futureCount(it1.id, 30), 0);
Store.resumeItem(it1.id);
eq('启用后重新排上', Store.futureCount(it1.id, 30) >= 3, true);

/* 整条删：规则和实例一起没 */
Store.removeItem(it1.id);
eq('整条删干净', Store.state.entries.filter(e => e.itemId === it1.id).length, 0);

/* ── 用时 / 紧急窗口解析 ── */
const q10 = AI.parseQuick('写方案 上午 2h');
eq('q10.block', q10.block, 'am');
eq('q10.est', q10.est, 120);

const q11 = AI.parseQuick('体检 半个月内');
eq('q11.floatDays', q11.floatDays, 15);
eq('q11.title', q11.title, '体检');

const q12 = AI.parseQuick('交材料 三天内 1.5小时');
eq('q12.floatDays', q12.floatDays, 3);
eq('q12.est', q12.est, 90);
eq('q12.title', q12.title, '交材料');

const q13 = AI.parseQuick('整理房间 一周内 3格');
eq('q13.floatDays', q13.floatDays, 7);
eq('q13.est', q13.est, 90);

/* ── 择日：往最空的那天插 ── */
Store.wipe();
for (let i = 0; i < 3; i++) {
  const z = Store.addNote('占位' + i);
  Store.placeEntry(z.id, today, 'am');
}
const exam = Store.addNote('体检');
const r = Store.placeFloat(exam.id, 3, 'pm');
eq('择日给了日期', !!r.date, true);
eq('没塞进最挤的今天', r.date !== today, true);
eq('标了窗口与截止', [r.entry ? 0 : 0, Store.state.entries.find(e => e.id === exam.id).float.days], [0, 3]);
eq('择日后有块', !!Store.state.entries.find(e => e.id === exam.id).block, true);

/* ── 预估、实际、统计、记录 ── */
const first = Store.entriesOn(today)[0];
Store.setEst(first.id, 60);
Store.setActual(first.id, 90);
const s1 = Store.stats(today, today);
eq('统计：总件数', s1.total, Store.entriesOn(today).length);
eq('统计：未做完不算实际用时', s1.actual, 0);
Store.toggleDone(first.id);
const s2 = Store.stats(today, today);
eq('统计：做完后计入实际', s2.actual, 90);
eq('统计：预估汇总含 60', s2.est >= 60, true);

Store.addLog(first.id, { text: '顺手，比想的快', tags: ['顺利'] });
eq('复盘能取到记录', Store.logsBetween(today, today).length, 1);
eq('记录带着标签', Store.logsBetween(today, today)[0].log.tags[0], '顺利');

const ahead = Store.loadAhead(7);
eq('未来负载 7 天', ahead.length, 7);

/* ── 块容量、只保三件、摊开、计时、状态、预估校准 ── */
const blkDay = '2026-12-29';
for (let i = 0; i < 5; i++) {
  const e = Store.addNote('块压测 ' + i);
  Store.placeEntry(e.id, blkDay, 'am');
  Store.setEst(e.id, 60);
}
const loadAm = Store.blockLoad(blkDay, 'am');
eq('块容量：件数与分钟', [loadAm.n, loadAm.mins], [5, 300]);
Store.keepTop(blkDay, 'am', 3, 3);
eq('只保三件后本块剩三件', Store.blockEntries(blkDay, 'am').filter(e => !e.done).length, 3);
eq('另两件落到后三天', Store.state.entries.filter(e => e.date > blkDay && e.date <= '2027-01-01').length, 2);

const spreadDay = '2027-01-03';
for (let i = 0; i < 4; i++) {
  const e = Store.addNote('摊开 ' + i);
  Store.placeEntry(e.id, spreadDay, 'pm');
}
const movedN = Store.spreadDay(spreadDay, 2, 3);
eq('摊开返回挪走件数', movedN, 2);
eq('摊开后本块不超两件', Store.BLOCKS.every(b => Store.blockEntries(spreadDay, b.id).filter(e => !e.done).length <= 2), true);

const tmTarget = Store.entriesOn(blkDay)[0];
Store.startTimer(tmTarget.id);
eq('计时器挂在条目上', Store.timer().id, tmTarget.id);
const mins = Store.stopTimer();
eq('停表写入实际用时', [mins >= 1, Store.state.entries.find(e => e.id === tmTarget.id).actual >= 1], [true, true]);
eq('停表后计时清空', Store.timer(), null);

Store.setMood('2026-12-30', 3);
eq('状态打卡可按日读回', Store.moodOf('2026-12-30'), 3);
Store.setMood('2026-12-30', 0);
eq('状态可取消', Store.moodOf('2026-12-30'), 0);

const rDay = '2027-01-10';
for (let i = 0; i < 6; i++) {
  const e = Store.addNote('校准 ' + i);
  Store.placeEntry(e.id, rDay, 'noon');
  Store.setEst(e.id, 60);
  Store.toggleDone(e.id);
  Store.setActual(e.id, i < 5 ? 90 : 30);
}
eq('预估校准取中位数 1.5', Store.estRatio(), 1.5);

/* ── 能力开关：先全开，可关，可三档切换 ── */
eq('默认全部开着（可选的一件模式除外）', Store.MODULES.filter(x => !x.off).every(x => Store.modOn(x.id)), true);
eq('一次一件默认是关着的', Store.modOn('one'), false);
Store.setMod('time', false);
eq('关预估连带关掉计时与块容量', [Store.modOn('time'), Store.modOn('timer'), Store.modOn('load')], [false, false, false]);
Store.setMod('timer', true);
eq('开计时会自动带上预估', [Store.modOn('time'), Store.modOn('timer')], [true, true]);
Store.applyPreset('bare');
eq('只记事：一项都不展开', Store.MODULES.every(x => !Store.modOn(x.id)), true);
Store.applyPreset('daily');
eq('日常档有统计没有同步', [Store.modOn('stats'), Store.modOn('sync'), Store.modOn('weekly')], [true, false, false]);
eq('能认出当前是哪一档', Store.presetOf(), 'daily');
Store.applyPreset('full');
eq('全套档：除可选件外全开', Store.MODULES.filter(x => !x.off).every(x => Store.modOn(x.id)), true);
eq('全套档里「一次一件」仍是关的', Store.modOn('one'), false);
eq('全套档能被认出来', Store.presetOf(), 'full');
Store.setMod('one', true);
eq('手动打开一次一件后就不再是任何一档', Store.presetOf(), '');

/* ── 认知度量：启动延迟 ── */
Store.markOpen('2026-12-20');
eq('打开时间记下了', !!Store.state.meta.met['2026-12-20'].openAt, true);
Store.state.meta.met['2026-12-20'].openAt = Date.now() - 37 * 60000;
Store.markFirstDone('2026-12-20');
eq('打开到第一件：37 分钟', Store.dayLag('2026-12-20'), 37);
Store.markOpen('2026-12-19');
Store.markFirstDone('2026-12-19');
Store.state.meta.met['2026-12-19'].openAt = Date.now() - 5 * 60000;
eq('中位数取到 5', Store.activation(30).mins, 5);
eq('样本天数', Store.activation(30).n, 2);

/* ── 链条漏了几天 ── */
const chainItem = Store.addItem({ title: '每天读五页', mode: 'rhythm', rhythm: { type: 'interval', interval: 1, anchor: '2026-12-13' }, block: 'eve' });
eq('每天型：过去 7 天全漏', Store.chainGaps(chainItem.id, 7).length, 7);
const oneGap = Store.addNote('每天读五页');
Store.placeEntry(oneGap.id, Store.chainGaps(chainItem.id, 7)[0], 'eve');
Store.state.entries.find(e => e.id === oneGap.id).itemId = chainItem.id;
Store.toggleDone(oneGap.id);
eq('补上一件后少一次', Store.chainGaps(chainItem.id, 7).length, 6);

/* ── 校准后的块负载 ── */
const calDay = '2027-01-12';
for (let i = 0; i < 2; i++) {
  const e = Store.addNote('校准负载 ' + i);
  Store.placeEntry(e.id, calDay, 'am');
  Store.setEst(e.id, 60);
}
const calLoad = Store.blockLoadCal(calDay, 'am');
eq('折算系数来自中位数', calLoad.k, 1.5);
eq('折算后分钟数', calLoad.cal, 180);
eq('原始分钟数保留', calLoad.mins, 120);

/* ── 撤销：删错了能捡回来 ── */
const t1 = D.today();
Store.ensureDay(t1);
const victims = Store.entriesOn(t1);
const victimId = victims.length ? victims[0].id : null;
if (victimId) {
  const before = Store.entriesOn(t1).length;
  Store.snap('删掉一条');
  Store.removeEntry(victimId);
  eq('删掉少一件', Store.entriesOn(t1).length, before - 1);
  eq('有得撤销', Store.canUndo(), true);
  Store.undoLast();
  eq('撤销后回来了', Store.entriesOn(t1).length, before);
  eq('撤销只能用一次', Store.canUndo(), false);
}

/* ── 常用模板：存、点一下变今天的一条 ── */
Store.addTemplate({ title: '遛狗', block: 'eve', est: 20 });
eq('模板存下了', Store.templates().length >= 1, true);
const tplMade = Store.useTemplate('遛狗');
eq('点模板生成了今天的条目', [!!tplMade, tplMade && tplMade.date, tplMade && tplMade.block], [true, t1, 'eve']);
eq('模板自带预估', tplMade && tplMade.est, 20);
const tplN = Store.templates().length;
Store.removeTemplate('遛狗');
eq('模板能删', Store.templates().length, tplN - 1);

/* ── 拆步：勾完第一步才露第二步 ── */
const stepE = Store.entriesOn(t1)[0];
Store.setSteps(stepE.id, ['打开文件', '只改第三节', '发出去']);
Store.toggleStep(stepE.id, 0);
const sAfter = Store.state.entries.find(e => e.id === stepE.id);
eq('第一步已勾', sAfter.steps[0].done, true);
eq('现在显示第二步', Store.firstOpenStep(sAfter), '只改第三节');

/* ── 搜索：标题和记下的话都能搜到 ── */
Store.addLog(stepE.id, { text: '卡在等审批', tags: ['卡住'] });
const found = Store.search('审批');
eq('搜备注也搜得到', found.length >= 1, true);
eq('搜标题也搜得到', Store.search(sAfter.title).length >= 1, ['x'].length >= 1);

/* ── 导出三种格式 ── */
Store.setEst(stepE.id, 30);
Store.toggleDone(stepE.id, true);
Store.setActual(stepE.id, 45);
const md = Store.mdText(t1, t1);
eq('Markdown 有日期标题', md.indexOf(D.cnDate(t1).full) >= 0 || md.indexOf(t1) >= 0, true);
const csv = Store.csvText(t1, t1);
eq('CSV 表头齐全', csv.split('\n')[0].indexOf('预估') >= 0, true);
eq('CSV 行数与文件列数一致', csv.split('\n')[1].split(',').length, csv.split('\n')[0].split(',').length);
const ics = Store.icsText(7);
eq('ICS 有头有尾', [ics.startsWith('BEGIN:VCALENDAR'), ics.trim().endsWith('END:VCALENDAR')], [true, true]);
eq('ICS 带提前五分钟闹钟', ics.indexOf('TRIGGER:-PT5M') > 0, true);

/* ── 高效时段：按完成时间统计 ── */
const hs = Store.hourStats(30);
eq('高效时段是 24 格', hs.buckets.length, 24);
eq('完成一件就记一笔', hs.n >= 1, true);

/* ── 外观默认跟着系统 ── */
eq('外观默认 auto', Store.setting('theme') || 'auto', 'auto');

/* ── 一次一件依赖「现在这一格」 ── */
Store.setMod('now', false);
eq('关掉现在这一格会连带关掉一次一件', [Store.modOn('now'), Store.modOn('one')], [false, false]);
Store.setMod('one', true);
eq('开一次一件会带出现在这一格', [Store.modOn('now'), Store.modOn('one')], [true, true]);
Store.applyPreset('full');

console.log(`\n  ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
