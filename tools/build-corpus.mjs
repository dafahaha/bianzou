// 一次性构建语料：GitHub 公开 issue/PR 标题 + 公开清单/计划/说明文章条目
// 产物：tools/corpus.json（离线可用，harness 不再联网）
import { readFileSync, writeFileSync } from 'node:fs';

const gh1 = JSON.parse(readFileSync('tools/.collect-github.json', 'utf8'));
const gh2 = JSON.parse(readFileSync('tools/.collect-github2.json', 'utf8'));

const WEB_SOURCES = [
  { url: 'http://mtoutiao.xdf.cn/www/264/202611/15516897.html', label: '新东方·考研备考一天时间表' },
  { url: 'https://m.jszs.com/n/480017.html', label: '江苏招生考试网·一天学习框架' },
  { url: 'https://news.qq.com/rain/a/20240920A04SU500', label: '腾讯新闻·学习计划攻略' },
  { url: 'https://wsjk.ln.gov.cn/wsjk/jkln/jkzs/2025020616210026884/index.shtml', label: '辽宁卫健委·春节年货选择' },
  { url: 'http://www.nyx.gov.cn/nyx/spanqkp/202602/60556206ed3246d983d052338d456fa9.shtml', label: '宁远县政府·囤年货攻略' },
  { url: 'https://m.gmw.cn/2025-10/07/content_1304175896.htm', label: '光明网·减盐家常菜做法' },
  { url: 'http://www.xuhuibao.com/html/2026-04/27/content_116_19485568.htm', label: '徐汇报·四道家常菜做法' },
  { url: 'https://gymdone.com/zh-Hans/blog/workout-plan-template', label: 'GYMDONE·健身计划模板' },
  { url: 'https://www.rirlift.com/workouts/best-workout-routine/', label: 'RIRLift·每周训练计划' },
  { url: 'https://www.jetstarmove.com.tw/knowledge/moving-checklist/', label: '捷达搬家·搬家物品清单' },
  { url: 'http://wsjkw.hebei.gov.cn/zcfg2/415356.jhtml', label: '河北卫健委·成人体检项目指引' },
  { url: 'https://www.phyxw.com/', label: 'Phyxw·每周家务轮值表' },
  { url: 'https://printsheetlab.com/calendars/cleaning-schedule-printable/', label: 'PrintSheetLab·清洁日程表' }
];

function strip(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&middot;/g, '·')
    .replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&#\d+;/g, ' ')
    .replace(/&ensp;|&emsp;/g, ' ').replace(/&[a-z]+;/g, ' ')
    .replace(/\s+/g, ' ');
}

const NOISE = /(首页|返回|导航|菜单|搜索|登录|注册|下载|版权|联系|关于我们|广告|公告|资讯|新闻|来源|作者|链接|阅读|评论|分享|收藏|打印|关闭|字体|颜色|大小|上一篇|下一篇|相关|推荐|热门|最新|专题|图片|视频|音频|留言|反馈|投诉|举报|更多|查看全部|展开|收起|跳转|二维码|关注|订阅|排行|榜单|分类|标签|归档|日历|天气|政策|法规|通知|意见|办法|指南|指引|标准|规范|管理|服务|事项|申请材料|流程|时限|结果|收费|依据|条件|对象|主体|地点|咨询方式|监督|常见|知识|百科|词条|编辑|讨论|投票|回复|发帖|主题|帖子|小组|栏目|频道|http|www\.|content_|rain\/|article|snippet|reference_id|image|&[a-z]+;|202[0-9]|无障碍|适老版|网站|页眉|页脚|版权所有|备案|数字报刊|版面|概览|早餐|午餐|晚餐|早饭|午饭|晚饭|时间分配|星期|课程表|计划表|add|frequency|weekly|monthly|daily|minutes|people|shares|unique|chores|plan|guide|template|grades|reading|comprehension|skip|count|lines|margins|change|difference|start|navy|ink|saving|black|white|printable|quiz|tac|worksheet|teaching|sheets|sheets|free|printable)/;

