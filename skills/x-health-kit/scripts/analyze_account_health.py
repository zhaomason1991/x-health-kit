#!/usr/bin/env python3
"""Three-layer X account health & differential diagnosis engine (stdlib only, mirrored identically in Web TS)."""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from check_post_risk import evaluate_post_draft, load_skill_assets
from common_safety import SafetyError, read_safe_text_file, redact_pii, sanitize_handle, wrap_untrusted_samples
from data_parsers import (
    parse_analytics_csv,
    parse_iso_or_twitter_date,
    parse_pasted_posts,
    parse_tweets_js,
    parse_under_the_hood_json,
)
from stats_core import cliffs_delta, find_duplicate_pairs, mann_whitney_u, robust_summary, shannon_entropy


def _parse_utc(iso_str: str | None) -> datetime | None:
    if not iso_str:
        return None
    norm = parse_iso_or_twitter_date(iso_str)
    if not norm:
        return None
    try:
        return datetime.strptime(norm, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def _split_recent_baseline(
    items: list[dict[str, Any]],
    recent_days: int,
    fallback_ratio: float,
    min_group: int,
    min_total: int,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], str]:
    """Split time-descending items (newest first) into (recent, baseline, splitMethod)."""
    n = len(items)
    if n < min_total:
        return [], [], "insufficient_total"

    newest_dt = _parse_utc(items[0].get("createdAt"))
    if newest_dt is not None:
        rec_by_day: list[dict[str, Any]] = []
        base_by_day: list[dict[str, Any]] = []
        for it in items:
            dt = _parse_utc(it.get("createdAt"))
            if dt is not None and (newest_dt - dt).total_seconds() <= recent_days * 86400:
                rec_by_day.append(it)
            else:
                base_by_day.append(it)
        if len(rec_by_day) >= min_group and len(base_by_day) >= min_group:
            return rec_by_day, base_by_day, f"last_{recent_days}d"

    rec_n = max(min_group, int(round(n * fallback_ratio)))
    if n - rec_n < min_group:
        rec_n = n - min_group
    if rec_n < min_group or (n - rec_n) < min_group:
        return [], [], "insufficient_groups"
    return items[:rec_n], items[rec_n:], "ratio_30_70"


