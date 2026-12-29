import { useState } from "react";
import { SLOTS, type Day, type Micro, type Nutrition, type Plan, type SlotName, type Targets } from "../api";
import { about, byWeight, cap, dayMonth, inr, mealCost, range, rupees, squareStep, today, weekday, weekdayShort } from "../format";
import { useHome } from "../home";
import { Head } from "../ui/bits";
import { Glide } from "../ui/Meal";
import { useMedia } from "../ui/useMedia";
import { Weeks } from "./Meals";
import { NoPlan } from "./Shopping";

type Kind = "kcal" | "protein_g" | "fibre_g" | "cost";
const KINDS: Record<Kind, { name: string; unit: string; round: number; goal: (p: Plan) => number | null; line: string }> = {
  kcal: { name: "Energy", unit: "kcal", round: 10, goal: (p) => p.targets?.kcal ?? null, line: "You need" },
  protein_g: { name: "Protein", unit: "g", round: 1, goal: (p) => p.targets?.protein_g ?? null, line: "Aim for" },
  fibre_g: { name: "Fibre", unit: "g", round: 1, goal: (p) => p.targets?.fibre_g ?? null, line: "Aim for" },
  cost: { name: "Cost", unit: "", round: 1, goal: (p) => p.settings.budget_per_day, line: "Budget" },
};
/** What one meal gives. Null means at least one dish has no figure. */
const gives = (d: Day, slot: SlotName, k: Exclude<Kind, "cost">) => { const m = d.meals.find((x) => x.slot === slot); return m ? m.items.reduce<number | null>((s, i) => (s === null || i.nutrition?.[k] == null ? null : s + i.nutrition[k]!), 0) : 0; };
const total = (d: Day, k: Kind) => (k === "cost" ? d.cost.high : d.nutrition?.[k] ?? null);

