// Answer checking (spec §6): ok / almost / wrong, with a token diff.
import { articulated, defArticle, type DefArticle, type Gender, indefArticle, type Person } from "./morph";
import { editDistance, stripAccents, type Token, tokenize } from "./text";

export type Grade = "ok" | "almost" | "wrong";
export type Mark = "ok" | "extra" | "wrong" | "typo" | "accent";

export interface UserToken {
  text: string;
  mark: Mark;
}
export interface ExpectedToken {
  text: string;
  /** Missing in the answer. */
  missing: boolean;
  /** Replaced by a wrong / misspelled word. */
  wrong: boolean;
}

export interface CheckError {
  type: "wrong" | "missing" | "extra";
  expected?: string;
  user?: string;
}

export interface CheckResult {
  grade: Grade;
  hints: string[];
  user: UserToken[];
  expected: ExpectedToken[];
  /** Closest accepted answer as text. */
  expectedText: string;
  errors: CheckError[];
}

export interface CheckOptions {
  strictAccents?: boolean;
  /** Expected answer is article + noun: a missing article is «почти». */
  nounAnswer?: boolean;
  /** The token exists in the form dictionary (then a near-miss is a grammar error, not a typo). */
  isKnownForm?: (token: string) => boolean;
  /** Persons a verb form expresses (subject pronoun may be dropped before it). */
  personsOf?: (token: string) => Person[];
}

const ARTICLES = new Set(["il", "lo", "la", "l'", "i", "gli", "le", "un", "uno", "una", "un'"]);
const SUBJECT_PERSON: Record<string, Person> = { io: "io", tu: "tu", lui: "lui", lei: "lui", noi: "noi", voi: "voi", loro: "loro" };

// ------------------------------------------------------------ synonyms

interface SynNoun {
  gender: Gender;
  sg: string;
  pl: string;
}
const SYN_NOUNS: Record<string, SynNoun> = {
  camera: { gender: "f", sg: "camera", pl: "camere" },
  stanza: { gender: "f", sg: "stanza", pl: "stanze" },
  strada: { gender: "f", sg: "strada", pl: "strade" },
  via: { gender: "f", sg: "via", pl: "vie" },
  palazzo: { gender: "m", sg: "palazzo", pl: "palazzi" },
  edificio: { gender: "m", sg: "edificio", pl: "edifici" },
};
const SYN_NOUN_PAIRS: [string, string][] = [
  ["camera", "stanza"],
  ["strada", "via"],
  ["palazzo", "edificio"],
];
/** Simple one-to-many swaps (adverbs, adjectives). */
const SYN_SIMPLE: Record<string, string[]> = {
  ora: ["adesso"],
  adesso: ["ora"],
  qui: ["qua"],
  qua: ["qui"],
  lì: ["là"],
  là: ["lì"],
  felice: ["contento", "contenta"],
  felici: ["contenti", "contente"],
  contento: ["felice"],
  contenta: ["felice"],
  contenti: ["felici"],
  contente: ["felici"],
};

const ARTICULATED: Record<string, { prep: string; art: DefArticle }> = {};
for (const prep of ["a", "di", "in", "da", "su"]) {
  for (const art of ["il", "lo", "la", "l'", "i", "gli", "le"] as DefArticle[]) {
    ARTICULATED[articulated(prep, art)] = { prep, art };
  }
}
const DEM: Record<DefArticle, string> = { il: "quel", lo: "quello", "l'": "quell'", la: "quella", i: "quei", gli: "quegli", le: "quelle" };
const DEM_TO_ART: Record<string, DefArticle> = Object.fromEntries(Object.entries(DEM).map(([a, d]) => [d, a as DefArticle]));

/** Re-fit the word before a swapped noun (article, articulated preposition, quel-forms). */
function refit(prev: string, noun: string, gender: Gender, plural: boolean): string {
  if (["il", "lo", "la", "l'", "i", "gli", "le"].includes(prev)) return defArticle(noun, gender, plural);
  if (["un", "uno", "una", "un'"].includes(prev)) return indefArticle(noun, gender);
  if (ARTICULATED[prev]) return articulated(ARTICULATED[prev].prep, defArticle(noun, gender, plural));
  if (DEM_TO_ART[prev]) return DEM[defArticle(noun, gender, plural)];
  return prev;
}

