// Building a session (spec §4–5) and running its queue.
import { conceptsIn, parseRuleItem, ruleItemId } from "./concepts";
import type { Course, Scope, Sentence, WordEntry } from "./course";
import { generateGrammarTask, type Rnd, ruleProducible } from "./generators";
import { defArticle, type Gender, joinArticle } from "./morph";
import { type ItemStats, isDue, isNew, isWeak, last5Wrong, type Settings } from "./srs";
import {
  type ChoiceTask,
  type InputTask,
  type MatchTask,
  type Mode,
  newUid,
  sentenceItemId,
  tagItemId,
  type Task,
  wordItemId,
} from "./tasks";
import { pick, shuffle, tokenNorms } from "./text";

// ------------------------------------------------------------ selection

export interface Candidate {
  id: string;
  /** Course order (unit number), for «не тренировали — когда дойдёт очередь». */
  order: number;
  /** Phrase has a weak tag: may join the weak group. */
  boost?: boolean;
}

export interface Selection {
  ids: string[];
  groups: { weak: number; due: number; fresh: number; fill: number };
}

/**
 * Fill a session from four groups in order (spec §5): weak ≤50%, due ≤30%, new ≤20%, then fill.
 * Unused slots pass to the next group.
 */
export function selectItems(
  cands: Candidate[],
  size: number,
  stats: Map<string, ItemStats>,
  now: Date,
  rnd: Rnd = Math.random,
  allowRepeat = false,
): Selection {
  const st = (id: string) => stats.get(id);
  const used = new Set<string>();
  const ids: string[] = [];
  const take = (list: Candidate[], cap: number): number => {
    let n = 0;
    for (const c of list) {
      if (n >= cap || ids.length >= size) break;
      if (used.has(c.id)) continue;
      used.add(c.id);
      ids.push(c.id);
      n++;
    }
    return n;
  };
  const lastAt = (id: string) => (st(id)?.lastAt ? new Date(st(id)!.lastAt!).getTime() : 0);

  const weakTrue = cands
    .filter((c) => isWeak(st(c.id)))
    .sort((a, b) => last5Wrong(st(b.id)!) - last5Wrong(st(a.id)!) || lastAt(b.id) - lastAt(a.id));
  const boosted = shuffle(
    cands.filter((c) => c.boost && !isWeak(st(c.id))),
    rnd,
  ).sort((a, b) => (st(a.id)?.level ?? 0) - (st(b.id)?.level ?? 0));
  const due = cands
    .filter((c) => !isWeak(st(c.id)) && isDue(st(c.id), now))
    .sort((a, b) => new Date(st(a.id)!.dueAt ?? 0).getTime() - new Date(st(b.id)!.dueAt ?? 0).getTime());
  const fresh = shuffle(
    cands.filter((c) => isNew(st(c.id))),
    rnd,
  ).sort((a, b) => a.order - b.order);

  const weakCap = Math.floor(size * 0.5);
  const dueCap = Math.round(size * 0.3);
  const newCap = Math.round(size * 0.2);

  let weakTaken = take(weakTrue, weakCap);
  weakTaken += take(boosted, Math.min(weakCap - weakTaken, Math.floor(size * 0.3)));
  const dueTaken = take(due, dueCap + (weakCap - weakTaken));
  const freshTaken = take(fresh, newCap + (weakCap - weakTaken) + (dueCap - dueTaken));
  const rest = cands
    .filter((c) => !used.has(c.id))
    .sort((a, b) => (st(a.id)?.level ?? 0) - (st(b.id)?.level ?? 0) || lastAt(a.id) - lastAt(b.id));
  const fillTaken = take(rest, size - ids.length);

  if (allowRepeat && ids.length < size && ids.length > 0) {
    const base = ids.slice();
    let i = 0;
    while (ids.length < size) ids.push(base[i++ % base.length]);
  }
  return { ids, groups: { weak: weakTaken, due: dueTaken, fresh: freshTaken, fill: fillTaken } };
}

