// What a card is about, as an icon: worked out from its words, so nobody has to choose one. Its title says most, then its
// question, then its text. The choices and answers are never read (the icon must not give one away). English words match
// from their start ("ecolog" finds ecology and ecological; a word ending in "." only itself or its plural); Chinese ones
// anywhere. A card whose words say nothing we have a drawing for keeps its kind's icon.
import type { Module } from "./types";
import { plainText } from "./markdown";

/** [icon, words]. The second list, after "~", is of weaker words: what a class does rather than what it studies. */
const TOPICS: [string, string][] = [
  ["leaf", "photosynthe ecosystem ecolog leaf. leaves habitat nature. botan plant. foliage 光合作用 光合 生态 叶 植物 大自然 栖息"],
  ["tree", "tree. forest woodland rainforest kelp deforest wood. 树 森林 木材"],
  ["sprout", "seed. sprout germinat greenhouse garden soil farm agricultur crop. harvest grow. plant growth producer. 种子 发芽 温室 花园 土壤 农 种植 成长"],
  ["flower", "flower blossom pollinat petal bee. 花朵 开花 授粉"],
  ["paw", "food web animal mammal wildlife dog. cat. wolf wolves bear. predator prey. creature species food chain. zoo pet. invasive 动物 哺乳 野生 物种 食物链 猫 狗"],
  ["bird", "bird feather. wings. migrat penguin eagle 鸟 迁徙"],
  ["fish", "fish. fishes fishing coral reef. reefs. marine biolog plankton shark whale sea creature ocean life aquarium diver. dive. 鱼 珊瑚 海洋生物 浮游"],
  ["bug", "insect bug. bugs. beetle spider ant. ants. butterfl debug 昆虫 虫 蝴蝶 调试"],
  ["drop", "water. rain. liquid water cycle. hydrat moisture evaporat salt. drink. 水循环 液体 蒸发 雨水"],
  ["wave", "wave. ocean. oceans. sea. seas. tide. tides. current. currents. river. rivers. lake. beach surf marine deep sea trench deepest 海洋 大海 潮 波浪 河流 湖"],
  ["mountain", "mountain hill. geolog rock. rocks. mineral landform glacier erosion zone. zones. layer. 山 地质 岩石 冰川 地貌"],
  ["sun", "sun. sunlight solar daylight summer weather season. energy from the sun 太阳 阳光 夏天 季节"],
  ["cloud", "cloud. atmosphere air. gas. gases carbon cycle carbon dioxide wind. breath 大气 空气 气体 天空 呼吸"],
  ["volcano", "volcano earthquake eruption tectonic lava magma 火山 地震 板块"],
  ["fire", "fire. flame burn. combust wildfire 火焰 燃烧"],
  ["recycle", "recycl sustainab waste. plastic pollut reuse. environment climate compost carbon footprint 回收 可持续 垃圾 塑料 污染 环保 环境 气候"],
  ["flask", "chemi flask experiment lab. labs. chemical reaction acid. acids solution. molecul compound science. scientific 化学 实验 反应 分子 科学"],
  ["atom", "atom. atoms atomic electron proton nucle quantum physic particle 原子 电子 量子 物理 粒子"],
  ["dna", "dna gene. genes genetic heredit chromosom evolution mutation natural selection 基因 遗传 染色体 进化"],
  ["cell", "meiosis cell. cells. bacteria virus microb organism mitosis membrane biolog alive. signs of life 细胞 细菌 病毒 生物"],
  ["microscope", "microscop investigat lab report hypothes research scientific method 显微镜 研究 假设 探究"],
  ["magnet", "newton's law magnet attract. repel force. forces newton laws of motion gravity 磁 力学 牛顿 重力 引力"],
  ["bolt", "electric energy. energies circuit voltage current electricity power. lightning fuel. glow lights in the dark 电路 电流 电压 能量 能源 闪电"],
  ["rocket", "rocket launch. space. spacecraft spaceship astronaut mission. countdown startup rover 火箭 太空 航天 宇航 发射 探险"],
  ["planet", "planet mars. saturn jupiter venus orbit solar system galaxy galaxies astronom universe. 行星 火星 太阳系 银河 天文 宇宙 轨道"],
  ["moon", "moon lunar night. sleep. dream 月亮 月球 睡眠 夜晚"],
  ["thermometer", "temperature heat. thermal thermometer fever celsius 温度 热量 体温"],
  ["gear", "engineer machine. machines mechan gear. system. systems process. processes how it works automation 工程 机械 机器 系统 流程"],
  ["heart", "heart. blood circulat cardio love. kindness care. caring empath feel. feeling emotion wellbeing well-being health. 心脏 血液 爱 善良 情感 感受 健康"],
  ["brain", "brain psycholog cognit memory. mind. mindset neuro thinking metacognit critical thinking logic. reasoning 大脑 心理 认知 记忆 思维 思考 逻辑"],
  ["eye", "vision. sight. observ notice. noticing look again. perspective point of view 视觉 观察 视角"],
  ["bone", "bone. bones skeleton anatomy muscle body. 骨 解剖 肌肉 身体"],
  ["medical", "medic. medicine medical doctor hospital nurs. nursing disease first aid patient vaccin 医 疾病 急救 护理 疫苗"],
  ["apple", "apple. fruit. nutrition vitamin diet. vegetable 苹果 水果 营养 饮食 蔬菜"],
  ["food", "food. cook recipe kitchen meal. restaurant snack. eat. eating digest taste. 食物 烹饪 菜 餐 厨房 消化 吃"],
  ["cup", "coffee tea. cafe café warm-up. warm up. break. 咖啡 茶 热身 休息"],
  ["ball", "sport. sports. ball. soccer football basketball exercise. physical education fitness team game olympic 运动 体育 足球 篮球 锻炼"],
  ["calculator", "arithmetic addition subtract multipl division. decimal percent calculat add up total. sum. number. numbers. count. integer equation 算术 加法 减法 乘 除法 小数 百分 计算 数字 整数 方程"],
  ["pi", "math algebra calculus trigonom formula variable. variables. theorem derivative integral 数学 代数 微积分 公式 定理 变量"],
  ["pie", "fraction proportion ratio. ratios. 分数 比例"],
  ["triangle", "triangle geometr angle. angles. pythagor polygon trigon 三角 几何 角度 勾股"],
  ["shapes", "shape. shapes. pattern. patterns symmetr design. form. 形状 图案 对称 设计"],
  ["graph", "supply and demand graph. function. functions linear slope parabola coordinate trend. curve. stock. growth rate supply demand 函数 坐标 曲线 斜率 趋势 股票"],
  ["bars", "statistic data. chart. charts. average median survey poll. results. in numbers analytic log. 统计 数据 图表 平均 调查"],
  ["ruler", "measure length. distance how far scale. unit. units meter. centimeter perimeter surface area 测量 长度 距离 单位 周长 面积"],
  ["dice", "probabil chance. random dice. game. games. luck. 概率 随机 骰子 游戏"],
  ["coin", "taxation who paid money econom financ price. budget market. inflation bank. currency cost. tax. invest trade. 钱 经济 金融 价格 预算 通货 银行 货币 税 投资 贸易"],
  ["scales", "justice law. laws. legal supreme court rights. ethic fair. fairness compare comparison balance. pros and cons debate. 正义 法律 法院 权利 伦理 公平 比较 平衡"],
  ["pencil", "essay paragraph draft. drafting composition writing. write. sketch draw. drawing thesis stateme 作文 段落 写作 草稿 素描 画一"],
  ["book", "novel literatur book. books. reading. read. chapter library story. stories fiction textbook 小说 文学 书 阅读 章 图书馆 故事"],
  ["feather", "poem poet poetry author. shakespeare verse. sonnet 诗 作家 莎士比亚"],
  ["quote", "quote. quotes. quotation citation source. primary source evidence rhetoric appeal. appeals. 引用 引文 来源 证据 修辞"],
  ["letters", "alphabet letters. grammar spelling vocabulary phonics noun verb adjective syntax sentence 字母 语法 拼写 词汇 单词 名词 动词 句子"],
  ["translate", "translat languages spanish french german chinese mandarin japanese english bilingual esl. 翻译 语言 西班牙语 法语 德语 中文 日语 英语 外语"],
  ["speech", "conversation dialog discuss discussion forum introduce yourself small talk debate. greeting 对话 讨论 聊天 自我介绍 问候 打招呼"],
  ["mic", "pronunciation speech. speeches speak speaking public speaking podcast interview pronounc voice. record. recording pitch. present. presentation 演讲 口语 播客 采访 发音 录音 朗读"],
  ["music", "music song. songs. rhythm melod harmon piano guitar choir chord. orchestra jazz 音乐 歌 节奏 旋律 和声 钢琴 吉他 和弦 爵士"],
  ["ear", "listen hearing sound. sounds. 听力 聆听 声音"],
  ["palette", "paint. painting art. arts. artist color. colors colour. museum gallery creativ 绘画 艺术 美术 色彩 颜色 创意"],
  ["camera", "photo. photos. photograph camera portrait exposure 摄影 照片 相机"],
  ["film", "film. films. movie cinema documentary animation editing. 电影 纪录片 动画 剪辑"],
  ["mask", "romeo hamlet macbeth theater theatre drama. acting. actor. character. role play. role-play. 戏剧 表演 演员 角色"],
  ["person", "biograph identity who am i. self. leader. profile 传记 身份 自我 人物"],
  ["people", "societ communit sociolog populat culture. cultures. citizen teamwork class list. collab 社会 社区 人口 文化 公民 团队 小组 合作 同学"],
  ["handshake", "negotiat agreement partner contract treaty diplom cooperat deal with. 谈判 协议 合作伙伴 条约 外交 合同"],
  ["family", "family home. house. parent. childhood 家庭 家 父母 童年"],
  ["smile", "happy happiness joy. mood. fun. how is it going how do you feel 快乐 心情 幸福"],
  ["globe", "world. global globali internet. international earth. geograph countr 世界 全球 国际 地球 地理 国家"],
  ["map", "map. maps. route. journey silk road getting around 地图 路线 旅程 丝绸之路"],
  ["pin", "place. places. location city. cities. trip. travel tour. 地点 位置 城市 旅行 旅游"],
  ["compass", "explor expedition navigat direction discover adventure guide. 探索 导航 方向 发现 冒险"],
  ["columns", "republic estates-general declaration independence stamp act treason senate histor ancient rome. roman greek greece empire civiliz archaeolog museum. government politic democra constitution parliament 历史 古代 罗马 希腊 帝国 文明 考古 政府 政治 民主 宪法 议会"],
  ["crown", "cleopatra pharaoh bastille king. kings queen monarch dynasty medieval feudal royal 国王 女王 王朝 中世纪 君主 皇"],
  ["sword", "world war war. wars. battle military army. conflict soldier 战争 战役 军 冲突"],
  ["flag", "revolt rebellion nation. nations national independence revolution. revolutionary colonial election vote. voting 国旗 独立 革命 殖民 选举 投票"],
  ["factory", "industr factory factories manufactur production. steam engine 工业 工厂 制造 蒸汽"],
  ["ship", "ship. ships. sail voyage columbus captain navy port. 船 航海 哥伦布 舰"],
  ["plane", "flight airplane plane. aviation airport aircraft drone 飞机 飞行 航空"],
  ["car", "car. cars. traffic transport vehicle driv. driving train. bus. 汽车 交通 车"],
  ["building", "building architect urban skyscraper construction. base inspection 建筑 城镇 都市"],
  ["shop", "shop. store. retail customer consumer. sell. e-commerce buy. 商店 零售 顾客 消费者 购物"],
  ["briefcase", "business compan career job. jobs. workplace resume manag entrepreneur 商业 企业 公司 职业 工作 简历 管理 创业 策略"],
  ["megaphone", "marketing advertis campaign persua brand. announc propagand convinc media. 营销 广告 说服 品牌 宣传 公告"],
  ["code", "coding program. programs programm python javascript html loop. loops. variable type function call algorithm software string. print. 代码 编程 程序 循环 算法 软件"],
  ["laptop", "computer laptop website web. digital online. technology excel spreadsheet 电脑 计算机 网站 数字化 技术"],
  ["robot", "robot artificial intelligence ai. machine learning chatbot chatgpt neural network 机器人 人工智能 机器学习"],
  ["chip", "hardware chip. cpu semiconductor binary circuit board arduino 硬件 芯片 处理器 二进制"],
  ["database", "database sql. storage. data structure big data 数据库 存储"],
  ["phone", "phone. phones smartphone mobile. app. apps. social media 手机 应用 社交媒体"],
  ["wifi", "network. networks wifi wireless signal. 网络 无线 信号"],
  ["shield", "safety security protect cyber immune trust. threat 安全 保护 防御 免疫 信任 风险"],
  ["lock", "password privacy private encrypt access. permission who can join gets a card 密码 隐私 加密 权限"],
  ["branch", "branch decision tree. flowchart version control git. 分支 决策 流程图"],
  ["cards", "card. cards. deck. flashcard "], // Chinese 卡 is in too many other words
  ["layers", "card group levels. stack. 层次 层级"],
  ["bulb", "invent innovat brainstorm inspir insight 想法 点子 发明 创新 灵感 提示"],
  ["calendar", "date. dates. week. weeks. schedule calendar month. year. timeline deadline daily today's 日期 日历 星期 周计划 月份 时间表 年份"],
  ["clock", "time. hour. minute. clock. punctual time management 时间 时钟 小时"],
  ["hourglass", "waiting waited. century. era. past. prehistor 等待 世纪 时代"],
  ["mail", "email messages. mail. letter to inbox invite. invitation 邮件 信件 消息 邀请"],
  ["keyboard", "keyboard shortcut typing. 键盘 快捷键 打字"],
  ["undo", "undo. mistake. mistakes. correct. error. errors. revise. revision fix. fixing try again 错误 改错 修改 撤销"],
  ["image", "picture. pictures. illustrat visual. cover for photo of 图片 插图"],
  ["table", "table. tables. matrix side by side worksheet periodic 表格 矩阵 工作表 对照"],
  ["key", "key. keys. solution key. unlock answer key 钥匙 关键"],
  ["tools", "tool. tools. building a repair craft. maker setting up 工具 制作 修理 项目 动手"],
  ["door", "~welcome. start here getting started orientation first day 欢迎 开始 入门 第一天"],
  ["gift", "gift. bonus holiday birthday celebrat festival 礼物 奖励 节日 生日 庆祝"],
  // What a class does: only when nothing above says what it's about.
  ["people", "~team. teams. crew group. groups. classmate peer. 小组"],
  ["person", "~student."],
  ["speech", "~talk. chat. share. hello."],
  ["bulb", "~hint. tip. tips. idea. ideas. why not explain."],
  ["tools", "~build. project. make a make something"],
  ["film", "~watch. video. 视频"],
  ["target", "~goal objective target. aim. focus. 目标"],
  ["trophy", "~challenge stretch. competit award badge final win. 挑战 比赛 奖 竞赛"],
  ["check", "~quick check check. quiz test. exam. self-check ready. 测验 检查 考试 小测"],
  ["graduation", "~graduat university college school. teach. learn. lesson 毕业 大学 学校 学习 课程"],
  ["thumb", "~feedback opinion. good. convinced 反馈 评价 意见"],
  ["hand", "~your turn. try it. try. practice. help. who needs volunteer 轮到你 试一试 练习 帮助"],
  ["list", "~list. checklist outline summary rules. reading pack 清单 列表 顺序 大纲 总结 规则"],
  ["steps", "~step. steps. how to sequence stages. 步骤 阶段 怎么做"],
  ["puzzle", "~puzzle problem. problem solving riddle match. 谜 问题解决 难题 配对"],
  ["magnifier", "~search. review. let's go over find. analy detail look closer 复习 回顾 分析 查找 细节"],
  ["star", "~favorite favourite highlight reflect goal setting important. 最喜欢 重点 反思"],
  ["question", "~question what if. curious wonder. how much do you know 疑问 好奇 提问"],
];

