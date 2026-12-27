import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Toaster, toast } from 'sonner';
import {
  AlertCircle,
  ArrowRight,
  Check,
  ChevronRight,
  Copy,
  ExternalLink,
  FileArchive,
  FileJson,
  FileSpreadsheet,
  FileUp,
  Github,
  Globe,
  Moon,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import incognitoConfig from './generated/incognito-checks.json';
import {
  autoDetectAndParseFile,
  ParsedArchiveBundle,
  ParsedCsvBundle,
  ParsedUthReport,
  parseAnalyticsCsv,
  parsePastedPosts,
  parseUnderTheHoodJson,
  sanitizeHandle,
} from './engine/parsers';
import { evaluatePostDraft, Lang } from './engine/preflight';
import { IncognitoState, runAccountDiagnosis } from './engine/diagnosis';
import { DEMO_RISKY_DRAFT, getDemoDataset } from './components/demoData';
import { DiagnosticReportView } from './components/DiagnosticReportView';
import { AI_CHAT_TARGETS, PromptPreviewModal } from './components/PromptPreviewModal';
import { Badge, Button, InfoPopover, Tabs, TabsContent, TabsList, TabsTrigger } from './components/ui/primitives';
import { ScoreGaugeRing } from './components/viz/DataVisuals';
import { UI_COPY } from './i18n/copy';

const REPO_URL = 'https://github.com/zhaomason1991/x-health-kit';
const EASE_OUT: [number, number, number, number] = [0.23, 1, 0.32, 1];

function safeGetStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSetStorage(key: string, val: string): void {
  try {
    window.localStorage.setItem(key, val);
  } catch {
    // Ignore strict private browsing storage blocks
  }
}

function extractSafeXThreadUrl(raw: string): string {
  const s = raw.trim();
  if (!s) return '';
  try {
    const u = new URL(s);
    const host = u.hostname.toLowerCase();
    if (host === 'x.com' || host === 'www.x.com' || host === 'twitter.com' || host === 'www.twitter.com') {
      return u.toString();
    }
    return '';
  } catch {
    return '';
  }
}

async function copyTextSafe(val: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(val);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = val;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
  }
}

