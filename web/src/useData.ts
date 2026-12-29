import { useCallback, useEffect, useRef, useState } from "react";
import type { Fail } from "./api";

/** Load something when a page opens. `again` retries, and `set` keeps the page in step after a change. */
export function useData<T>(get: () => Promise<T>, deps: unknown[]) {
  const [data, set] = useState<T | null>(null), [fail, setFail] = useState<Fail | null>(null), turn = useRef(0);
  const again = useCallback(() => {
    const me = ++turn.current;
    setFail(null);
    get().then((d) => { if (me === turn.current) set(d); }, (e) => { if (me === turn.current) setFail(e as Fail); });
  }, deps); // eslint-disable-line
  useEffect(() => { again(); return () => { turn.current++; }; }, [again]);
  return { data, fail, again, set };
}
