// Browser speech synthesis with an Italian voice (spec §9). Hidden when no Italian voice exists.
import { useEffect, useState } from "react";

function italianVoice(): SpeechSynthesisVoice | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  return voices.find((v) => v.lang === "it-IT") ?? voices.find((v) => v.lang.toLowerCase().startsWith("it")) ?? null;
}

export function useItalianVoice(): boolean {
  const [ok, setOk] = useState(() => !!italianVoice());
  useEffect(() => {
    if (!("speechSynthesis" in window)) return;
    const update = () => setOk(!!italianVoice());
    update();
    window.speechSynthesis.addEventListener("voiceschanged", update);
    return () => window.speechSynthesis.removeEventListener("voiceschanged", update);
  }, []);
  return ok;
}

export function speak(text: string) {
  const voice = italianVoice();
  if (!voice || !text) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.voice = voice;
  u.lang = voice.lang;
  u.rate = 0.95;
  window.speechSynthesis.speak(u);
}

export function stopSpeaking() {
  if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
}
