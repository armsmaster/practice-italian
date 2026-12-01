// Italian morphology: articles, noun plurals, adjective forms, verb conjugation.
import { isSClusterStart, isVowelStart, stripAccents } from "./text";

export type Gender = "m" | "f";
export type Person = "io" | "tu" | "lui" | "noi" | "voi" | "loro";
export const PERSONS: Person[] = ["io", "tu", "lui", "noi", "voi", "loro"];
export const PERSON_PRONOUN: Record<Person, string> = {
  io: "io",
  tu: "tu",
  lui: "lui",
  noi: "noi",
  voi: "voi",
  loro: "loro",
};
export const PERSON_LABEL_RU: Record<Person, string> = {
  io: "io",
  tu: "tu",
  lui: "lui/lei",
  noi: "noi",
  voi: "voi",
  loro: "loro",
};

// ---------------------------------------------------------------- articles

export type DefArticle = "il" | "lo" | "la" | "l'" | "i" | "gli" | "le";
export type IndefArticle = "un" | "uno" | "una" | "un'";

/** First word decides the article: "centro commerciale" → "centro". */
function head(word: string): string {
  return word.trim().split(/\s+/)[0];
}

export function defArticle(word: string, gender: Gender, plural = false): DefArticle {
  const w = head(word);
  if (gender === "f") return plural ? "le" : isVowelStart(w) ? "l'" : "la";
  const special = isVowelStart(w) || isSClusterStart(w);
  if (plural) return special ? "gli" : "i";
  if (isVowelStart(w)) return "l'";
  return isSClusterStart(w) ? "lo" : "il";
}

export function indefArticle(word: string, gender: Gender): IndefArticle {
  const w = head(word);
  if (gender === "f") return isVowelStart(w) ? "un'" : "una";
  return isSClusterStart(w) ? "uno" : "un";
}

/** Join an article (or elided word) with the following word: l' + uovo → l'uovo. */
export function joinArticle(article: string, word: string): string {
  return article.endsWith("'") ? article + word : `${article} ${word}`;
}

export function withDef(word: string, gender: Gender, plural = false): string {
  return joinArticle(defArticle(word, gender, plural), word);
}

/** Articulated prepositions: a + il → al, di + la → della… */
const ART_PREP: Record<string, string> = { a: "a", di: "de", in: "ne", da: "da", su: "su" };
export function articulated(prep: string, article: DefArticle): string {
  const base = ART_PREP[prep];
  if (!base) return `${prep} ${article}`;
  const tail: Record<DefArticle, string> = { il: "l", lo: "llo", la: "lla", "l'": "ll'", i: "i", gli: "gli", le: "lle" };
  return base + tail[article];
}

// ---------------------------------------------------------------- plurals

export type PluralRule = "o_i" | "a_e" | "e_i" | "invariable" | "h" | "exceptions";

/** Explicit plurals the rules would get wrong. */
export const PLURAL_EXCEPTIONS: Record<string, string> = {
  uovo: "uova",
  uomo: "uomini",
  zio: "zii",
  moglie: "mogli",
  arancia: "arance",
  problema: "problemi",
  fantasma: "fantasmi",
  pigiama: "pigiami",
  amico: "amici",
  // adjectives / -co words stressed on the antepenult take -ci
  simpatico: "simpatici",
  fantastico: "fantastici",
  economico: "economici",
};

/** Nouns that do not change in the plural besides the regular patterns. */
export const INVARIABLE = new Set([
  "foto",
  "euro",
  "zoo",
  "taxi",
  "lavastoviglie",
  "pallavolo",
  "pallacanestro",
  "radio",
  "moto",
  "cinema",
  "auto",
]);

export function isInvariable(word: string): boolean {
  const w = word.toLowerCase();
  if (INVARIABLE.has(w)) return true;
  if (/[^aeiouàèéìòùy]$/.test(w)) return true; // ends in consonant: bar, film, computer
  if (/[àèéìòù]$/.test(w)) return true; // città, caffè, venerdì
  if (/y$/.test(w)) return true; // hobby, rugby, hockey
  return false;
}

export interface Plural {
  form: string;
  rule: PluralRule;
}

