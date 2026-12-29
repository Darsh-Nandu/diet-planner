import { DINNERS } from "./ui/dinners";
import { Questions } from "./ui/Questions";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { known, parts } from "./art/dishes";
import { bit, food } from "./art/colours";
import type { Plan } from "./api";
import { addDays, amount, clock, feet, inr, portion, range, span, splitName, squareStep, today, waiting } from "./format";
import { drawn } from "./art/goods";
import { forPack, LEAST, MOST, packs, perKilo } from "./prices";
import { saidEaten } from "./ui/Used";
import { slotAt, stageOf, stepOf, upNext, whereNow } from "./path";
import { carry, clearBlocked, clearUnwanted, toStart, touched, type PlanState } from "./plan";
import { Answer, type Reply } from "./ui/Chat";

const rows = readFileSync(new URL("../../data/seed/dishes.txt", import.meta.url), "utf8").split("\n").filter((l) => l && !l.startsWith("#") && l.split("|").length > 8).map((l) => l.split("|"));

describe("art", () => {
  it("has a drawing for every dish in the catalogue", () => {
    expect(rows.length).toBeGreaterThan(150);
    expect(rows.map((r) => r[0]).filter((id) => !known(id))).toEqual([]);
  });
  it("only uses colours that exist", () => {
    const drawn = new Set(["makhanabit", "egghalf"]);
    for (const [id] of rows) for (const p of parts(id)) {
      if (p.kind !== "fruit") expect(() => food(p.food as never), id).not.toThrow();
      for (const [b] of p.bits) if (!drawn.has(b)) expect(() => bit(b as never), `${id} ${b}`).not.toThrow();
    }
  });
  it("draws as many breads as the serving says", () => {
    for (const r of rows) {
      const say = /^(\d) (?:\w+ )?(rotis|bhakris|parathas|theplas|idlis|dosas?|chillas|adais|pesarattu|uttapams|pieces|small piece)/.exec(r[4]);
      if (say) expect(parts(r[0])[0].n, r[0]).toBe(Number(say[1]));
    }
  });
});

describe("words and numbers", () => {
  it("turns servings into portions", () => {
    expect(portion("2 rotis", 0.5)).toBe("1 roti");
    expect(portion("2 rotis", 1.5)).toBe("3 rotis");
    expect(portion("1 bowl", 1.5)).toBe("1½ bowls");
    expect(portion("1 large bowl", 2)).toBe("2 large bowls");
    expect(portion("1 bowl", 0.5)).toBe("½ bowl");
    expect(portion("2 eggs, 2 slices", 1.5)).toBe("3 eggs, 3 slices");
    expect(portion("2 tbsp", 1)).toBe("2 tbsp");
    expect(portion("1 piece in gravy", 2)).toBe("2 pieces in gravy");
    expect(portion("1 large glass", 2)).toBe("2 large glasses");
    for (const r of rows) for (const s of [0.5, 1, 1.5, 2, 3]) expect(portion(r[4], s), r[4]).not.toMatch(/NaN|undefined/);
  });
  it("shows costs as ranges in rupees", () => {
    expect(range({ low: 6.9, high: 11.2 })).toBe("₹7 to ₹11");
    expect(range({ low: 3.1, high: 3.4 })).toBe("about ₹3");
    expect(inr("Raise the budget to about Rs 54 per person per day.")).toBe("Raise the budget to about ₹54 per person per day.");
  });
  it("names dates without dashes", () => {
    expect(span("2026-12-28", "2027-01-03")).toBe("28 December to 3 January");
    expect(span("2027-01-04", "2027-01-10")).toBe("4 to 10 January");
    expect(span("2027-01-04", "2027-01-04")).toBe("4 January");
  });
  it("keeps the squares within the row", () => { for (const n of [12, 53, 160, 480, 5000]) expect(n / squareStep(n, 16)).toBeLessThanOrEqual(16); });
});