const PROSE = /(我们|大家|可以|应该|需要|如果|因为|所以|但是|那么|其实|同时|其中|方式|方面|进行|通过|对于|关于|根据|按照|以及|或者|并且|不仅|虽然|尽管|即使|除了|随着|经过|鉴于|基于|一般|通常|往往|经常|偶尔|从来|始终|一直|已经|正在|将要|曾经|马上|立刻|终于|毕竟|几乎|差不多|大概|大约|也许|可能|或许|似乎|据说|听说|看来|可见|首先|其次|最后|此外|另外|相比|反之|相反|因此|因而|于是|显然|当然|自然|一方面|另一方面|同学|老师|学生|作者|人民|教育|卫生|健康|营养|疾病|风险|人群|建议选择|应当|可以帮助|有助于|有利于|需要注意|值得注意|需要提醒|建议|值得|可以|应该|需要|如何|怎么|什么|为什么|怎么才能|是否|是否可以|忽略|清晰|适合|时段|头脑|困倦|放松|身体|框架|笔记|错题|复盘|任务|安排|时段|自习|做题|薄弱|穿插|排满|密密麻麻|踩坑|思路|标记|跳过|回头|远眺|走动|起身|学习|复习|落下|补齐|稳定|持续|重点|取舍|内耗|坐不住|钻难题|带偏|大框架|古诗文|素材|单词|短语|刷题|标记|记下来|硬抠|难题|新题|晚自习|黄金|学科|穿插|常规|跳|思路|跳过|回头|坑)/;

function cleanItem(t) {
  t = t.trim().replace(/^[•·–—\-*|、,，;；:：\s]+/, '').replace(/[•·–—\-*|、,，;；:：\s]+$/, '');
  if (t.length < 2 || t.length > 30) return null;
  if (!/[一-龥A-Za-z]/.test(t)) return null;
  if (NOISE.test(t)) return null;
  if (/^\d{4}[-年]/.test(t)) return null;
  if (/^[0-9:\s\-]+$/.test(t)) return null;
  if (/[。！？；]/.test(t)) return null;            /* 多句片段 */
  if (/^\d+\s*[.、]/.test(t)) return null;         /* 编号步骤 */
  return t;
}

/* ── 标注正则 ── */
const SLOT_RULES = [
  [/早上|早晨|清早|一大早|起床|晨|早饭|早点|出门前/, 'dawn'],
  [/上午/, 'am'],
  [/中午|午饭|午休|午间/, 'noon'],
  [/下午|午后|傍晚/, 'pm'],
  [/晚上|晚间|夜里|睡前|晚饭|洗澡|晚/, 'eve']
];
const FREQ_RE = /每天|每日|天天|每晚|每早|每周|每月|每周三|每周一|每周二|每周四|每周五|隔天|隔\d+天|每\d+天|工作日|周末|双休/;
const REL_RE = /明天|后天|下周|周三|周五|月底|今晚|明早|三天后|今天|今日|次日|明晚|本周|周一|周二|周四|周日/;
const SEQ_RE = /\d+(?:\s*[-,，、·／\/]\s*\d+){1,}/;
const QTY_RE = /\d+\s*(斤|个|只|条|篇|字|克|瓣|组|次|份|盒|瓶|台|本|支|块|袋|名|岁|g|kg|毫升|升|粒|片|张|双|套|件|把|包|杯|碗|勺|杯|汤匙|小勺|适量)/;
const PERSON_RE = /给[\u4e00-\u9fa5]{2,3}|帮[\u4e00-\u9fa5]{2,3}|找[\u4e00-\u9fa5]{2,3}|[\u4e00-\u9fa5]哥|[\u4e00-\u9fa5]姐|老哥|小白|彦祖|爱人|孩子|朋友|同事|同学|客户|老板|老王|张姐/;
const COLL_RE = /整一下|搞一下|弄完|去趟|打个电话|帮忙|顺便|麻烦|看看|弄一下|收拾|弄弄|整一|搞一|整点儿|弄点儿|捎带|搭把手|求助|请教|咨询/;
const Q_RE = /要不要|能不能|怎么|为什么|是否|吗|？|难道|建议|希望|可以吗|咋办|请问/;
const CHAT_RE = /^(谢谢|感谢|哈哈|哈哈哈哈|棒|厉害|加油|大佬|求大佬|顶赞|支持一下|不错|真好|好看|赞|膜拜|学习了|路过|围观|你们好像|不服)/;

