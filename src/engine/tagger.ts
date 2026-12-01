// Tags (concepts) of translation phrases and of single tokens (for error attribution).
import type { Course } from "./course";
import { adjLemma, verbClass } from "./morph";
import { CITIES, COUNTRIES, PLACES_IN, REGIONS, TRANSPORT } from "./refdata";
import { tokenNorms } from "./text";

const DEF = new Set(["il", "lo", "la", "l'"]);
const DEF_PL = new Set(["i", "gli", "le"]);
const INDEF = new Set(["un", "uno", "una", "un'"]);
const DEMONSTR = new Set(["questo", "questa", "questi", "queste", "quel", "quello", "quell'", "quella", "quei", "quegli", "quelle"]);
const POSSESSIVES = new Set([
  "mio", "mia", "miei", "mie", "tuo", "tua", "tuoi", "tue", "suo", "sua", "suoi", "sue",
  "nostro", "nostra", "nostri", "nostre", "vostro", "vostra", "vostri", "vostre",
]);
const PLACE_WORDS = new Set(
  [...Object.keys(CITIES), ...Object.keys(COUNTRIES), ...Object.keys(REGIONS), ...PLACES_IN, ...TRANSPORT, "casa"].map((x) =>
    x.toLowerCase(),
  ),
);
const NOT_AGREEING = new Set(["molto", "ogni", "blu", "rosa", "viola", "vero"]);

/** Tags of one token in context (next token helps with a / in + place). */
export function tokenTags(course: Course, token: string, next?: string, prev?: string): string[] {
  const t = token;
  const out: string[] = [];
  if (DEF.has(t)) out.push("art_def_sg");
  if (DEF_PL.has(t)) out.push("art_def_pl");
  if (INDEF.has(t)) out.push("art_indef");
  if (POSSESSIVES.has(t)) out.push("possessives");
  if (DEMONSTR.has(t)) out.push("demonstratives");
  if (t === "non") out.push("negation");
  if (t === "con") out.push("con");
  if (t === "perché") out.push("perche");
  if ((t === "a" || t === "in") && next && PLACE_WORDS.has(next)) out.push("prep_a_in");
  if ((t === "c'" && next === "è") || (t === "ci" && next === "sono")) out.push("c_e");
  if (t === "piace" || t === "piacciono") out.push("piacere");
  if (t === "è" && prev === "c'") out.push("c_e");
  const info = course.lexicon.get(t);
  if (info && info.lemmas.size && !out.includes("piacere")) {
    for (const lemma of info.lemmas) {
      if (t === lemma) continue; // infinitive
      if (t === "sono" && prev === "ci") continue;
      if (lemma === "essere" || lemma === "avere") out.push("essere_avere");
      else {
        const cls = verbClass(lemma);
        if (cls === "irregular") out.push("verbs_irregular");
        else if (cls === "are") out.push("verbs_are");
        else if (cls === "ere") out.push("verbs_ere");
        else out.push("verbs_ire");
      }
    }
  }
  if (info && !NOT_AGREEING.has(adjLemma(t))) {
    for (const id of info.words) {
      const w = course.wordById.get(id);
      if (w?.pos === "adjective" && !NOT_AGREEING.has(adjLemma(w.it))) {
        out.push("adj_agreement");
        break;
      }
    }
  }
  return [...new Set(out)];
}

export function sentenceTags(course: Course, it: string, en: string): string[] {
  const toks = tokenNorms(it);
  const tags = new Set<string>();
  toks.forEach((t, i) => tokenTags(course, t, toks[i + 1], toks[i - 1]).forEach((x) => tags.add(x)));
  if (/\?\s*$/.test(it) || /\?\s*(\([^)]*\)\s*)*$/.test(en)) tags.add("questions");
  return [...tags];
}
