/**
 * Plain-language creator presenter: translates rigorous nonparametric & xai-org/x-algorithm
 * diagnostics into an effortlessly readable 3-part report for everyday X creators,
 * with zero factual distortion across Content CSV, Overview Daily CSV, and tweets.js.
 */

import { AccountDiagnosisReport } from './diagnosis';
import { Lang } from './preflight';

export interface PlainQuotedPost {
  postId: string;
  date?: string;
  reasonTag: string;
  snippet: string;
  permalink?: string;
  secondaryPermalink?: string;
}

export interface PlainIssueItem {
  id: string;
  tone: 'risk' | 'warn' | 'ok';
  categoryTag: string;
  title: string;
  explanation: string;
  quotedPosts?: PlainQuotedPost[];
  hiddenCountNote?: string;
  appealUrls?: string[];
}

export interface PlainBarCompare {
  title: string;
  diffBadge?: string;
  diffTone: 'risk' | 'warn' | 'ok' | 'neutral';
  baselineLabel: string;
  baselineValue: number;
  baselineText: string;
  currentLabel: string;
  currentValue: number;
  currentText: string;
}

export interface PlainPer1kStage {
  label: string;
  note?: string;
  baselineText: string;
  recentText: string;
  baselineVal: number;
  recentVal: number;
  dropped: boolean;
}

export interface PlainActionStep {
  stepNumber: string;
  timeTag: string;
  isVerification?: boolean;
  title: string;
  detail: string;
  actionLink?: { label: string; url: string };
}

export interface CreatorPlainView {
  section1: {
    beaconTone: 'ok' | 'warn' | 'risk' | 'neutral';
    statusBadge: string;
    headline: string;
    summary: string;
    metaLine: string;
    filterNote?: string;
  };
  section2: {
    heroReachCompare: PlainBarCompare | null;
    habitCompare: PlainBarCompare | null;
    per1kStages: PlainPer1kStage[];
    issues: PlainIssueItem[];
  };
  section3: {
    steps: PlainActionStep[];
  };
}

function fmtInt(val: number): string {
  return Math.round(val).toLocaleString();
}

function fmtPer1k(pct: number, lang: Lang): { val: number; text: string } {
  const per1k = pct * 10;
  if (per1k > 0 && per1k < 1) {
    const rounded = Math.round(per1k * 10) / 10;
    return { val: rounded, text: lang === 'en' ? `~${rounded}` : `约 ${rounded} 次` };
  }
  const rounded = Math.round(per1k);
  return { val: rounded, text: lang === 'en' ? `~${rounded}` : `约 ${rounded} 次` };
}

function stripCodeFromTitle(rawTitle: string): string {
  return rawTitle.replace(/\s*[（(][A-Za-z0-9_]+[)）]\s*$/, '').trim();
}

function buildPostUrl(handle: string, postId: string): string | undefined {
  if (!/^\d+$/.test(postId)) return undefined;
  return handle ? `https://x.com/${handle}/status/${postId}` : `https://x.com/i/web/status/${postId}`;
}

