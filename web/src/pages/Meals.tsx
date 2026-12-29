import { useEffect, useRef, useState } from "react";
import { SLOTS, type Edit, type NewPlan as Want, type Plan } from "../api";
import { Icon } from "../art/Icon";
import { addDays, inr, list, range, rupees, span, squareStep, today } from "../format";
import { useHome } from "../home";
import { setStage, slotAt, useStage } from "../path";
import { carry, clearBlocked, clearUnwanted, touched, type Clash, type PlanState, type Spot } from "../plan";
import { Adjust } from "../ui/Adjust";
import { remember, useRemembered } from "../remember";
import { go, useRoute } from "../route";
import { Quiet } from "../ui/bits";
import { Ask, Offer, type Proposal } from "../ui/Chat";
import { Glide } from "../ui/Meal";
import { usualTime } from "../ui/NewPlan";
import { Next } from "../ui/Path";
import { DayView } from "../ui/Phone";
import { useMedia } from "../ui/useMedia";
import { Laying, Week } from "../ui/Week";
import { NoPlan } from "./Shopping";

type Panel = "adjust" | "chat" | null;

export function Meals() {
  const { state } = useHome(), { plan, phase } = state, route = useRoute(), here = route.page === "meals", stage = useStage(plan);
  const wide = useMedia("(min-width: 1080px)"), phone = useMedia("(max-width: 639px)");
  const [open, setOpen] = useState<Spot | null>(null), [spot, setSpot] = useState<Spot | null>(null), [week, setWeek] = useState(0), [panel, setPanel] = useState<Panel>(null);
  const [offer, setOffer] = useState<Proposal | null>(null), seen = useRef<string | null>(null);
  const step = plan ? squareStep(Math.max(plan.settings.budget_per_day ?? 0, ...plan.days.map((d) => d.cost.high)), 16) : 10;
  const now = plan ? Math.max(0, plan.days.findIndex((d) => d.date === today())) : 0;
  useEffect(() => { // a different plan starts at today, with nothing open
    if (!plan) return;
    setOpen(null); setWeek(Math.floor(now / 7));
    if (seen.current) setPanel(null);
    seen.current = plan.id;
    const s = SLOTS[slotAt()], has = plan.days[now].meals;
    setSpot({ day: now, slot: has.some((m) => m.slot === s) ? s : has[0].slot });
  }, [plan?.id]); // eslint-disable-line
  const want = here ? route.q.get("slot") : null, wantDay = Number(route.q.get("day"));
  useEffect(() => { // another page sent you to one meal
    const to = plan?.days[wantDay]?.meals.find((m) => m.slot === want);
    if (!to) return;
    const s = { day: wantDay, slot: to.slot };
    setWeek(Math.floor(wantDay / 7)); setSpot(s); setOpen(s);
    const t = setTimeout(() => document.querySelector(phone ? "#meal-panel" : ".drawer .meal")?.scrollIntoView({ block: phone ? "start" : "nearest" }), phone ? 60 : 420); // the drawer needs a moment to open
    return () => clearTimeout(t);
  }, [want, wantDay, plan?.id]); // eslint-disable-line

  if (phase === "stopped") return <Stopped state={state} />;
  if (phase === "making" && here) return <Making want={state.asked!} across={wide} mini={phone} />;
  if (phase !== "ready" || !plan) return <NoPlan what="your meals" />;
  // On a phone the first look through a plan starts with the food, and the bigger changes come after it.
  const check = stage === "check", halted = clearBlocked(plan).can.length > 0, late = check && phone;
  const tools = (
    <>
      <Tools state={state} panel={panel} setPanel={(p) => { setPanel(p); if (p) state.setClash(null); }}><Ask state={state} onOffer={(o) => { setOffer(o); setPanel("chat"); }} /></Tools>
      <Glide open={panel === "chat" && offer !== null}>{offer && <Offer key={offer.id} offer={offer} state={state} onClose={() => setPanel(null)} />}</Glide>
      <Glide open={panel === "adjust"}><Adjust key={`${plan.id}${plan.version}`} state={state} onClose={() => setPanel(null)} onNew={(w) => void state.make({ ...carry(plan.settings), ...w })} /></Glide>
      <ClashBox clash={state.clash} />
    </>
  );
  return (
    <>
      <MealsHead plan={plan} phone={phone} check={check} />
      {!late && tools}
      <Blocked state={state} />
      <Outdated state={state} />
      <Unwanted state={state} />
      <div id="meals" tabIndex={-1}>
        {phone && spot && <DayView plan={plan} state={state} spot={spot} setSpot={setSpot} step={step} />}
        {late && <div className="late"><h2 className="frame">Change more at once</h2>{tools}</div>}
        <Weeks n={Math.ceil(plan.days.length / 7)} week={week} setWeek={(w) => { setWeek(w); setOpen(null); }} phone={phone} starts={plan.start} days={plan.days.length} />
        <div className="cloth">
          <div className="frame">
            <Week key={week} plan={plan} days={plan.days.slice(week * 7, week * 7 + 7)} state={state} across={wide} mini={phone} step={step}
              open={phone ? spot : open} setOpen={(s) => { if (!phone) return setOpen(s); if (s) { setSpot(s); document.querySelector(".dayview")?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); } }} />
          </div>
        </div>
      </div>
      <footer className="foot"><div className="frame">
        <p className="key"><span>The small squares are what a day costs, {rupees(step)} each.</span><span><i data-k="low" /> low estimate</span><span><i data-k="high" /> high estimate</span>{plan.settings.budget_per_day && <span><i data-k="line" /> your budget</span>}</p>
        <p>Dishes and recipes are drafted by AI and not yet checked by a cook or dietitian. This is a planning tool, not medical advice.</p>
        <p>{plan.cost.note}{!plan.numbers_hidden && <> {plan.nutrition_note}</>}</p>
        {!plan.numbers_hidden && <p><a className="link" href="#/charts">See these days as charts</a></p>}
      </div></footer>
      {check && !halted && <Next say="Happy with these meals? You can still change them later."><button type="button" className="btn btn-main btn-big" disabled={state.busy.size > 0} onClick={() => { setStage(plan.id, "shop"); go("#/shopping"); }}>{phone ? "Yes, go shopping" : "Yes, make my shopping list"} <Icon name="right" /></button></Next>}
    </>
  );
}

