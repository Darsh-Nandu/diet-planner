import { useState } from "react";
import { call, SLOTS, type Meal, type Plan, type Shopping, type SlotName } from "../api";
import { Icon, type IconName } from "../art/Icon";
import { addDays, byWeight, cap, clock, dayMonthLong, handsOn, list, mealCost, portion, range, today, waiting, weekday } from "../format";
import { useHome } from "../home";
import { setStage, slotAt, upNext, useStage, whereNow } from "../path";
import { at as spotId, toStart } from "../plan";
import { useData } from "../useData";
import { Quiet } from "../ui/bits";
import { Plate } from "../ui/Plate";
import { Rate } from "../ui/Rate";
import { Used, saidEaten } from "../ui/Used";
import { useMedia } from "../ui/useMedia";
import { Marks } from "../ui/Week";
import { Blocked, Outdated, Stopped, Unwanted } from "./Meals";
import { NoPlan } from "./Shopping";
import { Start } from "./Start";

/** Home. It always shows the one thing to do now: set up a plan, check it, shop for it, or cook the next meal. */
export function Today() {
  const { state } = useHome(), { plan, phase } = state, stage = useStage(plan);
  if (phase === "stopped") return <Stopped state={state} />;
  if (phase === "empty") return <Start />;
  if (phase !== "ready" || !plan) return <NoPlan what="your meals for today" />;
  const { day, when } = whereNow(plan);
  if (when === "over") return <Quiet title="This plan is finished"><p>It ended on {dayMonthLong(plan.days[day].date)}. See what is left in your kitchen, and plan the next days.</p><a className="btn btn-main btn-big" href="#/start">Plan the next days <Icon name="right" /></a></Quiet>;
  if (stage !== "cook") return <Onward plan={plan} shop={stage === "shop"} />;
  return <Cook key={`${plan.id}${day}`} plan={plan} day={day} later={when === "later"} />;
}

const useToBuy = (plan: Plan) => {
  const { data } = useData(() => call<Shopping>("GET", `/plans/${plan.id}/shopping-list`), [plan.id, plan.version]);
  if (!data) return null;
  let got: string[] = [];
  try { got = JSON.parse(localStorage.getItem(`thali-bought-${plan.id}`) ?? "[]"); } catch { /* private window */ }
  return Object.values(data.groups).flat().filter((g) => !got.includes(g.key)).length;
};
const things = (n: number) => `${n} ${n === 1 ? "thing" : "things"}`;

/** Between making a plan and cooking from it. One button on, and a way past it. */
function Onward({ plan, shop }: { plan: Plan; shop: boolean }) {
  const left = useToBuy(plan), first = plan.days[whereNow(plan).day].meals.find((m) => m.slot === "dinner") ?? plan.days[0].meals[0];
  return (
    <Quiet title={shop ? "Next, go shopping" : "Your meals are ready"} items={byWeight(first.items)}>
      <p>{shop ? (left === null ? "Your list is ready." : left ? `There ${left === 1 ? "is" : "are"} ${things(left)} to buy. Tick them off as you go.` : "There is nothing left to buy.") : "Look through them and swap what you don't like. Then we write your shopping list."}</p>
      <a className="btn btn-main btn-big" href={shop ? "#/shopping" : "#/meals"}>{shop ? "Open my shopping list" : "Check my meals"} <Icon name="right" /></a>
      <div><button type="button" className="link" onClick={() => setStage(plan.id, "cook")}>Skip this and show me what to cook</button></div>
    </Quiet>
  );
}

