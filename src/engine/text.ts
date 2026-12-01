// Text utilities: normalization, tokenization, edit distance.

const APOSTROPHES = /[’‘ʼ`´′]/g;

/** Unify apostrophes and Unicode composition, keep case. */
export function unify(s: string): string {
  return s.normalize("NFC").replace(APOSTROPHES, "'");
}

/** Lowercase, unify apostrophes, collapse spaces, trim. */
export function norm(s: string): string {
  return unify(s).toLowerCase().replace(/\s+/g, " ").trim();
}

/** Remove diacritics (à → a). */
export function stripAccents(s: string): string {
  return s.normalize("NFD").replace(/\p{M}/gu, "").normalize("NFC");
}

export function hasAccent(s: string): boolean {
  return stripAccents(s) !== s;
}

const EDGE_PUNCT = /^[\s.,!?;:«»"“”„()\[\]…—–\-¡¿]+|[\s.,!?;:«»"“”„()\[\]…—–\-¡¿]+$/g;

export interface Token {
  /** Text as typed (punctuation trimmed). */
  text: string;
  /** Lowercase normalized form used for comparison. */
  norm: string;
}

/**
 * Split Italian text into tokens. Elisions keep the apostrophe on the left part:
 * "dov'è" → ["dov'", "è"], "l'ombrello" → ["l'", "ombrello"], "un po'" → ["un", "po'"].
 * A standalone "e'" is read as "è" (common way to type a capital È).
 */
export function tokenize(input: string): Token[] {
  const out: Token[] = [];
  const s = unify(input);
  for (const raw of s.split(/\s+/)) {
    let chunk = raw.replace(EDGE_PUNCT, "");
    // keep a trailing apostrophe (po', e') — EDGE_PUNCT does not strip it
    if (!chunk) continue;
    // split on internal apostrophes, keeping the apostrophe on the left part
    const parts: string[] = [];
    let rest = chunk;
    let idx: number;
    while ((idx = rest.indexOf("'")) !== -1 && idx < rest.length - 1) {
      parts.push(rest.slice(0, idx + 1));
      rest = rest.slice(idx + 1);
    }
    if (rest) parts.push(rest);
    for (const p of parts) {
      const t = p.replace(EDGE_PUNCT, "");
      if (!t || t === "'") continue;
      let n = t.toLowerCase();
      if (n === "e'") n = "è";
      out.push({ text: t, norm: n });
    }
  }
  return out;
}

export function tokenNorms(input: string): string[] {
  return tokenize(input).map((t) => t.norm);
}

/** Damerau–Levenshtein (optimal string alignment) distance. */
export function editDistance(a: string, b: string): number {
  const n = a.length;
  const m = b.length;
  if (!n) return m;
  if (!m) return n;
  const d: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = 0; i <= n; i++) d[i][0] = i;
  for (let j = 0; j <= m; j++) d[0][j] = j;
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[n][m];
}

export function capitalize(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

export function isVowelStart(word: string): boolean {
  const w = stripAccents(word.toLowerCase());
  if (/^h[aeiou]/.test(w)) return true; // hotel, hobby, hockey
  return /^[aeiou]/.test(w);
}

/** Words that take lo / uno / gli in the masculine. */
export function isSClusterStart(word: string): boolean {
  const w = word.toLowerCase();
  return /^(z|s[^aeiouàèéìòù]|gn|ps|pn|x|y|i[aeiou])/.test(w);
}

export function shuffle<T>(arr: T[], rnd: () => number = Math.random): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function pick<T>(arr: readonly T[], rnd: () => number = Math.random): T {
  return arr[Math.floor(rnd() * arr.length)];
}

export function wordCount(s: string): number {
  return s.replace(/\([^)]*\)/g, " ").split(/\s+/).filter((w) => /[\p{L}\d]/u.test(w)).length;
}
