import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { mistakeRule } from "../engine/attribution";
import { checkAnswer, type CheckResult } from "../engine/checker";
import type { Scope } from "../engine/course";
import { type BuiltSession, type Focus, SessionQueue, vocabTask } from "../engine/session";
import type { Outcome } from "../engine/srs";
import { type ChoiceTask, type InputTask, type MatchTask, MODE_INFO, type Mode, type Task } from "../engine/tasks";
import { capitalize, shuffle } from "../engine/text";
import type { SessionRecord } from "../store/db";
import { useApp } from "./AppContext";
import { speak, stopSpeaking, useItalianVoice } from "./speech";

export interface SessionConfig {
  scope: Scope;
  mode: Mode;
  focus?: Focus;
  focusLabel?: string;
}

export interface TaskResult {
  task: Task;
  origin: string;
  repeat: boolean;
  outcome: Outcome;
  ms: number;
  answer: string;
}

export interface SessionOutcome {
  config: SessionConfig;
  record: SessionRecord;
  results: TaskResult[];
}

const ACCENTS = ["à", "è", "é", "ì", "ò", "ù"];

interface Feedback {
  outcome: Outcome;
  ms: number;
  check?: CheckResult;
  chosen?: number;
  answer: string;
}

function seconds(ms: number): string {
  return `${Math.max(1, Math.round(ms / 1000))} с`;
}

