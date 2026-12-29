import { SLOTS, type Day, type Plan } from "./api";
import { today } from "./format";
import { recall, remember, useRemembered } from "./remember";

/** Every plan goes the same way round: kitchen, days and budget, check, shop, cook. The last three belong to a plan. */
export const STEPS = [["start", "Kitchen", "What is at home"], ["plan", "Days and budget", "How long, how much"], ["meals", "Check meals", "Swap what you don't like"], ["shopping", "Shop", "One list for everything"], ["", "Cook", "One meal at a time"]] as const;
export type Stage = "check" | "shop" | "cook";
const box = (id: string) => `thali-stage-${id}`;
export const setStage = (id: string, s: Stage) => remember(box(id), s);
/** How far you are is kept on the device. On another one, a plan that has begun is a plan you cook from. */
export function stageOf(p: Plan, saved = recall(box(p.id))): Stage {
  if (p.days.some((d) => d.meals.some((m) => m.eaten))) return "cook";
  return (saved as Stage | null) ?? (p.start < today() ? "cook" : "check");
}
export function useStage(p: Plan | null): Stage { const saved = useRemembered(box(p?.id ?? "")); return p ? stageOf(p, saved) : "check"; }

/** Where today falls in a plan. */
export function whereNow(p: Plan, date = today()): { day: number; when: "now" | "later" | "over" } {
  const day = p.days.findIndex((d) => d.date === date);
  return day >= 0 ? { day, when: "now" } : date < p.days[0].date ? { day: 0, when: "later" } : { day: p.days.length - 1, when: "over" };
}
/** The meal that comes next at this time of day. A meal you missed is not chased. */
export const slotAt = (hour = new Date().getHours()) => (hour < 10 ? 0 : hour < 15 ? 1 : hour < 18 ? 2 : 3);
export const upNext = (d: Day, from = slotAt()) => SLOTS.slice(from).map((s) => d.meals.find((m) => m.slot === s)).find((m) => m && !m.eaten) ?? null;
/** Which of the five steps to show, or 0 when the path would only be in the way. */
export function stepOf(page: string, phase: string, stage: Stage, plan: Plan | null) {
  if (phase === "empty") return page === "plan" ? 2 : page === "" || page === "start" ? 1 : 0;
  if (phase === "making") return ["", "plan", "meals"].includes(page) ? 2 : 0;
  if (phase !== "ready" || !plan) return 0;
  if (page === "start") return 1;
  if (page === "plan") return 2;
  return stage === "cook" || whereNow(plan).when === "over" || !["", "meals", "shopping"].includes(page) ? 0 : stage === "check" ? 3 : 4;
}
