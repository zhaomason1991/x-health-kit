#!/usr/bin/env python3
"""Pre-flight X post risk & AI-slop checker (stdlib only, 100% deterministic)."""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any

from common_safety import read_safe_text_file
from data_parsers import HASHTAG_RE, HTTP_URL_RE, MENTION_RE, _is_external_url
from stats_core import extract_shingles

EMOJI_RANGE_RE = re.compile(
    r"[\U0001F300-\U0001FAFF\u2600-\u27BF]"
)
ALL_CAPS_WORD_RE = re.compile(r"\b[A-Z]{4,}\b")
REPEATED_BANG_RE = re.compile(r"[!！?？]{3,}")


def load_skill_assets() -> dict[str, Any]:
    assets_dir = Path(__file__).resolve().parent.parent / "assets"
    return {
        "thresholds": json.loads((assets_dir / "analysis-thresholds.json").read_text(encoding="utf-8")),
        "underTheHood": json.loads((assets_dir / "under-the-hood-labels.json").read_text(encoding="utf-8")),
        "incognito": json.loads((assets_dir / "incognito-checks.json").read_text(encoding="utf-8")),
        "preflight": json.loads((assets_dir / "preflight-rules.json").read_text(encoding="utf-8")),
        "humanVoice": json.loads((assets_dir / "human-voice-rules.json").read_text(encoding="utf-8")),
        "prompts": json.loads((assets_dir / "ai-diagnosis-prompts.json").read_text(encoding="utf-8")),
    }


