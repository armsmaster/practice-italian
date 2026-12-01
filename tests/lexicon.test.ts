import { describe, expect, it } from "vitest";
import { tokenNorms } from "../src/engine/text";
import { course, sentences } from "./helpers";

describe("course data", () => {
  it("has 44 passed units, 802 words and 747 recall words", () => {
    expect(course.passedUnits.length).toBe(44);
    expect(course.words.length).toBe(802);
    expect(course.words.filter((w) => !w.service).length).toBe(747);
    expect(course.sectionNumbers()).toEqual([1, 2, 3]);
  });

  it("knows forms from the units where they are introduced", () => {
    expect(course.tokenUnit("è")).toBeLessThanOrEqual(5);
    expect(course.tokenUnit("alto")).toBe(25);
    expect(course.tokenUnit("padre")).toBe(26);
    expect(course.tokenUnit("nera")).toBe(9); // form of nero
    expect(course.tokenUnit("carote")).toBe(8); // plural of carota
    expect(course.tokenUnit("parla")).toBe(7); // any form of parlare
    expect(course.tokenUnit("sto")).toBe(18); // stare table in unit 18
    expect(course.tokenUnit("xyz")).toBe(Infinity);
  });

  it("rejects a unit-10 phrase that uses later words (spec §7.2)", () => {
    const late = tokenNorms("Il mio zaino è nuovo").filter((t) => course.tokenUnit(t) > 10);
    expect(late).toEqual(["mio", "zaino", "nuovo"]);
  });

  it("accepts the unit-26 phrase «Mio padre è alto»", () => {
    expect(tokenNorms("Mio padre è alto").every((t) => course.tokenUnit(t) <= 26)).toBe(true);
  });

  it("every bank phrase uses only words of its unit or earlier", () => {
    const bad: string[] = [];
    for (const s of sentences) {
      for (const it of s.it) for (const t of tokenNorms(it)) if (course.tokenUnit(t) > s.unit) bad.push(`${s.id}: ${t}`);
    }
    expect(bad).toEqual([]);
  });

  it("has 30 phrases for every passed unit", () => {
    for (const u of course.passedUnits) expect(sentences.filter((s) => s.unit === u.number).length).toBe(30);
  });

  it("tags phrases with concepts and words", () => {
    const s = sentences.find((x) => x.id === "u26-01")!;
    expect(s.en).toBe("My father is tall.");
    expect(s.concepts).toContain("possessives");
    expect(s.words).toEqual(expect.arrayContaining(["padre", "alto"]));
  });
});
