import { useCallback, useEffect, useId, useRef, useState } from "react";
import { call, type Edit, type Fail } from "../api";
import { Icon } from "../art/Icon";
import { inr } from "../format";
import { useHome } from "../home";
import { clearBlocked, clearUnwanted, touched, type PlanState } from "../plan";
import { go } from "../route";
import { switchTheme, theme } from "./theme";

/** What the planner understood. `done` is saved already and can be undone; `edits` wait for a yes; `missed` is what no part of it covers. */
export type Reply = {
  reply: string; source: "rules" | "model" | "safety"; done: string[]; undo: string | null; summary: string[]; edits: Edit[]; missed: string[];
  dishes: { id: string; name: string; minutes: number }[]; link: "profile" | "plan" | null;
  /** Changes that take a protection away. They are saved only when `id` comes back with a yes. */
  confirm?: { id: string; say: string[] } | null; look?: "light" | "dark" | null;
};
/** `over` says how a turn ended: undone, or its changes were made or turned down. */
export type Turn = { id: number; said: string; got?: Reply; ask?: string; fail?: string; over?: string; undone?: boolean };
const MORE = ["What is for dinner tomorrow?", "What can I cook with potatoes?", "No brinjal this week"];

/** The conversation. It lasts while the page is open and is not stored anywhere. */
export function useChat(state: PlanState) {
  const [open, setOpen] = useState(false), [turns, setTurns] = useState<Turn[]>([]), [busy, setBusy] = useState(false), [saved, setSaved] = useState(0), working = useRef(false);
  const put = (id: number, t: Partial<Turn>) => setTurns((all) => all.map((x) => (x.id === id ? { ...x, ...t } : x)));
  const { plan, refresh, open: reopen } = state;
  /** Something was saved, so the plan and the page behind the window are read again. */
  const fresh = useCallback(async () => { setSaved((n) => n + 1); await (plan ? refresh() : reopen()); }, [plan, refresh, reopen]);
  const run = async (id: number, said: string, before: Turn[]) => {
    if (working.current) return;
    working.current = true; setBusy(true);
    put(id, { ask: undefined, fail: undefined });
    const history = before.filter((t) => t.got && !t.undone).slice(-3).flatMap((t) => [{ role: "user", text: t.said }, { role: "assistant", text: ([t.got!.reply, ...t.got!.done, ...t.got!.summary].filter(Boolean).join(". ") || "OK").slice(0, 700) }]);
    try {
      const r = await call<Reply | { ask: true; provider: string }>("POST", "/chat", { message: said, history, ...(plan && { plan_id: plan.id }) });
      if ("ask" in r) put(id, { ask: r.provider });
      else { put(id, { got: r }); if (r.look && r.look !== theme()) switchTheme(); if (r.undo) await fresh(); }
    } catch (e) { put(id, { fail: inr((e as Fail).message) }); }
    working.current = false; setBusy(false);
  };
  const send = (said: string) => {
    if (!said.trim() || working.current) return false;
    const t = { id: Date.now(), said: said.trim() };
    setTurns([...turns.filter((x) => !x.ask), t]); setOpen(true);
    void run(t.id, t.said, turns);
    return true;
  };
  const choose = async (t: Turn, allowed: boolean) => {
    try { await call("PUT", "/chat/smart", { allowed }); void run(t.id, t.said, turns.filter((x) => x.id !== t.id)); } catch (e) { put(t.id, { ask: undefined, fail: inr((e as Fail).message) }); }
  };
  const undo = async (t: Turn) => {
    try { await call("POST", "/chat/undo", { ticket: t.got!.undo }); put(t.id, { over: "Undone. It is back to how it was.", undone: true }); await fresh(); } catch (e) { put(t.id, { over: inr((e as Fail).message) }); }
  };
  const confirm = async (t: Turn) => {
    if (working.current) return;
    working.current = true; setBusy(true);
    try { const r = await call<Reply>("POST", "/chat/confirm", { ticket: t.got!.confirm!.id }); put(t.id, { got: { ...r, done: [...t.got!.done, ...r.done], undo: r.undo ?? t.got!.undo } }); if (r.undo) await fresh(); }
    catch (e) { put(t.id, { over: inr((e as Fail).message) }); }
    working.current = false; setBusy(false);
  };
  const clear = () => { if (!working.current) setTurns([]); };
  return { confirm, clear, open, setOpen, turns, busy, saved, send, again: (t: Turn) => void run(t.id, t.said, turns.filter((x) => x.id !== t.id)), choose, undo, end: (t: Turn, over: string) => put(t.id, { over }) };
}
export type ChatState = ReturnType<typeof useChat>;

