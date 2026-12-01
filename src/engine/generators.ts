// Grammar task generators (spec §3.4): a rule + a word from the course → a task.
import { CONCEPT_BY_ID, ruleItemId, referenceTopic } from "./concepts";
import type { Course, Scope, WordEntry } from "./course";
import {
  adjLemma,
  adjectiveForm,
  conjugate,
  defArticle,
  type DefArticle,
  type Gender,
  indefArticle,
  INVARIABLE_ADJ,
  joinArticle,
  PERSONS,
  type Person,
  pluralize,
  verbClass,
  VORREI,
  withDef,
} from "./morph";
import {
  ADJ_FOOD,
  ADJ_PEOPLE,
  ADJ_THINGS,
  CITIES,
  COUNTRIES,
  FAMILY,
  FOOD,
  NON_COUNT,
  PEOPLE,
  PLACES_IN,
  REGIONS,
  TRANSPORT,
} from "./refdata";
import { type ChoiceTask, type InputTask, newUid, type Task } from "./tasks";
import { capitalize, pick, shuffle, tokenNorms } from "./text";

export type Rnd = () => number;

interface Ctx {
  course: Course;
  scope: Scope;
  end: number;
  rnd: Rnd;
}

/** All tokens of an Italian text are known by unit `end`. */
function fits(ctx: Ctx, text: string): boolean {
  return tokenNorms(text).every((t) => ctx.course.tokenUnit(t) <= ctx.end);
}

function known(ctx: Ctx, word: string): boolean {
  return ctx.course.tokenUnit(word.toLowerCase()) <= ctx.end;
}

/** Prefer words of the scope; fall back to anything learned up to the end of the scope. */
function choose<T extends WordEntry>(ctx: Ctx, pred: (w: WordEntry) => boolean): T | undefined {
  const inScope = ctx.course.wordsIn(ctx.scope).filter(pred);
  if (inScope.length) return pick(inScope, ctx.rnd) as T;
  const before = ctx.course.words.filter((w) => w.unit <= ctx.end && pred(w));
  return before.length ? (pick(before, ctx.rnd) as T) : undefined;
}

function isNoun(w: WordEntry): boolean {
  return w.pos === "noun" && (w.gender === "m" || w.gender === "f");
}

function singleWord(w: WordEntry): boolean {
  return !/\s/.test(w.it);
}

function gen(w: WordEntry): Gender {
  return w.gender === "f" ? "f" : "m";
}

function pluralGender(w: WordEntry): Gender {
  return w.it === "uovo" ? "f" : gen(w);
}

function nounPlural(w: WordEntry): string {
  return w.plural ? w.it : pluralize(w.it, gen(w)).form;
}

const PLURAL_RULE_UNIT: Record<string, number> = { o_i: 8, a_e: 8, e_i: 8, invariable: 35, h: 42, exceptions: 42 };

/** The plural of this noun follows a rule already taught by the end of the scope. */
function pluralOk(ctx: Ctx, w: WordEntry): boolean {
  if (w.plural) return true;
  if (NON_COUNT.has(w.it)) return false;
  return (PLURAL_RULE_UNIT[pluralize(w.it, gen(w)).rule] ?? 99) <= ctx.end;
}

function explain(ctx: Ctx, conceptId: string, ruleId: string): { why: string; table?: string[][] } {
  const c = CONCEPT_BY_ID.get(conceptId)!;
  const r = c.rules.find((x) => x.id === ruleId) ?? c.rules[0];
  const topic = referenceTopic(ctx.course, conceptId, r.unit, ctx.end);
  return { why: r.why, table: topic?.table };
}

function choiceTask(
  ctx: Ctx,
  conceptId: string,
  ruleId: string,
  prompt: string,
  options: string[],
  answer: string,
  hint: string,
  speakIt: string,
): ChoiceTask {
  const opts = [...new Set(options)];
  if (!opts.includes(answer)) opts.push(answer);
  return {
    kind: "choice",
    uid: newUid("g"),
    itemId: ruleItemId(conceptId, ruleId),
    mode: "grammar",
    hint,
    speed: "choice",
    group: conceptId,
    prompt,
    promptIt: true,
    options: opts,
    optionsIt: true,
    correct: opts.indexOf(answer),
    speakIt,
    answerText: answer,
    promptText: prompt,
    ...explain(ctx, conceptId, ruleId),
  };
}

