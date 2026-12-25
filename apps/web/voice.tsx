import { useState, useEffect, useRef } from "react";
import { Mic, Volume2, Square } from "lucide-react";

type Recognition = {
  lang: string;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: (e: {
    results: ArrayLike<ArrayLike<{ transcript: string }>>;
  }) => void;
  onerror: (e: { error: string }) => void;
  onend: () => void;
};
type Browser = {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};
export function Voice({
  write,
  reply,
  disabled,
}: {
  write: (s: string) => void;
  reply?: string;
  disabled: boolean;
}) {
  const browser = window as Browser;
  const Engine = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
  const synth = window.speechSynthesis;
  const [lang, setLang] = useState("en-IN"),
    [note, status] = useState(""),
    [draft, set] = useState(""),
    [mode, change] = useState("");
  const current = useRef<Recognition | null>(null);
  const reading = useRef<SpeechSynthesisUtterance | null>(null);
  function cancel() {
    const r = current.current;
    current.current = null;
    r?.abort();
    if (reading.current) {
      reading.current = null;
      synth.cancel();
    }
    change("");
    set("");
    status("");
  }
  useEffect(() => {
    const hide = () => cancel();
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", hide);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", hide);
      cancel();
    };
  }, []);
  useEffect(() => {
    if (disabled) cancel();
  }, [disabled]);
  function listen() {
    if (!Engine || document.hidden) return;
    status("");
    set("");
    try {
      const r = new Engine();
      current.current = r;
      r.lang = lang;
      let heard = "";
      r.onresult = (e) => {
        if (current.current === r) {
          heard = Array.from(e.results, (x) => x[0]?.transcript)
            .join(" ")
            .trim()
            .slice(0, 1500);
          set(heard);
        }
      };
      r.onerror = (e) => {
        if (current.current === r) {
          cancel();
          status(
            e.error.includes("allowed")
              ? "Microphone blocked. Check site permissions or type."
              : "Couldn’t hear you. Try again or type.",
          );
        }
      };
      r.onend = () => {
        if (current.current === r) {
          current.current = null;
          change(heard ? "review" : "");
          if (!heard) status("No speech detected. Try again or type.");
        }
      };
      change("listen");
      r.start();
    } catch {
      cancel();
      status("Microphone unavailable. Type instead.");
    }
  }
  function speak() {
    if (!reply || document.hidden) return;
    status("");
    try {
      const utterance = new SpeechSynthesisUtterance(reply);
      reading.current = utterance;
      utterance.lang = lang;
      utterance.onend = () => {
        if (reading.current === utterance) {
          reading.current = null;
          change("");
        }
      };
      utterance.onerror = () => {
        if (reading.current === utterance) {
          cancel();
          status("Playback unavailable for this voice.");
        }
      };
      change("read");
      synth.speak(utterance);
    } catch {
      cancel();
      status("Playback unavailable.");
    }
  }
  return (
    <div className="voice">
      {mode === "review" ? (
        <>
          <input
            aria-label="Edit transcript"
            value={draft}
            maxLength={1500}
            onChange={(e) => set(e.target.value)}
          />
          <button
            disabled={!draft.trim()}
            onClick={() => {
              write(draft);
              cancel();
            }}
          >
            Use text
          </button>
        </>
      ) : mode === "listen" ? (
        <>
          <strong role="status">Listening…</strong>
          <button onClick={() => current.current?.stop()}>
            <Square />
            Stop
          </button>
        </>
      ) : mode === "read" ? (
        <button onClick={cancel}>
          <Square />
          Stop reading
        </button>
      ) : (
        <>
          <select
            aria-label="Speech language"
            value={lang}
            onChange={(e) => setLang(e.target.value)}
          >
            <option value="en-IN">English</option>
            <option value="hi-IN">हिन्दी</option>
          </select>
          {Engine ? (
            <button
              title="Your browser may process speech online"
              disabled={disabled}
              onClick={listen}
            >
              <Mic />
              Dictate
            </button>
          ) : (
            <small>Mic unavailable · type below</small>
          )}
          {synth && window.SpeechSynthesisUtterance ? (
            <button disabled={disabled || !reply} onClick={speak}>
              <Volume2 />
              Read aloud
            </button>
          ) : (
            <small>Audio unavailable</small>
          )}
        </>
      )}
      {(mode === "listen" || mode === "review") && (
        <button onClick={cancel}>Cancel</button>
      )}
      {note && <small role="status">{note}</small>}
    </div>
  );
}