describe("blocked dishes", () => {
  const make = (n: number, locked: number[] = [], eaten: number[] = [], over = 0) => ({ days: Array.from({ length: n }, (_, day) => ({ day, date: addDays(today(), day - over), meals: [{ slot: "lunch", locked: locked.includes(day), eaten: eaten.includes(day), items: [{ dish: "chole", name: "Chole", blocked: true }] }] })) }) as unknown as Plan;
  it("replaces them all in one request, unlocking first", () => {
    const { edits } = clearBlocked(make(3, [1], [2]));
    expect(edits).toEqual([{ op: "unlock", day: 1, slot: "lunch" }, { op: "swap", day: 0, slot: "lunch" }, { op: "swap", day: 1, slot: "lunch" }]);
  });
  it("has nothing to replace when every blocked meal was already eaten", () => {
    const { bad, can, edits } = clearBlocked(make(2, [], [0, 1]));
    expect([bad.length, can.length, edits.length]).toEqual([2, 0, 0]);
  });
  it("ignores days that have passed, but not today", () => {
    const { can, edits, label } = clearBlocked(make(3, [0], [], 1));
    expect(can.map((c) => c.day)).toEqual([1, 2]);
    expect(edits).toEqual([{ op: "swap", day: 1, slot: "lunch" }, { op: "swap", day: 2, slot: "lunch" }]);
    expect(label).toBe("Replace these 2 meals");
    expect(clearBlocked(make(2, [], [], 2)).can).toEqual([]);
  });
  it("makes new meals when there are more than ten changes", () => expect(clearBlocked(make(11)).edits).toEqual([{ op: "regenerate" }]));
});

describe("the way through a plan", () => {
  const make = (over: number, eaten: string[] = []) => ({ id: `p${over}${eaten.join("")}`, start: addDays(today(), -over), days: [0, 1, 2].map((day) => ({ day, date: addDays(today(), day - over), meals: ["breakfast", "lunch", "snack", "dinner"].map((slot) => ({ slot, eaten: day === over && eaten.includes(slot), locked: false, items: [] })) })) }) as unknown as Plan;
  it("goes from checking to shopping to cooking", () => {
    const p = make(0);
    expect([stageOf(p, null), stageOf(p, "shop"), stageOf(p, "cook")]).toEqual(["check", "shop", "cook"]);
    expect([stepOf("", "empty", "check", null), stepOf("plan", "empty", "check", null), stepOf("meals", "ready", "check", p), stepOf("shopping", "ready", "shop", p), stepOf("", "ready", "cook", p), stepOf("you", "ready", "check", p)]).toEqual([1, 2, 3, 4, 0, 0]);
  });
  it("goes straight to cooking once a plan has begun", () => expect([stageOf(make(1), null), stageOf(make(0, ["lunch"]), "check")]).toEqual(["cook", "cook"]));
  it("shows the next meal for the time of day and does not chase a missed one", () => {
    expect([8, 12, 16, 20].map(slotAt)).toEqual([0, 1, 2, 3]);
    expect(upNext(make(0).days[0], 1)?.slot).toBe("lunch");
    expect(upNext(make(0, ["lunch", "snack"]).days[0], 1)?.slot).toBe("dinner");
    expect(upNext(make(0, ["dinner"]).days[0], 3)).toBeNull();
  });
  it("knows a plan that has not begun and one that is over", () => expect([whereNow(make(0)), whereNow(make(-1)), whereNow(make(3))]).toEqual([{ day: 0, when: "now" }, { day: 0, when: "later" }, { day: 2, when: "over" }]));
});

describe("food left out after the plan was made", () => {
  const meal = (slot: string, unwanted: string[], more = {}) => ({ slot, locked: false, eaten: false, items: [{ dish: slot, name: `Dish ${slot}`, unwanted }], ...more });
  const make = (n: number, over = 0) => ({ days: Array.from({ length: n }, (_, day) => ({ day, date: addDays(today(), day - over), meals: [meal("lunch", ["Soya chunks"]), meal("snack", []), meal("dinner", ["Okra"], { locked: true })] })) }) as unknown as Plan;
  it("replaces only open meals that have it, on days still to come", () => {
    const { edits, foods, label } = clearUnwanted(make(3, 1));
    expect(edits).toEqual([{ op: "swap", day: 1, slot: "lunch" }, { op: "swap", day: 2, slot: "lunch" }]);
    expect([foods, label]).toEqual([["Soya chunks"], "Replace these 2 meals"]);
  });
  it("makes new meals when there are more than ten", () => expect(clearUnwanted(make(11)).edits).toEqual([{ op: "regenerate" }]));
});