/** Shuffle so that one group (concept) appears at most twice in a row. */
export function arrange(tasks: Task[], rnd: Rnd = Math.random): Task[] {
  const pool = shuffle(tasks, rnd);
  const out: Task[] = [];
  while (pool.length) {
    const n = out.length;
    const blocked = n >= 2 && out[n - 1].group === out[n - 2].group ? out[n - 1].group : null;
    let idx = pool.findIndex((t) => t.group !== blocked);
    if (idx === -1) idx = 0;
    out.push(pool.splice(idx, 1)[0]);
  }
  return out;
}

// ------------------------------------------------------------ task builders

function firstGloss(en: string): string {
  return en.split(/[;,]/)[0].trim().toLowerCase();
}

/** Distractors: same part of speech, same theme (unit) first, never from later units (spec §3.1). */
export function distractors(course: Course, w: WordEntry, scope: Scope, n: number, rnd: Rnd): WordEntry[] {
  const end = course.scopeEnd(scope);
  const g = firstGloss(w.en);
  const pool = course.words.filter(
    (x) => x.it !== w.it && x.pos === w.pos && x.unit <= end && firstGloss(x.en) !== g && x.en !== w.en && !x.service === !w.service,
  );
  const scopeUnits = new Set(course.scopeUnits(scope));
  const ranked = shuffle(pool, rnd).sort((a, b) => {
    const da = a.unit === w.unit ? 0 : scopeUnits.has(a.unit) ? 1 + Math.abs(a.unit - w.unit) : 100 + Math.abs(a.unit - w.unit);
    const db = b.unit === w.unit ? 0 : scopeUnits.has(b.unit) ? 1 + Math.abs(b.unit - w.unit) : 100 + Math.abs(b.unit - w.unit);
    return da - db;
  });
  const out: WordEntry[] = [];
  const glosses = new Set([g]);
  for (const x of ranked) {
    const xg = firstGloss(x.en);
    if (glosses.has(xg)) continue;
    glosses.add(xg);
    out.push(x);
    if (out.length >= n) break;
  }
  if (out.length < n) {
    // fall back to any part of speech within reach
    for (const x of shuffle(course.words.filter((y) => y.unit <= end && y.it !== w.it), rnd)) {
      const xg = firstGloss(x.en);
      if (glosses.has(xg)) continue;
      glosses.add(xg);
      out.push(x);
      if (out.length >= n) break;
    }
  }
  return out;
}

function wordGroup(w: WordEntry): string {
  return `u${w.unit}`;
}

export function vocabTask(course: Course, scope: Scope, w: WordEntry, kind: "it2en" | "en2it" | "audio", rnd: Rnd): ChoiceTask {
  const ds = distractors(course, w, scope, 3, rnd);
  const all = shuffle([w, ...ds], rnd);
  const correct = all.indexOf(w);
  const toIt = kind === "en2it";
  return {
    kind: "choice",
    uid: newUid("v"),
    itemId: wordItemId(w.it, "vocab"),
    mode: "vocab",
    hint: kind === "audio" ? "Прослушайте и выберите перевод" : "Выберите перевод",
    speed: "choice",
    group: wordGroup(w),
    prompt: toIt ? w.en : w.it,
    promptIt: !toIt,
    audio: kind === "audio",
    options: all.map((x) => (toIt ? x.it : x.en)),
    optionsIt: toIt,
    correct,
    speakIt: w.it,
    answerText: toIt ? w.it : w.en,
    promptText: toIt ? w.en : w.it,
  };
}

export function matchTask(words: WordEntry[]): MatchTask {
  return {
    kind: "match",
    uid: newUid("m"),
    itemId: words.map((w) => wordItemId(w.it, "vocab")).join("|"),
    mode: "vocab",
    hint: "Соедините пары",
    speed: "choice",
    group: "match",
    pairs: words.map((w) => ({ itemId: wordItemId(w.it, "vocab"), it: w.it, en: w.en })),
    answerText: words.map((w) => `${w.it} — ${w.en}`).join("; "),
    promptText: "Соедините пары",
  };
}

