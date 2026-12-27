# Methodological Framework & 7-14 Day Controlled Recovery Reference

`x-health-kit` replaces opaque 0-100 guesswork scores with a transparent, three-layer local audit pipeline. Every claim in the output is tied to a specific data tier and evidence grade.

## 1. Four-Tier Local Data Hierarchy & Hygiene Guards

1. **Tier 1 (External Perspective & Pasted Samples)**: Manual 4-state verification (`clear`, `restricted`, `login_wall`, `skipped`) from a non-following logged-in X account (avoiding logged-out login-wall false positives) plus recent post text.
2. **Tier 2 (Official X `Under the Hood` JSON)**: Direct parsing of `x.com/i/jf/under_the_hood` exports, aligned against the 40 canonical account, post, and regional takedown labels (+ 1 alias) in `xai-org/x-algorithm` (`underTheHoodLabels.strato` and `underTheHoodReport.User.strato`). Checks `period.endDate` staleness (`minDaysAfterMonthEnd = 10`) so expired past-month flags are not misreported as active today.
3. **Tier 3 (X Premium Analytics CSV)**: RFC 4180 parsing of both **Content** per-post exports (unlocking the 4-stage impression-to-profile funnel) and **Overview** daily exports.
4. **Tier 4 (Free X Data Archive `tweets.js`)**: Pure JSON parsing after stripping the `window.YTD.tweets.part0 =` assignment header (zero JavaScript evaluation), using `entities.urls` so native media `t.co` links are never misclassified as external URLs.

### Mandatory Anti-Distortion Filters
- **Three-Pool Stratification**: Separates Original Posts, Replies, and pure Reposts (`RT @...`). Pure reposts are excluded from reach/duplication math; statistical trend tests run exclusively on Original Posts to prevent Simpson's paradox.
- **48-Hour Maturity Censoring**: Posts published fewer than 48 hours before `as_of` are still accumulating impressions and are excluded from the recent-vs-baseline drop test.
- **Minimum Sample Honesty**: Nonparametric significance tests require at least $N \ge 12$ total mature items and $\ge 5$ per comparison group. Smaller datasets report descriptive counts only.

## 2. Statistical & Algorithmic Formulas

- **Robust Baseline**: Uses R-7 linear-interpolation **Median**, **Interquartile Range ($\text{IQR} = Q_3 - Q_1$)**, and **Median Absolute Deviation (MAD)** rather than arithmetic mean, preventing a single viral post from creating fake "70% crash" alarms.
- **Mann-Whitney U + Cliff's Delta Dual Gate**:
  - For small untied samples ($n_1 \cdot n_2 \le 400$), computes the exact two-sided $p$-value via dynamic programming over the $U$ distribution; otherwise uses tie-variance and continuity-corrected normal approximation.
  - Effect size $\delta = \frac{\#(r > b) - \#(r < b)}{n_1 n_2}$. A drop is marked `[L2_STATISTICAL]` only when $p < 0.05$ **and** $\delta \le -0.33$ (medium or large negative shift).
  - Note: Consecutive posts from one creator exhibit mild temporal autocorrelation; $p$-values serve as a disciplined shift filter rather than standalone proof of platform punishment.
- **Bounded Shingling Jaccard**: Mixed Latin word 2-grams and CJK character 3-grams with inverted-bucket prefiltering over the latest $\le 120$ non-repost posts (each capped at 600 chars), flagging pairs $\ge 0.55$ overlap.

## 3. Controlled Recovery Principles

- **Never freeze an unrestricted account**: If the diagnosis is `L3_DISTRIBUTION_FRICTION` or `L4_VIRAL_REGRESSION_ILLUSION`, pausing activity for days destroys organic momentum without fixing anything. Run the 7-day structural A/B shift (zero external URLs in root posts, $\ge 4\text{h}$ spacing between originals) while posting normally.
- **Gradual hygiene during `L1_HARD_RESTRICTION`**: No third-party tool can manually lift an X label. Clear specifically flagged or duplicate posts, complete any in-app security challenges, pause bulk/link-heavy activity for 48-72 hours, and prune dead/suspended follows slowly ($\le 5\text{--}10/\text{day}$, never bulk-unfollow).