/** The dates, what a day costs, and one line on what to do. Everything else waits further down. */
function MealsHead({ plan, phone, check }: { plan: Plan; phone: boolean; check: boolean }) {
  const days = plan.days, n = days.length;
  return (
    <section className="head">
      <div className="frame">
        <div><h1>{check ? "Check your meals" : span(days[0].date, days[n - 1].date, phone)}</h1><p className="lead">{phone ? "Swipe the plate to see each meal. Swap what you don't like." : "Press a plate to swap what you don't like."}</p></div>
        <div className="cost"><p><b>{range({ low: plan.cost.low / n, high: plan.cost.high / n })}</b> a day for one person{plan.warnings.length > 0 && ", without the blocked dishes"}</p></div>
        {plan.notes.length > 0 && <div className="notes">{plan.notes.map((t) => <p key={t}>{inr(t)}</p>)}</div>}
      </div>
    </section>
  );
}

function Tools({ state, panel, setPanel, children }: { state: PlanState; panel: Panel; setPanel: (p: Panel) => void; children: React.ReactNode }) {
  return (
    <div className="tools"><div className="frame">
      <button type="button" className="tool" aria-expanded={panel === "adjust"} onClick={() => setPanel(panel === "adjust" ? null : "adjust")}><Icon name="sliders" /> Budget and time</button>
      {state.plan!.version > 1 && <button type="button" className="tool" disabled={state.busy.size > 0} onClick={() => void state.edit([{ op: "undo" }], { done: "The last change is undone.", undo: false })}><Icon name="undo" /> Undo</button>}
      {children}
    </div></div>
  );
}

export function Weeks({ n, week, setWeek, phone, starts, days }: { n: number; week: number; setWeek: (w: number) => void; phone: boolean; starts: string; days: number }) {
  if (n < 2 && !phone) return null;
  return (
    <div className="weeks frame">
      {phone && <h2>{n < 2 ? (days === 1 ? "The day at a glance" : "All days") : "Week by week"}</h2>}
      {n > 1 && <div role="group" aria-label="Weeks">{Array.from({ length: n }, (_, i) => <button key={i} type="button" className="tool" aria-pressed={i === week} onClick={() => setWeek(i)}>Week {i + 1}{!phone && <small>{span(addDays(starts, i * 7), addDays(starts, Math.min(days, i * 7 + 7) - 1))}</small>}</button>)}</div>}
    </div>
  );
}

/** Requirements that cannot all be met: what clashes, and a button for every fix the server found. */
export function ClashBox({ clash }: { clash: Clash | null }) {
  const need = clash?.suggestions.find((s) => s.change === "budget_per_day")?.value, had = clash?.had;
  return (
    <Glide open={Boolean(clash)}>
      {clash && (
        <section className="clash" role="alert"><div className="frame">
          <div>
            <h2>These don't fit together</h2>
            <p>{clash.message}</p>
            <p>Your diet, allergies and nutrition needs always stay as they are.</p>
          </div>
          {need && had ? (
            <figure>
              <Bars label="You set" value={had} top={need} /><Bars label="It needs about" value={need} top={need} over={had} />
            </figure>
          ) : null}
          <div className="fixes">
            {clash.suggestions.map((s) => (s.go ? <button key={s.text} type="button" className="btn btn-main" onClick={s.go}>{s.text.replace(/\.$/, "")}</button> : <p key={s.text}>{s.text}{["spice", "no_onion_garlic", "no_root"].includes(s.change) && <> <a className="link" href="#/profile">Open my profile</a></>}</p>))}
            {!clash.suggestions.length && <p>Try a bigger budget, more cooking time or fewer things to leave out.</p>}
          </div>
        </div></section>
      )}
    </Glide>
  );
}
function Bars({ label, value, top, over }: { label: string; value: number; top: number; over?: number }) {
  const step = squareStep(top, 16);
  return <div className="bars"><span>{label} <b>{rupees(value)}</b></span><span aria-hidden>{Array.from({ length: Math.round(value / step) }, (_, i) => <i key={i} data-extra={(over !== undefined && i >= Math.round(over / step)) || undefined} />)}</span></div>;
}

