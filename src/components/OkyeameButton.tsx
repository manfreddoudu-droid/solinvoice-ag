"use client";
import { useState } from "react";

const cache = new Map<string, string>();
export function OkyeameButton({ text, label = "Okyeame", compact = false }: { text: string; label?: string; compact?: boolean }) {
  const [state, setState] = useState<"idle" | "loading" | "playing">("idle");
  async function speak() {
    if (state === "loading") return;
    setState("loading");
    try {
      let url = cache.get(text);
      if (!url) {
        const response = await fetch("/api/okyeame", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) });
        if (!response.ok) throw new Error("Voice is not configured");
        url = URL.createObjectURL(await response.blob()); cache.set(text, url);
      }
      const audio = new Audio(url); audio.onended = () => setState("idle"); audio.onerror = () => { setState("idle"); fallback(); };
      await audio.play(); setState("playing");
    } catch { fallback(); }
  }
  function fallback() {
    if (typeof window !== "undefined" && "speechSynthesis" in window) { window.speechSynthesis.cancel(); const utterance = new SpeechSynthesisUtterance(text); utterance.onend = () => setState("idle"); window.speechSynthesis.speak(utterance); setState("playing"); }
    else setState("idle");
  }
  return <button className={`voice-button ${compact ? "voice-compact" : ""}`} onClick={speak} disabled={state === "loading"} aria-label={`${label}: ${state}`}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v18M7 7v10m10-10v10M3 10v4m18-4v4"/></svg>{state === "loading" ? "Preparing…" : state === "playing" ? "Speaking…" : label}</button>;
}