function synonymVariants(tokens: string[]): string[][] {
  let variants: string[][] = [tokens];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    const next: string[][] = [];
    for (const v of variants) {
      next.push(v);
      if (SYN_SIMPLE[t]) for (const s of SYN_SIMPLE[t]) next.push(v.map((x, j) => (j === i ? s : x)));
      for (const [a, b] of SYN_NOUN_PAIRS) {
        for (const [from, to] of [
          [a, b],
          [b, a],
        ]) {
          const f = SYN_NOUNS[from];
          const tt = SYN_NOUNS[to];
          let plural: boolean | null = null;
          if (t === f.sg) plural = false;
          else if (t === f.pl) plural = true;
          if (plural === null) continue;
          const nv = v.slice();
          nv[i] = plural ? tt.pl : tt.sg;
          if (i > 0) nv[i - 1] = refit(nv[i - 1], nv[i], tt.gender, plural);
          next.push(nv);
        }
      }
    }
    variants = next.slice(0, 32);
  }
  return variants;
}

// ------------------------------------------------------------ alignment

type OpKind = "match" | "accent" | "typo" | "sub" | "ins" | "del";
interface Op {
  kind: OpKind;
  u?: number;
  e?: number;
}

function bare(s: string): string {
  return stripAccents(s).replace(/'/g, "");
}

function subKind(u: string, e: string, isKnown: (t: string) => boolean): { kind: OpKind; cost: number } {
  if (u === e) return { kind: "match", cost: 0 };
  if (bare(u) === bare(e)) return { kind: "accent", cost: 0.2 };
  if (e.length >= 5 && !isKnown(u) && editDistance(bare(u), bare(e)) <= 1) return { kind: "typo", cost: 0.4 };
  return { kind: "sub", cost: 1 };
}

function align(u: string[], e: string[], isKnown: (t: string) => boolean): { ops: Op[]; cost: number } {
  const n = u.length;
  const m = e.length;
  const d: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = 0; i <= n; i++) d[i][0] = i;
  for (let j = 0; j <= m; j++) d[0][j] = j;
  const kinds: OpKind[][] = Array.from({ length: n + 1 }, () => new Array<OpKind>(m + 1).fill("match"));
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const s = subKind(u[i - 1], e[j - 1], isKnown);
      const diag = d[i - 1][j - 1] + s.cost;
      const ins = d[i - 1][j] + 1; // extra user token
      const del = d[i][j - 1] + 1; // missing expected token
      const best = Math.min(diag, ins, del);
      d[i][j] = best;
      kinds[i][j] = best === diag ? s.kind : best === ins ? "ins" : "del";
    }
  }
  const ops: Op[] = [];
  let i = n;
  let j = m;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0) {
      const k = kinds[i][j];
      if (k === "ins") {
        ops.push({ kind: "ins", u: i - 1 });
        i--;
      } else if (k === "del") {
        ops.push({ kind: "del", e: j - 1 });
        j--;
      } else {
        ops.push({ kind: k, u: i - 1, e: j - 1 });
        i--;
        j--;
      }
    } else if (i > 0) {
      ops.push({ kind: "ins", u: i - 1 });
      i--;
    } else {
      ops.push({ kind: "del", e: j - 1 });
      j--;
    }
  }
  ops.reverse();
  return { ops, cost: d[n][m] };
}

// ------------------------------------------------------------ main

/**
 * Indexes of subject pronouns that may be dropped: followed (optionally after "non") by a verb form of the
 * same person, and the other side has no pronoun of that person (so "lui" vs "lei" still counts as an error).
 */
function droppable(tokens: string[], other: string[], personsOf?: (t: string) => Person[]): Set<number> {
  const out = new Set<number>();
  if (!personsOf) return out;
  const otherPersons = new Set(other.map((t) => SUBJECT_PERSON[t]).filter(Boolean));
  tokens.forEach((t, i) => {
    const p = SUBJECT_PERSON[t];
    if (!p || otherPersons.has(p)) return;
    const verb = tokens[i + 1] === "non" ? tokens[i + 2] : tokens[i + 1];
    if (verb && personsOf(verb).includes(p)) out.add(i);
  });
  return out;
}

function joinTokens(tokens: string[]): string {
  let out = "";
  for (const t of tokens) {
    if (!out) out = t;
    else if (out.endsWith("'")) out += t;
    else out += " " + t;
  }
  return out;
}

const GRADE_ORDER: Record<Grade, number> = { ok: 0, almost: 1, wrong: 2 };

