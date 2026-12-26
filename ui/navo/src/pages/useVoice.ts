import { LOCALE } from "@navo/lib/language";
import { useEffect, useRef, useState } from "react";

interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

function recognizer(): (new () => Recognition) | undefined {
  if (typeof window === "undefined") return undefined;
  const scope = window as unknown as Record<string, new () => Recognition>;
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition;
}

/** Speech to text by the browser itself, added after what is already written. The mic button is absent where the browser cannot do it. */
export function useVoice(text: string, onText: (text: string) => void) {
  const [listening, setListening] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const current = useRef<Recognition | null>(null);
  useEffect(() => () => current.current?.abort(), []);

  const toggle = () => {
    if (listening) return current.current?.stop();
    const Recognizer = recognizer();
    if (!Recognizer) return;
    const recognition = new Recognizer();
    const before = text.trim();
    recognition.lang = LOCALE;
    recognition.interimResults = true;
    recognition.continuous = true;
    recognition.onresult = (event) => onText([before, ...Array.from(event.results, (result) => result[0]?.transcript.trim())].filter(Boolean).join(" "));
    recognition.onend = () => setListening(false);
    recognition.onerror = (event) => { if (event.error === "not-allowed") setBlocked(true); };
    current.current = recognition;
    setBlocked(false);
    setListening(true);
    recognition.start();
  };
  return { supported: !!recognizer(), listening, blocked, toggle };
}
