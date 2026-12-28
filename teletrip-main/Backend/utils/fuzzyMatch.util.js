// Shared Damerau-Levenshtein fuzzy matching utility (CommonJS)

const COMMON_ALIASES = {
  mecca: 'makkah',
  medina: 'madinah',
  istambul: 'istanbul',
  turkiye: 'turkey',
  mallorca: 'majorca',
  palma: 'majorca',
  uae: 'united arab emirates',
  emirates: 'united arab emirates',
  uk: 'united kingdom',
  england: 'united kingdom',
  britain: 'united kingdom',
  usa: 'united states',
  america: 'united states',
  ksa: 'saudi arabia',
};

function getMaxDistance(len) {
  if (len < 3) return 0;
  if (len <= 5) return 1;
  return 2;
}

/**
 * Optimal String Alignment (restricted Damerau-Levenshtein) distance with early exit.
 * Treats substitution, insertion, deletion, AND adjacent transposition (e.g. "dubia" -> "dubai") as 1 edit.
 */
function damerauLevenshtein(a, b, maxDist = 2) {
  const s = String(a || '').toLowerCase();
  const t = String(b || '').toLowerCase();
  const m = s.length;
  const n = t.length;

  if (s === t) return 0;
  if (Math.abs(m - n) > maxDist) return maxDist + 1;
  if (m === 0) return n <= maxDist ? n : maxDist + 1;
  if (n === 0) return m <= maxDist ? m : maxDist + 1;

  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    let rowMin = maxDist + 1;
    for (let j = 1; j <= n; j++) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      let val = Math.min(
        dp[i - 1][j] + 1,      // deletion
        dp[i][j - 1] + 1,      // insertion
        dp[i - 1][j - 1] + cost // substitution
      );
      if (i > 1 && j > 1 && s[i - 1] === t[j - 2] && s[i - 2] === t[j - 1]) {
        val = Math.min(val, dp[i - 2][j - 2] + 1); // transposition
      }
      dp[i][j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
  }
  return dp[m][n];
}

function normalizeQuery(raw) {
  const q = String(raw || '').toLowerCase().trim();
  const primary = q.split(',')[0].trim();
  const alias = COMMON_ALIASES[q] || COMMON_ALIASES[primary] || null;
  return { q, primary, alias };
}

/**
 * Score how closely `target` matches `query`.
 * Lower score is better:
 *   0   = exact match
 *   1   = prefix match
 *   2   = substring match
 *   3+d = full-string fuzzy edit distance d
 *   4+d = token/word fuzzy edit distance d
 */
function fuzzyScore(rawQuery, rawTarget) {
  const query = String(rawQuery || '').toLowerCase().trim();
  const target = String(rawTarget || '').toLowerCase().trim();
  if (!query || !target) return { matched: false, distance: 99, score: 99 };

  if (target === query) return { matched: true, distance: 0, score: 0 };
  if (target.startsWith(query)) return { matched: true, distance: 0, score: 1 };
  if (target.includes(query)) return { matched: true, distance: 0, score: 2 };

  const alias = COMMON_ALIASES[query];
  if (alias) {
    if (target === alias) return { matched: true, distance: 0, score: 0.5 };
    if (target.startsWith(alias)) return { matched: true, distance: 0, score: 1.5 };
    if (target.includes(alias)) return { matched: true, distance: 0, score: 2.5 };
  }

  const maxDist = getMaxDistance(query.length);
  if (maxDist === 0) return { matched: false, distance: 99, score: 99 };

  const fullDist = damerauLevenshtein(query, target, maxDist);
  if (fullDist <= maxDist) {
    return { matched: true, distance: fullDist, score: 3 + fullDist };
  }

  // Check individual words inside multi-word names (e.g. "Atlantis, The Palm" or "Palma de Mallorca")
  const tokens = target.split(/[\s,\-/()]+/).filter((w) => w.length >= 3);
  let bestDist = maxDist + 1;
  for (const tok of tokens) {
    const tokMax = Math.min(maxDist, getMaxDistance(tok.length));
    if (tokMax === 0) continue;
    const d = damerauLevenshtein(query, tok, tokMax);
    if (d < bestDist) bestDist = d;
    if (d === 0) break;
  }

  if (bestDist <= maxDist) {
    return { matched: true, distance: bestDist, score: 4 + bestDist };
  }

  return { matched: false, distance: 99, score: 99 };
}

module.exports = {
  COMMON_ALIASES,
  getMaxDistance,
  damerauLevenshtein,
  normalizeQuery,
  fuzzyScore,
};
