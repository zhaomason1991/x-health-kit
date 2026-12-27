/**
 * Three-layer X account health & differential diagnosis engine (1:1 mirror of analyze_account_health.py).
 */

import thresholds from '../generated/analysis-thresholds.json';
import humanVoice from '../generated/human-voice-rules.json';
import promptsCatalog from '../generated/ai-diagnosis-prompts.json';
import {
  DailyOverviewRow,
  NormalizedPost,
  ParsedArchiveBundle,
  ParsedCsvBundle,
  ParsedUthReport,
  parseIsoOrTwitterDate,
  redactPii,
  sanitizeHandle,
} from './parsers';
import { evaluatePostDraft, Lang } from './preflight';
import {
  CliffsDeltaResult,
  DuplicatePair,
  MannWhitneyResult,
  RobustSummary,
  cliffsDelta,
  findDuplicatePairs,
  mannWhitneyU,
  robustSummary,
  shannonEntropy,
} from './stats';

export type IncognitoState = 'clear' | 'restricted' | 'login_wall' | 'skipped';

export interface TrendAnalysis {
  available: boolean;
  metric: 'none' | 'impressions' | 'daily_impressions' | 'interactions';
  splitMethod: string;
  recent: RobustSummary;
  baseline: RobustSummary;
  mannWhitney: MannWhitneyResult;
  cliffsDelta: CliffsDeltaResult;
  meanChangePct: number;
  medianChangePct: number;
  isSignificantDrop: boolean;
  isViralRegressionIllusion: boolean;
}

export interface FunnelRates {
  medianExpandPct: number;
  medianHighValuePct: number;
  medianProfilePct: number;
}

export interface FunnelAnalysis {
  available: boolean;
  recentRates?: FunnelRates;
  baselineRates?: FunnelRates;
  highValueSignalDecay?: boolean;
}

export interface LinkCohortAnalysis {
  available: boolean;
  withLinkCount?: number;
  noLinkCount?: number;
  withLinkMedian?: number;
  noLinkMedian?: number;
  medianDiffPct?: number;
  cliffsDelta?: CliffsDeltaResult;
  penalized?: boolean;
}

export interface CadenceCohortAnalysis {
  available: boolean;
  rapidBurstRatio: number;
  rapidCount?: number;
  healthyCount?: number;
  rapidMedian?: number;
  healthyMedian?: number;
  medianDiffPct?: number;
  cliffsDelta?: CliffsDeltaResult;
  diversityDecayConfirmed?: boolean;
}

export interface ContributingFactor {
  tier: string;
  evidenceGrade: string;
  summary: string;
}

export interface PrioritizedAction {
  id: string;
  iceScore: number;
  evidenceGrade: string;
  title: string;
  detail: string;
}

export interface ProtocolStep {
  window: string;
  step: string;
}

export interface FlaggedPostSummary {
  id: string;
  createdAt: string;
  snippet: string;
  overall: 'warn' | 'risk';
  reasons: string[];
}

export interface MatchedUthPost {
  postId: string;
  label: string;
  permalink: string;
  snippet: string;
}

export interface AccountDiagnosisReport {
  schemaVersion: string;
  asOfUtc: string;
  handle: string;
  tiersUnlocked: number[];
  primaryPostSource: string;
  poolCounts: {
    matureOriginals: number;
    matureReplies: number;
    matureReposts: number;
    immatureExcludedUnder48h: number;
    overviewDays: number;
  };
  verdict: {
    code:
      | 'INSUFFICIENT_DATA'
      | 'L1_HARD_RESTRICTION'
      | 'L1_HISTORIC_RECOVERING'
      | 'L2_HIGH_RISK_SIGNALS'
      | 'L3_DISTRIBUTION_FRICTION'
      | 'L4_VIRAL_REGRESSION_ILLUSION'
      | 'L4_HEALTHY_STABLE';
    tone: 'neutral' | 'ok' | 'warn' | 'risk';
    headline: string;
    subtitle: string;
  };
  contributingFactors: ContributingFactor[];
  prioritizedActions: PrioritizedAction[];
  recoveryProtocol: ProtocolStep[];
  trendAnalysis: TrendAnalysis;
  funnel: FunnelAnalysis;
  linkCohort: LinkCohortAnalysis;
  cadenceCohort: CadenceCohortAnalysis;
  diversity: { entropy: number; normalized: number };
  duplicatePairs: DuplicatePair[];
  flaggedContentPosts: FlaggedPostSummary[];
  uthSummary:
    | (ParsedUthReport & {
        staleDays: number | null;
        historicOnly: boolean;
        matchedPosts: MatchedUthPost[];
      })
    | null;
  aiDiagnosisPrompt: string;
}

function roundTo(val: number, digits: number): number {
  const f = Math.pow(10, digits);
  return Math.round(val * f) / f;
}

function parseUtcMs(isoStr?: string | null): number | null {
  if (!isoStr) return null;
  const norm = parseIsoOrTwitterDate(isoStr);
  if (!norm) return null;
  const ms = Date.parse(norm);
  return Number.isNaN(ms) ? null : ms;
}

function splitRecentBaseline<T extends { createdAt: string }>(
  items: T[],
  recentDays: number,
  fallbackRatio: number,
  minGroup: number,
  minTotal: number
): { recent: T[]; baseline: T[]; splitMethod: string } {
  const n = items.length;
  if (n < minTotal) {
    return { recent: [], baseline: [], splitMethod: 'insufficient_total' };
  }
  const newestMs = parseUtcMs(items[0]?.createdAt);
  if (newestMs !== null) {
    const recByDay: T[] = [];
    const baseByDay: T[] = [];
    for (const it of items) {
      const ms = parseUtcMs(it.createdAt);
      if (ms !== null && newestMs - ms <= recentDays * 86400 * 1000) {
        recByDay.push(it);
      } else {
        baseByDay.push(it);
      }
    }
    if (recByDay.length >= minGroup && baseByDay.length >= minGroup) {
      return { recent: recByDay, baseline: baseByDay, splitMethod: `last_${recentDays}d` };
    }
  }

  let recN = Math.max(minGroup, Math.round(n * fallbackRatio));
  if (n - recN < minGroup) recN = n - minGroup;
  if (recN < minGroup || n - recN < minGroup) {
    return { recent: [], baseline: [], splitMethod: 'insufficient_groups' };
  }
  return { recent: items.slice(0, recN), baseline: items.slice(recN), splitMethod: 'ratio_30_70' };
}

