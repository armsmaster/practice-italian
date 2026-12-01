// Turning one answer into progress updates (spec §5: «Что записывается»).
import type { CheckResult } from "./checker";
import { CONCEPT_BY_ID } from "./concepts";
import { CITIES, COUNTRIES, FAMILY, REGIONS, TRANSPORT } from "./refdata";
import type { Course } from "./course";
import { applyAnswer, fastLimitMs, type ItemStats, type Outcome, type Settings } from "./srs";
import { tokenTags } from "./tagger";
import { tagItemId, type Task, wordItemId } from "./tasks";

const POSSESSIVE = /^(mi[oae]|miei|tu[oae]|tuoi|su[oae]|suoi|nostr[oaie]|vostr[oaie])$/;

export interface AnswerUpdate {
  itemId: string;
  stats: ItemStats;
}

export interface AnswerContext {
  course: Course;
  task: Task;
  /** For match tasks: the pair this outcome belongs to. */
  itemId?: string;
  outcome: Outcome;
  ms: number;
  now: Date;
  settings: Settings;
  failedInSession: boolean;
  check?: CheckResult;
  stats: Map<string, ItemStats>;
}

export function isFast(task: Task, ms: number, settings: Settings): boolean {
  return ms <= fastLimitMs(task.speed, settings, task.words ?? 1);
}

/** Tags and words a translation mistake points to; falls back to all tags of the phrase. */
export function attributeMistake(course: Course, tags: string[], check: CheckResult): { tags: string[]; words: string[] } {
  const found = new Set<string>();
  const words = new Set<string>();
  const exp = check.expected.map((t) => t.text);
  const usr = check.user.map((t) => t.text.toLowerCase());
  for (const err of check.errors) {
    if (err.type === "extra" && err.user) {
      const i = usr.indexOf(err.user);
      const next = usr[i + 1];
      const cand = tokenTags(course, err.user, next, usr[i - 1]);
      if (["il", "lo", "la", "l'", "i", "gli", "le"].includes(err.user) && next && POSSESSIVE.test(next)) cand.push("possessives");
      cand.filter((t) => tags.includes(t)).forEach((t) => found.add(t));
      continue;
    }
    if (!err.expected) continue;
    const i = exp.indexOf(err.expected);
    const cand = tokenTags(course, err.expected, exp[i + 1], exp[i - 1]);
    if (err.user) cand.push(...tokenTags(course, err.user, exp[i + 1], exp[i - 1]));
    cand.filter((t) => tags.includes(t)).forEach((t) => found.add(t));
    // vocabulary: the expected word was replaced by something unrelated or left out
    const w = course.wordOfToken(err.expected);
    if (w) {
      const sameWord = err.user ? course.wordOfToken(err.user)?.it === w.it : false;
      if (!sameWord) words.add(w.it);
    }
  }
  return { tags: found.size ? [...found] : tags, words: [...words] };
}

export function answerUpdates(ctx: AnswerContext): AnswerUpdate[] {
  const { task, outcome, ms, now, settings, stats } = ctx;
  const fast = isFast(task, ms, settings);
  const out: AnswerUpdate[] = [];
  const put = (itemId: string, o: Outcome, failed: boolean) => {
    const prev = out.find((u) => u.itemId === itemId)?.stats ?? stats.get(itemId);
    const s = applyAnswer(prev, itemId, { outcome: o, ms, fast, now, failedInSession: failed });
    const idx = out.findIndex((u) => u.itemId === itemId);
    if (idx >= 0) out[idx] = { itemId, stats: s };
    else out.push({ itemId, stats: s });
  };
  const mainId = ctx.itemId ?? task.itemId;
  put(mainId, outcome, ctx.failedInSession);

  if (task.mode === "translate" && task.tags?.length) {
    if (outcome === "ok" && !ctx.failedInSession) {
      for (const t of task.tags) put(tagItemId(t), "ok", false);
    } else if (outcome === "wrong") {
      const a = ctx.check?.user.length ? attributeMistake(ctx.course, task.tags, ctx.check) : { tags: task.tags, words: [] };
      for (const t of a.tags) put(tagItemId(t), "wrong", false);
      for (const w of a.words) {
        const entry = ctx.course.wordById.get(w);
        if (entry && !entry.service) put(wordItemId(w, "recall"), "wrong", false);
      }
    }
  }
  return out;
}

const ARTICLE_RULE: Record<string, [string, string]> = {
  il: ["art_def_sg", "il"],
  lo: ["art_def_sg", "lo"],
  la: ["art_def_sg", "la"],
  "l'": ["art_def_sg", "l'"],
  i: ["art_def_pl", "i"],
  gli: ["art_def_pl", "gli"],
  le: ["art_def_pl", "le"],
  un: ["art_indef", "un"],
  uno: ["art_indef", "uno"],
  una: ["art_indef", "una"],
  "un'": ["art_indef", "un'"],
};

/** One-line rule for a translation mistake (spec §3.3 mock: «С одним родственником артикль…»). */
export function mistakeRule(course: Course, tags: string[], check: CheckResult): string | undefined {
  const a = attributeMistake(course, tags, check);
  if (a.tags === tags && check.errors.length === 0) return undefined;
  const exp = check.expected.map((t) => t.text);
  const why = (conceptId: string, ruleId?: string) => {
    const c = CONCEPT_BY_ID.get(conceptId);
    if (!c) return undefined;
    return (c.rules.find((r) => r.id === ruleId) ?? c.rules[0]).why;
  };
  for (const tag of a.tags) {
    if (tag === "possessives") {
      if (exp.some((t) => FAMILY.has(t))) return why("possessives", "family");
      const owner = exp.find((t) => POSSESSIVE.test(t)) ?? "";
      const id = /^(mi|tu|su)/.test(owner) ? { mi: "mio", tu: "tuo", su: "suo" }[owner.slice(0, 2)] : owner.startsWith("nostr") ? "nostro" : "vostro";
      return why("possessives", id);
    }
    if (tag.startsWith("art_")) {
      const err = check.errors.find((e) => (e.expected && ARTICLE_RULE[e.expected]) || (e.user && ARTICLE_RULE[e.user]));
      const key = err?.expected && ARTICLE_RULE[err.expected] ? err.expected : err?.user;
      if (key && ARTICLE_RULE[key]) return why(ARTICLE_RULE[key][0], ARTICLE_RULE[key][1]);
      return why(tag);
    }
    if (tag === "piacere") return why("piacere", exp.includes("piacciono") ? "piacciono" : "piace");
    if (tag === "c_e") return why("c_e", exp.includes("sono") ? "ci_sono" : "c_e");
    if (tag === "prep_a_in") {
      const i = exp.findIndex((t) => t === "a" || t === "in");
      const next = exp[i + 1] ?? "";
      const cap = (x: string) => x.toLowerCase();
      if (Object.keys(CITIES).map(cap).includes(next)) return why("prep_a_in", "city");
      if (Object.keys(COUNTRIES).map(cap).includes(next)) return why("prep_a_in", "country");
      if (Object.keys(REGIONS).map(cap).includes(next)) return why("prep_a_in", "region");
      if (TRANSPORT.includes(next)) return why("prep_a_in", "transport");
      return why("prep_a_in", "place");
    }
    if (CONCEPT_BY_ID.has(tag)) return why(tag);
    if (tag === "negation") return "non ставится прямо перед глаголом: Non parlo inglese.";
  }
  return undefined;
}