describe("kitchen", () => {
  const keys = readFileSync(new URL("../../data/seed/ingredients.csv", import.meta.url), "utf8").split("\n").slice(1).filter((l) => l.trim() && !l.startsWith("#")).map((l) => l.split(",")[0].trim());
  it("has a drawing for every ingredient", () => {
    expect(keys.length).toBeGreaterThan(100);
    expect(keys.filter((k) => !drawn(k))).toEqual([]);
  });
  it("writes amounts the way people say them", () => {
    expect([amount(1600, "potato"), amount(700, "oil"), amount(1000, "milk"), amount(1.4, "salt")]).toEqual(["1.6 kg", "700 ml", "1 litre", "1.4 g"]);
    expect(feet(158)).toBe("5 ft 2 in");
    expect([splitName("Brinjal (baingan)"), splitName("Potato")]).toEqual([["Brinjal", "baingan"], ["Potato", ""]]);
  });
});

describe("edits", () => {
  const meal = (slot: string, more = {}) => ({ slot, locked: false, eaten: false, items: [], ...more });
  const plan = { start_date: "2999-01-01", days: [{ day: 0, meals: [meal("lunch"), meal("dinner", { locked: true })] }, { day: 1, meals: [meal("lunch", { eaten: true }), meal("dinner")] }] } as unknown as Plan;
  it("counts only the meals that can change", () => {
    expect(touched(plan, [{ op: "set" }] as never)).toEqual(["0-lunch", "1-dinner"]);
    expect(touched(plan, [{ op: "swap", day: 0, slot: "lunch" }] as never)).toEqual(["0-lunch"]);
  });
  it("keeps what you left out when a new plan is made", () => {
    const kept = carry({ exclude_ingredients: ["mushroom"], variety: "high", budget_per_day: 90 } as never);
    expect(kept).toMatchObject({ exclude_ingredients: ["mushroom"], variety: "high" });
    expect(kept).not.toHaveProperty("budget_per_day");
  });
});

describe("chat", () => {
  const state = { plan: { days: [] }, busy: new Set(), phase: "ready" } as unknown as PlanState, none = { confirm: async () => {}, undo: async () => {}, end: () => {}, setOpen: () => {} };
  const show = (p: Partial<Reply>, over?: string) => renderToStaticMarkup(createElement(Answer, { state, last: true, chat: none, turn: { id: 1, said: "", over, got:
    { reply: "The reply.", source: "model", done: [], undo: null, summary: ["Leave out Brinjal"], edits: [{ op: "exclude", ingredient: "brinjal" }], missed: [], dishes: [], link: null, ...p } } }));
  it("shows every part it could not use, before the button that says yes", () => {
    const page = show({ missed: ["zucchini", "less oil"] });
    for (const m of ["zucchini", "less oil"]) expect(page.indexOf(`<q>${m}</q>`)).toBeGreaterThan(0);
    expect(page.indexOf("less oil")).toBeLessThan(page.indexOf("Make this change"));
    expect(show({})).not.toContain("could not use");
  });
  it("says that meals have not changed, until someone says yes", () => {
    expect(show({})).toContain("have not changed yet");
    expect(show({}, "Left as it was.")).not.toContain("Make this change");
  });
  it("asks before it takes a protection away, and says so in plain words", () => {
    const ask = { edits: [], summary: [], confirm: { id: "abcdefgh", say: ["Remove milk from your allergies"] } };
    expect(show(ask)).toContain("Yes, change it"); expect(show(ask)).toContain("Remove milk from your allergies"); expect(show(ask)).not.toContain("</svg> Undo");
    expect(show(ask, "Left as it was.")).not.toContain("Yes, change it");
  });
  it("offers undo for what it saved, and never hides the words around it", () => {
    const page = show({ done: ["Added milk to your allergies"], undo: "abcdefgh", edits: [], summary: [] });
    for (const x of ["Added milk to your allergies", "The reply.", "Undo"]) expect(page).toContain(x);
    expect(show({ undo: "abcdefgh", edits: [], summary: [] }, "Undone.")).not.toContain("</svg> Undo");
  });
});

