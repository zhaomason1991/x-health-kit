import { Lang } from '../engine/preflight';

export interface UiCopyShape {
  localBadge: string;
  heroTitle: string;
  tabCheckup: string;
  tabPreflight: string;
  demoBtn: string;
  viewMyReportBtn: string;
  clearBtn: string;
  editInputsBtn: string;
  sourceSummaryPrefix: string;
  sourceChipUth: string;
  sourceChipCsv: string;
  sourceChipArchive: string;
  sourceChipPaste: string;
  sourceChipExternal: string;
  dropSectionLabel: string;
  dropHowTrigger: string;
  dropHelpTitle: string;
  dropHelpItems: Array<{ tag: string; desc: string; url?: string; urlLabel?: string }>;
  dropPrompt: string;
  pillUth: string;
  pillCsv: string;
  pillArchive: string;
  removeFile: string;
  handleLabel: string;
  toggleChecksBtn: string;
  hideChecksBtn: string;
  handlePlaceholder: string;
  handleInvalid: string;
  needHandleHint: string;
  selfCheckWarning: string;
  replyParentPlaceholder: string;
  openLink: string;
  copyLink: string;
  copiedLink: string;
  googleFallbackBtn: string;
  stateShortLabels: Record<'clear' | 'restricted' | 'login_wall' | 'skipped', string>;
  pasteToggleOpen: string;
  pasteToggleClose: string;
  step3Placeholder: string;
  errZipFile: string;
  errOversize: string;
  errUnrecognized: string;
  toastDemoLoaded: string;
  toastFileLoaded: string;
  toastReset: string;
  toastCopied: string;
  printPdfBtn: string;
  copyAiPromptBtn: string;
  copiedDone: string;
  sec2Title: string;
  per1kHeader: string;
  per1kBeforePrefix: string;
  viewOriginalPost: string;
  viewOriginalPostA: string;
  viewOriginalPostB: string;
  officialAppealBtn: string;
  sec3Title: string;
  techDrawerTrigger: string;
  techStatsHeading: string;
  techUthHeading: string;
  techMethodHeading: string;
  privacyBadge: string;
  privacyModalTitle: string;
  privacyModalDesc: string;
  modeSnippets: string;
  modeSummaryOnly: string;
  step1Heading: string;
  step1Button: string;
  step2PasteLabel: string;
  toggleRawPromptOpen: string;
  toggleRawPromptClose: string;
  closeModal: string;
  preflightTitle: string;
  sampleDraftBtn: string;
  draftPlaceholder: string;
  prevPostToggle: string;
  prevPostPlaceholder: string;
  charQuotaLabel: string;
  charOverLimitNote: string;
  linkCountLabel: string;
  tagCountLabel: string;
  mentionCountLabel: string;
  overlapCountLabel: string;
  copyRewriteBtn: string;
  pasteToAiHint: string;
  noRisksFound: string;
  emptyPreflightHint: string;
  statusLabels: Record<'clear' | 'warn' | 'risk', string>;
  footerLicense: string;
}

