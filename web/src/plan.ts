import { useCallback, useEffect, useRef, useState } from "react";
import { call, Fail, newKey, type Edit, type Meal, type NewPlan, type Notice, type Plan, type Safety, type Settings, type SlotName, type Suggestion } from "./api";
import { addDays, inr, today } from "./format";
import { setStage } from "./path";

export type Phase = "opening" | "empty" | "ready" | "making" | "stopped" | "profile" | "unreachable";
export type Note = { text: string; tone?: "plain" | "problem"; undo?: boolean; retry?: () => void; swapped?: { dish: string; name: string } };
export type Clash = { message: string; suggestions: (Suggestion & { go?: () => void })[]; had?: number | null };
export const at = (day: number, slot: string) => `${day}-${slot}`;
export const isPast = (p: Plan, day: number) => p.days[day].date < today();
export const canChange = (p: Plan, day: number, m: Meal) => !m.locked && !m.eaten && !isPast(p, day);

export function usePlan() {
  const [plan, setPlan] = useState<Plan | null>(null);
  const [phase, setPhase] = useState<Phase>("opening");
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [note, setNote] = useState<Note | null>(null);
  const [clash, setClash] = useState<Clash | null>(null);
  const [stale, setStale] = useState(false);
  const [blocks, setBlocks] = useState<Notice[]>([]), [notices, setNotices] = useState<Notice[]>([]);
  const [asked, setAsked] = useState<NewPlan | null>(null);
  const working = useRef(false);

  const show = useCallback(async (p: Plan) => {
    if (!p.can_plan) {
      const t = await call<{ safety: { blocks: Notice[] } }>("GET", "/targets");
      setBlocks(t.safety.blocks);
      setPhase("stopped");
      return;
    }
    setPlan(p);
    setPhase("ready");
  }, []);

  const open = useCallback(async () => {
    setStale(false); setClash(null); setNote(null);
    try {
      const [last] = await call<{ id: string; updated: number }[]>("GET", "/plans").then((r) => r.sort((a, b) => b.updated - a.updated));
      if (last) return await show(await call<Plan>("GET", `/plans/${last.id}`));
      const t = await call<{ safety: Safety }>("GET", "/targets");
      setBlocks(t.safety.blocks); setNotices(t.safety.notices);
      setPhase(t.safety.can_plan ? "empty" : "stopped");
    } catch (e) {
      const f = e as Fail;
      if (f.code !== "signed_out") setPhase(f.code === "no_profile" ? "profile" : "unreachable");
    }
  }, [show]);
  useEffect(() => { void open(); }, [open]);
  /** Read the plan again without closing it, after something it depends on has changed. */
  const id = plan?.id;
  const refresh = useCallback(async () => { if (id) try { await show(await call<Plan>("GET", `/plans/${id}`)); } catch { /* the next change will say what is wrong */ } }, [id, show]);

  /** Send changes. Nothing on screen moves until the server says yes. */
  const edit = useCallback(async (edits: Edit[], o: { busy?: string[]; done?: string | ((p: Plan) => string); undo?: boolean; key?: string; swapped?: Note["swapped"] } = {}) => {
    if (!plan || working.current) return false;
    working.current = true;
    const key = o.key ?? newKey();
    setBusy(new Set(o.busy)); setNote(null); setClash(null);
    try {
      const now = await call<Plan>("POST", `/plans/${plan.id}/edits`, { version: plan.version, edits }, key);
      await show(now);
      if (o.done) setNote({ text: typeof o.done === "string" ? o.done : o.done(now), undo: o.undo !== false, swapped: o.swapped });
      return true;
    } catch (e) {
      const f = e as Fail;
      if (f.code === "stale") setStale(true);
      else if (f.code === "signed_out") return false;
      else if (f.code === "safety_block") { setBlocks(f.extra.blocks ?? [{ code: f.code, message: f.message }]); setPhase("stopped"); }
      else if (f.code === "conflict") {
        setClash({ message: inr(f.message), had: plan.settings.budget_per_day, suggestions: (f.extra.conflict?.suggestions ?? []).map((s) => ({
          ...s, text: inr(s.text),
          // The edit call can change these settings; the others need the user to do something first.
          go: s.value !== null && ["budget_per_day", "max_minutes", "variety", "protein_boost", "calorie_adjust"].includes(s.change) && s.active === undefined
            ? () => void edit([{ op: "set", setting: s.change, value: s.value! }, ...edits], o) : undefined,
        })) });
      } else {
        const again = ["offline", "busy", "planner_failed", "internal"].includes(f.code);
        setNote({ text: `${inr(f.message)}${f.code === "offline" ? " Your plan has not changed." : ""}`, tone: "problem", retry: again ? () => void edit(edits, { ...o, key }) : undefined });
      }
      return false;
    } finally {
      working.current = false;
      setBusy(new Set());
    }
  }, [plan, show]);

  /** Make a plan from scratch. The same key is used again on a retry, so a lost reply can't make two plans. */
  const make = useCallback(async (want: NewPlan, key = newKey()) => {
    if (working.current) return;
    working.current = true;
    const back: Phase = plan ? "ready" : "empty";
    setAsked(want); setClash(null); setNote(null); setPhase("making");
    try {
      const made = await call<Plan>("POST", "/plans", want, key);
      setStage(made.id, "check"); // a new plan starts with a look through it
      await show(made);
    } catch (e) {
      const f = e as Fail;
      setPhase(back);
      if (f.code === "safety_block") { setBlocks(f.extra.blocks ?? []); setPhase("stopped"); }
      else if (f.code === "conflict") {
        setClash({ message: inr(f.message), had: want.budget_per_day, suggestions: (f.extra.conflict?.suggestions ?? []).map((s) => ({
          ...s, text: inr(s.text),
          go: s.value === null ? undefined : () => void make({ ...want, [s.change]: s.value, ...(s.active !== undefined && { max_active_minutes_per_meal: s.active }) }),
        })) });
      } else setNote({ text: inr(f.extra.fields?.[0] ? `${f.message} ${f.extra.fields[0].problem}` : f.message), tone: "problem", retry: f.code === "invalid" ? undefined : () => void make(want, key) });
    } finally {
      working.current = false;
    }
  }, [plan, show]);

  return { plan, phase, busy, note, clash, stale, blocks, notices, asked, edit, make, open, refresh, setNote, setClash };
}
export type PlanState = ReturnType<typeof usePlan>;
export type Spot = { day: number; slot: SlotName };

