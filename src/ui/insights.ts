// Read-side helpers for screens: weak spots, due counts, progress per section.
import { CONCEPT_BY_ID, conceptsIn, parseRuleItem, ruleItemId, ruleLabel, tagTitle } from "../engine/concepts";
import type { Course, Scope } from "../engine/course";
import { grammarCandidates, sentenceCandidates, wordCandidates } from "../engine/session";
import { isDue, isLearned, isWeak, type ItemStats } from "../engine/srs";
import type { Mode } from "../engine/tasks";
import type { Focus } from "../engine/session";

export interface WeakSpot {
  id: string;
  label: string;
  kindLabel: string;
  mode: Mode;
  errors: number;
  of: number;
  lastAt: string | null;
  focus: Focus;
}

const MODE_OF_WORD: Record<string, Mode> = { vocab: "vocab", recall: "recall" };

export function describeItem(course: Course, id: string): { label: string; kindLabel: string; mode: Mode } | null {
  let m = /^word:(.+):(vocab|recall)$/.exec(id);
  if (m) {
    const w = course.wordById.get(m[1]);
    if (!w) return null;
    return { label: `${w.it} — ${w.en}`, kindLabel: m[2] === "vocab" ? "слово · словарный запас" : "слово · active recall", mode: MODE_OF_WORD[m[2]] };
  }
  if (id.startsWith("gram:")) {
    const p = parseRuleItem(id);
    if (!p || !CONCEPT_BY_ID.has(p.concept)) return null;
    return { label: ruleLabel(id), kindLabel: "грамматика", mode: "grammar" };
  }
  m = /^tag:(.+)$/.exec(id);
  if (m) return { label: `Тема «${tagTitle(m[1])}»`, kindLabel: "тема · перевод", mode: "translate" };
  m = /^sent:(.+)$/.exec(id);
  if (m) {
    const s = course.sentences.find((x) => x.id === m![1]);
    if (!s) return null;
    return { label: s.en, kindLabel: "фраза · перевод", mode: "translate" };
  }
  return null;
}

function focusFor(id: string): Focus {
  const p = parseRuleItem(id);
  if (p) return { kind: "concept", concept: p.concept, rule: p.rule };
  const t = /^tag:(.+)$/.exec(id);
  if (t) return { kind: "tag", tag: t[1] };
  return { kind: "items", itemIds: [id] };
}

export function weakSpots(course: Course, stats: Map<string, ItemStats>, filter?: (id: string) => boolean): WeakSpot[] {
  const out: WeakSpot[] = [];
  for (const s of stats.values()) {
    if (!isWeak(s)) continue;
    if (filter && !filter(s.id)) continue;
    const d = describeItem(course, s.id);
    if (!d) continue;
    const last = s.last.slice(-10);
    out.push({
      id: s.id,
      ...d,
      errors: last.filter((x) => x === "wrong").length,
      of: last.length,
      lastAt: s.lastAt,
      focus: focusFor(s.id),
    });
  }
  return out.sort((a, b) => b.errors / b.of - a.errors / a.of || (b.lastAt ?? "").localeCompare(a.lastAt ?? ""));
}

/** Candidate item ids of a scope + mode (what a session would draw from). */
export function scopeItems(course: Course, scope: Scope, mode: Mode, stats: Map<string, ItemStats>): string[] {
  if (mode === "vocab" || mode === "recall") return wordCandidates(course, scope, mode).map((c) => c.id);
  if (mode === "translate") return sentenceCandidates(course, scope, stats).map((c) => c.id);
  const out: string[] = [];
  for (const c of conceptsIn(course, scope)) for (const r of c.rules) if (r.unit <= course.scopeEnd(scope)) out.push(ruleItemId(c.id, r.id));
  return out;
}

export function dueCount(ids: string[], stats: Map<string, ItemStats>, now = new Date()): number {
  return ids.filter((id) => isDue(stats.get(id), now)).length;
}

export interface Tally {
  total: number;
  learned: number;
  inWork: number;
}

export function tally(ids: string[], stats: Map<string, ItemStats>): Tally {
  let learned = 0;
  let inWork = 0;
  for (const id of ids) {
    const s = stats.get(id);
    if (isLearned(s)) learned++;
    else if (s && s.attempts > 0) inWork++;
  }
  return { total: ids.length, learned, inWork };
}

export function grammarIds(course: Course, scope: Scope): string[] {
  return grammarCandidates(course, scope).map((c) => c.id);
}

export function relativeDay(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  const today = new Date();
  const days = Math.round((new Date(today.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86400000);
  if (days <= 0) return "сегодня";
  if (days === 1) return "вчера";
  if (days < 5) return `${days} дня назад`;
  return d.toLocaleDateString("ru-RU", { day: "numeric", month: "short" });
}

export function plural(n: number, one: string, few: string, many: string): string {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return few;
  return many;
}

export function formatDuration(ms: number): string {
  const s = Math.round(ms / 1000);
  const m = Math.floor(s / 60);
  return m ? `${m} мин ${s % 60} с` : `${s} с`;
}
