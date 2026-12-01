// Grammar concepts trained in the «Грамматика» mode (spec §3.4) and tags used in translation.
import type { Course, GrammarTopic, Scope } from "./course";

export interface RuleDef {
  id: string;
  label: string;
  /** Unit where the rule is introduced. */
  unit: number;
  /** One-line explanation shown after an answer. */
  why: string;
}

export interface ConceptDef {
  id: string;
  title: string;
  /** What the task checks (for the reference table). */
  checks: string;
  /** Units of the course where the concept is taught (spec table). */
  units: number[];
  rules: RuleDef[];
}

export const CONCEPTS: ConceptDef[] = [
  {
    id: "art_indef",
    title: "Неопределённые артикли",
    checks: "un, uno, una, un'",
    units: [1, 4, 8, 12, 20],
    rules: [
      { id: "un", label: "un", unit: 1, why: "un — с мужским родом: un caffè, un ombrello (без апострофа)." },
      { id: "una", label: "una", unit: 4, why: "una — с женским родом перед согласной: una mela." },
      { id: "uno", label: "uno", unit: 20, why: "uno — м.р. перед z или s + согласная: uno zaino, uno stadio." },
      { id: "un'", label: "un'", unit: 20, why: "un' — ж.р. перед гласной: un'isola, un'amica." },
    ],
  },
  {
    id: "art_def_sg",
    title: "Определённые артикли, ед. ч.",
    checks: "il, lo, la, l'",
    units: [9, 12, 29],
    rules: [
      { id: "il", label: "il", unit: 9, why: "il — м.р. перед согласной: il vestito." },
      { id: "la", label: "la", unit: 9, why: "la — ж.р. перед согласной: la giacca." },
      { id: "lo", label: "lo", unit: 12, why: "lo — м.р. перед z или s + согласная: lo zaino, lo specchio." },
      { id: "l'", label: "l'", unit: 12, why: "l' — перед гласной в обоих родах: l'ombrello, l'uscita." },
    ],
  },
  {
    id: "art_def_pl",
    title: "Определённые артикли, мн. ч.",
    checks: "i, gli, le",
    units: [11, 21, 22],
    rules: [
      { id: "i", label: "i", unit: 11, why: "i — мн. ч. от il: il panino → i panini." },
      { id: "le", label: "le", unit: 11, why: "le — мн. ч. ж.р. (и от la, и от l'): le entrate." },
      { id: "gli", label: "gli", unit: 21, why: "gli — мн. ч. от lo и от l' м.р.: gli zaini, gli orologi." },
    ],
  },
  {
    id: "plural",
    title: "Множественное число",
    checks: "-o → -i, -a → -e, -e → -i, -co/-go → -chi/-ghi, неизменяемые, исключения",
    units: [8, 11, 35, 42],
    rules: [
      { id: "o_i", label: "-o → -i", unit: 8, why: "М.р. на -o: -o → -i (pomodoro → pomodori)." },
      { id: "a_e", label: "-a → -e", unit: 8, why: "Ж.р. на -a: -a → -e (mela → mele)." },
      { id: "e_i", label: "-e → -i", unit: 8, why: "Слова на -e в обоих родах: -e → -i (stazione → stazioni)." },
      {
        id: "invariable",
        label: "неизменяемые",
        unit: 35,
        why: "На согласную или ударную гласную — не меняются: il bar → i bar, la città → le città.",
      },
      { id: "h", label: "-chi/-ghi, -che/-ghe", unit: 42, why: "Чтобы сохранить звук [к]/[г], пишем h: fungo → funghi, banca → banche." },
      {
        id: "exceptions",
        label: "исключения",
        unit: 42,
        why: "Исключения: l'uovo → le uova, l'uomo → gli uomini, il problema → i problemi, l'amico → gli amici.",
      },
    ],
  },
  {
    id: "adj_agreement",
    title: "Согласование прилагательных",
    checks: "Род и число",
    units: [5, 9, 11, 18],
    rules: [
      { id: "gender", label: "род", unit: 5, why: "Прилагательное на -o берёт -a с женским родом: la gonna bianca." },
      { id: "number", label: "число", unit: 11, why: "Во мн. ч.: -o → -i, -a → -e (i panini freddi, le bibite fredde)." },
      { id: "e_adj", label: "прилагательные на -e", unit: 18, why: "На -e — одна форма для обоих родов, во мн. ч. -i: felice → felici." },
    ],
  },
  {
    id: "essere_avere",
    title: "essere и avere",
    checks: "Формы по лицам",
    units: [2, 3, 4, 5, 16, 18, 26],
    rules: personRules({ io: 2, tu: 3, lui: 3, noi: 16, voi: 18, loro: 11 }, "essere: sono, sei, è, siamo, siete, sono · avere: ho, hai, ha, abbiamo, avete, hanno."),
  },
  {
    id: "verbs_are",
    title: "Глаголы на -are",
    checks: "Формы по лицам",
    units: [7, 14, 15, 16, 17],
    rules: personRules({ io: 7, tu: 7, lui: 15, noi: 16, voi: 14, loro: 17 }, "-are: -o, -i, -a, -iamo, -ate, -ano (parlo, parli, parla, parliamo, parlate, parlano)."),
  },
  {
    id: "verbs_ere",
    title: "Глаголы на -ere",
    checks: "Формы по лицам",
    units: [32, 33],
    rules: personRules({ io: 32, tu: 32, lui: 32, noi: 33, voi: 33, loro: 33 }, "-ere: -o, -i, -e, -iamo, -ete, -ono (prendo, prendi, prende, prendiamo, prendete, prendono)."),
  },
  {
    id: "verbs_ire",
    title: "Глаголы на -ire и -isc-",
    checks: "Формы по лицам",
    units: [19, 34, 35],
    rules: personRules({ io: 19, tu: 19, lui: 34, noi: 19, voi: 20, loro: 33 }, "-ire: -o, -i, -e, -iamo, -ite, -ono (dormo…); с -isc-: preferisco, preferisci, preferisce, preferiamo, preferite, preferiscono."),
  },
  {
    id: "verbs_irregular",
    title: "Неправильные глаголы",
    checks: "volere, dovere, potere, fare, andare, stare, vorrei",
    units: [11, 18, 22, 25, 29, 32, 36, 38, 44],
    rules: [
      { id: "vorrei", label: "vorrei…", unit: 11, why: "Вежливое «хотел бы»: vorrei, vorresti, vorrebbe, vorremmo, vorreste, vorrebbero." },
      { id: "stare", label: "stare", unit: 18, why: "stare: sto, stai, sta, stiamo, state, stanno." },
      { id: "volere", label: "volere", unit: 22, why: "volere: voglio, vuoi, vuole, vogliamo, volete, vogliono." },
      { id: "dovere", label: "dovere", unit: 25, why: "dovere: devo, devi, deve, dobbiamo, dovete, devono." },
      { id: "andare", label: "andare", unit: 28, why: "andare: vado, vai, va, andiamo, andate, vanno." },
      { id: "potere", label: "potere", unit: 32, why: "potere: posso, puoi, può, possiamo, potete, possono." },
      { id: "fare", label: "fare", unit: 36, why: "fare: faccio, fai, fa, facciamo, fate, fanno." },
    ],
  },
  {
    id: "possessives",
    title: "Притяжательные",
    checks: "mio, tuo, suo, nostro, vostro; с родственником — без артикля",
    units: [13, 23, 24, 25, 26, 29, 30, 31],
    rules: [
      { id: "mio", label: "mio", unit: 13, why: "«Мой» согласуется с предметом и идёт с артиклем: il mio cane, la mia amica, i miei libri." },
      { id: "tuo", label: "tuo", unit: 23, why: "«Твой» — как mio: il tuo, la tua, i tuoi, le tue." },
      { id: "suo", label: "suo", unit: 24, why: "suo — и «его», и «её»; род берётся от предмета: il suo libro, la sua sciarpa." },
      { id: "nostro", label: "nostro", unit: 25, why: "«Наш»: il nostro, la nostra, i nostri, le nostre." },
      { id: "vostro", label: "vostro", unit: 25, why: "«Ваш» (владельцев несколько): il vostro, la vostra, i vostri, le vostre." },
      { id: "family", label: "родственники", unit: 26, why: "С одним родственником в ед. ч. артикль не ставится: mio padre, tua zia." },
    ],
  },
  {
    id: "prep_a_in",
    title: "Предлоги a и in",
    checks: "Города, страны, регионы, транспорт",
    units: [7, 15, 16, 27, 28, 35, 37, 38],
    rules: [
      { id: "place", label: "места", unit: 7, why: "in без артикля с типами мест: in biblioteca, in centro; но a casa." },
      { id: "city", label: "города", unit: 16, why: "С городами — a: a Roma, vado a Milano." },
      { id: "country", label: "страны", unit: 27, why: "Со странами — in: in Italia, vado in Germania." },
      { id: "transport", label: "транспорт", unit: 28, why: "Транспорт — in без артикля: in treno, in macchina, in aereo." },
      { id: "region", label: "регионы", unit: 37, why: "С регионами — in: in Sicilia, in Toscana." },
    ],
  },
  {
    id: "c_e",
    title: "c'è и ci sono",
    checks: "Один предмет или несколько",
    units: [6, 8],
    rules: [
      { id: "c_e", label: "c'è", unit: 6, why: "c'è — для одного предмета: c'è una banca." },
      { id: "ci_sono", label: "ci sono", unit: 8, why: "ci sono — для нескольких: ci sono due banane." },
    ],
  },
  {
    id: "piacere",
    title: "piacere",
    checks: "piace, piacciono, piace + инфинитив",
    units: [39, 40],
    rules: [
      { id: "piace", label: "piace", unit: 39, why: "Нравится один предмет — piace: mi piace la pizza." },
      { id: "piacciono", label: "piacciono", unit: 39, why: "Нравятся несколько — piacciono: mi piacciono i libri." },
      { id: "piace_inf", label: "piace + инфинитив", unit: 40, why: "Нравится действие — всегда piace: mi piace cucinare." },
    ],
  },
  {
    id: "demonstratives",
    title: "Указательные",
    checks: "questo, quel, quello, quell', quei, quegli",
    units: [41, 42, 43],
    rules: [
      { id: "questo", label: "questo", unit: 41, why: "«Этот» согласуется: questo, questa, questi, queste." },
      { id: "quel", label: "quel", unit: 42, why: "quel ~ il: quel vino, quel cappello." },
      { id: "quello", label: "quello", unit: 42, why: "quello ~ lo: quello zaino, quello zucchero." },
      { id: "quell", label: "quell'", unit: 42, why: "quell' ~ l': quell'olio, quell'insalata." },
      { id: "quella", label: "quella", unit: 42, why: "quella ~ la: quella cipolla." },
      { id: "quei", label: "quei", unit: 43, why: "quei ~ i: quei jeans, quei libri." },
      { id: "quegli", label: "quegli", unit: 43, why: "quegli ~ gli: quegli occhiali, quegli zaini." },
      { id: "quelle", label: "quelle", unit: 43, why: "quelle ~ le: quelle buste." },
    ],
  },
];

