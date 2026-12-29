import { useId, useState } from "react";
import { call, ingredients, type Fail, type Ingredient, type Pantry } from "../api";
import { Icon } from "../art/Icon";
import { amount, inr, perUnit, rupees, splitName } from "../format";
import { useHome } from "../home";
import { useData } from "../useData";
import { PaidBox, usePaid } from "../ui/Paid";
import { myPrices, savePrice } from "../prices";
import { Good, Head, Num, Sheet, Tick, Waiting } from "../ui/bits";
import { Goods, Search, useSearch } from "../ui/Pick";
import { Snap } from "../ui/Snap";
import { byGroup } from "./Shopping";

/** What is at home, and what you pay for things. Tap anything to change either. */
export function Kitchen() {
  const { state } = useHome(), [q, setQ] = useState(""), { found, looking } = useSearch(q), [pick, setPick] = useState<string | null>(null), [tab, setTab] = useState("veg");
  const { data, fail, again, set } = useData(() => Promise.all([ingredients(), call<Pantry>("GET", "/pantry"), myPrices()]), [state.plan?.version]); // undoing "I ate this" puts food back
  if (!data) return <Waiting fail={fail} again={again} what="your kitchen" />;
  const [all, pantry, prices] = data, one = all.find((i) => i.key === pick), have = all.filter((i) => i.key in pantry), priced = all.filter((i) => i.key in prices);
  const groups = byGroup(all.reduce<Record<string, Ingredient[]>>((g, i) => { (g[i.group] ??= []).push(i); return g; }, {}));
  const say = (i: Ingredient) => <>{i.key in pantry && <small className="have">{pantry[i.key] === null ? "Some at home" : `${amount(pantry[i.key]!, i.key)} at home`}</small>}<small>{i.key in prices ? `${rupees(prices[i.key])} ${perUnit(i.key)}, your price` : i.price_estimate === null ? "Price not known" : `about ${rupees(i.price_estimate)} ${perUnit(i.key)}`}</small></>;
  const save = async (k: string, home: number | null | undefined, price: number | undefined, pack: number) => {
    const p = { ...pantry }, c = { ...prices };
    if (home === undefined) delete p[k]; else p[k] = home;
    if (price === undefined) delete c[k]; else c[k] = price;
    try {
      // Read both again first: saving replaces the whole list, and another device may have added to it.
      if (home !== pantry[k]) { const now = await call<Pantry>("GET", "/pantry"); if (home === undefined) delete now[k]; else now[k] = home; await call("PUT", "/pantry", now); Object.assign(p, now); }
      if (price !== prices[k]) Object.assign(c, await savePrice(k, price, pack));
      set([all, p, c]); setPick(null);
      state.setNote({ text: `${splitName(all.find((i) => i.key === k)!.name)[0]} is saved.` });
      void state.refresh();
    } catch (e) { return inr((e as Fail).message); }
  };
  const addAll = async (keys: string[]) => {
    try {
      const now = await call<Pantry>("GET", "/pantry");
      for (const k of keys) if (!(k in now)) now[k] = null; // an amount already saved stays
      await call("PUT", "/pantry", now);
      set([all, now, prices]);
      state.setNote({ text: `${keys.length} ${keys.length === 1 ? "thing is" : "things are"} on your shelves now. Tap one to set how much.` });
      void state.refresh();
    } catch (e) { return inr((e as Fail).message); }
  };
  return (
    <>
      <Head title="Your kitchen" lead="Tell us what you have and what you pay. The shopping list leaves out what is at home, and costs use your prices." />
      <div className="frame kitchen-find"><Search q={q} set={setQ} label="Find an ingredient" hint="atta, tomato, haldi" />
        {q.trim() && (found.length ? <Goods items={found.slice(0, 12)} note={say} onPick={(i) => setPick(i.key)} /> : <p className="hint" role="status">{looking ? "Looking for other spellings." : "We don't have an ingredient like that. Try another name."}</p>)}
        <Snap all={all} has={(k) => k in pantry} add={addAll} />
      </div>
      <div className="cloth rack"><div className="frame">
        <h2>At home</h2>
        {have.length ? <ul className="shelf">{have.map((i) => <li key={i.key}><button type="button" onClick={() => setPick(i.key)}><Good id={i.key} /><b>{splitName(i.name)[0]}</b><small>{pantry[i.key] === null ? "some" : amount(pantry[i.key]!, i.key)}</small></button></li>)}</ul>
          : <p className="lead">Your shelves are empty. Find something above, or tick things off your <a className="link" href="#/shopping">shopping list</a>.</p>}
        <p className="hint">When you press “I ate this”, the food that meal used comes off these shelves. Things marked “some” stay, because we don't know how much you have.</p>
      </div></div>
      <div className="frame">
        <section className="block"><h2>Your prices</h2><p>{priced.length ? `You set ${priced.length} of ${all.length} prices. The rest are our rough estimates.` : "All costs use our rough estimates now. Type what you really pay to make them closer."}</p><a className="btn btn-main gap" href="#/prices"><Icon name="tag" /> Set your prices</a></section>
        <section className="block"><h2>All ingredients</h2>
          <div className="groups" role="group" aria-label="Kinds of ingredient">{groups.map(([k, name]) => <button key={k} type="button" className="tool" aria-pressed={tab === k} onClick={() => setTab(k)}>{name}</button>)}</div>
          <Goods items={groups.find(([k]) => k === tab)?.[2] ?? []} note={say} onPick={(i) => setPick(i.key)} />
          <p className="hint">Prices marked “about” are rough estimates, not shop prices.</p>
        </section>
      </div>
      <Sheet open={one !== undefined} title={one ? splitName(one.name)[0] : ""} onClose={() => setPick(null)}>{one && <Edit key={one.key} i={one} home={pantry[one.key]} price={prices[one.key]} onSave={(h, p, g) => save(one.key, h, p, g)} />}</Sheet>
    </>
  );
}
function Edit({ i, home, price, onSave }: { i: Ingredient; home: number | null | undefined; price: number | undefined; onSave: (home: number | null | undefined, price: number | undefined, pack: number) => Promise<string | undefined> }) {
  const [have, setHave] = useState(home !== undefined), [grams, setGrams] = useState<number | null>(home ?? null), paid = usePaid(i, price), id = useId(), [wrong, setWrong] = useState<string>(), [busy, setBusy] = useState(false);
  const badAmount = grams !== null && !(grams > 0 && grams <= 100000) ? "Pick an amount up to 100 kg." : null, liquid = perUnit(i.key) === "a litre";
  const send = async () => { if (paid.wrong || (have && badAmount) || busy) return; setBusy(true); setWrong(await onSave(have ? grams : undefined, paid.kilo, paid.g)); setBusy(false); };
  return (
    <form className="edit-good" onSubmit={(e) => { e.preventDefault(); void send(); }}>
      <Good id={i.key} px={4} />
      <div>
        <Tick on={have} set={setHave}>I have this at home</Tick>
        <Num label="How much, if you know" unit={liquid ? "ml" : "grams"} value={have ? grams : null} set={(n) => { setGrams(n); if (n !== null) setHave(true); }} wrong={have ? badAmount : null} hint="Leave it empty for “some”. We then leave it off your shopping list." />
      </div>
      <div className="num"><p className="paid-label">What you pay</p><PaidBox paid={paid} about={id} /><p className="hint" id={id} data-wrong={paid.wrong ? true : undefined}>{paid.wrong || `${paid.kilo === undefined ? "" : `That is ${rupees(paid.kilo)} ${perUnit(i.key)}. `}${i.price_estimate === null ? "We have no estimate for this one." : `Our rough estimate is ${rupees(i.price_estimate)} ${perUnit(i.key)}. Leave it empty to use that.`}`}</p></div>
      <p className="say" role="alert" hidden={!wrong}>{wrong}</p>
      <div className="row"><button type="submit" className="btn btn-main" aria-busy={busy}>{busy ? "Saving" : "Save"}</button></div>
    </form>
  );
}