/** The meals an edit may change, so their plates can show that they are being worked on. */
export const touched = (p: Plan, edits: Edit[]) =>
  edits.some((e) => ["set", "exclude", "pantry", "regenerate"].includes(e.op))
    ? p.days.flatMap((d) => d.meals.filter((m) => canChange(p, d.day, m)).map((m) => at(d.day, m.slot)))
    : edits.flatMap((e) => (e.op === "swap" ? [at(e.day, e.slot)] : []));
/** What has to start soaking or fermenting on this date, soonest first. A meal that is eaten or blocked needs nothing. */
export const toStart = (p: Plan, date = today()) =>
  p.days.flatMap((d) => d.meals.filter((m) => !m.eaten).flatMap((m) => m.items.filter((i) => !i.blocked && i.ahead?.day !== undefined && addDays(p.start, i.ahead.day) === date).map((i) => ({ dish: i.dish, name: i.name, ahead: i.ahead!, hour: i.ahead!.hour!, slot: m.slot, date: d.date }))))
    .sort((a, b) => a.hour - b.hour);
/** What a new plan keeps from the last one: time, variety and everything left out. */
export const carry = ({ max_minutes, max_active_minutes_per_meal, variety, snacks, protein_boost, calorie_adjust, taste_weight, exclude_ingredients, exclude_dishes }: Settings) =>
  ({ max_minutes, max_active_minutes_per_meal, variety, snacks, protein_boost, calorie_adjust, taste_weight, exclude_ingredients, exclude_dishes });

/** The one request that clears blocked dishes. The planner checks every meal at once, so it can't fix one
 *  while another is still wrong, and it takes at most 10 edits. Meals already eaten or on a day that has passed need no replacing. */
export function clearBlocked(p: Plan) {
  const bad = p.days.flatMap((d) => d.meals.filter((m) => m.items.some((i) => i.blocked)).map((m) => ({ day: d.day, slot: m.slot, eaten: m.eaten, locked: m.locked }))), can = bad.filter((b) => !b.eaten && !isPast(p, b.day));
  const each: Edit[] = [...can.filter((b) => b.locked).map(({ day, slot }) => ({ op: "unlock" as const, day, slot })), ...can.map(({ day, slot }) => ({ op: "swap" as const, day, slot }))];
  const all = each.length > 10, edits: Edit[] = all ? [{ op: "regenerate" }] : each;
  const label = all ? "Make new meals" : can.length === 1 ? "Replace this meal" : `Replace these ${can.length} meals`;
  return { bad, can, all, edits, label, opts: { busy: can.map((b) => at(b.day, b.slot)), done: all ? "New meals made. There is no blocked dish left to cook." : `Replaced ${can.length} ${can.length === 1 ? "meal" : "meals"}.` } };
}

/** Meals with food the person has since asked to leave out. Unlike a blocked dish this is a wish, so they choose: replace or keep. Locked meals stay. */
export function clearUnwanted(p: Plan) {
  const can = p.days.flatMap((d) => d.meals.filter((m) => canChange(p, d.day, m) && m.items.some((i) => i.unwanted?.length)).map((m) => ({ day: d.day, slot: m.slot, items: m.items.filter((i) => i.unwanted?.length) })));
  const foods = [...new Set(can.flatMap((c) => c.items.flatMap((i) => i.unwanted!)))], dishes = [...new Set(can.flatMap((c) => c.items.map((i) => i.name)))], all = can.length > 10, n = can.length;
  const edits: Edit[] = all ? [{ op: "regenerate" }] : can.map(({ day, slot }) => ({ op: "swap", day, slot }));
  return { can, foods, dishes, all, edits, label: all ? "Make new meals" : n === 1 ? "Replace this meal" : `Replace these ${n} meals`, sign: can.map((c) => at(c.day, c.slot)).join() + foods.join(),
    opts: { busy: all ? touched(p, edits) : can.map((c) => at(c.day, c.slot)), done: all ? "New meals made, without the food you left out." : `Replaced ${n} ${n === 1 ? "meal" : "meals"}.` } };
}
