#!/usr/bin/env python3
"""Synchronize canonical rules/ JSON files into both Skill assets and Web generated modules."""

from __future__ import annotations

import json
from pathlib import Path

RULE_FILES = (
    "analysis-thresholds.json",
    "under-the-hood-labels.json",
    "incognito-checks.json",
    "human-voice-rules.json",
    "preflight-rules.json",
    "ai-diagnosis-prompts.json",
)


def repo_root() -> Path:
    return Path(__file__).resolve().parent.parent


def sync_all() -> list[str]:
    root = repo_root()
    rules_dir = root / "rules"
    targets = (
        root / "skills" / "x-health-kit" / "assets",
        root / "web" / "src" / "generated",
    )
    for target_dir in targets:
        target_dir.mkdir(parents=True, exist_ok=True)

    synced: list[str] = []
    for name in RULE_FILES:
        src = rules_dir / name
        if not src.is_file():
            raise FileNotFoundError(f"Missing canonical rule file: {src}")
        parsed = json.loads(src.read_text(encoding="utf-8"))
        normalized = json.dumps(parsed, ensure_ascii=False, indent=2) + "\n"
        src.write_text(normalized, encoding="utf-8", newline="\n")
        for target_dir in targets:
            dst = target_dir / name
            dst.write_text(normalized, encoding="utf-8", newline="\n")
        synced.append(name)
    return synced


if __name__ == "__main__":
    updated = sync_all()
    print(f"Synced {len(updated)} rule files to skills/x-health-kit/assets and web/src/generated.")
