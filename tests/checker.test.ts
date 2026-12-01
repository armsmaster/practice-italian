import { describe, expect, it } from "vitest";
import { checkAnswer, type CheckOptions } from "../src/engine/checker";
import { course } from "./helpers";

const opts: CheckOptions = { isKnownForm: (t) => course.isKnownForm(t), personsOf: (t) => course.personsOf(t) };
const grade = (answer: string, accepted: string[], extra: CheckOptions = {}) => checkAnswer(answer, accepted, { ...opts, ...extra });

describe("answer checking — spec §6 table", () => {
  it("case, extra spaces and final punctuation do not matter", () => {
    expect(grade("dov'è IL   camerino", ["Dov'è il camerino?"]).grade).toBe("ok");
  });
  it("’ and ' are the same", () => {
    expect(grade("Dov’è il camerino?", ["Dov'è il camerino?"]).grade).toBe("ok");
  });
  it("subject pronoun may be omitted or added", () => {
    expect(grade("Sono di Milano", ["Io sono di Milano."]).grade).toBe("ok");
    expect(grade("Io sono di Milano", ["Sono di Milano."]).grade).toBe("ok");
    expect(grade("Ciao, sono Anna", ["Ciao, io sono Anna."]).grade).toBe("ok");
    expect(grade("Lui è dottoressa", ["Lei è dottoressa."]).grade).toBe("wrong");
    expect(grade("Lui sono stanco", ["Sono stanco."]).grade).toBe("wrong");
  });
  it("synonyms from the course are accepted", () => {
    expect(grade("ora", ["adesso"]).grade).toBe("ok");
    expect(grade("adesso", ["ora"]).grade).toBe("ok");
    expect(grade("Sono a casa ora", ["Sono a casa adesso."]).grade).toBe("ok");
    expect(grade("l'edificio è moderno", ["Il palazzo è moderno."]).grade).toBe("ok");
  });
  it("a missing accent is «почти» with a hint", () => {
    const r = grade("Lui e di Roma", ["Lui è di Roma."]);
    expect(r.grade).toBe("almost");
    expect(r.hints[0]).toContain("è");
    expect(grade("Lui e di Roma", ["Lui è di Roma."], { strictAccents: true }).grade).toBe("wrong");
  });
  it("one typo in a word of 5+ letters is «почти»", () => {
    expect(grade("apartamento", ["appartamento"]).grade).toBe("almost");
    expect(grade("Il mio apartamento è piccolo", ["Il mio appartamento è piccolo."]).grade).toBe("almost");
  });
  it("a noun without its article is «почти» with a hint", () => {
    const r = grade("ombrello", ["l'ombrello"], { nounAnswer: true });
    expect(r.grade).toBe("almost");
    expect(r.hints).toContain("не хватает артикля");
  });
  it("another form of the word is an error, not a typo", () => {
    expect(grade("La giacca è rosso", ["La giacca è rossa."]).grade).toBe("wrong");
  });
  it("wrong article, form or preposition is an error", () => {
    expect(grade("il zaino", ["lo zaino"], { nounAnswer: true }).grade).toBe("wrong");
    expect(grade("Sono da Milano", ["Sono di Milano."]).grade).toBe("wrong");
  });
});

describe("diff highlighting", () => {
  it("«Il mio padre è alto» is wrong and the extra «Il» is marked (acceptance)", () => {
    const r = grade("Il mio padre è alto", ["Mio padre è alto."]);
    expect(r.grade).toBe("wrong");
    expect(r.user[0]).toEqual({ text: "Il", mark: "extra" });
    expect(r.user.slice(1).every((t) => t.mark === "ok")).toBe(true);
    expect(r.errors).toContainEqual({ type: "extra", user: "il" });
  });
  it("marks missing words in the expected answer", () => {
    const r = grade("Vogliamo pagare con carta di credito", ["Vogliamo pagare con la carta di credito."]);
    expect(r.grade).toBe("wrong");
    expect(r.expected.find((t) => t.missing)?.text).toBe("la");
  });
  it("accepts alternative variants", () => {
    expect(grade("Parlo arabo male", ["Parlo male arabo.", "Parlo arabo male."]).grade).toBe("ok");
  });
  it("empty answer is wrong", () => {
    expect(grade("", ["Ciao"]).grade).toBe("wrong");
  });
});

import { mistakeRule } from "../src/engine/attribution";
import { sentences } from "./helpers";

describe("rule after a translation mistake", () => {
  it("«Il mio padre è alto» → rule about relatives without article", () => {
    const s = sentences.find((x) => x.id === "u26-01")!;
    const r = grade("Il mio padre è alto", s.it);
    expect(mistakeRule(course, s.concepts, r)).toContain("родственником");
  });
});
