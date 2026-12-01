// Task model shared by all modes.

export type Mode = "vocab" | "recall" | "translate" | "grammar";
export const MODES: Mode[] = ["vocab", "recall", "translate", "grammar"];

export const MODE_INFO: Record<Mode, { title: string; trains: string; how: string; startSize: number }> = {
  vocab: { title: "Словарный запас", trains: "Узнавать слово и его значение", how: "Выбор из 4 вариантов, пары", startSize: 20 },
  recall: { title: "Active recall", trains: "Вспоминать слово без подсказки", how: "Печатаете итальянское слово", startSize: 15 },
  translate: { title: "Перевод с английского", trains: "Быстро собирать фразу", how: "Печатаете фразу или говорите вслух", startSize: 10 },
  grammar: { title: "Грамматика", trains: "Применять правило без раздумий", how: "Выбираете или вписываете форму", startSize: 15 },
};

/** Which «быстро» threshold applies (spec §5). */
export type SpeedClass = "choice" | "word" | "phrase";

export interface TaskBase {
  /** Unique id of this task instance in the session. */
  uid: string;
  /** Progress item the answer is recorded to. */
  itemId: string;
  mode: Mode;
  /** Instruction above the prompt. */
  hint: string;
  speed: SpeedClass;
  /** Words in the answer (phrase speed threshold). */
  words?: number;
  /** Concept / topic key: no more than two in a row. */
  group: string;
  /** Italian text to read aloud after the answer. */
  speakIt?: string;
  /** Canonical answer for summary / error list. */
  answerText: string;
  /** Prompt for summary / error list. */
  promptText: string;
  /** One-line rule after the answer (grammar, translation). */
  why?: string;
  table?: string[][];
  /** Concept tags of a phrase (translation). */
  tags?: string[];
}

export interface ChoiceTask extends TaskBase {
  kind: "choice";
  prompt: string;
  promptIt: boolean;
  /** Prompt is played as audio, text hidden until answered. */
  audio?: boolean;
  options: string[];
  optionsIt: boolean;
  correct: number;
}

export interface InputTask extends TaskBase {
  kind: "input";
  prompt: string;
  promptIt: boolean;
  /** Accepted Italian answers. */
  accepted: string[];
  /** Expected answer is article + noun: a missing article is «почти». */
  nounAnswer?: boolean;
  /** Full sentence with the answer filled in (grammar). */
  fullText?: string;
}

export interface MatchPair {
  itemId: string;
  it: string;
  en: string;
}

export interface MatchTask extends TaskBase {
  kind: "match";
  pairs: MatchPair[];
}

export type Task = ChoiceTask | InputTask | MatchTask;

let counter = 0;
export function newUid(prefix = "t"): string {
  counter += 1;
  return `${prefix}${Date.now().toString(36)}${counter.toString(36)}`;
}

export function wordItemId(it: string, mode: "vocab" | "recall"): string {
  return `word:${it}:${mode}`;
}
export function sentenceItemId(id: string): string {
  return `sent:${id}`;
}
export function tagItemId(tag: string): string {
  return `tag:${tag}`;
}