function nounGenders(w: WordEntry): Gender[] {
  return w.gender === "f" ? ["f"] : w.gender === "m/f" ? ["m", "f"] : ["m"];
}

/** Accepted answers for active recall: nouns with the definite article (spec §3.2). */
export function recallAnswers(course: Course, w: WordEntry, scope: Scope): string[] {
  const end = course.scopeEnd(scope);
  const out = new Set<string>();
  const add = (x: WordEntry) => {
    if (x.pos === "noun") {
      for (const g of nounGenders(x)) out.add(joinArticle(defArticle(x.it, g, !!x.plural), x.it));
    } else out.add(x.it);
  };
  add(w);
  // other words learned so far with exactly the same English gloss
  for (const x of course.words) {
    if (x.it !== w.it && x.unit <= end && !x.service && x.en.toLowerCase() === w.en.toLowerCase() && x.pos === w.pos) add(x);
  }
  return [...out];
}

export function recallPrompt(w: WordEntry, lang: "en" | "ru"): { prompt: string; sub: string } {
  const en = w.en.replace(/; /g, " / ");
  if (lang === "ru") return { prompt: w.ru, sub: w.pos === "noun" ? `${en} · с артиклем` : en };
  if (w.pos === "noun") return { prompt: `the ${en}`, sub: w.ru };
  return { prompt: en, sub: w.ru };
}

export function recallTask(course: Course, scope: Scope, w: WordEntry, lang: "en" | "ru"): InputTask {
  const accepted = recallAnswers(course, w, scope);
  const p = recallPrompt(w, lang);
  return {
    kind: "input",
    uid: newUid("r"),
    itemId: wordItemId(w.it, "recall"),
    mode: "recall",
    hint: w.pos === "noun" ? "Напишите по-итальянски с артиклем" : "Напишите по-итальянски",
    speed: "word",
    group: wordGroup(w),
    prompt: p.prompt,
    promptIt: false,
    accepted,
    nounAnswer: w.pos === "noun",
    speakIt: accepted[0],
    answerText: accepted[0],
    promptText: p.prompt,
    why: p.sub,
  };
}

export function translateTask(s: Sentence): InputTask {
  return {
    kind: "input",
    uid: newUid("s"),
    itemId: sentenceItemId(s.id),
    mode: "translate",
    hint: "Переведите на итальянский",
    speed: "phrase",
    words: tokenNorms(s.it[0]).length,
    group: s.concepts[0] ?? `u${s.unit}`,
    prompt: s.en,
    promptIt: false,
    accepted: s.it,
    speakIt: s.it[0],
    answerText: s.it[0],
    promptText: s.en,
    tags: s.concepts,
  };
}

// ------------------------------------------------------------ building a session

export type Focus =
  | { kind: "items"; itemIds: string[] }
  | { kind: "concept"; concept: string; rule?: string }
  | { kind: "tag"; tag: string }
  | { kind: "unit"; unit: number }
  | { kind: "tasks"; tasks: Task[] };

export interface BuildInput {
  course: Course;
  scope: Scope;
  mode: Mode;
  size: number;
  stats: Map<string, ItemStats>;
  now: Date;
  settings: Settings;
  tts: boolean;
  focus?: Focus;
  rnd?: Rnd;
}

export interface BuiltSession {
  tasks: Task[];
  /** Makes an extra task when a repeat needs a gap (spec §4: не раньше чем через 3 задания). */
  filler: () => Task | null;
  groups: Selection["groups"];
}

export function wordCandidates(course: Course, scope: Scope, mode: "vocab" | "recall"): Candidate[] {
  return course
    .wordsIn(scope)
    .filter((w) => mode === "vocab" || !w.service)
    .map((w) => ({ id: wordItemId(w.it, mode), order: w.unit }));
}

