import { describe, expect, it } from "vitest";
import { adjectiveForm, conjugate, defArticle, indefArticle, pluralize, withDef } from "../src/engine/morph";

describe("articles", () => {
  it("picks il / lo / la / l'", () => {
    expect(defArticle("zaino", "m")).toBe("lo");
    expect(defArticle("specchio", "m")).toBe("lo");
    expect(defArticle("ombrello", "m")).toBe("l'");
    expect(defArticle("uscita", "f")).toBe("l'");
    expect(defArticle("cappotto", "m")).toBe("il");
    expect(defArticle("hotel", "m")).toBe("l'");
    expect(defArticle("sciarpa", "f")).toBe("la");
  });
  it("picks i / gli / le", () => {
    expect(defArticle("zaini", "m", true)).toBe("gli");
    expect(defArticle("orologi", "m", true)).toBe("gli");
    expect(defArticle("panini", "m", true)).toBe("i");
    expect(defArticle("entrate", "f", true)).toBe("le");
  });
  it("picks un / uno / una / un'", () => {
    expect(indefArticle("ombrello", "m")).toBe("un");
    expect(indefArticle("zoo", "m")).toBe("uno");
    expect(indefArticle("isola", "f")).toBe("un'");
    expect(indefArticle("statua", "f")).toBe("una");
  });
});

describe("plural generator (acceptance: i problemi, le uova, i bar)", () => {
  it("handles exceptions", () => {
    expect(withDef(pluralize("problema", "m").form, "m", true)).toBe("i problemi");
    expect(pluralize("uovo", "m").form).toBe("uova");
    expect(withDef(pluralize("uovo", "m").form, "f", true)).toBe("le uova");
    expect(withDef(pluralize("bar", "m").form, "m", true)).toBe("i bar");
  });
  it("applies regular rules", () => {
    expect(pluralize("pomodoro", "m")).toEqual({ form: "pomodori", rule: "o_i" });
    expect(pluralize("mela", "f")).toEqual({ form: "mele", rule: "a_e" });
    expect(pluralize("stazione", "f")).toEqual({ form: "stazioni", rule: "e_i" });
    expect(pluralize("fungo", "m")).toEqual({ form: "funghi", rule: "h" });
    expect(pluralize("banca", "f").form).toBe("banche");
    expect(pluralize("città", "f")).toEqual({ form: "città", rule: "invariable" });
    expect(pluralize("negozio", "m").form).toBe("negozi");
    expect(pluralize("zio", "m").form).toBe("zii");
    expect(pluralize("amico", "m").form).toBe("amici");
    expect(pluralize("camicia", "f").form).toBe("camicie");
    expect(pluralize("arancia", "f").form).toBe("arance");
    expect(pluralize("centro commerciale", "m").form).toBe("centri commerciali");
  });
});

describe("adjectives", () => {
  it("agree in gender and number", () => {
    expect(adjectiveForm("nero", "f", false)).toBe("nera");
    expect(adjectiveForm("bianco", "f", true)).toBe("bianche");
    expect(adjectiveForm("bianco", "m", true)).toBe("bianchi");
    expect(adjectiveForm("simpatico", "m", true)).toBe("simpatici");
    expect(adjectiveForm("felice", "f", true)).toBe("felici");
    expect(adjectiveForm("blu", "f", true)).toBe("blu");
    expect(adjectiveForm("vecchio", "m", true)).toBe("vecchi");
  });
});

describe("conjugation", () => {
  it("regular verbs with spelling rules", () => {
    expect(conjugate("parlare").noi).toBe("parliamo");
    expect(conjugate("giocare").tu).toBe("giochi");
    expect(conjugate("giocare").loro).toBe("giocano");
    expect(conjugate("mangiare").noi).toBe("mangiamo");
    expect(conjugate("studiare").tu).toBe("studi");
    expect(conjugate("prendere").voi).toBe("prendete");
    expect(conjugate("preferire").io).toBe("preferisco");
    expect(conjugate("preferire").noi).toBe("preferiamo");
    expect(conjugate("dormire").lui).toBe("dorme");
    expect(conjugate("conoscere").noi).toBe("conosciamo");
  });
  it("irregular verbs", () => {
    expect(conjugate("dovere").tu).toBe("devi");
    expect(conjugate("andare").loro).toBe("vanno");
    expect(conjugate("fare").noi).toBe("facciamo");
  });
});
