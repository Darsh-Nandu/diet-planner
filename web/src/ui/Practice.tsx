import { useState } from "react";
import { Icon } from "../art/Icon";
import { DINNERS } from "./dinners";
import { Plate } from "./Plate";
import { useMedia } from "./useMedia";

const DAYS = ["Monday", "Tuesday", "Wednesday"];

/** Three dinners to play with. It teaches swap and lock before there is anything to lose. */
export function Practice() {
  const [on, setOn] = useState([0, 1, 2]), [kept, setKept] = useState([false, false, false]), [said, setSaid] = useState("Press Swap on a dinner you don't like. Press Lock to keep one."), phone = useMedia("(max-width: 639px)");
  const next = (now: number[], k: number) => { let n = now[k]; do n = (n + 1) % DINNERS.length; while (now.includes(n)); return now.map((x, i) => (i === k ? n : x)); };
  const swap = (k: number) => { const to = next(on, k); setOn(to); setSaid(`${DAYS[k]} is now ${DINNERS[to[k]].name.toLowerCase()}. The other days did not change.`); };
  const lock = (k: number) => { setKept(kept.map((x, i) => (i === k ? !x : x))); setSaid(kept[k] ? `${DAYS[k]} is open again, so it can change.` : `${DAYS[k]} is locked, so it stays as it is.`); };
  return (
    <div className="practice">
      <ul>{DAYS.map((day, k) => (
        <li key={day}>
          <h3>{day}</h3>
          <span className="cell-plate"><Plate items={DINNERS[on[k]].items} size={phone ? 50 : 66} px={phone ? 2 : 3} />{kept[k] && <span className="mark mark-lock"><Icon name="lock" /></span>}</span>
          <p>{DINNERS[on[k]].name}</p>
          <div><button type="button" className="btn" disabled={kept[k]} onClick={() => swap(k)}><Icon name="swap" /> Swap<span className="sr"> {day}</span></button><button type="button" className="btn" aria-pressed={kept[k]} onClick={() => lock(k)}><Icon name={kept[k] ? "lock" : "unlock"} /> {kept[k] ? "Locked" : "Lock"}<span className="sr"> {day}</span></button></div>
        </li>
      ))}</ul>
      <div className="practice-all"><p role="status">{said}</p></div>
    </div>
  );
}