export function Charts() {
  const { state } = useHome();
  return state.phase === "ready" && state.plan ? <Sheets key={state.plan.id} plan={state.plan} /> : <NoPlan what="your charts" />;
}
function Sheets({ plan }: { plan: Plan }) {
  const now = Math.max(0, plan.days.findIndex((d) => d.date === today())), phone = useMedia("(max-width: 639px)");
  const [kind, setKind] = useState<Kind>(plan.numbers_hidden ? "cost" : "kcal"), [week, setWeek] = useState(Math.floor(now / 7)), [day, setDay] = useState(now), [peek, setPeek] = useState<number | null>(null), [table, setTable] = useState(false), [whole, setWhole] = useState(true);
  const ROW = phone ? 4 : 5; // squares side by side in one day
  const days = plan.days.slice(week * 7, week * 7 + 7), K = KINDS[kind], goal = K.goal(plan), top = Math.max(goal ?? 0, ...plan.days.map((d) => total(d, kind) ?? 0)), step = squareStep(top, 60), rows = Math.ceil(top / step / ROW) + 1, shown = plan.days[peek ?? day], n = plan.days.length;
  const pick = (w: number) => { setWeek(w); setDay(w * 7); };
  const word = (d: Day) => (kind === "cost" ? range(d.cost) : about(total(d, kind), K.unit, K.round));
  return (
    <>
      <Head title={plan.numbers_hidden ? "What it costs" : "Food and cost"} lead={plan.numbers_hidden ? "This page shows cost only. All figures are estimates." : "Everything here is an estimate for one person. Use it to compare days, not as an exact count."} />
      {!plan.numbers_hidden && <div className="tools"><div className="frame" role="group" aria-label="What to show">{(Object.keys(KINDS) as Kind[]).map((k) => <button key={k} type="button" className="tool" aria-pressed={k === kind} onClick={() => setKind(k)}>{KINDS[k].name}</button>)}</div></div>}
      {n > 7 && <Weeks n={Math.ceil(n / 7)} week={week} setWeek={pick} phone={phone} starts={plan.start} days={n} />}
      <section className="frame chart" aria-label={`${K.name} for each day`}>
        <div className="legend">
          {kind === "cost" ? <><span><i data-k="low" /> low estimate</span><span><i data-k="high" /> up to the high one</span></> : SLOTS.filter((s) => plan.days.some((d) => d.meals.some((m) => m.slot === s))).map((s) => <span key={s}><i data-slot={s} /> {cap(s)}</span>)}
          <span className="legend-step">1 square is {kind === "cost" ? rupees(step) : `${step} ${K.unit}`}</span>
        </div>
        <div className="plot" style={{ "--rows": rows, "--n": days.length, "--per": ROW } as React.CSSProperties} onMouseLeave={() => setPeek(null)}>
          {goal !== null && <p className="goal" style={{ "--at": goal / step / ROW } as React.CSSProperties}><span>{K.line} {kind === "cost" ? rupees(goal) : about(goal, K.unit, K.round)}</span></p>}
          {days.map((d) => <button key={d.day} type="button" className="col" aria-pressed={d.day === day} aria-label={`${weekday(d.date)} ${dayMonth(d.date)}: ${word(d)}`} onClick={() => setDay(d.day)} onMouseEnter={() => setPeek(d.day)} onFocus={() => setPeek(d.day)} onBlur={() => setPeek(null)}>
            <Block d={d} kind={kind} step={step} />
            <b>{phone ? weekdayShort(d.date) : weekday(d.date)}</b><small>{total(d, kind) === null ? "not known" : kind === "cost" ? (phone ? rupees(d.cost.mid) : range(d.cost)) : `${Math.round(total(d, kind)! / K.round) * K.round}`.replace(/\B(?=(\d{3})+$)/, ",")}</small>
          </button>)}
        </div>
        <DayRow d={shown} kind={kind} say={word(shown)} />
        <button type="button" className="btn" aria-expanded={table} onClick={() => setTable(!table)}>{table ? "Hide the table" : "Show as a table"}</button>
        <Glide open={table}><div className="scroll" tabIndex={0} role="region" aria-label="Table"><Table days={days} plan={plan} /></div></Glide>
      </section>
      {!plan.numbers_hidden && plan.targets && <Aims plan={plan} day={plan.days[day]} whole={whole} setWhole={setWhole} t={plan.targets} />}
      {!plan.numbers_hidden && plan.micronutrients && <Micros all={plan.micronutrients} n={n} />}
      <footer className="foot"><div className="frame"><p>{inr(plan.cost.note)}</p>{!plan.numbers_hidden && <p>{plan.nutrition_note} This is not medical advice.</p>}</div></footer>
    </>
  );
}
/** One day as a block of squares, filled from the bottom and coloured by meal. */
function Block({ d, kind, step }: { d: Day; kind: Kind; step: number }) {
  const cells: string[] = [];
  if (kind === "cost") { const lo = Math.round(d.cost.low / step), hi = Math.round(d.cost.high / step); for (let i = 0; i < hi; i++) cells.push(i < lo ? "low" : "high"); }
  else { let sum = 0; for (const s of SLOTS) { sum += gives(d, s, kind) ?? 0; while (cells.length < Math.round(sum / step)) cells.push(s); } }
  return <span aria-hidden className="block-sq">{cells.map((c, i) => <i key={i} {...(kind === "cost" ? { "data-k": c } : { "data-slot": c })} />)}</span>;
}
function DayRow({ d, kind, say }: { d: Day; kind: Kind; say: string }) {
  const K = KINDS[kind];
  return (
    <div className="dayrow">
      <h2>{weekday(d.date)} <small>{dayMonth(d.date)}, {say}</small></h2>
      <ul>{SLOTS.flatMap((s) => d.meals.filter((m) => m.slot === s)).map((m) => <li key={m.slot}><span><i {...(kind === "cost" ? {} : { "data-slot": m.slot })} /> {cap(m.slot)}</span><b>{m.items.some((i) => i.blocked) ? "blocked" : kind === "cost" ? range(mealCost(m)) : about(gives(d, m.slot, kind), K.unit, K.round)}</b><small>{byWeight(m.items).map((i) => i.name).join(", ")}</small></li>)}</ul>
    </div>
  );
}
function Table({ days, plan }: { days: Day[]; plan: Plan }) {
  const cols = (plan.numbers_hidden ? ["cost"] : ["kcal", "protein_g", "fibre_g", "cost"]) as Kind[];
  const goal = (k: Kind) => { const g = KINDS[k].goal(plan); return g === null ? "none" : k === "cost" ? rupees(g) : about(g, KINDS[k].unit, KINDS[k].round); };
  return (
    <table className="table-plain"><thead><tr><th scope="col">Day</th>{cols.map((k) => <th key={k} scope="col">{KINDS[k].name}</th>)}</tr></thead>
      <tbody>{days.map((d) => <tr key={d.day}><th scope="row">{weekdayShort(d.date)} {dayMonth(d.date)}</th>{cols.map((k) => <td key={k}>{k === "cost" ? range(d.cost) : about(total(d, k), KINDS[k].unit, KINDS[k].round)}</td>)}</tr>)}</tbody>
      <tfoot><tr><th scope="row">{plan.numbers_hidden ? "Budget" : "Aim or budget"}</th>{cols.map((k) => <td key={k}>{goal(k)}</td>)}</tr></tfoot></table>
  );
}