function personRules(units: Record<string, number>, why: string): RuleDef[] {
  const labels: Record<string, string> = { io: "io", tu: "tu", lui: "lui/lei", noi: "noi", voi: "voi", loro: "loro" };
  return Object.entries(units).map(([id, unit]) => ({ id, label: labels[id], unit, why }));
}

export const CONCEPT_BY_ID = new Map(CONCEPTS.map((c) => [c.id, c]));

export function conceptAvailable(c: ConceptDef, course: Course, scope: Scope): boolean {
  const units = course.scopeUnits(scope);
  return c.units.some((u) => units.includes(u));
}

export function rulesAvailable(c: ConceptDef, course: Course, scope: Scope): RuleDef[] {
  const end = course.scopeEnd(scope);
  return c.rules.filter((r) => r.unit <= end);
}

export function conceptsIn(course: Course, scope: Scope): ConceptDef[] {
  return CONCEPTS.filter((c) => conceptAvailable(c, course, scope) && rulesAvailable(c, course, scope).length > 0);
}

export function ruleItemId(conceptId: string, ruleId: string): string {
  return `gram:${conceptId}:${ruleId}`;
}

export function parseRuleItem(id: string): { concept: string; rule: string } | null {
  const m = /^gram:([^:]+):(.+)$/.exec(id);
  return m ? { concept: m[1], rule: m[2] } : null;
}