export function sentenceCandidates(course: Course, scope: Scope, stats: Map<string, ItemStats>): Candidate[] {
  return course.sentencesIn(scope).map((s) => ({
    id: sentenceItemId(s.id),
    order: s.unit,
    boost: s.concepts.some((t) => isWeak(stats.get(tagItemId(t)))),
  }));
}

export function grammarCandidates(course: Course, scope: Scope): Candidate[] {
  const out: Candidate[] = [];
  for (const c of conceptsIn(course, scope)) {
    for (const r of c.rules) {
      if (r.unit > course.scopeEnd(scope)) continue;
      if (!ruleProducible(course, scope, c.id, r.id)) continue;
      out.push({ id: ruleItemId(c.id, r.id), order: r.unit });
    }
  }
  return out;
}

function wordFromItem(course: Course, id: string): WordEntry | undefined {
  const m = /^word:(.+):(vocab|recall)$/.exec(id);
  return m ? course.wordById.get(m[1]) : undefined;
}

export function buildSession(input: BuildInput): BuiltSession {
  const { course, scope, mode, size, stats, now, settings, focus } = input;
  const rnd = input.rnd ?? Math.random;

  if (focus?.kind === "tasks") {
    const tasks = focus.tasks.map((t) => ({ ...t, uid: newUid("x") }));
    return { tasks: arrange(tasks, rnd), filler: () => null, groups: { weak: tasks.length, due: 0, fresh: 0, fill: 0 } };
  }

  if (mode === "grammar") {
    let cands = grammarCandidates(course, scope);
    if (focus?.kind === "concept") {
      cands = cands.filter((c) => c.id.startsWith(`gram:${focus.concept}:`));
      if (!cands.length) cands = grammarCandidates(course, "all").filter((c) => c.id.startsWith(`gram:${focus.concept}:`));
    }
    if (focus?.kind === "items") cands = cands.filter((c) => focus.itemIds.includes(c.id));
    const sel = selectItems(cands, size, stats, now, rnd, true);
    let ids = sel.ids;
    if (focus?.kind === "concept" && focus.rule) {
      // most of the session on the weak rule, the rest on the concept
      const main = ruleItemId(focus.concept, focus.rule);
      ids = ids.map((id, i) => (i % 3 === 2 ? id : main));
    }
    const effScope = focus?.kind === "concept" && !grammarCandidates(course, scope).some((c) => c.id.startsWith(`gram:${focus.concept}:`)) ? "all" : scope;
    const make = (id: string): Task | null => {
      const p = parseRuleItem(id);
      if (!p) return null;
      for (let i = 0; i < 5; i++) {
        const t = generateGrammarTask(course, effScope, p.concept, p.rule, rnd);
        if (t) return t;
      }
      return null;
    };
    const tasks = ids.map(make).filter((t): t is Task => !!t);
    const pool = cands.map((c) => c.id);
    return {
      tasks: arrange(tasks, rnd),
      filler: () => (pool.length ? make(pick(pool, rnd)) : null),
      groups: sel.groups,
    };
  }

  if (mode === "translate") {
    let cands = sentenceCandidates(course, scope, stats);
    if (focus?.kind === "tag") {
      cands = sentenceCandidates(course, "all", stats).filter((c) => {
        const s = course.sentences.find((x) => sentenceItemId(x.id) === c.id);
        return !!s && s.concepts.includes(focus.tag);
      });
    }
    if (focus?.kind === "unit") {
      cands = sentenceCandidates(course, "all", stats).filter((c) => c.order === focus.unit);
    }
    if (focus?.kind === "items") cands = sentenceCandidates(course, "all", stats).filter((c) => focus.itemIds.includes(c.id));
    const byId = new Map(course.sentences.map((s) => [sentenceItemId(s.id), s]));
    const sel = selectItems(cands, size, stats, now, rnd);
    const tasks = sel.ids.map((id) => translateTask(byId.get(id)!));
    const remaining = cands.filter((c) => !sel.ids.includes(c.id)).map((c) => c.id);
    return {
      tasks: arrange(tasks, rnd),
      filler: () => {
        const id = remaining.length ? remaining.shift()! : cands.length ? pick(cands, rnd).id : null;
        return id ? translateTask(byId.get(id)!) : null;
      },
      groups: sel.groups,
    };
  }

  // vocab / recall
  let cands = wordCandidates(course, scope, mode);
  if (focus?.kind === "items") {
    cands = wordCandidates(course, "all", mode).filter((c) => focus.itemIds.includes(c.id));
  }
  const useMatch = mode === "vocab" && size >= 8 && cands.length >= size + 4;
  const sel = selectItems(cands, useMatch ? size + 4 : size, stats, now, rnd);
  const words = sel.ids.map((id) => wordFromItem(course, id)!).filter(Boolean);
  const types: ("it2en" | "en2it" | "audio")[] = input.tts ? ["it2en", "it2en", "en2it", "en2it", "audio"] : ["it2en", "it2en", "en2it"];
  const makeWord = (w: WordEntry): Task =>
    mode === "vocab" ? vocabTask(course, scope, w, pick(types, rnd), rnd) : recallTask(course, scope, w, settings.hintLang);
  let tasks: Task[];
  if (useMatch) {
    const matchWords = words.slice(-5);
    tasks = [...words.slice(0, -5).map(makeWord), matchTask(matchWords)];
  } else {
    tasks = words.map(makeWord);
  }
  const remaining = cands.filter((c) => !sel.ids.includes(c.id)).map((c) => c.id);
  return {
    tasks: arrange(tasks, rnd),
    filler: () => {
      const id = remaining.length ? remaining.shift()! : cands.length ? pick(cands, rnd).id : null;
      const w = id ? wordFromItem(course, id) : undefined;
      return w ? makeWord(w) : null;
    },
    groups: sel.groups,
  };
}