/** Plural of a single-word noun (or the head of a compound, with agreement of a following adjective). */
export function pluralize(word: string, gender: Gender): Plural {
  const parts = word.trim().split(/\s+/);
  if (parts.length > 1) {
    // "centro commerciale" → "centri commerciali", "costume da bagno" → "costumi da bagno"
    const h = pluralize(parts[0], gender);
    const rest = parts.slice(1);
    if (rest.length === 1) {
      const adj = rest[0];
      if (/[oae]$/.test(adj) && !/[àèéìòù]$/.test(adj)) {
        rest[0] = adjectiveForm(adj, gender, true);
      }
    }
    return { form: [h.form, ...rest].join(" "), rule: h.rule };
  }
  const w = word.toLowerCase();
  if (PLURAL_EXCEPTIONS[w]) return { form: PLURAL_EXCEPTIONS[w], rule: "exceptions" };
  if (isInvariable(w)) return { form: w, rule: "invariable" };
  if (/ie$/.test(w)) return { form: w, rule: "invariable" };
  if (gender === "m") {
    if (/[cg]o$/.test(w)) return { form: w.slice(0, -1) + "hi", rule: "h" };
    if (/io$/.test(w)) return { form: w.slice(0, -1), rule: "o_i" };
    if (/o$/.test(w)) return { form: w.slice(0, -1) + "i", rule: "o_i" };
    if (/a$/.test(w)) return { form: w.slice(0, -1) + "i", rule: "exceptions" };
    if (/e$/.test(w)) return { form: w.slice(0, -1) + "i", rule: "e_i" };
  } else {
    if (/[cg]a$/.test(w)) return { form: w.slice(0, -1) + "he", rule: "h" };
    if (/[^aeiou][cg]ia$/.test(w)) return { form: w.slice(0, -2) + "e", rule: "exceptions" };
    if (/a$/.test(w)) return { form: w.slice(0, -1) + "e", rule: "a_e" };
    if (/e$/.test(w)) return { form: w.slice(0, -1) + "i", rule: "e_i" };
    if (/o$/.test(w)) return { form: w, rule: "invariable" };
  }
  return { form: w, rule: "invariable" };
}

// ---------------------------------------------------------------- adjectives

/** Normalizes listed adjective forms to the masculine singular lemma. */
export const ADJ_LEMMA: Record<string, string> = {
  seria: "serio",
  allegra: "allegro",
  simpatica: "simpatico",
  timida: "timido",
  molti: "molto",
  molte: "molto",
  pochi: "poco",
};

export const INVARIABLE_ADJ = new Set(["blu", "rosa", "viola", "ogni"]);

/** -co adjectives stressed on the antepenult: m.pl. -ci (but f.pl. -che). */
const ADJ_CI = new Set(["simpatico", "fantastico", "economico"]);

export function adjLemma(word: string): string {
  return ADJ_LEMMA[word] ?? word;
}

export function adjectiveForm(lemma: string, gender: Gender, plural: boolean): string {
  const w = lemma.toLowerCase();
  if (INVARIABLE_ADJ.has(w)) return w;
  if (/o$/.test(w)) {
    const stem = w.slice(0, -1);
    if (!plural) return gender === "m" ? w : stem + "a";
    if (/[cg]o$/.test(w)) {
      if (gender === "f") return stem + "he";
      return ADJ_CI.has(w) ? stem + "i" : stem + "hi";
    }
    if (/io$/.test(w)) return gender === "m" ? stem : stem + "e"; // vecchi / vecchie, grigi / grigie
    return gender === "m" ? stem + "i" : stem + "e";
  }
  if (/e$/.test(w)) return plural ? w.slice(0, -1) + "i" : w;
  return w;
}

export function adjectiveForms(lemma: string): string[] {
  const out = new Set<string>();
  for (const g of ["m", "f"] as Gender[]) for (const p of [false, true]) out.add(adjectiveForm(lemma, g, p));
  if (lemma === "bello") ["bel", "bei", "begli", "bell'"].forEach((f) => out.add(f));
  if (lemma === "buono") ["buon", "buon'"].forEach((f) => out.add(f));
  if (lemma === "grande") out.add("gran");
  return [...out];
}

// ---------------------------------------------------------------- verbs

export type Conjugation = Record<Person, string>;