export function ruleLabel(id: string): string {
  const p = parseRuleItem(id);
  if (!p) return id;
  const c = CONCEPT_BY_ID.get(p.concept);
  const r = c?.rules.find((x) => x.id === p.rule);
  if (!c || !r) return id;
  if (c.id.startsWith("art_")) return `Артикль ${r.label}`;
  if (c.id.startsWith("verbs_") || c.id === "essere_avere") return `${c.title}: ${r.label}`;
  return `${c.title}: ${r.label}`;
}

// ------------------------------------------------------------ translation tags

/** Tags of phrases in the translation bank: grammar concepts plus topics trained only in translation. */
export const TAG_TITLES: Record<string, string> = {
  ...Object.fromEntries(CONCEPTS.map((c) => [c.id, c.title])),
  negation: "Отрицание non",
  questions: "Вопросы",
  con: "Предлог con",
  perche: "perché",
};

export function tagTitle(tag: string): string {
  return TAG_TITLES[tag] ?? tag;
}

// ------------------------------------------------------------ curriculum topics → concepts

/** Grammar topics of the curriculum mapped to concepts: "unit:index" (spec §7.5: тема — по номеру юнита и порядку). */
const TOPIC_CONCEPT: Record<string, string> = {
  "1:0": "art_indef",
  "2:0": "essere_avere",
  "3:0": "essere_avere",
  "4:0": "essere_avere",
  "4:1": "art_indef",
  "5:0": "adj_agreement",
  "5:1": "adj_agreement",
  "6:0": "art_indef",
  "6:1": "c_e",
  "7:0": "verbs_are",
  "7:1": "prep_a_in",
  "8:0": "art_indef",
  "8:1": "plural",
  "8:2": "c_e",
  "9:0": "art_def_sg",
  "9:1": "adj_agreement",
  "11:0": "art_def_pl",
  "11:2": "adj_agreement",
  "12:0": "art_def_sg",
  "12:1": "art_indef",
  "13:0": "possessives",
  "14:0": "verbs_are",
  "15:0": "verbs_are",
  "16:0": "verbs_are",
  "16:1": "prep_a_in",
  "17:0": "verbs_are",
  "18:1": "adj_agreement",
  "18:2": "verbs_irregular",
  "19:0": "verbs_are",
  "19:2": "verbs_ire",
  "20:0": "art_indef",
  "21:0": "art_def_pl",
  "22:0": "art_def_pl",
  "22:2": "verbs_irregular",
  "23:0": "possessives",
  "24:1": "possessives",
  "25:0": "verbs_irregular",
  "25:1": "possessives",
  "26:0": "possessives",
  "27:0": "prep_a_in",
  "28:0": "prep_a_in",
  "28:1": "verbs_ere",
  "29:0": "possessives",
  "29:1": "verbs_irregular",
  "29:2": "art_def_sg",
  "30:0": "possessives",
  "30:1": "verbs_ere",
  "31:0": "possessives",
  "32:0": "verbs_ere",
  "32:1": "verbs_irregular",
  "33:0": "verbs_ere",
  "33:1": "prep_a_in",
  "34:0": "verbs_ire",
  "34:1": "essere_avere",
  "35:0": "verbs_ire",
  "35:1": "prep_a_in",
  "35:3": "plural",
  "36:0": "verbs_irregular",
  "37:0": "prep_a_in",
  "38:0": "prep_a_in",
  "38:1": "prep_a_in",
  "38:2": "verbs_irregular",
  "39:0": "piacere",
  "39:1": "piacere",
  "40:0": "piacere",
  "41:0": "demonstratives",
  "42:0": "demonstratives",
  "42:1": "plural",
  "42:2": "plural",
  "43:0": "demonstratives",
  "44:1": "verbs_irregular",
  "44:2": "verbs_irregular",
};