export function buildCreatorPlainView(report: AccountDiagnosisReport, lang: Lang): CreatorPlainView {
  const { verdict, trendAnalysis, linkCohort, cadenceCohort, funnel, uthSummary } = report;

  /* ==================== SECTION 1: HEALTH VERDICT IN HUMAN LANGUAGE ==================== */
  let statusBadge = '';
  let headline = '';
  let summary = '';

  if (lang === 'zh') {
    switch (verdict.code) {
      case 'L1_HARD_RESTRICTION':
        statusBadge = '正在被限流';
        headline = '你的账号或部分帖子确实处于限流状态';
        summary = '部分内容在陌生人搜索或推荐页里已被过滤隐藏。先按下方点名清理问题帖，再停更 2–3 天让系统冷却，之后恢复发无外链纯原创。';
        break;
      case 'L1_HISTORIC_RECOVERING':
        statusBadge = '历史记录 · 恢复中';
        headline = '上月曾触发过后台限制，目前正在恢复正常';
        summary = '官方月报记录的是上个月的旧账，你目前的实时可见性已经平稳，不用停更，注意别再重复踩同类雷区就行。';
        break;
      case 'L2_HIGH_RISK_SIGNALS':
        statusBadge = '存在刷屏风险';
        headline = '账号还没被封禁，但近期发帖很像重复刷屏';
        summary = '近期存在内容高度雷同或索要评论转发的话术，继续这样发非常容易被系统静默拦出推荐流。';
        break;
      case 'L3_DISTRIBUTION_FRICTION':
        statusBadge = '发帖习惯拖累流量';
        headline = '账号没被平台限流，是发帖方式拉低了推荐量';
        summary = '没有查出黑名单封禁。流量下滑主要是因为正文直挂外部链接、短时间密集连发或读者收藏评论变少——千万别停更，直接改发法即可。';
        break;
      case 'L4_VIRAL_REGRESSION_ILLUSION':
        statusBadge = '账号很健康';
        headline = '账号完全正常（只是爆款之后的自然回落）';
        summary = '你平时的日常流量其实很稳，只是之前出过一条高流量帖子把平均数拉高了，千万别自己吓自己盲目停更。';
        break;
      case 'L4_HEALTHY_STABLE':
        statusBadge = '账号很健康';
        headline = '未发现任何限流或异常掉量迹象';
        summary = '目前搜索可见性与日常表现都在正常范围内，保持稳定更新节奏，多写让人愿意收藏和聊起来的内容即可。';
        break;
      default:
        statusBadge = '待补充数据';
        headline = '再多给一点信息，就能帮你准确定位';
        summary = '请完成至少 2 项外部搜索自查，或导入任意一份 X 官方数据文件。';
    }
  } else {
    switch (verdict.code) {
      case 'L1_HARD_RESTRICTION':
        statusBadge = 'Restricted';
        headline = 'Your account or specific posts are actively restricted';
        summary = 'Some posts are filtered out of search or non-follower feeds. Remove the flagged posts below first, pause posting for 2–3 days to cool down, then resume with clean native posts.';
        break;
      case 'L1_HISTORIC_RECOVERING':
        statusBadge = 'Past Flag · Recovering';
        headline = 'Past platform flags found, but current visibility looks stable';
        summary = 'The official report reflects last month. Your current signals look healthy—no need to stop posting, just avoid repeating those triggers.';
        break;
      case 'L2_HIGH_RISK_SIGNALS':
        statusBadge = 'Spam-Filter Risk';
        headline = 'Not banned yet, but recent posts look repetitive or promotional';
        summary = 'High text repetition or engagement-bait phrases put your next posts at high risk of silent spam filtering.';
        break;
      case 'L3_DISTRIBUTION_FRICTION':
        statusBadge = 'Posting Habit Drag';
        headline = 'No shadowban found—your posting format is hurting reach';
        summary = 'Reach dropped due to direct external links, rapid back-to-back posting, or fewer bookmarks and replies. Do NOT stop posting—adjust your format on the next post.';
        break;
      case 'L4_VIRAL_REGRESSION_ILLUSION':
        statusBadge = 'Healthy Account';
        headline = 'Your account is healthy (normal dip after a past outlier post)';
        summary = 'Your typical post performance is steady—a prior viral hit simply inflated your old average. Keep your normal schedule.';
        break;
      case 'L4_HEALTHY_STABLE':
        statusBadge = 'Healthy Account';
        headline = 'No shadowban or abnormal reach drop detected';
        summary = 'Search visibility and typical post performance look normal. Keep a steady pace and aim for posts worth bookmarking.';
        break;
      default:
        statusBadge = 'More Info Needed';
        headline = 'Add one more check or export file for a clear answer';
        summary = 'Complete the quick search visibility checks or drop in an official X data file.';
    }
  }

  const metaParts: string[] = [];
  if (report.handle) metaParts.push(`@${report.handle}`);
  if (report.poolCounts.matureOriginals > 0) {
    metaParts.push(
      lang === 'en'
        ? `Analyzed ${report.poolCounts.matureOriginals} original posts`
        : `已分析 ${report.poolCounts.matureOriginals} 条原创帖`
    );
  } else if (report.poolCounts.overviewDays > 0) {
    metaParts.push(
      lang === 'en'
        ? `Analyzed ${report.poolCounts.overviewDays} days of traffic`
        : `已分析 ${report.poolCounts.overviewDays} 天浏览数据`
    );
  }
  metaParts.push(report.asOfUtc.slice(0, 10));

  // Only mention non-zero excluded categories so we never print awkward "(0 条)"
  const excludedPartsZh: string[] = [];
  const excludedPartsEn: string[] = [];
  if (report.poolCounts.immatureExcludedUnder48h > 0) {
    excludedPartsZh.push(`刚发未满 2 天的新帖（${report.poolCounts.immatureExcludedUnder48h} 条）`);
    excludedPartsEn.push(`posts under 48h old (${report.poolCounts.immatureExcludedUnder48h})`);
  }
  if (report.poolCounts.matureReposts > 0) {
    excludedPartsZh.push(`纯转发（${report.poolCounts.matureReposts} 条）`);
    excludedPartsEn.push(`pure reposts (${report.poolCounts.matureReposts})`);
  }
  const filterNote =
    excludedPartsZh.length > 0
      ? lang === 'en'
        ? `Automatically excluded ${excludedPartsEn.join(' and ')} so they don't skew your normal baseline.`
        : `已自动排除${excludedPartsZh.join('与')}，防止算偏你平时的真实水平。`
      : undefined;

  /* ==================== SECTION 2A: FACTUALLY EXACT INTEGER COMPARISONS ==================== */
  let heroReachCompare: PlainBarCompare | null = null;
  if (trendAnalysis.available) {
    const baseRound = Math.round(trendAnalysis.baseline.median);
    const recRound = Math.round(trendAnalysis.recent.median);
    const chgRound = Math.round(trendAnalysis.medianChangePct);
    const diffBadge =
      Math.abs(chgRound) < 2
        ? lang === 'en'
          ? 'Steady'
          : '基本持平'
        : `${chgRound > 0 ? '↑ ' : '↓ '}${Math.abs(chgRound)}%`;

    const subjectZh =
      trendAnalysis.metric === 'daily_impressions'
        ? '每日总浏览'
        : trendAnalysis.metric === 'interactions'
          ? '单帖互动'
          : '单帖浏览';
    const subjectEn =
      trendAnalysis.metric === 'daily_impressions'
        ? 'Daily Views'
        : trendAnalysis.metric === 'interactions'
          ? 'Post Interactions'
          : 'Post Views';
    const unitZh = trendAnalysis.metric === 'interactions' ? '次互动' : '次浏览';
    const unitEn = trendAnalysis.metric === 'interactions' ? 'interactions' : 'views';
    const countUnitZh = trendAnalysis.metric === 'daily_impressions' ? '天' : '条帖';
    const countUnitEn = trendAnalysis.metric === 'daily_impressions' ? 'days' : 'posts';

    heroReachCompare = {
      title: lang === 'en' ? `${subjectEn}: Recent vs Normal` : `${subjectZh}：最近 vs 平时`,
      diffBadge,
      diffTone: trendAnalysis.isSignificantDrop ? 'risk' : chgRound <= -15 ? 'warn' : 'ok',
      baselineLabel:
        lang === 'en'
          ? `Normal baseline (${trendAnalysis.baseline.count} ${countUnitEn})`
          : `平时正常水平（${trendAnalysis.baseline.count} ${countUnitZh}）`,
      baselineValue: Math.max(baseRound, 1),
      baselineText: lang === 'en' ? `~${fmtInt(baseRound)} ${unitEn}` : `约 ${fmtInt(baseRound)} ${unitZh}`,
      currentLabel:
        lang === 'en'
          ? `Recent (${trendAnalysis.recent.count} ${countUnitEn})`
          : `最近表现（${trendAnalysis.recent.count} ${countUnitZh}）`,
      currentValue: Math.max(recRound, 0),
      currentText: lang === 'en' ? `~${fmtInt(recRound)} ${unitEn}` : `约 ${fmtInt(recRound)} ${unitZh}`,
    };
  }

  let habitCompare: PlainBarCompare | null = null;
  let habitCompareKind: 'link' | 'cadence' | null = null;
  const habitUnitZh = trendAnalysis.metric === 'interactions' ? '次互动' : '次浏览';
  const habitUnitEn = trendAnalysis.metric === 'interactions' ? 'interactions' : 'views';

  if (linkCohort.available && linkCohort.noLinkMedian !== undefined && linkCohort.withLinkMedian !== undefined) {
    habitCompareKind = 'link';
    const noLinkR = Math.round(linkCohort.noLinkMedian);
    const withLinkR = Math.round(linkCohort.withLinkMedian);
    const diffR = Math.round(linkCohort.medianDiffPct ?? 0);
    habitCompare = {
      title: lang === 'en' ? 'Your Data: No Link vs Direct Link' : '账号实测：无外链 vs 正文直挂',
      diffBadge: diffR <= -5 ? (lang === 'en' ? `${diffR}%` : `少拿 ${Math.abs(diffR)}%`) : undefined,
      diffTone: linkCohort.penalized ? 'risk' : 'neutral',
      baselineLabel:
        lang === 'en'
          ? `Without external links (${linkCohort.noLinkCount} posts)`
          : `不带外部链接的帖子（${linkCohort.noLinkCount} 条）`,
      baselineValue: Math.max(noLinkR, 1),
      baselineText: lang === 'en' ? `~${fmtInt(noLinkR)} ${habitUnitEn}` : `约 ${fmtInt(noLinkR)} ${habitUnitZh}`,
      currentLabel:
        lang === 'en'
          ? `With direct external links (${linkCohort.withLinkCount} posts)`
          : `正文直接放外链的帖子（${linkCohort.withLinkCount} 条）`,
      currentValue: Math.max(withLinkR, 0),
      currentText: lang === 'en' ? `~${fmtInt(withLinkR)} ${habitUnitEn}` : `约 ${fmtInt(withLinkR)} ${habitUnitZh}`,
    };
  } else if (
    cadenceCohort.available &&
    cadenceCohort.healthyMedian !== undefined &&
    cadenceCohort.rapidMedian !== undefined
  ) {
    habitCompareKind = 'cadence';
    const hR = Math.round(cadenceCohort.healthyMedian);
    const rR = Math.round(cadenceCohort.rapidMedian);
    const diffR = Math.round(cadenceCohort.medianDiffPct ?? 0);
    habitCompare = {
      title: lang === 'en' ? 'Your Data: Spaced vs Rapid Burst' : '账号实测：隔开 4h vs 2h 连发',
      diffBadge: diffR <= -5 ? (lang === 'en' ? `${diffR}%` : `少拿 ${Math.abs(diffR)}%`) : undefined,
      diffTone: cadenceCohort.diversityDecayConfirmed ? 'warn' : 'neutral',
      baselineLabel:
        lang === 'en'
          ? `Spaced >=4 hours apart (${cadenceCohort.healthyCount} posts)`
          : `间隔 4 小时以上发布（${cadenceCohort.healthyCount} 条）`,
      baselineValue: Math.max(hR, 1),
      baselineText: lang === 'en' ? `~${fmtInt(hR)} ${habitUnitEn}` : `约 ${fmtInt(hR)} ${habitUnitZh}`,
      currentLabel:
        lang === 'en'
          ? `Posted within 2 hours (${cadenceCohort.rapidCount} posts)`
          : `2 小时内密集连发（${cadenceCohort.rapidCount} 条）`,
      currentValue: Math.max(rR, 0),
      currentText: lang === 'en' ? `~${fmtInt(rR)} ${habitUnitEn}` : `约 ${fmtInt(rR)} ${habitUnitZh}`,
    };
  }

  const per1kStages: PlainPer1kStage[] = [];
  if (funnel.available && funnel.recentRates && funnel.baselineRates) {
    const rawStages = [
      {
        label: lang === 'en' ? 'Clicked to read full post' : '点开看帖子详情',
        rec: funnel.recentRates.medianExpandPct,
        base: funnel.baselineRates.medianExpandPct,
      },
      {
        label: lang === 'en' ? 'Bookmarked, replied, or reposted' : '收藏、评论或转发',
        note: lang === 'en' ? 'Highest weight in X ranking' : '平台最看重这三项，远比点赞管用',
        rec: funnel.recentRates.medianHighValuePct,
        base: funnel.baselineRates.medianHighValuePct,
      },
      {
        label: lang === 'en' ? 'Visited your profile' : '顺着帖子点进你主页',
        rec: funnel.recentRates.medianProfilePct,
        base: funnel.baselineRates.medianProfilePct,
      },
    ];
    for (const st of rawStages) {
      const bFmt = fmtPer1k(st.base, lang);
      const rFmt = fmtPer1k(st.rec, lang);
      per1kStages.push({
        label: st.label,
        note: st.note,
        baselineText: bFmt.text,
        recentText: rFmt.text,
        baselineVal: bFmt.val,
        recentVal: rFmt.val,
        dropped: st.base > 0 && st.rec < st.base * 0.72,
      });
    }
  }

  /* ==================== SECTION 2B: DEDUPLICATED PLAIN ROOT-CAUSE ROWS ==================== */
  const issues: PlainIssueItem[] = [];
  const alreadyQuotedPostIds = new Set<string>();

  // 1. External visibility restrictions
  for (const fac of report.contributingFactors) {
    if (fac.evidenceGrade === 'L1_CONFIRMED') {
      const raw = fac.summary;
      const hitNamesZh: string[] = [];
      const hitNamesEn: string[] = [];
      if (raw.includes('profile_visibility')) {
        hitNamesZh.push('陌生人点进你主页无法正常查看或被敏感警告挡住');
        hitNamesEn.push('Strangers cannot view your profile normally without a warning screen');
      }
      if (raw.includes('search_suggestion')) {
        hitNamesZh.push('搜你名字时，用户列表和搜索下拉框里不显示你的账号');
        hitNamesEn.push('Your profile does not appear in People search or autocomplete');
      }
      if (raw.includes('search_ban')) {
        hitNamesZh.push('陌生人在「最新」搜索栏里搜不到你的新帖');
        hitNamesEn.push('Your recent posts are missing from Latest search for non-followers');
      }
      if (raw.includes('ghost_reply')) {
        hitNamesZh.push('你给别人发的评论被隐藏或压到了最底下的折叠区');
        hitNamesEn.push('Your replies under other posts are hidden or buried under the fold');
      }
      issues.push({
        id: 'live-external-restriction',
        tone: 'risk',
        categoryTag: lang === 'en' ? 'Search / Reply Filter' : '平台可见性过滤',
        title:
          lang === 'en'
            ? hitNamesEn.join('; ') || 'Active search or reply visibility filter confirmed'
            : hitNamesZh.join('；') || '实测确认存在搜索或评论隐藏',
        explanation:
          lang === 'en'
            ? 'Non-followers have trouble discovering you through search or comment threads right now.'
            : '没关注你的陌生人很难通过搜索或别人评论区发现你，需要优先清理问题帖并短暂冷却。',
      });
    }
  }

  // 2. Official Under the Hood Account & Post Labels (aggregate multiple labels per post cleanly)
  if (uthSummary) {
    for (const al of uthSummary.accountLabels) {
      const cleanTitle = al.meta ? stripCodeFromTitle(al.meta.title[lang]) : al.rawLabel;
      issues.push({
        id: `uth-acct-${al.canonical}`,
        tone: uthSummary.historicOnly ? 'warn' : 'risk',
        categoryTag: lang === 'en' ? 'Official X Flag' : 'X 后台官方记录',
        title:
          lang === 'en'
            ? `Account flagged: ${cleanTitle} (${al.days} of ${al.daysInPeriod} days)`
            : `账号被后台标记：${cleanTitle}（当月持续 ${al.days}/${al.daysInPeriod} 天）`,
        explanation: al.meta
          ? `${al.meta.meaning[lang]} ${al.meta.effect ? al.meta.effect[lang] : ''}`.trim()
          : al.officialEffect || al.officialAbout,
        appealUrls: al.appealUrls,
      });
    }

    if (uthSummary.postLabels.length > 0) {
      // Group official post labels cleanly and attach each unique flagged post with ALL labels hit on it
      const postLabelTitlesByPostId = new Map<string, string[]>();
      const allLabelTitles: string[] = [];
      const allAppealUrls: string[] = [];
      const explanations: string[] = [];

      for (const pl of uthSummary.postLabels) {
        const cleanTitle = pl.meta ? stripCodeFromTitle(pl.meta.title[lang]) : pl.rawLabel;
        const regionSuffix =
          pl.countries.length > 0
            ? lang === 'en'
              ? ` (${pl.countries.map((c) => (c === 'xx' ? 'Global' : c.toUpperCase())).join(', ')})`
              : `（${pl.countries.map((c) => (c === 'xx' ? '全球' : c === 'xy' ? '版权' : c.toUpperCase())).join('、')}）`
            : '';
        allLabelTitles.push(`${cleanTitle}${regionSuffix}`);
        for (const pid of pl.postIds) {
          const list = postLabelTitlesByPostId.get(pid) ?? [];
          if (!list.includes(cleanTitle)) list.push(cleanTitle);
          postLabelTitlesByPostId.set(pid, list);
        }
        for (const u of pl.appealUrls) {
          if (!allAppealUrls.includes(u)) allAppealUrls.push(u);
        }
        if (pl.meta) {
          explanations.push(`${cleanTitle}：${pl.meta.effect ? pl.meta.effect[lang] : pl.meta.meaning[lang]}`);
        }
      }

      const uniqueMatchedMap = new Map<string, PlainQuotedPost>();
      for (const m of uthSummary.matchedPosts) {
        alreadyQuotedPostIds.add(m.postId);
        if (!uniqueMatchedMap.has(m.postId)) {
          const hitTags = postLabelTitlesByPostId.get(m.postId) ?? [m.label];
          uniqueMatchedMap.set(m.postId, {
            postId: m.postId,
            reasonTag: hitTags.join(' + '),
            snippet:
              m.snippet || (lang === 'en' ? `Post #${m.postId}` : `帖子 #${m.postId}（同时导入 CSV 或存档可显示原文）`),
            permalink: m.permalink,
          });
        }
      }

      const distinctPostCount = Math.max(
        uniqueMatchedMap.size,
        ...uthSummary.postLabels.map((pl) => pl.posts)
      );

      issues.push({
        id: 'uth-official-posts-combined',
        tone: uthSummary.historicOnly ? 'warn' : 'risk',
        categoryTag: lang === 'en' ? 'Official X Flag' : 'X 后台官方记录',
        title:
          lang === 'en'
            ? `${distinctPostCount} post(s) flagged by X backend: ${allLabelTitles.join(' · ')}`
            : `有 ${distinctPostCount} 条帖子被 X 后台贴了限制标签：${allLabelTitles.join('、')}`,
        explanation: explanations.join(lang === 'en' ? ' ' : ' '),
        quotedPosts: Array.from(uniqueMatchedMap.values()),
        appealUrls: allAppealUrls,
      });
    }
  }

  // 3. Duplicate / repetitive posts (plain wording without confusing 49% Jaccard percentage, link both posts)
  if (report.duplicatePairs.length > 0) {
    const topQuotes: PlainQuotedPost[] = [];
    for (const dp of report.duplicatePairs.slice(0, 2)) {
      alreadyQuotedPostIds.add(dp.idA);
      alreadyQuotedPostIds.add(dp.idB);
      topQuotes.push({
        postId: dp.idA,
        reasonTag: lang === 'en' ? 'Nearly identical wording' : '这两条文案高度雷同',
        snippet: `① ${dp.snippetA}  /  ② ${dp.snippetB}`,
        permalink: buildPostUrl(report.handle, dp.idA),
        secondaryPermalink: buildPostUrl(report.handle, dp.idB),
      });
    }
    issues.push({
      id: 'duplicate-posts',
      tone: 'warn',
      categoryTag: lang === 'en' ? 'Repetition' : '内容重复',
      title:
        lang === 'en'
          ? `${report.duplicatePairs.length} pair(s) of recent posts repeat almost the same wording`
          : `有 ${report.duplicatePairs.length} 组近期帖子文案高度雷同，像复制粘贴刷屏`,
      explanation:
        lang === 'en'
          ? 'Publishing near-identical promo copy back-to-back is one of the fastest ways to trigger X spam filtering.'
          : '连续发差不多的话或反复粘贴同套导流文案，很容易触发系统静默限流。',
      quotedPosts: topQuotes,
    });
  }

  // 4. Additional content-trigger posts NOT already quoted above (eliminates 4x post repetition & dishonest slice counts)
  const extraFlagged = report.flaggedContentPosts.filter((fp) => !alreadyQuotedPostIds.has(fp.id));
  if (extraFlagged.length > 0) {
    const shown = extraFlagged.slice(0, 3);
    const hiddenCount = extraFlagged.length - shown.length;
    issues.push({
      id: 'flagged-content-triggers',
      tone: extraFlagged.some((x) => x.overall === 'risk') ? 'risk' : 'warn',
      categoryTag: lang === 'en' ? 'Post Wording' : '文案触发项',
      title:
        lang === 'en'
          ? `${extraFlagged.length} other recent post(s) carry reach-hurting triggers`
          : `另外还有 ${extraFlagged.length} 条近期帖子踩了掉流量雷区（外链 / 标签过多等）`,
      explanation:
        lang === 'en'
          ? 'These additional posts include outbound links, heavy tags, or bait phrasing that lower recommendation reach.'
          : '除上面已点名的帖子外，下面这几条也带有容易拉低推荐分的元素，后续发帖注意避开：',
      quotedPosts: shown.map((fp) => ({
        postId: fp.id,
        date: fp.createdAt ? fp.createdAt.slice(0, 10) : undefined,
        reasonTag: fp.reasons.slice(0, 2).join(' · '),
        snippet: fp.snippet,
        permalink: buildPostUrl(report.handle, fp.id),
      })),
      hiddenCountNote:
        hiddenCount > 0
          ? lang === 'en'
            ? `Showing the top ${shown.length} examples above (${hiddenCount} more similar posts detected).`
            : `以上展示最典型的 ${shown.length} 条（另有 ${hiddenCount} 条同类问题帖未全部展开）。`
          : undefined,
    });
  }

  // 5. Link or cadence text row ONLY if the visual comparison bar at top isn't already showing that exact insight
  if (
    habitCompareKind !== 'link' &&
    linkCohort.available &&
    linkCohort.penalized &&
    linkCohort.medianDiffPct !== undefined
  ) {
    const loss = Math.round(Math.abs(linkCohort.medianDiffPct));
    issues.push({
      id: 'link-habit-loss',
      tone: 'warn',
      categoryTag: lang === 'en' ? 'Format Habit' : '发帖习惯',
      title:
        lang === 'en'
          ? `Posts with direct external links got ${loss}% less traffic`
          : `在正文直接放外部链接，让你少拿了约 ${loss}% 的浏览量`,
      explanation:
        lang === 'en'
          ? 'Native link-free posts in your history perform dramatically better than posts with outbound links in the main body.'
          : '把外部链接改放到帖子发出后的自己评论区第一条，通常就能明显回升。',
    });
  }

  if (
    habitCompareKind !== 'cadence' &&
    cadenceCohort.available &&
    cadenceCohort.diversityDecayConfirmed &&
    cadenceCohort.medianDiffPct !== undefined
  ) {
    const loss = Math.round(Math.abs(cadenceCohort.medianDiffPct));
    issues.push({
      id: 'cadence-burst-loss',
      tone: 'warn',
      categoryTag: lang === 'en' ? 'Posting Pace' : '发帖频率',
      title:
        lang === 'en'
          ? `Posting again within 2 hours cut reach by ${loss}%`
          : `2 小时内密集连发，单帖流量比平时少了 ${loss}%`,
      explanation:
        lang === 'en'
          ? 'X discounts back-to-back posts from the same author so one account does not flood the feed.'
          : '两条原创帖至少隔开 4 小时发，有长内容用发帖框右下角「+」串成一组一次发完。',
    });
  }

  // Healthy reassurance row if zero issues
  if (issues.length === 0) {
    issues.push({
      id: 'all-clear-signal',
      tone: 'ok',
      categoryTag: lang === 'en' ? 'All Clear' : '体检正常',
      title:
        verdict.code === 'L4_VIRAL_REGRESSION_ILLUSION'
          ? lang === 'en'
            ? 'Your everyday post baseline is steady—no hidden penalty found'
            : '平时单帖表现很稳，没有查出后台限制或刷屏扣分'
          : lang === 'en'
            ? 'Zero visibility blocks, spam flags, or severe format penalties found'
            : '未查出搜索隐藏、后台限制标签或明显的刷屏扣分项',
      explanation:
        verdict.code === 'L4_VIRAL_REGRESSION_ILLUSION'
          ? lang === 'en'
            ? 'When one big post goes viral, the dip afterward feels scary, but your normal post baseline never broke.'
            : '出过大爆款之后看着平均数往下掉很正常，只要平时普通帖子的浏览没塌就完全不用担心。'
          : lang === 'en'
            ? 'Keep focusing on concrete takeaways that make readers pause and hit Bookmark.'
            : '继续保持规律原创，多发让人想点「书签收藏」和在评论区接话的实用内容即可。',
    });
  }

  /* ==================== SECTION 3: CONNECTED 1 -> 2 -> 3 -> PASS RECOVERY STEPPER ==================== */
  const steps: PlainActionStep[] = [];
  const q1Pass =
    trendAnalysis.available && trendAnalysis.baseline.q1 > 0
      ? fmtInt(trendAnalysis.baseline.q1)
      : trendAnalysis.available && trendAnalysis.baseline.median > 0
        ? fmtInt(trendAnalysis.baseline.median * 0.75)
        : null;

  // Dynamically match metric wording across Content CSV / Daily Overview CSV / tweets.js (S-3 & Creator Audit #5)
  const metricTargetZh =
    trendAnalysis.metric === 'daily_impressions'
      ? `每天总浏览量回到约 ${q1Pass} 次以上`
      : trendAnalysis.metric === 'interactions'
        ? `单帖点赞与转发回到约 ${q1Pass} 次以上`
        : `单帖浏览量回到约 ${q1Pass} 次以上`;
  const metricTargetEn =
    trendAnalysis.metric === 'daily_impressions'
      ? `daily views rebound above ~${q1Pass}`
      : trendAnalysis.metric === 'interactions'
        ? `likes + reposts per post rebound above ~${q1Pass}`
        : `views per post rebound above ~${q1Pass}`;

  const latestSearchUrl = report.handle
    ? `https://x.com/search?q=from%3A${encodeURIComponent(report.handle)}&src=typed_query&f=live`
    : undefined;

  if (verdict.code === 'L1_HARD_RESTRICTION') {
    steps.push(
      {
        stepNumber: '1',
        timeTag: lang === 'en' ? 'Step 1 · Today' : '第一步 · 今天先处理',
        title:
          lang === 'en'
            ? 'Delete the flagged or duplicate promo posts listed above'
            : '先删掉上面点名的后台受限帖或重复广告帖（别猛删猛取关）',
        detail:
          lang === 'en'
            ? 'Remove only the flagged posts (cap deletions or unfollows at 5–10 per day so you do not trigger automation alarms), and disconnect unfamiliar third-party apps in X Settings.'
            : '对照上面列出的原帖逐条清理（每天删帖或取关别超过 5–10 个，切忌一口气批量操作），顺手去 X「设置 -> 安全 -> 已连接的应用」关掉陌生插件。',
      },
      {
        stepNumber: '2',
        timeTag: lang === 'en' ? 'Step 2 · Days 2–3' : '第二步 · 接下来 2–3 天',
        title:
          lang === 'en'
            ? 'Pause posting completely for 2–3 days (browse only)'
            : '完全停发新帖 2–3 天，只像正常用户一样刷推看帖',
        detail:
          lang === 'en'
            ? 'For 48–72 hours, do not publish new posts, drop promo links, or mass-reply—just browse normally so X safety filters cool down.'
            : '这 2–3 天先别发新帖、别挂外链、别到处评论，只正常刷主页看帖，让系统的风控警报彻底降下来。',
      },
      {
        stepNumber: '3',
        timeTag: lang === 'en' ? 'Step 3 · Days 4–7' : '第三步 · 第 4–7 天恢复发帖',
        title:
          lang === 'en'
            ? 'Resume with 1 link-free, tag-free original post per day'
            : '恢复发帖：每天发 1 条不带链接、不加标签的纯原创内容',
        detail:
          lang === 'en'
            ? 'Space posts at least 6 hours apart. Whenever you need to share a link later, publish the post first and drop the link in your own first reply.'
            : '两帖至少隔开 6 小时；内容较长时点发帖框右下角「+」串成一组发。以后凡是要放外部链接，统一等帖子发出后贴在自己评论区第一条。',
      },
      {
        stepNumber: '✓',
        isVerification: true,
        timeTag: lang === 'en' ? 'Day 8 · Confirm Recovery' : '第 8 天 · 怎么确认彻底恢复好了',
        title:
          lang === 'en'
            ? q1Pass
              ? `New posts show up in Latest search and ${metricTargetEn}`
              : 'New posts appear in Latest search for non-followers'
            : q1Pass
              ? `陌生人能搜到新帖，且${metricTargetZh}`
              : '陌生人在「最新」搜索里能直接搜出你第 4–7 天发的新帖',
        detail:
          lang === 'en'
            ? 'Ask a friend (or use a logged-in account that does NOT follow you) to check Latest search. Once your new posts show up there and return to your normal floor, the restriction is cleared.'
            : `用没关注你的小号或朋友手机打开「最新」搜索，能看到你这几天发的新帖${
                q1Pass ? `，同时${metricTargetZh}（你以前正常水平的及格线）` : ''
              }，就说明限流已经解除。`,
        actionLink: latestSearchUrl
          ? {
              label: lang === 'en' ? 'Open Latest Search (Non-Follower)' : '打开「最新」搜索验收（用小号）',
              url: latestSearchUrl,
            }
          : undefined,
      }
    );
  } else if (verdict.code === 'L2_HIGH_RISK_SIGNALS' || verdict.code === 'L3_DISTRIBUTION_FRICTION') {
    steps.push(
      {
        stepNumber: '1',
        timeTag: lang === 'en' ? 'Step 1 · Right Away' : '第一步 · 不用停更',
        title:
          lang === 'en'
            ? 'Do NOT stop posting—just change how you format your next post'
            : '千万别停更断流！账号没被封，直接从下一条改发法',
        detail:
          lang === 'en'
            ? 'Stopping for days when you are not shadowbanned only hurts momentum. Clean up any obvious engagement-bait posts listed above and keep your schedule.'
            : '没被限流却盲目停更好几天反而会把自然热度断掉；如果有上面点名的「评论扣 1」或高度重复帖，挑出来删掉即可。',
      },
      {
        stepNumber: '2',
        timeTag: lang === 'en' ? 'Step 2 · Next 7 Days' : '第二步 · 接下来 7 天新发法',
        title:
          lang === 'en'
            ? 'Zero links in main post, max 1 tag, at least 4 hours between posts'
            : '正文不放链接、最多 1 个标签、两条帖子至少隔开 4 小时',
        detail:
          lang === 'en'
            ? 'Put external links in your own first reply after posting, and lead lines 1–2 with concrete takeaways worth bookmarking.'
            : '需要放网址时，先把正文干货发出去，再立刻在自己评论区第一条贴链接；开头前两句直接给结论，吸引读者点书签收藏。',
      },
      {
        stepNumber: '✓',
        isVerification: true,
        timeTag: lang === 'en' ? 'Day 8 · Check Results' : '第 8 天 · 怎么看有没有好转',
        title:
          lang === 'en'
            ? q1Pass
              ? `Check if ${metricTargetEn}`
              : 'Re-import your data after 7 days to compare'
            : q1Pass
              ? `看能否回到及格线：${metricTargetZh}`
              : '连发 7 天后再导出一份数据拖进来对比变化',
        detail:
          lang === 'en'
            ? 'Before publishing each draft this week, paste it into the "Pre-Flight Check" tab at the top to clear hidden triggers in 5 seconds.'
            : '这周每次发帖前，顺手切到顶部的「发推前预检」花 5 秒扫一眼草稿，确保没带降权词再发。',
      }
    );
  } else {
    steps.push(
      {
        stepNumber: '1',
        timeTag: lang === 'en' ? 'Keep Doing This' : '日常保持',
        title:
          lang === 'en'
            ? 'Keep a steady pace (1–2 link-free posts/day, spaced >=4h apart)'
            : '保持每天 1–2 条稳定更新（两帖隔开 4 小时，正文少挂外链）',
        detail:
          lang === 'en'
            ? 'Bookmarks and multi-turn comment replies carry far more recommendation weight on X than casual likes.'
            : '在 X 现在的推荐机制里，读者点「书签收藏」和在评论区跟你来回对话，带来的推荐流量远高于普通点赞。',
      },
      {
        stepNumber: '✓',
        isVerification: true,
        timeTag: lang === 'en' ? '5-Second Habit' : '发前 5 秒防踩雷',
        title:
          lang === 'en'
            ? 'Run promo drafts through Pre-Flight Check & save monthly Under the Hood'
            : '带推广的草稿发前先过一遍「发推前预检」，每月留存一次官方月报',
        detail:
          lang === 'en'
            ? 'Whenever you need to promote a link or resource, test the draft in Pre-Flight Check first so one post does not drag down your account.'
            : '偶尔需要发推广或引流内容时，先在顶部「发推前预检」测一下分数，避免因为一条帖子把整个账号带进限流池。',
      }
    );
  }

  return {
    section1: {
      beaconTone: verdict.tone,
      statusBadge,
      headline,
      summary,
      metaLine: metaParts.join(' · '),
      filterNote,
    },
    section2: {
      heroReachCompare,
      habitCompare,
      per1kStages,
      issues,
    },
    section3: {
      steps,
    },
  };
}