function inputTask(
  ctx: Ctx,
  conceptId: string,
  ruleId: string,
  prompt: string,
  accepted: string[],
  hint: string,
  fullText: string,
  nounAnswer = false,
): InputTask {
  return {
    kind: "input",
    uid: newUid("g"),
    itemId: ruleItemId(conceptId, ruleId),
    mode: "grammar",
    hint,
    speed: "word",
    group: conceptId,
    prompt,
    promptIt: true,
    accepted,
    nounAnswer,
    fullText,
    speakIt: fullText,
    answerText: accepted[0],
    promptText: prompt,
    ...explain(ctx, conceptId, ruleId),
  };
}

function availableRuleIds(ctx: Ctx, conceptId: string): string[] {
  return CONCEPT_BY_ID.get(conceptId)!.rules.filter((r) => r.unit <= ctx.end).map((r) => r.id);
}

// ------------------------------------------------------------ articles

function genIndef(ctx: Ctx, rule: string): Task | null {
  const w = choose(ctx, (x) => isNoun(x) && !x.plural && !NON_COUNT.has(x.it) && indefArticle(x.it, gen(x)) === rule);
  if (!w) return null;
  const order = ["un", "uno", "una", "un'"].filter((a) => availableRuleIds(ctx, "art_indef").includes(a));
  return choiceTask(ctx, "art_indef", rule, `___ ${w.it}`, order, rule, "Выберите артикль", joinArticle(rule, w.it));
}

function genDefSg(ctx: Ctx, rule: string): Task | null {
  const w = choose(ctx, (x) => isNoun(x) && !x.plural && defArticle(x.it, gen(x)) === rule);
  if (!w) return null;
  const order = ["il", "lo", "la", "l'"].filter((a) => availableRuleIds(ctx, "art_def_sg").includes(a));
  return choiceTask(ctx, "art_def_sg", rule, `___ ${w.it}`, order, rule, "Выберите артикль", joinArticle(rule, w.it));
}

function genDefPl(ctx: Ctx, rule: string): Task | null {
  const w = choose(
    ctx,
    (x) =>
      isNoun(x) &&
      pluralOk(ctx, x) &&
      (x.plural || singleWord(x)) &&
      defArticle(nounPlural(x), pluralGender(x), true) === rule &&
      known(ctx, nounPlural(x).split(" ")[0]),
  );
  if (!w) return null;
  const pl = nounPlural(w);
  const order = ["i", "gli", "le"].filter((a) => availableRuleIds(ctx, "art_def_pl").includes(a));
  return choiceTask(ctx, "art_def_pl", rule, `___ ${pl}`, order, rule, "Выберите артикль", joinArticle(rule, pl));
}

// ------------------------------------------------------------ plural

function genPlural(ctx: Ctx, rule: string): Task | null {
  const w = choose(
    ctx,
    (x) => isNoun(x) && !x.plural && singleWord(x) && !NON_COUNT.has(x.it) && pluralize(x.it, gen(x)).rule === rule,
  );
  if (!w) return null;
  const pl = pluralize(w.it, gen(w)).form;
  const withArticles = ctx.end >= 11;
  if (withArticles) {
    const sg = withDef(w.it, gen(w));
    const plFull = withDef(pl, pluralGender(w), true);
    return inputTask(ctx, "plural", rule, `${sg} → ?`, [plFull], "Поставьте во множественное число (с артиклем)", plFull, true);
  }
  return inputTask(ctx, "plural", rule, `${w.it} → ?`, [pl], "Поставьте во множественное число", pl);
}

// ------------------------------------------------------------ adjectives

function adjPool(ctx: Ctx, list: string[], cls: "o" | "e"): string[] {
  return list.filter((a) => {
    if (INVARIABLE_ADJ.has(a)) return false;
    if (cls === "o" ? !a.endsWith("o") : !a.endsWith("e")) return false;
    const w = ctx.course.wordById.get(a) ?? ctx.course.words.find((x) => x.pos === "adjective" && adjLemma(x.it) === a);
    return !!w && w.unit <= ctx.end;
  });
}

function adjListFor(noun: WordEntry): string[] {
  if (PEOPLE.has(noun.it)) return ADJ_PEOPLE;
  if (FOOD.has(noun.it)) return [...ADJ_FOOD, "grande", "piccolo"];
  return ADJ_THINGS;
}

