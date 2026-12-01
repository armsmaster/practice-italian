// Progress on the device (spec §7.4): IndexedDB, saved after every answer.
import { type DBSchema, type IDBPDatabase, openDB } from "idb";
import type { Scope } from "../engine/course";
import type { ItemStats, Outcome } from "../engine/srs";
import type { Mode, Task } from "../engine/tasks";

export interface LogEntry {
  seq?: number;
  ts: string;
  sessionId: string;
  mode: Mode;
  scope: Scope;
  itemId: string;
  grade: Outcome;
  ms: number;
  /** What the student typed / chose. */
  answer?: string;
  /** Snapshot of a missed task (to replay «Только ошибки» and list errors). */
  task?: Task;
}

export interface SessionRecord {
  id: string;
  mode: Mode;
  scope: Scope;
  /** Focused session (weak spot, topic, errors): excluded from the size calculation. */
  focused?: boolean;
  startedAt: string;
  lastAt: string;
  planned: number;
  answered: number;
  firstOk: number;
  firstAlmost: number;
  firstWrong: number;
  durationMs: number;
}

interface Schema extends DBSchema {
  items: { key: string; value: ItemStats };
  log: { key: number; value: LogEntry; indexes: { ts: string; sessionId: string } };
  sessions: { key: string; value: SessionRecord; indexes: { startedAt: string } };
  kv: { key: string; value: unknown };
}

export const DB_NAME = "practice-italian";
let dbPromise: Promise<IDBPDatabase<Schema>> | null = null;

export function db(): Promise<IDBPDatabase<Schema>> {
  if (!dbPromise) {
    dbPromise = openDB<Schema>(DB_NAME, 1, {
      upgrade(d) {
        d.createObjectStore("items", { keyPath: "id" });
        const log = d.createObjectStore("log", { keyPath: "seq", autoIncrement: true });
        log.createIndex("ts", "ts");
        log.createIndex("sessionId", "sessionId");
        const s = d.createObjectStore("sessions", { keyPath: "id" });
        s.createIndex("startedAt", "startedAt");
        d.createObjectStore("kv");
      },
    });
  }
  return dbPromise;
}

/** For tests: forget the open connection. */
export function resetDbHandle() {
  dbPromise = null;
}

export async function loadStats(): Promise<Map<string, ItemStats>> {
  const all = await (await db()).getAll("items");
  return new Map(all.map((s) => [s.id, s]));
}

export async function loadSessions(): Promise<SessionRecord[]> {
  const all = await (await db()).getAll("sessions");
  return all.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

export async function loadLog(): Promise<LogEntry[]> {
  return (await db()).getAll("log");
}

export async function getKV<T>(key: string): Promise<T | undefined> {
  return (await (await db()).get("kv", key)) as T | undefined;
}

export async function setKV(key: string, value: unknown): Promise<void> {
  await (await db()).put("kv", value, key);
}

export async function deleteKV(key: string): Promise<void> {
  await (await db()).delete("kv", key);
}

/** One answer: item stats, log entry and session record in one transaction. */
export async function saveAnswer(updates: ItemStats[], entry: LogEntry, session: SessionRecord): Promise<void> {
  const d = await db();
  const tx = d.transaction(["items", "log", "sessions"], "readwrite");
  for (const s of updates) tx.objectStore("items").put(s);
  tx.objectStore("log").add(entry);
  tx.objectStore("sessions").put(session);
  await tx.done;
}

export async function saveSession(session: SessionRecord): Promise<void> {
  await (await db()).put("sessions", session);
}

// ------------------------------------------------------------ export / import

export interface ExportFile {
  app: "practice-italian";
  version: 1;
  exportedAt: string;
  items: ItemStats[];
  log: LogEntry[];
  sessions: SessionRecord[];
  settings?: unknown;
}

export async function exportAll(): Promise<ExportFile> {
  const d = await db();
  return {
    app: "practice-italian",
    version: 1,
    exportedAt: new Date().toISOString(),
    items: await d.getAll("items"),
    log: (await d.getAll("log")).map(({ seq: _seq, ...e }) => e),
    sessions: await d.getAll("sessions"),
    settings: await d.get("kv", "settings"),
  };
}

export function isExportFile(x: unknown): x is ExportFile {
  const f = x as ExportFile;
  return !!f && f.app === "practice-italian" && Array.isArray(f.items) && Array.isArray(f.log) && Array.isArray(f.sessions);
}

/** Replace all progress with the file's content. */
export async function importAll(file: ExportFile): Promise<void> {
  const d = await db();
  const tx = d.transaction(["items", "log", "sessions", "kv"], "readwrite");
  await Promise.all([tx.objectStore("items").clear(), tx.objectStore("log").clear(), tx.objectStore("sessions").clear()]);
  for (const s of file.items) tx.objectStore("items").put(s);
  for (const e of file.log) {
    const { seq: _seq, ...rest } = e;
    tx.objectStore("log").add(rest);
  }
  for (const s of file.sessions) tx.objectStore("sessions").put(s);
  if (file.settings) tx.objectStore("kv").put(file.settings, "settings");
  await tx.done;
}

export async function clearProgress(): Promise<void> {
  const d = await db();
  const tx = d.transaction(["items", "log", "sessions"], "readwrite");
  await Promise.all([tx.objectStore("items").clear(), tx.objectStore("log").clear(), tx.objectStore("sessions").clear()]);
  await tx.done;
}
