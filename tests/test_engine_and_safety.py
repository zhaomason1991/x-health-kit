#!/usr/bin/env python3
"""Comprehensive unit tests for x-health-kit statistics, parsers, differential diagnosis, local safety, and anti-slop copy."""

from __future__ import annotations

import json
import os
import sys
import tempfile
import time
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SCRIPTS_DIR = ROOT / "skills" / "x-health-kit" / "scripts"
REPO_SCRIPTS_DIR = ROOT / "scripts"
sys.path.insert(0, str(SCRIPTS_DIR))
sys.path.insert(0, str(REPO_SCRIPTS_DIR))

import verify_sync  # noqa: E402
from analyze_account_health import run_account_diagnosis  # noqa: E402
from check_post_risk import evaluate_post_draft, load_skill_assets  # noqa: E402
from common_safety import SafetyError, redact_pii, sanitize_handle, validate_safe_input_file  # noqa: E402
from data_parsers import (  # noqa: E402
    parse_analytics_csv,
    parse_pasted_posts,
    parse_tweets_js,
    parse_under_the_hood_json,
)
from stats_core import cliffs_delta, find_duplicate_pairs, mann_whitney_u, robust_summary  # noqa: E402


class TestXHealthKitEngine(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.assets = load_skill_assets()
        cls.golden = json.loads((ROOT / "tests" / "fixtures" / "golden_cases.json").read_text(encoding="utf-8"))

    def test_rules_sync_and_leak_guard(self) -> None:
        self.assertEqual(verify_sync.verify(), 0)

    def test_viral_regression_illusion_and_three_pool_hygiene(self) -> None:
        csv_bundle = parse_analytics_csv(self.golden["viralIllusionCsv"])
        report = run_account_diagnosis(
            handle="@demo_creator",
            csv_bundle=csv_bundle,
            as_of_iso=self.golden["asOfIso"],
            lang="zh",
            assets=self.assets,
        )
        # 1 immature post (<48h), 1 RT repost, 1 @reply excluded from mature originals -> 12 mature originals
        self.assertEqual(report["poolCounts"]["immatureExcludedUnder48h"], 1)
        self.assertEqual(report["poolCounts"]["matureReposts"], 1)
        self.assertEqual(report["poolCounts"]["matureReplies"], 1)
        self.assertEqual(report["poolCounts"]["matureOriginals"], 12)
        self.assertEqual(report["verdict"]["code"], "L4_VIRAL_REGRESSION_ILLUSION")
        self.assertFalse(report["trendAnalysis"]["isSignificantDrop"])
        self.assertTrue(report["trendAnalysis"]["isViralRegressionIllusion"])

    def test_significant_friction_drop_link_and_cadence_cohorts(self) -> None:
        csv_bundle = parse_analytics_csv(self.golden["frictionDropCsv"])
        report = run_account_diagnosis(
            handle="demo_creator",
            csv_bundle=csv_bundle,
            as_of_iso=self.golden["asOfIso"],
            lang="en",
            assets=self.assets,
        )
        self.assertEqual(report["verdict"]["code"], "L3_DISTRIBUTION_FRICTION")
        self.assertTrue(report["trendAnalysis"]["isSignificantDrop"])
        self.assertEqual(report["trendAnalysis"]["mannWhitney"]["method"], "exact_dp")
        self.assertLess(report["trendAnalysis"]["mannWhitney"]["pValue"], 0.01)
        self.assertEqual(report["trendAnalysis"]["cliffsDelta"]["delta"], -1.0)
        self.assertTrue(report["linkCohort"]["available"])
        self.assertTrue(report["linkCohort"]["penalized"])
        self.assertTrue(report["funnel"]["available"])
        self.assertTrue(report["funnel"]["highValueSignalDecay"])

    def test_under_the_hood_labels_aliases_and_postid_cross_match(self) -> None:
        uth = parse_under_the_hood_json(json.dumps(self.golden["uthActiveJson"]), self.assets["underTheHood"])
        csv_bundle = parse_analytics_csv(self.golden["frictionDropCsv"])
        report = run_account_diagnosis(
            handle="demo_creator",
            incognito_states={"search_ban": "restricted", "profile_visibility": "clear"},
            uth_report=uth,
            csv_bundle=csv_bundle,
            as_of_iso=self.golden["asOfIso"],
            lang="zh",
            assets=self.assets,
        )
        self.assertEqual(report["verdict"]["code"], "L1_HARD_RESTRICTION")
        self.assertEqual(len(uth["postLabels"]), 3)
        bystander = [x for x in uth["postLabels"] if x["canonical"] == "BystanderReport"][0]
        self.assertIn("DE", bystander["countries"])
        self.assertIn("https://help.x.com/forms/dsa/appeal", bystander["appealUrls"])
        matched_ids = {m["postId"] for m in report["uthSummary"]["matchedPosts"] if m["snippet"]}
        self.assertIn("900102", matched_ids)
        self.assertIn("900108", matched_ids)

    def test_login_wall_never_triggers_false_positive_ban(self) -> None:
        report = run_account_diagnosis(
            handle="clean_account",
            incognito_states={
                "profile_visibility": "clear",
                "search_suggestion": "login_wall",
                "search_ban": "login_wall",
            },
            as_of_iso=self.golden["asOfIso"],
            lang="zh",
            assets=self.assets,
        )
        self.assertNotEqual(report["verdict"]["code"], "L1_HARD_RESTRICTION")
        self.assertEqual(report["verdict"]["code"], "L4_HEALTHY_STABLE")

    def test_tweets_js_media_tco_not_misclassified_as_external_link(self) -> None:
        payload = 'window.YTD.tweets.part0 = ' + json.dumps(
            [
                {
                    "tweet": {
                        "id_str": "501",
                        "created_at": "Wed Dec 10 12:00:00 +0000 2026",
                        "full_text": "Native screenshot walkthrough https://t.co/mediaOnly123",
                        "favorite_count": "45",
                        "retweet_count": "9",
                        "entities": {
                            "urls": [
                                {"url": "https://t.co/mediaOnly123", "expanded_url": "https://x.com/demo/status/501/photo/1"}
                            ],
                            "media": [{"id_str": "1"}],
                            "hashtags": [],
                            "user_mentions": [],
                        },
                    }
                },
                {
                    "tweet": {
                        "id_str": "502",
                        "created_at": "Thu Dec 11 12:00:00 +0000 2026",
                        "full_text": "External SaaS landing page https://t.co/extLink999",
                        "favorite_count": "12",
                        "retweet_count": "1",
                        "entities": {
                            "urls": [
                                {"url": "https://t.co/extLink999", "expanded_url": "https://my-product.example.org/pricing"}
                            ],
                            "hashtags": [{"text": "saas"}],
                            "user_mentions": [],
                        },
                    }
                },
            ]
        )
        parsed = parse_tweets_js(payload)
        self.assertEqual(len(parsed["posts"]), 2)
        self.assertFalse(parsed["posts"][0]["hasExternalLink"])
        self.assertTrue(parsed["posts"][0]["hasMedia"])
        self.assertEqual(parsed["posts"][0]["likes"], 45)
        self.assertTrue(parsed["posts"][1]["hasExternalLink"])

    def test_analytics_overview_daily_table_supported(self) -> None:
        lines = ["Date,Impressions,Likes,Engagements,Bookmarks,Replies,Reposts,Profile visits"]
        for day in range(1, 29):
            imp = 350 if day >= 16 else 1600
            lines.append(f"2026-11-{day:02d},{imp},20,80,5,4,2,10")
        parsed = parse_analytics_csv("\n".join(lines))
        self.assertEqual(parsed["mode"], "overview_daily")
        rep = run_account_diagnosis(csv_bundle=parsed, as_of_iso="2026-12-25T12:00:00Z", assets=self.assets)
        self.assertTrue(rep["trendAnalysis"]["available"])
        self.assertTrue(rep["trendAnalysis"]["isSignificantDrop"])

    def test_preflight_catches_bait_links_hashtags_duplicates_and_ai_slop(self) -> None:
        draft = (
            "很多人以为写代码很难，其实不是技术不行，而是缺少底层逻辑赋能——"
            "评论扣 1 领全链路闭环资料 https://example.com/kit #AI #Coding #Growth #SaaS #Tech"
        )
        prev = "很多人以为写代码很难，其实不是技术不行，而是缺少底层逻辑赋能，赶紧评论扣 1 领取全链路闭环资料"
        res = evaluate_post_draft(draft, previous_text=prev, lang="zh", assets=self.assets)
        self.assertEqual(res["overall"], "risk")
        ids = {f["id"] for f in res["findings"]}
        self.assertIn("external_link_in_body", ids)
        self.assertIn("engagement_bait_triggers", ids)
        self.assertIn("hashtag_overload", ids)
        self.assertIn("duplicate_similarity", ids)
        self.assertIn("ai_slop_tone", ids)

    def test_safety_guards_unc_device_pii_and_bounded_redos_performance(self) -> None:
        with self.assertRaises(SafetyError):
            validate_safe_input_file(r"\\attacker-server\share\uth.json", max_bytes=1024)
        with self.assertRaises(SafetyError):
            validate_safe_input_file("CON.txt", max_bytes=1024)
        with self.assertRaises(SafetyError):
            validate_safe_input_file(str(Path.home() / ".ssh" / "id_rsa"), max_bytes=1024)
        with self.assertRaises(SafetyError):
            sanitize_handle("bad/handle?x=1")

        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False, encoding="utf-8") as tmp:
            tmp.write("x" * 2048)
            tmp_path = tmp.name
        try:
            with self.assertRaises(SafetyError):
                validate_safe_input_file(tmp_path, max_bytes=512)
        finally:
            os.remove(tmp_path)

        fake_key = "sk-" + ("abcdef123456" * 2)
        dirty = f"Contact bob.smith@company.io or +1 415-555-0199 with key {fake_key} and auth_token=998877665544332211"
        redacted = redact_pii(dirty, max_chars=200)
        self.assertNotIn("bob.smith@company.io", redacted)
        self.assertNotIn("415-555-0199", redacted)
        self.assertNotIn(fake_key[:9], redacted)
        self.assertNotIn("998877665544332211", redacted)

        # Bounded runtime against 100 KB pathological repeated input and 300 posts similarity cap
        t0 = time.perf_counter()
        huge_evil = ("a" * 50000) + " https://example.com/" + ("!" * 50000)
        _ = evaluate_post_draft(huge_evil, previous_text=huge_evil, lang="en", assets=self.assets)
        many_posts = [{"id": str(i), "createdAt": "", "text": f"Post template number {i % 5} about building local tools"} for i in range(300)]
        dups = find_duplicate_pairs(many_posts)
        elapsed = time.perf_counter() - t0
        self.assertGreater(len(dups), 0)
        self.assertLess(elapsed, 0.5, f"Bounded algorithms took too long ({elapsed:.3f}s)")

    def test_product_copy_contains_zero_banned_ai_slop(self) -> None:
        voice = self.assets["humanVoice"]
        zh_banned = set(voice["zhBannedWords"])
        en_banned = {w.lower() for w in voice["enBannedWords"]}

        files_to_audit = [
            ROOT / "rules" / "under-the-hood-labels.json",
            ROOT / "rules" / "incognito-checks.json",
            ROOT / "rules" / "preflight-rules.json",
            ROOT / "skills" / "x-health-kit" / "SKILL.md",
            ROOT / "skills" / "x-health-kit" / "references" / "methodology-and-recovery.md",
        ]
        for path in files_to_audit:
            content = path.read_text(encoding="utf-8")
            # SKILL.md explicitly lists banned words inside its negative rule instruction; skip that single guardrail sentence
            check_text = content
            if path.name == "SKILL.md":
                check_text = "\n".join(line for line in content.splitlines() if "Never use AI filler" not in line)
            for bw in zh_banned:
                self.assertNotIn(bw, check_text, f"Found banned ZH AI-slop word {bw!r} in {path.name}")
            lower = check_text.lower()
            for ew in en_banned:
                self.assertNotRegex(lower, rf"\b{ew}\b", f"Found banned EN AI-slop word {ew!r} in {path.name}")


if __name__ == "__main__":
    unittest.main(verbosity=2)
