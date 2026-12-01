import { useEffect, useMemo, useState } from "react";
import { conceptOfTopic, CONCEPT_BY_ID, ruleLabel, tagTitle } from "../engine/concepts";
import type { Curriculum, Scope, Sentence } from "../engine/course";
import { DEFAULT_SETTINGS, type Settings } from "../engine/srs";
import { MODE_INFO, MODES, type Mode } from "../engine/tasks";
import {
  clearProgress,
  exportAll,
  importAll,
  isExportFile,
  type LogEntry,
  loadLog,
} from "../store/db";
import { useApp } from "./AppContext";
import { RefTable, type SessionConfig, type SessionOutcome } from "./Session";
import {
  describeItem,
  dueCount,
  formatDuration,
  grammarIds,
  plural,
  relativeDay,
  scopeItems,
  tally,
  weakSpots,
  type WeakSpot,
} from "./insights";
import { useItalianVoice } from "./speech";

type Start = (c: SessionConfig) => void;

// ------------------------------------------------------------ start

export function StartScreen({ onStart }: { onStart: Start }) {
  const app = useApp();
  const { course, stats, settings } = app;
  const sections = course.sectionNumbers();
  const [scope, setScope] = useState<Scope>(() =>
    app.lastChoice.scope === "all" || sections.includes(app.lastChoice.scope) ? app.lastChoice.scope : "all",
  );
  const [mode, setMode] = useState<Mode>(app.lastChoice.mode);
  const ids = useMemo(() => scopeItems(course, scope, mode, stats), [course, scope, mode, stats]);
  const due = dueCount(ids, stats);
  const weak = useMemo(() => weakSpots(course, stats).slice(0, 3), [course, stats]);

  const start = () => {
    app.setLastChoice({ scope, mode });
    onStart({ scope, mode });
  };

  return (
    <div className="screen">
      <h1>Тренировка</h1>
      <p className="muted">
        Пройдено в Duolingo: {course.passedUnits.length} {plural(course.passedUnits.length, "юнит", "юнита", "юнитов")},{" "}
        {course.words.length} {plural(course.words.length, "слово", "слова", "слов")}, {course.sentences.length} фраз для перевода.
      </p>

      <h2 className="step">1 · Секция</h2>
      <div className="chips" role="radiogroup">
        {sections.map((n) => {
          const units = course.scopeUnits(n);
          return (
            <button key={n} role="radio" aria-checked={scope === n} className={`chip ${scope === n ? "on" : ""}`} onClick={() => setScope(n)}>
              {course.scopeLabel(n)}
              <span className="muted small"> · юниты {units[0]}–{units[units.length - 1]}</span>
            </button>
          );
        })}
        <button role="radio" aria-checked={scope === "all"} className={`chip ${scope === "all" ? "on" : ""}`} onClick={() => setScope("all")}>
          Всё пройденное
        </button>
      </div>

      <h2 className="step">2 · Режим</h2>
      <div className="modes" role="radiogroup">
        {MODES.map((m) => (
          <button key={m} role="radio" aria-checked={mode === m} className={`mode-card ${mode === m ? "on" : ""}`} onClick={() => setMode(m)}>
            <b>{MODE_INFO[m].title}</b>
            <span>{MODE_INFO[m].trains}</span>
            <span className="muted small">{MODE_INFO[m].how}</span>
          </button>
        ))}
      </div>

      <button className="primary big" onClick={start}>
        Начать — {settings.sessionMinutes} {plural(settings.sessionMinutes, "минута", "минуты", "минут")}
      </button>
      <p className="muted small">
        Пора повторить: {due} · всего в выборе: {ids.length}
      </p>

      <h2>Хромает</h2>
      {weak.length === 0 ? (
        <p className="muted">Слабых мест пока нет — они появятся после первых ошибок.</p>
      ) : (
        <WeakList spots={weak} onStart={onStart} />
      )}
      {weak.length > 0 && (
        <a href="#/weak" className="small">
          Все слабые места →
        </a>
      )}
    </div>
  );
}

// ------------------------------------------------------------ weak spots