describe("first visit", () => {
  const page = renderToStaticMarkup(createElement(Questions));
  it("says plainly what the planner is not", () => {
    for (const t of ["drafted by AI", "has not checked them yet", "is a planning tool", "always read the label", "aged 18 and over"]) expect(page).toContain(t);
    expect(page).not.toMatch(/allergen-free|is safe/i);
  });
  it("practises only with real dishes", () => {
    expect(DINNERS.flatMap((x) => x.items.map((i) => i.dish)).filter((d) => !rows.some((r) => r[0].trim() === d))).toEqual([]);
  });
});

describe("eating a meal", () => {
  const plan = (from_pantry: unknown[]) => ({ days: [{ day: 0, meals: [{ slot: "lunch", from_pantry }] }] }) as unknown as Plan;
  it("mentions the kitchen only when something came off a shelf", () => {
    expect(saidEaten(plan([{ key: "rice", name: "Rice", grams: 80 }]), 0, "lunch")).toBe("Lunch marked as eaten. We took its food off your kitchen shelves.");
    expect(saidEaten(plan([]), 0, "lunch")).toBe("Lunch marked as eaten.");
  });
});

describe("your own prices", () => {
  it("turns a pack price into a kilo price and back to what was typed", () => {
    expect(perKilo(30, 250)).toBe(120);
    for (const key of ["egg", "rice", "milk"]) for (const p of packs(key, key === "milk")) for (const typed of [7, 35, 62.5, 199]) {
      const kilo = perKilo(typed, p.g);
      if (kilo >= LEAST && kilo <= MOST) expect(forPack(kilo, p.g)).toBeCloseTo(typed, 1);
    }
  });
  it("offers litres for liquids and a count for eggs", () => {
    expect(packs("milk", true).map((p) => p.name)).toContain("1 litre");
    expect(packs("egg", false)[1].name).toBe("12 eggs");
    expect(packs("rice", false).map((p) => p.name)).not.toContain("12 eggs");
  });
});

describe("soaking and fermenting", () => {
  const item = (dish: string, day: number, hour: number, more = {}) => ({ dish, name: dish, ahead: { kind: "soak", hours: 8, day, hour }, ...more });
  const plan = { start: "2027-01-04", days: [{ day: 0, date: "2027-01-04", meals: [{ slot: "dinner", items: [item("rajma", 0, 11)] }] },
    { day: 1, date: "2027-01-05", meals: [{ slot: "breakfast", items: [item("dosa", 0, 17), { dish: "banana", name: "banana", ahead: null }] }, { slot: "lunch", eaten: true, items: [item("chole", 0, 22)] }, { slot: "dinner", items: [item("lobia", 0, 9, { blocked: true })] }] }] } as unknown as Plan;
  it("lists what to begin today, soonest first, and leaves out eaten and blocked meals", () => {
    expect(toStart(plan, "2027-01-04").map((x) => x.dish)).toEqual(["rajma", "dosa"]);
    expect(toStart(plan, "2027-01-05")).toEqual([]);
  });
  it("covers the evening before a plan starts", () => {
    expect(toStart({ ...plan, days: [{ day: 0, date: "2027-01-04", meals: [{ slot: "breakfast", items: [item("idli", -1, 17)] }] }] } as unknown as Plan, "2027-01-03").map((x) => x.dish)).toEqual(["idli"]);
  });
  it("says hours and waits the way people do", () => {
    expect([9, 12, 14, 17, 22].map(clock)).toEqual(["9 in the morning", "noon", "2 in the afternoon", "5 in the evening", "10 at night"]);
    expect([waiting({ kind: "soak", hours: 1 }), waiting({ kind: "soak", hours: 8 }), waiting({ kind: "ferment", hours: 14 })]).toEqual(["1 hour of soaking", "8 hours of soaking", "soaking and fermenting overnight"]);
  });
});
