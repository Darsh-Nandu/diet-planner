import { useEffect, useRef, useState } from "react";
import { call, Fail, type Edit, type Item, type Meal as M, type Plan, type SwapOption } from "../api";
import { about, allergens, byWeight, cap, dayMonth, handsOn, inr, list, mealCost, portion, range, rupees, waiting, weekday } from "../format";
import { at, clearBlocked, isPast, type PlanState, type Spot } from "../plan";
import { Icon } from "../art/Icon";
import { Plate } from "./Plate";
import { Rate } from "./Rate";
import { Used, saidEaten } from "./Used";

/** Opens and closes by gliding, and leaves the page once it is closed. */
export function Glide({ open, children, className = "" }: { open: boolean; children: React.ReactNode; className?: string }) {
  const [here, setHere] = useState(open), [wide, setWide] = useState(false), kept = useRef(children);
  if (open) kept.current = children;
  useEffect(() => {
    if (open) { setHere(true); const go = () => setWide(true), f = requestAnimationFrame(() => requestAnimationFrame(go)), t = setTimeout(go, 150); return () => { cancelAnimationFrame(f); clearTimeout(t); }; } // a tab in the background gets no frames, so a timer opens it too
    setWide(false);
    const t = setTimeout(() => setHere(false), 360);
    return () => clearTimeout(t);
  }, [open]);
  if (!here && !open) return null;
  return <div className={`glide ${className}`} data-open={wide || undefined} inert={!open}><div>{kept.current}</div></div>;
}

function Dish({ i, plan, lift, onLift, onSwap, swapping, fixed, children }: { children?: React.ReactNode; i: Item; plan: Plan; lift: string | null; onLift: (d: string | null) => void; onSwap: () => void; swapping: boolean; fixed: boolean }) {
  if (i.blocked)
    return (
      <li className="dish dish-stop">
        <h4>{i.name}</h4>
        <p className="stop"><Icon name="stop" /> Do not cook</p>
        <p>This dish no longer fits your diet or allergies.</p>
      </li>
    );
  const n = i.nutrition;
  return (
    <li className="dish" data-lift={lift === i.dish || undefined} onMouseEnter={() => onLift(i.dish)} onMouseLeave={() => onLift(null)}>
      <h4><a href={`#/dish/${i.dish}?servings=${i.servings ?? 1}`}>{i.name}</a></h4>
      <p className="portion">{portion(i.serving, i.servings)}</p>
      {Boolean(i.unwanted?.length) && <p className="left-out">Has {list(i.unwanted!.map((f) => f.toLowerCase()))}</p>}
      <dl>
        <div><dt>Time</dt><dd>{i.minutes} min{i.active_minutes !== i.minutes && <>, <span className="nb">{i.active_minutes} hands-on</span></>}{i.ahead && <>, after {waiting(i.ahead)}</>}</dd></div>
        <div><dt>Cost</dt><dd>{range(i.cost!)}{i.cost_incomplete!.length > 0 && <small>Price not known for {list(i.cost_incomplete!).toLowerCase()}</small>}</dd></div>
        {!plan.numbers_hidden && n && <div><dt>Gives</dt><dd>{about(n.kcal, "kcal")}, <span className="nb">{about(n.protein_g, "g protein", 1).replace("about ", "")}</span></dd></div>}
        <div><dt>Why</dt><dd>{inr(i.why!.join(". "))}.</dd></div>
        <div><dt>Contains</dt><dd>
          {i.allergens!.length ? cap(allergens(i.allergens!)) : "Nothing listed. Check labels if you have an allergy"}
          {i.may_contain!.length > 0 && <small>May contain {allergens(i.may_contain!)}</small>}
          {i.mixes_need_label_check && <small>Uses a spice mix. Check the label.</small>}
        </dd></div>
      </dl>
      {!fixed && <button type="button" className="btn" aria-expanded={swapping} onClick={onSwap}><Icon name="swap" /> Swap<span className="sr"> {i.name}</span></button>}
      {children}
    </li>
  );
}