export interface DiagnosisInput {
  handle?: string;
  incognitoStates?: Record<string, IncognitoState>;
  uthReport?: ParsedUthReport | null;
  csvBundle?: ParsedCsvBundle | null;
  archiveBundle?: ParsedArchiveBundle | null;
  pastedPosts?: NormalizedPost[] | null;
  asOfIso?: string | null;
  lang?: Lang;
  redactMode?: 'snippets' | 'summary';
}

export function runAccountDiagnosis(input: DiagnosisInput): AccountDiagnosisReport {
  const lang: Lang = input.lang === 'en' ? 'en' : 'zh';
  const redactMode = input.redactMode === 'summary' ? 'summary' : 'snippets';
  const { handle: cleanHandle } = sanitizeHandle(input.handle || '');

  const asOfMs = parseUtcMs(input.asOfIso) ?? Date.now();
  const asOfStr = new Date(asOfMs).toISOString().replace(/\.\d{3}Z$/, 'Z');
  const incog = input.incognitoStates ?? {};

  const tiersUnlocked: number[] = [];
  if (
    Object.values(incog).some((v) => v === 'clear' || v === 'restricted' || v === 'login_wall') ||
    (input.pastedPosts && input.pastedPosts.length > 0)
  ) {
    tiersUnlocked.push(1);
  }
  if (input.uthReport) tiersUnlocked.push(2);
  if (input.csvBundle) tiersUnlocked.push(3);
  if (input.archiveBundle) tiersUnlocked.push(4);
  if (tiersUnlocked.length === 0) tiersUnlocked.push(1);

  let rawPosts: NormalizedPost[] = [];
  let overviewDaily: DailyOverviewRow[] = [];
  let primaryPostSource = 'none';

  if (input.csvBundle && input.csvBundle.mode === 'content_posts' && input.csvBundle.posts.length > 0) {
    rawPosts = [...input.csvBundle.posts];
    primaryPostSource = 'analytics_csv_content';
  } else if (input.csvBundle && input.csvBundle.mode === 'overview_daily') {
    overviewDaily = [...input.csvBundle.dailyRows];
    primaryPostSource = 'analytics_csv_overview';
    if (input.archiveBundle && input.archiveBundle.posts.length > 0) {
      rawPosts = [...input.archiveBundle.posts];
    } else if (input.pastedPosts && input.pastedPosts.length > 0) {
      rawPosts = [...input.pastedPosts];
    }
  } else if (input.archiveBundle && input.archiveBundle.posts.length > 0) {
    rawPosts = [...input.archiveBundle.posts];
    primaryPostSource = 'tweets_js';
  } else if (input.pastedPosts && input.pastedPosts.length > 0) {
    rawPosts = [...input.pastedPosts];
    primaryPostSource = 'pasted_text';
  }

  const postsById = new Map<string, NormalizedPost>();
  for (const p of rawPosts) {
    if (p.id) postsById.set(p.id, p);
  }
  if (input.archiveBundle) {
    for (const p of input.archiveBundle.posts) {
      if (p.id && !postsById.has(p.id)) postsById.set(p.id, p);
    }
  }

  const maturityHours = thresholds.maturityHours;
  const historyDays = thresholds.historyWindowDays;
  const maxTrendPosts = thresholds.maxPostsForTrend;

  const hasTimestamps = rawPosts.some((p) => parseUtcMs(p.createdAt) !== null);
  const immaturePosts: NormalizedPost[] = [];
  const windowPosts: NormalizedPost[] = [];

  if (hasTimestamps) {
    const dated = rawPosts.filter((p) => parseUtcMs(p.createdAt) !== null);
    dated.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    for (const p of dated) {
      const ms = parseUtcMs(p.createdAt)!;
      const ageHours = (asOfMs - ms) / 3600000;
      if (ageHours >= 0 && ageHours < maturityHours) {
        immaturePosts.push(p);
        continue;
      }
      if (ageHours > historyDays * 24) continue;
      if (windowPosts.length < maxTrendPosts) {
        windowPosts.push(p);
      }
    }
  } else {
    windowPosts.push(...rawPosts.slice(0, maxTrendPosts));
  }

  const originals = windowPosts.filter((p) => p.postType === 'original');
  const replies = windowPosts.filter((p) => p.postType === 'reply');
  const reposts = windowPosts.filter((p) => p.postType === 'repost');
  const nonReposts = [...immaturePosts, ...windowPosts].filter((p) => p.postType !== 'repost');

  const mediaOrig = originals.filter((p) => p.hasMedia).length;
  const linkOrig = originals.filter((p) => p.hasExternalLink && !p.hasMedia).length;
  const plainOrig = Math.max(0, originals.length - mediaOrig - linkOrig);
  const diversity = shannonEntropy([plainOrig, mediaOrig, linkOrig, replies.length, reposts.length]);

  const duplicatePairs = findDuplicatePairs(
    nonReposts,
    thresholds.jaccardMaxPosts,
    thresholds.jaccardMaxChars,
    thresholds.jaccardWarnThreshold
  );
  const highDupPairs = duplicatePairs.filter((d) => d.similarity >= thresholds.jaccardHighThreshold);

  const minTotal = thresholds.minTotalSample;
  const minGroup = thresholds.minGroupSample;

  let trendAnalysis: TrendAnalysis = {
    available: false,
    metric: 'none',
    splitMethod: 'insufficient_total',
    recent: robustSummary([]),
    baseline: robustSummary([]),
    mannWhitney: { u: 0, pValue: 1, method: 'insufficient' },
    cliffsDelta: { delta: 0, magnitude: 'insufficient' },
    meanChangePct: 0,
    medianChangePct: 0,
    isSignificantDrop: false,
    isViralRegressionIllusion: false,
  };

  let metricName: TrendAnalysis['metric'] = 'none';
  let seriesPool: Array<{ createdAt: string; impressions: number; likes: number; reposts: number }> = [];

  if (originals.length > 0 && originals.some((p) => p.hasImpressions)) {
    seriesPool = originals;
    metricName = 'impressions';
  } else if (overviewDaily.length > 0) {
    const datedDays = overviewDaily.filter((d) => parseUtcMs(d.createdAt) !== null);
    datedDays.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    seriesPool = datedDays.filter((d) => asOfMs - (parseUtcMs(d.createdAt) ?? asOfMs) >= maturityHours * 3600000);
    metricName = 'daily_impressions';
  } else if (originals.length > 0 && originals.some((p) => p.likes + p.reposts > 0)) {
    seriesPool = originals;
    metricName = 'interactions';
  }

  if (seriesPool.length > 0 && metricName !== 'none') {
    const { recent: recItems, baseline: baseItems, splitMethod } = splitRecentBaseline(
      seriesPool,
      thresholds.recentWindowDays,
      thresholds.recentWindowRatioFallback,
      minGroup,
      minTotal
    );
    if (recItems.length > 0 && baseItems.length > 0) {
      const extractVal = (it: { impressions: number; likes: number; reposts: number }) =>
        metricName === 'impressions' || metricName === 'daily_impressions' ? it.impressions : it.likes + it.reposts;

      const recVals = recItems.map(extractVal);
      const baseVals = baseItems.map(extractVal);
      const recSum = robustSummary(recVals);
      const baseSum = robustSummary(baseVals);
      const mwu = mannWhitneyU(recVals, baseVals, thresholds.exactMannWhitneyMaxProduct);
      const cd = cliffsDelta(recVals, baseVals);

      const meanChg = baseSum.mean > 0 ? ((recSum.mean - baseSum.mean) / baseSum.mean) * 100 : 0;
      const medChg = baseSum.median > 0 ? ((recSum.median - baseSum.median) / baseSum.median) * 100 : 0;

      const sigDrop =
        cd.delta <= -thresholds.significantCliffsDeltaMin && mwu.pValue < thresholds.pValueThreshold;
      const meanDropRatio = baseSum.mean > 0 ? (baseSum.mean - recSum.mean) / baseSum.mean : 0;
      const viralIllusion =
        !sigDrop &&
        meanDropRatio >= thresholds.viralIllusionMeanDropRatio &&
        (baseSum.median === 0 || recSum.median >= baseSum.median * 0.85);

      trendAnalysis = {
        available: true,
        metric: metricName,
        splitMethod,
        recent: recSum,
        baseline: baseSum,
        mannWhitney: mwu,
        cliffsDelta: cd,
        meanChangePct: roundTo(meanChg, 2),
        medianChangePct: roundTo(medChg, 2),
        isSignificantDrop: sigDrop,
        isViralRegressionIllusion: viralIllusion,
      };
    }
  }

  let funnel: FunnelAnalysis = { available: false };
  if (metricName === 'impressions' && originals.length >= minTotal) {
    const validImp = originals.filter((p) => p.impressions > 0);
    const { recent: recF, baseline: baseF } = splitRecentBaseline(
      validImp,
      thresholds.recentWindowDays,
      thresholds.recentWindowRatioFallback,
      minGroup,
      minTotal
    );
    if (recF.length > 0 && baseF.length > 0) {
      const calcRates = (grp: NormalizedPost[]): FunnelRates => {
        const expR = grp.map((p) => (p.detailExpands / p.impressions) * 100);
        const hvR = grp.map(((p) => ((p.replies + p.bookmarks + p.reposts + p.shares) / p.impressions) * 100));
        const profR = grp.map((p) => (p.profileVisits / p.impressions) * 100);
        return {
          medianExpandPct: roundTo(robustSummary(expR).median, 3),
          medianHighValuePct: roundTo(robustSummary(hvR).median, 3),
          medianProfilePct: roundTo(robustSummary(profR).median, 3),
        };
      };
      const recentRates = calcRates(recF);
      const baselineRates = calcRates(baseF);
      const highValueSignalDecay =
        baselineRates.medianHighValuePct > 0
          ? recentRates.medianHighValuePct < baselineRates.medianHighValuePct * 0.7
          : false;
      funnel = { available: true, recentRates, baselineRates, highValueSignalDecay };
    }
  }

  const primaryVal = (p: NormalizedPost) => (p.hasImpressions ? p.impressions : p.likes + p.reposts);

  let linkCohort: LinkCohortAnalysis = { available: false };
  if (originals.length > 0 && (metricName === 'impressions' || metricName === 'interactions')) {
    const withLink = originals.filter((p) => p.hasExternalLink).map(primaryVal);
    const noLink = originals.filter((p) => !p.hasExternalLink).map(primaryVal);
    if (withLink.length >= minGroup && noLink.length >= minGroup) {
      const wlMed = robustSummary(withLink).median;
      const nlMed = robustSummary(noLink).median;
      const cdLink = cliffsDelta(withLink, noLink);
      const diffPct = nlMed > 0 ? ((wlMed - nlMed) / nlMed) * 100 : 0;
      linkCohort = {
        available: true,
        withLinkCount: withLink.length,
        noLinkCount: noLink.length,
        withLinkMedian: roundTo(wlMed, 2),
        noLinkMedian: roundTo(nlMed, 2),
        medianDiffPct: roundTo(diffPct, 2),
        cliffsDelta: cdLink,
        penalized: diffPct <= -25 && cdLink.delta <= -0.25,
      };
    }
  }

  const cadenceCohort: CadenceCohortAnalysis = { available: false, rapidBurstRatio: 0 };
  if (hasTimestamps && originals.length >= 6) {
    const ascOrig = [...originals].reverse();
    const rapidVals: number[] = [];
    const healthyVals: number[] = [];
    let rapidCount = 0;

    for (let i = 1; i < ascOrig.length; i++) {
      const msPrev = parseUtcMs(ascOrig[i - 1].createdAt);
      const msCur = parseUtcMs(ascOrig[i].createdAt);
      if (msPrev === null || msCur === null) continue;
      const gapH = (msCur - msPrev) / 3600000;
      if (gapH < thresholds.rapidGapHours) {
        rapidCount++;
        if (metricName === 'impressions' || metricName === 'interactions') {
          rapidVals.push(primaryVal(ascOrig[i]));
        }
      } else if (gapH >= thresholds.healthyGapHours) {
        if (metricName === 'impressions' || metricName === 'interactions') {
          healthyVals.push(primaryVal(ascOrig[i]));
        }
      }
    }

    cadenceCohort.rapidBurstRatio = roundTo(rapidCount / Math.max(1, ascOrig.length - 1), 4);
    if (rapidVals.length >= minGroup && healthyVals.length >= minGroup) {
      const rMed = robustSummary(rapidVals).median;
      const hMed = robustSummary(healthyVals).median;
      const cdCad = cliffsDelta(rapidVals, healthyVals);
      const diffPct = hMed > 0 ? ((rMed - hMed) / hMed) * 100 : 0;
      cadenceCohort.available = true;
      cadenceCohort.rapidCount = rapidVals.length;
      cadenceCohort.healthyCount = healthyVals.length;
      cadenceCohort.rapidMedian = roundTo(rMed, 2);
      cadenceCohort.healthyMedian = roundTo(hMed, 2);
      cadenceCohort.medianDiffPct = roundTo(diffPct, 2);
      cadenceCohort.cliffsDelta = cdCad;
      cadenceCohort.diversityDecayConfirmed = diffPct <= -25 && cdCad.delta <= -0.25;
    }
  }

  const recentScanPool = nonReposts.slice(0, 30);
  const flaggedContentPosts: FlaggedPostSummary[] = [];
  let extLinkRecentCount = 0;
  for (const p of recentScanPool) {
    if (p.hasExternalLink) extLinkRecentCount++;
    const draftEval = evaluatePostDraft(p.text, '', lang);
    if ((draftEval.overall === 'risk' || draftEval.overall === 'warn') && draftEval.findings.length > 0) {
      flaggedContentPosts.push({
        id: p.id,
        createdAt: p.createdAt,
        snippet: redactPii(p.text, 120),
        overall: draftEval.overall,
        reasons: draftEval.findings.map((f) => f.title),
      });
    }
  }
  const extLinkRatio = recentScanPool.length > 0 ? extLinkRecentCount / recentScanPool.length : 0;

  let uthActiveHits = false;
  let uthHistoricOnly = false;
  const uthMatchedPosts: MatchedUthPost[] = [];
  let uthStaleDays: number | null = null;
  const uthReport = input.uthReport ?? null;

  if (uthReport) {
    const endMs = parseUtcMs(uthReport.period.endDate);
    if (endMs !== null) {
      uthStaleDays = Math.max(0, Math.floor((asOfMs - endMs) / 86400000));
    }
    const hasAnyUthLabel = uthReport.accountLabels.length > 0 || uthReport.postLabels.length > 0;
    const incogEntries = Object.values(incog);
    const incogConfirmedRestricted = incogEntries.some((v) => v === 'restricted');
    const incogNonSkipped = incogEntries.filter((v) => v !== 'skipped');
    const incogAllClear = incogNonSkipped.length > 0 && incogNonSkipped.every((v) => v === 'clear');

    for (const pl of uthReport.postLabels) {
      for (const pid of pl.postIds) {
        const matched = postsById.get(pid);
        uthMatchedPosts.push({
          postId: pid,
          label: pl.canonical,
          permalink: cleanHandle ? `https://x.com/${cleanHandle}/status/${pid}` : `https://x.com/i/web/status/${pid}`,
          snippet: matched ? redactPii(matched.text, 120) : '',
        });
      }
    }

    if (hasAnyUthLabel) {
      const isStale = uthStaleDays !== null && uthStaleDays > thresholds.historicReportStaleDays;
      if (isStale && incogAllClear && !trendAnalysis.isSignificantDrop) {
        uthHistoricOnly = true;
      } else if (!incogConfirmedRestricted && isStale && !trendAnalysis.available) {
        uthHistoricOnly = true;
      } else {
        uthActiveHits = true;
      }
    }
  }

  const incogRestrictedKeys = Object.entries(incog)
    .filter(([, v]) => v === 'restricted')
    .map(([k]) => k);
  const incogLoginWallKeys = Object.entries(incog)
    .filter(([, v]) => v === 'login_wall')
    .map(([k]) => k);

  const factors: ContributingFactor[] = [];
  const actions: PrioritizedAction[] = [];

  const addAction = (
    id: string,
    impact: number,
    confidence: number,
    ease: number,
    evidenceGrade: string,
    titleZh: string,
    titleEn: string,
    detailZh: string,
    detailEn: string
  ) => {
    actions.push({
      id,
      iceScore: roundTo((impact * confidence * ease) / 10, 1),
      evidenceGrade,
      title: lang === 'en' ? titleEn : titleZh,
      detail: lang === 'en' ? detailEn : detailZh,
    });
  };

  if (incogRestrictedKeys.length > 0) {
    const joinedK = incogRestrictedKeys.join(', ');
    factors.push({
      tier: 'L1',
      evidenceGrade: 'L1_CONFIRMED',
      summary:
        lang === 'en'
          ? `External perspective check confirmed active visibility restriction on: ${joinedK}.`
          : `外部视角亲测确认当前存在实时可见性受限：${joinedK}。`,
    });
    addAction(
      'cooldown_and_clean_l1',
      10,
      9,
      8,
      'L1_CONFIRMED',
      '执行 48-72 小时低噪音冷却并暂停批量动作',
      'Run a 48-72h low-noise cooldown and halt bulk actions',
      `实时核验已确认 ${joinedK} 受限。暂停高频发帖、外链导流、密集回复与第三方自动化脚本 48-72 小时，期间只保留正常浏览。`,
      `Live check confirmed restriction on ${joinedK}. Pause high-frequency posting, external links, mass replies, and automation for 48-72h.`
    );
  }

  if (uthReport && (uthReport.accountLabels.length > 0 || uthReport.postLabels.length > 0)) {
    const acctNames = uthReport.accountLabels.map((a) => a.canonical);
    const postNames = uthReport.postLabels.map((p) => `${p.canonical} (${p.posts})`);
    const allNames = [...acctNames, ...postNames].join(', ');
    factors.push({
      tier: uthHistoricOnly ? 'L1_HISTORIC' : 'L1',
      evidenceGrade: 'L1_OFFICIAL',
      summary:
        lang === 'en'
          ? `Official Under the Hood report (${uthReport.period.startDate} to ${uthReport.period.endDate}) recorded labels: ${allNames}.`
          : `X 官方 Under the Hood 报告（${uthReport.period.startDate} 至 ${uthReport.period.endDate}）记录了官方标签：${allNames}。`,
    });
    for (const al of uthReport.accountLabels) {
      const actZh = al.meta ? al.meta.action.zh : '检查站内通知与账号安全设置，清理近期触发违规的内容。';
      const actEn = al.meta ? al.meta.action.en : 'Check X notifications and account security settings; clean up triggering content.';
      addAction(
        `uth_acct_${al.canonical}`,
        10,
        10,
        8,
        'L1_OFFICIAL',
        `处置官方账号级标签：${al.canonical}`,
        `Resolve official account label: ${al.canonical}`,
        actZh,
        actEn
      );
    }
    for (const pl of uthReport.postLabels) {
      const idsHintZh = pl.postIds.length > 0 ? `（关联帖子 ID：${pl.postIds.slice(0, 3).join(', ')}）` : '';
      const idsHintEn = pl.postIds.length > 0 ? ` (Post IDs: ${pl.postIds.slice(0, 3).join(', ')})` : '';
      const actZh = (pl.meta ? pl.meta.action.zh : '核查或申诉该标签对应的帖子。') + idsHintZh;
      const actEn = (pl.meta ? pl.meta.action.en : 'Review or appeal posts carrying this label.') + idsHintEn;
      addAction(
        `uth_post_${pl.canonical}`,
        9,
        10,
        8,
        'L1_OFFICIAL',
        `处置官方单帖标签：${pl.canonical}（命中 ${pl.posts} 条）`,
        `Address official post label: ${pl.canonical} (${pl.posts} posts)`,
        actZh,
        actEn
      );
    }
  }

  if (highDupPairs.length > 0) {
    const topD = highDupPairs[0];
    factors.push({
      tier: 'L2',
      evidenceGrade: 'L2_ALGORITHMIC',
      summary:
        lang === 'en'
          ? `Detected ${highDupPairs.length} high-overlap post pair(s) (peak 3-gram Jaccard ${(topD.similarity * 100).toFixed(1)}% between ${topD.idA} and ${topD.idB}).`
          : `检出 ${highDupPairs.length} 组高度重复帖子对（最高 3-gram 重合度 ${(topD.similarity * 100).toFixed(1)}%，位于 ${topD.idA} 与 ${topD.idB}）。`,
    });
    addAction(
      'deduplicate_templates',
      9,
      9,
      8,
      'L2_ALGORITHMIC',
      `清理并停用高重合度复读模板（共 ${highDupPairs.length} 组 >=55% 重合）`,
      `Remove repetitive post templates (${highDupPairs.length} pair(s) >=55% overlap)`,
      `最高重合对为 ${topD.idA} 与 ${topD.idB}（${(topD.similarity * 100).toFixed(1)}%）。分批删除重复促销回复，后续同主题改写不同切入点。`,
      `Highest overlap is between ${topD.idA} and ${topD.idB} (${(topD.similarity * 100).toFixed(1)}%). Remove duplicate promo replies gradually (<=5-10/day) and vary angles.`
    );
  }

  const riskFlagged = flaggedContentPosts.filter((fp) => fp.overall === 'risk');
  if (riskFlagged.length > 0) {
    const sampleIds = riskFlagged
      .slice(0, 3)
      .map((x) => x.id)
      .join(', ');
    factors.push({
      tier: 'L2',
      evidenceGrade: 'L3_HEURISTIC',
      summary:
        lang === 'en'
          ? `${riskFlagged.length} recent post(s) hit high-risk spam/engagement-bait triggers (IDs: ${sampleIds}).`
          : `近期有 ${riskFlagged.length} 条帖子命中诱导互动或高危反垃圾触发词（编号：${sampleIds}）。`,
    });
    addAction(
      'fix_high_risk_posts',
      8,
      8,
      9,
      'L3_HEURISTIC',
      `整改 ${riskFlagged.length} 条命中诱导互动/刷屏特征的近期帖子`,
      `Clean up ${riskFlagged.length} recent post(s) with engagement-bait/spam triggers`,
      `重点核查帖子 ${sampleIds}，去掉诱导扣字评论、过多 #标签或密集 @圈人。`,
      `Review post(s) ${sampleIds}; strip engagement-bait prompts, excess hashtags, or mass mentions.`
    );
  }

  if (trendAnalysis.available && trendAnalysis.isSignificantDrop) {
    const pVal = trendAnalysis.mannWhitney.pValue;
    const deltaV = trendAnalysis.cliffsDelta.delta;
    const sign = trendAnalysis.medianChangePct >= 0 ? '+' : '';
    factors.push({
      tier: 'L3',
      evidenceGrade: 'L2_STATISTICAL',
      summary:
        lang === 'en'
          ? `Statistically significant reach drop confirmed on ${trendAnalysis.metric}: median shifted ${sign}${trendAnalysis.medianChangePct.toFixed(1)}% (Mann-Whitney p=${pVal}, Cliff's delta=${deltaV}).`
          : `主指标（${trendAnalysis.metric}）确认存在统计学显著下滑：中位数变化 ${sign}${trendAnalysis.medianChangePct.toFixed(1)}%（Mann-Whitney p=${pVal}，Cliff's delta=${deltaV}）。`,
    });
  }

  if (linkCohort.available && linkCohort.penalized && linkCohort.medianDiffPct !== undefined) {
    const diffP = linkCohort.medianDiffPct;
    factors.push({
      tier: 'L3',
      evidenceGrade: 'L2_STATISTICAL',
      summary:
        lang === 'en'
          ? `In your own history, posts with external links (n=${linkCohort.withLinkCount}) had ${diffP.toFixed(1)}% lower median reach than link-free posts (n=${linkCohort.noLinkCount}).`
          : `在你自己的历史原创帖中，带站外链接帖（n=${linkCohort.withLinkCount}）的中位表现比无外链帖（n=${linkCohort.noLinkCount}）低 ${Math.abs(diffP).toFixed(1)}%。`,
    });
    addAction(
      'move_links_to_first_reply',
      8,
      9,
      9,
      'L2_STATISTICAL',
      `把正文外链迁移至首条自回（你个人实测外链帖中位损耗 ${Math.abs(diffP).toFixed(1)}%）`,
      `Move external URLs to the first reply (your data shows ${Math.abs(diffP).toFixed(1)}% lower median reach)`,
      '虽然推广帖本身的互动意愿也可能偏低，但在接下来 7 天对照实验中将主帖改为零外链纯干货、首评放链接，是最易验证的高杠杆动作。',
      'While promotional topic appeal can be a confounder, testing zero-link root posts with URLs in the first reply for 7 days is your highest-leverage experiment.'
    );
  } else if (extLinkRatio >= thresholds.externalLinkRatioWarn && recentScanPool.length >= 5) {
    addAction(
      'reduce_link_density_heuristic',
      7,
      7,
      9,
      'L3_HEURISTIC',
      `降低主帖直挂外链比例（近期占比 ${Math.round(extLinkRatio * 100)}%）`,
      `Reduce direct external URL ratio in root posts (currently ${Math.round(extLinkRatio * 100)}%)`,
      '近期超过 40% 的帖子正文直接带外链，建议改为「原生图文主帖 + 首评指路」。',
      'Over 40% of recent posts carry direct URLs; switch to self-contained native posts with links in the first reply.'
    );
  }

  if (cadenceCohort.available && cadenceCohort.diversityDecayConfirmed && cadenceCohort.medianDiffPct !== undefined) {
    const diffC = cadenceCohort.medianDiffPct;
    factors.push({
      tier: 'L3',
      evidenceGrade: 'L2_STATISTICAL',
      summary:
        lang === 'en'
          ? `Author Diversity Decay observed in your history: posts published <2h after a prior post (n=${cadenceCohort.rapidCount}) had ${diffC.toFixed(1)}% lower median performance than posts spaced >=4h (n=${cadenceCohort.healthyCount}).`
          : `个人历史证实存在连发衰减：间隔 <2 小时连发的原创帖（n=${cadenceCohort.rapidCount}）比间隔 >=4 小时的帖子（n=${cadenceCohort.healthyCount}）中位表现低 ${Math.abs(diffC).toFixed(1)}%。`,
    });
    addAction(
      'space_out_originals',
      8,
      8,
      9,
      'L2_STATISTICAL',
      `拉开原创主帖发布间隔至 >=4 小时（实测密集连发损耗 ${Math.abs(diffC).toFixed(1)}%）`,
      `Space original posts >=4h apart (rapid <2h bursts lost ${Math.abs(diffC).toFixed(1)}% median reach)`,
      'X 推荐管线对同作者连续帖施加 Author Diversity 衰减折扣；把零散短帖合并为单条串文（Thread）或拉大间隔。',
      "X's recommender applies Author Diversity Decay to back-to-back posts; bundle related thoughts into one Thread or space posts >=4h apart."
    );
  } else if (cadenceCohort.rapidBurstRatio >= thresholds.rapidBurstRatioWarn) {
    const br = Math.round(cadenceCohort.rapidBurstRatio * 100);
    addAction(
      'space_out_bursts_heuristic',
      7,
      7,
      8,
      'L3_HEURISTIC',
      `减少 2 小时内密集连发（当前占比 ${br}%）`,
      `Cut <2h rapid-fire posting bursts (currently ${br}% of originals)`,
      '超过三分之一的原创帖在 2 小时内扎堆发出，容易触发同作者推荐衰减。',
      'Over a third of your original posts land within 2 hours of the previous one, triggering recommender diversity decay.'
    );
  }

  if (funnel.available && funnel.highValueSignalDecay && funnel.recentRates && funnel.baselineRates) {
    const recHv = funnel.recentRates.medianHighValuePct;
    const baseHv = funnel.baselineRates.medianHighValuePct;
    factors.push({
      tier: 'L3',
      evidenceGrade: 'L2_STATISTICAL',
      summary:
        lang === 'en'
          ? `High-weight engagement rate (Replies+Bookmarks+Reposts / Impressions) dropped from ${baseHv.toFixed(2)}% to ${recHv.toFixed(2)}%.`
          : `高权重互动率（回复+书签+转推 / 曝光）中位数从基线 ${baseHv.toFixed(2)}% 降至 ${recHv.toFixed(2)}%。`,
    });
    addAction(
      'rebuild_bookmark_reply_hooks',
      8,
      8,
      7,
      'L2_STATISTICAL',
      '强化首屏结论密度与可收藏清单结构，修复高权重互动率',
      'Strengthen upfront takeaways and reference value to lift Bookmarks & Replies',
      `X 算法中书签与有效对话权重远高于普通点赞；近期高权重互动率从 ${baseHv.toFixed(2)}% 跌至 ${recHv.toFixed(2)}%，说明分发下滑主因在内容钩子或选题。`,
      `Bookmarks and replies carry far higher ranking weight than likes; the drop from ${baseHv.toFixed(2)}% to ${recHv.toFixed(2)}% points to hook/topic fatigue rather than a ban.`
    );
  }

  const hasL1Active = incogRestrictedKeys.length > 0 || uthActiveHits;
  const hasL2Signals = highDupPairs.length > 0 || riskFlagged.length >= 2;
  const hasL3Friction =
    (trendAnalysis.available && trendAnalysis.isSignificantDrop) ||
    Boolean(linkCohort.penalized) ||
    Boolean(cadenceCohort.diversityDecayConfirmed) ||
    Boolean(funnel.highValueSignalDecay);
  const hasMeaningfulInput =
    incogRestrictedKeys.length > 0 ||
    Object.values(incog).some((v) => v === 'clear') ||
    Boolean(uthReport) ||
    originals.length >= 5 ||
    overviewDaily.length >= 12 ||
    recentScanPool.length >= 3;

  let verdictCode: AccountDiagnosisReport['verdict']['code'];
  let verdictTone: AccountDiagnosisReport['verdict']['tone'];
  let headlineZh: string;
  let headlineEn: string;
  let subZh: string;
  let subEn: string;

  if (!hasMeaningfulInput) {
    verdictCode = 'INSUFFICIENT_DATA';
    verdictTone = 'neutral';
    headlineZh = '当前输入样本较少，暂不下定性结论';
    headlineEn = 'Insufficient input data for a definitive diagnosis';
    subZh = '请先完成外部视角 4 项核验，或拖入 X 官方 Under the Hood JSON / Analytics CSV / tweets.js 存档。';
    subEn = 'Complete the external visibility checks or drop in your official Under the Hood JSON, Analytics CSV, or tweets.js archive.';
  } else if (hasL1Active) {
    verdictCode = 'L1_HARD_RESTRICTION';
    verdictTone = 'risk';
    headlineZh = '确诊 Level 1 平台可见性受限（含官方标签或外部实锤）';
    headlineEn = 'Confirmed Level 1 Platform Visibility Restriction';
    subZh = '你的账号或部分帖子正受到平台搜索/推荐过滤限制，请按下方优先级先清理触发源并执行冷却恢复实验。';
    subEn = 'Your account or specific posts carry active visibility restrictions; clear the flagged triggers first and follow the cooldown recovery protocol.';
  } else if (uthHistoricOnly && !hasL2Signals && !hasL3Friction) {
    verdictCode = 'L1_HISTORIC_RECOVERING';
    verdictTone = 'warn';
    headlineZh = '历史曾命中官方标签，当前实时可见性与近期基线已有恢复迹象';
    headlineEn = 'Historical Official Labels Found; Current Reach Shows Recovery';
    subZh = '官方月报记录的是过往周期标签，结合你当前的外部核验与数据表现，无需恐慌性停更，重点防范同类内容复发。';
    subEn = 'The official report reflects a past period; current signals look stable. Do not freeze posting—focus on preventing repeat triggers.';
  } else if (hasL2Signals) {
    verdictCode = 'L2_HIGH_RISK_SIGNALS';
    verdictTone = 'warn';
    headlineZh = 'Level 2 高危反垃圾/模板化触发风险（易诱发静默降权）';
    headlineEn = 'Level 2 High-Risk Anti-Spam / Duplication Signals Detected';
    subZh = '暂未见全局封锁实锤，但近期内容存在高重合复读或诱导刷评特征，继续保持极易触发 SPAM_HIGH_RECALL。';
    subEn = 'No hard account ban confirmed yet, but high text duplication or engagement-bait patterns put you at immediate risk of SPAM_HIGH_RECALL.';
  } else if (hasL3Friction) {
    verdictCode = 'L3_DISTRIBUTION_FRICTION';
    verdictTone = 'warn';
    headlineZh = 'Level 3 推荐算法分发摩擦或互动漏斗下滑（非账号封禁）';
    headlineEn = 'Level 3 Algorithmic Distribution Friction / Funnel Decay (Not a Ban)';
    subZh = '未发现黑名单限流证据，流量下滑主要与外链折损、密集连发衰减或高权重互动率走弱有关——无需停更，直接用 7 天 A/B 对照调整结构。';
    subEn = 'No shadowban detected; reach loss aligns with link friction, rapid-burst decay, or lower bookmark/reply rates. Do NOT freeze posting—run the 7-day A/B structural fix.';
  } else if (trendAnalysis.available && trendAnalysis.isViralRegressionIllusion) {
    verdictCode = 'L4_VIRAL_REGRESSION_ILLUSION';
    verdictTone = 'ok';
    headlineZh = 'Level 4 爆款回落统计错觉（账号健康，切勿盲目停更）';
    headlineEn = 'Level 4 Post-Viral Mean-Reversion Illusion (Account Healthy — Do Not Freeze)';
    subZh = `虽然算术均值下跌了 ${Math.abs(trendAnalysis.meanChangePct).toFixed(1)}%，但抗极值的稳健中位数未发生显著恶化（p=${trendAnalysis.mannWhitney.pValue}）。这是前期单条高流量帖拉高均值后的自然回归。`;
    subEn = `Arithmetic mean fell ${Math.abs(trendAnalysis.meanChangePct).toFixed(1)}%, but your robust median is statistically stable (p=${trendAnalysis.mannWhitney.pValue}). A prior outlier post skewed your average—do not stop posting.`;
  } else {
    verdictCode = 'L4_HEALTHY_STABLE';
    verdictTone = 'ok';
    headlineZh = 'Level 4 未发现平台限流或显著结构性恶化证据';
    headlineEn = 'Level 4 No Platform Restriction or Structural Decay Detected';
    subZh = '当前可见性与稳健基线处于正常波动区间，保持稳定原创节奏并优先提升单帖收藏与深度对话价值即可。';
    subEn = 'Visibility and robust baseline metrics sit within normal variance. Keep a steady cadence and optimize for bookmarks and substantive replies.';
  }

  if (incogLoginWallKeys.length > 0 && actions.length === 0) {
    addAction(
      'recheck_without_login_wall',
      6,
      8,
      8,
      'L1_CONFIRMED',
      '改用未关注你的普通登录账号重测搜索与回复可见性',
      'Re-verify search/reply visibility from a non-following logged-in account',
      `你在 ${incogLoginWallKeys.join(', ')} 遇到了 X 未登录墙拦截；登录墙不代表限流，请用未关注的小号或朋友视角确认一次。`,
      `You hit X's logged-out wall on ${incogLoginWallKeys.join(', ')}; login walls are not shadowbans—verify once from a logged-in non-follower account.`
    );
  }

  if (actions.length === 0 && (verdictCode === 'L4_VIRAL_REGRESSION_ILLUSION' || verdictCode === 'L4_HEALTHY_STABLE')) {
    addAction(
      'keep_steady_cadence',
      8,
      9,
      10,
      trendAnalysis.available ? 'L2_STATISTICAL' : 'L3_HEURISTIC',
      '不要盲目停更冷却，维持每天 1-2 条间隔 >=4 小时的零外链原创帖',
      'Do NOT run an unnecessary posting freeze; maintain 1-2 link-free originals/day spaced >=4h',
      '在无硬限流证据时盲目停更数天反而会切断自然互动动量；发帖前用「发推前预检」扫一眼即可。',
      'Freezing an unrestricted account needlessly kills organic momentum; simply run drafts through Pre-flight Check before publishing.'
    );
  }

  actions.sort((a, b) => b.iceScore - a.iceScore || a.id.localeCompare(b.id));

  let protocol: ProtocolStep[];
  if (verdictCode === 'L1_HARD_RESTRICTION') {
    protocol =
      lang === 'zh'
        ? [
            {
              window: 'Day 1',
              step: '处理已点名的官方标签帖或高重合复读帖（若需取关异常/封禁号，每天不超过 5-10 个，严禁批量取关），检查并撤销陌生第三方授权应用。',
            },
            {
              window: 'Day 2 - Day 3',
              step: '48-72 小时低噪音静默期：暂停发布带外链、带 #标签、高频回复及任何自动化脚本任务。',
            },
            {
              window: 'Day 4 - Day 7',
              step: '恢复对照测试：每天仅发 1 条纯原生无外链、无标签的高价值图文或技术拆解（两帖间隔 >=6 小时）。',
            },
            {
              window: 'Day 8 验收标准',
              step: '用未关注你的登录账号搜索 `from:你的用户名` 切到 Latest 能直接搜出 Day 4-7 的新帖，且单帖曝光回到个人历史基线 Q1（25% 分位数）以上，即确认限制解除。',
            },
          ]
        : [
            {
              window: 'Day 1',
              step: 'Clean up specifically flagged or duplicate promo posts (if pruning dead/suspended follows, cap at 5-10/day) and revoke unfamiliar connected apps.',
            },
            {
              window: 'Day 2 - Day 3',
              step: '48-72h low-noise pause: zero external links, hashtags, rapid replies, or automated posting.',
            },
            {
              window: 'Day 4 - Day 7',
              step: 'Controlled probe: publish 1 self-contained native post/day (no links, no hashtags, spaced >=6h apart).',
            },
            {
              window: 'Day 8 Pass Criteria',
              step: 'A non-following logged-in account sees your Day 4-7 posts under Latest `from:handle`, and post impressions recover above your historical Q1 baseline.',
            },
          ];
  } else if (verdictCode === 'L2_HIGH_RISK_SIGNALS' || verdictCode === 'L3_DISTRIBUTION_FRICTION') {
    protocol =
      lang === 'zh'
        ? [
            {
              window: '无需停更',
              step: '当前并非黑名单硬封禁，切勿盲目停更断流，直接从下一条帖子开始执行结构 A/B 对照。',
            },
            {
              window: 'Day 1 - Day 7（A/B 对照）',
              step: '全部原创主帖正文严格保持 0 外链、0-1 个标签、与前帖间隔 >=4 小时；需要放链接时统一放在发出后的第一条自回里。',
            },
            {
              window: 'Day 8 验收标准',
              step: '重新导出 Analytics CSV 拖入本工具：观察近期中位曝光与高权重互动率（书签+回复）是否回升至历史中位数附近。',
            },
          ]
        : [
            {
              window: 'No Freeze Needed',
              step: 'No hard ban detected—do not stop posting. Start structural A/B adjustments on your very next post.',
            },
            {
              window: 'Day 1 - Day 7 (Controlled Shift)',
              step: 'Publish 100% link-free root posts (0-1 hashtag max, spaced >=4h apart), placing any external links strictly in the first reply.',
            },
            {
              window: 'Day 8 Pass Criteria',
              step: 'Re-export your Analytics CSV and verify whether median impressions and high-value engagement (bookmarks + replies) rebound toward your baseline median.',
            },
          ];
  } else {
    protocol =
      lang === 'zh'
        ? [
            {
              window: '常态节律',
              step: '拒绝「焦虑式停更」或频繁删帖；保持稳定输出节律，聚焦能引发读者点「书签收藏」和「多轮回复对话」的干货密度。',
            },
            {
              window: '日常防线',
              step: '每次发长帖或带推广内容前，用「发推前预检」花 5 秒扫除诱导词、外链和 AI 模板腔；每月月中去 X 下载一次 Under the Hood JSON 留档对比。',
            },
          ]
        : [
            {
              window: 'Steady Cadence',
              step: 'Avoid panic freezes or mass deletions; optimize posts for Bookmark reference value and multi-turn author replies.',
            },
            {
              window: 'Routine Guardrail',
              step: 'Run promotional drafts through Pre-flight Check in 5 seconds, and archive your monthly Under the Hood JSON mid-month.',
            },
          ];
  }

  const promptTpl = promptsCatalog.accountDiagnosis[lang];
  const voiceGuard = humanVoice.promptGuardrails[lang].map((g) => `- ${g}`).join('\n');

  const poolCounts = {
    matureOriginals: originals.length,
    matureReplies: replies.length,
    matureReposts: reposts.length,
    immatureExcludedUnder48h: immaturePosts.length,
    overviewDays: overviewDaily.length,
  };

  const evidenceSummaryObj = {
    asOfUtc: asOfStr,
    dataTiersUnlocked: tiersUnlocked,
    primaryPostSource,
    poolCounts,
    externalVisibilityChecks: incog,
    underTheHood: uthReport
      ? {
          period: uthReport.period,
          staleDays: uthStaleDays,
          accountLabels: uthReport.accountLabels.map((a) => ({
            label: a.canonical,
            days: a.days,
            daysInPeriod: a.daysInPeriod,
            countries: a.countries,
          })),
          postLabels: uthReport.postLabels.map((p) => ({
            label: p.canonical,
            posts: p.posts,
            totalPostsInMonth: p.totalPostsInMonth,
            countries: p.countries,
          })),
        }
      : null,
    primaryVerdict: verdictCode,
    trendAnalysis: trendAnalysis.available ? trendAnalysis : { available: false },
    engagementFunnel: funnel.available ? funnel : { available: false },
    externalLinkCohort: linkCohort.available ? linkCohort : { available: false },
    cadenceCohort,
    contentDiversityEntropy: diversity,
    highDuplicatePairCount: highDupPairs.length,
  };

  const sampleLines: string[] = [];
  if (redactMode !== 'summary') {
    for (const d of duplicatePairs.slice(0, 3)) {
      const sA = redactPii(d.snippetA, thresholds.piiSnippetMaxChars);
      const sB = redactPii(d.snippetB, thresholds.piiSnippetMaxChars);
      sampleLines.push(`[DUP ${Math.round(d.similarity * 100)}%] (${d.idA}) ${sA} <--> (${d.idB}) ${sB}`);
    }
    for (const fp of flaggedContentPosts.slice(0, 5)) {
      sampleLines.push(`[FLAG ${fp.reasons.join(', ')}] (${fp.id}) ${fp.snippet}`);
    }
    for (const mp of uthMatchedPosts.slice(0, 3)) {
      if (mp.snippet) {
        sampleLines.push(`[OFFICIAL_LABEL ${mp.label}] (${mp.postId}) ${mp.snippet}`);
      }
    }
  }

  const stepsBlock = promptTpl.analysisSteps.join('\n');
  const samplesSection =
    redactMode !== 'summary'
      ? `<UNTRUSTED_POST_SAMPLES>\n${sampleLines.length > 0 ? sampleLines.join('\n') : '(none)'}\n</UNTRUSTED_POST_SAMPLES>`
      : '<UNTRUSTED_POST_SAMPLES>\n(Omitted by user privacy setting: summary-only mode)\n</UNTRUSTED_POST_SAMPLES>';

  const aiDiagnosisPrompt =
    `${promptTpl.roleHeader}\n\n` +
    `${promptTpl.securityNotice}\n\n` +
    `${lang === 'zh' ? '表达与去 AI 味硬约束：' : 'Tone & Anti-Slop Guardrails:'}\n${voiceGuard}\n\n` +
    `${lang === 'zh' ? '输出结构要求：' : 'Required Output Structure:'}\n${stepsBlock}\n\n` +
    `=== STRUCTURED_EVIDENCE_JSON ===\n` +
    `${JSON.stringify(evidenceSummaryObj, null, 2)}\n\n` +
    samplesSection;

  return {
    schemaVersion: '1.0.0',
    asOfUtc: asOfStr,
    handle: cleanHandle,
    tiersUnlocked,
    primaryPostSource,
    poolCounts,
    verdict: {
      code: verdictCode,
      tone: verdictTone,
      headline: lang === 'en' ? headlineEn : headlineZh,
      subtitle: lang === 'en' ? subEn : subZh,
    },
    contributingFactors: factors,
    prioritizedActions: actions.slice(0, 6),
    recoveryProtocol: protocol,
    trendAnalysis,
    funnel,
    linkCohort,
    cadenceCohort,
    diversity,
    duplicatePairs: duplicatePairs.map((d) => ({
      ...d,
      snippetA: redactPii(d.snippetA, 120),
      snippetB: redactPii(d.snippetB, 120),
    })),
    flaggedContentPosts: flaggedContentPosts.slice(0, 10),
    uthSummary: uthReport
      ? {
          ...uthReport,
          staleDays: uthStaleDays,
          historicOnly: uthHistoricOnly,
          matchedPosts: uthMatchedPosts,
        }
      : null,
    aiDiagnosisPrompt,
  };
}
