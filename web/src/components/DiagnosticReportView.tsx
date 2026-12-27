import React, { useMemo } from 'react';
import { motion } from 'motion/react';
import { Check, ExternalLink, Printer, Sparkles } from 'lucide-react';
import { AccountDiagnosisReport } from '../engine/diagnosis';
import { buildCreatorPlainView } from '../engine/plainReport';
import { Lang } from '../engine/preflight';
import { UI_COPY } from '../i18n/copy';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
  Badge,
  Button,
  StatusBeacon,
} from './ui/primitives';
import { Per1kEngagementStrip, PlainReachBarCard } from './viz/DataVisuals';

interface Props {
  report: AccountDiagnosisReport;
  lang: Lang;
  onOpenPromptModal: () => void;
}

const EASE_OUT: [number, number, number, number] = [0.23, 1, 0.32, 1];

export const DiagnosticReportView: React.FC<Props> = ({ report, lang, onOpenPromptModal }) => {
  const t = UI_COPY[lang];
  const plain = useMemo(() => buildCreatorPlainView(report, lang), [report, lang]);
  const { trendAnalysis, uthSummary } = report;

  const badgeTone = plain.section1.beaconTone === 'neutral' ? 'neutral' : plain.section1.beaconTone;

  return (
    <motion.section
      data-motion-block=""
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: EASE_OUT }}
      className="space-y-4 print-full-width"
      aria-label="Diagnostic Report"
    >
      {/* ==================== L1 UNIFIED DOUBLE-BEZEL MONOLITH REPORT POD ==================== */}
      <div className="bezel-shell">
        <div className="bezel-core divide-y divide-[var(--border-subtle)]">
          {/* ---------- SECTION ①: IS MY ACCOUNT HEALTHY? ---------- */}
          <div className="p-5 sm:p-8 space-y-4">
            <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
              <div className="space-y-2.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBeacon tone={plain.section1.beaconTone} />
                  <Badge tone={badgeTone}>{plain.section1.statusBadge}</Badge>
                  <span className="text-xs font-tabular text-[var(--text-muted)]">{plain.section1.metaLine}</span>
                </div>

                <h2 className="font-display text-xl sm:text-2xl font-semibold tracking-tight leading-snug text-[var(--text-primary)]">
                  {plain.section1.headline}
                </h2>
                <p className="text-sm text-[var(--text-secondary)] leading-relaxed max-w-[60ch]">
                  {plain.section1.summary}
                </p>
                {plain.section1.filterNote && (
                  <p className="text-xs text-[var(--text-muted)] leading-relaxed pt-0.5">{plain.section1.filterNote}</p>
                )}
              </div>

              {/* Primary CTA first on H5 (order-1), right-aligned beside Save PDF on Desktop */}
              <div className="flex items-center gap-2 shrink-0 no-print">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={onOpenPromptModal}
                  className="order-1 sm:order-2 flex-1 sm:flex-none"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{t.copyAiPromptBtn}</span>
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => window.print()}
                  className="order-2 sm:order-1 shrink-0"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>{t.printPdfBtn}</span>
                </Button>
              </div>
            </div>
          </div>

          {/* ---------- SECTION ②: WHAT SPECIFICALLY IS WRONG? ---------- */}
          <div className="p-5 sm:p-8 space-y-6">
            <h3 className="text-sm font-semibold tracking-tight text-[var(--text-primary)]">{t.sec2Title}</h3>

            {/* Visual Before/After Comparisons (Aligned headers + independent per-card per-1k scale) */}
            {(plain.section2.heroReachCompare ||
              plain.section2.habitCompare ||
              plain.section2.per1kStages.length > 0) && (
              <div className="space-y-3.5">
                {plain.section2.heroReachCompare && plain.section2.habitCompare ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 items-stretch">
                    <PlainReachBarCard data={plain.section2.heroReachCompare} featured />
                    <PlainReachBarCard data={plain.section2.habitCompare} featured />
                  </div>
                ) : (
                  <>
                    {plain.section2.heroReachCompare && (
                      <PlainReachBarCard data={plain.section2.heroReachCompare} featured />
                    )}
                    {plain.section2.habitCompare && (
                      <PlainReachBarCard data={plain.section2.habitCompare} featured />
                    )}
                  </>
                )}

                {plain.section2.per1kStages.length > 0 && (
                  <Per1kEngagementStrip
                    title={t.per1kHeader}
                    beforePrefix={t.per1kBeforePrefix}
                    stages={plain.section2.per1kStages}
                  />
                )}
              </div>
            )}

            {/* Linear-Style Deduplicated Issue Rows (Badge anchored to Title row, internal rounded quote accent) */}
            <div className="divide-y divide-[var(--border-subtle)]">
              {plain.section2.issues.map((issue) => {
                const dotColor =
                  issue.tone === 'risk'
                    ? 'var(--bar-risk)'
                    : issue.tone === 'warn'
                      ? 'var(--bar-warn)'
                      : 'var(--bar-ok)';

                return (
                  <div key={issue.id} className="py-4 first:pt-1 last:pb-1 space-y-3">
                    <div className="flex items-start gap-2.5">
                      <span
                        aria-hidden="true"
                        className="w-2 h-2 rounded-full mt-2 shrink-0"
                        style={{ backgroundColor: dotColor }}
                      />
                      <div className="space-y-1.5 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-sm font-semibold text-[var(--text-primary)] leading-snug">
                            {issue.title}
                          </div>
                          <Badge tone="neutral" className="shrink-0">
                            {issue.categoryTag}
                          </Badge>
                        </div>
                        <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed max-w-[64ch]">
                          {issue.explanation}
                        </p>
                      </div>
                    </div>

                    {issue.quotedPosts && issue.quotedPosts.length > 0 && (
                      <div className="pl-4.5 space-y-2">
                        {issue.quotedPosts.map((qp, qIdx) => (
                          <div
                            key={`${issue.id}-${qp.postId}-${qIdx}`}
                            className="inset-groove p-3 flex items-stretch gap-3 text-xs"
                          >
                            {/* Clean internal vertical rail (no curved fingernail corner artifact on 12px radius) */}
                            <span
                              aria-hidden="true"
                              className="w-[3px] rounded-full bg-[var(--border-strong)] shrink-0"
                            />
                            <div className="flex-1 min-w-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                              <div className="space-y-0.5 min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-semibold text-[var(--text-primary)]">{qp.reasonTag}</span>
                                  {qp.date && <span className="font-tabular text-[var(--text-muted)]">{qp.date}</span>}
                                </div>
                                <p className="text-[var(--text-secondary)] break-words leading-relaxed">{qp.snippet}</p>
                              </div>

                              {(qp.permalink || qp.secondaryPermalink) && (
                                <div className="flex flex-wrap items-center gap-1.5 shrink-0 self-start sm:self-center no-print">
                                  {qp.permalink && (
                                    <a
                                      href={qp.permalink}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="press-scale h-9 sm:h-8 px-2.5 inline-flex items-center gap-1 rounded-lg btn-tactile-outline hover-surface text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
                                    >
                                      <span>{qp.secondaryPermalink ? t.viewOriginalPostA : t.viewOriginalPost}</span>
                                      <ExternalLink className="w-3 h-3 text-[var(--text-muted)]" />
                                    </a>
                                  )}
                                  {qp.secondaryPermalink && (
                                    <a
                                      href={qp.secondaryPermalink}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="press-scale h-9 sm:h-8 px-2.5 inline-flex items-center gap-1 rounded-lg btn-tactile-outline hover-surface text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
                                    >
                                      <span>{t.viewOriginalPostB}</span>
                                      <ExternalLink className="w-3 h-3 text-[var(--text-muted)]" />
                                    </a>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        ))}
                        {issue.hiddenCountNote && (
                          <p className="text-xs text-[var(--text-muted)] pl-1">{issue.hiddenCountNote}</p>
                        )}
                      </div>
                    )}

                    {issue.appealUrls && issue.appealUrls.length > 0 && (
                      <div className="pl-4.5 flex flex-wrap gap-2 no-print">
                        {issue.appealUrls.map((u) => (
                          <a
                            key={u}
                            href={u}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="press-scale h-9 sm:h-8 px-3 inline-flex items-center gap-1.5 rounded-lg badge-ok text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
                          >
                            <span>{t.officialAppealBtn}</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* ---------- SECTION ③: CONNECTED 1 -> 2 -> 3 -> PASS RECOVERY STEPPER ---------- */}
          <div className="p-5 sm:p-8 space-y-5">
            <h3 className="text-sm font-semibold tracking-tight text-[var(--text-primary)]">{t.sec3Title}</h3>

            <ol className="relative space-y-6">
              {plain.section3.steps.map((st, idx) => {
                const isLast = idx === plain.section3.steps.length - 1;
                return (
                  <li key={`${st.stepNumber}-${idx}`} className="relative flex items-start gap-3.5">
                    {!isLast && (
                      <span
                        aria-hidden="true"
                        className="absolute left-3.5 top-7 -bottom-6 w-px bg-[var(--border-strong)]"
                      />
                    )}

                    <span
                      aria-hidden="true"
                      className={`relative z-10 w-7 h-7 rounded-full inline-flex items-center justify-center text-xs font-tabular font-semibold shrink-0 ${
                        st.isVerification
                          ? 'badge-ok'
                          : 'bg-[var(--accent-ink)] text-[var(--accent-ink-fg)] shadow-xs'
                      }`}
                    >
                      {st.isVerification ? <Check className="w-3.5 h-3.5" /> : st.stepNumber}
                    </span>

                    <div className="space-y-1.5 pt-0.5 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={st.isVerification ? 'ok' : 'neutral'}>{st.timeTag}</Badge>
                      </div>
                      <div className="text-sm font-semibold text-[var(--text-primary)] leading-snug">{st.title}</div>
                      <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed max-w-[64ch]">
                        {st.detail}
                      </p>
                      {st.actionLink && (
                        <div className="pt-1.5 no-print">
                          <a
                            href={st.actionLink.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="press-scale min-h-9 py-2 px-3.5 inline-flex items-center gap-1.5 rounded-[10px] btn-tactile-outline hover-surface text-xs font-medium leading-snug focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
                          >
                            <span>{st.actionLink.label}</span>
                            <ExternalLink className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                          </a>
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      </div>

      {/* ==================== SINGLE COLLAPSED TECHNICAL APPENDIX DRAWER ==================== */}
      <div className="surface-bar px-5 py-1">
        <Accordion type="single" collapsible>
          <AccordionItem value="technical-proof">
            <AccordionTrigger>
              <span>{t.techDrawerTrigger}</span>
            </AccordionTrigger>
            <AccordionContent>
              <div className="space-y-4 pt-1 text-xs text-[var(--text-secondary)]">
                <div className="font-mono-code text-[11px] text-[var(--text-muted)]">
                  Code: {report.verdict.code} · Tiers: {report.tiersUnlocked.map((n) => `T${n}`).join('+')} · Pool:
                  Originals={report.poolCounts.matureOriginals}, &lt;48h={report.poolCounts.immatureExcludedUnder48h},
                  RT={report.poolCounts.matureReposts}, Replies={report.poolCounts.matureReplies}
                </div>

                {trendAnalysis.available && (
                  <div className="space-y-1.5">
                    <div className="font-semibold text-[var(--text-primary)]">{t.techStatsHeading}</div>
                    <div className="font-mono-code text-[11px] text-[var(--text-muted)]">
                      Mann-Whitney U = {trendAnalysis.mannWhitney.u}, p = {trendAnalysis.mannWhitney.pValue} (
                      {trendAnalysis.mannWhitney.method}) · Cliff’s δ = {trendAnalysis.cliffsDelta.delta} (
                      {trendAnalysis.cliffsDelta.magnitude})
                    </div>
                    <div className="overflow-x-auto inset-groove p-3">
                      <table className="w-full text-left border-collapse font-mono-code text-[11px]">
                        <thead>
                          <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                            <th className="py-1.5 pr-3">Window ({trendAnalysis.metric})</th>
                            <th className="py-1.5 px-2">n</th>
                            <th className="py-1.5 px-2">Median (R-7)</th>
                            <th className="py-1.5 px-2">IQR (Q1–Q3)</th>
                            <th className="py-1.5 px-2">MAD</th>
                            <th className="py-1.5 pl-2">Mean</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--border-subtle)]">
                          <tr>
                            <td className="py-2 pr-3 font-medium">Recent</td>
                            <td className="py-2 px-2">{trendAnalysis.recent.count}</td>
                            <td className="py-2 px-2 font-semibold">{trendAnalysis.recent.median}</td>
                            <td className="py-2 px-2">
                              {trendAnalysis.recent.iqr} ({trendAnalysis.recent.q1}–{trendAnalysis.recent.q3})
                            </td>
                            <td className="py-2 px-2">{trendAnalysis.recent.mad}</td>
                            <td className="py-2 pl-2">{trendAnalysis.recent.mean}</td>
                          </tr>
                          <tr>
                            <td className="py-2 pr-3 font-medium">Baseline</td>
                            <td className="py-2 px-2">{trendAnalysis.baseline.count}</td>
                            <td className="py-2 px-2 font-semibold">{trendAnalysis.baseline.median}</td>
                            <td className="py-2 px-2">
                              {trendAnalysis.baseline.iqr} ({trendAnalysis.baseline.q1}–{trendAnalysis.baseline.q3})
                            </td>
                            <td className="py-2 px-2">{trendAnalysis.baseline.mad}</td>
                            <td className="py-2 pl-2">{trendAnalysis.baseline.mean}</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {uthSummary && (uthSummary.accountLabels.length > 0 || uthSummary.postLabels.length > 0) && (
                  <div className="space-y-1.5">
                    <div className="font-semibold text-[var(--text-primary)]">{t.techUthHeading}</div>
                    <div className="inset-groove p-3 font-mono-code text-[11px] space-y-1">
                      <div>
                        Period: {uthSummary.period.startDate} → {uthSummary.period.endDate} UTC (Evaluated{' '}
                        {uthSummary.postCount} posts)
                      </div>
                      {uthSummary.accountLabels.map((al) => (
                        <div key={al.canonical}>
                          Account Label: {al.canonical} ({al.days}/{al.daysInPeriod}d)
                        </div>
                      ))}
                      {uthSummary.postLabels.map((pl) => (
                        <div key={pl.canonical}>
                          Post Label: {pl.canonical} ({pl.posts}/{pl.totalPostsInMonth} posts · IDs:{' '}
                          {pl.postIds.join(', ') || 'none'})
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-1 leading-relaxed">
                  <div className="font-semibold text-[var(--text-primary)]">{t.techMethodHeading}</div>
                  <p>
                    {lang === 'zh'
                      ? '后台标签字典 1:1 对齐 X 官方开源仓库 xai-org/x-algorithm（underTheHoodLabels.strato 共 40 项规范标签与 1 项别名）；流量显著性采用抗极值 R-7 中位数 + 双尾 Mann-Whitney U（p < 0.05）与 |Cliff’s Delta| >= 0.33 双重门槛。任何第三方工具都无法代为后台手工解封。'
                      : 'Official labels align 1:1 with xai-org/x-algorithm (40 canonical labels + 1 alias). Reach drop detection requires both two-sided Mann-Whitney U p < 0.05 on R-7 medians and |Cliff’s Delta| >= 0.33.'}
                  </p>
                </div>
              </div>
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      </div>
    </motion.section>
  );
};
