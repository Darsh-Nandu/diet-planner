import { useState } from "react";
import type { Edit, NewPlan } from "../api";
import { rupees } from "../format";
import { touched, type PlanState } from "../plan";
import { Num, Slide, Tick } from "./bits";
import { Pick } from "./Pick";

const VARIETY = ["", "Repeats are fine", "A good mix", "As different as possible"];
/** The settings behind the plan. Most of them change the open meals; a few can only be set when a plan is made. */
export function Adjust({ state, onClose, onNew }: { state: PlanState; onClose: () => void; onNew: (w: NewPlan) => void }) {
  const plan = state.plan!, s = plan.settings;
  const [money, setMoney] = useState(s.budget_per_day), [strict, setStrict] = useState(s.strict_budget), [minutes, setMinutes] = useState(s.max_minutes), [variety, setVariety] = useState(s.variety);
  const [protein, setProtein] = useState(s.protein_boost), [kcal, setKcal] = useState(s.calorie_adjust), [out, setOut] = useState(s.exclude_ingredients);
  const wrong = money !== null && !(money >= 1 && money <= 5000) ? `Pick a budget from ${rupees(1)} to ${rupees(5000)}.` : null;
  const now = { budget_per_day: money, max_minutes: minutes, variety, protein_boost: protein, calorie_adjust: kcal }, was: typeof now = s;
  const edits: Edit[] = [
    ...(Object.keys(now) as (keyof typeof now)[]).filter((k) => now[k] !== was[k] && now[k] !== null).map((k) => ({ op: "set" as const, setting: k, value: now[k]! })),
    ...out.filter((k) => !s.exclude_ingredients.includes(k)).map((ingredient) => ({ op: "exclude" as const, ingredient })),
  ];
  // These three can't be changed inside a plan that already exists.
  const why = [strict !== s.strict_budget && "the strict budget", money === null && s.budget_per_day !== null && "having no budget", s.exclude_ingredients.some((k) => !out.includes(k)) && "putting an ingredient back"].filter(Boolean) as string[];
  const whole = why.length > 0, changed = whole || edits.length > 0, many = edits.length > 10;
  const go = () => {
    onClose();
    if (whole) onNew({ days: s.days, ...now, strict_budget: strict && money !== null, exclude_ingredients: out });
    else void state.edit(edits, { busy: touched(plan, edits), done: "Your open meals now follow the new settings." });
  };
  const top = Math.max(120, s.max_minutes), pct = Math.round((protein - 1) * 100);
  return (
    <form className="panel adjust" onSubmit={(e) => { e.preventDefault(); if (changed && !wrong && !many) go(); }}><div className="frame">
      <div>
        <Num label="Budget for one person for one day" unit="₹" value={money} set={setMoney} wrong={wrong} placeholder="none" hint="Leave it empty for no budget." />
        <Tick on={strict} disabled={money === null} set={setStrict} note="Our high estimate for what you buy has to fit. Shop prices can still differ.">Never go over this budget</Tick>
      </div>
      <div>
        <Slide label="Longest time for one dish" say={`${minutes} minutes`} value={minutes} set={setMinutes} min={10} max={top} step={5} hint="From start to finish, so it also counts waiting time such as pressure cooking. Soaking and fermenting are not counted, and are shown with the dish." />
        <Slide label="Variety" say={VARIETY[variety]} value={variety} set={setVariety} min={1} max={3} />
      </div>
      {!plan.numbers_hidden && <div>
        <Slide label="Protein" say={pct ? `${Math.abs(pct)}% ${pct > 0 ? "more" : "less"} than usual` : "The usual amount for you"} value={protein} set={(n) => setProtein(Math.round(n * 10) / 10)} min={0.8} max={1.5} step={0.1} zero={1} />
        <Slide label="Energy" say={kcal ? `${Math.abs(kcal)} kcal a day ${kcal > 0 ? "more" : "less"}` : "The usual amount for you"} value={kcal} set={setKcal} min={-300} max={300} step={50} zero={0} />
      </div>}
      <div className="adjust-out"><Pick label="Leave out an ingredient" hint="brinjal, mushroom, karela" chosen={out} set={setOut} /></div>
      <div className="adjust-go">
        <p className="hint">{many ? "That is more than 10 changes at once. Please make some of them first." : whole ? `A plan can't change ${why.join(" or ")} once it is made, so this makes a new plan. Your locked and eaten meals will not carry over.` : "Your open meals will change to fit. Locked and eaten meals stay."}</p>
        <div className="row">
          <button type="submit" className="btn btn-main" disabled={!changed || Boolean(wrong) || many || state.busy.size > 0}>{whole ? "Make a new plan" : "Use these settings"}</button>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
        </div>
        <p className="hint">Want other days, or a completely new plan? <a className="link" href="#/plan">Start over</a></p>
      </div>
    </div></form>
  );
}
