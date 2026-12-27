#!/usr/bin/env python3
"""Generate expected Python engine numeric snapshots so Vitest can assert exact 1e-6 parity against TypeScript."""

from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "skills" / "x-health-kit" / "scripts"))

from analyze_account_health import run_account_diagnosis  # noqa: E402
from check_post_risk import evaluate_post_draft, load_skill_assets  # noqa: E402
from data_parsers import parse_analytics_csv, parse_under_the_hood_json  # noqa: E402


def build_snapshot() -> dict:
    assets = load_skill_assets()
    golden = json.loads((ROOT / "tests" / "fixtures" / "golden_cases.json").read_text(encoding="utf-8"))

    rep_viral = run_account_diagnosis(
        handle="@demo_creator",
        csv_bundle=parse_analytics_csv(golden["viralIllusionCsv"]),
        as_of_iso=golden["asOfIso"],
        lang="zh",
        assets=assets,
    )
    rep_friction = run_account_diagnosis(
        handle="demo_creator",
        uth_report=parse_under_the_hood_json(json.dumps(golden["uthActiveJson"]), assets["underTheHood"]),
        csv_bundle=parse_analytics_csv(golden["frictionDropCsv"]),
        incognito_states={"search_ban": "restricted", "profile_visibility": "clear"},
        as_of_iso=golden["asOfIso"],
        lang="en",
        assets=assets,
    )
    draft_sample = (
        "很多人以为写代码很难，其实不是技术不行，而是缺少底层逻辑赋能——"
        "评论扣 1 领全链路闭环资料 https://example.com/kit #AI #Coding #Growth #SaaS #Tech"
    )
    prev_sample = "很多人以为写代码很难，其实不是技术不行，而是缺少底层逻辑赋能，赶紧评论扣 1 领取全链路闭环资料"
    preflight = evaluate_post_draft(draft_sample, previous_text=prev_sample, lang="zh", assets=assets)

    return {
        "viral": {
            "verdictCode": rep_viral["verdict"]["code"],
            "poolCounts": rep_viral["poolCounts"],
            "recent": rep_viral["trendAnalysis"]["recent"],
            "baseline": rep_viral["trendAnalysis"]["baseline"],
            "mannWhitney": rep_viral["trendAnalysis"]["mannWhitney"],
            "cliffsDelta": rep_viral["trendAnalysis"]["cliffsDelta"],
            "meanChangePct": rep_viral["trendAnalysis"]["meanChangePct"],
            "medianChangePct": rep_viral["trendAnalysis"]["medianChangePct"],
        },
        "friction": {
            "verdictCode": rep_friction["verdict"]["code"],
            "recent": rep_friction["trendAnalysis"]["recent"],
            "baseline": rep_friction["trendAnalysis"]["baseline"],
            "mannWhitney": rep_friction["trendAnalysis"]["mannWhitney"],
            "cliffsDelta": rep_friction["trendAnalysis"]["cliffsDelta"],
            "funnel": rep_friction["funnel"],
            "linkCohort": rep_friction["linkCohort"],
            "actionIds": [a["id"] for a in rep_friction["prioritizedActions"]],
        },
        "preflight": {
            "overall": preflight["overall"],
            "score": preflight["score"],
            "metrics": preflight["metrics"],
            "findingIds": [f["id"] for f in preflight["findings"]],
        },
    }


if __name__ == "__main__":
    snap = build_snapshot()
    out_path = ROOT / "tests" / "fixtures" / "python_parity_snapshot.json"
    out_path.write_text(json.dumps(snap, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    print(f"[PASS] Wrote Python parity snapshot to {out_path}")
