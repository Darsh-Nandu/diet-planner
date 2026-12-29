import { useId, useState } from "react";
import type { NewPlan as Want } from "../api";
import { Icon } from "../art/Icon";
import { addDays, cap, dayMonth, rupees, today, weekday } from "../format";
import { Next } from "./Path";

export const usualTime = (days: number) => (days <= 7 ? 6 : Math.round(6 + ((days - 7) * 9) / 21));

/** The form for a new plan. `children` go between the form and the button at the bottom edge. */
export function NewPlan({ start, onMake, children }: { start: Want; onMake: (w: Want) => void; children?: React.ReactNode }) {
  const QUICK = [[3, "3 days"], [7, "1 week"], [14, "2 weeks"], [28, "4 weeks"]] as const;
  const [days, setDays] = useState(start.days), [money, setMoney] = useState(String(start.budget_per_day ?? "")), [strict, setStrict] = useState(start.strict_budget);
  const [from, setFrom] = useState(() => (start.start ? Number(start.start > today()) : new Date().getHours() < 15 ? 0 : 1)); // late in the day, most of today's meals are over
  const first = addDays(today(), from), id = useId(), n = money.trim() === "" ? null : Number(money), wrong = n !== null && !(n >= 1 && n <= 5000);
  const nudge = (by: number) => setMoney(String(Math.max(10, Math.min(5000, (n || 100) + by))));
  return (
    <>
    <div className="frame">
    <form id="newplan" className="newplan" onSubmit={(e) => { e.preventDefault(); if (!wrong) onMake({ days, budget_per_day: n, strict_budget: strict && n !== null, start: first }); }}>
      <div className="np-days">
        <label htmlFor={`${id}d`}><b>{days}</b> {days === 1 ? "day" : "days"}</label>
        <div className="pick">
          <span aria-hidden>{Array.from({ length: 28 }, (_, i) => <i key={i} data-on={i < days || undefined} />)}</span>
          <input id={`${id}d`} type="range" min={1} max={28} value={days} onChange={(e) => setDays(Number(e.target.value))} aria-valuetext={`${days} days`} />
        </div>
        <div className="quick" role="group" aria-label="Common lengths">{QUICK.map(([n, name]) => <button key={n} type="button" className="btn" aria-pressed={days === n} onClick={() => setDays(n)}>{name}</button>)}</div>
        <p className="hint">Or slide to any length from 1 to 28 days.</p>
        <div className="from"><span>Start</span><div className="quick" role="group" aria-label="First day">{["today", "tomorrow"].map((name, k) => <button key={name} type="button" className="btn" aria-pressed={from === k} onClick={() => setFrom(k)}>{cap(name)} <small>{weekday(addDays(today(), k)).slice(0, 3)} {dayMonth(addDays(today(), k))}</small></button>)}</div></div>
      </div>
      <div className="np-money">
        <label htmlFor={`${id}m`}>Budget for one person for one day</label>
        <div className="money">
          <button type="button" className="btn btn-icon" aria-label="₹10 less" onClick={() => nudge(-10)}>−</button>
          <span>₹<input id={`${id}m`} inputMode="numeric" value={money} placeholder="none" aria-invalid={wrong} aria-describedby={`${id}h`} onChange={(e) => setMoney(e.target.value.replace(/[^\d]/g, "").slice(0, 5))} /></span>
          <button type="button" className="btn btn-icon" aria-label="₹10 more" onClick={() => nudge(10)}>+</button>
        </div>
        <p className="hint" id={`${id}h`}>{wrong ? `Pick a budget from ${rupees(1)} to ${rupees(5000)}.` : n ? `That is ${rupees(n * days)} for ${days === 1 ? "the day" : `${days} days`}. Leave it empty for no budget.` : "Leave it empty for no budget."}</p>
      </div>
      <div className="np-go">
        <label className="check"><input type="checkbox" checked={strict} disabled={n === null} onChange={(e) => setStrict(e.target.checked)} /><span>Never go over this budget<small>Our high estimate for what you buy has to fit. Shop prices can still differ.</small></span></label>
      </div>
    </form>
    </div>
    {children}
    <Next say={`${days === 1 ? "One day" : `${days} days`} from ${weekday(first)}, ${dayMonth(first)}, ${wrong || n === null ? "with no budget" : `up to ${rupees(n)} a day for one person`}.`}><button type="submit" form="newplan" className="btn btn-main btn-big">Next: make my meals <Icon name="right" /></button></Next>
    </>
  );
}
