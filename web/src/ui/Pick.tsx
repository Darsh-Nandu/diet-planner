import { useEffect, useId, useState } from "react";
import { call, ingredients, type Ingredient } from "../api";
import { Icon } from "../art/Icon";
import { splitName } from "../format";
import { useData } from "../useData";
import { Good } from "./bits";

const plain = (s: string) => s.toLowerCase().replace(/[^a-z ]/g, " ");
/** Look an ingredient up by any part of its name. If nothing matches, the server tries spellings and Hindi names. */
export function useSearch(q: string) {
  const { data } = useData(ingredients, []), [far, setFar] = useState<{ q: string; key: string | null } | null>(null);
  const t = plain(q).trim(), near = t && data ? data.filter((i) => ` ${plain(i.name)} ${plain(i.key.replace(/_/g, " "))}`.includes(t.length < 3 ? ` ${t}` : t)) : [];
  const ask = t.length > 2 && data !== null && !near.length;
  useEffect(() => {
    if (!ask) return;
    let on = true;
    const w = setTimeout(() => void call<{ match: { key: string } | null }>("GET", `/ingredients?q=${encodeURIComponent(q.trim())}`).then((r) => on && setFar({ q, key: r.match?.key ?? null }), () => on && setFar({ q, key: null })), 250);
    return () => { on = false; clearTimeout(w); };
  }, [q, ask]);
  const guess = ask && far?.q === q ? data!.filter((i) => i.key === far.key) : [];
  return { all: data ?? [], found: near.length ? near : guess, looking: ask && far?.q !== q };
}
export function Search({ q, set, label, hint }: { q: string; set: (s: string) => void; label: string; hint?: string }) {
  const id = useId();
  return <div className="search"><label htmlFor={id}>{label}</label><span><Icon name="search" /><input id={id} type="search" enterKeyHint="search" autoComplete="off" value={q} placeholder={hint} onChange={(e) => set(e.target.value)} /></span></div>;
}
export function Goods({ items, onPick, note, pressed }: { items: Ingredient[]; onPick: (i: Ingredient) => void; note?: (i: Ingredient) => React.ReactNode; pressed?: (i: Ingredient) => boolean }) {
  return <ul className="goods">{items.map((i) => { const [a, b] = splitName(i.name); return <li key={i.key}><button type="button" aria-pressed={pressed?.(i)} onClick={() => onPick(i)}><Good id={i.key} /><span><b>{a}</b>{b && <small>{b}</small>}{note?.(i)}</span></button></li>; })}</ul>;
}
/** Search and tap to add. Used for dislikes and for things to leave out. */
export function Pick({ label, hint, chosen, set, suggest = [] }: { label: string; hint?: string; chosen: string[]; set: (keys: string[]) => void; suggest?: string[] }) {
  const [q, setQ] = useState(""), { all, found, looking } = useSearch(q), name = (k: string) => splitName(all.find((i) => i.key === k)?.name ?? k.replace(/_/g, " "))[0];
  const show = q.trim() ? found.slice(0, 8) : all.filter((i) => suggest.includes(i.key) && !chosen.includes(i.key));
  const flip = (i: Ingredient) => { set(chosen.includes(i.key) ? chosen.filter((k) => k !== i.key) : [...chosen, i.key]); setQ(""); };
  return (
    <div className="picker">
      <Search q={q} set={setQ} label={label} hint={hint} />
      {chosen.length > 0 && <ul className="chosen" aria-label="Chosen">{chosen.map((k) => <li key={k}><button type="button" className="btn" aria-label={`Remove ${name(k)}`} onClick={() => set(chosen.filter((x) => x !== k))}><Good id={k} px={1} /> {name(k)} <Icon name="close" px={1} /></button></li>)}</ul>}
      {show.length > 0 && <Goods items={show} onPick={flip} pressed={(i) => chosen.includes(i.key)} />}
      {q.trim() && !show.length && <p className="hint" role="status">{looking ? "Looking for other spellings." : "We don't have an ingredient like that. Try another name."}</p>}
    </div>
  );
}