/** Fallback for units added later: guess the concept from the topic title. */
const TOPIC_PATTERNS: [RegExp, string][] = [
  [/questo|quel|указательн/i, "demonstratives"],
  [/piace/i, "piacere"],
  [/c'è|ci sono/i, "c_e"],
  [/притяжательн|mio|tuo|suo|nostro|vostro/i, "possessives"],
  [/неопредел.*артикл|\bun\b|\buno\b|una\b/i, "art_indef"],
  [/артикл.*(мн|gli|\bi\b|\ble\b)/i, "art_def_pl"],
  [/артикл/i, "art_def_sg"],
  [/мн\.? ?ч|множественн/i, "plural"],
  [/прилагательн/i, "adj_agreement"],
  [/-are\b/i, "verbs_are"],
  [/-ere\b/i, "verbs_ere"],
  [/-ire\b|-isc/i, "verbs_ire"],
  [/volere|dovere|potere|fare|andare|stare|vorrei|модальн/i, "verbs_irregular"],
  [/essere|avere/i, "essere_avere"],
  [/предлог.*(a|in)\b|страны|город/i, "prep_a_in"],
];

export function conceptOfTopic(unit: number, index: number, topic: GrammarTopic): string | undefined {
  const key = `${unit}:${index}`;
  if (unit <= 44) return TOPIC_CONCEPT[key];
  for (const [re, id] of TOPIC_PATTERNS) if (re.test(topic.topic_ru)) return id;
  return undefined;
}

/** Best curriculum topic to show as a reference table for a concept/rule. */
export function referenceTopic(course: Course, conceptId: string, ruleUnit: number, scopeEnd: number): GrammarTopic | undefined {
  let best: { topic: GrammarTopic; unit: number } | undefined;
  for (const u of course.passedUnits) {
    if (u.number > scopeEnd) continue;
    (u.grammar ?? []).forEach((t, i) => {
      if (conceptOfTopic(u.number, i, t) !== conceptId) return;
      if (!t.table) return;
      const score = u.number === ruleUnit ? 1000 : u.number <= ruleUnit ? u.number : -u.number;
      const bestScore = best ? (best.unit === ruleUnit ? 1000 : best.unit <= ruleUnit ? best.unit : -best.unit) : -Infinity;
      if (score > bestScore) best = { topic: t, unit: u.number };
    });
  }
  return best?.topic;
}