export const UI_COPY: Record<Lang, UiCopyShape> = {
  zh: {
    localBadge: '零密码 · 零 Cookie · 零外传',
    heroTitle: '免费检测 X 账号限流情况',
    tabCheckup: '账号体检',
    tabPreflight: '发推前预检',
    demoBtn: '看演示报告',
    viewMyReportBtn: '查看我的体检报告',
    clearBtn: '重置',
    editInputsBtn: '修改数据',
    sourceSummaryPrefix: '已导入',
    sourceChipUth: '限流月报',
    sourceChipCsv: '浏览数据表',
    sourceChipArchive: '推文包',
    sourceChipPaste: '粘贴推文',
    sourceChipExternal: '搜索自查',
    dropSectionLabel: '导入 X 官方数据（最准）',
    dropHowTrigger: '怎么下载？',
    dropHelpTitle: '3 类官方文件去哪下载？（任传 1 种即可）',
    dropHelpItems: [
      {
        tag: '1. 官方限流月报 .json（免费）',
        desc: '查 X 后台有没有给你贴限制标签。需账号满 1 年且上月发满 10 条帖（每月 10 号后出上月报告）。',
        url: 'https://x.com/i/jf/under_the_hood',
        urlLabel: '点此去 X 下载月报',
      },
      {
        tag: '2. 浏览数据 .csv（需蓝 V 会员）',
        desc: '查最近浏览量真跌了还是错觉、以及外链掉了多少量。需在电脑网页版打开 X 数据分析点右上角 Export 导出。',
        url: 'https://x.com/i/account_analytics',
        urlLabel: '点此打开 X 数据分析',
      },
      {
        tag: '3. 历史推文 tweets.js（免费）',
        desc: '没开会员也能查发帖太密或内容重复。申请后通常需等 X 打包约 24 小时，收到压缩包先双击解压，再选 data 文件夹里的 tweets.js。',
        url: 'https://x.com/settings/download_your_data',
        urlLabel: '点此去 X 申请数据存档',
      },
    ],
    dropPrompt: '选择或拖入文件（3 种任传 1 种即可）',
    pillUth: '官方限流月报 .json（免费）',
    pillCsv: '浏览数据 .csv（蓝 V）',
    pillArchive: '历史推文 tweets.js（免费）',
    removeFile: '移除该文件',
    handleLabel: '自查搜索与回复有没有被藏',
    toggleChecksBtn: '展开 4 项自查',
    hideChecksBtn: '收起自查',
    handlePlaceholder: '输入 X 用户名（如 elonmusk）',
    handleInvalid: '用户名格式不对：只能包含 1–15 位英文字母、数字或下划线。',
    needHandleHint: '先在上方输入 X 用户名，下方会自动生成可复制和直达的自查链接。',
    selfCheckWarning:
      '防乌龙提醒：切勿用自己正在登录的大号直接测（自己搜自己永远能搜到）。请点「复制链接」发给朋友或粘贴到没关注你的小号打开；如果无痕窗口弹出登录框，选「弹登录框看不了」（这不算限流）。',
    replyParentPlaceholder: '粘贴【你去评论的那条别人的原帖链接】https://x.com/.../status/...',
    openLink: '点开查看',
    copyLink: '复制链接',
    copiedLink: '已复制',
    googleFallbackBtn: '去 Google 搜看',
    stateShortLabels: {
      clear: '能正常看到',
      restricted: '搜不到 · 被藏了',
      login_wall: '弹登录框看不了',
      skipped: '还没测',
    },
    pasteToggleOpen: '没文件？直接粘贴近期推文',
    pasteToggleClose: '收起粘贴框',
    step3Placeholder: '把最近发的 5–20 条推文粘贴进来（每条之间空一行或用 --- 隔开），可检测重复刷屏与易掉量词…',
    errZipFile: '这是还没解压的 .zip 压缩包：请先在电脑上双击解压，再选择里面 data 文件夹下的 tweets.js 文件。',
    errOversize: '文件超过 35 MB 本地安全上限，请只选择其中的 tweets.js、.csv 或 .json 文件。',
    errUnrecognized: '没认出这个文件的格式：请选择 X 导出的 Under the Hood (.json)、数据分析 (.csv) 或解压后的 tweets.js。',
    toastDemoLoaded: '已加载中文创作者演示报告',
    toastFileLoaded: '已在本地解析完成',
    toastReset: '已清空所有输入',
    toastCopied: '已复制到剪贴板',
    printPdfBtn: '存 PDF',
    copyAiPromptBtn: '复制给 AI 定制恢复计划',
    copiedDone: '已复制',
    sec2Title: '具体问题出在哪',
    per1kHeader: '每 1,000 次浏览里，有多少次真实互动？',
    per1kBeforePrefix: '平时',
    viewOriginalPost: '去 X 查看原帖',
    viewOriginalPostA: '查看原帖 ①',
    viewOriginalPostB: '查看原帖 ②',
    officialAppealBtn: '官方申诉入口',
    sec3Title: '接下来按顺序怎么改',
    techDrawerTrigger: '查看底层统计数据与官方原始标签（专业数据核验）',
    techStatsHeading: '非参数统计检验与分位数原表',
    techUthHeading: '官方 Under the Hood 原始标签代号',
    techMethodHeading: '算法说明与客观边界',
    privacyBadge: '已自动隐藏手机号与邮箱',
    privacyModalTitle: '复制给 AI 帮我定制恢复计划',
    privacyModalDesc: '报告里的手机号、邮箱已自动打码。按下面两步即可让 AI 结合你的具体帖子给出调整建议：',
    modeSnippets: '带上问题帖子摘录（推荐）',
    modeSummaryOnly: '只发统计结论（不带帖子原文）',
    step1Heading: '第一步 · 复制诊断摘要',
    step1Button: '一键复制诊断内容',
    step2PasteLabel: '第二步 · 点开任意常用 AI 粘贴发送',
    toggleRawPromptOpen: '预览将复制的具体文字',
    toggleRawPromptClose: '收起文字预览',
    closeModal: '关闭',
    preflightTitle: '发前测一测会不会被限流',
    sampleDraftBtn: '填入踩雷示例',
    draftPlaceholder: '把准备发的推文粘在这里（边打字边出结果）…',
    prevPostToggle: '对比上一条推文（防内容太像被判刷屏）',
    prevPostPlaceholder: '粘贴你上一条刚发过的推文…',
    charQuotaLabel: '字符额度',
    charOverLimitNote: '（已超普通号 280 上限，蓝 V 可忽略）',
    linkCountLabel: '外链',
    tagCountLabel: '标签',
    mentionCountLabel: '@提及',
    overlapCountLabel: '重复度',
    copyRewriteBtn: '一键复制给 AI 帮我改写',
    pasteToAiHint: '复制后点开粘贴，直接出 2 版改好文案：',
    noRisksFound: '很干净！没有查出容易掉流量的雷区或明显的套话，可以放心发。',
    emptyPreflightHint: '在左边粘贴草稿（或点右上角「填入踩雷示例」），这里会实时标出哪句话伤流量、扣多少分。',
    statusLabels: {
      clear: '可放心发布',
      warn: '容易掉推荐量',
      risk: '高危限流雷区',
    },
    footerLicense: '基于 PolyForm Noncommercial 1.0.0 公开源码：个人及非商用完全免费，禁止商业用途或付费套壳。',
  },
  en: {
    localBadge: 'No Password · No Cookie · Zero Upload',
    heroTitle: 'Free X Shadowban & Reach Check',
    tabCheckup: 'Account Checkup',
    tabPreflight: 'Pre-Flight Check',
    demoBtn: 'View Demo Report',
    viewMyReportBtn: 'View My Report',
    clearBtn: 'Reset',
    editInputsBtn: 'Edit Data',
    sourceSummaryPrefix: 'Loaded',
    sourceChipUth: 'Monthly JSON',
    sourceChipCsv: 'Analytics CSV',
    sourceChipArchive: 'tweets.js',
    sourceChipPaste: 'Pasted Posts',
    sourceChipExternal: 'Search Check',
    dropSectionLabel: 'Import Official X Data (Most Accurate)',
    dropHowTrigger: 'Where to download?',
    dropHelpTitle: 'Where to get these 3 official files (any 1 works):',
    dropHelpItems: [
      {
        tag: '1. Under the Hood .json (Free)',
        desc: 'Shows official backend flags on your account/posts. Requires a 1yr+ old account with 10+ posts in that month (covers last month).',
        url: 'https://x.com/i/jf/under_the_hood',
        urlLabel: 'Download on X',
      },
      {
        tag: '2. Analytics .csv (X Premium)',
        desc: 'Checks whether views truly dropped and measures outbound link loss. Export from X Analytics on Desktop Web.',
        url: 'https://x.com/i/account_analytics',
        urlLabel: 'Open X Analytics',
      },
      {
        tag: '3. Archive tweets.js (Free)',
        desc: 'Audits rapid-posting decay & duplicate posts without Premium. Takes ~24h to prepare; unzip the archive and pick data/tweets.js.',
        url: 'https://x.com/settings/download_your_data',
        urlLabel: 'Request X Archive',
      },
    ],
    dropPrompt: 'Select or drop file (any 1 works)',
    pillUth: 'Under the Hood .json (Free)',
    pillCsv: 'Analytics .csv (Premium)',
    pillArchive: 'tweets.js (Free)',
    removeFile: 'Remove file',
    handleLabel: 'Check if search or replies are hidden',
    toggleChecksBtn: 'Show 4 quick checks',
    hideChecksBtn: 'Hide checks',
    handlePlaceholder: 'Enter X username (e.g. elonmusk)',
    handleInvalid: 'Invalid username: use 1–15 letters, numbers, or underscores.',
    needHandleHint: 'Enter your X username above to generate copyable verification links below.',
    selfCheckWarning:
      'Tip: Do NOT test while logged into your own X account (you can always see yourself). Use "Copy Link" to send to a friend or open from a non-following account. If incognito shows a login prompt, select "Login Prompt" (that is not a ban).',
    replyParentPlaceholder: "Paste the URL of someone else's post you replied to (https://x.com/.../status/...)",
    openLink: 'Open',
    copyLink: 'Copy Link',
    copiedLink: 'Copied',
    googleFallbackBtn: 'Check Google',
    stateShortLabels: {
      clear: 'Visible',
      restricted: 'Hidden / Missing',
      login_wall: 'Login Prompt',
      skipped: 'Not Tested',
    },
    pasteToggleOpen: 'No files? Paste recent posts directly',
    pasteToggleClose: 'Hide paste box',
    step3Placeholder: 'Paste 5–20 recent posts separated by blank lines or --- to check for repetition & spam triggers...',
    errZipFile: 'This is an unextracted .zip archive: please unzip it first, then select data/tweets.js inside.',
    errOversize: 'File exceeds the 35 MB in-browser safety cap. Select only tweets.js, .csv, or .json.',
    errUnrecognized: 'Unrecognized file format: please choose an X Under the Hood (.json), Analytics (.csv), or tweets.js file.',
    toastDemoLoaded: 'Loaded realistic creator demo report',
    toastFileLoaded: 'Parsed locally',
    toastReset: 'Cleared all inputs',
    toastCopied: 'Copied to clipboard',
    printPdfBtn: 'Save PDF',
    copyAiPromptBtn: 'Copy for AI Recovery Plan',
    copiedDone: 'Copied',
    sec2Title: 'What is hurting your reach',
    per1kHeader: 'Out of every 1,000 views, how many actions happen?',
    per1kBeforePrefix: 'Normally',
    viewOriginalPost: 'View post on X',
    viewOriginalPostA: 'View Post ①',
    viewOriginalPostB: 'View Post ②',
    officialAppealBtn: 'Official Appeal Form',
    sec3Title: 'How to fix it (step by step)',
    techDrawerTrigger: 'View underlying statistical data & raw official X label codes',
    techStatsHeading: 'Nonparametric Statistics & Quantile Table',
    techUthHeading: 'Raw Official Under the Hood Label Codes',
    techMethodHeading: 'Methodology & Honest Limitations',
    privacyBadge: 'Emails & phone numbers auto-masked',
    privacyModalTitle: 'Copy to AI for a Custom Action Plan',
    privacyModalDesc: 'Emails and phone numbers are masked automatically. Follow these 2 quick steps:',
    modeSnippets: 'Include flagged post excerpts (Recommended)',
    modeSummaryOnly: 'Summary metrics only (no post text)',
    step1Heading: 'Step 1 · Copy diagnosis summary',
    step1Button: 'Copy Diagnosis Summary',
    step2PasteLabel: 'Step 2 · Open any AI chat and paste',
    toggleRawPromptOpen: 'Preview exact text to copy',
    toggleRawPromptClose: 'Hide text preview',
    closeModal: 'Close',
    preflightTitle: 'Check Draft Before Posting',
    sampleDraftBtn: 'Try risky example',
    draftPlaceholder: 'Paste your draft post here (checked live as you type)...',
    prevPostToggle: 'Compare with previous post (prevent duplicate spam flags)',
    prevPostPlaceholder: 'Paste your last published post...',
    charQuotaLabel: 'X Length',
    charOverLimitNote: '(over 280 free limit)',
    linkCountLabel: 'Links',
    tagCountLabel: 'Tags',
    mentionCountLabel: '@Tags',
    overlapCountLabel: 'Overlap',
    copyRewriteBtn: 'Copy for AI Rewrite',
    pasteToAiHint: 'Paste into any AI for 2 clean drafts:',
    noRisksFound: 'Clean! No reach-hurting triggers or obvious AI filler detected.',
    emptyPreflightHint: 'Paste a draft on the left (or click "Try risky example") to see point deductions and quick fixes.',
    statusLabels: {
      clear: 'Safe to Post',
      warn: 'May Lose Reach',
      risk: 'High Downrank Risk',
    },
    footerLicense: 'Source available under PolyForm Noncommercial 1.0.0: free for noncommercial use; commercial use is prohibited.',
  },
};
