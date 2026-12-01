import { describe, expect, it } from "vitest";
import { CONCEPTS, conceptsIn } from "../src/engine/concepts";
import { generateGrammarTask } from "../src/engine/generators";
import { buildSession, selectItems, SessionQueue, type Candidate } from "../src/engine/session";
import { applyAnswer, DEFAULT_SETTINGS, emptyStats, isWeak, type ItemStats, sessionSize } from "../src/engine/srs";
import { MODE_INFO, type Mode, type Task, wordItemId } from "../src/engine/tasks";
import { tokenNorms } from "../src/engine/text";
import { course, seeded } from "./helpers";

const now = new Date("2026-12-01T19:40:00");

function taskTexts(t: Task): string[] {
  if (t.kind === "match") return t.pairs.map((p) => p.it);
  if (t.kind === "choice") return [...(t.optionsIt ? t.options : []), ...(t.promptIt && !t.audio ? [t.prompt] : []), t.speakIt ?? ""];
  return [...t.accepted, t.fullText ?? ""];
}

describe("session size (spec §4)", () => {
  it("starts with the default count per mode", () => {
    expect(sessionSize("translate", [], DEFAULT_SETTINGS, MODE_INFO.translate.startSize)).toBe(10);
    expect(sessionSize("vocab", [], DEFAULT_SETTINGS, MODE_INFO.vocab.startSize)).toBe(20);
  });
  it("recomputes from the last three sessions: 25 s per phrase → 12", () => {
    const recent = [1, 2, 3].map(() => ({ tasks: 10, durationMs: 250000 }));
    expect(sessionSize("translate", recent, DEFAULT_SETTINGS, 10)).toBe(12);
  });
  it("stays within 8..30", () => {
    expect(sessionSize("vocab", [{ tasks: 10, durationMs: 10000 }], DEFAULT_SETTINGS, 20)).toBe(30);
    expect(sessionSize("vocab", [{ tasks: 2, durationMs: 400000 }], DEFAULT_SETTINGS, 20)).toBe(8);
  });
});

describe("levels (spec §5): the path of lo zaino", () => {
  it("Mon wrong → 1, retry closes for today, Tue fast → 2 due Wed, Wed → 3 due Sat", () => {
    const id = wordItemId("zaino", "recall");
    const mon = new Date("2026-11-30T19:00:00");
    let s = applyAnswer(undefined, id, { outcome: "wrong", ms: 5000, fast: true, now: mon, failedInSession: false });
    expect(s.level).toBe(1);
    s = applyAnswer(s, id, { outcome: "ok", ms: 3000, fast: true, now: mon, failedInSession: true });
    expect(s.level).toBe(1);
    const tue = new Date("2026-12-01T19:00:00");
    s = applyAnswer(s, id, { outcome: "ok", ms: 3000, fast: true, now: tue, failedInSession: false });
    expect(s.level).toBe(2);
    expect(new Date(s.dueAt!).getDate()).toBe(2);
    const wed = new Date("2026-12-02T09:00:00");
    s = applyAnswer(s, id, { outcome: "ok", ms: 3000, fast: true, now: wed, failedInSession: false });
    expect(s.level).toBe(3);
    expect(new Date(s.dueAt!).getDate()).toBe(5); // Saturday
  });
  it("slow correct answers stop at level 4; «почти» keeps the level", () => {
    let s: ItemStats = { ...emptyStats("x"), level: 4, attempts: 3, correct: 3, last: ["ok", "ok", "ok"] };
    s = applyAnswer(s, "x", { outcome: "ok", ms: 20000, fast: false, now, failedInSession: false });
    expect(s.level).toBe(4);
    s = applyAnswer(s, "x", { outcome: "almost", ms: 2000, fast: true, now, failedInSession: false });
    expect(s.level).toBe(4);
    s = applyAnswer(s, "x", { outcome: "ok", ms: 2000, fast: true, now, failedInSession: false });
    expect(s.level).toBe(5);
  });
});

describe("selection (spec §5 example)", () => {
  it("10 phrases, only 2 weak: 2 weak + 6 due + 2 new", () => {
    const stats = new Map<string, ItemStats>();
    const cands: Candidate[] = [];
    for (let i = 0; i < 40; i++) cands.push({ id: `p${i}`, order: i });
    const past = new Date("2026-11-20T10:00:00").toISOString();
    for (let i = 0; i < 2; i++) stats.set(`p${i}`, { ...emptyStats(`p${i}`), level: 1, attempts: 1, wrong: 1, last: ["wrong"], lastAt: past, dueAt: past });
    for (let i = 2; i < 20; i++) stats.set(`p${i}`, { ...emptyStats(`p${i}`), level: 3, attempts: 2, correct: 2, last: ["ok", "ok"], lastAt: past, dueAt: past });
    const sel = selectItems(cands, 10, stats, now, seeded());
    expect(sel.groups).toEqual({ weak: 2, due: 6, fresh: 2, fill: 0 });
  });
});