export function checkAnswer(answer: string, accepted: string[], opts: CheckOptions = {}): CheckResult {
  const isKnown = opts.isKnownForm ?? (() => true);
  const userTokens: Token[] = tokenize(answer);
  const uNorm = userTokens.map((t) => t.norm);

  let best: (CheckResult & { cost: number }) | null = null;

  for (const acc of accepted) {
    const accTokens = tokenize(acc).map((t) => t.norm);
    for (const eBase of synonymVariants(accTokens)) {
      // subject pronoun handling (spec §6: «Подлежащее можно опустить»)
      const dropU = droppable(uNorm, eBase, opts.personsOf);
      const dropE = droppable(eBase, uNorm, opts.personsOf);
      const uIdx = uNorm.map((_, i) => i).filter((i) => !dropU.has(i));
      const e = dropE.size ? eBase.filter((_, i) => !dropE.has(i)) : eBase;
      const u = uIdx.map((i) => uNorm[i]);

      const { ops, cost } = align(u, e, isKnown);
      const res = classify(ops, u, e, uIdx, userTokens, opts);
      const candidate = { ...res, cost, expectedText: e === eBase && eBase === accTokens ? acc : joinTokens(e) };
      if (
        !best ||
        GRADE_ORDER[candidate.grade] < GRADE_ORDER[best.grade] ||
        (candidate.grade === best.grade && candidate.cost < best.cost)
      ) {
        best = candidate;
      }
    }
  }
  if (!best) {
    return { grade: "wrong", hints: [], user: [], expected: [], expectedText: accepted[0] ?? "", errors: [] };
  }
  const { cost: _cost, ...result } = best;
  void _cost;
  return result;
}

function classify(
  ops: Op[],
  u: string[],
  e: string[],
  uIdx: number[],
  userTokens: Token[],
  opts: CheckOptions,
): Omit<CheckResult, "expectedText"> {
  const userMarks: Mark[] = userTokens.map(() => "ok");
  const expected: ExpectedToken[] = e.map((t) => ({ text: t, missing: false, wrong: false }));
  const errors: CheckError[] = [];
  const hints: string[] = [];
  let grade: Grade = "ok";
  let typos = 0;
  const accentWords: string[] = [];
  let missingArticle = false;

  const worsen = (g: Grade) => {
    if (GRADE_ORDER[g] > GRADE_ORDER[grade]) grade = g;
  };

  for (const op of ops) {
    const ui = op.u !== undefined ? uIdx[op.u] : undefined;
    switch (op.kind) {
      case "match":
        break;
      case "accent":
        userMarks[ui!] = "accent";
        expected[op.e!].wrong = true;
        if (opts.strictAccents) {
          worsen("wrong");
          errors.push({ type: "wrong", expected: e[op.e!], user: u[op.u!] });
        } else {
          worsen("almost");
          accentWords.push(e[op.e!]);
        }
        break;
      case "typo":
        userMarks[ui!] = "typo";
        expected[op.e!].wrong = true;
        typos++;
        worsen(typos > 2 ? "wrong" : "almost");
        hints.push(`опечатка: ${e[op.e!]}`);
        break;
      case "sub":
        userMarks[ui!] = "wrong";
        expected[op.e!].wrong = true;
        errors.push({ type: "wrong", expected: e[op.e!], user: u[op.u!] });
        worsen("wrong");
        break;
      case "ins":
        userMarks[ui!] = "extra";
        errors.push({ type: "extra", user: u[op.u!] });
        worsen("wrong");
        break;
      case "del": {
        expected[op.e!].missing = true;
        const isLeadingArticle = op.e === 0 && ARTICLES.has(e[0]) && opts.nounAnswer;
        if (isLeadingArticle) {
          missingArticle = true;
          worsen("almost");
        } else {
          errors.push({ type: "missing", expected: e[op.e!] });
          worsen("wrong");
        }
        break;
      }
    }
  }
  if (!u.length) grade = "wrong";
  if (accentWords.length) {
    const withAccent = accentWords.filter((w) => w !== bare(w));
    hints.unshift(withAccent.length ? `проверьте ударение: ${withAccent.join(", ")}` : `проверьте апостроф: ${accentWords.join(", ")}`);
  }
  if (missingArticle) hints.push("не хватает артикля");
  return {
    grade,
    hints: grade === "wrong" ? [] : hints,
    user: userTokens.map((t, i) => ({ text: t.text, mark: userMarks[i] })),
    expected,
    errors,
  };
}
