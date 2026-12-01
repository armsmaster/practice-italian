import { useCallback, useEffect, useState } from "react";
import { buildSession, type BuiltSession } from "../engine/session";
import { sessionSize } from "../engine/srs";
import { MODE_INFO } from "../engine/tasks";
import { loadLog } from "../store/db";
import { useApp } from "./AppContext";
import { ProgressScreen, ReferenceScreen, SettingsScreen, StartScreen, SummaryScreen, WeakScreen } from "./screens";
import { type SessionConfig, type SessionOutcome, SessionScreen } from "./Session";
import { useItalianVoice } from "./speech";

type Route = "start" | "weak" | "progress" | "reference" | "settings";
const ROUTES: { id: Route; label: string }[] = [
  { id: "start", label: "Тренировка" },
  { id: "weak", label: "Хромает" },
  { id: "progress", label: "Прогресс" },
  { id: "reference", label: "Справочник" },
  { id: "settings", label: "Настройки" },
];

function readRoute(): Route {
  const h = window.location.hash.replace(/^#\/?/, "");
  return (ROUTES.find((r) => r.id === h)?.id ?? "start") as Route;
}

export function App() {
  const app = useApp();
  const voice = useItalianVoice();
  const [route, setRoute] = useState<Route>(readRoute);
  const [active, setActive] = useState<{ config: SessionConfig; built: BuiltSession; key: number } | null>(null);
  const [summary, setSummary] = useState<SessionOutcome | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const onHash = () => {
      setRoute(readRoute());
      setSummary(null);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const start = useCallback(
    (config: SessionConfig) => {
      const recent = app.sessions
        .filter((s) => s.mode === config.mode && !s.focused && s.answered > 0)
        .slice(0, 3)
        .map((s) => ({ tasks: s.answered, durationMs: s.durationMs }));
      const size = sessionSize(config.mode, recent, app.settings, MODE_INFO[config.mode].startSize);
      const built = buildSession({
        course: app.course,
        scope: config.scope,
        mode: config.mode,
        size,
        stats: app.stats,
        now: new Date(),
        settings: app.settings,
        tts: voice && app.settings.tts,
        focus: config.focus,
      });
      if (!built.tasks.length) {
        setNotice("Для этого выбора пока нет заданий.");
        return;
      }
      setNotice(null);
      setSummary(null);
      setActive({ config, built, key: Date.now() });
      window.scrollTo(0, 0);
    },
    [app.course, app.sessions, app.settings, app.stats, voice],
  );

  const errorsOnly = useCallback(async () => {
    if (!summary) return;
    const { config } = summary;
    const today = new Date().toDateString();
    const log = await loadLog();
    const missed = log.filter(
      (e) => e.grade !== "ok" && e.mode === config.mode && new Date(e.ts).toDateString() === today && String(e.scope) === String(config.scope),
    );
    if (config.mode === "grammar") {
      const tasks = missed.map((e) => e.task).filter((t): t is NonNullable<typeof t> => !!t);
      const unique = tasks.filter((t, i) => tasks.findIndex((x) => x.promptText === t.promptText) === i);
      start({ ...config, focus: { kind: "tasks", tasks: unique }, focusLabel: "Только ошибки" });
    } else {
      const ids = [...new Set(missed.map((e) => e.itemId))];
      start({ ...config, focus: { kind: "items", itemIds: ids }, focusLabel: "Только ошибки" });
    }
  }, [start, summary]);

  if (active) {
    return (
      <div className="app">
        <main className="main">
          <SessionScreen
            key={active.key}
            config={active.config}
            built={active.built}
            onFinish={(o) => {
              setActive(null);
              if (o.record.answered > 0) setSummary(o);
              window.scrollTo(0, 0);
            }}
          />
        </main>
      </div>
    );
  }

  return (
    <div className="app">
      <header className="top">
        <a href="#/start" className="brand" onClick={() => setSummary(null)}>
          <span className="flag" aria-hidden>
            <i />
            <i />
            <i />
          </span>
          Italiano
        </a>
        <nav>
          {ROUTES.map((r) => (
            <a key={r.id} href={`#/${r.id}`} className={route === r.id && !summary ? "on" : ""} onClick={() => setSummary(null)}>
              {r.label}
            </a>
          ))}
        </nav>
      </header>
      <main className="main">
        {notice && <div className="banner">{notice}</div>}
        {summary ? (
          <SummaryScreen
            outcome={summary}
            onAgain={() => start({ scope: summary.config.scope, mode: summary.config.mode })}
            onErrors={() => void errorsOnly()}
            onChange={() => {
              setSummary(null);
              window.location.hash = "#/start";
            }}
          />
        ) : route === "weak" ? (
          <WeakScreen onStart={start} />
        ) : route === "progress" ? (
          <ProgressScreen />
        ) : route === "reference" ? (
          <ReferenceScreen onStart={start} />
        ) : route === "settings" ? (
          <SettingsScreen />
        ) : (
          <StartScreen onStart={start} />
        )}
      </main>
    </div>
  );
}
