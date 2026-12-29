import { useEffect, useRef } from "react";
import { SLOTS, type Plan } from "../api";
import { about, byWeight, cap, dayMonthLong, dayNumber, range, today, weekday, weekdayShort } from "../format";
import { at, type PlanState, type Spot } from "../plan";
import { Icon } from "../art/Icon";
import { Meal } from "./Meal";
import { Plate } from "./Plate";
import { Squares } from "./Squares";
import { hasBlocked, Marks } from "./Week";

const wide = (rail: HTMLElement) => (rail.firstElementChild as HTMLElement).offsetWidth;

/** One day at a time on a phone: pick a day, swipe through its meals. */
export function DayView({ plan, state, spot, setSpot, step, children }: { children?: React.ReactNode; plan: Plan; state: PlanState; spot: Spot; setSpot: (s: Spot) => void; step: number }) {
  const d = plan.days[spot.day], meals = SLOTS.flatMap((s) => d.meals.filter((m) => m.slot === s)), here = Math.max(0, meals.findIndex((m) => m.slot === spot.slot)), meal = meals[here];
  const rail = useRef<HTMLDivElement>(null), days = useRef<HTMLDivElement>(null), going = useRef<number | null>(null);
  const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  useEffect(() => {
    const el = rail.current!;
    if (Math.round(el.scrollLeft / wide(el)) === here) return;
    going.current = here; // our own scrolling, not a swipe
    el.scrollTo({ left: here * wide(el), behavior: calm() ? "auto" : "smooth" });
  }, [here]);
  useEffect(() => {
    const el = days.current!, on = el.querySelector<HTMLElement>("[aria-current]");
    if (on) el.scrollTo({ left: on.offsetLeft - el.clientWidth / 2 + on.clientWidth / 2, behavior: calm() ? "auto" : "smooth" });
  }, [spot.day]);
  const swiped = () => {
    const el = rail.current!, w = wide(el), k = Math.round(el.scrollLeft / w);
    if (going.current !== null) { if (Math.abs(el.scrollLeft - going.current * w) < 4) going.current = null; return; }
    if (k === here || Math.abs(el.scrollLeft - k * w) > 24) return;
    if (meals[k]) setSpot({ day: spot.day, slot: meals[k].slot });
  };
  return (
    <section className="dayview" aria-label={`${weekday(d.date)}, ${dayMonthLong(d.date)}`}>
      <div className="days" ref={days} role="group" aria-label="Days">
        {plan.days.map((x) => (
          <button key={x.day} type="button" aria-current={x.day === spot.day ? "date" : undefined} data-now={x.date === today() || undefined} aria-label={`${weekday(x.date)} ${dayMonthLong(x.date)}${hasBlocked(x) ? ", has a blocked dish" : ""}`} onClick={() => setSpot({ day: x.day, slot: spot.slot })}>
            <span>{weekdayShort(x.date)}</span><b>{dayNumber(x.date)}</b>
            {hasBlocked(x) && <i className="dot-stop" />}
          </button>
        ))}
      </div>
      <div className="cloth table">
        <header>
          <h2>{weekday(d.date)}</h2>
          <p>{range(d.cost)}{hasBlocked(d) ? " without the blocked dishes" : !plan.numbers_hidden && d.nutrition && <>, {about(d.nutrition.kcal, "kcal", 50)}</>}</p>
          <Squares low={d.cost.low} high={d.cost.high} budget={plan.settings.budget_per_day} step={step} />
        </header>
        <div className="rail" ref={rail} onPointerDown={() => { going.current = null; }} onWheel={() => { going.current = null; }} onScroll={swiped} tabIndex={-1}>
          {meals.map((m) => (
            <div key={m.slot} className="slide" aria-hidden={m !== meal} onClick={() => m !== meal && setSpot({ day: d.day, slot: m.slot })}>
              <Plate items={byWeight(m.items)} size={86} px={3} eaten={m.eaten} busy={state.busy.has(at(d.day, m.slot))} />
              <Marks m={m} />
            </div>
          ))}
        </div>
        <div className="tabs" role="tablist" aria-label="Meals">
          {meals.map((m, k) => (
            <button key={m.slot} id={`tab-${m.slot}`} type="button" role="tab" aria-selected={m === meal} aria-controls="meal-panel" tabIndex={m === meal ? 0 : -1} onClick={() => setSpot({ day: d.day, slot: m.slot })}
              onKeyDown={(e) => { const to = meals[k + (e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 9)]; if (to) { setSpot({ day: d.day, slot: to.slot }); document.getElementById(`tab-${to.slot}`)?.focus(); } }}>
              {cap(m.slot)}{m.items.some((i) => i.blocked) && <Icon name="stop" px={1} />}
            </button>
          ))}
        </div>
      </div>
      {children}
      <div id="meal-panel" role="tabpanel" aria-labelledby={`tab-${meal.slot}`}>
        <Meal key={at(d.day, meal.slot)} plan={plan} meal={meal} spot={{ day: d.day, slot: meal.slot }} state={state} big={false} />
      </div>
    </section>
  );
}