describe("scope isolation (acceptance: no section-2 words in section 1)", () => {
  const modes: Mode[] = ["vocab", "recall", "grammar", "translate"];
  it.each(modes)("mode %s in section 1 never shows words from later units", (mode) => {
    for (let run = 0; run < 15; run++) {
      const b = buildSession({ course, scope: 1, mode, size: 30, stats: new Map(), now, settings: DEFAULT_SETTINGS, tts: true, rnd: seeded(run + 1) });
      expect(b.tasks.length).toBeGreaterThan(0);
      for (const t of b.tasks) {
        for (const text of taskTexts(t)) {
          for (const tok of tokenNorms(text).filter((x) => !/^_+$/.test(x))) {
            expect(course.tokenUnit(tok), `${mode}: «${tok}» in «${text}»`).toBeLessThanOrEqual(10);
          }
        }
        expect(JSON.stringify(t)).not.toContain("zaino");
      }
    }
  });
});

describe("every scope × mode starts a session (acceptance)", () => {
  const scopes = [1, 2, 3, "all"] as const;
  const modes: Mode[] = ["vocab", "recall", "grammar", "translate"];
  for (const scope of scopes) {
    for (const mode of modes) {
      it(`${scope} × ${mode}`, () => {
        const b = buildSession({ course, scope, mode, size: 15, stats: new Map(), now, settings: DEFAULT_SETTINGS, tts: false, rnd: seeded() });
        expect(b.tasks.length).toBeGreaterThanOrEqual(8);
      });
    }
  }
});

describe("grammar generators", () => {
  it("every concept produces valid tasks in every scope where it is available", () => {
    for (const scope of [1, 2, 3, "all"] as const) {
      for (const c of conceptsIn(course, scope)) {
        let produced = 0;
        for (const r of c.rules) {
          if (r.unit > course.scopeEnd(scope)) continue;
          for (let i = 0; i < 10; i++) {
            const t = generateGrammarTask(course, scope, c.id, r.id, seeded(i + 7));
            if (!t) continue;
            produced++;
            if (t.kind === "choice") {
              expect(t.options.length).toBeGreaterThanOrEqual(2);
              expect(t.options[t.correct]).toBe(t.answerText);
              expect(new Set(t.options).size).toBe(t.options.length);
            }
          }
        }
        expect(produced, `${c.id} in ${scope}`).toBeGreaterThan(0);
      }
    }
  });
  it("section 1 has articles un/una and il/la but no -ere conjugation", () => {
    const ids = conceptsIn(course, 1).map((c) => c.id);
    expect(ids).toContain("art_indef");
    expect(ids).toContain("art_def_sg");
    expect(ids).not.toContain("verbs_ere");
    expect(CONCEPTS.length).toBe(15);
  });
  it("lo-rule tasks use words starting with z or s+consonant", () => {
    for (let i = 0; i < 20; i++) {
      const t = generateGrammarTask(course, 2, "art_def_sg", "lo", seeded(i));
      expect(t && t.kind === "choice" && /^___ (z|s[^aeiou])/.test(t.prompt)).toBe(true);
    }
  });
});

describe("session queue (spec §4)", () => {
  function fakeTask(i: number): Task {
    return { kind: "choice", uid: `t${i}`, itemId: `i${i}`, mode: "vocab", hint: "", speed: "choice", group: `g${i}`, prompt: "p", promptIt: true, options: ["a", "b"], optionsIt: false, correct: 0, answerText: "a", promptText: "p" };
  }
  it("a missed task returns no earlier than after 3 other tasks; third miss drops it", () => {
    let n = 100;
    const q = new SessionQueue([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(fakeTask), () => fakeTask(n++), seeded());
    q.miss();
    const idx = q.entries.findIndex((e, i) => i > 0 && e.origin === "t0");
    expect(idx - 0 - 1).toBeGreaterThanOrEqual(3);
    // miss on the last task pads with fillers to keep the gap
    const q2 = new SessionQueue([0, 1].map(fakeTask), () => fakeTask(n++), seeded());
    q2.next();
    q2.miss();
    const back = q2.entries.findIndex((e, i) => i > 1 && e.origin === "t1");
    expect(back - 1 - 1).toBeGreaterThanOrEqual(3);
    // second miss → end, third miss → gone
    const q3 = new SessionQueue([fakeTask(0)], () => fakeTask(n++), seeded());
    expect(q3.miss()).toBe(true);
    expect(q3.miss()).toBe(true);
    expect(q3.miss()).toBe(false);
  });
});

describe("weak items come first (acceptance: il zaino → lo zaino in «Хромает»)", () => {
  it("after a wrong recall answer the word is in the weak group of the next session", () => {
    const id = wordItemId("zaino", "recall");
    const stats = new Map<string, ItemStats>();
    stats.set(id, applyAnswer(undefined, id, { outcome: "wrong", ms: 4000, fast: true, now, failedInSession: false }));
    expect(isWeak(stats.get(id))).toBe(true);
    const b = buildSession({ course, scope: 2, mode: "recall", size: 15, stats, now, settings: DEFAULT_SETTINGS, tts: false, rnd: seeded() });
    expect(b.groups.weak).toBe(1);
    expect(b.tasks.some((t) => t.itemId === id && t.kind === "input" && t.accepted.includes("lo zaino"))).toBe(true);
  });
});