function genAgreement(ctx: Ctx, rule: string): Task | null {
  const cls = rule === "e_adj" ? "e" : "o";
  const plural = rule === "number" ? true : rule === "e_adj" ? ctx.end >= 11 && ctx.rnd() < 0.6 : false;
  const articles = ctx.end >= 9;
  const hint = "Согласуйте прилагательное";

  // Pronoun template (before articles are known or sometimes for variety): "Lei è ___ (allegro)".
  const usePronoun = !articles || (ctx.rnd() < 0.25 && !plural);
  if (usePronoun) {
    const pron = pick(["lui", "lei"], ctx.rnd);
    if (!known(ctx, pron)) return null;
    const adjs = adjPool(ctx, ADJ_PEOPLE, cls);
    if (!adjs.length) return null;
    const a = pick(adjs, ctx.rnd);
    const g: Gender = pron === "lei" ? "f" : "m";
    const form = adjectiveForm(a, g, false);
    const prompt = `${capitalize(pron)} è ___ (${a})`;
    return inputTask(ctx, "adj_agreement", rule, prompt, [form], hint, `${capitalize(pron)} è ${form}.`);
  }

  const preferF = rule === "gender" ? ctx.rnd() < 0.7 : ctx.rnd() < 0.5;
  for (let attempt = 0; attempt < 6; attempt++) {
    const n = choose(
      ctx,
      (x) =>
        isNoun(x) &&
        singleWord(x) &&
        !x.plural &&
        (plural ? pluralOk(ctx, x) && known(ctx, pluralize(x.it, gen(x)).form) : true) &&
        (attempt > 2 || (preferF ? x.gender === "f" : x.gender === "m")),
    );
    if (!n) return null;
    const adjs = adjPool(ctx, adjListFor(n), cls);
    if (!adjs.length) continue;
    const a = pick(adjs, ctx.rnd);
    const g = plural ? pluralGender(n) : gen(n);
    const form = adjectiveForm(a, g, plural);
    const nounText = plural ? withDef(pluralize(n.it, gen(n)).form, g, true) : withDef(n.it, g);
    const verb = plural ? "sono" : "è";
    const prompt = `${capitalize(nounText)} ${verb} ___ (${a})`;
    return inputTask(ctx, "adj_agreement", rule, prompt, [form], hint, `${capitalize(nounText)} ${verb} ${form}.`);
  }
  return null;
}

// ------------------------------------------------------------ verbs

const SUBJECTS: Record<Person, string[]> = {
  io: ["io"],
  tu: ["tu"],
  lui: ["lui", "lei"],
  noi: ["noi"],
  voi: ["voi"],
  loro: ["loro"],
};

