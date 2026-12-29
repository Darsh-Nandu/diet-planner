import { useState } from "react";
import { call, ingredients, type Ingredient, type Shopping } from "../api";
import { useHome } from "../home";
import { myPrices } from "../prices";
import { useData } from "../useData";
import { Head, Waiting } from "../ui/bits";
import { PriceRow } from "../ui/Paid";
import { Search, useSearch } from "../ui/Pick";
import { byGroup } from "./Shopping";

/** Every ingredient with a box for what you pay. */
export function Prices() {
  const { state } = useHome(), plan = state.phase === "ready" ? state.plan : null, [q, setQ] = useState(""), { found, looking } = useSearch(q), [tab, setTab] = useState<string | null>(null);
  const { data, fail, again, set } = useData(() => Promise.all([ingredients(), myPrices(), plan ? call<Shopping>("GET", `/plans/${plan.id}/shopping-list`).then((l) => Object.values(l.groups).flat().map((g) => g.key), () => [] as string[]) : ([] as string[])]), [plan?.id]);
  if (!data) return <Waiting fail={fail} again={again} what="your prices" />;
  const [all, prices, buy] = data, mineNow = all.filter((i) => i.key in prices);
  const groups = byGroup(all.reduce<Record<string, Ingredient[]>>((g, i) => { (g[i.group] ??= []).push(i); return g; }, {}));
  const tabs: [string, string, Ingredient[]][] = [...(buy.length ? [["buy", "On your shopping list", all.filter((i) => buy.includes(i.key))] as [string, string, Ingredient[]]] : []), ["mine", `Set by you (${mineNow.length})`, mineNow], ...groups.map(([k, n, x]) => [k, n, x] as [string, string, Ingredient[]])];
  const at = tab ?? (buy.length ? "buy" : "veg"), show = q.trim() ? found.slice(0, 20) : tabs.find(([k]) => k === at)?.[2] ?? [];
  const saved = (now: Record<string, number>) => { set([all, now, buy]); void state.refresh(); };
  return (
    <>
      <Head title="Your prices" lead="Type what you pay and pick the pack size. Your meal costs, shopping list and budget use your price. Leave a box empty to use our estimate." />
      <div className="frame kitchen-find"><Search q={q} set={setQ} label="Find an ingredient" hint="atta, tomato, haldi" /></div>
      <section className="frame price-page" aria-label="Prices">
        {!q.trim() && <div className="groups" role="group" aria-label="Which ingredients to show">{tabs.map(([k, name]) => <button key={k} type="button" className="tool" aria-pressed={at === k} onClick={() => setTab(k)}>{name}</button>)}</div>}
        {show.length ? <ul className="prices">{show.map((i) => <PriceRow key={i.key} i={i} price={prices[i.key]} onSaved={saved} />)}</ul>
          : <p className="lead" role="status">{q.trim() ? (looking ? "Looking for other spellings." : "We don't have an ingredient like that. Try another name.") : "You have not set a price yet."}</p>}
        <p className="hint">Our estimates are rough, not shop prices. Meals you already have stay the same when a price changes. Only their cost is worked out again.</p>
      </section>
    </>
  );
}
