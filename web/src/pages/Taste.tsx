import { useEffect, useMemo, useState } from "react";
import { call, type Belief, type Fail } from "../api";
import { Icon } from "../art/Icon";
import { cap, inr, rupees } from "../format";
import { useHome } from "../home";
import { useData } from "../useData";
import { Head, Waiting } from "../ui/bits";
import { Plate } from "../ui/Plate";
import { Rate } from "../ui/Rate";
import { useMedia } from "../ui/useMedia";

type Tip = { dish: string; name: string; cost: number | null; minutes: number; why: string[] };
export function TastePage() {
  const { state, taste } = useHome(), learned = useData(() => call<{ signals: number; learned: Belief[] }>("GET", "/taste"), []), deck = useData(() => call<{ dishes: Tip[] }>("GET", "/recommendations?limit=50"), []);
  const [sure, setSure] = useState(false), [busy, setBusy] = useState(false);
  useEffect(() => { taste.load(); }, []); // eslint-disable-line
  if (!learned.data) return <Waiting fail={learned.fail} again={learned.again} what="your taste" />;
  const { signals, learned: all } = learned.data, likes = all.filter((b) => b.direction === "likes"), avoids = all.filter((b) => b.direction === "avoids");
  const reset = async () => {
    setBusy(true);
    try { await call("DELETE", "/taste"); taste.clear(); learned.again(); deck.again(); setSure(false); state.setNote({ text: "Done. We have forgotten what you liked and did not like." }); }
    catch (e) { state.setNote({ text: inr((e as Fail).message), tone: "problem" }); }
    setBusy(false);
  };
  const Side = ({ title, list, none }: { title: string; list: Belief[]; none: string }) => <div><h3>{title}</h3>{list.length ? <ul>{list.map((b) => <li key={b.topic} className="belief"><b>{cap(b.topic)}</b><span className="sq-row" aria-hidden style={{ "--of": 10 } as React.CSSProperties}>{Array.from({ length: 10 }, (_, i) => <i key={i} data-on={i < Math.round(b.confidence * 10) || undefined} />)}</span><small>liked {b.liked} of {b.rated} rated, {b.confidence > 0.75 ? "fairly sure" : b.confidence > 0.4 ? "still learning" : "just a hint"}</small></li>)}</ul> : <p className="hint">{none}</p>}</div>;
  return (
    <>
      <Head title="What we've learned about your taste" lead="This comes only from dishes you rate and swaps you explain. Allergies, diet and nutrition always come first." />
      <Deck tips={deck.data?.dishes ?? null} fail={deck.fail} onRated={learned.again} />
      <section className="frame block">
        <h2>So far</h2>
        {signals === 0 ? <p>Nothing yet. Rate a few dishes above and the first patterns will show here.</p> : <div className="aims"><Side title="You seem to like" list={likes} none="Nothing clear yet." /><Side title="You seem to avoid" list={avoids} none="Nothing clear yet." /></div>}
        {signals > 0 && <div className="reset">{sure ? <><p><b>Forget all {signals} {signals === 1 ? "answer" : "answers"}?</b> This can't be undone. Your profile and plan stay.</p><div className="row"><button type="button" className="btn btn-main" disabled={busy} onClick={() => void reset()}>Yes, forget them</button><button type="button" className="btn" onClick={() => setSure(false)}>Keep them</button></div></> : <button type="button" className="btn" onClick={() => setSure(true)}><Icon name="bin" /> Start over</button>}</div>}
      </section>
    </>
  );
}
/** One dish at a time to say something about. */
function Deck({ tips, fail, onRated }: { tips: Tip[] | null; fail: Fail | null; onRated: () => void }) {
  const { taste } = useHome(), wide = useMedia("(min-width: 640px)"), [seen, setSeen] = useState<string[]>([]), skip = useMemo(() => new Set(taste.known ? Object.keys(taste.opinions).filter((d) => !seen.includes(d)) : []), [taste.known]); // eslint-disable-line
  const left = (tips ?? []).filter((t) => !skip.has(t.dish) && !seen.includes(t.dish)), now = left[0], items = useMemo(() => (now ? [{ dish: now.dish, name: now.name, role: "main", servings: 1 }] : []), [now?.dish]); // eslint-disable-line
  const next = () => { if (now) setSeen((s) => [...s, now.dish]); };
  return (
    <section className="cloth deck" aria-label="Rate dishes"><div className="frame">
      <Plate items={items} size={92} px={wide ? 4 : 3} busy={!tips && !fail} />
      <div>{now ? <>
        <p className="hint">Would you eat this?</p>
        <h2 aria-live="polite"><a href={`#/dish/${now.dish}`}>{now.name}</a></h2>
        <p>{now.cost === null ? "Price not known" : `About ${rupees(now.cost)}`}, {now.minutes} min from start to finish.</p>
        <Rate key={now.dish} dish={now.dish} name={now.name} onDone={() => { onRated(); next(); }} />
        <button type="button" className="btn deck-skip" onClick={next}>Skip <Icon name="right" /></button>
      </> : <><h2>{fail ? "We can't fetch dishes right now" : tips ? "That's all for now" : "Finding dishes"}</h2><p>{fail ? inr(fail.message) : tips ? "You have been through every dish we picked. Thank you." : ""}</p></>}</div>
    </div></section>
  );
}
