import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { answerUpdates } from "../src/engine/attribution";
import { checkAnswer } from "../src/engine/checker";
import { translateTask } from "../src/engine/session";
import { DEFAULT_SETTINGS } from "../src/engine/srs";
import { tagItemId, wordItemId } from "../src/engine/tasks";
import {
  clearProgress,
  db,
  exportAll,
  importAll,
  isExportFile,
  loadLog,
  loadSessions,
  loadStats,
  resetDbHandle,
  saveAnswer,
  type SessionRecord,
} from "../src/store/db";
import { course, sentences } from "./helpers";

const session: SessionRecord = {
  id: "s1",
  mode: "translate",
  scope: 2,
  startedAt: "2026-12-01T19:00:00.000Z",
  lastAt: "2026-12-01T19:00:20.000Z",
  planned: 10,
  answered: 1,
  firstOk: 0,
  firstAlmost: 0,
  firstWrong: 1,
  durationMs: 20000,
};

describe("progress storage (spec §7.4)", () => {
  it("each answer is saved at once and survives a reload (closed tab mid-session)", async () => {
    const s = sentences.find((x) => x.id === "u26-01")!;
    const task = translateTask(s);
    const check = checkAnswer("Il mio padre è alto", s.it, {
      isKnownForm: (t) => course.isKnownForm(t),
      personsOf: (t) => course.personsOf(t),
    });
    const updates = answerUpdates({
      course,
      task,
      outcome: check.grade,
      ms: 9000,
      now: new Date("2026-12-01T19:00:20"),
      settings: DEFAULT_SETTINGS,
      failedInSession: false,
      check,
      stats: new Map(),
    });
    // the phrase and its topic «possessives» are recorded; no vocabulary word is blamed
    expect(updates.map((u) => u.itemId).sort()).toEqual([`sent:u26-01`, tagItemId("possessives")].sort());
    await saveAnswer(
      updates.map((u) => u.stats),
      { ts: "2026-12-01T19:00:20.000Z", sessionId: "s1", mode: "translate", scope: 2, itemId: task.itemId, grade: "wrong", ms: 9000, task },
      session,
    );
    // "reload": drop the connection and read again
    (await db()).close();
    resetDbHandle();
    const stats = await loadStats();
    expect(stats.get("sent:u26-01")?.level).toBe(1);
    expect(stats.get(tagItemId("possessives"))?.wrong).toBe(1);
    expect((await loadSessions())[0].answered).toBe(1);
    expect((await loadLog()).length).toBe(1);
  });

  it("export on one device and import on another gives the same levels and history", async () => {
    const file = JSON.parse(JSON.stringify(await exportAll()));
    expect(isExportFile(file)).toBe(true);
    await clearProgress();
    expect((await loadStats()).size).toBe(0);
    await importAll(file);
    const stats = await loadStats();
    expect(stats.get("sent:u26-01")?.level).toBe(1);
    expect((await loadSessions()).map((s) => s.id)).toEqual(["s1"]);
    expect((await loadLog())[0].itemId).toBe("sent:u26-01");
  });

  it("a wrong word in a phrase is also counted to that word", () => {
    const s = sentences.find((x) => x.id === "u13-01")!; // My dog is big. → Il mio cane è grande.
    const task = translateTask(s);
    const check = checkAnswer("Il mio gatto è grande", s.it, { isKnownForm: (t) => course.isKnownForm(t) });
    const updates = answerUpdates({
      course,
      task,
      outcome: "wrong",
      ms: 9000,
      now: new Date(),
      settings: DEFAULT_SETTINGS,
      failedInSession: false,
      check,
      stats: new Map(),
    });
    expect(updates.map((u) => u.itemId)).toContain(wordItemId("cane", "recall"));
  });
});
