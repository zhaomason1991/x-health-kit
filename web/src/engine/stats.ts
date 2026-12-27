/**
 * Deterministic nonparametric statistics & bounded 3-gram Jaccard engine (1:1 mirror of stats_core.py).
 */

export interface RobustSummary {
  count: number;
  mean: number;
  median: number;
  q1: number;
  q3: number;
  iqr: number;
  mad: number;
}

export interface CliffsDeltaResult {
  delta: number;
  magnitude: 'insufficient' | 'negligible' | 'small' | 'medium' | 'large';
}

export interface MannWhitneyResult {
  u: number;
  uMin?: number;
  pValue: number;
  method: 'insufficient' | 'exact_dp' | 'normal_tie_corrected' | 'degenerate';
}

export interface DuplicatePair {
  idA: string;
  idB: string;
  createdAtA: string;
  createdAtB: string;
  snippetA: string;
  snippetB: string;
  similarity: number;
}

function roundTo(val: number, digits: number): number {
  const f = Math.pow(10, digits);
  return Math.round(val * f) / f;
}

export function quantileR7(sortedVals: number[], q: number): number {
  const n = sortedVals.length;
  if (n === 0) return 0;
  if (n === 1) return sortedVals[0];
  const idx = q * (n - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sortedVals[lo];
  const frac = idx - lo;
  return sortedVals[lo] * (1 - frac) + sortedVals[hi] * frac;
}

export function robustSummary(values: number[]): RobustSummary {
  const n = values.length;
  if (n === 0) {
    return { count: 0, mean: 0, median: 0, q1: 0, q3: 0, iqr: 0, mad: 0 };
  }
  const s = [...values].sort((a, b) => a - b);
  const sum = s.reduce((acc, v) => acc + v, 0);
  const mean = sum / n;
  const median = quantileR7(s, 0.5);
  const q1 = quantileR7(s, 0.25);
  const q3 = quantileR7(s, 0.75);
  const iqr = q3 - q1;
  const absDevs = s.map((v) => Math.abs(v - median)).sort((a, b) => a - b);
  const mad = quantileR7(absDevs, 0.5);
  return {
    count: n,
    mean: roundTo(mean, 4),
    median: roundTo(median, 4),
    q1: roundTo(q1, 4),
    q3: roundTo(q3, 4),
    iqr: roundTo(iqr, 4),
    mad: roundTo(mad, 4),
  };
}

export function cliffsDelta(recent: number[], baseline: number[]): CliffsDeltaResult {
  const n1 = recent.length;
  const n2 = baseline.length;
  if (n1 === 0 || n2 === 0) {
    return { delta: 0, magnitude: 'insufficient' };
  }
  let greater = 0;
  let less = 0;
  for (let i = 0; i < n1; i++) {
    const r = recent[i];
    for (let j = 0; j < n2; j++) {
      const b = baseline[j];
      if (r > b) greater++;
      else if (r < b) less++;
    }
  }
  const delta = (greater - less) / (n1 * n2);
  const absD = Math.abs(delta);
  let magnitude: CliffsDeltaResult['magnitude'] = 'large';
  if (absD < 0.147) magnitude = 'negligible';
  else if (absD < 0.33) magnitude = 'small';
  else if (absD < 0.474) magnitude = 'medium';
  return { delta: roundTo(delta, 6), magnitude };
}

/** Abramowitz & Stegun 7.1.26 complementary error function (max error < 1.5e-7). */
function erfcApprox(x: number): number {
  const z = Math.abs(x);
  const t = 1.0 / (1.0 + 0.3275911 * z);
  const a1 = 0.254829592;
  const a2 = -0.284496736;
  const a3 = 1.421413741;
  const a4 = -1.453152027;
  const a5 = 1.061405429;
  const poly = (((((a5 * t + a4) * t + a3) * t + a2) * t + a1) * t);
  const res = poly * Math.exp(-z * z);
  return x >= 0 ? res : 2.0 - res;
}

function exactMannWhitneyP(uObs: number, n1: number, n2: number): number {
  const maxU = n1 * n2;
  let dp: number[][] = Array.from({ length: n2 + 1 }, () => new Array<number>(maxU + 1).fill(0));
  for (let j = 0; j <= n2; j++) {
    dp[j][0] = 1;
  }
  for (let i = 1; i <= n1; i++) {
    const newDp: number[][] = Array.from({ length: n2 + 1 }, () => new Array<number>(maxU + 1).fill(0));
    newDp[0][0] = 1;
    for (let j = 1; j <= n2; j++) {
      const limit = i * j;
      const rowPrevI = dp[j];
      const rowPrevJ = newDp[j - 1];
      const curRow = newDp[j];
      for (let u = 0; u <= limit; u++) {
        let ways = rowPrevJ[u];
        if (u >= j) ways += rowPrevI[u - j];
        curRow[u] = ways;
      }
    }
    dp = newDp;
  }
  const dist = dp[n2];
  const total = dist.reduce((a, b) => a + b, 0);
  if (total === 0) return 1.0;
  let lowerSum = 0;
  for (let u = 0; u <= uObs; u++) lowerSum += dist[u];
  let upperSum = 0;
  for (let u = uObs; u <= maxU; u++) upperSum += dist[u];
  return Math.min(1.0, 2.0 * Math.min(lowerSum / total, upperSum / total));
}

export function mannWhitneyU(recent: number[], baseline: number[], exactMaxProduct = 400): MannWhitneyResult {
  const n1 = recent.length;
  const n2 = baseline.length;
  if (n1 === 0 || n2 === 0) {
    return { u: 0, pValue: 1.0, method: 'insufficient' };
  }

  const combined: Array<{ v: number; g: number }> = [
    ...recent.map((v) => ({ v, g: 0 })),
    ...baseline.map((v) => ({ v, g: 1 })),
  ];
  combined.sort((a, b) => a.v - b.v);
  const totalN = n1 + n2;

  let rankSum1 = 0;
  let tieTermSum = 0;
  let hasTies = false;
  let idx = 0;
  while (idx < totalN) {
    let end = idx + 1;
    const val = combined[idx].v;
    while (end < totalN && combined[end].v === val) {
      end++;
    }
    const count = end - idx;
    if (count > 1) {
      hasTies = true;
      tieTermSum += count * count * count - count;
    }
    const avgRank = (idx + 1 + end) / 2.0;
    for (let k = idx; k < end; k++) {
      if (combined[k].g === 0) rankSum1 += avgRank;
    }
    idx = end;
  }

  const u1 = rankSum1 - (n1 * (n1 + 1)) / 2.0;
  const u2 = n1 * n2 - u1;
  const uMin = Math.min(u1, u2);

  if (!hasTies && n1 * n2 <= exactMaxProduct) {
    const pVal = exactMannWhitneyP(Math.round(u1), n1, n2);
    return { u: roundTo(u1, 4), uMin: roundTo(uMin, 4), pValue: roundTo(pVal, 6), method: 'exact_dp' };
  }

  const meanU = (n1 * n2) / 2.0;
  const tieCorrection = totalN > 1 ? tieTermSum / (totalN * (totalN - 1)) : 0;
  const varU = ((n1 * n2) / 12.0) * (totalN + 1 - tieCorrection);
  if (varU <= 0) {
    return { u: roundTo(u1, 4), uMin: roundTo(uMin, 4), pValue: 1.0, method: 'degenerate' };
  }
  const diff = Math.abs(u1 - meanU);
  const corrected = Math.max(0, diff - 0.5);
  const z = corrected / Math.sqrt(varU);
  const pVal = Math.min(1.0, erfcApprox(z / Math.SQRT2));
  return { u: roundTo(u1, 4), uMin: roundTo(uMin, 4), pValue: roundTo(pVal, 6), method: 'normal_tie_corrected' };
}

const URL_STRIP_RE = /https?:\/\/\S+/gi;
const LATIN_TOKEN_RE = /[a-z0-9_]+/g;
const CJK_CHAR_RE = /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/g;

export function extractShingles(text: string, maxChars = 600): Set<string> {
  if (!text) return new Set();
  const cleaned = text.slice(0, maxChars).replace(URL_STRIP_RE, ' ').toLowerCase();
  const shingles = new Set<string>();

  const words = cleaned.match(LATIN_TOKEN_RE) ?? [];
  if (words.length >= 2) {
    for (let i = 0; i < words.length - 1; i++) {
      shingles.add(`w:${words[i]}_${words[i + 1]}`);
    }
  } else if (words.length === 1) {
    shingles.add(`w:${words[0]}`);
  }

  const cjk = cleaned.match(CJK_CHAR_RE) ?? [];
  if (cjk.length >= 3) {
    for (let i = 0; i < cjk.length - 2; i++) {
      shingles.add(`c:${cjk[i]}${cjk[i + 1]}${cjk[i + 2]}`);
    }
  } else if (cjk.length > 0) {
    shingles.add(`c:${cjk.join('')}`);
  }

  return shingles;
}

export function findDuplicatePairs(
  posts: Array<{ id: string; createdAt: string; text: string }>,
  maxPosts = 120,
  maxChars = 600,
  warnThreshold = 0.45,
  topK = 10
): DuplicatePair[] {
  const window = posts.slice(0, maxPosts);
  const shingleSets = window.map((p) => extractShingles(p.text || '', maxChars));

  const inverted = new Map<string, number[]>();
  shingleSets.forEach((sset, idx) => {
    if (sset.size < 2) return;
    for (const tok of sset) {
      let bucket = inverted.get(tok);
      if (!bucket) {
        bucket = [];
        inverted.set(tok, bucket);
      }
      if (bucket.length < 60) bucket.push(idx);
    }
  });

  const pairKeys = new Set<string>();
  const pairs: Array<[number, number]> = [];
  for (const indices of inverted.values()) {
    const m = indices.length;
    for (let a = 0; a < m; a++) {
      for (let b = a + 1; b < m; b++) {
        const i = Math.min(indices[a], indices[b]);
        const j = Math.max(indices[a], indices[b]);
        const key = `${i}:${j}`;
        if (!pairKeys.has(key)) {
          pairKeys.add(key);
          pairs.push([i, j]);
        }
      }
    }
  }

  const results: DuplicatePair[] = [];
  for (const [i, j] of pairs) {
    const sa = shingleSets[i];
    const sb = shingleSets[j];
    let inter = 0;
    for (const tok of sa) {
      if (sb.has(tok)) inter++;
    }
    const unionLen = sa.size + sb.size - inter;
    if (unionLen === 0) continue;
    const sim = inter / unionLen;
    if (sim >= warnThreshold) {
      results.push({
        idA: window[i].id || String(i),
        idB: window[j].id || String(j),
        createdAtA: window[i].createdAt || '',
        createdAtB: window[j].createdAt || '',
        snippetA: (window[i].text || '').slice(0, 120),
        snippetB: (window[j].text || '').slice(0, 120),
        similarity: roundTo(sim, 4),
      });
    }
  }

  results.sort((a, b) => b.similarity - a.similarity || a.idA.localeCompare(b.idA) || a.idB.localeCompare(b.idB));
  return results.slice(0, topK);
}

export function shannonEntropy(counts: number[]): { entropy: number; normalized: number } {
  const positive = counts.filter((c) => c > 0);
  const total = positive.reduce((a, b) => a + b, 0);
  const k = counts.length;
  if (total === 0 || k <= 1) return { entropy: 0, normalized: 0 };
  let ent = 0;
  for (const c of positive) {
    const p = c / total;
    ent -= p * Math.log2(p);
  }
  const maxEnt = Math.log2(k);
  return {
    entropy: roundTo(ent, 4),
    normalized: roundTo(maxEnt > 0 ? ent / maxEnt : 0, 4),
  };
}