function WeakList({ spots, onStart }: { spots: WeakSpot[]; onStart: Start }) {
  const app = useApp();
  const train = (s: WeakSpot) => {
    if (s.focus.kind === "items" && s.id.startsWith("word:")) {
      // the place = weak words of this mode
      const ids = weakSpots(app.course, app.stats, (id) => id.startsWith("word:") && id.endsWith(`:${s.mode}`)).map((x) => x.id);
      onStart({ scope: "all", mode: s.mode, focus: { kind: "items", itemIds: ids }, focusLabel: "Слабые слова" });
      return;
    }
    if (s.focus.kind === "items" && s.id.startsWith("sent:")) {
      const ids = weakSpots(app.course, app.stats, (id) => id.startsWith("sent:")).map((x) => x.id);
      onStart({ scope: "all", mode: "translate", focus: { kind: "items", itemIds: ids }, focusLabel: "Слабые фразы" });
      return;
    }
    onStart({ scope: "all", mode: s.mode, focus: s.focus, focusLabel: s.label });
  };
  return (
    <ul className="weak-list">
      {spots.map((s) => (
        <li key={s.id}>
          <div>
            <b lang={s.id.startsWith("word:") ? "it" : undefined}>{s.label}</b>
            <div className="muted small">
              {s.kindLabel} · {s.errors} {plural(s.errors, "ошибка", "ошибки", "ошибок")} из {s.of}, последняя {relativeDay(s.lastAt)}
            </div>
          </div>
          <button className="secondary" onClick={() => train(s)}>
            Тренировать
          </button>
        </li>
      ))}
    </ul>
  );
}

export function WeakScreen({ onStart }: { onStart: Start }) {
  const app = useApp();
  const spots = useMemo(() => weakSpots(app.course, app.stats), [app.course, app.stats]);
  const groups: { title: string; filter: (s: WeakSpot) => boolean }[] = [
    { title: "Грамматика", filter: (s) => s.id.startsWith("gram:") },
    { title: "Темы в переводе", filter: (s) => s.id.startsWith("tag:") },
    { title: "Слова", filter: (s) => s.id.startsWith("word:") },
    { title: "Фразы", filter: (s) => s.id.startsWith("sent:") },
  ];
  return (
    <div className="screen">
      <h1>Хромает</h1>
      <p className="muted">
        Слова, правила и фразы, где последний ответ — ошибка или 2 ошибки в последних 5 попытках. Они чаще попадают в сессии.
      </p>
      {spots.length === 0 && <p>Пока пусто. Хорошая работа — или вы ещё не начинали 🙂</p>}
      {groups.map((g) => {
        const list = spots.filter(g.filter);
        if (!list.length) return null;
        return (
          <section key={g.title}>
            <h2>
              {g.title} <span className="muted small">· {list.length}</span>
            </h2>
            <WeakList spots={list} onStart={onStart} />
          </section>
        );
      })}
    </div>
  );
}

// ------------------------------------------------------------ summary

