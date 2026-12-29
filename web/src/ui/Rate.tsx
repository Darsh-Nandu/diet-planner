import { useEffect, useState } from "react";
import type { Opinion } from "../api";
import { Icon } from "../art/Icon";
import { REASONS, useHome, type Reason } from "../home";
import { Glide } from "./Meal";

/** Like, not for me, or favourite. Saying why is optional. */
export function Rate({ dish, name, short, onDone }: { dish: string; name: string; short?: boolean; onDone?: (k: Opinion) => void }) {
  const { taste } = useHome(), now = taste.opinions[dish], [sending, setSending] = useState(false), [why, setWhy] = useState<Reason | null>(null), [asked, setAsked] = useState(false);
  useEffect(() => { taste.load(); }, []); // eslint-disable-line
  const say = async (k: Opinion) => { setSending(true); const ok = await taste.tell(dish, k); setSending(false); if (ok) { setAsked(k === "dislike"); setWhy(null); onDone?.(k); } };
  const B = ({ k, icon, text }: { k: Opinion; icon: "up" | "down" | "heart"; text: string }) => <button type="button" className="btn" aria-pressed={now === k} disabled={sending} onClick={() => void say(k)}><Icon name={icon} /> {text}<span className="sr"> {name}</span></button>;
  return (
    <div className="rate">
      <div className="row"><B k="like" icon="up" text="Like" /><B k="dislike" icon="down" text="Not for me" />{!short && <B k="favourite" icon="heart" text="Favourite" />}</div>
      <Glide open={asked && now === "dislike" && !onDone}><p className="hint">What was wrong? You can skip this.</p><div className="row">{REASONS.map(([r, text]) => <button key={r} type="button" className="btn" aria-pressed={why === r} onClick={() => void taste.tell(dish, "dislike", r).then((ok) => ok && setWhy(r))}>{text}</button>)}</div></Glide>
    </div>
  );
}
