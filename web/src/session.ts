import { useCallback, useEffect, useState } from "react";
import { call, onEnded, signIn } from "./api";
import { forgetNotes } from "./remember";

/** Made-up accounts, opened with ?as=<name>. Only the dev server has them. */
type Demo = Record<string, { token: string; label: string }>;
const KEY = "thali-session";
const boxes = () => { try { return [localStorage, sessionStorage]; } catch { return []; } };
const forget = () => boxes().forEach((b) => b.removeItem(KEY));
/** Shopping ticks, "keep these meals" and the step you are on stay on the device, so they go when you leave it. */
const tidy = () => { forgetNotes(); boxes().forEach((b) => Object.keys(b).filter((k) => /^thali-(bought|keep|stage)-|^thali-tips$/.test(k)).forEach((k) => b.removeItem(k))); };

export function useSession() {
  const [token, setToken] = useState<string | null | undefined>(undefined); // undefined while we look
  const [ended, setEnded] = useState(false), [gone, setGone] = useState(false);
  const q = new URLSearchParams(location.search), who = q.get("as");
  const use = useCallback((t: string | null) => { signIn(t ?? ""); setToken(t); }, []);
  useEffect(() => {
    const saved = boxes().map((b) => b.getItem(KEY)).find(Boolean) ?? null;
    if (!import.meta.env.DEV) return use(saved);
    void fetch("/__demo/accounts").then((r) => (r.ok ? r.json() : null), () => null).then((a: Demo | null) => use(who ? a?.[who]?.token ?? null : saved));
  }, [who, use]);
  const drop = useCallback(() => { forget(); if (location.search) history.replaceState(null, "", location.pathname + location.hash); use(null); }, [use]);
  useEffect(() => onEnded(() => { setEnded(true); location.hash = "#/signin"; drop(); }), [drop]);
  return {
    token, ended, gone, clash: import.meta.env.DEV && q.has("clash"),
    enter: (t: string, keep: boolean) => { forget(); boxes()[keep ? 0 : 1]?.setItem(KEY, t); setEnded(false); setGone(false); location.hash = "#/"; use(t); },
    /** Signing out also tells the server, but the page forgets you even if the server can't be reached. */
    leave: async (told = false) => { if (!told) await call("POST", "/auth/logout").catch(() => {}); setEnded(false); setGone(told); tidy(); location.hash = "#/"; drop(); },
  };
}
export type Session = ReturnType<typeof useSession>;