const TASK_VERB = /做|买|写|看|读|背|跑|练|学|整理|打扫|清洗|检查|提交|备份|修复|增加|优化|更新|部署|测试|重构|提醒|导出|统计|搜索|打包|配置|完善|补充|核对|重命名|排序|过滤|校验|同步|发布|监控|调试|升级|归档|打印|翻译|注释|格式化|压缩|排查|还原|合并|拆分|安排|记录|复盘|吃|睡|洗|拖|擦|刷|晾|叠|倒|扔|取|接|送|打|挂|交|缴|付|报销|预约|报名|复习|预习|健身|运动|散步|做饭|洗碗|扫地|拖地|擦桌|洗衣|晒被|浇花|遛狗|喂猫|取快递|交房租|体检|看病|取药|买药|挂号|复查|缴费|办卡|换证|年检|保养|维修|安装|拆卸|装箱|搬家|入住|退租|看房|签合同|充值|续费|换锁|擦窗户|大扫除|吸尘|除螨|整理衣柜|清理冰箱|换床单|晒被子|倒垃圾|擦灶台|洗油烟机|整理书架|清理杂物|记账|做预算|报税|缴社保|办签证|订机票|订酒店|查资料|写报告|做PPT|回邮件|接客户|约朋友|打电话|发消息|打卡|锻炼|拉伸|冥想|早睡|早起|喝水|泡脚|刷牙|洗脸|敷面膜|剪指甲|理发|刮胡子|换衣服|熨衣服|洗鞋|擦鞋|晒衣|收衣服|叠衣服|整理餐桌|洗碗筷|擦饭桌|收拾厨房|打扫客厅|清扫卧室|清洁卫生间|整理书桌|清理桌面|归档文件|备份资料|导出数据|导入记录|同步进度|发布版本|监控告警|排查故障|修复漏洞|重构代码|补充文档|核对数据|校验参数|过滤结果|排序列表|重命名文件|同步代码|部署环境|测试用例|更新依赖|优化性能|增加功能|清理缓存|打包产物|处理|准备|购买|烹饪|切|炒|蒸|煮|炖|焯|拌|腌|烤|煎|焖|烧|泡|淋|撒|放|加|抓|捏|揉|擀|卷|包|填|夹|挑|熬|煨|烩|汆|涮|卤|熏|腊|风干|发酵|chore|fix|add|update|remove|cleanup|refactor|deploy|backup|document|improve|rename|sort|filter|validate|sync|release|upgrade|extract|import|export|check|review|clean|reorganize|wash|mop|dust|vacuum|laundry|cook|buy|study|exercise|walk|run|read|write|book|pay|call|meet|send|post|review|test|build|remove|update|delete|create|edit|close|open|merge|pull|push|commit|deploy|configure|debug|optimize|archive|compress|split|trim|recycle|notify|arrange|record|prepare|tidy|iron|sew|shop|grocery|feed|water|take|pick|drop|email|message|remind|schedule|plan|learn|practice|train|stretch|meditate|sleep|wake|drink|dry|fold|scrub|wipe|sweep|organize|backup|restore|export|import|configure|release|upgrade|add|refactor|improve|filter|validate|check|review|clean|reorganize|test|build/;

function annotate(text, sourceKind) {
  const cats = [];
  let block = null;
  for (const [re, id] of SLOT_RULES) { if (re.test(text)) { block = id; break; } }
  if (block) cats.push('time_slot');
  if (REL_RE.test(text)) cats.push('rel_time');
  const hasFreq = FREQ_RE.test(text);
  if (hasFreq) cats.push('frequency');
  if (SEQ_RE.test(text)) cats.push('seq');
  let est = null;
  let m;
  if (/半小时|半个钟头/.test(text)) est = 30;
  else if ((m = text.match(/(\d+(?:\.\d+)?)\s*分钟/))) est = Math.round(Number(m[1]));
  else if ((m = text.match(/(\d+(?:\.\d+)?)\s*小时/))) est = Math.round(Number(m[1]) * 60);
  else if (/两小时/.test(text)) est = 120;
  else if ((m = text.match(/(\d+)\s*(?:个)?\s*(?:格|块)/))) est = Math.round(Number(m[1]) * 30);
  if (est != null) cats.push('duration');
  if (QTY_RE.test(text)) cats.push('quantity');
  if (PERSON_RE.test(text)) cats.push('person');
  if (COLL_RE.test(text)) cats.push('colloquial');
  if (Q_RE.test(text)) cats.push('question');
  if (text.length >= 30) cats.push('long');
  if (text.length <= 4) cats.push('short');
  if (/[A-Za-z]/.test(text) || /[😊✅🧪📦📝🧹🍳🏋️🙏]/.test(text) || /[，,。！？；：、]{2,}/.test(text)) cats.push('mixed');

  const isDev = sourceKind === 'github-issue' || sourceKind === 'github-pr';
  const isChat = CHAT_RE.test(text);
  const taskLike = TASK_VERB.test(text);

  const expect = { block: null, hasRhythm: null, est: null, isChat: isChat || null };
  if (isDev) {
    expect.hasRhythm = null; expect.block = null; expect.est = null;
  } else {
    expect.block = block;
    /* 仅对频率副词开头的短句断言节奏；描述性散文不强制，避免把歧义当缺陷 */
    const descTail = /(越多|越少|越高|越低|越好|越差|越大|越小)$/.test(text);
    const freqLed = /^(每天|每日|天天|每晚|每早|每周|每月|隔天|隔\d+天|每\d+天|周末|双休|工作日)/.test(text) && !descTail;
    expect.hasRhythm = freqLed ? (hasFreq || SEQ_RE.test(text)) : null;
    expect.est = est;
  }
  return { categories: [...new Set(cats)], expect };
}

