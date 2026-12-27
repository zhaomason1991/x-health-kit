#!/usr/bin/env python3
"""Deterministic nonparametric statistics and bounded text-similarity algorithms (stdlib only)."""

from __future__ import annotations

import math
import re
from typing import Sequence

URL_STRIP_RE = re.compile(r"https?://\S+", re.IGNORECASE)
LATIN_TOKEN_RE = re.compile(r"[a-z0-9_]+")
CJK_CHAR_RE = re.compile(r"[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]")


def quantile_r7(sorted_vals: Sequence[float], q: float) -> float:
    """R-7 linear interpolation quantile (matches NumPy/Excel default; mirrored identically in TypeScript)."""
    n = len(sorted_vals)
    if n == 0:
        return 0.0
    if n == 1:
        return float(sorted_vals[0])
    idx = q * (n - 1)
    lo = int(math.floor(idx))
    hi = int(math.ceil(idx))
    if lo == hi:
        return float(sorted_vals[lo])
    frac = idx - lo
    return float(sorted_vals[lo]) * (1.0 - frac) + float(sorted_vals[hi]) * frac


def robust_summary(values: Sequence[float]) -> dict[str, float | int]:
    n = len(values)
    if n == 0:
        return {
            "count": 0,
            "mean": 0.0,
            "median": 0.0,
            "q1": 0.0,
            "q3": 0.0,
            "iqr": 0.0,
            "mad": 0.0,
        }
    s = sorted(float(v) for v in values)
    mean_val = sum(s) / n
    med = quantile_r7(s, 0.5)
    q1 = quantile_r7(s, 0.25)
    q3 = quantile_r7(s, 0.75)
    iqr = q3 - q1
    abs_devs = sorted(abs(v - med) for v in s)
    mad = quantile_r7(abs_devs, 0.5)
    return {
        "count": n,
        "mean": round(mean_val, 4),
        "median": round(med, 4),
        "q1": round(q1, 4),
        "q3": round(q3, 4),
        "iqr": round(iqr, 4),
        "mad": round(mad, 4),
    }


def cliffs_delta(recent: Sequence[float], baseline: Sequence[float]) -> dict[str, float | str]:
    n1 = len(recent)
    n2 = len(baseline)
    if n1 == 0 or n2 == 0:
        return {"delta": 0.0, "magnitude": "insufficient"}
    greater = 0
    less = 0
    for r in recent:
        for b in baseline:
            if r > b:
                greater += 1
            elif r < b:
                less += 1
    delta = (greater - less) / (n1 * n2)
    abs_d = abs(delta)
    if abs_d < 0.147:
        mag = "negligible"
    elif abs_d < 0.33:
        mag = "small"
    elif abs_d < 0.474:
        mag = "medium"
    else:
        mag = "large"
    return {"delta": round(delta, 6), "magnitude": mag}


def _exact_mann_whitney_p(u_obs: int, n1: int, n2: int) -> float:
    """Exact two-sided p-value when there are no ties and n1 * n2 <= exact_max_product."""
    max_u = n1 * n2
    # dp[j][u] = number of sequences with current i items of group 1 and j items of group 2 yielding U = u
    dp: list[list[int]] = [[0] * (max_u + 1) for _ in range(n2 + 1)]
    for j in range(n2 + 1):
        dp[j][0] = 1

    for i in range(1, n1 + 1):
        new_dp: list[list[int]] = [[0] * (max_u + 1) for _ in range(n2 + 1)]
        new_dp[0][0] = 1
        for j in range(1, n2 + 1):
            limit = i * j
            row_prev_i = dp[j]       # last item placed is from group 1 -> adds j to U
            row_prev_j = new_dp[j - 1]  # last item placed is from group 2 -> adds 0 to U
            cur_row = new_dp[j]
            for u in range(limit + 1):
                ways = row_prev_j[u]
                if u >= j:
                    ways += row_prev_i[u - j]
                cur_row[u] = ways
        dp = new_dp

    dist = dp[n2]
    total = sum(dist)
    if total == 0:
        return 1.0
    lower = sum(dist[: u_obs + 1]) / total
    upper = sum(dist[u_obs:]) / total
    return min(1.0, 2.0 * min(lower, upper))


