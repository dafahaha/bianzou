import { readFileSync } from 'node:fs';
const d = JSON.parse(readFileSync('tools/.collect-github.json', 'utf8'));

const tags = {
  rel_time: /明天|后天|下周|周三|周五|月底|今晚|明早|三天后|今天|今日|次日|明晚|本周|下周/,
  time_slot: /上午|中午|下午|晚上|睡前|上班前|饭后|饭前|早晨|清早|夜里|午休|早饭|午饭|晚饭/,
  frequency: /每天|每日|天天|每晚|每早|每周|每月|每周三|每周一|每周二|每周四|每周五|隔天|隔\d+天|每\d+天|工作日|周末|双休/,
  seq: /\d+(?:\s*[-,，、]\s*\d+){1,}/,
  duration: /\d+\s*分钟|\d+(?:\.\d+)?\s*小时|两小时|半小时|\d+\s*分钟/,
  quantity: /\d+\s*(斤|个|只|条|篇|字|克|瓣|组|次|份|盒|瓶|台|本|支|块|袋|名|岁|天|周|月)/,
  person: /老王|张姐|孩子|客户|同事|医生|老板|老师|同学|朋友|邻居|家人|家长|顾客|会员|用户/,
  colloquial: /整一下|搞一下|弄完|去趟|打个电话|帮忙|顺便|麻烦|看看|弄一下|整一|搞一|收拾|弄弄/,
  question: /要不要|能不能|怎么|为什么|是否|吗|？|难道|请教|咨询|建议|希望|能不能|可以/,
  long: null,
  mixed: /[A-Za-z]/,
  short: null
};

const counts = {};
const samples = {};
for (const t of d.map(x => x.text)) {
  for (const [k, re] of Object.entries(tags)) {
    let hit = false;
    if (k === 'long') hit = t.length >= 30;
    else if (k === 'short') hit = t.length <= 4;
    else hit = re.test(t);
    if (hit) { counts[k] = (counts[k] || 0) + 1; (samples[k] = samples[k] || []).push(t); }
  }
}
for (const k of Object.keys(tags)) {
  console.log(k, counts[k] || 0);
  console.log('   ', (samples[k] || []).slice(0, 6).join(' | '));
}