/** Complements that make conjugation prompts natural; filtered by what is already learned. */
const COMPLEMENTS: Record<string, string[]> = {
  essere: ["di Roma", "di Milano", "qui", "a casa", "in ufficio", "in centro", "a Roma"],
  avere: ["un fratello", "una sorella", "un cane", "un gatto", "una macchina", "un'amica", "molti amici", "un problema"],
  parlare: ["italiano", "inglese", "spagnolo", "con Anna", "molto"],
  studiare: ["musica", "arte", "in biblioteca", "storia", "italiano", "matematica"],
  cantare: ["bene", "spesso", "insieme"],
  ballare: ["bene", "insieme", "in discoteca"],
  lavorare: ["oggi", "in un ufficio", "in ospedale", "in una fabbrica", "molto"],
  insegnare: ["musica", "italiano", "inglese", "storia"],
  abitare: ["a Roma", "a Milano", "qui", "in centro", "insieme"],
  giocare: ["a calcio", "a tennis", "a pallavolo", "a golf"],
  mangiare: ["una mela", "la pizza", "un panino", "la pasta", "insieme"],
  visitare: ["un museo", "Roma", "il castello", "la città"],
  amare: ["la musica", "l'arte", "il calcio"],
  viaggiare: ["spesso", "in estate", "insieme", "in treno"],
  sciare: ["in inverno", "bene", "spesso"],
  cucinare: ["la pasta", "spesso", "bene", "la cena"],
  disegnare: ["bene", "spesso", "un albero"],
  pescare: ["spesso", "in estate"],
  nuotare: ["bene", "in estate", "in piscina"],
  pattinare: ["bene", "in inverno"],
  chiamare: ["Marco", "Anna", "la mamma", "un taxi"],
  odiare: ["il calcio", "l'inverno"],
  camminare: ["molto", "ogni giorno", "insieme"],
  guardare: ["la televisione", "un film", "la partita"],
  comprare: ["un regalo", "una borsa", "il biglietto", "le mele"],
  pagare: ["il conto", "in contanti", "con la carta di credito"],
  cercare: ["le chiavi", "un hotel", "il passaporto", "lavoro"],
  regalare: ["un libro", "una collana", "un orologio"],
  inviare: ["un'email", "un documento", "la presentazione"],
  preparare: ["la cena", "una torta", "la presentazione"],
  usare: ["il computer", "il telefono", "un'applicazione"],
  arrivare: ["domani", "presto", "oggi", "stasera"],
  adorare: ["il cioccolato", "la pizza", "il gelato"],
  cenare: ["a casa", "insieme", "al ristorante"],
  pranzare: ["insieme", "a casa", "al bar"],
  noleggiare: ["una macchina", "una bicicletta"],
  imparare: ["l'italiano", "la matematica", "molto"],
  asciugare: ["i piatti", "i bicchieri"],
  lavare: ["i piatti", "la macchina", "i bicchieri"],
  indossare: ["una giacca", "i jeans", "un cappello"],
  scalare: ["una montagna"],
  gridare: ["spesso"],
  costare: [],
  prendere: ["il treno", "un caffè", "l'autobus", "un taxi"],
  vedere: ["un film", "la montagna", "il castello", "una mostra"],
  chiudere: ["la porta", "la finestra", "il negozio"],
  leggere: ["un libro", "il giornale", "molto"],
  mettere: ["lo zucchero", "il latte", "la giacca"],
  vendere: ["la macchina", "vestiti", "libri"],
  correre: ["nel parco", "ogni mattina", "molto"],
  dipingere: ["un fiore", "spesso", "bene"],
  conoscere: ["Marco", "Roma", "un ristorante", "la città"],
  dormire: ["bene", "molto", "poco"],
  sentire: ["un rumore", "una voce"],
  partire: ["domani", "oggi", "lunedì"],
  aprire: ["la finestra", "la porta", "il negozio"],
  preferire: ["il tè", "la pasta", "il mare", "il caffè"],
  pulire: ["la casa", "il bagno", "la cucina"],
  stare: ["bene", "male", "a casa"],
  volere: ["un caffè", "mangiare", "un gelato", "viaggiare"],
  dovere: ["studiare", "lavorare", "pagare il conto", "partire"],
  andare: ["a Roma", "in centro", "a casa", "al mercato"],
  potere: ["pagare in contanti", "aprire la finestra", "giocare", "venire"],
  fare: ["sport", "yoga", "shopping", "una torta"],
};

/** Person availability per verb class (unit where each person form is introduced). */
const CLASS_PERSON_UNIT: Record<string, Partial<Record<Person, number>>> = {
  are: { io: 7, tu: 7, lui: 15, noi: 16, voi: 14, loro: 17 },
  ere: { io: 32, tu: 32, lui: 32, noi: 33, voi: 33, loro: 33 },
  ire: { io: 34, tu: 34, lui: 34, noi: 35, voi: 35, loro: 35 },
  isc: { io: 19, tu: 19, lui: 34, noi: 19, voi: 20, loro: 33 },
  essere: { io: 2, tu: 3, lui: 3, noi: 16, voi: 18, loro: 11 },
  avere: { io: 4, tu: 4, lui: 4, noi: 26, voi: 26, loro: 26 },
  stare: { io: 18, tu: 18, lui: 18, noi: 18, voi: 18, loro: 18 },
  volere: { io: 21, tu: 22, lui: 22, noi: 22, voi: 22, loro: 22 },
  dovere: { io: 25, tu: 25, lui: 25, noi: 25, voi: 25, loro: 25 },
  andare: { io: 28, tu: 38, lui: 38, noi: 34, voi: 38, loro: 38 },
  potere: { io: 32, tu: 32, lui: 32, noi: 32, voi: 32, loro: 32 },
  fare: { io: 36, tu: 36, lui: 36, noi: 36, voi: 36, loro: 36 },
  vorrei: { io: 11, tu: 33, lui: 44, noi: 44, voi: 44, loro: 44 },
};

