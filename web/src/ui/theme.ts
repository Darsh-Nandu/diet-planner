import { useSyncExternalStore } from "react";
import { hangCloth } from "../art/cloth";
import type { Theme } from "../art/serve";

const root = typeof document === "undefined" ? ({ dataset: {} } as HTMLElement) : document.documentElement, heard = new Set<() => void>();
export const theme = () => (root.dataset.theme === "dark" ? "dark" : "light") as Theme;
export const useTheme = () => useSyncExternalStore((f) => (heard.add(f), () => heard.delete(f)), theme);
export function setTheme(t: Theme, keep = true) {
  root.dataset.theme = t;
  if (keep) try { localStorage.setItem("theme", t); } catch { /* private window */ }
  hangCloth(t, root);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", t === "dark" ? "#0d211f" : "#fafdf8");
  heard.forEach((f) => f());
}
export function startTheme() {
  let saved: string | null = null;
  try { saved = localStorage.getItem("theme"); } catch { /* private window */ }
  setTheme(saved === "dark" ? "dark" : "light", false);
}

/** The new light rolls down the page row by row, like a blind. */
export function switchTheme() {
  const next: Theme = theme() === "dark" ? "light" : "dark";
  const go = () => setTheme(next);
  if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) return go();
  const show = document.startViewTransition(go);
  // Turning the phone or resizing ends the sweep early, which is fine.
  for (const p of [show.ready, show.finished]) p.catch(() => {});
}
