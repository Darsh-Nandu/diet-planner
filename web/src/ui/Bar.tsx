import { useEffect, useState } from "react";
import { Icon } from "../art/Icon";
import { REASONS, useHome } from "../home";
import type { Note, PlanState } from "../plan";
import { usualTime } from "./NewPlan";

/** One line at the bottom edge for what just happened. */
export function Bar({ state }: { state: PlanState }) {
  const { note, stale } = state, [off, setOff] = useState(!navigator.onLine);
  useEffect(() => { const f = () => setOff(!navigator.onLine); addEventListener("online", f); addEventListener("offline", f); return () => { removeEventListener("online", f); removeEventListener("offline", f); }; }, []);
  useEffect(() => { if (!note || note.tone === "problem") return; const t = setTimeout(() => state.setNote(null), note.swapped ? 20000 : 9000); return () => clearTimeout(t); }, [note]); // eslint-disable-line
  const making = state.busy.size > 1, show = stale || off || making || Boolean(note);
  return (
    <div className="bar" data-show={show || undefined} data-tone={stale || off || note?.tone === "problem" ? "problem" : undefined} role="status" aria-live="polite">
      <div className="frame">
        {stale ? <><p><b>This plan changed on another device.</b> Your last change was not saved. Reload to see the latest plan.</p><button type="button" className="btn" onClick={() => void state.open()}><Icon name="reload" /> Reload the plan</button></>
          : off ? <p><b>You are offline.</b> You can look at the plan, but changes need a connection.</p>
          : making ? <p>Making {state.busy.size} new meals. This usually takes about {usualTime(state.plan?.days.length ?? 7)} seconds.</p>
          : note && <>
            <p>{note.text}</p>
            {note.undo && <button type="button" className="btn" onClick={() => void state.edit([{ op: "undo" }], { done: "The last change is undone.", undo: false })}><Icon name="undo" /> Undo</button>}
            {note.retry && <button type="button" className="btn" onClick={note.retry}>Try again</button>}
            <button type="button" className="btn btn-icon" aria-label="Hide this message" onClick={() => state.setNote(null)}><Icon name="close" px={1} /></button>
          </>}
        {note?.swapped && !stale && !off && !making && <Why key={note.swapped.dish + note.text} state={state} swapped={note.swapped} />}
      </div>
    </div>
  );
}

/** After a swap you may say why. Nothing is learned from a swap unless you do. */
function Why({ state, swapped }: { state: PlanState; swapped: NonNullable<Note["swapped"]> }) {
  const { taste } = useHome();
  return (
    <div className="why" role="group" aria-label={`Why did you swap ${swapped.name}?`}>
      <span>Why? <small>You can skip this. It helps later plans.</small></span>
      {REASONS.map(([r, text]) => <button key={r} type="button" className="btn" onClick={() => void taste.tell(swapped.dish, "swap_out", r).then((ok) => ok && state.setNote({ text: "Thanks. Later plans will keep that in mind." }))}>{text}</button>)}
    </div>
  );
}