export const IRREGULAR: Record<string, Conjugation> = {
  essere: { io: "sono", tu: "sei", lui: "è", noi: "siamo", voi: "siete", loro: "sono" },
  avere: { io: "ho", tu: "hai", lui: "ha", noi: "abbiamo", voi: "avete", loro: "hanno" },
  stare: { io: "sto", tu: "stai", lui: "sta", noi: "stiamo", voi: "state", loro: "stanno" },
  fare: { io: "faccio", tu: "fai", lui: "fa", noi: "facciamo", voi: "fate", loro: "fanno" },
  andare: { io: "vado", tu: "vai", lui: "va", noi: "andiamo", voi: "andate", loro: "vanno" },
  volere: { io: "voglio", tu: "vuoi", lui: "vuole", noi: "vogliamo", voi: "volete", loro: "vogliono" },
  dovere: { io: "devo", tu: "devi", lui: "deve", noi: "dobbiamo", voi: "dovete", loro: "devono" },
  potere: { io: "posso", tu: "puoi", lui: "può", noi: "possiamo", voi: "potete", loro: "possono" },
  piacere: { io: "piaccio", tu: "piaci", lui: "piace", noi: "piacciamo", voi: "piacete", loro: "piacciono" },
};

/** Conditional of volere: vorrei, vorresti… */
export const VORREI: Conjugation = {
  io: "vorrei",
  tu: "vorresti",
  lui: "vorrebbe",
  noi: "vorremmo",
  voi: "vorreste",
  loro: "vorrebbero",
};

/** Verbs in -ire that insert -isc-. */
export const ISC_VERBS = new Set(["preferire", "pulire", "capire", "finire"]);

/** Single-form overrides for regular verbs (stressed -i-). */
const FORM_OVERRIDES: Record<string, Partial<Conjugation>> = {
  sciare: { tu: "scii" },
  inviare: { tu: "invii" },
};

/** Extra forms (imperatives etc.) that belong to a lemma. */
export const EXTRA_FORMS: Record<string, string[]> = {
  andare: ["vada", "vai", "andate"],
  guardare: ["guarda", "guardi"],
  essere: [],
};

export type VerbClass = "are" | "ere" | "ire" | "isc" | "irregular";

export function verbClass(lemma: string): VerbClass {
  if (IRREGULAR[lemma]) return "irregular";
  if (lemma.endsWith("are")) return "are";
  if (lemma.endsWith("ere")) return "ere";
  if (ISC_VERBS.has(lemma)) return "isc";
  return "ire";
}

export function conjugate(lemma: string): Conjugation {
  if (IRREGULAR[lemma]) return IRREGULAR[lemma];
  const cls = verbClass(lemma);
  const stem = lemma.slice(0, -3);
  let c: Conjugation;
  if (cls === "are") {
    const hard = /[cg]$/.test(stem) ? stem + "h" : stem; // giocare → giochi, pagare → paghiamo
    const iStem = stem.endsWith("i") ? stem.slice(0, -1) : null; // mangiare → mangi, mangiamo
    c = {
      io: stem + "o",
      tu: iStem !== null ? iStem + "i" : hard + "i",
      lui: stem + "a",
      noi: iStem !== null ? iStem + "iamo" : hard + "iamo",
      voi: stem + "ate",
      loro: stem + "ano",
    };
  } else if (cls === "ere") {
    c = { io: stem + "o", tu: stem + "i", lui: stem + "e", noi: stem + "iamo", voi: stem + "ete", loro: stem + "ono" };
  } else if (cls === "isc") {
    c = {
      io: stem + "isco",
      tu: stem + "isci",
      lui: stem + "isce",
      noi: stem + "iamo",
      voi: stem + "ite",
      loro: stem + "iscono",
    };
  } else {
    c = { io: stem + "o", tu: stem + "i", lui: stem + "e", noi: stem + "iamo", voi: stem + "ite", loro: stem + "ono" };
  }
  return { ...c, ...(FORM_OVERRIDES[lemma] ?? {}) };
}

/** All known forms of a verb lemma (infinitive, present, extras; conditional for volere). */
export function verbForms(lemma: string): string[] {
  const out = new Set<string>([lemma]);
  Object.values(conjugate(lemma)).forEach((f) => out.add(f));
  if (lemma === "volere") Object.values(VORREI).forEach((f) => out.add(f));
  (EXTRA_FORMS[lemma] ?? []).forEach((f) => out.add(f));
  return [...out];
}

/** Persons a verb form can express (for subject-pronoun handling). */
export function personsOfForm(form: string, lemmas: Iterable<string>): Person[] {
  const res = new Set<Person>();
  for (const lemma of lemmas) {
    const tables = [conjugate(lemma)];
    if (lemma === "volere") tables.push(VORREI);
    for (const t of tables) for (const p of PERSONS) if (t[p] === form) res.add(p);
  }
  return [...res];
}

export function sameLetters(a: string, b: string): boolean {
  return stripAccents(a) === stripAccents(b);
}