type Word = { icon: string; re: RegExp; len: number; weak: boolean };
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** The words above, read once. A run of words is a phrase when only its last one carries on ("food chain."), so every
 *  entry is split at spaces, except those listed here. */
const PHRASES = ["food chain", "water cycle", "ocean life", "sea creature", "deep sea", "marine biolog", "energy from the sun", "carbon cycle", "carbon dioxide", "carbon footprint", "lab report", "scientific method", "natural selection", "signs of life", "how it works", "critical thinking", "point of view", "look again", "first aid", "physical education", "team game", "warm up", "add up", "in numbers", "how far", "growth rate", "supply demand", "pros and cons", "thesis stateme", "primary source", "introduce yourself", "small talk", "public speaking", "role play", "who am i", "class list", "deal with", "how is it going", "how do you feel", "silk road", "getting around", "where is", "where are", "steam engine", "base inspection", "machine learning", "artificial intelligence", "neural network", "variable type", "function call", "circuit board", "data structure", "big data", "social media", "decision tree", "version control", "card group", "why not", "time management", "letter to", "type the", "try again", "cover for", "photo of", "side by side", "solution key", "answer key", "building a", "make a", "make something", "setting up", "start here", "getting started", "first day", "who can join", "gets a card", "solar system", "lights in the dark", "quick check", "your turn", "try it", "who needs", "reading pack", "how to", "problem solving", "let's go over", "look closer", "goal setting", "what if", "how much do you know", "plant growth", "chemical reaction", "supreme court", "surface area", "laws of motion", "supply and demand", "world war", "newton's law", "food web", "stamp act", "who paid"];
const CJK = /[㐀-鿿]/;
const WORDS: Word[] = TOPICS.flatMap(([icon, text]) => {
  const weak = text.startsWith("~");
  let rest = text.replace("~", "");
  const found: string[] = [];
  for (const p of PHRASES) if (rest.includes(p)) { const at = rest.indexOf(p); const end = rest[at + p.length] === "." ? "." : ""; found.push(p + end); rest = rest.slice(0, at) + rest.slice(at + p.length + end.length); }
  found.push(...rest.split(/\s+/).filter(Boolean));
  return found.map((w) => {
    if (CJK.test(w)) return { icon, weak, len: w.length * 3, re: new RegExp(esc(w)) };
    const whole = w.endsWith(".");
    const base = whole ? w.slice(0, -1) : w;
    return { icon, weak, len: base.length, re: new RegExp(`(?<![\\p{L}\\p{N}])${esc(base).replace(/ /g, "\\s+")}${whole ? "(?:e?s)?(?![\\p{L}\\p{N}])" : ""}`, "iu") };
  });
});

