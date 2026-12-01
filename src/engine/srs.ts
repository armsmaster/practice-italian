// Knowledge levels 0–5 and review scheduling (spec §5).
import type { Mode, SpeedClass } from "./tasks";

export type Outcome = "ok" | "almost" | "wrong";

export interface ItemStats {
  id: string;
  level: number;
  attempts: number;
  correct: number;
  almost: number;
  wrong: number;
  /** Latest results, newest last (up to 10; the spec's last5 is the tail). */
  last: Outcome[];
  avgMs: number;
  lastAt: string | null;
  dueAt: string | null;
}

export interface Settings {
  sessionMinutes: number;
  hintLang: "en" | "ru";
  tts: boolean;
  strictAccents: boolean;
  fastChoiceSec: number;
  fastWordSec: number;
  fastPhraseBaseSec: number;
  fastPhrasePerWordSec: number;
}

export const DEFAULT_SETTINGS: Settings = {
  sessionMinutes: 5,
  hintLang: "en",
  tts: true,
  strictAccents: false,
  fastChoiceSec: 4,
  fastWordSec: 6,
  fastPhraseBaseSec: 3,
  fastPhrasePerWordSec: 2,
};

/** Days until the next review per level. */
export const INTERVAL_DAYS: Record<number, number> = { 1: 0, 2: 1, 3: 3, 4: 7, 5: 21 };

export const LEVEL_LABELS: Record<number, string> = {
  0: "не тренировали",
  1: "хромает",
  2: "1 верный",
  3: "2 верных",
  4: "3 верных",
  5: "выучено",
};

export function emptyStats(id: string): ItemStats {
  return { id, level: 0, attempts: 0, correct: 0, almost: 0, wrong: 0, last: [], avgMs: 0, lastAt: null, dueAt: null };
}

export function fastLimitMs(speed: SpeedClass, settings: Settings, words = 1): number {
  if (speed === "choice") return settings.fastChoiceSec * 1000;
  if (speed === "word") return settings.fastWordSec * 1000;
  return (settings.fastPhraseBaseSec + settings.fastPhrasePerWordSec * words) * 1000;
}

export function startOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

export function addDays(d: Date, days: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + days);
  return x;
}

export interface AnswerInput {
  outcome: Outcome;
  ms: number;
  fast: boolean;
  now: Date;
  /** The item already had an error / «почти» in this session: a correct answer only closes it for today. */
  failedInSession: boolean;
}

export function applyAnswer(prev: ItemStats | undefined, id: string, a: AnswerInput): ItemStats {
  const s: ItemStats = prev ? { ...prev, last: [...prev.last] } : emptyStats(id);
  s.attempts += 1;
  if (a.outcome === "ok") s.correct += 1;
  else if (a.outcome === "almost") s.almost += 1;
  else s.wrong += 1;
  s.last.push(a.outcome);
  if (s.last.length > 10) s.last = s.last.slice(-10);
  s.avgMs = Math.round((s.avgMs * (s.attempts - 1) + a.ms) / s.attempts);
  s.lastAt = a.now.toISOString();

  if (a.outcome === "wrong") {
    s.level = 1;
    s.dueAt = a.now.toISOString();
    return s;
  }
  if (a.outcome === "almost") return s; // level unchanged
  if (a.failedInSession) {
    // closed for today, level stays
    return s;
  }
  const raised = s.level <= 1 ? 2 : s.level + 1;
  const cap = a.fast ? 5 : 4;
  s.level = Math.max(s.level, Math.min(raised, cap));
  s.dueAt = addDays(startOfDay(a.now), INTERVAL_DAYS[s.level] ?? 1).toISOString();
  return s;
}

export function last5Wrong(s: ItemStats): number {
  return s.last.slice(-5).filter((x) => x === "wrong").length;
}

export function isWeak(s: ItemStats | undefined): boolean {
  if (!s || s.attempts === 0) return false;
  return s.level === 1 || last5Wrong(s) >= 2;
}

export function isNew(s: ItemStats | undefined): boolean {
  return !s || s.attempts === 0;
}

export function isDue(s: ItemStats | undefined, now: Date): boolean {
  if (!s || s.attempts === 0) return false;
  if (s.level === 0) return true;
  return !!s.dueAt && new Date(s.dueAt).getTime() <= now.getTime();
}

export function isLearned(s: ItemStats | undefined): boolean {
  return !!s && s.level >= 5;
}

/** Session size from the student's speed (spec §4). */
export function sessionSize(
  mode: Mode,
  recent: { tasks: number; durationMs: number }[],
  settings: Settings,
  startSize: number,
): number {
  const minutes = settings.sessionMinutes;
  const usable = recent.filter((r) => r.tasks > 0 && r.durationMs > 0).slice(0, 3);
  if (!usable.length) return Math.max(1, Math.round((startSize * minutes) / 5));
  const tasks = usable.reduce((a, r) => a + r.tasks, 0);
  const ms = usable.reduce((a, r) => a + r.durationMs, 0);
  const avg = ms / tasks;
  void mode;
  return Math.min(30, Math.max(8, Math.round((minutes * 60000) / avg)));
}