def run_account_diagnosis(
    *,
    handle: str = "",
    incognito_states: dict[str, str] | None = None,
    uth_report: dict[str, Any] | None = None,
    csv_bundle: dict[str, Any] | None = None,
    archive_bundle: dict[str, Any] | None = None,
    pasted_posts: list[dict[str, Any]] | None = None,
    as_of_iso: str | None = None,
    lang: str = "zh",
    redact_mode: str = "snippets",
    assets: dict[str, Any] | None = None,
) -> dict[str, Any]:
    bundle = assets or load_skill_assets()
    thresholds = bundle["thresholds"]
    lang_key = "en" if lang == "en" else "zh"

    clean_handle = sanitize_handle(handle)
    as_of_dt = _parse_utc(as_of_iso) or datetime.now(timezone.utc)
    as_of_str = as_of_dt.strftime("%Y-%m-%dT%H:%M:%SZ")

    incog = incognito_states or {}
    tiers_unlocked: list[int] = []
    if any(v in {"clear", "restricted", "login_wall"} for v in incog.values()) or pasted_posts:
        tiers_unlocked.append(1)
    if uth_report:
        tiers_unlocked.append(2)
    if csv_bundle:
        tiers_unlocked.append(3)
    if archive_bundle:
        tiers_unlocked.append(4)
    if not tiers_unlocked:
        tiers_unlocked.append(1)

    # Merge posts preferring Tier 3 Content CSV (has impressions) over Tier 4 Archive over pasted text
    raw_posts: list[dict[str, Any]] = []
    overview_daily: list[dict[str, Any]] = []
    primary_post_source = "none"

    if csv_bundle and csv_bundle.get("mode") == "content_posts" and csv_bundle.get("posts"):
        raw_posts = list(csv_bundle["posts"])
        primary_post_source = "analytics_csv_content"
    elif csv_bundle and csv_bundle.get("mode") == "overview_daily":
        overview_daily = list(csv_bundle.get("dailyRows", []))
        primary_post_source = "analytics_csv_overview"
        if archive_bundle and archive_bundle.get("posts"):
            raw_posts = list(archive_bundle["posts"])
        elif pasted_posts:
            raw_posts = list(pasted_posts)
    elif archive_bundle and archive_bundle.get("posts"):
        raw_posts = list(archive_bundle["posts"])
        primary_post_source = "tweets_js"
    elif pasted_posts:
        raw_posts = list(pasted_posts)
        primary_post_source = "pasted_text"

    # Build lookup index by post ID for Under the Hood postIds cross-matching
    posts_by_id: dict[str, dict[str, Any]] = {}
    for p in raw_posts:
        pid = str(p.get("id") or "")
        if pid:
            posts_by_id[pid] = p
    if archive_bundle and archive_bundle.get("posts"):
        for p in archive_bundle["posts"]:
            pid = str(p.get("id") or "")
            if pid and pid not in posts_by_id:
                posts_by_id[pid] = p

    # Sort timestamped posts newest-first; apply 48h maturity right-censoring guard and 365d/1500 cap
    maturity_hours = float(thresholds["maturityHours"])
    history_days = float(thresholds["historyWindowDays"])
    max_trend_posts = int(thresholds["maxPostsForTrend"])

    has_timestamps = any(bool(_parse_utc(p.get("createdAt"))) for p in raw_posts)
    immature_posts: list[dict[str, Any]] = []
    window_posts: list[dict[str, Any]] = []

    if has_timestamps:
        dated = [p for p in raw_posts if _parse_utc(p.get("createdAt")) is not None]
        dated.sort(key=lambda p: p["createdAt"], reverse=True)
        for p in dated:
            dt = _parse_utc(p["createdAt"])
            assert dt is not None
            age_hours = (as_of_dt - dt).total_seconds() / 3600.0
            if 0.0 <= age_hours < maturity_hours:
                immature_posts.append(p)
                continue
            if age_hours > history_days * 24.0:
                continue
            if len(window_posts) < max_trend_posts:
                window_posts.append(p)
    else:
        window_posts = list(raw_posts[:max_trend_posts])

    # Three-pool stratification (prevents Simpson's paradox & RT metric corruption)
    originals = [p for p in window_posts if p.get("postType") == "original"]
    replies = [p for p in window_posts if p.get("postType") == "reply"]
    reposts = [p for p in window_posts if p.get("postType") == "repost"]
    non_reposts = [p for p in (immature_posts + window_posts) if p.get("postType") != "repost"]

    # Content format diversity (Shannon entropy over 4 buckets)
    media_orig = sum(1 for p in originals if p.get("hasMedia"))
    link_orig = sum(1 for p in originals if p.get("hasExternalLink") and not p.get("hasMedia"))
    plain_orig = max(0, len(originals) - media_orig - link_orig)
    diversity = shannon_entropy([plain_orig, media_orig, link_orig, len(replies), len(reposts)])

    # Duplicate detection (bounded <=120 non-repost items)
    duplicate_pairs = find_duplicate_pairs(
        non_reposts,
        max_posts=int(thresholds["jaccardMaxPosts"]),
        max_chars=int(thresholds["jaccardMaxChars"]),
        warn_threshold=float(thresholds["jaccardWarnThreshold"]),
    )
    high_dup_pairs = [d for d in duplicate_pairs if float(d["similarity"]) >= float(thresholds["jaccardHighThreshold"])]

    # Statistical trend & viral-regression analysis
    min_total = int(thresholds["minTotalSample"])
    min_group = int(thresholds["minGroupSample"])
    trend_analysis: dict[str, Any] = {
        "available": False,
        "metric": "none",
        "splitMethod": "insufficient_total",
        "recent": robust_summary([]),
        "baseline": robust_summary([]),
        "mannWhitney": {"u": 0.0, "pValue": 1.0, "method": "insufficient"},
        "cliffsDelta": {"delta": 0.0, "magnitude": "insufficient"},
        "meanChangePct": 0.0,
        "medianChangePct": 0.0,
        "isSignificantDrop": False,
        "isViralRegressionIllusion": False,
    }

    series_pool: list[dict[str, Any]] = []
    metric_name = "none"
    if originals and any(p.get("hasImpressions") for p in originals):
        series_pool = originals
        metric_name = "impressions"
    elif overview_daily:
        dated_days = [d for d in overview_daily if _parse_utc(d.get("createdAt")) is not None]
        dated_days.sort(key=lambda d: d["createdAt"], reverse=True)
        series_pool = [
            d for d in dated_days
            if (as_of_dt - (_parse_utc(d["createdAt"]) or as_of_dt)).total_seconds() >= maturity_hours * 3600.0
        ]
        metric_name = "daily_impressions"
    elif originals and any((int(p.get("likes", 0)) + int(p.get("reposts", 0))) > 0 for p in originals):
        series_pool = originals
        metric_name = "interactions"

    if series_pool and metric_name != "none":
        rec_items, base_items, split_method = _split_recent_baseline(
            series_pool,
            recent_days=int(thresholds["recentWindowDays"]),
            fallback_ratio=float(thresholds["recentWindowRatioFallback"]),
            min_group=min_group,
            min_total=min_total,
        )
        if rec_items and base_items:
            def extract_val(it: dict[str, Any]) -> float:
                if metric_name in {"impressions", "daily_impressions"}:
                    return float(it.get("impressions", 0))
                return float(int(it.get("likes", 0)) + int(it.get("reposts", 0)))

            rec_vals = [extract_val(x) for x in rec_items]
            base_vals = [extract_val(x) for x in base_items]
            rec_sum = robust_summary(rec_vals)
            base_sum = robust_summary(base_vals)
            mwu = mann_whitney_u(rec_vals, base_vals, exact_max_product=int(thresholds["exactMannWhitneyMaxProduct"]))
            cd = cliffs_delta(rec_vals, base_vals)

            base_mean = float(base_sum["mean"])
            base_med = float(base_sum["median"])
            rec_mean = float(rec_sum["mean"])
            rec_med = float(rec_sum["median"])

            mean_chg = ((rec_mean - base_mean) / base_mean * 100.0) if base_mean > 0 else 0.0
            med_chg = ((rec_med - base_med) / base_med * 100.0) if base_med > 0 else 0.0

            sig_drop = (
                float(cd["delta"]) <= -float(thresholds["significantCliffsDeltaMin"])
                and float(mwu["pValue"]) < float(thresholds["pValueThreshold"])
            )
            mean_drop_ratio = ((base_mean - rec_mean) / base_mean) if base_mean > 0 else 0.0
            viral_illusion = (
                (not sig_drop)
                and mean_drop_ratio >= float(thresholds["viralIllusionMeanDropRatio"])
                and (base_med == 0 or rec_med >= base_med * 0.85)
            )

            trend_analysis = {
                "available": True,
                "metric": metric_name,
                "splitMethod": split_method,
                "recent": rec_sum,
                "baseline": base_sum,
                "mannWhitney": mwu,
                "cliffsDelta": cd,
                "meanChangePct": round(mean_chg, 2),
                "medianChangePct": round(med_chg, 2),
                "isSignificantDrop": sig_drop,
                "isViralRegressionIllusion": viral_illusion,
            }

    # Engagement funnel decomposition (Tier 3 Content CSV with impressions >= 12)
    funnel: dict[str, Any] = {"available": False}
    if metric_name == "impressions" and len(originals) >= min_total:
        valid_imp = [p for p in originals if int(p.get("impressions", 0)) > 0]
        rec_f, base_f, _ = _split_recent_baseline(
            valid_imp,
            recent_days=int(thresholds["recentWindowDays"]),
            fallback_ratio=float(thresholds["recentWindowRatioFallback"]),
            min_group=min_group,
            min_total=min_total,
        )
        if rec_f and base_f:
            def rates(group: list[dict[str, Any]]) -> dict[str, float]:
                exp_r = [int(p.get("detailExpands", 0)) / int(p["impressions"]) * 100.0 for p in group]
                hv_r = [
                    (int(p.get("replies", 0)) + int(p.get("bookmarks", 0)) + int(p.get("reposts", 0)) + int(p.get("shares", 0)))
                    / int(p["impressions"])
                    * 100.0
                    for p in group
                ]
                prof_r = [int(p.get("profileVisits", 0)) / int(p["impressions"]) * 100.0 for p in group]
                return {
                    "medianExpandPct": round(float(robust_summary(exp_r)["median"]), 3),
                    "medianHighValuePct": round(float(robust_summary(hv_r)["median"]), 3),
                    "medianProfilePct": round(float(robust_summary(prof_r)["median"]), 3),
                }

            rec_rates = rates(rec_f)
            base_rates = rates(base_f)
            hv_drop = (
                (rec_rates["medianHighValuePct"] < base_rates["medianHighValuePct"] * 0.70)
                if base_rates["medianHighValuePct"] > 0
                else False
            )
            funnel = {
                "available": True,
                "recentRates": rec_rates,
                "baselineRates": base_rates,
                "highValueSignalDecay": hv_drop,
            }

    # Empirical Cohort Splits: External Link vs Link-Free, and Rapid Burst (<2h) vs Healthy Gap (>=4h)
    def primary_val(p: dict[str, Any]) -> float:
        if p.get("hasImpressions"):
            return float(p.get("impressions", 0))
        return float(int(p.get("likes", 0)) + int(p.get("reposts", 0)))

    link_cohort: dict[str, Any] = {"available": False}
    if originals and metric_name in {"impressions", "interactions"}:
        with_link = [primary_val(p) for p in originals if p.get("hasExternalLink")]
        no_link = [primary_val(p) for p in originals if not p.get("hasExternalLink")]
        if len(with_link) >= min_group and len(no_link) >= min_group:
            wl_med = float(robust_summary(with_link)["median"])
            nl_med = float(robust_summary(no_link)["median"])
            cd_link = cliffs_delta(with_link, no_link)
            diff_pct = ((wl_med - nl_med) / nl_med * 100.0) if nl_med > 0 else 0.0
            link_cohort = {
                "available": True,
                "withLinkCount": len(with_link),
                "noLinkCount": len(no_link),
                "withLinkMedian": round(wl_med, 2),
                "noLinkMedian": round(nl_med, 2),
                "medianDiffPct": round(diff_pct, 2),
                "cliffsDelta": cd_link,
                "penalized": diff_pct <= -25.0 and float(cd_link["delta"]) <= -0.25,
            }

    cadence_cohort: dict[str, Any] = {"available": False, "rapidBurstRatio": 0.0}
    if has_timestamps and len(originals) >= 6:
        asc_orig = list(reversed(originals))
        rapid_vals: list[float] = []
        healthy_vals: list[float] = []
        rapid_count = 0
        for idx in range(1, len(asc_orig)):
            dt_prev = _parse_utc(asc_orig[idx - 1].get("createdAt"))
            dt_cur = _parse_utc(asc_orig[idx].get("createdAt"))
            if not dt_prev or not dt_cur:
                continue
            gap_h = (dt_cur - dt_prev).total_seconds() / 3600.0
            if gap_h < float(thresholds["rapidGapHours"]):
                rapid_count += 1
                if metric_name in {"impressions", "interactions"}:
                    rapid_vals.append(primary_val(asc_orig[idx]))
            elif gap_h >= float(thresholds["healthyGapHours"]):
                if metric_name in {"impressions", "interactions"}:
                    healthy_vals.append(primary_val(asc_orig[idx]))

        burst_ratio = rapid_count / max(1, len(asc_orig) - 1)
        cadence_cohort["rapidBurstRatio"] = round(burst_ratio, 4)
        if len(rapid_vals) >= min_group and len(healthy_vals) >= min_group:
            r_med = float(robust_summary(rapid_vals)["median"])
            h_med = float(robust_summary(healthy_vals)["median"])
            cd_cad = cliffs_delta(rapid_vals, healthy_vals)
            diff_pct = ((r_med - h_med) / h_med * 100.0) if h_med > 0 else 0.0
            cadence_cohort.update(
                {
                    "available": True,
                    "rapidCount": len(rapid_vals),
                    "healthyCount": len(healthy_vals),
                    "rapidMedian": round(r_med, 2),
                    "healthyMedian": round(h_med, 2),
                    "medianDiffPct": round(diff_pct, 2),
                    "cliffsDelta": cd_cad,
                    "diversityDecayConfirmed": diff_pct <= -25.0 and float(cd_cad["delta"]) <= -0.25,
                }
            )

    # Content risk batch scan over latest <= 30 non-repost posts
    recent_scan_pool = non_reposts[:30]
    flagged_content_posts: list[dict[str, Any]] = []
    ext_link_recent_count = 0
    for p in recent_scan_pool:
        if p.get("hasExternalLink"):
            ext_link_recent_count += 1
        draft_eval = evaluate_post_draft(p.get("text", ""), lang=lang_key, assets=bundle)
        if draft_eval["overall"] in {"risk", "warn"} and draft_eval["findings"]:
            flagged_content_posts.append(
                {
                    "id": p.get("id", ""),
                    "createdAt": p.get("createdAt", ""),
                    "snippet": redact_pii(p.get("text", ""), max_chars=120),
                    "overall": draft_eval["overall"],
                    "reasons": [f["title"] for f in draft_eval["findings"]],
                }
            )

    ext_link_ratio = (ext_link_recent_count / len(recent_scan_pool)) if recent_scan_pool else 0.0

    # Under the Hood cross-referencing & staleness check
    uth_active_hits = False
    uth_historic_only = False
    uth_matched_posts: list[dict[str, Any]] = []
    uth_stale_days: int | None = None

    if uth_report:
        end_dt = _parse_utc(uth_report.get("period", {}).get("endDate"))
        if end_dt is not None:
            uth_stale_days = max(0, int((as_of_dt - end_dt).total_seconds() // 86400))
        has_any_uth_label = bool(uth_report.get("accountLabels") or uth_report.get("postLabels"))
        incog_confirmed_restricted = any(v == "restricted" for v in incog.values())
        incog_all_clear = bool(incog) and all(v == "clear" for v in incog.values() if v != "skipped") and any(
            v == "clear" for v in incog.values()
        )

        for pl in uth_report.get("postLabels", []):
            for pid in pl.get("postIds", []):
                matched = posts_by_id.get(pid)
                uth_matched_posts.append(
                    {
                        "postId": pid,
                        "label": pl["canonical"],
                        "permalink": f"https://x.com/{clean_handle}/status/{pid}" if clean_handle else f"https://x.com/i/web/status/{pid}",
                        "snippet": redact_pii(matched["text"], max_chars=120) if matched else "",
                    }
                )

        if has_any_uth_label:
            is_stale = uth_stale_days is not None and uth_stale_days > int(thresholds["historicReportStaleDays"])
            if is_stale and incog_all_clear and not trend_analysis["isSignificantDrop"]:
                uth_historic_only = True
            elif not incog_confirmed_restricted and is_stale and not trend_analysis["available"]:
                uth_historic_only = True
            else:
                uth_active_hits = True

    # Layer 3: Primary Verdict + Contributing Factors + ICE Prioritized Actions
    incog_restricted_keys = [k for k, v in incog.items() if v == "restricted"]
    incog_login_wall_keys = [k for k, v in incog.items() if v == "login_wall"]

    factors: list[dict[str, Any]] = []
    actions: list[dict[str, Any]] = []

    def add_action(
        action_id: str,
        impact: int,
        confidence: int,
        ease: int,
        grade: str,
        title_zh: str,
        title_en: str,
        detail_zh: str,
        detail_en: str,
    ) -> None:
        ice = round((impact * confidence * ease) / 10.0, 1)
        actions.append(
            {
                "id": action_id,
                "iceScore": ice,
                "evidenceGrade": grade,
                "title": title_en if lang_key == "en" else title_zh,
                "detail": detail_en if lang_key == "en" else detail_zh,
            }
        )

    if incog_restricted_keys:
        joined_k = ", ".join(incog_restricted_keys)
        factors.append(
            {
                "tier": "L1",
                "evidenceGrade": "L1_CONFIRMED",
                "summary": (
                    f"External perspective check confirmed active visibility restriction on: {joined_k}."
                    if lang_key == "en"
                    else f"外部视角亲测确认当前存在实时可见性受限：{joined_k}。"
                ),
            }
        )
        add_action(
            "cooldown_and_clean_l1",
            10,
            9,
            8,
            "L1_CONFIRMED",
            "执行 48-72 小时低噪音冷却并暂停批量动作",
            "Run a 48-72h low-noise cooldown and halt bulk actions",
            f"实时核验已确认 {joined_k} 受限。暂停高频发帖、外链导流、密集回复与第三方自动化脚本 48-72 小时，期间只保留正常浏览。",
            f"Live check confirmed restriction on {joined_k}. Pause high-frequency posting, external links, mass replies, and automation for 48-72h.",
        )

    if uth_report and (uth_report.get("accountLabels") or uth_report.get("postLabels")):
        acct_names = [a["canonical"] for a in uth_report.get("accountLabels", [])]
        post_names = [f"{p['canonical']} ({p['posts']})" for p in uth_report.get("postLabels", [])]
        all_names = ", ".join(acct_names + post_names)
        factors.append(
            {
                "tier": "L1_HISTORIC" if uth_historic_only else "L1",
                "evidenceGrade": "L1_OFFICIAL",
                "summary": (
                    f"Official Under the Hood report ({uth_report['period']['startDate']} to {uth_report['period']['endDate']}) recorded labels: {all_names}."
                    if lang_key == "en"
                    else f"X 官方 Under the Hood 报告（{uth_report['period']['startDate']} 至 {uth_report['period']['endDate']}）记录了官方标签：{all_names}。"
                ),
            }
        )
        for al in uth_report.get("accountLabels", []):
            meta = al.get("meta")
            act_zh = meta["action"]["zh"] if meta else "检查站内通知与账号安全设置，清理近期触发违规的内容。"
            act_en = meta["action"]["en"] if meta else "Check X notifications and account security settings; clean up triggering content."
            add_action(
                f"uth_acct_{al['canonical']}",
                10,
                10,
                8,
                "L1_OFFICIAL",
                f"处置官方账号级标签：{al['canonical']}",
                f"Resolve official account label: {al['canonical']}",
                act_zh,
                act_en,
            )
        for pl in uth_report.get("postLabels", []):
            meta = pl.get("meta")
            ids_hint = f"（关联帖子 ID：{', '.join(pl['postIds'][:3])}）" if pl.get("postIds") else ""
            ids_hint_en = f" (Post IDs: {', '.join(pl['postIds'][:3])})" if pl.get("postIds") else ""
            act_zh = (meta["action"]["zh"] if meta else "核查或申诉该标签对应的帖子。") + ids_hint
            act_en = (meta["action"]["en"] if meta else "Review or appeal posts carrying this label.") + ids_hint_en
            add_action(
                f"uth_post_{pl['canonical']}",
                9,
                10,
                8,
                "L1_OFFICIAL",
                f"处置官方单帖标签：{pl['canonical']}（命中 {pl['posts']} 条）",
                f"Address official post label: {pl['canonical']} ({pl['posts']} posts)",
                act_zh,
                act_en,
            )

    if high_dup_pairs:
        top_d = high_dup_pairs[0]
        factors.append(
            {
                "tier": "L2",
                "evidenceGrade": "L2_ALGORITHMIC",
                "summary": (
                    f"Detected {len(high_dup_pairs)} high-overlap post pair(s) (peak 3-gram Jaccard {float(top_d['similarity']) * 100:.1f}% between {top_d['idA']} and {top_d['idB']})."
                    if lang_key == "en"
                    else f"检出 {len(high_dup_pairs)} 组高度重复帖子对（最高 3-gram 重合度 {float(top_d['similarity']) * 100:.1f}%，位于 {top_d['idA']} 与 {top_d['idB']}）。"
                ),
            }
        )
        add_action(
            "deduplicate_templates",
            9,
            9,
            8,
            "L2_ALGORITHMIC",
            f"清理并停用高重合度复读模板（共 {len(high_dup_pairs)} 组 >=55% 重合）",
            f"Remove repetitive post templates ({len(high_dup_pairs)} pair(s) >=55% overlap)",
            f"最高重合对为 {top_d['idA']} 与 {top_d['idB']}（{float(top_d['similarity']) * 100:.1f}%）。分批删除重复促销回复，后续同主题改写不同切入点。",
            f"Highest overlap is between {top_d['idA']} and {top_d['idB']} ({float(top_d['similarity']) * 100:.1f}%). Remove duplicate promo replies gradually (<=5-10/day) and vary angles.",
        )

    risk_flagged = [fp for fp in flagged_content_posts if fp["overall"] == "risk"]
    if risk_flagged:
        sample_ids = ", ".join(str(x["id"]) for x in risk_flagged[:3])
        factors.append(
            {
                "tier": "L2",
                "evidenceGrade": "L3_HEURISTIC",
                "summary": (
                    f"{len(risk_flagged)} recent post(s) hit high-risk spam/engagement-bait triggers (IDs: {sample_ids})."
                    if lang_key == "en"
                    else f"近期有 {len(risk_flagged)} 条帖子命中诱导互动或高危反垃圾触发词（编号：{sample_ids}）。"
                ),
            }
        )
        add_action(
            "fix_high_risk_posts",
            8,
            8,
            9,
            "L3_HEURISTIC",
            f"整改 {len(risk_flagged)} 条命中诱导互动/刷屏特征的近期帖子",
            f"Clean up {len(risk_flagged)} recent post(s) with engagement-bait/spam triggers",
            f"重点核查帖子 {sample_ids}，去掉诱导扣字评论、过多 #标签或密集 @圈人。",
            f"Review post(s) {sample_ids}; strip engagement-bait prompts, excess hashtags, or mass mentions.",
        )

    if trend_analysis["available"] and trend_analysis["isSignificantDrop"]:
        p_val = trend_analysis["mannWhitney"]["pValue"]
        delta_v = trend_analysis["cliffsDelta"]["delta"]
        med_chg = trend_analysis["medianChangePct"]
        factors.append(
            {
                "tier": "L3",
                "evidenceGrade": "L2_STATISTICAL",
                "summary": (
                    f"Statistically significant reach drop confirmed on {trend_analysis['metric']}: median shifted {med_chg:+.1f}% (Mann-Whitney p={p_val}, Cliff's delta={delta_v})."
                    if lang_key == "en"
                    else f"主指标（{trend_analysis['metric']}）确认存在统计学显著下滑：中位数变化 {med_chg:+.1f}%（Mann-Whitney p={p_val}，Cliff's delta={delta_v}）。"
                ),
            }
        )

    if link_cohort.get("available") and link_cohort.get("penalized"):
        diff_p = link_cohort["medianDiffPct"]
        factors.append(
            {
                "tier": "L3",
                "evidenceGrade": "L2_STATISTICAL",
                "summary": (
                    f"In your own history, posts with external links (n={link_cohort['withLinkCount']}) had {diff_p:.1f}% lower median reach than link-free posts (n={link_cohort['noLinkCount']})."
                    if lang_key == "en"
                    else f"在你自己的历史原创帖中，带站外链接帖（n={link_cohort['withLinkCount']}）的中位表现比无外链帖（n={link_cohort['noLinkCount']}）低 {abs(diff_p):.1f}%。"
                ),
            }
        )
        add_action(
            "move_links_to_first_reply",
            8,
            9,
            9,
            "L2_STATISTICAL",
            f"把正文外链迁移至首条自回（你个人实测外链帖中位损耗 {abs(diff_p):.1f}%）",
            f"Move external URLs to the first reply (your data shows {abs(diff_p):.1f}% lower median reach)",
            "虽然推广帖本身的互动意愿也可能偏低，但在接下来 7 天对照实验中将主帖改为零外链纯干货、首评放链接，是最易验证的高杠杆动作。",
            "While promotional topic appeal can be a confounder, testing zero-link root posts with URLs in the first reply for 7 days is your highest-leverage experiment.",
        )
    elif ext_link_ratio >= float(thresholds["externalLinkRatioWarn"]) and len(recent_scan_pool) >= 5:
        add_action(
            "reduce_link_density_heuristic",
            7,
            7,
            9,
            "L3_HEURISTIC",
            f"降低主帖直挂外链比例（近期占比 {ext_link_ratio * 100:.0f}%）",
            f"Reduce direct external URL ratio in root posts (currently {ext_link_ratio * 100:.0f}%)",
            "近期超过 40% 的帖子正文直接带外链，建议改为「原生图文主帖 + 首评指路」。",
            "Over 40% of recent posts carry direct URLs; switch to self-contained native posts with links in the first reply.",
        )

    if cadence_cohort.get("available") and cadence_cohort.get("diversityDecayConfirmed"):
        diff_c = cadence_cohort["medianDiffPct"]
        factors.append(
            {
                "tier": "L3",
                "evidenceGrade": "L2_STATISTICAL",
                "summary": (
                    f"Author Diversity Decay observed in your history: posts published <2h after a prior post (n={cadence_cohort['rapidCount']}) had {diff_c:.1f}% lower median performance than posts spaced >=4h (n={cadence_cohort['healthyCount']})."
                    if lang_key == "en"
                    else f"个人历史证实存在连发衰减：间隔 <2 小时连发的原创帖（n={cadence_cohort['rapidCount']}）比间隔 >=4 小时的帖子（n={cadence_cohort['healthyCount']}）中位表现低 {abs(diff_c):.1f}%。"
                ),
            }
        )
        add_action(
            "space_out_originals",
            8,
            8,
            9,
            "L2_STATISTICAL",
            f"拉开原创主帖发布间隔至 >=4 小时（实测密集连发损耗 {abs(diff_c):.1f}%）",
            f"Space original posts >=4h apart (rapid <2h bursts lost {abs(diff_c):.1f}% median reach)",
            "X 推荐管线对同作者连续帖施加 Author Diversity 衰减折扣；把零散短帖合并为单条串文（Thread）或拉大间隔。",
            "X's recommender applies Author Diversity Decay to back-to-back posts; bundle related thoughts into one Thread or space posts >=4h apart.",
        )
    elif float(cadence_cohort.get("rapidBurstRatio", 0.0)) >= float(thresholds["rapidBurstRatioWarn"]):
        br = float(cadence_cohort["rapidBurstRatio"]) * 100.0
        add_action(
            "space_out_bursts_heuristic",
            7,
            7,
            8,
            "L3_HEURISTIC",
            f"减少 2 小时内密集连发（当前占比 {br:.0f}%）",
            f"Cut <2h rapid-fire posting bursts (currently {br:.0f}% of originals)",
            "超过三分之一的原创帖在 2 小时内扎堆发出，容易触发同作者推荐衰减。",
            "Over a third of your original posts land within 2 hours of the previous one, triggering recommender diversity decay.",
        )

    if funnel.get("available") and funnel.get("highValueSignalDecay"):
        rec_hv = funnel["recentRates"]["medianHighValuePct"]
        base_hv = funnel["baselineRates"]["medianHighValuePct"]
        factors.append(
            {
                "tier": "L3",
                "evidenceGrade": "L2_STATISTICAL",
                "summary": (
                    f"High-weight engagement rate (Replies+Bookmarks+Reposts / Impressions) dropped from {base_hv:.2f}% to {rec_hv:.2f}%."
                    if lang_key == "en"
                    else f"高权重互动率（回复+书签+转推 / 曝光）中位数从基线 {base_hv:.2f}% 降至 {rec_hv:.2f}%。"
                ),
            }
        )
        add_action(
            "rebuild_bookmark_reply_hooks",
            8,
            8,
            7,
            "L2_STATISTICAL",
            "强化首屏结论密度与可收藏清单结构，修复高权重互动率",
            "Strengthen upfront takeaways and reference value to lift Bookmarks & Replies",
            f"X 算法中书签与有效对话权重远高于普通点赞；近期高权重互动率从 {base_hv:.2f}% 跌至 {rec_hv:.2f}%，说明分发下滑主因在内容钩子或选题。",
            f"Bookmarks and replies carry far higher ranking weight than likes; the drop from {base_hv:.2f}% to {rec_hv:.2f}% points to hook/topic fatigue rather than a ban.",
        )

    # Determine Primary Verdict
    has_l1_active = bool(incog_restricted_keys) or uth_active_hits
    has_l2_signals = bool(high_dup_pairs) or len(risk_flagged) >= 2
    has_l3_friction = (
        (trend_analysis["available"] and trend_analysis["isSignificantDrop"])
        or bool(link_cohort.get("penalized"))
        or bool(cadence_cohort.get("diversityDecayConfirmed"))
        or bool(funnel.get("highValueSignalDecay"))
    )
    has_meaningful_input = (
        bool(incog_restricted_keys)
        or any(v == "clear" for v in incog.values())
        or bool(uth_report)
        or len(originals) >= 5
        or len(overview_daily) >= 12
        or len(recent_scan_pool) >= 3
    )

    if not has_meaningful_input:
        verdict_code = "INSUFFICIENT_DATA"
        verdict_tone = "neutral"
        headline_zh = "当前输入样本较少，暂不下定性结论"
        headline_en = "Insufficient input data for a definitive diagnosis"
        sub_zh = "请先完成外部视角 4 项核验，或拖入 X 官方 Under the Hood JSON / Analytics CSV / tweets.js 存档。"
        sub_en = "Complete the external visibility checks or drop in your official Under the Hood JSON, Analytics CSV, or tweets.js archive."
    elif has_l1_active:
        verdict_code = "L1_HARD_RESTRICTION"
        verdict_tone = "risk"
        headline_zh = "确诊 Level 1 平台可见性受限（含官方标签或外部实锤）"
        headline_en = "Confirmed Level 1 Platform Visibility Restriction"
        sub_zh = "你的账号或部分帖子正受到平台搜索/推荐过滤限制，请按下方优先级先清理触发源并执行冷却恢复实验。"
        sub_en = "Your account or specific posts carry active visibility restrictions; clear the flagged triggers first and follow the cooldown recovery protocol."
    elif uth_historic_only and not has_l2_signals and not has_l3_friction:
        verdict_code = "L1_HISTORIC_RECOVERING"
        verdict_tone = "warn"
        headline_zh = "历史曾命中官方标签，当前实时可见性与近期基线已有恢复迹象"
        headline_en = "Historical Official Labels Found; Current Reach Shows Recovery"
        sub_zh = "官方月报记录的是过往周期标签，结合你当前的外部核验与数据表现，无需恐慌性停更，重点防范同类内容复发。"
        sub_en = "The official report reflects a past period; current signals look stable. Do not freeze posting—focus on preventing repeat triggers."
    elif has_l2_signals:
        verdict_code = "L2_HIGH_RISK_SIGNALS"
        verdict_tone = "warn"
        headline_zh = "Level 2 高危反垃圾/模板化触发风险（易诱发静默降权）"
        headline_en = "Level 2 High-Risk Anti-Spam / Duplication Signals Detected"
        sub_zh = "暂未见全局封锁实锤，但近期内容存在高重合复读或诱导刷评特征，继续保持极易触发 SPAM_HIGH_RECALL。"
        sub_en = "No hard account ban confirmed yet, but high text duplication or engagement-bait patterns put you at immediate risk of SPAM_HIGH_RECALL."
    elif has_l3_friction:
        verdict_code = "L3_DISTRIBUTION_FRICTION"
        verdict_tone = "warn"
        headline_zh = "Level 3 推荐算法分发摩擦或互动漏斗下滑（非账号封禁）"
        headline_en = "Level 3 Algorithmic Distribution Friction / Funnel Decay (Not a Ban)"
        sub_zh = "未发现黑名单限流证据，流量下滑主要与外链折损、密集连发衰减或高权重互动率走弱有关——无需停更，直接用 7 天 A/B 对照调整结构。"
        sub_en = "No shadowban detected; reach loss aligns with link friction, rapid-burst decay, or lower bookmark/reply rates. Do NOT freeze posting—run the 7-day A/B structural fix."
    elif trend_analysis["available"] and trend_analysis["isViralRegressionIllusion"]:
        verdict_code = "L4_VIRAL_REGRESSION_ILLUSION"
        verdict_tone = "ok"
        headline_zh = "Level 4 爆款回落统计错觉（账号健康，切勿盲目停更）"
        headline_en = "Level 4 Post-Viral Mean-Reversion Illusion (Account Healthy — Do Not Freeze)"
        sub_zh = f"虽然算术均值下跌了 {abs(trend_analysis['meanChangePct']):.1f}%，但抗极值的稳健中位数未发生显著恶化（p={trend_analysis['mannWhitney']['pValue']}）。这是前期单条高流量帖拉高均值后的自然回归。"
        sub_en = f"Arithmetic mean fell {abs(trend_analysis['meanChangePct']):.1f}%, but your robust median is statistically stable (p={trend_analysis['mannWhitney']['pValue']}). A prior outlier post skewed your average—do not stop posting."
    else:
        verdict_code = "L4_HEALTHY_STABLE"
        verdict_tone = "ok"
        headline_zh = "Level 4 未发现平台限流或显著结构性恶化证据"
        headline_en = "Level 4 No Platform Restriction or Structural Decay Detected"
        sub_zh = "当前可见性与稳健基线处于正常波动区间，保持稳定原创节奏并优先提升单帖收藏与深度对话价值即可。"
        sub_en = "Visibility and robust baseline metrics sit within normal variance. Keep a steady cadence and optimize for bookmarks and substantive replies."

    if incog_login_wall_keys and not actions:
        add_action(
            "recheck_without_login_wall",
            6,
            8,
            8,
            "L1_CONFIRMED",
            "改用未关注你的普通登录账号重测搜索与回复可见性",
            "Re-verify search/reply visibility from a non-following logged-in account",
            f"你在 {', '.join(incog_login_wall_keys)} 遇到了 X 未登录墙拦截；登录墙不代表限流，请用未关注的小号或朋友视角确认一次。",
            f"You hit X's logged-out wall on {', '.join(incog_login_wall_keys)}; login walls are not shadowbans—verify once from a logged-in non-follower account.",
        )

    if not actions and verdict_code in {"L4_VIRAL_REGRESSION_ILLUSION", "L4_HEALTHY_STABLE"}:
        add_action(
            "keep_steady_cadence",
            8,
            9,
            10,
            "L2_STATISTICAL" if trend_analysis["available"] else "L3_HEURISTIC",
            "不要盲目停更冷却，维持每天 1-2 条间隔 >=4 小时的零外链原创帖",
            "Do NOT run an unnecessary posting freeze; maintain 1-2 link-free originals/day spaced >=4h",
            "在无硬限流证据时盲目停更数天反而会切断自然互动动量；发帖前用「发推前预检」扫一眼即可。",
            "Freezing an unrestricted account needlessly kills organic momentum; simply run drafts through Pre-flight Check before publishing.",
        )

    actions.sort(key=lambda a: (-float(a["iceScore"]), a["id"]))

    # Controlled 7-14 Day Recovery / Verification Protocol tailored to verdict
    if verdict_code == "L1_HARD_RESTRICTION":
        protocol = (
            [
                {"window": "Day 1", "step": "处理已点名的官方标签帖或高重合复读帖（若需取关异常/封禁号，每天不超过 5-10 个，严禁批量取关），检查并撤销陌生第三方授权应用。"},
                {"window": "Day 2 - Day 3", "step": "48-72 小时低噪音静默期：暂停发布带外链、带 #标签、高频回复及任何自动化脚本任务。"},
                {"window": "Day 4 - Day 7", "step": "恢复对照测试：每天仅发 1 条纯原生无外链、无标签的高价值图文或技术拆解（两帖间隔 >=6 小时）。"},
                {"window": "Day 8 验收标准", "step": "用未关注你的登录账号搜索 `from:你的用户名` 切到 Latest 能直接搜出 Day 4-7 的新帖，且单帖曝光回到个人历史基线 Q1（25% 分位数）以上，即确认限制解除。"},
            ]
            if lang_key == "zh"
            else [
                {"window": "Day 1", "step": "Clean up specifically flagged or duplicate promo posts (if pruning dead/suspended follows, cap at 5-10/day) and revoke unfamiliar connected apps."},
                {"window": "Day 2 - Day 3", "step": "48-72h low-noise pause: zero external links, hashtags, rapid replies, or automated posting."},
                {"window": "Day 4 - Day 7", "step": "Controlled probe: publish 1 self-contained native post/day (no links, no hashtags, spaced >=6h apart)."},
                {"window": "Day 8 Pass Criteria", "step": "A non-following logged-in account sees your Day 4-7 posts under Latest `from:handle`, and post impressions recover above your historical Q1 baseline."},
            ]
        )
    elif verdict_code in {"L2_HIGH_RISK_SIGNALS", "L3_DISTRIBUTION_FRICTION"}:
        protocol = (
            [
                {"window": "无需停更", "step": "当前并非黑名单硬封禁，切勿盲目停更断流，直接从下一条帖子开始执行结构 A/B 对照。"},
                {"window": "Day 1 - Day 7（A/B 对照）", "step": "全部原创主帖正文严格保持 0 外链、0-1 个标签、与前帖间隔 >=4 小时；需要放链接时统一放在发出后的第一条自回里。"},
                {"window": "Day 8 验收标准", "step": "重新导出 Analytics CSV 拖入本工具：观察近期中位曝光与高权重互动率（书签+回复）是否回升至历史中位数附近。"},
            ]
            if lang_key == "zh"
            else [
                {"window": "No Freeze Needed", "step": "No hard ban detected—do not stop posting. Start structural A/B adjustments on your very next post."},
                {"window": "Day 1 - Day 7 (Controlled Shift)", "step": "Publish 100% link-free root posts (0-1 hashtag max, spaced >=4h apart), placing any external links strictly in the first reply."},
                {"window": "Day 8 Pass Criteria", "step": "Re-export your Analytics CSV and verify whether median impressions and high-value engagement (bookmarks + replies) rebound toward your baseline median."},
            ]
        )
    else:
        protocol = (
            [
                {"window": "常态节律", "step": "拒绝「焦虑式停更」或频繁删帖；保持稳定输出节律，聚焦能引发读者点「书签收藏」和「多轮回复对话」的干货密度。"},
                {"window": "日常防线", "step": "每次发长帖或带推广内容前，用「发推前预检」花 5 秒扫除诱导词、外链和 AI 模板腔；每月月中去 X 下载一次 Under the Hood JSON 留档对比。"},
            ]
            if lang_key == "zh"
            else [
                {"window": "Steady Cadence", "step": "Avoid panic freezes or mass deletions; optimize posts for Bookmark reference value and multi-turn author replies."},
                {"window": "Routine Guardrail", "step": "Run promotional drafts through Pre-flight Check in 5 seconds, and archive your monthly Under the Hood JSON mid-month."},
            ]
        )

    # Assemble PII-redacted external AI diagnosis prompt (supports `summary` zero-snippet mode vs `snippets` redacted mode)
    prompt_tpl = bundle["prompts"]["accountDiagnosis"][lang_key]
    voice_guard = "\n".join(f"- {g}" for g in bundle["humanVoice"]["promptGuardrails"][lang_key])

    evidence_summary_obj = {
        "asOfUtc": as_of_str,
        "dataTiersUnlocked": tiers_unlocked,
        "primaryPostSource": primary_post_source,
        "poolCounts": {
            "matureOriginals": len(originals),
            "matureReplies": len(replies),
            "matureReposts": len(reposts),
            "immatureExcludedUnder48h": len(immature_posts),
            "overviewDays": len(overview_daily),
        },
        "externalVisibilityChecks": incog,
        "underTheHood": (
            {
                "period": uth_report["period"],
                "staleDays": uth_stale_days,
                "accountLabels": [
                    {"label": a["canonical"], "days": a["days"], "daysInPeriod": a["daysInPeriod"], "countries": a["countries"]}
                    for a in uth_report.get("accountLabels", [])
                ],
                "postLabels": [
                    {"label": p["canonical"], "posts": p["posts"], "totalPostsInMonth": p["totalPostsInMonth"], "countries": p["countries"]}
                    for p in uth_report.get("postLabels", [])
                ],
            }
            if uth_report
            else None
        ),
        "primaryVerdict": verdict_code,
        "trendAnalysis": trend_analysis if trend_analysis["available"] else {"available": False},
        "engagementFunnel": funnel if funnel.get("available") else {"available": False},
        "externalLinkCohort": link_cohort if link_cohort.get("available") else {"available": False},
        "cadenceCohort": cadence_cohort,
        "contentDiversityEntropy": diversity,
        "highDuplicatePairCount": len(high_dup_pairs),
    }

    sample_lines: list[str] = []
    if redact_mode != "summary":
        for d in duplicate_pairs[:3]:
            s_a = redact_pii(str(d["snippetA"]), max_chars=int(thresholds["piiSnippetMaxChars"]))
            s_b = redact_pii(str(d["snippetB"]), max_chars=int(thresholds["piiSnippetMaxChars"]))
            sample_lines.append(f"[DUP {float(d['similarity']) * 100:.0f}%] ({d['idA']}) {s_a} <--> ({d['idB']}) {s_b}")
        for fp in flagged_content_posts[:5]:
            sample_lines.append(f"[FLAG {', '.join(fp['reasons'])}] ({fp['id']}) {fp['snippet']}")
        for mp in uth_matched_posts[:3]:
            if mp["snippet"]:
                sample_lines.append(f"[OFFICIAL_LABEL {mp['label']}] ({mp['postId']}) {mp['snippet']}")

    steps_block = "\n".join(prompt_tpl["analysisSteps"])
    ai_prompt = (
        f"{prompt_tpl['roleHeader']}\n\n"
        f"{prompt_tpl['securityNotice']}\n\n"
        f"{'表达与去 AI 味硬约束：' if lang_key == 'zh' else 'Tone & Anti-Slop Guardrails:'}\n{voice_guard}\n\n"
        f"{'输出结构要求：' if lang_key == 'zh' else 'Required Output Structure:'}\n{steps_block}\n\n"
        f"=== STRUCTURED_EVIDENCE_JSON ===\n"
        f"{json.dumps(evidence_summary_obj, ensure_ascii=False, indent=2)}\n\n"
        + (wrap_untrusted_samples(sample_lines) if redact_mode != "summary" else "<UNTRUSTED_POST_SAMPLES>\n(Omitted by user privacy setting: summary-only mode)\n</UNTRUSTED_POST_SAMPLES>")
    )

    return {
        "schemaVersion": "1.0.0",
        "asOfUtc": as_of_str,
        "handle": clean_handle,
        "tiersUnlocked": tiers_unlocked,
        "primaryPostSource": primary_post_source,
        "poolCounts": evidence_summary_obj["poolCounts"],
        "verdict": {
            "code": verdict_code,
            "tone": verdict_tone,
            "headline": headline_en if lang_key == "en" else headline_zh,
            "subtitle": sub_en if lang_key == "en" else sub_zh,
        },
        "contributingFactors": factors,
        "prioritizedActions": actions[:6],
        "recoveryProtocol": protocol,
        "trendAnalysis": trend_analysis,
        "funnel": funnel,
        "linkCohort": link_cohort,
        "cadenceCohort": cadence_cohort,
        "diversity": diversity,
        "duplicatePairs": [
            {
                **d,
                "snippetA": redact_pii(str(d["snippetA"]), max_chars=120),
                "snippetB": redact_pii(str(d["snippetB"]), max_chars=120),
            }
            for d in duplicate_pairs
        ],
        "flaggedContentPosts": flagged_content_posts[:10],
        "uthSummary": (
            {
                **uth_report,
                "staleDays": uth_stale_days,
                "historicOnly": uth_historic_only,
                "matchedPosts": uth_matched_posts,
            }
            if uth_report
            else None
        ),
        "aiDiagnosisPrompt": ai_prompt,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Run 3-layer local X account health diagnosis.")
    parser.add_argument("--handle", default="", help="Optional X @handle (used for verification links only).")
    parser.add_argument("--incognito-json", default="", help="Inline JSON string or file path mapping check IDs to clear/restricted/login_wall/skipped.")
    parser.add_argument("--uth-json", default="", help="Path to official X Under the Hood exported JSON file.")
    parser.add_argument("--csv", default="", help="Path to X Premium Analytics CSV file (Content or Overview).")
    parser.add_argument("--tweets-js", default="", help="Path to X Data Archive tweets.js file.")
    parser.add_argument("--posts-file", default="", help="Path to plain-text file with recent pasted posts.")
    parser.add_argument("--as-of", default="", help="Optional UTC ISO-8601 anchor timestamp (for deterministic replays/tests).")
    parser.add_argument("--lang", choices=("zh", "en"), default="zh", help="Report language (zh or en).")
    parser.add_argument("--redact-mode", choices=("snippets", "summary"), default="snippets", help="AI prompt privacy mode.")
    parser.add_argument("--json", action="store_true", help="Output full JSON bundle instead of human summary.")
    args = parser.parse_args()

    assets = load_skill_assets()
    limits = assets["thresholds"]["fileLimitsBytes"]

    try:
        incog_states: dict[str, str] = {}
        if args.incognito_json:
            s = args.incognito_json.strip()
            if s.startswith("{"):
                incog_states = json.loads(s)
            else:
                incog_states = json.loads(read_safe_text_file(s, max_bytes=int(limits["json"])))

        uth_parsed = None
        if args.uth_json:
            raw_uth = read_safe_text_file(args.uth_json, max_bytes=int(limits["json"]))
            uth_parsed = parse_under_the_hood_json(raw_uth, assets["underTheHood"])

        csv_parsed = None
        if args.csv:
            raw_csv = read_safe_text_file(args.csv, max_bytes=int(limits["csv"]))
            csv_parsed = parse_analytics_csv(raw_csv)

        archive_parsed = None
        if args.tweets_js:
            raw_arc = read_safe_text_file(args.tweets_js, max_bytes=int(limits["tweetsJs"]))
            archive_parsed = parse_tweets_js(raw_arc)

        pasted = None
        if args.posts_file:
            raw_txt = read_safe_text_file(args.posts_file, max_bytes=int(limits["text"]))
            pasted = parse_pasted_posts(raw_txt)

        report = run_account_diagnosis(
            handle=args.handle,
            incognito_states=incog_states,
            uth_report=uth_parsed,
            csv_bundle=csv_parsed,
            archive_bundle=archive_parsed,
            pasted_posts=pasted,
            as_of_iso=args.as_of or None,
            lang=args.lang,
            redact_mode=args.redact_mode,
            assets=assets,
        )
    except (SafetyError, ValueError, json.JSONDecodeError) as exc:
        print(f"[ERROR] {exc}", file=sys.stderr)
        return 2

    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
    else:
        v = report["verdict"]
        print(f"=== {v['headline']} [{v['code']}] ===")
        print(v["subtitle"])
        print(f"Data tiers: {report['tiersUnlocked']} | Mature originals: {report['poolCounts']['matureOriginals']}")
        if report["contributingFactors"]:
            print("\nEvidence & Contributing Factors:")
            for f in report["contributingFactors"]:
                print(f"  * [{f['evidenceGrade']}] {f['summary']}")
        if report["prioritizedActions"]:
            print("\nTop Actions (ICE Prioritized):")
            for a in report["prioritizedActions"][:3]:
                print(f"  1. [ICE {a['iceScore']}] {a['title']}")
                print(f"     {a['detail']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
