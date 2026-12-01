// Builds data/sentences.json from data/sentences/uNN.txt and checks every phrase (spec §7.2).
//
//   npm run sentences          — compile the .txt sources and check them
//   npm run check:sentences    — check data/sentences.json only (used by the build)
//
// Source format, one phrase per line:   English | Italian [|| alternative Italian ...]
// Lines starting with # are comments.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Course, type Curriculum, type Sentence } from "../src/engine/course";
import { sentenceTags } from "../src/engine/tagger";
import { tokenNorms, wordCount } from "../src/engine/text";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const curriculum = JSON.parse(readFileSync(join(root, "data/curriculum.json"), "utf8")) as Curriculum;
const course = new Course(curriculum, []);
const checkOnly = process.argv.includes("--check");
const PER_UNIT = 30;

const errors: string[] = [];
const warnings: string[] = [];

const VOI_ONLY = (t: string) => {
  if (["voi", "vostro", "vostra", "vostri", "vostre"].includes(t)) return true;
  const persons = course.personsOf(t);
  return persons.length === 1 && persons[0] === "voi";
};

function checkSentence(s: Sentence) {
  const where = `${s.id} «${s.en}»`;
  const n = wordCount(s.en);
  if (n < 3 || n > 9) errors.push(`${where}: в английской фразе ${n} слов (нужно 3–9)`);
  if (!s.it.length) errors.push(`${where}: нет итальянского варианта`);
  if (s.it.length > 5) errors.push(`${where}: больше 5 вариантов`);
  for (const it of s.it) {
    const toks = tokenNorms(it);
    for (const t of toks) {
      const u = course.tokenUnit(t);
      if (u === Infinity) errors.push(`${where}: слово «${t}» не найдено в программе (${it})`);
      else if (u > s.unit) errors.push(`${where}: слово «${t}» вводится в юните ${u}, позже юнита ${s.unit} (${it})`);
    }
    if (toks.some(VOI_ONLY) && !/\(pl\.\)/.test(s.en)) warnings.push(`${where}: форма voi без пометки (pl.)`);
  }
}

function compile(): Sentence[] {
  const dir = join(root, "data/sentences");
  const files = readdirSync(dir)
    .filter((f) => /^u\d+\.txt$/.test(f))
    .sort();
  const out: Sentence[] = [];
  for (const f of files) {
    const unit = Number(/\d+/.exec(f)![0]);
    const lines = readFileSync(join(dir, f), "utf8")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith("#"));
    const seen = new Set<string>();
    lines.forEach((line, i) => {
      const [en, itPart] = line.split(/\s\|\s(?!\|)/);
      if (!en || !itPart) {
        errors.push(`${f}:${i + 1}: строка не в формате «English | Italian»: ${line}`);
        return;
      }
      const variants = itPart.split("||").map((x) => x.trim()).filter(Boolean);
      const id = `u${String(unit).padStart(2, "0")}-${String(i + 1).padStart(2, "0")}`;
      if (seen.has(en.trim().toLowerCase())) errors.push(`${id}: повтор английской фразы «${en.trim()}»`);
      seen.add(en.trim().toLowerCase());
      out.push(annotate({ id, unit, en: en.trim(), it: variants, concepts: [], words: [] }));
    });
  }
  return out;
}

function annotate(s: Sentence): Sentence {
  const concepts = sentenceTags(course, s.it[0], s.en);
  const words: string[] = [];
  for (const t of tokenNorms(s.it[0])) {
    const w = course.wordOfToken(t);
    if (w && !words.includes(w.it)) words.push(w.it);
  }
  return { ...s, concepts, words };
}

let sentences: Sentence[];
if (checkOnly) {
  sentences = JSON.parse(readFileSync(join(root, "data/sentences.json"), "utf8")) as Sentence[];
} else {
  sentences = compile();
}

const ids = new Set<string>();
for (const s of sentences) {
  if (ids.has(s.id)) errors.push(`повтор id ${s.id}`);
  ids.add(s.id);
  checkSentence(s);
}
const perUnit = new Map<number, number>();
for (const s of sentences) perUnit.set(s.unit, (perUnit.get(s.unit) ?? 0) + 1);
for (const u of course.passedUnits) {
  const n = perUnit.get(u.number) ?? 0;
  if (n !== PER_UNIT) warnings.push(`юнит ${u.number}: ${n} фраз (нужно ${PER_UNIT})`);
}

if (!checkOnly && !errors.length) {
  writeFileSync(join(root, "data/sentences.json"), JSON.stringify(sentences, null, 1) + "\n", "utf8");
}

for (const w of warnings) console.warn("⚠ " + w);
for (const e of errors) console.error("✗ " + e);
console.log(
  `${sentences.length} фраз, ${perUnit.size} юнитов; ошибок: ${errors.length}, предупреждений: ${warnings.length}` +
    (!checkOnly && !errors.length ? " — data/sentences.json записан" : ""),
);
process.exit(errors.length ? 1 : 0);
