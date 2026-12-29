import { Fragment, useEffect, useRef, useState } from "react";
import { SLOTS, type Day, type Meal as M, type Plan } from "../api";
import { early, about, byWeight, cap, dayMonth, handsOn, mealCost, range, today, weekday, weekdayShort } from "../format";
import { at, type PlanState, type Spot } from "../plan";
import { Icon } from "../art/Icon";
import { Glide, Meal } from "./Meal";
import { Plate } from "./Plate";
import { Squares } from "./Squares";

export const hasBlocked = (d: Day) => d.meals.some((m) => m.items.some((i) => i.blocked));
/** Said out loud, and shown on hover. */
export const describe = (d: Day, m: M) => {
  const bad = m.items.filter((i) => i.blocked);
  return `${weekday(d.date)} ${m.slot}: ${byWeight(m.items).map((i) => i.name).join(", ")}. ${bad.length ? `Do not cook ${bad.map((i) => i.name).join(" or ")}.` : `${early(m) && `${early(m)}. `}${handsOn(m)} minutes hands-on, ${range(mealCost(m))}.`}${m.locked ? " Locked." : ""}${m.eaten ? " Eaten." : ""}`;
};

export function Marks({ m }: { m: M }) {
  return <>
    {m.locked && <span className="mark mark-lock"><Icon name="lock" px={1.5} /></span>}
    {m.eaten && <span className="mark mark-eaten"><Icon name="check" px={1.5} /></span>}
  </>;
}

function Cell({ d, m, size, mini, open, busy, order, onOpen }: { d: Day; m: M; size: number; mini?: boolean; open: boolean; busy: boolean; order: number; onOpen: (keys: boolean) => void }) {
  const items = byWeight(m.items), bad = items.filter((i) => i.blocked), [first, ...rest] = items;
  return (
    <button type="button" className="cell" data-spot={at(d.day, m.slot)} data-eaten={m.eaten || undefined} aria-expanded={open} aria-busy={busy} aria-label={describe(d, m)} onClick={(e) => onOpen(e.detail === 0)}>
      <span className="cell-plate"><Plate items={items} size={size} px={2} eaten={m.eaten} busy={busy} order={order} /><Marks m={m} /></span>
      {mini && bad.length > 0 && <span className="stop"><Icon name="stop" px={1} /></span>}
      {!mini && (
        <span className="cell-text">
          {bad.length > 0 && <span className="stop"><Icon name="stop" /> Do not cook</span>}
          <b>{first.name}</b>
          {rest.length > 0 && <span>{cap(rest.map((i) => i.name.toLowerCase()).join(", "))}</span>}
          {!bad.length && <span className="cell-foot">{m.eaten ? "Eaten" : <>{handsOn(m)} min <i>{range(mealCost(m))}</i>{early(m) && <i className="early">{early(m)}</i>}</>}</span>}
        </span>
      )}
    </button>
  );
}

