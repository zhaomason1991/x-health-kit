/**
 * Safe client-side parsers & PII redactor for Under the Hood JSON, Analytics CSV, tweets.js, and pasted text.
 * Zero network calls, zero eval(), bounded file sizes, prototype-pollution safe.
 */

import underTheHoodCatalog from '../generated/under-the-hood-labels.json';
import thresholds from '../generated/analysis-thresholds.json';

export type PostType = 'original' | 'reply' | 'repost';

export interface NormalizedPost {
  id: string;
  createdAt: string;
  text: string;
  permalink: string;
  postType: PostType;
  impressions: number;
  likes: number;
  engagements: number;
  bookmarks: number;
  shares: number;
  reposts: number;
  replies: number;
  profileVisits: number;
  detailExpands: number;
  urlClicks: number;
  hasExternalLink: boolean;
  hasMedia: boolean;
  hashtagCount: number;
  mentionCount: number;
  hasImpressions: boolean;
}

export interface DailyOverviewRow {
  id: string;
  createdAt: string;
  impressions: number;
  engagements: number;
  likes: number;
  reposts: number;
  replies: number;
  bookmarks: number;
  profileVisits: number;
}

export interface ParsedCsvBundle {
  sourceType: 'analytics_csv_content' | 'analytics_csv_overview';
  mode: 'content_posts' | 'overview_daily';
  dailyRows: DailyOverviewRow[];
  posts: NormalizedPost[];
}

export interface ParsedArchiveBundle {
  sourceType: 'tweets_js';
  mode: 'archive_posts';
  dailyRows: DailyOverviewRow[];
  posts: NormalizedPost[];
}

export interface LabelMeta {
  severity: string;
  title: { zh: string; en: string };
  meaning: { zh: string; en: string };
  effect?: { zh: string; en: string };
  action: { zh: string; en: string };
}

export interface ParsedUthPostLabel {
  rawLabel: string;
  canonical: string;
  kind: 'post_label' | 'takedown' | 'unknown_official';
  severity: string;
  posts: number;
  totalPostsInMonth: number;
  percentageOfPosts: string;
  countries: string[];
  postIds: string[];
  howToAppeal: string | null;
  appealUrls: string[];
  officialAbout: string;
  officialEffect: string;
  meta: LabelMeta | null;
}

export interface ParsedUthAccountLabel {
  rawLabel: string;
  canonical: string;
  kind: 'account_label' | 'takedown' | 'unknown_official';
  severity: string;
  days: number;
  daysInPeriod: number;
  percentageOfDays: string;
  countries: string[];
  appealUrls: string[];
  officialAbout: string;
  officialEffect: string;
  meta: LabelMeta | null;
}

export interface ParsedUthReport {
  sourceType: 'under_the_hood_json';
  period: { startDate: string; endDate: string };
  generatedAt: string;
  postCount: number;
  accountLabels: ParsedUthAccountLabel[];
  postLabels: ParsedUthPostLabel[];
}

const INTERNAL_X_HOSTS = new Set([
  'x.com',
  'www.x.com',
  'twitter.com',
  'www.twitter.com',
  'pic.twitter.com',
  'mobile.twitter.com',
]);

const HANDLE_RE = /^[A-Za-z0-9_]{1,15}$/;
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,24}/g;
const SECRET_TOKEN_RE =
  /\b(?:sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{16,}|AIza[0-9A-Za-z_-]{20,}|xox[baprs]-[A-Za-z0-9-]{16,})\b/g;