export function SessionScreen({
  config,
  built,
  onFinish,
}: {
  config: SessionConfig;
  built: BuiltSession;
  onFinish: (o: SessionOutcome) => void;
}) {
  const app = useApp();
  const voice = useItalianVoice();
  const tts = voice && app.settings.tts;
  const queueRef = useRef(new SessionQueue(built.tasks, built.filler));
  const queue = queueRef.current;
  const [, force] = useState(0);
  const rerender = () => force((x) => x + 1);
  const results = useRef<TaskResult[]>([]);
  const failed = useRef(new Set<string>());
  const recordRef = useRef<SessionRecord>({
    id: `s${Date.now().toString(36)}`,
    mode: config.mode,
    scope: config.scope,
    focused: !!config.focus,
    startedAt: new Date().toISOString(),
    lastAt: new Date().toISOString(),
    planned: built.tasks.length,
    answered: 0,
    firstOk: 0,
    firstAlmost: 0,
    firstWrong: 0,
    durationMs: 0,
  });
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [aloud, setAloud] = useState(false);
  const startedAt = useRef(performance.now());

  const entry = queue.current;

  useEffect(() => {
    startedAt.current = performance.now();
  }, [entry?.task.uid]);

  const finish = useCallback(() => {
    onFinish({ config, record: recordRef.current, results: results.current });
  }, [config, onFinish]);

  useEffect(() => {
    if (!entry) finish();
  }, [entry, finish]);

  /** Save one answer (a whole task, or one pair of a match task). */
  const save = useCallback(
    async (task: Task, outcome: Outcome, ms: number, answer: string, check?: CheckResult, itemId?: string) => {
      const key = itemId ?? task.itemId;
      const wasFailed = failed.current.has(key);
      if (outcome !== "ok") failed.current.add(key);
      const rec = recordRef.current;
      rec.answered += 1;
      if (!entry!.repeat) {
        if (outcome === "ok") rec.firstOk += 1;
        else if (outcome === "almost") rec.firstAlmost += 1;
        else rec.firstWrong += 1;
      }
      rec.lastAt = new Date().toISOString();
      rec.durationMs = new Date(rec.lastAt).getTime() - new Date(rec.startedAt).getTime();
      await app.record({ task, itemId, outcome, ms, answer, check, failedInSession: wasFailed, session: { ...rec } });
    },
    [app, entry],
  );

  const submit = useCallback(
    (outcome: Outcome, answer: string, check?: CheckResult, chosen?: number) => {
      if (!entry || feedback) return;
      const ms = Math.round(performance.now() - startedAt.current);
      setFeedback({ outcome, ms, check, chosen, answer });
      results.current.push({ task: entry.task, origin: entry.origin, repeat: entry.repeat, outcome, ms, answer });
      if (outcome !== "ok") queue.miss();
      void save(entry.task, outcome, ms, answer, check);
      if (tts && entry.task.speakIt) speak(entry.task.speakIt);
    },
    [entry, feedback, queue, save, tts],
  );

  const next = useCallback(() => {
    setFeedback(null);
    queue.next();
    rerender();
  }, [queue]);

  /**
   * Sound on/off without leaving the session. Off: audio tasks are shown as text, 🔊 and auto-reading disappear.
   * Stored in settings (the same «Озвучка» switch), so the next sessions stay silent too.
   */
  const setSound = useCallback(
    (on: boolean) => {
      if (!on) {
        stopSpeaking();
        // time spent waiting for a sound that never played does not count
        if (!feedback) startedAt.current = performance.now();
      }
      app.setSettings({ ...app.settings, tts: on });
    },
    [app, feedback],
  );

  // Esc leaves the session (answers are already saved)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        finish();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [finish]);

  if (!entry) return null;
  const task = entry.task;
  const done = queue.index;
  const total = queue.total;

  return (
    <div className="session">
      <div className="session-top">
        <button className="link" onClick={finish} title="Esc">
          ✕ Выйти
        </button>
        <div className="progress-bar" aria-label={`Задание ${done + 1} из ${total}`}>
          <div style={{ width: `${(done / total) * 100}%` }} />
        </div>
        <span className="muted small nowrap">
          {done + 1} / {total}
        </span>
        {voice && (
          <button
            className="link sound-toggle"
            onClick={() => setSound(!app.settings.tts)}
            aria-pressed={!app.settings.tts}
            title={app.settings.tts ? "Выключить звук" : "Включить звук"}
          >
            {app.settings.tts ? "🔊" : "🔇"}
            <span className="label">{app.settings.tts ? " Звук" : " Без звука"}</span>
          </button>
        )}
      </div>
      <div className="session-meta muted small">
        {MODE_INFO[config.mode].title} · {config.focusLabel ?? app.course.scopeLabel(config.scope)}
        {entry.repeat && <span className="badge b-warn">повтор</span>}
      </div>

      {task.mode === "translate" && (
        <label className="aloud-toggle small">
          <input type="checkbox" checked={aloud} onChange={(e) => setAloud(e.target.checked)} disabled={!!feedback} /> Вслух
        </label>
      )}

      <div className="card task" key={task.uid}>
        {task.kind === "choice" && (
          <ChoiceView task={task} feedback={feedback} onAnswer={submit} tts={tts} onCantListen={() => setSound(false)} />
        )}
        {task.kind === "input" && !(task.mode === "translate" && aloud) && (
          <InputView task={task} feedback={feedback} onAnswer={submit} tts={tts} />
        )}
        {task.kind === "input" && task.mode === "translate" && aloud && (
          <AloudView task={task} feedback={feedback} onAnswer={submit} />
        )}
        {task.kind === "match" && (
          <MatchView
            task={task}
            onPair={(pairItem, outcome, ms) => {
              void save(task, outcome, ms, "", undefined, pairItem);
            }}
            onDone={(missed, ms) => {
              results.current.push({
                task,
                origin: entry.origin,
                repeat: entry.repeat,
                outcome: missed.length ? "wrong" : "ok",
                ms,
                answer: missed.join(", "),
              });
              // missed pairs come back later as single tasks
              for (const it of missed) {
                const w = app.course.wordById.get(it);
                if (w) {
                  const t = vocabTask(app.course, config.scope, w, "it2en", Math.random);
                  queue.miss(t, t.uid);
                }
              }
              setFeedback({ outcome: missed.length ? "wrong" : "ok", ms, answer: "" });
            }}
          />
        )}
        {feedback && <FeedbackView task={task} feedback={feedback} onNext={next} />}
      </div>
    </div>
  );
}

