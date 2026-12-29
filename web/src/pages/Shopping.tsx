import { useEffect, useState } from "react";
import { call, ingredients, type Fail, type Good as G, type Pantry, type Shopping as List } from "../api";
import { Icon } from "../art/Icon";
import { amount, inr, list, perUnit, range, rupees, span, splitName } from "../format";
import { useHome } from "../home";
import { setStage, useStage } from "../path";
import { afterSaves, myPrices } from "../prices";
import { go } from "../route";
import { Next } from "../ui/Path";
import { useData } from "../useData";
import { PriceForm } from "../ui/Paid";
import { Good, Head, Quiet, Sheet, Waiting } from "../ui/bits";

export const GROUPS: Record<string, string> = { veg: "Vegetables", aromatic: "Onion, garlic and herbs", fruit: "Fruit", staple: "Grains and flours", pulse: "Dals and beans", dairy: "Milk and paneer", meat: "Egg, fish and meat", nut: "Nuts and seeds", fat: "Oil and ghee", spice: "Spices", sweet: "Sweet things" };
export const byGroup = <T,>(g: Record<string, T[]>) => [...Object.keys(GROUPS), ...Object.keys(g).filter((k) => !GROUPS[k])].filter((k) => g[k]?.length).map((k) => [k, GROUPS[k] ?? "Other", g[k]] as const);
/** What to show when a page needs a plan and there is none. */
export function NoPlan({ what }: { what: string }) {
  const { state } = useHome();
  if (state.phase === "opening") return <Quiet title={`Opening ${what}`} busy />;
  if (state.phase === "making") return <Quiet title="Your meals are being made" busy><p>This page fills in as soon as they are ready.</p></Quiet>;
  if (state.phase === "unreachable") return <Quiet title={navigator.onLine ? "We can't reach the planner" : "You are offline"}><button type="button" className="btn btn-main" onClick={() => void state.open()}><Icon name="reload" /> Try again</button></Quiet>;
  return <Quiet title={state.phase === "stopped" ? "There is no plan yet" : "Plan some meals first"}><p>{state.phase === "stopped" ? "We can't plan meals for you right now. The Today page says why." : `Then you will find ${what} here.`}</p><a className="btn btn-main" href="#/">{state.phase === "stopped" ? "Go to Today" : "Start planning"}</a></Quiet>;
}