const COOKIE_PAIR_RE = /\b(?:auth_token|ct0|twid)\s*[:=]\s*[^\s,;"']+/gi;
const PHONE_RE =
  /(?<!\d)(?:(?:\+\d{1,3}[\s.-]?)?\(?\d{3}\)?[\s.-]\d{3,4}[\s.-]\d{4}|(?:\+?86[\s.-]?)?1[3-9]\d{9})(?!\d)/g;

export const HTTP_URL_RE = /https?:\/\/[^\s<>()"']+/gi;
export const HASHTAG_RE = /(?:^|\s)#([A-Za-z0-9_\u4e00-\u9fff\u3040-\u30ff]+)/g;
export const MENTION_RE = /(?:^|\s)@([A-Za-z0-9_]{1,15})/g;

export function sanitizeHandle(raw: string): { handle: string; valid: boolean } {
  const trimmed = (raw || '').trim().replace(/^@+/, '').trim();
  if (!trimmed) return { handle: '', valid: true };
  if (!HANDLE_RE.test(trimmed)) return { handle: '', valid: false };
  return { handle: trimmed, valid: true };
}

export function redactPii(text: string, maxChars = 120): string {
  if (!text) return '';
  let cleaned = text.replace(/\s+/g, ' ').trim();
  cleaned = cleaned.replace(SECRET_TOKEN_RE, '[REDACTED_TOKEN]');
  cleaned = cleaned.replace(COOKIE_PAIR_RE, '[REDACTED_CREDENTIAL]');
  cleaned = cleaned.replace(EMAIL_RE, '[REDACTED_EMAIL]');
  cleaned = cleaned.replace(PHONE_RE, '[REDACTED_PHONE]');
  if (maxChars > 0 && cleaned.length > maxChars) {
    return cleaned.slice(0, maxChars - 1).trimEnd() + '…';
  }
  return cleaned;
}

/** Safe JSON.parse reviver stripping __proto__, constructor, prototype keys. */
function safeJsonParse(raw: string): unknown {
  return JSON.parse(raw, (key, value) => {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
      return undefined;
    }
    return value;
  });
}

export function parseIsoOrTwitterDate(raw?: string | null): string | null {
  if (!raw) return null;
  const s = raw.trim();
  if (!s) return null;

  // Match simple YYYY-MM-DD or YYYY-MM-DD HH:MM(:SS) without timezone -> interpret as UTC
  const bareIso = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(s);
  if (bareIso) {
    const [, y, m, d, hh = '00', mm = '00', ss = '00'] = bareIso;
    const ms = Date.UTC(Number(y), Number(m) - 1, Number(d), Number(hh), Number(mm), Number(ss));
    if (!Number.isNaN(ms)) {
      return new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
    }
  }

  const parsed = Date.parse(s);
  if (!Number.isNaN(parsed)) {
    return new Date(parsed).toISOString().replace(/\.\d{3}Z$/, 'Z');
  }
  return null;
}

function safeInt(val: unknown): number {
  if (val === null || val === undefined || typeof val === 'boolean') return 0;
  if (typeof val === 'number') return Number.isFinite(val) ? Math.round(val) : 0;
  const s = String(val).trim().replace(/,/g, '');
  if (!s || s === '-') return 0;
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n) : 0;
}

export function isExternalUrl(urlStr: string): boolean {
  try {
    const u = new URL(urlStr);
    const host = u.hostname.toLowerCase();
    if (!host) return false;
    if (INTERNAL_X_HOSTS.has(host) || host.endsWith('.twitter.com') || host.endsWith('.x.com')) return false;
    if (host === 't.co') return false;
    return true;
  } catch {
    return false;
  }
}

function extractTextSignals(text: string): {
  hashtags: number;
  mentions: number;
  hasNonTcoExt: boolean;
  hasTco: boolean;
} {
  const hashtags = Array.from(text.matchAll(HASHTAG_RE)).length;
  const mentions = Array.from(text.matchAll(MENTION_RE)).length;
  const urls = text.match(HTTP_URL_RE) ?? [];
  const hasNonTcoExt = urls.some((u) => isExternalUrl(u));
  const hasTco = urls.some((u) => u.toLowerCase().includes('t.co/'));
  return { hashtags, mentions, hasNonTcoExt, hasTco };
}

export function classifyPostType(text: string, isReplyFlag = false): PostType {
  const stripped = text.trimStart();
  if (stripped.startsWith('RT @')) return 'repost';
  if (isReplyFlag || stripped.startsWith('@')) return 'reply';
  return 'original';
}

function normalizeLabelCode(code: string): string {
  return code.replace(/_/g, '').toUpperCase();
}