// ------------------------------------------------------------ feedback

function FeedbackView({ task, feedback, onNext }: { task: Task; feedback: Feedback; onNext: () => void }) {
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // focus «Дальше» so Enter moves on; delay avoids the Enter that submitted the answer
    const t = setTimeout(() => btn.current?.focus(), 30);
    return () => clearTimeout(t);
  }, []);
  const { outcome, check } = feedback;
  const label = outcome === "ok" ? "✓ Верно" : outcome === "almost" ? "≈ Почти" : "✗ Ошибка";
  const app = useApp();
  const translateRule =
    task.mode === "translate" && outcome === "wrong" && check && task.tags ? mistakeRule(app.course, task.tags, check) : undefined;
  const showRule = task.mode === "grammar" && outcome !== "ok";
  return (
    <div className={`verdict ${outcome}`}>
      <div className="verdict-head">
        <b>{label}</b>
        {outcome === "ok" && <span> · {seconds(feedback.ms)}</span>}
      </div>
      {check && outcome !== "ok" && check.user.length > 0 && (
        <div className="diff">
          <span className="k">Ваш ответ</span>
          <span lang="it">
            {check.user.map((t, i) => (
              <span key={i}>
                {i > 0 && !check.user[i - 1].text.endsWith("'") ? " " : ""}
                <span className={`tok ${t.mark}`}>{t.text}</span>
              </span>
            ))}
          </span>
          <span className="k">Правильно</span>
          <b className="right" lang="it">
            {check.expected.map((t, i) => (
              <span key={i}>
                {i > 0 && !check.expected[i - 1].text.endsWith("'") ? " " : ""}
                <span className={t.missing ? "tok missing" : t.wrong ? "tok fixed" : ""}>
                  {i === 0 && task.mode === "translate" ? capitalize(t.text) : t.text}
                </span>
              </span>
            ))}
          </b>
        </div>
      )}
      {(!check || check.user.length === 0) && outcome !== "ok" && task.kind !== "match" && (
        <div className="diff">
          <span className="k">Правильно</span>
          <b className="right" lang="it">
            {task.kind === "input" && task.fullText && task.mode === "grammar" ? task.fullText : task.answerText}
          </b>
        </div>
      )}
      {task.kind === "input" && task.mode === "grammar" && outcome === "ok" && task.fullText && (
        <div className="small muted" lang="it">
          {task.fullText}
        </div>
      )}
      {check && check.hints.length > 0 && <div className="small hints">{check.hints.join(" · ")}</div>}
      {showRule && task.why && <div className="small rule">{task.why}</div>}
      {translateRule && <div className="small rule">{translateRule}</div>}
      {showRule && task.table && <RefTable table={task.table} />}
      <button ref={btn} className="primary next" onClick={onNext}>
        Дальше ↵
      </button>
    </div>
  );
}