const memo = new Map<string, string | undefined>();
/** Sentences that say how to answer ("Pick all that apply.", "Put the steps in order."), not what the card is about. */
const HOW = /^\s*(?:(?:please|now)\s+)?(?:(?:pick|choose|select|tick|check|click|tap|drag|match|type|put|order|sort|arrange)\b.{0,50}?\b(?:apply|answers?|options?|one|ones|below|order|blanks?|boxes?|cards?|steps?|correct)\b|which (?:one|of (?:these|the following))\b|true or false\b|fill in\b|write your answer|type (?:it|the)\b)|^\s*(?:选出|选择|请选|把.{0,12}排序|判断对错|填空)/iu;
/** Phrases whose words mean something else in them. */
const OTHER = /\b(?:body language|(?:use of|white|personal|safe|blank) space|your place|take place)\b/gi;
const about = (text: string) => text.split(/(?<=[.?!。？！])\s*|\n+/).filter((s) => !HOW.test(s)).join(" ").replace(OTHER, " ");
/**
 * The topic icon for some words, if they're about something we have a drawing for. A wrong icon is worse than a plain
 * one: the title decides; words met only in the question and text do when there are several of one topic; and when two
 * topics come out about even there's no icon.
 */
export function topicOf(title: string, question = "", body = ""): string | undefined {
  const key = `${title}\n${question}\n${body}`;
  if (memo.has(key)) return memo.get(key);
  const t = HOW.test(title) && /\b(?:cards?|answers?|options?)\b/i.test(title) ? "" : title.replace(OTHER, " "), rest = about(question) + "\n" + about(body);
  const found = new Map<string, { title: number; rest: number; words: number }>();
  for (const w of WORDS) {
    const inTitle = w.re.test(t);
    const n = w.weak || (w.len < 4 && !inTitle) ? 0 : Math.min(rest.split(w.re).length - 1, 2);
    if (!inTitle && !n) continue;
    const f = found.get(w.icon) ?? { title: 0, rest: 0, words: 0 };
    // In a title a longer, more particular word wins.
    if (inTitle) f.title += (w.weak ? 2 : 10) + Math.min(w.len, 12) / 4;
    f.rest += n; f.words += n ? 1 : 0;
    found.set(w.icon, f);
  }
  const named = [...found].some(([, f]) => f.title); // then the text only helps choose among what the title names
  const scored = [...found].filter(([, f]) => !named || f.title).map(([icon, f]) => ({ icon, f, s: f.title + Math.min(f.rest, 4) })).sort((a, b) => b.s - a.s);
  const [a, b] = scored;
  let icon: string | undefined;
  if (a?.f.title && (!b || a.s - b.s >= 0.25)) icon = a.icon;
  else if (a && !a.f.title && a.f.rest >= 4 && a.f.words >= 2 && a.f.rest - (b?.f.rest ?? 0) >= 2) icon = a.icon;
  if (memo.size > 4000) memo.clear();
  memo.set(key, icon);
  return icon;
}
export function topicOfCard(m: Pick<Module, "title" | "body" | "questions">): string | undefined {
  return topicOf(m.title ?? "", m.questions?.[0]?.text ?? "", plainText((m.body ?? "").slice(0, 1500), { tables: false }).slice(0, 600));
}
