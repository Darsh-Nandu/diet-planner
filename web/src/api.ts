export const SLOTS = ["breakfast", "lunch", "snack", "dinner"] as const; // the order of the day
export type SlotName = (typeof SLOTS)[number];
export type Range = { low: number; mid: number; high: number };
export type Nutrition = Record<"kcal" | "protein_g" | "carb_g" | "fat_g" | "fibre_g", number | null> & Partial<Record<"satfat_g" | "sodium_mg" | "added_sugar_g", number | null>>;
export type Micro = { average: number; minimum: number; goal: number; status: "ok" | "close" | "low" | "not known" };
export type Targets = { kcal: number; kcal_floor: number; maintenance_kcal: number; maintenance_range: [number, number]; source: string; goal: string; protein_g: number; protein_floor_g: number; fibre_g: number; fat_g_max: number; satfat_g_max: number; free_sugar_g_max: number; sodium_mg_max: number; notes: string[] };
/** Soaking or fermenting before the cooking time starts. In a plan it also says the latest day and hour to begin. */
export type Ahead = { kind: "soak" | "ferment"; hours: number; day?: number; hour?: number };
export type Item = {
  dish: string; name: string; blocked?: boolean; /** Food the person asked to leave out after this plan was made. */ unwanted?: string[]; role?: string; servings?: number; serving?: string; minutes?: number; active_minutes?: number; ahead?: Ahead | null;
  why?: string[]; cost?: Range; cost_incomplete?: string[]; may_contain?: string[]; allergens?: string[]; mixes_need_label_check?: boolean; nutrition?: Nutrition | null;
};
export type Meal = { slot: SlotName; items: Item[]; locked: boolean; eaten: boolean; /** What came off the kitchen shelves when it was eaten. */ from_pantry?: { key: string; name: string; grams: number }[] };
export type Day = { day: number; date: string; meals: Meal[]; cost: Range; unpriced: string[]; nutrition: Nutrition | null };
export type Settings = { days: number; start: string; budget_per_day: number | null; strict_budget: boolean; max_minutes: number; max_active_minutes_per_meal: number; variety: number; snacks: boolean; protein_boost: number; calorie_adjust: number; taste_weight: number; exclude_ingredients: string[]; exclude_dishes: string[] };
export type Plan = {
  id: string; version: number; start: string; settings: Settings; quality: string; days: Day[]; cost: Range & { note: string; prices_as_of: string };
  household: number; warnings: { day: number; slot: SlotName; message: string }[]; notes: string[]; numbers_hidden: boolean; can_plan: boolean; nutrition_note: string; /** Why these meals no longer suit the person, if they were made for weight loss and it has stopped. */ outdated?: string;
  targets?: Targets; micronutrients?: Record<string, Micro>;
};
export type SwapOption = { dish: string; name: string; servings: number; minutes: number; ahead?: Ahead | null; extra_cost: number; protein_g?: number };
export type Edit =
  | { op: "swap"; day: number; slot: SlotName; dish?: string; new_dish?: string }
  | { op: "lock" | "unlock" | "eaten"; day: number; slot: SlotName }
  | { op: "set"; setting: string; value: number }
  | { op: "exclude"; ingredient: string } | { op: "pantry"; ingredient: string; grams?: number | null }
  | { op: "regenerate" } | { op: "undo" };
export type Suggestion = { change: string; value: number | null; active?: number; text: string };
export type Notice = { code: string; message: string };
export type NewPlan = { days: number; budget_per_day: number | null; strict_budget: boolean; start?: string } & Partial<Omit<Settings, "days" | "budget_per_day" | "strict_budget" | "start">>;