/** One line to type in. It is on the meals page and at the foot of the chat window. */
export function Ask({ focus }: { focus?: boolean }) {
  const { chat } = useHome(), [text, setText] = useState(""), id = useId(), box = useRef<HTMLInputElement>(null);
  /** Typing can go on at once, but a phone keyboard would cover the answer. */
  useEffect(() => { const at = document.activeElement; if (focus && !chat.busy && matchMedia("(hover: hover)").matches && (!at || at === document.body || at.closest(".chat header"))) box.current?.focus(); }, [focus, chat.busy, chat.turns]);
  return (
    <form className="ask" aria-busy={chat.busy} onSubmit={(e) => { e.preventDefault(); if (chat.send(text)) setText(""); }}>
      <div><label className="sr" htmlFor={id}>Ask or tell us something</label>
      <input ref={box} id={id} value={text} maxLength={500} autoComplete="off" enterKeyHint="send" placeholder="Ask, or tell us, like “no brinjal”" onChange={(e) => setText(e.target.value)} /></div>
      <button type="submit" className="btn btn-icon" aria-label="Send" disabled={!text.trim() || chat.busy}><Icon name="send" /></button>
    </form>
  );
}

/** The answer to one message: what was saved, what waits for a yes, and what was not understood. */
export function Answer({ turn, state, last, chat }: { turn: Turn; state: PlanState; last: boolean; chat: Pick<ChatState, "undo" | "end" | "setOpen" | "confirm"> }) {
  const { reply, done, undo, edits, summary, missed, dishes, link, confirm } = turn.got!, plan = state.plan, n = plan && edits.length ? touched(plan, edits).length : 0, busy = state.busy.size > 0;
  const leave = () => chat.setOpen(false);
  const make = (e: Edit[], o: Parameters<PlanState["edit"]>[1], over: string) => { chat.end(turn, over); leave(); go("#/meals"); void state.edit(e, o); };
  const fix = last && undo && !turn.over && plan && state.phase === "ready" ? [clearBlocked(plan), clearUnwanted(plan)].find((x) => x.can.length) : undefined;
  return (
    <div className="answer">
      {done.length > 0 && <ul className="saved" data-undone={turn.over ? true : undefined}>{done.map((d) => <li key={d}><Icon name="check" /> {inr(d)}</li>)}</ul>}
      {reply && <p>{inr(reply)}</p>}
      {dishes.length > 0 && <ul className="found">{dishes.map((d) => <li key={d.id}><a href={`#/dish/${d.id}`} onClick={leave}>{d.name} <small>{d.minutes} min</small> <Icon name="right" px={1} /></a></li>)}</ul>}
      {edits.length > 0 && <><h3>{summary.length === 1 ? "This will change" : `These ${summary.length} things will change`}</h3><ul>{summary.map((s) => <li key={s}>{inr(s)}</li>)}</ul></>}
      {confirm && <><h3>{turn.over ? "You were asked about this" : "Please check this first"}</h3><ul>{confirm.say.map((s) => <li key={s}>{s}</li>)}</ul></>}
      {missed.length > 0 && <p className="missed">We could not use {missed.map((m, i) => <span key={i}>{i > 0 && ", "}<q>{m}</q></span>)}. Please say it another way.</p>}
      {edits.length > 0 && !turn.over && <p className="hint">Your meals have not changed yet.{n > 0 && ` Up to ${n} ${n === 1 ? "meal" : "meals"} can change. Locked and eaten meals stay.`}</p>}
      {fix && <p>{fix.can.length === 1 ? "One planned meal does" : `${fix.can.length} planned meals do`} not fit this.</p>}
      {turn.over && <p className="hint" role="status">{turn.over}</p>}
      <div className="row">
        {fix && <button type="button" className="btn btn-main" disabled={busy} onClick={() => make(fix.edits, fix.opts, "New meals were asked for.")}>{fix.label}</button>}
        {confirm && !turn.over && <>
          <button type="button" className="btn btn-main" onClick={() => void chat.confirm(turn)}>Yes, change it</button>
          <button type="button" className="btn" onClick={() => chat.end(turn, "Left as it was.")}>No, leave it</button></>}
        {edits.length > 0 && !confirm && !turn.over && <>
          <button type="button" className="btn btn-main" disabled={busy || !plan} onClick={() => make(edits, { busy: touched(plan!, edits), done: `Done. ${summary.map(inr).join(". ")}.`, undo: !edits.some((e) => e.op === "undo") }, "You said yes to this.")}>Make {summary.length === 1 ? "this change" : "these changes"}</button>
          <button type="button" className="btn" onClick={() => chat.end(turn, "Left as it was.")}>No, leave it</button></>}
        {undo && !turn.over && <button type="button" className="btn" onClick={() => void chat.undo(turn)}><Icon name="undo" /> Undo</button>}
        {link === "plan" && <a className="btn" href="#/plan" onClick={leave}>Make a new plan</a>}
        {link === "profile" && <a className="btn" href="#/profile" onClick={leave}>Open my profile</a>}
      </div>
    </div>
  );
}