export const App: React.FC = () => {
  const [lang, setLang] = useState<Lang>(() => (safeGetStorage('xhk_lang') === 'en' ? 'en' : 'zh'));
  const [theme, setTheme] = useState<'light' | 'dark'>(() =>
    document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'
  );
  const [activeTab, setActiveTab] = useState<'checkup' | 'preflight'>('checkup');

  // Mode A: Spotlight Progressive Canvas state
  const [rawHandle, setRawHandle] = useState('');
  const [manualExpandChecks, setManualExpandChecks] = useState(false);
  const [replyUrl, setReplyUrl] = useState('');
  const [copiedCheckId, setCopiedCheckId] = useState<string | null>(null);
  const [incognitoStates, setIncognitoStates] = useState<Record<string, IncognitoState>>({
    profile_visibility: 'skipped',
    search_suggestion: 'skipped',
    search_ban: 'skipped',
    ghost_reply: 'skipped',
  });

  const [uthData, setUthData] = useState<{ fileName: string; parsed: ParsedUthReport } | null>(null);
  const [csvData, setCsvData] = useState<{ fileName: string; parsed: ParsedCsvBundle } | null>(null);
  const [archiveData, setArchiveData] = useState<{ fileName: string; parsed: ParsedArchiveBundle } | null>(null);
  const [fileError, setFileError] = useState('');
  const [isDragging, setIsDragging] = useState(false);

  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pastedText, setPastedText] = useState('');
  const [isDemoActive, setIsDemoActive] = useState(false);
  const [demoAsOf, setDemoAsOf] = useState<string | null>(null);
  const [intakeCollapsed, setIntakeCollapsed] = useState(false);

  const [redactMode, setRedactMode] = useState<'snippets' | 'summary'>('snippets');
  const [promptModalOpen, setPromptModalOpen] = useState(false);

  // Mode B: Pre-Flight Draft Check state
  const [draftText, setDraftText] = useState('');
  const [debouncedDraft, setDebouncedDraft] = useState('');
  const [showPrevInput, setShowPrevInput] = useState(false);
  const [prevPostText, setPrevPostText] = useState('');
  const [copiedRewrite, setCopiedRewrite] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const t = UI_COPY[lang];

  useEffect(() => {
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
    safeSetStorage('xhk_lang', lang);
  }, [lang]);

  useEffect(() => {
    if (!isDemoActive) return;
    const ds = getDemoDataset(lang);
    setRawHandle(ds.handle);
    setCsvData({ fileName: 'account_analytics_content.csv', parsed: parseAnalyticsCsv(ds.csv) });
  }, [lang, isDemoActive]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    safeSetStorage('xhk_theme', theme);
  }, [theme]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedDraft(draftText), 110);
    return () => window.clearTimeout(timer);
  }, [draftText]);

  const handleInfo = useMemo(() => sanitizeHandle(rawHandle), [rawHandle]);
  const safeReplyUrl = useMemo(() => extractSafeXThreadUrl(replyUrl), [replyUrl]);
  const pastedPosts = useMemo(() => parsePastedPosts(pastedText), [pastedText]);

  const hasCheckedExternal = useMemo(
    () => Object.values(incognitoStates).some((s) => s !== 'skipped'),
    [incognitoStates]
  );

  const hasAnyCheckupInput = Boolean(
    hasCheckedExternal || uthData || csvData || archiveData || pastedPosts.length > 0
  );

  const showExternalMatrix = Boolean(
    (handleInfo.valid && handleInfo.handle.length > 0) || hasCheckedExternal || manualExpandChecks
  );

  const diagnosisReport = useMemo(
    () =>
      runAccountDiagnosis({
        handle: handleInfo.valid ? handleInfo.handle : '',
        incognitoStates,
        uthReport: uthData?.parsed ?? null,
        csvBundle: csvData?.parsed ?? null,
        archiveBundle: archiveData?.parsed ?? null,
        pastedPosts,
        asOfIso: demoAsOf,
        lang,
        redactMode,
      }),
    [handleInfo, incognitoStates, uthData, csvData, archiveData, pastedPosts, demoAsOf, lang, redactMode]
  );

  const preflightResult = useMemo(
    () => evaluatePostDraft(debouncedDraft, prevPostText, lang),
    [debouncedDraft, prevPostText, lang]
  );

  const sortedFindings = useMemo(
    () => [...preflightResult.findings].sort((a, b) => b.deduction - a.deduction),
    [preflightResult.findings]
  );

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setFileError('');
    setIsDemoActive(false);
    setDemoAsOf(null);
    let importedCount = 0;

    for (const file of Array.from(fileList)) {
      const lowerName = file.name.toLowerCase();
      if (lowerName.endsWith('.zip') || lowerName.endsWith('.rar') || lowerName.endsWith('.7z')) {
        setFileError(t.errZipFile);
        continue;
      }
      if (file.size > 36700160) {
        setFileError(`${file.name}: ${t.errOversize}`);
        continue;
      }
      try {
        const text = await file.text();
        const res = autoDetectAndParseFile(file.name, text);
        if (res.kind === 'uth') {
          setUthData({ fileName: res.fileName, parsed: res.data });
        } else if (res.kind === 'csv') {
          setCsvData({ fileName: res.fileName, parsed: res.data });
        } else {
          setArchiveData({ fileName: res.fileName, parsed: res.data });
        }
        importedCount += 1;
        toast.success(`${t.toastFileLoaded}: ${res.fileName}`);
      } catch {
        setFileError(`${file.name}: ${t.errUnrecognized}`);
      }
    }

    if (importedCount > 0) {
      setIntakeCollapsed(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleLoadDemo = () => {
    const ds = getDemoDataset(lang);
    setActiveTab('checkup');
    setFileError('');
    setRawHandle(ds.handle);
    setIncognitoStates({
      profile_visibility: 'clear',
      search_suggestion: 'clear',
      search_ban: 'restricted',
      ghost_reply: 'login_wall',
    });
    setUthData({ fileName: 'under_the_hood.json', parsed: parseUnderTheHoodJson(ds.uth) });
    setCsvData({ fileName: 'account_analytics_content.csv', parsed: parseAnalyticsCsv(ds.csv) });
    setArchiveData(null);
    setPastedText('');
    setIsDemoActive(true);
    setDemoAsOf('2026-12-25T12:00:00Z');
    setIntakeCollapsed(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    toast.success(t.toastDemoLoaded);
  };

  const handleResetAll = () => {
    setRawHandle('');
    setManualExpandChecks(false);
    setReplyUrl('');
    setIncognitoStates({
      profile_visibility: 'skipped',
      search_suggestion: 'skipped',
      search_ban: 'skipped',
      ghost_reply: 'skipped',
    });
    setUthData(null);
    setCsvData(null);
    setArchiveData(null);
    setShowPasteBox(false);
    setPastedText('');
    setFileError('');
    setIsDemoActive(false);
    setDemoAsOf(null);
    setIntakeCollapsed(false);
    setDraftText('');
    setPrevPostText('');
    toast(t.toastReset);
  };

  const copyCheckLink = async (chkId: string, url: string) => {
    await copyTextSafe(url);
    setCopiedCheckId(chkId);
    toast.success(t.toastCopied);
    window.setTimeout(() => setCopiedCheckId((prev) => (prev === chkId ? null : prev)), 1800);
  };

  const copyRewritePrompt = async () => {
    if (!preflightResult.rewritePrompt) return;
    await copyTextSafe(preflightResult.rewritePrompt);
    setCopiedRewrite(true);
    toast.success(t.toastCopied);
    window.setTimeout(() => setCopiedRewrite(false), 2200);
  };

  const visibleAiTargets = AI_CHAT_TARGETS.filter((ai) => !ai.zhOnly || lang === 'zh');

  return (
    <div className="relative min-h-screen flex flex-col">
      {/* L0 Top Fading Micro-Dot Matrix over Ambient Glow */}
      <div className="ambient-stage no-print" aria-hidden="true" />

      <Toaster
        theme={theme}
        position="bottom-right"
        offset={16}
        toastOptions={{ duration: 2200, className: 'surface-float text-xs' }}
      />

      <Tabs
        value={activeTab}
        onValueChange={(v) => {
          toast.dismiss();
          setActiveTab(v as 'checkup' | 'preflight');
        }}
        className="relative z-10 max-w-[1200px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-7 flex-1 flex flex-col gap-7"
      >
        {/* ==================== OPTICALLY CENTERED TOP BAR (md: 1fr / auto / 1fr) ==================== */}
        <header className="flex flex-col gap-3 no-print">
          <div className="flex items-center justify-between gap-3 md:grid md:grid-cols-[1fr_auto_1fr] md:items-center">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-[10px] btn-tactile-primary flex items-center justify-center font-display font-semibold text-xs tracking-tight shrink-0">
                XH
              </div>
              <span className="font-display text-base sm:text-lg font-semibold tracking-tight shrink-0">
                x-health-kit
              </span>
              {/* Desktop single trust pill (viewports <xl show single trust line below H1) */}
              <Badge tone="ok" className="hidden xl:inline-flex shrink-0">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{t.localBadge}</span>
              </Badge>
            </div>

            {/* Dead-Center Desktop Concentric Segmented Switcher */}
            <TabsList className="hidden sm:inline-flex justify-self-center">
              <TabsTrigger value="checkup">{t.tabCheckup}</TabsTrigger>
              <TabsTrigger value="preflight">{t.tabPreflight}</TabsTrigger>
            </TabsList>

            {/* Right Hardware Utility Cluster */}
            <div className="flex items-center justify-end gap-2 shrink-0">
              <Button
                variant="outline"
                size="xs"
                onClick={() => setLang((prev) => (prev === 'zh' ? 'en' : 'zh'))}
                aria-label="Switch Language"
                className="h-9 sm:h-8 px-2.5 rounded-[10px]"
              >
                <Globe className="w-3.5 h-3.5" />
                <span>{lang === 'zh' ? 'EN' : '中文'}</span>
              </Button>
              <Button
                variant="outline"
                size="icon"
                onClick={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
                aria-label="Toggle theme"
              >
                {theme === 'light' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
              </Button>
              <a
                href={REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="press-scale inline-flex items-center justify-center h-9 w-9 sm:h-8 sm:w-8 rounded-[10px] btn-tactile-outline hover-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
                aria-label="GitHub Repository"
              >
                <Github className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>

          {/* H5 Symmetric Segmented Mode Bar */}
          <TabsList className="grid grid-cols-2 w-full sm:hidden">
            <TabsTrigger value="checkup">{t.tabCheckup}</TabsTrigger>
            <TabsTrigger value="preflight">{t.tabPreflight}</TabsTrigger>
          </TabsList>
        </header>

        {/* ==================== MODE A: ACCOUNT CHECKUP ==================== */}
        <TabsContent value="checkup" className="focus:outline-none max-w-4xl w-full mx-auto space-y-5">
          {intakeCollapsed && hasAnyCheckupInput ? (
            /* Ultra-Compact Neutral Data-Source Bar (Single ~50px row on both Web & H5, zero overflow) */
            <motion.div
              data-motion-block=""
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18, ease: EASE_OUT }}
              className="surface-bar px-3 py-2 flex items-center justify-between gap-2 no-print"
            >
              <div className="flex flex-wrap items-center gap-1.5 text-xs min-w-0">
                {handleInfo.valid && handleInfo.handle && (
                  <Badge tone="neutral" className="font-semibold text-[var(--text-primary)] max-w-[130px] truncate">
                    @{handleInfo.handle}
                  </Badge>
                )}
                {/* Mobile compact summary pill keeps H5 bar to 1 single ~50px row */}
                <Badge tone="neutral" className="sm:hidden">
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--bar-ok)]" />
                  <span>
                    {lang === 'en'
                      ? `${[uthData, csvData, archiveData, pastedPosts.length > 0, hasCheckedExternal].filter(Boolean).length} sources`
                      : `已加载 ${[uthData, csvData, archiveData, pastedPosts.length > 0, hasCheckedExternal].filter(Boolean).length} 项数据`}
                  </span>
                </Badge>
                {/* Desktop full source chips */}
                {uthData && (
                  <Badge tone="neutral" title={uthData.fileName} className="hidden sm:inline-flex">
                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--bar-ok)]" />
                    <span>{t.sourceChipUth}</span>
                  </Badge>
                )}
                {csvData && (
                  <Badge tone="neutral" title={csvData.fileName} className="hidden sm:inline-flex">
                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--bar-ok)]" />
                    <span>{t.sourceChipCsv}</span>
                  </Badge>
                )}
                {archiveData && (
                  <Badge tone="neutral" title={archiveData.fileName} className="hidden sm:inline-flex">
                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--bar-ok)]" />
                    <span>{t.sourceChipArchive}</span>
                  </Badge>
                )}
                {pastedPosts.length > 0 && (
                  <Badge tone="neutral" className="hidden sm:inline-flex">
                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--bar-ok)]" />
                    <span>
                      {t.sourceChipPaste} ({pastedPosts.length})
                    </span>
                  </Badge>
                )}
                {hasCheckedExternal && (
                  <Badge tone="neutral" className="hidden sm:inline-flex">
                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--bar-ok)]" />
                    <span>{t.sourceChipExternal}</span>
                  </Badge>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <Button variant="subtle" size="xs" onClick={() => setIntakeCollapsed(false)}>
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>{t.editInputsBtn}</span>
                </Button>
                <Button variant="ghost" size="xs" onClick={handleResetAll} aria-label={t.clearBtn}>
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{t.clearBtn}</span>
                </Button>
              </div>
            </motion.div>
          ) : (
            /* Centered Zero-Fluff Hero + L1 Double-Bezel Spotlight Pod */
            <motion.div
              data-motion-block=""
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22, ease: EASE_OUT }}
              className="space-y-5 no-print"
            >
              {!hasAnyCheckupInput && (
                <div className="text-center space-y-2 pt-1 sm:pt-3">
                  <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--text-primary)]">
                    {t.heroTitle}
                  </h1>
                  {/* Single trust line below H1 on viewports <xl where top bar badge hides */}
                  <div className="xl:hidden inline-flex items-center justify-center gap-1.5 text-xs text-[var(--text-secondary)]">
                    <ShieldCheck className="w-3.5 h-3.5 text-[var(--signal-ok)] shrink-0" />
                    <span>{t.localBadge}</span>
                  </div>
                </div>
              )}

              {/* L1 Double-Bezel Spotlight Intake Monolith */}
              <div className="bezel-shell max-w-2xl w-full mx-auto">
                <div className="bezel-core p-5 sm:p-7 space-y-5">
                  {/* Part 1: Official X Data Drop Groove */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs sm:text-sm font-semibold text-[var(--text-primary)]">
                        {t.dropSectionLabel}
                      </span>
                      <InfoPopover
                        label={t.dropHowTrigger}
                        triggerText={t.dropHowTrigger}
                        title={t.dropHelpTitle}
                      >
                        {t.dropHelpItems.map((item) => (
                          <div key={item.tag} className="space-y-0.5">
                            <div className="font-semibold text-[var(--text-primary)]">{item.tag}</div>
                            <p>{item.desc}</p>
                            {item.url && item.urlLabel && (
                              <a
                                href={item.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 font-medium underline text-[var(--signal-ok)]"
                              >
                                <span>{item.urlLabel}</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>
                        ))}
                      </InfoPopover>
                    </div>

                    <div
                      onDragOver={(e) => {
                        e.preventDefault();
                        setIsDragging(true);
                      }}
                      onDragLeave={() => setIsDragging(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setIsDragging(false);
                        void handleFiles(e.dataTransfer.files);
                      }}
                      onClick={() => fileInputRef.current?.click()}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          fileInputRef.current?.click();
                        }
                      }}
                      className={`inset-groove p-5 sm:p-6 text-center cursor-pointer space-y-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] ${
                        isDragging ? 'ring-2 ring-[var(--bar-ok)] bg-[var(--signal-ok-bg)]' : 'hover-surface'
                      }`}
                    >
                      <div className="w-10 h-10 rounded-xl btn-tactile-outline flex items-center justify-center mx-auto">
                        <FileUp className="w-4.5 h-4.5 text-[var(--text-primary)]" />
                      </div>
                      <div className="text-sm font-semibold text-[var(--text-primary)]">{t.dropPrompt}</div>
                      <div className="flex flex-wrap items-center justify-center gap-1.5">
                        <Badge tone="neutral" className="bg-[var(--bg-subcard)]">
                          <FileJson className="w-3 h-3 shrink-0" />
                          <span>{t.pillUth}</span>
                        </Badge>
                        <Badge tone="neutral" className="bg-[var(--bg-subcard)]">
                          <FileSpreadsheet className="w-3 h-3 shrink-0" />
                          <span>{t.pillCsv}</span>
                        </Badge>
                        <Badge tone="neutral" className="bg-[var(--bg-subcard)]">
                          <FileArchive className="w-3 h-3 shrink-0" />
                          <span>{t.pillArchive}</span>
                        </Badge>
                      </div>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept=".json,.csv,.js,.txt"
                        multiple
                        onChange={(e) => void handleFiles(e.target.files)}
                        className="hidden"
                      />
                    </div>

                    {fileError && (
                      <div className="p-3 rounded-xl badge-risk text-xs flex items-start gap-2 leading-relaxed">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{fileError}</span>
                      </div>
                    )}

                    {(uthData || csvData || archiveData) && (
                      <div className="flex flex-col gap-1.5 pt-0.5">
                        {uthData && (
                          <div className="flex items-center justify-between pl-3.5 pr-1.5 py-1.5 rounded-xl text-xs inset-groove">
                            <span className="truncate font-medium">
                              {t.sourceChipUth} · {uthData.fileName}
                            </span>
                            <button
                              type="button"
                              onClick={() => setUthData(null)}
                              aria-label={t.removeFile}
                              className="press-scale w-9 h-9 sm:w-8 sm:h-8 rounded-lg inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover-surface cursor-pointer shrink-0"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                        {csvData && (
                          <div className="flex items-center justify-between pl-3.5 pr-1.5 py-1.5 rounded-xl text-xs inset-groove">
                            <span className="truncate font-medium">
                              {t.sourceChipCsv} · {csvData.fileName}
                            </span>
                            <button
                              type="button"
                              onClick={() => setCsvData(null)}
                              aria-label={t.removeFile}
                              className="press-scale w-9 h-9 sm:w-8 sm:h-8 rounded-lg inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover-surface cursor-pointer shrink-0"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                        {archiveData && (
                          <div className="flex items-center justify-between pl-3.5 pr-1.5 py-1.5 rounded-xl text-xs inset-groove">
                            <span className="truncate font-medium">
                              {t.sourceChipArchive} · {archiveData.fileName}
                            </span>
                            <button
                              type="button"
                              onClick={() => setArchiveData(null)}
                              aria-label={t.removeFile}
                              className="press-scale w-9 h-9 sm:w-8 sm:h-8 rounded-lg inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover-surface cursor-pointer shrink-0"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Part 2: Foolproof Search & Reply Self-Check (Copy Link + Calm Neutral Default State) */}
                  <div className="space-y-3 pt-4 border-t border-[var(--border-subtle)]">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="xhk-handle-input"
                        className="text-xs sm:text-sm font-semibold text-[var(--text-primary)]"
                      >
                        {t.handleLabel}
                      </label>

                      <button
                        type="button"
                        onClick={() => setManualExpandChecks((v) => !v)}
                        className="press-scale py-1.5 px-2 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover-surface cursor-pointer inline-flex items-center gap-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
                      >
                        <span>{showExternalMatrix ? t.hideChecksBtn : t.toggleChecksBtn}</span>
                        <ChevronRight
                          className={`w-3.5 h-3.5 transition-transform ${showExternalMatrix ? 'rotate-90' : ''}`}
                        />
                      </button>
                    </div>

                    <div className="relative flex items-center">
                      <span className="absolute left-3.5 text-base sm:text-sm text-[var(--text-muted)] select-none">
                        @
                      </span>
                      <input
                        id="xhk-handle-input"
                        type="text"
                        value={rawHandle.replace(/^@+/, '')}
                        onChange={(e) => {
                          setIsDemoActive(false);
                          setDemoAsOf(null);
                          setRawHandle(e.target.value);
                        }}
                        placeholder={t.handlePlaceholder}
                        maxLength={20}
                        className="field-control w-full h-11 pl-8 pr-3.5"
                      />
                    </div>

                    {!handleInfo.valid && (
                      <p className="text-xs text-[var(--signal-risk)] flex items-center gap-1.5">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>{t.handleInvalid}</span>
                      </p>
                    )}

                    {showExternalMatrix && (
                      <div className="inset-groove p-3.5 sm:p-4 space-y-3">
                        <div className="p-3 rounded-[10px] badge-warn text-xs leading-relaxed">
                          {t.selfCheckWarning}
                        </div>

                        {!handleInfo.handle && (
                          <div className="subcard-raised px-3 py-2 text-xs text-[var(--text-secondary)]">
                            {t.needHandleHint}
                          </div>
                        )}

                        <div className="divide-y divide-[var(--border-subtle)]">
                          {incognitoConfig.checks.map((chk) => {
                            const cleanH =
                              handleInfo.valid && handleInfo.handle ? encodeURIComponent(handleInfo.handle) : '';
                            let targetUrl = '';
                            if (chk.requiresReplyUrl) {
                              targetUrl = safeReplyUrl;
                            } else if (cleanH) {
                              targetUrl = chk.urlTemplate.replace('{handle}', cleanH);
                            }
                            const googleUrl =
                              'fallbackGoogleTemplate' in chk && chk.fallbackGoogleTemplate && cleanH
                                ? chk.fallbackGoogleTemplate.replace('{handle}', cleanH)
                                : '';
                            const currentState = incognitoStates[chk.id] || 'skipped';
                            const isCopied = copiedCheckId === chk.id;

                            return (
                              <div key={chk.id} className="py-3 first:pt-1 last:pb-1 space-y-2.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex items-center gap-1 min-w-0">
                                    <span className="text-xs font-semibold text-[var(--text-primary)]">
                                      {chk.title[lang]}
                                    </span>
                                    <InfoPopover label={chk.title[lang]} title={chk.title[lang]}>
                                      <p>{chk.guide[lang]}</p>
                                      <p className="text-[var(--text-primary)] font-medium">
                                        {chk.restrictedMeaning[lang]}
                                      </p>
                                    </InfoPopover>
                                  </div>

                                  {(targetUrl || googleUrl) && (
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      {targetUrl && (
                                        <>
                                          <button
                                            type="button"
                                            onClick={() => void copyCheckLink(chk.id, targetUrl)}
                                            className="press-scale h-9 sm:h-8 px-2.5 inline-flex items-center gap-1 text-xs font-medium rounded-lg btn-tactile-outline hover-surface cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
                                          >
                                            {isCopied ? (
                                              <Check className="w-3 h-3 text-[var(--signal-ok)]" />
                                            ) : (
                                              <Copy className="w-3 h-3 text-[var(--text-muted)]" />
                                            )}
                                            <span>{isCopied ? t.copiedLink : t.copyLink}</span>
                                          </button>
                                          <a
                                            href={targetUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="press-scale h-9 sm:h-8 px-2.5 inline-flex items-center gap-1 text-xs font-medium rounded-lg btn-tactile-outline hover-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
                                          >
                                            <span>{t.openLink}</span>
                                            <ExternalLink className="w-3 h-3 text-[var(--text-muted)]" />
                                          </a>
                                        </>
                                      )}
                                      {googleUrl && (
                                        <a
                                          href={googleUrl}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="press-scale h-9 sm:h-8 px-2.5 inline-flex items-center gap-1 text-xs rounded-lg btn-tactile-outline hover-surface text-[var(--text-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
                                        >
                                          <span>{t.googleFallbackBtn}</span>
                                          <ExternalLink className="w-3 h-3 text-[var(--text-muted)]" />
                                        </a>
                                      )}
                                    </div>
                                  )}
                                </div>

                                {chk.requiresReplyUrl && (
                                  <input
                                    type="url"
                                    value={replyUrl}
                                    onChange={(e) => setReplyUrl(e.target.value)}
                                    placeholder={t.replyParentPlaceholder}
                                    className="field-control w-full h-10 px-3"
                                  />
                                )}

                                {/* Roomy 2x2 on H5 390px, 4-col on sm+; neutral emphasis for skipped/login_wall */}
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                  {incognitoConfig.states.map((st) => {
                                    const stateKey = st.id as 'clear' | 'restricted' | 'login_wall' | 'skipped';
                                    const active = currentState === stateKey;
                                    let cls =
                                      'btn-tactile-outline text-[var(--text-secondary)] hover:text-[var(--text-primary)]';
                                    if (active) {
                                      if (stateKey === 'clear') cls = 'badge-ok font-semibold';
                                      else if (stateKey === 'restricted') cls = 'badge-risk font-semibold';
                                      else cls = 'pill-neutral-active';
                                    }
                                    return (
                                      <button
                                        key={stateKey}
                                        type="button"
                                        onClick={() => {
                                          setIsDemoActive(false);
                                          setDemoAsOf(null);
                                          setIncognitoStates((prev) => ({
                                            ...prev,
                                            [chk.id]: stateKey as IncognitoState,
                                          }));
                                        }}
                                        className={`press-scale h-9 px-2.5 text-xs rounded-[10px] cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] ${cls}`}
                                      >
                                        {t.stateShortLabels[stateKey]}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Optional Plain-Text Paste Box */}
                  {showPasteBox && (
                    <div className="pt-1">
                      <textarea
                        rows={4}
                        value={pastedText}
                        onChange={(e) => {
                          setIsDemoActive(false);
                          setDemoAsOf(null);
                          setPastedText(e.target.value);
                        }}
                        placeholder={t.step3Placeholder}
                        className="field-control w-full p-3.5 leading-relaxed"
                      />
                    </div>
                  )}

                  {/* Spotlight Footer Bar: Primary CTA switches to "View My Report" once user has entered real input */}
                  <div className="pt-3 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setShowPasteBox((v) => !v)}
                      className="press-scale py-2 px-2 -ml-2 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover-surface cursor-pointer inline-flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
                    >
                      <ChevronRight
                        className={`w-3.5 h-3.5 transition-transform ${showPasteBox ? 'rotate-90' : ''}`}
                      />
                      <span>{showPasteBox ? t.pasteToggleClose : t.pasteToggleOpen}</span>
                    </button>

                    <div className="flex flex-wrap items-center gap-2">
                      {hasAnyCheckupInput ? (
                        <>
                          <Button variant="ghost" size="sm" onClick={handleResetAll}>
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>{t.clearBtn}</span>
                          </Button>
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={() => {
                              setIntakeCollapsed(true);
                              window.scrollTo({ top: 0, behavior: 'smooth' });
                            }}
                          >
                            <span>{t.viewMyReportBtn}</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </Button>
                        </>
                      ) : (
                        <Button variant="outline" size="sm" onClick={handleLoadDemo}>
                          <Sparkles className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                          <span>{t.demoBtn}</span>
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          )}

          {/* Render 3-Part Plain-Language Monolith Report ONLY when real or demo input exists */}
          {hasAnyCheckupInput && (
            <DiagnosticReportView
              report={diagnosisReport}
              lang={lang}
              onOpenPromptModal={() => setPromptModalOpen(true)}
            />
          )}
        </TabsContent>

        {/* ==================== MODE B: UNIFIED DOUBLE-BEZEL PRE-FLIGHT WORKBENCH ==================== */}
        <TabsContent value="preflight" className="focus:outline-none max-w-4xl w-full mx-auto">
          <motion.div
            data-motion-block=""
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, ease: EASE_OUT }}
            className="bezel-shell"
          >
            <div className="bezel-core grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[var(--border-subtle)]">
              {/* Left 7 Cols: Sticky Zero-Fluff Draft Composer */}
              <div className="lg:col-span-7 lg:sticky lg:top-6 lg:self-start p-5 sm:p-7 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-base sm:text-xl font-semibold tracking-tight">
                    {t.preflightTitle}
                  </h2>

                  <Button variant="subtle" size="xs" onClick={() => setDraftText(DEMO_RISKY_DRAFT[lang])}>
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{t.sampleDraftBtn}</span>
                  </Button>
                </div>

                <textarea
                  rows={8}
                  value={draftText}
                  onChange={(e) => setDraftText(e.target.value)}
                  placeholder={t.draftPlaceholder}
                  className="field-control w-full p-4 leading-relaxed"
                />

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setShowPrevInput((v) => !v)}
                    className="press-scale py-1.5 px-2 -ml-2 rounded-lg font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover-surface cursor-pointer inline-flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
                  >
                    <ChevronRight
                      className={`w-3.5 h-3.5 transition-transform ${showPrevInput ? 'rotate-90' : ''}`}
                    />
                    <span>{t.prevPostToggle}</span>
                  </button>

                  <div className="flex flex-wrap items-center gap-2.5 font-tabular text-[var(--text-muted)]">
                    <span
                      className={
                        preflightResult.xWeightedChars > 280 ? 'text-[var(--signal-warn)] font-semibold' : ''
                      }
                    >
                      {t.charQuotaLabel} {preflightResult.xWeightedChars}/280
                      {preflightResult.xWeightedChars > 280 ? ` ${t.charOverLimitNote}` : ''}
                    </span>
                    <span>
                      {t.linkCountLabel} {preflightResult.metrics.externalUrls}
                    </span>
                    <span>
                      {t.tagCountLabel} {preflightResult.metrics.hashtags}
                    </span>
                    <span>
                      {t.mentionCountLabel} {preflightResult.metrics.mentions}
                    </span>
                    {prevPostText.trim() && (
                      <span>
                        {t.overlapCountLabel} {Math.round(preflightResult.metrics.similarityToPrevious * 100)}%
                      </span>
                    )}
                  </div>
                </div>

                {showPrevInput && (
                  <textarea
                    rows={3}
                    value={prevPostText}
                    onChange={(e) => setPrevPostText(e.target.value)}
                    placeholder={t.prevPostPlaceholder}
                    className="field-control w-full p-3.5 leading-relaxed"
                  />
                )}
              </div>

              {/* Right 5 Cols: Score Gauge, Point Deductions & Touch-Safe AI Rewrite Links */}
              <div className="lg:col-span-5 p-5 sm:p-7 space-y-5">
                <div className="flex items-center gap-4 pb-4 border-b border-[var(--border-subtle)]">
                  <ScoreGaugeRing score={preflightResult.score} overall={preflightResult.overall} />
                  <div className="space-y-1.5">
                    <Badge
                      tone={
                        preflightResult.overall === 'risk'
                          ? 'risk'
                          : preflightResult.overall === 'warn'
                            ? 'warn'
                            : 'ok'
                      }
                    >
                      {t.statusLabels[preflightResult.overall]}
                    </Badge>
                    <div className="text-xs text-[var(--text-muted)]">
                      {debouncedDraft.trim().length === 0
                        ? lang === 'en'
                          ? 'Waiting for draft'
                          : '等待输入草稿'
                        : `${preflightResult.findings.length} ${
                            lang === 'en'
                              ? preflightResult.findings.length === 1
                                ? 'issue spotted'
                                : 'issues spotted'
                              : '处可优化项'
                          }`}
                    </div>
                  </div>
                </div>

                {debouncedDraft.trim().length > 0 && preflightResult.rewritePrompt && (
                  <div className="inset-groove p-3.5 space-y-3">
                    <Button variant="primary" size="sm" className="w-full" onClick={copyRewritePrompt}>
                      {copiedRewrite ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedRewrite ? t.copiedDone : t.copyRewriteBtn}</span>
                    </Button>
                    <div className="space-y-2">
                      <div className="text-xs text-[var(--text-muted)]">{t.pasteToAiHint}</div>
                      <div className="flex flex-wrap items-center gap-2">
                        {visibleAiTargets.map((ai) => (
                          <a
                            key={ai.name}
                            href={ai.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="press-scale h-9 sm:h-8 px-2.5 inline-flex items-center gap-1 text-xs font-medium rounded-lg btn-tactile-outline hover-surface text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
                          >
                            <span>{ai.name}</span>
                            <ExternalLink className="w-3 h-3 text-[var(--text-muted)]" />
                          </a>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {debouncedDraft.trim().length === 0 ? (
                  <div className="inset-groove p-6 text-center text-xs text-[var(--text-muted)] leading-relaxed">
                    {t.emptyPreflightHint}
                  </div>
                ) : sortedFindings.length === 0 ? (
                  <div className="p-4 rounded-xl badge-ok text-xs sm:text-sm leading-relaxed">{t.noRisksFound}</div>
                ) : (
                  <div className="space-y-3">
                    {sortedFindings.map((f) => (
                      <div key={f.id} className="inset-groove p-4 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-sm text-[var(--text-primary)]">{f.title}</span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <Badge tone={f.severity === 'risk' ? 'risk' : 'warn'}>
                              -{f.deduction} {lang === 'en' ? 'pts' : '分'}
                            </Badge>
                            <Badge tone="neutral">{f.badge}</Badge>
                          </div>
                        </div>
                        <p className="text-xs font-medium text-[var(--text-primary)]">{f.detail}</p>
                        <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{f.why}</p>
                        <p className="text-xs font-medium text-[var(--text-primary)] pt-0.5 leading-relaxed">
                          <span className="text-[var(--signal-ok)] font-semibold mr-1">→</span>
                          {f.fix}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        </TabsContent>

        {/* Quiet Minimal Footer */}
        <footer className="mt-auto max-w-4xl w-full mx-auto pt-4 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[var(--text-muted)] no-print">
          <p>{t.footerLicense}</p>
          <a
            href={REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] shrink-0 font-tabular"
          >
            zhaomason1991/x-health-kit
          </a>
        </footer>
      </Tabs>

      <PromptPreviewModal
        open={promptModalOpen}
        lang={lang}
        redactMode={redactMode}
        onChangeRedactMode={setRedactMode}
        promptText={diagnosisReport.aiDiagnosisPrompt}
        onClose={() => setPromptModalOpen(false)}
      />
    </div>
  );
};
