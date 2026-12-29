import { useEffect, useRef } from "react";
import { SLOTS, type NewPlan as Want } from "../api";
import { cap, inr, span } from "../format";
import { useHome } from "../home";
import { whereNow } from "../path";
import { carry } from "../plan";
import { go } from "../route";
import { NewPlan } from "../ui/NewPlan";
import { Plate } from "../ui/Plate";
import { useMedia } from "../ui/useMedia";
import { ClashBox, Making, Stopped } from "./Meals";
import { NoPlan } from "./Shopping";

/** Step 2. How many days and what you can spend. When the meals are made, you go straight on to them. */
export function PlanPage() {
  const { state, session } = useHome(), { plan, phase } = state, wide = useMedia("(min-width: 1080px)"), phone = useMedia("(max-width: 639px)"), before = useRef(plan?.id);
  useEffect(() => { state.setClash(null); return () => state.setClash(null); }, []); // eslint-disable-line
  useEffect(() => { if (phase !== "ready" || !plan || plan.id === before.current) return; if (state.asked) go("#/meals"); else before.current = plan.id; }, [plan?.id, phase]); // eslint-disable-line
  if (phase === "stopped") return <Stopped state={state} />;
  if (phase === "making") return <Making want={state.asked!} across={wide} mini={phone} />;
  if (phase !== "ready" && phase !== "empty") return <NoPlan what="your plan" />;
  const s = state.asked ?? plan?.settings, start: Want = session.clash ? { days: 7, budget_per_day: 35, strict_budget: true } : s ? { days: s.days, budget_per_day: s.budget_per_day, strict_budget: s.strict_budget, start: state.asked?.start } : { days: 7, budget_per_day: 120, strict_budget: false };
  return (
    <>
      <ClashBox clash={state.clash} />
      <section className="head"><div className="frame"><div><h1>How many days, and what can you spend?</h1><p className="lead">You get breakfast, lunch, a snack and dinner for each day. Next, you look through them and swap what you don't like.</p></div>
        {plan && whereNow(plan).when !== "over" && <div className="notes"><p>You have a plan for {span(plan.days[0].date, plan.days[plan.days.length - 1].date)}. The new one takes its place, and locked meals do not carry over.</p></div>}
        {state.notices.length > 0 && <div className="notes">{state.notices.map((n) => <p key={n.code}>{inr(n.message)}</p>)}</div>}
      </div></section>
      {/* A new plan keeps the time, variety and left-out foods of the last one. */}
      <NewPlan key={String(session.clash)} start={start} onMake={(w) => void state.make(plan ? { ...carry(plan.settings), ...w } : w)}>
        <div className="cloth idle"><div className="frame">{SLOTS.map((x) => <figure key={x}><Plate items={[]} size={wide ? 76 : 40} px={2} /><figcaption>{cap(x)}</figcaption></figure>)}</div></div>
      </NewPlan>
    </>
  );
}
