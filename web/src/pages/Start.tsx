import { useState } from "react";
import { call, ingredients, type Fail, type Ingredient, type Pantry } from "../api";
import { Icon } from "../art/Icon";
import { amount, inr } from "../format";
import { useHome } from "../home";
import { go } from "../route";
import { Head, Waiting } from "../ui/bits";
import { Next } from "../ui/Path";
import { Goods, Search, useSearch } from "../ui/Pick";
import { Snap } from "../ui/Snap";
import { useData } from "../useData";

/** Things that keep for weeks, so many kitchens have them already. */
const COMMON = ["salt", "sugar", "oil", "ghee", "rice", "atta", "besan", "toor_dal", "moong_dal", "chana_dal", "onion", "garlic", "ginger", "turmeric", "chilli_powder", "cumin", "mustard_seed", "coriander_powder", "garam_masala", "tamarind"];
/** Step 1. One tap for each thing at home. Exact amounts can wait for the Kitchen page. */
export function Start() {
  const { state } = useHome(), { data, fail, again } = useData(() => Promise.all([ingredients(), call<Pantry>("GET", "/pantry")]), []);
  const [flips, setFlips] = useState<Record<string, boolean>>({}), [q, setQ] = useState(""), { found, looking } = useSearch(q), [busy, setBusy] = useState(false);
  if (!data) return <Waiting fail={fail} again={again} what="your kitchen" />;
  const [all, pantry] = data, has = (k: string) => flips[k] ?? k in pantry, flip = (i: Ingredient) => { setFlips((f) => ({ ...f, [i.key]: !has(i.key) })); setQ(""); };
  const extra = all.filter((i) => !COMMON.includes(i.key) && (i.key in pantry || i.key in flips)), common = COMMON.flatMap((k) => all.find((i) => i.key === k) ?? []), n = all.filter((i) => has(i.key)).length;
  const say = (i: Ingredient) => has(i.key) && <small>{pantry[i.key] ? `${amount(pantry[i.key]!, i.key)} at home` : "at home"}</small>;
  const on = async () => {
    if (busy) return;
    const changed = Object.entries(flips).filter(([k, v]) => v !== k in pantry);
    setBusy(true);
    try {
      if (changed.length) { // read it again first: saving replaces the whole list
        const now = await call<Pantry>("GET", "/pantry");
        for (const [k, v] of changed) if (!v) delete now[k]; else if (!(k in now)) now[k] = null;
        await call("PUT", "/pantry", now);
        void state.refresh();
      }
      go("#/plan");
    } catch (e) { state.setNote({ text: inr((e as Fail).message), tone: "problem" }); setBusy(false); }
  };
  return (
    <>
      <Head title="What is in your kitchen?" lead="Tap what you have enough of. It stays off your shopping list, and we try to use it." />
      <div className="frame start">
        <div className="start-find"><Search q={q} set={setQ} label="Find anything else" hint="paneer, poha, rajma" /></div>
        <Snap all={all} has={has} add={async (keys) => { setFlips((f) => ({ ...f, ...Object.fromEntries(keys.map((k) => [k, true])) })); return undefined; }} />
        {q.trim() ? (found.length ? <Goods items={found.slice(0, 12)} note={say} pressed={(i) => has(i.key)} onPick={flip} /> : <p className="hint" role="status">{looking ? "Looking for other spellings." : "We don't have an ingredient like that. Try another name."}</p>) : <>
          {extra.length > 0 && <><h2>At home now</h2><Goods items={extra} note={say} pressed={(i) => has(i.key)} onPick={flip} /></>}
          <div className="with-step start-all"><h2>Things that keep for weeks</h2>{!common.every((i) => has(i.key)) && <button type="button" className="btn" onClick={() => setFlips((f) => ({ ...f, ...Object.fromEntries(common.map((i) => [i.key, true])) }))}><Icon name="check" /> I have all of these</button>}</div>
          <Goods items={common} note={say} pressed={(i) => has(i.key)} onPick={flip} />
        </>}
      </div>
      <Next say={n ? `${n} ${n === 1 ? "thing" : "things"} at home. You can add amounts later, on the Kitchen page.` : "Nothing at home? That is fine. Go on, and everything goes on the list."}><button type="button" className="btn btn-main btn-big" aria-busy={busy} onClick={() => void on()}>{busy ? "Saving" : "Next: days and budget"} <Icon name="right" /></button></Next>
    </>
  );
}