def mann_whitney_u(
    recent: Sequence[float],
    baseline: Sequence[float],
    exact_max_product: int = 400,
) -> dict[str, float | str]:
    """Two-sided Mann-Whitney U test (exact DP without ties for small samples; tie- & continuity-corrected normal otherwise)."""
    n1 = len(recent)
    n2 = len(baseline)
    if n1 == 0 or n2 == 0:
        return {"u": 0.0, "pValue": 1.0, "method": "insufficient"}

    combined: list[tuple[float, int]] = [(float(v), 0) for v in recent] + [(float(v), 1) for v in baseline]
    combined.sort(key=lambda x: x[0])
    total_n = n1 + n2

    rank_sum_1 = 0.0
    tie_term_sum = 0.0
    has_ties = False
    idx = 0
    while idx < total_n:
        end = idx + 1
        val = combined[idx][0]
        while end < total_n and combined[end][0] == val:
            end += 1
        count = end - idx
        if count > 1:
            has_ties = True
            tie_term_sum += count * count * count - count
        # 1-based average rank for [idx, end)
        avg_rank = (idx + 1 + end) / 2.0
        for k in range(idx, end):
            if combined[k][1] == 0:
                rank_sum_1 += avg_rank
        idx = end

    u1 = rank_sum_1 - (n1 * (n1 + 1)) / 2.0
    u2 = n1 * n2 - u1
    u_min = min(u1, u2)

    if not has_ties and (n1 * n2) <= exact_max_product:
        p_val = _exact_mann_whitney_p(int(round(u1)), n1, n2)
        return {"u": round(u1, 4), "uMin": round(u_min, 4), "pValue": round(p_val, 6), "method": "exact_dp"}

    mean_u = (n1 * n2) / 2.0
    tie_correction = tie_term_sum / (total_n * (total_n - 1)) if total_n > 1 else 0.0
    var_u = (n1 * n2 / 12.0) * ((total_n + 1) - tie_correction)
    if var_u <= 0.0:
        return {"u": round(u1, 4), "uMin": round(u_min, 4), "pValue": 1.0, "method": "degenerate"}

    diff = abs(u1 - mean_u)
    corrected = max(0.0, diff - 0.5)
    z = corrected / math.sqrt(var_u)
    p_val = min(1.0, math.erfc(z / math.sqrt(2.0)))
    return {"u": round(u1, 4), "uMin": round(u_min, 4), "pValue": round(p_val, 6), "method": "normal_tie_corrected"}


def extract_shingles(text: str, max_chars: int = 600) -> set[str]:
    """Extract mixed Latin word 2-grams and CJK character 3-grams with bounded input length and zero backtracking regex."""
    if not text:
        return set()
    cleaned = URL_STRIP_RE.sub(" ", text[:max_chars]).lower()
    shingles: set[str] = set()

    words = LATIN_TOKEN_RE.findall(cleaned)
    if len(words) >= 2:
        for i in range(len(words) - 1):
            shingles.add(f"w:{words[i]}_{words[i + 1]}")
    elif len(words) == 1:
        shingles.add(f"w:{words[0]}")

    cjk_chars = CJK_CHAR_RE.findall(cleaned)
    if len(cjk_chars) >= 3:
        for i in range(len(cjk_chars) - 2):
            shingles.add(f"c:{cjk_chars[i]}{cjk_chars[i + 1]}{cjk_chars[i + 2]}")
    elif len(cjk_chars) > 0:
        shingles.add("c:" + "".join(cjk_chars))

    return shingles


def find_duplicate_pairs(
    posts: Sequence[dict[str, str]],
    max_posts: int = 120,
    max_chars: int = 600,
    warn_threshold: float = 0.45,
    top_k: int = 10,
) -> list[dict[str, str | float]]:
    """Bounded O(N) inverted-index prefiltered Jaccard similarity over at most `max_posts` recent non-repost items."""
    window = list(posts[:max_posts])
    shingle_sets: list[set[str]] = [extract_shingles(item.get("text", ""), max_chars=max_chars) for item in window]

    inverted: dict[str, list[int]] = {}
    for idx, sset in enumerate(shingle_sets):
        if len(sset) < 2:
            continue
        for token in sset:
            bucket = inverted.setdefault(token, [])
            if len(bucket) < 60:
                bucket.append(idx)

    candidate_pairs: set[tuple[int, int]] = set()
    for indices in inverted.values():
        m = len(indices)
        for a in range(m):
            ia = indices[a]
            for b in range(a + 1, m):
                ib = indices[b]
                pair = (ia, ib) if ia < ib else (ib, ia)
                candidate_pairs.add(pair)

    results: list[dict[str, str | float]] = []
    for i, j in sorted(candidate_pairs):
        sa = shingle_sets[i]
        sb = shingle_sets[j]
        union_len = len(sa | sb)
        if union_len == 0:
            continue
        sim = len(sa & sb) / union_len
        if sim >= warn_threshold:
            results.append(
                {
                    "idA": window[i].get("id", str(i)),
                    "idB": window[j].get("id", str(j)),
                    "createdAtA": window[i].get("createdAt", ""),
                    "createdAtB": window[j].get("createdAt", ""),
                    "snippetA": window[i].get("text", "")[:120],
                    "snippetB": window[j].get("text", "")[:120],
                    "similarity": round(sim, 4),
                }
            )

    results.sort(key=lambda r: (-float(r["similarity"]), str(r["idA"]), str(r["idB"])))
    return results[:top_k]


def shannon_entropy(counts: Sequence[int]) -> dict[str, float]:
    positive = [c for c in counts if c > 0]
    total = sum(positive)
    k = len(counts)
    if total == 0 or k <= 1:
        return {"entropy": 0.0, "normalized": 0.0}
    ent = 0.0
    for c in positive:
        p = c / total
        ent -= p * math.log2(p)
    max_ent = math.log2(k)
    norm = ent / max_ent if max_ent > 0 else 0.0
    return {"entropy": round(ent, 4), "normalized": round(norm, 4)}