export function RefTable({ table }: { table: string[][] }) {
  const [head, ...rows] = table;
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            {head.map((h, i) => (
              <th key={i}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j} lang={/[а-яё]/i.test(c) ? "ru" : "it"}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SpeakButton({ text }: { text: string }) {
  return (
    <button className="speak" onClick={() => speak(text)} aria-label="Прослушать" title="Прослушать">
      🔊
    </button>
  );
}

// ------------------------------------------------------------ choice

function ChoiceView({
  task,
  feedback,
  onAnswer,
  tts,
  onCantListen,
}: {
  task: ChoiceTask;
  feedback: Feedback | null;
  onAnswer: (o: Outcome, answer: string, check?: CheckResult, chosen?: number) => void;
  tts: boolean;
  /** «Не могу слушать»: show the word as text and turn the sound off. */
  onCantListen: () => void;
}) {
  useEffect(() => {
    if (task.audio && tts) speak(task.prompt);
  }, [task, tts]);

  const choose = useCallback(
    (i: number) => {
      if (feedback) return;
      onAnswer(i === task.correct ? "ok" : "wrong", task.options[i], undefined, i);
    },
    [feedback, onAnswer, task],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (feedback) return;
      const n = Number(e.key);
      if (n >= 1 && n <= task.options.length) {
        e.preventDefault();
        choose(n - 1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [choose, feedback, task.options.length]);

  const listening = !!task.audio && tts;
  const showPrompt = !listening || !!feedback;
  return (
    <>
      <div className="hint">{listening ? task.hint : "Выберите перевод"}</div>
      <div className="prompt" lang={task.promptIt ? "it" : "en"}>
        {listening && <SpeakButton text={task.prompt} />}
        {showPrompt && <span>{task.prompt}</span>}
        {!task.audio && task.promptIt && tts && <SpeakButton text={task.prompt.replace(/_+/g, "")} />}
      </div>
      {listening && !feedback && (
        <button className="link cant-listen small" onClick={onCantListen}>
          Не могу слушать — показать текстом
        </button>
      )}
      <div className="options">
        {task.options.map((o, i) => {
          let cls = "opt";
          if (feedback) {
            if (i === task.correct) cls += " correct";
            else if (i === feedback.chosen) cls += " chosen-wrong";
          }
          return (
            <button key={i} className={cls} onClick={() => choose(i)} disabled={!!feedback} lang={task.optionsIt ? "it" : "en"}>
              <span className="num">{i + 1}</span> {o}
            </button>
          );
        })}
      </div>
    </>
  );
}

// ------------------------------------------------------------ input

function InputView({
  task,
  feedback,
  onAnswer,
  tts,
}: {
  task: InputTask;
  feedback: Feedback | null;
  onAnswer: (o: Outcome, answer: string, check?: CheckResult) => void;
  tts: boolean;
}) {
  const app = useApp();
  const [value, setValue] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const caret = useRef<number | null>(null);

  useEffect(() => {
    input.current?.focus();
  }, []);

  useLayoutEffect(() => {
    if (caret.current !== null && input.current) {
      input.current.setSelectionRange(caret.current, caret.current);
      caret.current = null;
    }
  }, [value]);

  const insert = (ch: string) => {
    const el = input.current;
    if (!el || feedback) return;
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const v = value.slice(0, start) + ch + value.slice(end);
    caret.current = start + ch.length;
    setValue(v);
    el.focus();
  };

  const check = () => {
    if (feedback) return;
    if (!value.trim()) {
      input.current?.focus();
      return;
    }
    const r = checkAnswer(value, task.accepted, {
      strictAccents: app.settings.strictAccents,
      nounAnswer: task.nounAnswer,
      isKnownForm: (t) => app.course.isKnownForm(t),
      personsOf: (t) => app.course.personsOf(t),
    });
    onAnswer(r.grade, value, r);
  };

  const dontKnow = () => {
    if (feedback) return;
    onAnswer("wrong", "");
  };

  return (
    <>
      <div className="hint">{task.hint}</div>
      <div className="prompt" lang={task.promptIt ? "it" : "en"}>
        <span>{task.prompt}</span>
        {task.promptIt && tts && <SpeakButton text={task.prompt.replace(/_+|\([^)]*\)|→ \?/g, "")} />}
      </div>
      {task.mode === "recall" && task.why && <div className="sub muted small">{task.why}</div>}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          check();
        }}
      >
        <input
          ref={input}
          className="answer"
          lang="it"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          readOnly={!!feedback}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          enterKeyHint="done"
          placeholder="по-итальянски"
        />
        <div className="accents" aria-label="Кнопки ударений">
          {ACCENTS.map((a) => (
            <button type="button" key={a} onMouseDown={(e) => e.preventDefault()} onClick={() => insert(a)} disabled={!!feedback}>
              {a}
            </button>
          ))}
        </div>
        {!feedback && (
          <div className="actions">
            <button type="submit" className="primary">
              Проверить ↵
            </button>
            <button type="button" className="secondary" onClick={dontKnow}>
              Не знаю
            </button>
          </div>
        )}
      </form>
    </>
  );
}

// ------------------------------------------------------------ aloud (translation)

function AloudView({
  task,
  feedback,
  onAnswer,
}: {
  task: InputTask;
  feedback: Feedback | null;
  onAnswer: (o: Outcome, answer: string) => void;
}) {
  const [shown, setShown] = useState(false);
  const shownAt = useRef(0);
  const show = useCallback(() => {
    shownAt.current = performance.now();
    setShown(true);
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (feedback) return;
      if (e.key === "Enter" && !shown) {
        e.preventDefault();
        show();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [feedback, shown, show]);
  return (
    <>
      <div className="hint">Скажите по-итальянски вслух</div>
      <div className="prompt">{task.prompt}</div>
      {!shown && (
        <div className="actions">
          <button className="primary" onClick={show}>
            Показать ответ ↵
          </button>
        </div>
      )}
      {shown && !feedback && (
        <>
          <div className="aloud-answer" lang="it">
            {task.accepted[0]}
          </div>
          <div className="actions">
            <button className="primary" onClick={() => onAnswer("ok", "(вслух)")}>
              Сказал верно
            </button>
            <button className="secondary" onClick={() => onAnswer("wrong", "(вслух)")}>
              Ошибся
            </button>
          </div>
        </>
      )}
    </>
  );
}

// ------------------------------------------------------------ match pairs

function MatchView({
  task,
  onPair,
  onDone,
}: {
  task: MatchTask;
  onPair: (itemId: string, outcome: Outcome, ms: number) => void;
  onDone: (missed: string[], ms: number) => void;
}) {
  const left = task.pairs;
  const right = useMemo(() => shuffle(task.pairs), [task]);
  const [selL, setSelL] = useState<string | null>(null);
  const [selR, setSelR] = useState<string | null>(null);
  const [matched, setMatched] = useState<Set<string>>(new Set());
  const [flash, setFlash] = useState<{ l: string; r: string } | null>(null);
  const missed = useRef(new Set<string>());
  const start = useRef(performance.now());
  const pairStart = useRef(performance.now());

  useEffect(() => {
    if (!selL || !selR) return;
    const ms = Math.round(performance.now() - pairStart.current);
    if (selL === selR) {
      const next = new Set(matched).add(selL);
      setMatched(next);
      onPair(selL, missed.current.has(selL) ? "wrong" : "ok", ms);
      pairStart.current = performance.now();
      if (next.size === left.length) {
        const missedWords = left.filter((p) => missed.current.has(p.itemId)).map((p) => p.it);
        onDone(missedWords, Math.round(performance.now() - start.current));
      }
    } else {
      missed.current.add(selL);
      missed.current.add(selR);
      setFlash({ l: selL, r: selR });
      setTimeout(() => setFlash(null), 450);
    }
    setSelL(null);
    setSelR(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selL, selR]);

  const cls = (id: string, side: "l" | "r") => {
    let c = "opt";
    if (matched.has(id)) c += " done";
    if ((side === "l" ? selL : selR) === id) c += " selected";
    if (flash && (side === "l" ? flash.l : flash.r) === id) c += " chosen-wrong";
    return c;
  };

  return (
    <>
      <div className="hint">{task.hint}</div>
      <div className="match">
        <div className="col">
          {left.map((p) => (
            <button key={p.itemId} lang="it" className={cls(p.itemId, "l")} disabled={matched.has(p.itemId)} onClick={() => setSelL(p.itemId)}>
              {p.it}
            </button>
          ))}
        </div>
        <div className="col">
          {right.map((p) => (
            <button key={p.itemId} className={cls(p.itemId, "r")} disabled={matched.has(p.itemId)} onClick={() => setSelR(p.itemId)}>
              {p.en}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}
