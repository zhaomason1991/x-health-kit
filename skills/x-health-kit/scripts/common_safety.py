#!/usr/bin/env python3
"""Local filesystem safety, PII redaction, and prompt-injection isolation helpers (stdlib only)."""

from __future__ import annotations

import os
import re
import stat
from pathlib import Path

DOS_RESERVED_NAMES = frozenset(
    {
        "CON", "PRN", "AUX", "NUL",
        *(f"COM{i}" for i in range(1, 10)),
        *(f"LPT{i}" for i in range(1, 10)),
    }
)

SENSITIVE_DIR_SEGMENTS = frozenset(
    {
        ".ssh", ".aws", ".gnupg", ".kube", ".secrets", ".docker",
        "system32", "syswow64", "etc", "proc", "sys", "dev",
    }
)

HANDLE_RE = re.compile(r"^[A-Za-z0-9_]{1,15}$")
EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,24}")
SECRET_TOKEN_RE = re.compile(
    r"\b(?:sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{16,}|AIza[0-9A-Za-z_-]{20,}|xox[baprs]-[A-Za-z0-9-]{16,})\b"
)
COOKIE_PAIR_RE = re.compile(r"\b(?:auth_token|ct0|twid)\s*[:=]\s*[^\s,;\"']+", re.IGNORECASE)
PHONE_RE = re.compile(
    r"(?<!\d)(?:(?:\+\d{1,3}[\s.-]?)?\(?\d{3}\)?[\s.-]\d{3,4}[\s.-]\d{4}|(?:\+?86[\s.-]?)?1[3-9]\d{9})(?!\d)"
)

FILE_ATTRIBUTE_REPARSE_POINT = 0x0400


class SafetyError(ValueError):
    """Raised when an input path or payload violates local safety red lines."""


def sanitize_handle(raw: str | None) -> str:
    if not raw:
        return ""
    cleaned = raw.strip()
    if cleaned.startswith("@"):
        cleaned = cleaned[1:].strip()
    if not cleaned:
        return ""
    if not HANDLE_RE.fullmatch(cleaned):
        raise SafetyError(f"Invalid X handle format: {raw!r} (expected 1-15 ASCII letters, digits, or underscores)")
    return cleaned


def _is_reparse_or_symlink(path: Path) -> bool:
    try:
        if path.is_symlink():
            return True
        st = os.lstat(path)
        if stat.S_ISLNK(st.st_mode):
            return True
        win_attrs = getattr(st, "st_file_attributes", 0)
        if win_attrs & FILE_ATTRIBUTE_REPARSE_POINT:
            return True
    except OSError:
        return True
    return False


def validate_safe_input_file(raw_path: str | Path, max_bytes: int) -> Path:
    """Validate an input file path against UNC, device, symlink/junction, system dir, and size limits."""
    s = str(raw_path).strip()
    if not s:
        raise SafetyError("Empty file path is not allowed.")

    # Block UNC paths (\\server\share or //server/share) and Windows device paths (\\.\ or \\?\)
    if s.startswith("\\\\") or s.startswith("//"):
        raise SafetyError("UNC network paths and Windows device paths are blocked for local credential safety.")

    candidate = Path(s).expanduser()

    # Check raw segments before resolving to catch DOS device names and symlinks along the chain
    for part in candidate.parts:
        stem = part.split(".")[0].upper()
        if stem in DOS_RESERVED_NAMES:
            raise SafetyError(f"Windows reserved device name is forbidden: {part!r}")
        if part.lower() in SENSITIVE_DIR_SEGMENTS:
            raise SafetyError(f"Access to sensitive directory segment is forbidden: {part!r}")

    # Inspect candidate and existing ancestors for symlinks / NTFS junctions before resolving
    probe = candidate if candidate.is_absolute() else (Path.cwd() / candidate)
    cur = probe
    while True:
        if cur.exists() or cur.is_symlink():
            if _is_reparse_or_symlink(cur):
                raise SafetyError(f"Symlinks and NTFS junctions are forbidden: {cur}")
        parent = cur.parent
        if parent == cur:
            break
        cur = parent

    resolved = probe.resolve(strict=False)
    res_str = str(resolved)
    if res_str.startswith("\\\\") or res_str.startswith("//"):
        raise SafetyError("Resolved path points to a blocked UNC/device target.")

    if resolved == Path(resolved.anchor):
        raise SafetyError("Filesystem root directory cannot be read as an input file.")

    lower_parts = {p.lower() for p in resolved.parts}
    if lower_parts & SENSITIVE_DIR_SEGMENTS:
        raise SafetyError("Resolved path falls inside a restricted system or credential directory.")
    if os.name == "nt" and len(resolved.parts) >= 2 and resolved.parts[1].lower() == "windows":
        raise SafetyError("Reading from the Windows OS directory is forbidden.")

    if not resolved.exists() or not resolved.is_file():
        raise SafetyError(f"Input file does not exist or is not a regular file: {raw_path}")

    if _is_reparse_or_symlink(resolved):
        raise SafetyError("Target file is a symlink or reparse point.")

    size = resolved.stat().st_size
    if size > max_bytes:
        limit_mb = max_bytes / (1024 * 1024)
        actual_mb = size / (1024 * 1024)
        raise SafetyError(f"File size ({actual_mb:.2f} MB) exceeds safety cap ({limit_mb:.1f} MB).")

    return resolved


def read_safe_text_file(raw_path: str | Path, max_bytes: int) -> str:
    safe_path = validate_safe_input_file(raw_path, max_bytes=max_bytes)
    raw = safe_path.read_bytes()
    if len(raw) > max_bytes:
        raise SafetyError("File grew beyond safety byte cap during read.")
    try:
        return raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        return raw.decode("utf-8", errors="replace")


def redact_pii(text: str, max_chars: int = 120) -> str:
    if not text:
        return ""
    cleaned = " ".join(text.split())
    cleaned = SECRET_TOKEN_RE.sub("[REDACTED_TOKEN]", cleaned)
    cleaned = COOKIE_PAIR_RE.sub("[REDACTED_CREDENTIAL]", cleaned)
    cleaned = EMAIL_RE.sub("[REDACTED_EMAIL]", cleaned)
    cleaned = PHONE_RE.sub("[REDACTED_PHONE]", cleaned)
    if max_chars > 0 and len(cleaned) > max_chars:
        return cleaned[: max_chars - 1].rstrip() + "…"
    return cleaned


def wrap_untrusted_samples(lines: list[str]) -> str:
    body = "\n".join(lines) if lines else "(none)"
    return f"<UNTRUSTED_POST_SAMPLES>\n{body}\n</UNTRUSTED_POST_SAMPLES>"
