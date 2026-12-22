// 临时探测：核对候选缺陷在 parseQuick 上的真实输出（不进交付测试）
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(fileURLToPath(import.meta.url), '..', '..');

const ctx = {
  window: {}, console, Date, Math, JSON,
  localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
  setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {}
};
ctx.window = ctx; ctx.global = ctx;
vm.createContext(ctx);
for (const f of ['js/almanac.js', 'js/rhythm.js', 'js/store.js', 'js/ai.js']) {
  vm.runInContext(readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
}
const { AI } = ctx;

const cases = [
  // 相对时间
  ['交房租 明天 下午', 'dateOffset=1, block=pm'],
  ['买机票 后天', 'dateOffset=2'],
  ['提交报告 下周', '期望 dateOffset=7 左右'],
  ['开会 周三', '期望 weekDay=3'],
  ['交电费 月底', '期望 dateOffset'],
  ['洗澡 今晚', '期望 dateOffset'],
  ['背书 明早', '期望 block=dawn'],
  ['体检 三天后', '期望 dateOffset=3'],
  // 时段
  ['7:40起床', '期望 block=dawn'],
  ['饭后吃药', '期望 block=noon/eve'],
  ['上班前发邮件', '期望 block=dawn/am'],
  ['睡前看书', '期望 block=eve'],
  // 频率
  ['隔天跑步', '期望 interval=2'],
  ['每月交房租', '期望 interval=30 或周期'],
  ['每周三开会', '期望 cycle 周三'],
  ['每天喝水', 'interval=1'],
  ['每周三次健身', 'random perWeek=3'],
  // 时长
  ['散步30分钟', '期望 est=30'],
  ['写方案1.5小时', '期望 est=90'],
  ['睡半小时', '期望 est=30'],
  ['整理房间 2格', 'est=60'],
  // 其他
  ['给老王打电话', '称谓保留在标题'],
  ['要不要买西瓜', '疑问不识别'],
  ['今天天气真好', '闲聊不应乱猜时间'],
  ['背单词 早 1,3,2,4', 'sequence 1,3,2,4']
];

for (const [text, note] of cases) {
  const p = AI.parseQuick(text);
  console.log('\n•', text, '  //', note);
  console.log('  ', JSON.stringify(p && { title: p.title, block: p.block, dateOffset: p.dateOffset, weekDay: p.weekDay, rule: p.rule, est: p.est, floatDays: p.floatDays }));
}
