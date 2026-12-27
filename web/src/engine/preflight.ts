/**
 * Pre-flight X post distribution risk & AI-slop evaluator (1:1 numeric parity with check_post_risk.py).
 */

import thresholds from '../generated/analysis-thresholds.json';
import preflightCatalog from '../generated/preflight-rules.json';
import humanVoice from '../generated/human-voice-rules.json';
import promptsCatalog from '../generated/ai-diagnosis-prompts.json';
import { HASHTAG_RE, HTTP_URL_RE, MENTION_RE, isExternalUrl } from './parsers';
import { extractShingles } from './stats';

export type Lang = 'zh' | 'en';

export interface PreflightFinding {
  id: string;
  severity: 'warn' | 'risk';
  evidenceGrade: string;
  deduction: number;
  badge: string;
  title: string;
  detail: string;
  why: string;
  fix: string;
}

export interface PreflightResult {
  overall: 'clear' | 'warn' | 'risk';
  score: number;
  charCount: number;
  xWeightedChars: number;
  findings: PreflightFinding[];
  metrics: {
    hashtags: number;
    mentions: number;
    externalUrls: number;
    similarityToPrevious: number;
    aiSlopHits: number;
  };
  rewritePrompt: string;
}

const EMOJI_RANGE_RE = /[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/gu;
const ALL_CAPS_WORD_RE = /\b[A-Z]{4,}\b/g;
const REPEATED_BANG_RE = /[!！?？]{3,}/;
const SAFE_ACRONYMS = new Set(['HTTP', 'HTTPS', 'JSON', 'HTML', 'CORS', 'API', 'CLI', 'NSFW', 'DMCA', 'GDPR']);
const FORMULAIC_CONTRAST_RE = /不是[^。！？!\n]{1,42}而是|不仅是[^。！？!\n]{1,42}更是/;

/**
 * Official X twitter-text weighted character estimate:
 * - Every HTTP(S) URL counts as a fixed 23 weighted characters.
 * - Code points <= U+10FF (Latin/ASCII) count as 1; CJK, full-width, and emojis count as 2.
 */
export function computeXWeightedLength(raw: string): number {
  if (!raw) return 0;
  let weight = 0;
  const withoutUrls = raw.replace(HTTP_URL_RE, () => {
    weight += 23;
    return '';
  });
  for (const ch of withoutUrls) {
    const cp = ch.codePointAt(0) ?? 0;
    weight += cp <= 0x10ff ? 1 : 2;
  }
  return weight;
}

export function evaluatePostDraft(text: string, previousText = '', lang: Lang = 'zh'): PreflightResult {
  const clean = (text || '').trim();
  if (!clean) {
    return {
      overall: 'clear',
      score: 100,
      charCount: 0,
      xWeightedChars: 0,
      findings: [],
      metrics: { hashtags: 0, mentions: 0, externalUrls: 0, similarityToPrevious: 0, aiSlopHits: 0 },
      rewritePrompt: '',
    };
  }

  const ruleMap = new Map(preflightCatalog.rules.map((r) => [r.id, r]));
  const urls = clean.match(HTTP_URL_RE) ?? [];
  const extUrls = urls.filter((u) => isExternalUrl(u) || u.toLowerCase().includes('t.co/'));
  const hashtags = Array.from(clean.matchAll(HASHTAG_RE));
  const mentions = Array.from(clean.matchAll(MENTION_RE));
  const lowerText = clean.toLowerCase();

  const findings: PreflightFinding[] = [];
  let penalty = 0;

  const addFinding = (
    ruleId: string,
    sevOverride: 'warn' | 'risk' | null,
    detailZh: string,
    detailEn: string,
    weight: number
  ) => {
    const rule = ruleMap.get(ruleId);
    if (!rule) return;
    const sev = (sevOverride ?? rule.severity) as 'warn' | 'risk';
    penalty += weight;
    findings.push({
      id: ruleId,
      severity: sev,
      evidenceGrade: rule.evidenceGrade,
      deduction: weight,
      badge: rule.badge[lang],
      title: rule.title[lang],
      detail: lang === 'en' ? detailEn : detailZh,
      why: rule.why[lang],
      fix: rule.fix[lang],
    });
  };

  if (extUrls.length > 0) {
    const sampleU = extUrls[0].slice(0, 60);
    addFinding(
      'external_link_in_body',
      'warn',
      `正文含有 ${extUrls.length} 条外部链接（${sampleU}）。`,
      `Contains ${extUrls.length} direct external link(s) (${sampleU}).`,
      18
    );
  }

  const baitRule = ruleMap.get('engagement_bait_triggers');
  const matchedBait: string[] = [];
  for (const p of baitRule?.zhPhrases ?? []) {
    if (lowerText.includes(p.toLowerCase())) matchedBait.push(p);
  }
  for (const p of baitRule?.enPhrases ?? []) {
    if (lowerText.includes(p.toLowerCase())) matchedBait.push(p);
  }
  if (matchedBait.length > 0) {
    // Deduplicate overlapping substring phrases (e.g. "评论区扣" & "扣 1" inside "评论区扣 1")
    const uniqueBait = matchedBait.filter(
      (p, idx) => !matchedBait.some((other, j) => j !== idx && other.length > p.length && other.toLowerCase().includes(p.toLowerCase()))
    );
    const displayBait = uniqueBait.length > 0 ? uniqueBait : matchedBait;
    const joined = displayBait.slice(0, 3).join('、');
    addFinding(
      'engagement_bait_triggers',
      'risk',
      `检测到触发词：「${joined}」。`,
      `Matched phrase(s): "${displayBait.slice(0, 3).join('", "')}".`,
      32
    );
  }

  const hCount = hashtags.length;
  if (hCount > thresholds.hashtagRiskCount) {
    addFinding(
      'hashtag_overload',
      'risk',
      `加了 ${hCount} 个 #话题标签（建议最多留 1 个）。`,
      `Uses ${hCount} #hashtags (0–1 recommended).`,
      28
    );
  } else if (hCount > thresholds.hashtagWarnCount) {
    addFinding(
      'hashtag_overload',
      'warn',
      `加了 ${hCount} 个 #话题标签（建议减到 0～1 个）。`,
      `Uses ${hCount} #hashtags (trimming to 0–1 is cleaner).`,
      14
    );
  }

  const mCount = mentions.length;
  if (mCount >= thresholds.mentionRiskCount) {
    addFinding(
      'mass_mentions',
      'risk',
      `同一条帖子里 @ 了 ${mCount} 个账号（建议不超过 2 个）。`,
      `Mentions ${mCount} @accounts in a single post (keep to 1–2 max).`,
      26
    );
  }

  let sim = 0;
  if (previousText.trim()) {
    const s1 = extractShingles(clean);
    const s2 = extractShingles(previousText.trim());
    let inter = 0;
    for (const tok of s1) if (s2.has(tok)) inter++;
    const unionN = s1.size + s2.size - inter;
    if (unionN > 0) sim = Math.round((inter / unionN) * 10000) / 10000;

    if (sim >= thresholds.jaccardHighThreshold) {
      addFinding(
        'duplicate_similarity',
        'risk',
        `与上一条帖子的文字重合度高达 ${Math.round(sim * 100)}%，极易被当成重复刷屏。`,
        `Text overlap with your previous post is ${Math.round(sim * 100)}% (high spam-filter risk).`,
        35
      );
    } else if (sim >= thresholds.jaccardWarnThreshold) {
      addFinding(
        'duplicate_similarity',
        'warn',
        `与上一条帖子的文字重合度为 ${Math.round(sim * 100)}%，建议换个说法。`,
        `Text overlap with your previous post is ${Math.round(sim * 100)}% (consider rephrasing).`,
        18
      );
    }
  }

  const capsWords = (clean.match(ALL_CAPS_WORD_RE) ?? []).filter((w) => !SAFE_ACRONYMS.has(w));
  const emojis = clean.match(EMOJI_RANGE_RE) ?? [];
  const hasBangSpam = REPEATED_BANG_RE.test(clean);
  if (capsWords.length >= 3 || emojis.length >= 6 || hasBangSpam) {
    const reasonsZh: string[] = [];
    const reasonsEn: string[] = [];
    if (capsWords.length >= 3) {
      reasonsZh.push(`${capsWords.length} 处全大写词`);
      reasonsEn.push(`${capsWords.length} ALL-CAPS words`);
    }
    if (emojis.length >= 6) {
      reasonsZh.push(`${emojis.length} 个表情符号`);
      reasonsEn.push(`${emojis.length} emojis`);
    }
    if (hasBangSpam) {
      reasonsZh.push('连续感叹号/问号');
      reasonsEn.push('repeated exclamation/question marks');
    }
    addFinding(
      'shouting_and_symbol_spam',
      'warn',
      `包含：${reasonsZh.join('、')}。`,
      `Contains: ${reasonsEn.join(', ')}.`,
      14
    );
  }

  const slopHits: string[] = [];
  for (const w of humanVoice.zhBannedWords) {
    if (clean.includes(w)) slopHits.push(w);
  }
  for (const w of humanVoice.enBannedWords) {
    const re = new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
    if (re.test(lowerText)) slopHits.push(w);
  }
  for (const opener of humanVoice.enSlopOpeners) {
    if (lowerText.includes(opener)) slopHits.push(opener);
  }
  if ((clean.match(/——/g) ?? []).length >= 2) {
    slopHits.push(lang === 'zh' ? '连续长破折号（——）' : 'repeated em-dashes (——)');
  }
  if (FORMULAIC_CONTRAST_RE.test(clean)) {
    slopHits.push(lang === 'zh' ? '套路句式「不是…而是…」' : 'formulaic contrast pattern');
  }
  for (const tok of ['很多人以为', '大多数人不知道', '你可能会觉得']) {
    if (clean.includes(tok)) slopHits.push(tok);
  }

  if (slopHits.length > 0) {
    const sampleHits = slopHits.slice(0, 4).join('、');
    const sev: 'warn' | 'risk' = slopHits.length < 3 ? 'warn' : 'risk';
    addFinding(
      'ai_slop_tone',
      sev,
      `检出 ${slopHits.length} 处套话痕迹：${sampleHits}。`,
      `Matched ${slopHits.length} filler signal(s): ${slopHits.slice(0, 4).join(', ')}.`,
      sev === 'warn' ? 15 : 24
    );
  }

  const score = Math.max(0, 100 - penalty);
  const hasRisk = findings.some((f) => f.severity === 'risk');
  const hasWarn = findings.some((f) => f.severity === 'warn');
  const overall: PreflightResult['overall'] = hasRisk ? 'risk' : hasWarn ? 'warn' : 'clear';

  const guardrails = humanVoice.promptGuardrails[lang].map((g) => `- ${g}`).join('\n');
  const rewriteIntro = promptsCatalog.postRewrite[lang].instruction;
  const flaggedLines =
    findings.length > 0
      ? findings.map((f) => `- ${f.title}: ${f.detail} -> ${f.fix}`).join('\n')
      : lang === 'en'
        ? '- None (polish clarity only)'
        : '- 未检出硬性降权项（仅做自然顺畅度微调）';

  const draftHeader = lang === 'zh' ? '待改写的推文草稿：' : 'Draft post to rewrite:';
  const rewritePrompt =
    `${rewriteIntro}\n\n` +
    `${lang === 'zh' ? '写作要求：' : 'Style requirements:'}\n${guardrails}\n\n` +
    `${lang === 'zh' ? '需要避开的问题：' : 'Issues to fix:'}\n${flaggedLines}\n\n` +
    `${draftHeader}\n"""\n${clean}\n"""`;

  return {
    overall,
    score,
    charCount: clean.length,
    xWeightedChars: computeXWeightedLength(clean),
    findings,
    metrics: {
      hashtags: hCount,
      mentions: mCount,
      externalUrls: extUrls.length,
      similarityToPrevious: sim,
      aiSlopHits: slopHits.length,
    },
    rewritePrompt,
  };
}