// ------------------------------------------------------------ running

/** Clone of a task for a repeat inside the session. */
function repeatOf(t: Task): Task {
  return { ...t, uid: newUid("p") };
}

export interface QueueEntry {
  task: Task;
  /** uid of the first instance of this task. */
  origin: string;
  repeat: boolean;
}

/**
 * Session queue: a task answered wrong (or «почти») comes back after 3–5 tasks; a second miss comes
 * back at the end; after the third the answer is shown and the task leaves the session (spec §4).
 */
export class SessionQueue {
  entries: QueueEntry[];
  index = 0;
  misses = new Map<string, number>();
  private filler: () => Task | null;
  private rnd: Rnd;

  constructor(tasks: Task[], filler: () => Task | null, rnd: Rnd = Math.random) {
    this.entries = tasks.map((t) => ({ task: t, origin: t.uid, repeat: false }));
    this.filler = filler;
    this.rnd = rnd;
  }

  get current(): QueueEntry | undefined {
    return this.entries[this.index];
  }

  get done(): boolean {
    return this.index >= this.entries.length;
  }

  get total(): number {
    return this.entries.length;
  }

  /** Ensure there are at least `gap` entries after the current one, padding with fillers. */
  private pad(gap: number) {
    while (this.entries.length - this.index - 1 < gap) {
      const t = this.filler();
      if (!t) break;
      this.entries.push({ task: t, origin: t.uid, repeat: false });
    }
  }

  /** Register a miss for the current task (or a pair inside a match task). Returns true if it will come back. */
  miss(task: Task = this.current!.task, origin = this.current!.origin): boolean {
    const n = (this.misses.get(origin) ?? 0) + 1;
    this.misses.set(origin, n);
    if (n >= 3) return false;
    const entry: QueueEntry = { task: repeatOf(task), origin, repeat: true };
    if (n === 1) {
      const gap = 3 + Math.floor(this.rnd() * 3); // 3–5 tasks in between
      this.pad(3);
      const pos = Math.min(this.index + 1 + gap, this.entries.length);
      this.entries.splice(pos, 0, entry);
    } else {
      this.pad(3);
      this.entries.push(entry);
    }
    return true;
  }

  next() {
    this.index++;
  }
}