const PRONOUN_UNIT: Record<string, number> = { io: 3, tu: 3, lui: 5, lei: 5, noi: 16, voi: 14, loro: 17 };

function lemmaKnownUnit(ctx: Ctx, lemma: string): number {
  if (lemma === "essere") return 2;
  return ctx.course.lemmaUnit.get(lemma) ?? Infinity;
}

function conjTask(ctx: Ctx, conceptId: string, ruleId: string, lemma: string, person: Person, cond = false): Task | null {
  const subjects = SUBJECTS[person].filter((s) => (PRONOUN_UNIT[s] ?? 99) <= ctx.end);
  if (!subjects.length) return null;
  const subj = pick(subjects, ctx.rnd);
  const form = cond ? VORREI[person] : conjugate(lemma)[person];
  const comps = (COMPLEMENTS[lemma] ?? []).filter((c) => fits(ctx, c));
  const comp = comps.length ? pick(comps, ctx.rnd) : "";
  const label = cond ? "volere, усл." : lemma;
  const prompt = `${capitalize(subj)} ___ (${label})${comp ? " " + comp : ""}`;
  const full = `${capitalize(subj)} ${form}${comp ? " " + comp : ""}.`;
  return inputTask(ctx, conceptId, ruleId, prompt, [form], "Вставьте глагол в нужной форме", full);
}

function genRegular(ctx: Ctx, conceptId: "verbs_are" | "verbs_ere" | "verbs_ire", person: Person): Task | null {
  const classes = conceptId === "verbs_are" ? ["are"] : conceptId === "verbs_ere" ? ["ere"] : ["ire", "isc"];
  const skip = new Set(["costare", "piovere", "nevicare"]);
  const lemmas = [...ctx.course.lemmaUnit.keys()].filter((l) => {
    if (skip.has(l)) return false;
    const cls = verbClass(l);
    if (!classes.includes(cls)) return false;
    const pu = CLASS_PERSON_UNIT[cls][person] ?? 99;
    return lemmaKnownUnit(ctx, l) <= ctx.end && pu <= ctx.end;
  });
  if (!lemmas.length) return null;
  const inScope = lemmas.filter((l) => ctx.course.inScope(lemmaKnownUnit(ctx, l), ctx.scope));
  const lemma = pick(inScope.length ? inScope : lemmas, ctx.rnd);
  return conjTask(ctx, conceptId, person, lemma, person);
}

function genEssereAvere(ctx: Ctx, person: Person): Task | null {
  const verbs = ["essere", "avere"].filter((v) => (CLASS_PERSON_UNIT[v][person] ?? 99) <= ctx.end);
  if (!verbs.length) return null;
  return conjTask(ctx, "essere_avere", person, pick(verbs, ctx.rnd), person);
}

function genIrregular(ctx: Ctx, verb: string): Task | null {
  const persons = PERSONS.filter((p) => (CLASS_PERSON_UNIT[verb]?.[p] ?? 99) <= ctx.end);
  if (!persons.length) return null;
  const person = pick(persons, ctx.rnd);
  if (verb === "vorrei") return conjTask(ctx, "verbs_irregular", "vorrei", "volere", person, true);
  return conjTask(ctx, "verbs_irregular", verb, verb, person);
}

// ------------------------------------------------------------ possessives

const OWNERS: Record<string, { en: string[]; base: string }> = {
  mio: { en: ["my"], base: "mi" },
  tuo: { en: ["your"], base: "tu" },
  suo: { en: ["his", "her"], base: "su" },
  nostro: { en: ["our"], base: "nostr" },
  vostro: { en: ["your, pl."], base: "vostr" },
};

function possForm(owner: string, g: Gender, plural: boolean): string {
  if (owner === "nostro" || owner === "vostro") {
    const b = OWNERS[owner].base;
    return b + (plural ? (g === "m" ? "i" : "e") : g === "m" ? "o" : "a");
  }
  const b = OWNERS[owner].base;
  if (!plural) return g === "m" ? b + "o" : b + "a";
  return g === "m" ? (owner === "mio" ? "miei" : b + "oi") : b + "e";
}