/** A row of squares with a line at the target. Words say how it went, never a warning colour. */
function Meter({ name, value, goal, unit, limit }: { name: string; value: number | null; goal: number; unit: string; limit?: boolean }) {
  const N = 24, scale = goal * 1.5, fill = value === null ? 0 : Math.min(N, Math.round((value / scale) * N)), r = value === null ? 0 : value / goal, big = unit === "kcal" || unit === "mg" ? 10 : 1;
  const word = value === null ? "not known" : limit ? (r <= 1.02 ? "under the limit" : r <= 1.15 ? "just over" : "over") : r >= 0.97 ? "enough" : r >= 0.85 ? "close" : "a little low";
  return (
    <li className="meter"><b>{name}</b><span className="sq-row" aria-hidden>{Array.from({ length: N }, (_, i) => <i key={i} data-on={i < fill || undefined} />)}<u /></span><span>{about(value, unit, big)}<small>{limit ? `stay under ${about(goal, unit, big).replace("about ", "")}` : `aim for ${about(goal, unit, big)}`}</small></span><em>{word}</em></li>
  );
}
function Aims({ plan, day, whole, setWhole, t }: { plan: Plan; day: Day; whole: boolean; setWhole: (b: boolean) => void; t: Targets }) {
  const known = plan.days.flatMap((d) => (d.nutrition ? [d.nutrition] : []));
  const v = (k: keyof Nutrition) => { const a = whole ? known.map((x) => x[k]) : [day.nutrition?.[k]]; return a.length && a.every((x) => x != null) ? (a as number[]).reduce((s, x) => s + x, 0) / a.length : null; };
  return (
    <section className="frame block">
      <header className="with-step"><h2>Against what suits you</h2><div className="two" role="group" aria-label="Which days"><button type="button" className="tool" aria-pressed={whole} onClick={() => setWhole(true)}>Average of {plan.days.length === 1 ? "the day" : `${plan.days.length} days`}</button>{plan.days.length > 1 && <button type="button" className="tool" aria-pressed={!whole} onClick={() => setWhole(false)}>{weekday(day.date)}</button>}</div></header>
      <div className="aims">
        <div><h3>Reach for these</h3><ul><Meter name="Energy" value={v("kcal")} goal={t.kcal} unit="kcal" /><Meter name="Protein" value={v("protein_g")} goal={t.protein_g} unit="g" /><Meter name="Fibre" value={v("fibre_g")} goal={t.fibre_g} unit="g" /></ul></div>
        <div><h3>Keep these modest</h3><ul><Meter limit name="Fat" value={v("fat_g")} goal={t.fat_g_max} unit="g" /><Meter limit name="Saturated fat" value={v("satfat_g")} goal={t.satfat_g_max} unit="g" /><Meter limit name="Added sugar" value={v("added_sugar_g")} goal={t.free_sugar_g_max} unit="g" /><Meter limit name="Sodium" value={v("sodium_mg")} goal={t.sodium_mg_max} unit="mg" /></ul></div>
      </div>
      <p className="hint">Energy needs differ a lot between people of the same size. Yours is most likely between {about(t.maintenance_range[0], "", 50).trim()} and {about(t.maintenance_range[1], "kcal", 50)} a day to stay at the same weight.</p>
    </section>
  );
}
const MICRO: Record<string, [string, string]> = { calcium_mg: ["Calcium", "mg"], iron_mg: ["Iron", "mg"], zinc_mg: ["Zinc", "mg"], magnesium_mg: ["Magnesium", "mg"], folate_ug: ["Folate", "µg"], b12_ug: ["Vitamin B12", "µg"], vitc_mg: ["Vitamin C", "mg"], vita_ug: ["Vitamin A", "µg"] };
const SAY: Record<Micro["status"], string> = { ok: "enough", close: "close", low: "a little low", "not known": "not known" };
function Micros({ all, n }: { all: Record<string, Micro>; n: number }) {
  return (
    <section className="frame block">
      <h2>Vitamins and minerals</h2><p className="hint">{n === 1 ? "For this day." : `Average of all ${n} days.`} These figures are rough, and cooking losses are not subtracted. The line marks the goal.</p>
      <ul className="micros">{Object.entries(all).map(([k, m]) => { const [name, unit] = MICRO[k] ?? [k, ""], no = m.status === "not known", fill = no ? 0 : Math.min(15, Math.round((m.average / m.goal) * 10)); return (
        <li key={k} className="meter"><b>{name}</b><span className="sq-row" aria-hidden style={{ "--of": 15 } as React.CSSProperties}>{Array.from({ length: 15 }, (_, i) => <i key={i} data-on={i < fill || undefined} />)}<u /></span><span>{no ? "not known" : about(m.average, unit, m.goal < 20 ? 0.5 : 1)}<small>goal {m.goal.toLocaleString("en-IN")} {unit}</small></span><em>{no ? "some dishes have no figure" : SAY[m.status]}</em></li>); })}</ul>
      {all.b12_ug && all.b12_ug.status !== "ok" && <p className="hint">Vitamin B12 is hard to get without milk, eggs, fish or meat. If you eat little of these, a doctor can tell you whether you need a supplement.</p>}
    </section>
  );
}
