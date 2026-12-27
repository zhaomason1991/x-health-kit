#!/usr/bin/env python3
"""Verify byte-level parity across rules/, skills/x-health-kit/assets/, and web/src/generated/."""

from __future__ import annotations

import json
import os
import re
import sys
from pathlib import Path

from sync_rules import RULE_FILES, repo_root


def build_forbidden_patterns() -> list[re.Pattern[str]]:
    patterns = [
        re.compile(r"[A-Za-z]:\\\\Users\\\\", re.IGNORECASE),
        re.compile(r"[A-Za-z]:/Users/", re.IGNORECASE),
        re.compile(r"(?<![A-Za-z0-9])(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}"),
        re.compile(r"(?<![A-Za-z0-9])sk-[A-Za-z0-9_-]{20,}"),
        re.compile(r"\b(?:auth_token|ct0)\s*=\s*[A-Za-z0-9]{16,}", re.IGNORECASE),
    ]
    current_user = (os.environ.get("USERNAME") or os.environ.get("USER") or "").strip()
    if len(current_user) >= 3 and current_user.lower() not in {"runner", "root", "user", "admin"}:
        patterns.append(re.compile(re.escape(current_user), re.IGNORECASE))
    return patterns

EXPECTED_COUNTS = {
    "accountLabels": 12,
    "postLabels": 23,
    "takedowns": 5,
}


def verify() -> int:
    root = repo_root()
    rules_dir = root / "rules"
    targets = (
        root / "skills" / "x-health-kit" / "assets",
        root / "web" / "src" / "generated",
    )
    errors: list[str] = []
    forbidden_patterns = build_forbidden_patterns()

    for name in RULE_FILES:
        src = rules_dir / name
        if not src.is_file():
            errors.append(f"Missing canonical rule file: {src}")
            continue
        raw = src.read_bytes()
        text = raw.decode("utf-8")
        try:
            data = json.loads(text)
        except json.JSONDecodeError as exc:
            errors.append(f"Invalid JSON in {src}: {exc}")
            continue

        if data.get("schemaVersion") != "1.0.0":
            errors.append(f"{name}: missing or unexpected schemaVersion")

        for pattern in forbidden_patterns:
            if pattern.search(text):
                errors.append(f"{name}: matched forbidden personal/path leak pattern")

        for target_dir in targets:
            dst = target_dir / name
            if not dst.is_file():
                errors.append(f"Missing synced copy: {dst}")
            elif dst.read_bytes() != raw:
                errors.append(f"Out-of-sync rule copy: {dst} (run `python -B scripts/sync_rules.py`)")

    labels_path = rules_dir / "under-the-hood-labels.json"
    if labels_path.is_file():
        labels_data = json.loads(labels_path.read_text(encoding="utf-8"))
        for key, count in EXPECTED_COUNTS.items():
            actual = len(labels_data.get(key, {}))
            if actual != count:
                errors.append(f"under-the-hood-labels.json {key} expected {count} entries, got {actual}")

    if errors:
        for err in errors:
            print(f"[FAIL] {err}", file=sys.stderr)
        return 1

    print(f"[PASS] Verified {len(RULE_FILES)} canonical rule files, schema counts, leak checks, and dual-target parity.")
    return 0


if __name__ == "__main__":
    sys.exit(verify())