function genPossessive(ctx: Ctx, rule: string): Task | null {
  const owners = Object.keys(OWNERS).filter((o) => availableRuleIds(ctx, "possessives").includes(o));
  if (!owners.length) return null;
  const formKnown = (f: string) => known(ctx, f);
  let owner: string;
  let noun: WordEntry | undefined;
  let plural = false;
  if (rule === "family") {
    owner = pick(owners, ctx.rnd);
    noun = choose(ctx, (x) => isNoun(x) && FAMILY.has(x.it) && !x.plural);
  } else {
    owner = rule;
    if (!owners.includes(owner)) return null;
    noun = choose(ctx, (x) => isNoun(x) && singleWord(x) && !FAMILY.has(x.it) && !x.plural && !NON_COUNT.has(x.it));
    if (noun && ctx.rnd() < 0.35) {
      const pf = possForm(owner, pluralGender(noun), true);
      if (formKnown(pf) && pluralOk(ctx, noun) && known(ctx, pluralize(noun.it, gen(noun)).form)) plural = true;
    }
  }
  if (!noun) return null;
  const g = plural ? pluralGender(noun) : gen(noun);
  const nounText = plural ? pluralize(noun.it, gen(noun)).form : noun.it;
  const p = possForm(owner, g, plural);
  if (!formKnown(p)) return null;
  const isFamily = rule === "family";
  const answer = isFamily ? p : `${defArticle(p, g, plural)} ${p}`;
  // distractors: same owner, other gender/number and with/without article
  const candidates: string[] = [];
  for (const gg of ["m", "f"] as Gender[]) {
    for (const pp of [false, true]) {
      const f = possForm(owner, gg, pp);
      if (!formKnown(f)) continue;
      candidates.push(`${defArticle(f, gg, pp)} ${f}`);
      candidates.push(f);
    }
  }
  const distract = shuffle(
    candidates.filter((c) => c !== answer),
    ctx.rnd,
  );
  // always keep the with/without article twin of the answer
  const twin = isFamily ? `${defArticle(p, g, plural)} ${p}` : p;
  const options = shuffle([answer, twin, ...distract.filter((d) => d !== twin).slice(0, 2)], ctx.rnd);
  const ownerEn = pick(OWNERS[owner].en, ctx.rnd);
  const prompt = `___ ${nounText} (${ownerEn})`;
  return choiceTask(ctx, "possessives", rule, prompt, options, answer, "Выберите притяжательное", `${answer} ${nounText}`);
}

// ------------------------------------------------------------ prepositions a / in

function genPrep(ctx: Ctx, rule: string): Task | null {
  const prepOptions = ["a", "in", "di", "con"].filter((p) => known(ctx, p));
  const options = prepOptions.includes("a") ? ["a", "in"] : prepOptions;
  type Tpl = { verb: string; target: string; answer: string };
  const verbsCity = ["Abito", "Vado", "Siamo", "Andiamo", "Arrivo", "Sono"].filter((v) => known(ctx, v));
  let t: Tpl | undefined;
  const pickPlace = (list: Record<string, number>) => {
    const ok = Object.entries(list).filter(([, u]) => u <= ctx.end).map(([n]) => n);
    return ok.length ? pick(ok, ctx.rnd) : undefined;
  };
  if (rule === "city") {
    const c = pickPlace(CITIES);
    const v = verbsCity.filter((x) => x !== "Sono");
    if (c && v.length) t = { verb: pick(v, ctx.rnd), target: c, answer: "a" };
  } else if (rule === "country") {
    const c = pickPlace(COUNTRIES);
    if (c && verbsCity.length) t = { verb: pick(verbsCity, ctx.rnd), target: c, answer: "in" };
  } else if (rule === "region") {
    const c = pickPlace(REGIONS);
    if (c && verbsCity.length) t = { verb: pick(verbsCity, ctx.rnd), target: c, answer: "in" };
  } else if (rule === "transport") {
    const tr = TRANSPORT.filter((x) => known(ctx, x));
    const v = ["Vado", "Andiamo", "Arrivo", "Viaggio", "Viaggiamo"].filter((x) => known(ctx, x));
    if (tr.length && v.length) t = { verb: pick(v, ctx.rnd), target: pick(tr, ctx.rnd), answer: "in" };
  } else if (rule === "place") {
    const pl = PLACES_IN.filter((x) => known(ctx, x));
    const v = ["Studio", "Lavoro", "Sono", "Siamo"].filter((x) => known(ctx, x));
    if (known(ctx, "casa") && ctx.end >= 15 && ctx.rnd() < 0.25 && v.length) {
      t = { verb: pick(v, ctx.rnd), target: "casa", answer: "a" };
    } else if (pl.length && v.length) {
      t = { verb: pick(v, ctx.rnd), target: pick(pl, ctx.rnd), answer: "in" };
    }
  }
  if (!t) return null;
  const prompt = `${t.verb} ___ ${t.target}`;
  return choiceTask(ctx, "prep_a_in", rule, prompt, options, t.answer, "Выберите предлог", `${t.verb} ${t.answer} ${t.target}.`);
}

