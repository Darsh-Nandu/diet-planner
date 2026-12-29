import type { Ahead, Item, Meal, Range } from "./api";

const whole = (n: number) => Math.round(n).toLocaleString("en-IN");
export const rupees = (n: number) => `₹${whole(n)}`;
/** Costs are always a range, because every price is an estimate. */
export const range = (c: { low: number; high: number }) => (Math.round(c.low) === Math.round(c.high) ? `about ${rupees(c.low)}` : `${rupees(c.low)} to ${rupees(c.high)}`);
/** The server writes "Rs 65". */
export const inr = (s: string) => s.replace(/\bRs\.?\s?(?=\d)/g, "₹");
export const about = (n: number | null | undefined, unit: string, step = 10) => (n == null ? "not known" : `about ${whole(Math.round(n / step) * step)} ${unit}`);

const HALF = (n: number) => { const w = Math.floor(n), h = n - w; return h === 0.5 ? `${w || ""}½` : String(Math.round(n * 10) / 10); };
const FIXED = new Set(["tbsp", "pav", "pesarattu", "large", "small", "halves"]);
const count = (word: string, n: number) => {
  if (FIXED.has(word)) return word;
  const one = word.replace(/(slices|pieces|glasses|cups|eggs|bowls|rotis|bhakris|parathas|theplas|idlis|dosas|chillas|adais|uttapams|dates|almonds)$/, (m) => (m === "glasses" ? "glass" : m.slice(0, -1)));
  return n > 1 ? (one.endsWith("ss") ? one + "es" : one + "s") : one;
};
/** "2 rotis" at half a serving is "1 roti". */
export const portion = (serving = "", servings = 1) =>
  serving.replace(/(\d+)((?: large| small)?) ([a-z]+)/g, (_m, n: string, size: string, word: string) => { const k = Number(n) * servings; return `${HALF(k)}${size} ${count(word, k)}`; });

const at = (iso: string) => new Date(iso + "T00:00:00");
const f = (o: Intl.DateTimeFormatOptions) => (iso: string) => new Intl.DateTimeFormat("en-IN", o).format(at(iso));
export const weekday = f({ weekday: "long" }), weekdayShort = f({ weekday: "short" }), dayMonth = f({ day: "numeric", month: "short" }), dayMonthLong = f({ day: "numeric", month: "long" }), dayNumber = f({ day: "numeric" });
export const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const today = () => isoDay(new Date());
export const addDays = (iso: string, n: number) => { const d = at(iso); d.setDate(d.getDate() + n); return isoDay(d); };
/** "28 December to 3 January", or "4 to 10 January" inside one month. */
export const span = (a: string, b: string, short = false) => {
  const day = short ? dayMonth : dayMonthLong;
  return a === b ? day(a) : a.slice(0, 7) === b.slice(0, 7) ? `${dayNumber(a)} to ${day(b)}` : `${day(a)} to ${day(b)}`;
};

export const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
export const list = (a: string[]) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}`);
const PLAIN: Record<string, string> = { tree_nut: "tree nuts", peanut: "peanuts", legume: "legumes", sulphite: "sulphites" };
export const allergens = (a: string[]) => list(a.map((x) => PLAIN[x] ?? x));

export const mealCost = (m: Meal) => m.items.reduce((s, i) => ({ low: s.low + (i.cost?.low ?? 0), high: s.high + (i.cost?.high ?? 0) }), { low: 0, high: 0 } as Pick<Range, "low" | "high">);
/** "8 hours of soaking", or for a batter "soaking and fermenting overnight". */
export const waiting = (a: Ahead) => (a.kind === "ferment" ? "soaking and fermenting overnight" : `${a.hours} ${a.hours === 1 ? "hour" : "hours"} of soaking`);
/** "Soak first" or "Ferment first", when part of a meal has to start hours before. */
export const early = (m: Meal) => { const a = m.items.filter((i) => !i.blocked && i.ahead).map((i) => i.ahead!.kind); return a.length ? `${a.includes("ferment") ? "Ferment" : "Soak"} first` : ""; };
/** An hour of the day the way people say it. */
export const clock = (h: number) => (h === 12 ? "noon" : `${h % 12 || 12} ${h < 12 ? "in the morning" : h < 16 ? "in the afternoon" : h < 20 ? "in the evening" : "at night"}`);
export const handsOn = (m: Meal) => m.items.reduce((s, i) => s + (i.active_minutes ?? 0), 0);
const RANK = ["onepot", "main", "breakfast", "snack", "staple", "veg", "side"];
export const byWeight = (items: Item[]) => [...items].sort((a, b) => RANK.indexOf(a.role ?? "main") - RANK.indexOf(b.role ?? "main"));

/** A round step for the squares, so the biggest number fits in `max` of them. */
export const squareStep = (top: number, max: number) => [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].find((s) => top / s <= max) ?? 2000;

/** Things sold by the litre. The planner counts a litre as a kilo. */
const LIQUID = new Set(["milk", "oil", "mustard_oil", "coconut_oil", "coconut_milk", "cream"]);
export const perUnit = (key: string) => (LIQUID.has(key) ? "a litre" : "a kilo");
const trim = (n: number) => String(Math.round(n * 100) / 100);
export const amount = (g: number, key = "") => (g >= 1000 ? `${trim(g / 1000)} ${LIQUID.has(key) ? "litres" : "kg"}`.replace(/^1 litres$/, "1 litre") : `${g < 10 ? trim(g) : Math.round(g)} ${LIQUID.has(key) ? "ml" : "g"}`);
export const feet = (cm: number) => { const i = Math.round(cm / 2.54); return `${Math.floor(i / 12)} ft ${i % 12} in`; };
/** "Whole wheat flour (atta)" is easier to scan with the part in brackets on its own. */
export const splitName = (n: string) => { const m = /^(.*?)\s*\((.+)\)$/.exec(n); return m ? [m[1], m[2]] as const : [n, ""] as const; };
