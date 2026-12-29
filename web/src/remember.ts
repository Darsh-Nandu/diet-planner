import { useSyncExternalStore } from "react";

/** Small notes kept on this device, such as how far you are with a plan. Every part of the page that reads one hears about a change. */
const heard = new Set<() => void>(), mem = new Map<string, string | null>();
export const recall = (k: string) => {
  if (!mem.has(k)) { let v: string | null = null; try { v = localStorage.getItem(k); } catch { /* private window */ } mem.set(k, v); }
  return mem.get(k) ?? null;
};
export function remember(k: string, v: string) {
  mem.set(k, v);
  try { localStorage.setItem(k, v); } catch { /* private window: it lasts until the page closes */ }
  heard.forEach((f) => f());
}
export const forgetNotes = () => mem.clear();
export const useRemembered = (k: string) => useSyncExternalStore((f) => (heard.add(f), () => heard.delete(f)), () => recall(k));