// ------------------------------------------------------------ c'è / ci sono

const NUMBERS = ["due", "tre", "quattro", "cinque", "sette", "otto", "nove", "dieci", "undici", "dodici"];

function genCe(ctx: Ctx, rule: string): Task | null {
  const options = ["c'è", "ci sono"].filter((o) => known(ctx, o.split(" ")[0]));
  if (rule === "c_e") {
    const n = choose(ctx, (x) => isNoun(x) && !x.plural && !NON_COUNT.has(x.it) && !PEOPLE.has(x.it));
    if (!n) return null;
    const np = joinArticle(indefArticle(n.it, gen(n)), n.it);
    const tail = known(ctx, "qui") && ctx.rnd() < 0.5 ? " qui" : "";
    return choiceTask(ctx, "c_e", rule, `___ ${np}${tail}`, options, "c'è", "c'è или ci sono?", `C'è ${np}${tail}.`);
  }
  const nums = NUMBERS.filter((x) => known(ctx, x));
  const n = choose(ctx, (x) => isNoun(x) && singleWord(x) && !x.plural && pluralOk(ctx, x) && !PEOPLE.has(x.it));
  if (!n || !nums.length) return null;
  const pl = pluralize(n.it, gen(n)).form;
  const np = `${pick(nums, ctx.rnd)} ${pl}`;
  return choiceTask(ctx, "c_e", rule, `___ ${np}`, options, "ci sono", "c'è или ci sono?", `Ci sono ${np}.`);
}

// ------------------------------------------------------------ piacere

function genPiacere(ctx: Ctx, rule: string): Task | null {
  const who = pick(["Mi", "Ti"], ctx.rnd);
  const options = ["piace", "piacciono"];
  if (rule === "piace_inf") {
    const infs = [...ctx.course.lemmaUnit.entries()]
      .filter(([l, u]) => u <= ctx.end && verbClass(l) !== "irregular" && l.endsWith("re") && !["costare", "piovere", "nevicare"].includes(l))
      .map(([l]) => l)
      .filter((l) => known(ctx, l));
    if (!infs.length) return null;
    const v = pick(infs, ctx.rnd);
    return choiceTask(ctx, "piacere", rule, `${who} ___ ${v}`, options, "piace", "piace или piacciono?", `${who} piace ${v}.`);
  }
  const plural = rule === "piacciono";
  const n = choose(ctx, (x) => isNoun(x) && singleWord(x) && (plural ? pluralOk(ctx, x) : !x.plural));
  if (!n) return null;
  const g = plural ? pluralGender(n) : gen(n);
  const text = plural ? withDef(nounPlural(n), g, true) : withDef(n.it, g);
  const answer = plural ? "piacciono" : "piace";
  return choiceTask(ctx, "piacere", rule, `${who} ___ ${text}`, options, answer, "piace или piacciono?", `${who} ${answer} ${text}.`);
}

// ------------------------------------------------------------ demonstratives

const DEM: Record<DefArticle, string> = { il: "quel", lo: "quello", "l'": "quell'", la: "quella", i: "quei", gli: "quegli", le: "quelle" };
const DEM_RULE: Record<string, string> = {
  quel: "quel",
  quello: "quello",
  "quell'": "quell",
  quella: "quella",
  quei: "quei",
  quegli: "quegli",
  quelle: "quelle",
};