/** Asked once, before anything someone types goes to another company. */
function Permission({ turn }: { turn: Turn }) {
  const { chat } = useHome();
  return (
    <div className="answer" role="group" aria-label="Smart chat">
      <h3>Use the smart chat?</h3>
      <p>It understands you much better. For that, your messages go to an AI service outside this app ({turn.ask}), with your planned meals, your kitchen list, your diet and the foods you never want.</p>
      <p>We do not send your email or the health answers saved in your profile. If you type a health detail here, it is sent as part of your message.</p>
      <div className="row"><button type="button" className="btn btn-main" onClick={() => void chat.choose(turn, true)}>Yes, use it</button><button type="button" className="btn" onClick={() => void chat.choose(turn, false)}>No, keep it simple</button></div>
      <p className="hint">You can change this in Settings.</p>
    </div>
  );
}

/** The chat, beside the page on a laptop and over it on a phone. */
export function ChatWindow() {
  const { chat, state } = useHome(), { open, turns, busy } = chat, box = useRef<HTMLDialogElement>(null), end = useRef<HTMLDivElement>(null), id = useId();
  useEffect(() => { const d = box.current!; if (open && !d.open) { d.showModal(); if (matchMedia("(hover: hover)").matches) d.querySelector("input")?.focus(); } else if (!open && d.open) d.close(); }, [open]);
  const now = turns.at(-1);
  useEffect(() => { if (open) end.current?.lastElementChild?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }, [open, turns.length, now?.got, now?.ask]);
  return (
    <dialog ref={box} className="chat" aria-labelledby={id} onClose={() => open && chat.setOpen(false)} onCancel={(e) => { e.preventDefault(); chat.setOpen(false); }} onClick={(e) => e.target === box.current && chat.setOpen(false)}>
      <div className="chat-box">
        <header><h2 id={id}>Ask Thali</h2>{turns.length > 0 && <button type="button" className="clear" disabled={busy} onClick={() => { chat.clear(); box.current?.querySelector("input")?.focus(); }}><Icon name="bin" /> Clear chat</button>}<button type="button" className="btn btn-icon" aria-label="Close" onClick={() => chat.setOpen(false)}><Icon name="close" /></button></header>
        <div className="talk" ref={end} aria-live="polite">
          {!turns.length && <section>
            <p>Tell us something about you, and we save it: an allergy, a food you hate, what is in your kitchen. Ask for changes to your meals, or ask a question.</p>
            <ul className="tries">{MORE.map((m) => <li key={m}><button type="button" className="btn" onClick={() => chat.send(m)}>{m}</button></li>)}</ul>
          </section>}
          {turns.map((t, i) => (
            <section key={t.id}>
              <p className="said"><span>You</span> {t.said}</p>
              {t.ask ? <Permission turn={t} /> : t.fail ? <div className="answer"><p role="alert">{t.fail}</p><div className="row"><button type="button" className="btn" disabled={busy} onClick={() => chat.again(t)}>Try again</button></div></div>
                : t.got ? <Answer turn={t} state={state} last={i === turns.length - 1} chat={chat} /> : <p className="reading">Reading your message</p>}
            </section>
          ))}
        </div>
        <footer><Ask focus={open} /><p className="hint">The chat can get things wrong, so check what it saved. It is not medical advice.</p></footer>
      </div>
    </dialog>
  );
}
