<div align="center">

<img src="docs/images/logo.png" width="72" height="72" alt="x-health-kit logo" />

# x-health-kit

Local-first X (Twitter) shadowban auditor, Under the Hood decoder, and pre-flight draft checker.

English | [简体中文](README_CN.md)

[![License: PolyForm Noncommercial 1.0.0](https://img.shields.io/badge/License-PolyForm_Noncommercial_1.0.0-111318)](LICENSE)
[![Python 3.9+ Stdlib](https://img.shields.io/badge/Skill-Python_3.9%2B_Stdlib-24292F)](skills/x-health-kit/SKILL.md)
[![CSP connect-src none](https://img.shields.io/badge/Web_CSP-connect--src_'none'-067647)](web/public/_headers)
[![CI Verification](https://img.shields.io/badge/Tests-10_Py_%2B_6_TS_Parity-1E4E8C)](.github/workflows/ci.yml)

</div>

<p align="center">
  <img src="docs/images/hero-banner-en.png" alt="x-health-kit overview banner" width="100%" />
</p>

`x-health-kit` audits X visibility drops and pre-checks draft posts entirely on your machine. One repository ships a static web app (`web/`) and a zero-dependency Python Agent Skill (`skills/x-health-kit/`), backed by shared JSON rules (`rules/`) covering 40 canonical official X labels (`12` account, `23` post, `5` regional/copyright takedowns, plus `1` legacy alias).

Drop in your own official X exports (`Under the Hood .json`, `Analytics .csv`, or archive `tweets.js`) or run login-wall-safe external checks to get a 3-part diagnosis—with no passwords, cookies, or API keys.

---

## Real Interface Preview

<p align="center">
  <img src="docs/images/ui-en-01-home.png" alt="x-health-kit English home screen" width="49%" />
  <img src="docs/images/ui-en-02-report-light.png" alt="x-health-kit English 3-part diagnosis report" width="49%" />
</p>
<p align="center">
  <img src="docs/images/ui-en-03-report-dark.png" alt="x-health-kit dark mode diagnosis report" width="49%" />
  <img src="docs/images/ui-en-04-preflight.png" alt="x-health-kit pre-flight draft risk checker" width="49%" />
</p>

*Captured directly from the local static build. Additional Chinese desktop (`1440px`) and mobile (`390px`) light/dark screenshots live in [`media-assets/`](media-assets/).*

---

## Quick Start

### Option A: Static Web App (Local or Cloudflare Pages)

Requires **Node.js 22.12+** for running the full Vitest suite (Vite builds also work on Node.js 20.19+).

```bash
cd web
npm ci
npm run dev
```

Build the static bundle:

```bash
cd web
npm run build
```

Cloudflare Pages settings:

| Setting | Value |
| :--- | :--- |
| Root directory | `web` |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Security headers | Auto-applied from [`web/public/_headers`](web/public/_headers) (`connect-src 'none'`) |

### Option B: Agent Skill (Antigravity, Claude Code, Cursor, Codex CLI, Gemini CLI)

Install via the `skills` CLI:

```bash
npx skills add zhaomason1991/x-health-kit
```

Or install manually with zero third-party CLI tools:

```bash
git clone https://github.com/zhaomason1991/x-health-kit.git
# Copy skills/x-health-kit into your agent's skills directory (e.g. ~/.agents/skills/x-health-kit)
```

Example agent prompts:

- "Use x-health-kit to audit my X account health from this Under the Hood JSON and Analytics CSV, and give me a 7-day recovery plan"
- "Use x-health-kit to analyze my X archive tweets.js for reach drops, posting burst decay, external link friction, and duplicate templates"
- "Run x-health-kit pre-flight check on this draft X post for distribution triggers and AI-slop phrasing, then give me two clean rewrites"

Direct CLI usage (Python 3.9+ standard library only, zero `pip install`):

```bash
# Full account diagnosis (omit flags you do not have; also accepts --tweets-js, --posts-file, --incognito-json, --redact-mode summary)
python -B skills/x-health-kit/scripts/analyze_account_health.py \
  --handle "your_handle" \
  --uth-json "./under_the_hood.json" \
  --csv "./account_analytics_content.csv" \
  --lang en \
  --json

# Pre-flight draft check before publishing
python -B skills/x-health-kit/scripts/check_post_risk.py \
  --text "Your draft post text here" \
  --prev-text "Optional previous post to check overlap" \
  --lang en \
  --json
```

---

## How It Works

<p align="center">
  <img src="docs/images/workflow-strip-en.png" alt="x-health-kit three-layer local audit workflow" width="100%" />
</p>

### Supported Local Data Inputs (Any 1 Works)

| Input | Account Requirement | What It Unlocks |
| :--- | :--- | :--- |
| **External 4-State Check** | Free, no files | Copyable verification links for profile, people search, latest search, and parent-thread reply visibility, separating login walls from real restrictions. |
| **Under the Hood (`.json`)** | Free (`>= 1 yr` old, `>= 10` posts/mo) | Maps all 40 canonical account, post, and regional/copyright takedown labels (+ 1 alias) from `xai-org/x-algorithm`, with direct EU DSA / UK OSA / JP / AU / BR / DMCA appeal links and `postId` cross-matching. |
| **X Analytics (`.csv`)** | X Premium (Desktop Web) | Parses both per-post Content tables and daily Overview tables. Runs R-7 Median/IQR baselines, two-sided Mann-Whitney U (`exact_dp` when small & untied), Cliff's Delta, per-1,000-views engagement shifts, and personal external-link / `<2h` burst comparisons. |
| **X Data Archive (`tweets.js`)** | Free (~24h archive prep) | Reads `data/tweets.js` after you unzip the archive. Isolates `<48h` immature posts, replies, and pure reposts (`RT @`) from reach trend medians while auditing non-repost items for n-gram (word 2-gram / CJK 3-gram) duplication and native vs. external URLs. |
| **Plain Pasted Posts** | Free, instant | Paste 5–20 recent posts to catch repetitive templates, engagement-bait phrasing, and heavy link/hashtag usage. |

---

## Verified CLI Output & Dual-Surface Layout

<p align="center">
  <img src="docs/images/real-output-en.png" alt="Verified CLI JSON excerpt and single-repo layout" width="100%" />
</p>

Both runtimes sync from `rules/*.json` via `scripts/sync_rules.py` and are checked byte-for-byte in CI alongside exact numeric parity tests (`10` Python unit tests in `tests/` + `6` Vitest parity tests in `web/src/engine/parity.test.ts`).

<details>
<summary>Run the full verification suite locally</summary>

```bash
# 1. Verify rule parity & secret/path leak guard
python -B scripts/verify_sync.py

# 2. Run Python stdlib engine, parser & safety tests (10 tests)
python -B tests/test_engine_and_safety.py

# 3. Run TypeScript Vitest engine & cross-language parity tests (6 tests)
npm test --prefix web

# 4. Build static bundle
npm run build --prefix web
```

</details>

---

## Security Model & What This Tool Does Not Do

When deployed to Cloudflare Pages (or a host honoring `_headers`), [`web/public/_headers`](web/public/_headers) enforces `Content-Security-Policy: connect-src 'none'`, keeping uploaded exports strictly inside browser tab memory. Neither the web app nor the Python scripts initiate outbound HTTP requests.

Rather than running scrapers inside your logged-in browser session—which can trigger rate limits or account locks on a healthy account—external checks generate copyable links so you can inspect search and reply visibility safely from a non-following account.

The Python parser rejects UNC paths (`\\server\share`), Windows device names (`CON`, `NUL`, etc.), symlinks, sensitive user directories, and oversized files (both runtimes cap JSON/CSV at `10 MB` and `tweets.js` at `35 MB`, plus a `2 MB` CLI text cap and a `35 MB` pre-read check in the web uploader). Prompts prepared for external LLMs automatically mask emails, phone numbers, and token shapes, and offer a summary-only mode with zero post text.

Two honest limits apply: no third-party tool can manually clear an X platform label or guarantee instant reach recovery, and historical link-vs-native splits carry topic confounding. Treat cohort differences as hypotheses to verify through a 7-day controlled posting shift.

---

## License & Contributions

Released under **[PolyForm Noncommercial 1.0.0](LICENSE)**. Personal noncommercial use, local self-hosting, and code inspection are free; commercial enterprise use, paid report resale, or commercial SaaS wrapping requires explicit written permission from the author.

Bug reports, official `underTheHoodLabels.strato` label updates, and Pull Requests are welcome. Contributions submitted to this repository are accepted under the repository's license terms.