function genDemonstrative(ctx: Ctx, rule: string): Task | null {
  if (rule === "questo") {
    const n = choose(ctx, (x) => isNoun(x) && singleWord(x) && !/^[aeiouh]/i.test(x.it));
    if (!n) return null;
    const plural = ctx.rnd() < 0.4 && pluralOk(ctx, n);
    const g = plural ? pluralGender(n) : gen(n);
    const text = plural ? nounPlural(n) : n.it;
    const form = plural ? (g === "m" ? "questi" : "queste") : g === "m" ? "questo" : "questa";
    return choiceTask(ctx, "demonstratives", rule, `___ ${text} (this)`, ["questo", "questa", "questi", "queste"], form, "Выберите указательное", `${form} ${text}`);
  }
  const plural = ["quei", "quegli", "quelle"].includes(rule);
  const n = choose(ctx, (x) => {
    if (!isNoun(x) || !singleWord(x)) return false;
    if (plural && !pluralOk(ctx, x)) return false;
    if (!plural && x.plural) return false;
    const g = plural ? pluralGender(x) : gen(x);
    const text = plural ? nounPlural(x) : x.it;
    return DEM_RULE[DEM[defArticle(text, g, plural)]] === rule;
  });
  if (!n) return null;
  const g = plural ? pluralGender(n) : gen(n);
  const text = plural ? nounPlural(n) : n.it;
  const form = DEM[defArticle(text, g, plural)];
  const sg = ["quel", "quello", "quell'", "quella"];
  const pl = ["quei", "quegli", "quelle"];
  const opts = (plural ? pl : sg).filter((f) => known(ctx, f));
  const show = form.endsWith("'") ? form + text : `${form} ${text}`;
  return choiceTask(ctx, "demonstratives", rule, `___ ${text} (that)`, opts, form, "Выберите указательное", show);
}

// ------------------------------------------------------------ entry point

/** Every Italian word the task shows is already taught by the end of the scope. */
function taskFits(ctx: Ctx, t: Task): boolean {
  const texts: string[] = [t.speakIt ?? "", t.answerText];
  if (t.kind === "choice") texts.push(...t.options, t.prompt.replace(/\([^)]*\)/g, ""));
  if (t.kind === "input") texts.push(...t.accepted, t.fullText ?? "", t.prompt.replace(/\([^)]*\)/g, ""));
  return texts.every((x) => tokenNorms(x).every((tok) => /^_+$/.test(tok) || tok === "→" || tok === "?" || known(ctx, tok)));
}

export function generateGrammarTask(course: Course, scope: Scope, conceptId: string, ruleId: string, rnd: Rnd = Math.random): Task | null {
  const ctx: Ctx = { course, scope, end: course.scopeEnd(scope), rnd };
  for (let attempt = 0; attempt < 8; attempt++) {
    const t = generateOnce(ctx, conceptId, ruleId);
    if (t && taskFits(ctx, t)) return t;
  }
  return null;
}

function generateOnce(ctx: Ctx, conceptId: string, ruleId: string): Task | null {
  switch (conceptId) {
    case "art_indef":
      return genIndef(ctx, ruleId);
    case "art_def_sg":
      return genDefSg(ctx, ruleId);
    case "art_def_pl":
      return genDefPl(ctx, ruleId);
    case "plural":
      return genPlural(ctx, ruleId);
    case "adj_agreement":
      return genAgreement(ctx, ruleId);
    case "essere_avere":
      return genEssereAvere(ctx, ruleId as Person);
    case "verbs_are":
    case "verbs_ere":
    case "verbs_ire":
      return genRegular(ctx, conceptId, ruleId as Person);
    case "verbs_irregular":
      return genIrregular(ctx, ruleId);
    case "possessives":
      return genPossessive(ctx, ruleId);
    case "prep_a_in":
      return genPrep(ctx, ruleId);
    case "c_e":
      return genCe(ctx, ruleId);
    case "piacere":
      return genPiacere(ctx, ruleId);
    case "demonstratives":
      return genDemonstrative(ctx, ruleId);
    default:
      return null;
  }
}

/** Whether a rule can produce tasks in this scope (some rules lack fitting words). */
export function ruleProducible(course: Course, scope: Scope, conceptId: string, ruleId: string): boolean {
  for (let i = 0; i < 4; i++) if (generateGrammarTask(course, scope, conceptId, ruleId)) return true;
  return false;
}
