import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import builtInCurriculum from "../../data/curriculum.json";
import builtInSentences from "../../data/sentences.json";
import { answerUpdates } from "../engine/attribution";
import type { CheckResult } from "../engine/checker";
import { Course, type Curriculum, type Scope, type Sentence } from "../engine/course";
import { DEFAULT_SETTINGS, type ItemStats, type Outcome, type Settings } from "../engine/srs";
import type { Mode, Task } from "../engine/tasks";
import {
  getKV,
  loadSessions,
  loadStats,
  saveAnswer,
  saveSession,
  type SessionRecord,
  setKV,
  deleteKV,
} from "../store/db";

export interface LastChoice {
  scope: Scope;
  mode: Mode;
}

export interface RecordInput {
  task: Task;
  itemId?: string;
  outcome: Outcome;
  ms: number;
  answer?: string;
  check?: CheckResult;
  failedInSession: boolean;
  session: SessionRecord;
}

interface AppValue {
  course: Course;
  stats: Map<string, ItemStats>;
  sessions: SessionRecord[];
  settings: Settings;
  lastChoice: LastChoice;
  customCurriculum: boolean;
  customSentences: boolean;
  setSettings: (s: Settings) => void;
  setLastChoice: (c: LastChoice) => void;
  record: (r: RecordInput) => Promise<void>;
  touchSession: (s: SessionRecord) => Promise<void>;
  reload: () => Promise<void>;
  setCurriculum: (c: Curriculum | null) => Promise<void>;
  setSentences: (s: Sentence[] | null) => Promise<void>;
}

const Ctx = createContext<AppValue | null>(null);

export function useApp(): AppValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useApp outside provider");
  return v;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [curriculum, setCurriculumState] = useState<Curriculum>(builtInCurriculum as Curriculum);
  const [sentences, setSentencesState] = useState<Sentence[]>(builtInSentences as Sentence[]);
  const [customCurriculum, setCustomCurriculum] = useState(false);
  const [customSentences, setCustomSentences] = useState(false);
  const [stats, setStats] = useState<Map<string, ItemStats>>(new Map());
  const statsRef = useRef<Map<string, ItemStats>>(new Map());
  const [sessions, setSessions] = useState<SessionRecord[]>([]);
  const [settings, setSettingsState] = useState<Settings>(DEFAULT_SETTINGS);
  const [lastChoice, setLastChoiceState] = useState<LastChoice>({ scope: "all", mode: "vocab" });

  const course = useMemo(() => new Course(curriculum, sentences), [curriculum, sentences]);

  const reload = useCallback(async () => {
    const [st, se, set, lc, cc, cs] = await Promise.all([
      loadStats(),
      loadSessions(),
      getKV<Settings>("settings"),
      getKV<LastChoice>("lastChoice"),
      getKV<Curriculum>("curriculum"),
      getKV<Sentence[]>("sentences"),
    ]);
    statsRef.current = st;
    setStats(st);
    setSessions(se);
    setSettingsState({ ...DEFAULT_SETTINGS, ...(set ?? {}) });
    if (lc) setLastChoiceState(lc);
    if (cc) {
      setCurriculumState(cc);
      setCustomCurriculum(true);
    }
    if (cs) {
      setSentencesState(cs);
      setCustomSentences(true);
    }
  }, []);

  useEffect(() => {
    reload()
      .then(() => setLoaded(true))
      .catch((e: unknown) => {
        console.error(e);
        setError("Не удалось открыть хранилище браузера (IndexedDB). Прогресс сохраняться не будет.");
        setLoaded(true);
      });
  }, [reload]);

  const setSettings = useCallback((s: Settings) => {
    setSettingsState(s);
    void setKV("settings", s);
  }, []);

  const setLastChoice = useCallback((c: LastChoice) => {
    setLastChoiceState(c);
    void setKV("lastChoice", c);
  }, []);

  const touchSession = useCallback(async (s: SessionRecord) => {
    setSessions((prev) => [s, ...prev.filter((x) => x.id !== s.id)]);
    await saveSession(s);
  }, []);

  const record = useCallback(
    async (r: RecordInput) => {
      const now = new Date();
      const updates = answerUpdates({
        course,
        task: r.task,
        itemId: r.itemId,
        outcome: r.outcome,
        ms: r.ms,
        now,
        settings,
        failedInSession: r.failedInSession,
        check: r.check,
        stats: statsRef.current,
      });
      const next = new Map(statsRef.current);
      for (const u of updates) next.set(u.itemId, u.stats);
      statsRef.current = next;
      setStats(next);
      setSessions((prev) => [r.session, ...prev.filter((x) => x.id !== r.session.id)]);
      await saveAnswer(
        updates.map((u) => u.stats),
        {
          ts: now.toISOString(),
          sessionId: r.session.id,
          mode: r.task.mode,
          scope: r.session.scope,
          itemId: r.itemId ?? r.task.itemId,
          grade: r.outcome,
          ms: r.ms,
          answer: r.answer,
          task: r.outcome === "ok" ? undefined : r.task,
        },
        r.session,
      );
    },
    [course, settings],
  );

  const setCurriculum = useCallback(async (c: Curriculum | null) => {
    if (c) {
      await setKV("curriculum", c);
      setCurriculumState(c);
      setCustomCurriculum(true);
    } else {
      await deleteKV("curriculum");
      setCurriculumState(builtInCurriculum as Curriculum);
      setCustomCurriculum(false);
    }
  }, []);

  const setSentences = useCallback(async (s: Sentence[] | null) => {
    if (s) {
      await setKV("sentences", s);
      setSentencesState(s);
      setCustomSentences(true);
    } else {
      await deleteKV("sentences");
      setSentencesState(builtInSentences as Sentence[]);
      setCustomSentences(false);
    }
  }, []);

  if (!loaded) return <div className="loading">Загрузка…</div>;

  return (
    <Ctx.Provider
      value={{
        course,
        stats,
        sessions,
        settings,
        lastChoice,
        customCurriculum,
        customSentences,
        setSettings,
        setLastChoice,
        record,
        touchSession,
        reload,
        setCurriculum,
        setSentences,
      }}
    >
      {error && <div className="banner bad">{error}</div>}
      {children}
    </Ctx.Provider>
  );
}
