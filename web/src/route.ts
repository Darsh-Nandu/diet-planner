import { useEffect, useMemo, useSyncExternalStore } from "react";

/** Pages live after the #, so the site can be served from anywhere without extra rules. */
export type Route = { page: string; id: string; q: URLSearchParams };
const parse = (hash: string): Route => { const [path, q = ""] = hash.replace(/^#\/?/, "").split("?"), [page = "", id = ""] = path.split("/"); return { page, id, q: new URLSearchParams(q) }; };
const listen = (f: () => void) => { addEventListener("hashchange", f); return () => removeEventListener("hashchange", f); };
const seen = new Map<string, number>();
let last = "", chosen = false, y = 0;
if (typeof window !== "undefined") {
  last = location.hash; history.scrollRestoration = "manual";
  addEventListener("scroll", () => { y = scrollY; }, { passive: true });
  addEventListener("click", (e) => { if ((e.target as Element).closest?.('a[href^="#/"]')) chosen = true; }, true);
  addEventListener("hashchange", () => { seen.set(last, y); last = location.hash; });
}
export const go = (to: string) => { chosen = true; location.hash = to; };
export function useRoute() {
  const hash = useSyncExternalStore(listen, () => location.hash);
  return useMemo(() => parse(hash), [hash]);
}
/** A new page starts at the top and takes the keyboard focus. Going back returns to where you were. */
export function useArrival() {
  const hash = useSyncExternalStore(listen, () => location.hash);
  useEffect(() => {
    const fresh = chosen;
    chosen = false;
    scrollTo(0, fresh ? 0 : seen.get(hash) ?? 0);
    if (fresh) { document.querySelector<HTMLElement>("main > :not([hidden])")?.focus({ preventScroll: true }); }
  }, [hash]);
}