/** The week laid out as one cloth. Days run across on a laptop and down on smaller screens. */
export function Week({ plan, days, state, across, mini, open, setOpen, step }: { plan: Plan; days: Day[]; state: PlanState; across: boolean; mini?: boolean; open: Spot | null; setOpen: (s: Spot | null) => void; step: number }) {
  const box = useRef<HTMLDivElement>(null), keys = useRef(false), [size, setSize] = useState(mini ? 38 : 60);
  const slots = SLOTS.filter((s) => days.some((d) => d.meals.some((m) => m.slot === s))), cols = across ? days.length : slots.length;
  useEffect(() => {
    const el = box.current!;
    const ro = new ResizeObserver(() => { const td = el.querySelector("td .cell"); if (td) setSize(Math.max(30, Math.min(mini ? 44 : 76, Math.floor((td.clientWidth - (mini ? 4 : 18)) / 2)))); });
    ro.observe(el);
    return () => ro.disconnect();
  }, [mini, cols]);
  const now = days.findIndex((d) => d.date === today());

  const close = () => { if (!open) return; setOpen(null); box.current?.querySelector<HTMLElement>(`[data-spot="${at(open.day, open.slot)}"]`)?.focus(); };

  /** Arrow keys walk over the cloth, and Escape closes the open meal. */
  const walk = (e: React.KeyboardEvent) => {
    if (e.key === "Escape" && !mini) return close();
    const by = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key], cell = (e.target as HTMLElement).closest<HTMLElement>(".cell");
    if (!by || !cell) return;
    const rows = [...box.current!.querySelectorAll("tr[data-row]")].map((r) => [...r.querySelectorAll<HTMLElement>(".cell")]);
    const r = rows.findIndex((x) => x.includes(cell)), c = rows[r].indexOf(cell), to = rows[r + by[0]]?.[c + by[1]];
    if (to) { e.preventDefault(); to.focus(); }
  };
  const cell = (d: Day, slot: string, r: number, c: number) => {
    const m = d.meals.find((x) => x.slot === slot);
    if (!m) return <td key={d.day + slot} />;
    const on = open?.day === d.day && open.slot === slot;
    return <td key={d.day + slot} data-now={d.date === today() || undefined}><Cell d={d} m={m} size={size} mini={mini} open={on} busy={state.busy.has(at(d.day, slot))} order={r + c} onOpen={(k) => { keys.current = k; setOpen(on && !mini ? null : { day: d.day, slot: m.slot }); }} /></td>;
  };
  const drawer = (inRow: (s: Spot) => boolean) => {
    const on = open && inRow(open) && !mini ? open : null, m = on && plan.days[on.day].meals.find((x) => x.slot === on.slot);
    return <Drawer span={cols + 1} open={Boolean(m)}>{on && m && <Meal key={at(on.day, on.slot)} plan={plan} meal={m} spot={on} state={state} big={!mini} grab={keys.current} onClose={close} />}</Drawer>;
  };
  const dayHead = (d: Day) => (
    <>
      <b>{mini ? weekdayShort(d.date) : weekday(d.date)}</b>
      <span>{dayMonth(d.date)}{d.date === today() && <em>Today</em>}</span>
      {!mini && <span className="day-cost">{range(d.cost)}</span>}
      {!mini && <Squares low={d.cost.low} high={d.cost.high} budget={plan.settings.budget_per_day} step={step} />}
      {!mini && <span className="day-kcal">{hasBlocked(d) ? "without blocked dishes" : !plan.numbers_hidden && d.nutrition && about(d.nutrition.kcal, "kcal", 50)}</span>}
    </>
  );
  return (
    <div className="week" ref={box} data-across={across || undefined} data-mini={mini || undefined} data-few={(across && cols < 5) || undefined} style={{ "--cols": cols } as React.CSSProperties} onKeyDown={walk}>
      {now >= 0 && <span aria-hidden className="lit" style={{ "--now": now } as React.CSSProperties} />}
      <table>
        <caption className="sr">Meals for each day. Use the arrow keys to move between meals, Enter to open one and Escape to close it.</caption>
        <thead>
          <tr>
            <td className="corner" />
            {across ? days.map((d) => <th key={d.day} scope="col" className="day" data-now={d.date === today() || undefined}>{dayHead(d)}</th>) : slots.map((s) => <th key={s} scope="col" className="slot">{cap(s)}</th>)}
          </tr>
        </thead>
        <tbody>
          {across
            ? slots.map((s, r) => <Fragment key={s}><tr data-row><th scope="row" className="slot">{cap(s)}</th>{days.map((d, c) => cell(d, s, r, c))}</tr>{drawer((o) => o.slot === s && days.some((d) => d.day === o.day))}</Fragment>)
            : days.map((d, r) => <Fragment key={d.day}><tr data-row data-now={d.date === today() || undefined}><th scope="row" className="day">{dayHead(d)}</th>{slots.map((s, c) => cell(d, s, r, c))}</tr>{drawer((o) => o.day === d.day)}</Fragment>)}
        </tbody>
      </table>
    </div>
  );
}

function Drawer({ open, span, children }: { open: boolean; span: number; children: React.ReactNode }) {
  const [here, setHere] = useState(open);
  useEffect(() => { if (open) return setHere(true); const t = setTimeout(() => setHere(false), 380); return () => clearTimeout(t); }, [open]);
  if (!open && !here) return null;
  return <tr className="drawer"><td colSpan={span}><Glide open={open}>{children}</Glide></td></tr>;
}

/** The cloth while a plan is being made: every plate is there, and still empty. */
export function Laying({ days, across, mini, children }: { days: string[]; across: boolean; mini?: boolean; children?: React.ReactNode }) {
  const slots = SLOTS, cols = across ? days.length : slots.length, size = mini ? 38 : 56;
  const plateFor = (n: number) => <td key={n}><span className="cell"><span className="cell-plate"><Plate items={[]} size={size} px={2} busy order={n} /></span></span></td>;
  const head = (d: string) => <><b>{mini ? weekdayShort(d) : weekday(d)}</b><span>{dayMonth(d)}</span></>;
  return (
    <div className="week" aria-hidden data-laying data-across={across || undefined} data-mini={mini || undefined} style={{ "--cols": cols } as React.CSSProperties}>
      {children}
      <table>
        <thead><tr><td className="corner" />{across ? days.map((d) => <th key={d} className="day">{head(d)}</th>) : slots.map((s) => <th key={s} className="slot">{cap(s)}</th>)}</tr></thead>
        <tbody>{across ? slots.map((s, r) => <tr key={s}><th className="slot">{cap(s)}</th>{days.map((_, c) => plateFor(r + c))}</tr>) : days.map((d, r) => <tr key={d}><th className="day">{head(d)}</th>{slots.map((_, c) => plateFor(r + c))}</tr>)}</tbody>
      </table>
    </div>
  );
}