/* ── 汇总 ── */
const seen = new Set();
const items = [];
function push(text, sourceUrl, sourceKind) {
  const t = text.replace(/\s+/g, ' ').trim();
  if (t.length < 2 || t.length > 60) return;
  const k = t.toLowerCase();
  if (seen.has(k)) return;
  seen.add(k);
  const { categories, expect } = annotate(t, sourceKind);
  items.push({ text: t, source_url: sourceUrl, source_kind: sourceKind, categories, expect });
}

const cleanGh = g => !NOISE.test(g.text) && g.text.length >= 3 && g.text.length <= 50;
const weak = g => WEAK_RE.test(g.text);
const WEAK_RE = new RegExp([REL_RE.source, FREQ_RE.source, SLOT_RULES.map(r => r[0].source).join('|'), SEQ_RE.source, COLL_RE.source, PERSON_RE.source, Q_RE.source, '半小时|两小时|分钟|小时'].join('|'));

const g2 = gh2.filter(cleanGh);
const budgets = [
  { list: g2.filter(g => COLL_RE.test(g.text)), cap: 70 },
  { list: g2.filter(g => Q_RE.test(g.text) && !COLL_RE.test(g.text)), cap: 60 },
  { list: g2.filter(g => PERSON_RE.test(g.text) && !COLL_RE.test(g.text) && !Q_RE.test(g.text)), cap: 50 },
  { list: g2.filter(g => weak(g) && !COLL_RE.test(g.text) && !Q_RE.test(g.text) && !PERSON_RE.test(g.text)), cap: 90 },
  { list: g2.filter(g => !weak(g)), cap: 20 },
  { list: gh1.filter(cleanGh), cap: 30 }
];

for (const b of budgets) {
  let n = 0;
  for (const g of b.list) {
    if (n >= b.cap) break;
    push(g.text, g.source_url, g.source_kind);
    n++;
  }
}

/* 网页抽取 */
const WEB_CAP = 30;
const UNIT_RE = /\d+\s*(克|瓣|个|只|条|斤|杯|片|包|袋|盒|瓶|台|份|粒|张|双|套|把|勺|组|次|分钟|小时|格|块|g|kg|字|篇|条)/;
for (const src of WEB_SOURCES) {
  try {
    const r = await fetch(src.url, { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' } });
    if (!r.ok) { console.warn('http', r.status, src.url); continue; }
    const text = strip(await r.text());
    const parts = text.split(/[•·–—\-*|,，;；、]/).map(cleanItem).filter(Boolean);
    let added = 0;
    for (const p of parts) {
      if (added >= WEB_CAP) break;
      if (PROSE.test(p)) continue;
      const hasUnit = UNIT_RE.test(p);
      const hasVerb = TASK_VERB.test(p);
      const shortNoun = p.length <= 8 && /[一-龥]/.test(p) && !/[，,。！？；：]/.test(p);
      if (!hasUnit && !hasVerb && !shortNoun) continue;
      const cjk = (p.match(/[一-龥]/g) || []).length;
      if (cjk > 14 && !hasUnit && !hasVerb) continue;
      const before = items.length;
      push(p, src.url, 'web-list');
      if (items.length > before) added++;
    }
    console.log(`${src.label}: +${added}`);
  } catch (e) { console.warn('err', src.url, e.message); }
}

const out = {
  meta: {
    generated: new Date().toISOString(),
    parser: 'AI.parseQuick (js/ai.js)',
    note: 'expect 字段仅标 block/hasRhythm/est/isChat；null 表示不检查。GitHub issue/PR 标题多为开发任务，时间词不作为个人计划强制断言。'
  },
  items
};
writeFileSync('tools/corpus.json', JSON.stringify(out, null, 2), 'utf8');
console.log('total items:', items.length, 'bytes:', JSON.stringify(out).length);
