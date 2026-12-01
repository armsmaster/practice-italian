import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Course, type Curriculum, type Sentence } from "../src/engine/course";

const root = join(__dirname, "..");
export const curriculum = JSON.parse(readFileSync(join(root, "data/curriculum.json"), "utf8")) as Curriculum;
export const sentences = JSON.parse(readFileSync(join(root, "data/sentences.json"), "utf8")) as Sentence[];
export const course = new Course(curriculum, sentences);

/** Deterministic RNG for reproducible tests. */
export function seeded(seed = 42): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
