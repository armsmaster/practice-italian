// Course model: curriculum + sentence bank + form dictionary (lexicon).
import {
  adjLemma,
  adjectiveForms,
  conjugate,
  type Gender,
  personsOfForm,
  type Person,
  pluralize,
  verbForms,
} from "./morph";
import { CITIES, COUNTRIES, NAMES, PROPER_NOUNS, REGIONS, SERVICE_WORDS } from "./refdata";
import { norm, tokenNorms } from "./text";

export type Pos =
  | "noun"
  | "verb"
  | "adjective"
  | "adverb"
  | "preposition"
  | "conjunction"
  | "pronoun"
  | "article"
  | "numeral"
  | "interjection"
  | "possessive"
  | "demonstrative"
  | "phrase"
  | "proper_noun";

export interface Word {
  it: string;
  pos: Pos;
  en: string;
  ru: string;
  gender?: "m" | "f" | "m/f";
  plural?: boolean;
  lemma?: string;
}

export interface GrammarExample {
  it: string;
  en: string;
  ru: string;
}

export interface GrammarTopic {
  topic_ru: string;
  source: "guidebook" | "vocabulary";
  rule_ru: string;
  table?: string[][];
  examples: GrammarExample[];
}

export interface Unit {
  number: number;
  section: number;
  number_in_section: number;
  cefr: string;
  title: string;
  status: "completed" | "in_progress" | "not_started";
  levels_done?: number;
  levels_total?: number;
  guidebook_url?: string;
  grammar?: GrammarTopic[];
  words?: Word[];
}

export interface Section {
  number: number;
  cefr: string;
  total_units: number;
  completed_units: number;
  description_ru: string;
}

export interface Curriculum {
  meta: {
    course: string;
    extracted_at: string;
    current_position?: { unit: number; title: string };
    completed_units?: number;
    words_learned?: number;
    [k: string]: unknown;
  };
  sections: Section[];
  units: Unit[];
}

export interface Sentence {
  id: string;
  unit: number;
  en: string;
  it: string[];
  concepts: string[];
  words: string[];
}

export interface WordEntry extends Word {
  unit: number;
  section: number;
  /** Excluded from active recall: form depends on neighbours (spec §3.2). */
  service: boolean;
}

/** "all" = everything passed; a number = that section. */
export type Scope = number | "all";

export const SERVICE_POS = new Set<Pos>(["article", "preposition", "conjunction", "possessive", "demonstrative"]);

export interface LexInfo {
  /** First unit where the form is known. */
  unit: number;
  /** Curriculum words (by `it`) this form belongs to. */
  words: Set<string>;
  /** Verb lemmas this form belongs to. */
  lemmas: Set<string>;
}

export class Course {
  readonly curriculum: Curriculum;
  readonly sentences: Sentence[];
  readonly units: Unit[];
  /** Units that have words: completed + current. */
  readonly passedUnits: Unit[];
  readonly words: WordEntry[];
  readonly wordById = new Map<string, WordEntry>();
  readonly lexicon = new Map<string, LexInfo>();
  /** Verb lemma → first unit. */
  readonly lemmaUnit = new Map<string, number>();
  readonly maxUnit: number;

  constructor(curriculum: Curriculum, sentences: Sentence[]) {
    this.curriculum = curriculum;
    this.units = curriculum.units.slice().sort((a, b) => a.number - b.number);
    this.passedUnits = this.units.filter((u) => u.words && u.words.length > 0);
    this.maxUnit = this.passedUnits.reduce((m, u) => Math.max(m, u.number), 0);
    const words: WordEntry[] = [];
    for (const u of this.passedUnits) {
      for (const w of u.words ?? []) {
        if (this.wordById.has(w.it)) continue;
        const e: WordEntry = { ...w, unit: u.number, section: u.section, service: SERVICE_POS.has(w.pos) };
        words.push(e);
        this.wordById.set(w.it, e);
      }
    }
    this.words = words;
    this.sentences = sentences.filter((s) => s.unit <= this.maxUnit);
    this.buildLexicon();
  }

  // ------------------------------------------------------------ lexicon

  private addForm(form: string, unit: number, word?: string, lemma?: string) {
    const f = norm(form);
    if (!f) return;
    let info = this.lexicon.get(f);
    if (!info) {
      info = { unit, words: new Set(), lemmas: new Set() };
      this.lexicon.set(f, info);
    }
    info.unit = Math.min(info.unit, unit);
    if (word) info.words.add(word);
    if (lemma) info.lemmas.add(lemma);
  }