/** Dishes that stopped being allowed after the profile changed. */
export function Blocked({ state }: { state: PlanState }) {
  const { can, all, edits, label, opts } = clearBlocked(state.plan!);
  if (!can.length) return null; // Meals already eaten or on a past day keep their lid, but there is nothing left to do about them.
  return (
    <section className="blocked" role="alert"><div className="frame">
      <Icon name="stop" px={3} />
      <div>
        <h2>Do not cook {can.length === 1 ? "one of these meals" : `${can.length} of these meals`}</h2>
        <p>Some dishes no longer fit your diet or allergies. They are covered with a lid below.{all && " Making new meals also changes your other unlocked meals."}</p>
      </div>
      <button type="button" className="btn btn-main" disabled={state.busy.size > 0} onClick={() => void state.edit(edits, opts)}>{label}</button>
    </div></section>
  );
}

/** Meals made for weight loss after weight loss has stopped, because of a new weight or a new goal. */
export function Outdated({ state }: { state: PlanState }) {
  const plan = state.plan!, edits: Edit[] = [{ op: "regenerate" }], busy = touched(plan, edits);
  if (!plan.outdated || !busy.length || clearBlocked(plan).can.length) return null;
  return (
    <section className="blocked unwanted" role="status"><div className="frame">
      <div><h2>You need more food than this plan has</h2><p>{plan.outdated} New meals will match. Locked and eaten meals stay.</p></div>
      <button type="button" className="btn btn-main" disabled={state.busy.size > 0} onClick={() => void state.edit(edits, { busy, done: "New meals made. They no longer aim for weight loss." })}>Make new meals</button>
    </div></section>
  );
}

/** Food you left out after the plan was made. Nothing changes until you say so. */
export function Unwanted({ state }: { state: PlanState }) {
  const plan = state.plan!, { can, foods, dishes, all, edits, label, opts, sign } = clearUnwanted(plan), box = `thali-keep-${plan.id}`;
  if (useRemembered(box) === sign || !can.length || clearBlocked(plan).can.length) return null;
  return (
    <section className="blocked unwanted" role="status"><div className="frame">
      <div>
        <h2>{can.length === 1 ? "One meal has" : `${can.length} meals have`} food you left out</h2>
        <p>You changed your profile after this plan was made. It still has {list(foods.map((f) => f.toLowerCase()))}, in {dishes.length > 3 ? `${dishes.slice(0, 3).join(", ")} and ${dishes.length - 3} more` : list(dishes)}.{all && " Making new meals also changes your other unlocked meals."}</p>
      </div>
      <div className="row"><button type="button" className="btn btn-main" disabled={state.busy.size > 0} onClick={() => void state.edit(edits, opts)}>{label}</button><button type="button" className="btn" onClick={() => remember(box, sign)}>Keep them</button></div>
    </div></section>
  );
}

export function Stopped({ state }: { state: PlanState }) {
  // A doctor's approval does not lift these, so don't send someone to get one.
  const final = state.blocks.filter((b) => /^(unsupported|under_18|very_low)/.test(b.code)), shown = final.length ? final : state.blocks;
  return (
    <Quiet title="We can't plan meals for you yet">
      {shown.map((b) => <p key={b.code}>{inr(b.message)}</p>)}
      <p className="hint">You did nothing wrong. This app is not a doctor, so it stops where a plan needs one.</p>
      <a className="btn btn-main" href="#/profile">Look at my answers</a>
    </Quiet>
  );
}
/** The wait for a new plan. It says what is happening and how long it usually takes, and never fakes progress. */
export function Making({ want, across, mini }: { want: Want; across: boolean; mini: boolean }) {
  const [sec, setSec] = useState(0), usual = usualTime(want.days), first = want.start ?? today();
  useEffect(() => { const t0 = Date.now(), t = setInterval(() => setSec(Math.floor((Date.now() - t0) / 1000)), 250); return () => clearInterval(t); }, []);
  useEffect(() => { scrollTo({ top: 0 }); }, []);
  return (
    <>
      <section className="head making"><div className="frame">
        <h1>Making {want.days === 1 ? "a day" : `${want.days} days`} of meals</h1>
        <div className="wait-row">
          <p role="status">{sec > usual * 1.8 ? "Still working. This one is taking longer than usual." : "Trying dishes against your nutrition needs, budget, cooking time and diet."}</p>
          <p className="clock"><span aria-hidden>{Array.from({ length: Math.max(usual, sec) }, (_, i) => <i key={i} data-on={i < sec || undefined} data-late={i >= usual || undefined} />)}</span>{sec} s, usually about {usual} s</p>
        </div>
      </div></section>
      <div className="cloth"><div className="frame"><Laying days={Array.from({ length: Math.min(7, want.days) }, (_, i) => addDays(first, i))} across={across} mini={mini} /></div></div>
    </>
  );
}

