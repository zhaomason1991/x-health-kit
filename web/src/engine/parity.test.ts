import { describe, expect, it } from 'vitest';
import { runAccountDiagnosis } from './diagnosis';
import { parseAnalyticsCsv, parseTweetsJs, parseUnderTheHoodJson, redactPii } from './parsers';
import { evaluatePostDraft } from './preflight';
import humanVoice from '../generated/human-voice-rules.json';
import { UI_COPY } from '../i18n/copy';
import golden from '../../../tests/fixtures/golden_cases.json';
import pySnap from '../../../tests/fixtures/python_parity_snapshot.json';

describe('x-health-kit TypeScript engine & cross-language parity suite', () => {
  it('detects post-viral mean-reversion illusion and isolates immature / RT / reply pools', () => {
    const csvBundle = parseAnalyticsCsv(golden.viralIllusionCsv);
    const report = runAccountDiagnosis({
      handle: '@demo_creator',
      csvBundle,
      asOfIso: golden.asOfIso,
      lang: 'zh',
    });
    expect(report.poolCounts.immatureExcludedUnder48h).toBe(1);
    expect(report.poolCounts.matureReposts).toBe(1);
    expect(report.poolCounts.matureReplies).toBe(1);
    expect(report.poolCounts.matureOriginals).toBe(12);
    expect(report.verdict.code).toBe('L4_VIRAL_REGRESSION_ILLUSION');
    expect(report.trendAnalysis.isSignificantDrop).toBe(false);
    expect(report.trendAnalysis.isViralRegressionIllusion).toBe(true);
  });

  it('matches exact Mann-Whitney U, Cliffs Delta, link cohort, and funnel decay on frictionDropCsv', () => {
    const csvBundle = parseAnalyticsCsv(golden.frictionDropCsv);
    const report = runAccountDiagnosis({
      handle: 'demo_creator',
      csvBundle,
      asOfIso: golden.asOfIso,
      lang: 'en',
    });
    expect(report.verdict.code).toBe('L3_DISTRIBUTION_FRICTION');
    expect(report.trendAnalysis.mannWhitney.method).toBe('exact_dp');
    expect(report.trendAnalysis.mannWhitney.pValue).toBeLessThan(0.01);
    expect(report.trendAnalysis.cliffsDelta.delta).toBe(-1);
    expect(report.linkCohort.available).toBe(true);
    expect(report.linkCohort.penalized).toBe(true);
    expect(report.funnel.available).toBe(true);
    expect(report.funnel.highValueSignalDecay).toBe(true);
  });

  it('parses Under the Hood labels, EU DSA appeals, and cross-matches postIds', () => {
    const uth = parseUnderTheHoodJson(JSON.stringify(golden.uthActiveJson));
    const csvBundle = parseAnalyticsCsv(golden.frictionDropCsv);
    const report = runAccountDiagnosis({
      handle: 'demo_creator',
      incognitoStates: { search_ban: 'restricted', profile_visibility: 'clear' },
      uthReport: uth,
      csvBundle,
      asOfIso: golden.asOfIso,
      lang: 'zh',
    });
    expect(report.verdict.code).toBe('L1_HARD_RESTRICTION');
    const bystander = uth.postLabels.find((x) => x.canonical === 'BystanderReport');
    expect(bystander?.countries).toContain('DE');
    expect(bystander?.appealUrls).toContain('https://help.x.com/forms/dsa/appeal');
    const matchedIds = report.uthSummary?.matchedPosts.filter((m) => m.snippet).map((m) => m.postId);
    expect(matchedIds).toContain('900102');
    expect(matchedIds).toContain('900108');
  });

  it('does not misclassify native media t.co links in tweets.js as external links', () => {
    const payload =
      'window.YTD.tweets.part0 = ' +
      JSON.stringify([
        {
          tweet: {
            id_str: '501',
            created_at: 'Wed Dec 10 12:00:00 +0000 2026',
            full_text: 'Native photo https://t.co/media123',
            favorite_count: '45',
            retweet_count: '9',
            entities: {
              urls: [{ url: 'https://t.co/media123', expanded_url: 'https://x.com/demo/status/501/photo/1' }],
              media: [{ id_str: '1' }],
            },
          },
        },
      ]);
    const parsed = parseTweetsJs(payload);
    expect(parsed.posts[0].hasExternalLink).toBe(false);
    expect(parsed.posts[0].hasMedia).toBe(true);
    expect(parsed.posts[0].likes).toBe(45);
  });

  it('redacts PII and enforces anti-AI-slop rules across UI copy and preflight', () => {
    const masked = redactPii('Email a@b.co phone 415-555-0199 token sk-1234567890abcdef1234', 200);
    expect(masked).not.toContain('a@b.co');
    expect(masked).not.toContain('415-555-0199');
    expect(masked).not.toContain('sk-123456');

    const res = evaluatePostDraft(
      '很多人以为很难，不是技术不行，而是缺少底层逻辑赋能——评论扣 1 领资料 https://example.com #a #b #c #d #e',
      '',
      'zh'
    );
    expect(res.overall).toBe('risk');

    const zhCopyDump = Object.values(UI_COPY.zh).join('\n');
    for (const bw of humanVoice.zhBannedWords) {
      expect(zhCopyDump).not.toContain(bw);
    }
    const enCopyDump = Object.values(UI_COPY.en).join('\n').toLowerCase();
    for (const ew of humanVoice.enBannedWords) {
      expect(enCopyDump).not.toMatch(new RegExp(`\\b${ew}\\b`, 'i'));
    }
  });

  it('achieves exact numeric parity (<= 1e-6) with Python stdlib engine across all golden snapshots', () => {
    const repViral = runAccountDiagnosis({
      handle: '@demo_creator',
      csvBundle: parseAnalyticsCsv(golden.viralIllusionCsv),
      asOfIso: golden.asOfIso,
      lang: 'zh',
    });
    expect(repViral.verdict.code).toBe(pySnap.viral.verdictCode);
    expect(repViral.poolCounts).toEqual(pySnap.viral.poolCounts);
    expect(repViral.trendAnalysis.recent).toEqual(pySnap.viral.recent);
    expect(repViral.trendAnalysis.baseline).toEqual(pySnap.viral.baseline);
    expect(repViral.trendAnalysis.mannWhitney).toEqual(pySnap.viral.mannWhitney);
    expect(repViral.trendAnalysis.cliffsDelta).toEqual(pySnap.viral.cliffsDelta);
    expect(repViral.trendAnalysis.meanChangePct).toBeCloseTo(pySnap.viral.meanChangePct, 6);
    expect(repViral.trendAnalysis.medianChangePct).toBeCloseTo(pySnap.viral.medianChangePct, 6);

    const repFriction = runAccountDiagnosis({
      handle: 'demo_creator',
      uthReport: parseUnderTheHoodJson(JSON.stringify(golden.uthActiveJson)),
      csvBundle: parseAnalyticsCsv(golden.frictionDropCsv),
      incognitoStates: { search_ban: 'restricted', profile_visibility: 'clear' },
      asOfIso: golden.asOfIso,
      lang: 'en',
    });
    expect(repFriction.verdict.code).toBe(pySnap.friction.verdictCode);
    expect(repFriction.trendAnalysis.recent).toEqual(pySnap.friction.recent);
    expect(repFriction.trendAnalysis.baseline).toEqual(pySnap.friction.baseline);
    expect(repFriction.trendAnalysis.mannWhitney).toEqual(pySnap.friction.mannWhitney);
    expect(repFriction.trendAnalysis.cliffsDelta).toEqual(pySnap.friction.cliffsDelta);
    expect(repFriction.funnel).toEqual(pySnap.friction.funnel);
    expect(repFriction.linkCohort).toEqual(pySnap.friction.linkCohort);
    expect(repFriction.prioritizedActions.map((a) => a.id)).toEqual(pySnap.friction.actionIds);

    const draftSample =
      '很多人以为写代码很难，其实不是技术不行，而是缺少底层逻辑赋能——评论扣 1 领全链路闭环资料 https://example.com/kit #AI #Coding #Growth #SaaS #Tech';
    const prevSample =
      '很多人以为写代码很难，其实不是技术不行，而是缺少底层逻辑赋能，赶紧评论扣 1 领取全链路闭环资料';
    const pf = evaluatePostDraft(draftSample, prevSample, 'zh');
    expect(pf.overall).toBe(pySnap.preflight.overall);
    expect(pf.score).toBe(pySnap.preflight.score);
    expect(pf.metrics).toEqual(pySnap.preflight.metrics);
    expect(pf.findings.map((f) => f.id)).toEqual(pySnap.preflight.findingIds);
  });
});