function Swaps({ plan, spot, item, onPick, onWhole }: { plan: Plan; spot: Spot; item: Item; onPick: (o: SwapOption) => void; onWhole: () => void }) {
  const [got, setGot] = useState<SwapOption[] | Fail | null>(null), box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let on = true;
    setGot(null);
    call<SwapOption[]>("GET", `/plans/${plan.id}/swaps?day=${spot.day}&slot=${spot.slot}&dish=${item.dish}`).then((r) => on && setGot(r), (e) => on && setGot(e as Fail));
    return () => { on = false; };
  }, [plan.id, plan.version, spot.day, spot.slot, item.dish]);
  useEffect(() => { if (Array.isArray(got)) { box.current?.querySelector("button")?.focus({ preventScroll: true }); box.current?.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); } }, [got]);
  return (
    <div className="swaps" ref={box}>
      <h4 id="swap-title">Instead of {item.name}</h4>
      {got instanceof Error ? <p>{inr(got.message)}</p> : got && !got.length ? (
        <p>No single dish fits here with your settings. <button type="button" className="link" onClick={onWhole}>Swap the whole meal</button></p>
      ) : (
        <ul aria-labelledby="swap-title" aria-busy={!got}>
          {(got ?? Array.from({ length: 6 }, () => null)).map((o, i) => (
            <li key={o?.dish ?? i}>
              {o ? (
                <button type="button" onClick={() => onPick(o)}>
                  <Plate items={[{ dish: o.dish, name: o.name, role: item.role, servings: o.servings }]} size={46} px={2} order={i} />
                  <b>{o.name}</b>
                  <span>{Math.abs(o.extra_cost) < 1 ? "Same cost" : `About ${rupees(Math.abs(o.extra_cost))} ${o.extra_cost > 0 ? "more" : "less"}`}, {o.minutes} min{o.ahead && ` after ${waiting(o.ahead)}`}</span>
                  {!plan.numbers_hidden && o.protein_g != null && <span>About {Math.round(o.protein_g)} g protein</span>}
                </button>
              ) : <span className="wait" />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Everything about one meal, and everything you can do to it. */
export function Meal({ plan, meal, spot, state, big, grab, onClose }: { grab?: boolean; plan: Plan; meal: M; spot: Spot; state: PlanState; big: boolean; onClose?: () => void }) {
  const [lift, setLift] = useState<string | null>(null), [swap, setSwap] = useState<string | null>(null);
  const items = byWeight(meal.items), id = at(spot.day, spot.slot), busy = state.busy.has(id), stop = clearBlocked(plan), halted = stop.can.length > 0, bad = items.some((i) => i.blocked), over = isPast(plan, spot.day), fixed = meal.locked || meal.eaten || halted || (bad && over);
  const day = plan.days[spot.day], when = `${weekday(day.date)} ${spot.slot}`, picked = items.find((i) => i.dish === swap && !i.blocked);
  const box = useRef<HTMLDivElement>(null), title = useRef<HTMLHeadingElement>(null), home = () => title.current?.focus({ preventScroll: true });
  useEffect(() => {
    if (grab) home(); // opened with the keyboard: go straight into the meal
    if (!big) return;
    const t = setTimeout(() => box.current?.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }), 380);
    return () => clearTimeout(t);
  }, []);
  const send = (edits: Edit[], done: string, swapped?: { dish: string; name: string }) => state.edit(edits, { busy: [id], done, swapped });
  const mark = (op: "lock" | "unlock" | "eaten", done: string | ((p: Plan) => string)) => void state.edit([{ op, ...spot }], { done });
  const whole = () => { setSwap(null); home(); void send([{ op: "swap", ...spot }], `New ${spot.slot} for ${weekday(day.date)}.`); };
  const choices = (i: Item) => <Swaps plan={plan} spot={spot} item={i} onWhole={whole} onPick={(o) => { setSwap(null); home(); void send([{ op: "swap", ...spot, dish: i.dish, new_dish: o.dish }], `Swapped ${i.name} for ${o.name}.`, { dish: i.dish, name: i.name }); }} />;
  const swapsFor = (i: Item) => <Glide open={swap === i.dish && !fixed}>{swap === i.dish && choices(i)}</Glide>; // on a phone they open under the dish
  return (
    <div className="meal" ref={box} data-big={big || undefined} aria-busy={busy} onKeyDown={(e) => { if (e.key === "Escape" && swap) { e.stopPropagation(); setSwap(null); home(); } }}>
      {big && (
        <div className="meal-table">
          <Plate items={items} size={92} px={3} eaten={meal.eaten} busy={busy} lift={lift} onLift={setLift} />
        </div>
      )}
      <div className="meal-body">
        <header>
          <div>
            <h3 ref={title} tabIndex={-1}>{cap(when)}</h3>
            <p>{dayMonth(day.date)}. {bad ? "Part of this meal is blocked." : <>{range(mealCost(meal))} per person, {handsOn(meal)} min of hands-on work.</>}</p>
          </div>
          {onClose && <button type="button" className="btn btn-icon" aria-label="Close this meal" onClick={onClose}><Icon name="close" /></button>}
        </header>
        <ul className="dishes" style={{ "--k": items.length } as React.CSSProperties}>
          {items.map((i) => <Dish key={i.dish} i={i} plan={plan} lift={lift} onLift={setLift} fixed={fixed} swapping={swap === i.dish} onSwap={() => setSwap(swap === i.dish ? null : i.dish)}>{!big && !i.blocked && swapsFor(i)}</Dish>)}
        </ul>
        {big && <Glide open={Boolean(picked) && !fixed}>{picked && choices(picked)}</Glide>}
        <div className="acts">
          {meal.eaten ? <><p className="fact"><Icon name="check" /> Eaten</p><Used meal={meal} />{!bad && <div className="how"><p>How was it? <small>You can skip this. It helps later plans.</small></p><ul>{items.map((i) => <li key={i.dish}><span>{i.name}</span><Rate dish={i.dish} name={i.name} short /></li>)}</ul></div>}</> : (
            <>
              {!bad && <button type="button" className="btn" aria-pressed={meal.locked} onClick={() => mark(meal.locked ? "unlock" : "lock", `${cap(when)} ${meal.locked ? "unlocked" : "locked. It stays when other meals change"}.`)}><Icon name={meal.locked ? "lock" : "unlock"} /> {meal.locked ? "Locked" : "Lock"}</button>}
              {(!bad || over) && <button type="button" className="btn" onClick={() => { home(); mark("eaten", (p) => saidEaten(p, spot.day, spot.slot)); }}><Icon name="check" /> I ate this</button>}
              {!fixed && <button type="button" className="btn" onClick={whole}><Icon name="swap" /> Swap the whole meal</button>}
              {bad && !over && <button type="button" className="btn btn-main" disabled={state.busy.size > 0} onClick={() => void state.edit(stop.edits, stop.opts)}><Icon name="swap" /> {stop.label}</button>}
              {bad && over ? <p className="hint">This day has passed, so there is nothing to replace.</p> : halted && !bad ? <p className="hint">Replace the blocked meals before you swap this one.</p> : !bad && <p className="hint">{meal.locked ? "Unlock it to swap dishes." : "Lock it to keep it when other meals change."}</p>}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