export function SummaryScreen({
  outcome,
  onAgain,
  onErrors,
  onChange,
}: {
  outcome: SessionOutcome;
  onAgain: () => void;
  onErrors: () => void;
  onChange: () => void;
}) {
  const app = useApp();
  const { record, results } = outcome;
  const firsts = record.firstOk + record.firstAlmost + record.firstWrong;
  const errors = results.filter((r) => r.outcome !== "ok");
  const uniqueErrors = errors.filter((r, i) => errors.findIndex((x) => x.origin === r.origin) === i);

  const weakest = useMemo(() => {
    const label = (r: (typeof results)[number]): string => {
      if (r.task.mode === "grammar") return ruleLabel(r.task.itemId);
      if (r.task.mode === "translate") return r.task.tags?.length ? tagTitle(r.task.tags[0]) : "перевод";
      return describeItem(app.course, r.task.itemId.split("|")[0])?.label ?? r.task.promptText;
    };
    if (errors.length) {
      const counts = new Map<string, number>();
      for (const r of errors) counts.set(label(r), (counts.get(label(r)) ?? 0) + 1);
      const [top] = [...counts.entries()].sort((a, b) => b[1] - a[1]);
      return `${top[0]} — ${top[1]} ${plural(top[1], "ошибка", "ошибки", "ошибок")}`;
    }
    if (!results.length) return null;
    const times = new Map<string, number[]>();
    for (const r of results) times.set(label(r), [...(times.get(label(r)) ?? []), r.ms]);
    const [slow] = [...times.entries()]
      .map(([k, v]) => [k, v.reduce((a, b) => a + b, 0) / v.length] as const)
      .sort((a, b) => b[1] - a[1]);
    return `дольше всего думали над: ${slow[0]} (${Math.round(slow[1] / 1000)} с)`;
  }, [app.course, errors, results]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter") {
        e.preventDefault();
        onAgain();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onAgain]);

  return (
    <div className="screen">
      <h1>Итог</h1>
      <div className="stats-row">
        <div className="stat">
          <b>
            {record.firstOk} из {firsts}
          </b>
          <span className="muted small">верно с первой попытки</span>
        </div>
        <div className="stat">
          <b>{formatDuration(record.durationMs)}</b>
          <span className="muted small">длилась сессия</span>
        </div>
        <div className="stat">
          <b>{record.answered}</b>
          <span className="muted small">ответов с повторами</span>
        </div>
      </div>
      {weakest && (
        <p>
          <b>Самое слабое место:</b> {weakest}
        </p>
      )}
      {uniqueErrors.length > 0 && (
        <>
          <h2>Ошибки</h2>
          <ul className="errors">
            {uniqueErrors.map((r) => (
              <li key={r.origin}>
                <div>{r.task.kind === "match" ? "Пары" : r.task.promptText}</div>
                <div>
                  <b className="right" lang="it">
                    {r.task.kind === "input" && r.task.fullText && r.task.mode === "grammar" ? r.task.fullText : r.task.answerText}
                  </b>
                  {r.answer && (
                    <span className="muted small">
                      {" "}
                      · ваш ответ: <s lang="it">{r.answer}</s>
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="actions wrap">
        <button className="primary" onClick={onAgain}>
          Ещё {app.settings.sessionMinutes} {plural(app.settings.sessionMinutes, "минута", "минуты", "минут")} ↵
        </button>
        {errors.length > 0 && (
          <button className="secondary" onClick={onErrors}>
            Только ошибки
          </button>
        )}
        <button className="secondary" onClick={onChange}>
          Сменить режим
        </button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------ progress

function startOfWeek(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  const day = (x.getDay() + 6) % 7;
  x.setDate(x.getDate() - day);
  return x;
}

export function ProgressScreen() {
  const app = useApp();
  const { course, stats, sessions } = app;
  const [log, setLog] = useState<LogEntry[] | null>(null);
  useEffect(() => {
    void loadLog().then(setLog);
  }, [sessions.length]);

  const weeks = useMemo(() => {
    if (!log) return [];
    const map = new Map<string, number[]>();
    for (const e of log) {
      if (e.mode !== "translate" || e.answer === "(вслух)") continue;
      const k = startOfWeek(new Date(e.ts)).toISOString();
      map.set(k, [...(map.get(k) ?? []), e.ms]);
    }
    return [...map.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(-12)
      .map(([k, v]) => ({ week: new Date(k), avg: v.reduce((a, b) => a + b, 0) / v.length, n: v.length }));
  }, [log]);
  const maxAvg = Math.max(1, ...weeks.map((w) => w.avg));

  const rows = [...course.sectionNumbers(), "all" as const].map((scope) => {
    const vocab = tally(scopeItems(course, scope, "vocab", stats), stats);
    const recall = tally(scopeItems(course, scope, "recall", stats), stats);
    const gram = tally(grammarIds(course, scope), stats);
    const phrases = tally(scopeItems(course, scope, "translate", stats), stats);
    return { scope, vocab, recall, gram, phrases };
  });
  const cell = (t: { total: number; learned: number; inWork: number }) => (
    <td>
      <b>{t.learned}</b> <span className="muted">/ {t.total}</span>
      <div className="mini-bar" title={`выучено ${t.learned}, в работе ${t.inWork}`}>
        <span className="l" style={{ width: `${(t.learned / Math.max(1, t.total)) * 100}%` }} />
        <span className="w" style={{ width: `${(t.inWork / Math.max(1, t.total)) * 100}%` }} />
      </div>
      <span className="muted small">в работе {t.inWork}</span>
    </td>
  );
  const weakCount = weakSpots(course, stats).length;
  const visibleSessions = sessions.filter((s) => s.answered > 0).slice(0, 20);

  return (
    <div className="screen">
      <h1>Прогресс</h1>
      <p className="muted small">Выучено — 4 верных ответа подряд с перерывами, последний быстрый (уровень 5).</p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Секция</th>
              <th>Слова: узнавание</th>
              <th>Слова: recall</th>
              <th>Правила</th>
              <th>Фразы</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={String(r.scope)}>
                <td className="nowrap">{course.scopeLabel(r.scope)}</td>
                {cell(r.vocab)}
                {cell(r.recall)}
                {cell(r.gram)}
                {cell(r.phrases)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2>Скорость перевода</h2>
      <p className="muted small">Среднее время на фразу по неделям — главный показатель скорости. Время падает — тренажёр работает.</p>
      {weeks.length === 0 ? (
        <p className="muted">Данных пока нет: сделайте сессию перевода.</p>
      ) : (
        <div className="bars" role="img" aria-label="Среднее время на фразу по неделям">
          {weeks.map((w) => (
            <div className="bar" key={w.week.toISOString()} title={`${w.n} ${plural(w.n, "фраза", "фразы", "фраз")}`}>
              <span className="v">{(w.avg / 1000).toFixed(1)} с</span>
              <div style={{ height: `${(w.avg / maxAvg) * 120}px` }} />
              <span className="muted small">{w.week.toLocaleDateString("ru-RU", { day: "numeric", month: "short" })}</span>
            </div>
          ))}
        </div>
      )}

      <h2>Хромает</h2>
      <p>
        {weakCount} {plural(weakCount, "слабое место", "слабых места", "слабых мест")} · <a href="#/weak">открыть список</a>
      </p>

      <h2>История сессий</h2>
      {visibleSessions.length === 0 ? (
        <p className="muted">Сессий пока не было.</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Когда</th>
                <th>Режим</th>
                <th>Секция</th>
                <th>Верно</th>
                <th>Длительность</th>
              </tr>
            </thead>
            <tbody>
              {visibleSessions.map((s) => (
                <tr key={s.id}>
                  <td className="nowrap">
                    {new Date(s.startedAt).toLocaleString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                  </td>
                  <td>{MODE_INFO[s.mode].title}</td>
                  <td>{s.focused ? "по слабому месту" : course.scopeLabel(s.scope)}</td>
                  <td className="nowrap">
                    {s.firstOk} / {s.firstOk + s.firstAlmost + s.firstWrong}
                  </td>
                  <td className="nowrap">{formatDuration(s.durationMs)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------ reference

export function ReferenceScreen({ onStart }: { onStart: Start }) {
  const { course } = useApp();
  return (
    <div className="screen">
      <h1>Справочник</h1>
      <p className="muted">
        Грамматические темы пройденных юнитов. «Тренировать тему» запускает грамматику по правилу, а если тема тренируется только в
        переводе — фразы её юнита.
      </p>
      {course.sectionNumbers().map((sec) => (
        <section key={sec}>
          <h2>{course.scopeLabel(sec)}</h2>
          {course.passedUnits
            .filter((u) => u.section === sec)
            .map((u) => (
              <details key={u.number} className="unit">
                <summary>
                  <span className="muted">Юнит {u.number}</span> · {u.title}
                  {u.status === "in_progress" && <span className="badge b-warn">текущий</span>}
                </summary>
                {(u.grammar ?? []).map((g, i) => {
                  const concept = conceptOfTopic(u.number, i, g);
                  return (
                    <div className="topic" key={i}>
                      <h3>
                        {g.topic_ru}{" "}
                        <span className={`badge ${g.source === "guidebook" ? "b-ok" : "b-muted"}`}>
                          {g.source === "guidebook" ? "гайдбук" : "по словам юнита"}
                        </span>
                      </h3>
                      <p>{g.rule_ru}</p>
                      {g.table && <RefTable table={g.table} />}
                      {g.examples.map((ex, j) => (
                        <div className="example" key={j}>
                          <div lang="it">
                            <b>{ex.it}</b>
                          </div>
                          <div className="muted small">
                            {ex.en} · {ex.ru}
                          </div>
                        </div>
                      ))}
                      <div className="actions wrap">
                        <button
                          className="secondary"
                          onClick={() =>
                            concept
                              ? onStart({
                                  scope: "all",
                                  mode: "grammar",
                                  focus: { kind: "concept", concept },
                                  focusLabel: CONCEPT_BY_ID.get(concept)!.title,
                                })
                              : onStart({ scope: "all", mode: "translate", focus: { kind: "unit", unit: u.number }, focusLabel: `Фразы юнита ${u.number}` })
                          }
                        >
                          Тренировать тему
                        </button>
                        {u.guidebook_url && (
                          <a href={u.guidebook_url} target="_blank" rel="noreferrer" className="small">
                            Гайдбук Duolingo ↗
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })}
              </details>
            ))}
        </section>
      ))}
    </div>
  );
}

// ------------------------------------------------------------ settings

function readJsonFile(file: File): Promise<unknown> {
  return file.text().then((t) => JSON.parse(t) as unknown);
}

function isCurriculum(x: unknown): x is Curriculum {
  const c = x as Curriculum;
  return !!c && Array.isArray(c.units) && Array.isArray(c.sections) && c.units.some((u) => Array.isArray(u.words) && u.words.length > 0);
}

function isSentences(x: unknown): x is Sentence[] {
  return Array.isArray(x) && x.every((s) => s && typeof s.id === "string" && typeof s.en === "string" && Array.isArray(s.it));
}

export function SettingsScreen() {
  const app = useApp();
  const voice = useItalianVoice();
  const s = app.settings;
  const [msg, setMsg] = useState<string | null>(null);
  const set = (patch: Partial<Settings>) => app.setSettings({ ...s, ...patch });
  const num = (v: string, min: number, max: number, fallback: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
  };

  const doExport = async () => {
    const data = await exportAll();
    const blob = new Blob([JSON.stringify(data)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `italiano-progress-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    setMsg(`Экспортировано: ${data.items.length} элементов, ${data.sessions.length} сессий.`);
  };

  const doImport = async (file: File) => {
    try {
      const data = await readJsonFile(file);
      if (!isExportFile(data)) throw new Error("Это не файл прогресса тренажёра.");
      if (!confirm(`Заменить текущий прогресс данными из файла (${data.items.length} элементов, ${data.sessions.length} сессий)?`)) return;
      await importAll(data);
      await app.reload();
      setMsg("Прогресс импортирован.");
    } catch (e) {
      setMsg(`Не удалось импортировать: ${(e as Error).message}`);
    }
  };

  const doCurriculum = async (file: File) => {
    try {
      const data = await readJsonFile(file);
      if (!isCurriculum(data)) throw new Error("В файле нет юнитов со словами.");
      await app.setCurriculum(data);
      setMsg(`Программа загружена: ${data.units.filter((u) => u.words?.length).length} юнитов со словами. Прогресс сохранён.`);
    } catch (e) {
      setMsg(`Не удалось загрузить программу: ${(e as Error).message}`);
    }
  };

  const doSentences = async (file: File) => {
    try {
      const data = await readJsonFile(file);
      if (!isSentences(data)) throw new Error("Ожидается массив фраз с полями id, en, it.");
      await app.setSentences(data);
      setMsg(`Банк фраз загружен: ${data.length} фраз.`);
    } catch (e) {
      setMsg(`Не удалось загрузить фразы: ${(e as Error).message}`);
    }
  };

  const doReset = async () => {
    if (!confirm("Удалить весь прогресс на этом устройстве? Отменить нельзя — сначала сделайте экспорт.")) return;
    await clearProgress();
    await app.reload();
    setMsg("Прогресс удалён.");
  };

  return (
    <div className="screen settings">
      <h1>Настройки</h1>
      {msg && <div className="banner">{msg}</div>}

      <h2>Тренировка</h2>
      <label className="row">
        <span>Длина сессии, минут</span>
        <input type="number" min={1} max={30} value={s.sessionMinutes} onChange={(e) => set({ sessionMinutes: num(e.target.value, 1, 30, 5) })} />
      </label>
      <label className="row">
        <span>Подсказка в active recall</span>
        <select value={s.hintLang} onChange={(e) => set({ hintLang: e.target.value as "en" | "ru" })}>
          <option value="en">на английском</option>
          <option value="ru">на русском</option>
        </select>
      </label>
      <label className="row">
        <span>
          Озвучка {voice ? "" : <span className="muted small">(итальянский голос в браузере не найден)</span>}
        </span>
        <input type="checkbox" checked={s.tts} onChange={(e) => set({ tts: e.target.checked })} />
      </label>
      <label className="row">
        <span>Строгие ударения (пропущенное ударение — ошибка, а не «почти»)</span>
        <input type="checkbox" checked={s.strictAccents} onChange={(e) => set({ strictAccents: e.target.checked })} />
      </label>

      <h2>Что считать «быстро»</h2>
      <label className="row">
        <span>Выбор из вариантов, с</span>
        <input type="number" min={1} max={60} value={s.fastChoiceSec} onChange={(e) => set({ fastChoiceSec: num(e.target.value, 1, 60, 4) })} />
      </label>
      <label className="row">
        <span>Слово или форма с клавиатуры, с</span>
        <input type="number" min={1} max={60} value={s.fastWordSec} onChange={(e) => set({ fastWordSec: num(e.target.value, 1, 60, 6) })} />
      </label>
      <label className="row">
        <span>Фраза: база, с</span>
        <input type="number" min={0} max={60} value={s.fastPhraseBaseSec} onChange={(e) => set({ fastPhraseBaseSec: num(e.target.value, 0, 60, 3) })} />
      </label>
      <label className="row">
        <span>Фраза: плюс на слово, с</span>
        <input
          type="number"
          min={0}
          max={30}
          value={s.fastPhrasePerWordSec}
          onChange={(e) => set({ fastPhrasePerWordSec: num(e.target.value, 0, 30, 2) })}
        />
      </label>
      <button className="link" onClick={() => app.setSettings({ ...DEFAULT_SETTINGS, hintLang: s.hintLang, tts: s.tts })}>
        Вернуть стандартные значения
      </button>

      <h2>Прогресс</h2>
      <p className="muted small">Прогресс хранится только в этом браузере. Экспорт — чтобы перенести его на другое устройство или не потерять.</p>
      <div className="actions wrap">
        <button className="secondary" onClick={doExport}>
          Экспортировать в файл
        </button>
        <label className="secondary file">
          Импортировать из файла
          <input type="file" accept="application/json,.json" onChange={(e) => e.target.files?.[0] && doImport(e.target.files[0])} />
        </label>
      </div>

      <h2>Программа курса</h2>
      <p className="muted small">
        {app.customCurriculum ? "Загружена своя программа." : "Встроенная программа"} · {app.course.passedUnits.length} юнитов,{" "}
        {app.course.words.length} слов, выгрузка от {String(app.course.curriculum.meta.extracted_at ?? "—")}. Прошли новые юниты — загрузите
        новый файл <code>italian_duolingo_curriculum.json</code>: прогресс сохранится.
      </p>
      <div className="actions wrap">
        <label className="secondary file">
          Загрузить программу
          <input type="file" accept="application/json,.json" onChange={(e) => e.target.files?.[0] && doCurriculum(e.target.files[0])} />
        </label>
        {app.customCurriculum && (
          <button className="link" onClick={() => app.setCurriculum(null)}>
            Вернуть встроенную
          </button>
        )}
      </div>
      <p className="muted small">
        Банк фраз: {app.customSentences ? "свой" : "встроенный"}, {app.course.sentences.length} фраз для пройденных юнитов.
      </p>
      <div className="actions wrap">
        <label className="secondary file">
          Загрузить sentences.json
          <input type="file" accept="application/json,.json" onChange={(e) => e.target.files?.[0] && doSentences(e.target.files[0])} />
        </label>
        {app.customSentences && (
          <button className="link" onClick={() => app.setSentences(null)}>
            Вернуть встроенный
          </button>
        )}
      </div>

      <h2>Опасная зона</h2>
      <button className="danger" onClick={doReset}>
        Удалить весь прогресс
      </button>
    </div>
  );
}