export function Shopping() {
  const { state } = useHome(), { plan, phase } = state;
  if (phase !== "ready" || !plan) return <NoPlan what="your shopping list" />;
  return <Shop key={plan.id} />;
}
function Row({ g, on, flip, onPrice }: { g: G; on: boolean; flip: (k: string) => void; onPrice: () => void }) {
  const [a, b] = splitName(g.name);
  return (
    <li><button type="button" role="checkbox" aria-checked={on} onClick={() => flip(g.key)}>
      <span className="shop-art"><Good id={g.key} />{on && <span className="mark mark-eaten"><Icon name="check" px={1.5} /></span>}</span>
      <span><b>{a}</b>{b && <small>{b}</small>}<span className="shop-need">{amount(g.grams, g.key)}</span></span>
    </button><button type="button" className="shop-price" data-mine={g.price_from === "you" || undefined} onClick={onPrice}><b>{g.cost === null ? "Not known" : `${g.price_from === "you" ? "" : "about "}${rupees(g.cost)}`}</b><small>{g.price_from === "you" ? "Your price" : "Set price"}<span className="sr"> for {a}</span></small></button></li>
  );
}
function AskPrice({ g, onSaved }: { g: G; onSaved: (kilo: number | undefined) => void }) {
  const { data, fail, again } = useData(() => Promise.all([ingredients(), myPrices()]), []);
  if (!data) return <p className="say" role="status">{fail ? <>{inr(fail.message)} <button type="button" className="link" onClick={again}>Try again</button></> : "Opening your price"}</p>;
  return <PriceForm i={data[0].find((i) => i.key === g.key)!} price={data[1][g.key]} need={amount(g.grams, g.key)} onSaved={onSaved} />;
}
function Shop() {
  const { state } = useHome(), plan = state.plan!, trip = useStage(plan) === "shop", box = `thali-bought-${plan.id}`;
  const { data, fail, again } = useData(() => afterSaves(() => call<List>("GET", `/plans/${plan.id}/shopping-list`)), [plan.id, plan.version]);
  const [got, setGot] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem(box) ?? "[]"); } catch { return []; } }), [saving, setSaving] = useState(false), [ask, setAsk] = useState<G | null>(null);
  useEffect(() => { try { localStorage.setItem(box, JSON.stringify(got)); } catch { /* private window */ } }, [got, box]);
  if (!data) return <Waiting fail={fail} again={again} what="your shopping list" />;
  const all = Object.values(data.groups).flat(), bought = all.filter((g) => got.includes(g.key)), left = all.length - bought.length, stop = data.blocked, one = stop.length === 1;
  const flip = (k: string) => setGot((now) => (now.includes(k) ? now.filter((x) => x !== k) : [...now, k]));
  const share = async () => {
    const text = [`Shopping for ${data.household === 1 ? "1 person" : `${data.household} people`}, ${span(data.from ?? data.to, data.to)}`, ...(stop.length ? [`Not complete: ${one ? "1 dish" : `${stop.length} dishes`} must be replaced first`] : []), ...byGroup(data.groups).flatMap(([, name, items]) => { const open = items.filter((g) => !got.includes(g.key)); return open.length ? ["", name, ...open.map((g) => `${splitName(g.name)[0]}, ${amount(g.grams, g.key)}`)] : []; })].join("\n");
    try {
      if (matchMedia("(pointer: coarse)").matches && navigator.share) await navigator.share({ text });
      else { await navigator.clipboard.writeText(text); state.setNote({ text: "The list is copied. You can paste it anywhere." }); }
    } catch (e) { if ((e as Error).name !== "AbortError") state.setNote({ text: "This browser did not let us copy the list.", tone: "problem" }); }
  };
  const keep = async () => { // what you bought is added to what was already there
    setSaving(true);
    try {
      const now = await call<Pantry>("GET", "/pantry"), next = { ...now };
      for (const g of bought) if (now[g.key] !== null) next[g.key] = (now[g.key] ?? 0) + g.grams;
      await call("PUT", "/pantry", next);
      setGot(got.filter((k) => !bought.some((g) => g.key === k)));
      state.setNote({ text: `${bought.length} ${bought.length === 1 ? "thing is" : "things are"} in your kitchen now.` });
      again();
      setSaving(false);
      return true;
    } catch (e) { state.setNote({ text: inr((e as Fail).message), tone: "problem" }); }
    setSaving(false);
    return false;
  };
  const done = async () => { if (bought.length && !(await keep())) return; setStage(plan.id, "cook"); go("#/"); };
  return (
    <>
      <Head title="Shopping list" lead={data.from ? `We made this list from your meals for ${span(data.from, data.to)}, for ${data.household === 1 ? "one person" : `${data.household} people`}. It leaves out what you have at home and meals you have eaten.` : `This plan ended on ${span(data.to, data.to)}.`}>
        {all.length > 0 && <div className="cost"><p><b>{range(data.cost)}</b> for everything on the list</p><p className="hint">{inr(data.note)} <a className="link" href="#/prices">Set your prices</a></p></div>}
      </Head>
      <div className="tools sticky"><div className="frame">
        <p className="tool tool-say" role="status">{all.length === 0 ? (stop.length ? "Nothing to buy yet" : "Nothing to buy") : left ? `${left} of ${all.length} to buy` : "You have everything"}</p>
        <button type="button" className="tool" disabled={!left} onClick={() => void share()}><Icon name="copy" /> Copy the list</button>
        {!trip && <button type="button" className="tool" disabled={!bought.length || saving} onClick={() => void keep()}><Icon name="jar" /> <span>Put {bought.length || ""} ticked in my kitchen</span></button>}
      </div></div>
      {stop.length > 0 && <p className="frame say">This list is not complete. We left out what is needed for {one ? "a dish" : `${stop.length} dishes`} you should not cook: {list(stop.map((b) => splitName(b.name)[0]))}. {one ? "It does" : "They do"} not fit your diet or allergies now. <a className="link" href="#/meals">Replace {one ? "it" : "them"} before you shop</a></p>}
      <div className="cloth market"><div className="frame">
        {byGroup(data.groups).map(([k, name, items]) => <section key={k} aria-label={name}><h2>{name}</h2><ul className="shop">{[...items].sort((a, b) => b.grams - a.grams).map((g) => <Row key={g.key} g={g} on={got.includes(g.key)} flip={flip} onPrice={() => setAsk(g)} />)}</ul></section>)}
        {!all.length && !stop.length && <p className="lead">{!data.from ? <>There is nothing left to buy for it. <a className="link" href="#/start">Plan the next days</a></> : data.already_at_home.length ? "Everything you need is in your kitchen already." : "You have marked every meal that is left as eaten."}</p>}
      </div></div>
      <div className="frame shop-foot">
        <section><h2>Already in your kitchen</h2><p>{data.already_at_home.length ? `${list(data.already_at_home.map((n) => splitName(n)[0]))}.` : "Nothing yet. Tick what you buy and put it in your kitchen, or add things on the Kitchen page."}</p><a className="link" href="#/kitchen">Open your kitchen</a></section>
        {data.no_price.length > 0 && <section><h2>Price not known</h2><p>{list(data.no_price.map((n) => splitName(n)[0]))}. {data.no_price.length === 1 ? "It is" : "They are"} not in the total above. Press “Set price” next to {data.no_price.length === 1 ? "it" : "them"} to add one.</p></section>}
      </div>
      <Sheet open={ask !== null} title={ask ? splitName(ask.name)[0] : ""} onClose={() => setAsk(null)}>{ask && <AskPrice key={ask.key} g={ask} onSaved={(k) => { setAsk(null); state.setNote({ text: k === undefined ? `${splitName(ask.name)[0]} uses our estimate again.` : `${splitName(ask.name)[0]} is ${rupees(k)} ${perUnit(ask.key)} from now on.` }); again(); void state.refresh(); }} />}</Sheet>
      {trip && <Next say={bought.length ? `${bought.length} ticked. ${bought.length === 1 ? "It goes" : "They go"} to your kitchen${left ? ", and the rest stays on this list" : ""}.` : all.length ? "Tick what you buy. You can come back to this list at any time." : "You have everything you need."}><button type="button" className="btn btn-main btn-big" aria-busy={saving} onClick={() => void done()}>{saving ? "Saving" : bought.length ? "Done shopping, start cooking" : all.length ? "Skip, show me what to cook" : "Start cooking"} <Icon name="right" /></button></Next>}
    </>
  );
}
