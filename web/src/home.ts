import { createContext, useCallback, useContext, useRef, useState } from "react";
import { call, mine, type Fail, type Opinion } from "./api";
import { inr } from "./format";
import type { PlanState } from "./plan";
import type { Session } from "./session";
import type { ChatState } from "./ui/Chat";

export type Reason = "taste" | "too_costly" | "too_slow" | "no_ingredients" | "other";
export const REASONS: [Reason, string][] = [["taste", "Not my taste"], ["too_costly", "Too costly"], ["too_slow", "Takes too long"], ["no_ingredients", "Can't get the ingredients"]];

/** What you said about dishes. It is only sent when you press a button for it. */
export function useOpinions(state: PlanState) {
  const [opinions, set] = useState<Record<string, Opinion> | null>(null), asked = useRef(false);
  const load = useCallback(() => {
    if (asked.current) return;
    asked.current = true;
    mine().then((m) => set((o) => ({ ...m.opinions, ...o })), () => { asked.current = false; });
  }, []);
  const tell = async (dish_id: string, kind: Opinion | "swap_out", reason?: Reason) => {
    try {
      await call("POST", "/feedback", { dish_id, kind, ...(reason && { reason }) });
      if (kind !== "swap_out") set((o) => ({ ...o, [dish_id]: kind }));
      return true;
    } catch (e) { state.setNote({ text: inr((e as Fail).message), tone: "problem" }); return false; }
  };
  return { opinions: opinions ?? {}, known: opinions !== null, load, tell, clear: () => set({}) };
}
type Home = { chat: ChatState; state: PlanState; session: Session; taste: ReturnType<typeof useOpinions> };
export const HomeContext = createContext<Home>(null!);
export const useHome = () => useContext(HomeContext);