export function parseUnderTheHoodJson(rawText: string): ParsedUthReport {
  if (rawText.length > thresholds.fileLimitsBytes.json) {
    throw new Error('JSON file exceeds 10 MB safety limit.');
  }
  const cleaned = rawText.replace(/^\ufeff/, '').trim();
  let obj = safeJsonParse(cleaned) as Record<string, unknown>;
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    throw new Error('Under the Hood JSON root must be an object.');
  }

  if (typeof obj.reportJson === 'string') {
    obj = safeJsonParse(obj.reportJson) as Record<string, unknown>;
  } else if (obj.data && typeof obj.data === 'object') {
    for (const v of Object.values(obj.data as Record<string, unknown>)) {
      if (v && typeof v === 'object' && typeof (v as Record<string, unknown>).reportJson === 'string') {
        obj = safeJsonParse((v as Record<string, unknown>).reportJson as string) as Record<string, unknown>;
        break;
      }
    }
  }

  const postAliases = underTheHoodCatalog.postLabelAliases as Record<string, string>;
  const postCatalog = underTheHoodCatalog.postLabels as Record<string, LabelMeta>;
  const accountCatalog = underTheHoodCatalog.accountLabels as Record<string, LabelMeta>;
  const takedownCatalog = underTheHoodCatalog.takedowns as Record<string, LabelMeta>;
  const appealUrls = underTheHoodCatalog.appealUrls as Record<string, string>;
  const euCodes = new Set(underTheHoodCatalog.euCountryCodes);

  const normPostMap = new Map<string, string>();
  for (const k of Object.keys(postCatalog)) normPostMap.set(normalizeLabelCode(k), k);
  for (const [aliasK, targetK] of Object.entries(postAliases)) normPostMap.set(normalizeLabelCode(aliasK), targetK);

  const normAcctMap = new Map<string, string>();
  for (const k of Object.keys(accountCatalog)) normAcctMap.set(normalizeLabelCode(k), k);

  const normTakedownMap = new Map<string, string>();
  for (const k of Object.keys(takedownCatalog)) normTakedownMap.set(normalizeLabelCode(k), k);

  const resolveAppeals = (baseKey: string, countries: string[], officialHow: string | null): string[] => {
    const urls: string[] = [];
    if (baseKey === 'Dmca' || baseKey === 'is_dmca' || countries.includes('xy')) {
      if (appealUrls.dmca) urls.push(appealUrls.dmca);
    }
    if (baseKey === 'LegalRequest' && countries.includes('jp') && appealUrls.jp) {
      urls.push(appealUrls.jp);
    }
    if (baseKey === 'BystanderReport') {
      if (countries.includes('gb') && appealUrls.gb) urls.push(appealUrls.gb);
      if (countries.some((c) => euCodes.has(c)) && appealUrls.eu) urls.push(appealUrls.eu);
      if (countries.includes('au') && appealUrls.au) urls.push(appealUrls.au);
      if (countries.includes('br') && appealUrls.br) urls.push(appealUrls.br);
    }
    if (officialHow) {
      const found = officialHow.match(HTTP_URL_RE) ?? [];
      for (const f of found) {
        const cleanU = f.replace(/[).,]+$/, '');
        if (!urls.includes(cleanU)) urls.push(cleanU);
      }
    }
    return urls;
  };

  const periodObj =
    (obj.period && typeof obj.period === 'object' ? (obj.period as Record<string, unknown>) : null) ??
    (obj.reportPeriod && typeof obj.reportPeriod === 'object' ? (obj.reportPeriod as Record<string, unknown>) : {});

  const startDate = String(periodObj.startDate || '');
  const endDate = String(periodObj.endDate || '');
  const summaryObj = obj.summary && typeof obj.summary === 'object' ? (obj.summary as Record<string, unknown>) : {};
  const postCount = safeInt(obj.postCount ?? summaryObj.totalPostsInPeriod);

  const rawPostLabels = Array.isArray(obj.postLabels)
    ? obj.postLabels
    : Array.isArray(obj.postLabelAgg)
      ? obj.postLabelAgg
      : [];

  const takedownRe = /^([A-Za-z_]+)\(([^)]{1,120})\)$/;
  const parsedPostLabels: ParsedUthPostLabel[] = [];

  for (const rawItem of rawPostLabels) {
    if (!rawItem || typeof rawItem !== 'object') continue;
    const item = rawItem as Record<string, unknown>;
    const rawName = String(item.label || '').trim();
    if (!rawName) continue;

    const countries: string[] = Array.isArray(item.countryCodes)
      ? item.countryCodes.map((c) => String(c).trim().toLowerCase()).filter(Boolean)
      : [];
    const m = takedownRe.exec(rawName);
    let baseCandidate = rawName;
    if (m) {
      baseCandidate = m[1];
      for (const c of m[2].split(',').map((x) => x.trim().toLowerCase()).filter(Boolean)) {
        if (!countries.includes(c)) countries.push(c);
      }
    }

    let postsHit = safeInt('posts' in item ? item.posts : item.affectedPostCount);
    if (postsHit === 0 && Array.isArray(item.days)) {
      postsHit = item.days.reduce(
        (acc: number, d: unknown) =>
          acc + (d && typeof d === 'object' ? safeInt((d as Record<string, unknown>).carried) : 0),
        0
      );
    }

    const postIds = Array.isArray(item.postIds)
      ? item.postIds.map((pid) => String(pid)).filter((pid) => /^\d+$/.test(pid))
      : [];
    const officialHow = item.howToAppeal ? String(item.howToAppeal) : null;

    const normCode = normalizeLabelCode(baseCandidate);
    const matchedPost = normPostMap.get(normalizeLabelCode(rawName)) ?? normPostMap.get(normCode);
    const matchedTakedown = normTakedownMap.get(normCode);

    let canonical = rawName;
    let meta: LabelMeta | null = null;
    let kind: ParsedUthPostLabel['kind'] = 'unknown_official';

    if (matchedPost && postCatalog[matchedPost]) {
      canonical = matchedPost;
      meta = postCatalog[matchedPost];
      kind = 'post_label';
    } else if (matchedTakedown && takedownCatalog[matchedTakedown]) {
      canonical = matchedTakedown;
      meta = takedownCatalog[matchedTakedown];
      kind = 'takedown';
    }

    parsedPostLabels.push({
      rawLabel: rawName,
      canonical,
      kind,
      severity: meta ? meta.severity : 'high',
      posts: postsHit,
      totalPostsInMonth: safeInt(item.totalPostsInMonth ?? postCount),
      percentageOfPosts: String(item.percentageOfPosts || ''),
      countries: countries.map((c) => c.toUpperCase()),
      postIds,
      howToAppeal: officialHow,
      appealUrls: resolveAppeals(canonical, countries, officialHow),
      officialAbout: String(item.about || item.description || ''),
      officialEffect: String(item.effect || item.visibilityEffect || ''),
      meta,
    });
  }

  const rawAcctLabels = Array.isArray(obj.accountLabels)
    ? obj.accountLabels
    : Array.isArray(obj.accountLabelAgg)
      ? obj.accountLabelAgg
      : [];

  const parsedAcctLabels: ParsedUthAccountLabel[] = [];
  for (const rawItem of rawAcctLabels) {
    if (!rawItem || typeof rawItem !== 'object') continue;
    const item = rawItem as Record<string, unknown>;
    const rawName = String(item.label || '').trim();
    if (!rawName) continue;

    const countries: string[] = Array.isArray(item.countryCodes)
      ? item.countryCodes.map((c) => String(c).trim().toLowerCase()).filter(Boolean)
      : [];
    const m = takedownRe.exec(rawName);
    let baseCandidate = rawName;
    if (m) {
      baseCandidate = m[1];
      for (const c of m[2].split(',').map((x) => x.trim().toLowerCase()).filter(Boolean)) {
        if (!countries.includes(c)) countries.push(c);
      }
    }

    let daysHit = safeInt('days' in item ? item.days : item.affectedDaysCount);
    if (daysHit === 0 && Array.isArray(item.activeDays)) {
      daysHit = item.activeDays.length;
    }
    if ('affectedDaysCount' in item && daysHit === 0) continue;

    const normCode = normalizeLabelCode(baseCandidate);
    const matchedAcct = normAcctMap.get(normalizeLabelCode(rawName)) ?? normAcctMap.get(normCode);
    const matchedTakedown = normTakedownMap.get(normCode);

    let canonical = rawName;
    let meta: LabelMeta | null = null;
    let kind: ParsedUthAccountLabel['kind'] = 'unknown_official';

    if (matchedAcct && accountCatalog[matchedAcct]) {
      canonical = matchedAcct;
      meta = accountCatalog[matchedAcct];
      kind = 'account_label';
    } else if (matchedTakedown && takedownCatalog[matchedTakedown]) {
      canonical = matchedTakedown;
      meta = takedownCatalog[matchedTakedown];
      kind = 'takedown';
    }

    parsedAcctLabels.push({
      rawLabel: rawName,
      canonical,
      kind,
      severity: meta ? meta.severity : 'critical',
      days: daysHit,
      daysInPeriod: safeInt(item.daysInPeriod ?? item.totalDaysCount ?? 30),
      percentageOfDays: String(item.percentageOfDays || ''),
      countries: countries.map((c) => c.toUpperCase()),
      appealUrls: resolveAppeals(canonical, countries, null),
      officialAbout: String(item.about || item.description || ''),
      officialEffect: String(item.effect || item.visibilityEffect || ''),
      meta,
    });
  }

  return {
    sourceType: 'under_the_hood_json',
    period: { startDate, endDate },
    generatedAt: String(obj.generatedAt || ''),
    postCount,
    accountLabels: parsedAcctLabels,
    postLabels: parsedPostLabels,
  };
}

