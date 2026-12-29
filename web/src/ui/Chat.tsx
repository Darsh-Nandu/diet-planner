import { useId, useState } from "react";
import { call, type Edit, type Fail } from "../api";
import { Icon } from "../art/Icon";
import { inr } from "../format";
import { touched, type PlanState } from "../plan";

/** `missed` holds the parts of the message that no change covers, in the person's own words. */
export type Proposal = { id: number; said: string; reply: string; source: "rules" | "model" | "safety"; summary: string[]; edits: Edit[]; missed: string[] };
/** Say what you want in your own words. This only asks; nothing changes until you confirm. */
export function Ask({ state, onOffer }: { state: PlanState; onOffer: (p: Proposal) => void }) {
  const [text, setText] = useState(""), [asking, setAsking] = useState(false), id = useId(), plan = state.plan!;
  const send = async () => {
    const said = text.trim();
    if (!said || asking) return;
    setAsking(true);
    try {
      const r = await call<Omit<Proposal, "id" | "said">>("POST", `/plans/${plan.id}/chat`, { message: said });
      onOffer({ ...r, said, id: Date.now() });
      setText(r.missed.join(", ")); // What was not used stays in the box, ready to be said another way.
    } catch (e) { state.setNote({ text: inr((e as Fail).message), tone: "problem" }); }
    setAsking(false);
  };
  return (
    <form className="ask" aria-busy={asking} onSubmit={(e) => { e.preventDefault(); void send(); }}>
      <div><label className="sr" htmlFor={id}>Ask for a change</label>
      <input id={id} value={text} maxLength={500} autoComplete="off" enterKeyHint="send" placeholder="Ask for a change, like “no brinjal”" onChange={(e) => setText(e.target.value)} /></div>
      <button type="submit" className="btn btn-icon" aria-label="Send" disabled={!text.trim() || asking}><Icon name="send" /></button>
    </form>
  );
}
/** What the planner understood. You can check it against your own words before saying yes. */
export function Offer({ offer, state, onClose }: { offer: Proposal; state: PlanState; onClose: () => void }) {
  const { edits, summary, said, reply, source, missed } = offer, any = edits.length > 0, advice = any && source === "safety", n = any ? touched(state.plan!, edits).length : 0;
  const yes = () => { onClose(); void state.edit(edits, { busy: touched(state.plan!, edits), done: `Done. ${summary.map(inr).join(". ")}.`, undo: !edits.some((e) => e.op === "undo") }); };
  return (
    <section className="panel offer" role="status"><div className="frame">
      <p className="said"><span>You said</span> {said}</p>
      <div>
        {advice && <p className="reply">{inr(reply)}</p>}
        {any ? <><h2>{summary.length === 1 ? "This will change" : `These ${summary.length} things will change`}</h2><ul>{summary.map((s) => <li key={s}><Icon name="check" /> {inr(s)}</li>)}</ul></> : <p className="reply">{inr(reply)}</p>}
        {any && !advice && missed.length > 0 && <div className="missed">
          <h2>We could not use {missed.length === 1 ? "this part" : "these parts"}</h2>
          <ul>{missed.map((m, i) => <li key={i}><q>{m}</q></li>)}</ul>
          <p className="hint">Still in the box above, so you can say {missed.length === 1 ? "it" : "them"} another way.</p>
        </div>}
        {any && <p className="hint">Nothing has changed yet.{source === "model" && " Check that this covers everything you asked for."}{n > 0 && ` Up to ${n} ${n === 1 ? "meal" : "meals"} can change. Locked and eaten meals stay.`}</p>}
        <div className="row">
          {any && <button type="button" className="btn btn-main" disabled={state.busy.size > 0} onClick={yes}>Make {summary.length === 1 ? "this change" : "these changes"}</button>}
          <button type="button" className="btn" onClick={onClose}>{any ? "Cancel" : "Close"}</button>
        </div>
      </div>
    </div></section>
  );
}
