#!/usr/bin/env python3
"""Safe local parsers for X Under the Hood JSON, Analytics CSV (Content & Overview), tweets.js, and pasted text."""

from __future__ import annotations

import csv
import io
import json
import re
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from typing import Any
from urllib.parse import urlparse

INTERNAL_X_HOSTS = frozenset({"x.com", "www.x.com", "twitter.com", "www.twitter.com", "pic.twitter.com", "mobile.twitter.com"})
TWEETS_JS_PREFIX_RE = re.compile(r"^\s*window\.YTD\.tweets\.part\d+\s*=\s*", re.ASCII)
TAKEDOWN_PARENS_RE = re.compile(r"^([A-Za-z_]+)\(([^)]{1,120})\)$")
HTTP_URL_RE = re.compile(r"https?://[^\s<>()\"']+", re.IGNORECASE)
HASHTAG_RE = re.compile(r"(?:^|\s)#([A-Za-z0-9_\u4e00-\u9fff\u3040-\u30ff]+)")
MENTION_RE = re.compile(r"(?:^|\s)@([A-Za-z0-9_]{1,15})")


def _normalize_label_code(code: str) -> str:
    return code.replace("_", "").upper()


def parse_iso_or_twitter_date(raw: str | None) -> str | None:
    """Normalize diverse X date strings into UTC ISO-8601 `YYYY-MM-DDTHH:MM:SSZ`."""
    if not raw:
        return None
    s = raw.strip()
    if not s:
        return None

    # Standard Twitter archive format: "Thu Jun 25 17:00:30 +0000 2020" or Analytics "Wed, Dec 10, 2026"
    for fmt in (
        "%a %b %d %H:%M:%S %z %Y",
        "%Y-%m-%d %H:%M:%S%z",
        "%Y-%m-%d %H:%M %z",
        "%Y-%m-%dT%H:%M:%S.%fZ",
        "%Y-%m-%dT%H:%M:%SZ",
        "%Y-%m-%d %H:%M:%S",
        "%Y-%m-%d",
        "%a, %b %d, %Y",
        "%b %d, %Y",
        "%m/%d/%Y",
    ):
        try:
            dt = datetime.strptime(s, fmt)
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            else:
                dt = dt.astimezone(timezone.utc)
            return dt.strftime("%Y-%m-%dT%H:%M:%SZ")
        except ValueError:
            continue

    try:
        dt = datetime.fromisoformat(s.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        else:
            dt = dt.astimezone(timezone.utc)
        return dt.strftime("%Y-%m-%dT%H:%M:%SZ")
    except ValueError:
        pass

    try:
        dt = parsedate_to_datetime(s)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        else:
            dt = dt.astimezone(timezone.utc)
        return dt.strftime("%Y-%m-%dT%H:%M:%SZ")
    except (TypeError, ValueError):
        return None


def _safe_int(val: Any) -> int:
    if val is None or isinstance(val, bool):
        return 0
    if isinstance(val, (int, float)):
        return int(round(val))
    s = str(val).strip().replace(",", "")
    if not s or s == "-":
        return 0
    try:
        return int(float(s))
    except ValueError:
        return 0


def _is_external_url(url_str: str) -> bool:
    try:
        parsed = urlparse(url_str)
        host = (parsed.hostname or "").lower()
        if not host:
            return False
        if host in INTERNAL_X_HOSTS or host.endswith(".twitter.com") or host.endswith(".x.com"):
            return False
        # Note: bare t.co in plain CSV/text without expanded_url may be media or external; handled by caller
        if host == "t.co":
            return False
        return True
    except ValueError:
        return False


def _extract_text_signals(text: str) -> tuple[int, int, bool, bool]:
    hashtags = len(HASHTAG_RE.findall(text))
    mentions = len(MENTION_RE.findall(text))
    urls = HTTP_URL_RE.findall(text)
    has_non_tco_ext = any(_is_external_url(u) for u in urls)
    has_tco = any("t.co/" in u.lower() for u in urls)
    return hashtags, mentions, has_non_tco_ext, has_tco


def classify_post_type(text: str, is_reply_flag: bool = False) -> str:
    stripped = text.lstrip()
    if stripped.startswith("RT @"):
        return "repost"
    if is_reply_flag or stripped.startswith("@"):
        return "reply"
    return "original"


def parse_under_the_hood_json(raw_text: str, labels_catalog: dict[str, Any]) -> dict[str, Any]:
    """Parse X official Under the Hood reportJson (or raw UthUserMonthAggregate variant) safely."""
    cleaned = raw_text.lstrip("\ufeff").strip()
    obj = json.loads(cleaned)
    if not isinstance(obj, dict):
        raise ValueError("Under the Hood JSON root must be an object.")

    # Unwrap GraphQL envelope if user saved API response `{ reportJson: "{...}" }`
    if isinstance(obj.get("reportJson"), str):
        obj = json.loads(obj["reportJson"])
    elif isinstance(obj.get("data"), dict):
        inner = obj["data"]
        for v in inner.values():
            if isinstance(v, dict) and isinstance(v.get("reportJson"), str):
                obj = json.loads(v["reportJson"])
                break

    post_aliases: dict[str, str] = labels_catalog.get("postLabelAliases", {})
    post_catalog: dict[str, Any] = labels_catalog.get("postLabels", {})
    account_catalog: dict[str, Any] = labels_catalog.get("accountLabels", {})
    takedown_catalog: dict[str, Any] = labels_catalog.get("takedowns", {})
    appeal_urls: dict[str, str] = labels_catalog.get("appealUrls", {})
    eu_codes = set(labels_catalog.get("euCountryCodes", []))

    norm_post_map = {_normalize_label_code(k): k for k in post_catalog}
    for alias_k, target_k in post_aliases.items():
        norm_post_map[_normalize_label_code(alias_k)] = target_k
    norm_acct_map = {_normalize_label_code(k): k for k in account_catalog}
    norm_takedown_map = {_normalize_label_code(k): k for k in takedown_catalog}

    def resolve_appeals(base_key: str, countries: list[str], official_how: str | None) -> list[str]:
        urls: list[str] = []
        if base_key in {"Dmca", "is_dmca"} or "xy" in countries:
            if appeal_urls.get("dmca"):
                urls.append(appeal_urls["dmca"])
        if base_key == "LegalRequest" and "jp" in countries and appeal_urls.get("jp"):
            urls.append(appeal_urls["jp"])
        if base_key == "BystanderReport":
            if "gb" in countries and appeal_urls.get("gb"):
                urls.append(appeal_urls["gb"])
            if any(c in eu_codes for c in countries) and appeal_urls.get("eu"):
                urls.append(appeal_urls["eu"])
            if "au" in countries and appeal_urls.get("au"):
                urls.append(appeal_urls["au"])
            if "br" in countries and appeal_urls.get("br"):
                urls.append(appeal_urls["br"])
        if official_how:
            for found in HTTP_URL_RE.findall(official_how):
                clean_u = found.rstrip(").,")
                if clean_u not in urls:
                    urls.append(clean_u)
        return urls

    period_obj = obj.get("period") if isinstance(obj.get("period"), dict) else {}
    if not period_obj and isinstance(obj.get("reportPeriod"), dict):
        period_obj = obj["reportPeriod"]

    start_date = str(period_obj.get("startDate") or "")
    end_date = str(period_obj.get("endDate") or "")
    post_count = _safe_int(obj.get("postCount") or (obj.get("summary") or {}).get("totalPostsInPeriod"))

    # Support both buildReportJson `postLabels` and thrift `postLabelAgg`
    raw_post_labels = obj.get("postLabels")
    if not isinstance(raw_post_labels, list):
        raw_post_labels = obj.get("postLabelAgg") if isinstance(obj.get("postLabelAgg"), list) else []

    parsed_post_labels: list[dict[str, Any]] = []
    for item in raw_post_labels:
        if not isinstance(item, dict):
            continue
        raw_name = str(item.get("label") or "").strip()
        if not raw_name:
            continue

        countries = [str(c).strip().lower() for c in (item.get("countryCodes") or []) if str(c).strip()]
        m = TAKEDOWN_PARENS_RE.match(raw_name)
        base_candidate = raw_name
        if m:
            base_candidate = m.group(1)
            parsed_cc = [c.strip().lower() for c in m.group(2).split(",") if c.strip()]
            for c in parsed_cc:
                if c not in countries:
                    countries.append(c)

        posts_hit = _safe_int(item.get("posts") if "posts" in item else item.get("affectedPostCount"))
        if posts_hit == 0 and isinstance(item.get("days"), list):
            posts_hit = sum(_safe_int(d.get("carried")) for d in item["days"] if isinstance(d, dict))

        post_ids = [str(pid) for pid in (item.get("postIds") or []) if str(pid).isdigit()]
        official_how = str(item.get("howToAppeal")) if item.get("howToAppeal") else None

        norm_code = _normalize_label_code(base_candidate)
        canonical = norm_post_map.get(_normalize_label_code(raw_name)) or norm_post_map.get(norm_code)
        takedown_key = norm_takedown_map.get(norm_code)

        if canonical and canonical in post_catalog:
            meta = post_catalog[canonical]
            kind = "post_label"
        elif takedown_key and takedown_key in takedown_catalog:
            canonical = takedown_key
            meta = takedown_catalog[takedown_key]
            kind = "takedown"
        else:
            canonical = raw_name
            meta = None
            kind = "unknown_official"

        parsed_post_labels.append(
            {
                "rawLabel": raw_name,
                "canonical": canonical,
                "kind": kind,
                "severity": meta["severity"] if meta else "high",
                "posts": posts_hit,
                "totalPostsInMonth": _safe_int(item.get("totalPostsInMonth") or post_count),
                "percentageOfPosts": str(item.get("percentageOfPosts") or ""),
                "countries": [c.upper() for c in countries],
                "postIds": post_ids,
                "howToAppeal": official_how,
                "appealUrls": resolve_appeals(canonical, countries, official_how),
                "officialAbout": str(item.get("about") or item.get("description") or ""),
                "officialEffect": str(item.get("effect") or item.get("visibilityEffect") or ""),
                "meta": meta,
            }
        )

    raw_acct_labels = obj.get("accountLabels")
    if not isinstance(raw_acct_labels, list):
        raw_acct_labels = obj.get("accountLabelAgg") if isinstance(obj.get("accountLabelAgg"), list) else []

    parsed_acct_labels: list[dict[str, Any]] = []
    for item in raw_acct_labels:
        if not isinstance(item, dict):
            continue
        raw_name = str(item.get("label") or "").strip()
        if not raw_name:
            continue

        countries = [str(c).strip().lower() for c in (item.get("countryCodes") or []) if str(c).strip()]
        m = TAKEDOWN_PARENS_RE.match(raw_name)
        base_candidate = raw_name
        if m:
            base_candidate = m.group(1)
            for c in (x.strip().lower() for x in m.group(2).split(",") if x.strip()):
                if c not in countries:
                    countries.append(c)

        days_hit = _safe_int(item.get("days") if "days" in item else item.get("affectedDaysCount"))
        if days_hit == 0 and isinstance(item.get("activeDays"), list):
            days_hit = len(item["activeDays"])
        # Skip explicitly inactive 0-day placeholders unless they came from buildReportJson active rows
        if "affectedDaysCount" in item and days_hit == 0:
            continue

        norm_code = _normalize_label_code(base_candidate)
        canonical = norm_acct_map.get(_normalize_label_code(raw_name)) or norm_acct_map.get(norm_code)
        takedown_key = norm_takedown_map.get(norm_code)

        if canonical and canonical in account_catalog:
            meta = account_catalog[canonical]
            kind = "account_label"
        elif takedown_key and takedown_key in takedown_catalog:
            canonical = takedown_key
            meta = takedown_catalog[takedown_key]
            kind = "takedown"
        else:
            canonical = raw_name
            meta = None
            kind = "unknown_official"

        parsed_acct_labels.append(
            {
                "rawLabel": raw_name,
                "canonical": canonical,
                "kind": kind,
                "severity": meta["severity"] if meta else "critical",
                "days": days_hit,
                "daysInPeriod": _safe_int(item.get("daysInPeriod") or item.get("totalDaysCount") or 30),
                "percentageOfDays": str(item.get("percentageOfDays") or ""),
                "countries": [c.upper() for c in countries],
                "appealUrls": resolve_appeals(canonical, countries, None),
                "officialAbout": str(item.get("about") or item.get("description") or ""),
                "officialEffect": str(item.get("effect") or item.get("visibilityEffect") or ""),
                "meta": meta,
            }
        )

    return {
        "sourceType": "under_the_hood_json",
        "period": {"startDate": start_date, "endDate": end_date},
        "generatedAt": str(obj.get("generatedAt") or ""),
        "postCount": post_count,
        "accountLabels": parsed_acct_labels,
        "postLabels": parsed_post_labels,
    }


CSV_HEADER_ALIASES = {
    "id": {"post id", "tweet id", "id", "帖子 id", "推文 id"},
    "date": {"date", "time", "created at", "timestamp", "日期", "时间"},
    "text": {"post text", "tweet text", "text", "full text", "帖子文本", "推文文本", "正文"},
    "link": {"post link", "tweet permalink", "permalink", "url", "帖子链接"},
    "impressions": {"impressions", "views", "曝光量", "展示次数", "浏览量"},
    "likes": {"likes", "favorites", "点赞", "喜欢"},
    "engagements": {"engagements", "互动量", "总互动"},
    "bookmarks": {"bookmarks", "书签", "收藏"},
    "shares": {"shares", "分享"},
    "reposts": {"reposts", "retweets", "转发", "转推"},
    "replies": {"replies", "回复"},
    "profile_visits": {"profile visits", "profile clicks", "user profile clicks", "主页访问", "个人资料点击"},
    "detail_expands": {"detail expands", "详情展开", "展开详情"},
    "url_clicks": {"url clicks", "link clicks", "链接点击"},
}


def parse_analytics_csv(raw_text: str) -> dict[str, Any]:
    """Parse X Analytics CSV (auto-detecting Content per-post table vs Overview daily table)."""
    cleaned = raw_text.lstrip("\ufeff").strip()
    if not cleaned:
        raise ValueError("Analytics CSV is empty.")

    reader = csv.reader(io.StringIO(cleaned))
    rows = [r for r in reader if any(cell.strip() for cell in r)]
    if len(rows) < 2:
        raise ValueError("Analytics CSV must contain a header row and at least one data row.")

    headers = [h.strip().lower() for h in rows[0]]
    col_map: dict[str, int] = {}
    for field, aliases in CSV_HEADER_ALIASES.items():
        for idx, h in enumerate(headers):
            if h in aliases and field not in col_map:
                col_map[field] = idx
                break

    if "impressions" not in col_map and "likes" not in col_map and "text" not in col_map:
        raise ValueError("Unrecognized CSV columns: expected X Analytics headers such as Impressions, Post text, or Date.")

    is_content_table = "text" in col_map or "id" in col_map
    if not is_content_table:
        daily_rows: list[dict[str, Any]] = []
        for idx, r in enumerate(rows[1:]):
            def cell(key: str) -> str:
                ci = col_map.get(key)
                return r[ci].strip() if ci is not None and ci < len(r) else ""

            iso_dt = parse_iso_or_twitter_date(cell("date"))
            daily_rows.append(
                {
                    "id": f"day_{idx}",
                    "createdAt": iso_dt or cell("date"),
                    "impressions": _safe_int(cell("impressions")),
                    "engagements": _safe_int(cell("engagements")),
                    "likes": _safe_int(cell("likes")),
                    "reposts": _safe_int(cell("reposts")),
                    "replies": _safe_int(cell("replies")),
                    "bookmarks": _safe_int(cell("bookmarks")),
                    "profileVisits": _safe_int(cell("profile_visits")),
                }
            )
        return {
            "sourceType": "analytics_csv_overview",
            "mode": "overview_daily",
            "dailyRows": daily_rows,
            "posts": [],
        }

    posts: list[dict[str, Any]] = []
    for idx, r in enumerate(rows[1:]):
        def cell(key: str) -> str:
            ci = col_map.get(key)
            return r[ci].strip() if ci is not None and ci < len(r) else ""

        text = cell("text")
        link = cell("link")
        pid = cell("id")
        if not pid and link:
            m = re.search(r"/status/(\d+)", link)
            if m:
                pid = m.group(1)
        if not pid:
            pid = f"csv_{idx}"

        iso_dt = parse_iso_or_twitter_date(cell("date"))
        hashtags, mentions, has_non_tco_ext, has_tco = _extract_text_signals(text)
        url_clicks = _safe_int(cell("url_clicks"))
        has_external = has_non_tco_ext or (has_tco and url_clicks > 0)

        posts.append(
            {
                "id": pid,
                "createdAt": iso_dt or "",
                "text": text,
                "permalink": link,
                "postType": classify_post_type(text),
                "impressions": _safe_int(cell("impressions")),
                "likes": _safe_int(cell("likes")),
                "engagements": _safe_int(cell("engagements")),
                "bookmarks": _safe_int(cell("bookmarks")),
                "shares": _safe_int(cell("shares")),
                "reposts": _safe_int(cell("reposts")),
                "replies": _safe_int(cell("replies")),
                "profileVisits": _safe_int(cell("profile_visits")),
                "detailExpands": _safe_int(cell("detail_expands")),
                "urlClicks": url_clicks,
                "hasExternalLink": has_external,
                "hasMedia": False,
                "hashtagCount": hashtags,
                "mentionCount": mentions,
                "hasImpressions": "impressions" in col_map,
            }
        )

    return {
        "sourceType": "analytics_csv_content",
        "mode": "content_posts",
        "dailyRows": [],
        "posts": posts,
    }


def parse_tweets_js(raw_text: str) -> dict[str, Any]:
    """Safely parse X Data Archive `tweets.js` by stripping JS assignment prefix and running pure JSON.parse."""
    cleaned = raw_text.lstrip("\ufeff").strip()
    stripped = TWEETS_JS_PREFIX_RE.sub("", cleaned, count=1).rstrip()
    if stripped.endswith(";"):
        stripped = stripped[:-1].rstrip()

    arr = json.loads(stripped)
    if not isinstance(arr, list):
        raise ValueError("tweets.js payload must decode to a JSON array.")

    posts: list[dict[str, Any]] = []
    for idx, entry in enumerate(arr):
        tw = entry.get("tweet") if isinstance(entry, dict) and isinstance(entry.get("tweet"), dict) else entry
        if not isinstance(tw, dict):
            continue
        text = str(tw.get("full_text") or tw.get("text") or "")
        pid = str(tw.get("id_str") or tw.get("id") or f"arc_{idx}")
        iso_dt = parse_iso_or_twitter_date(str(tw.get("created_at") or ""))

        entities = tw.get("entities") if isinstance(tw.get("entities"), dict) else {}
        url_objs = entities.get("urls") if isinstance(entities.get("urls"), list) else []
        media_objs = entities.get("media") if isinstance(entities.get("media"), list) else []
        hashtag_objs = entities.get("hashtags") if isinstance(entities.get("hashtags"), list) else []
        mention_objs = entities.get("user_mentions") if isinstance(entities.get("user_mentions"), list) else []

        has_ext = False
        for u in url_objs:
            if isinstance(u, dict):
                expanded = str(u.get("expanded_url") or u.get("url") or "")
                if _is_external_url(expanded):
                    has_ext = True
                    break

        in_reply_status = str(tw.get("in_reply_to_status_id_str") or tw.get("in_reply_to_status_id") or "").strip()
        is_reply = bool(in_reply_status)
        ptype = classify_post_type(text, is_reply_flag=is_reply)

        hashtags, mentions, fallback_ext, _ = _extract_text_signals(text)
        posts.append(
            {
                "id": pid,
                "createdAt": iso_dt or "",
                "text": text,
                "permalink": f"https://x.com/i/web/status/{pid}" if pid.isdigit() else "",
                "postType": ptype,
                "impressions": 0,
                "likes": _safe_int(tw.get("favorite_count")),
                "engagements": 0,
                "bookmarks": 0,
                "shares": 0,
                "reposts": _safe_int(tw.get("retweet_count")),
                "replies": 0,
                "profileVisits": 0,
                "detailExpands": 0,
                "urlClicks": 0,
                "hasExternalLink": has_ext if url_objs else fallback_ext,
                "hasMedia": len(media_objs) > 0,
                "hashtagCount": len(hashtag_objs) if hashtag_objs else hashtags,
                "mentionCount": len(mention_objs) if mention_objs else mentions,
                "hasImpressions": False,
            }
        )

    return {
        "sourceType": "tweets_js",
        "mode": "archive_posts",
        "dailyRows": [],
        "posts": posts,
    }


def parse_pasted_posts(raw_text: str) -> list[dict[str, Any]]:
    """Split user-pasted recent posts by blank lines or `---` dividers (or line-by-line fallback)."""
    cleaned = raw_text.replace("\r\n", "\n").strip()
    if not cleaned:
        return []

    if "\n\n" in cleaned or "\n---" in cleaned:
        chunks = re.split(r"\n(?:\s*---+\s*\n|\s*\n)+", cleaned)
    else:
        chunks = [line for line in cleaned.split("\n") if line.strip()]

    posts: list[dict[str, Any]] = []
    for idx, chunk in enumerate(chunks):
        text = chunk.strip()
        if not text:
            continue
        hashtags, mentions, has_ext, has_tco = _extract_text_signals(text)
        posts.append(
            {
                "id": f"paste_{idx + 1}",
                "createdAt": "",
                "text": text,
                "permalink": "",
                "postType": classify_post_type(text),
                "impressions": 0,
                "likes": 0,
                "engagements": 0,
                "bookmarks": 0,
                "shares": 0,
                "reposts": 0,
                "replies": 0,
                "profileVisits": 0,
                "detailExpands": 0,
                "urlClicks": 0,
                "hasExternalLink": has_ext or has_tco,
                "hasMedia": False,
                "hashtagCount": hashtags,
                "mentionCount": mentions,
                "hasImpressions": False,
            }
        )
    return posts