/** RFC 4180 linear state-machine CSV parser (handles multiline quoted cells & escaped double-quotes). */
export function parseRfc4180Csv(input: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  const n = input.length;

  for (let i = 0; i < n; i++) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < n && input[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (i + 1 < n && input[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  row.push(field);
  rows.push(row);
  return rows.filter((r) => r.some((cell) => cell.trim().length > 0));
}

const CSV_HEADER_ALIASES: Record<string, string[]> = {
  id: ['post id', 'tweet id', 'id', '帖子 id', '推文 id'],
  date: ['date', 'time', 'created at', 'timestamp', '日期', '时间'],
  text: ['post text', 'tweet text', 'text', 'full text', '帖子文本', '推文文本', '正文'],
  link: ['post link', 'tweet permalink', 'permalink', 'url', '帖子链接'],
  impressions: ['impressions', 'views', '曝光量', '展示次数', '浏览量'],
  likes: ['likes', 'favorites', '点赞', '喜欢'],
  engagements: ['engagements', '互动量', '总互动'],
  bookmarks: ['bookmarks', '书签', '收藏'],
  shares: ['shares', '分享'],
  reposts: ['reposts', 'retweets', '转发', '转推'],
  replies: ['replies', '回复'],
  profile_visits: ['profile visits', 'profile clicks', 'user profile clicks', '主页访问', '个人资料点击'],
  detail_expands: ['detail expands', '详情展开', '展开详情'],
  url_clicks: ['url clicks', 'link clicks', '链接点击'],
};

export function parseAnalyticsCsv(rawText: string): ParsedCsvBundle {
  if (rawText.length > thresholds.fileLimitsBytes.csv) {
    throw new Error('CSV file exceeds 10 MB safety limit.');
  }
  const cleaned = rawText.replace(/^\ufeff/, '').trim();
  if (!cleaned) throw new Error('Analytics CSV is empty.');

  const rows = parseRfc4180Csv(cleaned);
  if (rows.length < 2) {
    throw new Error('Analytics CSV must contain a header row and at least one data row.');
  }

  const headers = rows[0].map((h) => h.trim().toLowerCase());
  const colMap: Record<string, number> = {};
  for (const [field, aliases] of Object.entries(CSV_HEADER_ALIASES)) {
    const aliasSet = new Set(aliases);
    for (let idx = 0; idx < headers.length; idx++) {
      if (aliasSet.has(headers[idx]) && !(field in colMap)) {
        colMap[field] = idx;
        break;
      }
    }
  }

  if (!('impressions' in colMap) && !('likes' in colMap) && !('text' in colMap)) {
    throw new Error('Unrecognized CSV columns: expected X Analytics headers (Impressions, Post text, Date).');
  }

  const isContentTable = 'text' in colMap || 'id' in colMap;
  if (!isContentTable) {
    const dailyRows: DailyOverviewRow[] = rows.slice(1).map((r, idx) => {
      const cell = (k: string) => (colMap[k] !== undefined && colMap[k] < r.length ? r[colMap[k]].trim() : '');
      const isoDt = parseIsoOrTwitterDate(cell('date'));
      return {
        id: `day_${idx}`,
        createdAt: isoDt || cell('date'),
        impressions: safeInt(cell('impressions')),
        engagements: safeInt(cell('engagements')),
        likes: safeInt(cell('likes')),
        reposts: safeInt(cell('reposts')),
        replies: safeInt(cell('replies')),
        bookmarks: safeInt(cell('bookmarks')),
        profileVisits: safeInt(cell('profile_visits')),
      };
    });
    return {
      sourceType: 'analytics_csv_overview',
      mode: 'overview_daily',
      dailyRows,
      posts: [],
    };
  }

  const posts: NormalizedPost[] = rows.slice(1).map((r, idx) => {
    const cell = (k: string) => (colMap[k] !== undefined && colMap[k] < r.length ? r[colMap[k]].trim() : '');
    const text = cell('text');
    const link = cell('link');
    let pid = cell('id');
    if (!pid && link) {
      const m = /\/status\/(\d+)/.exec(link);
      if (m) pid = m[1];
    }
    if (!pid) pid = `csv_${idx}`;

    const isoDt = parseIsoOrTwitterDate(cell('date'));
    const sig = extractTextSignals(text);
    const urlClicks = safeInt(cell('url_clicks'));
    const hasExternal = sig.hasNonTcoExt || (sig.hasTco && urlClicks > 0);

    return {
      id: pid,
      createdAt: isoDt || '',
      text,
      permalink: link,
      postType: classifyPostType(text),
      impressions: safeInt(cell('impressions')),
      likes: safeInt(cell('likes')),
      engagements: safeInt(cell('engagements')),
      bookmarks: safeInt(cell('bookmarks')),
      shares: safeInt(cell('shares')),
      reposts: safeInt(cell('reposts')),
      replies: safeInt(cell('replies')),
      profileVisits: safeInt(cell('profile_visits')),
      detailExpands: safeInt(cell('detail_expands')),
      urlClicks,
      hasExternalLink: hasExternal,
      hasMedia: false,
      hashtagCount: sig.hashtags,
      mentionCount: sig.mentions,
      hasImpressions: 'impressions' in colMap,
    };
  });

  return {
    sourceType: 'analytics_csv_content',
    mode: 'content_posts',
    dailyRows: [],
    posts,
  };
}

export function parseTweetsJs(rawText: string): ParsedArchiveBundle {
  if (rawText.length > thresholds.fileLimitsBytes.tweetsJs) {
    throw new Error('tweets.js exceeds 35 MB safety limit.');
  }
  const cleaned = rawText.replace(/^\ufeff/, '').trim();
  let stripped = cleaned.replace(/^\s*window\.YTD\.tweets\.part\d+\s*=\s*/, '').trimEnd();
  if (stripped.endsWith(';')) stripped = stripped.slice(0, -1).trimEnd();

  const arr = safeJsonParse(stripped);
  if (!Array.isArray(arr)) {
    throw new Error('tweets.js payload must decode to a JSON array.');
  }

  const posts: NormalizedPost[] = [];
  for (let idx = 0; idx < arr.length; idx++) {
    const entry = arr[idx];
    const tw =
      entry && typeof entry === 'object' && (entry as Record<string, unknown>).tweet
        ? ((entry as Record<string, unknown>).tweet as Record<string, unknown>)
        : (entry as Record<string, unknown>);
    if (!tw || typeof tw !== 'object') continue;

    const text = String(tw.full_text ?? tw.text ?? '');
    const pid = String(tw.id_str ?? tw.id ?? `arc_${idx}`);
    const isoDt = parseIsoOrTwitterDate(String(tw.created_at || ''));

    const entities = tw.entities && typeof tw.entities === 'object' ? (tw.entities as Record<string, unknown>) : {};
    const urlObjs = Array.isArray(entities.urls) ? entities.urls : [];
    const mediaObjs = Array.isArray(entities.media) ? entities.media : [];
    const hashtagObjs = Array.isArray(entities.hashtags) ? entities.hashtags : [];
    const mentionObjs = Array.isArray(entities.user_mentions) ? entities.user_mentions : [];

    let hasExt = false;
    for (const u of urlObjs) {
      if (u && typeof u === 'object') {
        const expanded = String((u as Record<string, unknown>).expanded_url ?? (u as Record<string, unknown>).url ?? '');
        if (isExternalUrl(expanded)) {
          hasExt = true;
          break;
        }
      }
    }

    const inReplyStatus = String(tw.in_reply_to_status_id_str ?? tw.in_reply_to_status_id ?? '').trim();
    const sig = extractTextSignals(text);

    posts.push({
      id: pid,
      createdAt: isoDt || '',
      text,
      permalink: /^\d+$/.test(pid) ? `https://x.com/i/web/status/${pid}` : '',
      postType: classifyPostType(text, Boolean(inReplyStatus)),
      impressions: 0,
      likes: safeInt(tw.favorite_count),
      engagements: 0,
      bookmarks: 0,
      shares: 0,
      reposts: safeInt(tw.retweet_count),
      replies: 0,
      profileVisits: 0,
      detailExpands: 0,
      urlClicks: 0,
      hasExternalLink: urlObjs.length > 0 ? hasExt : sig.hasNonTcoExt,
      hasMedia: mediaObjs.length > 0,
      hashtagCount: hashtagObjs.length > 0 ? hashtagObjs.length : sig.hashtags,
      mentionCount: mentionObjs.length > 0 ? mentionObjs.length : sig.mentions,
      hasImpressions: false,
    });
  }

  return {
    sourceType: 'tweets_js',
    mode: 'archive_posts',
    dailyRows: [],
    posts,
  };
}

export function parsePastedPosts(rawText: string): NormalizedPost[] {
  const cleaned = (rawText || '').replace(/\r\n/g, '\n').trim();
  if (!cleaned) return [];

  const chunks =
    cleaned.includes('\n\n') || cleaned.includes('\n---')
      ? cleaned.split(/\n(?:\s*---+\s*\n|\s*\n)+/)
      : cleaned.split('\n').filter((line) => line.trim().length > 0);

  return chunks
    .map((c) => c.trim())
    .filter(Boolean)
    .map((text, idx) => {
      const sig = extractTextSignals(text);
      return {
        id: `paste_${idx + 1}`,
        createdAt: '',
        text,
        permalink: '',
        postType: classifyPostType(text),
        impressions: 0,
        likes: 0,
        engagements: 0,
        bookmarks: 0,
        shares: 0,
        reposts: 0,
        replies: 0,
        profileVisits: 0,
        detailExpands: 0,
        urlClicks: 0,
        hasExternalLink: sig.hasNonTcoExt || sig.hasTco,
        hasMedia: false,
        hashtagCount: sig.hashtags,
        mentionCount: sig.mentions,
        hasImpressions: false,
      };
    });
}

export type AutoDetectedDropResult =
  | { kind: 'uth'; data: ParsedUthReport; fileName: string }
  | { kind: 'csv'; data: ParsedCsvBundle; fileName: string }
  | { kind: 'archive'; data: ParsedArchiveBundle; fileName: string };

export function autoDetectAndParseFile(fileName: string, rawText: string): AutoDetectedDropResult {
  const lower = fileName.toLowerCase();
  const trimmed = rawText.replace(/^\ufeff/, '').trimStart();

  if (lower.endsWith('.js') || trimmed.startsWith('window.YTD.tweets')) {
    return { kind: 'archive', data: parseTweetsJs(rawText), fileName };
  }
  if (lower.endsWith('.json') || trimmed.startsWith('{')) {
    return { kind: 'uth', data: parseUnderTheHoodJson(rawText), fileName };
  }
  if (trimmed.startsWith('[')) {
    return { kind: 'archive', data: parseTweetsJs(rawText), fileName };
  }
  return { kind: 'csv', data: parseAnalyticsCsv(rawText), fileName };
}