  private buildLexicon() {
    // verb lemmas: first unit any form of the lemma appears as a verb word
    for (const w of this.words) {
      if (w.pos === "verb") {
        const lemma = w.lemma ?? w.it;
        this.lemmaUnit.set(lemma, Math.min(this.lemmaUnit.get(lemma) ?? Infinity, w.unit));
      }
    }
    const adjUnit = new Map<string, number>();
    for (const w of this.words) {
      if (w.pos === "adjective") {
        const l = adjLemma(w.it);
        adjUnit.set(l, Math.min(adjUnit.get(l) ?? Infinity, w.unit));
      }
    }
    for (const w of this.words) {
      const toks = tokenNorms(w.it);
      if (toks.length > 1) {
        this.addForm(w.it, w.unit, w.it);
        for (const t of toks) this.addForm(t, w.unit, w.it);
      } else {
        this.addForm(w.it, w.unit, w.it, w.pos === "verb" ? w.lemma ?? w.it : undefined);
      }
      if (w.pos === "noun" && !w.plural) {
        const genders: Gender[] = w.gender === "f" ? ["f"] : w.gender === "m/f" ? ["m", "f"] : ["m"];
        for (const g of genders) {
          const p = pluralize(w.it, g).form;
          for (const t of tokenNorms(p)) this.addForm(t, w.unit, toks.length > 1 ? undefined : w.it);
        }
      }
      if (w.pos === "adjective") {
        const l = adjLemma(w.it);
        for (const f of adjectiveForms(l)) this.addForm(f, adjUnit.get(l) ?? w.unit, w.it);
      }
      if (w.pos === "verb") {
        const lemma = w.lemma ?? w.it;
        for (const f of verbForms(lemma)) this.addForm(f, this.lemmaUnit.get(lemma) ?? w.unit, w.it, lemma);
      }
    }
    // Forms shown in grammar tables of a unit count as taught there (e.g. "sto" in the stare table of unit 18).
    for (const u of this.passedUnits) {
      for (const g of u.grammar ?? []) {
        for (const row of g.table ?? []) {
          for (const cell of row) {
            for (const t of tokenNorms(cell)) {
              if (/^[a-zàèéìòù']+$/.test(t)) this.addForm(t, u.number);
            }
          }
        }
      }
    }
    // verb forms from tables also need their lemma for subject-pronoun handling
    for (const lemma of this.lemmaUnit.keys()) {
      for (const f of verbForms(lemma)) this.lexicon.get(norm(f))?.lemmas.add(lemma);
    }
    for (const lemma of ["stare", "essere", "avere"]) {
      for (const f of verbForms(lemma)) this.lexicon.get(norm(f))?.lemmas.add(lemma);
    }
  }

  /** First unit where a token (normalized) may be used; Infinity if unknown. */
  tokenUnit(token: string): number {
    let best = this.lexicon.get(token)?.unit ?? Infinity;
    if (SERVICE_WORDS.has(token)) best = Math.min(best, 1);
    for (const [name, unit] of Object.entries({ ...CITIES, ...COUNTRIES, ...REGIONS })) {
      if (name.toLowerCase() === token) best = Math.min(best, unit);
    }
    if (NAMES.some((n) => n.toLowerCase() === token)) best = Math.min(best, 1);
    return best;
  }

  isKnownForm(token: string): boolean {
    return (
      this.lexicon.has(token) ||
      SERVICE_WORDS.has(token) ||
      [...PROPER_NOUNS].some((p) => p.toLowerCase() === token)
    );
  }

  personsOf(token: string): Person[] {
    const info = this.lexicon.get(token);
    if (!info || info.lemmas.size === 0) return [];
    return personsOfForm(token, info.lemmas);
  }

  /** Content word a token belongs to (for attributing a phrase error to a word). */
  wordOfToken(token: string): WordEntry | undefined {
    const info = this.lexicon.get(token);
    if (!info) return undefined;
    const exact = this.wordById.get(token);
    if (exact && !exact.service) return exact;
    for (const lemma of info.lemmas) {
      const w = this.wordById.get(lemma);
      if (w && !w.service) return w;
    }
    for (const id of info.words) {
      const w = this.wordById.get(id);
      if (w && !w.service && w.pos !== "phrase") return w;
    }
    return undefined;
  }

  conjugation(lemma: string) {
    return conjugate(lemma);
  }

  // ------------------------------------------------------------ scopes

  sectionNumbers(): number[] {
    return [...new Set(this.passedUnits.map((u) => u.section))].sort((a, b) => a - b);
  }

  scopeUnits(scope: Scope): number[] {
    return this.passedUnits.filter((u) => scope === "all" || u.section === scope).map((u) => u.number);
  }

  /** Last passed unit of a scope: material up to it may be used as context. */
  scopeEnd(scope: Scope): number {
    const units = this.scopeUnits(scope);
    return units.length ? Math.max(...units) : 0;
  }

  scopeStart(scope: Scope): number {
    const units = this.scopeUnits(scope);
    return units.length ? Math.min(...units) : 0;
  }

  inScope(unit: number, scope: Scope): boolean {
    return this.scopeUnits(scope).includes(unit);
  }

  wordsIn(scope: Scope): WordEntry[] {
    const units = new Set(this.scopeUnits(scope));
    return this.words.filter((w) => units.has(w.unit));
  }

  sentencesIn(scope: Scope): Sentence[] {
    const units = new Set(this.scopeUnits(scope));
    return this.sentences.filter((s) => units.has(s.unit));
  }

  unit(n: number): Unit | undefined {
    return this.units.find((u) => u.number === n);
  }

  section(n: number): Section | undefined {
    return this.curriculum.sections.find((s) => s.number === n);
  }

  scopeLabel(scope: Scope): string {
    if (scope === "all") return "Всё пройденное";
    const s = this.section(scope);
    return `Секция ${scope}${s ? " · " + s.cefr : ""}`;
  }
}
