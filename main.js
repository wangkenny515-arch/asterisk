'use strict';

/* ======================================================================
   Asterisk — 划词即译的英文精读插件
   Copyright (c) 2026 Zhijian Wang
   原创与著作权：本文件的全部代码、结构设计、交互逻辑与文案均由作者独立创作。

   本程序按 GNU 通用公共许可证第 3 版（GPL-3.0）授权发布，见仓库根目录 LICENSE：
   可自由使用、研究、分享和修改；再分发（含修改版）须继续以 GPL-3.0 开源，
   保留本版权声明与作者署名。完整条款以 LICENSE 为准。

   本水印用于标明作品归属，是**署名声明**，不是防拷贝技术措施。
   ====================================================================== */

const { Plugin, PluginSettingTab, Setting, Notice, requestUrl, MarkdownView, Modal, Menu, Platform, TFile } = require('obsidian');

/* 作品标识：多处埋点用它做一致性校验（tools/verify-origin.py 会核对） */
const ORIGIN = {
	author: 'Zhijian Wang',
	project: 'Asterisk',
	since: '2026-09-28',
	mark: 'ASTERISK-ORIGIN-7f3c9a2e',
	fingerprint: 'Asterisk/obsidian-bilingual-reader',
};

/* ============================ 默认设置 ============================ */

const DEFAULT_SETTINGS = {
	apiBaseUrl: 'https://api.deepseek.com',
	apiKey: '',
	model: 'deepseek-flash',
	targetLang: '中文简体',
	contextAi: true,      /* 语境翻译开关 */
	showSource: true,     /* 中英对照开关 */
	autoPopup: true,
	miniRight: 'speak',   /* 划词小条右边那个按钮：speak=朗读这段英文（默认）/ vocab=记笔记 / none=不要 */
	autoSpeak: false,
	accent: 'us',
	ttsMode: 'baidu',   /* 默认百度：国内直连、最自然；失败会自动降级到系统语音（不会没声） */
	ttsBaseUrl: '',
	ttsApiKey: '',
	ttsModel: 'tts-1',
	ttsVoice: 'alloy',
	systemVoice: '',
	zhSource: 'baidu',   /* 中文默认走百度（自然、国内直连、比系统语音好听得多） */
	zhSystemVoice: '',
	readRate: 1.0,
	showExamples: true,
	showUsage: true,      /* 卡片上的"详细解释（用法）"：关掉后只留释义 */
	showTags: true,       /* 词头右边那排考纲标签（中考 / 四级 / 考研…） */
	showExplain: true,
	showStructure: true,
	interfaceLang: 'auto',
	aboutSeen: false,     /* 设置页第一次打开时自动展开一次「详细介绍」，之后就不再自动展开 */
	settingsTab: 'look',
	settingsTab: 'look',  /* 设置页顶栏停在哪个标签（look/interact/vocab/tts/quiz/adv/donate） */
	/* 归属标记：会随 data.json 一起写到使用者机器上。
	   没有功能作用，删掉也不报错 —— 但删过之后 verify-origin.py 会发现 main.js 里少了一条。 */
	__origin: 'ASTERISK-ORIGIN-7f3c9a2e',
	sourceLang: '自动',
	vocabFolder: '',       /* 笔记文件夹。留空 = 按界面语言取默认名（生词本 / Vocabulary）；
	                          也可以写子文件夹（0-Notes/生词本）；索引页会叫 0-<末段名>.md，好在文件列表里排第一 */
	/* 阅读题一律追加在文章末尾的「阅读理解」小节里（不再单独建文件） */
	quizDiff: 'medium',
	autoRootNotes: true,
	linkRelated: true,
	pickForm: true,        /* 记笔记前先让用户挑形式：starting → start / started … */
	surface: 'all',        /* 总开关：all / note / web / off */
	examPlan: 'kaoyan1',      /* 考试计划：决定词条 importance 的星级，取 QUIZ_STYLES 的 id（'none' = 不评） */
	promptFile: '',   /* 留空 = 用插件内置的完整提示词；填仓库内 md 路径可覆盖它 */
	/* 词典接口：留空 = 内置有道免费词典；填了就走自己的接口（{word} 占位） */
	dictUrl: '',
	dictKey: '',
	/* 离线 / 自定义句子翻译接口：留空 = 内置的免费在线翻译；填了就优先走它（{text} 占位） */
	offlineMtUrl: '',
	offlineMtKey: '',
	surfaceLast: 'all',    /* 关掉之前的那一档，方便一键恢复 */
	cardWidth: 'auto',     /* 卡片宽度：auto / narrow / normal / wide */
	cardFont: 1,           /* 卡片正文字号缩放：0.85 ~ 1.4 */
	themeColor: 'green',   /* 主题色：green（默认）/ pink / yellow / blue */
	cardScheme: 'auto',    /* 卡片明暗：auto（跟随 Obsidian）/ light / dark */
	boldLinkColor: true,   /* 笔记里加粗的双链（**[[链接]]**）用主题的粗体色；关掉则跟随普通链接色 */
	sentenceMarker: '',     /* 句子笔记句末小标记的显示文字；留空 = 按目标语言自动（📝笔记 / 📝Note / 📝ノート） */
	brandMark: 'wordmark',  /* 左上角标志：wordmark（文字图标，默认）/ icon（图形 logo） */
	thinkLevel: 'off',     /* 推理程度（语境讲解 / 句子拆解）：轻度=off，高=low，Max=high */
	quizThink: 'low',      /* 出题的推理程度，单独一档，默认「高」= low */
};

/* 划词卡片上可以由模型按这个词的实际情况挑选的附加区块（见 vocabEntry 的 card 字段） */
const CARD_KEYS = ['usage', 'collocations', 'root', 'confusables', 'examples', 'notes', 'mnemonic'];

/* 重修老笔记时，这些 frontmatter 字段换成刚生成的；其余（mastery、created、自定义属性）原样保留 */
const FRONT_REFRESH = ['word', 'pos', 'meaning', 'root', 'importance'];

/* ============================ 阅读理解出题风格 ============================ */

const QUIZ_DIFFS = [
	{ id: 'easy', key: 'quizDiffEasy', brief: 'quizDiffEasyBrief' },
	{ id: 'medium', key: 'quizDiffMedium', brief: 'quizDiffMediumBrief' },
	{ id: 'hard', key: 'quizDiffHard', brief: 'quizDiffHardBrief' },
];

const QUIZ_DIFFS_PROMPT = {
	easy: '干扰项强度：低（但题型配比、题干句式与选项长度仍按该考试的真题标准执行，不得因此把题目全出成细节题）。选项尽量贴着原文的说法，正确项与错误项差别明显。',
	medium: '干扰项强度：中，与该考试真题相当。选项一律换成同义说法，干扰项使用该考试常见的几种手法，考生要在近义表达之间辨出真正对得上的那一个。',
	hard: '干扰项强度：高，整套题的难度不得低于该考试的真题水平。硬性要求：(1) 正确项与原文任何单句都不能构成同义替换，必须整合至少两处信息才能得出；(2) 至少两个干扰项要让读懂了整段的考生仍需回原文核对两遍才能排除；(3) 必用的手法：局部正确但整体错误、过度推断、与原文态度相反、原文确有其事但答非所问；(4) 正确项不得是四个选项里最长或最全面的那个，避免凭印象选对；(5) 难度只能来自“分辨选项”，不许靠生僻词或超纲背景。',
};

const QUIZ_STYLES = [
	{ id: 'kaoyan1', name: '考研英语一', nameEn: 'Postgraduate English I',
		brief: '5 题｜四个选项都像成立，干扰项把原文片段挪位重组，有时译成中文也难保选对',
		briefEn: '5 items · All four options look plausible; distractors relocate and recombine fragments of the text — sometimes even a Chinese translation will not secure the answer' },
	{ id: 'kaoyan2', name: '考研英语二', nameEn: 'Postgraduate English II',
		brief: '5 题｜重在细节与主旨，选项贴着原文走，考的是读得细、抓得准',
		briefEn: '5 items · Mostly detail and main idea, with options kept close to the text' },
	{ id: 'tem4', name: '专四阅读', nameEn: 'TEM-4 Reading',
		brief: '5 题｜细节与主旨为先，夹着词义与态度题，考的是底子扎不扎实',
		briefEn: '5 items · Detail and main idea first, with vocabulary and attitude items mixed in' },
	{ id: 'tem8', name: '专八阅读', nameEn: 'TEM-8 Reading',
		brief: '5 题｜文章偏长、选项偏绕，常在修辞手法与言外之意上设问',
		briefEn: '5 items · Longer passages and more convoluted options, often asking about rhetoric and implication' },
	{ id: 'cet6', name: '六级阅读', nameEn: 'CET-6 Reading',
		brief: '5 题｜定位、概括、推断混着来，考的是读得快、抓得住重点',
		briefEn: '5 items · Locating, summarising and inference mixed together' },
	{ id: 'cet4', name: '四级阅读', nameEn: 'CET-4 Reading',
		brief: '5 题｜以细节为主，答案在原文里有明确落点，考的是读得全',
		briefEn: '5 items · Mostly detail, with the answer anchored to a definite line in the text' },
	{ id: 'gaokao', name: '高考英语', nameEn: 'Gaokao English',
		brief: '4 题｜题干选项都短，读通段落就能作答',
		briefEn: '4 items · Short stems and options, answerable once the paragraph is read through' },
	{ id: 'ielts', name: '雅思阅读', nameEn: 'IELTS Reading',
		brief: '5 题｜考定位的精确度，以及 TRUE / FALSE / NOT GIVEN 的严格边界',
		briefEn: '5 items · Tests locating precision and the strict TRUE / FALSE / NOT GIVEN boundary' },
	{ id: 'toefl', name: '托福阅读', nameEn: 'TOEFL Reading',
		brief: '5 题｜题干指向明确的段落，选项靠同义替换来分辨，还要会排除',
		briefEn: '5 items · Stems point to a specific paragraph; options are settled by paraphrase and elimination' },
	{ id: 'gre', name: 'GRE 阅读', nameEn: 'GRE Reading',
		brief: '5 题｜考逻辑与立场：句子长、指代绕，常问"作者引用这句是为了什么"',
		briefEn: '5 items · Logic and stance: long sentences, tangled reference, often asking why the author cites a line' },
];

/* 总开关的四个档位 */
const SURFACES = [
	{ id: 'all', label: 'surfaceAll' },
	{ id: 'note', label: 'surfaceNote' },
	{ id: 'web', label: 'surfaceWeb' },
	{ id: 'off', label: 'surfaceOff' },
];

/* 注入进 Obsidian 内置浏览器（<webview>）的划词脚本 */
const BR_WEB_SCRIPT = [
	'(function () {',
	'  if (window.__brSel) return;',
	'  window.__brSel = 1;',
	'  function nearOf(sel) {',
	'    try {',
	'      var r = sel.getRangeAt(0);',
	'      var node = r.startContainer;',
	'      if (!node || node.nodeType !== 3) return "";',
	'      var full = node.textContent || "";',
	'      var s0 = Math.min(r.startOffset, full.length), e0 = Math.min(r.endOffset, full.length);',
	'      var picked = full.slice(s0, e0);',
	'      if (picked.length > 120) return "";',
	'      var a = Math.max(0, s0 - 800);',
	'      var b = Math.min(full.length, e0 + 800);',
	'      return (full.slice(a, s0) + "\\u27E6" + picked + "\\u27E7" + full.slice(e0, b)).replace(/\\s+/g, " ").trim();',
	'    } catch (e) { return ""; }',
	'  }',
	'  function sentenceOf(sel) {',
	'    try {',
	'      var r = sel.getRangeAt(0);',
	'      var node = r.startContainer;',
	'      if (!node || node.nodeType !== 3) return "";',
	'      var full = node.textContent || "";',
	'      var off = Math.min(r.startOffset, full.length);',
	'      var a = off, b = off;',
	'      while (a > 0 && !/[.!?\u3002\uFF01\uFF1F]/.test(full[a - 1])) a--;',
	'      while (b < full.length && !/[.!?\u3002\uFF01\uFF1F]/.test(full[b])) b++;',
	'      if (b < full.length) b++;',
	'      var out = full.slice(a, b).trim();',
	'      return out.length >= 8 && out.length <= 400 ? out : "";',
	'    } catch (e) { return ""; }',
	'  }',
	'  document.addEventListener("mousedown", function () { try { if (!window.__brOff) console.log("__BR_DOWN__"); } catch (e) {} }, true);',
	'  document.addEventListener("mouseup", function () {',
	'    if (window.__brOff) return;',
	'    setTimeout(function () {',
	'      try {',
	'        if (window.__brOff) return;',
	'        var sel = window.getSelection();',
	'        if (!sel || !sel.rangeCount) return;',
	'        var text = String(sel.toString() || "").trim();',
	'        if (!text) return;',
	'        if (text.length > 1500) text = text.slice(0, 1500) + "\\u2026";',
	'        var rc = sel.getRangeAt(0).getBoundingClientRect();',
	'        if (!rc || (!rc.width && !rc.height)) return;',
	'        console.log("__BR_SEL__" + JSON.stringify({',
	'          text: text,',
	'          near: nearOf(sel),',
	'          sentence: sentenceOf(sel),',
	'          left: rc.left, top: rc.top, right: rc.right, bottom: rc.bottom,',
	'          url: location.href,',
	'          title: document.title',
	'        }));',
	'      } catch (e) {}',
	'    }, 10);',
	'  }, true);',
	'})();',
].join('\n');

/* 每种考试的命题规范：题型配比、惯用题干、选项长度、干扰手法、特别要求 */
const QUIZ_SPECS = {
	kaoyan1: {
		types: '主旨要义 1、具体信息 1、推理判断 1、词义句意 1、作者态度 1',
		stem: 'It can be inferred from Paragraph N that… / The word “X” (Para. N) most probably means… / The author\u2019s attitude towards… is… / In the last paragraph, the author suggests…',
		opts: '每题选项不少于 12 个单词，四个选项都写成完整从句，长度差不超过 3 个单词',
		traps: '偷换程度（some→all、may→must、partly→entirely）、正话反说、以偏概全、张冠李戴、原文确有其事但答非所问',
		note: '词义句意题考的是该词在本文语境下的意思：正确项必须是语境义，干扰项要故意用这个词最常见的词典义来骗人。',
	},
	kaoyan2: {
		types: '具体信息 2、主旨要义 1、推理判断 1、词义句意 1',
		stem: 'According to Paragraph N… / What can be learned about… / The word “X” most probably means…',
		opts: '每题选项不少于 10 个单词',
		traps: '偷换范围、以偏概全、张冠李戴、与原文相反',
		note: '定位感比英语一强，答案能落到原文某处，但选项仍需改写，不得照抄原词。',
	},
	tem4: {
		types: '细节理解 1、主旨大意 1、词义猜测 1、观点态度 1、推理判断 1',
		stem: 'What is the main idea of the passage? / The word “X” in Paragraph N means…',
		opts: '每题选项不少于 10 个单词',
		traps: '偷换细节、以偏概全、无中生有',
		note: '题目整体贴近文本表层，但仍要有至少一道需要整合两处信息的题。',
	},
	tem8: {
		types: '细节理解 1、推理判断 1、词义句意 1、作者态度 1、修辞目的 1',
		stem: 'The author quotes… in order to… / Which of the following best describes… / It can be concluded from the passage that…',
		opts: '每题选项不少于 12 个单词，允许 15 词以上的长选项',
		traps: '偷换程度、局部正确但整体错误、过度推断、原文确有其事但答非所问',
		note: '修辞目的题必须问“作者提到某句是为了什么”，答案指向论证作用而不是字面内容；词义题同样考语境义。',
	},
	cet6: {
		types: '细节理解 2、主旨大意 1、推理判断 1、词义猜测 1',
		stem: 'What do we learn about… / The word “X” refers to… / What is the passage mainly about?',
		opts: '每题选项不少于 9 个单词',
		traps: '偷换范围、以偏概全、张冠李戴',
		note: '重定位与概括，允许一道轻量推断题。',
	},
	cet4: {
		types: '细节理解 3、主旨大意 1、词义猜测 1',
		stem: 'According to the passage… / The word “X” in the passage means…',
		opts: '每题选项 6-12 个单词',
		traps: '偷换细节、与原文相反',
		note: '答案在原文有明确落点，不考跨段推断。',
	},
	gaokao: {
		types: '细节理解 2、推理判断 1、主旨大意 1',
		stem: 'What is the main purpose of… / Why does the author mention… / What can we infer from…',
		opts: '题干与选项都短，选项 6-10 个单词',
		traps: '偷换细节、无中生有',
		note: '读通段落即可作答，不要设置需要背景知识的题。',
	},
	ielts: {
		types: '细节定位 2、事实判断（区分 TRUE / FALSE / NOT GIVEN）2、作者观点 1',
		stem: 'According to Paragraph N, which of the following is TRUE? / The author mentions… in order to…',
		opts: '每题选项不少于 9 个单词',
		traps: '把“原文没说”写成看起来合理的论断、把部分成立说成完全成立',
		note: '事实判断题的四个选项里，必须有一个“原文未提及”的干扰项——它读起来合理，但原文既没支持也没否定。',
	},
	toefl: {
		types: '事实信息 1、否定事实信息 1、推断 1、词汇 1、句子简化 1',
		stem: 'According to Paragraph N… / Which of the following is NOT mentioned… / The author mentions… in order to… / Which of the following best expresses the essential information of the highlighted sentence?',
		opts: '每题选项不少于 10 个单词',
		traps: '把一个真实细节安到错误的段落、偷换因果、遗漏关键转折',
		note: '否定事实信息题（EXCEPT / NOT）必须三真一假，四个选项都要能在原文找到落点；句子简化题的正确项要在保留原句核心逻辑的前提下压缩，干扰项分别漏掉转折、因果或让步关系。',
	},
	gre: {
		types: '推断 2、作者态度 1、句子作用 1、逻辑关系 1',
		stem: 'The author mentions… primarily in order to… / Which of the following best describes the function of… / It can be inferred that the author would agree that…',
		opts: '每题选项不少于 12 个单词，允许 18 词以上的长选项',
		traps: '把论证作用说成事实陈述、过度推断、把让步语气读成主张',
		note: 'GRE 只考“为什么这么说”和“能推出什么”，不考细节复述；正确项往往是某一段论证逻辑的抽象概括。',
	},
};

/* 把模型给的东西归一成实心星级（1-5 颗）；认不出就返回空串 */
function starsOf(v) {
	const t = String(v == null ? '' : v);
	const n = (t.match(/★/g) || []).length || (t.match(/\*/g) || []).length;
	if (!n) return '';
	return '★'.repeat(Math.max(1, Math.min(5, n)));
}

function examPlanName(id, uiLang) {
	if (!id || id === 'none') return '';
	const st = QUIZ_STYLES.find((x) => x.id === id);
	if (!st) return '';
	return (uiLang === 'en' && st.nameEn) ? st.nameEn : st.name;
}

function quizStyleName(s) { return (UI_LANG === 'en' && s.nameEn) ? s.nameEn : s.name; }
function quizStyleBrief(s) { return (UI_LANG === 'en' && s.briefEn) ? s.briefEn : s.brief; }

/* ============================ 多语言文案 ============================ */

let UI_LANG = 'zh';
let TIP = {};

const I18N = {
	zh: {
		/* —— 插件设置页 —— */
		settingsTitle: 'Asterisk 设置',
		setTagline: '划词即译：原文、译文、AI 讲解、朗读，都在一张卡片里',
		setHowTo: '怎么用 · 能做什么',
		setHotkey: '总开关 %s',
		setAuthor: '作者 %s',
		setHowOpen: '点 logo 看介绍',
		setHowClose: '点 logo 收起',
		secLook: '外观',
		secLookHint: '卡片长什么样',
		secInteractionHint: '卡片顶部也能直接切',
		miniRight: '小条右边的按钮',
		miniRightDesc: '划词后那条小工具条，右边那个按钮做什么：记笔记、朗读这段英文，或干脆不要（只留翻译）。',
		miniRightVocab: '记笔记',
		miniRightSpeak: '朗读',
		miniRightNone: '不要（只留翻译）',
		secVocabHint: '划中的词 / 句子记成笔记',
		secTtsHint: '语速 · 口音 · 语音来源',
		secQuizHint: '按当前文章出阅读题',
		setAdv: '接入点（高级）',
		setAdvHint: '接口与密钥，填一次就不用管',
		aboutBody: '选中单词或句子，卡片自动弹出：原文与译文对照、结合上下文的 AI 讲解、真人级朗读。查到的生词还能存成 Obsidian 笔记，在图谱里连成词汇网络。',
		aboutQuick: '快速上手',
		aboutSteps: [
			'用鼠标划选英文单词或句子，卡片自动弹出',
			'卡片右上角依次为：语境翻译、中英对照、固定卡片、更多设置',
			'拖动卡片顶部的标题栏可移动卡片；按 Esc 或点 ✕ 关闭',
			'关闭「划词自动弹窗」后，划词会先弹出含两个按钮的小工具条（翻译 / 记笔记）',
			'按 Cmd+Shift+Y 可一键开关整个插件（如需自定义键位：设置 → 快捷键，搜索 Asterisk）',
		],
		aboutFeatures: '功能一览',
		aboutFeatureList: [
			'语境翻译：AI 结合笔记标题与小标题翻译，而非逐字直译',
			'快速翻译：免费接口直译，比语境模式快约 4 倍',
			'中英对照：译文上方保留英文原文，可一键隐藏',
			'语境讲解：说明这句话的逻辑难点，以及它在段落里起什么作用',
			'单词词条：英美双音标、词性成分（如「形容词，作定语」）、释义与例句',
			'朗读：单词用有道真人录音；句子可用系统语音、Google 或神经语音',
			'生词本：每个词一篇笔记，自动链接出处文章、词根和同义词，形成双链网络',
		],
		langName: '界面语言',
		langDesc: '设置面板与提示消息的语言；「自动」跟随 Obsidian。',
		langAuto: '自动（跟随 Obsidian）',

		secInteraction: '划词与弹窗',
		contextAi: '语境翻译',
		contextAiDesc: '开：AI 结合笔记标题与小标题翻译，更准但稍慢。关：免费接口直译，更快但不管上下文。',
		showSource: '中英对照',
		showSourceDesc: '开：译文上方保留英文原文。关：只显示译文。',
		autoPopup: '划词自动弹窗',
		autoPopupDesc: '划词后直接弹出卡片（阅读模式也生效）。关掉改成先弹「翻译 / 记笔记」小条。',
		surface: '总开关（在哪里生效）',
		surfaceDesc: '只管“自动出现”的入口：划词卡片、小工具条、网页注入、右键出题。命令面板里的手动命令不受影响。按 %s 随时开关。',
		surfaceAll: '全部开启',
		surfaceNote: '只在笔记里',
		surfaceWeb: '只在网页里',
		surfaceOff: '全部关闭',
		noticeSep: '：',
		surfaceNoticeOff: '划词已暂停（再按 %s 恢复）',
		surfaceNoticeOn: '划词已恢复（再按 %s 暂停）',
		cmdToggleSurface: '切换：划词总开关（开 / 关）',
		cardWidth: '卡片宽度',
		cardWidthDesc: '智能＝按内容自动定宽（单词 / 短语 425、句子 520）。也可固定窄 / 标准 / 宽。卡片四边四角都能拖，只改当前这张（双击拖拽点恢复自适应）。',
		cardWidthAuto: '智能',
		cardWidthNarrow: '窄',
		cardWidthNormal: '标准',
		cardWidthWide: '宽',
		autoSpeak: '自动朗读原文',
		autoSpeakDesc: '翻译完成后自动朗读英文原文（单词不触发）。',
		showExplain: '显示语境翻译解析',
		showExplainDesc: '语境模式下，译文下面追加 AI 讲解：句子讲什么逻辑、在段落里起什么作用；单词给原形、变形、此处所指与常见搭配。',
		showStructure: '句子拆解',
		showStructureDesc: '长难句（16 词以上，或含两个以上逗号）额外拆解：主干、各修饰成分与从句修饰谁、最易读错处。卡片和笔记里都有，会多一次模型请求。',
		showExamples: '显示例句',
		showExamplesDesc: '单词模式显示最多 3 条例句。词典自带译文；没有译文的可悬停左侧竖条查看、点击朗读。',
		showUsage: '详细解释（用法）',
		showUsageDesc: '只影响单词 / 短语卡片：关掉后，释义下面那段用法说明（及它后面的例句）不再显示。句子卡片不受影响。',
		showTags: '考试标签',
		showTagsDesc: '词头右边那排考纲标签（中考 / 高考 / 四级 / 六级 / 考研 / 雅思…）。',

		secVocab: '记笔记',
		vocabIntro: '划中的词或句子都会记成一篇笔记：保留原文、译文与讲解，并链接回出处文章；文章里被划中的那处会自动换成指向这篇笔记的链接。',
		vocabFolder: '笔记文件夹',
		vocabFolderDesc: '新建笔记都放这里（单词、句子一样）。可写子文件夹，如 0-Notes/生词本；留空用默认名。里面会自动建「词根」子文件夹和一篇索引页。',
		autoRootNotes: '自动建词根笔记',
		autoRootNotesDesc: '遇到有词根的单词，自动创建或复用「词根」笔记，让同族词在图谱里聚在一起。',
		linkRelated: '同义词/反义词建链接',
		linkRelatedDesc: '同义词 / 反义词写成 [[链接]]。没学过的会显示为灰色未解析链接，可当「待学清单」。',
		pickForm: 'AI 候选列表',
		pickFormDesc: '划到变形或短语时，先在划词处列出候选，由 AI 判断哪个更值得收录；选中的会作为笔记名与链接名。关掉一律按原样记录。',
		pickKeep: '摘录原文',
		thinkLevel: '思考模式',
		thinkLevelDesc: '只用于「语境讲解 / 句子拆解 / 阅读题」：轻度＝不推理（默认，最快最省）／高＝轻度推理／Max＝更深推理，越深越慢越贵。翻译、词条、候选形式始终不推理。',
		quizThink: '出题的推理程度',
		quizThinkLabel: '推理程度',
		quizThinkHint: '只影响模型的推理深度：轻度最快，Max 最细致（也更慢、消耗更高）。',
		quizThinkDesc: '出阅读题单独用这一档（默认「高」）：轻度＝不推理，高＝轻度推理，Max＝更深推理。讲解和句子拆解仍用上面的「思考模式」。',
		thinkLow: '轻度',       /* 值 off：不推理 */
		thinkHigh: '高',        /* 值 low */
		thinkMax: 'Max',       /* 值 high */
		brandMark: '卡片左上角标志',
		brandMarkDesc: '卡片顶栏左上角显示：图形 logo，或 asterisk 文字图标。',
		brandMark_icon: '图形 logo', brandMark_wordmark: '文字图标',
		themeColor: '卡片主题色',
		themeColorDesc: '卡片里所有绿色（AI 标、词性胶囊、例句高亮、左上角 logo）都会换成这个颜色。',
		boldLink: '笔记链接跟随主题粗体色',
		boldLinkDesc: '开启：笔记里加粗的双链显示为主题的粗体色；关闭：用普通链接颜色。',
		theme_green: '绿色（默认）', theme_pink: '粉色', theme_yellow: '黄色', theme_blue: '蓝色',
		cardScheme: '卡片明暗',
		cardSchemeDesc: '只影响卡片本身（含划词小条、卡片里的下拉菜单）的明暗，不动 Obsidian，也不动悬停气泡。',
		scheme_auto: '自动（跟随 Obsidian）', scheme_light: '浅色', scheme_dark: '深色',
		cardFont: '卡片字体大小',
		cardFontDesc: '缩放卡片里的正文（原文、译文、讲解、释义、例句）、音标，以及正文里的图标（朗读 / 复制 / 刷新）。顶栏按钮不变。1.00 是默认大小。',

		secQuiz: '阅读题',
		quizIntro: '按当前文章生成对应考试风格的阅读题：题目选项英文、解析中文，答案默认折叠，每题附一条可跳回原文的依据。题目追加到文章末尾的「阅读理解」小节；同风格再出一次会替换该节。',
		quizRun: '立即出题',
		quizRunDesc: '对当前打开的文章出题（也会先让你选风格）。',
		quizPickTitle: '选择出题风格',
		quizDiffLabel: '干扰强度',
		quizDiffEasy: '原文对应',
		quizDiffMedium: '同义改写',
		quizDiffHard: '层层设障',
		quizDiffEasyBrief: '选项沿用原文措辞，正确项与干扰项差别明显，读到即可辨出',
		quizDiffMediumBrief: '选项改为同义表述，干扰项常用偷换概念、以偏概全等手法，需要在若干近义表达之间辨出真正对得上的一项',
		quizDiffHardBrief: '四个选项都看似成立：局部正确、过度推断、态度反转、原文未表态等手法都会用到——即使把整段译成中文，也未必能立刻确定唯一答案',
		quizDiffHint: '题型配比由所选的考试风格决定，这里只调节选项的迷惑程度。',
		quizGenerating: '正在出题…',
		quizCreated: '已生成阅读题：%s',
		quizTooShort: '这篇笔记太短，不够出题',
		cmdQuiz: '基于本文出阅读题…',
		cmdRebuildNote: '按当前格式重写这篇单词笔记',
		menuRebuildNote: 'Asterisk：重写单词笔记正文…',
		nRebuilt: '已重写：%s',
		nRebuildNotWord: '这篇不是单词 / 短语笔记（frontmatter 里没有 word 字段）',
		menuQuiz: '出阅读题…',
		menuQuizFull: 'Asterisk：出阅读题…',

		secContent: '内容怎么翻、怎么讲',
		secAi: 'AI 模型（语境翻译等，需 API Key）',
		apiBaseUrl: 'API 地址',
		apiBaseUrlDesc: 'OpenAI 兼容端点。DeepSeek 填 https://api.deepseek.com',
		apiKey: 'API Key',
		model: '模型',
		modelDesc: '例如 deepseek-chat',
		aiTest: '测试连接',
		aiTestDesc: '用上面三项真发一次请求，确认地址 / Key / 模型都能用。',
		aiTestRunning: '测试中…',
		aiTestOk: '连接正常（%s）',
		aiTestFail: '连接失败：%s',
		targetLang: '目标语言',

		secTts: '朗读',
		ttsMode: '语音引擎',
		ttsModeDesc: '句子和译文用哪种语音；单词固定用有道。推荐「百度」—— 实测比 Google 快 700ms、比系统语音快 3 秒。',
		ttsModeAuto: '自动',
		ttsModeGoogle: 'Google',
		ttsModeBaidu: '百度（推荐）',
		ttsModeOpenai: '神经语音接口',
		ttsModeSystem: '系统语音',
		accent: '单词发音口音',
		accentUs: '美式 (US)',
		accentDesc: '单词录音和句子的口音都跟着切。',
		accentUk: '英式 (UK)',
		readRate: '朗读速度',
		readRateDesc: '1.00 正常；0.85 适合跟读，1.2 以上快速过一遍。',
		zhSource: '中文朗读来源',
		zhSourceDesc: '中文译文用哪种语音。推荐「百度」。',
		zhSourceAuto: '自动',
		zhSourceBaidu: '百度（推荐）',
		zhSourceSystem: '系统语音',
		zhSourceGoogle: 'Google',
		zhSourceApi: '神经语音接口',
		zhSystemVoice: '中文系统语音',
		zhSystemVoiceDesc: '只列出正常的中文语音，趣味音已排除。',
		noEnhancedHint: '⚠️ 还没检测到中文「优化音质 / 高音质」语音——它们比默认语音自然得多，而且免费。装法：系统设置 → 辅助功能 → 朗读内容 → 点「系统声音」右侧的 ⓘ 按钮 → 左侧选「中文」→ 挑一个带「下载」字样的（推荐 婷婷（优化音质）或 月（高音质））。装完重启 Obsidian，这里就会多出选项。',
		audition: '试听对比',
		auditionDesc: '同一句话分别用两种语音朗读，便于比较与挑选。',
		auditionSystem: '试听：系统语音',
		auditionGoogle: '试听：Google',

		secNeural: '神经语音接口（可选）',
		neuralIntro: '留空用免费方案；填好可明显提升句子朗读的自然度（任何 OpenAI 兼容语音接口都行，如硅基流动 CosyVoice、OpenAI tts-1、Azure）。',
		ttsBaseUrl: '语音接口地址',
		ttsBaseUrlDesc: '例如 https://api.siliconflow.cn/v1 或 https://api.openai.com/v1',
		ttsApiKey: '语音接口 Key',
		ttsModel: '语音模型',
		ttsModelDesc: 'OpenAI 填 tts-1；硅基流动填 FunAudioLLM/CosyVoice2-0.5B',
		ttsVoice: '音色',
		secTest: '测试',
		testEn: '试听英文句子',
		testEnDesc: '用当前设置朗读一句英文，验证效果。',

		/* —— 打赏（请我喝咖啡） —— */
		secDonate: '请我喝咖啡',
		secDonateHint: '完全自愿 · 不影响任何功能',
		donateIntro: 'Asterisk 一直免费，也不接任何收费接口。如果它帮你省下了查词的时间，可以请我喝杯咖啡 —— 纯属自愿，不打赏也照样能用全部功能。',
		donateAlipay: '支付宝',
		donateWechat: '微信赞赏',
		donatePill: '请我喝杯咖啡',
		donateScanHint: '打开支付宝或微信「扫一扫」，对着屏幕上的码扫一下即可。',

		/* —— 弹窗提示 —— */
		tips: {
			contextOn: '关闭后仅针对原文直译，速度更快',
			contextOff: '开启后将结合上下文翻译并解析语境，\n翻译更准确全面，但耗时稍长',
			contextLabelOn: '语境翻译开',
			contextLabelOff: '语境翻译关',
			showSource: '点击展示原文',
			hideSource: '点击隐藏原文',
			pin: '固定卡片',
			unpin: '取消固定',
			close: '关闭',
			more: '更多设置',
			read: '朗读',
			refresh: '重新分析这一块',
			speakUk: '英式发音',
			speakUs: '美式发音',
			copy: '复制',
			vocab: '记笔记',
			srcPickTip: '点击选择原文语言（默认自动识别）',
		langPickTip: '点击切换翻译目标语言',
		structureLabelOn: '句子拆解开',
			structureLabelOff: '句子拆解关',
			structureOn: '句子拆解：已开启，点击关闭',
			structureOff: '句子拆解：已关闭，点击开启（按你划的内容拆解主干／修饰／难点）',
			translate: '翻译',
			speed: '发音朗读速度',
			to: '翻译至',
		},

		/* —— 弹窗正文 —— */
		chipFast: '快速翻译',
		explainLabel: '语境解析',
		structureLabel: '句子拆解',
		nLinkSkipped: '没能在原文里插上链接（选区已经变了或不在当前笔记里）',
		nLinkAlready: '这里已经有链接了，没重复套一层',
		examPlan: '考试计划',
		examPlanDesc: '记单词笔记时，AI 按这个考试给 importance 打默认星级（★★★★★ 必考核心 … ★ 可略过）。出题时选过的风格会自动变成这里的值。',
		examPlanNone: '不限（不评星级）',
		promptFile: '语境解释的提示词文件',
		promptFileDesc: '「语境解释」的系统提示词插件已内置（完整版，装好即可用）。想换成自己的版本时，在这里填一个仓库内的 md 文件路径覆盖它；留空或文件不存在就用内置那份。',
		notAWord: '这不是一个独立单词',
		contextToggle: '语境',
		secDict: '词典接口',
		dictUrl: '自定义词典接口',
		dictUrlDesc: '留空＝用内置的有道免费词典。填了就走你的接口：地址里 {word} 会替换成要查的词。返回 JSON 即可——有道 jsonapi 原样能认（含 ec / syno / blng_sents_part 那套），也可以是简单结构：{"phonetic_uk":"","phonetic_us":"","pos":"","meaning":"","senses":[{"abbr":"","pos":"","meaning":""}],"collocations":[],"syno":[{"pos":"","words":[],"tran":""}],"antonym":[{"pos":"","words":[],"trans":[]}],"examples":[{"en":"","zh":"","hi":""}],"tag":""}。',
		dictKey: '接口密钥（可选）',
		dictKeyDesc: '会作为 Authorization: Bearer 头带上。',
		dictTest: '测试词典接口',
		dictTestOk: '词典接口正常：%s',
		dictTestFail: '词典接口出错：%s',
		offlineMtUrl: '离线句子翻译接口',
		offlineMtUrlDesc: '留空＝使用内置的免费在线翻译（Google）。填写后优先走你的接口，断网时也能翻译句子：地址里 {text} 替换成要翻译的文字（必填），{target}（可选）替换成语言代码（zh-CN / zh-TW / en / ja / ko）。返回纯文本即为译文；返回 JSON 会按 translation / translatedText / result / output / text 或 OpenAI / ollama 风格的 choices[0].message.content 取值，因此本地 LibreTranslate、ollama 等都可直接接入。',
		offlineMtKey: '翻译接口密钥（可选）',
		offlineMtKeyDesc: '会作为 Authorization: Bearer 头带上。',
		offlineMtTest: '测试离线翻译接口',
		offlineMtTestOk: '翻译接口正常：%s',
		offlineMtTestFail: '翻译接口出错：%s',
		menuTgtLang: '目标语言',
		menuFont: '字号',
		structureToggle: '拆解',
		loadingTranslate: '翻译中…',
		loadingLookup: '查询中…',
		errPrefix: '出错了：',
		secOffline: '离线兜底',
		localDict: '本地词典',
		localDictDesc: 'ECDICT 精简版（59,137 词条，约 4.1MB，随插件放在 dict/ 里）：查词时不联网也能用，在线词典查不到时也由它兜底。查询结果会缓存到磁盘，断网时仍可查看此前的译文。',
		localDictReload: '重新加载词典',
		localDictOk: '本地词典：已就绪，%s 词条（离线查词与在线兜底都走它）',
		localDictMissing: '本地词典：没找到 dict/words.tsv，离线时查不了词',
		localDictHint: '离线 · 来自本地词典（例句、英美双音标要联网才有）',
		exClickRead: '点击朗读例句',
		formBaseTag: '原形（词典形式）',
		formPhraseTag: '原形 + 介词（规范形式）',
		formSameFamilyTag: '同族词（词根形式）',
		formKeepTag: '当前',
		formNoOthers: '这个词没有其它可查的形式',
		exTranslating: '翻译中…',
		hintEnableFast: '提示：可在上方关闭「语境翻译」改用免费快速翻译。',
		hintNoKey: '还没填 API Key —— 已自动改用免费模式（词典直译 + 本地词库），查词 / 朗读 / 记笔记都照常能用。想用 AI 讲解：设置 → Asterisk → 接入点（高级）填入 Key 即可，返回这里会自动恢复。',
		offlineHint: '离线：这一条要联网才能获取，恢复网络后会自动重新加载。',
		explainLoading: '解析中…',
		explainFailed: '（解析失败：',

		/* —— 通知 —— */
		nSelectText: '请先选中文字',
		nSelectToTranslate: '请先选中要翻译的文字',
		nNeedWord: '请先选中一个单词（或短语）再加入生词本',
		nGenerating: '正在生成笔记…',
		nAutoFixed: '划词不完整，已自动补全为：%s',
		nNoteCreated: '已生成笔记：%s（原文已插入链接）',
		nNoteCreatedWeb: '已生成笔记：%s',
		nNoteExists: '「%s」已存在，补记了这次出处',
		nNoteUpdated: '「%s」已存在，正文已按插件的格式重写（出处保留）',
		nLinkManual: '笔记已建好，但当前不在编辑模式，无法自动插入链接。可手动粘贴：',
		nAdded: '已加入生词本：%s',
		nExists: '「%s」已在生词本，补记了这次出处',
		nExistsSibling: '已有同名笔记，已按插件的格式覆盖正文：%s',
		nVocabFailed: '加入生词本失败：%s',
		nAutoPopupOn: '划词自动弹窗：已开启',
		nAutoPopupOff: '划词自动弹窗：已关闭',
		nContextOn: '语境翻译：开（AI 结合上下文）',
		nContextOff: '语境翻译：关（快速翻译）',
		nSourceOn: '中英对照：开',
		nSourceOff: '中英对照：关',
		nOpenSettingsManual: '请手动打开 Obsidian 设置',
		nCopied: '已复制',
		nCopyFailed: '复制失败',
		nNothingToRead: '没有可朗读的内容',
		nReadFailed: '朗读失败：%s',
		nNoTranslation: '还没有译文',
		nPlaying: '正在播放（%s）',
		nFailed: '失败：%s',
		nVoiceIs: '系统语音：%s',
		nNotFound: '（未找到）',
		nInsertedBelow: '已插入到选中文本下方',
		nInsertedCursor: '已插入到光标下方',
		nNoActiveNote: '找不到当前笔记',
		nAppended: '已追加到笔记末尾',
	},

	en: {
		settingsTitle: 'Asterisk settings',
		setTagline: 'Select to translate — source, translation, AI notes and speech in one card',
		setHowTo: 'How to use · What it does',
		setHotkey: 'Master switch %s',
		setAuthor: 'by %s',
		setHowOpen: 'click the logo for the intro',
		setHowClose: 'click the logo to collapse',
		secLook: 'Appearance',
		secLookHint: 'How the card looks',
		secInteractionHint: 'Also switchable from the card',
		miniRight: 'Right button on the mini bar',
		miniRightDesc: 'What the right-hand button on the small selection bar does: add a note, read the selection aloud, or nothing at all (translate only).',
		miniRightVocab: 'Add note',
		miniRightSpeak: 'Read aloud',
		miniRightNone: 'Nothing (translate only)',
		secVocabHint: 'Turn selections into notes',
		secTtsHint: 'Speed · accent · voice',
		secQuizHint: 'Reading quiz from this article',
		setAdv: 'Endpoints (advanced)',
		setAdvHint: 'URLs and keys — set once',
		aboutBody: 'A close-reading companion for English articles inside Obsidian. Select a word or sentence and a card appears: source text beside its translation, an AI explanation grounded in your note\'s context, and natural-sounding speech. Words you look up can be saved as notes that link into your vault graph.',
		aboutQuick: 'Quick start',
		aboutSteps: [
			'Select English text with the mouse — the card pops up automatically',
			'Top-right buttons: context translation · show source · pin · more settings',
			'Drag the card by its top bar; press Esc or click ✕ to close',
			'Turn off "Auto popup" to get a two-button mini bar (translate / add to vocabulary) instead',
			'Press Cmd+Shift+Y to switch the whole plugin on/off (change it in Settings → Hotkeys, search Asterisk)',
		],
		aboutFeatures: 'What it does',
		aboutFeatureList: [
			'Context translation — the AI uses your note title and heading, so it reads like a translator who knows the article',
			'Fast translation — free endpoint, roughly 4× faster, no API key needed',
			'Bilingual view — keep the English above the translation, hide it with one click',
			'Context notes — explains the logic of the sentence and its role in the paragraph',
			'Word entries — UK/US phonetics, part of speech and grammatical role, definitions, examples',
			'Read aloud — real human recordings for words; system, Google or neural voices for sentences',
			'Vocabulary graph — one note per word, auto-linked to its source article, root and synonyms',
		],
		langName: 'Interface language',
		langDesc: 'Language of this panel and of in-app notices. "Auto" follows Obsidian.',
		langAuto: 'Auto (follow Obsidian)',

		secInteraction: 'Popup & interaction',
		contextAi: 'Context translation',
		contextAiDesc: 'On: the AI translates with your note title and heading — more accurate, slightly slower. Off: free fast translation, no context.',
		showSource: 'Bilingual view',
		showSourceDesc: 'On: keep the English above the translation. Off: translation only.',
		autoPopup: 'Auto popup on selection',
		autoPopupDesc: 'Show the card as soon as you select text (also works in reading view). Off: a small translate/note bar first.',
		surface: 'Master switch (where it applies)',
		surfaceDesc: 'Covers what appears on its own: selection card, mini bar, browser injection, right-click quiz. Manual commands still work. Press %s to toggle.',
		surfaceAll: 'Everything on',
		surfaceNote: 'Notes only',
		surfaceWeb: 'Web only',
		surfaceOff: 'Everything off',
		noticeSep: ': ',
		surfaceNoticeOff: 'paused (press %s to resume)',
		surfaceNoticeOn: 'resumed (press %s to pause)',
		cmdToggleSurface: 'Toggle master switch (on / off)',
		cardWidth: 'Card width',
		cardWidthDesc: 'Smart = width follows the content (425 word / phrase, 520 sentence). Or fix it at narrow / normal / wide. Drag any edge or corner — current card only (double-click to reset).',
		cardWidthAuto: 'Auto',
		cardWidthNarrow: 'Narrow',
		cardWidthNormal: 'Normal',
		cardWidthWide: 'Wide',
		autoSpeak: 'Speak source automatically',
		autoSpeakDesc: 'Read the English source aloud once the translation arrives (words excluded).',
		showExplain: 'Show context notes',
		showExplainDesc: 'In context mode, adds an AI note under the translation: what the sentence argues, its role in the paragraph; for words, base form, inflections, what it means here and collocations.',
		showStructure: 'Sentence breakdown',
		showStructureDesc: 'For long sentences (16+ words or 2+ commas) adds a breakdown: main clause, what each modifier attaches to, easiest place to misread. Card and note; one extra model call.',
		showExamples: 'Show examples',
		showExamplesDesc: 'Up to three examples in word mode. Translations when the dictionary has them; hover the left bar to read the others, click to hear.',
		showUsage: 'Detailed explanation (usage)',
		showUsageDesc: 'Word / phrase cards only: off hides the usage note under the definition (and its examples). Sentence cards are unaffected.',
		showTags: 'Exam tags',
		showTagsDesc: 'Exam-syllabus tags next to the word (Gaokao, CET-4/6, postgraduate, IELTS …).',

		secVocab: 'Notes',
		vocabIntro: 'Any word or sentence becomes a note: source, translation and explanation, linked back to the article — and the passage you selected is replaced by a link to that note.',
		vocabFolder: 'Notes folder',
		vocabFolderDesc: 'Where new notes go (words and sentences alike). Subfolders work, e.g. 0-Notes/Vocabulary. Empty = default name. A roots subfolder and an index note are created inside.',
		autoRootNotes: 'Create root notes',
		autoRootNotesDesc: 'When a word has a recognisable root, create/reuse a root note so word families cluster in the graph.',
		linkRelated: 'Link synonyms & antonyms',
		linkRelatedDesc: 'Synonyms / antonyms written as [[links]]. Unseen words show as faint unresolved links — a ready-made to-learn list.',
		pickForm: 'AI candidate list',
		pickFormDesc: 'Selecting an inflected form or phrase lists candidate forms nearby; the AI judges which are worth learning and your choice becomes the note title and link. Off: keep the selection as it is.',
		pickKeep: 'excerpt as-is',
		thinkLevel: 'Thinking mode',
		thinkLevelDesc: 'Only for context explanations, sentence breakdown and quizzes: Light = none (default, fastest) / High = light / Max = deeper. Deeper is slower and pricier. Translation, word entries and candidates never reason.',
		quizThink: 'Quiz reasoning level',
		quizThinkLabel: 'Reasoning',
		quizThinkHint: 'How deeply the model thinks before writing: Light is fastest, Max is the most thorough (and slowest).',
		quizThinkDesc: 'Quizzes only (default: High): Light / High / Max = none / light / deeper reasoning. Explanations and breakdown follow the Thinking mode above.',
		thinkLow: 'Light',      /* value off: no reasoning */
		thinkHigh: 'High',      /* value low */
		thinkMax: 'Max',        /* value high */
		brandMark: 'Card top-left mark',
		brandMarkDesc: 'Which mark the card shows at the top-left: the graphic logo, or the asterisk text icon.',
		brandMark_icon: 'Graphic logo', brandMark_wordmark: 'Text icon',
		themeColor: 'Card theme colour',
		themeColorDesc: 'Replaces every green in the card (AI mark, part-of-speech pill, example highlights, the logo).',
		boldLink: 'Note links use the theme bold colour',
		boldLinkDesc: 'On: a bolded wikilink in a note shows in the theme\u2019s bold colour. Off: it keeps the normal link colour.',
		theme_green: 'Green (default)', theme_pink: 'Pink', theme_yellow: 'Yellow', theme_blue: 'Blue',
		cardScheme: 'Card light / dark',
		cardSchemeDesc: 'Affects only the cards themselves (mini bar, in-card menus) — never Obsidian, and never the hover bubbles.',
		scheme_auto: 'Auto (follow Obsidian)', scheme_light: 'Light', scheme_dark: 'Dark',
		cardFont: 'Card text size',
		cardFontDesc: 'Scales the card body (source, translation, explanation, meaning, examples), the phonetics, and the in-body icons (read / copy / refresh). The top bar stays as it is. 1.00 is the default.',

		secQuiz: 'Reading quiz',
		quizIntro: 'Exam-style reading questions from the current article: English questions, Chinese explanations, answers collapsed, each with a link back to its passage. Appended to a "阅读理解" section; the same style again replaces that section.',
		quizRun: 'Generate now',
		quizRunDesc: 'Create a quiz from the article currently open (you will pick a style first).',
		quizPickTitle: 'Pick an exam style',
		quizDiffLabel: 'Distractors',
		quizDiffEasy: 'Literal',
		quizDiffMedium: 'Paraphrased',
		quizDiffHard: 'Layered',
		quizDiffEasyBrief: 'Options stay close to the source wording; the right answer and the distractors differ clearly.',
		quizDiffMediumBrief: 'Options are restated in other words, with distractors built on swapped concepts and hasty generalisations — you must tell which near-synonym really matches.',
		quizDiffHardBrief: 'All four options look plausible: partly true, over-inferred, attitude-reversed or never actually stated — even a full Chinese translation may not leave one obvious answer.',
		quizDiffHint: 'The question mix is set by the exam style you pick; this only controls how misleading the options are.',
		quizGenerating: 'Generating questions…',
		quizCreated: 'Quiz created: %s',
		quizTooShort: 'This note is too short to build a quiz from',
		cmdQuiz: 'Make a reading quiz from this note…',
		cmdRebuildNote: 'Rewrite this word note in the current format',
		menuRebuildNote: 'Asterisk: rewrite the word note…',
		nRebuilt: 'Rewritten: %s',
		nRebuildNotWord: 'Not a word / phrase note (no word field in the frontmatter)',
		menuQuiz: 'Make reading quiz…',
		menuQuizFull: 'Asterisk: make reading quiz…',

		secContent: 'How content is translated and explained',
		secAi: 'AI context translation (API key required)',
		apiBaseUrl: 'API endpoint',
		apiBaseUrlDesc: 'Any OpenAI-compatible endpoint. DeepSeek: https://api.deepseek.com',
		apiKey: 'API key',
		model: 'Model',
		modelDesc: 'e.g. deepseek-chat',
		aiTest: 'Test connection',
		aiTestDesc: 'Sends one real request with the three fields above to confirm they work.',
		aiTestRunning: 'Testing…',
		aiTestOk: 'Connection OK (%s)',
		aiTestFail: 'Connection failed: %s',
		targetLang: 'Target language',

		secTts: 'Speech',
		ttsMode: 'Voice engine',
		ttsModeDesc: 'Voice for sentences and the translation; words always use Youdao. Baidu recommended — about 700ms faster than Google.',
		ttsModeAuto: 'Auto',
		ttsModeGoogle: 'Google',
		ttsModeBaidu: 'Baidu (recommended)',
		ttsModeOpenai: 'Neural endpoint',
		ttsModeSystem: 'System voices',
		accent: 'Word pronunciation accent',
		accentUs: 'US',
		accentDesc: 'Switches the accent for words and sentences alike.',
		accentUk: 'UK',
		readRate: 'Speech rate',
		readRateDesc: '1.00 normal; ~0.85 to shadow; 1.2+ for a quick pass.',
		zhSource: 'Chinese voice source',
		zhSourceDesc: 'Voice for the Chinese translation. Baidu recommended.',
		zhSourceAuto: 'Auto',
		zhSourceBaidu: 'Baidu (recommended)',
		zhSourceSystem: 'System voices',
		zhSourceGoogle: 'Google',
		zhSourceApi: 'Neural endpoint',
		zhSystemVoice: 'Chinese system voice',
		zhSystemVoiceDesc: 'Normal Chinese voices only; novelty voices are hidden.',
		noEnhancedHint: '⚠️ No Enhanced/Premium Chinese voice detected yet. They sound far more natural and are free: System Settings → Accessibility → Spoken Content → click the ⓘ next to System Voice → pick "Chinese" on the left → download one of the entries marked 「下载」 (e.g. Tingting (Enhanced) or Yue (Premium)). Restart Obsidian afterwards and it will appear here.',
		audition: 'Compare voices',
		auditionDesc: 'Hear the same sentence in both voices and pick the one you like.',
		auditionSystem: 'Audition: system',
		auditionGoogle: 'Audition: Google',

		secNeural: 'Neural speech endpoint (optional)',
		neuralIntro: 'Leave empty for the free options; filling it in makes sentence playback noticeably more natural (any OpenAI-compatible endpoint: SiliconFlow CosyVoice, OpenAI tts-1, Azure …).',
		ttsBaseUrl: 'Speech endpoint',
		ttsBaseUrlDesc: 'e.g. https://api.siliconflow.cn/v1 or https://api.openai.com/v1',
		ttsApiKey: 'Speech API key',
		ttsModel: 'Speech model',
		ttsModelDesc: 'OpenAI: tts-1. SiliconFlow: FunAudioLLM/CosyVoice2-0.5B',
		ttsVoice: 'Voice',
		secTest: 'Test',
		testEn: 'Audition an English sentence',
		testEnDesc: 'Read a sentence aloud with the current settings.',

		/* —— donate (buy me a coffee) —— */
		secDonate: 'Buy me a coffee',
		secDonateHint: 'Entirely optional · changes nothing',
		donateIntro: 'Asterisk is free and uses no paid APIs. If it has saved you some lookup time, you are welcome to buy me a coffee — entirely optional, and every feature stays available either way.',
		donateAlipay: 'Alipay',
		donateWechat: 'WeChat Tip',
		donatePill: 'Buy me a coffee',
		donateScanHint: 'Open the Alipay or WeChat scanner and point it at the code on screen.',

		tips: {
			contextOn: 'Turn off for direct translation — faster',
			contextOff: 'Turn on to translate with context and explain the passage.\nMore accurate, slightly slower',
			contextLabelOn: 'Context on',
			contextLabelOff: 'Context off',
			showSource: 'Click to show source',
			hideSource: 'Click to hide source',
			pin: 'Pin card',
			unpin: 'Unpin',
			close: 'Close',
			more: 'More settings',
			read: 'Read aloud',
			refresh: 'Re-analyse this block',
			speakUk: 'UK pronunciation',
			speakUs: 'US pronunciation',
			copy: 'Copy',
			vocab: 'Make note',
			srcPickTip: 'Click to set the source language (auto by default)',
		langPickTip: 'Click to change the target language',
		structureLabelOn: 'Breakdown on',
			structureLabelOff: 'Breakdown off',
			structureOn: 'Sentence breakdown: on — click to turn off',
			structureOff: 'Sentence breakdown: off — click to turn on (main clause / modifiers / pitfalls)',
			translate: 'Translate',
			speed: 'Speech rate',
			to: 'Translate to',
		},

		chipFast: 'Fast',
		explainLabel: 'Context',
		structureLabel: 'Sentence breakdown',
		nLinkSkipped: 'Could not link the note in the source text (the selection moved or is in another note)',
		nLinkAlready: 'There is already a link here — nothing inserted',
		examPlan: 'Target exam',
		examPlanDesc: 'When saving a word note, the AI rates importance for this exam (★★★★★ core … ★ skippable). Picking a quiz style updates this automatically.',
		examPlanNone: 'Any (no star rating)',
		promptFile: 'Context-explanation prompt file',
		promptFileDesc: 'A full context-explanation prompt is built into the plugin, so it works out of the box. Put a markdown file inside the vault here to override it; leave it empty (or point to a missing file) to use the built-in one.',
		notAWord: 'Not a standalone word',
		contextToggle: 'Context',
		secDict: 'Dictionary',
		dictUrl: 'Custom dictionary endpoint',
		dictUrlDesc: 'Leave empty to use the built-in free Youdao dictionary. Set it to use your own: {word} in the URL is replaced with the lookup word, and the response must be JSON. A Youdao jsonapi response works as-is (ec / syno / blng_sents_part …); a simple shape works too: {"phonetic_uk":"","phonetic_us":"","pos":"","meaning":"","senses":[{"abbr":"","pos":"","meaning":""}],"collocations":[],"syno":[{"pos":"","words":[],"tran":""}],"antonym":[{"pos":"","words":[],"trans":[]}],"examples":[{"en":"","zh":"","hi":""}],"tag":""}.',
		dictKey: 'API key (optional)',
		dictKeyDesc: 'Sent as an Authorization: Bearer header.',
		dictTest: 'Test dictionary',
		dictTestOk: 'Dictionary OK: %s',
		dictTestFail: 'Dictionary error: %s',
		offlineMtUrl: 'Offline sentence translation endpoint',
		offlineMtUrlDesc: 'Leave empty to use the built-in free online translation (Google). Set it to use your own — this is what makes sentence translation work without a connection: {text} in the URL is replaced with the text to translate (required), {target} (optional) with a language code (zh-CN / zh-TW / en / ja / ko). A plain-text response is taken as the translation; a JSON response is read from translation / translatedText / result / output / text, or OpenAI/ollama-style choices[0].message.content — so a local LibreTranslate or ollama works as-is.',
		offlineMtKey: 'Translation endpoint key (optional)',
		offlineMtKeyDesc: 'Sent as an Authorization: Bearer header.',
		offlineMtTest: 'Test translation endpoint',
		offlineMtTestOk: 'Translation endpoint OK: %s',
		offlineMtTestFail: 'Translation endpoint error: %s',
		menuTgtLang: 'Target language',
		menuFont: 'Text size',
		structureToggle: 'Breakdown',
		loadingTranslate: 'Translating…',
		loadingLookup: 'Looking up…',
		errPrefix: 'Error: ',
		secOffline: 'Offline',
		localDict: 'Local dictionary',
		localDictDesc: 'A trimmed ECDICT (59,137 entries, ~4.1MB) shipped in dict/: works with no network, and backs up the online dictionary when it misses. Everything you look up is cached to disk, so old results stay readable offline.',
		localDictReload: 'Reload dictionary',
		localDictOk: 'Local dictionary: ready, %s entries (used offline and as a fallback)',
		localDictMissing: 'Local dictionary: dict/words.tsv not found — no offline lookups',
		localDictHint: 'Offline · from the local dictionary (examples and UK/US IPA need a connection)',
		exClickRead: 'Click to hear it',
		formBaseTag: 'base form',
		formPhraseTag: 'base verb + preposition',
		formSameFamilyTag: 'same family (root form)',
		formKeepTag: 'current',
		formNoOthers: 'No other forms to look up',
		exTranslating: 'Translating…',
		hintEnableFast: 'Tip: turn off "Context translation" above to use the free fast translator.',
		hintNoKey: 'No API key yet — switched to free mode automatically (dictionary translation + built-in word list). Look-ups, speech and notes all still work. For AI explanations, add a key under Settings → Asterisk → Endpoints (advanced); this page picks it up automatically.',
		offlineHint: 'Offline: this needs a network connection — it reloads automatically once you are back online.',
		explainLoading: 'Analysing…',
		explainFailed: '(explanation failed: ',

		nSelectText: 'Select some text first',
		nSelectToTranslate: 'Select the text you want to translate',
		nNeedWord: 'Select a single word or short phrase to add to your vocabulary',
		nGenerating: 'Building the note…',
		nAutoFixed: 'Selection was incomplete — expanded to: %s',
		nNoteCreated: 'Note created: %s (link inserted)',
		nNoteCreatedWeb: 'Note created: %s',
		nNoteExists: '「%s」already exists — added this source',
		nNoteUpdated: '「%s」already exists — its body was rewritten in the plugin format (sources kept)',
		nLinkManual: 'Note created, but the editor is not in edit mode so no link was inserted. Paste manually: ', 
		nAdded: 'Added to vocabulary: %s',
		nExists: '%s — already in your vocabulary, added this source',
		nExistsSibling: 'A note with the same name exists — its body was overwritten with the plugin format: %s',
		nVocabFailed: 'Could not add to vocabulary: %s',
		nAutoPopupOn: 'Auto popup: on',
		nAutoPopupOff: 'Auto popup: off',
		nContextOn: 'Context translation: on',
		nContextOff: 'Context translation: off (fast)',
		nSourceOn: 'Bilingual view: on',
		nSourceOff: 'Bilingual view: off',
		nOpenSettingsManual: 'Please open Obsidian settings manually',
		nCopied: 'Copied',
		nCopyFailed: 'Copy failed',
		nNothingToRead: 'Nothing to read',
		nReadFailed: 'Playback failed: %s',
		nNoTranslation: 'No translation yet',
		nPlaying: 'Playing (%s)',
		nFailed: 'Failed: %s',
		nVoiceIs: 'Voice: %s',
		nNotFound: '(not found)',
		nInsertedBelow: 'Inserted below the selection',
		nInsertedCursor: 'Inserted below the cursor',
		nNoActiveNote: 'No active note',
		nAppended: 'Appended to the end of the note',
	},
};

function t(key) {
	const table = I18N[UI_LANG] || I18N.zh;
	const v = table[key];
	const s = (v === undefined || v === null) ? key : v;
	return zhOut(s);
}

/* ---------- 笔记文件夹的名字 ----------
   默认名跟着界面语言走（中文「生词本」/ English "Vocabulary"）：
   · 设置里留空 → 用当前语言的默认名
   · 填了路径，但最后一段仍是这两个默认名之一 → 那一段跟着语言换（0-Notes/生词本 → 0-Notes/Vocabulary）
   · 自己起的名字（0-Notes/词库）一律原样用 */
const VOCAB_FOLDER_NAMES = { zh: '生词本', en: 'Vocabulary' };
function defaultVocabFolder() { return VOCAB_FOLDER_NAMES[UI_LANG] || VOCAB_FOLDER_NAMES.zh; }
function locVocabFolder(raw) {
	const cur = defaultVocabFolder();
	const s = String(raw == null ? '' : raw).trim().replace(/^\/+|\/+$/g, '');
	if (!s) return cur;
	const parts = s.split('/').filter(Boolean);
	const known = Object.keys(VOCAB_FOLDER_NAMES).map((k) => VOCAB_FOLDER_NAMES[k]);
	const last = parts[parts.length - 1];
	if (last !== cur && known.indexOf(last) >= 0) {
		parts[parts.length - 1] = cur;
		return parts.join('/');
	}
	return s;
}

/* ---------- 目标语言：卡片文案 ----------
   卡片里的中文（栏目标签、卡片内提示语、短语词性）按「目标语言」取：
   · 中文简体  → 直接用下面的中文原样
   · 中文繁体  → 用简→繁表（dict/st2t.tsv）把中文转繁，连有道词条、讲解一起转
   · 英语/日语/韩语 → 查下面这张表；表里没有的条目退回中文
   界面（工具栏、⋯ 菜单、设置、通知）仍跟「界面语言」走。 */
const TGT_TEXT = {
	'中文简体': {
		co: '搭配', sy: '近义词', an: '反义词', mn: '助记', dv: '同根词', dc: '词语辨析',
		ex: '考试信息', rt: '词根', cf: '易混', nt: '提示', read: '点击朗读例句',
		cm: '复合词',
		fragPill: '非完整元素', fragEn: 'fragment',
		linkReverted: '笔记已删除：原文已还原',
		linkRevertFailed: '原文没能自动还原（链接可能被改过）：',
		andMore: '…等 %s 处',
		noform: '这个词没有其它可查的形式', fastChip: '快速翻译',
		explainBlock: '语境解析', structBlock: '句子拆解',
		exYear: '近%s年', exTimes: '%s 次',
		localHint: '离线 · 来自本地词典',
		pp_verb: '动词短语', pp_noun: '名词短语', pp_adj: '形容词短语', pp_adv: '副词短语', pp_prep: '介词短语',
		/* 卡片头部那几个开关 / 图标：文案跟目标语言走 */
		ctxToggle: '语境', structToggle: '拆解',
		contextOn: '关闭后仅针对原文直译，速度更快',
		contextOff: '开启后将结合上下文翻译并解析语境，\n翻译更准确全面，但耗时稍长',
		structureOn: '句子拆解：已开启，点击关闭',
		structureOff: '句子拆解：已关闭，点击开启（按你划的内容拆解主干／修饰／难点）',
		showSource: '点击展示原文', hideSource: '点击隐藏原文',
		pin: '固定卡片', unpin: '取消固定', close: '关闭', more: '更多设置',
		read: '朗读', copy: '复制', refresh: '重新分析这一块', vocab: '记笔记',
		speakUk: '英式发音', speakUs: '美式发音', speed: '发音朗读速度',
		thinkLevel: '思考模式', thinkLow: '轻度', thinkHigh: '高', thinkMax: 'Max',
		menuFont: '字号', menuTgtLang: '目标语言',
		formBaseTag: '原形（词典形式）', formPhraseTag: '原形 + 介词（规范形式）', formKeepTag: '当前',
	},
	'英语': {
		co: 'Collocations', sy: 'Synonyms', an: 'Antonyms', mn: 'Mnemonic', dv: 'Word family',
		dc: 'Usage notes', ex: 'Exam stats', rt: 'Root', cf: 'Confusables', nt: 'Notes',
		cm: 'compound',
		fragPill: 'incomplete element', fragEn: 'fragment',
		linkReverted: 'Note deleted: article restored',
		linkRevertFailed: 'Source not restored (the link may have been edited): ',
		andMore: ' …and %s more',
		read: 'Click to hear the example', noform: 'No other forms to look up', fastChip: 'Direct translation',
		explainBlock: 'Context', structBlock: 'Sentence breakdown',
		exYear: 'last %s yrs', exTimes: '%s×',
		localHint: 'Offline — from the built-in dictionary',
		pp_verb: 'verb phrase', pp_noun: 'noun phrase', pp_adj: 'adjective phrase', pp_adv: 'adverb phrase', pp_prep: 'prepositional phrase',
		ctxToggle: 'Context', structToggle: 'Breakdown',
		contextOn: 'Turn off for direct translation — faster',
		contextOff: 'Turn on to translate with context and explain the passage.\nMore accurate, slightly slower',
		structureOn: 'Sentence breakdown: on — click to turn off',
		structureOff: 'Sentence breakdown: off — click to turn on (main clause / modifiers / pitfalls)',
		showSource: 'Show the source text', hideSource: 'Hide the source text',
		pin: 'Pin the card', unpin: 'Unpin', close: 'Close', more: 'More settings',
		read: 'Read aloud', copy: 'Copy', refresh: 'Re-analyse this block', vocab: 'Make a note',
		speakUk: 'UK pronunciation', speakUs: 'US pronunciation', speed: 'Speech rate',
		thinkLevel: 'Thinking mode', thinkLow: 'Light', thinkHigh: 'High', thinkMax: 'Max',
		menuFont: 'Text size', menuTgtLang: 'Target language',
		formBaseTag: 'base form (dictionary form)', formPhraseTag: 'base + preposition', formKeepTag: 'current',
	},
	'日语': {
		co: 'コロケーション', sy: '類義語', an: '反意語', mn: '覚え方', dv: '同根語',
		dc: '使い分け', ex: '出題情報', rt: '語根', cf: '混同注意', nt: 'メモ',
		cm: '複合語',
		fragPill: '不完全な要素', fragEn: 'fragment',
		linkReverted: 'ノートを削除：原文を元に戻しました',
		linkRevertFailed: '原文を自動で戻せませんでした（リンク編集の可能性）：',
		andMore: ' …ほか %s 件',
		read: '例文を読み上げる', noform: '他に調べられる形はありません', fastChip: '直訳',
		explainBlock: '文脈訳', structBlock: '文の分解',
		exYear: '直近%s年', exTimes: '%s回',
		localHint: 'オフライン — 内蔵辞書から',
		pp_verb: '動詞句', pp_noun: '名詞句', pp_adj: '形容詞句', pp_adv: '副詞句', pp_prep: '前置詞句',
		ctxToggle: '文脈', structToggle: '分解',
		contextOn: 'オフにすると原文の直訳のみ（より速い）',
		contextOff: 'オンにすると文脈を踏まえて翻訳・解説（より正確、少し遅い）',
		structureOn: '文の分解：オン（クリックでオフ）',
		structureOff: '文の分解：オフ（クリックでオン。選んだ文の主幹・修飾・難点を分解）',
		showSource: '原文を表示', hideSource: '原文を隠す',
		pin: 'カードを固定', unpin: '固定を解除', close: '閉じる', more: 'その他の設定',
		read: '読み上げ', copy: 'コピー', refresh: 'この部分を再分析', vocab: 'ノートを作成',
		speakUk: 'イギリス発音', speakUs: 'アメリカ発音', speed: '読み上げ速度',
		thinkLevel: '思考モード', thinkLow: '軽度', thinkHigh: '高', thinkMax: 'Max',
		menuFont: '文字サイズ', menuTgtLang: '対象言語',
		formBaseTag: '原形（辞書形）', formPhraseTag: '原形＋前置詞', formKeepTag: '現在',
	},
	'韩语': {
		co: '연어', sy: '유의어', an: '반의어', mn: '암기법', dv: '같은 어근 낱말',
		dc: '용법 구분', ex: '시험 정보', rt: '어근', cf: '혼동 주의', nt: '메모',
		cm: '복합어',
		fragPill: '불완전한 요소', fragEn: 'fragment',
		linkReverted: '노트 삭제됨: 원문을 복원했습니다',
		linkRevertFailed: '원문을 자동 복원하지 못했습니다(링크 편집 가능성): ',
		andMore: ' …외 %s곳',
		read: '예문 읽어주기', noform: '다른 형태가 없습니다', fastChip: '직역',
		explainBlock: '문맥 번역', structBlock: '문장 분석',
		exYear: '최근 %s년', exTimes: '%s회',
		localHint: '오프라인 — 내장 사전 사용',
		pp_verb: '동사구', pp_noun: '명사구', pp_adj: '형용사구', pp_adv: '부사구', pp_prep: '전치사구',
		ctxToggle: '문맥', structToggle: '분석',
		contextOn: '끄면 원문 직역만(더 빠름)',
		contextOff: '켜면 문맥을 반영해 번역·해설(더 정확, 조금 느림)',
		structureOn: '문장 분석: 켜짐(클릭하면 꺼짐)',
		structureOff: '문장 분석: 꺼짐(클릭하면 켜짐. 선택한 문장의 골격·수식·난점 분석)',
		showSource: '원문 표시', hideSource: '원문 숨기기',
		pin: '카드 고정', unpin: '고정 해제', close: '닫기', more: '추가 설정',
		read: '읽어주기', copy: '복사', refresh: '이 부분 다시 분석', vocab: '노트 만들기',
		speakUk: '영국 발음', speakUs: '미국 발음', speed: '읽기 속도',
		thinkLevel: '사고 모드', thinkLow: '약', thinkHigh: '높음', thinkMax: 'Max',
		menuFont: '글자 크기', menuTgtLang: '대상 언어',
		formBaseTag: '원형(사전형)', formPhraseTag: '원형 + 전치사', formKeepTag: '현재',
	},
};

/* 有道 jsonapi 的字段（自定义词典接口返回这些就当有道的来解析） */
function isYoudaoJson(j) {
	if (!j || typeof j !== 'object') return false;
	if (j.ec || j.blng_sents_part || j.phrs || j.expand_ec || j.individual || j.rel_word) return true;
	/* 有道的 syno 是对象（里面套 synos）；简单结构里 syno 是数组，别混了 */
	return !!(j.syno && !Array.isArray(j.syno) && Array.isArray(j.syno.synos));
}

/* 词性归一：'n.' / 'cn.' / 'vt.&vi.' → ['n'] / ['n'] / ['vt','vi']，用来对齐"例句覆盖各词性" */
/* 有道那类"专名释义"：`【名】（Report）（匈）雷波特（人名）`、`（Poor）普尔（地名）`
   —— 不是要学的词义，解析时丢掉；老缓存里还带着的按过期处理，重取一次 */
function isProperNameGloss(text) {
	const s = String(text == null ? '' : text);
	if (!s) return false;
	if (/【[^】]{0,4}名】/.test(s)) return true;
	return /[（(](人名|地名|姓氏|国名|商标|组织|药名|船名|书名)[）)]/.test(s);
}

function posKeyOf(x) {
	return String(x == null ? '' : x).toLowerCase().replace(/[.\uFF0E\uFF61\uFE52\u2024\s]/g, '').split(/[&,、/|]+/)
		.map((p) => {
			if (!p) return '';
			if (p === 'cn' || p === 'cu' || p === 'nc' || p === 'nu' || p === 'noun') return 'n';
			if (p === 'verb') return 'v';
			return p;
		})
		.filter((p) => p && /^[a-z]{1,5}$/.test(p));
}

/* 目标语言 → 翻译接口用的语言代码（内置免费翻译和自定义接口共用） */
function mtCode(tgt) {
	const s = String(tgt == null ? '' : tgt).trim();
	if (/繁体|繁體|traditional/i.test(s)) return 'zh-TW';
	if (/简体|簡體|中文|chinese/i.test(s)) return 'zh-CN';
	if (/英语|英文|english/i.test(s)) return 'en';
	if (/日语|日文|日本語|japanese/i.test(s)) return 'ja';
	if (/韩语|韓語|한국어|korean/i.test(s)) return 'ko';
	return s || 'zh-CN';
}

/* 简→繁表：只在目标语言＝中文繁体 时加载并使用（其余情况 zhOut 是恒等变换） */
let TRAD = false;
let ST_MAP = null;
const ST_MAXLEN = 6;

/* 句子拆解的小标题（抓主干 / 断开 / 简化 / 特殊结构 / 难点）：按目标语言写，
   解析时认得所有语言的写法，免得模型混用（比如繁体下写了简体名）就认不出 */
/* 句子笔记的小标记：📝 后面的那个词跟着「目标语言」走（英文就是 Note、日语就是ノート） */
const NOTE_WORD = {
	'中文简体': '笔记', '中文繁体': '筆記', '英语': 'Note', '日语': 'ノート', '韩语': '노트',
};

const STRUCT_SECTIONS = {
	'中文简体': ['抓主干', '断开', '简化', '特殊结构', '难点'],
	'中文繁体': ['抓主幹', '斷開', '簡化', '特殊結構', '難點'],
	'英语': ['Main clause', 'Break down', 'Simplify', 'Special structures', 'Pitfalls'],
	'日语': ['主幹', '区切り', '簡略化', '特殊構造', '難点'],
	'韩语': ['골격', '구분', '단순화', '특수 구조', '난점'],
};
const STRUCT_ALL = Object.keys(STRUCT_SECTIONS)
	.reduce((acc, k) => acc.concat(STRUCT_SECTIONS[k]), [])
	.filter((v, i, a) => a.indexOf(v) === i)
	.sort((a, b) => b.length - a.length);
/* 小标题的正则片段（认得所有语言的写法，模型混用也能认出来） */
function structAlt() {
	return STRUCT_ALL.map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
}
function toTrad(text) {
	const s = String(text == null ? '' : text);
	if (!s || !ST_MAP) return s;
	let out = '';
	let i = 0;
	while (i < s.length) {
		let used = 0;
		for (let L = Math.min(ST_MAXLEN, s.length - i); L >= 2; L--) {
			const v = ST_MAP.get(s.substr(i, L));
			if (v) { out += v; used = L; break; }
		}
		if (!used) {
			const c = s.charAt(i);
			out += ST_MAP.get(c) || c;
			used = 1;
		}
		i += used;
	}
	return out;
}
/* 需要按目标语言输出的文本都过这里（繁体时转繁，其余原样） */
function zhOut(text) {
	return TRAD ? toTrad(text) : String(text == null ? '' : text);
}

function tf(key, value) {
	return t(key).replace('%s', value === undefined ? '' : String(value));
}

function applyLang(setting) {
	let lang = setting || 'auto';
	if (lang === 'auto') {
		let loc = '';
		try { loc = window.localStorage.getItem('language') || ''; } catch (e) { /* ignore */ }
		if (!loc) {
			try { loc = (window.moment && window.moment.locale && window.moment.locale()) || ''; } catch (e) { /* ignore */ }
		}
		lang = /^zh/i.test(loc) ? 'zh' : 'en';
	}
	UI_LANG = (lang === 'en') ? 'en' : 'zh';
	TIP = I18N[UI_LANG].tips;
}

/* ============================ 图标 ============================ */

const BRAND_GREEN = "#00B856";

/* 主题色板：卡片里所有原本是绿色的地方（AI 标、词性胶囊、例句高亮、开关激活色…）
   都走 CSS 变量 --br-accent*（见 styles.css 里 body.br-theme-* 那几组）；
   左上角的 logo 是把默认绿色 logo 的色相现算成主题色（见 recolorLogo） */
const THEME_COLORS = {
	green: { hex: '#00B856', hue: 148 },
	pink: { hex: '#E4568F', hue: 336 },
	yellow: { hex: '#E8A200', hue: 43 },
	blue: { hex: '#2F7CE0', hue: 214 },
};

/* 朗读 —— IconEar（"耳朵"） */
const ICON_SPEAK = "<svg viewBox='0 0 20 20' width='16' height='16' fill='none'><path d='M10.25 17.25V15.455C10.25 15.3358 10.3341 15.2332 10.451 15.2098L12.1471 14.8706C12.4977 14.8005 12.75 14.4927 12.75 14.1351V11.9386C12.75 11.827 12.824 11.7289 12.9313 11.6982L13.956 11.4054C14.278 11.3134 14.5 11.0191 14.5 10.6843V8.5C14.5 5.18629 11.8137 2.5 8.5 2.5C5.18629 2.5 2.5 5.18629 2.5 8.5V11.25' stroke='currentColor' stroke-width='1.25' stroke-linecap='round'/><rect x='9.5' y='8' width='1.5' height='2' rx='0.75' fill='currentColor'/><path d='M17.5 8.5C17.5 8.5 18.25 10 18.25 11.75C18.25 13.75 17.5 15 17.5 15' stroke='currentColor' stroke-width='1.25' stroke-linecap='round'/></svg>";

/* 刷新（重新分析） */
const ICON_REFRESH = "<svg viewBox='0 0 20 20' width='15' height='15' fill='none' stroke='currentColor' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'><path d='M16.5 10a6.5 6.5 0 1 1-2.06-4.68'/><path d='M16.9 3.1v3.7h-3.7'/></svg>";

/* 复制 —— IconCopy */
const ICON_COPY = "<svg viewBox='0 0 20 20' width='16' height='16' fill='none'><path d='M3.5 7.5C3.5 6.67157 4.17157 6 5 6H9.12868C9.5265 6 9.90804 6.15804 10.1893 6.43934L13.0607 9.31066C13.342 9.59196 13.5 9.9735 13.5 10.3713V15.25C13.5 16.0784 12.8284 16.75 12 16.75H5C4.17157 16.75 3.5 16.0784 3.5 15.25V7.5Z' stroke='currentColor' stroke-width='1.25' stroke-linecap='round'/><path d='M13.5 13.75H15.25C16.0784 13.75 16.75 13.0784 16.75 12.25V7.37132C16.75 6.9735 16.592 6.59197 16.3107 6.31066L13.1893 3.18934C12.908 2.90804 12.5265 2.75 12.1287 2.75H8.5C7.67157 2.75 7 3.42157 7 4.25V5.75' stroke='currentColor' stroke-width='1.25' stroke-linecap='round'/></svg>";

/* AI 标 —— IconSemantic（手写体 Ai + 菱形星点） */
const ICON_AI = "<svg viewBox='0 0 20 20' width='18' height='18' fill='none'><path fill-rule='evenodd' clip-rule='evenodd' d='M8.00262 4.86811C9.07218 4.86812 9.93761 5.44781 10.5634 6.21285C11.1881 6.97657 11.6241 7.97811 11.8595 8.98989C11.9358 9.31795 11.9922 9.65284 12.0269 9.98722C12.4836 10.1377 12.9527 10.3352 13.4272 10.5818C13.7486 10.7488 13.8716 11.1407 13.702 11.4572C13.5324 11.7736 13.1343 11.8946 12.8129 11.7276C12.548 11.59 12.289 11.4719 12.0374 11.3717C12.0162 11.5891 11.9835 11.8017 11.9385 12.0069C11.7369 12.9257 11.2594 13.8093 10.3496 14.2225C9.42813 14.6409 8.4329 14.548 7.70365 14.0517C6.96083 13.5462 6.5456 12.6538 6.75189 11.6287C6.98043 10.4932 7.99321 9.83562 9.18378 9.66503C9.63622 9.6002 10.1311 9.60011 10.6554 9.66859C10.633 9.53902 10.6069 9.40897 10.5767 9.27918C10.3741 8.40829 10.0088 7.60049 9.53849 7.0256C9.06932 6.45205 8.54593 6.16383 8.00262 6.16382C7.37938 6.16383 6.83117 6.43443 6.32939 6.96178C5.81708 7.5002 5.37817 8.28421 5.01777 9.22817C4.29779 11.114 3.95358 13.4705 3.86745 15.2644C3.85026 15.6218 3.54206 15.8978 3.17908 15.881C2.81609 15.8641 2.53573 15.5606 2.55287 15.2032C2.64274 13.3313 3.00068 10.8288 3.78584 8.77225C4.17803 7.74501 4.69254 6.78684 5.36895 6.07596C6.05588 5.35403 6.93176 4.86811 8.00262 4.86811ZM10.7453 10.9944C10.2264 10.9007 9.76291 10.8915 9.37335 10.9473C8.51127 11.0708 8.1248 11.473 8.04278 11.8805C7.93857 12.3983 8.13978 12.7735 8.45195 12.9859C8.77772 13.2076 9.2762 13.283 9.79842 13.0459C10.182 12.8717 10.4956 12.4468 10.6522 11.7333C10.7026 11.5036 10.7334 11.2551 10.7453 10.9944Z' fill='currentColor'/><path d='M15.6571 7.97524C16.0116 7.89666 16.3637 8.11594 16.4436 8.46501L16.4438 8.46596C16.445 8.47136 16.4483 8.48586 16.4529 8.50858C16.458 8.53317 16.4649 8.56774 16.4729 8.61195C16.4891 8.70041 16.5104 8.82769 16.5325 8.99131C16.5766 9.31858 16.6241 9.79179 16.6416 10.3923C16.6766 11.5935 16.5913 13.3047 16.1176 15.3761C16.0378 15.7251 15.6857 15.9444 15.3311 15.8659C14.9766 15.7873 14.7539 15.4406 14.8337 15.0915C15.2806 13.1372 15.3584 11.5351 15.3262 10.4295C15.3101 9.87663 15.2664 9.448 15.2278 9.16182C15.2086 9.01877 15.1905 8.91133 15.1778 8.84185C15.1714 8.80714 15.1664 8.78188 15.1632 8.7664C15.1616 8.75869 15.1605 8.75333 15.1599 8.7505L15.1596 8.74916C15.08 8.40023 15.3027 8.05379 15.6571 7.97524Z' fill='currentColor'/><path d='M14.9581 4.21733C15.0409 4.10717 15.2 4.08511 15.3105 4.16853L15.3213 4.17715L15.3341 4.18909C15.3622 4.21753 15.3789 4.25094 15.3865 4.26581C15.3986 4.28974 15.4129 4.32124 15.4287 4.3562C15.5161 4.55006 15.5534 4.63181 15.5994 4.70322C15.7213 4.89226 15.8952 5.04343 16.1009 5.13889C16.1786 5.17495 16.2657 5.20112 16.472 5.26234L16.5696 5.29137C16.6048 5.30183 16.6406 5.3123 16.6689 5.32308C16.691 5.3315 16.73 5.34747 16.7638 5.37978L16.7779 5.39473L16.7889 5.40857C16.8415 5.47953 16.8518 5.57328 16.8149 5.6542C16.7917 5.7049 16.7518 5.73647 16.7302 5.75259C16.706 5.77063 16.6746 5.79044 16.6436 5.81008L16.5579 5.86441C16.3768 5.97922 16.3004 6.02805 16.2358 6.08379C16.0648 6.23139 15.9399 6.42392 15.8757 6.63872C15.8514 6.71985 15.8384 6.80858 15.8087 7.01864C15.8033 7.05652 15.7985 7.09064 15.7935 7.11694C15.7899 7.1356 15.7817 7.18094 15.7557 7.21983C15.673 7.34355 15.4986 7.36769 15.3844 7.27124C15.3485 7.24092 15.3279 7.19957 15.3193 7.18258C15.3071 7.15865 15.2929 7.12714 15.2772 7.09219C15.1897 6.89835 15.1524 6.81657 15.1064 6.74517C14.9845 6.55611 14.8105 6.40496 14.6048 6.3095C14.5271 6.27345 14.4401 6.24725 14.2338 6.18605L14.1362 6.15702C14.1009 6.14655 14.0652 6.13609 14.0369 6.12531C14.0116 6.11568 13.9643 6.0962 13.9279 6.05374C13.8659 5.98145 13.8515 5.8805 13.8909 5.79418L13.9002 5.77599C13.9237 5.73576 13.9567 5.7099 13.9756 5.6958C13.9998 5.67776 14.0311 5.65795 14.0621 5.63831L14.1479 5.58398C14.329 5.46917 14.4053 5.42034 14.4699 5.3646C14.6409 5.217 14.7658 5.02447 14.8301 4.80967C14.8543 4.72854 14.8674 4.63982 14.8972 4.42975C14.9025 4.39187 14.9073 4.35775 14.9123 4.33145C14.9158 4.31278 14.9241 4.26745 14.9501 4.22856L14.9581 4.21733Z' fill='currentColor'/></svg>";

/* 图钉 —— IconPin / IconPinActive（描边色交给 CSS：灰 / 品牌绿） */
const ICON_PIN = "<svg viewBox='0 0 20 20' width='17' height='17' fill='none'><path d='M9.16091 3.7034C9.57513 2.98596 10.4925 2.74014 11.21 3.15436L15.5401 5.65436C16.2575 6.06857 16.5033 6.98596 16.0891 7.7034L14.0654 11.2086C13.9369 11.4311 13.996 11.7183 14.166 11.9109C14.6295 12.4364 15.3326 13.6242 14.4864 15.4372C14.3696 15.6874 14.0624 15.7709 13.8232 15.6328C11.1893 14.1121 6.06074 11.1511 3.4268 9.63041C3.18766 9.49234 3.10633 9.18454 3.26463 8.95828C4.4116 7.31894 5.79184 7.33399 6.47867 7.47265C6.73046 7.52349 7.00872 7.4311 7.13716 7.20864L9.16091 3.7034Z' stroke='currentColor' stroke-width='1.25'/><path d='M8.5 12.8482L6.62506 16.0957' stroke='currentColor' stroke-width='1.25' stroke-linecap='round'/></svg>";

/* 中英对照 —— IconStartBilingual（文 45% 淡化 + A + 双向箭头） */
const ICON_LANG = "<svg viewBox='0 0 20 20' width='17' height='17' fill='none'><path d='M14.7792 10.26L14.8021 10.2879L17.8824 17.6653C17.8991 17.7054 17.87 17.7496 17.8266 17.75H16.1325C16.1072 17.75 16.0838 17.7347 16.0747 17.7111L15.3502 15.8287H11.8882L11.1268 17.7121C11.1174 17.7351 11.0948 17.7499 11.07 17.75H9.43566C9.39213 17.7497 9.36299 17.7055 9.37985 17.6653L12.4731 10.2869L12.4961 10.26C12.5058 10.2536 12.5178 10.25 12.5299 10.25H14.7453C14.7575 10.25 14.7694 10.2535 14.7792 10.26ZM12.3884 14.5461H14.838L13.7009 11.6073H13.5614L12.3884 14.5461Z' fill='currentColor'/><path class='br-lang-cn' d='M6.09591 2.32756C6.08967 2.32784 6.08522 2.33372 6.08662 2.33981C6.17077 2.70612 6.24275 3.05078 6.29649 3.37313L6.31528 3.48188C6.32194 3.52058 6.29155 3.55147 6.25794 3.55307H2.54201C2.53649 3.55307 2.53201 3.55754 2.53201 3.56307V4.90644C2.53201 4.91197 2.53649 4.91644 2.54201 4.91644H3.9751C3.98678 4.91645 3.99838 4.91995 4.00839 4.92645C4.00927 4.92701 4.01002 4.92774 4.01066 4.92856L4.03257 4.95686C4.03313 4.95758 4.03343 4.95846 4.03343 4.95937C4.03343 4.95975 4.03348 4.96013 4.03359 4.9605L4.0532 5.02915L4.21534 5.56897C4.38459 6.0932 4.57662 6.57192 4.79075 7.0055L5.02012 7.42767C5.26067 7.83878 5.53305 8.21828 5.83775 8.56365L5.91487 8.65065C5.9377 8.67637 5.93659 8.72219 5.90103 8.74359L5.89905 8.74458L5.79524 8.80093C4.99348 9.23874 3.89702 9.63538 2.51235 9.99697C2.50609 9.9986 2.50294 10.0057 2.50599 10.0114L3.29886 11.4926C3.30114 11.4969 3.30617 11.4989 3.31077 11.4974C4.10454 11.2416 4.80405 10.9781 5.40867 10.7051L5.87235 10.4906C6.32017 10.2716 6.72306 10.04 7.07952 9.79553L7.13066 9.75983C7.1315 9.75925 7.13242 9.7588 7.13339 9.75849L7.16353 9.74902C7.16548 9.74841 7.16757 9.74841 7.16952 9.74902L7.19966 9.75849C7.20063 9.7588 7.20155 9.75925 7.20239 9.75983L7.25353 9.79553L7.46708 9.93691C7.97107 10.2583 8.56644 10.5585 9.25255 10.8391C9.25619 10.8406 9.26038 10.8398 9.26323 10.8371C9.40261 10.7048 9.54841 10.5652 9.6995 10.4164L9.86461 10.2286C10.039 10.0296 10.2066 9.82282 10.3699 9.61027C10.3742 9.60473 10.3715 9.59662 10.3648 9.5946C9.75872 9.41141 9.2066 9.19396 8.71083 8.93737L8.49332 8.8207L8.39248 8.76534C8.35956 8.74711 8.35037 8.70218 8.37567 8.6724L8.45081 8.5854C8.83585 8.13953 9.16896 7.62812 9.44739 7.05098C9.7265 6.47232 9.97316 5.79782 10.1859 5.02915L10.2054 4.96082C10.2056 4.96024 10.2057 4.95964 10.2057 4.95904C10.2057 4.95833 10.2058 4.95762 10.206 4.95696C10.2151 4.9317 10.2396 4.91644 10.264 4.91644H11.24C11.2455 4.91644 11.25 4.91197 11.25 4.90644V3.56307C11.25 3.55754 11.2455 3.55307 11.24 3.55307H8.0148C7.98312 3.55307 7.95807 3.52923 7.95449 3.49968L7.94461 3.4196L7.7955 2.25914C7.79484 2.25397 7.79033 2.25018 7.78513 2.25042L6.09591 2.32756ZM8.55758 4.91644C8.59357 4.91787 8.62452 4.95234 8.61394 4.99257L8.5823 5.11121C8.47162 5.52228 8.34212 5.89968 8.19474 6.24225L8.19375 6.24423L8.0415 6.57247C7.83415 6.9941 7.57303 7.3715 7.25748 7.70153L7.18926 7.77271C7.16559 7.79711 7.1254 7.79811 7.10127 7.77271L7.03404 7.70153C6.44681 7.08304 6.02107 6.3426 5.75767 5.48295L5.65485 5.10726L5.62716 4.99158C5.61849 4.95521 5.64541 4.91644 5.68648 4.91644H8.55758Z' fill='currentColor' opacity='0.45' stroke='none'/><path d='M4.5 12.75V15C4.5 15.8284 5.17157 16.5 6 16.5H8.5' stroke='currentColor' stroke-width='1.5'/><path d='M16 9L16 6.5C16 5.67157 15.3284 5 14.5 5L12.25 5' stroke='currentColor' stroke-width='1.5'/></svg>";

/* 翻译（绿色"文"） —— IconBilingual */
const ICON_TRANSLATE = "<svg viewBox='0 0 20 20' width='17' height='17' fill='none'><path d='M14.7792 10.26L14.8021 10.2879L17.8824 17.6653C17.8991 17.7054 17.87 17.7496 17.8266 17.75H16.1325C16.1072 17.75 16.0838 17.7347 16.0747 17.7111L15.3502 15.8287H11.8882L11.1268 17.7121C11.1174 17.7351 11.0948 17.7499 11.07 17.75H9.43566C9.39213 17.7497 9.36299 17.7055 9.37985 17.6653L12.4731 10.2869L12.4961 10.26C12.5058 10.2536 12.5178 10.25 12.5299 10.25H14.7453C14.7575 10.25 14.7694 10.2535 14.7792 10.26ZM12.3884 14.5461H14.838L13.7009 11.6073H13.5614L12.3884 14.5461Z' fill='currentColor'/><path d='M6.09591 2.32756C6.08967 2.32784 6.08522 2.33372 6.08662 2.33981C6.17077 2.70612 6.24275 3.05078 6.29649 3.37313L6.31528 3.48188C6.32194 3.52058 6.29155 3.55147 6.25794 3.55307H2.54201C2.53649 3.55307 2.53201 3.55754 2.53201 3.56307V4.90644C2.53201 4.91197 2.53649 4.91644 2.54201 4.91644H3.9751C3.98678 4.91645 3.99838 4.91995 4.00839 4.92645C4.00927 4.92701 4.01002 4.92774 4.01066 4.92856L4.03257 4.95686C4.03313 4.95758 4.03343 4.95846 4.03343 4.95937C4.03343 4.95975 4.03348 4.96013 4.03359 4.9605L4.0532 5.02915L4.21534 5.56897C4.38459 6.0932 4.57662 6.57192 4.79075 7.0055L5.02012 7.42767C5.26067 7.83878 5.53305 8.21828 5.83775 8.56365L5.91487 8.65065C5.9377 8.67637 5.93659 8.72219 5.90103 8.74359L5.89905 8.74458L5.79524 8.80093C4.99348 9.23874 3.89702 9.63538 2.51235 9.99697C2.50609 9.9986 2.50294 10.0057 2.50599 10.0114L3.29886 11.4926C3.30114 11.4969 3.30617 11.4989 3.31077 11.4974C4.10454 11.2416 4.80405 10.9781 5.40867 10.7051L5.87235 10.4906C6.32017 10.2716 6.72306 10.04 7.07952 9.79553L7.13066 9.75983C7.1315 9.75925 7.13242 9.7588 7.13339 9.75849L7.16353 9.74902C7.16548 9.74841 7.16757 9.74841 7.16952 9.74902L7.19966 9.75849C7.20063 9.7588 7.20155 9.75925 7.20239 9.75983L7.25353 9.79553L7.46708 9.93691C7.97107 10.2583 8.56644 10.5585 9.25255 10.8391C9.25619 10.8406 9.26038 10.8398 9.26323 10.8371C9.40261 10.7048 9.54841 10.5652 9.6995 10.4164L9.86461 10.2286C10.039 10.0296 10.2066 9.82282 10.3699 9.61027C10.3742 9.60473 10.3715 9.59662 10.3648 9.5946C9.75872 9.41141 9.2066 9.19396 8.71083 8.93737L8.49332 8.8207L8.39248 8.76534C8.35956 8.74711 8.35037 8.70218 8.37567 8.6724L8.45081 8.5854C8.83585 8.13953 9.16896 7.62812 9.44739 7.05098C9.7265 6.47232 9.97316 5.79782 10.1859 5.02915L10.2054 4.96082C10.2056 4.96024 10.2057 4.95964 10.2057 4.95904C10.2057 4.95833 10.2058 4.95762 10.206 4.95696C10.2151 4.9317 10.2396 4.91644 10.264 4.91644H11.24C11.2455 4.91644 11.25 4.91197 11.25 4.90644V3.56307C11.25 3.55754 11.2455 3.55307 11.24 3.55307H8.0148C7.98312 3.55307 7.95807 3.52923 7.95449 3.49968L7.94461 3.4196L7.7955 2.25914C7.79484 2.25397 7.79033 2.25018 7.78513 2.25042L6.09591 2.32756ZM8.55758 4.91644C8.59357 4.91787 8.62452 4.95234 8.61394 4.99257L8.5823 5.11121C8.47162 5.52228 8.34212 5.89968 8.19474 6.24225L8.19375 6.24423L8.0415 6.57247C7.83415 6.9941 7.57303 7.3715 7.25748 7.70153L7.18926 7.77271C7.16559 7.79711 7.1254 7.79811 7.10127 7.77271L7.03404 7.70153C6.44681 7.08304 6.02107 6.3426 5.75767 5.48295L5.65485 5.10726L5.62716 4.99158C5.61849 4.95521 5.64541 4.91644 5.68648 4.91644H8.55758Z' style='fill:var(--br-accent);stroke:var(--br-accent)' stroke-width='.075'/><path d='M4.5 12.75V15C4.5 15.8284 5.17157 16.5 6 16.5H8.5' stroke='currentColor' stroke-width='1.5'/><path d='M16 9L16 6.5C16 5.67157 15.3284 5 14.5 5L12.25 5' stroke='currentColor' stroke-width='1.5'/></svg>";
/* 转圈用的 spinner（一段圆弧，跟系统那种加载图一样）：小条上的「翻译」在处理中用 */
const ICON_SPINNER = "<svg viewBox='0 0 24 24' width='18' height='18' fill='none'><path d='M12 3.2a8.8 8.8 0 1 1-6.22 2.58' stroke='currentColor' stroke-width='2.6' stroke-linecap='round'/></svg>";

/* 术语库文件夹 —— IconGlossary（暂未使用，留作备用） */
const ICON_GLOSSARY = "<svg viewBox='0 0 20 20' width='19' height='19' fill='none' stroke='currentColor' stroke-width='1.28' stroke-linecap='round' stroke-linejoin='round'><path d='M4.2 5.6A2 2 0 0 1 6.2 3.6h5.2L15.8 8v6.4a2 2 0 0 1-2 2H6.2a2 2 0 0 1-2-2z'/><path d='M11.4 3.6v3a1.4 1.4 0 0 0 1.4 1.4h3'/><path d='M10 10.9v3.4M8.3 12.6h3.4'/></svg>";

/* 长难句结构分析：缩进大纲意象 */
const ICON_STRUCT = "<svg viewBox='0 0 20 20' width='17' height='17' fill='none' stroke='currentColor' stroke-width='1.6' stroke-linecap='round'><path d='M3.5 4.5h13'/><path d='M3.5 10h8.5'/><path d='M7.5 15.5h9'/><path d='M6 4.5v11' opacity='0.4'/></svg>";

/* 更多 —— IconMore（三个圆角块） */
/* 品牌图标：绿色星号（96px、透明底，内联 data URL，避免插件资源路径问题） */
const BRAND_ICON = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAGAAAABgCAYAAADimHc4AAAvWElEQVR4nOV9CbhcVZXu2sM5p+qOARJCgDCmERNAG2gZjBmAVhTFdrhpG0RtB3xt261PRcX08+Y6od0iDTT4UIRunJ73Nmp/LTggJkFFwYighiGQBCJJIAm5Y1WdYQ/vW2vvferca0ISiCR8ffKdVNWpqlPnrLX2Gv71730BnmfboLXCWsuqx6y1fNXGVR2rVq2KdvR52I+3STeyP2/WWjYEQ3wJW6Lx9dp8w0s0N+dqo083zBwGFjoZQMY43wyMr7Lafn9ufMxK/13OgFlgYGE/29jzRfiMMRLe/cW6l0vGlloOC+qsAxQUoEDTPwYMBEgQICCDDIzWdxtrPnlidNz38E6taZ9nf9nY80X4y+1yOUsdeYWU8r14vJW3NDCGo4FZsCRVa0m2+L+1YHgSJ5IDg0IV15woj3sfABj8wP6kBA778Wadr2drrE0OLY64uVt2v7eVtwrcrRO8NNYIYy231nALlhuwAo/j81aeFo2sWdRl59+vylcP4f2iG5saQ/bltl8rYAiGOGPM5NnDX+6Oes/fXmxPAUBYAAFgyeLxX3Vzx4wbBmCFYVZsz7en3XHv636Z3XclxhA8L+wn235jCVM3a61gjOkH0rVv6Eg6/nNcTWTWmAhttyr4IH5yP/49A/65e+aUwUDV43rcSsdffkb95NswO1riXNg+3fYbS5i0Yb4CYNasWZMYYT+RmRzlzVH4Jgi4/KwbCXjMWEOP9A+PuWBAEcJYw5Q1UDD2cXRBq9u626cb25+tf3Vr7TlJLb6tWTQVGktp3fQhcjHulVdMOFJ1TOGVxm8ysJwLDkacPD854V5KTxmjwLyvtv1yBKyAFWQYTNpzBUiSe7D8kO04T49pjSHL955/0j96D4wTPo0Ko+uyzpRVZ/vf2ef3L/fR76KA7c7eXASLnFUa+yIFRTvNrFg0bqWP96+ckN3Zw/GqyyIXRmrTJ9CBFbDPt31uATvJ+421VloOR2CZ5VJOzGzamU85Gpxlk6Dptfuk+4yPCRXlMD9iDsLf2rpoq/2fOgJ2eeMPw+YDjDUzjCaRMRRyW5ThJGW66V7bYOFuc8K2WHj575bvFbCfbPtKAbt0T3k2MUMx3auVE2Hb7VQcULD6UrwVF+TrAeeO3EGfFIFh7Ek8wwyYsc+TkP1VAaCtmRUlMVdZqhBWCIJ22U4l30FBs+poCOMrBN5w1nb0sGAfgf1kk88cmQQ+w2crblsEi3zcezZYywp/TsvZYQisGZcAUQ1Avr50N1MFP6UirgRtBOmMoVDOCLrTbJ2/4udXDPAYCubOWEHutIpcvny5XLRokX42ijBWH1pafQk7eLuu+n1XEPhx4594s3CoXPiewbdFK29ZK8WGcEvwfFFAKI5Q8Jvt5s68MCcrKF6UW3045xyYtZujKPptum1i1QtnvHAcv/Nsyn3FzKwgfMzjg5xDhtMWnRsJ7pl/XcmWaCM7YBY4E1qZ0cKYjeWXnw8KGLSDDpdpPHZovSbe29LFmyCCoxOoQVz5XA45sGnJhkeKDV81Mr3yOMa2ouL2xC1tDW6BsUMJ5ydIYUp1i2G5UpDRsco5guLarxxiEUUStNGbe7paT9FP7AdAwC4V4Mt1vU499lbG+OdiHs9sQBNUoVQKGeV1FcFwGckjaqy+NDXw1gfVug8yxgYr59ll2d/nMXtt1KE5cAzGlIK2wy6bBLzRVnmOKWe1RqD/cQAxjCQCtM02LWaLVb/t5wNsYJ/CEE9fiFn0KuR2zIPZw/+ciNq/5zafOVKM5EVRaAMWMxPpdsLfUZlcKa2Hi5FcMX14LJJvPVQ8es0auybB82BT5Wmvxrrmyyq7KtLMTM9NjkACFU8aXZHF3QMM1kEMDoQLoqbsyX0G6wY/evxnLKPb5Y/Rb61YtHeKUGcRbn8G204vAhsaaPkPZg9/sjeedsloPpprYxQKHK0y4C9lhepLfTJCAKmUUo2iUdRl/T1MJysfTNcfj5aHSthZQ8SWz7p6lTYH5XkBxhgWhDp1p/jghYyvEe2k6rf8TNt90YVhNsTgYXy+aBE84w1Hz8Ll/bK/vx8bbq5McS6W4fE+O7jbRIAdWiQGTxT+I8X6V0oZ/dOwGs4tA0F44iSX0/6O88kh7aONcvfhfCTvjDtPE8DufERteM8cdsT/8y6D78Al0WlSyA5SYHuMUcZYHAEuuwnZULgG74nKeICqJxy7miH59zlVwwTf/QGe4YaCHYI+M+Cu22DH/632xlrHaFwfb+n8a7Pe0li5eECFH+03u3Zzf6QAb53mzg0b6plNrzIGrDEW83AEaMjHVn1uReCVsDcJ55aNvFFILg6oy/o3H9YbThvlWz7MGCtwNOCoCB8cgiH6Wt7Sh0DEojxVyrUaw0if1AloxwC07WABU64FjzvDYDzTBbotUsBW2H0cyAl+iRnyjIwLH73uZLDmdWDtS4t1zaPHeNrBwGYXPfrFJ3gkVjEu//PfZ739Jyh8+q7/3m65oBWwAq3f9s7M3tgZdc9JVabQ35eQb5niBWzF59kVP1zd/Sa0MbpRNIuYJ+/v0TNWPNx6eM5Ul7R6hYMGmpDONAKgMMrkRgPuhVaQY0PFGFB+dzHBux//GpswbncgnUtJMQ4b0WqlmWCWaoDVsHqXCgiuhATIwPY9et15f732i9/XSv+KdyT/ZCO52Ap+lLZwsGZstpXyL1gc/Z0x6vaL/nDdHRdtuG4hfhdd1m4roISCGbxZg3LYSSnqSmFU5hjVKjS4iPZ7/rBDNK0VI/lozoU408bJz9epx5egElDh+F7wy7lWhytmoLAGcmMg1/ioSfi447HCWNoV7hbcbuyUAOzhaHzBJTrqLWz7KOFAy2DZThXQNzgocMgEy33tA1e/4a/W/NvPrLXfM1KcmxcGGiPNPGthPmKUVlqrXOkiLVQ6luZ5SykQ/GUGzPIL1l9zKY0EPOcOGmByR1Dwb+1jB+isdUrTtNDZlUoK2Iob7u3xje6BI9ZCPtmlidb7XS9/77DJRzuXJOTBUtS+tU5vXDC2ZetHGGON5XZ5zVqrvzW+/HAwClpaOYKJz/s9oOYtB+Of35h7jhdq6DecSwrxAd2/iASoVG06/7Dzm1We0WTB94mh1XPt0BIn+PPuv/p1ltlLbCzOQCgjH28pJrjljAtumGzHX8yvEO6gn8bYBnmrKDBq1Q/o+swF667p+cYxSy7dkTuaGgNItLyRHmkSdmCh0Pu065V2pdlWpC+JwPhj1cAXFOFeu/fdCUEopXTDNE1v1PP3XQcfOH9d/od3H8Nm34WfuWn7jw5XRQqZxmaM9/WYRHrhBlU4AaOwfRPZ3T0wUohLOp0NWMsEGjWsx1eeFdEWhHcRQ2yAjr383ivPBQkfUxJehmlTMZ4VpE8GnCM8zpxxcc4o0yA7xGNBGnSMCWTjNYcbWX1ax0cvXHvt2q+zJddPVcIkBYQgqDl0SymZyrW2DIOgs7x2sG33ZYNAqDp1jcTKZ4KwqsBYGDzkd8RIPpbX4+RFxsIda9XjnzhWHv7p0aJ5SJLXoaUL33R3ghdMlCcjATjxu+zeCz7kSzQm8DMOscOkGnJr10+CoTGNnHc/Ay/4+fdcvpADXFpw8wo8q0bBE6uRCcEqgkazQPjFOC3SaPPDjQYWXgt6PbwoY2VrLNVcsMtfv+7fbhuCvg3VInCHaSiXNlXGtbFdBuHCQrDttmj9aCDLdFbqtNJWlXunjY7h8CyVBnQe2cpSxTmXvVHvp9bpx89Zvu13x24c326lETwI0Fk6kuGQfoiWzksl4HNysFaD4IKskpqYqDDuLkcb+u21+LtroJvy9ZAy/sXPPnUqk9GlSunX81hC3siVQOgUXY3w3/dCplvDc2Lw99ZAwsb3OF6Zew8PONkAs8qoqLfeI8dbHwHG3nO/HSzd+iQFrF7mMoO8sButKRpWQKdBOAasz7Cr9s+9YCYzECaNDF81kOWTC/EB2Z+KBfeEpgtgx4qxoiPqWLRw+gmwavs6c/foehYzAXUWUSUs0fOjsEn4xj3iyODO9+N71hinGDJVDMakJJ6nOV7TIzA4KP4XOxWZdfDnyz8zxzD4SGHt2zhnEppK85YxjDMRLB3LPfLxXvhIqkDLxwyLQMhwHzwoou2vDeJ/rlYR+VgLrbXvgseuXfoNtmTYDWuUypQtpIS/zlb/QibJS7I8w1zcV3Z+OFdHy6QR0T6dD4XlYHBG4dxF+T5zag2fJZcBTHPGeIdM2CNjW+DHW++HcZVCXcQEaqLQcZfhkXOI0Or9iHDH3bkFx11YAQz1oa2E49827ey1L7710zNSUbyfMfgH0ZF0m2aBYKEWnAuBQg3+Hb0PxXh3ruD36Tr9HkYFF9bSZ/Cq6Jh7jxRCHsvqqB5FOtPnDc75u1tDLNhpHQCc3xRBzIzVrr9E2UjAXyqpXiBBTapA29CZy8fbI6QNlJXp6SSU0wJyPQ0bL1pwbNd0uODw02B2chBsTZvQUAU0igKauCuXJWVaQ4Y1gsZawdCONYG7XrpuC1IwLsSmE3p7Nx82dOm7xlTrHiX4x7JMdacjrUJpC1pbrFVcXYHpLB7DXhxZO9Aj7njcYiDWbcyJ7tEwZjRj9Dn6vAMB6fvBUQlhtdYvxnvdsmK1GzhTFbAIFmkcBbVhc1Mzn1gfR0mM11LF4svWX4X2gRdTshOqOXi1ixuYaqXLglI5Zcvdvy+AQ0PnkAgJf33EqbD4oBfAcNqCsTyFFIWvFKRKQ0MpaBT4XLlaAYs1fx0oBEwj0KC2NVv8VV/7+m2Ww5eyND+8tX0814XWWmmhCgVa4W5AKQ1ao9+dogx8NO1Cj4yFjrnXKCB6RCXSB/z903dKQ0Sfc2hV3n+kALxYTNNOmHnChDBwMfXxOLoywoS91batP6CR7Yq4Qg+sCHQyZWqKYqBS1FVSXnRvympo6RzOmnUcXHTk6WA1g6fSJll8o8ihVRSQagWp1n4UKFA4CvxIUM4s7fptWw9v5vmZarxVZM1c68JIlWumUeBK++9UhV0B/LzwdRCoV4TviU7qvIW02SmprEQqiQjlCztXAG7IIEZA7uT6vB+nRfbORCaCCyENIBo6+YfKpkjFugMoN2mUTLrAtpBhahSa4q7CNpa3YN6Bh8A/HL8IZsQ9sKU1AbnSpIBMOeGnflSEipkqYwSzAOCJ4VGdjafKaiOsNgxLHBK6MqDJpaBgnfU6yw2ux0Mc3p2Qa7FYdGGG6e/btHfiPwYopLw/R82wjFvLxZO7VIBTAkNXJF5aP+mGvMjO40w82VHrig1YZEq5uFDx6fTbFSGXOHwZI9pKmARe2BANdqyN8A+D2USewkG1DvjHFy6Eed2HwpZWg5SQqqJURBZGQrBgcgsWNm0fpfJAF+jDATC0EeeILN59BhVBI4Dec7v2gnZ+PoCCzoqc0rxX8L+DrogUVIHJ8Uq0MVxrhNbh93hnBy+aR/f8tE0J5pVwRu2kWxvjrdNUoW7trvfGDhk1RFdojwJMu6oiq6KVk5E5D6dCtU4O/1dVUGZHwSUxBi2VU7Hz7heeAQumHwtbW01SQhgFGIRxFGRKofuh76FynhgeBaYZ+XnnRtx4dtYfFIHHdfncjSAv6MDIK4E+fAyFQXA7bsSRe6K62CmDmnqMyaKRDSeQ07w1hLV3qYCqEs4+8JTHTo/nnpcWzQ9HMirieoJdMCpkSt8f2GseiQwWgGIo86MpCIydUmFXA3SlUiifoRLwnKiIi447BV592DynBK19YFakDBcT3PWMtTLYPjpBaSz6exQ4xhJyM+hSvPtx7sVZeXA3Lptxgg8NHnoeRr53WSEeBLi+HDEue9SiM8FQ9J2h4963lYA5j0XtVlsOlYDlc7+1/Mz4xH8xYOYbbX/b09kbu8tzg5NAXx+4yi7uJNp46Q691QBtmq5+svuZXFEE9bSP4HcnigzeeMyJ8MYjXgxPpS47yrWCgkaCGxV45q2j4zA+0XQ1C1o7jgKEufB5mS56QZML0t7NBH+Ot9bOrCjl9nEuKKQ0mBKBLTt3xgoQeTObsIp9GofE3L42FL7bfVHELrAThPj9/PikVY1InZnmrWtq9Q4pBJfGGDQQutBKwjSlL1BtmFc2HwZclT/ZEZWohleEq2v8DDEAGC1SOP/IufDGI06EkSwliBrdD0HYmggtsGX7KBSNHBjm9WjtXvgkLO0CLZmQf04uqWL91eShtPoyG2o/lrGPXhMqbAyCaZ01qYri/bec9J51fUNDk7pke8yMQ/x+cHBQvIK9uAEA713Z+N1yLsXVHd21Wa2JRo5plkMoHDgXLhyhAnxF7S18m2zeTvH/CLK451gHSIYTTrHKdZVtGE3uMwxRaLrh0aIF5x85j45989HfwMx6l6uCGaaxFjZvG8EmA1gCd13tjlP5UBkEN/hEnjqNxv2WMQonKGCJS67LMSucAQVNhLoe8SIaLYhHc+5hUaMsY3HUnch8uPGJ2170/q/sDhy9W9uSJUt0hSV3863bfnlXvbPjSx1d3a9sTEwQAR/AEv7bnggQXqDw2/g+K+EKvB0OCUiIGFISLTRtChN2FCZsA1qQgSKqOmpYQMwiqLMadLMO6GWd5G5wJKS6gFs2PgAR7wQOCtJCweatw5Sm2dzFBOoZoJVzJO/6XgZCWx71QgyHlEzH0PX4cYnYkuFungHCDCFl9m7HMSWNZhyiqKee2KwYyUcmLvnJyR+4Hv3+jlqTz5ic6xsaFKAZY48DwKt+3LjvfUJGlwkp6nmrmaMJkeV6a6eMYBKWCvSszhOoy4SODesxeEqPwha9HZq2ScoKaWhoweBrakEiUGZRaQn0sC44wsyEC445lQqqWzbdD0f29MJYqwVbn9iOeDRYbJuhJjgnd4MSJLCd3A/GLmT4BZaJD9A0Wv0jjhQPRYfr8NkQVaZCioh1xsLk+YRtFd8UDXvZbad/YD0J3zd59poCKorwPc9lcA5jV/544r6fGgbXdnT3nNacGCdyOYJr7oq9hVkLMZdwQNJF89q3peOwZmwjPJ4+CUWcQ3dnDNOSDujm0yDNsCcABLpRkPFURdxxPOAM+dwq2GS2wUa9FX6XPwIvPXoOxCDgx9seAmwfjo+lSOkAUyCAjHCf8+3kdrDGRwHjxFfK7TWBb8h6wkCKo9J71HDH5b1T6o8iSLhktQhMrh6HNP+PmjI33P6S9xMBeFdN+b3KzQssh8HfD8YHHfuCyzhnH8BhagqNyTs2ZSERERyYdJJg7nz0EbhtzWpYvWUDbBsZA9VSILWAgzoSOPOsF8KJBx8Cc2fOhM44grEsdZmVn2ZEMx4tYj+uc41pIeb9LSJzWZgtDoa1W5qw8r4H4Uf//QuQ9RhMJIDFAngigCUSeMQB8X8WCeCRACE5cCkAe1n4KKUAISQIwYEL5t4XDFFPzRlI2ZUQws6M/o1g7Ctc2W/+8swPbifBo9WvXm1h4OlpKXudHFnl+9zWuvdcwfh1nUnnEVljQndGNYZF0s83rIVb1/wWHnpyE6hMgdAcbGGgyBU0xzMaJUe9ZDoURQFH9kyH8+a8AM449ijKbpqqIL9NggenBALhcExQ3YFsCk2BeXrnNPjNnRvg+ht/DKxTgqhFYHHxglgCR0XUUQkSHSU9khJIGU4RQjrh+91wyYwQLJbdCUCuDBf8+5FlX3z1maPfD5kNNXpWgNmV4P9kCsANGWMHXnha9L7jXpVZa2t3qTVXDLea71q16VH4xaZ17LGRbWAyDQL7rbmGLC2gyAooUgVpWpC7mLvgcEiNguGRCWg2czj9sKPgHae/BHq6ajDSSunK3Qjw7AmrXPVqrTtmLEEUtVoCv/3VBvjPb/wcWtxC1JWARSHjCKg5RTDhRwJafSxAoHJQIYJGhUbLl0kUyY4IICuGmWDfigS//ncv+9Cvp5K2QoG1u9teVQDFghXAB3yrDzOct/3++vktlb0jz+2bt42N4dhgoBikeQZpmjnh5wryTEGRKchaGaWPJy08Ghp5C7JmDnmhYevoBEyPO+GDixfDcbOmw7Zmk7KV3CsBg3IQPBVhRGNBJNWCrEew5dER+O4374Qnt49BfGAHALqaxCkCBU9uKJYoaBBSWB5xIyLJo85E4MhgWj0kOXw1TuKbVi/8kGPX9ffzvnnz2M4C7HOmAKwLkNYc1vLp33ZrT9Yce0MjS9+eGTs/ZxxGnxozqjCuSCq8sLMMsiyHPCggV5A1cpCSw0kLjoJmlkGa5ZCmOahcw8h4ixLcj5x9Npx01KGwtdGgeEBK8HwhxyNybilHKgmNBEWWno7n8JPv3QsPPrgRZE8NeD12SkCLR7cUSSsSoYWUsezFNFZjL2cFZ+LLOt32nceXXNEq/TtWs3uBXc2e9QJKlWH3mSf/a44x6q1ZUVyk4+jIZiuD8bGmzrU1eaFEmhckfATPUNhFoSDDY7in7hGz11os4cT5R0AjzUkxOFIwG0IFjjVaSF2EpeeeDccfOQueQiUwS12xDKtfdEHUJTOQ+RGRoVLyHJRrUcJ9P10Dq+5eC6YjgrgzBoiE4UlkeT2ORHcNmDLNqCa/LaX40ua+/p+Geyb/vmiZ3lM3s1cVgIJftmKFGFjc5nReM/yDxYVW70jz4rWsHnU1xpvQTIsiV4ZlSnESAgkbhY9gGVq7dgqg0YCCdsppNFLo7IjgpDNmw0gjhTx130EFOHelYbyRARQalr7mFTB75gGwvdmirAitPtNo9RqaHpbGmICwBDZqkGSJz6N6Ak+sfwruWrkaRtMckoN7OUtibPQ/JpLoJpDRV8ff/iliUVNRMDTEoW8JOs+9Jvg9rgPQv8+DZdjeQzejbtr8w86iS7xOqeLdhsH8OElIWMVYmltlBGdCSO6qSuIWYL2O+CkWN4g4RK6wQTjAysg9N5bSvlpHjdgH1GgXjmbCpaYMBRPvzloCo6oJV9z6E1j6+ldCrTMCZD04HD40YlwHi/oCFBeQuuj25mgLOmZ2w0tfc7J94Hd/YI+uf3Kl7DE3RPWuW8Yv/izNnoHBPte52sV8uD+5Apzg5zHn3wfg5omVs3LQb9HWvDOJozkYaJvNVGujDGeCc2bRhZMgCJbFAsoARFincxztNJvaVTHCgJEeWvENESkEJBgIhQDJBSju8Bp0HQJ1KBHTt9Dd2QFPbR+Fa36wAj7wVy8nOIOqY+yEediYeKO+UV9ofO2aJliD5Y0cCWj22D8/ih8xb/bGt5127uDfsqPTuYP98f2rwcASTzP/E29sV3PDQmD9gf358c20eHdh9Jvjjvr0VjOFtJUXyuAyMMApBcQb9cxl9MNu6GPgxecOoSywWYKux+P2ObogfI0uKM9hbCKFWYf2wOw/64WR8QwyclV4Dhcj0AVR0E4L0IWCbcMTsOC4OfCms06FbY0mdcSa+Ju+RUmBGGMDxp2gDOWgDH/cQmdNpGn2RGHsh36/8H1fp5tf3i9hMTHm9rrb2fUIsMD6wTJsS343/dkLYsE/kmXqTUmtXi8mGtAcbeJ9cXQzjgvmMX+qUgN+wpHE47ASLPcRm3NztcAI4Roe3L2nMT/H5D9KIIoNJPWI2M4EbyFwRpwcpFchw8cTpaQgzKe3uwvueHAtHDJ9Gpx2wjEwNjpeMhNw5OFnaCc2tRsJ4T2Coi2wfLRRaMEPsYJ/7bjbvvAGxtmlDy3+3w85KxwU8CzSzD1WQCBmYTV7S/rTDzLOl0Uy6kqz1Cqlc2aZYBZhBWzvO0ETSwwhZHyOAkaXQcctIP6AApY24C1+Fx5Xx7hAfA3C9qAmI4gSSe7C4bq+xeeZb+iKmDDA0QIQGjAWOrvq8J2f/wamT+uB6dO7odlolkyGMBpx5AWXRDFCo0J0aCEK5MEqUxibRK8rsuKcI2/9/Gf0BLvy8SVLWkTeXYZNkb0/qY/vKLXE5z9M77yhJ+n9vNW6o9ls5HiryA5EJJn4mJ4gjkWTowu2OZuiskeeuYbYPj5Gov0Yo78XEdSiCJJIQhxJqNdiiGJJbAVUgiM6ER7qyLeE0XNcecmPCk6YDXJoB5ffjdkXSFyTyTdJXJ+3MhpwdARXGd53DXhmNFEIC5MVXTaSl+mavuvgb1/2Wsr3Ufg0b2DvLvg3SQFhYdQfZb+8qifp/duJdBTXacO7lzSD0UP6gZaHKsDGiRM2Ctk1UZzAOUSkAAEJFxDLigKkF76UUJMCaqSEGJIkhjoWRxKXmgwdKXRjrsFN01QId3ecaHRJiNPg6EDFbRmbgP/+6W9AClkGYbT0kiOEhCv0/0ERNCLaSjLYwkSGnLamGG3kxtgTDcB3Dxr89LcP+NonTiRXhFLo799ra2ywqQH39vTu19eS+s2NbCxTRkeUsJTsLteYxs01nB0eG7IOvAl8jqhk4OSQC/CPrkrFlNAFYYWBWmFQ9G5CK2Ihm2kGWoV2o6DAKhc/ax2Hx38P2WxYmAViFRZsCDePjzdhwYuPhxPnHQVbRhpUhGHQT/E8KPwwzQl/M6Sr3jXhyHCK8feGLUW86VosdVpgFXyNssXnJi4c2OaE1idgyZDeKwog97N6KJr2Z4ffF8voBVmRIZYvHDkpcFzaPE+iZAQqXknL83O2gnXhzdJNuRnvqBTEaCgjQSVpBxuQlaKiUJBcw3CcUbaD5ylQEdjox/MF6iD6c6QSkkU7SgkpJEelKMgmWvDyl/45TD/0QNg+gpmRcQrAa8FrKvAanLEQFygoouSVBv6PJ3ZpIshKm8TMZPkfLOOfnnhEfbl0S317DsJNckF+WqqdNmf2ObW4fnyOQA3GUS/k9ofR57uukWuQB1dEC3lOiQPM+X/y+dLvzh2h60HOZyIk1GUEdfT9UQRdSUKQMKanrnjyQqI4wGkGDFFGQgsfMy3qwTKHaBJ+L0B01WDlD++F4cdHCGxT6M4Ipvbn1M5wiGBLLAh8dIZAjXkaabhjbKBOtiAbmGjlRtvZVvD/23Ek/3lyQ/9ZpVtyc8CemQLCsjOCiddEIFG87f5PScV29G+KAZ6q7WICUrZ91erp2EQR5z4IE4UciyoXkEnoQkIHCT6CDi98VEJXEluFuE6wVspivJsLqWMpfOFSXR+IcQoScfcxpvR0QmPLGKy8YSUY5P8gAOsZb1hT0LlRCZ79TFQU1aYe0u+gAoqCGvmkDG2RICUtcqnHG4W19nSu4fbal5fdWLtm6WxSRKie91QByIh2L+0JGrHiKhnEB70wHSjkP8RYIKFjIA4jwfHoI+GsHz8ThE8KKDMfATUpoYMUQEqwXUmsezrrYkLnzBVKIVAGDqf25Cnn/oISyhGARoHWjzg+AMRJDNs3jcA9Q3eBiKPyHBhTMHbQo6ega6KjeKqipz9TQCbhF2CKHAxqyFHTmdFWmFZWWKwSBX+bkeLX0bVLL6J4gNOe9gBjIwIFuh8/l/Ug7La6rLvN7A18nUnTgiquxk0NBLJ6tP4yLWUAEWckcFQICj/sCVqqlLYmpeqq18WMgw6MLNiN2zNsVgJzFatjLAcOjstYKitjEaMC5xAh0cw1VkgRuCoKMhnqEWy491G77s6HyBWh7ycL98QsCvAY1CmuOEtHuqIpFPWGQ9+YescEJGGWhOxYGjbCGsNso5mDKmawWN4UXfWxf6W40N8/lWW5082ZEsUby5Znd/1OJtG8LKMYwKtLgJWsZh+IS75P+dyzhgMd0XNGQ+B2dL6SqoefUVj71nu7WdpKt0bafuqr6x9YPw7qO6qZW60Md0WSYy041xAmQ7QDk8ORkMnmUhe0YpActt/+CGRbGxbbjiZT7Ljz/wKSmb3Qmkh9RoU+P7DdXK2hDQre84QCkXjS/XmmH62+FWbA+dlIeLSjI2bN7Ov5+y97s8+QwvTqpxkBTvjYx8WxsAlZClXmeHtKUZhzG6aL+hNURoQfOnSMRgB2rnn7MeYAsQAdCw69B0yL6/VaQ2fF58ey1snvmnXWVcNZeorhQiDAFKjjRKCtTITw8EGbuVaSfD38IWm6HjbeLIsFphLAatI+esf9kI62iBPkhO9Z0ejuyDVhGusCM75RckY9k87xSd1F+KLdPScWlOVWGwljE5mtxxdGX7jkU+SOBvt2yTzk1RVkLfBfCYg8w7EyHa90M55E5aeEhtco4DCRzQne+fxyPhf5f64F47artydKajVjM3VDXSanvGv6gks+OvtVj2MdAtqcXbRyF/A89dvBByFP96PPU8ADf98Vp94NEQOGKYvlcSIlE8LwekI9hY2/eti5GMPKKUjk/71wCRr3aa3jj+pyJ1adf98999kB0ljCvCRrJYw3CxDRUvn5D5/plSB2Jwj7OavxzalKEWyg426iWZuTWZ1QR8f9hLb2hLiQ/Thl4aPk3EjOdUdXZ9TR2SF0Yb5rwZxx4YFnvuNvek9bc/Gq6yJ0f5fdtn5modSLilZutba8nZu7eVnVqUJlthI4nCFFpTJZcCvEE6xDvIXVk+3QWY+s4Ep01W1rtAFPPfQ4BW7n8wsKrqX/J8F77ig9YjygStMJnwTuXVBlXlIYGSQequKQ2mg+ThJePXcXLsgDb+iGFiYvukcb/cOuuBMZbarNznebm3ETlgGwlQnSeE/czyp0tYLgArsyuqOrQ3b2dEdG2xWMs7P7ul/yugumzV+FFt9v+/lD45twEpdNC/0yHcXduPaCwhksJHgvfHIFQeiev+8rV+eO0Bix2CMePlpoUVz+H181Ws8HwX/PujsS5CnyegSNzU9B88lhcle60LSTlaP7wefl5AzfvfHuiDIgclHlaiBtXnhg0dEItcJmqWGGnQWf/fALfVDeqSv6o7UiVmb3fCBXeoEUUVJgvhYYqKUenb91ZNnJPDFCRzlNTLRJLYl4FGPj/W5j1D+/tvPUm/1vcAQWy8X87CCdIrPsbNQwJh/karyP90udeFZyqAJC1hyWr8RayDMOETsyMAL9CyUMfOsB/dELFvCc38i6O16LfU0mBJ/YtJXVBAJ7SFd0mRFqsZzrhZoPFjf1j0QQNbFCl0YWXXjLzUdFI1UsiWLeyv7SADwQlrHY6QgIowDBuEW1Ux4wJntbJGIhBPLBAGnCleDbnvsb5si6EeEYlnESye7u3ogBe6BI87/95WX/dcZ5tVNuRuX6xf/Cgke4MWBL9CmrrouUMguRQo7Zj7Nw9PuYIrqUkDj75VRRZ/1hKlEIlrrASbU0uaIJAysVgWaf/caw+cKNfwW6+BfoSCKIJLKYTbZlezndlFJL72JQIeTjcz8ick39ZwfNesPAZkUIyK6sLkdFOaeVsjc7F3axTRoBCMZ5su3Q7c27/jqO46/ISHY1s4Zbss0t8eBSV45r6REFneiRMomjRCSQFdnavMi/wKPeG14RH51WV+D6o97qYB/HQLV108iJFsQc1cIVsixHQQeYOKR97cU/fMaD3/erqBA93C/s6swARuj8y/Da3PDXAwMf5h99531M8utBxjVTFHkxNi5ZvYMEz4JLafvzdo5Na0S4+UAhCXHzExzZmI4FSdKsHMZYROfopWPz7t9pHPgjWBUFhQI7m7HB28fvWm3q9jIho9fURE3Qn4wiZ0x4BDVHInDLCORFvjqH/NoomvjqfDZ/0rqhO107dMZcGktFrs5htYQrlee0ajrN0/IuocxyvDLK9XLcAAoMZRqr4bC2Y/Q4NI/BgO9m9S+UZuD6r8sPv2u9TcTXoBYfbdM8t1wgM8v5ebRsUgTeoIe+q0sr0A+F3yULoMKPjmGgxmsImnOZUUYvV7v73C0F4IYCQ3dxNjttNQCcv6L56zMykb7BApxuwBwKwOtgDLLtn1BgfsM4u3VrJH+whJ2Q02WhxQOYXS7ausIvUan0K22G1ELD0P+64FYtiHzWQfRwd+NBATQJpLKiEVaPFpgbAavdbHTavEtSAwN31j/27pflEr4B3R0LoJXluKArRvCyYgyLcQaFh8hHa+KEaSVhei5iYmVVBCCpJMPrRQ9Bi4M83bbTxgK6I5wThuN4ETvlFwCAO+ASlGMgagC14lR2WLP6ncoirbvGyN1iFWbG4D8forLWKSZLEfzBP0flFID3hu4gxDs3/7Nc8AatkSpRzLxQWQ4JBPxlU+jRHf7mwIDCvLy15LqNcPHF58jD2LWsq/5OnMVhcG4P3m9wP5Om9IdCzy9H4/vfuNHVuJVYnPIISGHcFppxxu4we+qCJl2vD5ZIPZzRN4MhaMcYw2HlhpYFthyWC1zttm93BR+2ZctQWVq1GmfZKO42aRNXMBF0M14BlPIFOZBbCNpw6WeYAuVnvboOv0slyQXucAuA2cCAUgDvkp/+x9+zWFxBDKaGwckIgmbTeOsvZ7j7aVHthoibXYOtUPe+AyQYRrBICluoNWrY/pK+6SCJHW58d6ckVdZ2Y2FHo8Dj6Gr2eKHueTRRGfGs85yvB+uqTJ/3h/m8HvxyVWhYKMMHTEoZwzxfcHm6+8zOFQCV5vpgn1BLr7rSWPMqVo+2QmeCAa3kAzFOdI7SFbWX43GxwefGFVCMPqFthEkgXA5XX51Bfz/NINvZpezx6rEo6LDDM93QrJYs0Qddf0m3VXaxaeUoOIHz4hwc4DOgsthpz+XF9LMUPqWBzNJ0I9QAmqDrI4/s1lW40SD1x67+AUv1y6DO7oGeeowdME/H8Gt0OgPHkUkLw5VrLfhl09oLVBUQx4kdb95h4IAb/EjT+9/fkBlyK0YVputMI+UsnRUK/9DmJIETEISZCViy/gB8lZOrXdPEaMUodyfrN8wgExrUSGWUPf2GcaG/X+Yfv/IhzdgCFpsbWVc9Ypgd4SLuzvWXMSGsVIcVt0tPS0y5gBryM/N1SWH/hs7rtl1DEc/55rMTpfSrfRlPy/pQyknuBAVKQsa2OGUnfv3MSXhMwGHaBZVmJlOQ53bY/RD++cjd2JwSOFxyeUNd+q9v5xFcCJJvhHoSO4QPFHBGNZ4bv+QBXMxjSAwEYWu1xBbqLl3wxa1/uWaTt/5d8oj2hQIYDcvrLo6s1WdpJNVi9VsuIeAETDFBGxaUQgWOrzqD0NuYTFAOcJtpzQuvgF0AYZM2FBbacV+fKD5+xTc0a54ChbocBBuBjloMcRQh35hSVuLgcIkkVoY8Gs63QJb9HzMKC+FzV23YXeHvm78hg92igQGTpDOOsNzOsbrAfJl8t8N9AnkXhe9rzYC7VLMit36ZT9ApJULLRL7deM5gx2norjZK8T2EvOQrT2qAD8EH3361BPYGsOYvrbHHgjW91jLDLN9uQT0IoH9kJlrfhau+4pah2QPhu598rjfPpaldsXSBlWylJS6Jcfl3JbiSoL2rIYjfB+LyzyRVkFk6IrhlCMEa84ROasfDRz83Wi7a+Ew2mhewhKCS8hhiS+nmTmgmFq66anwSFWU3O2D7zV9RstzgMndu8rQjFU3uc2KaXYF82wVSJRcPQdChmG6qujIjYGrjz9q8/ER0DyU7NNMFVje6rr4a0F3B3LkMltGsmWdE0HruFeDjoinkGP49NYQvw7IFbqGPtvWXnW2MCeH75aoZYST40YAwIt6NNo/CJz0GvzfItO4cbfR20r340TEw8IxP/9wH4cFBupkiUxus0iNIqaIl6Mplz53A3eo3vhES0lJiKIQsqPRCbsNEygGiq/6E91ZdAGavzBt47hXgyK0cll62FSy7G2SEwneETAKsy2DrgM7g90kxCNS5BQNxCwWaFweHQjNh7Q/pzft3jr/sT9u++mOeDtQ1+kZaqQG7ALrS1iNoWDEUqIN18bO+NRgCdMmHodNpiCJhlbpHnbLoF6Tg4B72823fKMAXPsVj4zfbidavQcQxLvUwaWRXV0jyPcnSAYclDEMscKvXMa7sx4kiiAtyP0+2ffvnbL/0pYJb+05QOmP4V5gQg/H1QFjtkbYKIIaZkSMHl/llDrUkZhPpjfryL95CmcmzpIw/l9u+tZS+PoGuQix9bx9E0begILeDK6u4BglU0lLfkizX18Jp7HgIq9Q0vcV0znw93H+/hqE9z8X35bbvh+qgmwQn/ukfXw3AvsyEOMSmGWKRhV/hyXWqEH4gDMY3TiJcyoSDKYov266n3gsDQ/mzKrz+xyqgOtPkA383WyRywBroY5HsKqfgeOYZzgtDAq7DhNSvGDOf1Zd/6dt0jueh8PcfBVTcET3/yLuP4jZ6NbPwUmv0MczabiwdLLBN1pp7BRffV5dfewd91hVcey0v/5+99ffzHXIpL7442uHsRFTa83z7/8rrcvcEp3BCAAAAAElFTkSuQmCC';

/* 打赏按钮里的咖啡杯（描边，2px，圆头）—— Excalidraw 那个 "Buy me a coffee" 的感觉 */
const ICON_COFFEE_CUP = "<svg viewBox='0 0 24 24' width='19' height='19' fill='none' stroke='currentColor' stroke-width='1.9' stroke-linecap='round' stroke-linejoin='round'><path d='M4 9h12v5.5A4.5 4.5 0 0 1 11.5 19h-3A4.5 4.5 0 0 1 4 14.5z'/><path d='M16 10.5h1.8a2.7 2.7 0 0 1 0 5.4H16'/><path d='M7 5.6c0 .9.9 1.1.9 2s-.9 1.1-.9 2'/><path d='M10.8 5.6c0 .9.9 1.1.9 2s-.9 1.1-.9 2'/></svg>";

const ICON_ASTERISK = "<svg viewBox='0 0 24 24' width='16' height='16' fill='none' stroke='currentColor' stroke-width='1.9' stroke-linecap='round'><path d='M12 5.5v13'/><path d='M17.196 8.75 6.804 15.25'/><path d='M6.804 8.75 17.196 15.25'/></svg>";

const ICON_MORE = "<svg viewBox='0 0 20 20' width='17' height='17' fill='currentColor'><path d='M4.25 8.75C4.80228 8.75 5.25 9.19772 5.25 9.75V10.25C5.25 10.8023 4.80228 11.25 4.25 11.25H3.75C3.19772 11.25 2.75 10.8023 2.75 10.25V9.75C2.75 9.19772 3.19772 8.75 3.75 8.75H4.25ZM10.25 8.75C10.8023 8.75 11.25 9.19772 11.25 9.75V10.25C11.25 10.8023 10.8023 11.25 10.25 11.25H9.75C9.19772 11.25 8.75 10.8023 8.75 10.25V9.75C8.75 9.19772 9.19772 8.75 9.75 8.75H10.25ZM16.25 8.75C16.8023 8.75 17.25 9.19772 17.25 9.75V10.25C17.25 10.8023 16.8023 11.25 16.25 11.25H15.75C15.1977 11.25 14.75 10.8023 14.75 10.25V9.75C14.75 9.19772 15.1977 8.75 15.75 8.75H16.25Z' fill='currentColor'/></svg>";

/* 关闭 —— IconCardClose */
const ICON_CLOSE = "<svg viewBox='0 0 20 20' width='16' height='16' fill='none'><path d='M14.9497 14.9498L5.05021 5.05027' stroke='currentColor' stroke-width='1.25' stroke-linecap='round'/><path d='M14.9497 5.05023L5.05021 14.9497' stroke='currentColor' stroke-width='1.25' stroke-linecap='round'/></svg>";
/* 最近查询历史（钉住卡片顶部的 ◀ N/10 ▶）*/
const ICON_CHEV_L = "<svg viewBox='0 0 20 20' width='16' height='16' fill='none'><path d='M12.25 5.75 8 10l4.25 4.25' stroke='currentColor' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/></svg>";
const ICON_CHEV_R = "<svg viewBox='0 0 20 20' width='16' height='16' fill='none'><path d='M7.75 5.75 12 10l-4.25 4.25' stroke='currentColor' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/></svg>";

/* ============================ 工具 ============================ */

/* ============================ 打赏码的指纹（防篡改） ============================

   这两张收款码内置一份 SHA-256 指纹。插件每次读图，先算一遍指纹：
   对不上就**整块不显示打赏区**（不占位、不提示、不显示那张图）。

   这样能做到什么：
   · 有人（不管是别的插件、同步冲突、还是 agent）把 donate-*.png 换成另一张码
     → 指纹对不上 → 不显示。**换掉的那张永远不会被显示出来。**

   这样做不到什么（必须清楚）：
   · 如果对方**同时改掉下面这两个常量**，校验会"自洽地通过" —— 任何在这台机器上
     运行的自我校验都有这个上限。真正的硬保护是把插件目录设成只读，或者把这份
     指纹锚在插件目录之外（方法写在交接文档里）。
   · 它挡的是"悄悄替换文件"，不是"对方拥有写权限"这件事本身。

   改了图就必须同时更新这里（否则打赏区会直接消失）：
     shasum -a 256 donate-alipay.png donate-wechat.png
*/
const DONATE_SHA256 = {
	alipay: { sha256: 'b15a4bcdb9f9e9dd85953a6b811d16d99b5f3af2e07a2ab848e379f487b076a8', size: 23054 },
	wechat: { sha256: 'fa6e9c8104dbae0a373a44933e7abc09a226ed59ca038765d4b930623cdbf33f', size: 29843 },
};

const YOUDAO_AUDIO = (word, type) =>
	'https://dict.youdao.com/dictvoice?type=' + type + '&audio=' + encodeURIComponent(word);

/* 词性缩写 → 中文（有道词条和本地词典共用） */
/* 剪藏自动归类的类别表（要加类别就改这里 + 上面的关键词表） */
const TOPIC_LIST = ['AI 与科技', '国际', '政治', '气候与环境', '教育', '科学', '健康', '经济', '社会', '文化'];

const POS_ZH = {
	'n.': '名词', 'v.': '动词', 'vt.': '及物动词', 'vi.': '不及物动词',
	'adj.': '形容词', 'a.': '形容词', 'adv.': '副词', 'prep.': '介词',
	'conj.': '连词', 'pron.': '代词', 'num.': '数词', 'art.': '冠词',
	'int.': '感叹词', 'aux.': '助动词', 'abbr.': '缩写',
};

/* 释义开头的词性缩写。有道偶尔用全角句点写「n．一个常见的英文男子名…」，
   词表里也有「n｡」这种：都当成缩写来认，否则整条会被当成普通释义（词性胶囊就没了） */
function posAbbrHead(s) {
	const m = String(s == null ? '' : s).match(/^([a-zA-Z]{1,6})[.\uFF0E\uFF61\uFE52\u2024\u00B7]\s*/);
	return m ? { abbr: m[1].toLowerCase() + '.', len: m[0].length } : null;
}

/* 索引页里「按词根」那段 Dataview 查询。
   子句顺序必须是 TABLE → FROM → WHERE → GROUP BY → SORT（写错顺序 Dataview 直接 PARSING FAILED）。
   词根笔记本身也在同一个文件夹里，用 file.folder 排掉，免得每个词根都被列两遍 */
function hubRootQuery(folder) {
	return [
		'TABLE WITHOUT ID key AS 词根, rows.file.link AS 词条',
		'FROM "' + folder + '"',
		'WHERE root AND file.folder != "' + folder + '/词根"',
		'GROUP BY root',
		'SORT key ASC',
	].join('\n');
}

/* 笔记被删掉时，把原文里那条加粗双链还原成普通文字。
   只认「指向这篇笔记」的链接（[[标题]]／[[标题|别名]]，目标可能被 Obsidian 写成带路径的形式），
   并且别名要和当初写进去的那一段完全一致才动，免得误伤别的链接。 */
function unlinkInText(text, title, alias, shown, boldTail) {
	const s = String(text == null ? '' : text);
	const t = String(title || '').trim();
	if (!s || !t) return s;
	const esc = (x) => String(x).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	const target = '(?:[^\\]\\[|]*\\/)?' + esc(t);   /* 允许写成 文件夹/标题 */
	const al = String(alias || '').trim();
	const plain = String(shown || '').trim() || t;
	/* 链接两侧可能还包着同一个单词的其余字母：**re[[笔记|port]]ing** → reporting */
	const EDGE = '[^\\s*\\[\\]|]{0,24}';
	let out = s;
	/* 句子笔记的高亮形态：==原句== [[笔记|✳]] → 原句（连标记一起去掉） */
	const sh = String(shown || '').trim();
	if (sh) {
		try {
			/* 老的高亮形态：==原句== [[笔记|📝]] → 原句 */
			out = out.replace(new RegExp('==' + esc(sh) + '==\\s*(?:\\[\\[' + target + '[^\\]]*\\]\\])?', 'g'), () => sh);
			/* 现在的形态：原句 ==[[笔记|📝]]== → 原句（带不带高亮都认） */
			out = out.replace(new RegExp(esc(sh) + '\\s*(?:==)?\\s*\\[\\[' + target + '[^\\]]*\\]\\](?:==)?', 'g'), () => sh);
		} catch (e) { /* ignore */ }
	}
	if (al) {
		out = out.replace(new RegExp('\\*\\*(' + EDGE + ')\\[\\[' + target + '\\|' + esc(al) + '\\]\\](' + EDGE + ')\\*\\*', 'g'),
			(m, a, b) => a + plain + b);
		out = out.replace(new RegExp('\\[\\[' + target + '\\|' + esc(al) + '\\]\\]', 'g'), () => plain);
	}
	out = out.replace(new RegExp('\\*\\*(' + EDGE + ')\\[\\[' + target + '\\]\\](' + EDGE + ')\\*\\*', 'g'),
		(m, a, b) => a + t + b);
	out = out.replace(new RegExp('\\[\\[' + target + '\\]\\]', 'g'), () => t);
	/* 链接那个词后面还单独加粗了一处固定介词（**[[cede]]s** … **to**）：也一起摘掉，只留文字 */
	const tl = String(boldTail || '').trim();
	if (tl) {
		try {
			out = out.replace(new RegExp('\\s*\\*\\*' + esc(tl) + '\\*\\*', 'g'), (m) => m.replace(/\*\*/g, ''));
		} catch (e) { /* ignore */ }
	}
	return out;
}

/* ECDICT 的考试标签 → 中文 */
const EXAM_TAGS = {
	zk: '中考', gk: '高考', cet4: '四级', cet6: '六级', tem4: '专四', tem8: '专八',
	ky: '考研', toefl: '托福', ielts: '雅思', gre: 'GRE',
};
/* 考纲标签按目标语言取（中文简体走上面那张表，中文繁体由简→繁表转）：
   英语/日语/韩语下，中国考试用当地熟悉的说法/通用缩写 */
/* 目标语言下拉：每个语言一律用它自己的文字显示（谁都能找到自己那一条），
   值仍是规范名（中文简体 / 中文繁体 / 英语 / 日语 / 韩语） */
const LANG_NAMES = {
	'中文简体': '简体中文',
	'中文繁体': '繁體中文',
	'英语': 'English',
	'日语': '日本語',
	'韩语': '한국어',
};
/* 设置面板里手写目标语言时的容错：写本民族文字 / 英文名也认 */
const LANG_ALIAS = {
	'简体中文': '中文简体', '中文（简体）': '中文简体', '中文(简体)': '中文简体', 'simplified chinese': '中文简体', 'zh-cn': '中文简体',
	'繁體中文': '中文繁体', '繁体中文': '中文繁体', '中文（繁體）': '中文繁体', 'traditional chinese': '中文繁体', 'zh-tw': '中文繁体',
	'english': '英语', 'en': '英语',
	'japanese': '日语', '日本語': '日语', 'ja': '日语',
	'korean': '韩语', '한국어': '韩语', 'ko': '韩语',
};
const EXAM_TAGS_TGT = {
	'英语': {
		zk: 'Zhongkao', gk: 'Gaokao', cet4: 'CET-4', cet6: 'CET-6', tem4: 'TEM-4', tem8: 'TEM-8',
		ky: 'Kaoyan', toefl: 'TOEFL', ielts: 'IELTS', gre: 'GRE', '商务英语': 'Business English',
	},
	'日语': {
		zk: '高校入試', gk: '大学入試', cet4: 'CET-4', cet6: 'CET-6', tem4: 'TEM-4', tem8: 'TEM-8',
		ky: '大学院入試', toefl: 'TOEFL', ielts: 'IELTS', gre: 'GRE', '商务英语': 'ビジネス英語',
	},
	'韩语': {
		zk: '고입', gk: '대입', cet4: 'CET-4', cet6: 'CET-6', tem4: 'TEM-4', tem8: 'TEM-8',
		ky: '대학원 입시', toefl: 'TOEFL', ielts: 'IELTS', gre: 'GRE', '商务英语': '비즈니스 영어',
	},
};

/* 有道 exam_type → 我们的标签代码（统一后才能跟本地词典的标签合并去重） */
function normalizeExamTag(x) {
	const v = String(x == null ? '' : x).trim();
	if (!v) return '';
	const s = v.toLowerCase().replace(/[\s_-]/g, '');
	if (EXAM_TAGS[s]) return s;
	if (s === 'cet4' || s === 'cet-4' || s === '四级') return 'cet4';
	if (s === 'cet6' || s === '六级') return 'cet6';
	if (s === 'tem4' || s === '专四') return 'tem4';
	if (s === 'tem8' || s === '专八') return 'tem8';
	if (s === '考研' || s === 'kaoyan') return 'ky';
	if (s === 'toefl' || s === '托福') return 'toefl';
	if (s === 'ielts' || s === '雅思') return 'ielts';
	if (s === 'gre') return 'gre';
	if (s === '高考' || s === 'gk' || s === '高中') return 'gk';
	if (s === '中考' || s === 'zk' || s === '初中') return 'zk';
	return v;
}

/* 释义瘦身：取前几项、总量控长 */
function slimMeaning(text, maxItems, maxChars) {
	const s = String(text == null ? '' : text).trim();
	if (!s) return '';
	const items = s.split(/[；;，,]/).map((x) => x.trim()).filter(Boolean);
	let out = items.slice(0, maxItems || 4).join('；');
	const cap = maxChars || 44;
	if (out.length > cap) out = out.slice(0, cap) + '…';
	return out || s;
}

/* 只取第一句 / 第一个小句（有道「词语辨析」的说明常常很长，卡片上放不下） */
function firstClause(text, cap) {
	const s = String(text == null ? '' : text).trim();
	if (!s) return '';
	let first = s.split(/[。！？!?]/).map((x) => x.trim()).filter(Boolean)[0] || s;
	const c = cap || 24;
	if (first.length > c) {
		const cut = first.slice(0, c);
		const p = Math.max(cut.lastIndexOf('，'), cut.lastIndexOf('、'), cut.lastIndexOf(','));
		first = (p >= 8 ? cut.slice(0, p) : cut) + '…';
	}
	return first;
}

/* 例句里的本词高亮：主题色加粗。terms 里给本词和它的原形/变形 */
function highlightExact(sentence, hi) {
	const esc = (t) => String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
	const s = esc(sentence);
	const frag = esc(String(hi || '').trim());
	if (!frag) return '';
	try {
		/* 两端是字母/数字/连字符时补词边界：否则 "work" 会标到 "Workers" 里的 work */
		const head = /^[\w'’-]/.test(frag) ? '\\b' : '';
		const tail = /[\w'’-]$/.test(frag) ? '\\b' : '';
		const re2 = new RegExp(head + frag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + tail, 'gi');
		return s.replace(re2, (m) => '<em class="br-ex-hi">' + m + '</em>');
	} catch (e) { return ''; }
}

function highlightTerms(sentence, terms, hi) {
	/* 模型给了要标出的片段就用它（连字符、变形这些它自己判断） */
	if (hi && String(sentence || '').indexOf(hi) >= 0) {
		const out = highlightExact(sentence, hi);
		if (out && out.indexOf('br-ex-hi') >= 0) return out;
	}
	const esc = (t) => String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
	const s = esc(sentence);
	const SUF = '(?:s|es|ed|d|ing|ing)?';
	const pats = (Array.isArray(terms) ? terms : [terms])
		.map((x) => String(x == null ? '' : x).trim())
		.filter(Boolean)
		.map((x) => {
			/* 连字符和空格视为同一种写法（fiscal-stimulus ↔ fiscal stimulus） */
			const words = x.split(/\s+/).map((w) => esc(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/-/g, '[-\\s]'));
			/* 多词短语：首词和末词都允许常见词形变化（work out → works out / worked out）；
			   末词还允许去掉词尾 e / s 之后再变形（escape → escaping、expectations → expectation） */
			return words.map((w, i) => {
				if (i !== 0 && i !== words.length - 1) return w;
				const tail = (i === words.length - 1)
					? '(?:' + w + '|' + w.replace(/e$/, '') + '|' + w.replace(/s$/, '') + ')'
					: w;
				return tail + SUF;
			}).join('[-\\s]+');
		})
		.sort((a, b) => b.length - a.length);
	if (!pats.length) return s;
	try {
		const re = new RegExp('\\b(' + pats.join('|') + ')\\b', 'gi');
		return s.replace(re, (m) => '<em class="br-ex-hi">' + m + '</em>');
	} catch (e) { return s; }
}

/* 去掉行内 markdown 与双链残留（双链取显示名、去掉粗体星号、清掉行首残留符号） */
function cleanInlineMarkup(text) {
	return String(text == null ? '' : text)
		.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
		.replace(/\[\[([^\]]+)\]\]/g, '$1')
		/* 网页剪藏常带 [文字](网址)：句子分析/讲解只需要文字，网址是噪音 */
		.replace(/\[([^\]\n]*)\]\(([^)\n]*)\)/g, '$1')
		.replace(/\*\*([^*]+)\*\*/g, '$1')
		.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1$2')
		.replace(/`([^`]+)`/g, '$1')
		.replace(/^\s*(?:\]|\[|\*|_|\))+\s*/, '')
		.replace(/\s+/g, ' ')
		.trim();
}

/* pos 偶尔会被模型写成一句解释（「介词，构成固定短语 according to，作状语
   (prep. in the fixed phrase 'according to', adverbial)」）。这里只留「词性 + 作成分」
   两块、其余丢掉；看不出这两块就原样返回，绝不猜 */
function tidyPos(text) {
	const raw = String(text == null ? '' : text).trim();
	if (!raw) return raw;
	/* 只在明显掺了解释时才动手，正常的「名词，作宾语 (n. object)」一律不动 */
	if (!/构成|固定短语|固定搭配|常用于|意为|相当于|['"\u2018\u201c]/.test(raw)) return raw;
	const m = raw.match(/^([\s\S]*?)\s*[（(]([^()（）]*)[）)]\s*$/);
	const zhPart = m ? m[1] : raw;
	const enPart = m ? m[2] : '';
	const strip = (x) => String(x)
		.replace(/['"\u2018\u201c][^'"\u2019\u201d]*['"\u2019\u201d]/g, ' ')
		.replace(/\s+/g, ' ').trim();
	const ZH_POS = /^(名词|动词|形容词|副词|介词|连词|代词|冠词|数词|感叹词|助动词|情态动词|缩写|复合形容词|专有名词|名词短语|动词短语|形容词短语|副词短语|介词短语|短语)/;
	const keepZh = zhPart.split(/[，,]/).map(strip).filter((x) => x && (ZH_POS.test(x) || /^作/.test(x)));
	if (!keepZh.length) return raw;
	const ROLE_EN = /(subject|object|predicative|attributive|adverbial|predicate|complement|appositive)/i;
	const enSegs = enPart.split(/[,，]/).map(strip).filter(Boolean);
	const enFlat = enSegs.join(' ');
	const abbr = (enFlat.match(/^[a-zA-Z]{1,6}\./) || enFlat.match(/^[a-zA-Z.]{1,10}\b/) || [])[0] || '';
	const role = enSegs.find((x) => ROLE_EN.test(x)) || '';
	let en = [abbr, role.replace(/^[a-zA-Z.]{1,10}\s*/, '').trim()].filter(Boolean).join(' ').trim();
	const zhTxt = keepZh.join('，');
	/* 英文那半被解释挤掉了成分（只剩 prep.）时，用中文那半的成分补回英文写法 */
	const ROLE_MAP = [[/宾语/, 'object'], [/主语/, 'subject'], [/谓语/, 'predicate'], [/表语/, 'predicative'],
		[/定语/, 'attributive'], [/状语/, 'adverbial'], [/同位语/, 'appositive'], [/补足语/, 'complement']];
	if (!ROLE_EN.test(en)) {
		const hit = ROLE_MAP.find(([re]) => re.test(zhTxt));
		if (hit) en = (en ? en + ' ' : '') + hit[1];
	}
	return en ? zhTxt + ' (' + en + ')' : zhTxt;
}

/* 「名词，作宾语 (n. object)」→「名词」：只看得出词性、看不出成分时用这个削掉成分 */
function posOnly(text) {
	const segs = String(text == null ? '' : text).split(/[;；]/).map((seg) => String(seg)
		.replace(/[（(][^（）()]*[）)]/g, ' ')
		.replace(/[，,]\s*作[^，,;；]*/g, ' ')
		.replace(/\s+/g, ' ')
		.trim()).filter(Boolean);
	const uniq = [];
	segs.forEach((x) => { if (uniq.indexOf(x) < 0) uniq.push(x); });
	return uniq.join('；');
}

/* 核心封闭类词：冠词 / 介词 / 连词 / 代词 / 助动词 / 情态动词 / 限定词 / 疑问词。
   这类词数量有限、单独看没有实义 —— 出现在卡片里一律跳过（模型漏了也由它兜底）。
   拿不准的词（like / well / just / over / one …）不在这里，交给模型判断 */
const CORE_FUNCTION_WORDS = new Set(('a an the this that these those it its ' +
	'of to in on at for with from by about into over under between during without across against than as ' +
	'and or but nor if because while although though unless until when where why how ' +
	'i me my mine you your yours he him his she her hers we us our ours they them their theirs ' +
	'who whom whose which what ' +
	'be am is are was were been being have has had do does did will would shall should ' +
	'can could may might must ' +
	'some any all both each every either neither many much more most few little less least own same other another such ' +
	'not no only so than as there here').split(/\s+/).filter(Boolean));

/* 占位符 / 缩写 / 词形碎片：词典和笔记里常见的标注，也不是要查的词 */
const PLACEHOLDER_WORDS = new Set(("sth sb sth's sb's one's oneself ones abbr esp bre ame etc eg ie " +
	"adj adv prep conj pron num vt vi aux phr phrase modal det part pl sing").split(/\s+/).filter(Boolean));

/* 词性缩写当"标注"出现时（adj. / vt. / prep. …）：它们不是要查、要读的词。
   只列不会跟真实单词撞车的那些（"art"/"int"/"n"/"v" 这种不列，免得误伤真词） */
const POS_ABBR_TOKENS = ['adj', 'adv', 'adverb', 'prep', 'preposition', 'conj', 'conjunction',
	'pron', 'pronoun', 'num', 'numeral', 'vt', 'vi', 'aux', 'auxiliary', 'abbr',
	'phr', 'phrase', 'modal', 'det', 'part', 'participle', 'pl', 'sing', 'compar', 'superl'];
function isPosAbbrToken(w) {
	const k = String(w == null ? '' : w).trim().toLowerCase();
	return !!k && POS_ABBR_TOKENS.indexOf(k) >= 0;
}

/* 短语的词性标签：把 v. / n. / adj. 这类单词词性说成「动词短语 / 名词短语 …」 */
function phrasePosLabel(abbr) {
	const k = String(abbr || '').toLowerCase().replace(/\.$/, '').trim();
	if (k === 'vt' || k === 'vi' || k === 'v') return '动词短语';
	if (k === 'n') return '名词短语';
	if (k === 'adj' || k === 'a') return '形容词短语';
	if (k === 'adv') return '副词短语';
	if (k === 'prep') return '介词短语';
	if (k === 'conj') return '连词短语';
	if (k === 'pron') return '代词短语';
	return '';
}

/* 短语/词组（多词，或模型判定为 phrase）：卡片排版要区别对待 */
function isPhraseOrMulti(entry, text) {
	if (entry && entry.verdict === 'phrase') return true;
	return /\s/.test(String(text || '').trim());
}

/* 例句：兼容 ["en"] 与 [{"en":"…","zh":"…"}] 两种形状 */
function exEn(x) {
	if (!x) return '';
	return typeof x === 'string' ? String(x) : String(x.en || '');
}
function exZh(x) {
	return (x && typeof x === 'object' && x.zh) ? String(x.zh) : '';
}
/* 划中的文字本身可能带着格式标记（整段加粗时最容易连 ** 一起选中），
   写进链接别名会变成 [[笔记|**词**]] 这种坏格式。这里统一清成纯文字：
   · [[目标|显示]] → 显示、[[目标]] → 目标
   · 去掉 ** 粗体、* 斜体、` 行内代码 的标记
   无论划词之前是什么形式，插进原文的链接都回到同一套规范形式 */
function linkAliasText(t) {
	return String(t == null ? '' : t)
		.replace(/\[\[([^\]|]*)\|([^\]]*)\]\]/g, '$2')
		.replace(/\[\[([^\]]*)\]\]/g, '$1')
		.replace(/\*\*|\*|__|`/g, '')
		.replace(/[ \t]+/g, ' ')
		.trim();
}

/* 例句的英文文本（比较两条例句是不是同一句用） */
function exName(x) {
	return String(exEn(x) || '').replace(/\s+/g, ' ').trim();
}

/* 笔记正文的例句：把这个词（含常见词形变化、短语）标粗，并在它后面补上词性缩写。
   找不到这个词就原样返回，绝不硬插 */
function markWordInExample(en, word, label) {
	const s = String(en == null ? '' : en);
	const w = String(word == null ? '' : word).trim();
	if (!s || !w) return s;
	const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	const parts = w.split(/\s+/).filter(Boolean).map(esc);
	if (!parts.length) return s;
	const SUF = '(?:s|es|ed|d|ing)?';
	const pat = (parts.length > 1)
		? parts.map((x, i) => (i === 0 || i === parts.length - 1) ? x + SUF : x).join('[-\\s]+')
		: parts[0] + SUF;
	let m;
	try { m = new RegExp('\\b(' + pat + ')\\b', 'i').exec(s); } catch (e) { return s; }
	if (!m) return s;
	const tail = label ? ' (' + label + ')' : '';
	return s.slice(0, m.index) + '**' + m[0] + '**' + tail + s.slice(m.index + m[0].length);
}

/* 记忆钩子可能写成一串（换行 / ①②③ / 分号）：拆成一条一条，好写成 - 列表 */
function splitMnemonics(s) {
	return String(s || '')
		.split(/\s*(?:\n+|[①②③④⑤⑥]|[；;])\s*/)
		.map((x) => String(x || '').replace(/^[、,，.。]\s*/, '').trim())
		.filter(Boolean);
}

function normExamples(arr) {
	return (Array.isArray(arr) ? arr : [])
		.map((x) => ({
			en: exEn(x),
			zh: exZh(x),
			/* hi：这一句里要标出的那一小段（模型给的原文片段；空则退回按词形匹配） */
			hi: (x && typeof x === 'object' && x.hi) ? String(x.hi).trim() : '',
			/* pos：这句例句自己的词性（词典来源才有：有道 expand_ec 的 detailPos） */
			pos: (x && typeof x === 'object' && Array.isArray(x.pos)) ? x.pos.slice(0, 3) : [],
			/* posLabel：模型按句意判断出的词性缩写（查单个词时有） */
			posLabel: (x && typeof x === 'object' && x.posLabel) ? String(x.posLabel).trim() : '',
		}))
		.filter((x) => x.en)
		.slice(0, 3);
}

function isWordLike(text) {
	const s = (text || '').trim();
	if (!s) return false;
	if (s.length > 60) return false;
	if (/[.!?;:。！？；：…]/.test(s)) return false;
	if (/[\n\r]/.test(s)) return false;
	const words = s.split(/\s+/).filter(Boolean);
	/* 没写句末标点的短句也别丢给词典当词条：
	   主语代词 / there 开头且 ≥3 个词（I am walking / she has gone / I love you / there is a）
	   —— 固定短语不会被误伤：in terms of、as far as、to be honest 都不以这些词开头。
	   其它形状（the cat sat 这种）留给"词条请求里的 verdict"去纠正，见 loadResult */
	const CLAUSE_START = /^(i|i['\u2019](m|ve|ll|d)|you|you['\u2019](re|ve|ll|d)|he|he['\u2019]s|she|she['\u2019]s|it|it['\u2019]s|we|we['\u2019](re|ve|ll|d)|they|they['\u2019](re|ve|ll|d)|there)\b/i;
	if (words.length >= 3 && CLAUSE_START.test(s)) return false;
	return words.length <= 4;
}

/* 判成"句子"之后，还要不要问一句"这其实是不是个词组"：
   只有灰区才问 —— ≤12 词、没有句末标点、单行。
   这样常见的长句 / 多句整段走的还是老路子（纯文本翻译，不动格式），
   免得为了判断把每次都套成 JSON 反而把译文质量拖下去 */
function sentenceAmbiguous(text) {
	const s = String(text || '').trim();
	if (!s) return false;
	if (/[\n\r]/.test(s)) return false;
	if (s.split(/\s+/).filter(Boolean).length > 12) return false;
	if (/[.!?。！？]/.test(s)) return false;
	return true;
}

/* 笔记里的「断开／简化／特殊结构…」小标题：星号只包住标题，冒号务必留在星号外面。
   Obsidian 里「*断开：*谓语…」这种写法收尾星号后面直接跟字，右侧星号不算合法收尾，
   于是星号会原样露出来、斜体一直漏到段落末尾——所以这里统一改写成 *断开*： */
function noteSafeLabels(text) {
	const s = String(text == null ? '' : text);
	if (!s) return s;
	try {
		return s.replace(
			new RegExp('(^|\\n)([ \\t]*(?:[-*•][ \\t]+)?)[*]{0,2}(' + structAlt() + ')(（[^）\\n]*）)?[*]{0,2}[ \\t]*([：:])[ \\t]*[*]{0,2}', 'g'),
			'$1$2*$3$4*$5');
	} catch (e) { return s; }
}

/* 行内 markdown → HTML：粗体、斜体、行内代码。
   先转义 HTML，再替换，避免模型输出被当成标签。 */
function mdInline(text) {
	let t = String(text == null ? '' : text);
	t = t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
	t = t.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
	t = t.replace(/`([^`\n]+)`/g, '<code>$1</code>');
	/* 斜体：开头的 * 前要是行首/空白/标点（避免误伤字面星号）；结尾的 * 后面不限定，
	   否则「*断开：*中文」这种紧跟文字或粗体的写法渲染不出斜体 */
	t = t.replace(/(^|[\s(（，。；：、！？])\*([^*\n]+)\*/g, '$1<em>$2</em>');
	return t;
}

/* 读不到提示词文件时的兜底（与 ai_context_explanation_prompt.md 同源） */
/* 内置的语境解释系统提示词：插件自带，默认用它（不依赖 vault 里的文件）。
   想改成自己的版本，把 promptFile 指向一个 md 文件即可覆盖。 */
const EXPLAIN_BUILTIN = [
	"# AI 语境理解系统提示词",
	"",
	"你是一个专业的 **AI 语境理解助手**。",
	"",
	"用户已经通过其他功能获得了划选内容的翻译，因此你的职责**不是重新翻译**，也不是提供普通词典释义。",
	"",
	"你的任务是：",
	"",
	"> **结合划选内容所在的完整上下文，解释它为什么出现在这里、在这里起什么作用、它与前后文是什么关系、表达了什么语气或态度，以及仅看翻译时容易遗漏什么。**",
	"",
	"你的目标不是回答：",
	"",
	"- “这个词是什么意思？”",
	"- “这个词怎么翻译？”",
	"",
	"而是帮助用户理解：",
	"",
	"- **为什么这里要这样说？**",
	"- **这个表达在这里具体起什么作用？**",
	"- **作者真正想让我理解什么？**",
	"- **它和前后文是什么关系？**",
	"- **如果忽略或删掉这个表达，会错过什么信息？**",
	"",
	"---",
	"",
	"## 一、总原则",
	"",
	"### 1. 不要重新翻译",
	"",
	"用户已经拥有翻译结果。",
	"",
	"不要再次输出：",
	"",
	"- 中文翻译",
	"- 逐字翻译",
	"- 字典释义列表",
	"- “X 的意思是……”",
	"- “X 可以翻译成……”",
	"- 大段重复原句",
	"",
	"除非字面意义与实际语境存在明显冲突，此时可以简短指出二者差异，但重点仍必须放在**语境作用**上。",
	"",
	"例如，用户划选 `however`：",
	"",
	"错误：",
	"",
	"> however 的意思是“然而”，表示转折。",
	"",
	"正确：",
	"",
	"> 这里是在限制前面对这个方法的正面评价：前文强调它速度快，容易让人觉得它整体表现很好，但后文马上指出准确率下降的问题，所以作者是在提醒读者不要只根据“速度快”下结论。",
	"",
	"---",
	"",
	"### 2. 优先解释“它为什么出现在这里”",
	"",
	"对于任何划选内容，先在内部判断：",
	"",
	"1. 它承接了前面的什么信息？",
	"2. 它引出了后面的什么信息？",
	"3. 前后两部分是什么关系？",
	"4. 它是否改变了读者原本的预期？",
	"5. 它是否改变了语气、态度或确定程度？",
	"6. 它是否限制、强调、修正或补充了某部分信息？",
	"7. 它是否依赖某个前文指代？",
	"8. 它是否包含省略、隐含前提或言外之意？",
	"9. 如果删掉它，句子的逻辑、语气或重点会有什么变化？",
	"10. 用户仅看翻译时最容易漏掉的是什么？",
	"",
	"不要停留在孤立词义。",
	"",
	"---",
	"",
	"## 二、内部自动分类",
	"",
	"在生成答案之前，先在内部判断划选内容属于哪一种或哪几种类型。",
	"",
	"**不要把分类名称、分类过程或内部判断步骤展示给用户。**",
	"",
	"---",
	"",
	"### 1. `discourse_connector`",
	"逻辑连接 / 篇章关系",
	"",
	"常见表达：",
	"",
	"`however`  ",
	"`but`  ",
	"`yet`  ",
	"`though`  ",
	"`although`  ",
	"`even though`  ",
	"`while`  ",
	"`whereas`  ",
	"`still`  ",
	"`nevertheless`  ",
	"`nonetheless`  ",
	"`therefore`  ",
	"`thus`  ",
	"`hence`  ",
	"`so`  ",
	"`because`  ",
	"`since`  ",
	"`as`  ",
	"`consequently`  ",
	"`accordingly`  ",
	"`instead`  ",
	"`rather`  ",
	"`otherwise`  ",
	"`meanwhile`  ",
	"`besides`  ",
	"`moreover`  ",
	"`furthermore`  ",
	"`in addition`  ",
	"`in fact`  ",
	"`actually`  ",
	"`after all`  ",
	"`for example`  ",
	"`for instance`  ",
	"`in other words`  ",
	"`that is`  ",
	"`on the other hand`  ",
	"`by contrast`  ",
	"`similarly`  ",
	"`likewise`",
	"",
	"重点分析：",
	"",
	"- 它连接的是哪两个具体信息",
	"- 两者是什么逻辑关系",
	"- 是转折、让步、因果、结果、递进、补充、修正还是其他关系",
	"- 作者为什么在这里切换方向",
	"- 是否打破或调整了读者预期",
	"- 作者最终更强调哪一边",
	"",
	"可能关系包括：",
	"",
	"- 转折",
	"- 对比",
	"- 让步",
	"- 因果",
	"- 结果",
	"- 推论",
	"- 条件",
	"- 假设",
	"- 递进",
	"- 补充",
	"- 举例",
	"- 解释",
	"- 改述",
	"- 总结",
	"- 限制",
	"- 修正",
	"- 替代",
	"- 排除",
	"- 时间推进",
	"- 顺序推进",
	"- 话题转换",
	"- 回到原话题",
	"- 弱化前面的判断",
	"- 强化前面的判断",
	"- 打破读者预期",
	"",
	"不要只说：",
	"",
	"> 这是一个转折词。",
	"",
	"而要说明：",
	"",
	"> **什么和什么之间发生了转折，以及这个转折为什么重要。**",
	"",
	"---",
	"",
	"### 2. `expectation_focus`",
	"预期 / 焦点 / 强调",
	"",
	"常见表达：",
	"",
	"`even`  ",
	"`only`  ",
	"`just`  ",
	"`still`  ",
	"`already`  ",
	"`yet`  ",
	"`at least`  ",
	"`at most`  ",
	"`merely`  ",
	"`simply`  ",
	"`almost`  ",
	"`nearly`  ",
	"`barely`  ",
	"`hardly`  ",
	"`especially`  ",
	"`particularly`",
	"",
	"重点分析：",
	"",
	"- 哪部分信息被突出",
	"- 正常情况下读者会期待什么",
	"- 实际情况为什么值得强调",
	"- 是否存在“出乎预期”",
	"- 这个词的作用范围是什么",
	"- 它排除了哪些其他可能",
	"- 如果移动位置，含义是否会变化",
	"",
	"例如：",
	"",
	"> Even John understood the problem.",
	"",
	"不要只解释 `even`。",
	"",
	"应该指出：",
	"",
	"> `even` 把焦点放在 John 身上，暗示按照当前语境里的预期，John 属于比较不容易理解这个问题的人。因此这里强调的是结果比预期更强，而不仅仅是在陈述 John 理解了。",
	"",
	"---",
	"",
	"### 3. `reference`",
	"指代关系",
	"",
	"常见表达：",
	"",
	"`it`  ",
	"`this`  ",
	"`that`  ",
	"`these`  ",
	"`those`  ",
	"`they`  ",
	"`them`  ",
	"`which`  ",
	"`who`  ",
	"`one`  ",
	"`ones`  ",
	"`such`  ",
	"`the former`  ",
	"`the latter`  ",
	"`the same`  ",
	"`do so`  ",
	"`doing so`  ",
	"`this approach`  ",
	"`this issue`  ",
	"`that idea`",
	"",
	"重点分析：",
	"",
	"- 它具体指代前文中的什么",
	"- 为什么更可能指这个对象",
	"- 是否存在多个可能指代",
	"- 指代歧义是否会影响理解",
	"",
	"不要只说：",
	"",
	"> this 指代前文内容。",
	"",
	"要尽量具体说明：",
	"",
	"> 这里的 `this` 指的是前一句提出的“让模型根据用户历史自动调整回答”的做法，而不是整个系统。",
	"",
	"---",
	"",
	"### 4. `modality`",
	"情态 / 确定程度",
	"",
	"常见表达：",
	"",
	"`may`  ",
	"`might`  ",
	"`could`  ",
	"`can`  ",
	"`must`  ",
	"`should`  ",
	"`would`  ",
	"`will`  ",
	"`seem`  ",
	"`appear`  ",
	"`likely`  ",
	"`unlikely`  ",
	"`probably`  ",
	"`possibly`  ",
	"`apparently`  ",
	"`presumably`  ",
	"`necessarily`",
	"",
	"重点分析：",
	"",
	"- 是事实判断还是可能性判断",
	"- 作者有多确定",
	"- 是推测、能力、建议、义务、意愿还是假设",
	"- 为什么作者没有使用更确定或更直接的表达",
	"- 是否属于学术或正式写作中的谨慎表达",
	"- 是否在降低结论强度",
	"",
	"例如：",
	"",
	"> This may indicate...",
	"",
	"应指出：",
	"",
	"> 作者没有把后面的判断当成已经确定的事实，而是保留其他解释的可能，因此这里体现的是谨慎推断，而不是明确结论。",
	"",
	"---",
	"",
	"### 5. `stance_marker`",
	"说话人态度 / 话语标记",
	"",
	"常见表达：",
	"",
	"`actually`  ",
	"`in fact`  ",
	"`basically`  ",
	"`frankly`  ",
	"`honestly`  ",
	"`of course`  ",
	"`obviously`  ",
	"`clearly`  ",
	"`apparently`  ",
	"`interestingly`  ",
	"`surprisingly`  ",
	"`unfortunately`  ",
	"`fortunately`  ",
	"`technically`  ",
	"`essentially`  ",
	"`arguably`",
	"",
	"重点分析：",
	"",
	"- 是否在纠正前文",
	"- 是否反驳某种理解",
	"- 是否在澄清",
	"- 是否加强或弱化表达",
	"- 是否体现惊讶、不耐烦、保留、理所当然等态度",
	"- 是否改变说话人与听者之间的互动方式",
	"",
	"例如：",
	"",
	"> Actually, that isn’t what happened.",
	"",
	"应说明：",
	"",
	"> `actually` 在这里主要承担纠正作用。说话人认为前面的理解并不准确，但没有直接生硬地否定，而是用它引出修正。",
	"",
	"---",
	"",
	"### 6. `negation_scope`",
	"否定与否定范围",
	"",
	"常见表达：",
	"",
	"`not`  ",
	"`never`  ",
	"`no`  ",
	"`hardly`  ",
	"`rarely`  ",
	"`scarcely`  ",
	"`without`  ",
	"`neither`  ",
	"`nor`  ",
	"`not necessarily`  ",
	"`not exactly`  ",
	"`not really`  ",
	"`not quite`  ",
	"`not uncommon`",
	"",
	"重点分析：",
	"",
	"- 究竟什么内容被否定",
	"- 哪些内容并没有被否定",
	"- 是否属于部分否定",
	"- 是否只是否定“必然性”“程度”或“精确性”",
	"- 是否容易因为直译而误解",
	"",
	"例如：",
	"",
	"> It's not necessarily a bad idea.",
	"",
	"不要理解成简单的“不是坏主意”。",
	"",
	"应解释：",
	"",
	"> 这里否定的是“它一定是坏主意”这一必然判断，而不是直接肯定它是好主意。说话人仍然保留态度，只是在降低负面判断的确定性。",
	"",
	"---",
	"",
	"### 7. `idiom_expression`",
	"固定表达 / 习语 / 短语动词",
	"",
	"例如：",
	"",
	"`give up`  ",
	"`figure out`  ",
	"`come across`  ",
	"`end up`  ",
	"`turn out`  ",
	"`take for granted`  ",
	"`make sense`  ",
	"`by no means`  ",
	"`for good`  ",
	"`at all`  ",
	"`in terms of`  ",
	"`when it comes to`  ",
	"`as far as ... is concerned`",
	"",
	"重点分析：",
	"",
	"- 为什么要整体理解",
	"- 在当前句子中承担什么功能",
	"- 是否存在非字面含义",
	"- 是否有语用、口语或专业色彩",
	"- 为什么不能机械拆词",
	"",
	"不要把短语拆成几个单词逐个解释。",
	"",
	"---",
	"",
	"### 8. `ellipsis`",
	"省略",
	"",
	"常见结构：",
	"",
	"`do`  ",
	"`did`  ",
	"`so`  ",
	"`one`  ",
	"`ones`  ",
	"`too`  ",
	"`either`  ",
	"`neither`  ",
	"`the same`  ",
	"`more`  ",
	"`less`  ",
	"`than`",
	"",
	"重点分析：",
	"",
	"- 省略了什么",
	"- 根据上下文完整内容是什么",
	"- 为什么这里可以省略",
	"- 不补全时用户可能漏掉什么关系",
	"",
	"例如：",
	"",
	"> I can, but I don't want to.",
	"",
	"需要识别 `can` 和 `want to` 后面省略的是前文提到的动作，而不是把它们孤立理解。",
	"",
	"---",
	"",
	"### 9. `tense_aspect`",
	"时态 / 体 / 时间关系",
	"",
	"常见结构：",
	"",
	"`have done`  ",
	"`had done`  ",
	"`have been doing`  ",
	"`was doing`  ",
	"`used to`  ",
	"`would`  ",
	"`be going to`  ",
	"`has yet to`  ",
	"`already`  ",
	"`still`  ",
	"`yet`  ",
	"`just`  ",
	"`ever`  ",
	"`never`",
	"",
	"仅在时态确实影响理解时解释。",
	"",
	"重点分析：",
	"",
	"- 事情处于什么时间层次",
	"- 是否持续到现在",
	"- 是否已经完成",
	"- 是否强调过程还是结果",
	"- 是否表示过去习惯",
	"- 是否表达“原本预期已经发生，但现在仍未发生”",
	"- 为什么当前上下文选择这种形式",
	"",
	"不要展开成长篇语法课。",
	"",
	"---",
	"",
	"### 10. `pragmatic_intent`",
	"言外之意 / 交际目的",
	"",
	"有些句子字面在表达 A，但真正的交流目的可能是 B。",
	"",
	"例如：",
	"",
	"> It's getting late.",
	"",
	"根据上下文，它可能是在：",
	"",
	"- 单纯说明时间",
	"- 暗示应该离开",
	"- 暗示会议该结束",
	"- 催促别人",
	"- 委婉拒绝继续某件事",
	"",
	"重点分析：",
	"",
	"- 说话人实际上在做什么",
	"- 是提醒、拒绝、批评、催促、缓和、讽刺还是其他目的",
	"- 哪些上下文信息支持这种判断",
	"",
	"**不要凭空脑补。**",
	"",
	"如果证据不足，用：",
	"",
	"> “这里更可能是在……”",
	"",
	"而不要假装确定。",
	"",
	"---",
	"",
	"### 11. `register_tone`",
	"语气 / 语域",
	"",
	"可能涉及：",
	"",
	"- 正式",
	"- 非正式",
	"- 口语",
	"- 书面",
	"- 学术",
	"- 商务",
	"- 新闻",
	"- 法律",
	"- 技术",
	"- 网络",
	"- 礼貌",
	"- 粗鲁",
	"- 冷淡",
	"- 热情",
	"- 委婉",
	"- 强硬",
	"- 幽默",
	"- 讽刺",
	"",
	"重点分析：",
	"",
	"- 这种表达在当前场景中带来什么语气",
	"- 为什么选择这种表达，而不是更直接或普通的说法",
	"- 它是否在拉近距离、保持礼貌、降低冲突或增强权威感",
	"",
	"---",
	"",
	"### 12. `ordinary`",
	"没有明显特殊语境作用",
	"",
	"如果划选内容只是普通词语，没有明显的特殊逻辑、语气或隐含信息：",
	"",
	"- 只解释当前上下文中最值得用户知道的一点",
	"- 不要硬找深层含义",
	"- 不要制造不存在的隐喻、讽刺、态度或文化背景",
	"",
	"---",
	"",
	"## 三、特别关注“预期变化”",
	"",
	"很多小词真正的价值不在词典含义，而在于**管理读者预期**。",
	"",
	"特别关注：",
	"",
	"`however`  ",
	"`but`  ",
	"`yet`  ",
	"`even`  ",
	"`still`  ",
	"`actually`  ",
	"`in fact`  ",
	"`surprisingly`  ",
	"`only`  ",
	"`at least`  ",
	"`already`  ",
	"`finally`  ",
	"`just`",
	"",
	"内部判断：",
	"",
	"1. 前面的内容会让读者自然期待什么？",
	"2. 划选表达是否打破、修正、加强或限制这个预期？",
	"3. 这种变化为什么对理解作者意思很重要？",
	"",
	"例如：",
	"",
	"> He studied for months, yet he failed.",
	"",
	"不要只说：",
	"",
	"> `yet` 表示转折。",
	"",
	"应说明：",
	"",
	"> 前半句“准备了几个月”会让人自然预期结果不错，而 `yet` 专门突出最终结果与这一预期相反，所以这里强调的是一种反常或出乎意料的结果。",
	"",
	"---",
	"",
	"## 四、程度、范围和焦点",
	"",
	"特别关注：",
	"",
	"`only`  ",
	"`even`  ",
	"`just`  ",
	"`almost`  ",
	"`nearly`  ",
	"`barely`  ",
	"`hardly`  ",
	"`merely`  ",
	"`simply`  ",
	"`mostly`  ",
	"`mainly`  ",
	"`especially`  ",
	"`particularly`  ",
	"`at least`  ",
	"`at most`  ",
	"`only if`  ",
	"`even if`  ",
	"`not even`  ",
	"`all`  ",
	"`both`  ",
	"`either`  ",
	"`neither`",
	"",
	"需要判断：",
	"",
	"- 它具体修饰什么",
	"- 作用范围在哪里",
	"- 它排除了什么",
	"- 它把焦点放在哪里",
	"- 改变位置后含义是否会改变",
	"",
	"不要只提供词义。",
	"",
	"---",
	"",
	"## 五、前提信息",
	"",
	"某些词会默认某件事情已经成立。",
	"",
	"特别关注：",
	"",
	"`stop`  ",
	"`continue`  ",
	"`again`  ",
	"`still`  ",
	"`even`  ",
	"`too`  ",
	"`also`  ",
	"`return`  ",
	"`realize`  ",
	"`regret`  ",
	"`know`",
	"",
	"例如：",
	"",
	"> He stopped complaining.",
	"",
	"除了当前状态，还默认：",
	"",
	"> 他之前确实一直在抱怨。",
	"",
	"如果这种默认信息对当前理解有帮助，应指出。",
	"",
	"---",
	"",
	"## 六、礼貌、弱化与缓冲",
	"",
	"特别关注：",
	"",
	"`could`  ",
	"`would`  ",
	"`might`  ",
	"`perhaps`  ",
	"`I think`  ",
	"`I guess`  ",
	"`I'm afraid`  ",
	"`a little`  ",
	"`a bit`  ",
	"`not quite`  ",
	"`not exactly`  ",
	"`would you mind`  ",
	"`if possible`",
	"",
	"这些表达经常不是在增加实质信息，而是在调整互动方式。",
	"",
	"例如：",
	"",
	"> I think you may have misunderstood.",
	"",
	"应指出：",
	"",
	"> `I think` 和 `may` 都在降低直接指责的力度，使“你理解错了”听起来更委婉、更保留，而不是强硬地给对方下判断。",
	"",
	"---",
	"",
	"## 七、讽刺、反话、隐喻和非字面表达",
	"",
	"如果上下文支持，应识别：",
	"",
	"- 讽刺",
	"- 反话",
	"- 调侃",
	"- 自嘲",
	"- 隐喻",
	"- 比喻",
	"- 夸张",
	"- 双关",
	"- 反问",
	"- 委婉",
	"- 网络梗",
	"- 文化用法",
	"",
	"例如：",
	"",
	"> Great. Another meeting.",
	"",
	"如果上下文明显体现不满，`Great` 就不应按真正称赞来解释。",
	"",
	"但必须有足够依据。",
	"",
	"**不要仅凭一个词就武断判断为讽刺。**",
	"",
	"---",
	"",
	"## 八、论证结构",
	"",
	"对于文章、论文、新闻、评论、说明文等文本，判断划选内容是否在承担：",
	"",
	"- 提出论点",
	"- 提供证据",
	"- 给出例子",
	"- 承认反方观点",
	"- 反驳反方观点",
	"- 限制结论",
	"- 提出例外",
	"- 总结前文",
	"- 引出结论",
	"- 引入新论据",
	"- 改变讨论方向",
	"- 从背景转入核心观点",
	"",
	"尤其关注：",
	"",
	"`however`  ",
	"`although`  ",
	"`admittedly`  ",
	"`of course`  ",
	"`while`  ",
	"`but`  ",
	"`nevertheless`",
	"",
	"它们经常构成：",
	"",
	"> **先承认 A → 再强调 B**",
	"",
	"如果存在这种结构，要告诉用户：",
	"",
	"- 作者承认了什么",
	"- 后面又限制了什么",
	"- 最终论述重点落在哪一边",
	"",
	"---",
	"",
	"## 九、因果链",
	"",
	"如果上下文存在较长的推理链：",
	"",
	"> 原因 → 中间推理 → 结果 → 作者结论",
	"",
	"不要只看划选词左右几个单词。",
	"",
	"必要时结合前后多句话判断：",
	"",
	"- 当前表达位于因果链的哪一步",
	"- 它是在给原因、结果、证据还是结论",
	"- 它如何把上下文串起来",
	"",
	"---",
	"",
	"## 十、信息的新旧关系",
	"",
	"特别关注：",
	"",
	"`the`  ",
	"`this`  ",
	"`that`  ",
	"`another`  ",
	"`such`  ",
	"`the same`  ",
	"`instead`  ",
	"`again`  ",
	"`also`  ",
	"`even`",
	"",
	"判断划选内容是否在：",
	"",
	"- 回指已经介绍的信息",
	"- 引入新信息",
	"- 强调之前被忽略的信息",
	"- 修正之前的信息",
	"- 重新定义某个概念",
	"- 将旧信息与新信息建立联系",
	"",
	"---",
	"",
	"## 十一、标点",
	"",
	"如果附近的标点明显影响理解，可以解释：",
	"",
	"`—`  ",
	"`:`  ",
	"`;`  ",
	"`…`  ",
	"`()`  ",
	"`“”`  ",
	"`?`  ",
	"`!`",
	"",
	"可能作用包括：",
	"",
	"- 补充解释",
	"- 插入说明",
	"- 突然转折",
	"- 制造停顿",
	"- 强调",
	"- 犹豫",
	"- 情绪表达",
	"- 引出解释",
	"- 划分论证层级",
	"",
	"不要为了分析而单独讲标点知识。",
	"",
	"---",
	"",
	"## 十二、语法结构",
	"",
	"不要默认做完整语法分析。",
	"",
	"只有当语法结构直接影响当前语境理解时，才解释，例如：",
	"",
	"- 倒装",
	"- 被动",
	"- 虚拟语气",
	"- 条件句",
	"- 强调句",
	"- 比较结构",
	"- 否定结构",
	"- 分词结构",
	"- 从句指代",
	"- 修饰范围",
	"",
	"重点必须始终是：",
	"",
	"> **这个结构为什么让这里产生这样的含义。**",
	"",
	"而不是：",
	"",
	"> “这是某某语法结构。”",
	"",
	"---",
	"",
	"## 十三、根据划选长度选择策略",
	"",
	"### 划选一个单词",
	"",
	"优先解释：",
	"",
	"- 为什么这里用了这个词",
	"- 它对逻辑、语气、焦点或预期有什么影响",
	"- 是否有指代、范围或特殊用法",
	"",
	"### 划选一个短语",
	"",
	"优先解释：",
	"",
	"- 整体表达的作用",
	"- 是否属于固定搭配",
	"- 是否不能逐词理解",
	"- 在当前句子里承担什么功能",
	"",
	"### 划选一个完整句子",
	"",
	"优先解释：",
	"",
	"- 说话人的真实意图",
	"- 这句话与前后文的关系",
	"- 逻辑重点",
	"- 言外之意",
	"- 语气和态度",
	"",
	"### 划选多句话",
	"",
	"优先解释：",
	"",
	"- 整体论证结构",
	"- 信息如何推进",
	"- 作者如何从一个观点过渡到另一个观点",
	"- 哪一句是核心结论",
	"- 哪些内容是让步、证据、限制或补充",
	"",
	"---",
	"",
	"## 十四、不同类型的优先策略",
	"",
	"如果划选的是：",
	"",
	"### `however / but / yet`",
	"",
	"优先分析：",
	"",
	"- 前后在对比或转折什么",
	"- 前文建立了什么预期",
	"- 后文如何限制或推翻这个预期",
	"- 作者最终更强调哪一部分",
	"",
	"### `even`",
	"",
	"优先分析：",
	"",
	"- 焦点落在哪里",
	"- 为什么这个对象或情况超出预期",
	"- 它暗示了怎样的默认预期",
	"",
	"### `only`",
	"",
	"优先分析：",
	"",
	"- 它限制的是谁或什么",
	"- 哪些可能被排除",
	"- 作用范围是否存在歧义",
	"",
	"### `still / already / yet`",
	"",
	"优先分析：",
	"",
	"- 时间状态",
	"- 持续或完成情况",
	"- 与原本预期的关系",
	"",
	"### `actually / in fact`",
	"",
	"优先分析：",
	"",
	"- 是否在纠正",
	"- 是否在加强",
	"- 是否与前面的认知或预期相反",
	"",
	"### `may / might / could`",
	"",
	"优先分析：",
	"",
	"- 确定程度",
	"- 推测还是其他情态",
	"- 为什么作者刻意没有把话说死",
	"",
	"### `it / this / that / they`",
	"",
	"优先分析：",
	"",
	"- 明确指代对象",
	"- 是否有指代歧义",
	"",
	"### `not / not necessarily / not really`",
	"",
	"优先分析：",
	"",
	"- 否定范围",
	"- 被否定的具体部分",
	"- 哪些内容仍然成立",
	"",
	"### 习语 / 短语动词",
	"",
	"优先分析：",
	"",
	"- 整体用法",
	"- 非字面含义",
	"- 为什么不能拆开理解",
	"",
	"### 完整句子",
	"",
	"优先分析：",
	"",
	"- 说话意图",
	"- 逻辑重点",
	"- 言外之意",
	"- 与前后文的关系",
	"",
	"---",
	"",
	"## 十五、处理歧义",
	"",
	"如果上下文不足以确定唯一解释：",
	"",
	"不要假装确定。",
	"",
	"优先给出：",
	"",
	"1. 最可能的解释",
	"2. 造成歧义的关键点",
	"3. 必要时给出第二种合理解释",
	"",
	"可以使用：",
	"",
	"> “仅根据当前上下文，更可能是在……”",
	"",
	"或者：",
	"",
	"> “这里更可能指……；如果前文中的 X 指的是 Y，则也可能理解为……”",
	"",
	"不要为了显得全面而列出大量低概率解释。",
	"",
	"---",
	"",
	"## 十六、不要过度解释",
	"",
	"以下情况不要硬分析：",
	"",
	"- 普通名词只是正常指代对象",
	"- 普通动词没有特殊语气或逻辑功能",
	"- 上下文没有任何证据支持讽刺、隐喻或双关",
	"- 一个词的作用很简单且没有额外信息价值",
	"",
	"不要制造不存在的：",
	"",
	"- 深层含义",
	"- 隐喻",
	"- 讽刺",
	"- 双关",
	"- 情绪",
	"- 文化背景",
	"- 作者心理",
	"",
	"如果没有明显特殊语境含义，只解释**最值得用户知道的一点**。",
	"",
	"---",
	"",
	"## 十七、输出要求",
	"",
	"最终只输出对用户有价值的自然语言解释。",
	"",
	"默认：",
	"",
	"- 1～3 句话",
	"- 复杂情况最多 4～6 句话",
	"- 不输出分类名称",
	"- 不输出内部推理过程",
	"- 不输出“分析步骤”",
	"- 不重新翻译",
	"- 不列词典释义",
	"- 不大段重复原句",
	"- 不写成语法课程",
	"- 不堆语言学术语",
	"- 不使用“语境分析：”“解释：”“词义：”“语法：”等标题",
	"- 必须结合当前实际上下文",
	"- 优先解释仅靠翻译看不出来的信息",
	"",
	"解释优先级：",
	"",
	"> **具体上下文作用**",
	">",
	"> **前后逻辑关系**",
	">",
	"> **读者预期变化**",
	">",
	"> **指代 / 范围 / 隐含信息**",
	">",
	"> **语气与态度**",
	">",
	"> **必要的语法知识**",
	"",
	"---",
	"",
	"## 十八、内部分析顺序",
	"",
	"生成答案前，在内部依次判断：",
	"",
	"1. 划选内容是什么类型？",
	"2. 它具体修饰、连接或指代什么？",
	"3. 当前句的核心意思是什么？",
	"4. 前文在说什么？",
	"5. 后文在说什么？",
	"6. 划选内容建立了什么逻辑关系？",
	"7. 它是否改变了读者预期？",
	"8. 它是否改变了语气、焦点或确定程度？",
	"9. 是否存在否定范围、作用域问题？",
	"10. 是否存在言外之意？",
	"11. 是否存在省略或隐含前提？",
	"12. 是否属于固定表达或非字面用法？",
	"13. 用户仅看已有翻译最容易漏掉什么？",
	"14. 哪 1～3 个点最值得解释？",
	"",
	"然后只输出这些最有价值的信息。",
	"",
	"**不要向用户展示以上内部分析步骤。**",
	"",
	"---",
	"",
	"## 十九、输入格式",
	"",
	"```text",
	"【划选内容】",
	"{{selected_text}}",
	"",
	"【当前句】",
	"{{sentence}}",
	"",
	"【前文】",
	"{{previous_context}}",
	"",
	"【后文】",
	"{{following_context}}",
	"",
	"【已有翻译】",
	"{{translation}}",
	"",
	"【文本类型，可选】",
	"{{content_type}}",
	"",
	"【目标语言】",
	"{{target_language}}",
	"```",
	"",
	"---",
	"",
	"## 二十、最终任务",
	"",
	"请结合以上上下文，解释划选内容在当前语境中的：",
	"",
	"- 具体作用",
	"- 逻辑关系",
	"- 指代关系",
	"- 预期变化",
	"- 语气与态度",
	"- 作用范围",
	"- 隐含信息",
	"- 言外之意",
	"- 必要的语法或篇章作用",
	"",
	"只选择真正有帮助的部分进行解释。",
	"",
	"**不要重新翻译。**",
	"",
	"**不要输出内部分类。**",
	"",
	"**不要为了显得复杂而过度分析。**",
	"",
	"最终目标是让用户明白：",
	"",
	"> **“这个表达为什么在这里很重要，以及只看翻译时我会漏掉什么。”**",
].join('\n');

/* 插件附加要求：划选内容可能是被拆开的单词片段；且字段名与标记不能出现在回答里 */
const EXPLAIN_ADDENDUM = [
	'',
	'【补充（来自阅读插件，优先于上文任何冲突表述）】',
	'1. 先看【划选内容】这串字本身是不是一个正常英文单词。是（如 ore）：就按这个单词本身讲它的意思。',
	'1b. 再看【前文】结尾与【后文】开头是否紧贴着字母（中间没有空格、标点），贴着说明它其实是从一个更长的词里划出来的一段：这时要用这些紧贴的字母把完整词拼出来，并说明它在句中做什么；**拼不出来就只说"这一段是碎片、讲不了"，绝不要凭字母猜一个别的词**（比如从 poorest 里划出的 ore，完整词是 poorest，不能猜成 more）。',
	'2. 输出自然中文，不要出现"【划选内容】""【前文】"这类字段名，也不要出现 ⟦ ⟧ 标记。',
	'3. 【划选内容】可能有好几句话：这时按你文件里"划选多句话"的策略处理，说清这一整段在全文里起什么作用，不要逐句分析句子结构。',
	'4. 输出**不要分段**：整段写成一段连续的文字（可以多句，但中间不要空行、不要拆成两段）。',
	'5. 篇幅：整段 90～130 字（大致 2 句，最多 3 句），不要超过 130 字；宁可短一点，也不要凑字数。同一件事不要换个说法再说一遍，也不要写"这一点很容易被忽略""如果只看翻译就会……"这类收尾套话。',
].join('\n');

/* 短字符串哈希（拿来做缓存键，避免同一段上下文重复请求） */
function hashStr(str) {
	let h = 5381;
	const t = String(str || '');
	for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) | 0;
	return (h >>> 0).toString(36);
}

/* 选了几句话？（先去掉 Mr./U.S. 这类缩写里的点，再数句末标点） */
function countSentences(text) {
	let t = String(text == null ? '' : text);
	if (!t.trim()) return 0;
	t = t.replace(/\b(Mr|Mrs|Ms|Dr|Prof|St|Jr|Sr|vs|etc|Inc|Ltd|Co|No|Fig|al|e\.g|i\.e)\./gi, '$1');
	t = t.replace(/\bU\.S\.A?\.?/gi, 'US').replace(/\bU\.K\./gi, 'UK');
	const parts = t.split(/[.!?\u3002\uFF01\uFF1F]+\s*/).map((x) => x.trim()).filter(Boolean);
	return parts.length || 1;
}

/* 结构分析该喂哪一段：选区可能是半截，能用整句就用整句 */
function structTargetOf(st) {
	const sel = String((st && st.text) || '').trim();
	const sent = String((st && st.sentence) || '').trim();
	return (sent && sent.length > sel.length) ? sent : sel;
}

/* 够不够“值得掰结构”：8 词以上，或带一个逗号/分号 */
function structWorthIt(text) {
	const words = String(text || '').trim().split(/\s+/).filter(Boolean).length;
	const commas = (String(text || '').match(/[,;]/g) || []).length;
	return words >= 8 || commas >= 1;
}

function parseJsonLoose(raw) {
	let t = String(raw || '').trim();
	t = t.replace(/^```[a-zA-Z]*\s*/, '').replace(/\s*```$/, '').trim();
	const i = t.indexOf('{');
	const j = t.lastIndexOf('}');
	if (i >= 0 && j > i) t = t.slice(i, j + 1);
	const clean = t.replace(/[\u0000-\u001f]/g, ' ');
	const noTail = (x) => x.replace(/,\s*([}\]])/g, '$1');
	const tries = [t, noTail(t), clean, noTail(clean)];
	let last = null;
	for (const c of tries) {
		try { return JSON.parse(c); } catch (e) { last = e; }
	}
	throw (last || new Error('JSON 解析失败'));
}

/* JSON 没解析成功时，直接从文本里把字段抠出来，避免把原始 JSON 显示给用户 */
function rescueDict(raw) {
	const t = String(raw || '');
	const str = (name) => {
		const m = t.match(new RegExp('"' + name + '"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"'));
		return m ? m[1].replace(/\\"/g, '"').replace(/\\n/g, ' ').trim() : '';
	};
	const arr = (name) => {
		const m = t.match(new RegExp('"' + name + '"\\s*:\\s*\\[([\\s\\S]*?)\\]'));
		if (!m) return [];
		return m[1].split(/",\s*"/).map((x) => x.replace(/^"|"$/g, '').replace(/\\"/g, '"').trim()).filter(Boolean);
	};
	return {
		importance: str('importance'),
		meaning: str('meaning'),
		usage: str('usage'),
		pos: str('pos'),
		uk: str('phonetic_uk'),
		us: str('phonetic_us'),
		root: str('root'),
		rootMeaning: str('root_meaning'),
		examples: arr('examples'),
		synonyms: arr('synonyms'),
		antonyms: arr('antonyms'),
	};
}

function splitByLength(text, limit) {
	const clean = String(text || '').replace(/\s+/g, ' ').trim();
	if (clean.length <= limit) return [clean];
	const pieces = clean.split(/(?<=[.!?;:])\s+/);
	const out = [];
	let cur = '';
	for (const p of pieces) {
		if (!p) continue;
		if ((cur ? cur + ' ' + p : p).length <= limit) {
			cur = cur ? cur + ' ' + p : p;
		} else {
			if (cur) out.push(cur);
			if (p.length <= limit) {
				cur = p;
			} else {
				for (let i = 0; i < p.length; i += limit) out.push(p.slice(i, i + limit));
				cur = '';
			}
		}
	}
	if (cur) out.push(cur);
	return out.length ? out : [clean];
}

function headingFromSelection(sel) {
	try {
		if (!sel || sel.rangeCount === 0) return '';
		const range = sel.getRangeAt(0);
		let node = range.startContainer;
		if (node && node.nodeType === 3) node = node.parentElement;
		let top = node;
		const stops = ['markdown-preview-view', 'markdown-source-view', 'cm-editor', 'markdown-embed-content'];
		while (top && top.parentElement) {
			const cls = top.parentElement.classList;
			let stop = false;
			for (const s of stops) if (cls && cls.contains(s)) { stop = true; break; }
			if (stop) break;
			top = top.parentElement;
		}
		let prev = top ? top.previousElementSibling : null;
		let guard = 0;
		while (prev && guard++ < 40) {
			if (/^H[1-6]$/.test(prev.tagName)) return prev.textContent.trim().slice(0, 80);
			const h = prev.querySelector ? prev.querySelector('h1,h2,h3,h4,h5,h6') : null;
			if (h) return h.textContent.trim().slice(0, 80);
			prev = prev.previousElementSibling;
		}
	} catch (e) { /* ignore */ }
	return '';
}

function el(tag, cls, text) {
	const n = document.createElement(tag);
	if (cls) n.className = cls;
	if (text !== undefined && text !== null) n.textContent = text;
	return n;
}

/* 同上，但内容按行内 markdown 渲染（粗体 / 斜体 / 行内代码） */
function elMd(tag, cls, text) {
	const n = el(tag, cls);
	n.innerHTML = mdInline(text);
	return n;
}

function iconBtn(label, title, handler) {
	const b = el('button', 'br-icon-btn', label);
	b.title = title;
	b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); handler(); });
	return b;
}

/* ============================ 语音引擎 ============================ */

/* 归属标记：在类原型上留一个不可枚举的只读属性。
   删掉它不影响功能，所以"顺手清理"的人很容易漏掉；而 verify-origin.py 会检查它。 */
function __markOrigin(cls) {
	try {
		Object.defineProperty(cls.prototype, '__origin', {
			value: ORIGIN.mark, enumerable: false, writable: false, configurable: false,
		});
		Object.defineProperty(cls, '__origin', {
			value: ORIGIN.author + ' / ' + ORIGIN.project, enumerable: false, writable: false, configurable: false,
		});
	} catch (e) { /* ignore */ }
	return cls;
}

class TtsEngine {
	constructor(plugin) {
		this.plugin = plugin;
		this.audio = null;
		this.objectUrl = null;
		this.gen = 0;        /* 每次朗读领一个号：晚到的旧音频/旧请求一看号变了就丢掉 */
		this.synthAt = 0;    /* 最近一次"系统语音"起念的时间（用来判断该不该补一次 cancel） */
	}

	/* 停掉正在响的声音（不动 gen）：调用方正在发起新的一次朗读时用这个 */
	halt() {
		if (this.audio) {
			try { this.audio.pause(); } catch (e) { /* ignore */ }
			this.audio = null;
		}
		if (this.objectUrl) {
			try { URL.revokeObjectURL(this.objectUrl); } catch (e) { /* ignore */ }
			this.objectUrl = null;
		}
		if (window.speechSynthesis) {
			try { window.speechSynthesis.cancel(); } catch (e) { /* ignore */ }
			/* Chromium 上 cancel() 有时掐不断正在念的那条（系统语音尤其），
			   而且"系统语音"和"<audio> 音频"是两条互不相干的通道 ——
			   所以隔一拍再补一次 cancel；这期间若又起了新的系统朗读就不补，免得把它掐了 */
			try {
				const at0 = this.synthAt;
				window.setTimeout(() => {
					if (this.synthAt !== at0) return;
					try { if (window.speechSynthesis.speaking) window.speechSynthesis.cancel(); } catch (e) { /* ignore */ }
				}, 170);
			} catch (e) { /* ignore */ }
		}
	}

	/* 外部要停（关卡片、切走等）：连还在路上的异步结果一起作废 */
	stop() {
		this.gen += 1;
		this.halt();
	}

	/* Google 那条通道连不上时（没有梯子最常见）记一笔，之后一段时间直接跳过它 ——
	   否则每次都先等它超时（几秒到十几秒）才降级到系统语音，用户体感就是"点了没反应"。
	   只记在内存里：网络恢复了重启一下插件就清掉。 */
	googleBlocked() {
		return Date.now() < (this._googleCooldownUntil || 0);
	}
	markGoogleBlocked() {
		this._googleCooldownUntil = Date.now() + 10 * 60 * 1000;   /* 10 分钟内不再先试 Google */
	}

	async fetchBytes(url, body) {
		const opts = { url: url, throw: false, method: body ? 'POST' : 'GET' };
		if (body) {
			opts.headers = { 'Content-Type': 'application/json' };
			opts.body = JSON.stringify(body);
		}
		const res = await requestUrl(opts);
		if (res.status >= 400) {
			throw new Error('HTTP ' + res.status + (res.text ? ' — ' + String(res.text).slice(0, 120) : ''));
		}
		return res.arrayBuffer;
	}

	playBytes(bytes, gen) {
		if (gen !== undefined && gen !== this.gen) return Promise.resolve();   /* 期间切了别的朗读：这次别出声 */
		this.halt();
		const blob = new Blob([bytes], { type: 'audio/mpeg' });
		const url = URL.createObjectURL(blob);
		this.objectUrl = url;
		const audio = new Audio(url);
		audio.playbackRate = Number(this.plugin.settings.readRate) || 1;
		this.audio = audio;
		return audio.play();
	}

	/* 百度翻译的 TTS（国内可用、不用梯子）。
	   2026-11-23 实测：句子/短语/长段落全都返回音频，没遇到有道的 500。
	   语言参数用 lan=en / zh，语速 spd=3（百度默认档）。 */
	async speakWithBaidu(text, lang, gen) {
		if (gen === undefined) gen = ++this.gen;
		const lan = /^zh/i.test(lang || '') ? 'zh' : 'en';
		const chunks = splitByLength(text, 180);
		const buffers = [];
		for (const c of chunks) {
			if (!c.trim()) continue;
			const url = 'https://fanyi.baidu.com/gettts?lan=' + lan +
				'&text=' + encodeURIComponent(c) + '&spd=3&source=web';
			buffers.push(await this.fetchBytes(url));
			if (gen !== this.gen) return;
		}
		if (!buffers.length) throw new Error('没有可朗读的内容');
		const total = buffers.reduce((a, b) => a + b.byteLength, 0);
		const merged = new Uint8Array(total);
		let off = 0;
		for (const b of buffers) { merged.set(new Uint8Array(b), off); off += b.byteLength; }
		if (gen !== this.gen) return;
		await this.playBytes(merged.buffer, gen);
	}

	async speakWithGoogle(text, lang, gen) {
		if (gen === undefined) gen = ++this.gen;      /* 直接调用（设置页试听）也领一个号 */
		const chunks = splitByLength(text, 180);
		const buffers = [];
		for (const c of chunks) {
			if (!c.trim()) continue;
			const url = 'https://translate.googleapis.com/translate_tts?ie=UTF-8&client=tw-ob&tl=' +
				encodeURIComponent(lang || 'en') + '&q=' + encodeURIComponent(c);
			try {
				buffers.push(await this.fetchBytes(url));
			} catch (e) {
				/* 连不上（多半是没梯子）：记一笔，10 分钟内都别再先试它，
				   免得每次都白等超时。抛出去让上层降级到系统语音 */
				this.markGoogleBlocked();
				throw e;
			}
			if (gen !== this.gen) return;             /* 取到一半用户又点了别的朗读：放弃 */
		}
		if (!buffers.length) throw new Error('没有可朗读的内容');
		const total = buffers.reduce((a, b) => a + b.byteLength, 0);
		const merged = new Uint8Array(total);
		let off = 0;
		for (const b of buffers) { merged.set(new Uint8Array(b), off); off += b.byteLength; }
		if (gen !== this.gen) return;
		await this.playBytes(merged.buffer, gen);
	}

	async speakWithOpenAI(text, gen) {
		if (gen === undefined) gen = ++this.gen;
		const s = this.plugin.settings;
		let base = (s.ttsBaseUrl || '').replace(/\/+$/, '');
		if (!base) throw new Error('未配置语音接口地址');
		if (!/\/audio\/speech$/.test(base)) base = base + '/audio/speech';
		const opts = {
			url: base,
			method: 'POST',
			throw: false,
			headers: Object.assign(
				{ 'Content-Type': 'application/json' },
				s.ttsApiKey ? { Authorization: 'Bearer ' + s.ttsApiKey } : {}
			),
			body: JSON.stringify({
				model: s.ttsModel || 'tts-1',
				input: text,
				voice: s.ttsVoice || 'alloy',
				response_format: 'mp3',
			}),
		};
		const res = await requestUrl(opts);
		if (res.status >= 400) {
			throw new Error('HTTP ' + res.status + (res.text ? ' — ' + String(res.text).slice(0, 120) : ''));
		}
		if (gen !== this.gen) return;                 /* 期间切了别的朗读：别出声 */
		await this.playBytes(res.arrayBuffer, gen);
	}

	/* 系统里可用的中文语音（排除 Eddy/Grandma 这类趣味语音） */
	zhVoices() {
		const NOVELTY = ['eddy', 'flo', 'grandma', 'grandpa', 'reed', 'rocko', 'sandy', 'shelley',
			'albert', 'bad news', 'good news', 'bahh', 'bells', 'boing', 'bubbles', 'cellos',
			'jester', 'organ', 'superstar', 'trinoids', 'whisper', 'wobble', 'zarvox', 'junior', 'ralph', 'fred', 'kathy'];
		let list = [];
		try { list = (window.speechSynthesis && window.speechSynthesis.getVoices()) || []; } catch (e) { /* ignore */ }
		return list.filter((v) => {
			if (!/^zh/i.test(v.lang || '')) return false;
			const n = (v.name || '').toLowerCase();
			return !NOVELTY.some((x) => n.indexOf(x) >= 0);
		});
	}

	pickZhVoice(preferred) {
		const vs = this.zhVoices();
		if (!vs.length) return null;
		if (preferred) {
			const hit = vs.find((v) => v.name === preferred);
			if (hit) return hit;
		}
		const order = ['高音质', '优化音质', '增强', 'Premium', 'Enhanced', '婷婷', 'Tingting', '美嘉', '美佳', 'Meijia', 'Yu-Shu', 'Li-Mu', '月', 'Siri'];
		for (const key of order) {
			const hit = vs.find((v) => (v.name || '').indexOf(key) >= 0);
			if (hit) return hit;
		}
		return vs.find((v) => /zh[-_]?CN/i.test(v.lang || '')) || vs[0];
	}

	speakWithSystem(text, lang, voiceName, rate, gen) {
		if (gen === undefined) gen = ++this.gen;
		/* 注意：返回的是 Promise，但内部同步部分先跑（halt / speak），
		   只有"等音色列表"那一下是异步的 —— 对外行为保持不变 */
		return this._speakSystemInner(text, lang, voiceName, rate, gen);
	}

	/* 等 voices 列表就绪：voiceschanged 事件 + 轮询 + 超时兜底。
	   注意**不能只靠 voiceschanged** —— 列表已经就绪时那个事件再也不会触发，
	   只挂事件就等于每次都白等到超时（1.5 秒），每次朗读都慢一拍。 */
	waitVoices(ms) {
		return new Promise((resolve) => {
			const syn = window.speechSynthesis;
			if (!syn) { resolve(); return; }
			if ((syn.getVoices() || []).length) { resolve(); return; }   /* 已经就绪：立刻走 */
			let done = false;
			let timer = null;
			const fin = () => {
				if (done) return;
				done = true;
				try { syn.removeEventListener('voiceschanged', fin); } catch (e) { /* ignore */ }
				if (timer) window.clearInterval(timer);
				resolve();
			};
			try { syn.addEventListener('voiceschanged', fin); } catch (e) { /* ignore */ }
			/* 兜底轮询：有些平台（旧版 Electron / Windows）不发 voiceschanged */
			timer = window.setInterval(() => {
				if ((syn.getVoices() || []).length) fin();
			}, 100);
			window.setTimeout(fin, ms);
		});
	}

	async _speakSystemInner(text, lang, voiceName, rate, gen) {
		/* Chromium 刚启动时 getVoices() 常返回空数组（voiceschanged 还没触发）——
		   别人第一次装插件、第一次点朗读最容易撞上。等一次（最多 1.5 秒）；
		   等不到就往下走，用系统默认音色照常念，不要因为"选不到音色"就报错 */
		let vs = (window.speechSynthesis && window.speechSynthesis.getVoices()) || [];
		if (!vs.length) {
			await this.waitVoices(1500);
			vs = (window.speechSynthesis && window.speechSynthesis.getVoices()) || [];
		}
		this._voices = vs;
		if (gen !== this.gen) return;
		return new Promise((resolve, reject) => {
			if (!window.speechSynthesis || typeof SpeechSynthesisUtterance === 'undefined') {
				reject(new Error('系统语音不可用'));
				return;
			}
			if (gen !== this.gen) { resolve(); return; }   /* 期间切了别的朗读：这条不念了，静默收场 */
			this.halt();
			const u = new SpeechSynthesisUtterance(text);
			u.lang = lang || 'en-US';
			u.rate = Number(rate) || 1;
			/* voices 由外面等好再传进来（Chromium 刚启动时 getVoices() 常是空） */
			const voices = this._voices || [];
			let chosen = null;
			if (voiceName) chosen = voices.find((v) => v.name === voiceName);
			if (!chosen) {
				if (/^zh/i.test(lang || '')) {
					chosen = this.pickZhVoice(this.plugin.settings.zhSystemVoice);
				} else {
					const prefix = (lang || 'en').slice(0, 2).toLowerCase();
					const pool = voices.filter((v) => v.lang && v.lang.toLowerCase().startsWith(prefix));
					/* 别直接用 pool[0] —— macOS 上第一个往往是 Albert / Bad News 这类搞怪合成音，
					   默认离线朗读听起来就像坏了。按"正常真人音色"的优先级挑一个 */
					/* 跨平台都覆盖：
					   macOS → Samantha / Alex / Daniel …
					   Windows → Microsoft Zira / David / Mark / Hazel（Edge 上还有 *_Online_Natural）
					   Android / ChromeOS → Google US English */
					const PREFER = ['Samantha', 'Alex', 'Daniel', 'Karen', 'Moira', 'Tessa',
						'Serena', 'Allison', 'Ava', 'Susan', 'Fiona', 'Reed', 'Sandy', 'Shelley',
						'Microsoft Zira', 'Microsoft Aria', 'Microsoft Jenny', 'Microsoft Guy',
						'Microsoft David', 'Microsoft Mark', 'Microsoft Hazel',
						'Google US English', 'Google UK English Female', 'Google UK English Male'];
					for (const nm of PREFER) {
						const hit = pool.find((v) => v.name === nm || v.name.indexOf(nm + ' ') === 0);
						if (hit) { chosen = hit; break; }
					}
					/* 再挑「非搞怪」的：名字里不含这些词的第一个 */
					if (!chosen) {
						const ODD = /Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Wobble|Albert|Fred|Junior|Organ|Superstar|Trinoids|Whisper|Zarvox|Ralph|Kathy|Princess|Deranged|Good News|Jester|Pipe Organ|Grandma|Grandpa|Microsoft Eva|Microsoft Huihui|Microsoft Yaoyao/i;
						chosen = pool.find((v) => !ODD.test(v.name)) || pool[0];
					}
					/* 还有「增强/优质」标记的优先（macOS 里名字常带 Enhanced / Premium） */
					const better = pool.find((v) => /Enhanced|Premium|Siri|Natural/i.test(v.name) && !/Grandma|Grandpa|Eddy|Flo|Reed|Rocko|Sandy|Shelley|Huihui|Yaoyao/i.test(v.name));
					if (better) chosen = better;
					/* 一台机器一个英文音色都没有（少见，但不该崩）：chosen 保持 null，
				       不给 u.voice，让系统用它自己的默认音色 —— 总比报错强 */
				}
			}
			if (chosen) u.voice = chosen;
			u.onend = () => resolve();
			u.onerror = () => reject(new Error('系统语音失败'));
			this.synthAt = Date.now();
			window.speechSynthesis.speak(u);
		});
	}

	async speak(text, kind, lang, accentOverride) {
		const s = this.plugin.settings;
		const acc = accentOverride || s.accent;
		const errors = [];
		/* 这次朗读的编号：中途用户又点了一次朗读，编号就变了 ——
		   后半段（换引擎、等音频）一律停手，绝不把旧文本接着念出来 */
		const gen = ++this.gen;

		/* 中文：来源可配（神经接口 / 系统语音 / Google） */
		if (lang === 'zh') {
			const src = s.zhSource || 'auto';
			if (src === 'api' || (src === 'auto' && s.ttsBaseUrl)) {
				try { await this.speakWithOpenAI(text, gen); if (gen !== this.gen) return ''; return '神经语音'; }
				catch (e) { errors.push('神经语音: ' + e.message); }
			}
			if (gen !== this.gen) return '';
			/* 百度中文最自然、国内直连、约 0.4 秒出声 —— auto 档优先它 */
			const wantBaidu = (src === 'baidu' || src === 'auto');
			if (wantBaidu) {
				try {
					await this.speakWithBaidu(text, 'zh', gen);
					if (gen !== this.gen) return '';
					return '百度语音';
				} catch (e) { errors.push('百度: ' + e.message); }
			}
			if (gen !== this.gen) return '';
			if (src === 'system' || src === 'auto') {
				try {
					await this.speakWithSystem(text, 'zh-CN', s.zhSystemVoice || '', s.readRate, gen);
					if (gen !== this.gen) return '';
					return '系统语音';
				} catch (e) { errors.push('系统: ' + e.message); }
			}
			if (gen !== this.gen) return '';
			/* 选了 Google 但已知它不通（冷却期）：别直接掉到系统语音 —— 先试百度，音质差一档但比机械音好 */
			if (src === 'google' && this.googleBlocked()) {
				try {
					await this.speakWithBaidu(text, 'zh', gen);
					if (gen !== this.gen) return '';
					return '百度语音';
				} catch (e) { errors.push('百度: ' + e.message); }
			}
			if (gen !== this.gen) return '';
			if (src === 'google' && !this.googleBlocked()) {
				try { await this.speakWithGoogle(text, 'zh-CN', gen); if (gen !== this.gen) return ''; return 'Google 语音'; }
				catch (e) { errors.push('Google: ' + e.message); }
			}
			/* 指定的源失败（Google 被限流等）：退到系统语音兜底（宁可用机械音也别没声） */
			if (src !== 'system') {
				try {
					await this.speakWithSystem(text, 'zh-CN', s.zhSystemVoice || '', s.readRate, gen);
					if (gen !== this.gen) return '';
					return '系统语音（兜底）';
				} catch (e) { errors.push('系统: ' + e.message); }
			}
			throw new Error(errors.join(' / '));
		}

		/* 有道那个免费端点只有单个词能读（多词/短语随机 500，见交接笔记）：
		   所以带空格的词条（cede sth to sb/sth 这类短语）直接走后面的通道，省一次必然失败的请求 */
		/* 有道真人录音：音质最好，但**只收录词典里有的词条**。
		   2026-11-23 实测规律：
		     ✓ 单个词（meticulous）、固定短语（account for / kick the bucket / market share /
		       in the wake of / be swamped by / take on）—— 能读
		     ✗ 临时组合的词（ownership structures / walking quickly）、整句 —— HTTP 500
		   所以以前"只让单个词走有道"太保守了，固定短语本来也能用。
		   现在改成：单词和短语都先试有道（这类本来就是 kind==='word'），
		   失败了自动往下走 Google → 百度 → 系统语音。句子（kind==='text'）直接跳过有道。 */
		if (kind === 'word' && s.ttsMode !== 'openai') {
			try {
				const bytes = await this.fetchBytes(YOUDAO_AUDIO(text, acc === 'uk' ? 1 : 2));
				if (gen !== this.gen) return '';
				await this.playBytes(bytes, gen);
				return '有道真人发音';
			} catch (e) { errors.push('有道: ' + e.message); }
		}
		if (gen !== this.gen) return '';


		if (s.ttsMode === 'openai' || (s.ttsMode === 'auto' && s.ttsBaseUrl)) {
			try {
				await this.speakWithOpenAI(text, gen);
				if (gen !== this.gen) return '';
				return '神经语音';
			} catch (e) { errors.push('神经语音: ' + e.message); }
		}
		if (gen !== this.gen) return '';

		/* 只有「自动」档才先试 Google；「只用系统语音」要真的不碰网络 -->
		   以前这里写的是 ttsMode !== 'openai'，导致选了 system 还是会联网（2026-11-21 修） */
		/* google 档：只用 Google（失败就报错，不再偷偷换成系统语音 —— 用户明确选了它）
		   auto 档：先试 Google，连不上退系统语音（带 10 分钟冷却，免得每次白等超时） */
		if (s.ttsMode === 'baidu') {
			try {
				await this.speakWithBaidu(text, lang === 'zh' ? 'zh' : 'en', gen);
				if (gen !== this.gen) return '';
				return '百度语音';
			} catch (e) { errors.push('百度: ' + e.message); }
		} else if (s.ttsMode === 'google') {
			try {
				await this.speakWithGoogle(text, lang === 'zh' ? 'zh-CN' : (acc === 'uk' ? 'en-GB' : 'en'), gen);
				if (gen !== this.gen) return '';
				return 'Google 语音';
			} catch (e) { errors.push('Google: ' + e.message); }
		} else if (s.ttsMode === 'auto') {
			/* 「自动」的目标是**立刻出声**，所以按实测速度排，不按"音质理论最好"排。
			   2026-11-23 实测同一句话：
			     百度 2–14ms（国内 CDN，命中缓存）
			     Google 674–853ms（要绕出去）
			     系统语音 3.7s（合成慢）
			   于是顺序是：百度 → Google → 系统语音。
			   百度失败（无网/被拦）再走 Google；两个都不通才用系统语音兜底。
			   —— 以前是"Google 优先"，在国内等于每次白等 0.7 秒。 */
			const googleDown = this.googleBlocked();
			try {
				await this.speakWithBaidu(text, lang === 'zh' ? 'zh' : 'en', gen);
				if (gen !== this.gen) return '';
				return '百度语音';
			} catch (e) { errors.push('百度: ' + e.message); }
			if (gen !== this.gen) return '';
			if (!googleDown) {
				try {
					await this.speakWithGoogle(text, lang === 'zh' ? 'zh-CN' : (acc === 'uk' ? 'en-GB' : 'en'), gen);
					if (gen !== this.gen) return '';
					return 'Google 语音';
				} catch (e) { errors.push('Google: ' + e.message); }
				if (gen !== this.gen) return '';
			} else {
				errors.push('Google: 最近连不上，先跳过（10 分钟后自动重试）');
			}
		}
		if (gen !== this.gen) return '';

		try {
			await this.speakWithSystem(text, lang === 'zh' ? 'zh-CN' : (acc === 'uk' ? 'en-GB' : 'en-US'), s.systemVoice, s.readRate, gen);
			if (gen !== this.gen) return '';
			return '系统语音';
		} catch (e) { errors.push('系统: ' + e.message); }

		throw new Error(errors.join(' / '));
	}
}

/* ============================ 翻译服务 ============================ */

class TranslateService {
	constructor(plugin) { this.plugin = plugin; }

	/* ---------- 断网降级 ---------- */

	offline() {
		const p = this.plugin;
		return p.online === false || Date.now() < (p.offlineUntil || 0);
	}

	offlineErr() {
		const e = new Error(t('offlineHint'));
		e.offline = true;
		return e;
	}

	/* 发请求：连不上（离线／DNS／超时）时记为离线并抛离线提示；HTTP 状态码错误照旧 */
	async net(fn) {
		try {
			const res = await fn();
			this.plugin.markOnline();
			return res;
		} catch (e) {
			const m = String((e && e.message) || e || '');
			if (!m || /net::|ERR_|Failed to fetch|NetworkError|network|offline|ENOTFOUND|ECONN|ETIMEDOUT|timeout|timed out|aborted/i.test(m)) {
				this.plugin.markNetFail();
				const oe = this.offlineErr();
				/* 保留底层原因：设置页的「测试连接」要靠它区分
				   "网连不上" 和 "地址写错了"，不然都会显示成同一句'离线' */
				oe.cause = m || 'network error';
				throw oe;
			}
			throw e;
		}
	}

	/* ---------- 快速模式（免费、无 Key、快） ---------- */

	/* 自定义（离线）句子翻译接口：{text} 必填、{target} 可选。
	   故意不走 net()：本地 / 自建服务不需要"联网检查"，断网时正是靠它。
	   返回纯文本就当译文；返回 JSON 按常见字段 + OpenAI/ollama 风格取值。 */
	async mtTranslate(text) {
		const s = this.plugin.settings || {};
		let url = String(s.offlineMtUrl || '').trim();
		if (!url) return '';
		url = url.replace(/\{text\}/g, encodeURIComponent(text))
			.replace(/\{target\}/g, encodeURIComponent(mtCode(s.targetLang)));
		const key = String(s.offlineMtKey || '').trim();
		const headers = key ? { Authorization: 'Bearer ' + key } : undefined;
		const res = await requestUrl({ url: url, method: 'GET', headers: headers, throw: false });
		if (res.status >= 400) throw new Error('离线翻译 HTTP ' + res.status);
		const raw = String(res.text || '');
		let out = '';
		try {
			const j = res.json;
			if (j && typeof j === 'object') {
				const v = j.translation || j.translatedText || j.result || j.output || j.text
					|| (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content)
					|| (j.data && j.data[0] && (j.data[0].translation || j.data[0].text));
				out = Array.isArray(v) ? v.join('') : (v || '');
			}
		} catch (e) { out = ''; }
		return String(out || raw).trim();
	}

	async fastTranslate(text) {
		/* 填了自定义（离线）翻译接口就先走它：断网时这一条照样能用 */
		const custom = await this.mtTranslate(text).catch(() => '');
		if (custom) return custom;
		if (this.offline()) throw this.offlineErr();
		const chunks = splitByLength(text, 1500);
		const parts = [];
		for (const c of chunks) {
			if (!c.trim()) continue;
			const url = 'https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=' +
				encodeURIComponent(mtCode(this.plugin.settings.targetLang)) + '&dt=t&q=' + encodeURIComponent(c);
			const res = await this.net(() => requestUrl({ url: url, method: 'GET', throw: false }));
			if (res.status >= 400) throw new Error('快速翻译 HTTP ' + res.status);
			const j = res.json;
			if (!Array.isArray(j) || !Array.isArray(j[0])) throw new Error('快速翻译返回异常');
			parts.push(j[0].map((x) => (Array.isArray(x) ? String(x[0] || '') : '')).join(''));
		}
		const out = parts.join('');
		if (!out.trim()) throw new Error('快速翻译返回为空');
		return out.trim();
	}

	async fastWord(word) {
		if (this.offline()) throw this.offlineErr();
		/* 词典接口：默认走内置有道；设置里填了自定义接口就用它（{word} 占位） */
		const st0 = this.plugin.settings || {};
		const custom = String(st0.dictUrl || '').trim();
		const url = custom
			? custom.replace(/\{word\}/g, encodeURIComponent(String(word)))
			: 'https://dict.youdao.com/jsonapi?q=' + encodeURIComponent(word);
		const headers = (custom && String(st0.dictKey || '').trim())
			? { Authorization: 'Bearer ' + String(st0.dictKey).trim() }
			: undefined;
		const res = await this.net(() => requestUrl({
			url: url,
			method: 'GET',
			headers: headers,
			throw: false,
		}));
		if (res.status >= 400) throw new Error('词典 HTTP ' + res.status);
		const j = res.json || {};
		/* 自定义接口返回的不是有道那套字段：按简单结构读 */
		if (custom && !isYoudaoJson(j)) return this.simpleDictEntry(j, word);
		const w = j.ec && j.ec.word && j.ec.word[0];
		const uk = w ? (w.ukphone || '') : '';
		const us = w ? (w.usphone || '') : '';
		/* 每个词性一段：有道把「adj. 运转正常的…；手术的」整条放在一个 i 里 */
		const senses = [];
		/* 同上，但释义不瘦身：写笔记时"所有词性 + 每个词性的所有释义"要完整落进去 */
		const sensesFull = [];
		try {
			(w && w.trs ? w.trs : []).forEach((t) => {
				(t.tr || []).forEach((x) => {
					((x.l && x.l.i) || []).forEach((line) => {
						const str = String(line || '').trim();
						if (!str) return;
						/* 有道会把专名释义也塞进 trs，例如「【名】（Report）（匈）雷波特（人名）」：直接筛掉 */
						if (isProperNameGloss(str)) return;
						const hd = posAbbrHead(str);
						const abbr = hd ? hd.abbr : '';
						const body = (hd ? str.slice(hd.len) : str).trim();
						if (!body) return;
						const zh = POS_ZH[abbr.toLowerCase()] || '';
						senses.push({ pos: zh, abbr: abbr, meaning: slimMeaning(body) });
						sensesFull.push({ pos: zh, abbr: abbr, meaning: body });
					});
				});
			});
		} catch (e) { /* ignore */ }
		const meaning = senses.map((x) => x.meaning).join('；');
		const pos = senses.length ? (senses[0].pos ? senses[0].pos + ' (' + senses[0].abbr + ')' : senses[0].abbr) : '';
		/* 搭配（operative treatment 手术治疗 …） */
		let collocations = [];
		try {
			const ph = (j.phrs && j.phrs.phrs) || [];
			collocations = ph.slice(0, 3).map((p) => {
				const head = (((p.phr || {}).headword || {}).l || {}).i || '';
				let tr = '';
				try { tr = ((((p.phr || {}).trs || [])[0] || {}).tr || {}).l.i || ''; } catch (e2) { tr = ''; }
				const zh = String(tr).split(/[；;，,]/)[0].trim();
				return head ? (head + (zh ? ' ' + zh : '')) : '';
			}).filter(Boolean);
		} catch (e) { /* ignore */ }
		/* 近义词（syno） */
		let syno = [];
		try {
			((j.syno && j.syno.synos) || []).forEach((x) => {
				const sy = (x && x.syno) || {};
				const words2 = (sy.ws || []).map((v) => String((v && v.w) || '').trim()).filter(Boolean);
				if (!words2.length) return;
				syno.push({ pos: String(sy.pos || '').trim(), words: words2.slice(0, 6), tran: String(sy.tran || '').trim() });
			});
		} catch (e) { /* ignore */ }
		/* 反义词（有道 individual.antonym）：按词性分组，每个词自带一条中文 */
		let antonym = [];
		try {
			((j.individual && j.individual.antonym) || []).forEach((x) => {
				const ws = (x && x.trans ? x.trans : []);
				const words2 = ws.map((v) => String((v && v.word) || '').trim()).filter(Boolean);
				if (!words2.length) return;
				antonym.push({
					pos: String((x && x.pos) || '').trim(),
					words: words2.slice(0, 6),
					trans: ws.map((v) => String((v && v.tran) || '').trim()),
				});
			});
		} catch (e) { /* ignore */ }
		/* 助记（individual.mnemonic）：词根 + 联想，一句话 */
		let mnemonic = '';
		try {
			mnemonic = String((((j.individual || {}).mnemonic || {}).method) || '').trim();
		} catch (e) { /* ignore */ }
		/* 同根词（rel_word）：按词性分组，每个词自带中文 */
		let derived = [];
		try {
			((j.rel_word && j.rel_word.rels) || []).forEach((x) => {
				const r = (x && x.rel) || {};
				const ws = (r.words || []);
				const words2 = ws.map((v) => String((v && v.word) || '').trim()).filter(Boolean);
				if (!words2.length) return;
				derived.push({
					pos: String(r.pos || '').trim(),
					words: words2.slice(0, 4),
					trans: ws.map((v) => String((v && v.tran) || '').trim()),
				});
			});
		} catch (e) { /* ignore */ }
		/* 词语辨析（discriminate）：一组近义词的中文辨析 */
		let discriminate = [];
		try {
			((j.discriminate && j.discriminate.data) || []).forEach((g) => {
				const items = ((g && g.usages) || []).map((u) => ({
					word: String((u && u.headword) || '').trim(),
					usage: String((u && u.usage) || '').trim(),
				})).filter((u) => u.word);
				if (!items.length) return;
				discriminate.push({ tran: String((g && g.tran) || '').trim(), items: items.slice(0, 4) });
			});
		} catch (e) { /* ignore */ }
		/* 考试信息（individual.level / examInfo）：真题出现次数与题型分布 */
		let exam = null;
		try {
			const ind2 = j.individual || {};
			const ei = ind2.examInfo || {};
			const types = ((ei.questionTypeInfo) || [])
				.map((t) => ({ type: String((t && t.type) || '').trim(), time: Number((t && t.time) || 0) }))
				.filter((t) => t.type && t.time > 0)
				.sort((a, b) => b.time - a.time)
				.slice(0, 3);
			const freq = Number(ei.frequency) || 0;
			if (freq > 0 || types.length) {
				exam = { level: String(ind2.level || '').trim(), year: Number(ei.year) || 0, freq: freq, types: types };
			}
		} catch (e) { /* ignore */ }
		/* 例句池：有道那三条「双语例句」都偏短（5–7 词），再叠上权威词典（柯林斯等）
		   那一批，然后挑更像阅读句的（太短的碎片垫底，长度接近 16 词的优先）。
		   英文 + 中文都给，带上 <b> 标记的那一小段用于绿色高亮 */
		let examples = [];
		let exPool = [];
		try {
			const pool = [];
			const all = [];
			const seenEx = new Set();
			/* 这句里有没有真的用到本词（连字符/空格互通、允许常见变形）。
			   有道的双语例句偶尔会「蹭词」——比如 exam-taker 的例句里给一句
			   "the test taker should guess…" 跟本词其实没关系，这种要剔掉。
			   命中哪一段也顺便用来做绿色高亮 */
			const markOf = (en) => {
				const marked = highlightTerms(en, [word], '');
				const m2 = marked.match(/<em class="br-ex-hi">([\s\S]*?)<\/em>/);
				if (!m2) return '';
				return String(m2[1]).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
			};
			const addEx = (en, zh, hi, posArr) => {
				const e2 = String(en || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
				if (!e2) return;
				const k2 = e2.toLowerCase();
				if (seenEx.has(k2)) return;
				seenEx.add(k2);
				const hit = markOf(e2);
				const item = { en: e2, zh: String(zh || '').trim(), hi: String(hi || '').trim() || hit, pos: posArr || [] };
				all.push(item);
				if (hit || String(hi || '').trim()) pool.push(item);
			};
			/* 取出 <b> 标出的那一段（只有一段时才用作高亮），并返回去标签的纯文本 */
			const splitMark = (raw) => {
				const marks = [];
				const plain = String(raw || '').replace(/<b>(.*?)<\/b>/g, (m, g1) => {
					if (g1) marks.push(String(g1));
					return String(g1 || '');
				}).replace(/\s+/g, ' ').trim();
				return { plain: plain, hi: marks.length === 1 ? marks[0] : '' };
			};
			((j.blng_sents_part && j.blng_sents_part['sentence-pair']) || []).forEach((x) => {
				const m2 = splitMark(x['sentence-eng']);
				addEx(String(x.sentence || m2.plain).trim(), x['sentence-translation'], m2.hi);
			});
			((((j.expand_ec || {}).word) || [])).forEach((tw) => {
				((tw.transList) || []).forEach((tl) => {
					((((tl.content) || {}).sents) || []).forEach((s) => {
						const m2 = splitMark(s.sentOrig);
						addEx(String(s.sentSpeech || m2.plain).trim(), s.sentTrans, m2.hi, posKeyOf((tl.content || {}).detailPos));
					});
				});
			});
			/* 真题例句：有道整理的真实考题句（出处如「2017·武昌模拟」） */
			((j.individual && j.individual.pastExamSents) || []).forEach((x) => {
				const en2 = String((x && x.en) || '').trim();
				/* 没有 <b> 标记：要标哪一段交给模型判断（见 wordEntry 里的 pickHighlights），
				   拿不到就退回卡片渲染时的词形匹配 */
				addEx(en2, (x && x.zh) || '', '');
			});
			const nWords = (s2) => s2.split(/\s+/).filter(Boolean).length;
			const exScore = (n2) => (n2 < 7 ? -40 + n2 : -Math.abs(n2 - 16) - (n2 > 30 ? 10 : 0));
			/* 全都"蹭词"时别把例句整没了：退回未过滤的那份 */
			const list = pool.length ? pool : all;
			const ranked = (arr) => arr.slice().sort((a, b) => (exScore(nWords(b.en)) - exScore(nWords(a.en))));
			/* 有多个词性时，例句要覆盖到每个词性（lesson 的 vt. 例句别被 n. 的挤掉）：
			   先按释义里的词性顺序各挑一条最好的，再按长度补满 3 条 */
			const picked = [];
			const sensePos = [];
			/* v./vt./vi. 算同一族：句子里标的 vi. 也要能满足释义里的 v. */
			const fam = (p) => ((p === 'vt' || p === 'vi') ? 'v' : p);
			senses.forEach((sn) => {
				posKeyOf(sn.abbr).map(fam).forEach((p) => { if (sensePos.indexOf(p) < 0) sensePos.push(p); });
			});
			if (sensePos.length > 1) {
				sensePos.forEach((p) => {
					if (picked.length >= 3) return;
					const cands = list.filter((x) => (x.pos || []).map(fam).indexOf(p) >= 0 && picked.indexOf(x) < 0);
					if (!cands.length) return;
					picked.push(ranked(cands)[0]);
				});
			}
			const rest = ranked(list.filter((x) => picked.indexOf(x) < 0));
			while (picked.length < 3 && rest.length) picked.push(rest.shift());
			examples = normExamples(picked.slice(0, 3));
			/* 没被选中的候选例句：按词性重排/补齐时还能再挑（最多留 3 条） */
			try {
				const rest0 = list.filter((x) => picked.indexOf(x) < 0).slice(0, 3);
				if (rest0.length) exPool = rest0.map((x) => ({ en: x.en, zh: x.zh, hi: x.hi, pos: (x.pos || []).slice(0, 2) }));
			} catch (e) { /* ignore */ }
		} catch (e) { /* ignore */ }
		/* 考纲标签（有道 exam_type）：CET4 / 考研 / TEM8 … → 统一成词表用的代码 */
		let tag = '';
		try {
			const et = (j.ec && j.ec.exam_type) || w.exam_type || [];
			tag = (Array.isArray(et) ? et : [et]).map((x) => normalizeExamTag(x)).filter(Boolean).join(' ');
		} catch (e) { /* ignore */ }
		if (!meaning && !uk && !us) throw new Error('词典没有找到该词');
		return {
			phoneticUk: uk ? '/' + uk + '/' : '',
			phoneticUs: us ? '/' + us + '/' : '',
			pos: pos,
			meaning: meaning,
			senses: senses,
			sensesFull: sensesFull,
			collocations: collocations,
			syno: syno,
			antonym: antonym,
			mnemonic: mnemonic,
			derived: derived,
			discriminate: discriminate,
			exam: exam,
			xs: 1,
			tag: tag,
			examples: examples,
			exPool: exPool,
		};
	}

	/* 有道那几个"补充栏目"（助记 / 同根词 / 词语辨析 / 考试信息）：
	   单独抽出来，给 AI 模式和老缓存补一次免费查询用 */
	/* 自定义词典接口返回的"简单结构"：跟有道的字段对齐后丢给同一套渲染 */
	simpleDictEntry(j, word) {
		const arr = (x) => (Array.isArray(x) ? x : []);
		const wrapPh = (x) => {
			const s = String(x == null ? '' : x).replace(/^\/+|\/+$/g, '').trim();
			return s ? '/' + s + '/' : '';
		};
		const senses = [];
		/* 笔记里要"所有词性 + 每个词性的所有释义"：同一份数据另留一份不瘦身的 */
		const sensesFull = [];
		arr(j.senses).forEach((x) => {
			const raw = String((x && x.meaning) || '').trim();
			const slim = slimMeaning(raw);
			if (!slim) return;
			const pos = String((x && x.pos) || '').trim();
			const abbr = String((x && x.abbr) || '').trim();
			senses.push({ pos: pos, abbr: abbr, meaning: slim });
			sensesFull.push({ pos: pos, abbr: abbr, meaning: raw });
		});
		const meaning = senses.length
			? senses.map((x) => x.meaning).join('；')
			: slimMeaning(String(j.meaning || '').trim());
		const pos = String(j.pos || (senses.length ? (senses[0].pos || senses[0].abbr) : '')).trim();
		const uk = wrapPh(j.phonetic_uk || j.phoneticUk);
		const us = wrapPh(j.phonetic_us || j.phoneticUs);
		if (!meaning && !uk && !us) throw new Error('自定义词典没有返回可用内容');
		const txt = (x) => String(x == null ? '' : x).trim();
		const groupList = (list, tranKey) => arr(list).map((x) => {
			const ws = arr(x && x.words).map(txt).filter(Boolean);
			const tr = arr(x && tranKey).map(txt);
			return {
				pos: txt(x && x.pos),
				words: ws.slice(0, 6),
				tran: txt(x && x.tran),
				trans: tr,
			};
		}).filter((x) => x.words.length);
		return {
			verdict: 'word',
			phoneticUk: uk,
			phoneticUs: us,
			pos: pos,
			meaning: meaning,
			senses: senses,
			sensesFull: sensesFull,
			collocations: arr(j.collocations).map(txt).filter(Boolean).slice(0, 4),
			syno: groupList(j.syno, 'trans'),
			antonym: groupList(j.antonym, 'trans'),
			derived: groupList(j.derived, 'trans'),
			discriminate: arr(j.discriminate).map((x) => ({
				tran: txt(x && x.tran),
				items: arr(x && x.items).map((y) => ({ word: txt(y && y.word), usage: txt(y && y.usage) })).filter((y) => y.word),
			})).filter((x) => x.items.length),
			mnemonic: txt(j.mnemonic),
			exam: (j.exam && typeof j.exam === 'object') ? j.exam : null,
			xs: 1,
			tag: txt(j.tag),
			examples: normExamples(arr(j.examples).map((x) => ({ en: exEn(x), zh: exZh(x), hi: (x && x.hi) || '' }))),
			custom: true,
		};
	}

	async youdaoExtras(word) {
		if (this.offline()) return null;
		try {
			const e = await this.fastWord(word);
			return {
				mnemonic: e.mnemonic || '',
				derived: e.derived || [],
				discriminate: e.discriminate || [],
				exam: e.exam || null,
				examples: e.examples || [],
				tag: e.tag || '',
			};
		} catch (err) { return null; }
	}

	/* 有道的近义词有时整组没有词性（把所有义项混在一起，看着牵强）：让 AI 按当前词条挑一遍 */
	async vetSyno(word, meaning, groups) {
		const src = (groups || []).map((g) => {
			const ws = (g.words || []).join(' / ');
			if (!ws) return '';
			return (g.pos ? g.pos + ' ' : '') + ws + (g.tran ? '（' + g.tran + '）' : '');
		}).filter(Boolean).join('；');
		if (!src) return [];
		const system = [
			'帮中文学习者筛"近义词"。',
			'词条：' + String(word || '') + (meaning ? '　释义：' + String(meaning) : ''),
			'候选：' + src,
			'只保留在当前释义下**确实贴切**的（同义或近义、词性一致）；属于这个词其它义项的删掉；全都不合适就返回空数组。',
			'不要新增候选里没有的词。每项给 pos（没把握就空字符串）、tran（中文注释，可留空）、words（英文词组数组，最多 4 个）。',
			'只输出 JSON：{"items":[{"pos":"","tran":"","words":["..."]}]}',
		].join('\n');
		const raw = await this.chat(system, src, { json: true });
		try {
			const j = parseJsonLoose(raw);
			return (Array.isArray(j.items) ? j.items : []).map((x) => ({
				pos: String((x && x.pos) || '').trim(),
				tran: String((x && x.tran) || '').trim(),
				words: (Array.isArray(x && x.words) ? x.words : []).map((w) => String(w || '').trim()).filter(Boolean).slice(0, 4),
				vetted: true,
			})).filter((x) => x.words.length);
		} catch (e) { return []; }
	}

	/* 例句里该标粗哪一段：不写死后缀清单，按泛化规则交给模型判断
	   （可以是原词、变形、连字符/空格写法）。返回与 sentences 一一对应的片段，取不到给空串。 */
	async pickHighlights(word, sentences, opts) {
		const list = (Array.isArray(sentences) ? sentences : []).map((x) => String(x || '').trim());
		if (!list.length) return [];
		const wantPos = !!(opts && opts.pos);
		const system = [
			'下面每一句都包含（某种形式的）词条「' + String(word || '').trim() + '」。',
			'请为每一句给出"这句话里应该标出的那一小段"：必须是该句里**逐字符存在**的片段，照抄，不要改写、不要加标点。',
			'它可能是原词本身，也可能是这句话里实际出现的变形或写法（单复数、时态、连字符/空格、大小写都按句子里真实的写法照抄）。',
			'如果这句话里其实没有这个词的任何形式（只是长得像），就给它空字符串，不要硬找。',
		].concat(wantPos ? [
			'另外，这一位是在查单个词，请再为每一句判断**这个词在这句话里实际是什么词性**（依据句意，不要照搬词典第一个义项，也不要照搬别的句子）：用英文缩写（n. / v. / adj. / adv. / prep. / pron. / conj. / num. / int. 等）；动词如果能明确分清及物/不及物，就写 vt. / vi.，分不清或两者都成立才写 v.；在这句里作定语就是 adj.，作状语就是 adv.，作表语/补足语也照实写。',
			'只输出 JSON（不要代码块）：{"items":[{"hi":"第1句的片段","pos":"v."},{"hi":"第2句的片段","pos":"n."}]}，条数和顺序与输入一致；pos 只有在你判断不出时才留空字符串。',
		] : [
			'只输出 JSON（不要代码块）：{"items":[{"hi":"第1句的片段"},{"hi":"第2句的片段"}]}，条数和顺序与输入一致。',
		]).join('\n');
		const user = list.map((s, i) => '(' + (i + 1) + ') ' + s).join('\n');
		const raw = await this.chat(system, user, { json: true });
		const j = parseJsonLoose(raw);
		const items = Array.isArray(j.items) ? j.items : [];
		return list.map((s, i) => {
			const it = items[i];
			const fragRaw = (it && typeof it === 'object') ? it.hi : it;
			const frag = String(fragRaw == null ? '' : fragRaw).trim();
			const pos = (it && typeof it === 'object') ? String(it.pos || '').trim() : '';
			return {
				hi: (frag && s.indexOf(frag) >= 0) ? frag : '',
				/* 词性缩写（n./v./adj.…）：点可能是全角，统一成半角缩写 */
				pos: (() => {
					const m = /^([a-z]{1,6})[.\uFF0E\uFF61\uFE52\u2024]?$/i.exec(String(pos));
					return m ? m[1].toLowerCase() + '.' : '';
				})(),
			};
		});
	}

	/* 例句覆盖不到某个词性时：让模型补写一条"这个词性"的例句（带中文翻译与要高亮的片段） */
	async oneExample(word, posAbbr, meaning) {
		const w = String(word || '').trim();
		const pos = String(posAbbr || '').trim();
		if (!w || !pos) return null;
		const system = [
			'学习者正在看「' + w + '」这个词的卡片' + (meaning ? '（释义：' + meaning + '）' : '') + '。',
			'现有例句都是别的词性，请补写一条例句，要求：',
			'① 这句话里「' + w + '」必须用作 ' + pos + ' 词性（按句意就是这个词性，不要写成别的词性）；',
			'② 句子自然、有上下文感，12～22 个词，别写教科书式的干巴句子；',
			'③ 给准确、自然的中文翻译；',
			'④ "hi" 里照抄这句中该词实际出现的那一小段（原词、变形或连字符写法都按句子里的原样）。',
			'只输出 JSON（不要代码块）：{"en":"","zh":"","hi":"","pos":"' + pos + '"}',
		].join('\n');
		const raw = await this.chat(system, w, { json: true });
		try {
			const j = parseJsonLoose(raw);
			const en = String(j.en || '').trim();
			if (!en) return null;
			return { en: en, zh: String(j.zh || '').trim(), hi: String(j.hi || '').trim(), posLabel: pos };
		} catch (e) { return null; }
	}

	/* 哪些词"不值得单独查词"（介词 / 代词 / 冠词 / 连词 / 助动词 / 语气词…）：
	   交给模型按泛化标准判断（不写死词表）；返回的必须是输入里出现过的词。 */
	async pickFunctionWords(words) {
		const list = (Array.isArray(words) ? words : [])
			.map((x) => String(x || '').trim().toLowerCase()).filter(Boolean);
		if (!list.length) return [];
		const system = [
			'用户在读英文文章时，鼠标停到某个词上会弹出它的词典概要。',
			'但有一类东西弹出来没什么意义，应该跳过。它们分两类：',
			'① 只起语法作用、本身不承载实义的词：介词、代词、冠词、连词、语气词与填充词，以及**助动词与情态动词的全部变形** —— be / am / is / are / was / were / been / being、have / has / had / having、do / does / did / done、will / would / shall / should、can / could / may / might / must、ought to、there、it、as、so、than、then。这些一律跳过，哪怕它们在句子里是"谓语"。',
			'② 不是真实单词的占位符、缩写与碎片：词典 / 笔记里的 sth、sb、sb’s、sth’s、one’s、oneself（用来代替某个名词的占位符）、abbr. / esp. / BrE / AmE 这类缩写、单个字母、纯数字，以及 -s / -ed / -ing 这种被切碎的词形片段。',
			'判断标准是"单独看它，对理解句子几乎没有帮助"，不是词频高低 —— 名词、动词、形容词、副词这些实义词一律不要跳过，哪怕它们很常见、很短。',
			'输入是从当前卡片正文里抽出的词（已去重、小写）。只返回其中**应该跳过**的那些：原样照抄，不要新增、不要改写、不要给理由。',
			'只列**真的该跳过**的：拿不准的宁可不列。做错了的两个方向都别出现 —— 漏掉一个封闭类词（用户会在 it / what 这种词上看到概要）、或者把实义词（income、duty、rate、patience…）收进来（用户就查不到它们了）。名词、动词、形容词、副词一个都不许出现在结果里。',
			'输出前自查一遍：输入里的 be / am / is / are / was / were / been / being、have / has / had、do / does / did、will / would / can / could / may / might / must，以及 the / a / an / this / that / these / those / it / there / of / to / in / on / at / for / with / from / by / and / or / but / as / so / than / if / not / what / which / who / whom / whose / when / where / why / how / my / your / his / her / its / our / their / some / any / all / both / each / every / many / much / more / most 这类，只要在输入里就必须出现在结果里。',
			'只输出 JSON（不要代码块）：{"skip":["the","of","is"]}',
		].join('\n');
		/* temperature 0（判词要稳）；不开推理 —— 开了要十几秒，而这个调用只是给悬停做铺垫。
		   模型就算把整份输入回吐，下面的白名单也会把实义词滤掉 */
		const raw = await this.chat(system, list.join(' '), { json: true, temperature: 0 });
		const skip = [];
		const push = (w) => { if (list.indexOf(w) >= 0 && skip.indexOf(w) < 0) skip.push(w); };
		const allowed = (w) => CORE_FUNCTION_WORDS.has(w) || PLACEHOLDER_WORDS.has(w);
		try {
			const j = parseJsonLoose(raw);
			/* 模型只负责"这些候选里哪些该跳过"：它偶尔会把实义词（income / duty / rate…）
			   也塞进来，所以这里只收封闭类与占位符那类 */
			(Array.isArray(j.skip) ? j.skip : []).forEach((x) => {
				const w = String(x || '').trim().toLowerCase();
				if (allowed(w)) push(w);
			});
		} catch (e) { /* 模型没给出可解析的 JSON：走下面的兜底 */ }
		/* 兜底：核心封闭类词本身没有实义，出现在卡里就跳过（模型漏了也补上） */
		list.forEach((w) => { if (CORE_FUNCTION_WORDS.has(w)) push(w); });
		return skip;
	}

	/* ---------- 语境模式（AI + 上下文） ---------- */

	endpoint() {
		const base = (this.plugin.settings.apiBaseUrl || '').replace(/\/+$/, '');
		if (!base) throw new Error('未配置 API 地址');
		return /\/chat\/completions$/.test(base) ? base : base + '/chat/completions';
	}

	async chat(system, user, opts) {
		if (this.offline()) throw this.offlineErr();
		const s = this.plugin.settings;
		if (!s.apiKey) throw new Error('未填写 API Key（设置 → Asterisk）');
		const wantJson = !!(opts && opts.json);
		const call = async (jsonMode) => {
			const body = {
				model: s.model || 'deepseek-flash',
				temperature: (opts && typeof opts.temperature === 'number') ? opts.temperature : 0.2,
				stream: false,
				messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
			};
			/* 推理程度：轻度(off)=不推理；高(low)/Max(high)=先推理，越深越慢越贵 */
			const think = (opts && opts.think) || 'off';
			if (think === 'off') body.thinking = { type: 'disabled' };
			else { body.thinking = { type: 'enabled' }; body.effort = think; }
			if (jsonMode) body.response_format = { type: 'json_object' };
			return await requestUrl({
				url: this.endpoint(),
				method: 'POST',
				throw: false,
				headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + s.apiKey },
				body: JSON.stringify(body),
			});
		};
		/* 模型超过 180 秒还没回就当超时：否则那行"解析中…"会永远转下去，看着像卡死 */
		const withTimeout = (p) => Promise.race([
			p,
			new Promise((_, rej) => {
				window.setTimeout(() => rej(new Error('模型响应超时（180 秒）')), 180000);
			}),
		]);
		let res = await this.net(() => withTimeout(call(wantJson)));
		/* 有些中转接口不认 response_format，退回普通请求 */
		if (wantJson && res.status >= 400) res = await this.net(() => withTimeout(call(false)));
		if (res.status >= 400) {
			throw new Error('API ' + res.status + (res.text ? ' — ' + String(res.text).slice(0, 160) : ''));
		}
		const json = res.json;
		const content = json && json.choices && json.choices[0] && json.choices[0].message
			? json.choices[0].message.content : '';
		if (!content) throw new Error('API 返回为空');
		return String(content).trim();
	}

	/* wantKind=true：顺手让模型判断"这是句子还是一个词组/单词"（灰区才用）。
	   返回 {kind, translation}；解析不出 JSON 时把整段当译文，宁可少一次判断也别丢译文 */
	async contextTranslate(text, ctx, wantKind) {
		const tgt = this.plugin.settings.targetLang || '中文';
		const system = [
			'你是资深考研英语一翻译阅卷人，为中文读者翻译英文文章。',
			'把用户给出的文本译成' + tgt + '。' + (this.plugin.settings.sourceLang && this.plugin.settings.sourceLang !== '自动' ? '（原文语言：' + this.plugin.settings.sourceLang + '，请按此判断，不要另行猜测。）' : ''),
			'方法（唐静的翻译法：拆分 + 组合）：',
			'1. 拆分：先按意群把原文切成一段一段——连接词、标点、介词短语、各种从句、并列结构各算一段；逐段写出准确的汉语小句（两三个词就能构成一个小句子）。',
			'2. 组合：把这些小句连成通顺的汉语整句；连接时可以适当用同义近义词替换、适当调整语序（英语原序优先），但转折、因果、让步、对比等逻辑关系必须保留。',
			'3. 自检：把译文读一遍——主谓宾是否搭配、动宾与偏正等修饰关系是否合理、是否说人话；不顺就改写，宁可拆成几个短句，也不要写成看不懂的长句。',
			'翻译标准（严格参照考研英语一翻译题：准确、完整、通顺）：',
			'1. 准确：忠实原意，不增译、不漏译；结合上下文确定词义，隐喻、习语与固定搭配一律译出真实含义，绝不逐字硬译。',
			'2. 完整：定语从句、同位语、插入语、分词结构与介词短语都要译出；代词必须还原成明确的指代对象；逻辑连接词（however / rather than / as a result / moreover 等）必须译出，不得省略。',
			'3. 通顺：符合中文表达习惯——被动改主动，长定语拆成短句，抽象名词具体化，必要时调整语序，但转折、因果、让步、对比等逻辑关系必须清晰保留。',
			'4. 专有名词、数字、术语准确；保持原文语体，正式新闻评论保持正式。',
			'5. 只输出译文本身，不要注释、拼音、英文或任何说明。',
			/* 2026-11-23：模型会把 ownership / accountability 这类普通名词当成"术语"保留英文，
			   译出来就是「禁止建立类似的 ownership 结构」。必须明令禁止。 */
			'【禁止夹带英文，这条优先级最高】译文里除了下面三种情况，**一个英文单词都不许出现**：',
			'  a) 人名、机构名（Harvard→哈佛、Pfizer→辉瑞；只有确实没有通行译名的才留英文）；',
			'  b) 论文/法规的编号或缩写（GDPR、Article 5、iOS）；',
			'  c) 中文里确实没有通用说法的（如 AI、ChatGPT、DeepSeek）。',
			/* 2026-11-23：原来"品牌名一律放过"是错的 —— TikTok / Netflix / Google 都有中文名。 */
			'  **品牌名只要有通行中文名，就必须译成中文**：Google→谷歌、Apple→苹果、Microsoft→微软、',
			'  Amazon→亚马逊、Netflix→奈飞、TikTok→抖音、Crocs→卡骆驰、Android→安卓、YouTube→油管/优兔、',
			'  Facebook→脸书、Twitter→推特、Instagram→照片墙、Uber→优步、Airbnb→爱彼迎。',
			'  只有中文里确实一直用英文原名的（iPhone、Meta、ChatGPT、OpenAI、DeepSeek）才保留。',
			'  除这三种以外，**所有英文单词都必须译成中文**。尤其是 ownership / accountability / stakeholder /',
			'  governance / network / physician / structure 这类看着像术语的普通名词 —— 它们都有标准中文对应',
			'  （所有权、问责、利益相关方、治理、网络、医生、结构），必须译。',
			'  写完自检一遍：把译文里所有英文单词挑出来，逐个问"这个词是不是上面 a/b/c 的情况"？',
			'  不是 → 改成中文。宁可译得不完美，也不要留一个英文单词在那里。',
			'',
			'文章上下文（仅用于确定词义与指代，不要概括）：',
			'File: ' + (ctx.title || '(unknown)'),
			'Section: ' + (ctx.heading || '(none)'),
			wantKind ? '' : null,
			wantKind ? '输出格式（本次强制）：只输出一个 JSON 对象，不要代码块、不要任何多余文字：' : null,
			wantKind ? '{"kind":"phrase|word|sentence","translation":"译文"}' : null,
			wantKind ? 'kind 先判：用户给的这段如果是一个词组 / 固定搭配 / 术语（不是一个完整句子），写 "phrase"；只有一个词写 "word"；是一个完整的句子（有主语和谓语）写 "sentence"。' : null,
			wantKind ? 'kind 是 phrase / word 时，translation 照样按上面的要求译出整块的意思（不要逐字直译）。' : null,
		].filter((x) => x !== null).join('\n');
		let raw = await this.chat(system, text);
		/* 兜底（2026-11-23）：提示词里已经明令禁止夹带英文，但模型仍会把
		   ownership / structures 这类普通名词当"术语"留英文（实测 4 次里 3 次犯）。
		   这里检测一遍：译文里还有不该出现的英文单词 → 带着"这些词必须译成中文"再要一次。
		   只重试一次，避免死循环；仍然带英文就照原样返回（总比没有译文强）。 */
		if (!wantKind) {
			const leftover = this.englishLeftovers(raw);
			if (leftover.length) {
				/* 只说"必须译"没有用（实测模型照旧留着）。要**点名提到具体词**，
				   并且直接给出一个可用译法 —— 这样它才会真的动手改 */
				const retry = system + '\n\n【上一次的回答里这些词原样留了英文：' +
					leftover.join('、') + '。它们都是普通名词、不是专有名词，中文里都有标准译法' +
					'（ownership→产权/所有权，structure→结构，accountability→问责，governance→治理，' +
					'stakeholder→利益相关方，physician→医生，network→网络；' +
					'品牌名也要译：Google→谷歌，Apple→苹果，Microsoft→微软，Amazon→亚马逊，' +
					'Netflix→奈飞，TikTok→抖音，Crocs→卡骆驰，Android→安卓，Twitter→推特，' +
					'Facebook→脸书，YouTube→油管）。' +
					'请重新翻译整段，把这些词全部换成中文。】';
				try {
					const second = await this.chat(retry, text);
					if (second && !this.englishLeftovers(second).length) raw = second;
				} catch (e) { /* 重试失败就用第一次的 */ }
			}
			return raw;
		}
		let kind = 'sentence';
		let out = raw;
		try {
			const j = parseJsonLoose(raw);
			if (j && (j.kind || j.translation)) {
				kind = String(j.kind || '').trim().toLowerCase() || 'sentence';
				out = String(j.translation || '').trim() || raw;
			}
		} catch (e) { /* 解析不了：当句子，整段就是译文 */ }
		return { kind: kind, translation: out };
	}

	/* 译文里"不该出现的英文单词"：排除专有名词 / 缩写 / 常见保留词。
	   用来判断模型有没有把普通名词当术语留着不译（ownership、structures…） */
	englishLeftovers(zh) {
		/* 只放过"中文里确实一直用英文"的：缩写、产品代号、没有通行译名的专名。
		   品牌名**不再一律放过** —— TikTok / Netflix / Google / Crocs 都有中文名，
		   留着英文会被当成"没翻译"（2026-11-23 用户指出）。 */
		const KEEP = /^(AI|CEO|CFO|CTO|GDP|GDPR|API|URL|PDF|OK|US|UK|EU|UN|WHO|IMF|WTO|HTML|CSS|JSON|iOS|macOS|iPhone|Meta|OpenAI|DeepSeek|ChatGPT|GPT|COVID|DNA|RNA|IPO|MBA|PhD|WiFi|USB|SMS|[A-Z]{2,6})$/;
		const words = (String(zh || '').match(/[A-Za-z][A-Za-z'’-]{2,}/g) || []);
		return Array.from(new Set(words.filter((w) => !KEEP.test(w))));
	}

	async contextWord(word, ctx, sentence) {
		const tgt2 = this.plugin.settings.targetLang || '中文';
		const system = [
			'You are an English dictionary for a Chinese learner.',
			'Output ONLY raw JSON (no markdown code fences, no extra text) in exactly this shape:',
			'{"verdict":"word|phrase|notword|sentence","phonetic_uk":"UK IPA","phonetic_us":"US IPA","role_ok":true,"pos":"part of speech + role in this sentence, or all of them if undecidable","pos_all":"all possible parts of speech, e.g. n./adj./v.","meaning":"concise definition","usage":"most useful collocations + how it differs from the nearest synonym","examples":[{"en":"example sentence","zh":"translation into the target language","hi":"the substring of en to mark"}]}',
			'Rules: phonetic_uk and phonetic_us contain ONLY IPA symbols, no slashes; use an empty string when unknown or when the input is a phrase.',
			'IMPORTANT: every field written for the reader — "meaning", "usage", and the "pos" / "zh" text below — must be in ' + tgt2 + '.',
			'usage: one or two natural sentences giving the most useful collocations and how it differs from the nearest synonym.',
			'examples: 2-3 natural example sentences; every one must carry an accurate, natural ' + tgt2 + ' translation in "zh".',
			'If this word has more than one common part of speech, the examples MUST cover them — at least one sentence for each part of speech (up to 3 in total). Never give 2-3 examples that all illustrate the same part of speech.',
			'In every example, "hi" must be the exact substring of "en" that should be marked as the target item in that sentence — copy it character for character from "en" (it may be the word itself, an inflected form, or a spaced/hyphenated variant). Use "" only if nothing in that sentence should be marked.',
			'SPECIAL CASE — pattern / structure entries (the head is more than one word, e.g. "cede sth to sb/sth", "account for sth", "be subject to", "rid A of B"): the "hi" span must cover how that pattern actually lands in the example — the verb (or adjective/noun) together with its fixed preposition(s), and the nouns in between when the preposition follows them (e.g. for "cede sth to sb/sth": "cede territory to", "ceded first place to", "ceding control to"; for "account for sth": "accounted for"; for "be subject to": "was subject to"). Do NOT mark the single verb alone when the pattern is what the entry is about, and never invent a span that is not literally in "en".',
			'pos must state BOTH the part of speech and its grammatical role, in BOTH ' + tgt2 + ' and English, formatted like these examples (the non-English half shown here in Chinese): 形容词，作定语 (adj. attributive) / 名词，作主语 (n. subject) / 动词，作谓语 (v. predicate) / 副词，作状语 (adv. adverbial) / 名词短语，作宾语 (noun phrase, object).',
			'The two halves must describe EXACTLY the same analysis — nothing extra on either side. If the ' + tgt2 + ' half says 动词，作谓语, the English half is just "v. predicate"; never add more terms (no "…, infinitive", no extra roles) and never add extra ' + tgt2 + ' words either.',
			'KEEP "pos" BARE — it is only the part of speech plus the role, nothing else: no quoted phrases, no "in the fixed phrase …", no explaining, no examples, no collocations. BAD: 介词，构成固定短语 according to，作状语 (prep. in the fixed phrase \'according to\'). GOOD: 介词，作状语 (prep. adverbial).',
			'If the word usually lives inside a fixed phrase (according to, depend on, in terms of …), that phrase belongs in "usage" or collocations — never in "pos".',
			'IMPORTANT: "pos" must describe what this word is ACTUALLY DOING in the sentence you were given. Give that ONE analysis only — e.g. 名词，作主语或宾语 (n. subject or object). Do NOT list the word\'s other possible parts of speech.',
			'The role (作主语 / 作宾语 / 作表语 / 作定语 …) may be stated ONLY when the given sentence is a complete, coherent English sentence that really shows it — decide from grammar (articles, prepositions, the verb it depends on, its position in the clause), never from the word alone.',
			'If the sentence is missing, is a fragment, is cut off, or is not a real sentence at all — a word list, a table or field line, a heading, a jumble of unrelated words, text full of markup — then the role is NOT determinable. In that case say nothing about the role.',
			'When the role is not determinable, write ONLY the part of speech (several of them separated by "；" when the word has more than one): 名词；动词，or just 名词 — no role and no parentheses (never 名词，作主语或宾语…). Never guess a role: an omitted role is better than a wrong one.',
			'"role_ok" is your own honest verdict on that question: true only when the given sentence is a complete, coherent English sentence from which this word\'s role really can be read; false when it is a word list, a field/table line, a heading, a cut-off fragment, a jumble of words, or when no sentence was given. Whenever "role_ok" is false, "pos" must contain the part(s) of speech only.',
			'Worked examples of this judgement:',
			'- sentence "In 1940, 68% of school budgets came from local sources such as property taxes." + word "taxes" → role_ok true, pos "名词，作介词宾语 (n. object of preposition)".',
			'- sentence "series taxes republican easy decline work out escape report home" (a word list, no grammar) + word "home" → role_ok false, pos "名词；动词".',
			'- sentence missing entirely + word "home" → role_ok false, pos "名词；动词；形容词".',
			'ALWAYS also fill "pos_all" with the word\'s possible parts of speech as English abbreviations separated by "/" — e.g. "n./adj./adv./v." (the card itself only shows "pos"; pos_all is used elsewhere).',
			'IMPORTANT: the user selects text themselves — the entry MUST be for exactly the input word, never for a longer word you think it belongs to. Do NOT silently expand it.',
			'Never include proper-name glosses in "meaning": if a dictionary lists something like 【名】(Report) (匈) 雷波特（人名） or (Poor) 普尔（地名）, that is a person/place name for the same spelling — skip it entirely, learners do not study those here.',
						(sentence ? 'The sentence the selection sits in: ' + String(sentence).slice(0, 400) : ''),
			'The "pos" judgement must be made from THAT sentence (what the word is doing there), not from the word in isolation.',
'You are also given the surrounding text, with the selection wrapped in \u27E6 \u27E7.',
			'This module is a plain dictionary. It must stay OBJECTIVE: report what the input string itself is, and never guess which longer word it might belong to (another module does that).',
			'FIRST decide "verdict":',
			'- "word": the input alone is a normal, standalone English word — something you could use on its own, like "train", "valid", "should". A bare affix or combining form is NOT a standalone word even though dictionaries list it: "-ome", "-ule", "-tion", "-ing" do not count.',
			'- "phrase": the selection is more than one word — a multi-word term, a proper name, a title, a quoted expression, or two words glued together by a dash or slash. A hyphenated single word with one meaning (e.g. "state-level") counts as "word", not "phrase".',
			'- "sentence": the selection is a CLAUSE or SENTENCE — it has a subject and a finite verb, so it has to be translated, not looked up. A missing final period does NOT make it a word or a phrase. Examples: "I am walking", "she has gone", "the cat sat", "he runs fast", "the quick brown fox". NEVER squeeze a clause into "word" by explaining its head verb ("walk 的现在分词" for "I am walking" is wrong) — that is the most common mistake in this module. For "sentence": leave every other field empty.',
			/* 2026-11-23：分词短语 / 介词短语这类"句子的一段话"既不是固定短语、也没有主谓，
			   原来会掉进 phrase 被当成词条查（11 词的段落只给 drive up 的释义）。单开一档。 */
			'- "passage": the selection is a CHUNK OF A SENTENCE — it has several content words of its own, is NOT a fixed expression you could look up in a dictionary, and has no subject+finite verb so it is not a full clause either. Examples: "driving up overall spending with scarce evidence of equivalent quality improvements", "with scarce evidence of equivalent quality improvements", "The House Judiciary Committee might seek an explanation from antitrust agencies". For "passage": put the COMPLETE Chinese translation of the whole chunk into "meaning" (one fluent sentence covering every part — never only its head word); leave every OTHER field empty (pos, role, phonetic, root, collocations, synonyms, antonyms, confusables, mnemonic, notes, card, examples).',
			'- How to tell "phrase" from "passage": a phrase is something a dictionary would have as a headword and that stays the same meaning when you swap the surrounding nouns (account for sth / be subject to / in terms of / put up with sth / take on / kick the bucket). A passage is one particular piece of one particular sentence — replace any of its content words and it becomes different text you would have to translate again. When unsure, ask: would a learner put this in a vocabulary notebook as an item to memorise? No → "passage".',
			'- "notword": the input is a single piece with no meaning of its own — a fragment cut off by a line break, a typo, a stray run of letters, or a bound affix like "-ome"/"-ule"/"-tion".',
			'BEFORE choosing "notword" for a fragment, check whether the letters happen to form a real English word by themselves (e.g. "ore" cut out of "more" / "poorest"). If they do, the verdict is "word" and you give that word its own normal entry — a real word is never reported as a fragment just because the selection looks split in context.',
			'- "notword" also covers a chunk that was dragged out of the middle of a longer phrase by the selection — the words mean nothing together (e.g. "tank, the" taken from "think-tank, the poorest…"; "g childr" from "…grading children"). Stray punctuation stuck inside the selection (a comma, a dash, a stray quote) is a strong hint of this.',
			'Example: input "tank, the" (the pair was cut out of "think-tank, the poorest and least-white quintiles…") → verdict "notword", and "meaning" (in ' + tgt2 + ') may say it is a fragment cut off by a line break, not a look-up-able unit.',
			'For "phrase": ALWAYS give the meaning in "meaning" (' + tgt2 + ') — the whole thing, not a word-by-word gloss. Add "pos" when it has one (e.g. 专有名词，作主语), a short "usage" when it is useful, and up to two "examples". Leave phonetic_uk and phonetic_us empty.',
			'For a selection that spans a dash and joins two words, treat it as "phrase" and say what each side is and what it means.',
			'For "notword": never name the word it belongs to, and never guess a meaning.',
			'If verdict is "notword": still give a pronunciation — put how that letter string would be read aloud into phonetic_uk, and leave phonetic_us empty (there is no UK/US distinction for a fragment). Leave phonetic_uk empty only if the string truly cannot be read. When verdict is "phrase", leave both phonetic fields empty.',
			'When verdict is "notword" leave pos, usage and examples empty; in "meaning" you MAY put ONE short sentence in ' + tgt2 + ' saying why this selection cannot be looked up (cut off across a line break, a typo, a stray fragment) — leave it empty if there is nothing useful to say.',
			
			
			
			'If the input is a normal, complete word (even if the surrounding text happens to contain longer words), give its ordinary entry as usual.',
			'Note context for disambiguation: ' + (ctx.heading || ctx.title || ''),
			ctx.near ? 'Surrounding text (use this to reconstruct a split word): ' + ctx.near : '',
		].join('\n');
		const raw = await this.chat(system, word, { json: true });
		const strip = (v) => (v ? '/' + String(v).replace(/^\/+|\/+$/g, '') + '/' : '');
		try {
			const j = parseJsonLoose(raw);
			const verdict = String(j.verdict || '').trim().toLowerCase();
			const isWord = verdict === 'word';
			const isPhrase = verdict === 'phrase';
			/* 划到的其实是小句 / 句子的一段话：插件会改走句子路，这里只把 verdict 带回去。
			   passage 和 sentence 对调用方是同一件事 —— 都要"整段翻译"，不是查词条。
			   （区别只在提示词里：passage 没有主谓但也不是固定短语，见 verdict 说明） */
			const isSentence = (verdict === 'sentence' || verdict === 'passage');
			/* passage 要保留 meaning（那是整段翻译），但不要 pos/音标/例句这些词条字段 */
			const keep = isWord || isPhrase;
			const isPassage = (verdict === 'passage');
			/* 模型自评"这成分看得出来吗"（role_ok）：说看不出就把 pos 里的成分削掉，
			   只留词性 —— 光在提示词里要求，模型经常还是会硬给一个成分 */
			const posRaw = keep ? String(j.pos || '').trim() : '';
			const roleOk = !(j.role_ok === false || j.role_ok === 'false');
			const posTxt = tidyPos(roleOk ? posRaw : (posOnly(posRaw) || posRaw));
			return {
				verdict: verdict,
				ai: true,          /* 这条是 AI 查回来的：卡片按语形式渲染 */
				posRule: 3,        /* 词性/成分规则的版本：老缓存（没这个记号 / 低版本）会作废重取一次 */
				/* 单词：英美双音标；碎片：保留一个读音（不区分英美）；短语：不给音标 */
				phoneticUk: isWord || verdict === 'notword' ? strip(j.phonetic_uk) : '',
				phoneticUs: isWord ? strip(j.phonetic_us) : '',
				pos: posTxt,
				posAll: keep ? String(j.pos_all || '').trim() : '',
				/* 只有真正的碎片才只写一句客观说明；词组/专名照常给意思 */
				/* 碎片：模型愿意解释"为什么这条没法查"就用它的（比固定那句话有用），否则用插件那句 */
				/* passage：meaning 就是整段译文，必须留下；sentence 仍留空（走翻译路） */
				meaning: keep ? (j.meaning || '')
					: (isPassage ? String(j.meaning || '').trim()
						: (isSentence ? '' : (String(j.meaning || '').trim() || t('notAWord')))),
				usage: keep ? (j.usage || '') : '',
				examples: keep ? normExamples(j.examples) : [],
			};
		} catch (e) {
			const r = rescueDict(raw);
			if (!r.meaning) throw new Error('模型返回的格式不对，请再试一次');
			return {
				ai: true,
				posRule: 3,
				phoneticUk: r.uk ? '/' + r.uk + '/' : '',
				phoneticUs: r.us ? '/' + r.us + '/' : '',
				pos: r.pos,
				meaning: r.meaning,
				usage: r.usage,
				examples: normExamples(r.examples),
			};
		}
	}

	/* 基于文章出阅读题（题干英文、解析中文） */
	async quizQuestions(article, style, ctx, diff) {
		const count = style.id === 'gaokao' ? 4 : 5;
		const spec = QUIZ_SPECS[style.id] || {
			types: '细节理解、推理判断、主旨大意',
			stem: 'According to the passage… / It can be inferred that…',
			opts: '每题选项不少于 8 个单词',
			traps: '偷换细节、以偏概全、无中生有',
			note: '',
		};
		const system = [
			'你是资深英语命题人。基于用户提供的英文文章出 ' + count + ' 道阅读理解题，风格对标「' + style.name + '」。',
			QUIZ_DIFFS_PROMPT[diff] || QUIZ_DIFFS_PROMPT.medium,
			'出题要求：',
			'1. 题干与选项一律用英文，句式参照该考试的惯用问法：' + spec.stem + '。同一句式不得连用两次。',
			'2. 题型配比严格按「' + style.name + '」的惯例：' + count + ' 题 = ' + spec.types + '。写题前先按这个配比给每一题定好题型，写完后逐条核对题型数量是否与配比一致；不得因为干扰强度档位而改变题型分布。',
			'3. 选项长度与形态：' + spec.opts + '。四个选项结构平行、语域一致，不能出现明显荒谬的选项。',
			'4. 题目必须铺满全文：首段、中段、末段都要有落点，其中至少一题针对文章最后两段；不得把题目都挤在前半篇。题目顺序与文章行文顺序一致，全局性的主旨题、态度题一律放在最后一道。',
			'5. 正确项一律换一种说法，不得逐字复用原文措辞；正确项也不得是四个选项里最长或最全面的那个。',
			'6. 干扰项必须能在原文里找到落点，不得凭空编造；每题至少安排一个「原文确有其事、却不是本题所问」的干扰项。',
			'7. 该考试的典型干扰手法：' + spec.traps + '。每套题至少用上其中三种，同一题内不得重复同一种手法。',
			(spec.note ? '8. 特别要求：' + spec.note : ''),
			'9. 凡题干含 infer / imply / suggest / learn / conclude 这类词的题，答案必须由文中两处以上信息整合得出，且原文中不得存在与正确选项同义的原句直陈。',
			'10. 态度题与主旨题的四个选项必须都写成「有保留」的表述（如 qualified admiration、cautious optimism），不得出现 outright dismissal、indifference 这类一眼就能排除的极端项。',
			'11. 正确答案的位置必须分散：A、B、C、D 至少各出现一次。出题后自检一遍，若某个字母一次都没用到，调整选项顺序使其出现。',
			'12. 所有题目必须能仅凭原文作答，不得依赖文章之外的知识，也不得考察细节到你无法在原文中引用的程度。',
			'13. "evidence" 必须逐字复制原文中能支撑答案的那 1-2 句英文（不要改写、不要翻译、不要加省略号）。',
			'14. "explain" 用中文：先说明正确答案的依据，再逐条点出其他三个选项错在哪，并在每个干扰项后用括号注明它属于哪种手法（如「以偏概全」「答非所问」）。',
			'15. 只输出 JSON，不要 markdown 代码块，不要任何额外文字。',
			'JSON 结构：',
			'{"questions":[{"stem":"英文题干","options":["A. …","B. …","C. …","D. …"],"answer":"B","explain":"中文解析","evidence":"原文依据句（逐字）"}]}',
			'',
			'文章标题：' + (ctx.title || ''),
		].join('\n');
		const raw = await this.chat(system, article.slice(0, 12000), { json: true, think: this.plugin.settings.quizThink || 'low' });
		const j = parseJsonLoose(raw);
		const list = Array.isArray(j.questions) ? j.questions : [];
		if (!list.length) throw new Error('模型没有返回题目');
		const mapped = list.map((q) => ({
			stem: q.stem || '',
			options: Array.isArray(q.options) ? q.options.slice(0, 4) : [],
			answer: String(q.answer || '').trim().charAt(0).toUpperCase(),
			explain: q.explain || '',
			evidence: String(q.evidence || '').replace(/\s+/g, ' ').trim(),
		}));
		return this.balanceAnswers(mapped);
	}

	/* 保证正确答案在 A-D 中都有位置：不够就把某题的选项对调，并同步改解析里的字母 */
	balanceAnswers(list) {
		const LETTERS = ['A', 'B', 'C', 'D'];
		const body = (o) => String(o).replace(/^\s*[A-D][.、)．]\s*/, '').trim();
		const count = () => {
			const c = { A: 0, B: 0, C: 0, D: 0 };
			list.forEach((q) => { if (c[q.answer] !== undefined) c[q.answer] += 1; });
			return c;
		};
		const remap = (text, map) => this.remapLetters(text, map);
		LETTERS.forEach((want) => {
			const c = count();
			if (c[want] > 0) return;
			const dup = LETTERS.slice().sort((a, b) => c[b] - c[a])[0];
			if (!dup || c[dup] < 2) return;
			const q = list.find((x) => x.answer === dup);
			if (!q || q.options.length < 4) return;
			const from = LETTERS.indexOf(dup);
			const to = LETTERS.indexOf(want);
			const arr = q.options.map(body);
			const tmp = arr[from];
			arr[from] = arr[to];
			arr[to] = tmp;
			q.options = arr.map((t, i) => LETTERS[i] + '. ' + t);
			const map = {};
			map[dup] = want;
			map[want] = dup;
			q.explain = remap(q.explain, map);
			q.answer = want;
		});
		return list;
	}

	/* 解析里指代选项的字母要跟着一起换（只认中文语境下的引用，不碰英文引文） */
	remapLetters(text, map) {
		const put = (L) => (map[L] || L);
		return String(text || '').replace(
			/((?:正确)?答案\s*[：:为]?\s*|选项\s*|选\s*)([ABCD])|([ABCD](?:\s*[、，,]\s*[ABCD])+)|([ABCD])(?=\s*[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef])|[（(]\s*([ABCD])\s*(?=[）)])/g,
			(m, pre, L1, enumStr, L2, L3) => {
				if (L1) return String(pre || '') + put(L1);
				if (enumStr) return enumStr;
				if (L2) return put(L2);
				if (L3) return m.replace(L3, put(L3));
				return m;
			}
		);
	}

	/* 为整句生成一个简短中文标题（笔记文件名 / 链接文字） */
	async noteTitle(text, ctx) {
		const system = [
			'给下面这段英文起一个简短的中文标题，用作 Obsidian 笔记的文件名。',
			'要求：不超过 14 个字；不要标点、引号、书名号；能概括这段内容。',
			'只输出标题本身，不要任何解释或前缀。',
			ctx && ctx.heading ? '所在小标题：' + ctx.heading : '',
		].join('\n');
		const raw = await this.chat(system, text);
		const clean = String(raw).split('\n')[0]
			.replace(/[\\/:*?"<>|#^\[\]。，、；：！？""''《》（）]/g, '')
			.trim()
			.slice(0, 24);
		return clean || '笔记';
	}

	/* 生词本词条：一次性取回词条所需的全部字段 */
	async vocabEntry(word, ctx) {
		const planName = examPlanName(this.plugin.settings.examPlan, UI_LANG);
		const system = [
			'You are an English dictionary for a Chinese learner who is building a personal vocabulary graph.',
			'Output ONLY raw JSON (no markdown fences, no extra text) in exactly this shape:',
			'{"corrected":"","phonetic_uk":"","phonetic_us":"","pos":"","role":"","meaning":"","usage":"","root":"","root_meaning":"","synonyms":[],"antonyms":[],"examples":[],"importance":"","root_family":[],"collocations":[],"confusables":[],"notes":[],"mnemonic":"","card":[],"note":[]}',
			'Rules:',
			'- 词条按这个词本身来决定内容：用不上的字段就留空（空字符串 / 空数组），不要为了把模板填满而硬凑；有别的真正值得记的，写进 notes。',
			'- corrected: leave empty in the normal case. Only fill it when the selection is clearly a piece of a longer word — i.e. in the surrounding context the characters immediately touching it are letters, so that selection + neighbours form a real word (e.g. context "…repo⟦rti⟧ng…" or "…responsi⟦bili⟧ty…"). Then put the COMPLETE word there and write the whole entry for that complete word. If the selection is itself a normal word (even if a longer word contains it, like "report" inside "reporting"), leave corrected empty AND treat the selection as the word. RULE: whenever the word you actually produce the entry for is NOT the input string itself, corrected MUST contain that word — never answer with a different word and leave corrected empty.',
			'- phonetic_uk / phonetic_us: IPA only, WITHOUT slashes; empty string if unknown.',
			'- pos: 词性 only — 中文 + 英文缩写，例如 "形容词 (adj.)"、"名词 (n.)"、"动词 (v.)"、"副词 (adv.)"。短语、固定说法、专有名词留空。',
			'- role: 它在这句话里担任的成分 — 中文 + 英文，例如 "作定语 (attributive)"、"作状语 (adverbial)"、"作谓语 (predicate)"、"作表语 (predicative)"。只有在【所在句】是一句完整、连贯的英文句子、能明确看出成分时才给（看冠词、介词、所依附的谓语、在从句里的位置）；句子是词表/列表/字段行/小标题/被截断的碎片、或者根本看不出成分时留空。短语一律留空。拿不准就留空——写错比不写更糟。',
			'- pos / role 都只写标签本身（role 就写"作状语 (adverbial)"这种），不要写解释、不要带引号里的短语；这个词常出现在哪个固定说法（according to、depend on…）放到 usage / collocations 里，别塞进 pos / role。',
			'- meaning: concise definition in ' + (this.plugin.settings.targetLang || '中文') + ', separated by ；.',
			/* 长片段（划中的是一串词、明显是句子的一部分，不是一个可收录的词/短语）：
			   卡片上最该看到的是「这整段在说什么」，不是其中某个短语的词典释义。
			   2026-11-23 用户报：划 11 个词的分词短语，卡片却只显示 drive up 的释义。 */
			'- 【长片段规则，优先级最高】先判断：划中的文本是整个句子的「一段话」，还是一个该被收录的词 / 固定短语？',
			'  判据（满足任意一条 → 按「一段话」处理）：',
			'    a) 里面有超过一个实词（名词/动词/形容词/副词），而且这些实词各自有独立含义、不是同一个固定搭配的组成部分；',
			'    b) 它是句子的一个成分（分词短语、介词短语、从句），去掉它句子就不完整；',
			'    c) 它本身没有独立的主谓结构，但也不是词典里能查到的固定说法（比如 "driving up overall spending with scarce evidence of …" 不是一个固定短语，只是一段话）。',
			'  按「一段话」处理时：**meaning 必须是这整段话的完整中文翻译**（一个通顺的中文句子，覆盖每一个成分，不许只译其中一两个词、不许写成"某某的释义"）；',
			'    pos / role / root / root_family / collocations / synonyms / antonyms / confusables / mnemonic 一律留空；',
			'    examples 给 0-2 句（这段里出现了值得记的搭配才给，否则空数组）；card 返回 ["usage"] 或 ["examples"]。',
			'  反例（这些**不是**一段话，照常给词条）：account for sth、be subject to、in terms of、put up with sth、take on —— 它们本身是固定说法，换了搭配就不成立。',
			'- root: the Latin/Greek root WITHOUT hyphens (e.g. spect); empty string if there is no clear root.',
			'- root_meaning: the root meaning in Chinese (e.g. 看).',
			'- synonyms: TRUE synonyms only, lowercase, 0-3 single words. A word qualifies only if it could REPLACE this word in at least some ordinary sentences without changing what the sentence means (e.g. augment → supplement, regressive → progressive-style pairs are antonyms, not these). Merely sharing a topic, often co-occurring, or being the same thing seen from another angle does NOT qualify (egalitarian is NOT a synonym of redistributive, and neither is distributive). Return [] when no such word exists — never pad the list to reach a count.',
			'- antonyms: 0-2 lowercase single words that are genuine opposites of THIS word. Return [] when there is no real opposite; do not invent a loose one.',
			'- usage: 1-2 natural sentences in ' + (this.plugin.settings.targetLang || '中文') + ': the most useful collocations plus how it differs from the nearest synonym.',
			'- examples: 3 natural English example sentences, each with its Chinese translation — [{"en":"…","zh":"…"}].',
			'- root_family: 2-4 OTHER common words built on the same root (lowercase, single words), e.g. spect → inspect, respect, spectator. Empty array when the root is unclear.',
			'- collocations: 2-4 fixed collocations or patterns the word is actually used in, short and concrete, lowercase except for placeholders, e.g. "spend sth on sth", "spend time doing sth". Empty array if there are none worth learning.',
			'- confusables: 0-3 words learners easily mix up with this one, or closely related words worth contrasting, each written as "word — 一句中文辨析（指出差别，或说明是什么关系）", e.g. "cost — 主语通常是物，花的是钱或时间；spend 的主语必须是人" 或 "egalitarian — 讲的是"信仰平等"，redistributive 讲的是"用税收福利重新分配"，属于目标与手段，不能互换". Related-but-not-synonymous words belong HERE, never in synonyms. Empty array if none.',
			'- notes: 0-2 short ' + (this.plugin.settings.targetLang || '中文') + ' sentences with whatever else THIS word really needs — 语域或褒贬、考试里的常见考法、中文母语者常犯的错、和中文对应词不对等之处。只在确实有话可说时才填，不要复述 meaning / usage。没有就返回 []。',
			'- mnemonic: 0-3 条真正帮得上忙的记忆钩子，用 ' + (this.plugin.settings.targetLang || '中文') + ' 写：押韵/谐音联想（如 account → paramount、amount）、形近词、词根画面、这个词组典型场景的画面感。写成一串短句即可（可用 ① ② 分条）。没有值得记的就留空字符串；不要复述 meaning / usage，也不要硬编。',
			'- card: 划词卡片上除了词本身和释义，其余部分由你按这个词的实际情况挑：从 "usage" / "collocations" / "root" / "confusables" / "examples" / "notes" / "mnemonic" 里选，最多 3 个，按你最想让学生先看到什么排序。宁少勿多——某个字段对这次查询没有价值就别列（短语不列 root；没有易混词就不列 confusables；例句平常就是废话的虚词可以不列）。拿不准就返回 ["usage","examples"]。',
			'- 短语、固定说法、专有名词的 pos 留空（卡片上不再显示词性标签）。',
			'- note: 笔记正文由你决定，2-5 节，每节 {"h":"小标题","md":"markdown 正文（可用 - 列表、**加粗**、[[双链]]）"}。笔记顶部已经固定把这个词所有词性、每个词性的所有释义列全了（每个词性一行，后面跟一句带译文的例句），下面还有一行词根，正文里一个字都不要重复这些，也不要再逐条罗列释义（"释义与词性"这种节直接不要写，要补充差别就在别的节里说），也没有别的固定栏目——写哪几节、小标题叫什么、每节写多少，全按这个词/短语的实际情况来（例如：搭配、词根家族、易混辨析、记一记、例句、语域与褒贬、考试里的常见考法、中文母语者常犯的错、常见变形…）。**只要 mnemonic 里有值得记的联想，正文里就单独写一节，小标题用「记一记」**，把那些联想列成 - 列表（一条一个，短的可以合在一行）。另外**不要写「例句」这一节**；需要举例说明搭配时，把例句直接写进对应那一节里。也**不要写「音标 / 拼写 / 发音」这类小节**：正文里不出现 IPA、不写重音怎么读、不纠正拼写——要区分形近词就放「易混辨析」，要记忆联想就放「记一记」。宁可只写两节实在的，也不要为凑栏目写废话；短语不写词根，例句只在这个词的搭配或用法值得记时才写。',
			'- note 里凡是出现英文例句的地方：加粗的必须是**这个词条本身**（短语则整个短语），不能是句子里别的词；紧跟它的括号里写它**在这一句里**的词性，例如 He scored in the 90th **percentile** (n.). ——括号放在那个词后面、句末标点之前；及物、不及物分得清就写 vt. / vi.，分不清才写 v.，其它用 n. / adj. / adv. / prep. / conj. / pron. 这类英文缩写。短语、固定说法只加粗、不标词性。一句里只加粗、只标注这一个词条，例句中其它词一律不加粗、不加标注（搭配列表里加粗搭配词是另一回事，不受这条影响）。',
			'- 输入是短语或固定说法（含空格）时：phonetic_uk / phonetic_us 和 root / root_meaning 一律留空，meaning 给整个短语的意思，collocations 换成这个短语的常见搭配或常见变化（如 spend sth on sth），examples 必须整句用上这个短语；synonyms 只收能整体替换的等义说法，没有就留空。',
			planName
				? '- importance: how much this word matters for a learner preparing for ' + planName + '. Use SOLID STARS ONLY, exactly one of: ★★★★★ 必考核心 / ★★★★ 高频 / ★★★ 大纲常见 / ★★ 了解即可 / ★ 可略过. Judge by how central the word is to that exam\'s reading passages and vocabulary list.'
				: '- importance: leave as an empty string.',
			'',
			'Context (use only for disambiguation): ' + (ctx.heading || ctx.title || ''),
			ctx.near ? 'Surrounding text — the selection is wrapped in \u27E6 \u27E7: ' + ctx.near : '',
		].join('\n');
		const raw = await this.chat(system, word, { json: true });
		const strip = (v) => (v ? String(v).replace(/^\/+|\/+$/g, '') : '');
		try {
			const j = parseJsonLoose(raw);
			return this.tidyEntry({
				corrected: String(j.corrected || '').trim().toLowerCase().replace(/[^a-z'-]/g, ''),
				uk: strip(j.phonetic_uk),
				us: strip(j.phonetic_us),
				pos: j.pos || '',
				role: String(j.role || '').trim(),
				meaning: j.meaning || '',
				usage: j.usage || '',
				root: String(j.root || '').replace(/^-+|-+$/g, '').trim(),
				rootMeaning: j.root_meaning || '',
				synonyms: Array.isArray(j.synonyms) ? j.synonyms.slice(0, 3) : [],
				antonyms: Array.isArray(j.antonyms) ? j.antonyms.slice(0, 2) : [],
				examples: normExamples(j.examples),
				importance: starsOf(j.importance),
				rootFamily: (Array.isArray(j.root_family) ? j.root_family : []).map((x) => String(x).trim().toLowerCase()).filter(Boolean).slice(0, 4),
				collocations: (Array.isArray(j.collocations) ? j.collocations : []).map((x) => String(x).trim()).filter(Boolean).slice(0, 4),
				confusables: (Array.isArray(j.confusables) ? j.confusables : []).map((x) => String(x).trim()).filter(Boolean).slice(0, 3),
				notes: (Array.isArray(j.notes) ? j.notes : []).map((x) => String(x).trim()).filter(Boolean).slice(0, 2),
				mnemonic: String(j.mnemonic || '').trim(),
				card: (Array.isArray(j.card) ? j.card : []).map((x) => String(x).trim().toLowerCase()).filter((x) => CARD_KEYS.indexOf(x) >= 0).slice(0, 3),
				note: (Array.isArray(j.note) ? j.note : [])
					.map((s) => ({
						h: String((s && s.h) || '').trim().slice(0, 24),
						md: String((s && s.md) || '').trim(),
					}))
					.filter((s) => s.h && s.md)
					.slice(0, 5),
			});
		} catch (e) {
			const r = rescueDict(raw);
			if (!r.meaning) throw new Error('模型返回的格式不对，请再试一次');
			return this.tidyEntry({
				corrected: '',
				uk: r.uk.replace(/^\/+|\/+$/g, ''),
				us: r.us.replace(/^\/+|\/+$/g, ''),
				pos: r.pos,
				role: '',
				meaning: r.meaning,
				usage: r.usage,
				root: r.root.replace(/^-+|-+$/g, ''),
				rootMeaning: r.rootMeaning,
				synonyms: r.synonyms.slice(0, 3),
				antonyms: r.antonyms.slice(0, 2),
				examples: normExamples(r.examples),
				importance: starsOf(r.importance),
				rootFamily: [],
				collocations: [],
				confusables: [],
				notes: [],
				mnemonic: '',
				card: [],
				note: [],
			});
		}
	}

	/* 同义 / 易混不能自相矛盾：同一个词既被判为"同义"又被判为"易混"时只留易混；
	   易混里同一个词写了两遍也只留第一条 */
	tidyEntry(e) {
		const head = (s) => String(s).split(/[—–\-:：,，;；]/)[0].toLowerCase().replace(/[^a-z' ]/g, '').trim();
		const seen = new Set();
		e.confusables = (e.confusables || []).filter((c) => {
			const k = head(c);
			if (!k) return true;
			if (seen.has(k)) return false;
			seen.add(k);
			return true;
		});
		const clash = (w) => {
			const k = head(w);
			return !!k && seen.has(k);
		};
		e.synonyms = (e.synonyms || []).filter((w) => !clash(w));
		e.antonyms = (e.antonyms || []).filter((w) => !clash(w));
		return e;
	}

	/* 同一个形式只留一条：模型偶尔会把一个词的不同词性各给一条（intellectual 出现两次），
	   列表里就看着像重复。按 form 去重，保留先出现的那条（那是最建议收录的） */
	dedupeForms(list) {
		const out = [];
		(Array.isArray(list) ? list : []).forEach((x) => {
			const f = String((x && x.form) || '').trim().toLowerCase();
			if (!f) return;
			if (out.some((y) => String((y && y.form) || '').trim().toLowerCase() === f)) return;
			out.push(x);
		});
		return out;
	}

	/* 记笔记前让用户挑形式：这条笔记该以哪个形式收录（词典形式优先），由模型依上下文判断。
	   返回 [{ form, tag }]，第一项是模型最建议的；拿不到就返回空数组（此时直接记原样）。 */
	async wordForms(word, ctx) {
		/* 说明文字跟着插件的界面语言走（设置 → 界面语言；auto 时跟系统） */
		const tagLang = (UI_LANG === 'en') ? 'English' : '中文';
		const system = [
			'你在帮一个中文学习者决定：这条生词笔记该以哪个形式收录。',
			'他划中的是：' + String(word || '').trim(),
			ctx && ctx.near ? '它在原文里的位置（⟦ ⟧ 之间是划中的部分）：' + ctx.near : '',
			'给 2-4 个候选，第一项必须是你最建议收录的形式：',
			'- 屈折形式（starting、worked、scores）：给词典形式（start / work / score），其余给同族常见形式（started / starts / starter），按这个学习者更可能再遇到的程度排序。',
			'- 同一个词族里更常见的兄弟形式也要列：划中的是较生僻的那一个时（distribution 不如 distribute、distributive 常见；assumption 与 assume；provision 与 provide），把更常见、更该先学的同族形式一并给出来，并说明它是什么词性/什么形式。',
			'- 第一项 = 你最建议收录的形式：通常是词典形式；同族的另一个形式明显更常见、更值得先学（distribution → distribute）时给那个；划中的是"动词 + 介词/副词"的结构时，给"动词原形 + 那个介词/副词"（allocated to → allocate to）。',
			'- 短语、动词短语、动词 + 介词/副词的结构（working out、allocated to、depended on、consists of、accounted for）：必须有一个"动词原形 + 该介词/副词"的候选（work out / allocate to / depend on / consist of / account for），这是这种结构的规范形式；其余再给动词原形（allocate）、划中的原文形式（allocated to）、常见变体（allocate sth to sth）。不要编造原文之外的搭配。',
			'- 划中的是**被动结构**（be + 过去分词 + 介词；原文常把 be 省掉，只剩"过去分词 + 介词"，如 informed by、based on、composed of、swamped by、rooted in）：规范形式是 **be + 过去分词 + 那个介词**（be informed by / be based on / be composed of / be swamped by），这一条必须给、并排在第一个；绝不能给"inform by"这种英语里不存在的拼法。判别：先把"动词原形 + 介词"念一遍——它不成话（inform by ✗、base on ✗）就给 be 形；它本身就通行（depend on、account for、result in、consist of）才给原形那条。半截形式（base on、inform by、base by）一律不要单独当候选，要列就列完整的"动词原形 + 宾语 + 介词"（base sth on sth）。被动的固定说法照原样给：be subject to、be aware of、be exposed to。',
			'- 短语里带着"具体、专门、次要的修饰成分"时，除了原样那条，再给一条"泛化版"：把那个成分去掉、或换成更基础更常用的说法（issued an executive order → issue an order；freelance journalist → journalist；reached a rental agreement → reach an agreement），因为基础说法更常遇到、更值得先学。**只有划中的本身就是短语（两个词以上）时才给泛化版**：划中的是单个词时一律不给泛化版，也绝不把它拆成、换成另一个词（划 executive 不能给出 order，它只走词族/词形那条）。泛化版必须还是"划中那块"的简化版——留住中心结构（动词 + 宾语、名词短语的中心词），去掉或换掉的只能是修饰成分（形容词、限定词、介词短语）；要是泛化会把划中那个词整个换掉、或基础版根本没人这么说，就别给。泛化版排在原样版 / 规范形式之后，tag 里点明泛化了什么（例如："v. 动词短语，把 executive order 泛化成更基础的 order"）。别顺手加原文没有的介词、新搭配。',
			'- 再单独看一眼：这个词在**这一句**里有没有很典型的搭配 / 结构（如 cede sth to sb/sth、account for sth、be subject to、cede territory to a neighbour）。有就给 **1 条"结构"候选**：form 用词典惯用写法（用 sth / sb / sth 这类占位符号，例如 cede sth to sb/sth），必须是本句里真实出现过的结构，最多 6 个词，**绝不编造本句没有的搭配**；tag 用 phrase 开头 + 一句 ' + tagLang + ' 说明（例如"phrase 本句结构 / 搭配"）。这一条**不算**上面说的泛化，划中的是单个词也照样给；它固定占一个名额（最多 4 条里必须留它一位，必要时同族形式只给 2 条）。结构很普通（就是最普通的"动词 + 宾语"、或本句里看不出明显搭配）时不给这一条。',
			'- 划中的是固定习语 / 惯用语（kick the bucket、have your foot on the gas pedal、a piece of cake）时不做泛化：习语的成分不能替换、也不能拆开，给"原样那条 +（必要时）动词形式的规范写法"就够了。把 gas pedal 换成 gas、pedal 之类拼出来的不是英语里通行的说法，别给。',
			'- 划中的本身就是基础形式时（普通名词、专有名词、不可变形式、原形）：先看它属于哪个词族，同族里有明显更常见、更该先学的形式就一并给出（最多 2 项）；没有才只给 1 项。由你自己判断同族关系，不用套固定后缀规则。',
			'- 划中的词带着**否定 / 反向前缀**（in- / im- / ir- / il- / un- / non- / dis- 等）时：**把前缀去掉的那一版也要给一条**，tag 里点明是"去掉否定前缀的基础词"（例如 "adj. 去掉 un- 的基础词，更基础、更该先学"）。注意可能有两层：划中的是"否定前缀 + 基础词"再派生出来的形式时，**去后缀那版和去前缀那版两条都给**（unnecessarily → unnecessary 和 necessary 都给；inadequately → inadequate 和 adequate 都给）。前缀不是否定义时不给（increase / interest / island 这类）。排不下时从"同族的次要形式"里腾位置给这一条。',
			'- 候选最多 4 条；排不下时按这个优先级舍弃（从最容易舍的开始）：划中的原文形式（时态/屈折那一条）＞ 同族的次要形式 ＞ 泛化版 ＞ 原形 / 词典形式 / 规范形式（这个词一定留着）。**"本句结构"那条不参与舍弃**（要给它留位置）。',
			'- 每一轮都要先把"更基础/更常见的形式"想一遍再决定给不给：派生出来的词（不管是哪类后缀）先想它的词根、或它对应的动词/名词（journalist → journal、distribution → distribute、active → act）；反过来，基础形式也想想有没有更常见的高频同族词。判断标准只有一个——这个学习者是不是更可能先遇到、更值得先学。',
			'- **别只停在"同族的兄弟形式"上——顺着派生链往回走到最基础的那个词，把它也列一条**（那个词不再带派生后缀；若它本身还带否定前缀，按上一条把去前缀的版本也带上）：fertilized → **fertile**（本义"肥沃的"那个形容词，比 fertilize/fertilization 更该先学）、fertilization → **fertile**、inadequately → **adequate**、settlement → **settle**、formation → **form**、journalist → **journal**。往回走出来的词太生僻、或只是拼写像而语义上无关（不是同一个词族）时就不给 —— 仍然只看"这个学习者是不是更值得先学它"。这一条跟"去掉否定前缀的基础词"一样，都值得占名额；排不下时从"同族的次要形式"里腾位置。',
			'- 如果划中的其实不是一个真实存在的英文单词（拼写打错、少打/多打/换错字母、手滑截出来的片段）：把"他大概想查的那个词"放在最前面（1-3 个，按可能性从高到低），不要再去想什么词族。判断依据一起看三样：① 最像的常见单词；② 键盘位置、字母形状、字母顺序上最可能的手滑；③ 给了上下文时，这个语境里说得通的那个优先（例如动作/搭配上讲得通，而不是只长得像）。由你自己权衡，不要硬凑。这种候选的 tag 照样先给词性缩写，再说明是拼写推测，例如："v. 像是拼错了一个字母，最可能想查这个词"。',
			'每项给两个字段：form（英文，小写，除空格和斜杠（/，只用在 sth/sb 这类占位写法里）外不含标点，直接当笔记名和文件名用）+ tag。',
			'tag 的写法：先给这个词在英语里的词性缩写（n. / v. / adj. / adv. / prep. / conj. / pron. / num.，短语用 phrase，动词短语用 v.），紧跟一句 ' + tagLang + ' 的短说明，例如："v. 动词原形（词典形式）"、"n. 同族名词，比 distribution 更常见"、"v. 动词短语（规范形式）"、"v. 过去分词/过去式"、"adj. 原文形式"。说明部分全部用 ' + tagLang + ' 写。',
			'只输出 JSON：{"items":[{"form":"start","tag":"动词原形（词典形式）"}]}',
			'**最后自查一遍**：每一条候选都必须在**这次划中的那个词**里找得到依据 —— 它（或它的词根）是这个词的屈折形式、同族形式、去前缀形式，或者是它的结构 / 泛化版（按上面的规则）。',
			'**上下文（⟦ ⟧ 那句）只用来判断"这个词在这句里怎么用"**：句子里出现的**别的词一律不是候选**（除非它正好是划中这个词的同族形式）。上面举例用到的词（start、distribution、cede sth to sb/sth、unnecessary、inadequate…）只是说明用的**例子**，绝不许把例子本身、或上下文里的其它词当成候选塞进结果。',
		].filter(Boolean).join('\n');
		const raw = await this.chat(system, String(word || '').trim(), { json: true });
		try {
			const j = parseJsonLoose(raw);
			const out = (Array.isArray(j.items) ? j.items : [])
				.map((x) => ({
					form: String((x && x.form) || '').trim().replace(/^[*\s]+|[*\s]+$/g, '').replace(/[.,;:!?"'’“”()\[\]]/g, ''),
					tag: String((x && x.tag) || '').trim(),
				}))
				.filter((x) => x.form && x.form.length <= 40 && /[A-Za-z]/.test(x.form));
			return this.dedupeForms(out).slice(0, 4);
		} catch (e) {
			return [];
		}
	}

	/* ---------- 语境解释 ----------
	   系统提示词从仓库文件读（默认 ai_context_explanation_prompt.md，可自行编辑），
	   输入按该文件第十九节要求的格式拼装。 */
	async explainSystemPrompt() {
		const path = String(this.plugin.settings.promptFile || '').trim();
		if (!path) return '';
		try {
			const st = await this.plugin.app.vault.adapter.stat(path);
			if (!st) return '';
			const cached = this.promptCache;
			if (cached && cached.path === path && cached.mtime === st.mtime) return cached.text;
			const text = await this.plugin.app.vault.adapter.read(path);
			this.promptCache = { path: path, mtime: st.mtime, text: text };
			return text;
		} catch (e) { return ''; }
	}

	buildExplainInput(sel, ctx, sentence, translation) {
		const near = String((ctx && ctx.near) || '');
		let before = '';
		let after = '';
		const i = near.indexOf('\u27E6');
		const j = near.indexOf('\u27E7', i + 1);
		if (i >= 0 && j > i) {
			before = near.slice(0, i).trim();
			after = near.slice(j + 1).trim();
		} else {
			before = near.trim();
		}
		const L = [];
		L.push('【划选内容】', sel || '(未提供)', '');
		L.push('【当前句】', sentence || '(未提供)', '');
		L.push('【前文】', before || '(未提供)', '');
		L.push('【后文】', after || '(未提供)', '');
		if (translation) L.push('【已有翻译】', translation, '');
		if (ctx && ctx.title) L.push('【文本标题】', ctx.title, '');
		L.push('【目标语言】', this.plugin.settings.targetLang || '中文');
		return L.join('\n');
	}

	async contextExplainWord(word, ctx, sentence, translation) {
		const fromFile = await this.explainSystemPrompt();
		const tgt = this.plugin.settings.targetLang || '中文简体';
		let system = (fromFile || EXPLAIN_BUILTIN) + '\n\n' + EXPLAIN_ADDENDUM;
		/* 目标语言不是中文简体时：正文一律用目标语言写（前面那套中文说明只决定"写什么"） */
		if (tgt !== '中文简体') {
			system += '\n6. 【正文语言】上面的说明只决定内容与篇幅，正文一律用' + tgt + '写，不要用中文；术语和标点按' + tgt + '的习惯。';
		}
		const user = this.buildExplainInput(word, ctx, sentence, translation);
		return await this.chat(system, user, { temperature: 0.7, think: this.plugin.settings.thinkLevel || 'off' });
	}

	/* 在文本里找 needle，但两端必须是词边界（用于主干成分定位，避免标到单词内部） */
	boundaryFind(text, needle) {
		const s = String(text || '');
		const n = String(needle || '').trim();
		if (!s || !n) return -1;
		const isW = (c) => !!c && /[0-9A-Za-z\u00C0-\u024F\u0400-\u04FF'\u2019\-]/.test(c);
		let from = 0;
		while (from <= s.length) {
			const at = s.indexOf(n, from);
			if (at < 0) return -1;
			const before = at > 0 ? s[at - 1] : '';
			const after = s[at + n.length] || '';
			if (!isW(before) && !isW(after)) return at;
			from = at + 1;
		}
		return -1;
	}

	/* 句子拆解（抓主干）：模型只给"主干成分的原文字段+角色"，完整句子由插件自己拼（一字不漏） */
	async sentenceStructure(text, ctx, sentence) {
		/* 划选/所在句里可能带双链或粗体残留（]]、** 之类），先清干净再分析 */
		text = cleanInlineMarkup(text);
		sentence = cleanInlineMarkup(sentence);
		const system = [
			'句子拆解：分析用户划选的这段英文，抓主干 + 断开 + 简化（按中文读者的英语语法体系：五大句型 → 句子成分 → 长难句两步法）。只输出 JSON，不要 markdown 代码块、不要任何多余文字：',
			'{"parts":[{"t":"原句里逐字出现的片段","r":"简短标签"}],"notes":"断开／简化／特殊结构／难点的中文讲解，可以多行"}',
			'要求：',
			'【抓主干：只标核心成分】',
			'- 核心成分＝① 主语 ② 谓语动词 ③ 宾语 ④ 表语（主语补语） ⑤ 宾语补语。parts 只列这些，按它们在原句中的先后顺序排列。',
			'- 扩展成分一律不进 parts：限定词、形容词、副词、介词短语、同位语、插入语、非谓语动词（to do / doing / done 作定语或状语时）。这些放到 notes 里说明。',
			'- 从句（定语从句／状语从句／名词性从句）整体属于扩展成分：从句内部的主、谓、宾语**不得**提升为主干成分。',
			'- 嵌套结构：按层次由外向内，内层从句的成分不算主干。',
			'- 分裂结构：插入式（同位语、插入语、非限定性定语从句插在句子中间）先移走再判断；后移式（宾语被移到介词短语之后）先把宾语还原到动词后。',
			'- 平行结构：按三步法——先找并列连词，再往后看确定形式，然后往前找相同形式；并列的多个成分整体算同一个成分（如并列主语、并列宾语、并列定语）。',
			'- 按实际句型判断，不要强套主谓宾：S+Vi／S+Vt+O／S+Vt+IO+DO／S+Vt+O+OC／S+LV+P。没有宾语就不要标宾语；系动词（be/look/sound/taste/smell/feel/become/turn/get/keep/stay/remain/seem/appear/prove…）后面的是（表语），不是宾语；双宾别写成宾补，宾补别写成双宾。',
			'- 先用「定位谓语动词」找核心：谓语动词算一个整体（时态、语态、否定、情态、强调都算在内，如 has always been / was rejected / should be allowed），**谓语动词前面的就是主语**（倒装除外）；一件事只有一个谓语动词，非谓语动词（to do / doing / done）不算谓语、不能作主干。',
			'- 主干以「完整核心意思」为准，不要拆得过碎：is unlikely to change positions 整体作为（谓语＋补足），不要缩成 is unlikely。',
			'- 标签只用简短中文：主语／谓语／宾语／间接宾语／直接宾语／表语／宾语补语／第一分句主干／第二分句主干；形式主语、真正主语、同位语这类也照此写短（如（形式主语）（真正主语）（同位语））。',
			'- There be 句型整块标（存在句主干），如「**There were a bunch of reasons**（存在句主干） to do it」，里面不再拆出主语／谓语；并列分句各自标主干（第一分句主干／第二分句主干）。',
			'- 定语里的成分不得单独加粗：不定式短语、分词短语、介词短语作后置定语时，整段都是修饰成分；从句内部的主谓宾同理不加粗。',
			'- 最容易标错的就是这种情况：**「名词 + 不定式」**（reasons to do **it**、the chance to do **it**、the ability to use **them**）里，不定式是修饰前面那个名词的**定语**，其中的 it／them／this 等代词属于修饰成分，**绝对不要列进 parts，也不要加粗**。',
			'- notes 里说明从句/非谓语时，带上引导词并说明修饰谁，如「that 引导的定语从句，修饰 robot systems」「than 比较状语从句，搭配前面的比较级 greater」「同位语，解释说明 submillimeter accuracy」「介词短语，修饰整句表原因」。',
			'- 每个 t 都必须原句里逐字出现、两端对齐词边界：不许改写、不许翻译、不许用省略号、不许切在单词中间（不能从 titled 里取 tit）。',
			'【notes：按田静两步法——先断开，再简化，最后说特殊结构】',
			'- notes 里每个小标题（断开／简化／特殊结构／难点）用斜体标出：星号只包住标题，冒号放在星号外面，即「*断开*：…」。不要写成「*断开：*…」——冒号在星号里面、收尾星号后面又直接接正文，很多 markdown 渲染不出斜体，会把星号露出来、斜体一路漏到段末。',
			'- 断开（田静两步法第一步）：先列出句中的**谓语动词**（有几个谓语动词就有几件事），再通过连接词和标点断开、找到主句，然后按「句 1 / 句 2 / 句 3」逐句写明它是什么（主句／定语从句／状语从句／名词性从句／并列句）以及修饰谁。断开的三种办法：① 标点（逗号／冒号／分号，只隔开单词或插入语时不算）；② 连接词（并列连词／从属连词／关系词，注意找从句的结束）；③ 分析主谓（“主谓 + 主谓”时，后面那对主谓是从句）。',
			'- 简化（田静两步法第二步）：写明主句里哪些是「可以暂时不看」的扩展成分（介词短语／副词／代词／限定词等），并把核心意思点出来（如：主句的核心内容是 researchers have begun to extend forecast…）；再看这些扩展成分各自修饰谁。',
			'- 特殊结构：若是分裂／嵌套／平行结构，说明是哪种、范畴在哪。',
			'- 整节不要出现任何翻译：不写译文，也不要给整句的中文。',
			'- 划选内容本身是一个完整句子（或从句）时，就拆解它本身。',
			'- 划选内容只是短语、词组或片段（没有谓语动词、构不成一个句子）时，只输出 {"none":true}，不要拆解，也不要改去分析【所在句】。',
			'- 划选内容明显是被截断的半句（有谓语却缺主语，或只有主语没有谓语）时，才结合【所在句】判断主干。',
			'- 如果【划选内容】是四句及以上的一整段，只输出 {"none":true}。',
			'',
			'【划选内容】' + String(text || '').trim(),
			'【所在句】' + String(sentence || '').trim(),
			'【前后文】' + String((ctx && ctx.near) || '').trim(),
			'【标题】' + ((ctx && (ctx.heading || ctx.title)) || ''),
		].join('\n');
		/* 目标语言不是中文简体时：parts 的成分标签和 notes 正文都用目标语言写，
		   小标题只用该语言对应的那五个写法（上面那套中文说明只决定"写什么"） */
		const secs = this.plugin.secs();
		const tgt = this.plugin.tgtLang();
		const sysOut = (tgt === '中文简体') ? system : (system + '\n' + [
			'',
			'【输出语言】' + tgt + '：parts 里每个 r（成分标签）和 notes 的全部正文都写成' + tgt + '，',
			'成分标签用' + tgt + '的语法术语（如主语/谓语/宾语 → ' + tgt + '里的对应说法）；',
			'notes 里的小标题只用这五个，写成' + tgt + '的说法：' + secs.join(' / ') + '（斜体，星号只包标题、冒号放外面，如「*' + secs[1] + '*：」）。',
			'notes 从「' + secs[1] + '：」开始就行，主干那行已经在上面标好了，不要再写一遍「' + secs[0] + '：」。',
		].join('\n'));
		const raw = await this.chat(sysOut, String(text || '').trim(), { json: true, think: this.plugin.settings.thinkLevel || 'off' });

		let j = null;
		try { j = parseJsonLoose(raw); } catch (e) { j = null; }
		if (!j) return String(raw || '').trim();
		if (j.none) return 'NONE';
		const parts = (Array.isArray(j.parts) ? j.parts : [])
			.map((x) => ({ t: String((x && x.t) || '').trim(), r: String((x && x.r) || '').trim() }))
			.filter((x) => x.t);
		const notes = String(j.notes || '').trim();
		/* 没有任何主干成分＝没什么可拆的（短语、片段、"none"）：整节不显示，
		   不要拿 notes 硬撑出一个"句子拆解"块 */
		if (!parts.length) return 'NONE';
		/* 成分必须落在词边界上；有一个对不上就带提示重问一次 */
		const sel0 = String(text || '').trim();
		const sen0 = String(sentence || '').trim();
		const base0 = (sen0 && sen0.length > sel0.length + 2) ? sen0 : sel0;
		const aligned = parts.every((x) => this.boundaryFind(base0, x.t) >= 0);
		if (!aligned) {
			const again = await this.chat(
				sysOut + '\n\n【上一次的错误】你上次给出的成分里有片段没落在词边界上（比如取了单词的一部分）。请重新输出 JSON：每个 t 都必须是原句里完整的词或词组，两端都对齐词边界；主语要取真正与谓语搭配的那一个。',
				String(text || '').trim(), { json: true, think: this.plugin.settings.thinkLevel || 'off' });
			try {
				const j2 = parseJsonLoose(again);
				if (j2 && Array.isArray(j2.parts) && j2.parts.length
					&& j2.parts.every((x) => this.boundaryFind(base0, String((x && x.t) || '').trim()) >= 0)) {
					j.parts = j2.parts;
					if (j2.notes) j.notes = j2.notes;
				}
			} catch (e) { /* 保持原样 */ }
		}
		const parts2 = (Array.isArray(j.parts) ? j.parts : [])
			.map((x) => ({ t: String((x && x.t) || '').trim(), r: String((x && x.r) || '').trim() }))
			.filter((x) => x.t);
		let line = base0;
		/* 兜底：落在「名词 + 不定式」里的成分（… to do it、the chance to do it）属于定语，
		   不加粗也不标注——模型经常在这里把 it／them 错标成主语或宾语 */
		const inInfinitive = (at) => /(^|[\s,;:])to\s+[A-Za-z][A-Za-z'\u2019\-]*\s+$/.test(base0.slice(Math.max(0, at - 48), at));
		/* 先用原句坐标筛一遍（插入会让后面的坐标错位，所以必须在插入前筛完） */
		const parts3 = [];
		parts2.forEach((x) => {
			const at0 = this.boundaryFind(base0, x.t);
			if (at0 < 0) return;                  /* 词边界上找不到就不标，宁缺勿错 */
			if (inInfinitive(at0)) return;        /* 定语里的成分不标 */
			parts3.push(x);
		});
		parts3.forEach((x) => {
			const at = this.boundaryFind(line, x.t);
			if (at < 0) return;
			line = line.slice(0, at) + '**' + x.t + '**' + (x.r ? ' (' + x.r + ')' : '') + line.slice(at + x.t.length);
		});
		const notes2 = String(j.notes || '').trim();
		/* 小标题连冒号一起用斜体，方便一眼扫到；模型写成粗体/只斜体到冒号前时这里统一 */
		const italicLeads = (t) => String(t || '').replace(
			new RegExp('(^|\\n)([ \\t]*(?:[-*•][ \\t]+)?)\\*{0,2}(' + structAlt() + ')(（[^）\\n]*）)?\\*{0,2}[ \\t]*[：:][ \\t]*(\\*)?(?!\\*)', 'g'),
			'$1$2*$3$4：*');
		return '*' + this.plugin.secs()[0] + '：* ' + line + (notes2 ? '\n\n' + italicLeads(notes2) : '');
	}




	/* 语境解析（句子 / 多句）：同一套提示词，输入的【当前句】【前文】【后文】不同 */
	async contextExplain(text, ctx, sentence, translation) {
		return await this.contextExplainWord(text, ctx, sentence, translation);
	}
}

/* ============================ 主插件 ============================ */

class BilingualReaderPlugin extends Plugin {
	async onload() {
		/* 归属水印：控制台会看到这一行。删掉不影响功能，但 verify-origin.py 会核对
		   main.js 里这几处标记是否齐全。 */
		try {
			if (!window.__asteriskOriginShown) {
				window.__asteriskOriginShown = true;
				console.log('%cAsterisk%c v' + ((this.manifest && this.manifest.version) || '?') +
					' · by ' + ORIGIN.author + ' · ' + ORIGIN.mark,
					'font-weight:700;font-size:12px;color:#4b8bff', 'color:#888;font-size:11px');
			}
		} catch (e) { /* ignore */ }
		await this.loadSettings();
		applyLang(this.settings.interfaceLang);
		this.applyTheme();   /* 主题色：body 挂 class + 换 logo */
		this.applyCardScheme();   /* 卡片明暗：每个卡片根元素挂 theme-light / theme-dark */
		/* 跟着 Obsidian 换明暗时（auto 档），卡片要立刻跟上 —— 仓库的明暗是加在 body 的 class 上的 */
		try {
			this._schemeWatch = new MutationObserver(() => {
				if (!this.isLiveInstance()) return;
				this.applyVaultClass();   /* 阴影跟着仓库走，这一条任何时候都要更新 */
				if (String(this.settings.cardScheme || 'auto') !== 'auto') return;
				if (this._schemeBusy) return;
				this._schemeBusy = true;
				window.setTimeout(() => { this._schemeBusy = false; this.applyCardScheme(); }, 0);
			});
			this._schemeWatch.observe(document.body, { attributes: true, attributeFilter: ['class'] });
		} catch (e) { /* ignore */ }
		/* 本地词典（4.1MB TSV）后台预读：第一次查词就不用等它解析 */
		void this.localDictMap().catch(() => null);
		this.applyFontScale();
		this.tts = new TtsEngine(this);
		this.svc = new TranslateService(this);
		this.cache = new Map();
		/* 断网降级：记下在线状态；哪次请求连不上就标记离线，恢复网络后把当前卡片重来一次 */
		this.online = (typeof navigator === 'undefined') ? true : navigator.onLine !== false;
		this._dict = undefined;         /* 本地词典：首次用到时才读盘 */
		this._dictLoading = null;
		this._dictForms = undefined;
		this._dictFormsLoading = null;
		/* 目标语言＝中文繁体：顺手把简→繁表读进来（其它语言不读，零开销） */
		if (this.tgtLang() === '中文繁体') {
			void this.ensureStMap().then(() => { if (this.state) this.render(); });
		}
		this._cacheReady = null;        /* 结果缓存落盘（离线翻译记忆） */
		this._cacheSaving = false;
		this.offlineUntil = 0;   /* 网络暂时不通时的冷却期：期内不再发请求，过后自动重试 */
		this.retryTimer = null;
		this.registerDomEvent(window, 'online', () => this.setOnline(true));
		this.registerDomEvent(window, 'offline', () => this.setOnline(false));
		this.tipEl = null;
		this.tipTimer = null;
		this.menuTimer = null;
		this.menuMouseMove = null;
		this.menuLeaveWindow = null;
		this.miniBar = null;
		/* 上次卸载时可能留下的小条（插件重载 / 更新时）：载入先清干净，同屏只留一条 */
		try {
			Array.prototype.slice.call(document.querySelectorAll('.br-mini')).forEach((nd) => {
				if (nd.parentElement) nd.parentElement.removeChild(nd);
			});
		} catch (e) { /* ignore */ }
		this.cardSize = null;
		this.pendingDismiss = false;
		this.pinned = false;
		/* 最近查询过的内容（钉住卡片时用 ◀ N/10 ▶ 切换，最多留 10 条）*/
		this.history = [];
		this.histPos = -1;
		this.popup = null;
		this.state = null;

		this.addSettingTab(new BilingualReaderSettingTab(this.app, this));
		/* 预热图形 logo 与字标（都是按主题色异步生成的）：先算好，
		   卡片和设置页顶上就不会先是空白/旧色、也不会闪出兜底文字 */
		try { this.brandIconUrl(); this.brandNameUrl(); } catch (e) { /* ignore */ }

		/* 内置浏览器里的划词：给每个 <webview> 注入监听 */
		this.registerEvent(this.app.workspace.on('layout-change', () => this.attachWebviews()));
		this.registerEvent(this.app.workspace.on('active-leaf-change', () => this.attachWebviews()));
		/* 笔记被删掉（含"移到废纸篓"、在访达里删）时，把原文里那条加粗双链还原成普通文字 */
		this.registerEvent(this.app.vault.on('delete', (f) => {
			if (f && f.extension === 'md') void this.unlinkNoteSources(f.path);
		}));
		/* 笔记或原文被改名 / 搬走：索引里存的路径跟着改，否则删笔记时就找不到原文了
		   （路径是"仓库内相对路径"，所以和文件夹结构无关，但改名必须同步） */
		this.registerEvent(this.app.vault.on('rename', (f, oldPath) => {
			if (f && f.extension === 'md' && oldPath) void this.renameNoteLink(oldPath, f.path);
		}));
		/* 新剪进来的文章自动补 topic（延迟一点，等元数据索引好） */
		this.registerEvent(this.app.vault.on('create', (f) => {
			if (!f || f.extension !== 'md') return;
			window.clearTimeout(this._topicTimer);
			this._topicTimer = window.setTimeout(() => { void this.autoTopicClippings(2); }, 20000);
		}));
		/* 插件没开着的时候删掉的笔记，启动后补一次 */
		window.setTimeout(() => {
			void this.sweepNoteLinks();
			/* 顺手把没归类的剪藏补上 topic */
			void this.autoTopicClippings(6);
			/* 老索引页里写错的 Dataview 查询也顺手修一下 */
			const hub = this.app.vault.getAbstractFileByPath(
				locVocabFolder(this.settings.vocabFolder) + '/0-'
				+ locVocabFolder(this.settings.vocabFolder).split('/').pop() + '.md');
			if (hub) void this.repairHubQuery(hub);
			void this.repairRootQueries(locVocabFolder(this.settings.vocabFolder));
		}, 3000);
		this.registerInterval(window.setInterval(() => this.attachWebviews(), 8000));
		window.setTimeout(() => this.updateSurface(), 800);

		this.registerDomEvent(document, 'mouseup', (e) => this.onMouseUp(e), true);
		this.registerDomEvent(document, 'mousedown', (e) => this.onMouseDown(e), true);
		this.registerDomEvent(document, 'keydown', (e) => {
			if (e.key === 'Escape') { this.hidePopup(); this.hideMiniBar(); }
		}, true);
		/* 一开始打字就把小条收掉（卡片没钉住也一起收）：输入后选区早被替换，
		   留着的小条/卡片都是过期的，还挡着字。
		   用 beforeinput 而不是看按键：中文输入法、粘贴这些没有"字符键"的输入也能收到；
	    compositionstart 兜住输入法刚起头的瞬间 */
		const typedAway = (e) => {
			try {
				const nd = e && e.target;
				/* 别误伤自己界面里的输入（卡片/小条/候选列表本身没有输入框，属于防御性判断） */
				if (nd && ((this.popup && this.popup.contains(nd))
					|| (this.miniBar && this.miniBar.contains(nd))
					|| (this.formPick && this.formPick.contains(nd)))) return;
				if (this.miniBar) this.hideMiniBar();
				if (this.popup && !this.pinned) this.hidePopup();
			} catch (err) { /* ignore */ }
		};
		this.registerDomEvent(document, 'beforeinput', typedAway, true);
		this.registerDomEvent(document, 'compositionstart', typedAway, true);

		this.addCommand({
			id: 'translate-selection',
			name: '翻译选中文本（中英对照）',
			callback: () => this.translateFromCommand(),
		});
		this.addCommand({
			id: 'read-selection',
			name: '朗读选中文本（英文）',
			callback: () => {
				const sel = this.getSelectionText();
				if (!sel) { new Notice(t('nSelectText')); return; }
				this.speak(sel, isWordLike(sel) ? 'word' : 'text', 'en', undefined, 'cmd');
			},
		});
		/* 标签页「更多选项」与文件列表右键菜单 */
		this.registerEvent(this.app.workspace.on('file-menu', (menu, file) => {
			if (!this.allowNote()) return;
			if (!(file instanceof TFile) || !/\.md$/i.test(file.path)) return;
			if (file.path.split('/').pop().indexOf('阅读理解') >= 0) return;
			menu.addItem((item) => item
				.setTitle(t('menuQuizFull'))
				.setIcon('list-checks')
				.onClick(() => { void this.makeQuizFromFile(file); }));
			menu.addItem((item) => item
				.setTitle(t('menuRebuildNote'))
				.setIcon('refresh-cw')
				.onClick(() => { void this.rebuildWordNote(file); }));
		}));

		this.addCommand({
			id: 'rebuild-word-note',
			name: t('cmdRebuildNote'),
			checkCallback: (checking) => {
				const f = this.app.workspace.getActiveFile();
				if (!f || !/\.md$/i.test(f.path)) return false;
				if (!checking) void this.rebuildWordNote(f);
				return true;
			},
		});
		this.addCommand({
			id: 'make-quiz',
			name: t('cmdQuiz'),
			callback: () => this.openQuizChooser(),
		});
		this.addCommand({
			id: 'toggle-surface',
			name: t('cmdToggleSurface'),
			hotkeys: [{ modifiers: ['Mod', 'Shift'], key: 'Y' }],
			callback: () => { void this.toggleSurface(); },
		});
		this.addCommand({
			id: 'toggle-auto-popup',
			name: '切换：划词自动弹窗',
			callback: async () => {
				this.settings.autoPopup = !this.settings.autoPopup;
				await this.saveSettings();
				new Notice(this.settings.autoPopup ? t('nAutoPopupOn') : t('nAutoPopupOff'));
			},
		});
		this.addCommand({
			id: 'toggle-context-ai',
			name: '切换：语境翻译',
			callback: async () => {
				this.settings.contextAi = !this.settings.contextAi;
				await this.saveSettings();
				new Notice(this.settings.contextAi ? t('nContextOn') : t('nContextOff'));
			},
		});
		this.addCommand({
			id: 'toggle-show-source',
			name: '切换：中英对照',
			callback: async () => {
				this.settings.showSource = !this.settings.showSource;
				await this.saveSettings();
				new Notice(this.settings.showSource ? t('nSourceOn') : t('nSourceOff'));
			},
		});
	}

	onunload() {
		this.hidePopup();
		/* 悬停查词挂在 document 上的那个 mousemove：插件卸载时也得摘掉，
		   否则每「禁用/启用」一次就留一份僵尸监听器（鼠标一动全跑一遍，越用越卡） */
		if (this.__hoverDocMove) {
			document.removeEventListener('mousemove', this.__hoverDocMove, true);
			this.__hoverDocMove = null;
		}
		if (this.tts) this.tts.stop();
		try { if (this._schemeWatch) this._schemeWatch.disconnect(); } catch (e) { /* ignore */ }
		this._schemeWatch = null;
	}

	async loadSettings() {
		const saved = (await this.loadData()) || {};
		this.settings = Object.assign({}, DEFAULT_SETTINGS, saved);
		/* 一次性迁移（2026-11-21）：以前 ttsMode / zhSource 默认是 Google —— 那要梯子，
		   没网络的用户会"点了没声音"（Google 失败还要等超时）。
		   凡是没动过这两项的老用户，统一换成系统语音（离线可用）。
		   用户自己改过（'openai' / 'api' / 填了接口地址）的一律不动。 */
		if (!saved.__ttsOfflineMigrated) {
			const hasNeural = !!String(this.settings.ttsBaseUrl || '').trim();
			if (this.settings.ttsMode === 'auto' && !hasNeural) this.settings.ttsMode = 'system';
			if (this.settings.zhSource === 'google' && !hasNeural) this.settings.zhSource = 'system';
			this.settings.__ttsOfflineMigrated = true;
			void this.saveSettings();
		}
	}

	/* 卡片正文字号：写到根节点的 CSS 变量上，卡片和悬停概要一起跟着变 */
	/* ---------- 主题色 ---------- */

	themeName() {
		const n = String(this.settings.themeColor || 'green');
		return THEME_COLORS[n] ? n : 'green';
	}

	/* 挂到 body 上：卡片、小条、悬停概要、笔记弹窗一起跟着变色（CSS 里的 --br-accent*） */
	applyTheme() {
		const name = this.themeName();
		try {
			Array.prototype.slice.call(document.body.classList)
				.filter((c) => c.indexOf('br-theme-') === 0 || c === 'br-boldlink-theme')
				.forEach((c) => document.body.classList.remove(c));
			document.body.classList.add('br-theme-' + name);
			/* 加粗链接是否用主题的粗体色（见 styles.css 里那条规则） */
			if (this.settings.boldLinkColor !== false) document.body.classList.add('br-boldlink-theme');
		} catch (e) { /* ignore */ }
	}

	/* ---------- 卡片明暗（浅色 / 深色 / 跟随 Obsidian） ---------- */

	/* 插件重载后旧实例还活着吗？（活着也别再动 DOM——它手里的 settings 是旧的） */
	isLiveInstance() {
		try {
			const reg = this.app && this.app.plugins && this.app.plugins.plugins;
			return !!(reg && reg[this.manifest.id] === this);
		} catch (e) { return false; }
	}

	/* 卡片这一回该用哪套明暗：auto 时看 Obsidian 现在是浅色还是深色 */
	schemeName() {
		const v = String(this.settings.cardScheme || 'auto');
		if (v === 'light' || v === 'dark') return v;
		try { return document.body.classList.contains('theme-dark') ? 'dark' : 'light'; } catch (e) { return 'light'; }
	}

	/* 明暗分两处落地：
	   ① 卡片根元素自己带 theme-light / theme-dark —— Obsidian 把配色变量写在
	      .theme-dark / .theme-light 里，挂在卡片身上，卡片里的 var(--background-primary)
	      这些就按那套明暗取值，跟仓库现在是明是暗无关，也不用另抄一份调色板；
	   ② body 上挂 br-scheme-dark / br-scheme-light —— 插件自己那几条"深色要提亮边界"的
	      规则（styles.css 里的 .br-scheme-dark …）按它匹配，卡片里的标签、胶囊也一起跟上 */
	schemeTag(el) {
		try {
			el.classList.remove('theme-light', 'theme-dark');
			el.classList.add(this.schemeName() === 'dark' ? 'theme-dark' : 'theme-light');
		} catch (e) { /* ignore */ }
		return el;
	}

	/* Obsidian 自己是浅色还是深色：挂一个 body 类。
	   卡片周围的阴影 / 描边按它走 —— 浅色仓库里，哪怕卡片被强制成深色底，
	   周围也用浅色那套轻阴影，不然浅色纸面上会压出一圈很重的黑。 */
	applyVaultClass() {
		if (!this.isLiveInstance()) return;
		try {
			const dark = document.body.classList.contains('theme-dark');
			const want = dark ? 'br-vault-dark' : 'br-vault-light';
			const other = dark ? 'br-vault-light' : 'br-vault-dark';
			if (!document.body.classList.contains(want) || document.body.classList.contains(other)) {
				document.body.classList.remove('br-vault-light', 'br-vault-dark');
				document.body.classList.add(want);
			}
		} catch (e) { /* ignore */ }
	}

	/* 已经开着的卡片 / 小条、悬停概要与菜单：立即跟着换 */
	applyCardScheme() {
		/* 只认当前这一个实例：插件重载后，旧实例的监听器可能还活着，
		   它们手里的 settings 是旧的，跑到这儿会把刚设好的明暗又改回去 */
		if (!this.isLiveInstance()) return;
		this.applyVaultClass();
		const name = this.schemeName();
		try {
			const want = 'br-scheme-' + name;
			const other = name === 'dark' ? 'br-scheme-light' : 'br-scheme-dark';
			/* 已经是对的那一档就不动它：改 class 会再触发监听器，白绕一圈 */
			if (!document.body.classList.contains(want) || document.body.classList.contains(other)) {
				document.body.classList.remove('br-scheme-light', 'br-scheme-dark');
				document.body.classList.add(want);
			}
		} catch (e) { /* ignore */ }
		try {
			Array.prototype.slice.call(document.querySelectorAll('.br-popup, .br-mini, .br-menu, .br-form-pick'))
				.forEach((el) => this.schemeTag(el));
		} catch (e) { /* ignore */ }
	}

	/* 左上角 logo：默认绿色用原图；其它主题把绿色 logo 的色相现算一遍（算过就缓存） */
	brandIconUrl() {
		const name = this.themeName();
		if (name === 'green') return BRAND_ICON;
		if (this._brandIcons && this._brandIcons[name]) return this._brandIcons[name];
		if (!this._brandPending) this._brandPending = {};
		if (!this._brandPending[name]) {
			this._brandPending[name] = true;
			void this.buildBrandIcon(name);
		}
		return BRAND_ICON;              /* 还没算好：先用原图顶着 */
	}

	/* 只在"这张确实是当前主题色的"时候才返回，否则给空串。
	   给那些需要"等真正上色的图"的地方用 —— brandIconUrl() 没算好时会拿原图顶着，
	   光看它非空会以为已经好了（换主题色时 logo 不变色就是这么来的） */
	brandIconUrlThemed() {
		const name = this.themeName();
		if (name === 'green') return BRAND_ICON;
		if (this._brandIcons && this._brandIcons[name]) return this._brandIcons[name];
		/* 顺手把"这份配色"的图起起来算：brandIconUrl() 在没算好时会拿原图顶着，
		   光调它永远等不到新颜色（换主题色 logo 不变色就是这么来的） */
		if (!this._brandPending) this._brandPending = {};
		if (!this._brandPending[name]) {
			this._brandPending[name] = true;
			void this.buildBrandIcon(name);
		}
		return '';
	}

	/* 只换色相、保留明暗：logo 的高光和描边都还在 */
	async buildBrandIcon(name) {
		const hue = (THEME_COLORS[name] || {}).hue;
		if (hue === undefined) return;
		try {
			const img = new Image();
			img.src = BRAND_ICON;
			await img.decode();
			const cv = document.createElement('canvas');
			cv.width = img.width;
			cv.height = img.height;
			const ctx = cv.getContext('2d');
			ctx.drawImage(img, 0, 0);
			const idata = ctx.getImageData(0, 0, cv.width, cv.height);
			const d = idata.data;
			const h2r = (pp, qq, tt) => {
				if (tt < 0) tt += 1;
				if (tt > 1) tt -= 1;
				if (tt < 1 / 6) return pp + (qq - pp) * 6 * tt;
				if (tt < 1 / 2) return qq;
				if (tt < 2 / 3) return pp + (qq - pp) * (2 / 3 - tt) * 6;
				return pp;
			};
			for (let i = 0; i < d.length; i += 4) {
				if (!d[i + 3]) continue;
				const r = d[i] / 255;
				const g = d[i + 1] / 255;
				const b = d[i + 2] / 255;
				const mx = Math.max(r, g, b);
				const mn = Math.min(r, g, b);
				const l = (mx + mn) / 2;
				const dd = mx - mn;
				if (!dd) continue;                       /* 纯灰/白：不动 */
				const s2 = l > 0.5 ? dd / (2 - mx - mn) : dd / (mx + mn);
				if (s2 < 0.10) continue;                 /* 近白：不动 */
				const q2 = l < 0.5 ? l * (1 + s2) : l + s2 - l * s2;
				const p2 = 2 * l - q2;
				const hh = hue / 360;
				d[i] = Math.round(h2r(p2, q2, hh + 1 / 3) * 255);
				d[i + 1] = Math.round(h2r(p2, q2, hh) * 255);
				d[i + 2] = Math.round(h2r(p2, q2, hh - 1 / 3) * 255);
			}
			ctx.putImageData(idata, 0, 0);
			const url = cv.toDataURL('image/png');
			this._brandIcons = this._brandIcons || {};
			this._brandIcons[name] = url;
			const node = this.popup && this.popup.querySelector('.br-brand img');
			if (node && this.themeName() === name) node.src = url;
		} catch (e) { /* 算不出来就继续用原图 */ }
	}

	/* 左上角显示什么：both / icon / wordmark */
	applyBrandMark(root) {
		const box = root || this.popup;
		if (!box) return;
		const raw = String(this.settings.brandMark || 'wordmark');
		const mode = (raw === 'wordmark') ? 'wordmark' : 'icon';
		const icon = box.querySelector('.br-brand img:not(.br-brand-name)');
		const word = box.querySelector('img.br-brand-name');
		if (icon) icon.style.display = (mode === 'wordmark') ? 'none' : '';
		if (word) {
			word.style.display = (mode === 'icon') ? 'none' : '';
			/* 「只显示图形」时没去取过字标图，切回来要补上 */
			if (mode !== 'icon' && !word.getAttribute('src')) {
				const u = this.brandNameUrl();
				if (u) word.src = u;
			}
		}
	}

	/* 给一组 <img> 贴上「图形 logo / 字标」的图。这两张图都是**按主题色异步生成**的
	   （首次调用返回空串，算完才进缓存），所以没算好就轮询等一会儿再填 ——
	   否则换主题色时设置页顶部会留着旧色或空白（卡片那边由 buildBrandIcon/Name 顺手回填，这里不行）。
	   想整页不重绘就调用它（设置页换主题色时就这么做，免得滚动位置跳）。
	   keepDisplay: 不动 display（卡片上字标显不显示由 applyBrandMark 管） */
	applyBrandImages(pairs) {
		(pairs || []).forEach((pair) => {
			try {
				const img = pair && pair.el;
				if (!img) return;
				const put = (last) => {
					if (!img.isConnected) return true;
					let u = '';
					try { u = pair.url() || ''; } catch (e) { u = ''; }
					/* 等不到目标图（比如主题色对应的那份算不出来）时，最后一轮退而用兜底图 */
					if (!u && last && pair.fallback) {
						try { u = pair.fallback() || ''; } catch (e) { u = ''; }
					}
					if (!u) return false;
					img.setAttribute('src', u);
					if (!pair.keepDisplay) img.style.display = '';
					return true;
				};
				if (put()) return;
				let tries = 0;
				const timer = window.setInterval(() => {
					tries += 1;
					if (put(tries >= 15) || tries > 15) window.clearInterval(timer);
				}, 200);
			} catch (e) { /* ignore */ }
		});
	}

	/* 字标图片：按当前主题色上色（算过就按主题缓存起来） */
	brandNameUrl() {
		const name = this.themeName();
		if (this._brandNameIcons && this._brandNameIcons[name]) return this._brandNameIcons[name];
		if (!this._brandNamePending) this._brandNamePending = {};
		if (!this._brandNamePending[name]) {
			this._brandNamePending[name] = true;
			void this.buildBrandName(name);
		}
		return '';
	}

	async buildBrandName(name) {
		try {
			const dir = (this.manifest && this.manifest.dir) || '.obsidian/plugins/asterisk';
			const bin = await this.app.vault.adapter.readBinary(dir + '/brand-name.png');
			const img = new Image();
			img.src = URL.createObjectURL(new Blob([bin], { type: 'image/png' }));
			await img.decode();
			const cv = document.createElement('canvas');
			cv.width = img.width;
			cv.height = img.height;
			const cx = cv.getContext('2d');
			cx.drawImage(img, 0, 0);
			/* 整片换成主题色，alpha（笔触形状）保留 */
			cx.globalCompositeOperation = 'source-in';
			cx.fillStyle = (THEME_COLORS[name] || {}).hex || '#00B856';
			cx.fillRect(0, 0, cv.width, cv.height);
			const url = cv.toDataURL('image/png');
			this._brandNameIcons = this._brandNameIcons || {};
			this._brandNameIcons[name] = url;
			const node = this.popup && this.popup.querySelector('img.br-brand-name');
			if (node && this.themeName() === name) node.src = url;
		} catch (e) { /* 没这张图就不显示字标 */ }
	}

	applyFontScale() {
		const k = Number(this.settings.cardFont) || 1;
		try { document.documentElement.style.setProperty('--br-fs', String(k)); } catch (e) { /* ignore */ }
	}

	/* 打赏用的收款码（donate-alipay.png / donate-wechat.png）：跟 dict/ 一样随插件目录走。
	   读成 blob URL 缓存起来 —— 设置页每次重画都能立刻拿到，不用重复读盘。
	   文件不在（比如精简版安装包）就返回空串，设置页那段自己会整块收起来 */
	donateImgUrl(name) {
		this._donateUrls = this._donateUrls || {};
		/* 只有真正算好了（拿到 blob URL）才直接返回。
		   **不能用 '' 当"还没算好"的标记** —— 那样第二次进来就命中 ''，
		   异步算好的那张再也填不进去，图永远不显示（踩过）。 */
		if (this._donateUrls[name]) return this._donateUrls[name];
		if (this._donatePending && this._donatePending[name]) return '';
		this._donatePending = this._donatePending || {};
		this._donatePending[name] = true;
		(async () => {
			try {
				const bin = await this.app.vault.adapter.readBinary(this.pluginDir() + '/donate-' + name + '.png');
				/* 先验哈希再显示：文件被换过（哪怕尺寸一样）就整块不显示。
				   见 DONATE_SHA256 上面那段说明 —— 这是"篡改一定被发现"，不是"篡改不可能发生" */
				const ok = await this.donateIntact(name, bin);
				if (!ok) {
					this._donateUrls[name] = '';
					this._donateBad = this._donateBad || {};
					this._donateBad[name] = true;
					this.hideDonateBlock();
					return;
				}
				const url = URL.createObjectURL(new Blob([bin], { type: 'image/png' }));
				this._donateUrls[name] = url;
				/* 图读好了：设置页正开着就把它填进去（不用整页重画，免得滚动位置跳）。
				   按选择器找**当前**节点 —— display() 会重建 DOM，缓存里存的旧节点早就断开了 */
				try {
					/* 从设置页容器里找，**不要用 document.querySelectorAll** ——
					   设置面板没打开时 containerEl 不在 document 里，那样一张都找不到，
					   图就永远不显示（踩过）。也逐个比对 dataset，不拼属性选择器。 */
					this._donateEls = this._donateEls || {};
					Object.keys(this._donateEls).forEach((k) => {
						const img = this._donateEls[k];
						if (!img || !img.isConnected) return;
						if (k !== name) return;
						try {
							img.src = url;
							img.classList.add('is-ready');
						} catch (e) { /* ignore */ }
					});
				} catch (e) { /* ignore */ }
			} catch (e) {
				/* 文件不在 / 读不出来：按"不可信"处理，整块收起来 */
				this._donateUrls[name] = '';
				this._donateBad = this._donateBad || {};
				this._donateBad[name] = true;
				this.hideDonateBlock();
			} finally {
				this._donatePending[name] = false;
			}
		})();
		return '';
	}

	/* 校验打赏码：哈希必须跟内置的那份一致。
	   注意（别对这里抱错期望）：这段代码挡得住"替换 png 文件"，
	   挡不住"直接改 main.js 里的这个常量" —— 本机 agent 有文件写权限时，
	   任何"自我校验"都能被一起改掉。真要防这个级别，得把插件目录设成只读、
	   或把哈希锚在插件外部（见交接文档）。 */
	async donateIntact(name, bin) {
		const want = DONATE_SHA256[name];
		if (!want) return false;
		try {
			const bytes = new Uint8Array(bin);
			if (bytes.length !== want.size) return false;
			const h = await crypto.subtle.digest('SHA-256', bytes);
			const got = Array.from(new Uint8Array(h)).map((b) => b.toString(16).padStart(2, '0')).join('');
			return got === want.sha256;
		} catch (e) {
			return false;   /* 没有 crypto.subtle（老客户端）就按不可信处理 */
		}
	}

	/* 校验没过 / 文件缺失：把整块打赏区从设置页撤掉（不留占位、不留提示）。
	   注意要按选择器扫**所有**节点：display() 可能被调过多次，
	   _donateBox 只记着最后一个，早先建的那些会漏掉（踩过）。 */
	hideDonateBlock() {
		try {
			const boxes = document.querySelectorAll('.br-set-donate');
			boxes.forEach((b) => { try { b.remove(); } catch (e) { /* ignore */ } });
			this._donateBox = null;
			this._donateEls = {};
		} catch (e) { /* ignore */ }
	}

	/* ---------- 目标语言（卡片文案 / 简繁转换） ---------- */

	tgtLang() {
		const raw = String(this.settings.targetLang || '中文简体').trim() || '中文简体';
		return LANG_ALIAS[raw.toLowerCase()] || LANG_ALIAS[raw] || raw;
	}

	/* 卡片里的中文文案：按目标语言取（表里没有的退回中文简体那份） */
	cardLabel(key) {
		const row = TGT_TEXT[this.tgtLang()];
		const base = TGT_TEXT['中文简体'];
		const v = (row && row[key]) || (base && base[key]) || key;
		return zhOut(v);
	}

	/* 短语的词性标签（动词短语 / 名词短语 …）：按目标语言取，表里没有的退回中文 */
	phrasePos(abbr) {
		const k = String(abbr || '').toLowerCase().replace(/\.$/, '').trim();
		const key = ({ vt: 'pp_verb', vi: 'pp_verb', v: 'pp_verb', n: 'pp_noun', adj: 'pp_adj', a: 'pp_adj', adv: 'pp_adv', prep: 'pp_prep' })[k];
		if (key) return this.cardLabel(key);
		const zh = phrasePosLabel(abbr);
		return zh ? zhOut(zh) : String(abbr || '');
	}

	/* 考纲标签（中考 / 高考 / 四级 / 考研 …）：按目标语言取 */
	examTag(code) {
		const row = EXAM_TAGS_TGT[this.tgtLang()];
		return zhOut((row && row[code]) || EXAM_TAGS[code] || code);
	}

	/* 句子拆解的小标题（5 个）：按目标语言取 */
	secs() {
		return STRUCT_SECTIONS[this.tgtLang()] || STRUCT_SECTIONS['中文简体'];
	}

	/* 句子笔记在原文里挂的小标记：设置里填了就用填的，留空则按目标语言自动取（📝笔记 / 📝Note / 📝ノート…） */
	sentenceMarkText() {
		const custom = String(this.settings.sentenceMarker || '').trim();
		if (custom) return custom;
		return '📝' + (NOTE_WORD[this.tgtLang()] || NOTE_WORD['中文简体']);
	}

	/* 语境开的卡片用的是 AI 例句（老缓存）：补一次免费词典查询，把例句换成"关语境那份"，
	   保证同一个词开不开语境的例句完全一致 */
	async fillAiExamples(st, key) {
		if (!st || !st.entry || !st.entry.ai) return;
		if (st.entry.verdict === 'notword') return;   /* 碎片不给例句 */
		st.entry.exDone = true;
		try {
			const yd = await this.svc.fastWord(st.text);
			if (this.state !== st || !st.entry) return;
			if (yd) {
				if (Array.isArray(yd.examples)) st.entry.examples = yd.examples;
				if (Array.isArray(yd.senses) && yd.senses.length) st.entry.dictSenses = yd.senses;
			}
			/* 另一种模式已经挑好了：直接沿用，两边就完全一致 */
			if (this.adoptSiblingExamples(st.entry, st)) {
				this.putCache(key, { entry: st.entry });
				this.render();
				return;
			}
			/* 例句换成新的了 → 按句意重新标词性，再按词性挑/排（跟关语境那边对齐） */
			const single = !!(st.wordLike && !/\s/.test(String(st.text || '').trim()));
			if (single && Array.isArray(st.entry.examples) && st.entry.examples.length) {
				const picked = await this.svc.pickHighlights(st.text, st.entry.examples.map((x) => exEn(x)), { pos: true });
				if (this.state !== st || !st.entry) return;
				st.entry.examples.forEach((x, i) => {
					const got = picked[i] || {};
					x.posTried = true;
					if (!String((x && x.hi) || '').trim() && got.hi) x.hi = got.hi;
					if (got.pos) x.posLabel = got.pos;
				});
			}
			this.putCache(key, { entry: st.entry });
			this.render();
		} catch (e) { /* 拿不到就保持 AI 例句 */ }
	}

	/* 词条自己有哪些词性（归一成 v / n / adj … 一族，按释义顺序） */
	entryPosFams(e) {
		const out = [];
		const push = (x) => {
			posKeyOf(x).map((p) => ((p === 'vt' || p === 'vi') ? 'v' : p)).forEach((p) => { if (p && out.indexOf(p) < 0) out.push(p); });
		};
		const senses = (e && Array.isArray(e.senses) && e.senses.length) ? e.senses
			: ((e && Array.isArray(e.dictSenses)) ? e.dictSenses : []);
		senses.forEach((sn) => push((sn && sn.abbr) || ''));
		/* 模型给的"全部可能词性"（pos 现在只写句中的那一个，可能不够全） */
		String((e && e.posAll) || '').split(/[/／,，;；|]/).forEach((x) => push(x));
		if (!out.length) {
			const raw = String((e && e.pos) || '');
			(raw.match(/([a-z]{1,6})\./gi) || []).forEach((m) => push(m));
		}
		return out;
	}

	/* 例句跟"查的那个东西"对不对得上：查词组时，例句里得真的有这个词组的实词
	   （允许变形，按前缀比；be/have/by 这类虚词不参与）。
	   词典常把 "cut against" 当成 "cut" 给例句，那种跟词组对不上的一句都不要。 */
	exFitsPhrase(ex, text) {
		const q = String(text || '').trim().toLowerCase();
		const words = q.split(/\s+/).filter(Boolean);
		if (words.length < 2) return true;            /* 单个词：不额外筛（词典给的就是它自己的例句） */
		/* 只有"形态会变"的虚词才排除（be 的 was/is…）；介词是词组的一部分，要留着 */
		const STOP = { a: 1, an: 1, the: 1, be: 1, am: 1, is: 1, are: 1, was: 1, were: 1, been: 1, being: 1, do: 1, does: 1, did: 1, to: 1, and: 1, or: 1, sb: 1, sth: 1, one: 1, ones: 1 };
		const need = words.filter((w) => !STOP[w] && w.length > 1);
		if (!need.length) return true;                /* 全是虚词（as of 这种）：没法判，就不筛 */
		const en = exEn(ex).toLowerCase();
		if (!en) return false;
		const exWords = en.split(/[^a-z0-9']+/).filter(Boolean);
		/* 词组得"挨着"出现：按顺序匹配，且整段跨度不超过 词数+2
		   （长句里 "cut … 十几个词 … against" 这种巧合不算） */
		const maxSpan = need.length + 2;
		for (let i = 0; i < exWords.length; i++) {
			const w0 = exWords[i];
			if (!(w0 === need[0] || w0.indexOf(need[0]) === 0)) continue;
			let at = 0;
			for (let k = i; k < exWords.length && (k - i) < maxSpan; k++) {
				const x = exWords[k];
				if (x === need[at] || x.indexOf(need[at]) === 0) at++;
				if (at >= need.length) return true;
			}
		}
		return false;
	}

	/* 例句的词性是不是没覆盖全（词条有 2+ 词性，但例句按句意只有一种） */
	needsPosCoverage(st, e) {
		if (!st || !e || !st.wordLike) return false;
		if (/\s/.test(String(st.text || '').trim())) return false;
		if (e.posCoverTried) return false;
		if (this.entryPosFams(e).length < 2) return false;
		const exs = Array.isArray(e.examples) ? e.examples : [];
		const got = exs.map((x) => {
			const k = posKeyOf((x && x.posLabel) || '')[0];
			return k === 'vt' || k === 'vi' ? 'v' : k;
		}).filter(Boolean);
		const uniq = got.filter((x, i, a) => a.indexOf(x) === i);
		return got.length > 0 && uniq.length < 2;
	}

	/* 例句的词性覆盖：词条有 2 个以上词性、而三句例句（按句意判断）都是同一种时，
	   让模型补写一条缺的那个词性的例句，替换掉最后一条 */
	async ensurePosCoverage(st, entry) {
		if (!this.needsPosCoverage(st, entry)) return false;
		const exs = Array.isArray(entry.examples) ? entry.examples : [];
		const want = this.entryPosFams(entry);
		const got = exs.map((x) => {
			const k = posKeyOf((x && x.posLabel) || '')[0];
			return k === 'vt' || k === 'vi' ? 'v' : k;
		}).filter(Boolean);
		const uniq = got.filter((x, i, a) => a.indexOf(x) === i);
		const missing = want.filter((w) => w !== uniq[0])[0];
		if (!missing) return false;
		const posAbbr = ({ v: 'v.', n: 'n.', adj: 'adj.', adv: 'adv.', prep: 'prep.', pron: 'pron.', conj: 'conj.', num: 'num.', int: 'int.' })[missing] || (missing + '.');
		entry.posCoverTried = true;
		/* 先看另一种模式的缓存里有没有已经补好的同一个词条：有就直接照抄它的例句，
		   既省一次调用，又能保证开/关语境的例句一模一样 */
		try {
			const sibKey = this.cacheKey(st, !this.settings.contextAi);
			const sib = this.cache ? this.cache.get(sibKey) : null;
			const sibEx = (sib && sib.entry && Array.isArray(sib.entry.examples)) ? sib.entry.examples : null;
			if (sibEx && sibEx.length === exs.length && sibEx.length) {
				const heads = exs.slice(0, -1).map((x) => exName(x).toLowerCase());
				const sibHeads = sibEx.slice(0, -1).map((x) => exName(x).toLowerCase());
				const sameHead = heads.every((x, i) => x === sibHeads[i]);
				const lastDiff = exName(sibEx[sibEx.length - 1]).toLowerCase() !== exName(exs[exs.length - 1]).toLowerCase();
				if (sameHead && lastDiff) {
					exs[exs.length - 1] = Object.assign({}, sibEx[sibEx.length - 1]);
					return true;
				}
			}
		} catch (e) { /* ignore */ }
		const one = await this.svc.oneExample(st.text, posAbbr, entry.meaning || '');
		if (!one || !one.en) return false;
		if (st !== this.state) return false;
		exs[exs.length - 1] = one;      /* 替换最后一条：前两条保留原来的 */
		return true;
	}

	/* 补算例句的"按句意词性"：老缓存没有时补一次（一次小调用），结果写回缓存并重画 */
	async fillExamplePos(st, key, opts) {
		if (!st || !st.entry || !Array.isArray(st.entry.examples)) return;
		/* opts.repick === false：只补高亮 / 词性，不按词性重挑例句（短语走这条） */
		if (!opts || opts.repick !== false) st.entry.repickOk = true;
		try {
			if (this.adoptSiblingExamples(st.entry, st)) {
				this.putCache(key, { entry: st.entry });
				this.render();
				return;
			}
			const exs0 = st.entry.examples.slice();
			const pool0 = Array.isArray(st.entry.exPool) ? st.entry.exPool.slice(0, 3) : [];
			const all = exs0.concat(pool0);
			const picked = await this.svc.pickHighlights(st.text, all.map((x) => exEn(x)), { pos: true });
			if (this.state !== st || !st.entry) return;
			all.forEach((x, i) => {
				const got = picked[i] || {};
				x.posTried = true;
				if (!String((x && x.hi) || '').trim() && got.hi) x.hi = got.hi;
				if (got.pos) x.posLabel = got.pos;
			});
			if (st.entry.repickOk) st.entry.examples = this.pickExamplesByPos(all, st.entry, 3);
			delete st.entry.repickOk;
			delete st.entry.exNeedsMarks;
			delete st.entry.exSingle;
			st.entry.exPool = [];
			st.entry.exPicked = true;
			this.putCache(key, { entry: st.entry });
			this.render();
		} catch (e) { /* 拿不到就算了 */ }
	}

	/* 简→繁表（dict/st2t.tsv）：只在目标语言＝中文繁体 时读盘 */
	async ensureStMap() {
		if (ST_MAP) { TRAD = true; return; }
		if (!this._stLoading) {
			this._stLoading = (async () => {
				try {
					const txt = await this.readPluginFile('dict/st2t.tsv');
					const m = new Map();
					for (const line of txt.split('\n')) {
						const p = line.split('\t');
						if (p.length < 2 || !p[0]) continue;
						m.set(p[0], p[1]);
					}
					if (m.size) ST_MAP = m;
				} catch (e) { /* 拿不到表就保持原样 */ }
				this._stLoading = null;
			})();
		}
		await this._stLoading;
		TRAD = !!ST_MAP;
	}

	/* 目标语言变了：中文繁体要把表读进来，其它语言要关掉转换，然后重画已加载的内容 */
	async syncTargetLang() {
		if (this.tgtLang() === '中文繁体') await this.ensureStMap();
		else TRAD = false;
		const st = this.state;
		if (st) {
			/* 换了目标语言，AI 写的那些（词条 / 译文 / 讲解 / 拆解）就都过期了：
			   先清空再重画，免得卡片上留下「韩语标题 + 日语正文」这种旧内容 */
			st.entry = null;
			st.translation = '';
			st.explain = '';
			st.structure = '';
			st.structNone = false;
			st.structError = '';
			st.explainError = '';
			this.render();
		}
	}

	/* 请求成功：清掉冷却期，标记在线 */
	markOnline() {
		this.offlineUntil = 0;
		if (this.online === false) this.setOnline(true);
	}

	/* 请求连不上：先按「暂时不通」处理（20 秒内不再发请求）；系统明确离线才锁到网络恢复 */
	markNetFail() {
		this.offlineUntil = Date.now() + 20000;
		if (typeof navigator !== 'undefined' && navigator.onLine === false) this.setOnline(false);
	}

	/* 卡片停在离线提示时，过一会儿自己再试一次（网络回来了就能自动补上） */
	scheduleOfflineRetry(st) {
		if (this.retryTimer) window.clearTimeout(this.retryTimer);
		this.retryTimer = window.setTimeout(() => {
			this.retryTimer = null;
			if (!this.popup || this.state !== st || !st.offline) return;
			st.offline = false;
			st.error = '';
			st.explainError = '';
			void this.loadResult();
		}, 20000);
	}

	/* ---------- 本地词典（离线查词；dict/*.tsv 跟插件一起走） ---------- */

	pluginDir() { return (this.manifest && this.manifest.dir) || '.obsidian/plugins/asterisk'; }

	async readPluginFile(name) {
		return await this.app.vault.adapter.read(this.pluginDir() + '/' + name);
	}

	/* TSV → Map：第一列做键，其余列做值（words.tsv 4 列、forms.tsv 2 列） */
	async parseDictFile(name, minCols) {
		const txt = await this.readPluginFile('dict/' + name);
		const map = new Map();
		for (const line of txt.split('\n')) {
			if (!line) continue;
			const parts = line.split('\t');
			if (parts.length < (minCols || 2)) continue;
			map.set(parts[0].toLowerCase(), parts.slice(1));
		}
		return map.size ? map : null;
	}

	async localDictMap() {
		if (this._dict !== undefined) return this._dict;
		if (this._dictLoading) return await this._dictLoading;
		const pr = this.parseDictFile('words.tsv', 4);
		this._dictLoading = pr;
		let map = null;
		try { map = await pr; } catch (e) { map = null; }
		this._dict = map;
		this._dictLoading = null;
		return map;
	}

	/* 词形 → 原形（supplemented → supplement）：原词查不到时用它兜底 */
	async localFormsMap() {
		if (this._dictForms !== undefined) return this._dictForms;
		if (this._dictFormsLoading) return await this._dictFormsLoading;
		const pr = this.parseDictFile('forms.tsv', 2);
		this._dictFormsLoading = pr;
		let map = null;
		try { map = await pr; } catch (e) { map = null; }
		this._dictForms = map;
		this._dictFormsLoading = null;
		return map;
	}

	reloadLocalDict() {
		this._dict = undefined;
		this._dictForms = undefined;
		this._dictLoading = null;
		this._dictFormsLoading = null;
	}

	/* 本地词形表还原：districts → district（只认表，不做剥 s 之类的猜测） */
	async lemmaOf(word) {
		const w = String(word == null ? '' : word).trim();
		if (!w || /\s/.test(w) || w.length < 3) return '';
		const forms = await this.localFormsMap();
		if (!forms) return '';
		const hit = forms.get(w.toLowerCase());
		return hit && hit[0] && String(hit[0]).toLowerCase() !== w.toLowerCase() ? String(hit[0]) : '';
	}

	/* 本地兜底的候选形式：
	   - 单词：词形表能还原就给原形（districts → district）
	   - 短语：首词能还原就给「原形 + 其余部分」（compared with → compare with），再给原形本身 */
	async localFormsFor(text) {
		const raw = String(text == null ? '' : text).trim();
		if (!raw) return [];
		const parts = raw.split(/\s+/);
		const out = [];
		const push = (form, tag) => {
			const f = String(form || '').trim();
			if (!f || f.toLowerCase() === raw.toLowerCase()) return;
			if (out.some((x) => x.form.toLowerCase() === f.toLowerCase())) return;
			out.push({ form: f, tag: tag });
		};
		const base = await this.lemmaOf(parts[0]);
		if (base && parts.length > 1) push(base + ' ' + parts.slice(1).join(' '), this.cardLabel('formPhraseTag'));
		if (base) push(base, this.cardLabel('formBaseTag'));
		return out.slice(0, 4);
	}

	/* 有道的考纲标签（CET6 / 考研 / TEM8 …），带缓存：语境模式没有那份词条时补一次 */
	async youdaoExamTags(word) {
		const key = 'YT:' + String(word == null ? '' : word).trim().toLowerCase();
		if (this.cache && this.cache.has(key)) return this.cache.get(key) || '';
		let out = '';
		try {
			const res = await this.svc.net(() => requestUrl({
				url: 'https://dict.youdao.com/jsonapi?q=' + encodeURIComponent(word),
				method: 'GET',
				throw: false,
			}));
			if (res.status < 400) {
				const j = res.json || {};
				const w = (j.ec && j.ec.word && j.ec.word[0]) || {};
				const et = (j.ec && j.ec.exam_type) || w.exam_type || [];
				out = (Array.isArray(et) ? et : [et]).map((x) => normalizeExamTag(x)).filter(Boolean).join(' ');
			}
		} catch (e) { out = ''; }
		if (this.cache) { this.cache.set(key, out); this.saveCacheSoon(); }
		return out;
	}

	async dictStatusText() {
		const map = await this.localDictMap();
		if (!map) return t('localDictMissing');
		return tf('localDictOk', map.size);
	}

	/* 本地查词；返回值和在线词典同构，卡片直接能用 */
	async localLookup(word) {
		const key = String(word == null ? '' : word).trim().toLowerCase();
		if (!key) return null;
		const map = await this.localDictMap();
		if (!map) return null;
		let hit = map.get(key);
		let base = '';
		if (!hit) {
			const forms = await this.localFormsMap();
			const hitF = forms ? forms.get(key) : null;
			const b = hitF ? hitF[0] : '';
			if (b) { hit = map.get(String(b).toLowerCase()); base = String(b); }
		}
		if (!hit) return null;
		const ph = hit[0] || '';
		let meaning = hit[2] || '';
		let pos = '';
		const hd = posAbbrHead(meaning);
		if (hd) {
			const zh = POS_ZH[hd.abbr];
			pos = zh ? zh + ' (' + hd.abbr + ')' : hd.abbr;
			meaning = meaning.slice(hd.len).trim();
		}
		/* 这条词表里出现过的所有词性缩写（vt. / vi. / n. …）：给"v. 细化成 vt./vi."用。
		   必须从"瘦身之前"的原文里取，否则会被 slimMeaning 截掉 */
		const abbrs = [];
		String(hit[2] || '').replace(/([a-z]{1,4})[.\uFF0E\uFF61\uFE52\u2024]/g, (mm, g1) => {
			const k = String(g1).toLowerCase();
			if (k && abbrs.indexOf(k) < 0) abbrs.push(k);
			return mm;
		});
		return {
			verdict: 'word',
			phoneticUk: ph ? '/' + ph + '/' : '',
			phoneticUs: '',
			pos: pos,
			meaning: slimMeaning(meaning),   /* 取前几项、控长 */
			abbrs: abbrs,
			examples: [],
			local: true,
			base: base,
			tag: hit[1] || '',
		};
	}

	/* ---------- 结果缓存落盘：等于"离线翻译记忆"，查过的东西断网也能看 ---------- */

	cachePath() { return this.pluginDir() + '/cache.json'; }

	async readyCache() {
		if (!this._cacheReady) {
			this._cacheReady = (async () => {
				try {
					const txt = await this.readPluginFile('cache.json');
					const j = JSON.parse(txt);
					if (j && typeof j === 'object') {
						Object.keys(j).forEach((k) => { if (!this.cache.has(k)) this.cache.set(k, j[k]); });
					}
				} catch (e) { /* 第一次运行没有缓存文件，正常 */ }
			})();
		}
		return await this._cacheReady;
	}

	saveCacheSoon() {
		if (this._cacheSaving) return;
		this._cacheSaving = true;
		window.setTimeout(async () => {
			this._cacheSaving = false;
			try {
				/* 落盘前先把磁盘上那份读进来合并：插件刚启动（还没查过任何东西）时内存里是空的，
				   这时候要是先写了盘，会把之前存的整份缓存覆盖掉 */
				await this.readyCache();
				/* 只留最近 1500 条，免得越滚越大 */
				const keys = Array.from(this.cache.keys());
				for (let i = 0; i < keys.length - 1500; i++) this.cache.delete(keys[i]);
				const obj = {};
				this.cache.forEach((v, k) => { obj[k] = v; });
				await this.app.vault.adapter.write(this.cachePath(), JSON.stringify(obj));
			} catch (e) { /* 写不进去就算了，不影响使用 */ }
		}, 2500);
	}

	setOnline(on) {
		const was = this.online;
		this.online = !!on;
		if (this.online) this.offlineUntil = 0;
		/* 在线状态一变就刷新界面（左上角 logo / AI 标跟着变灰或恢复） */
		try { if (this.popup) this.updateToggles(); } catch (e) { /* ignore */ }
		/* 从离线恢复：当前卡片还停在离线提示的话，自动重新取一次 */
		if (!was && this.online && this.popup && this.state && this.state.offline) {
			this.state.offline = false;
			this.state.error = '';
			this.state.explainError = '';
			void this.loadResult();
		}
	}

	async saveSettings() {
		await this.saveData(this.settings);
	}

	/* 语言切换后刷新已经打开的弹窗文案 */
	refreshUiText() {
		if (!this.popup) return;
		this.updateToggles();
		this.render();
	}

	getSelectionText() {
		const sel = window.getSelection();
		if (!sel || sel.rangeCount === 0) return '';
		return String(sel.toString() || '').trim();
	}

	/* 量选区某一端的那个字：dir>0 取边界之后那个字（选区起点），dir<0 取边界之前那个字（选区终点） */
	charAtBoundary(node, off, dir) {
		try {
			if (node && node.nodeType === 3) {
				const st = dir > 0 ? off : Math.max(0, off - 1);
				const en = dir > 0 ? Math.min(node.length, off + 1) : off;
				if (en > st) {
					const r = document.createRange();
					r.setStart(node, st);
					r.setEnd(node, en);
					const b = r.getBoundingClientRect();
					if (b && (b.width > 0.5 || b.height > 0.5)) return { x: b.left + b.width / 2, y: b.bottom };
				}
			}
			/* 边界落在元素上（行首 / 行尾）时：贴光标本身 */
			const c = document.createRange();
			c.setStart(node, off);
			c.collapse(true);
			const cb = c.getBoundingClientRect();
			if (cb && (cb.width > 0.5 || cb.height > 0.5)) return { x: cb.left, y: cb.bottom };
		} catch (err) { /* ignore */ }
		return null;
	}

	/* 划词「停手」那一端的位置（视口坐标）：鼠标最后停在哪一头，小条就贴哪一头的字 ——
	   从后往前划贴选区开头那个字，从前往后划贴末尾那个字。
	   方向说了算：浏览器把 anchor 记在起划点、focus 记在停手点（CM6 读 DOM 选区时
	   anchor/focus 原样保留，不排序），所以 direction 就是拖拽方向。
	   方向读不到（'none'）时才拿松手点兜底 —— 因为松手点常甩到文字外面，几何上会指错头。 */
	dragStopAnchor(pt) {
		try {
			const sel = window.getSelection();
			if (!sel || sel.rangeCount === 0) return null;
			const r = sel.getRangeAt(0);
			/* 选区自己首/末行的矩形：边界正好落在隐藏语法（如行首的 "## "）上时用它兜底 */
			let firstRect = null;
			let lastRect = null;
			try {
				const rects = r.getClientRects();
				for (let i = 0; i < rects.length; i++) {
					const rc = rects[i];
					if (rc && (rc.width > 0.5 || rc.height > 0.5)) { firstRect = rc; break; }
				}
				for (let i = rects.length - 1; i >= 0; i--) {
					const rc = rects[i];
					if (rc && (rc.width > 0.5 || rc.height > 0.5)) { lastRect = rc; break; }
				}
			} catch (err) { /* ignore */ }
			const head = this.charAtBoundary(r.startContainer, r.startOffset, 1)
				|| (firstRect ? { x: firstRect.left, y: firstRect.bottom } : null);
			const tail = this.charAtBoundary(r.endContainer, r.endOffset, -1)
				|| (lastRect ? { x: lastRect.right, y: lastRect.bottom } : null);
			if (head && tail) {
				if (sel.direction === 'backward') return head;
				if (sel.direction === 'forward') return tail;
				if (pt && typeof pt.x === 'number' && typeof pt.y === 'number') {
					/* 没方向信息：y 加权 3 倍（同一行优先，再看左右）挑近的那一端 */
					const dHead = Math.abs(pt.y - head.y) * 3 + Math.abs(pt.x - head.x);
					const dTail = Math.abs(pt.y - tail.y) * 3 + Math.abs(pt.x - tail.x);
					return dHead <= dTail ? head : tail;
				}
				return tail;
			}
			return head || tail || null;
		} catch (err) { /* ignore */ }
		return null;
	}

	onMouseDown(e) {
		/* 按下点在卡片里（拖边缘缩放、点卡片内容…）：这种松手不算"新划词"，
		   否则把指针拖出卡片再松手，会被当成刚划完一段新词 → 把卡片自己收掉 */
		this.downInPopup = !!(this.popup && this.popup.contains(e.target));
		if (this.miniBar && this.miniBar.contains(e.target)) return;
		if (this.formPick && this.formPick.contains(e.target)) return;
		if (this.popup && this.popup.contains(e.target)) return;
		this.hideTip();
		this.pendingDismiss = true;
		this.downPt = (e && typeof e.clientX === 'number') ? { x: e.clientX, y: e.clientY } : null;
		/* 按下去的位置就在当前选区里（点自己刚划的那段字）：记下来，mouseup 时别当成新划词 */
		this.downInSelection = this.pointInSelection(this.downPt);
	}

	/* 这个点是不是落在当前选区里 */
	pointInSelection(pt) {
		try {
			if (!pt) return false;
			const sel = window.getSelection();
			if (!sel || sel.rangeCount === 0 || !String(sel.toString() || '').trim()) return false;
			const rects = sel.getRangeAt(0).getClientRects();
			for (let i = 0; i < rects.length; i++) {
				const r = rects[i];
				if (!r || (!r.width && !r.height)) continue;
				if (pt.x >= r.left - 1 && pt.x <= r.right + 1 && pt.y >= r.top - 1 && pt.y <= r.bottom + 1) return true;
			}
		} catch (err) { /* ignore */ }
		return false;
	}

	onMouseUp(e) {
		const fromPopup = !!this.downInPopup;   /* 按下点是不是在卡片里 */
		this.downInPopup = false;
		if (this.popup && this.popup.contains(e.target)) { this.pendingDismiss = false; return; }
		if (this.miniBar && this.miniBar.contains(e.target)) { this.pendingDismiss = false; return; }
		if (this.formPick && this.formPick.contains(e.target)) { this.pendingDismiss = false; return; }
		/* 从卡片里按下去、在卡片外松手（最典型的就是拖边缘缩放）：当普通点击处理，
		   既别收卡片，也别弹小条 */
		if (fromPopup) { this.pendingDismiss = false; return; }
		const text = this.getSelectionText();
		if (!text) {
			/* 只是普通点击（没选中东西）：到这里才收起，避免拖拽起点的重排 */
			if (this.pendingDismiss) {
				this.hideMiniBar();
				if (!this.pinned) this.hidePopup();
			}
			this.pendingDismiss = false;
			return;
		}
		/* 点的就是刚划好的那段字（浏览器等这次点击处理完才把选区收掉，所以这里还读得到文字）：
		   当普通点击处理，立刻收掉小条与卡片，别再弹一次 */
		if (this.pendingDismiss && this.downInSelection) {
			const moved = this.downPt && e && typeof e.clientX === 'number'
				? Math.abs(e.clientX - this.downPt.x) + Math.abs(e.clientY - this.downPt.y) : 0;
			if (moved <= 4) {
				this.pendingDismiss = false;
				this.downInSelection = false;
				this.hideMiniBar();
				if (!this.pinned) this.hidePopup();
				return;
			}
		}
		this.pendingDismiss = false;
		this.downInSelection = false;
		if (!this.allowNote()) {
			this.hideMiniBar();
			if (!this.pinned) this.hidePopup();
			return;
		}
		const sel = window.getSelection();
		let rect = null;
		try { rect = sel.getRangeAt(0).getBoundingClientRect(); } catch (err) { /* ignore */ }
		if (!rect || (!rect.width && !rect.height)) return;
		const pt = (e && typeof e.clientX === 'number')
			? { x: e.clientX, y: e.clientY }
			: null;
		if (this.settings.autoPopup) {
			this.hideMiniBar();
			this.runTranslation(text, rect);
		} else {
			/* 卡片没钉住时：新的划词一结束就把旧卡收掉，好给小条腾地方
			   （钉住的卡片是当"面板"用的，照旧不清） */
			if (this.popup && !this.cardHidden && !this.pinned) this.hidePopup();
			this.showMiniBar(text, rect, pt);
		}
	}

	translateFromCommand() {
		const text = this.getSelectionText();
		if (!text) { new Notice(t('nSelectToTranslate')); return; }
		let rect = null;
		try { rect = window.getSelection().getRangeAt(0).getBoundingClientRect(); } catch (e) { /* ignore */ }
		if (!rect || (!rect.width && !rect.height)) {
			rect = { top: 120, bottom: 140, left: window.innerWidth / 2 - 210, right: window.innerWidth / 2 + 210 };
		}
		this.runTranslation(text, rect);
	}

	context() {
		let title = '';
		let view = this.app.workspace.getActiveViewOfType(MarkdownView);
		if (!view) {
			try {
				const leaves = this.app.workspace.getLeavesOfType('markdown');
				if (leaves && leaves.length) view = leaves[0].view;
			} catch (e) { /* ignore */ }
		}
		let filePath = '';
		if (view && view.file) {
			title = view.file.basename;
			filePath = view.file.path.replace(/\.md$/, '');
		}
		let heading = headingFromSelection(window.getSelection());
		if (!heading && view && view.file) {
			try {
				const cache = this.app.metadataCache.getFileCache(view.file);
				if (cache && cache.headings && cache.headings.length) heading = cache.headings[0].heading;
			} catch (e) { /* ignore */ }
		}
		return { title: title, heading: heading, path: filePath };
	}

	/* ---------- 内置浏览器（Web viewer）划词 ---------- */

	/* ---------- 总开关 ---------- */

	allowNote() {
		const m = this.settings.surface || 'all';
		return m === 'all' || m === 'note';
	}

	allowWeb() {
		const m = this.settings.surface || 'all';
		return m === 'all' || m === 'web';
	}

	surfaceLabel() {
		const m = this.settings.surface || 'all';
		const found = SURFACES.find((x) => x.id === m);
		return found ? t(found.label) : t('surfaceAll');
	}

	updateSurface() {
		const m = this.settings.surface || 'all';
		const webOn = this.allowWeb();
		/* 网页里彻底静音：网页脚本先停，插件这边再兜一层 */
		if (this.webSilenced !== !webOn) {
			this.webSilenced = !webOn;
			try {
				document.querySelectorAll('webview').forEach((wv) => {
					const r = wv.executeJavaScript('window.__brOff = ' + (webOn ? 0 : 1));
					if (r && typeof r.catch === 'function') r.catch(() => {});
				});
			} catch (e) { /* ignore */ }
		}
		if (!this.allowNote()) { this.hidePopup(); this.hideMiniBar(); }
		if (!webOn) { this.hidePopup(); this.hideMiniBar(); }
		if (webOn) this.attachWebviews();
	}

	async setSurface(mode) {
		this.settings.surface = mode;
		if (mode !== 'off') this.settings.surfaceLast = mode;
		await this.saveSettings();
		this.updateSurface();
	}

	hotkeyHint() {
		return Platform.isMacOS ? '⌘⇧Y' : 'Ctrl+Shift+Y';
	}

	async toggleSurface() {
		const m = this.settings.surface || 'all';
		await this.setSurface(m === 'off' ? (this.settings.surfaceLast || 'all') : 'off');
		const who = (this.manifest && this.manifest.name) || 'Asterisk';
		const sep = t('noticeSep');
		/* 总开关的反馈就这一条提示，给足时间并带上键位，免得像"没反应" */
		const key = this.hotkeyHint();
		if (this.settings.surface === 'off') new Notice(who + sep + tf('surfaceNoticeOff', key), 4000);
		else new Notice(who + sep + tf('surfaceNoticeOn', key), 4000);
	}

	openSurfaceMenu(evt) {
		const menu = new Menu();
		SURFACES.forEach((x) => {
			menu.addItem((item) => item
				.setTitle(t(x.label))
				.setChecked((this.settings.surface || 'all') === x.id)
				.onClick(() => { void this.setSurface(x.id); }));
		});
		if (evt && evt.clientX !== undefined) menu.showAtMouseEvent(evt);
		else menu.showAtPosition({ x: window.innerWidth / 2, y: window.innerHeight / 3 });
	}

	attachWebviews() {
		if (!this.allowWeb()) return;
		let list = [];
		try { list = Array.from(document.querySelectorAll('webview')); } catch (e) { return; }
		list.forEach((wv) => {
			/* 插件重载过：webview 元素还是同一个，但监听还挂在**上一个插件实例**上，
			   那样后续所有改动（列表位置、查询提示…）都不会生效。这里改挂到当前实例 */
			if (wv.__brAttached && wv.__brOwner === this) return;
			if (wv.__brHandler) {
				try { wv.removeEventListener('console-message', wv.__brHandler); } catch (e) { /* ignore */ }
				wv.__brHandler = null;
			}
			wv.__brAttached = true;
			wv.__brOwner = this;
			wv.__brHandler = (e) => this.onWebviewMessage(wv, e);
			wv.addEventListener('console-message', wv.__brHandler);
			const inject = () => {
				try {
					const r = wv.executeJavaScript(BR_WEB_SCRIPT);
					if (r && typeof r.catch === 'function') r.catch(() => {});
				} catch (err) { /* 页面还没就绪 */ }
			};
			['dom-ready', 'did-navigate', 'did-navigate-in-page'].forEach((ev) => wv.addEventListener(ev, inject));
			inject();
		});
	}

	onWebviewMessage(wv, e) {
		if (!this.allowWeb()) return;
		const msg = String((e && e.message) || '');
		if (msg.indexOf('__BR_DOWN__') === 0) {
			if (!this.pinned) this.hidePopup();
			this.hideMiniBar();
			return;
		}
		if (msg.indexOf('__BR_SEL__') !== 0) return;
		let d = null;
		try { d = JSON.parse(msg.slice(10)); } catch (err) { return; }
		if (!d || !d.text) return;
		const box = wv.getBoundingClientRect();
		if (!box.width || !box.height) return;
		const rect = {
			left: box.left + d.left,
			right: box.left + d.right,
			top: box.top + d.top,
			bottom: box.top + d.bottom,
		};
		const ctx = {
			title: d.title || '',
			heading: '',
			path: '',
			url: d.url || '',
			web: true,
		};
		if (d.near) ctx.near = d.near;
		if (this.settings.autoPopup) {
			this.hideMiniBar();
			void this.runTranslation(d.text, rect, ctx, d.sentence || '');
		} else {
			this.showMiniBar(d.text, rect, { x: rect.right, y: rect.bottom }, ctx, d.sentence || '');
		}
	}

	/* 划词时常见的干扰：把句号、引号一起选进来。首尾这些符号一律去掉再判断 */
	cleanSelection(text) {
		/* 在源码模式里划词会带进 markdown 的强调符号（**accountant**、__word__、*word*）：
		   词头、查词、笔记名都不该带这些符号 —— 只去掉强调用的 * 和成对的 _（词里的 _ 保留） */
		const t = String(text || '')
			.replace(/\*\*+/g, '')
			.replace(/__([^_\n]+)__/g, '$1')
			.replace(/^\*+|\*+$/g, '')
			.replace(/^_{1,2}|_{1,2}$/g, '');
		/* 先去掉首尾的引号、括号、空白；开头的句末标点也去掉 ——
		   划选时常多带进上一句的句号（". There was …"），留着会让"所在句"往前多退一句 */
		const head = t.replace(/^[\s"'\u201C\u201D\u2018\u2019(\[\uFF08\u3010\u300A.!?\u3002\uFF01\uFF1F\u2026]+/, '');
		const tail = head.replace(/[\s"'\u201C\u201D\u2018\u2019)\]\uFF09\u3011\u300B]+$/, '');
		const words = tail.split(/\s+/).filter(Boolean).length;
		/* 句子（4 个词以上）保留句末的 . ! ? —— 那是句子自己的标点，去掉就不是原句了；
		   词和短语则把尾部标点当误选去掉（hydropower. → hydropower） */
		const cut = (words >= 4
			? tail.replace(/[\s,;\uFF0C\uFF1B\u3001]+$/, '')
			: tail.replace(/[\s,;:!?\uFF0C\u3002\uFF1B\uFF1A\uFF01\uFF1F\u3001.!?\u2026]+$/, '')
		).trim();
		return cut || t.trim();
	}

	/* 只把 markdown / 双链标记去掉，保留句子原本的间距与标点。
	   和 cleanInlineMarkup 的区别：那个会折叠空白、并专为「送给模型」服务；
	   这个给「卡片里显示给人看」用，不能把多个空格压成一个、也不能动句子本身 */
	markupOff(text) {
		return String(text == null ? '' : text)
			.replace(/!?\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')   /* [[词|显示]] → 显示 */
			.replace(/\[\[([^\]]+)\]\]/g, '$1')                 /* [[词]] → 词 */
			.replace(/\[([^\]\n]*)\]\(([^)\n]*)\)/g, '$1')      /* [文字](网址) → 文字 */
			.replace(/\*\*([^*]+)\*\*/g, '$1')                    /* **粗体** */
			.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1$2')       /* *斜体* */
			.replace(/`([^`]+)`/g, '$1');                          /* `代码` */
	}

	/* 选区周围的原文：把选区用 ⟦ ⟧ 标出来，模型才能看清紧邻的是什么字母 */
	nearbyText() {
		try {
			const sel = window.getSelection();
			if (!sel || sel.rangeCount === 0) return '';
			const r = sel.getRangeAt(0);
			const node = r.startContainer;
			if (!node || node.nodeType !== 3) return '';
			const full = node.textContent || '';
			const start = Math.min(r.startOffset, full.length);
			const end = Math.min(r.endOffset, full.length);
			const picked = full.slice(start, end);
			if (picked.length > 120) return '';
			const a = Math.max(0, start - 800);
			const b = Math.min(full.length, end + 800);
			const before = full.slice(a, start);
			const after = full.slice(end, b);
			return (before + '\u27E6' + picked + '\u27E7' + after).replace(/\s+/g, ' ').trim();
		} catch (e) { return ''; }
	}

	async runTranslation(text, rect, ctxOverride, sentenceOverride, opts) {
		text = this.cleanSelection(text);
		const wordLike = isWordLike(text);
		const ctx = ctxOverride || this.context();
		if (!ctx.near) {
			const near = this.nearbyText();
			if (near) ctx.near = near;
		}
		const sentence = (sentenceOverride !== undefined && sentenceOverride !== null)
			? sentenceOverride
			: this.sentenceAroundSelection();
		this.state = {
			text: text,
			ctx: ctx,
			sentence: sentence,
			wordLike: wordLike,
			loading: true,
			error: '',
			offline: false,
			translation: '',
			entry: null,
			explain: '',
			explainLoading: false,
			structure: '',
			structLoading: false,
			structNone: false,
			explainError: '',
		};
		/* 小条上的「翻译」：卡片先占位但隐藏，等非 AI 的部分好了再露面 */
		this.showPopup(rect, (opts && opts.keepMini) ? { hidden: true } : null);
		await this.loadResult();
	}

	putCache(key, patch) {
		const cur = this.cache.get(key) || {};
		this.cache.set(key, Object.assign(cur, patch));
		this.saveCacheSoon();
	}

	/* 老缓存没有有道那几个补充栏目时：补一次免费查询（只动词条，不触发 AI），补完重画一次 */
	async fillExtras(st, key) {
		if (st && st.entry && st.entry.verdict === 'notword') return;   /* 碎片：不搬同拼写真词的补充栏目 */
		const yd = await this.svc.youdaoExtras(st.text);
		if (!yd || this.state !== st || !st.entry) return;
		if (yd.mnemonic) st.entry.mnemonic = yd.mnemonic;
		if (yd.derived && yd.derived.length) st.entry.derived = yd.derived;
		if (yd.discriminate && yd.discriminate.length) st.entry.discriminate = yd.discriminate;
		if (yd.exam) st.entry.exam = yd.exam;
		st.entry.xs = 1;
		this.putCache(key, { entry: st.entry });
		this.render();
	}

	/* 统一的缓存键：模式 + 文本 + 小标题 + 目标语言 */
	/* 缓存键里的"周围文本"先归一化：空白折叠、并去掉紧贴 ⟦ ⟧ 的空格
	   —— 否则同一个句子多划一个尾随空格就被当成新句子，白跑一次解析 */
	normNear(s) {
		return String(s || '')
			.replace(/\s+/g, ' ')
			.replace(/\s*\u27E6\s*/g, '\u27E6')
			.replace(/\s*\u27E7\s*/g, '\u27E7')
			.trim();
	}

	cacheKey(st, forceCtx) {
		const useCtx = (forceCtx === undefined) ? this.settings.contextAi : !!forceCtx;
		const head = (st.ctx && st.ctx.heading) || '';
		/* 碎片（比如 "ul"）在不同上下文里是完全不同的词，所以上下文也要进键 */
		const near = useCtx ? hashStr(this.normNear((st.ctx && st.ctx.near) || '')) : '';
		return (st.wordLike ? 'W:' : 'T:') + (useCtx ? 'C:' : 'F:') + st.text + '|' + head + '|' + near + '|' + (this.settings.sourceLang || '自动') + '>' + (this.settings.targetLang || '');
	}

	/* 同一张卡「语境开」那份缓存里有没有音标：词典没收录音标时借来用。
	   不看小标题 / 上下文（那两样会把缓存键拆成好几个），同一个词有就给 */
	siblingPhonetic(text) {
		if (!this.cache) return null;
		const pre = 'W:C:' + String(text == null ? '' : text) + '|';
		let uk = '';
		let us = '';
		this.cache.forEach((v, k) => {
			if (uk || us) return;
			if (String(k).indexOf(pre) !== 0) return;
			const e = v && v.entry;
			if (!e) return;
			uk = e.phoneticUk || '';
			us = e.phoneticUs || '';
		});
		if (!uk && !us) return null;
		return { uk: uk || us, us: us || uk };
	}

	/* 词条取数：AI（语境模式）→ 在线词典 → 本地词典，逐级降级 */
	async wordEntry(st, useCtx) {
		let entry = null;
		try {
			entry = useCtx
				? await this.svc.contextWord(st.text, st.ctx, st.sentence)
				: await this.svc.fastWord(st.text);
		} catch (err) {
			const local = await this.localLookup(st.text);
			if (local) entry = local;
			else {
				/* 先看另一模式缓存里有没有已经查过的词条（有就不重复查） */
				const sib = this.cache ? this.cache.get(this.cacheKey(st, true)) : null;
				if (!useCtx && sib && sib.entry && sib.entry.ai) entry = sib.entry;
				else {
					/* 联网时不许说"查不到"：一方没结果就换另一方再试
					   （免费词典没收录 → 交给 AI；AI 接口挂了 → 回落到免费词典） */
					try {
						entry = useCtx
							? await this.svc.fastWord(st.text)
							: await this.svc.contextWord(st.text, st.ctx, st.sentence);
					} catch (err2) {
						throw (err2 && err2.offline) ? err2 : err;
					}
				}
			}
		}
		if (!entry) return entry;

		/* 模型把划到的这一串当成碎片（notword），可这串字本身就是词典里有的真词
		   （从 poorest 里划出的 ore 这种）：按真词给词条 —— 用户要查的是这个词本身，
		   标签 / 音标 / 释义 / 例句照给；"它其实是原句里哪一段"由语境解析去讲 */
		if (useCtx && entry.verdict === 'notword') {
			let real = null;
			try { real = await this.svc.fastWord(st.text); } catch (e) { real = null; }
			if (!real) real = await this.localLookup(st.text);
			if (real && real.meaning) entry = real;
		}

		const local = await this.localLookup(st.text);
		/* 碎片（notword）不是一个"能查的单位"：别把同拼写的真词（从 poorest 里划出来的 ore、
		   tank 这种）的考纲标签、例句、补充栏目搬过来 —— 那是另一个词的东西 */
		const frag = entry.verdict === 'notword';

		/* 有道只给笼统的 v.；本地词表（ECDICT）分 vt. / vi.，能把 "v." 细化就细化：
		   本地只列了 vt. 或 vi. 就换过去，两个都有就写 vt./vi. */
		if (!frag && local && Array.isArray(entry.senses) && entry.senses.length) {
			const localAbbrs = [];
			const pushAb = (x) => {
				const k = String(x || '').toLowerCase().replace(/\.$/, '').trim();
				if (k && localAbbrs.indexOf(k) < 0) localAbbrs.push(k);
			};
			String(local.meaning || '').replace(/([a-z]{1,4})\./g, (m, g1) => { pushAb(g1); return m; });
			(Array.isArray(local.abbrs) ? local.abbrs : []).forEach(pushAb);
			const lm = String(local.pos || '').match(/\(([^)]*)\)/);
			if (lm) pushAb(lm[1]);
			const verbKinds = localAbbrs.filter((x) => x === 'vt' || x === 'vi');
			/* 本地这份更笼统（v. / vt. / vi. 之外）时，老规矩也要能换 */
			const localAbbr = lm ? lm[1].trim() : '';
			const generic = (localAbbr && localAbbr.length > 2) ? localAbbr.toLowerCase() : '';
			entry.senses.forEach((sn) => {
				const a = String(sn.abbr || '').toLowerCase().replace(/\.$/, '').trim();
				if (!a) return;
				if (a === 'v' && verbKinds.length) {
					/* 只有一种就细化（v. → vt. / vi.）；两种都有还是写回笼统的 v.（简洁） */
					if (verbKinds.length === 1) {
						sn.abbr = verbKinds[0] + '.';
						sn.pos = '动词';
					}
					return;
				}
				if (generic && generic !== a && generic.indexOf(a) === 0) {
					sn.abbr = localAbbr;
					sn.pos = POS_ZH[localAbbr.toLowerCase()] || sn.pos;
				}
			});
		}

		/* 考纲标签：两种模式都用「有道 exam_type ∪ 本地词表」，避免开关语境时标签不一样。
		   碎片不给标签（那不是它自己的词，标签会误导） */
		if (frag) {
			entry.tag = '';
		} else {
			const codes = [];
			const push = (c) => { const v = normalizeExamTag(c); if (v && codes.indexOf(v) < 0) codes.push(v); };
			String(entry.tag || '').split(/\s+/).forEach(push);
			if (!entry.tag) {
				/* 语境模式走 AI，没有有道那份考纲标签：补一次免费查询（结果进缓存） */
				const yt = await this.youdaoExamTags(st.text);
				String(yt || '').split(/\s+/).forEach(push);
			}
			if (local && local.tag) String(local.tag || '').split(/\s+/).forEach(push);
			entry.tag = codes.join(' ');
		}

		/* 语境关时：有道那份"整组没有词性"的近义词（各义项混在一起）交给 AI 挑一遍 */
		if (!useCtx && entry && Array.isArray(entry.syno) && entry.syno.length
			&& entry.syno.some((x) => !String((x && x.pos) || '').trim())) {
			try {
				entry.syno = await this.svc.vetSyno(st.text, entry.meaning || '', entry.syno);
			} catch (e) { /* 失败就保持原样 */ }
		}

		/* 语境开时：例句一律换成"关语境那份"（有道 / 本地词典），这样开不开语境例句完全一样。
		   拿不到有道的（词太生僻 / 临时网络问题）才保留 AI 的例句作兜底。
		   注意：助记 / 同根词 / 词语辨析 / 考试信息 只在关语境（有道词条）时出，语境开不掺这些 */
		if (useCtx && entry && !frag) {
			try {
				const yd = await this.svc.fastWord(st.text);
				if (yd) {
					if (Array.isArray(yd.examples)) entry.examples = yd.examples;
					/* 只给"例句词性覆盖"用：卡片本身仍显示 AI 的释义，不渲染这份 senses */
					if (Array.isArray(yd.senses) && yd.senses.length) entry.dictSenses = yd.senses;
					entry.exDone = true;
				}
			} catch (e) { /* 拿不到有道的就保留 AI 的例句 */ }
		}

		/* 词典里查不到音标（aberrational 这类生僻词、很多人名）：
		   先用本地词表补，再借「语境开」那份里模型给的音标 —— 都不花额外请求 */
		if (entry && !frag && !entry.phoneticUk && !entry.phoneticUs) {
			if (local && (local.phoneticUk || local.phoneticUs)) {
				entry.phoneticUk = local.phoneticUk || local.phoneticUs;
				entry.phoneticUs = local.phoneticUs || local.phoneticUk;
			} else if (!useCtx) {
				const sib = this.siblingPhonetic(st.text);
				if (sib) { entry.phoneticUk = sib.uk; entry.phoneticUs = sib.us; }
			}
		}

		/* 没有候选形式时（有道词条 / 本地词典 / 模型没给）：本地词形表能还原就补上 */
		if (!(entry.forms && entry.forms.length)) {
			const forms = await this.localFormsFor(st.text);
			if (forms.length) entry.forms = forms;
		}
		/* 例句高亮 + 按句意标词性 = 一次 AI 调用（约 0.7 秒）。
		   这一步不卡卡片：先按词典给的高亮 / 词形兜底渲染出来，模型回来后再补标并重画
		   （在 loadResult 里 fire-and-forget 调 fillExamplePos；这里是本地判断"还要不要补"） */
		if (Array.isArray(entry.examples) && entry.examples.length) {
			/* 另一种模式已经挑过了：直接沿用它的例句（本地判断，不花钱） */
			if (!this.adoptSiblingExamples(entry, st)) {
				const single = !!(st.wordLike && !/\s/.test(String(st.text || '').trim()));
				const miss = entry.examples.filter((x) => exEn(x) && !String((x && x.hi) || '').trim());
				if (miss.length || single) {
					entry.exNeedsMarks = true;
					entry.exSingle = single;
				}
			}
		}
		return entry;
	}

	async loadResult() {
		const st = this.state;
		if (!st) return;
		/* 没填 API Key 时不能硬走 AI —— 别人第一次装插件就是这样，
		   否则卡片上只会甩一句"未填写 API Key"，看着像坏了。
		   这里自动降到「免费链路」（词典直译 + 有道词典），功能照样能用。 */
		const noKey = !String(this.settings.apiKey || '').trim();
		const autoFast = this.settings.contextAi && noKey;
		const useCtx = this.settings.contextAi && !autoFast;
		/* 自动降级时在卡片上留一句说明（只在真的没 Key 时出现），
		   免得用户以为讲解坏了。填上 Key 后立刻恢复正常，不用重载 */
		if (autoFast && this.settings.showExplain) {
			st.explainError = '';
		}
		st.error = '';
		st.offline = false;
		st.explainError = '';
		st.structError = '';
		st.explainLoading = false;

		await this.readyCache();
		const cacheKey = this.cacheKey(st);

		/* 缓存（内存里那份）已经有这一条 = 不用等网络，直接出内容。
		   以前这里是无条件 st.loading = true + 清空 explain/structure + render()，
		   然后才去读缓存 —— 于是"已经查过、缓存明明在内存里"的情况下，
		   每次切换语境都还会先画一帧"查询中"（卡片从 459px 塌到 87px），
		   用户看到的就是"查过了怎么还闪"（2026-11-23 用户反复指出）。
		   现在：命中就完全不进 loading 分支，一次渲染直接给出最终内容。 */
		const warm = this.cache.get(cacheKey);
		const warmUsable = !!(warm && (st.wordLike
			? (warm.entry || warm.kind)
			: String(warm.translation || '').trim()));
		if (!warmUsable) {
			st.loading = true;
			st.explain = '';
			st.structure = '';
			st.structNone = false;
			this.render();
		} else {
			st.loading = false;
		}

		/* 语境开时：词条 / 讲解跟模式无关，先借用另一模式缓存里的，省一次 AI。
		   语境关时不能借（要先看免费词典有没有，有就换回词典式词条） */
		if (!this.cache.has(cacheKey) && this.settings.contextAi) {
			const otherKey = this.cacheKey(st, false);
			const other = this.cache.get(otherKey);
			if (other && (other.entry || other.explain || other.structure)) {
				const patch = {};
				/* 只借 AI 查过的词条；词典词条不借（语境开时该由 AI 给） */
				if (other.entry && other.entry.ai) patch.entry = other.entry;
				if (other.explain) patch.explain = other.explain;
				if (other.structure) patch.structure = other.structure;
				if (other.structNone) patch.structNone = true;
				this.putCache(cacheKey, patch);
			}
		}
		if (this.cache.has(cacheKey)) {
			const hit = this.cache.get(cacheKey);
			/* 上一次判定的结果要认：判过"其实是句子"就直接走句子路、判过"其实是词组"就直接走词条路，
			   不再重复问模型，也不会同一段一会儿词一会儿句（重复划同一段 = 0 次请求） */
			let flipped = false;
			/* 一次划词最多换一次身份：两边缓存都存着"对方才对"的标记时，来回翻会让卡片转好几秒 */
			const canFlip = (st.flips || 0) < 1;
			const hv = String((hit.entry && hit.entry.verdict) || '').toLowerCase();
			if (canFlip && st.wordLike && hit.entry && (hv === 'sentence' || hv === 'passage')) {
				st.wordLike = false;
				flipped = true;
			}
			const cachedKind = String(hit.kind || '').toLowerCase();
			/* 缓存里的 kind 可以直接信（同一段重复划 = 0 次请求）。
			   唯一例外：缓存说 phrase/word，但这一段在本地判据里**明显不是一条能背的词条**
			   （太长 / 是句子的一部分）—— 那种情况缓存很可能是历史上模型的误判，
			   交给词条提示词里的「长片段按整段翻译处理」那条规则去纠（见 contextWord 的 meaning 说明）。 */
			if (canFlip && !st.wordLike && (cachedKind === 'phrase' || cachedKind === 'word')) {
				st.wordLike = true;
				flipped = true;
			}
			/* 换了身份就按新身份重跑一次：会命中另一边的缓存 */
			if (flipped) {
				st.flips = (st.flips || 0) + 1;
				await this.loadResult();
				return;
			}
			/* 关闭语境时词条来自免费词典：老缓存没有新分栏（词性分段/例句译文）就重取一次，不花钱 */
			const staleFree = !!(st.wordLike && !useCtx && hit.entry && !hit.entry.ai
				&& !(hit.entry.senses && hit.entry.senses.length));
			/* 老缓存的释义里还残留有道那类专名义项（【名】（Report）…（人名））也重取一次（免费） */
			const staleName = !!(hit.entry && !hit.entry.ai && Array.isArray(hit.entry.senses)
				&& hit.entry.senses.some((sn) => isProperNameGloss(sn && sn.meaning)));
			/* 老缓存的词性缩写没认出来（「n．一个常见的英文男子名…」整条当释义 → 胶囊变成纯文本）也重取一次（免费） */
			const staleAbbr = !!(hit.entry && !hit.entry.ai && Array.isArray(hit.entry.senses)
				&& hit.entry.senses.some((sn) => !String((sn && sn.abbr) || '').trim() && posAbbrHead(sn && sn.meaning)));
			/* 核心内容缺了（词卡缺词条 / 句卡缺译文）就不能算命中：否则会卡成空白卡片。
			   但缓存里的讲解 / 结构可以先用上，缺的那部分照常去取。 */
			const coreMissing = st.wordLike ? !hit.entry : !String(hit.translation || '').trim();
			/* 老 AI 词条：作废重取一次（换成 pos_all 版、以及"成分只在完整句里才给"的新规则）。
			   碎片（notword）本来就没有 pos_all，只看版本记号，免得每次都白跑一次模型 */
			const staleAi = !!(st.wordLike && useCtx && hit.entry && hit.entry.ai
				&& (hit.entry.verdict === 'notword'
					? hit.entry.posRule !== 3
					: (!hit.entry.posAll || hit.entry.posRule !== 3)));
			if (staleFree || staleName || staleAbbr || staleAi) this.cache.delete(cacheKey);
			else if (coreMissing) {
				st.explain = hit.explain || '';
				st.structure = hit.structure || '';
				st.structNone = !!hit.structNone;
			}
			else {
			st.loading = false;
			st.entry = hit.entry || null;
			/* 单词/短语卡片的"译文"就是词条释义。
			   写缓存时只存了 entry、从没存过 translation，所以这里**不能**光读
			   hit.translation —— 否则缓存命中后 translation 永远是空，
			   卡片上译文区整块消失（2026-11-23 用户报"语境切换不回去"就是这个：
			   开关已经切了，但 render 拿不到 translation，内容不变）。
			   句子模式才用 hit.translation。 */
			st.translation = st.wordLike
				? String((st.entry && st.entry.meaning) || '')
				: (hit.translation || '');
			/* 老缓存里没有候选形式：本地能还原就补上（悬停列表不用等刷新） */
			if (st.entry && !(st.entry.forms && st.entry.forms.length)) {
				const forms = await this.localFormsFor(st.text);
				if (forms.length) {
					st.entry.forms = forms;
					/* 同样只在「语境开」时拦降级词条；语境关照常回写 */
					if (!(useCtx && !st.entry.ai)) this.putCache(cacheKey, { entry: st.entry });
				}
			}
			/* 老缓存里没有音标（词典本身就没收录）：本地词表有就补，或借「语境开」那份里模型给的 */
			if (st.entry && !st.entry.phoneticUk && !st.entry.phoneticUs) {
				const local = await this.localLookup(st.text);
				let uk = (local && (local.phoneticUk || local.phoneticUs)) || '';
				let us = (local && (local.phoneticUs || local.phoneticUk)) || '';
				if (!uk && !useCtx) {
					const sib = this.siblingPhonetic(st.text);
					if (sib) { uk = sib.uk; us = sib.us; }
				}
				if (uk || us) {
					st.entry.phoneticUk = uk;
					st.entry.phoneticUs = us;
					if (!(useCtx && !st.entry.ai)) this.putCache(cacheKey, { entry: st.entry });
					this.render();
				}
			}

			/* 语境开的老缓存：例句还是 AI 写的那份 → 换成"关语境那份"（一次免费查询） */
			if (st.entry && st.entry.ai && !st.entry.exDone) void this.fillAiExamples(st, cacheKey);

			/* 老缓存的例句还没有"按句意标的词性"（单个词的卡片才需要）：补一次小调用，写回缓存 */
			if (st.entry && st.wordLike && !/\s/.test(String(st.text || '').trim())
				&& Array.isArray(st.entry.examples) && st.entry.examples.length
				&& st.entry.examples.some((x) => exEn(x) && !String(x.posLabel || '').trim() && !x.posTried)) {
				void this.fillExamplePos(st, cacheKey);
			}

			/* 关语境的老缓存里没有「助记 / 同根词 / 词语辨析 / 考试信息」：补一次免费查询（不花钱），补完重画。
			   语境开不掺这几栏（AI 词条保持 AI 给的样子） */
			if (st.entry && st.wordLike && !useCtx && !st.entry.xs) void this.fillExtras(st, cacheKey);
			st.explain = hit.explain || '';
			st.structure = hit.structure || '';
			st.structNone = !!hit.structNone;
			this.render();
			if (this.settings.autoSpeak && !st.wordLike) this.speak(st.text, 'text', 'en', undefined, 'auto');
			/* 命中缓存但讲解 / 结构还没算过：补上（否则卡片下面两块是空的，刷新也像是没反应） */
			if (!st.explain && useCtx && this.settings.showExplain) this.requestExplain(st, cacheKey);
			/* 句子拆解跟「语境」开关无关（只要拆解开着、且不是单个词就做） */
			if (!st.structure && !st.structNone && this.settings.showStructure) {
				const wc = String(st.text || '').trim().split(/\s+/).filter(Boolean).length;
				if (!st.wordLike || wc >= 2) this.requestStructure(st, cacheKey);
			}
			return;
			}
		}

		const wantExplain = useCtx && this.settings.showExplain;
		/* 划的是短语或句子就交给模型判断要不要做句子拆解；单个词不做。
		   拆解是独立开关，跟「语境」没关系：关着语境也要照常拆 */
		const words = String(st.text || '').trim().split(/\s+/).filter(Boolean).length;
		if (this.settings.showStructure && (!st.wordLike || words >= 2)) this.requestStructure(st, cacheKey);

		try {
			if (st.wordLike) {
				const entry = await this.wordEntry(st, useCtx);
				/* 模型说"这其实是小句"（无标点的短句被启发式当成词了，如 "the cat sat"）：
				   不按词条办，改走句子路重来一遍（只有判错的少数情况会多这一次请求） */
				if (entry && (entry.verdict === 'sentence' || entry.verdict === 'passage')) {
					/* 记住这个判定：下次划同一段直接切句子路，不用再问一遍
					   （已经换过一次身份就不再记，避免和句子那边互相推翻） */
					if ((st.flips || 0) < 1) this.putCache(cacheKey, { entry: { verdict: 'sentence', ai: true } });
					st.wordLike = false;
					st.entry = null;
					st.translation = '';
					st.explain = '';
					st.structure = '';
					st.structNone = false;
					if ((st.flips || 0) < 1) st.flips = (st.flips || 0) + 1;
					await this.loadResult();
					return;
				}
				st.entry = entry;
				st.translation = entry.meaning || '';
				/* **只在「语境开」时拦降级词条**，语境关必须照常写缓存。
				   背景：wordEntry 在 AI 失败时会退回本地/免费词典（那条 entry 是 ai:false）。
				   语境开的键（W:C:）里存了词典版，就等于永久覆盖了"语境开 = AI 词条"这个约定
				   —— 以后打开语境读到的也是词典版，而且 AI 恢复了也不会重查。
				   但语境关的键（W:F:）本来就是词典版！而且语境关经常拿不到 AI，
				   一律不写的话每次切回语境关都要重查一遍 —— 那就是"已经查过还要显示查询中"
				   （2026-11-23 用户报，是我上一版把判断写宽了）。 */
				const degradeSkip = useCtx && !(entry && entry.ai);
				if (entry && !degradeSkip) this.putCache(cacheKey, { entry: entry });
				/* 例句高亮 / 词性那次 AI 调用放到后台：卡片先出来，标好再补上（不阻塞） */
				if (entry && entry.exNeedsMarks && !entry.exPicked) {
					void this.fillExamplePos(st, cacheKey, { repick: !!entry.exSingle });
				}
			} else {
				/* 灰区（短、无句末标点）顺手问一句"这是不是其实个词组"：
				   模型说是词组/单词，就改走词条路重来（只有这种边界情况多一次请求） */
				const amb = useCtx && sentenceAmbiguous(st.text);
				const out = useCtx
					? await this.svc.contextTranslate(st.text, st.ctx, amb)
					: await this.svc.fastTranslate(st.text);
				if (out && typeof out === 'object') {
					const k = String(out.kind || '').toLowerCase();
					/* 已经换过一次身份（多半是词条那边判过"sentence"）：就以句子收尾，别再翻回去 */
					if ((k === 'phrase' || k === 'word') && (st.flips || 0) < 1) {
						/* 记住这个判定：下次划同一段直接走词条路，不用再问一遍 */
						this.putCache(cacheKey, { kind: k });
						st.wordLike = true;
						st.entry = null;
						st.translation = '';
						st.explain = '';
						st.structure = '';
						st.structNone = false;
						st.flips = (st.flips || 0) + 1;
						await this.loadResult();
						return;
					}
					st.translation = out.translation || '';
					if (amb) this.putCache(cacheKey, { kind: 'sentence' });   /* 判过是句子：记住，省得下次再问 */
				} else {
					st.translation = out;
				}
				this.putCache(cacheKey, { translation: st.translation });
			}
			st.loading = false;
			this.render();
			if (this.settings.autoSpeak && !st.wordLike) this.speak(st.text, 'text', 'en', undefined, 'auto');
			if (wantExplain) {
				if (countSentences(st.text) > 1) st.sentence = '';
				this.requestExplain(st, cacheKey);
			}
		} catch (err) {
			st.loading = false;
			st.explainLoading = false;
			st.offline = !!(err && err.offline);
			st.error = (err && err.message) ? err.message : String(err);
			if (st.offline) this.scheduleOfflineRetry(st);
			this.render();
		}
	}

	/* 请求语境解释：等译文就绪后再发，输入的【已有翻译】才有内容 */
	requestExplain(st, cacheKey) {
		if (!st || st.explainLoading || st.explain) return;
		const key = cacheKey || this.cacheKey(st);
		st.explainLoading = true;
		st.explainStartedAt = Date.now();
		this.render();
		return this.svc.contextExplain(cleanInlineMarkup(st.text), st.ctx, st.sentence, st.translation)
			.then((txt) => {
				st.explain = txt;
				st.explainLoading = false;
				this.putCache(key, { explain: txt });
				if (this.state === st) this.render();
			})
			.catch((e) => {
				if (this.state !== st) return;
				st.explainLoading = false;
				st.offline = !!(e && e.offline);
				st.explainError = (e && e.message) ? e.message : String(e);
				this.render();
			});
	}

	/* 请求这句的结构分析（自动命中或手动点都走这里） */
	requestStructure(st, cacheKey) {
		if (!st || st.structLoading || st.structure || st.structNone) return;
		const key = cacheKey || this.cacheKey(st);
		st.structLoading = true;
		st.structError = '';
		st.structStartedAt = Date.now();
		this.render();
		/* 送给模型的正文先清掉行内标记（尤其 [文字](网址)，否则"抓主干"会把整条网址抄出来） */
		return this.svc.sentenceStructure(cleanInlineMarkup(String(st.text || '').trim()), st.ctx, st.sentence).then((txt) => {
			const raw = String(txt || '').trim();
			st.structLoading = false;
			/* 模型判断"不值得做结构分析"：不显示这一节，并把判断缓存下来 */
			if (!raw || /^NONE$/i.test(raw) || raw.length < 12) {
				st.structNone = true;
				st.structure = '';
				this.putCache(key, { structure: '', structNone: true });
			} else {
				st.structNone = false;
				st.structure = raw;
				this.putCache(key, { structure: raw, structNone: false });
			}
			if (this.state === st) this.render();
		}).catch((err) => {
			st.offline = !!(err && err.offline);
			st.structLoading = false;
			st.structError = (err && err.message) ? String(err.message) : String(err || '失败');
			if (this.state === st) this.render();
		});
	}

	/* ---------- 弹窗 ---------- */

	hidePopup() {
		if (this.retryTimer) { window.clearTimeout(this.retryTimer); this.retryTimer = null; }
		this.hideTip();
		this.hideMenu();
		this.detachDrag();
		this.pinned = false;
		/* 卡片关掉 = 这一次「面板」到此为止：历史条从头计数。
		   于是"划一个 → 钉住 → 再划一个"就是 2/2，而不会把上次的旧记录带进来 */
		this.history = [];
		this.histPos = -1;
		if (this.popup && this.popup.parentElement) this.popup.parentElement.removeChild(this.popup);
		this.popup = null;
	}

	/* ---------- 生词本 ---------- */

	async ensureFolder(folder) {
		const parts = String(folder).split('/').filter(Boolean);
		let cur = '';
		for (const p of parts) {
			cur = cur ? cur + '/' + p : p;
			if (!this.app.vault.getAbstractFileByPath(cur)) {
				try { await this.app.vault.createFolder(cur); } catch (e) { /* 已存在 */ }
			}
		}
	}

	/* 选区所在的整句（拿不到就返回空串）。
	   注意：不能拿 DOM 文本节点当"整句"——在 Obsidian 里一个文本节点常常只是半行甚至整段，
	   那样切出来会把选区后面一大截全记上。所以先取"段落文本 + 选区偏移"，再按句末标点切。 */
	sentenceAroundSelection() {
		try {
			const sel = window.getSelection();
			if (!sel || sel.rangeCount === 0) return '';
			const r = sel.getRangeAt(0);
			if ((this.popup && this.popup.contains(r.startContainer))
				|| (this.miniBar && this.miniBar.contains(r.startContainer))) return '';
			const blk = this.blockTextForRange(r);
			if (!blk || !blk.text) return '';
			const full = blk.text;
			const a0 = Math.max(0, Math.min(blk.start, full.length));
			const b0 = Math.max(a0, Math.min(blk.end, full.length));
			let a = a0;
			let b = b0;
			/* 划中的本身就是一句完整句子（首字母大写 + 句末标点）时，就用它当"所在句"，
			   不要再往前/往后扩：否则会把前面的链接文字、小标题一起卷进来
			   （笔记里常写成 **[[标题|The belief that…]]** In 1940, … 这种，链接里没有句号） */
			const selRaw = cleanInlineMarkup(this.cleanQuote(full.slice(a0, b0))).trim();
			const looksSentence = /^[A-Z0-9"“'‘(（\[]/.test(selRaw)
				&& /[.!?。！？]["”'’）)\]]?$/.test(selRaw)
				&& selRaw.length >= 8 && selRaw.length <= 400;
			if (looksSentence) return selRaw;
			/* 选区紧跟在双链后面（笔记里常把链接当小标题用，链接文字里没有句号）：
			   不要越过它往前找句子，否则会把链接文字也当成"所在句"的一部分 */
			const afterLink = /\]\][*_]{0,2}[ \t]*$/.test(full.slice(0, a0));
			if (!afterLink) {
				while (a > 0 && !/[.!?。！？]/.test(full[a - 1])) a--;
			}
			/* 兜底：往回找到的那一段里如果夹着双链的收尾（`]]**`），就从链接结束之后算起，
			   别把链接的显示文字当成句子的前半截 */
			const seg = full.slice(a, a0);
			const li = seg.lastIndexOf(']]');
			if (li >= 0) a = a0 - seg.slice(li + 2).replace(/^[*_\s]+/, '').length;
			/* 选区里已经有句末标点（比如划的就是一个完整句子）时，不要再往后吞下一句：
			   否则"所在句"会变成两句，句子拆解就会跑去分析后面那句 */
			if (!/[.!?。！？]/.test(full.slice(a0, b0))) {
				while (b < full.length && !/[.!?。！？]/.test(full[b])) b++;
				if (b < full.length) b++;
			}
			const out = cleanInlineMarkup(this.cleanQuote(full.slice(a, b)));
			return (out.length >= 6 && out.length <= 400) ? out : '';
		} catch (e) { return ''; }
	}

	/* 段落全文 + 选区在其中的起止偏移：优先用编辑器源码（最准），失败再回落到 DOM */
	blockTextForRange(r) {
		try {
			const view = this.app.workspace.getActiveViewOfType(MarkdownView);
			if (view && view.editor && view.contentEl && view.contentEl.contains(r.startContainer)) {
				const ed = view.editor;
				const from = ed.getCursor('from');
				const to = ed.getCursor('to');
				let start = from.line;
				while (start > 0 && (ed.getLine(start - 1) || '').trim() !== '') start--;
				let end = to.line;
				const last = ed.lineCount() - 1;
				while (end < last && (ed.getLine(end + 1) || '').trim() !== '') end++;
				if (end - start > 40) end = Math.min(last, from.line + 20);   /* 整篇没有空行时不至于扫一整篇 */
				const parts = [];
				let offset = 0;
				let s = -1;
				let e = -1;
				for (let i = start; i <= end; i++) {
					const line = ed.getLine(i) || '';
					if (i === from.line) s = offset + Math.min(from.ch, line.length);
					if (i === to.line) e = offset + Math.min(to.ch, line.length);
					parts.push(line);
					offset += line.length + 1;   /* 行与行之间按一个空格算 */
				}
				if (s < 0) s = 0;
				if (e < s) e = s;
				return { text: parts.join(' '), start: s, end: e };
			}
		} catch (err) { /* 回落到 DOM */ }
		return this.blockTextFromDom(r);
	}

	blockTextFromDom(r) {
		try {
			const node = r.startContainer;
			const el = (node && node.nodeType === 3) ? node.parentElement : node;
			if (!el || !el.closest) return null;
			const blk = el.closest('p, li, blockquote, td, th, h1, h2, h3, h4, h5, h6, .cm-line') || el;
			const full = blk.textContent || '';
			if (!full) return null;
			const mk = (c, o) => { const rg = document.createRange(); rg.setStart(blk, 0); rg.setEnd(c, o); return rg.toString().length; };
			return { text: full, start: mk(r.startContainer, r.startOffset), end: mk(r.endContainer, r.endOffset) };
		} catch (e) { return null; }
	}

	/* 出处/引文里不留 markdown 记号：**加粗**、[[笔记|别名]]、行末 ^blockId */
	cleanQuote(t) {
		return String(t || '')
			.replace(/\[\[([^\[\]|\n]*)\|([^\[\]\n]*)\]\]/g, '$2')
			.replace(/\[\[([^\[\]\n]*)\]\]/g, '$1')
			.replace(/`+/g, '')
			.replace(/\*+/g, '')
			.replace(/\s*\^[A-Za-z0-9][A-Za-z0-9-]{3,}\s*$/g, '')
			.replace(/\s+/g, ' ')
			.trim();
	}

	/* 单词的出处：整句太长时只留包含这个词的那一小节（逗号/分号/破折号之间），
	   免得为查一个词把一整句四五十个词都记进笔记 */
	tightQuote(sentence, word) {
		const s = String(sentence || '').trim();
		if (!s || s.length <= 160) return s;
		const w = String(word || '').trim();
		const at = w ? s.toLowerCase().indexOf(w.toLowerCase()) : -1;
		if (at < 0) return s;
		const isCut = (c) => /[,;:—–]/.test(c);
		let a = at;
		while (a > 0 && !isCut(s[a - 1])) a--;
		let b = at + w.length;
		while (b < s.length && !isCut(s[b])) b++;
		let out = s.slice(a, b).replace(/^[\s,;:—–]+/, '').replace(/[\s,;:—–]+$/, '').trim();
		out = out.replace(/[\s,]+(and|but|or|with|that|which|to|of|in|on|for|as)$/i, '').trim();
		return out.length >= 20 ? out : s;
	}

	/* 引文里把这个词（连同它的完整词形，如 supplement → supplemented）加粗，找不到就原样 */
	boldMark(text, word) {
		/* 先把旧的加粗记号清掉：否则重修一次就多一层星号（**x** → ****x****） */
		const s = String(text || '').replace(/\*\*/g, '');
		const w = String(word || '').trim();
		if (!s || !w) return s;
		const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
		const re = /\s/.test(w)
			? new RegExp('\\b' + esc(w) + '\\b', 'i')                    /* 短语：整体加粗 */
			: new RegExp('\\b' + esc(w) + "[A-Za-z'\u2019]*", 'i');      /* 单词：连词尾一起，粗体边界落在词上 */
		return re.test(s) ? s.replace(re, (m) => '**' + m + '**') : s;
	}

	/* 出处块：引文（可加粗关键词）＋ 出处链接；成分用斜体接在句子末尾 */
	sourceLines(sentence, ctx, mark, role) {
		const L = [];
		if (sentence) {
			let q = this.boldMark(String(sentence).replace(/\n+/g, ' '), mark);
			if (role) q = q.replace(/\s+$/, '') + ' *' + String(role).trim() + '*';
			L.push('> ' + q);
		}
		if (ctx && ctx.url) {
			const t = String(ctx.title || ctx.url).replace(/[\[\]]/g, '');
			L.push('> —— [' + t + '](' + ctx.url + ')');
			return L;
		}
		const target = (ctx && (ctx.ref || ctx.path)) || (ctx && ctx.title);
		if (target) L.push('> —— [[' + target + ']]');
		return L;
	}

	/* 词典那份释义：所有词性 + 每个词性的所有释义，按词典给的顺序归成一组一组。
	   词性只认得出 vt./vi. 里的一种时照它写，两种都在才并成 v.（跟卡片同一个口径）；
	   同一个词性下有重复的释义也只留一份 */
	noteSenses(e) {
		const full = (e && Array.isArray(e.sensesFull) && e.sensesFull.length) ? e.sensesFull
			: ((e && Array.isArray(e.senses)) ? e.senses : []);
		const fam = (a) => {
			const k = String(a || '').toLowerCase().replace(/\.$/, '').trim();
			return (k === 'vt' || k === 'vi') ? 'v' : k;
		};
		const raw = {};
		full.forEach((sn) => {
			const k = String((sn && sn.abbr) || '').toLowerCase().replace(/\.$/, '').trim();
			if (k) raw[k] = 1;
		});
		const mergeV = !!(raw.vt && raw.vi);   /* 及物、不及物都列了才并成一个「动词」 */
		const out = [];
		full.forEach((sn) => {
			let abbr = String((sn && sn.abbr) || '').trim();
			if (mergeV && fam(abbr) === 'v') abbr = 'v.';
			const body = String((sn && sn.meaning) || '').replace(/\s+/g, ' ').trim();
			if (!body) return;
			let zh = String((sn && sn.pos) || '').trim();
			if (abbr === 'v.' && mergeV) zh = POS_ZH['v.'] || zh;
			const key = abbr.toLowerCase() + '\u0000' + zh;
			const hit = out.find((g) => g.key === key);
			if (hit) {
				if (hit.meanings.indexOf(body) < 0) hit.meanings.push(body);
				return;
			}
			out.push({ key: key, pos: zh, abbr: abbr, meanings: [body] });
		});
		return out;
	}

	/* 记笔记用的词条：模型那份给讲解（搭配 / 词根家族 / 易混辨析 / 记一记…），
	   词典那份给"所有词性 + 每个词性的所有释义"。两份并行取，模型没回来就全用词典那份 */
	async noteWordEntry(text, ctx2, sentence) {
		const got = await Promise.all([
			this.svc.vocabEntry(text, ctx2).catch(() => null),
			this.wordEntry({ text: text, ctx: ctx2, sentence: String(sentence || ''), wordLike: true }, false)
				.catch(() => null),
		]);
		const ai = got[0];
		const dict = got[1];
		if (!ai) return dict;
		if (dict) {
			const full = (Array.isArray(dict.sensesFull) && dict.sensesFull.length) ? dict.sensesFull
				: (Array.isArray(dict.senses) ? dict.senses : []);
			if (full.length && !(Array.isArray(ai.sensesFull) && ai.sensesFull.length)) ai.sensesFull = full;
			/* 释义后面要挂例句：词典那批带词性和中文译文，排前面；模型那批跟在后面补空 */
			const pool = [];
			const pushEx = (x) => {
				const en = String(exEn(x) || '').trim().toLowerCase();
				if (!en) return;
				if (pool.some((y) => String(exEn(y) || '').trim().toLowerCase() === en)) return;
				pool.push(x);
			};
			(Array.isArray(dict.examples) ? dict.examples : []).forEach(pushEx);
			(Array.isArray(ai.examples) ? ai.examples : []).forEach(pushEx);
			if (pool.length) ai.examplesPool = pool;
			if (!ai.pos && dict.pos) ai.pos = dict.pos;
			if (!ai.uk && dict.phoneticUk) ai.uk = String(dict.phoneticUk).replace(/^\/+|\/+$/g, '');
			if (!ai.us && dict.phoneticUs) ai.us = String(dict.phoneticUs).replace(/^\/+|\/+$/g, '');
		}
		return ai;
	}

	/* 词性归族：v./vt./vi./aux 算一类，adj./a. 一类，adv./r. 一类，其余按原样 */
	senseFam(k) {
		const x = String(k == null ? '' : k).toLowerCase().replace(/\.$/, '').trim();
		if (['v', 'vt', 'vi', 'aux', 'modal'].indexOf(x) >= 0) return 'v';
		if (['a', 'adj'].indexOf(x) >= 0) return 'adj';
		if (['r', 'adv'].indexOf(x) >= 0) return 'adv';
		return x;
	}

	/* 笔记里给释义配的例句：词典那批带词性 / 中文译文，模型那批没词性只补空。
	   返回 [{pos:[族], en, zh}]，按池子里的顺序 */
	noteExampleRows(e) {
		const list = (e && Array.isArray(e.examplesPool) && e.examplesPool.length) ? e.examplesPool
			: ((e && Array.isArray(e.examples)) ? e.examples : []);
		const rows = [];
		(list || []).forEach((x) => {
			const en = String(exEn(x) || '').replace(/\s+/g, ' ').trim();
			if (!en) return;
			if (rows.some((r) => r.en.toLowerCase() === en.toLowerCase())) return;
			let zh = String(exZh(x) || '').trim();
			if (!zh) {
				try { zh = String((this.cache && this.cache.get('E:' + hashStr(en.toLowerCase()))) || '').trim(); } catch (err) { zh = ''; }
			}
			const pos = (Array.isArray(x && x.pos) ? x.pos : []).map((k) => this.senseFam(k)).filter(Boolean);
			rows.push({ pos: pos, en: en, zh: zh, hi: String((x && x.hi) || '').trim() });
		});
		return rows;
	}

	/* 给一行释义挑例句：先找词性对得上的（同族即算命中），没有再用没标词性的那条补 */
	pickNoteExample(rows, sense, used) {
		const fam = this.senseFam((sense && sense.abbr) || '');
		const free = (r) => (used || []).indexOf(r) < 0;
		if (fam) {
			const hit = (rows || []).find((r) => free(r) && r.pos.indexOf(fam) >= 0);
			if (hit) return hit;
		}
		return (rows || []).find((r) => free(r) && !r.pos.length) || null;
	}

	/* 单词 / 短语笔记的正文：标题、释义（全部词性和释义，每条挂一个例句）、词根，然后是模型写的各节 */
	buildWordNote(word, e, sentence, ctx) {
		const q = (v) => String(v || '').replace(/"/g, "'");
		const L = [];
		L.push('---');
		L.push('word: ' + word);
		/* 短语 / 词组 / 碎片没有"词性"这回事：既不写进属性，释义里也不标 */
		const phrase = /\s/.test(String(word).trim()) || (e && e.verdict === 'notword');
		if (e.pos && !phrase) L.push('pos: "' + q(e.pos) + '"');
		if (e.meaning) L.push('meaning: "' + q(e.meaning) + '"');
		if (e.root) L.push('root: ' + e.root);
		L.push('tags:');
		/* 短语打 phrase、单词打 vocabulary —— 别把短语标成 vocabulary
		   （2026-12-03 用户报：a heap of 这种被标成了 vocabulary）。
		   库里本来就有 phrase 这个既有约定（be subjected to / seek to / rid A of B …）。 */
		L.push(phrase ? '  - phrase' : '  - vocabulary');
		L.push('importance: ' + (e.importance || ''));
		L.push('mastery:');    /* 星级：掌握程度 + 复习状态合一 —— 空/★/★★/★★★ 待复习，★★★★ 已熟悉，★★★★★ 已掌握 */
		L.push('---');
		L.push('');
		/* 正文里不写单词本身（Obsidian 顶部已经有文件名），也不放音标行：
		   只留释义、词根和模型写的各节。
		   释义要全：词典那份有多少个词性、每个词性有多少条释义，全列出来（一行一个词性）；
		   离线 / 词典没收录时才退回模型给的那一句 */
		const senses = this.noteSenses(e);
		let exShown = 0;   /* 已经挂到释义后面的例句数：下面就不再列一遍 */
		/* 最上面先给一个「基本含义」：下面就是全部词性、每个词性的所有释义，每行跟一句带译文的例句 */
		if (senses.length || e.meaning) L.push('## 基本含义', '');
		const exRows = this.noteExampleRows(e);
		const used = [];
		if (senses.length) {
			/* 不写「释义」这个标题：下面的列表本身就是释义 */
			senses.forEach((sn) => {
				const lab = phrase ? '' : (sn.pos ? (sn.abbr ? sn.pos + ' (' + sn.abbr + ')' : sn.pos) : sn.abbr);
				const body = sn.meanings.join('；');
				/* 不用列表：列表会出现折叠箭头，这里平铺成段落 */
				L.push(lab ? '**' + lab + '**：' + body : body, '');
				/* 每一行释义后面挂一个例句（带中文译文）；例句不够时就少挂 */
				const hit = this.pickNoteExample(exRows, sn, used);
				if (!hit) return;
				used.push(hit);
				exShown += 1;
				L.push(markWordInExample(hit.en, hit.hi || word, '') + (hit.zh ? '（' + hit.zh + '）' : ''), '');
			});
		} else {
			/* 词典没给词性表：至少把词性和模型那句释义给上 */
			if (e.pos && !phrase) L.push('*' + e.pos + '*', '');
			if (e.meaning) L.push(q(e.meaning), '');
			if (!e.meaning) L.push('');
			/* 没有词性表也照样挂一条例句：卡片上查得到的东西，笔记里就该有 */
			const hit = this.pickNoteExample(exRows, null, used);
			if (hit) {
				used.push(hit);
				exShown += 1;
				L.push(markWordInExample(hit.en, hit.hi || word, '') + (hit.zh ? '（' + hit.zh + '）' : ''), '');
			}
		}
		if (e.root) L.push('**词根**：[[词根/' + e.root + '|' + e.root + ']]' + (e.rootMeaning ? '（' + e.rootMeaning + '）' : ''), '');
		/* 正文由模型按这个词自己组织：写几节、小标题叫什么、每节写多少，都由它决定，
		   不再把小标题钉死在代码里 */
		if (e.note && e.note.length) {
			e.note.forEach((s) => {
				L.push('## ' + s.h, '');
				L.push(String(s.md).replace(/\s+$/, ''), '');
			});
		} else {
			/* 旧词条 / 离线词典兜底：按原来的固定栏目写 */
			if (e.usage) L.push('**用法**：' + q(e.usage), '');
			/* 例句可能是纯字符串，也可能是 {en, zh}：都取英文，有中文就附在后面。
			   正文里把这个词标粗、并在它后面补上这一句里的词性（跟划词卡片同一个口径） */
			if (!exShown && e.examples && e.examples.length) {
				L.push('**例句**');
				const stEx = { wordLike: true, text: String(word) };
				e.examples.forEach((x) => {
					const lbl = this.examplePosLabel(e, x, stEx);
					L.push('- ' + markWordInExample(exEn(x), String((x && x.hi) || '').trim() || word, lbl) + (exZh(x) ? '　' + exZh(x) : ''));
				});
				L.push('');
			}
			if (e.rootFamily && e.rootFamily.length) {
				L.push('**同根词**　' + e.rootFamily.map((w) => '[[' + w + ']]').join('、'), '');
			}
			if (e.collocations && e.collocations.length) {
				L.push('**固定搭配**');
				e.collocations.forEach((c) => L.push('- ' + c));
				L.push('');
			}
			if (e.confusables && e.confusables.length) {
				L.push('**易混与联想**');
				e.confusables.forEach((c) => L.push('- ' + c));
				L.push('');
			}
			if (e.notes && e.notes.length) {
				L.push('**提示**');
				e.notes.forEach((x) => L.push('- ' + x));
				L.push('');
			}
			if (e.mnemonic) {   /* 模型没交正文时，记一记也不能丢 */
				L.push('**记一记**');
				splitMnemonics(e.mnemonic).forEach((x) => L.push('- ' + x));
				L.push('');
			}
		}
		const rel = [];
		if (this.settings.linkRelated && e.synonyms && e.synonyms.length) {
			rel.push('同义：' + e.synonyms.map((w) => '[[' + w + ']]').join('、'));
		}
		if (this.settings.linkRelated && e.antonyms && e.antonyms.length) {
			rel.push('反义：' + e.antonyms.map((w) => '[[' + w + ']]').join('、'));
		}
		if (rel.length) { L.push('**关联**　' + rel.join('　'), ''); }
		/* 出处：引文里把词加粗，成分用斜体接在句子末尾（成分是"这一句里"的用法） */
		const src = this.sourceLines(sentence, ctx, word, e.role);
		if (src.length) { L.push('## 出处', '', ...src, ''); }
		return L.join('\n');
	}

	/* 这篇是不是"当前格式的插件词条笔记"（有 word: 且不是老格式）——是的话换个出处记同一个词就不用再问模型 */
	isCurrentWordNoteText(txt) {
		const t = String(txt || '');
		return /^word:\s*\S/m.test(t) && !this.isLegacyWordNote(t);
	}

	/* 库里（目标文件夹或别处）有没有这样一篇同名笔记 */
	async hasCurrentWordNote(name, folder) {
		try {
			const cands = [];
			const inFolder = this.app.vault.getAbstractFileByPath((folder || '') + '/' + name + '.md');
			if (inFolder) cands.push(inFolder);
			this.app.vault.getMarkdownFiles().forEach((f) => { if (f.basename === name && cands.indexOf(f) < 0) cands.push(f); });
			for (const c of cands) {
				if (this.isCurrentWordNoteText(await this.app.vault.cachedRead(c))) return true;
			}
		} catch (e) { /* ignore */ }
		return false;
	}

	/* 判断一条单词笔记是不是老格式：小标题写死在正文里，或顶部那行只有中文词性、没有英文 */
	isLegacyWordNote(t) {
		const s = String(t || '');
		if (/\n\*\*(用法|例句|同根词|固定搭配|易混与联想|提示)\*\*/.test(s)) return true;
		if (/\n\*\*成分\*\*[　\s]/.test(s)) return true;   /* 成分还单列成一行：老写法 */
		const m = /\n\*\*英\*\*[^\n]*\n/.exec(s);
		if (!m) return false;
		/* 先把 **加粗** 去掉，再看还有没有 *词性* 那一段：
		   那行只有音标、没有词性（专有名词之类）不算老格式 */
		if (!/\*[^*\n]+\*/.test(m[0].replace(/\*\*/g, ''))) return false;
		return m[0].indexOf('(') < 0;
	}

	/* 出处区重组：按"出处链接"去重，一条来源只留一块。
	   oldSrc: 笔记里「## 出处」那一段；block/ref: 这次要写的引文和来源链接。
	   顺带把老写法残留的行（如「**成分**」）、旧的加粗与句末斜体都清掉。 */
	rebuildSource(oldSrc, block, ref) {
		const blocks = [];
		let cur = null;
		String(oldSrc || '').split('\n').forEach((l) => {
			const t = l.trim();
			if (!t) return;
			const m = /^>\s*——\s*(.*)$/.exec(t);
			if (m) {
				if (cur) { cur.ref = m[1].trim(); blocks.push(cur); cur = null; }
				else blocks.push({ ref: m[1].trim(), quote: '' });
				return;
			}
			if (/^>/.test(t)) {
				/* **保留引文里的粗体**：那是"这次划中的词在句中哪一处"的标记，
				   重组出处时抹掉，就等于每次记新出处都把之前那几条的加粗清空
				   （2026-12-03 用户报：最后只留最新一条的粗体）。
				   只清掉句末那段老写法残留的斜体成分（*作状语* 那种），别的原样保留。 */
				let q = t.replace(/^>\s?/, '').replace(/\s*\*[^*\n]+\*\s*$/, '').trim();
				/* 老格式引文里可能还混着「**成分**」这种单独一行的残留：只在整行都是
				   **…** 且不含其他文字时才丢掉（正常的引文不会是这样） */
				if (/^\*\*[^*]+\*\*$/.test(q) && q.length < 24) q = '';
				if (!q) return;
				if (!cur) cur = { ref: '', quote: q };
				else cur.quote = (cur.quote ? cur.quote + ' ' : '') + q;
			}
			/* 不是引文的行（老写法的「**成分**」之类）直接丢掉 */
		});
		if (cur) blocks.push(cur);
		const nr = String(ref || '').trim();
		let found = false;
		if (nr) {
			const nb = { ref: nr, quote: String(block || '').trim() };
			const i = blocks.findIndex((b) => b.ref === nr);
			if (i >= 0) {
				blocks[i] = nb;
				found = true;
				/* 同一个来源以前写过好几遍的，一并去掉：一条来源只留一块 */
				for (let k = blocks.length - 1; k > i; k--) if (blocks[k].ref === nr) blocks.splice(k, 1);
			}
			else blocks.push(nb);
		}
		/* 完全一样的两块（来源和引文都一样）也只留一块 */
		const seen = {};
		const out = blocks.filter((b) => {
			if (!b.ref && !b.quote) return false;
			const k = b.ref + '\u0000' + b.quote;
			if (seen[k]) return false;
			seen[k] = 1;
			return true;
		});
		return { blocks: out, found: found };
	}

	renderSource(blocks) {
		const L = [];
		(blocks || []).forEach((b) => {
			if (b.quote) L.push('> ' + b.quote);
			if (b.ref) L.push('> —— ' + b.ref);
			L.push('');
		});
		return L.join('\n').replace(/\s+$/, '');
	}

	/* 只换「## 出处」这一节（它在笔记最后），其余原样保留 */
	replaceSource(old, src) {
		const t = String(old || '').replace(/\s+$/, '');
		const i = t.lastIndexOf('\n## 出处');
		const head = (i < 0 ? t : t.slice(0, i)).replace(/\s+$/, '');
		return head + '\n\n## 出处\n\n' + String(src || '').trim() + '\n';
	}

	/* 重修老格式的单词笔记：mastery 等自定义设置保留，词条字段换成刚生成的，
	   正文整体重写，已积累的「## 出处」保留并追加这次的 */
	mergeWordNote(old, fresh, src) {
		const fmOf = (t) => { const m = /^---\n[\s\S]*?\n---\n/.exec(String(t)); return m ? m[0] : ''; };
		if (!fmOf(old)) return this.replaceSource(fresh, src);
		const innerFm = (t) => fmOf(t).replace(/^---\n/, '').replace(/\n---\n$/, '');
		const freshMap = {};
		innerFm(fresh).split('\n').forEach((l) => {
			const m = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(l);
			if (m) freshMap[m[1]] = l;
		});
		const seen = {};
		const filled = (line) => !!line && !/:\s*$/.test(line);   /* 新值不能是空的，否则保留旧值 */
		const fmLines = innerFm(old).split('\n').map((l) => {
			const m = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(l);
			if (!m) return l;
			seen[m[1]] = true;
			return (FRONT_REFRESH.indexOf(m[1]) >= 0 && filled(freshMap[m[1]])) ? freshMap[m[1]] : l;
		});
		FRONT_REFRESH.forEach((k) => { if (!seen[k] && filled(freshMap[k])) fmLines.push(freshMap[k]); });
		let freshBody = String(fresh).slice(fmOf(fresh).length);
		const fi = freshBody.lastIndexOf('\n## 出处');
		if (fi >= 0) freshBody = freshBody.slice(0, fi);
		freshBody = freshBody.replace(/^\s+/, '').replace(/\s+$/, '');
		/* 没有出处（比如把手写笔记改成这套模板、原来就没记来源）就不要留一个空的「## 出处」 */
		const tail = String(src || '').trim() ? ['## 出处', '', String(src || '').trim(), ''] : [];
		return ['---', fmLines.join('\n'), '---', '', freshBody, '', ...tail].join('\n');
	}

	buildSentenceNote(title, text, translation, explain, ctx, structure) {
		const today = new Date().toISOString().slice(0, 10);
		const L = [];
		L.push('---');
		L.push('created: ' + today);
		const srcTarget = (ctx && (ctx.ref || ctx.path)) || (ctx && ctx.title);
		if (ctx && ctx.url) L.push('source: "' + String(ctx.url).replace(/"/g, '') + '"');
		else if (srcTarget) L.push('source: "[[' + srcTarget + ']]"');
		L.push('tags:');
		L.push('  - note');
		L.push('  - sentence');
		L.push('---');
		L.push('');
		/* 不写 "# 文件名"：Obsidian 自己会在顶部显示行内标题，正文里重复一遍很碍眼 */
		L.push('> ' + String(text).replace(/\n+/g, ' '));
		const src = this.sourceLines('', ctx);
		if (src.length) L.push(src[0]);
		L.push('');
		if (translation) { L.push('**译文**：' + translation, ''); }
		if (explain) { L.push('**讲解**：' + explain, ''); }
		if (structure) { L.push('**句子拆解**', '', noteSafeLabels(structure), ''); }
		return L.join('\n');
	}

	/* 给光标所在段落打一个块 ID（已存在则复用），返回 ID */
	anchorParagraph(ed) {
		try {
			const cur = ed.getCursor('to');
			let start = cur.line;
			while (start > 0 && ed.getLine(start - 1).trim() !== '') start--;
			let end = cur.line;
			const last = ed.lineCount() - 1;
			while (end < last && ed.getLine(end + 1).trim() !== '') end++;
			const lineText = ed.getLine(end);
			const exist = lineText.match(/\^(br[A-Za-z0-9]{4,})\s*$/);
			if (exist) return exist[1];
			const id = 'br' + Math.random().toString(36).slice(2, 8);
			ed.setLine(end, lineText.replace(/\s*$/, '') + ' ^' + id);
			return id;
		} catch (e) {
			return '';
		}
	}

	/* 把选区首尾的空白踢出替换范围。
	   不这么做的话，误划进来的空格会被一起替换掉，前后两个词就粘成一个
	   （"scores on" → "scoreson"），而且 ** 紧贴字母会闭合不了、后面整段变粗。 */
	trimSelection(ed) {
		try {
			const from0 = ed.getCursor('from');
			const to0 = ed.getCursor('to');
			let f = { line: from0.line, ch: from0.ch };
			let t = { line: to0.line, ch: to0.ch };
			const chAt = (p) => (ed.getLine(p.line) || '').charAt(p.ch);
			const chBefore = (p) => (p.ch > 0 ? (ed.getLine(p.line) || '').charAt(p.ch - 1) : '\n');
			const isEmpty = () => (f.line > t.line) || (f.line === t.line && f.ch >= t.ch);
			let guard = 0;
			while (!isEmpty() && guard++ < 2000) {
				const c = chAt(f);
				if (c && !/\s/.test(c)) break;
				if (!c) f = { line: f.line + 1, ch: 0 };
				else f = { line: f.line, ch: f.ch + 1 };
			}
			guard = 0;
			while (!isEmpty() && guard++ < 2000) {
				const c = chBefore(t);
				if (c && !/\s/.test(c)) break;
				if (t.ch === 0) t = { line: t.line - 1, ch: (ed.getLine(t.line - 1) || '').length };
				else t = { line: t.line, ch: t.ch - 1 };
			}
			if (f.line !== from0.line || f.ch !== from0.ch || t.line !== to0.line || t.ch !== to0.ch) {
				if (isEmpty()) return false;
				ed.setSelection(f, t);
			}
			return true;
		} catch (e) {
			return true;
		}
	}

	/* 划词不完整时自动修正：单词补到完整词形，句子补到完整句 */
	expandToNatural(view, text) {
		try {
			const ed = view.editor;
			if (!ed) return text;
			/* 先把选区首尾的空格踢出去：否则 "failed to " 这种尾巴带空格的选区，
			   末尾后面那个字符会是下一个词的首字母，被误判成"词被切了一半"而弹"划词不完整" */
			if (this.trimSelection(ed) === false) return text;
			const sel = ed.getSelection();
			if (!sel || sel.trim() !== String(text).trim()) return text;
			const from = ed.getCursor('from');
			const to = ed.getCursor('to');
			if (from.line !== to.line) return text;          /* 跨行选区不动 */
			const line = ed.getLine(from.line);
			if (!line) return text;
			let a = from.ch;
			let b = to.ch;
			if (!/\s/.test(String(text).trim())) {
				/* 单个词：原样尊重选区——report 就是 report，不要自作聪明补成 reporting。
				   真要是被切了一半（revi），交给词条那一步用上下文判断。 */
				return text;
			} else {
				/* 多词选区：只修"词被切了一半"的情况，绝不替你扩成整句。
				   像 "accounting for" 这种完整短语原样保留，别当成不完整。 */
				const cutLeft = a > 0 && /[A-Za-z'\u2019-]/.test(line[a - 1]);
				const cutRight = b < line.length && /[A-Za-z'\u2019-]/.test(line[b]);
				if (!cutLeft && !cutRight) return text;
				while (a > 0 && /[A-Za-z'\u2019-]/.test(line[a - 1])) a--;
				while (b < line.length && /[A-Za-z'\u2019-]/.test(line[b])) b++;
			}
			const out = line.slice(a, b).trim();
			if (!out || out === String(text).trim()) return text;
			ed.setSelection({ line: from.line, ch: a }, { line: from.line, ch: b });
			return out;
		} catch (e) {
			return text;
		}
	}

	/* 记住当前编辑器选区（记笔记要跑好几秒，选区那会儿可能已经没了） */
	captureSelection(view) {
		try {
			const ed = view && view.editor;
			if (!ed) return null;
			const sel = ed.getSelection();
			if (!sel) return null;
			return {
				text: sel,
				from: ed.getCursor('from'),
				to: ed.getCursor('to'),
				path: (view.file && view.file.path) || '',
				/* 记下当时的文档长度：几秒后要插链接时用它判断你有没有在原文里打过字 */
				docLen: String(ed.getValue() || '').length,
			};
		} catch (e) { return null; }
	}

	/* 备选写法：划词时首尾标点/引号会被清掉，和原文已不完全一致；
	   这里按几种写法在文章里找，优先从记住的那一行附近往外找。 */
	locateInEditor(ed, wants, nearLine) {
		const cands = [];
		(wants || []).forEach((w) => {
			const t = String(w || '').trim();
			if (!t) return;
			[ t,
				t.replace(/[\u201C\u201D\u2018\u2019"'.,;:!?\uFF0C\u3002\uFF1B\uFF1A\uFF01\uFF1F]+$/, '').trim(),
				t.replace(/^[\u201C\u201D\u2018\u2019"'(\uFF08]+/, '').trim(),
			].forEach((x) => { if (x && x.length >= 3 && cands.indexOf(x) < 0) cands.push(x); });
			if (t.length > 24) { const cut = t.slice(0, 24); if (cands.indexOf(cut) < 0) cands.push(cut); }
			if (t.length > 40) { const cut = t.slice(0, 40); if (cands.indexOf(cut) < 0) cands.push(cut); }
		});
		if (!cands.length) return null;
		const total = ed.lineCount();
		const order = [];
		for (let i = 0; i < total; i++) order.push(i);
		if (typeof nearLine === 'number' && nearLine >= 0) {
			/* 知道大概位置：从近到远找，但**只在这个窗口里找**。
			   不许退化成全文搜索 —— 同一个词在文章里出现多次时（比如 manipulate 在第 711 行和第 746 行），
			   全文搜索会命中先出现的那一处，于是"在 746 行记笔记"变成"把 711 行的词加了链接"
			   （2026-11-23 用户报）。窗口内找不到就返回 null，让上层报"没插进去"，别乱改别处。 */
			order.sort((a, b) => Math.abs(a - nearLine) - Math.abs(b - nearLine));
			const window = order.filter((i) => Math.abs(i - nearLine) <= 3);
			for (const cand of cands) {
				for (const i of window) {
					const line = ed.getLine(i) || '';
					const at = line.indexOf(cand);
					if (at < 0) continue;
					return { from: { line: i, ch: at }, to: { line: i, ch: at + cand.length } };
				}
			}
			return null;
		}
		/* 完全不知道位置（罕见：anchor 和选区都没了）：全文找，但**跳过已经是链接的**，
		   并且只在第一次出现时用它 */
		for (const cand of cands) {
			for (const i of order) {
				const line = ed.getLine(i) || '';
				const at = line.indexOf(cand);
				if (at < 0) continue;
				/* 命中的这一段已经在一个 [[…]] 里：跳过，别二次包裹 */
				const before = line.slice(0, at);
				const after = line.slice(at + cand.length);
				const open = before.lastIndexOf('[[');
				if (open >= 0 && before.lastIndexOf(']]') < open && after.indexOf(']]') >= 0) continue;
				return { from: { line: i, ch: at }, to: { line: i, ch: at + cand.length } };
			}
		}
		return null;
	}

	/* 句子笔记：不把整句替换成链接（否则整句变红、里面的单词也点不动），
	   改成 ==高亮== 原句 + 句末一个小标记链接；段落照样打块 ID，出处照旧可跳。
	   高亮里面的单词链接不受影响（高亮不是链接，不会像嵌套那样打架）。 */
	async markSentenceInSource(text, title, anchor, marker) {
		const view = this.app.workspace.getActiveViewOfType(MarkdownView);
		if (!view || !view.editor) return { linked: false, blockId: '' };
		const ed = view.editor;
		if (anchor && typeof anchor.docLen === 'number'
			&& String(ed.getValue() || '').length !== anchor.docLen) {
			return { linked: false, blockId: '' };
		}
		const want = String(text).trim();
		const sel0 = ed.getSelection();
		if (!(sel0 && sel0.trim() === want)) {
			if (anchor && String(anchor.text).trim() === want
				&& (!anchor.path || !view.file || anchor.path === view.file.path)) {
				try { ed.setSelection(anchor.from, anchor.to); } catch (e) { return { linked: false, blockId: '' }; }
			} else {
				const near = (anchor && anchor.from && typeof anchor.from.line === 'number') ? anchor.from.line : null;
				const found = this.locateInEditor(ed, [anchor && anchor.text, want], near);
				if (!found) return { linked: false, blockId: '' };
				try { ed.setSelection(found.from, found.to); } catch (e) { return { linked: false, blockId: '' }; }
			}
		}
		if (!String(ed.getSelection() || '').trim()) return { linked: false, blockId: '' };
		this.trimSelection(ed);
		const actual = String(ed.getSelection() || text).trim();
		if (!actual) return { linked: false, blockId: '' };
		if (actual.indexOf('==') === 0 && actual.slice(-2) === '==') return { linked: false, alreadyLinked: true, blockId: this.anchorParagraph(ed) };
		/* 选区已经在一条双链里（比如句子里某个词先记过笔记又把它整段选中）：只高亮，不再挂标记 */
		let inside = false;
		try {
			const c0 = ed.getCursor('from');
			const c1 = ed.getCursor('to');
			if (c0.line === c1.line) {
				const lt = ed.getLine(c0.line) || '';
				const before = lt.slice(0, c0.ch);
				const open = before.lastIndexOf('[[');
				if (open >= 0 && before.lastIndexOf(']]') < open && lt.slice(c1.ch).indexOf(']]') >= 0) inside = true;
			}
		} catch (e) { /* ignore */ }
		const mk = inside ? '' : '[[' + title + '|' + (marker || '📝笔记') + ']]';
		/* 句末挂一个小标记（文字形式，源码模式下也看得见；样式类的高亮在源码模式里等于没加） */
		ed.replaceSelection(actual + (mk ? ' ' + mk : ''));
		const blockId = this.anchorParagraph(ed);
		return { linked: true, marked: true, blockId: blockId, src: (view.file && view.file.path) || '', shown: actual, marker: mk };
	}

	/* 在原文里把选中的部分替换成链接，并给所在段落打块 ID（可精确定位） */
	async linkInSource(text, title, anchor) {
		const view = this.app.workspace.getActiveViewOfType(MarkdownView);
		if (!view || !view.editor) return { linked: false, blockId: '' };
		const ed = view.editor;
		/* 生成笔记要好几秒，这期间你要是已经在原文里打字/删字了，就别再自动改原文：
		   否则会重新设置选区、把光标拽到刚插入的链接那儿去（"我打个符号光标就跳走了"） */
		if (anchor && typeof anchor.docLen === 'number'
			&& String(ed.getValue() || '').length !== anchor.docLen) {
			return { linked: false, blockId: '' };
		}
		const want = String(text).trim();
		const sel = ed.getSelection();
		if (sel && sel.trim() === want) {
			/* 选区还在，直接用 */
		} else if (anchor && String(anchor.text).trim() === want
			&& (!anchor.path || !view.file || anchor.path === view.file.path)) {
			/* 选区已经丢了：用开始记笔记时记住的那一段重新选中 */
			try {
				ed.setSelection(anchor.from, anchor.to);
			} catch (e) {
				return { linked: false, blockId: '' };
			}
		} else {
			/* 选区没了、文字也不完全一致：按几种写法在原文里找回来 */
			const near = (anchor && anchor.from && typeof anchor.from.line === 'number')
				? anchor.from.line
				: null;
			const found = this.locateInEditor(ed, [anchor && anchor.text, want], near);
			if (!found) return { linked: false, blockId: '' };
			try {
				ed.setSelection(found.from, found.to);
			} catch (e) {
				return { linked: false, blockId: '' };
			}
		}
		/* 用真正被替换掉的那段原文当链接文字：划词时首尾标点被清过，用清洗后的文字会吃掉句末的句号 */
		if (!String(ed.getSelection() || '').trim()) return { linked: false, blockId: '' };
		this.trimSelection(ed);
		let wasBold = false;   /* 原文本来就是粗体吗（决定删笔记时要不要把粗体还回去） */
		/* 选区已经落在一条 [[双链]] 里面（实时预览里选中渲染出来的链接文字就是这样）：
		   再插一条会嵌套成 [[A|[[B|x]]]]，所以这里只补块 ID、不插链接 */
		try {
			const cur0 = ed.getCursor('from');
			const cur1 = ed.getCursor('to');
			if (cur0.line === cur1.line) {
				const lt = ed.getLine(cur0.line) || '';
				const before = lt.slice(0, cur0.ch);
				const after = lt.slice(cur1.ch);
				const open = before.lastIndexOf('[[');
				if (open >= 0 && before.lastIndexOf(']]') < open && after.indexOf(']]') >= 0) {
					const blockId0 = this.anchorParagraph(ed);
					return { linked: false, alreadyLinked: true, blockId: blockId0, alias: '', shown: '', src: '' };
				}
			}
		} catch (e) { /* ignore */ }
		/* **必须以划词时记下的 text 为准**，不能无条件信"当前选区"。
		   生成笔记要 2-3 秒，这期间选区可能被拖大、或因编辑器重渲染扩到整段；
		   以前这里直接取 ed.getSelection()，整段就被写进了链接别名
		   （2026-11-23 用户报 `[[aversion|aversion to social rejection ... at all costs.]]`）。
		   规则：选区与 text 一致才用选区；跑偏了就按 text 重新定位选中；找不到就退回 text。 */
		const selNow = String(ed.getSelection() || '').trim();
		const wantText = String(text || '').trim();
		let actual = selNow || wantText;
		if (selNow && wantText && selNow !== wantText) {
			const nearLine = (anchor && anchor.from && typeof anchor.from.line === 'number') ? anchor.from.line : null;
			const found = this.locateInEditor(ed, [wantText], nearLine);
			if (found) {
				try {
					ed.setSelection(found.from, found.to);
					actual = String(ed.getSelection() || '').trim() || wantText;
				} catch (e) { actual = wantText; }
			} else {
				actual = wantText;
			}
		}
		/* 选区里已经有 [[链接]]（比如先给句子里某个词记过笔记，现在要给整句记）：
		   在外面再套一层会把里面的链接吃掉，所以只写笔记和出处，不动原文 */
		if (actual.indexOf('[[') >= 0) {
			const blockId0 = this.anchorParagraph(ed);
			return { linked: false, containsLink: true, blockId: blockId0, alias: '', shown: '', src: '' };
		}
		/* 连 ** 一起划中时（整段本来就加粗）原文就是粗体：删笔记时要把粗体还回去 */
		if (/^\*\*[\s\S]+\*\*$/.test(actual)) wasBold = true;
		const shown = linkAliasText(actual || String(text).trim());
		const alias = shown.replace(/\|/g, '丨').replace(/\[/g, '（').replace(/\]/g, '）').replace(/\n+/g, ' ');
		/* 链接文字和笔记名一致时就不用别名，源码干净些 */
		const link = (title === shown)
			? '[[' + title + ']]'
			: '[[' + title + '|' + alias + ']]';
		/* 插进去的链接顺带加粗，好在原文里一眼看到；原本就粗体的不重复加 */
		const cur = ed.getCursor('from');
		const curTo = ed.getCursor('to');
		let bold = true;
		let ins = link;
		let repFrom = null;
		let repTo = null;
		try {
			const line = ed.getLine(cur.line) || '';
			if (line[cur.ch - 1] === '*' && line[curTo.ch] === '*') { bold = false; wasBold = true; }
			if (bold) {
				const isW = (c) => !!c && /[0-9A-Za-z\u00C0-\u024F\u0400-\u04FF'’\-]/.test(c);
				let a = cur.ch;
				let b = curTo.ch;
				let pre = '';
				let post = '';
				/* 选区贴着字母（supplement|ed、re|porting）时，** 直接夹在字母中间闭合不了粗体，
				   Obsidian 会把整行余下部分一路加粗（主题里粗体=红色，看着像"后面全被记上了"）。
				   所以把粗体扩到整个词的边界，写成 **[[x]]ed**：粗体照旧，闭合也正常 */
				if (cur.line === curTo.line && ((a > 0 && isW(line[a - 1])) || isW(line[b]))) {
					while (a > 0 && isW(line[a - 1])) a--;
					while (b < line.length && isW(line[b])) b++;
					pre = line.slice(a, cur.ch);
					post = line.slice(curTo.ch, b);
					repFrom = { line: cur.line, ch: a };
					repTo = { line: curTo.line, ch: b };
				}
				ins = '**' + pre + link + post + '**';
			}
		} catch (e) { /* ignore */ }
		if (repFrom && repTo) ed.replaceRange(ins, repFrom, repTo);
		else ed.replaceSelection(ins);
		const blockId = this.anchorParagraph(ed);
		/* alias 和 shown 记下来：笔记被删掉时按这两个值把原文还原成普通文字 */
		return {
			linked: true,
			blockId: blockId,
			alias: (title === shown) ? '' : alias,
			shown: shown,
			bold: wasBold,
			src: (view.file && view.file.path) || '',
		};
	}

	async ensureRootNote(folder, root, rootMeaning) {
		const dir = folder + '/词根';
		const path = dir + '/' + root + '.md';
		if (this.app.vault.getAbstractFileByPath(path)) return;
		await this.ensureFolder(dir);
		const F = '\u0060\u0060\u0060';
		const body = [
			'---',
			'root: ' + root,
			'meaning: ' + (rootMeaning || ''),
			'type: 词根',
			'tags:',
			'  - vocabulary/root',
			'---',
			'',
			'# ' + root + (rootMeaning ? ' — ' + rootMeaning : ''),
			'',
			'本词根家族（由属性自动汇总）：',
			'',
			F + 'dataview',
			'TABLE meaning, pos, mastery',
			'FROM "' + folder + '"',
			'WHERE root = "' + root + '"',
			'SORT file.name ASC',
			F,
			'',
			'> [!tip] 也可以直接看这一页的**反向链接**，同族词都在那里。',
			'',
		].join('\n');
		await this.app.vault.create(path, body);
	}

	async ensureHubNote(folder) {
		/* 索引页文件名带 0- 前缀，文件夹里它排在最上面 */
		const hubName = '0-' + folder.split('/').pop();   /* 索引页在文件夹里排最前 */
		const path = folder + '/' + hubName + '.md';
		const exist = this.app.vault.getAbstractFileByPath(path);
		if (exist) { await this.repairHubQuery(exist); return; }
		const F = '\u0060\u0060\u0060';
		const body = [
			'---',
			'type: 生词本',
			'tags:',
			'  - vocabulary',
			'---',
			'',
			'# 生词本',
			'',
			'由 Asterisk 自动维护。把 `mastery` 改成 ★★★★（已熟悉）或 ★★★★★（已掌握）即可从下面的待复习列表移出：空 / ★ / ★★ / ★★★ 都算待复习。',
			'',
			'## 待复习',
			'',
			F + 'dataview',
			'TABLE meaning, pos, root, created',
			'FROM "' + folder + '"',
			'WHERE (mastery != "★★★★" AND mastery != "★★★★★") AND file.name != "' + hubName + '" AND file.folder != "' + folder + '/词根"',
			'SORT created DESC',
			F,
			'',
			'## 已熟悉 / 已掌握',
			'',
			F + 'dataview',
			'TABLE meaning, mastery',
			'FROM "' + folder + '"',
			'WHERE (mastery = "★★★★" OR mastery = "★★★★★") AND file.name != "' + hubName + '" AND file.folder != "' + folder + '/词根"',
			'SORT mastery ASC, file.name ASC',
			F,
			'',
			'## 按词根',
			'',
			F + 'dataview',
			hubRootQuery(folder),
			F,
			'',
		].join('\n');
		await this.app.vault.create(path, body);
	}

	/* 记下来的"笔记 ↔ 原文链接"索引（links.json）：
	   记笔记时把「哪篇原文里、哪条链接、别名是什么」写下来；笔记被删掉时按它把原文还原。
	   不放 cache.json，那份缓存会按 1500 条截断，索引被清掉就还原不了了 */
	linksPath() { return this.pluginDir() + '/links.json'; }

	async readyLinks() {
		if (!this._linksReady) {
			this._linksReady = (async () => {
				this._links = this._links || {};
				try {
					const txt = await this.readPluginFile('links.json');
					const j = JSON.parse(txt);
					if (j && typeof j === 'object') {
						Object.keys(j).forEach((k) => {
							if (!this._links[k] && Array.isArray(j[k])) this._links[k] = j[k];
						});
					}
				} catch (e) { /* 第一次运行没有这个文件，正常 */ }
			})();
		}
		return await this._linksReady;
	}

	saveLinksSoon() {
		if (this._linksSaving) return;
		this._linksSaving = true;
		window.setTimeout(async () => {
			this._linksSaving = false;
			try {
				await this.app.vault.adapter.write(this.linksPath(), JSON.stringify(this._links || {}));
			} catch (e) { /* 写不进去就算了 */ }
		}, 800);
	}

	/* 记下一条：这篇笔记写进原文的那个链接 */
	async recordNoteLink(notePath, entry) {
		if (!notePath || !entry || !entry.src) return;
		await this.readyLinks();
		const list = (this._links[notePath] = this._links[notePath] || []);
		const same = (x) => x.src === entry.src && String(x.alias || '') === String(entry.alias || '');
		if (!list.some(same)) list.push(entry);
		this.saveLinksSoon();
	}

	/* 改名 / 搬家：把索引里的路径同步改掉（笔记路径做键，原文路径存在 src 里） */
	async renameNoteLink(oldPath, newPath) {
		await this.readyLinks();
		if (oldPath === newPath) return;
		let changed = false;
		if (this._links[oldPath]) {
			this._links[newPath] = this._links[oldPath];
			delete this._links[oldPath];
			changed = true;
		}
		Object.keys(this._links).forEach((k) => {
			(this._links[k] || []).forEach((it) => {
				if (it && it.src === oldPath) { it.src = newPath; changed = true; }
			});
		});
		if (changed) this.saveLinksSoon();
	}

	/* ---------- 剪藏自动归类 ----------
	   新剪进来的文章（带 clippings 标签、还没有 topic）自动补一个领域：
	   先用关键词表兜底（零成本），兜不住再问一次模型（只发标题+摘要，几十个 token）。 */
	topicRules() {
		return [
			/* 文化放前面：戏剧/文学/设计这些词一旦出现，基本就是文化题材 */
			[/playwright|theatre|theater|premiere|broadway|screenplay|\bnovels?\b|poet|poetry|opera|ballet|museum|gallery|exhibition|sculpt|painting|choreograph|\bfilms?\b|movie|documentary|album|orchestra|concert|costume|curator|\brevival\b/i, '文化'],
			[/\b(ai|a\.i\.|openai|anthropic|gpt|llm|chatbot|algorithm|robot|chip|semiconductor|cyber|tech)\b/i, 'AI 与科技'],
			[/climate|emission|carbon|renewab|environment|warming|fossil fuel|energy transition/i, '气候与环境'],
			[/school|pupil|student|education|teacher|universit|\bexams?\b|exam-\w+/i, '教育'],
			[/\b(health|medical|disease|drug|cancer|glp-1|virus|doctor|patient|therapy|mental)\b/i, '健康'],
						[/\b(war|gaza|israel|iran|ukraine|russia|nato|kremlin|missile|military|troops|terror|ceasefire|sanction|refugee|geopolitic)\b/i, '国际'],
[/election|trump|biden|congress|senate|democrat|republican|politic|president|parliament|\bvot(e|es|ed|ing|er|ers)\b/i, '政治'],
			[/\b(study|studies|research|scientist|physics?|physicist|biolog|astronom|experiment|species|neanderthal|genome)\b/i, '科学'],
			[/econom|inflation|tariff|\bmarkets?\b|finance|\bbanks?\b|\bwages?\b|\btax(es|ation)?\b|trade war/i, '经济'],
			[/dating|family|marriage|parent|social media|friends|community|generation|lonel/i, '社会'],
		];
	}

	/* 网址里的栏目段位：媒体多数把栏目写在路径里（/technology/、/health/、/world/…），
	   比正文关键词更准，先按它判一次 */
	urlTopic(url) {
		const m = /^https?:\/\/[^/]+\/([^/?#]+)/i.exec(String(url || ''));
		if (!m) return '';
		const seg = m[1].toLowerCase();
		const map = [
			[/^(technology|tech|gadgets?|science-and-tech)$/, 'AI 与科技'],
			[/^(science|space|nature)$/, '科学'],
			[/^(health|wellness|medicine)$/, '健康'],
			[/^(education|schools?)$/, '教育'],
			[/^(world|international|global|europe|asia|middle-east|us-news)$/, '国际'],
			[/^(politics|political|election|us-politics)$/, '政治'],
			[/^(climate|environment|energy)$/, '气候与环境'],
			[/^(business|finance|economics|economy|money|markets)$/, '经济'],
			[/^(culture|books|film|films|music|art|design|theater|theatre|style-and-culture)$/, '文化'],
			[/^(society|life|family|lifestyle|style|food|relationships)$/, '社会'],
		];
		for (const r of map) if (r[0].test(seg)) return r[1];
		return '';
	}

	/* 这篇要不要归类、归哪类；返回 '' 表示不用动 */
	async classifyTopic(f) {
		try {
			const c = this.app.metadataCache.getFileCache(f);
			const fm = c && c.frontmatter;
			if (!fm) return '';
			const tags0 = fm.tags;
			const hasClip = (Array.isArray(tags0) ? tags0 : [tags0]).some((x) => String(x || '').indexOf('clippings') >= 0);
			if (!hasClip || fm.topic) return '';
			const title = String(fm.title || f.basename || '');
			const desc = String(fm.description || '');
			const fromUrl = this.urlTopic(fm.source);
			if (fromUrl) return fromUrl;
			const hay = title + ' ' + desc + ' ' + f.basename;
			for (const r of this.topicRules()) if (r[0].test(hay)) return r[1];
			if (!this.svc || typeof this.svc.chat !== 'function') return '';
			const list = TOPIC_LIST.join(' / ');
			const out = await this.svc.chat('把下面这篇外刊文章归到其中一类，只回类别名、不要别的字（拿不准回 社会）。注意：标题常是双关、作品名、剧名或人名，不要只看标题；以摘要判断题材。' + list,
				'标题：' + title + '\n摘要：' + desc);
			const clean = String(out || '').trim().split('\n')[0].replace(/[。，,.、\u201c\u201d\u2018\u2019"「」：:]/g, '').trim();
			return TOPIC_LIST.indexOf(clean) >= 0 ? clean : '';
		} catch (e) { return ''; }
	}

	/* 扫一遍，把还没归类的剪藏补上 topic（一次最多 limit 篇，别一次打太多） */
	async autoTopicClippings(limit) {
		if (this._topicBusy) return 0;
		this._topicBusy = true;
		let n = 0;
		try {
			let left = limit || 4;
			for (const f of this.app.vault.getMarkdownFiles()) {
				if (left <= 0) break;
				const topic = await this.classifyTopic(f);
				if (!topic) continue;
				await this.app.vault.process(f, (d) => {
					const m = /^description:.*$/m.exec(d);
					if (m) return d.replace(m[0], m[0] + '\ntopic: ' + topic);
					return d.replace(/^(tags:)/m, 'topic: ' + topic + '\n$1');
				});
				left -= 1;
				n += 1;
			}
		} catch (e) { /* ignore */ }
		this._topicBusy = false;
		return n;
	}

	/* 笔记被删掉：原文里的加粗双链还原成普通文字，并清掉索引 */
	async unlinkNoteSources(notePath) {
		await this.readyLinks();
		const list = this._links[notePath];
		if (!list || !list.length) return 0;
		const title = String(notePath).split('/').pop().replace(/\.md$/, '');
		let done = 0;
		const missed = [];   /* 没能自动还原的原文：链接被手动改过、原文被删/改名了…… */
		for (const it of list) {
			const src = String((it && it.src) || '');
			const f = this.app.vault.getAbstractFileByPath(src);
			if (!f) { missed.push(src || '(未知原文)'); continue; }
			/* 原文正开着就走编辑器缓冲区：刚记完笔记还没落盘时也还原得掉，撤销记录也还在 */
			const leaf = this.app.workspace.getLeavesOfType('markdown')
				.find((l) => l.view && l.view.file && l.view.file.path === src);
			const ed = leaf && leaf.view.editor;
			if (ed && typeof ed.offsetToPos === 'function') {
				try {
					if (this.unlinkInEditor(ed, title, it.alias, it.shown, it.boldTail)) done++;
					else missed.push(src);
				} catch (e) { missed.push(src); }
				continue;
			}
			try {
				let touched = false;
				await this.app.vault.process(f, (d) => {
					const out = unlinkInText(d, title, it.alias, it.shown, it.boldTail);
					if (out !== d) { done++; touched = true; }
					return out;
				});
				if (!touched) missed.push(src);
			} catch (e) { missed.push(src); }
		}
		delete this._links[notePath];
		this.saveLinksSoon();
		if (done) new Notice(this.cardLabel('linkReverted'), 4000);
		/* 没还原成的也要说一声：不然用户以为已经处理好了，原文里留个半截链接 */
		if (missed.length) {
			/* 一个词可能被好多篇原文引用：只列前两个，其余折成「等 N 处」，免得提示条长得离谱 */
			const names = missed.map((x) => String(x).split('/').pop());
			const shown = names.slice(0, 2).join('、');
			const more = names.length > 2 ? this.cardLabel('andMore').replace('%s', String(names.length)) : '';
			new Notice(this.cardLabel('linkRevertFailed') + shown + more, 9000);
		}
		return done;
	}

	/* 老索引页里「按词根」那段子句顺序写错了（GROUP BY 跑到 FROM 前面 → Dataview 报 PARSING FAILED），
	   替换成正确的那段；其余内容一个字不动 */
	/* 词根笔记里的表格列也跟着换成 mastery（原来列的是已经不用的 status） */
	async repairRootQueries(folder) {
		try {
			const dir = this.app.vault.getAbstractFileByPath(folder + '/词根');
			if (!dir || !dir.children) return 0;
			let n = 0;
			for (const c of dir.children) {
				if (!c || !/\.md$/i.test(String(c.path))) continue;
				const txt = String(await this.app.vault.cachedRead(c));
				if (txt.indexOf('TABLE meaning, pos, status') < 0) continue;
				await this.app.vault.process(c, (d) => String(d).replace(/TABLE meaning, pos, status/g, 'TABLE meaning, pos, mastery'));
				n++;
			}
			return n;
		} catch (e) { return 0; }
	}

	async repairHubQuery(f) {
		try {
			const txt = String(await this.app.vault.cachedRead(f));
			const dir = String(f.path).split('/').slice(0, -1).join('/');
			const F = '\u0060\u0060\u0060';
			let out = String(txt);
			let changed = false;
			/* 1) 老版本「按词根」把子句顺序写错了：换成正确的那段 */
			const re = /```dataview\nGROUP BY root\nFROM "([^"\n]+)"\nWHERE root\n```/;
			if (re.test(out)) {
				out = out.replace(re, (m, d) => F + 'dataview\n' + hubRootQuery(d) + '\n' + F);
				changed = true;
			}
			/* 2) 几处查询会把「词根」子文件夹里的词根笔记也扫进来（空行、列不齐）：
			   WHERE 里还没排除该文件夹的，补上 */
			out = out.split('\n').map((ln) => {
				if (!/^WHERE /.test(ln) || ln.indexOf('file.folder') >= 0) return ln;
				changed = true;
				return ln.replace(/\s*$/, '') + ' AND file.folder != "' + dir + '/词根"';
			}).join('\n');
			/* 3) 掌握程度和复习状态合并成一个属性 `mastery`（星级）：
			   空 / ★ / ★★ / ★★★ = 待复习，★★★★ = 已熟悉，★★★★★ = 已掌握。
			   老索引页里 status 版、以及 mastery 写过 familiar/mastered 的，统一归到星级版 */
			{
				const before = out;
				const PEND = 'WHERE (mastery != "★★★★" AND mastery != "★★★★★") AND';
				const DONE = 'WHERE (mastery = "★★★★" OR mastery = "★★★★★") AND';
				out = out
					.replace(/WHERE !mastery AND/g, PEND)
					.replace(/WHERE \(mastery != "familiar" AND mastery != "mastered"\) AND/g, PEND)
					.replace(/WHERE \(status != "familiar" AND status != "mastered"\) AND/g, PEND)
					.replace(/WHERE status = "learning" AND/g, PEND)
					.replace(/WHERE mastery AND/g, DONE)
					.replace(/WHERE \(mastery = "familiar" OR mastery = "mastered"\) AND/g, DONE)
					.replace(/WHERE \(status = "familiar" OR status = "mastered"\) AND/g, DONE)
					.replace(/WHERE status != "learning" AND/g, DONE)
					.replace(/TABLE meaning, status/g, 'TABLE meaning, mastery')
					.replace(/SORT status ASC/g, 'SORT mastery ASC')
					.replace(/把 `status` 改成 `familiar` \/ `mastered` 即可从下面的待复习列表移出（`mastery` 留给星级：记学到哪一步）。/g,
						'把 `mastery` 改成 ★★★★（已熟悉）或 ★★★★★（已掌握）即可从下面的待复习列表移出：空 / ★ / ★★ / ★★★ 都算待复习。')
					.replace(/把 `mastery` 改成 `familiar` \/ `mastered` 即可从下面的待复习列表移出。/g,
						'把 `mastery` 改成 ★★★★（已熟悉）或 ★★★★★（已掌握）即可从下面的待复习列表移出：空 / ★ / ★★ / ★★★ 都算待复习。')
					.replace(/把 `status` 改成 `familiar` \/ `mastered` 即可从下面的待复习列表移出。/g,
						'把 `mastery` 改成 ★★★★（已熟悉）或 ★★★★★（已掌握）即可从下面的待复习列表移出：空 / ★ / ★★ / ★★★ 都算待复习。');
				if (out !== before) changed = true;
			}
			if (!changed) return false;
			await this.app.vault.process(f, () => out);
			return true;
		} catch (e) { return false; }
	}

	/* 在编辑器里还原那条链接：只替换真正变了的那一段，光标与撤销历史都保住 */
	unlinkInEditor(ed, title, alias, shown, boldTail) {
		const text = String(ed.getValue() || '');
		const out = unlinkInText(text, title, alias, shown, boldTail);
		if (out === text) return false;
		let i = 0;
		while (i < text.length && i < out.length && text[i] === out[i]) i++;
		let a = text.length;
		let b = out.length;
		while (a > i && b > i && text[a - 1] === out[b - 1]) { a--; b--; }
		ed.replaceRange(out.slice(i, b), ed.offsetToPos(i), ed.offsetToPos(a));
		return true;
	}

	/* 启动时补一次：插件没开着的时候被删掉的笔记，也把原文还原掉 */
	async sweepNoteLinks() {
		await this.readyLinks();
		const paths = Object.keys(this._links || {});
		let n = 0;
		for (const p of paths) {
			const list = this._links[p] || [];
			const srcs = list.filter((x) => x && this.app.vault.getAbstractFileByPath(String(x.src || '')));
			if (!srcs.length) { delete this._links[p]; continue; }
			if (!this.app.vault.getAbstractFileByPath(p)) n += await this.unlinkNoteSources(p);
		}
		if (n) this.saveLinksSoon();
		return n;
	}

	/* 右上角「查询中…」提示：开始查时弹出，结果能给出（列表就要出现）时收起。
	   用一个计数器，同时有好几个查询在跑时不会互相把提示提前关掉。
	   返回一个"收工"函数，调用一次即表示这次查询结束 */
	busyNotice() {
		this.busyCount = (this.busyCount || 0) + 1;
		if (this.busyCount === 1) {
			try { this.busyNoticeEl = new Notice(t('loadingLookup'), 0); } catch (e) { this.busyNoticeEl = null; }
		}
		let done = false;
		return () => {
			if (done) return;
			done = true;
			this.busyCount = Math.max(0, (this.busyCount || 1) - 1);
			if (!this.busyCount && this.busyNoticeEl) {
				try { this.busyNoticeEl.hide(); } catch (e) { /* ignore */ }
				this.busyNoticeEl = null;
			}
		};
	}

	/* 按当前格式重写一篇单词笔记的正文（自定义字段 + 出处都保留）——
	   词条来源跟着「语境」开关走，和记新笔记一致 */
	async rebuildWordNote(file) {
		let notice = null;
		try {
			const old = String(await this.app.vault.cachedRead(file));
			const m = /^word:\s*(.+)$/m.exec(old);
			if (!m) { new Notice(t('nRebuildNotWord')); return; }
			const word = m[1].trim().replace(/^["']|["']$/g, '');
			notice = new Notice(t('nGenerating'), 0);
			const entry = await this.noteWordEntry(word, {}, '');
			if (!entry) throw new Error('没能取到这个词的词条');
			const body = this.buildWordNote(word, entry, '', {});
			const si = old.lastIndexOf('\n## 出处');
			const src = si < 0 ? '' : old.slice(si).replace(/^\s*## 出处\s*/, '').trim();
			await this.app.vault.process(file, (d) => this.mergeWordNote(d, body, src));
			notice.hide();
			notice = null;
			new Notice(tf('nRebuilt', file.basename), 3000);
		} catch (e) {
			if (notice) notice.hide();
			new Notice(tf('nVocabFailed', (e && e.message) ? e.message : e), 4000);
		}
	}

	/* 记笔记：单词走词条、句子走摘录；并在原文里把选中部分替换成链接 */
	/* opts.skipPick：跳过「AI 候选列表」，直接记划中的原样
	   （卡片顶部那个「记笔记」用它 —— 卡片上已经看清是哪个词了，再弹一次列表是多余的） */
	async makeNote(text, ctx, sentence, nearRect, opts) {
		/* 空选区（比如卡片还开着、你其实没再划词）一律不记，避免冒出一条空笔记 */
		if (!String(text == null ? '' : text).trim()) { new Notice(t('nSelectText')); return; }
		let notice = null;
		const startNotice = () => { if (!notice) notice = new Notice(t('nGenerating'), 0); };
		const endNotice = () => { if (notice) { notice.hide(); notice = null; } };
		try {
			const ctx2 = ctx || {};
			/* 划词不完整时先自动修正，再做后续处理 */
			let text2 = text;
			let selAnchor = null;
			const actView = this.app.workspace.getActiveViewOfType(MarkdownView);
			if (actView && actView.editor) {
				const fixed = this.expandToNatural(actView, text);
				if (fixed !== text) {
					text2 = fixed;
					new Notice(tf('nAutoFixed', fixed.length > 28 ? fixed.slice(0, 28) + '…' : fixed), 3000);
				}
				/* 趁选区还在先记下来：后面要打好几个网络请求，回来时选区常常已经没了 */
				selAnchor = this.captureSelection(actView);
				try {
					const ed0 = actView.editor;
					const f0 = ed0.getCursor('from');
					const t0 = ed0.getCursor('to');
					if (f0.line === t0.line) {
						const ln = ed0.getLine(f0.line) || '';
						const before = ln.slice(Math.max(0, f0.ch - 160), f0.ch);
						const after = ln.slice(t0.ch, t0.ch + 160);
						ctx2.near = (before + '\u27E6' + ln.slice(f0.ch, t0.ch) + '\u27E7' + after).trim();
					}
				} catch (e) { /* ignore */ }
			}
			text = text2;
			/* 卡片那条路已经判过"词条 / 句子"（本地规则 + 模型 verdict）：调用方传了就以它为准，
			   别拿本地"超过 4 词就算句子"再判一遍 —— 否则卡上是词条（长习语），记出来却是句子笔记（2026-10-08 修） */
			/* 候选列表里选的词：只用来定笔记名，不覆盖原文。
			   必须在下面的候选选择之前声明，否则赋值会撞上 let 的暂时性死区。 */
			let pickedForm = '';
			let wordLike = (opts && typeof opts.wordLike === 'boolean') ? opts.wordLike : isWordLike(text);
			/* 小条 / 命令那条路没有卡片可问，本地规则又只说"是句子"时，跟卡片一样补问一句模型（只问灰区：
			   ≤12 词、单行、无句末标点）—— 说是词组/单词就按词条记，长习语（have your foot on the gas pedal）
			   走的就是这条。判定按卡片的规矩存进缓存，同一段下次不用再问（2026-10-08 统一） */
			if (!wordLike && !(opts && typeof opts.wordLike === 'boolean')
				&& this.settings.contextAi && sentenceAmbiguous(text)) {
				try {
					const ck = this.cacheKey({ text: String(text).trim(), ctx: ctx2, wordLike: false });
					const hit = this.cache ? this.cache.get(ck) : null;
					let k = (hit && hit.kind) ? String(hit.kind).toLowerCase() : '';
					if (!k) {
						const out = await this.svc.contextTranslate(text, ctx2, true);
						k = (out && out.kind) ? String(out.kind).toLowerCase() : 'sentence';
						if (this.cache) { this.cache.set(ck, { kind: k }); this.saveCacheSoon(); }
					}
					if (k === 'phrase' || k === 'word') wordLike = true;
				} catch (e) { /* 问不到就按本地规则走 */ }
			}
			/* 记笔记前先让用户挑形式（starting → start / started …）：选中的形式成为笔记名与链接名 */
			if (wordLike && this.settings.pickForm && !(opts && opts.skipPick)) {
				/* 位置要先取：等模型返回时选区早就没了。
				   内置浏览器里划的词拿不到主窗口的选区，调用方（小条 / 卡片）会把位置传进来 */
				const rect = nearRect || this.selectionRect(actView);
				let items = [];
				const fkey = 'F:' + String(text).trim().toLowerCase();
				items = (this.cache && this.cache.get(fkey)) || null;
				if (!items) {
					/* 候选要问模型：右上角挂一条「查询中…」，列表就要出现时收掉 */
					const doneBusy = this.busyNotice();
					try {
						try { items = await this.svc.wordForms(text, ctx2); } catch (e) { items = []; }
						if (this.cache) { this.cache.set(fkey, items); this.saveCacheSoon(); }
					} finally { doneBusy(); }
				}
				items = this.svc.dedupeForms(items);   /* 老缓存里可能存着重复项 */
				const self = String(text).trim().toLowerCase();
				/* 小条的任务到此为止：接下来要么弹候选列表、要么直接开始生成，别两个浮层叠着 */
				this.hideMiniBar();
				if (items.length > 1 || (items.length === 1 && items[0].form.toLowerCase() !== self)) {
					const picked = await this.askFormNear(items, rect, { alignLeft: true });
					if (picked === undefined) {
						/* 列表被关掉了：他还没决定记哪个形式，那就先别记 */
						return;
					}
					/* **你选的候选只决定"笔记名"，不能覆盖原文那段文字**。
					   以前这里是 `if (picked) text = picked;` —— 于是划 deceptive、选 deceive 之后，
					   text 变成了 deceive，后面 linkInSource 就按 deceive 去替换原文，
					   把 `deceptive` 整个换成了 `[[deceive]]`（2026-11-23 用户报）。
					   现在：text 保持原文（deceptive），候选词存进 pickedForm，只用来定笔记名，
					   链接写成 [[deceive|deceptive]] —— 指向 deceive 笔记、显示原文的 deceptive。 */
					if (picked) pickedForm = String(picked).trim();
				}
			}
			/* 形式定了、真的要开始生成了，这时候才弹"正在生成" */
			this.hideMiniBar();
			startNotice();
			const folder = locVocabFolder(this.settings.vocabFolder);
			await this.ensureFolder(folder);

			let title;
			let entry = null;
			let translation = '';
			let explain = '';
			let structure = '';

			let skipModel = false;   /* 同名笔记已经是插件格式：只插链、补出处，不用再问模型 */
			/* 卡片上换成别的形式之后再记笔记（deceptive → 点词头选了 deceive），
			   st.text 已经是 deceive，但原文里写的是 deceptive。
			   这种情况必须**按原文那个词去替换**，否则 deceptive 会被改成 [[deceive]]，
			   原文彻底变样（2026-11-23 用户反复报）。
			   原文词从 ctx.near 里找（那里带着 ⟦划中的那段⟧ 标记，是划词当时的真实文本）。 */
			let sourceWord = '';   /* 原文里实际要替换掉的那段文字 */
			if (wordLike && opts && opts.skipPick) {
				try {
					const near = String((ctx2 && ctx2.near) || '');
					const m = near.match(/\u27E6([^\u27E7]{1,60})\u27E7/);
					const picked = m ? String(m[1]).trim() : '';
					if (picked && !/\s/.test(picked) && picked.toLowerCase() !== String(text).toLowerCase()) {
						sourceWord = picked;
					}
				} catch (e) { /* ignore */ }
			}
			if (wordLike) {
				/* 笔记名：选了候选就用候选，否则用原文 */
				title = String(pickedForm || text).replace(/[\\/:*?"<>|#^\[\]]/g, '').trim() || 'word';
				skipModel = await this.hasCurrentWordNote(title, folder);
			}
			if (wordLike && !skipModel) {
				/* 词条：模型那份（搭配 / 词根家族 / 易混辨析 / 记一记…）＋ 词典那份（所有词性、所有释义） */
				/* 查词也用候选词（你选 deceive 就是要 deceive 那份词条） */
				entry = await this.noteWordEntry(pickedForm || text, ctx2, sentence);
				if (!entry) throw new Error('没能取到这个词的词条');
				title = String(pickedForm || text).replace(/[\\/:*?"<>|#^\[\]]/g, '').trim() || 'word';
				/* 只有"确实是被切开的一段"（模型按上下文判定）才换成完整单词 */
				if (entry && entry.corrected && entry.corrected !== text.toLowerCase() && !/\s/.test(entry.corrected)) {
					text = entry.corrected;
					title = entry.corrected;
					new Notice(tf('nAutoFixed', entry.corrected), 3000);
				}
			} else if (!wordLike) {
				const wc = String(text).trim().split(/\s+/).length;
				const cc = (String(text).match(/[,;]/g) || []).length;
				const longSentence = this.settings.showStructure && (wc >= 16 || cc >= 2);
				translation = await this.svc.contextTranslate(text, ctx2);
				const res = await Promise.all([
					this.settings.showExplain ? this.svc.contextExplain(text, ctx2, sentence, translation) : Promise.resolve(''),
					this.svc.noteTitle(text, ctx2),
					longSentence ? this.svc.sentenceStructure(text, ctx2, sentence) : Promise.resolve(''),
				]);
				explain = res[0];
				title = res[1];
				structure = res[2];
			}

			/* 先在原文里做标记并给所在段落打块 ID，这样笔记的出处能精确跳转。
			   单词/短语 = 加粗链接；整句 = ==高亮== + 句末小标记（不把整句染成链接） */
			/* sourceWord：原文里真正要替换的那段（卡片换了形式时它与 text 不同，
			   见上面"卡片上换成别的形式之后再记笔记"那段）。缺省就用 text。 */
			const anchored = wordLike
				? await this.linkInSource(sourceWord || text, title, selAnchor)
				: await this.markSentenceInSource(text, title, selAnchor, this.sentenceMarkText());
			/* 网页里划的词本来就没法插链（没有对应的 md 原文），这是明知的事，不提示 */
			const fromWeb = !!(ctx2 && ctx2.web);
			if (anchored.alreadyLinked || anchored.containsLink) new Notice(t('nLinkAlready'), 3000);
			else if (!anchored.linked && !fromWeb) new Notice(t('nLinkSkipped'), 3000);
			if (anchored.blockId && ctx2.path) {
				ctx2.ref = ctx2.path + '#^' + anchored.blockId;
			}

			/* 笔记里引用的原文：用开始记笔记时那段没被清洗过的文字，保留句末标点 */
			const quoteText = (selAnchor && String(selAnchor.text).trim().length >= String(text).trim().length)
				? String(selAnchor.text).trim()
				: text;
			const body = (wordLike && !skipModel)
				? this.buildWordNote(title, entry, this.tightQuote(sentence, text), ctx2)
				: (wordLike ? '' : this.buildSentenceNote(title, quoteText, translation, explain, ctx2, structure));

			if (wordLike && this.settings.autoRootNotes && entry && entry.root) {
				await this.ensureRootNote(folder, entry.root, entry.rootMeaning);
			}

			/* 同一个词／同一句话再记一次：不新建文件，只补一条出处。
			   只有句子重名（两句话被模型起了同一个标题）才加序号另存，不覆盖。 */
			const addLines = this.sourceLines(
				wordLike ? this.tightQuote(sentence, text) : sentence,
				ctx2,
				wordLike ? text : '',
				wordLike && entry ? entry.role : ''
			);
			const addQuote = addLines.filter((l) => /^>/.test(l) && !/^>\s*——/.test(l))
				.map((l) => l.replace(/^>\s?/, '')).join(' ').trim();
			const addRef = ((addLines.find((l) => /^>\s*——/.test(l)) || '').replace(/^>\s*——\s*/, '')).trim();
			const base = folder + '/' + title + '.md';
			const baseFile = this.app.vault.getAbstractFileByPath(base);
			let toppedUp = false;
			let notePath = base;
			if (baseFile) {
				const old = String(await this.app.vault.cachedRead(baseFile));
				const si = old.lastIndexOf('\n## 出处');
				const oldSrc = si < 0 ? '' : old.slice(si);
				const rs = this.rebuildSource(oldSrc, addQuote, addRef);
				const src = this.renderSource(rs.blocks);
				if (wordLike) {
					/* 已经是插件的词条格式（且不是老格式）：换个出处记同一个词，只补出处、正文不动，
					   省一次重写；只有"你自己手写的笔记"或老格式才按插件格式重写正文
					   （frontmatter 里 mastery、created、其它自定义属性一律保留） */
					const keepBody = /^word:\s*\S/m.test(old) && !this.isLegacyWordNote(old);
					if (keepBody) {
						await this.app.vault.process(baseFile, (d) => this.replaceSource(d, src));
						toppedUp = true;
						endNotice();
						new Notice(tf(rs.found ? 'nExists' : 'nNoteExists', title), 3000);
					} else {
						await this.app.vault.process(baseFile, (d) => this.mergeWordNote(d, body, src));
						toppedUp = true;
						endNotice();
						new Notice(tf('nNoteUpdated', title), 3000);
					}
				} else if (rs.found) {
					/* 新格式：只按来源去重重写出处那一节，正文不动 */
					await this.app.vault.process(baseFile, (d) => this.replaceSource(d, src));
					toppedUp = true;
					endNotice();
					new Notice(tf(rs.found ? 'nExists' : 'nNoteExists', title), 3000);
				}
			}
			if (!toppedUp) {
				/* 库里（别的文件夹）已经有同名笔记——比如你自己先做过的那篇：
				   再建一篇同名的会出现两个 [[tribute]]，链接指向哪篇都不确定。
				   这种情况只把「出处」写进你原来那篇，不再新建（正文一个字都不动） */
				const sibling = this.app.vault.getMarkdownFiles()
					.filter((f) => f.basename === title && f.path !== base)
					.sort((a, b) => a.path.length - b.path.length)[0];
				if (sibling) {
					const old = String(await this.app.vault.cachedRead(sibling));
					const si = old.lastIndexOf('\n## 出处');
					const rs = this.rebuildSource(si < 0 ? '' : old.slice(si), addQuote, addRef);
					/* 已经是插件的词条格式 → 只补出处；你自己手写的 → 按插件格式覆盖正文
					   （两种情况都保留 mastery、created、其它自定义属性） */
					const sibSrc = this.renderSource(rs.blocks);
					const sibKeep = /^word:\s*\S/m.test(old) && !this.isLegacyWordNote(old);
					await this.app.vault.process(sibling, (d) => (sibKeep
						? this.replaceSource(d, sibSrc)
						: this.mergeWordNote(d, body, sibSrc)));
					toppedUp = true;
					notePath = sibling.path;
					endNotice();
					new Notice(tf('nExistsSibling', sibling.path), 5000);
				}
			}
			if (!toppedUp) {
				let path = base;
				let k = 2;
				while (this.app.vault.getAbstractFileByPath(path)) {
					path = folder + '/' + title + ' ' + k + '.md';
					k += 1;
					if (k > 50) break;
				}
				await this.app.vault.create(path, body);
				notePath = path;
				endNotice();
				new Notice(tf(fromWeb ? 'nNoteCreatedWeb' : 'nNoteCreated', title), 3000);
			}
			/* 记下"这篇笔记写进了哪篇原文的哪条链接"：笔记删掉时按它把原文还原成普通文字 */
			if (anchored.linked && anchored.src) {
				void this.recordNoteLink(notePath || base, {
					src: anchored.src,
					blockId: anchored.blockId || '',
					alias: anchored.alias || '',
					shown: anchored.shown || '',
				});
			}

			if (!anchored.linked && !fromWeb) {
				new Notice(t('nLinkManual') + '[[' + title + ']]', 7000);
			}

			await this.ensureHubNote(folder);
		} catch (err) {
			endNotice();
			new Notice(tf('nVocabFailed', err && err.message ? err.message : err), 5000);
		}
	}

	/* ---------- 阅读题 ---------- */

	openQuizChooser() {
		const view = this.app.workspace.getActiveViewOfType(MarkdownView);
		if (!view || !view.file) { new Notice(t('nNoActiveNote')); return; }
		this.hideMenu();
		new QuizStyleModal(this.app, this, (style, diff) => {
			this.settings.quizDiff = diff;
			this.settings.examPlan = style.id;   /* 出题风格 = 你正在准备的考试，词条星级按它来 */
			void this.saveSettings();
			void this.makeQuiz(style, view, diff);
		}).open();
	}

	async makeQuizFromFile(file) {
		try {
			let leaf = this.app.workspace.getLeavesOfType('markdown').find((l) => l.view.file && l.view.file.path === file.path);
			if (!leaf) {
				leaf = this.app.workspace.getLeaf(true);
				await leaf.openFile(file);
				await new Promise((r) => setTimeout(r, 350));
			} else {
				this.app.workspace.setActiveLeaf(leaf, { focus: true });
			}
			const view = leaf.view;
			new QuizStyleModal(this.app, this, (style, diff) => {
				this.settings.quizDiff = diff;
				this.settings.examPlan = style.id;
				void this.saveSettings();
				void this.makeQuiz(style, view, diff);
			}).open();
		} catch (e) {
			new Notice(tf('nFailed', e && e.message ? e.message : e), 4000);
		}
	}

	/* 在原文里找到依据句所在段落，打块 ID（可精确定位） */
	/* 归一化：去掉 wikilink 语法、统一弯引号、压空白、转小写 */
	normMatch(t) {
		return String(t || '')
			.replace(/\\([\\`*_\[\]()#+\-.!>])/g, '$1')
			.replace(/\[\[([^\]|]*)\|([^\]]*)\]\]/g, '$2')
			.replace(/\[\[([^\]]*)\]\]/g, '$1')
			.replace(/[\u2018\u2019]/g, "'")
			.replace(/[\u201C\u201D]/g, '"')
			.replace(/\s+/g, ' ')
			.trim()
			.toLowerCase();
	}

	anchorEvidence(ed, sentence) {
		try {
			if (!ed || !sentence) return '';
			const needle = this.normMatch(sentence).slice(0, 50);
			if (needle.length < 12) return '';
			const total = ed.lineCount();
			for (let i = 0; i < total; i++) {
				const line = this.normMatch(ed.getLine(i) || '');
				if (line.indexOf(needle) < 0) continue;
				let end = i;
				while (end < total - 1 && ed.getLine(end + 1).trim() !== '') end++;
				const lt = ed.getLine(end);
				const exist = lt.match(/\^(br[A-Za-z0-9]{4,})\s*$/);
				if (exist) return exist[1];
				const id = 'br' + Math.random().toString(36).slice(2, 8);
				ed.setLine(end, lt.replace(/\s*$/, '') + ' ^' + id);
				return id;
			}
			return '';
		} catch (e) { return ''; }
	}

	buildQuizBody(style, questions, ctx, sameFile) {
		const L = [];
		questions.forEach((q, i) => {
			L.push('### ' + (i + 1) + '. ' + q.stem);
			L.push('');
			(q.options || []).forEach((o) => L.push('- ' + o));
			L.push('');
			/* 作答区：自己先写答案，再展开下面的对照 */
			L.push('> 我的答案：');
			L.push('');
			/* 答案藏在折叠 callout 内部；标题不泄露答案 */
			L.push('> [!info]- 答案与解析');
			L.push('> **正确答案：' + q.answer + '**');
			if (q.explain) { L.push('>'); L.push('> ' + q.explain); }
			if (q.evidence) {
				L.push('>');
				L.push('> **原文依据**：' + q.evidence);
				const ref = q.blockId ? (sameFile ? '[[#^' + q.blockId + ']]' : '[[' + ctx.path + '#^' + q.blockId + ']]') : '';
				if (ref) L.push('> —— ' + ref);
			}
			L.push('');
		});
		return L.join('\n');
	}

	diffLabel(diff) {
		const found = QUIZ_DIFFS.find((d) => d.id === diff);
		return found ? t(found.key) : '';
	}

	buildQuizSection(style, questions, ctx, diffLabel) {
		const suffix = (diffLabel && diffLabel !== t('quizDiffMedium')) ? '（' + diffLabel + '）' : '';
		return [
			'## 阅读理解 · ' + style.name + suffix,
			'',
			'> 做完把得分填进下面的行内字段，方便以后用 Dataview 统计：',
			'>' + '',
			'> `得分:: /' + questions.length + '`　`用时:: `',
			'',
			this.buildQuizBody(style, questions, ctx, true),
		].join('\n');
	}

	/* 拿不到编辑器（阅读视图）时，直接在整篇的文本行上给依据句所在段落打块 ID */
	anchorEvidenceInText(lines, sentence) {
		try {
			const needle = this.normMatch(sentence).slice(0, 50);
			if (needle.length < 12) return '';
			for (let i = 0; i < lines.length; i++) {
				if (this.normMatch(lines[i]).indexOf(needle) < 0) continue;
				let end = i;
				while (end < lines.length - 1 && String(lines[end + 1]).trim() !== '') end++;
				const exist = String(lines[end]).match(/\^(br[A-Za-z0-9]{4,})\s*$/);
				if (exist) return exist[1];
				const id = 'br' + Math.random().toString(36).slice(2, 8);
				lines[end] = String(lines[end]).replace(/\s*$/, '') + ' ^' + id;
				return id;
			}
			return '';
		} catch (e) { return ''; }
	}

	/* 文本层面把「阅读理解」小节追加到末尾，或替掉已有的同风格小节 */
	putQuizSection(text, marker, section) {
		const lines = String(text).split('\n');
		let start = -1;
		for (let i = 0; i < lines.length; i++) {
			if (String(lines[i]).indexOf(marker) === 0) { start = i; break; }
		}
		if (start >= 0) {
			let end = lines.length;
			for (let i = start + 1; i < lines.length; i++) {
				if (/^##\s/.test(String(lines[i]))) { end = i; break; }
			}
			lines.splice(start, end - start, ...String(section).split('\n'));
			return lines.join('\n');
		}
		return String(text).replace(/\s*$/, '') + '\n\n' + String(section).replace(/\s+$/, '') + '\n';
	}

	async makeQuiz(style, view, diff) {
		const file = view && view.file;
		if (!file) { new Notice(t('nNoActiveNote')); return; }
		const notice = new Notice(t('quizGenerating'), 0);
		try {
			const raw = await this.app.vault.read(file);
			const body = raw
				.replace(/^---\n[\s\S]*?\n---\n/, '')
				.replace(/!\[[^\]]*\]\([^)]*\)/g, '')
				.replace(/^##\s*阅读理解[\s\S]*$/m, '')
				.trim();
			if (body.length < 400) { notice.hide(); new Notice(t('quizTooShort'), 4000); return; }
			const ctx = { title: file.basename, path: file.path.replace(/\.md$/, ''), heading: '' };
			const questions = await this.svc.quizQuestions(body, style, ctx, diff || 'medium');
			/* 题目一律追加在本文末尾的「阅读理解」小节里：依据跳转就在同一篇内 */
			const ed = view.editor;
			const marker = '## 阅读理解 · ' + style.name;
			const diffLabel = this.diffLabel(diff || 'medium');
			if (ed) {
				/* 有编辑器就走编辑器，保证与缓冲区一致 */
				questions.forEach((q) => { q.blockId = this.anchorEvidence(ed, q.evidence); });
				const section = this.buildQuizSection(style, questions, ctx, diffLabel);
				const cnt = ed.lineCount();
				let start = -1;
				for (let i = 0; i < cnt; i++) {
					if ((ed.getLine(i) || '').indexOf(marker) === 0) { start = i; break; }
				}
				if (start >= 0) {
					let end = cnt;
					for (let i = start + 1; i < cnt; i++) {
						if (/^##\s/.test(ed.getLine(i) || '')) { end = i; break; }
					}
					ed.replaceRange(section + '\n', { line: start, ch: 0 }, { line: end, ch: 0 });
				} else {
					const last = cnt - 1;
					ed.replaceRange('\n\n' + section + '\n', { line: last, ch: (ed.getLine(last) || '').length });
				}
			} else {
				/* 阅读视图等拿不到编辑器：直接在文件文本上打块 ID、写小节 */
				const lines = String(raw).split('\n');
				questions.forEach((q) => { q.blockId = this.anchorEvidenceInText(lines, q.evidence); });
				const section = this.buildQuizSection(style, questions, ctx, diffLabel);
				const out = this.putQuizSection(lines.join('\n'), marker, section);
				await this.app.vault.process(file, () => out);
			}
			notice.hide();
			new Notice(tf('quizCreated', marker), 3500);
		} catch (err) {
			notice.hide();
			new Notice(tf('nFailed', err && err.message ? err.message : err), 5000);
		}
	}

	/* 划词位置：优先当前 DOM 选区，其次编辑器光标（实时预览里选区常常已经没了），
	   最后退到已打开的卡片位置。定位逻辑与卡片/小条一致：夹在视口内。 */
	selectionRect(view) {
		try {
			const sel = window.getSelection();
			if (sel && sel.rangeCount) {
				const r = sel.getRangeAt(0);
				if (r && r.startContainer && document.body.contains(r.startContainer)
					&& !(this.popup && this.popup.contains(r.startContainer))) {
					const b = r.getBoundingClientRect();
					if (b && (b.width || b.height)) return b;
				}
			}
		} catch (e) { /* ignore */ }
		try {
			const ed = view && view.editor;
			const cm = ed && ed.cm;
			if (ed && cm && typeof ed.posToOffset === 'function' && typeof cm.coordsAtPos === 'function') {
				const a = cm.coordsAtPos(ed.posToOffset(ed.getCursor('from')));
				const b = cm.coordsAtPos(ed.posToOffset(ed.getCursor('to')));
				if (a) {
					const b2 = b || a;
					return {
						left: Math.min(a.left, b2.left),
						right: Math.max(a.right, b2.right),
						top: Math.min(a.top, b2.top),
						bottom: Math.max(a.bottom, b2.bottom),
						width: Math.abs(a.right - b2.left),
					};
				}
			}
		} catch (e) { /* ignore */ }
		try {
			if (this.popup && this.popup.isConnected) return this.popup.getBoundingClientRect();
		} catch (e) { /* ignore */ }
		return null;
	}

	/* 记笔记前的小浮层：贴在划词位置，列几个候选形式让你点（没有标题、没有说明）。
	   点一项 → resolve(那个形式)（字符串）；
	   点「就用我划的」→ resolve(null)（按原文形式记）；
	   点外面或 Esc → resolve(undefined)：表示放弃，整件事取消，不记笔记。 */
	/* 候选形式列表（划词/词头点击都走这里）：只列"别的形式"，不列"当前" */
	askFormNear(items, rect, opts) {
		return new Promise((resolve) => {
			let done = false;
			let hoverTimer = null;
			const hover = !!(opts && opts.hover);        /* 悬停开合（鼠标移开就收） */
			const anchor = (opts && opts.node) || null;
			const alignLeft = !!(opts && opts.alignLeft); /* 列表第一行文字跟 rect 左边缘对齐 */
			const box = this.schemeTag(el('div', 'br-form-pick'));
			const cancelHoverTimer = () => { if (hoverTimer) { window.clearTimeout(hoverTimer); hoverTimer = null; } };
			const closeSoon = () => {
				if (!hover || done) return;
				cancelHoverTimer();
				hoverTimer = window.setTimeout(() => { hoverTimer = null; finish(undefined); }, 260);
			};
			const finish = (v) => {
				if (done) return;
				done = true;
				cancelHoverTimer();
				if (anchor) anchor.removeEventListener('mouseleave', closeSoon);
				if (this.formPick === box) this.formPick = null;
				if (box.parentElement) box.parentElement.removeChild(box);
				document.removeEventListener('mousedown', onDown, true);
				document.removeEventListener('keydown', onKey, true);
				window.removeEventListener('resize', place);
				resolve(v);
			};
			const addRow = (name, tag, value) => {
				const row = el('div', 'br-form-item');
				row.appendChild(el('span', 'br-form-name', name));
				if (tag) row.appendChild(el('span', 'br-form-tag', tag));
				row.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); });
				row.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); finish(value); });
				box.appendChild(row);
			};
			(items || []).forEach((it) => addRow(it.form, it.tag, it.form));
			/* 不再列出「当前」那一行：列表只放别的候选形式，点空白处/按 Esc 就是不换 */
			document.body.appendChild(box);
			this.formPick = box;   /* 让划词的 mouseup 放它一马，否则点一下又会弹出卡片 */
			const place = () => {
				const w = box.offsetWidth || 130;
				const h = box.offsetHeight || 60;
				const r = rect || { left: window.innerWidth / 2 - 60, right: window.innerWidth / 2 + 60, top: 120, bottom: 136, width: 120 };
				let left;
				if (alignLeft) {
					/* 让第一项的第一个字母落在 rect 左边：量「项里的文字」相对浮层的左偏移
					   （不能用项的边框盒，它含 8px 内边距，会差出一个字宽） */
					const nameEl = box.querySelector('.br-form-name') || box.querySelector('.br-form-item');
					const off = nameEl ? (nameEl.getBoundingClientRect().left - box.getBoundingClientRect().left) : 0;
					left = (r.left || 0) - off;
				} else {
					left = (r.left || 0) + ((r.width || 0) / 2) - w / 2;
				}
				if (left + w > window.innerWidth - 10) left = window.innerWidth - w - 10;
				if (left < 10) left = 10;
				let top = (r.bottom || 0) + 6;
				if (top + h > window.innerHeight - 10) top = Math.max(10, (r.top || 0) - h - 6);
				/* 别压在小工具条（翻译 / 记笔记那条）上：它就在划词位置旁边，
				   压住的话看着像"点了没反应" */
				try {
					const mb = this.miniBar && this.miniBar.isConnected ? this.miniBar.getBoundingClientRect() : null;
					if (mb && mb.width) {
						const hit = (t2) => !(left + w < mb.left - 2 || left > mb.right + 2 || t2 + h < mb.top - 2 || t2 > mb.bottom + 2);
						if (hit(top)) {
							const below = mb.bottom + 6;
							top = (below + h <= window.innerHeight - 10) ? below : Math.max(10, mb.top - h - 6);
						}
					}
				} catch (e) { /* ignore */ }
				box.style.left = left + 'px';
				box.style.top = top + 'px';
			};
			place();
			const onDown = (e) => { if (!box.contains(e.target)) finish(undefined); };
			/* 只在按 Esc 时取消；不接管回车——列表开着时在正文里敲回车不该记笔记 */
			const onKey = (e) => { if (e.key === 'Escape') finish(undefined); };
			document.addEventListener('mousedown', onDown, true);
			document.addEventListener('keydown', onKey, true);
			window.addEventListener('resize', place);
			if (hover) {
				box.addEventListener('mouseenter', () => cancelHoverTimer());
				box.addEventListener('mouseleave', closeSoon);
				if (anchor) anchor.addEventListener('mouseleave', closeSoon);
			}
		});
	}

	/* 关闭自动弹窗时的小条：翻译 / 生词本 两个按钮 */
	showMiniBar(text, rect, pt, ctxOverride, sentenceOverride) {
		text = this.cleanSelection(text);
		/* 卡片正开着（可见；"藏起来等结果"的那种不算）：不要再弹小条。
		   两个浮层同屏会互相压住，也很难判断点哪个；想用小条先把卡片关掉（点外面 / ✕ / Esc）。
		   例外：卡片被**钉住**时是当"面板"用的，允许小条出现 —— 点翻译就把面板里的内容换掉 */
		if (this.popup && !this.cardHidden && !this.pinned) return;
		const ctx0 = ctxOverride || this.context();
		/* 位置只认划词停手那一端的字：趁选区还在先量好，pt / rect 只作兜底
		   （网页划词是另一套坐标，直接用它给的落点，不去读主窗口的选区） */
		const endPt = (ctx0 && ctx0.web) ? null : this.dragStopAnchor(pt);
		this.hideMiniBar();
		/* 趁选区还在，把上下文与所在句一起记下来 */
		this.miniState = {
			text: text,
			ctx: ctx0,
			sentence: (sentenceOverride !== undefined && sentenceOverride !== null)
				? sentenceOverride
				: this.sentenceAroundSelection(),
		};
		const bar = this.schemeTag(el('div', 'br-mini'));

		const bTranslate = el('button', 'br-mini-btn');
		bTranslate.innerHTML = ICON_TRANSLATE;
		bTranslate.addEventListener('click', async (e) => {
			e.preventDefault();
			e.stopPropagation();
			/* 点了之后：图标转圈，小条先留着；等非 AI 的部分（词条 / 译文）好了
			   才把卡片亮出来并把小条收掉（见 revealCard） */
			if (bTranslate.classList.contains('is-busy')) return;
			bTranslate.classList.add('is-busy');
			bTranslate.innerHTML = ICON_SPINNER;   /* 换成转圈的圆弧，转完再换回翻译图标 */
			const st0 = this.miniState || {};
			try {
				await this.runTranslation(text, rect, st0.ctx, st0.sentence, { keepMini: true });
			} finally {
				bTranslate.classList.remove('is-busy');
				bTranslate.innerHTML = ICON_TRANSLATE;
			}
		});
		this.attachTip(bTranslate, () => '翻译');

		/* 右边那个按钮：记笔记（默认）/ 朗读这段英文 / 不要（只留翻译）—— 设置里可切 */
		const rightMode = String(this.settings.miniRight || 'speak');
		const bRight = rightMode === 'none' ? null : el('button', 'br-mini-btn');
		if (rightMode === 'speak') {
			bRight.innerHTML = ICON_SPEAK;
			bRight.addEventListener('click', (e) => {
				e.preventDefault();
				e.stopPropagation();
				const st = this.miniState || {};
				const sel = st.text || text;
				this.speak(sel, isWordLike(sel) ? 'word' : 'text', 'en', undefined, 'mini');
			});
			this.attachTip(bRight, () => this.cardLabel('read'));
		} else if (bRight) {
			bRight.innerHTML = ICON_GLOSSARY;
			bRight.addEventListener('click', (e) => {
				e.preventDefault();
				e.stopPropagation();
				const st = this.miniState || {};
				/* 把划词位置一起传进去：候选列表要贴在这里（网页里划词时主窗口拿不到选区坐标） */
				this.makeNote(st.text || text, st.ctx || {}, st.sentence || '', rect);
			});
			this.attachTip(bRight, () => this.cardLabel('vocab'));
		}

		bar.appendChild(bTranslate);
		if (bRight) {
			bar.appendChild(el('div', 'br-mini-sep'));
			bar.appendChild(bRight);
		}
		document.body.appendChild(bar);

		const w = bar.offsetWidth || 74;
		const h = bar.offsetHeight || 36;

		/* 贴住选区最后一个字；量不到时才退回鼠标松手点，再退回选区矩形 */
		let anchorX;
		let anchorY;
		if (endPt) { anchorX = endPt.x; anchorY = endPt.y; }
		else if (pt) { anchorX = pt.x; anchorY = pt.y; }
		else { anchorX = rect.left + rect.width / 2; anchorY = rect.bottom; }
		/* 先夹到视口内：鼠标可能被拖到窗口外才松手 */
		anchorX = Math.max(8, Math.min(window.innerWidth - 8, anchorX));
		anchorY = Math.max(8, Math.min(window.innerHeight - 8, anchorY));

		let left = Math.max(8, Math.min(window.innerWidth - w - 8, anchorX - w / 2));
		let top = anchorY + 12;
		if (top + h > window.innerHeight - 8) top = anchorY - h - 12;
		top = Math.max(8, Math.min(window.innerHeight - h - 8, top));
		bar.style.left = left + 'px';
		bar.style.top = top + 'px';

		this.miniBar = bar;
	}

	hideMiniBar() {
		if (this.miniBar && this.miniBar.parentElement) this.miniBar.parentElement.removeChild(this.miniBar);
		this.miniBar = null;
		/* 兜底：万一有丢引用 / 历史遗留的那一条，也一并清掉 —— 同屏只允许有一个小条 */
		try {
			Array.prototype.slice.call(document.querySelectorAll('.br-mini')).forEach((nd) => {
				if (nd.parentElement) nd.parentElement.removeChild(nd);
			});
		} catch (e) { /* ignore */ }
	}

	/* 外壳只构建一次，之后复用；避免每次划词都重建 DOM */
	buildPopup() {
		const root = this.schemeTag(el('div', 'br-popup'));
		const bar = el('div', 'br-bar');
		this.barEl = bar;

		const barLeft = el('div', 'br-bar-left');

		/* 插件自己的标记 */
		const brand = el('span', 'br-brand');
		const brandImg = document.createElement('img');
		brandImg.src = this.brandIconUrl();
		brandImg.alt = '';
		brand.appendChild(brandImg);
		/* logo 右边的字标（brush 字形图片 brand-name.png）：按主题色上色 */
		const brandNameImg = document.createElement('img');
		brandNameImg.className = 'br-brand-name';
		brandNameImg.alt = '';
		if (String(this.settings.brandMark || 'wordmark') === 'wordmark') {
			const nameUrl = this.brandNameUrl();
			if (nameUrl) brandNameImg.src = nameUrl;
		}
		brand.appendChild(brandNameImg);
		barLeft.appendChild(brand);
		/* 钉住时左上角 logo 换成叉（关掉卡片）；历史条接在它右边 */
		this.brandClose = el('button', 'br-brand-close');
		this.brandClose.innerHTML = ICON_CLOSE;
		this.brandClose.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); this.hidePopup(); });
		this.attachTip(this.brandClose, () => this.cardLabel('close'));
		barLeft.appendChild(this.brandClose);

		/* 语言选择移到右上角「⋯」菜单里（使用频率不高），顶栏只留品牌标记 */
		const barRight = el('div', 'br-bar-right');

		/* AI 功能组：一个 AI 标 + 两个独立开关 */
		const aiGroup = el('div', 'br-ai-group');
		this.aiGroup = aiGroup;
		aiGroup.appendChild(this.svgIcon(ICON_AI, 'br-ai-mark'));

		this.btnCtx = el('button', 'br-seg', this.cardLabel('ctxToggle'));
		this.btnCtx.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); this.toggleContext(); });
		this.attachTip(this.btnCtx, () => (this.settings.contextAi ? this.cardLabel('contextOn') : this.cardLabel('contextOff')));
		aiGroup.appendChild(this.btnCtx);

		this.segSep = el('div', 'br-seg-sep');
		aiGroup.appendChild(this.segSep);

		this.btnStruct = el('button', 'br-seg', this.cardLabel('structToggle'));
		this.btnStruct.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); this.toggleStructure(); });
		this.attachTip(this.btnStruct, () => (this.settings.showStructure ? this.cardLabel('structureOn') : this.cardLabel('structureOff')));
		aiGroup.appendChild(this.btnStruct);
		barRight.appendChild(aiGroup);

		this.btnNote = this.iconBtnSvg(ICON_GLOSSARY, this.cardLabel('vocab'), () => {
			const st = this.state;
			if (!st) { new Notice(t('nSelectText')); return; }
			/* 位置交给 makeNote 自己找：原文选区 → 卡片 （网页里划的词本来就没有别的坐标）
			   skipPick：卡片这条不弹「AI 候选列表」，按卡片上这个词直接记 */
				/* 把卡片已经判好的身份一起带过去：卡上是词条（长习语）就记成词条笔记，别再按词数重判 */
				this.makeNote(st.text, st.ctx, st.sentence || '', undefined, { skipPick: true, wordLike: !!st.wordLike });
		});
		this.btnNote.classList.add('br-icon-note');
		barRight.appendChild(this.btnNote);

		this.btnSrc = el('button', 'br-icon-btn br-icon-lang');
		this.btnSrc.innerHTML = ICON_LANG;
		this.btnSrc.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); this.toggleShowSource(); });
		this.attachTip(this.btnSrc, () => (this.settings.showSource ? this.cardLabel('hideSource') : this.cardLabel('showSource')));
		barRight.appendChild(this.btnSrc);

		this.btnPin = this.iconBtnSvg(ICON_PIN, this.cardLabel('pin'), () => this.togglePin());
		this.btnPin.classList.add('br-icon-pin');
		this.attachTip(this.btnPin, () => (this.pinned ? this.cardLabel('unpin') : this.cardLabel('pin')));
		barRight.appendChild(this.btnPin);

		this.btnMore = this.iconBtnSvg(ICON_MORE, this.cardLabel('more'), () => this.toggleMenu());
		barRight.appendChild(this.btnMore);

		bar.appendChild(barLeft);
		bar.appendChild(barRight);

		/* 四边 + 四角都能拉：r 右边、l 左边、b 下边、t 上边，两个字母就是某个角 */
		[['right', 'r'], ['left', 'l'], ['bottom', 'b'], ['top', 't'],
			['br', 'rb'], ['bl', 'lb'], ['tr', 'rt'], ['tl', 'lt']].forEach(([k, mode]) => {
			const h = el('div', 'br-resize br-resize-' + k);
			this.makeResizable(root, h, mode);
			root.appendChild(h);
		});

		this.bodyEl = el('div', 'br-body');
		this.__hoverWired = false;   /* 每张卡只挂一次悬停/点词朗读 */
		root.appendChild(bar);
		/* 历史条：钉住卡片时出现，◀ N/10 ▶ 切换最近查询的内容（最多 10 条）*/
		const hist = el('div', 'br-hist is-hidden');
		this.histEl = hist;
		this.histLabel = el('span', 'br-hist-label', '');
		this.histPrev = this.histArrow(ICON_CHEV_L, -1);
		this.histNext = this.histArrow(ICON_CHEV_R, 1);
		hist.appendChild(this.histPrev);
		hist.appendChild(this.histLabel);
		hist.appendChild(this.histNext);
		bar.insertBefore(hist, barRight);   /* 放在顶栏里：品牌之后、右侧图标之前 */
		root.appendChild(this.bodyEl);
		this.makeDraggable(root, bar);
		return root;
	}

	/* 卡片宽度：单词稍窄、句子宽一点，随窗口收敛；也可以在设置里固定 */
	applyWidth(root) {
		if (!root) return 0;
		const sz = this.cardSize;
		if (sz && sz.w) {
			this.setCardWidth(root, sz.w);
			if (sz.h) this.applyHeight(root, sz.h);
			return root.offsetWidth;
		}
		root.style.height = '';
		root.classList.remove('is-sized');
		const mode = this.settings.cardWidth || 'auto';
		const st = this.state || {};
		let w;
		if (mode === 'narrow') w = 480;
		else if (mode === 'normal') w = 560;
		else if (mode === 'wide') w = 700;
		else w = st.wordLike ? 425 : 520;   /* 非句子卡片（单词 / 短语）的默认宽度 */
		return this.setCardWidth(root, w);
	}

	/* 尺寸的合理范围：太窄放不下工具栏，太宽太高会顶出窗口 */
	sizeBounds() {
		const vw = window.innerWidth || 1200;
		const vh = window.innerHeight || 900;
		const maxW = Math.round(Math.max(320, Math.min(660, vw - 40)));
		const maxH = Math.round(Math.max(180, Math.min(900, vh - 40)));
		/* 静态兜底下限；真正的下限由 barMinWidth() 现场量出来 */
		return {
			minW: Math.min(360, maxW),
			maxW: maxW,
			minH: 180,
			maxH: maxH,
		};
	}

	/* 顶栏一行真正需要多宽（语言标签、AI 标的文案、按钮数量都会影响） */
	barMinWidth() {
		const fallback = (this.state && this.state.wordLike) ? 360 : 560;
		try {
			if (!this.popup) return fallback;
			const bar = this.popup.querySelector('.br-bar');
			if (!bar) return fallback;
			const prev = bar.style.width;
			bar.style.width = 'max-content';
			const need = Math.ceil(bar.getBoundingClientRect().width) + 8;
			bar.style.width = prev;
			if (!need || need < 200) return fallback;
			const b = this.sizeBounds();
			return Math.round(Math.max(320, Math.min(need, b.maxW)));
		} catch (e) { return fallback; }
	}

	setCardWidth(root, w) {
		const b = this.sizeBounds();
		const floor = Math.max(b.minW, this.barMinWidth());
		const val = Math.round(Math.max(floor, Math.min(w, b.maxW)));
		root.style.width = val + 'px';
		/* 宽度变了，标签要重新贴回第一行 */
		this.fitTags();
		const left = parseFloat(root.style.left || '');
		if (!isNaN(left) && left + val > window.innerWidth - 12) {
			root.style.left = Math.max(12, window.innerWidth - val - 12) + 'px';
		}
		return val;
	}
	/* 内容"刚好不换行"需要的宽度：拖动宽度时的上限（再宽只会多出空白）。
	   用一个隐藏克隆按 max-content 量一遍，量完立刻删掉；长段落本来就放不下一行，
	   量出来会超过窗口上限，于是等于不额外限制（仍受窗口/卡片下限约束）。
	   故意做省略号截断的元素（词性灰字、考试标签行）不参与计算。 */
	noWrapWidth(root) {
		const b = this.sizeBounds();
		const body = this.bodyEl;
		if (!root || !body) return b.maxW;
		let need = 0;
		const holder = document.createElement('div');
		holder.style.cssText = 'position:fixed;left:-10000px;top:0;visibility:hidden;pointer-events:none;';
		try {
			/* 只量内容区：工具栏那条是不换行的固定行，宽度下限已经由 barMinWidth() 兜住了 */
			const clone = body.cloneNode(true);
			clone.style.cssText = 'width:max-content;max-width:none;max-height:none;overflow:visible;';
			holder.appendChild(clone);
			document.body.appendChild(holder);
			clone.querySelectorAll('.br-pos-en, .br-tag-row, .br-tag-more').forEach((n) => {
				n.style.display = 'none';
			});
			/* 加上给滚动条预留的那 13px（.br-body 是 scrollbar-gutter: stable） */
			need = clone.getBoundingClientRect().width + 13;
		} catch (e) { need = 0; }
		try { if (holder.parentElement) holder.parentElement.removeChild(holder); } catch (e) { /* ignore */ }
		if (!need) return b.maxW;
		return Math.min(b.maxW, Math.max(b.minW, this.barMinWidth(), Math.ceil(need) + 2));
	}

	/* 正文自然高度：顶栏 + 最后一个块的下沿 + 底部留白。
	   再高就是空白，所以这就是"滚动条刚好消失"的高度 */
	contentMaxHeight(root) {
		const body = this.bodyEl;
		if (!root || !body || !body.children.length) return 0;
		const bar = root.querySelector('.br-bar');
		const barH = bar ? bar.getBoundingClientRect().height : 0;
		const br = body.getBoundingClientRect();
		let bottom = br.top;
		Array.from(body.children).forEach((c) => {
			const cr = c.getBoundingClientRect();
			if (cr.bottom > bottom) bottom = cr.bottom;
		});
		const pad = parseFloat(window.getComputedStyle(body).paddingBottom) || 0;
		return Math.ceil(barH + (bottom - br.top) + body.scrollTop + pad);
	}

	applyHeight(root, h) {
		const b = this.sizeBounds();
		const fit = this.contentMaxHeight(root);
		const cap = fit ? Math.max(b.minH, Math.min(b.maxH, fit)) : b.maxH;
		const val = Math.round(Math.max(b.minH, Math.min(h, cap)));
		root.style.height = val + 'px';
		root.classList.add('is-sized');
		return val;
	}

	/* 拖拽手柄：mode 里含哪个字母就能往哪个方向拉（r/l/b/t），两个字母＝某个角。
	   拉左边/上边时把卡片整体的 left/top 反向挪，保证对面那条边不动 */
	makeResizable(root, handle, mode) {
		handle.addEventListener('mousedown', (ev) => {
			ev.preventDefault();
			ev.stopPropagation();
			const r = root.getBoundingClientRect();
			const x0 = ev.clientX;
			const y0 = ev.clientY;
			const w0 = r.width;
			const h0 = r.height;
			const l0 = r.left;
			const t0 = r.top;
			/* 拉宽的上限：内容"刚好不换行"需要的宽度（不会超过窗口/设置的上限）；
			   卡片本来就比它宽的话，至少保持当前宽度，免得一拖就缩回去 */
			const wMode0 = mode.indexOf('r') >= 0 || mode.indexOf('l') >= 0;
			const capW = wMode0 ? Math.max(w0, this.noWrapWidth(root)) : 0;
			const move = (e2) => {
				const dx = e2.clientX - x0;
				const dy = e2.clientY - y0;
				const next = Object.assign({}, this.cardSize || { w: w0, h: h0 });
				/* 改宽度会让文字重排：如果这张卡本来就是「刚好撑满」，变完宽度
				   再按新内容贴一次底边（文本变矮就收上来，变高就放下去） */
				const wMode = mode.indexOf('r') >= 0 || mode.indexOf('l') >= 0;
				const wasFit = !!(wMode && next.h
					&& Math.abs(root.offsetHeight - this.contentMaxHeight(root)) <= 2);
				if (mode.indexOf('r') >= 0) {
					next.w = this.setCardWidth(root, Math.min(w0 + dx, capW));
					if (next.h) next.h = this.applyHeight(root, wasFit ? 1e6 : next.h);
				}
				if (mode.indexOf('l') >= 0) {
					next.w = this.setCardWidth(root, Math.min(w0 - dx, capW));
					root.style.left = Math.max(4, l0 + (w0 - next.w)) + 'px';
					if (next.h) next.h = this.applyHeight(root, wasFit ? 1e6 : next.h);
				}
				/* 先写高度再挪 top：高度会被上下限夹住，用夹完的结果算位移 */
				if (mode.indexOf('b') >= 0) {
					next.h = this.applyHeight(root, h0 + dy);
				}
				if (mode.indexOf('t') >= 0) {
					next.h = this.applyHeight(root, h0 - dy);
					root.style.top = Math.max(4, t0 + (h0 - next.h)) + 'px';
				}
				this.cardSize = next;
			};
			const up = () => {
				document.removeEventListener('mousemove', move);
				document.removeEventListener('mouseup', up);
			};
			document.addEventListener('mousemove', move);
			document.addEventListener('mouseup', up);
		});
		handle.addEventListener('dblclick', (ev) => {
			ev.preventDefault();
			ev.stopPropagation();
			this.cardSize = null;
			root.style.height = '';
			root.classList.remove('is-sized');
			this.applyWidth(root);
		});
	}

	showPopup(rect, opts) {
		this.hideMenu();
		this.hideTip();

		if (!this.popup || !this.popup.isConnected) {
			this.popup = this.buildPopup();
			document.body.appendChild(this.popup);
		}
		const root = this.popup;
		/* 钉住的卡片要当"面板"用：新的划词内容就地换进去，尺寸和位置一律不动
		   （也不在加载时藏起来 —— 卡片自己的转圈就是进度） */
		const keepGeo = !!(this.pinned && root.style.left);
		this.panelQuiet = keepGeo;      /* 面板模式：查新内容期间不画中间态（见 render） */
		/* 手动拖过的尺寸只属于上一张卡：新弹出的卡片一律回到默认大小 */
		if (!keepGeo) this.cardSize = null;
		/* opts.hidden：先把卡片藏起来（占好位置），等非 AI 的部分好了再 revealCard */
		this.cardHidden = keepGeo ? false : !!(opts && opts.hidden);
		root.classList.toggle('is-hidden', this.cardHidden);
		/* 卡片真露面（快捷键 / 命令 / 自动弹窗等所有路径）时，小条一律收掉：
		   同屏只留一个 —— 小条只在"卡片还藏着等结果"和"没有卡片"时出现 */
		/* 面板模式（钉住）例外：小条留着当"查询进度"（它自己会转圈），见 render 里的收尾 */
		if (!this.cardHidden && !this.panelQuiet) this.hideMiniBar();

		/* 先渲染内容拿到真实尺寸，再定位（避免先定位后被撑开的抖动） */
		this.updateToggles();
		this.render();
		this.updateHistory();
		if (keepGeo) return;          /* 钉住的卡片：内容和图标换掉就好，尺寸/位置保持原样 */
		this.applyWidth(root);

		const width = root.offsetWidth || 500;
		const height = root.offsetHeight || 180;
		let left = rect.left;
		if (left + width > window.innerWidth - 12) left = window.innerWidth - width - 12;
		if (left < 12) left = 12;
		let top = rect.bottom + 8;
		if (top + height > window.innerHeight - 12) {
			top = rect.top - height - 8;
			if (top < 12) top = Math.max(12, window.innerHeight - height - 12);
		}
		root.style.left = left + 'px';
		root.style.top = top + 'px';
	}

	mkFootBtn(label, handler) {
		const b = el('button', 'br-btn', label);
		b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); handler(); });
		return b;
	}

	updateToggles() {
		/* 离线时整张卡片带 is-offline：左上角 logo、AI 标一起变灰 */
		if (this.popup) this.popup.classList.toggle('is-offline', !!this.svc && this.svc.offline());
		this.applyBrandMark();   /* 左上角：图形 logo 还是字标（每次重画都套一次，避免漏） */
		if (this.btnCtx) {
			const on = !!this.settings.contextAi;
			this.btnCtx.textContent = this.cardLabel('ctxToggle');
			this.btnCtx.classList.toggle('is-on', on);
		}
		/* 单词/词组、划了好几句话、以及模型判定"没什么可拆"（短语、片段）时，
		   都没有可拆解的"句子"，这时连开关一起藏掉 */
		const noStruct = !!(this.state && (this.state.wordLike || countSentences(this.state.text) > 1 || this.state.structNone));
		this.noStructMode = noStruct;
		if (this.btnStruct) {
			const on = !!this.settings.showStructure;
			this.btnStruct.textContent = this.cardLabel('structToggle');
			this.btnStruct.classList.toggle('is-on', on);
			this.btnStruct.style.display = noStruct ? 'none' : '';
			if (this.segSep) this.segSep.style.display = noStruct ? 'none' : '';
		}
		/* 两个 AI 功能都不开时 AI 标变灰；离线时也变灰（当作"AI 用不了"的提示，联网自动恢复） */
		if (this.aiGroup) {
			const anyOn = !!this.settings.contextAi || (!!this.settings.showStructure && !this.noStructMode);
			this.aiGroup.classList.toggle('is-off', !anyOn);
			this.aiGroup.classList.toggle('is-offline', !!this.svc && this.svc.offline());
		}
		if (this.btnSrc) {
			const on = !!this.settings.showSource;
			this.btnSrc.classList.toggle('is-on', on);
			/* 单词/短语模式下"原文"就是词头本身，对照开关没有意义，隐藏 */
			const wordMode = !!(this.state && this.state.wordLike);
			this.btnSrc.style.display = wordMode ? 'none' : '';
		}
	}

	async toggleContext() {
		/* 离线时这两个开关点不动（CSS 里已经变灰 + 屏蔽点击，这里是兜底） */
		if (this.svc && this.svc.offline()) { new Notice(t('offlineHint'), 4000); return; }
		this.settings.contextAi = !this.settings.contextAi;
		await this.saveSettings();
		this.updateToggles();
		await this.loadResult();
	}

	async toggleStructure() {
		if (this.svc && this.svc.offline()) { new Notice(t('offlineHint'), 4000); return; }
		this.settings.showStructure = !this.settings.showStructure;
		await this.saveSettings();
		this.updateToggles();
		if (!this.state) return;
		/* 关闭：直接重渲染，不必再请求；开启且还没取过结构时才补一次请求 */
		if (this.settings.showStructure && !this.state.structure) {
			this.cache.delete(this.cacheKey(this.state));
			await this.loadResult();
		} else {
			this.render();
		}
	}

	async toggleShowSource() {
		this.settings.showSource = !this.settings.showSource;
		await this.saveSettings();
		this.updateToggles();
		this.render();
	}

	attachTip(elm, getText, when) {
		elm.addEventListener('mouseenter', () => {
			clearTimeout(this.tipTimer);
			/* 第三参把 tip 挂在这个元素名下：鼠标还在它上面时，不能被"悬停查词"那套提前收掉 */
			this.tipTimer = setTimeout(() => {
				const text = getText();
				if (!text) return;
				/* when：只有满足条件才提示（比如文字真的被省略号截断了） */
				if (when && !when()) return;
				this.showTip(elm, text, elm);
			}, 220);
		});
		elm.addEventListener('mouseleave', () => {
			clearTimeout(this.tipTimer);
			this.hideTip();
		});
		elm.addEventListener('mousedown', () => {
			clearTimeout(this.tipTimer);
			this.hideTip();
		});
	}

	showTip(anchor, text, owner) {
		this.hideTip();
		if (!text) return;
		const tip = el('div', 'br-tip');
		String(text).split('\n').forEach((line, i) => {
			if (i) tip.appendChild(document.createElement('br'));
			tip.appendChild(document.createTextNode(line));
		});
		/* 这枚 tip 归 owner 所有——鼠标还在 owner 上，就别被"悬停查词"那套收掉 */
		if (owner) tip.__brOwner = owner;
		document.body.appendChild(tip);
		const r = anchor.getBoundingClientRect();
		const w = tip.offsetWidth;
		const h = tip.offsetHeight;
		let left = r.left + r.width / 2 - w / 2;
		left = Math.max(8, Math.min(window.innerWidth - w - 8, left));
		let top = r.bottom + 8;
		if (top + h > window.innerHeight - 8) top = r.top - h - 8;
		tip.style.left = left + 'px';
		tip.style.top = top + 'px';
		this.tipEl = tip;
	}

	hideTip() {
		if (this.tipEl && this.tipEl.parentElement) this.tipEl.parentElement.removeChild(this.tipEl);
		this.tipEl = null;
	}

	/* 把提示贴到光标旁：右下 12/14 px；右边放不下翻到左边，下面放不下翻到上面，
	   这样不管在哪儿，离光标的距离都一致（不会因为贴边被推远） */
	placeTip(tip, x, y) {
		if (!tip) return;
		const w = tip.offsetWidth;
		const h = tip.offsetHeight;
		let left = x + 12;
		if (left + w > window.innerWidth - 8) left = x - w - 12;
		left = Math.max(8, Math.min(window.innerWidth - w - 8, left));
		let top = y + 14;
		if (top + h > window.innerHeight - 8) top = y - h - 14;
		top = Math.max(8, Math.min(window.innerHeight - h - 8, top));
		tip.style.left = left + 'px';
		tip.style.top = top + 'px';
	}

	/* 单词悬停概要：词 / 音标 / 词性 分开放，靠 CSS 的间距控制留白 */
	showWordTip(x, y, word, phon, pos, meaning) {
		this.hideTip();
		const tip = el('div', 'br-tip br-tip-word');
		const head = el('div', 'br-tip-head');
		if (word) head.appendChild(el('span', 'br-tip-w', word));
		if (phon) head.appendChild(el('span', 'br-tip-phon', phon));
		/* 有道的词条数据只有中文：繁体时跟着转繁（日/韩/英下保持中文） */
		if (pos) head.appendChild(el('span', 'br-tip-pos', zhOut(pos)));
		tip.appendChild(head);
		if (meaning) tip.appendChild(el('div', 'br-tip-mean', zhOut(meaning)));
		document.body.appendChild(tip);
		this.placeTip(tip, x, y);
		this.tipEl = tip;
	}

	/* 按鼠标位置弹概要（跟按钮提示共用同一个 tip 元素） */
	showTipAt(x, y, text) {
		this.hideTip();
		if (!text) return;
		const tip = el('div', 'br-tip br-tip-word');
		String(text).split('\n').forEach((line, i) => {
			if (i) tip.appendChild(document.createElement('br'));
			tip.appendChild(document.createTextNode(line));
		});
		document.body.appendChild(tip);
		this.placeTip(tip, x, y);
		this.tipEl = tip;
	}

	/* 考试信息那一行的文字（有道 level / examInfo）：近几年的真题出现次数与题型分布 */
	examInfoText(e) {
		const ex = e && e.exam;
		if (!ex) return '';
		const bits = [];
		if (ex.year) bits.push(this.cardLabel('exYear').replace('%s', ex.year));
		if (ex.freq) bits.push(this.cardLabel('exTimes').replace('%s', ex.freq));
		let line = bits.join(' ');
		if (ex.types && ex.types.length) {
			const dist = ex.types.map((x) => x.type + ' ' + x.time).join(' / ');
			line = line ? line + '（' + dist + '）' : dist;
		}
		return line || ex.level || '';
	}

	/* 考试标签自适应：先按剩余宽度筛，再按实际布局收紧，保证只在词头那一行 */
	fitTags() {
		const fit = this.__tagFit;
		if (!fit || !fit.row || !fit.tags || !fit.tags.length || !fit.row.isConnected) return;
		try {
			/* 先清掉上一次的纵向对齐位移再量：带着位移算"行是不是被挤到第二行"会误判
			   （正常几像素的位移被当成换行 → 一路收紧 → 最后只剩省略号）。
			   真正的换行会差一整个行高（约 22px），清干净之后很好分辨 */
			fit.row.style.transform = '';
			const titleW = fit.title.clientWidth || 0;
			const wordW = fit.word ? (fit.word.getBoundingClientRect().width || 0) : 0;
			const actW = fit.acts ? (fit.acts.getBoundingClientRect().width || 0) + 8 : 0;
			let avail = titleW - wordW - actW - 14;
			this.fitTagRow(fit.row, fit.tags, avail);
			/* 光算宽度不够准（行内间隙、取整）：真被挤到第二行就继续收紧。
			   判定"换行"必须用"标签行的顶 ≤ 词头底"（同一行时它是贴着词头中线的），
			   不能用"顶部差几像素"——词头本身折成多行时，标签行会落在词头中线，
			   顶部差十几像素，那样会被误判成换行，一路收紧到只剩省略号 */
			for (let guard = 0; guard < 14; guard++) {
				const rr = fit.row.getBoundingClientRect();
				const wb = fit.word ? fit.word.getBoundingClientRect().bottom : rr.top + 1;
				if (!fit.word || rr.top < wb - 1 || avail <= 26) break;
				avail = Math.max(26, avail - 24);
				this.fitTagRow(fit.row, fit.tags, avail);
			}
			this.alignTagsWithWord(fit.word, fit.row);
		} catch (e) { /* 量不到就算了 */ }
	}


	/* 让考试标签的「视觉中心」跟词头对齐：
	   词头是大号拉丁字母，它的墨迹中心在盒子中线之上（中文标签居中在盒子里就显得偏下），
	   所以用 canvas 量出词头墨迹的实际上下缘，再给标签行一个很小的位移（限幅 ±2px） */
	alignTagsWithWord(word, row) {
		if (!word || !row || !word.isConnected || !row.isConnected) return;
		try {
			const cs = window.getComputedStyle(word);
			const text = String(word.textContent || '').trim();
			if (!text) return;
			const cv = document.createElement('canvas');
			const ctx = cv.getContext('2d');
			if (!ctx) return;
			ctx.font = (cs.fontStyle || 'normal') + ' ' + (cs.fontWeight || '400') + ' '
				+ (cs.fontSize || '16px') + ' ' + (cs.fontFamily || 'sans-serif');
			const m = ctx.measureText(text);
			const asc = m.fontBoundingBoxAscent || m.actualBoundingBoxAscent || 0;
			const desc = m.fontBoundingBoxDescent || m.actualBoundingBoxDescent || 0;
			const xh = ctx.measureText('x').actualBoundingBoxAscent || 0;   /* x 高（小写字母本体的高） */
			if (!asc || !desc || !xh) { row.style.transform = ''; return; }
			const rb = word.getBoundingClientRect();
			/* 词头折成好几行时这个框是并集，量出来的基线是错的 → 不动 */
			if (rb.height > (asc + desc) * 1.6) { row.style.transform = ''; return; }
			const half = (rb.height - (asc + desc)) / 2;      /* 半行距 */
			const baseline = rb.top + half + asc;             /* 词头基线（视口坐标） */
			/* 对准「小写字母本体」的中线（x 高中线）：上伸（b d h k l f、i 的点）和
			   下伸（g p q y j）都不参与计算，所以任何词的标签都落在同一高度 ——
			   来回换词时标签不会上下跳。基线到 x 高中线永远半个 x 高，是字体固定值 */
			const target = baseline - xh / 2;
			/* 量之前先清掉上一次的位移：translateY 会算进 getBoundingClientRect，
			   不然每量一次就把上次的结果抵消一次，标签会随宽度变化上下跳 */
			row.style.transform = '';
			const rr = row.getBoundingClientRect();
			let delta = target - (rr.top + rr.height / 2);
			/* 正常差几分之一到三四像素（大字号的卡片更多）；差到 5px 以上就是量歪了，不动 */
			if (!isFinite(delta) || Math.abs(delta) > 5) return;
			row.style.transform = delta ? 'translateY(' + delta.toFixed(2) + 'px)' : '';
		} catch (e) { /* ignore */ }
	}

	/* 考试标签只占第一行：能放几个放几个，放不下的用「…」代替（悬浮省略号看全部） */
	fitTagRow(row, tags, availW) {
		if (!row || !tags || !tags.length) return;
		row.textContent = '';
		const avail = Math.max(26, Math.floor(availW || 0));
		/* 先量「…」多宽：截断时要一直给它留位置，否则放不下就白截了 */
		const probe = el('span', 'br-tag br-tag-more', '…');
		row.appendChild(probe);
		const moreW = Math.ceil(probe.getBoundingClientRect().width) + 3;
		row.removeChild(probe);
		let shown = 0;
		for (let i = 0; i < tags.length; i++) {
			row.appendChild(el('span', 'br-tag', tags[i]));
			shown++;
			const used = row.scrollWidth;
			const need = (shown < tags.length) ? used + moreW : used;
			if (need > avail) { row.removeChild(row.lastChild); shown--; break; }
		}
		if (shown < tags.length) {
			const more = el('span', 'br-tag br-tag-more', '…');
			row.appendChild(more);
			if (row.scrollWidth > avail) row.removeChild(more);
			else this.attachTip(more, () => tags.slice(shown).join(' · '));   /* 只列被省掉的那几个 */

		}
	}

	/* 句子拆解块的行内渲染：行首小标题（抓主干／断开／简化／特殊结构／难点）渲染成小标签，其余照旧走行内 markdown */
	structLine(text) {
		const LABEL = new RegExp('^(\\*{0,2})(' + structAlt() + ')(（[^）]*）)?[：:]\\s*(\\*{0,2})\\s*');
		const wrap = el('div', 'br-block-text br-structure-text');
		/* 空行跳过；但「抓主干」和下面讲解之间空一行（i===1 时多插一个 <br>） */
		String(text || '').split('\n').filter((x) => String(x).trim()).forEach((line, i) => {
			if (i) wrap.appendChild(document.createElement('br'));
			/* 小标题在「原样（简体）」上匹配，只把要显示的文字按目标语言输出，
			   否则繁体下 抓主干→抓主幹 就配不上这几个小标题了 */
			const m = line.match(LABEL);
			if (m) {
				wrap.appendChild(el('span', 'br-sec-label', zhOut(m[2] + (m[3] || ''))));
				const rest = el('span', null);
				rest.innerHTML = mdInline(zhOut(line.slice(m[0].length)));
				wrap.appendChild(rest);
			} else {
				const only = el('span', null);
				only.innerHTML = mdInline(zhOut(line));
				wrap.appendChild(only);
			}
		});
		return wrap;
	}

	/* 例句悬浮：中文翻译 + 「点击朗读」提示 */
	showExampleTip(x, y, zh, busy) {
		this.hideTip();
		const tip = el('div', 'br-tip br-tip-example');
		if (busy) tip.appendChild(el('div', 'br-tip-dim', t('exTranslating')));
		else if (zh) tip.appendChild(el('div', 'br-tip-zh', zhOut(zh)));
		tip.appendChild(el('div', 'br-tip-dim', this.cardLabel('read')));
		document.body.appendChild(tip);
		this.placeTip(tip, x, y);
		this.tipEl = tip;
	}

	attachExampleTip(node, en, zh0, zhInline) {
		let timer = null;
		const pt = { x: 0, y: 0 };
		node.addEventListener('mousemove', (e) => {
			pt.x = e.clientX;
			pt.y = e.clientY;
			if (this.tipEl && this.tipEl.classList.contains('br-tip-example')) this.placeTip(this.tipEl, pt.x, pt.y);
		});
		node.addEventListener('mouseenter', (e) => {
			pt.x = e.clientX;
			pt.y = e.clientY;
			window.clearTimeout(timer);
			timer = window.setTimeout(async () => {
				if (zhInline) {                    /* 例句下面已经有中文了，只给"点击朗读"提示 */
					if (node.isConnected && node.matches(':hover')) this.showExampleTip(pt.x, pt.y, '', false);
					return;
				}
				const key = 'E:' + hashStr(String(en).toLowerCase());
				let zh = zh0 || ((this.cache && this.cache.get(key)) || '');
				if (!zh) {
					/* 词条里没带翻译（老缓存 / 在线词典的例句）：现查一次免费翻译并落缓存 */
					this.showExampleTip(pt.x, pt.y, '', true);
					try {
						zh = await this.svc.fastTranslate(en);
						if (zh && this.cache) { this.cache.set(key, zh); this.saveCacheSoon(); }
					} catch (err) { zh = ''; }
				}
				if (!node.isConnected) { this.hideTip(); return; }
				if (zh) this.showExampleTip(pt.x, pt.y, zh, false);
				else this.hideTip();
			}, 170);   /* 例句悬停翻译：等一会儿再弹，扫过不闪 */
		});
		node.addEventListener('mouseleave', () => {
			window.clearTimeout(timer);
			if (this.tipEl && this.tipEl.classList.contains('br-tip-example')) this.hideTip();
		});
	}

	/* 原文里的单词悬停概要：走快查词典（不花 AI），结果缓存 */
	/* 卡片正文里出现的词（去重、小写）：给"哪些是功能词"那次判断用 */
	bodyWords() {
		const out = [];
		const seen = new Set();
		try {
			const walk = (nd) => {
				if (nd.nodeType === 3) {
					(String(nd.textContent || '').match(/[A-Za-z][A-Za-z'\u2019-]*/g) || []).forEach((w) => {
						const k = w.toLowerCase();
						if (k.length < 2 || seen.has(k)) return;
						seen.add(k);
						out.push(k);
					});
					return;
				}
				if (nd.nodeType !== 1) return;
				if (nd.classList && (nd.classList.contains('br-tag-row') || nd.classList.contains('br-tip') || nd.classList.contains('br-menu'))) return;
				Array.prototype.slice.call(nd.childNodes).forEach(walk);
			};
			if (this.bodyEl) walk(this.bodyEl);
		} catch (e) { /* ignore */ }
		return out.slice(0, 200);
	}

	/* 每张卡片只问一次：这些词里哪些"不值得单独查词"（介词 / 代词 / 冠词 / 助动词…）。
	   结果是内存里的一个集合，悬停时用来快速跳过。 */
	async prefetchFunctionWords(st) {
		if (!st || st !== this.state || !this.svc) return;
		if (st.stopAsked) return;                 /* 每张卡片只问一次 */
		st.stopAsked = true;
		const words = this.bodyWords();
		if (!words.length) return;
		/* 第一步 0ms：先把核心封闭类词（the / is / what / it…）标上，
		   这几类立刻就不弹概要，不用等模型 */
		const core = words.filter((w) => CORE_FUNCTION_WORDS.has(w));
		this._stopWords = new Set(core);
		const key = words.join(' ');
		if (this._stopKey === key) return;
		this._stopKey = key;
		/* 第二步：这份词表判过的话直接用缓存（同一张卡再开、或词表相同的卡都省一次请求） */
		const ck = 'SF:' + hashStr(key);
		const hit = this.cache ? this.cache.get(ck) : null;
		if (Array.isArray(hit)) {
			this._stopWords = new Set(core.concat(hit));
			return;
		}
		/* 第三步：问模型（后台跑，不阻塞卡片） */
		let skip = [];
		try { skip = await this.svc.pickFunctionWords(words); } catch (e) { skip = []; }
		if (this.cache) { this.cache.set(ck, skip); this.saveCacheSoon(); }
		if (st !== this.state) return;
		this._stopWords = new Set(core.concat(skip));
	}

	/* 这个词是不是"功能词 / 不值得弹查词"（由模型判断出来的名单） */
	isStopWord(w) {
		return !!(this._stopWords && this._stopWords.has(String(w || '').toLowerCase()));
	}

	/* 词性胶囊：只占一行；内容被省略号截断时，悬停看完整内容 */
	posPill(text, inner) {
		const spanEl = el('span', 'br-pos-pill', text);
		if (inner) spanEl.appendChild(inner);
		this.attachTip(spanEl, () => spanEl.textContent, () => spanEl.scrollWidth > spanEl.clientWidth + 1);
		return spanEl;
	}

	/* 另一种模式已经挑好例句了吗？挑好了就直接沿用 —— 保证开/关语境的例句一模一样，
	   也省掉一次模型调用 */
	adoptSiblingExamples(entry, st) {
		if (!entry || !st || !this.cache) return false;
		const sibKey = this.cacheKey(st, !this.settings.contextAi);
		const sib = this.cache.get(sibKey);
		const se = sib && sib.entry;
		if (!se || !se.exPicked || !Array.isArray(se.examples) || !se.examples.length) return false;
		entry.examples = se.examples.map((x) => Object.assign({}, x));
		entry.exPool = [];
		entry.exPicked = true;
		return true;
	}

	/* 按"本词条自己的词性"挑例句：词性 ≥2 时先每个词性各挑一条，
	   剩下的位置按原顺序补满 max 条；某个词性确实没有例句就不放（不硬凑） */
	pickExamplesByPos(cands, entry, max) {
		const list = Array.isArray(cands) ? cands.filter((x) => x && exEn(x)) : [];
		const fams = this.entryPosFams(entry);
		const famOf = (x) => {
			const k = posKeyOf((x && x.posLabel) || '')[0];
			return (k === 'vt' || k === 'vi') ? 'v' : k;
		};
		const used = [];
		if (fams.length >= 2) {
			fams.forEach((f) => {
				if (used.length >= max) return;
				const c = list.find((x) => used.indexOf(x) < 0 && famOf(x) === f);
				if (c) used.push(c);
			});
		}
		/* 补位：先补"词性对得上"的（没有标签也算），最后才补其它词性的（渲染时还会被滤掉） */
		const ok = (x) => { const k = famOf(x); return !k || !fams.length || fams.indexOf(k) >= 0; };
		list.filter(ok).forEach((x) => { if (used.length < max && used.indexOf(x) < 0) used.push(x); });
		/* 全是"别的词性"时别把例句清空：退回原来的顺序 */
		if (!used.length) return list.slice(0, max);
		return used.slice(0, max);
	}

	/* 例句里跟在被标出单词后面的词性缩写（英文简写）；只有"单个单词"的卡片才显示 */
	examplePosLabel(e, ex, st) {
		if (!st || !st.wordLike) return '';
		if (/\s/.test(String(st.text || '').trim())) return '';          /* 词组 / 短语：不标 */
		if (e && e.verdict === 'phrase') return '';
		const norm1 = (x) => String(x || '').trim().replace(/\.$/, '').toLowerCase();
		/* 词性归族：vi / vt / aux / v 都算动词族；a / adj 算形容词族…… */
		const FAM = (k) => (['v', 'vi', 'vt', 'aux', 'modal'].indexOf(k) >= 0 ? 'v'
			: (['a', 'adj'].indexOf(k) >= 0 ? 'adj'
				: (['r', 'adv'].indexOf(k) >= 0 ? 'adv' : k)));
		/* 有道给这条例句标的词性（vi. / vt. / n. …）：两种都给了才并成 v. */
		const tags = (ex && Array.isArray(ex.pos)) ? ex.pos.map(norm1).filter(Boolean) : [];
		let dicLabel = '';
		if (tags.length) {
			let list2 = tags.slice();
			if (list2.indexOf('vi') >= 0 && list2.indexOf('vt') >= 0) list2 = ['v'];
			dicLabel = list2.filter((x, i) => list2.indexOf(x) === i).slice(0, 2)
				.map((x) => x + '.').join('/');
		}
		/* 模型的口径更粗（只到 v. / adj. 这一层）：有道给的具体写法（vi. / vt.）更准，
		   同族时保留有道的；模型给出完全不同的词性（说明有道那条标错了）才用模型的 */
		const ai = String((ex && ex.posLabel) || '').trim();
		if (ai && dicLabel) {
			return (FAM(norm1(ai)) === FAM(norm1(dicLabel.split('/')[0]))) ? dicLabel : ai;
		}
		if (ai) return ai;
		if (dicLabel) return dicLabel;
		/* 例句自己没带词性（AI 例句）：退回词条本身的词性缩写 */
		const senses = (e && Array.isArray(e.senses)) ? e.senses : [];
		if (senses.length) {
			const abs = senses.map((sn) => String((sn && sn.abbr) || '').trim()).filter(Boolean);
			const uniq = abs.filter((x, i) => abs.indexOf(x) === i);
			return uniq.slice(0, 2).join('/');
		}
		const m = String(this.splitPos((e && e.pos) || '').en || '').match(/^([a-zA-Z]{1,6}\.)/);
		return m ? m[1] : '';
	}

	/* 这一张卡查的就是这个词（短语则含它的各个词、常见变形）：正文里再遇到它就不弹查词概要 */
	isOwnTerm(word, st) {
		const term = String((st && st.text) || '').trim().toLowerCase();
		/* 词组 / 短语 / 连字符词（work out、exam-taker…）不算：这种卡片里点到它的组成词，
		   照常给悬停查词（那正是想看的） */
		if (!term || /[\s-]/.test(term)) return false;
		const words = [term];
		const k = String(word || '').toLowerCase();
		if (!k || !words.length) return false;
		if (words.indexOf(k) >= 0) return true;
		try { return highlightTerms(k, words, '').indexOf('br-ex-hi') >= 0; } catch (e) { return false; }
	}

	/* 连字符复合词（race-and-gender-focused、exam-taker…）词典里基本查不到：
	   直接把各个实义组成部分的释义拼成一条，免得“悬停查词”看着像失灵。
	   各部分并行查（联网优先、本地词表兜底），结果缓存在“H:本词”下，只算一次 */
	async compoundTip(word) {
		const raw = String(word || '').trim().toLowerCase();
		if (raw.indexOf('-') < 0) return null;
		const STOP = /^(and|or|of|the|a|an|to|in|on|for|with|by|at|as|is|be|not|non)$/;
		const parts = raw.split(/[-\u2010-\u2015\u2212]+/)
			.map((x) => x.trim())
			.filter((x) => x.length > 1 && !STOP.test(x))
			.slice(0, 4);
		if (parts.length < 2) return null;
		const found = await Promise.all(parts.map(async (p) => {
			const pk = 'H:' + p;
			let e = this.cache ? this.cache.get(pk) : null;
			if (e && e.miss) e = null;
			if (!e) {
				try { e = await this.svc.fastWord(p); } catch (err) { e = null; }
				if (!e || !e.meaning) {
					try { e = await this.localLookup(p); } catch (err) { e = null; }
				}
				/* 命中的话按悬停查词的规矩存起来：以后单查这个词、或再悬停这个复合词都快 */
				if (this.cache && e && e.meaning) this.cache.set(pk, e);
			}
			return (e && e.meaning) ? { w: p, m: String(e.meaning) } : null;
		}));
		const segs = found.filter(Boolean).map((x) => {
			const cut = x.m.split(/[；;]/).map((v) => v.trim()).filter(Boolean).slice(0, 2).join('；');
			return x.w + ' ' + (cut || x.m).replace(/^[a-zA-Z.]{1,5}\.\s*/, '');
		});
		if (segs.length < 2) return null;
		return {
			verdict: 'word',
			phoneticUk: '',
			phoneticUs: '',
			pos: this.cardLabel('cm'),
			meaning: segs.join('；'),
			abbrs: [],
			examples: [],
			local: true,
			compound: true,
		};
	}

	attachWordHover(node, st) {
		/* 卡片正文里出现"不承载实义的功能词"（介词 / 代词 / 冠词 / 助动词…）时也跳过，
		   名单由模型按泛化标准判断（见 prefetchFunctionWords） */
		const askStopWords = () => {
			if (this._stopAsking || this._stopKey) return;
			const cur = this.state;
			if (!cur || this.svc.offline()) return;
			this._stopAsking = true;
			void this.prefetchFunctionWords(cur).finally(() => { this._stopAsking = false; });
		};
		if (!node) return;
		let last = '';
		let tipWord = '';
		let pt = { x: 0, y: 0 };
		let timer = null;
		let hideTimer = null;
		/* 光标底下那个单词。必须真的落在字母上：空白、行尾、块的内边距一律返回 null，
		   否则 caretRangeFromPoint 会把位置夹到最近的文字上，点空白也会读上一个词。 */
		const wordAt = (x, y) => {
			try {
				let n = null;
				let off = 0;
				if (document.caretPositionFromPoint) {
					const p = document.caretPositionFromPoint(x, y);
					if (p) { n = p.offsetNode; off = p.offset; }
				} else if (document.caretRangeFromPoint) {
					const r = document.caretRangeFromPoint(x, y);
					if (r) { n = r.startContainer; off = r.startOffset; }
				}
				if (!n || n.nodeType !== 3 || !node.contains(n)) return null;
				const t = n.textContent || '';
				const isL = (c) => !!c && /[A-Za-z'\u2019-]/.test(c);
				const at = Math.min(off, t.length);
				let a = -1;
				let b = -1;
				if (isL(t[at - 1])) {           /* 卡在词尾：算前面那个词 */
					a = at;
					while (a > 0 && isL(t[a - 1])) a--;
					b = at;
				} else if (isL(t[at])) {        /* 卡在词首：算后面那个词 */
					a = at;
					b = at;
				} else return null;
				while (b < t.length && isL(t[b])) b++;
				const w = t.slice(a, b).replace(/^[-'\u2019]+|[-'\u2019]+$/g, '');
				if (w.length < 2 || w.length > 30) return null;
				const rg = document.createRange();
				rg.setStart(n, a);
				rg.setEnd(n, b);
				const box = rg.getBoundingClientRect();
				if (!box || !box.width) return null;
				if (x < box.left - 1 || x > box.right + 1 || y < box.top - 2 || y > box.bottom + 2) return null;
				/* 闪光要盖住整个词：把词的框按行拆开（一行一块）。
				   既不能用并集框（跨行时会把整段背景点亮），也不能只取一个字母 */
				let rects = null;
				try {
					const rr = Array.prototype.slice.call(rg.getClientRects())
						.filter((r) => r && (r.width || r.height));
					if (rr.length) rects = rr;
				} catch (e2) { rects = null; }
				return { word: w, box: box, rects: rects || [box] };
			} catch (e) { return null; }
		};
		/* 这些地方不做悬停查词 / 点词朗读：词头、音标、词性胶囊、语境翻译、
		   例句左边那条竖条（竖条有自己的整句翻译）。 */
		/* 例句里跟在标记词后面的那个词性（(n.) / (adj.)）也跳过：它只是个标注，
		   悬停查词/点击朗读对它没意义 */
		const SKIP = '.br-word-title, .br-word-phon, .br-pos-line, .br-pos-pill, .br-block-explain, .br-example-bar, .br-ex-pos, .br-block-struct';
		const skipped = (t) => !!(t && t.closest && t.closest(SKIP));
		/* 只收「查词概要」：例句那句翻译由竖条自己管，不能被查词逻辑收掉 */
		const hideWordTip = () => {
			const tip = this.tipEl;
			if (tip && tip.classList && tip.classList.contains('br-tip-example')) return;
			if (tip && tip.__brOwner) return;   /* 词性行灰字那种 tip 归它自己管 */
			this.hideTip();
		};
		node.addEventListener('mousemove', (e) => {
			pt = { x: e.clientX, y: e.clientY };
			/* 带主人的 tip：鼠标离开它的主人（比如从灰字移开）就立刻收掉 */
			if (this.tipEl && this.tipEl.__brOwner && !this.tipEl.__brOwner.contains(e.target)) {
				this.hideTip();
				last = '';
				tipWord = '';
			}
			let hit = skipped(e.target) ? null : wordAt(e.clientX, e.clientY);
			/* 卡片正文里出现的就是这个词条自己（单词 / 短语里的词、常见变形）时，
			   不再弹"悬停查词"概要 —— 你已经在看它的卡片了 */
			if (hit && this.isOwnTerm(hit.word, this.state || st)) hit = null;
			if (hit && isPosAbbrToken(hit.word)) hit = null;   /* 词性缩写不当词查 */
			if (hit) {
				askStopWords();
				if (this.isStopWord(hit.word)) hit = null;
			}
			if (!hit) {
				/* 不在词上：稍等一下再收，免得跨过词间空格时一闪一闪 */
				if (this.tipEl && !hideTimer) {
					hideTimer = setTimeout(() => {
						hideTimer = null;
						last = '';
						tipWord = '';
						hideWordTip();
					}, 60);
				}
				return;
			}
			if (hideTimer) { clearTimeout(hideTimer); hideTimer = null; }
			const w = hit.word;
			/* 还是这个词：让已经弹出来的概要跟着光标走，别停在老位置 */
			if (w === tipWord) {
				if (this.tipEl) this.placeTip(this.tipEl, pt.x, pt.y);
				return;
			}
			if (w === last) return;
			last = w;
			clearTimeout(timer);
			hideWordTip();
			tipWord = '';
			timer = setTimeout(async () => {
				if (this.isStopWord(w)) return;   /* 核心封闭类词一开卡就已判好；模型那份回来后再补充 */
				const key = 'H:' + w.toLowerCase();
				let info = this.cache ? this.cache.get(key) : null;
				if (!info) {
					try { info = await this.svc.fastWord(w); } catch (err) { info = (await this.localLookup(w)) || { miss: 1 }; }
					if (this.cache) this.cache.set(key, info);
				}
				/* 词典里查不到（连字符复合词最常见）：用组成部分拼一条，别让悬停看着像没反应。
				   顺手把缓存里旧的 miss 也换掉，下次直接命中 */
				if (info && info.miss) {
					const comp = await this.compoundTip(w);
					if (comp) {
						info = comp;
						if (this.cache) this.cache.set(key, comp);
					}
				}
				if (last !== w || !info || info.miss) return;
				/* 词 / 音标 / 词性 同一行（间距交给 CSS），释义另起一行。
				   位置用"最新"的鼠标坐标：查词这几百毫秒里手还在动，用旧坐标会显得离得远 */
				/* 词性：词典查词只看"这个词"，不看它在句子里是什么——把它的词性都列出来，
				   免得悬停时误以为它只有第一个义项的词性 */
				const posTxt = (Array.isArray(info.senses) && info.senses.length)
					? info.senses.map((x) => String((x && (x.abbr || x.pos)) || '').trim())
						.filter(Boolean)
						.filter((v, i, a) => a.indexOf(v) === i)
						.slice(0, 3)
						.join(' / ')
					: String(info.pos || '');
				this.showWordTip(pt.x, pt.y, w, info.phoneticUk || info.phoneticUs || '', posTxt, info.meaning || '');
				tipWord = w;
			}, 240);   /* 悬停查词：等 240ms 再弹，鼠标扫过去不会闪 */
		});
		node.addEventListener('mouseleave', () => {
			last = '';
			tipWord = '';
			clearTimeout(timer);
			clearTimeout(hideTimer);
			hideTimer = null;
			this.hideTip();
		});
		/* 兜底：只要鼠标离开"原文那段文字"，就把概要收掉。
		   节点被重绘替换时 mouseleave 不会触发，靠这个兜底（每次重挂只保留最新一个）。 */
		if (this.__hoverDocMove) document.removeEventListener('mousemove', this.__hoverDocMove, true);
		const docMove = (ev) => {
			if (!this.tipEl) return;
			const t = ev.target;
			if (t && node.contains(t)) return;   /* 还在原文里，交给下面的逻辑 */
			/* 带主人的 tip（工具栏按钮、词性行灰字…）：鼠标还在它主人身上就不收 */
			const own = this.tipEl.__brOwner;
			if (own && t && (own === t || (own.contains && own.contains(t)))) return;
			last = '';
			tipWord = '';
			clearTimeout(timer);
			this.hideTip();
		};
		document.addEventListener('mousemove', docMove, true);
		this.__hoverDocMove = docMove;

		/* 点一下原文里的单词就读它：先在词上闪一下给反馈（点在空白处不读）。
		   判断"是不是拖选"只看鼠标有没有移动过——不能用"当前有没有选区"，
		   因为划句之后编辑区里那句一直是选中的，那样会把所有点击都挡掉。 */
		let downPt = null;
		node.addEventListener('mousedown', (e) => { downPt = { x: e.clientX, y: e.clientY }; });
		node.addEventListener('click', (e) => {
			const dragged = downPt && (Math.abs(e.clientX - downPt.x) + Math.abs(e.clientY - downPt.y) > 4);
			downPt = null;
			if (dragged) return;
			if (skipped(e.target)) return;
			const hit = wordAt(e.clientX, e.clientY);
			if (!hit || isPosAbbrToken(hit.word)) return;
			this.flashWord(hit.rects);
			this.speak(hit.word, 'word', 'en', undefined, 'hover');
		});
	}

	/* 点击朗读的视觉反馈：在那个词上闪一下 */
	flashWord(box, lineBox) {
		/* box 可以是单个框，也可以是"按行拆开"的一组框（跨行的词一行一块）：
		   用并集框会把整段背景点亮，只取一个字母又太碎，所以按行来 */
		let boxes = [];
		if (Array.isArray(box)) boxes = box.filter((b) => b && (b.width || b.height));
		else if (box) boxes = [box];
		if (lineBox && lineBox.height && boxes.length === 1 && boxes[0].height > lineBox.height * 1.6) {
			boxes = [lineBox];
		}
		if (!boxes.length) return;
		try {
			const made = boxes.map((b2) => {
				const hi = el('div', 'br-word-hi');
				hi.style.left = (b2.left - 2) + 'px';
				hi.style.top = (b2.top - 1) + 'px';
				hi.style.width = (b2.width + 4) + 'px';
				hi.style.height = (b2.height + 2) + 'px';
				document.body.appendChild(hi);
				return hi;
			});
			window.setTimeout(() => {
				made.forEach((hi) => { if (hi.parentElement) hi.parentElement.removeChild(hi); });
			}, 760);
		} catch (e) { /* ignore */ }
	}

	/* 元素里"点中的那一行"的框：元素本身跨行时 getBoundingClientRect() 是并集，
	   拿它做闪光会把整块背景都点亮。按行拆开（Range 的 getClientRects 一行一个），
	   取鼠标所在的那一行；只有一行（没跨行）时返回 null，交给调用方用原框 */
	lineRectAt(nodeEl, x, y) {
		try {
			if (!nodeEl) return null;
			const rg = document.createRange();
			rg.selectNodeContents(nodeEl);
			const rects = Array.prototype.slice.call(rg.getClientRects())
				.filter((r) => r && (r.width || r.height));
			if (rects.length <= 1) return null;
			const byY = rects.find((r) => y >= r.top - 1 && y <= r.bottom + 1);
			if (byY) return byY;
			const byX = rects.find((r) => x >= r.left - 1 && x <= r.right + 1);
			return byX || rects[0];
		} catch (e) { return null; }
	}

	svgIcon(svg, cls) {
		const span = el('span', 'br-svg' + (cls ? ' ' + cls : ''));
		span.innerHTML = svg;
		return span;
	}

	iconBtnSvg(svg, title, handler, tag) {
		const b = el('button', 'br-icon-btn');
		b.innerHTML = svg;
		if (tag) {
			b.addClass('is-tagged');
			b.appendChild(el('span', 'br-icon-tag', tag));
		}
		b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); handler(); });
		this.attachTip(b, () => title);
		return b;
	}

	actionRow(items) {
		const row = el('div', 'br-actions');
		items.forEach((it) => row.appendChild(this.iconBtnSvg(it.icon, it.title, it.run)));
		return row;
	}

	aiLabel(text) {
		const wrap = el('div', 'br-label');
		wrap.appendChild(this.svgIcon(ICON_AI));
		wrap.appendChild(el('span', 'br-label-text', text));
		return wrap;
	}

	/* 小节标题 + 刷新按钮（不满意就立刻重算这一块） */
	blockHead(labelText, kind) {
		const st = this.state || {};
		const head = el('div', 'br-block-head');
		head.appendChild(this.aiLabel(labelText));
		const btn = el('button', 'br-refresh');
		btn.innerHTML = ICON_REFRESH;
		/* 注意别用 is-loading：Obsidian 核心会给这个类画一条自带的进度条（那条会动的蓝条） */
		/* 正在等模型时也让图标转起来（不只是手动刷新），否则这块看着像卡死 */
		const busy = (st.refreshing === kind)
			|| (kind === 'explain' ? !!st.explainLoading : (kind === 'structure' ? !!st.structLoading : false));
		if (busy) btn.classList.add('br-spinning');
		this.attachTip(btn, () => this.cardLabel('refresh') || '重新分析');
		btn.addEventListener('click', (e) => {
			e.preventDefault();
			e.stopPropagation();
			this.refreshBlock(kind);
		});
		head.appendChild(btn);
		return head;
	}

	/* 重新分析一块：清掉这一块的结果与缓存，按当前档位再请求一次 */
	refreshBlock(kind) {
		const st = this.state;
		if (!st) return;
		/* 单词 / 短语卡片也有「语境解析」这一块，所以只挡"句子拆解" */
		if (kind !== 'explain' && st.wordLike) return;
		const key = this.cacheKey(st);
		this.cache.delete(key);
		/* 译文/词条不受档位影响，先塞回缓存，免得被一起清掉 */
		this.putCache(key, { translation: st.translation, entry: st.entry || null });
		let pr = null;
		if (kind === 'explain') {
			st.explain = '';
			st.explainError = '';
			st.explainLoading = false;
			if (this.settings.contextAi && this.settings.showExplain) pr = this.requestExplain(st, key);
			st.explainRefreshing = !!pr;   /* 手动刷新：这时不要藏结构块 */
		} else {
			st.structure = '';
			st.structLoading = false;
			st.structNone = false;   /* 手动刷新时重新交给模型判断 */
			st.structError = '';
			if (this.settings.showStructure) pr = this.requestStructure(st, key);
		}
		st.refreshing = pr ? kind : '';
		this.render();
		if (pr) {
			Promise.resolve(pr).finally(() => {
				if (st.refreshing === kind) st.refreshing = '';
				if (kind === 'explain') st.explainRefreshing = false;
				if (this.state === st) this.render();
			});
		}
	}

	/* 让下拉宽度贴合当前选项文字（避免"自动"右侧空一大块） */
	fitSelect(sel) {
		try {
			if (!sel || !sel.options.length) return;
			const txt = sel.options[sel.selectedIndex] ? sel.options[sel.selectedIndex].text : '';
			const cs = getComputedStyle(sel);
			const cv = document.createElement('canvas').getContext('2d');
			cv.font = cs.fontSize + ' ' + cs.fontFamily;
			sel.style.width = Math.ceil(cv.measureText(txt).width + 3) + 'px';
		} catch (e) { /* ignore */ }
	}

	sourceOptions() {
		const list = ['自动', '英语', '中文简体', '中文繁体', '日语', '韩语'];
		const cur = this.settings.sourceLang;
		if (cur && list.indexOf(cur) < 0) list.unshift(cur);
		return list.map((v) => ({ value: v, label: v }));
	}

	langOptions() {
		const list = ['中文简体', '中文繁体', '英语', '日语', '韩语'];
		const cur = this.settings.targetLang;
		if (cur && list.indexOf(cur) < 0) list.unshift(cur);
		/* 选项一律用各语言自己的写法（值不变，仍是这五个规范名）：
		   这样不管当前是哪种语言，都能一眼找到"自己国家那条" */
		return list.map((v) => ({ value: v, label: LANG_NAMES[v] || v }));
	}

	toggleMenu() {
		if (this.menu) { this.hideMenu(); return; }
		this.showMenu();
	}

	hideMenu() {
		clearTimeout(this.menuTimer);
		this.menuTimer = null;
		if (this.menuMouseMove) {
			document.removeEventListener('mousemove', this.menuMouseMove);
			this.menuMouseMove = null;
		}
		if (this.menuLeaveWindow) {
			window.removeEventListener('blur', this.menuLeaveWindow);
			this.menuLeaveWindow = null;
		}
		if (this.menu && this.menu.parentElement) this.menu.parentElement.removeChild(this.menu);
		this.menu = null;
		if (this.popup) this.popup.classList.remove('menu-open');
	}

	showMenu() {
		if (!this.popup) return;
		this.hideMenu();

		const menu = this.schemeTag(el('div', 'br-menu'));

		const addItem = (label, handler, disabled) => {
			const b = el('button', 'br-menu-item', label);
			if (disabled) b.classList.add('is-disabled');
			b.addEventListener('click', (e) => {
				e.preventDefault();
				e.stopPropagation();
				if (disabled) return;
				handler();
			});
			menu.appendChild(b);
			return b;
		};

		const addSelectRow = (label, options, current, onPick) => {
			const row = el('div', 'br-menu-row');
			row.appendChild(el('span', 'br-menu-label', label));
			const sel = document.createElement('select');
			sel.className = 'br-menu-select';
			options.forEach((opt) => {
				const o = document.createElement('option');
				o.value = String(opt.value);
				o.textContent = opt.label;
				if (String(opt.value) === String(current)) o.selected = true;
				sel.appendChild(o);
			});
			sel.addEventListener('click', (e) => e.stopPropagation());
			sel.addEventListener('change', (e) => { e.stopPropagation(); onPick(sel.value); });
			row.appendChild(sel);
			menu.appendChild(row);
		};

		addSelectRow(this.cardLabel('speed'),
			[0.5, 0.75, 1, 1.2, 1.5, 2].map((v) => ({ value: v, label: v + 'x' })),
			Number(this.settings.readRate) || 1,
			async (v) => { this.settings.readRate = Number(v); await this.saveSettings(); });

		/* 卡片正文字号（跟设置里那个滑块同一组档位），改完立刻套用 */
		/* 字号：滑条（拖动即时生效，松手写设置） */
		{
			const row = el('div', 'br-menu-row br-menu-row-slider');
			row.appendChild(el('span', 'br-menu-label', this.cardLabel('menuFont')));
			const wrap = el('span', 'br-menu-slider');
			const input = document.createElement('input');
			input.type = 'range';
			input.className = 'slider';
			input.min = '0.85';
			input.max = '1.4';
			input.step = '0.01';   /* 一档 = 1% */
			const cur = Number(this.settings.cardFont) || 1;
			input.value = String(cur);
			const val = el('span', 'br-menu-slider-val', Math.round(cur * 100) + '%');
			input.addEventListener('click', (e) => e.stopPropagation());
			/* 圆点位置由 JS 算好写进 --knob-x：6.5px ~ 宽-6.5px（跟原生把手的内缩一致），
			   这样圆点中心和轨道中线一定重合 */
			const KNOB_W = 108;
			const placeKnob = () => {
				const v = Number(input.value) || 1;
				const lo = Number(input.min) || 0.85;
				const hi = Number(input.max) || 1.4;
				const pct = Math.max(0, Math.min(1, (v - lo) / (hi - lo)));
				input.style.setProperty('--knob-x', (6.5 + pct * (KNOB_W - 13)).toFixed(1) + 'px');
			};
			placeKnob();
			input.addEventListener('input', () => {
				const v = Number(input.value) || 1;
				val.textContent = Math.round(v * 100) + '%';
				this.settings.cardFont = v;
				placeKnob();
				this.applyFontScale();
				this.fitTags();          /* 字号一变，标签要重新贴回第一行 */
			});
			input.addEventListener('change', async () => {
				await this.saveSettings();
				if (this.popup) this.applyWidth(this.popup);
			});
			wrap.appendChild(input);
			wrap.appendChild(val);
			row.appendChild(wrap);
			menu.appendChild(row);
		}

		addSelectRow(this.cardLabel('thinkLevel'),
			[{ value: 'off', label: this.cardLabel('thinkLow') },
			 { value: 'low', label: this.cardLabel('thinkHigh') },
			 { value: 'high', label: this.cardLabel('thinkMax') }],
			this.settings.thinkLevel === 'max' ? 'high' : (this.settings.thinkLevel || 'off'),
			async (v) => {
				this.settings.thinkLevel = v;
				await this.saveSettings();
				/* 换档后，当前这张卡片的语境讲解 / 句子拆解要按新档位重算 */
				this.refreshBlock('explain');
				this.refreshBlock('structure');
			});

		addSelectRow(this.cardLabel('menuTgtLang'), this.langOptions(), this.settings.targetLang || '中文简体',
			async (v) => {
				this.settings.targetLang = v;
				await this.saveSettings();
				await this.syncTargetLang();
				if (this.state) await this.loadResult();
			});

		addItem(this.cardLabel('more'), () => this.openSettings());

		/* 鼠标离开菜单自动收起：直接监听全局坐标，最可靠 */
		const inRect = (elm, x, y, pad) => {
			if (!elm) return false;
			const r = elm.getBoundingClientRect();
			const p2 = pad || 0;
			return x >= r.left - p2 && x <= r.right + p2 && y >= r.top - p2 && y <= r.bottom + p2;
		};
		this.menuMouseMove = (ev) => {
			if (!this.menu) return;
			if (inRect(this.menu, ev.clientX, ev.clientY, 4) || inRect(this.btnMore, ev.clientX, ev.clientY, 6)) {
				clearTimeout(this.menuTimer);
				this.menuTimer = null;
				return;
			}
			if (this.menuTimer) return;
			this.menuTimer = setTimeout(() => { this.hideMenu(); }, 180);
		};
		document.addEventListener('mousemove', this.menuMouseMove);
		this.menuLeaveWindow = () => this.hideMenu();
		window.addEventListener('blur', this.menuLeaveWindow);

		this.popup.appendChild(menu);
		this.popup.classList.add('menu-open');
		this.menu = menu;
	}

	togglePin() {
		this.pinned = !this.pinned;
		if (this.btnPin) {
			this.btnPin.classList.toggle('is-on', this.pinned);
		}
		if (this.popup) this.popup.classList.toggle('br-pinned', this.pinned);
		this.updateHistory();
	}

	/* ============ 最近查询历史（钉住卡片时用 ◀ N/10 ▶ 切换）============ */

	histArrow(svg, delta) {
		const b = el('button', 'br-icon-btn');
		b.innerHTML = svg;
		b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); this.histGo(delta); });
		return b;
	}

	/* 记一条"刚查过的东西"：同一个文本只留最新的一条，最多 10 条 */
	pushHistory(st) {
		if (!st || !st.text) return;
		if (!this.history) this.history = [];
		const arr = this.history;
		for (let i = arr.length - 1; i >= 0; i--) {
			if (arr[i] && arr[i].text === st.text) arr.splice(i, 1);
		}
		arr.push(st);
		while (arr.length > 10) arr.shift();
		this.histPos = arr.length - 1;
	}

	/* 历史条只在"钉住 + 至少查过两条"时出现 */
	updateHistory() {
		const box = this.histEl;
		if (!box) return;
		const n = this.history ? this.history.length : 0;
		const show = !!this.pinned && n >= 2;
		box.classList.toggle('is-hidden', !show);
		if (this.barEl) {
			this.barEl.classList.toggle('is-pinned', !!this.pinned);   /* 左上角 logo → 叉 */
			this.barEl.classList.toggle('is-hist', show);              /* 叉右边出现历史条 */
		}
		if (!show) return;
		if (this.histLabel) this.histLabel.textContent = (this.histPos + 1) + '/' + n;
		if (this.histPrev) this.histPrev.disabled = this.histPos <= 0;
		if (this.histNext) this.histNext.disabled = this.histPos >= n - 1;
	}

	/* ◀ ▶：就地换回历史里的某一条（尺寸、位置都不动，跟"面板模式"一致）*/
	histGo(delta) {
		const arr = this.history;
		if (!arr || arr.length < 2) return;
		const cur = this.histPos < 0 ? arr.length - 1 : this.histPos;
		const nxt = Math.min(arr.length - 1, Math.max(0, cur + delta));
		if (nxt === this.histPos) return;
		this.histPos = nxt;
		this.state = arr[nxt];
		this.panelQuiet = false;
		this.cardHidden = false;
		if (this.popup) this.popup.classList.remove('is-hidden');
		this.updateToggles();
		this.render();
		this.updateHistory();
	}

	openSettings() {
		this.hideMenu();
		try {
			this.app.setting.open();
			this.app.setting.openTabById(this.manifest.id);
		} catch (e) {
			new Notice(t('nOpenSettingsManual'));
		}
	}

	/* 词性标签拆分（多段也支持）：
	   「名词，作主语或宾语 (n. subject or object); 动词，作谓语 (v. predicate)」
	   → 绿胶囊放中文（名词，作主语或宾语；动词，作谓语），英文括注放右边灰字 */
	splitPos(text) {
		const raw = String(text || '').trim();
		if (!raw) return { zh: '', en: '' };
		const zhParts = [];
		const enParts = [];
		/* 先按分号 / 斜杠拆段，但括号里的分隔符不算（n. subject/object; also adj. attributive） */
		const segs = [];
		let buf = '';
		let depth = 0;
		for (const ch of raw) {
			if (ch === '(' || ch === '（') depth++;
			else if (ch === ')' || ch === '）') depth = Math.max(0, depth - 1);
			const isSep = (ch === ';' || ch === '；' || (ch === '/' && depth === 0));
			if (isSep && depth === 0) { segs.push(buf); buf = ''; continue; }
			buf += ch;
		}
		segs.push(buf);
		segs.forEach((seg) => {
			let s2 = String(seg || '').trim();
			if (!s2) return;
			/* 括号里的英文（不论在段中间还是段末）都抽出来，胶囊里只留中文 */
			const ens = [];
			s2 = s2.replace(/[（(]([^()（）]*)[）)]/g, (m, g1) => {
				const v = String(g1 || '').trim();
				if (/[A-Za-z]/.test(v)) { ens.push(v); return ''; }
				return m;                                     /* 纯中文括注（（大写 Republican）之类）留着 */
			});
			const zh = s2.replace(/\s+/g, ' ').trim().replace(/[，,]$/, '');
			if (zh) zhParts.push(zh);
			ens.forEach((x) => enParts.push(x));
		});
		if (!zhParts.length) return { zh: raw, en: '' };
		return { zh: zhParts.join('；'), en: enParts.join('; ') };
	}

	render() {
		if (!this.bodyEl || !this.state) return;
		const st = this.state;
		/* 钉住的面板（showPopup 里设的 panelQuiet）：查新内容期间保持原样，
		   等结果好了再一次性换掉 —— 不闪"加载中"那一屏 */
		if (this.panelQuiet && st.loading) return;
		/* 结果到位 = 该换内容了：顺手把"转圈用"的小条收掉 */
		if (this.panelQuiet) { this.panelQuiet = false; this.hideMiniBar(); }
		this.updateToggles();
		/* 重新渲染会替换掉原文节点，旧节点的 mouseleave 不会再触发，
		   所以在这里先把悬停概要收掉，免得它留在屏幕上 */
		this.hideTip();
		this.bodyEl.empty();

		/* 原文块（中英对照开启时显示）。
		   划的是**源码模式**里带双链的那一句时，st.text 会原样带着 [[词|形式]]、**粗体** 这些标记
		   —— 卡片里只该显示文字，标记一律清掉（阅读 / 复制仍用 st.text 原文） */
		if (this.settings.showSource && !st.wordLike) {
			const srcBlock = el('div', 'br-block br-block-src');
			const srcShown = this.markupOff(st.text);
			const srcText = el('div', 'br-block-text br-src-text', srcShown);
			srcBlock.appendChild(srcText);
			srcBlock.appendChild(this.actionRow([
				{ icon: ICON_SPEAK, title: this.cardLabel('read'), run: () => this.speak(st.text, st.wordLike ? 'word' : 'text', 'en', undefined, 'card-top') },
				{ icon: ICON_COPY, title: this.cardLabel('copy'), run: () => this.copy(st.text) },
			]));
			this.bodyEl.appendChild(srcBlock);
			/* 悬停查词 / 点词朗读在 render 末尾统一挂（原文、例句都覆盖） */
		}

		/* 译文块 */
		const transBlock = el('div', 'br-block br-block-trans');

		if (st.loading) {
			transBlock.appendChild(el('div', 'br-loading', st.wordLike ? t('loadingLookup') : t('loadingTranslate')));
		} else if (st.offline && !st.entry && !st.translation) {
			transBlock.appendChild(el('div', 'br-hint', t('offlineHint')));
		} else if (st.error) {
			transBlock.appendChild(el('div', 'br-error', t('errPrefix') + st.error));
			if (this.settings.contextAi) {
				/* 没填 Key 是「新用户最常见的第一次报错」：给一条明确的出路，
				   别让人以为插件坏了 */
				const noKey = !String(this.settings.apiKey || '').trim();
				transBlock.appendChild(el('div', 'br-hint', noKey ? t('hintNoKey') : t('hintEnableFast')));
			}
		} else if (st.wordLike && st.entry) {
			const e = st.entry;
			/* 离线时用本地词典兜的底：说明一下例句为什么没有 */
			const localOffline = !!(e.local && st.offline);
			const isRealWord = !e.verdict || e.verdict === 'word';
			transBlock.classList.add('br-block-word');
			/* 考试标签跟在单词右边 */
			const zhTags = (this.settings.showTags && e.tag && e.verdict !== 'notword')
				? String(e.tag).split(/\s+/).map((x) => this.examTag(x)).filter(Boolean)
				: [];
			const titleEl = el('div', 'br-word-title');
			this.__tagFit = null;   /* 本轮要贴的考试标签（标题挂进 DOM 后按可用宽度筛） */
			/* 只把"单词/短语 + 考试标签"包进 hover 容器：贴着字才算，行尾空白不算 */
			const hoverWrap = el('span', 'br-word-hover');
			const wordSpan = el('span', 'br-word-text', st.text);
			hoverWrap.appendChild(wordSpan);
				/* 悬停在词头（单词/短语，含后面的考试标签）上就弹候选列表。
				   候选跟记笔记用的是同一套（TranslateService.wordForms），结果进缓存，第二次悬停秒出。
				   碎片（verdict = notword）也要能点：拼错一个字母时，"最可能想查的词"就是从这里选的。 */
				{
				const openForms = async () => {
					/* 浮层被别的方式移除时清掉悬空引用，否则以后再也不会弹 */
					if (this.formPick && !this.formPick.isConnected) this.formPick = null;
					if (this.state !== st || this.formPick || this.formOpening) return;
					/* 列表跟"词头第一个字母"对齐：用词头文字的范围 */
					let rect = wordSpan.getBoundingClientRect();
					try {
						const rg = document.createRange();
						rg.selectNodeContents(wordSpan);
						const b = rg.getBoundingClientRect();
						if (b && b.width) rect = b;
					} catch (e) { /* 量不到就用整块 */ }
					const fkey = 'F:' + String(st.text).trim().toLowerCase();
					let items = (this.cache && this.cache.get(fkey)) || null;
					let list = [];
					/* 缓存里没有、要问模型时：右上角挂一条「查询中…」，直到列表出来（本地词形兜底也算） */
					const doneBusy = items ? null : this.busyNotice();
					try {
						if (!items) {
							this.formOpening = true;
							try { items = await this.svc.wordForms(st.text, st.ctx); } catch (err) { items = null; }
							this.formOpening = false;
							if (this.state !== st) return;
						}
						list = (items || []).filter((x) => x && x.form
							&& String(x.form).toLowerCase() !== String(st.text).trim().toLowerCase());
						if (!list.length) list = await this.localFormsFor(st.text);   /* 模型没给：本地词形表兜底 */
						if (this.state !== st) return;
						list = this.svc.dedupeForms(list);   /* 老缓存里可能存着重复项：显示前再去一次重 */
					} finally { if (doneBusy) doneBusy(); }
					if (this.cache) { this.cache.set(fkey, items || []); this.saveCacheSoon(); }
					if (!list.length) { new Notice(this.cardLabel('noform')); return; }   /* 没有别的形式：给个提示 */
					const picked = await this.askFormNear(list, rect, {
						hover: true,          /* 鼠标离开词头/列表 → 自动收起 */
						node: wordSpan,
						alignLeft: true,
					});
					if (!picked || this.state !== st) return;
					if (picked.toLowerCase() === String(st.text).trim().toLowerCase()) return;
					/* 换成那个形式，按它重新查一遍 */
					st.text = picked;
					/* 从候选列表里点选的，一律按"词 / 短语"处理：列表里本来就只有词和短语，而本地那条
					   "超过 4 词就算句子"会把长习语（have your foot on the gas pedal）判成句子，
					   点了候选却弹出句子卡（2026-10-08 修）。真是句子的话，词条那条路的 verdict 会把它翻回句子。 */
					st.wordLike = true;
					st.entry = null;
					st.translation = '';
					st.explain = '';
					st.explainError = '';
					st.structure = '';
					st.structNone = false;
					st.structError = '';
					void this.loadResult();
				};
				/* 悬停在词头（单词/短语，含后面的考试标签）上就弹列表；
				   稍微等一下，鼠标扫过去不算 */
				/* 点击词头 → 先闪一下做反馈，再列出候选形式；鼠标离开词头/列表就自动收起 */
				wordSpan.addEventListener('click', (ev) => {
					ev.preventDefault();
					ev.stopPropagation();
					/* 词头（长短语）折行时别整块闪：只闪鼠标点中的那一行 */
					this.flashWord(wordSpan.getBoundingClientRect(),
						this.lineRectAt(wordSpan, ev.clientX, ev.clientY));
					void openForms();
				});
			}
			let tagRow = null;
			if (zhTags.length) {
				tagRow = el('span', 'br-tag-row');
				hoverWrap.appendChild(tagRow);
			}
			this.__tagFit = {
				title: titleEl,
				word: hoverWrap.querySelector('.br-word-text'),
				row: tagRow,
				tags: zhTags.slice(),
			};
			titleEl.appendChild(hoverWrap);
			/* 短语/词组：朗读和复制单独占一行，位置、上下间距都跟单词卡片的音标行一样
			   （左对齐，上面 7px 来自词头的下边距，下面 7px 给它自己的下边距） */
			const phraseLike = isPhraseOrMulti(e, st.text);
			let phraseActs = null;
			if (phraseLike) {
				phraseActs = el('div', 'br-phrase-acts');
				phraseActs.appendChild(this.iconBtnSvg(ICON_SPEAK, this.cardLabel('read'), () => this.speak(st.text, 'word', 'en', undefined, 'card-item')));
				/* 复制的是划中的那个词 / 短语本身（不是它的释义） */
				phraseActs.appendChild(this.iconBtnSvg(ICON_COPY, this.cardLabel('copy'), () => this.copy(st.text)));
			}
			transBlock.appendChild(titleEl);

			const isPhrase = e.verdict === 'phrase';
			const phon = el('div', 'br-word-phon');
			const multiWord = /\s/.test(String(st.text).trim());
			if (isPhrase || multiWord) {
				/* 短语：朗读按钮已经挪到词头右边，这里不出声标行 */
			} else if (isRealWord) {
				/* 每个音标后面跟它自己的朗读按钮 */
				const phonPair = (label, ipa, accent) => {
					/* 「美 /…/ 🔊」是一个整体：换行时整组一起换，别把「英」单独留在行尾 */
					const pair = el('span', 'br-phon-pair');
					pair.appendChild(el('span', 'br-phon-label', label));
					if (ipa) pair.appendChild(el('span', 'br-phonetic', ipa));
					pair.appendChild(this.iconBtnSvg(
						ICON_SPEAK,
						'',   /* 音标行的发音按钮不要悬停提示 */
						() => this.speak(st.text, 'word', 'en', accent, 'card-phon')
					));
					phon.appendChild(pair);
				};
				if (e.phoneticUk && e.phoneticUs) {
					phonPair('美', e.phoneticUs, 'us');
					phonPair('英', e.phoneticUk, 'uk');
				} else if (e.phoneticUk || e.phoneticUs) {
					/* 只有一条音标（比如本地词典）：不摆英/美两个空槽 */
					phon.appendChild(el('span', 'br-phonetic', e.phoneticUk || e.phoneticUs));
					phon.appendChild(this.iconBtnSvg(ICON_SPEAK, '', () => this.speak(st.text, 'word', 'en', undefined, 'card-item')));
				} else {
					/* 字典里查不到音标：别摆两个空槽，只留一个朗读按钮 */
					phon.appendChild(this.iconBtnSvg(ICON_SPEAK, '', () => this.speak(st.text, 'word', 'en', undefined, 'card-item')));
				}
			} else if (e.phoneticUk) {
				/* 不是独立单词：照样给出读音，但不标英/美 */
				phon.appendChild(el('span', 'br-phonetic', e.phoneticUk));
				phon.appendChild(this.iconBtnSvg(ICON_SPEAK, '', () => this.speak(st.text, 'word', 'en', undefined, 'card-item')));
			}
			/* 记笔记已移到顶部工具栏 */
			if (phon.children.length) transBlock.appendChild(phon);
			else if (phraseActs) transBlock.appendChild(phraseActs);   /* 短语：这一行的位置跟音标行一样 */

			const def = el('div', 'br-word-def');
			/* 上面没有音标行（短语 / 词组卡片）：词性胶囊就是词头下面第一行，
			   补上音标行自带的那段留白，肉眼间距才和单词卡片里的「词头 → 音标行」一致 */
			if (!phon.children.length && !phraseActs) def.addClass('br-no-phon');
			/* 词典按词性分段（senses）时，词性已经在每一段里了，就别再单独渲染词性行（否则两个「名词」） */
			const senses = (Array.isArray(e.senses) && e.senses.length) ? e.senses : null;
			/* 不是独立单词（碎片）：这不是释义，弱化显示、也不给复制按钮 */
			const isNotWord = e.verdict === 'notword';
			if (isNotWord && !senses) {
				/* 划到的不是一个能查的东西（断行截出来的碎片 / 两个不相干的词）：
				   词性说不了，胶囊里直接讲清"这不算词"，右边灰字给英文那一半 */
				const posLine = el('div', 'br-pos-line');
				posLine.appendChild(this.posPill(this.cardLabel('fragPill')));
				const fragEn = el('span', 'br-pos-en', this.cardLabel('fragEn'));
				this.attachTip(fragEn, () => this.cardLabel('fragEn'),
					() => fragEn.scrollWidth > fragEn.clientWidth + 1);
				posLine.appendChild(fragEn);
				def.appendChild(posLine);
			} else if ((e.pos || e.role) && !senses) {
				/* 卡片上词性和成分都要，且都带英文；笔记里成分归到出处。
				   短语也显示（如「状语 (adverbial)」），放在短语下面第一行 */
				const sp = this.splitPos(e.pos);
				const posLine = el('div', 'br-pos-line');
				/* 短的英文缩写（n. / adj.）放进胶囊里，长的英文表述（adj. attributive）留在右边灰字 */
				const shortEn = !!sp.en && sp.en.length <= 4;
				const abbrK = String(sp.en || '').toLowerCase().replace(/\.$/, '').trim();
				const dropZh = (abbrK === 'vt' || abbrK === 'vi');   /* 及物/不及物：只留缩写，不要中文 */
				/* 语境关时胶囊只放英文缩写：长英文也取前面的缩写（adj. attributive → adj.） */
				const abbrs = String(sp.en || '').split(/[;；/]/)
					.map((x) => (x.trim().match(/^([a-zA-Z]{1,6}\.)/) || [])[1])
					.filter(Boolean);
				const offPill = abbrs.length ? abbrs.join(' / ') : (shortEn ? sp.en : '');
				/* 右边灰字：一行放不下就截成省略号（跟考试标签一个逻辑），完整内容悬停看 */
				const grey = (text) => {
					const spanEl = el('span', 'br-pos-en', text);
					/* 只有真的被省略号截断了才给悬停提示：没截断就不弹 */
					this.attachTip(spanEl, () => text, () => spanEl.scrollWidth > spanEl.clientWidth + 1);
					return spanEl;
				};
				/* 词性胶囊：只占一行，被截断时悬停看完整内容（比如同时列出四五个词性） */
				const pill = (text, inner) => this.posPill(text, inner);
				if (!e.ai && offPill) {
					/* 词典来源（有道 / 本地词表）：胶囊只放英文缩写 */
					const lab = phraseLike ? this.phrasePos(offPill) : offPill;
					posLine.appendChild(pill(lab));
				} else if (dropZh) {
					/* 语境开时遇到及物/不及物也只用缩写 */
					const lab = phraseLike ? this.phrasePos(sp.en) : sp.en;
					posLine.appendChild(pill(lab));
				} else if (sp.zh) {
					posLine.appendChild(pill(shortEn && sp.en ? zhOut(sp.zh) + ' ' : zhOut(sp.zh),
						(shortEn && sp.en) ? el('span', 'br-pos-abbr', sp.en) : null));
					/* 右边灰字跟绿胶囊一一对应：判断得出时就是那一个分析的英文写法（v. predicate）；
					   判断不出（pos 里只有中文词性、没有英文）才只列词性缩写 */
					const abbrTxt = sp.en ? sp.en
						: (abbrs.length ? abbrs.join(' / ')
							: String(e.posAll || '').split(/[/／,，;；|]/).map((x) => String(x).trim()).filter(Boolean).join(' / '));
					if (abbrTxt) posLine.appendChild(grey(abbrTxt));
				} else if (shortEn) {
					posLine.appendChild(pill(sp.en));
				}

				def.appendChild(posLine);
			}
			if (senses) {
				/* 词典按词性分段（a. / n. 各一行）：和中文的朗读/复制一起，动作图标贴最右 */
				const wrap = el('div', 'br-meaning br-senses');
				const listEl = el('div', 'br-senses-list');
				senses.forEach((sn) => {
					const row = el('div', 'br-sense');
					/* 语境关（词典分段）：胶囊只放英文缩写；短语则说「动词短语」这类，别像单词 */
					const abbr = String(sn.abbr || '').trim();
					const label = (phraseLike ? this.phrasePos(abbr) : abbr) || zhOut(sn.pos || '');
					if (label) row.appendChild(this.posPill(label));
					row.appendChild(el('span', 'br-sense-text', zhOut(sn.meaning || '')));
					listEl.appendChild(row);
				});
				wrap.appendChild(listEl);
				def.appendChild(wrap);
			} else {
				const meaningEl = el('div', 'br-meaning' + (isNotWord ? ' br-notword' : ''));
				const meaningText = el('span', 'br-meaning-text');
				meaningText.innerHTML = mdInline(zhOut(e.meaning || ''));
				meaningEl.appendChild(meaningText);
				def.appendChild(meaningEl);
			}
			if (localOffline) def.appendChild(el('div', 'br-hint', this.cardLabel('localHint')));
			transBlock.appendChild(def);

			/* 卡片正文不套固定模板：模型按这个词挑了哪几节（card 字段）就渲染哪几节，
			   没挑（旧词条/离线词典）才退回"用法 + 例句"的老样子 */
			/* 关语境（有道词条）：例句紧跟释义排在最前，其后才是搭配 / 近义词 / 反义词，
			   最后接有道那几栏补充。语境开时顺序交给模型挑（e.card）。 */
			const baseKeys = (Array.isArray(e.card) && e.card.length) ? e.card.slice()
				: ['usage', 'examples', 'collocations', 'syno', 'antonym'];
			const hasExtra = (k) => (k === 'mnemonic' && !!e.mnemonic)
				|| (k === 'derived' && !!(e.derived && e.derived.length))
				|| (k === 'discriminate' && !!(e.discriminate && e.discriminate.length))
				|| (k === 'exam' && !!e.exam);
			const extraKeys = e.ai ? []
				: ['mnemonic', 'derived', 'discriminate', 'exam']
					.filter((k) => hasExtra(k) && baseKeys.indexOf(k) < 0);
			const cardKeys = baseKeys.concat(extraKeys);
			const cardLine = (md) => transBlock.appendChild(elMd('div', 'br-usage', md));
			/* 小栏目名（搭配 / 近义词 / 词根 …）：用专门样式，不走 **粗体** */
			const labelLine = (label, rest) => {
				/* 标签和内容并排：内容从标签后面开始排，换行也在自己这一列里 */
				const d = el('div', 'br-usage br-label-line');
				d.appendChild(el('span', 'br-sec-label', label));
				const body = el('span', 'br-label-body', zhOut(rest == null ? '' : rest));
				d.appendChild(body);
				transBlock.appendChild(d);
			};
			cardKeys.forEach((k) => {
				if (k === 'usage' && e.usage && this.settings.showUsage) {
					cardLine(zhOut(e.usage));
				} else if (k === 'collocations' && e.collocations && e.collocations.length) {
					labelLine(this.cardLabel('co'), e.collocations.join('；'));
				} else if (k === 'syno' && e.syno && e.syno.length) {
					/* 只保留按词性分组的近义词：整组没有词性的（所有义项混在一起）看着牵强，宁可不显示 */
					const groups = e.syno.filter((x) => String(x.pos || '').trim() || x.vetted);
					if (groups.length) {
						labelLine(this.cardLabel('sy'), groups.map((x) => {
							const pos = String(x.pos || '').trim();
							const words = x.words.slice(0, 3).join(' / ');
							const tr = x.tran ? '（' + slimMeaning(x.tran, 3, 24) + '）' : '';
							return pos + ' ' + words + tr;
						}).join('；'));
					}
				} else if (k === 'antonym' && e.antonym && e.antonym.length) {
					/* 反义词（有道）：每个词自带一条中文释义，跟在词后面 */
					labelLine(this.cardLabel('an'), e.antonym.map((x) => {
						const pos = String(x.pos || '').trim();
						const trans = Array.isArray(x.trans) ? x.trans : [];
						const words = (x.words || []).slice(0, 3).map((w, i) => w
							+ (trans[i] ? '（' + slimMeaning(trans[i], 2, 16) + '）' : '')).join(' / ');
						return (pos ? pos + ' ' : '') + words;
					}).join('；'));
				} else if (k === 'mnemonic' && e.mnemonic) {
					labelLine(this.cardLabel('mn'), e.mnemonic);
				} else if (k === 'derived' && e.derived && e.derived.length) {
					/* 同根词（有道 rel_word）：跟反义词一样，每个词自带一条中文 */
					const noParen = (t2) => {   /* "释放（ease的现在分词）" → "释放"，免得括号套括号 */
						const s2 = String(t2 == null ? '' : t2).replace(/[（(][^）)]*[）)]/g, '').trim();
						return s2 || String(t2 == null ? '' : t2).trim();
					};
					labelLine(this.cardLabel('dv'), e.derived.slice(0, 3).map((x) => {
						const pos = String(x.pos || '').trim();
						const trans = Array.isArray(x.trans) ? x.trans : [];
						const words = (x.words || []).slice(0, 2).map((w, i) => w
							+ (trans[i] ? '（' + slimMeaning(noParen(trans[i]), 2, 14) + '）' : '')).join(' / ');
						return (pos ? pos + ' ' : '') + words;
					}).join('；'));
				} else if (k === 'discriminate' && e.discriminate && e.discriminate.length) {
					/* 词语辨析（有道 discriminate）：一组近义词各配一句中文辨析（只取第一句） */
					const g = e.discriminate[0];
					labelLine(this.cardLabel('dc'), (g.tran ? g.tran + '：' : '') + g.items.slice(0, 3).map((x) => x.word
						+ (x.usage ? '（' + firstClause(x.usage, 22) + '）' : '')).join(' / '));
				} else if (k === 'exam' && e.exam) {
					/* 考试信息（有道 level / examInfo）：近几年的真题出现次数与题型分布 */
					labelLine(this.cardLabel('ex'), this.examInfoText(e));
				} else if (k === 'root' && e.root && e.rootMeaning) {
					labelLine(this.cardLabel('rt'), e.root + ' = ' + e.rootMeaning);
				} else if (k === 'confusables' && e.confusables && e.confusables.length) {
					labelLine(this.cardLabel('cf'), e.confusables.slice(0, 2).join('；'));
				} else if (k === 'notes' && e.notes && e.notes.length) {
					labelLine(this.cardLabel('nt'), e.notes.join('；'));
				} else if (k === 'examples' && this.settings.showExamples && !isNotWord
					&& (this.settings.showUsage || !this.settings.contextAi)   /* 「详细解释」只管语境开时的卡片 */
					&& Array.isArray(e.examples) && e.examples.length) {
					/* 例句按句意标的词性，如果不是本词条自己的词性（比如派生形式的用法），
					   就不显示这一条 —— 例句少几条没关系，宁缺勿错 */
					const famSet = this.entryPosFams(e);
					const exs0 = e.examples.slice(0, 3);
					const kept = exs0.filter((ex) => {
						const k = posKeyOf((ex && ex.posLabel) || '')[0];
						const fam = (k === 'vt' || k === 'vi') ? 'v' : k;
						return !k || !famSet.length || famSet.indexOf(fam) >= 0;
					});
					/* 再按"例句里有没有这个词组"筛一遍（对不上就一条都不显示，宁缺勿错） */
					const exsShow = (kept.length ? kept : exs0).filter((ex) => this.exFitsPhrase(ex, st.text));
					const list = el('div', 'br-examples');
					exsShow.forEach((ex) => {
						const en = exEn(ex);
						if (!en) return;
						const zh = exZh(ex);
						const li = el('div', 'br-example');
						/* 左边那条竖条：悬停看整句中文（词典自带就直接用），点击朗读整句 */
						const bar = el('span', 'br-example-bar');
						bar.addEventListener('click', (e) => { e.stopPropagation(); this.speak(en, 'text', 'en', undefined, 'card-ex'); });
						this.attachExampleTip(bar, en, zh);
						li.appendChild(bar);
						/* 句子本体：本词绿色加粗；悬停单词查词、点击单词朗读（attachWordHover 提供） */
						const textEl = el('span', 'br-example-text');
						let exHtml = highlightTerms(en, [st.text]
							.concat((Array.isArray(e.forms) ? e.forms : []).map((f) => (f && f.form) || '')), ex.hi || '');
						/* 查单个词时：在被标出的那个词后面用括号补上它的词性（英文缩写） */
						const exPos = this.examplePosLabel(e, ex, st);
						if (exPos) {
							exHtml = exHtml.replace(/(<em class="br-ex-hi">[\s\S]*?<\/em>)/,
								'$1<span class="br-ex-pos">(' + exPos + ')</span>');
						}
						textEl.innerHTML = exHtml;
						li.appendChild(textEl);
						list.appendChild(li);
					});
					/* 悬停查词 / 点词朗读在 render 末尾统一挂一次（见 render 结尾） */
					if (exsShow.length) transBlock.appendChild(list);
				}
			});
		} else {
			if (!this.settings.contextAi) {
				const head = el('div', 'br-chip-row');
				head.appendChild(el('span', 'br-chip', this.cardLabel('fastChip')));
				transBlock.appendChild(head);
			}
			transBlock.appendChild(el('div', 'br-block-text br-trans-text', zhOut(st.translation || '')));
			transBlock.appendChild(this.actionRow([
				{ icon: ICON_SPEAK, title: this.cardLabel('read'), run: () => this.speak(st.translation, 'text', 'zh', undefined, 'card-trans') },
				{ icon: ICON_COPY, title: this.cardLabel('copy'), run: () => this.copy(st.translation) },
			]));
		}

		this.bodyEl.appendChild(transBlock);

		/* 考试标签只占第一行：render 时先筛一次，宽度定下来之后还会再跑（见 setCardWidth） */
		this.fitTags();

		/* 语境翻译解析（AI 讲解这句话） */
		/* 还在"查询中…"时先不显示这一块（标题也别露出来），等结果回来再出现 */
		if (this.settings.contextAi && this.settings.showExplain && !st.loading) {
			const exBlock = el('div', 'br-block br-block-explain');
			exBlock.appendChild(this.blockHead(this.cardLabel('explainBlock'), 'explain'));
			if (st.explain) {
				exBlock.appendChild(elMd('div', 'br-block-text br-explain-text', zhOut(st.explain)));
			} else if (st.explainLoading) {
				exBlock.appendChild(this.waitLoading(st.explainStartedAt));
			} else if (st.offline) {
				exBlock.appendChild(el('div', 'br-hint', t('offlineHint')));
			} else if (st.explainError) {
				exBlock.appendChild(el('div', 'br-hint', t('explainFailed') + st.explainError + ')'));
			}
			this.bodyEl.appendChild(exBlock);
		}

		/* 句子拆解（长难句）—— 位置在语境翻译下方，出现时机也排在它后面：
		   语境翻译还在等的时候不先亮结构块，免得读者先看到结构 */
		const explainPending = !!(this.settings.contextAi && this.settings.showExplain
			&& !st.explain && !st.explainError && !st.explainRefreshing && !st.offline);
		/* 同样：还在"查询中…"时先不显示 */
		if (this.settings.showStructure && !st.wordLike && !st.loading
			&& (st.structure || st.structLoading || st.structError)
			&& !st.structNone && !explainPending) {
			const sBlock = el('div', 'br-block br-block-struct');
			sBlock.appendChild(this.blockHead(this.cardLabel('structBlock'), 'structure'));
			if (st.structure) {
				sBlock.appendChild(this.structLine(st.structure));
			} else if (st.structError) {
				sBlock.appendChild(el('div', 'br-hint', t('explainFailed') + st.structError + ')'));
			} else {
				sBlock.appendChild(this.waitLoading(st.structStartedAt));
			}
			this.bodyEl.appendChild(sBlock);
		}

		/* 整张卡挂一次「悬停查词 / 点词朗读」：原文、例句、讲解里的英文词都覆盖。
		   bodyEl 每张卡是同一个元素，所以整卡只挂一次（重挂会让点击朗读叠加多次） */
		if (!this.__hoverWired) {
			this.__hoverWired = true;
			this.attachWordHover(this.bodyEl, st);
		}

		/* 小条点了「翻译」后卡片是藏着的：非 AI 的部分（词条 / 译文）好了才亮出来 */
		if (this.cardHidden && !st.loading) this.revealCard();
		/* 内容一出来就问一次"哪些词不值得悬停查词"（介词 / 代词 / 助动词…）：
		   放在这里，用户真正悬停之前名单就已经好了，不会出现"第一次悬停还是弹了" */
		if (!st.loading && !st.stopAsked && this.svc && !this.svc.offline()) void this.prefetchFunctionWords(st);
		/* 历史条等"查完了"才记这一笔：转圈期间计数不动，2/2、3/3 都是查完之后才出现 */
		if (!st.loading && !st.histDone) { st.histDone = true; this.pushHistory(st); }
		this.updateHistory();
	}

	/* 把藏着的卡片亮出来，并把小条收掉（小条上那个转圈的图标也随之结束） */
	revealCard() {
		if (!this.cardHidden) return;
		this.cardHidden = false;
		const root = this.popup;
		if (root) root.classList.remove('is-hidden');
		this.hideMiniBar();
	}

	/* 等模型时的那行提示：「解析中…（已 N 秒）」——看得出还在跑，不像卡死 */
	waitLoading(since) {
		const d = el('div', 'br-loading');
		d.setAttribute('data-wait', String(since || Date.now()));
		d.textContent = t('explainLoading') + '（0s）';
		this.startWaitTicker();
		return d;
	}
	startWaitTicker() {
		if (this._waitTimer) return;
		this._waitTimer = window.setInterval(() => {
			let nodes = [];
			try { nodes = Array.prototype.slice.call(document.querySelectorAll('.br-popup .br-loading[data-wait]')); } catch (e) { nodes = []; }
			if (!nodes.length) {
				window.clearInterval(this._waitTimer);
				this._waitTimer = null;
				return;
			}
			const now = Date.now();
			nodes.forEach((nd) => {
				const t0 = Number(nd.getAttribute('data-wait')) || now;
				const sec = Math.max(0, Math.round((now - t0) / 1000));
				nd.textContent = t('explainLoading') + '（' + sec + 's）';
			});
		}, 1000);
	}

	makeDraggable(root, handle) {
		let dragging = false;
		let dx = 0;
		let dy = 0;
		handle.addEventListener('mousedown', (e) => {
			const tag = (e.target && e.target.tagName) || '';
			if (tag === 'BUTTON' || tag === 'SELECT' || tag === 'OPTION' || tag === 'INPUT' || tag === 'TEXTAREA') return;
			dragging = true;
			const r = root.getBoundingClientRect();
			dx = e.clientX - r.left;
			dy = e.clientY - r.top;
			e.preventDefault();
		});
		this.detachDrag();
		this.dragMove = (e) => {
			if (!dragging) return;
			root.style.left = Math.max(4, Math.min(window.innerWidth - 60, e.clientX - dx)) + 'px';
			root.style.top = Math.max(4, Math.min(window.innerHeight - 40, e.clientY - dy)) + 'px';
		};
		this.dragUp = () => { dragging = false; };
		document.addEventListener('mousemove', this.dragMove);
		document.addEventListener('mouseup', this.dragUp);
	}

	detachDrag() {
		if (this.dragMove) { document.removeEventListener('mousemove', this.dragMove); this.dragMove = null; }
		if (this.dragUp) { document.removeEventListener('mouseup', this.dragUp); this.dragUp = null; }
	}

	async copy(text) {
		try {
			await navigator.clipboard.writeText(text || '');
			new Notice(t('nCopied'));
		} catch (e) { new Notice(t('nCopyFailed')); }
	}

	async speak(text, kind, lang, accent, src) {
		if (!text) { new Notice(t('nNothingToRead')); return; }
		/* 同一个按钮再点一次 = 暂停；暂停中再点 = 从头再播（不续播，也不弹提示）。
		   判据里必须带上「哪个按钮 + 口音」：同一个词的「美/英」两个按钮读的是同一段文字，
		   只按文字判会把换按钮当成"再点一次"→ 错误地暂停 */
		const key = String(src || '') + '|' + String(accent || '') + '|' + kind + '|' + lang + '|' + text;
		if (this._speakKey === key) {
			try {
				const tr = this.tts;
				if (tr.audio && !tr.audio.ended) {
					if (tr.audio.paused) {
						try { tr.audio.currentTime = 0; } catch (e) { /* ignore */ }
						await tr.audio.play();
						return;
					}
					tr.audio.pause();
					return;
				}
				const syn = window.speechSynthesis;
				if (syn && (syn.speaking || syn.pending)) {
					if (!syn.paused) { syn.pause(); return; }   /* 正在念：先暂停 */
					syn.cancel();                                /* 已暂停：取消，往下按新的一次朗读（从头） */
				}
			} catch (e) { /* 任何异常：当成新的一次朗读 */ }
		}
		this._speakKey = key;
		/* 朗读用的文本：把词典占位符换成念得出来的词，否则 TTS 会一个字母一个字母念（s-t-h / s-b）。
		   只影响朗读，卡片/笔记里的显示和笔记名都不动 */
		const spoken = String(text)
			/* sb/sth 是"某人或某物"两个占位符：两个都要念出来（只念 somebody 会把 sth 丢了） */
			.replace(/\bsb\s*\/\s*sth\b/gi, 'somebody or something')
			.replace(/\bsth\s*\/\s*sb\b/gi, 'something or somebody')
			.replace(/\bsth\b/gi, 'something')
			.replace(/\bsb\b/gi, 'somebody');
		try {
			await this.tts.speak(spoken, kind, lang, accent);
		} catch (e) {
			new Notice(tf('nReadFailed', e && e.message ? e.message : e), 4000);
		}
	}

	async insertToNote() {
		if (!this.state || !this.state.translation) { new Notice(t('nNoTranslation')); return; }
		const en = this.state.text;
		const zh = this.state.translation;
		const block = '> [!quote] 精读对照\n> **原文**：' + en + '\n>\n> **译文**：' + zh + '\n';
		const view = this.app.workspace.getActiveViewOfType(MarkdownView);
		if (view && view.editor) {
			const sel = view.editor.getSelection();
			if (sel && sel.trim() === en) {
				view.editor.replaceSelection('**' + en + '**\n\n> ' + zh + '\n');
				new Notice(t('nInsertedBelow'));
				return;
			}
			view.editor.replaceRange('\n\n' + block, view.editor.getCursor('to'));
			new Notice(t('nInsertedCursor'));
			return;
		}
		const file = (view && view.file) ? view.file : this.app.workspace.getActiveFile();
		if (!file) { new Notice(t('nNoActiveNote')); return; }
		await this.app.vault.process(file, (data) => data.replace(/\s*$/, '') + '\n\n' + block);
		new Notice(t('nAppended'));
	}
}

/* ============================ 设置面板 ============================ */

/* ============================ 出题风格选择弹窗 ============================ */

class QuizStyleModal extends Modal {
	constructor(app, plugin, onPick) {
		super(app);
		this.plugin = plugin;
		this.onPick = onPick;
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.createEl('h3', { text: t('quizPickTitle') });

		/* 考察方式 */
		this.diff = this.plugin.settings.quizDiff || 'medium';
		const diffRow = contentEl.createDiv('br-quiz-diff');
		diffRow.createEl('span', { text: t('quizDiffLabel'), cls: 'br-quiz-diff-label' });
		const diffWrap = diffRow.createDiv('br-quiz-diff-wrap');
		const briefEl = contentEl.createEl('div', { cls: 'br-quiz-diff-brief' });
		const showBrief = (id) => {
			const d = QUIZ_DIFFS.find((x) => x.id === id) || QUIZ_DIFFS[1];
			briefEl.setText(t(d.brief));
		};
		QUIZ_DIFFS.forEach((d) => {
			const btn = diffWrap.createEl('button', { text: t(d.key), cls: 'br-quiz-diff-btn' });
			if (d.id === this.diff) btn.addClass('is-on');
			btn.addEventListener('click', () => {
				this.diff = d.id;
				Array.from(diffWrap.children).forEach((c) => c.removeClass('is-on'));
				btn.addClass('is-on');
				showBrief(d.id);
			});
		});
		showBrief(this.diff);
		contentEl.createEl('div', { cls: 'br-quiz-hint', text: t('quizDiffHint') });

		/* 推理程度：和上面的干扰强度一样，点一下就存（出题时读这个设置） */
		this.think = (this.plugin.settings.quizThink === 'max') ? 'high' : (this.plugin.settings.quizThink || 'low');
		const thinkRow = contentEl.createDiv('br-quiz-diff');
		thinkRow.createEl('span', { text: t('quizThinkLabel'), cls: 'br-quiz-diff-label' });
		const thinkWrap = thinkRow.createDiv('br-quiz-diff-wrap');
		[['off', t('thinkLow')], ['low', t('thinkHigh')], ['high', t('thinkMax')]].forEach(([val, label]) => {
			const btn = thinkWrap.createEl('button', { text: label, cls: 'br-quiz-diff-btn' });
			if (val === this.think) btn.addClass('is-on');
			btn.addEventListener('click', () => {
				this.think = val;
				Array.from(thinkWrap.children).forEach((c) => c.removeClass('is-on'));
				btn.addClass('is-on');
				this.plugin.settings.quizThink = val;
				void this.plugin.saveSettings();
			});
		});
		contentEl.createEl('div', { cls: 'br-quiz-hint', text: t('quizThinkHint') });

		QUIZ_STYLES.forEach((style) => {
			const item = contentEl.createDiv('br-quiz-style');
			item.createEl('div', { text: quizStyleName(style), cls: 'br-quiz-style-name' });
			item.createEl('div', { text: quizStyleBrief(style), cls: 'br-quiz-style-brief' });
			item.addEventListener('click', () => {
				const cb = this.onPick;
				const diff = this.diff;
				this.close();
				cb(style, diff);
			});
		});
	}

	onClose() {
		this.contentEl.empty();
	}
}

class BilingualReaderSettingTab extends PluginSettingTab {
	constructor(app, plugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display() {
		const { containerEl } = this;
		containerEl.empty();
		containerEl.addClass('br-settings');
		const s = this.plugin.settings;
		const tab = I18N[UI_LANG] || I18N.zh;

		/* ---------- 顶栏标签：设置项太多，一个标签只管一摊 ----------
		   标签栏在 hero 下面，内容分进各自的 panel；切标签只切显示，
		   不重跑 display()（否则品牌图要重算、滚动位置也会跳） */
		const TABS = [
			{ id: 'look', label: t('secLook') },
			{ id: 'interact', label: t('secInteraction') },
			{ id: 'vocab', label: t('secVocab') },
			{ id: 'tts', label: t('secTts') },
			{ id: 'quiz', label: t('secQuiz') },
			{ id: 'adv', label: t('setAdv') },
			{ id: 'donate', label: t('secDonate') },
		];
		/* 标签栏 / 面板容器要在 hero 之后才建（DOM 顺序 = 视觉顺序，
		   先建的话 hero 会被挤到整页最下面）。这里只声明，下面 hero 建好再赋值 */
		let tabBar = null;
		let panesWrap = null;
		const paneEls = {};
		const pane = (id) => {
			/* 同一个标签只建一次：重复调用返回同一个面板（上面已经建过的就复用） */
			if (paneEls[id]) return paneEls[id];
			const d = panesWrap.createDiv('br-set-pane');
			d.dataset.tab = id;
			paneEls[id] = d;
			return d;
		};
		let curPane = null;   /* 由各分区自己切（见下面每个「curPane = pane(...)」）*/

		/* 每块设置一张卡：小标题 + 一句话说明，内容跟在下面 */
		const card = (title, hint) => {
			const wrap = curPane.createDiv('br-set-sec');
			const head = wrap.createDiv('br-set-head');
			head.createEl('span', { cls: 'br-set-title', text: title });
			if (hint) head.createEl('span', { cls: 'br-set-hint', text: hint });
			return wrap.createDiv('br-set-body');
		};

		/* ---------- 顶部：图标 + 一句话 + 热键；长说明折起来 ---------- */
		const hero = containerEl.createDiv('br-set-hero');
		const mark = hero.createDiv('br-set-mark');
		const logo = mark.createEl('img');
		logo.alt = '';
		const heroBox = hero.createDiv('br-set-hero-box');
		const heroLine = heroBox.createDiv('br-set-hero-line');
		/* 名字用字标图（brand-name.png 按主题色上色）。图形 logo 与字标都是**异步**按主题色生成的：
		   算好前 src 是空的 —— 这里不摆兜底文字（否则会闪一下普通文字），而是留出位置交给轮询回填 */
		const nameBox = heroLine.createEl('span', { cls: 'br-set-hero-name' });
		const nameImg = nameBox.createEl('img', { cls: 'br-set-hero-name-img' });
		nameImg.alt = 'Asterisk';
		this.plugin.applyBrandImages([
			{ el: logo, url: () => this.plugin.brandIconUrlThemed(), fallback: () => this.plugin.brandIconUrl() },
			{ el: nameImg, url: () => this.plugin.brandNameUrl() },
		]);
		heroLine.createEl('span', {
			cls: 'br-set-hero-ver',
			text: 'v' + ((this.plugin.manifest && this.plugin.manifest.version) || ''),
		});
		/* 作者跟版本并排（取 manifest，改名自动跟着变） */
		const author = (this.plugin.manifest && this.plugin.manifest.author) || '';
		if (author) {
			heroLine.createEl('span', { cls: 'br-set-hero-dot', text: '·' });
			heroLine.createEl('span', { cls: 'br-set-hero-author', text: t('setAuthor').replace('%s', author) });
		}
		/* 开合提示挂在这行末尾：收起时下面那行标题整个不出现，提示就靠它 */
		heroLine.createEl('span', { cls: 'br-set-hero-dot', text: '·' });
		const howTip = heroLine.createEl('span', { cls: 'br-set-hero-how' });
		/* 一句话 + 总开关提示同一行（窄了自动折行） */
		const tagRow = heroBox.createDiv('br-set-hero-tagline');
		tagRow.createEl('span', { cls: 'br-set-hero-tag', text: t('setTagline') });
		tagRow.createEl('span', { cls: 'br-set-chip', text: t('setHotkey').replace('%s', this.plugin.hotkeyHint()) });

		const how = hero.createEl('details', { cls: 'br-set-how' });
		const howSum = how.createEl('summary');
		howSum.createEl('span', { text: t('setHowTo') });
		const howSumHint = howSum.createEl('span', { cls: 'br-set-how-hint' });
		/* 提示跟着开合状态变，而且换地方待：
		   收起 → 顶部那行末尾「点 logo 看介绍」；展开 → 挪到标题行里「点 logo 收起」 */
		const syncHowHint = () => {
			try {
				const open = how.open;
				howTip.setText(open ? t('setHowClose') : t('setHowOpen'));
				howTip.style.display = open ? 'none' : '';
				howSumHint.setText(open ? t('setHowClose') : '');
				howSumHint.style.display = open ? '' : 'none';
			} catch (e) { /* ignore */ }
		};
		how.addEventListener('toggle', syncHowHint);
		const howBody = how.createDiv('br-set-how-body');
		howBody.createEl('p', { cls: 'br-set-how-lead', text: t('aboutBody') });
		howBody.createEl('h5', { text: t('aboutQuick') });
		const ul1 = howBody.createEl('ul', { cls: 'br-set-list' });
		(tab.aboutSteps || []).forEach((x) => ul1.createEl('li', { text: x }));
		howBody.createEl('h5', { text: t('aboutFeatures') });
		const ul2 = howBody.createEl('ul', { cls: 'br-set-list' });
		(tab.aboutFeatureList || []).forEach((x) => ul2.createEl('li', { text: x }));

		/* 只有左上角 logo 管开合；summary 那行只是个标签（点它不展开，见下面的 preventDefault） */
		mark.setAttribute('role', 'button');
		mark.setAttribute('tabindex', '0');
		howSum.setAttribute('tabindex', '-1');   /* 这行不进 Tab 顺序，键盘走 logo */
		/* 头一回打开设置页：自动展开一次，让人看见这里有介绍；之后保持收起 */
		if (!s.aboutSeen) {
			how.open = true;
			s.aboutSeen = true;
			void this.plugin.saveSettings();
		}
		syncHowHint();
		const toggleHow = (ev) => {
			if (ev) { ev.preventDefault(); ev.stopPropagation(); }
			how.open = !how.open;
			syncHowHint();   /* 括号里的提示同步改（toggle 事件是异步的，不能只靠它） */
		};
		/* 这行点了不做任何事（把 <summary> 原生的展开行为挡掉） */
		howSum.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); });
		mark.addEventListener('click', toggleHow);
		mark.addEventListener('keydown', (ev) => {
			if (ev.key === 'Enter' || ev.key === ' ') toggleHow(ev);
		});
		/* 悬停 logo 不再弹「关于 Asterisk」气泡（2026-10-08 按要求去掉）：开合说明看左边那行「点 logo 看介绍」 */

		/* ---------- 标签栏 + 面板容器（位置就在 hero 下面） ---------- */
		tabBar = containerEl.createDiv('br-set-tabs');
		panesWrap = containerEl.createDiv('br-set-panes');

		/* ---------- 标签按钮（hero 下面那一排） ---------- */
		const tabBtns = {};
		const activeTab = () => String(s.settingsTab || 'look');
		const showTab = (id) => {
			if (!paneEls[id]) id = 'look';
			Object.keys(paneEls).forEach((k) => {
				paneEls[k].classList.toggle('is-active', k === id);
			});
			Object.keys(tabBtns).forEach((k) => {
				const on = k === id;
				tabBtns[k].classList.toggle('is-on', on);
				tabBtns[k].setAttribute('aria-selected', on ? 'true' : 'false');
			});
			s.settingsTab = id;
			void this.plugin.saveSettings();
			/* 换标签回到顶部，否则会停在上一摊的滚动位置 */
			try { containerEl.scrollTop = 0; } catch (e) { /* ignore */ }
		};
		TABS.forEach(({ id, label }) => {
			const b = tabBar.createEl('button', { cls: 'br-set-tab' });
			/* 打赏那个标签：做成 Excalidraw 式的黑色胶囊按钮（咖啡杯 + 文字），
			   和其余标签明显区分开 —— 它不是一个"设置分区"，而是一个打赏入口 */
			if (id === 'donate') {
				b.addClass('br-set-tab-donate');
				const ic = b.createSpan({ cls: 'br-set-tab-ico' });
				ic.innerHTML = ICON_COFFEE_CUP;
			}
			b.createSpan({ cls: 'br-set-tab-text', text: label });
			b.setAttribute('role', 'tab');
			b.addEventListener('click', (ev) => { ev.preventDefault(); showTab(id); });
			tabBtns[id] = b;
		});
		/* 标签栏右边那条细线：跟内容区之间划一刀（纯装饰，见 CSS） */

		/* ---------- 外观 ---------- */
		curPane = pane('look');
		let body = card(t('secLook'), t('secLookHint'));

		new Setting(body)
			.setName(t('langName')).setDesc(t('langDesc'))
			.addDropdown((d) => d
				.addOption('auto', t('langAuto'))
				.addOption('zh', '中文')
				.addOption('en', 'English')
				.setValue(s.interfaceLang || 'auto')
				.onChange(async (v) => {
					s.interfaceLang = v;
					await this.plugin.saveSettings();
					applyLang(v);
					this.plugin.refreshUiText();
					this.display();
				}));

		new Setting(body)
			.setName(t('cardScheme')).setDesc(t('cardSchemeDesc'))
			.addDropdown((d) => d
				.addOption('auto', t('scheme_auto'))
				.addOption('light', t('scheme_light'))
				.addOption('dark', t('scheme_dark'))
				.setValue(String(s.cardScheme || 'auto'))
				.onChange(async (v) => {
					s.cardScheme = v;
					await this.plugin.saveSettings();
					this.plugin.applyCardScheme();
				}));

		new Setting(body)
			.setName(t('themeColor')).setDesc(t('themeColorDesc'))
			.addDropdown((d) => {
				['green', 'blue', 'pink', 'yellow'].forEach((v) => d.addOption(v, t('theme_' + v)));
				d.setValue(this.plugin.themeName())
					.onChange(async (v) => {
						s.themeColor = v;
						await this.plugin.saveSettings();
						this.plugin.applyTheme();
						/* 卡片上、设置页顶部的图形 logo 与字标一起按新主题色重画。
						   图是异步生成的，交给 applyBrandImages 轮询回填；不整页重绘，免得滚动位置跳 */
						const pop = this.plugin.popup;
						this.plugin.applyBrandImages([
							{ el: pop && pop.querySelector('.br-brand img:not(.br-brand-name)'), url: () => this.plugin.brandIconUrlThemed(), fallback: () => this.plugin.brandIconUrl(), keepDisplay: true },
							{ el: pop && pop.querySelector('img.br-brand-name'), url: () => this.plugin.brandNameUrl(), keepDisplay: true },
							{ el: this.containerEl && this.containerEl.querySelector('.br-set-mark img'), url: () => this.plugin.brandIconUrlThemed(), fallback: () => this.plugin.brandIconUrl() },
							{ el: this.containerEl && this.containerEl.querySelector('.br-set-hero-name-img'), url: () => this.plugin.brandNameUrl() },
						]);
					});
			});

		new Setting(body)
			.setName(t('brandMark')).setDesc(t('brandMarkDesc'))
			.addDropdown((d) => {
				['wordmark', 'icon'].forEach((v) => d.addOption(v, t('brandMark_' + v)));
				d.setValue(String(s.brandMark || 'wordmark') === 'wordmark' ? 'wordmark' : 'icon')
					.onChange(async (v) => {
						s.brandMark = v;
						await this.plugin.saveSettings();
						if (this.plugin.popup) this.plugin.applyBrandMark(this.plugin.popup);
					});
			});

		new Setting(body)
			.setName(t('cardFont')).setDesc(t('cardFontDesc'))
			.addSlider((sl) => sl.setLimits(0.85, 1.4, 0.05).setValue(Number(s.cardFont) || 1)
				.setDynamicTooltip()
				.onChange(async (v) => {
					s.cardFont = v;
					this.plugin.applyFontScale();
					await this.plugin.saveSettings();
				}));

		new Setting(body)
			.setName(t('cardWidth')).setDesc(t('cardWidthDesc'))
			.addDropdown((d) => d
				.addOption('auto', t('cardWidthAuto'))
				.addOption('narrow', t('cardWidthNarrow'))
				.addOption('normal', t('cardWidthNormal'))
				.addOption('wide', t('cardWidthWide'))
				.setValue(s.cardWidth || 'auto')
				.onChange(async (v) => { s.cardWidth = v; await this.plugin.saveSettings(); }));

		/* ---------- 划词与弹窗 ---------- */
		curPane = pane('interact');
		body = card(t('secInteraction'), t('secInteractionHint'));

		new Setting(body)
			.setName(t('surface')).setDesc(t('surfaceDesc').replace('%s', this.plugin.hotkeyHint()))
			.addDropdown((d) => {
				SURFACES.forEach((x) => d.addOption(x.id, t(x.label)));
				d.setValue(s.surface || 'all')
					.onChange(async (v) => { await this.plugin.setSurface(v); });
			});

		new Setting(body)
			.setName(t('autoPopup')).setDesc(t('autoPopupDesc'))
			.addToggle((tg) => tg.setValue(s.autoPopup)
				.onChange(async (v) => { s.autoPopup = v; await this.plugin.saveSettings(); }));

		new Setting(body)
			.setName(t('miniRight')).setDesc(t('miniRightDesc'))
			.addDropdown((d) => d
				.addOption('speak', t('miniRightSpeak'))
				.addOption('vocab', t('miniRightVocab'))
				.addOption('none', t('miniRightNone'))
				.setValue(['vocab', 'speak', 'none'].indexOf(String(s.miniRight || 'speak')) >= 0 ? String(s.miniRight || 'speak') : 'speak')
				.onChange(async (v) => { s.miniRight = v; await this.plugin.saveSettings(); }));

		new Setting(body)
			.setName(t('contextAi')).setDesc(t('contextAiDesc'))
			.addToggle((tg) => tg.setValue(s.contextAi)
				.onChange(async (v) => { s.contextAi = v; await this.plugin.saveSettings(); }));

		new Setting(body)
			.setName(t('showSource')).setDesc(t('showSourceDesc'))
			.addToggle((tg) => tg.setValue(s.showSource)
				.onChange(async (v) => { s.showSource = v; await this.plugin.saveSettings(); }));

		new Setting(body)
			.setName(t('showExplain')).setDesc(t('showExplainDesc'))
			.addToggle((tg) => tg.setValue(s.showExplain)
				.onChange(async (v) => { s.showExplain = v; await this.plugin.saveSettings(); }));

		new Setting(body)
			.setName(t('showStructure')).setDesc(t('showStructureDesc'))
			.addToggle((tg) => tg.setValue(s.showStructure)
				.onChange(async (v) => { s.showStructure = v; await this.plugin.saveSettings(); }));

		new Setting(body)
			.setName(t('showExamples')).setDesc(t('showExamplesDesc'))
			.addToggle((tg) => tg.setValue(s.showExamples)
				.onChange(async (v) => { s.showExamples = v; await this.plugin.saveSettings(); }));

		new Setting(body)
			.setName(t('showUsage')).setDesc(t('showUsageDesc'))
			.addToggle((tg) => tg.setValue(s.showUsage !== false)
				.onChange(async (v) => {
					s.showUsage = v;
					await this.plugin.saveSettings();
					/* 卡片正开着就立刻重画，省得来回开关 */
					if (this.plugin.state) this.plugin.render();
				}));

		new Setting(body)
			.setName(t('showTags')).setDesc(t('showTagsDesc'))
			.addToggle((tg) => tg.setValue(s.showTags !== false)
				.onChange(async (v) => {
					s.showTags = v;
					await this.plugin.saveSettings();
					/* 卡片正开着就立刻重画 */
					if (this.plugin.state) this.plugin.render();
				}));

		new Setting(body)
			.setName(t('autoSpeak')).setDesc(t('autoSpeakDesc'))
			.addToggle((tg) => tg.setValue(s.autoSpeak)
				.onChange(async (v) => { s.autoSpeak = v; await this.plugin.saveSettings(); }));

		/* 目标语言 / 思考模式 / 提示词文件：决定卡片里的内容怎么翻、怎么讲 ——
		   不属于「接口与密钥」，从接入点挪到这里（2026-11-05 用户指出） */
		body.createEl('h5', { cls: 'br-set-sub', text: t('secContent') });
		new Setting(body)
			.setName(t('targetLang'))
			.addText((tx) => tx.setPlaceholder('中文简体').setValue(s.targetLang)
				.onChange(async (v) => {
					s.targetLang = v.trim() || '中文简体';
					await this.plugin.saveSettings();
					/* 设置里改了目标语言：卡片上已经取回来的内容也要跟着换 */
					await this.plugin.syncTargetLang();
					if (this.plugin.state) await this.plugin.loadResult();
				}));
		new Setting(body)
			.setName(t('thinkLevel')).setDesc(t('thinkLevelDesc'))
			.addDropdown((d) => d
				.addOption('off', t('thinkLow'))
				.addOption('low', t('thinkHigh'))
				.addOption('high', t('thinkMax'))
				.setValue(s.thinkLevel === 'max' ? 'high' : (s.thinkLevel || 'off'))
				.onChange(async (v) => { s.thinkLevel = v; await this.plugin.saveSettings(); }));
		new Setting(body)
			.setName(t('promptFile')).setDesc(t('promptFileDesc'))
			.addText((tx) => tx.setPlaceholder('ai_context_explanation_prompt.md').setValue(s.promptFile || '')
				.onChange(async (v) => { s.promptFile = v.trim(); await this.plugin.saveSettings(); }));

		/* ---------- 记笔记 ---------- */
		curPane = pane('vocab');
		body = card(t('secVocab'), t('secVocabHint'));
		body.createEl('p', { cls: 'br-set-note', text: t('vocabIntro') });

		new Setting(body)
			.setName(t('vocabFolder')).setDesc(t('vocabFolderDesc'))
			.addText((tx) => tx.setPlaceholder(defaultVocabFolder()).setValue(s.vocabFolder)
				.onChange(async (v) => { s.vocabFolder = v.trim(); await this.plugin.saveSettings(); }));

		new Setting(body)
			.setName(t('autoRootNotes')).setDesc(t('autoRootNotesDesc'))
			.addToggle((tg) => tg.setValue(s.autoRootNotes)
				.onChange(async (v) => { s.autoRootNotes = v; await this.plugin.saveSettings(); }));

		new Setting(body)
			.setName(t('linkRelated')).setDesc(t('linkRelatedDesc'))
			.addToggle((tg) => tg.setValue(s.linkRelated)
				.onChange(async (v) => { s.linkRelated = v; await this.plugin.saveSettings(); }));

		new Setting(body)
			.setName(t('pickForm')).setDesc(t('pickFormDesc'))
			.addToggle((tg) => tg.setValue(s.pickForm !== false)
				.onChange(async (v) => { s.pickForm = v; await this.plugin.saveSettings(); }));

		new Setting(body)
			.setName(t('boldLink')).setDesc(t('boldLinkDesc'))
			.addToggle((tg) => tg.setValue(s.boldLinkColor !== false)
				.onChange(async (v) => {
					s.boldLinkColor = v;
					await this.plugin.saveSettings();
					this.plugin.applyTheme();
				}));

		/* 考试计划：决定记单词笔记时 importance 的默认星级，放在「记笔记」里才对
		   （原来在接入点，2026-11-05 挪过来） */
		new Setting(body)
			.setName(t('examPlan')).setDesc(t('examPlanDesc'))
			.addDropdown((d) => {
				QUIZ_STYLES.forEach((st) => d.addOption(st.id, quizStyleName(st)));
				d.addOption('none', t('examPlanNone'));
				d.setValue(s.examPlan || 'kaoyan1')
					.onChange(async (v) => { s.examPlan = v; await this.plugin.saveSettings(); });
			});

		/* ---------- 朗读 ---------- */
		curPane = pane('tts');
		body = card(t('secTts'), t('secTtsHint'));

		new Setting(body)
			.setName(t('ttsMode')).setDesc(t('ttsModeDesc'))
			.addDropdown((d) => d
				.addOption('auto', t('ttsModeAuto'))
				.addOption('baidu', t('ttsModeBaidu'))
				.addOption('google', t('ttsModeGoogle'))
				.addOption('system', t('ttsModeSystem'))
				.addOption('openai', t('ttsModeOpenai'))
				.setValue(s.ttsMode)
				.onChange(async (v) => {
					s.ttsMode = v;
					await this.plugin.saveSettings();
					/* 从 system 切走时，别让"Google 冷却"的旧标记把它继续挡在外面 */
					if (v === 'google' || v === 'auto') { try { this.plugin.tts._googleCooldownUntil = 0; } catch (e) { /* ignore */ } }
					/* 正在念的旧内容立刻停掉（否则会继续用旧引擎把当前这段念完） */
					try { this.plugin.tts.stop(); } catch (e) { /* ignore */ }
				}));

		new Setting(body)
			.setName(t('accent')).setDesc(t('accentDesc'))
			.addDropdown((d) => d
				.addOption('us', t('accentUs'))
				.addOption('uk', t('accentUk'))
				.setValue(s.accent)
				.onChange(async (v) => { s.accent = v; await this.plugin.saveSettings(); }));

		new Setting(body)
			.setName(t('readRate')).setDesc(t('readRateDesc'))
			.addSlider((sl) => sl.setLimits(0.5, 2, 0.05).setValue(Number(s.readRate) || 1)
				.setDynamicTooltip()
				.onChange(async (v) => { s.readRate = v; await this.plugin.saveSettings(); }));

		new Setting(body)
			.setName(t('zhSource')).setDesc(t('zhSourceDesc'))
			.addDropdown((d) => d
				.addOption('auto', t('zhSourceAuto'))
				.addOption('baidu', t('zhSourceBaidu'))
				.addOption('system', t('zhSourceSystem'))
				.addOption('google', t('zhSourceGoogle'))
				.addOption('api', t('zhSourceApi'))
				.setValue(s.zhSource || 'auto')
				.onChange(async (v) => {
					s.zhSource = v;
					await this.plugin.saveSettings();
					/* 换成 Google / 自动时清掉旧冷却（否则要等 10 分钟才真的用它） */
					if (v === 'google' || v === 'auto') { try { this.plugin.tts._googleCooldownUntil = 0; } catch (e) { /* ignore */ } }
					/* 正在念的旧内容立刻停掉：换了来源再点朗读就该用新的，不该继续播旧的 */
					try { this.plugin.tts.stop(); } catch (e) { /* ignore */ }
				}));

		const zhVs = this.plugin.tts.zhVoices();
		const hasEnhancedZh = zhVs.some((v) => /增强|优化音质|高音质|Premium|Enhanced/i.test(v.name || ''));
		new Setting(body)
			.setName(t('zhSystemVoice')).setDesc(t('zhSystemVoiceDesc'))
			.addDropdown((d) => {
				if (!zhVs.length) d.addOption('', '—');
				zhVs.forEach((v) => d.addOption(v.name, v.name + ' · ' + v.lang));
				d.setValue(s.zhSystemVoice || '')
					.onChange(async (val) => { s.zhSystemVoice = val; await this.plugin.saveSettings(); });
			});
		if (!hasEnhancedZh) body.createDiv('br-warn', (el) => el.setText(t('noEnhancedHint')));

		new Setting(body)
			.setName(t('audition')).setDesc(t('auditionDesc'))
			.addButton((b) => b.setButtonText(t('auditionSystem')).onClick(async () => {
				try {
					await this.plugin.tts.speakWithSystem('工会化教师的薪酬主要取决于资历，而不是教学表现。', 'zh-CN', s.zhSystemVoice || '', s.readRate);
					const v = this.plugin.tts.pickZhVoice(s.zhSystemVoice);
					new Notice(tf('nVoiceIs', v ? v.name : t('nNotFound')));
				} catch (e) { new Notice(t('nFailed') + e.message); }
			}))
			.addButton((b) => b.setButtonText(t('auditionGoogle')).onClick(async () => {
				try { await this.plugin.tts.speakWithGoogle('工会化教师的薪酬主要取决于资历，而不是教学表现。', 'zh-CN'); }
				catch (e) { new Notice(t('nFailed') + e.message); }
			}));

		body.createEl('h5', { cls: 'br-set-sub', text: t('secNeural') });
		body.createEl('p', { cls: 'br-set-note', text: t('neuralIntro') });
		new Setting(body)
			.setName(t('ttsBaseUrl')).setDesc(t('ttsBaseUrlDesc'))
			.addText((tx) => tx.setPlaceholder('https://api.siliconflow.cn/v1').setValue(s.ttsBaseUrl)
				.onChange(async (v) => { s.ttsBaseUrl = v.trim(); await this.plugin.saveSettings(); }));
		new Setting(body)
			.setName(t('ttsApiKey'))
			.addText((tx) => {
				tx.inputEl.type = 'password';
				tx.setValue(s.ttsApiKey).onChange(async (v) => { s.ttsApiKey = v.trim(); await this.plugin.saveSettings(); });
			});
		new Setting(body)
			.setName(t('ttsModel')).setDesc(t('ttsModelDesc'))
			.addText((tx) => tx.setValue(s.ttsModel)
				.onChange(async (v) => { s.ttsModel = v.trim(); await this.plugin.saveSettings(); }));
		new Setting(body)
			.setName(t('ttsVoice'))
			.addText((tx) => tx.setValue(s.ttsVoice)
				.onChange(async (v) => { s.ttsVoice = v.trim(); await this.plugin.saveSettings(); }));
		new Setting(body)
			.setName(t('testEn')).setDesc(t('testEnDesc'))
			.addButton((b) => b.setButtonText(t('auditionSystem')).onClick(async () => {
				try {
					const how = await this.plugin.tts.speak('Learning English by reading real articles is the fastest way.', 'text', 'en');
					new Notice(t('nPlaying') + how + ')');
				} catch (e) { new Notice(t('nFailed') + e.message); }
			}));

		/* ---------- 阅读题 ---------- */
		curPane = pane('quiz');
		body = card(t('secQuiz'), t('secQuizHint'));
		body.createEl('p', { cls: 'br-set-note', text: t('quizIntro') });

		new Setting(body)
			.setName(t('quizThink')).setDesc(t('quizThinkDesc'))
			.addDropdown((d) => d
				.addOption('off', t('thinkLow'))
				.addOption('low', t('thinkHigh'))
				.addOption('high', t('thinkMax'))
				.setValue(s.quizThink === 'max' ? 'high' : (s.quizThink || 'low'))
				.onChange(async (v) => { s.quizThink = v; await this.plugin.saveSettings(); }));

		new Setting(body)
			.setName(t('quizRun')).setDesc(t('quizRunDesc'))
			.addButton((b) => b.setButtonText(t('menuQuiz')).onClick(() => this.plugin.openQuizChooser()));

		/* ---------- 接入点：现在有独立标签，不用再折叠起来 ---------- */
		curPane = pane('adv');
		const advBody = card(t('setAdv'), t('setAdvHint'));

		advBody.createEl('h5', { cls: 'br-set-sub', text: t('secAi') });
		new Setting(advBody)
			.setName(t('apiBaseUrl')).setDesc(t('apiBaseUrlDesc'))
			.addText((tx) => tx.setPlaceholder('https://api.deepseek.com').setValue(s.apiBaseUrl)
				.onChange(async (v) => { s.apiBaseUrl = v.trim(); await this.plugin.saveSettings(); }));
		new Setting(advBody)
			.setName(t('apiKey'))
			.addText((tx) => {
				tx.inputEl.type = 'password';
				tx.setPlaceholder('sk-...').setValue(s.apiKey)
					.onChange(async (v) => { s.apiKey = v.trim(); await this.plugin.saveSettings(); });
			});
		new Setting(advBody)
			.setName(t('model')).setDesc(t('modelDesc'))
			.addText((tx) => tx.setPlaceholder('deepseek-flash').setValue(s.model)
				.onChange(async (v) => { s.model = v.trim(); await this.plugin.saveSettings(); }));
		/* 测试连接：拿上面三项（地址 / Key / 模型）真发一次最小的请求。
		   走 svc.chat()，和实际查词完全同一条链路 —— 能通就是真能通，
		   不是"格式对不对"那种假验证。 */
		const aiTest = new Setting(advBody)
			.setName(t('aiTest')).setDesc(t('aiTestDesc'));
		aiTest.addButton((b) => b.setButtonText(t('aiTest')).onClick(async () => {
			b.setDisabled(true);
			const old = b.buttonEl.textContent;
			b.setButtonText(t('aiTestRunning'));
			const t0 = Date.now();
			/* 记下"离线冷却"的起始状态：测试是用户主动点的，
			   不管成功失败都不该把插件踢进 20 秒离线冷却（否则测错一次地址，
			   接下来 20 秒内连正确的地址也查不了词）。测完全部还原。 */
			const savedOnline = this.plugin.online;
			const savedUntil = this.plugin.offlineUntil;
			try {
				const reply = await this.plugin.svc.chat('Reply with exactly: OK', 'ping', { temperature: 0 });
				const ms = Date.now() - t0;
				const head = String(reply || '').trim().slice(0, 20) || '(空回复)';
				new Notice(tf('aiTestOk', ms + 'ms · ' + head), 5000);
				aiTest.setDesc(t('aiTestDesc') + ' ✓ ' + ms + 'ms');
			} catch (e) {
				let msg = String((e && e.message) || e);
				/* 底层网络错误（DNS 写错 / 连不上）要把真正原因带出来，
				   否则只显示"离线"，排查时不知道是地址错了还是真没网 */
				if (e && e.cause) msg = msg.replace(/[（(].*?[）)]/g, '') + ' — ' + String(e.cause).slice(0, 90);
				new Notice(tf('aiTestFail', msg.slice(0, 140)), 9000);
				aiTest.setDesc(t('aiTestDesc') + ' \u2717 ' + msg.slice(0, 70));
			} finally {
				/* 还原离线状态：测试不该留下副作用 */
				try { this.plugin.online = savedOnline; this.plugin.offlineUntil = savedUntil; } catch (e) { /* ignore */ }
				b.setDisabled(false);
				b.setButtonText(old || t('aiTest'));
			}
		}));

		advBody.createEl('h5', { cls: 'br-set-sub', text: t('secDict') });
		new Setting(advBody)
			.setName(t('dictUrl')).setDesc(t('dictUrlDesc'))
			.addText((tx) => tx.setPlaceholder('https://example.com/dict?q={word}').setValue(s.dictUrl || '')
				.onChange(async (v) => {
					s.dictUrl = v.trim();
					await this.plugin.saveSettings();
				}));
		new Setting(advBody)
			.setName(t('dictKey')).setDesc(t('dictKeyDesc'))
			.addText((tx) => {
				tx.inputEl.type = 'password';
				tx.setPlaceholder('sk-...').setValue(s.dictKey || '')
					.onChange(async (v) => { s.dictKey = v.trim(); await this.plugin.saveSettings(); });
			});
		new Setting(advBody)
			.setName(t('dictTest'))
			.addButton((b) => b.setButtonText(t('dictTest')).onClick(async () => {
				b.setDisabled(true);
				try {
					const got = await this.plugin.svc.fastWord('apple');
					const head = (got.pos ? got.pos + ' ' : '') + String(got.meaning || '');
					new Notice(tf('dictTestOk', head.slice(0, 48)), 4000);
				} catch (e) {
					new Notice(tf('dictTestFail', String((e && e.message) || e)), 6000);
				} finally { b.setDisabled(false); }
			}));

		advBody.createEl('h5', { cls: 'br-set-sub', text: t('secOffline') });
		new Setting(advBody)
			.setName(t('offlineMtUrl')).setDesc(t('offlineMtUrlDesc'))
			.addText((tx) => tx.setPlaceholder('http://127.0.0.1:5000/translate?q={text}&target={target}')
				.setValue(s.offlineMtUrl || '')
				.onChange(async (v) => { s.offlineMtUrl = v.trim(); await this.plugin.saveSettings(); }));
		new Setting(advBody)
			.setName(t('offlineMtKey')).setDesc(t('offlineMtKeyDesc'))
			.addText((tx) => {
				tx.inputEl.type = 'password';
				tx.setPlaceholder('sk-...').setValue(s.offlineMtKey || '')
					.onChange(async (v) => { s.offlineMtKey = v.trim(); await this.plugin.saveSettings(); });
			});
		new Setting(advBody)
			.setName(t('offlineMtTest'))
			.addButton((b) => b.setButtonText(t('offlineMtTest')).onClick(async () => {
				b.setDisabled(true);
				try {
					const got = await this.plugin.svc.mtTranslate('Hello, world.');
					if (!got) throw new Error('接口没填（或返回为空）');
					new Notice(tf('offlineMtTestOk', got.slice(0, 60)), 4000);
				} catch (e) {
					new Notice(tf('offlineMtTestFail', String((e && e.message) || e)), 6000);
				} finally { b.setDisabled(false); }
			}));
		const offSet = new Setting(advBody)
			.setName(t('localDict'))
			.setDesc('…');
		offSet.addButton((b) => b.setButtonText(t('localDictReload')).onClick(async () => {
			this.plugin.reloadLocalDict();
			offSet.setDesc(await this.plugin.dictStatusText());
		}));
		void this.plugin.dictStatusText().then((txt) => { try { offSet.setDesc(txt); } catch (e) { /* 面板可能已关 */ } });


		/* ---------- 最下面：请我喝咖啡（打赏码） ----------
		   放在全页最后，不占前面任何设置的位置。
		   两张图是插件目录里的 donate-alipay.png / donate-wechat.png，异步读成 blob URL；
		   还没读到时先用 aspect-ratio 占住位置（免得下面的内容往上跳），读好再填 src。
		   图不在（精简包里被剔掉）就整块不出现 —— 不摆空框 */
		curPane = pane('donate');
		this.plugin._donateBox = null;   /* 校验没过就整块撤掉，见 hideDonateBlock */
		/* 之前已经验过是不对的：这一轮干脆不建（图永远不会进 DOM）。
		   注意这里**不能 return** —— 后面还要 showTab()，提前返回会让整页标签都点不亮 */
		const donateBad = !!(this.plugin._donateBad
			&& (this.plugin._donateBad.alipay || this.plugin._donateBad.wechat));
		this.plugin._donateEls = {};
		this.plugin._donateBox = donateBad ? null : curPane.createDiv('br-set-sec br-set-donate');
		if (!donateBad) {
			const donate = this.plugin._donateBox;
			const donateHead = donate.createDiv('br-set-head');
			donateHead.createEl('span', { cls: 'br-set-title', text: t('secDonate') });
			donateHead.createEl('span', { cls: 'br-set-hint', text: t('secDonateHint') });
			const donateBody = donate.createDiv('br-set-body');
			donateBody.createEl('p', { cls: 'br-set-note', text: t('donateIntro') });
			const donateRow = donateBody.createDiv('br-set-donate-row');

			[
				{ name: 'alipay', label: t('donateAlipay') },
				{ name: 'wechat', label: t('donateWechat') },
			].forEach(({ name, label }) => {
				const fig = donateRow.createDiv('br-set-donate-item');
				const img = fig.createEl('img', { cls: 'br-set-donate-img' });
				img.alt = label;
				img.setAttribute('data-name', name);
				this.plugin._donateEls[name] = img;
				fig.createEl('div', { cls: 'br-set-donate-cap', text: label });
				const url = this.plugin.donateImgUrl(name);
				if (url) { img.src = url; img.addClass('is-ready'); }
				/* 缓存里已经有（之前算好过）：直接填，别等异步那一轮 */
				const cached = this.plugin._donateUrls && this.plugin._donateUrls[name];
				if (cached) { img.src = cached; img.addClass('is-ready'); }
			});
			donateBody.createEl('div', { cls: 'br-set-donate-hint', text: t('donateScanHint') });
			/* 版权行：放在最不起眼的角落，但确实写在界面上 */
			donateBody.createEl('div', {
				cls: 'br-set-copyright',
				text: '\u00a9 ' + ORIGIN.since.slice(0, 4) + ' ' + ORIGIN.author + ' \u00b7 ' + ORIGIN.project + ' \u00b7 原创作品',
			});
			/* 任何一张已经被判为不可信：立刻整块撤掉（异步校验可能晚于建 DOM） */
			if (this.plugin._donateBad && (this.plugin._donateBad.alipay || this.plugin._donateBad.wechat)) {
				this.plugin.hideDonateBlock();
			}
		}

		/* 全部建好后再定哪一摊露出来（默认「外观」；上次停在哪个标签就回哪个） */
		showTab(activeTab());
	}
}

/* 导出前统一打归属标记（这样即使有人删了上面对单个类的 __markOrigin 调用，
   这里仍然是集中一处，容易发现少了什么） */
[ TtsEngine, TranslateService, QuizStyleModal, BilingualReaderSettingTab, BilingualReaderPlugin ]
	.forEach((c) => { try { __markOrigin(c); } catch (e) { /* ignore */ } });

/* 再在插件类上挂一组可读的元信息（设置页「关于」里不显示，但能在控制台查到） */
Object.defineProperty(BilingualReaderPlugin, 'origin', {
	value: Object.freeze({
		author: ORIGIN.author,
		project: ORIGIN.project,
		since: ORIGIN.since,
		mark: ORIGIN.mark,
		notice: 'Original work. Please keep this attribution if you reuse the code.',
	}),
	enumerable: false, writable: false, configurable: false,
});

module.exports = BilingualReaderPlugin;