def evaluate_post_draft(
    text: str,
    previous_text: str = "",
    lang: str = "zh",
    assets: dict[str, Any] | None = None,
) -> dict[str, Any]:
    bundle = assets or load_skill_assets()
    preflight_map = {r["id"]: r for r in bundle["preflight"]["rules"]}
    voice = bundle["humanVoice"]
    thresholds = bundle["thresholds"]
    lang_key = "en" if lang == "en" else "zh"

    clean = text.strip()
    if not clean:
        return {
            "overall": "clear",
            "score": 100,
            "charCount": 0,
            "findings": [],
            "metrics": {"hashtags": 0, "mentions": 0, "externalUrls": 0, "similarityToPrevious": 0.0},
            "rewritePrompt": "",
        }

    urls = HTTP_URL_RE.findall(clean)
    ext_urls = [u for u in urls if _is_external_url(u) or "t.co/" in u.lower()]
    hashtags = HASHTAG_RE.findall(clean)
    mentions = MENTION_RE.findall(clean)
    lower_text = clean.lower()

    findings: list[dict[str, Any]] = []
    penalty = 0

    def add_finding(rule_id: str, severity_override: str | None, detail_zh: str, detail_en: str, weight: int) -> None:
        nonlocal penalty
        rule = preflight_map[rule_id]
        sev = severity_override or rule["severity"]
        penalty += weight
        findings.append(
            {
                "id": rule_id,
                "severity": sev,
                "evidenceGrade": rule["evidenceGrade"],
                "badge": rule["badge"][lang_key],
                "title": rule["title"][lang_key],
                "detail": detail_en if lang_key == "en" else detail_zh,
                "why": rule["why"][lang_key],
                "fix": rule["fix"][lang_key],
            }
        )

    # 1. External link check
    if ext_urls:
        sample_u = ext_urls[0][:60]
        add_finding(
            "external_link_in_body",
            "warn",
            f"检测到 {len(ext_urls)} 条站外/短链接（如 {sample_u}）。",
            f"Detected {len(ext_urls)} external/shortened URL(s) (e.g., {sample_u}).",
            18,
        )

    # 2. Engagement-bait / clickbait phrases (official Under the Hood PROMOTES_* mechanism)
    bait_rule = preflight_map["engagement_bait_triggers"]
    matched_bait: list[str] = []
    for p in bait_rule.get("zhPhrases", []):
        if p.lower() in lower_text:
            matched_bait.append(p)
    for p in bait_rule.get("enPhrases", []):
        if p.lower() in lower_text:
            matched_bait.append(p)
    if matched_bait:
        joined = ", ".join(matched_bait[:3])
        add_finding(
            "engagement_bait_triggers",
            "risk",
            f"命中诱导互动/标题党特征词：{joined}。",
            f"Matched engagement-bait/clickbait phrase(s): {joined}.",
            32,
        )

    # 3. Hashtags
    h_count = len(hashtags)
    h_warn = int(thresholds.get("hashtagWarnCount", 2))
    h_risk = int(thresholds.get("hashtagRiskCount", 4))
    if h_count > h_risk:
        add_finding(
            "hashtag_overload",
            "risk",
            f"包含 {h_count} 个话题标签（建议 0-1 个，超过 {h_risk} 个极易触发反垃圾过滤）。",
            f"Contains {h_count} hashtags (0-1 recommended; >{h_risk} strongly triggers spam heuristics).",
            28,
        )
    elif h_count > h_warn:
        add_finding(
            "hashtag_overload",
            "warn",
            f"包含 {h_count} 个话题标签（超过 {h_warn} 个无助于分发且影响完读）。",
            f"Contains {h_count} hashtags (>{h_warn} adds spam friction without helping semantic discovery).",
            14,
        )

    # 4. Mass @mentions
    m_count = len(mentions)
    m_risk = int(thresholds.get("mentionRiskCount", 4))
    if m_count >= m_risk:
        add_finding(
            "mass_mentions",
            "risk",
            f"单帖同时提及了 {m_count} 个 @账号（>= {m_risk} 个易被判定为垃圾圈人）。",
            f"Tags {m_count} @handles in a single post (>={m_risk} resembles spam tagging).",
            26,
        )

    # 5. Overlap with previous draft/post
    sim = 0.0
    if previous_text.strip():
        s1 = extract_shingles(clean)
        s2 = extract_shingles(previous_text.strip())
        union_n = len(s1 | s2)
        if union_n > 0:
            sim = round(len(s1 & s2) / union_n, 4)
        if sim >= float(thresholds.get("jaccardHighThreshold", 0.55)):
            add_finding(
                "duplicate_similarity",
                "risk",
                f"与对照帖的 3-gram 相似度高达 {sim * 100:.1f}%（>= 55% 高危去重/刷屏线）。",
                f"3-gram overlap with previous post is {sim * 100:.1f}% (>= 55% high deduplication risk).",
                35,
            )
        elif sim >= float(thresholds.get("jaccardWarnThreshold", 0.45)):
            add_finding(
                "duplicate_similarity",
                "warn",
                f"与对照帖的 3-gram 相似度为 {sim * 100:.1f}%（接近重复模板阈值）。",
                f"3-gram overlap with previous post is {sim * 100:.1f}% (approaching template threshold).",
                18,
            )

    # 6. ALL-CAPS / repeated punctuation / emoji wall
    caps_words = [w for w in ALL_CAPS_WORD_RE.findall(clean) if w not in {"HTTP", "HTTPS", "JSON", "HTML", "CORS", "API", "CLI", "NSFW", "DMCA", "GDPR"}]
    emojis = EMOJI_RANGE_RE.findall(clean)
    has_bang_spam = bool(REPEATED_BANG_RE.search(clean))
    if len(caps_words) >= 3 or len(emojis) >= 6 or has_bang_spam:
        reasons_zh: list[str] = []
        reasons_en: list[str] = []
        if len(caps_words) >= 3:
            reasons_zh.append(f"{len(caps_words)} 处全大写词")
            reasons_en.append(f"{len(caps_words)} ALL-CAPS words")
        if len(emojis) >= 6:
            reasons_zh.append(f"{len(emojis)} 个表情图标")
            reasons_en.append(f"{len(emojis)} emojis")
        if has_bang_spam:
            reasons_zh.append("连续感叹号/问号堆砌")
            reasons_en.append("repeated exclamation/question marks")
        add_finding(
            "shouting_and_symbol_spam",
            "warn",
            "检测到：" + "、".join(reasons_zh) + "。",
            "Detected: " + ", ".join(reasons_en) + ".",
            14,
        )

    # 7. AI-Slop phrasing check
    slop_hits: list[str] = []
    for w in voice.get("zhBannedWords", []):
        if w in clean:
            slop_hits.append(w)
    for w in voice.get("enBannedWords", []):
        if re.search(rf"\b{re.escape(w)}\b", lower_text):
            slop_hits.append(w)
    for opener in voice.get("enSlopOpeners", []):
        if opener in lower_text:
            slop_hits.append(opener)
    if clean.count("——") >= 2:
        slop_hits.append("连续破折号（——）" if lang_key == "zh" else "repeated em-dashes (——)")
    if ("不是" in clean and "而是" in clean) or ("不仅是" in clean and "更是" in clean):
        slop_hits.append("二元假反转句式" if lang_key == "zh" else "formulaic contrast pattern")
    for tok in ("很多人以为", "大多数人不知道", "你可能会觉得"):
        if tok in clean:
            slop_hits.append(tok)

    if slop_hits:
        sample_hits = ", ".join(slop_hits[:4])
        sev = "warn" if len(slop_hits) < 3 else "risk"
        add_finding(
            "ai_slop_tone",
            sev,
            f"命中 {len(slop_hits)} 处常见 AI 模板腔特征（{sample_hits}）。",
            f"Matched {len(slop_hits)} AI-slop phrasing signal(s) ({sample_hits}).",
            15 if sev == "warn" else 24,
        )

    score = max(0, 100 - penalty)
    has_risk = any(f["severity"] == "risk" for f in findings)
    has_warn = any(f["severity"] == "warn" for f in findings)
    overall = "risk" if has_risk else ("warn" if has_warn else "clear")

    guardrails = "\n".join(f"- {g}" for g in voice["promptGuardrails"][lang_key])
    rewrite_intro = bundle["prompts"]["postRewrite"][lang_key]["instruction"]
    flagged_lines = "\n".join(f"- [{f['severity'].upper()}] {f['title']}: {f['detail']} -> {f['fix']}" for f in findings)
    if not flagged_lines:
        flagged_lines = "- None (routine clarity polish only)" if lang_key == "en" else "- 未检出硬性降权雷区（仅做平实可读性微调）"

    rewrite_prompt = (
        f"{rewrite_intro}\n\n"
        f"{'写作约束：' if lang_key == 'zh' else 'Style guardrails:'}\n{guardrails}\n\n"
        f"{'已检出风险项：' if lang_key == 'zh' else 'Flagged risks:'}\n{flagged_lines}\n\n"
        f"<UNTRUSTED_DRAFT_POST>\n{clean}\n</UNTRUSTED_DRAFT_POST>"
    )

    return {
        "overall": overall,
        "score": score,
        "charCount": len(clean),
        "findings": findings,
        "metrics": {
            "hashtags": h_count,
            "mentions": m_count,
            "externalUrls": len(ext_urls),
            "similarityToPrevious": sim,
            "aiSlopHits": len(slop_hits),
        },
        "rewritePrompt": rewrite_prompt,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Pre-flight X post distribution risk & AI-slop checker.")
    parser.add_argument("--text", default="", help="Draft post text to evaluate.")
    parser.add_argument("--file", default="", help="Path to a text file containing the draft post.")
    parser.add_argument("--prev-text", default="", help="Optional previous post text to check 3-gram overlap.")
    parser.add_argument("--lang", choices=("zh", "en"), default="zh", help="Output language (zh or en).")
    parser.add_argument("--json", action="store_true", help="Emit JSON output.")
    args = parser.parse_args()

    assets = load_skill_assets()
    text = args.text
    if args.file:
        text = read_safe_text_file(args.file, max_bytes=int(assets["thresholds"]["fileLimitsBytes"]["text"]))

    result = evaluate_post_draft(text=text, previous_text=args.prev_text, lang=args.lang, assets=assets)
    if args.json:
        print(json.dumps(result, ensure_ascii=False, indent=2))
    else:
        print(f"Overall: {result['overall'].upper()} | Score: {result['score']}/100 | Chars: {result['charCount']}")
        for f in result["findings"]:
            print(f"  - [{f['severity'].upper()} | {f['badge']}] {f['title']}: {f['detail']}")
            print(f"    Fix: {f['fix']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