export type YesNo = "yes" | "no" | "unknown";
export type Profile = {
  age: number; sex: "male" | "female"; height_cm: number; weight_kg: number; activity: "sedentary" | "light" | "moderate" | "heavy";
  goal: "maintain" | "lose" | "gain"; goal_weight_kg: number | null; rate_kg_week: number;
  pregnant: YesNo; breastfeeding: YesNo; eating_disorder_history: YesNo; conditions_answered: boolean; conditions: string[]; medicines: string[];
  doctor: { confirmed: boolean; approved_on: string | null; covers_weight_loss: boolean };
  allergies_answered: boolean; allergies: string[]; unlisted_allergies: string[]; diet: "vegan" | "vegetarian" | "eggetarian" | "nonveg";
  no_onion_garlic: boolean; no_root_vegetables: boolean; max_spice: number; regions: string[]; dislikes: string[]; household: number;
};
export type Safety = { can_plan: boolean; hide_numbers: boolean; blocks: Notice[]; notices: Notice[] };
export type Ingredient = { key: string; name: string; group: string; price_estimate: number | null };
export type Opinion = "like" | "dislike" | "favourite";
export type Belief = { topic: string; direction: "likes" | "avoids"; strength: number; liked: number; rated: number; confidence: number };
export type DishFull = {
  id: string; name: string; region: string; serving: string; minutes: number; active_minutes: number; ahead?: Ahead | null; spice: number; diet: string; ingredients: { name: string; grams: number }[]; method: string;
  allergens: string[]; may_contain: string[]; mixes_need_label_check: boolean; nutrition: Record<string, number | null> | null; notes: string[]; recipe_status: string;
};
export type Good = { key: string; name: string; grams: number; cost: number | null; price_from: "you" | "estimate" };
export type Shopping = { household: number; /** The first day the list covers. Null when the whole plan is over. */ from: string | null; to: string; groups: Record<string, Good[]>; already_at_home: string[]; no_price: string[]; /** Dishes left out of the list because they no longer fit the profile. */ blocked: { dish: string; name: string }[]; cost: Range; note: string };
export type Pantry = Record<string, number | null>;
export type Weigh = { day: string; weight_kg: number; intake_kcal: number | null };
export type Progress = { numbers_hidden: true; message: string } | {
  numbers_hidden?: undefined; weights: Weigh[]; adaptation: { days: number; points: number; used: boolean; rejected: number; estimate?: number; sd?: number };
  targets: Targets; forecast: { week: number; low: number; mid: number; high: number }[]; alerts: string[];
};

/** Anything that went wrong, in words the server chose or, when it could not be reached, in ours. */
export class Fail extends Error {
  constructor(public status: number, public code: string, message: string, public extra: { conflict?: { message: string; suggestions: Suggestion[]; requirements: string[]; proven?: boolean }; blocks?: Notice[]; fields?: { field: string; problem: string }[] } = {}) {
    super(message);
  }
}

let token = "", ended = () => {};
export const signIn = (t: string) => { token = t; };
/** Called when the server no longer knows this sign-in. */
export const onEnded = (f: () => void) => { ended = f; };
export const newKey = () => crypto.randomUUID();

export async function call<T>(method: string, path: string, body?: unknown, key?: string): Promise<T> {
  let r: Response;
  const photo = body instanceof Blob;
  try {
    r = await fetch("/api" + path, {
      method, body: body === undefined ? undefined : photo ? body : JSON.stringify(body),
      headers: { ...(token && { Authorization: `Bearer ${token}` }), ...(body !== undefined && { "Content-Type": photo ? body.type : "application/json" }), ...(key && { "Idempotency-Key": key }) },
    });
  } catch {
    throw new Fail(0, "offline", navigator.onLine ? "We can't reach the planner right now." : "You are offline.");
  }
  if (r.status === 204) return undefined as T;
  const data = await r.json().catch(() => null);
  if (r.ok && data !== null) return data as T;
  const e = data?.error;
  if (!e) throw new Fail(r.status, "offline", "We can't reach the planner right now.");
  const { code, message, ...extra } = e;
  if (code === "signed_out" && token) ended();
  throw new Fail(r.status, code, message, extra);
}

/** All 118 ingredients. They don't change while the page is open. */
let goods: Promise<Ingredient[]> | null = null;
export const ingredients = () => (goods ??= call<Ingredient[]>("GET", "/ingredients").catch((e) => { goods = null; throw e; }));

/** Something seen in a photo. More than one ingredient means they look the same. The box is left, top, right, bottom, from 0 to 1. */
export type Spotted = { ingredients: string[]; sure: boolean; box: [number, number, number, number] | null };
export const readPhoto = (photo: Blob) => call<{ found: Spotted[] }>("POST", "/pantry/photo", photo).then((r) => r.found);
/** Who reads photos here. `provider` is null when this server does it itself, and then nobody has to allow anything. */
export type Reader = { available: boolean; provider: string | null; allowed: boolean | null };
export const photoReader = () => call<Reader>("GET", "/pantry/photo");
export const allowPhotos = (allowed: boolean) => call<Reader>("PUT", "/pantry/photo", { allowed });

/** Saved prices and ratings can't be read back on their own, so they come from the account export. Saving prices replaces
 *  them all, which is why the old ones must be read first. */
export async function mine() {
  const x = await call<{ created: number; feedback: { dish_id: string; kind: string; age_days: number }[]; documents: { kind: string; key: string; data: unknown }[] }>("GET", "/me/export");
  const opinions: Record<string, Opinion> = {};
  for (const e of [...x.feedback].sort((a, b) => b.age_days - a.age_days)) if (["like", "dislike", "favourite"].includes(e.kind)) opinions[e.dish_id] = e.kind as Opinion;
  return { created: x.created, opinions, prices: (x.documents.find((d) => d.kind === "prices")?.data ?? {}) as Record<string, number> };
}
