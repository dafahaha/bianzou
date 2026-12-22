// 离线标注补丁：在 build-corpus.mjs 抽取结果的基础上，对语义明确的网页条目补断言
// 规则保持保守：散文尾巴、规划问句、残缺片段一律置 null，避免把语料歧义计为解析器缺陷
// 用法：node tools/annotate-corpus.mjs（不联网）
import { readFileSync, writeFileSync } from 'node:fs';

const path = new URL('../tools/corpus.json', import.meta.url);
const corpus = JSON.parse(readFileSync(path, 'utf8'));

// 任务动词（与 build-corpus.mjs 同一套判断思路的精简版）
const TASK_VERB = /做|买|写|看|读|背|跑|练|学|整理|打扫|清洗|检查|提交|备份|修复|增加|优化|更新|运动|健身|散步|复习|预习|吃|睡|洗|拖|擦|刷|倒|扔|取|接|送|打|交|缴|付|报销|预约|打包|喂|浇|遛|喝|做饭|洗碗|扫地|拖地|吸尘|清理|做饭/;
// 散文尾巴：越…越多/越好 等，不是具体任务
const PROSE_TAIL = /(越多|越少|越高|越低|越好|越差|越大|越小|越快|越慢)$/;
// 规划/问句：不是可执行的循环任务
const QUESTION = /能不能|要不要|怎么|为什么|是否|吗|？/;

let patched = 0;
for (const it of corpus.items) {
  if (it.source_kind !== 'web-list') continue;
  const e = it.expect || (it.expect = { block: null, hasRhythm: null, est: null, isChat: null });
  const t = it.text;

  // 明确的每日节奏：句中出现每日/每天/每晚/每早，且带任务动词、非散文、非问句
  if (/每天|每日|每晚|每早/.test(t) && TASK_VERB.test(t) && !PROSE_TAIL.test(t) && !QUESTION.test(t)) {
    e.hasRhythm = true;
    patched++;
  }
}

writeFileSync(path, JSON.stringify(corpus, null, 2), 'utf8');
console.log(`已补节奏断言 ${patched} 条；总数 ${corpus.items.length}`);