function Cook({ plan, day, later }: { plan: Plan; day: number; later: boolean }) {
  const { state } = useHome(), phone = useMedia("(max-width: 639px)"), wide = useMedia("(min-width: 1080px)"), d = plan.days[day], meals = SLOTS.flatMap((s) => d.meals.filter((m) => m.slot === s));
  const next = later ? meals[0] : upNext(d), [pick, setPick] = useState<SlotName | null>(null), meal = meals.find((m) => m.slot === pick) ?? next;
  const soak = toStart(plan), after = plan.days[day + 1], left = useToBuy(plan), rest = plan.days.length - day - 1;
  const rows: { to: string; icon: IconName; name: string; say: string }[] = [
    { to: "shopping", icon: "bag", name: "Shopping", say: left === null ? "Your list" : left ? `${things(left)} left to buy` : "Nothing left to buy" },
    ...(after && !later ? [{ to: `meals?day=${after.day}&slot=${after.meals[0].slot}`, icon: "sun" as const, name: "Tomorrow", say: `Starts with ${names(after.meals[0])}` }] : []),
    { to: "meals", icon: "plate", name: "All meals", say: rest ? `${rest} more ${rest === 1 ? "day" : "days"} planned` : "This is the last day" },
    ...(rest ? [] : [{ to: "start", icon: "pot" as const, name: "Plan the next days", say: "Start with what is left at home" }]),
  ];
  return (
    <>
      <Blocked state={state} /><Outdated state={state} /><Unwanted state={state} />
      <div className="now cloth"><div className="frame">
        <div className="now-plate">
          <div className="now-dish"><Plate key={meal?.slot} items={meal ? byWeight(meal.items) : []} size={92} px={wide ? 4 : 3} eaten={meal?.eaten} busy={meal ? state.busy.has(spotId(day, meal.slot)) : false} />{meal && <Marks m={meal} />}</div>
          <div className="scene-day" role="group" aria-label={later ? "Meals on the first day" : "Meals today"}>{meals.map((m) => <button key={m.slot} type="button" className="tool" aria-pressed={m === meal} onClick={() => setPick(m.slot)}>{m.eaten && <Icon name="check" px={1} />}{cap(m.slot)}{m.eaten && <span className="sr">, eaten</span>}</button>)}</div>
        </div>
        <div className="now-text">
          <p className="now-day">{later ? "Your plan starts " : ""}{weekday(d.date)}, {dayMonthLong(d.date)}</p>
          {meal ? <One plan={plan} day={day} meal={meal} tag={later ? "First meal" : meal === next ? "Cook next" : SLOTS.indexOf(meal.slot) < slotAt() ? "Earlier today" : "Later today"} later={later} onNext={next && next !== meal ? { slot: next.slot, go: () => setPick(next.slot) } : null} onAte={() => setPick(meal.slot)} />
            : <><h1>That is all for today</h1><p className="lead">{after ? `Tomorrow starts with ${names(after.meals[0])}, ${handsOn(after.meals[0])} min of hands-on work.` : "This was the last day of your plan."}</p><a className="btn btn-main btn-big" href={after ? `#/meals?day=${after.day}&slot=${after.meals[0].slot}` : "#/start"}>{after ? "See tomorrow" : "Plan the next days"} <Icon name="right" /></a></>}
        </div>
      </div></div>
      {soak.length > 0 && <section className="frame block"><h2>Start this today</h2><ul className="now-list soak">{soak.map((x) => (
        <li key={x.date + x.slot + x.dish}><a href={`#/dish/${x.dish}`}><span><b>{x.name}</b><small>For {x.date === today() ? "today's" : x.date === addDays(today(), 1) ? "tomorrow's" : `${weekday(x.date)}'s`} {x.slot}. It needs {waiting(x.ahead)}, so begin by {clock(x.hour)}.</small></span><em>Recipe <Icon name="right" /></em></a></li>))}</ul></section>}
      <section className="frame block"><h2>{phone ? "Also" : "Also here for you"}</h2><ul className="places places-row">{rows.map((r) => <li key={r.name}><a href={`#/${r.to}`}><Icon name={r.icon} px={2} /><b>{r.name}</b><span>{r.say}</span></a></li>)}</ul></section>
    </>
  );
}
const names = (m: Meal) => list(byWeight(m.items).map((i) => i.name));

/** One meal, from recipe to eaten. */
function One({ plan, day, meal, tag, later, onNext, onAte }: { plan: Plan; day: number; meal: Meal; tag: string; later: boolean; onNext: { slot: SlotName; go: () => void } | null; onAte: () => void }) {
  const { state } = useHome(), items = byWeight(meal.items), bad = items.filter((i) => i.blocked), change = `#/meals?day=${day}&slot=${meal.slot}`;
  const slow = [...items].sort((a, b) => (b.minutes ?? 0) - (a.minutes ?? 0)), first = !bad.length && slow.length > 1 && slow[0].minutes! > slow[1].minutes! ? slow[0] : null;
  const ate = async () => { onAte(); await state.edit([{ op: "eaten", day, slot: meal.slot }], { busy: [spotId(day, meal.slot)], done: (p) => saidEaten(p, day, meal.slot) }); };
  if (meal.eaten) return (
    <><h1>{cap(meal.slot)} is done</h1><p className="lead">How was it? You can skip this. It helps later plans.</p>
      <Used meal={meal} />
      <ul className="now-rate">{items.filter((i) => !i.blocked).map((i) => <li key={i.dish}><b>{i.name}</b><Rate dish={i.dish} name={i.name} short /></li>)}</ul>
      {onNext && <button type="button" className="btn btn-main btn-big" onClick={onNext.go}>Next: {onNext.slot} <Icon name="right" /></button>}</>
  );
  return (
    <>
      <h1><small>{bad.length && tag === "Cook next" ? "Next meal" : tag}</small> {cap(meal.slot)}</h1>
      <p className="lead">{bad.length ? "Part of this meal is blocked." : `${handsOn(meal)} min of hands-on work, ${range(mealCost(meal))} per person.`}</p>
      <ul className="now-list">{items.map((i) => <li key={i.dish}>{i.blocked ? <div><span><b>{i.name}</b><small>No longer fits your diet or allergies.</small></span><span className="stop"><Icon name="stop" /> Do not cook</span></div>
        : <a href={`#/dish/${i.dish}?servings=${i.servings ?? 1}`}><span><b>{i.name}</b><small>{cap(portion(i.serving, i.servings))}, {i.minutes} min {i.ahead ? `to cook, after ${waiting(i.ahead)}` : "from start to finish"}{i.mixes_need_label_check && ". Uses a spice mix, check the label"}</small></span><em>Recipe <Icon name="right" /></em></a>}</li>)}</ul>
      {first && <p className="now-tip">Start with {first.name}. It takes the longest.</p>}
      <div className="row">
        {!bad.length && !later && <button type="button" className="btn btn-main btn-big" disabled={state.busy.size > 0} onClick={() => void ate()}><Icon name="check" /> I ate this</button>}
        <a className="btn btn-big" href={change}><Icon name="swap" /> Change this meal</a>
      </div>
    </>
  );
}
