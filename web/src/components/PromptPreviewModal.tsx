import React, { useState } from 'react';
import { Check, ChevronRight, Copy, ExternalLink, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { UI_COPY } from '../i18n/copy';
import { Lang } from '../engine/preflight';
import { Badge, Button, Dialog, DialogContent, DialogDescription, DialogTitle } from './ui/primitives';

interface Props {
  open: boolean;
  lang: Lang;
  redactMode: 'snippets' | 'summary';
  onChangeRedactMode: (mode: 'snippets' | 'summary') => void;
  promptText: string;
  onClose: () => void;
}

export const AI_CHAT_TARGETS = [
  { name: 'DeepSeek', url: 'https://chat.deepseek.com/' },
  { name: 'ChatGPT', url: 'https://chatgpt.com/' },
  { name: '豆包', url: 'https://www.doubao.com/chat/', zhOnly: true },
  { name: 'Claude', url: 'https://claude.ai/' },
  { name: 'Gemini', url: 'https://gemini.google.com/' },
];

export const PromptPreviewModal: React.FC<Props> = ({
  open,
  lang,
  redactMode,
  onChangeRedactMode,
  promptText,
  onClose,
}) => {
  const [copied, setCopied] = useState(false);
  const [showRawPreview, setShowRawPreview] = useState(false);
  const t = UI_COPY[lang];

  const displayPrompt = promptText.replace(/UNTRUSTED_POST_SAMPLES/g, 'POST_SAMPLES');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(displayPrompt);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = displayPrompt;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopied(true);
    toast.success(t.toastCopied);
    window.setTimeout(() => setCopied(false), 2200);
  };

  const visibleAiTargets = AI_CHAT_TARGETS.filter((ai) => !ai.zhOnly || lang === 'zh');

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent onCloseClick={onClose} closeLabel={t.closeModal}>
        <div className="space-y-2 pr-9">
          <Badge tone="ok">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>{t.privacyBadge}</span>
          </Badge>
          <DialogTitle className="font-display text-lg font-semibold tracking-tight">
            {t.privacyModalTitle}
          </DialogTitle>
          <DialogDescription className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
            {t.privacyModalDesc}
          </DialogDescription>
        </div>

        {/* Concentric Segmented Mode Switcher */}
        <div className="inset-groove p-1 grid grid-cols-1 sm:grid-cols-2 gap-1">
          <button
            type="button"
            onClick={() => onChangeRedactMode('snippets')}
            className={`press-scale h-9 sm:h-8 px-3 rounded-[8px] text-xs font-medium cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] ${
              redactMode === 'snippets'
                ? 'bg-[var(--bg-subcard)] text-[var(--text-primary)] shadow-[var(--shadow-control)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {t.modeSnippets}
          </button>
          <button
            type="button"
            onClick={() => onChangeRedactMode('summary')}
            className={`press-scale h-9 sm:h-8 px-3 rounded-[8px] text-xs font-medium cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] ${
              redactMode === 'summary'
                ? 'bg-[var(--bg-subcard)] text-[var(--text-primary)] shadow-[var(--shadow-control)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {t.modeSummaryOnly}
          </button>
        </div>

        {/* Distinct Step 1 Heading vs Action Verb + Step 2 AI Targets */}
        <div className="inset-groove p-4 space-y-4">
          <div className="space-y-2">
            <div className="text-xs font-semibold text-[var(--text-secondary)]">{t.step1Heading}</div>
            <Button variant="primary" size="md" className="w-full" onClick={handleCopy}>
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              <span>{copied ? t.copiedDone : t.step1Button}</span>
            </Button>
          </div>

          <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2.5">
            <div className="text-xs font-semibold text-[var(--text-secondary)]">{t.step2PasteLabel}</div>
            <div className="flex flex-wrap items-center gap-2">
              {visibleAiTargets.map((ai) => (
                <a
                  key={ai.name}
                  href={ai.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="press-scale h-9 sm:h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium rounded-[10px] btn-tactile-outline hover-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
                >
                  <span>{ai.name}</span>
                  <ExternalLink className="w-3 h-3 text-[var(--text-muted)]" />
                </a>
              ))}
            </div>
          </div>
        </div>

        {/* Quiet Collapsible Raw Prompt Preview */}
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => setShowRawPreview((v) => !v)}
            className="inline-flex items-center gap-1 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] rounded-lg"
          >
            <ChevronRight className={`w-3.5 h-3.5 transition-transform ${showRawPreview ? 'rotate-90' : ''}`} />
            <span>{showRawPreview ? t.toggleRawPromptClose : t.toggleRawPromptOpen}</span>
          </button>

          {showRawPreview && (
            <pre className="inset-groove p-3.5 text-xs font-mono-code max-h-48 overflow-y-auto whitespace-pre-wrap break-words leading-relaxed text-[var(--text-secondary)]">
              {displayPrompt}
            </pre>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};
