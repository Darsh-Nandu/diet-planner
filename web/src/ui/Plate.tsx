import { memo, useEffect, useMemo, useRef, useState } from "react";
import type { Item } from "../api";
import { crumbs, emptyKatori, plate, serve, type Piece } from "../art/serve";
import { useTheme } from "./theme";

type Img = { src: string; w: number; h: number };
const Art = ({ a, x, y, px, className, style }: { a: Img; x: number; y: number; px: number; className?: string; style?: React.CSSProperties }) => (
  <img alt="" draggable={false} src={a.src} className={className} style={{ left: x * px, top: y * px, width: a.w * px, height: a.h * px, ...style }} />
);

/** One steel thali holding exactly the dishes of a meal. Dishes slide on and off when the meal changes. */
export const Plate = memo(function Plate({ items, size, px, eaten = false, busy = false, order = 0, lift, onLift, look }: { look?: "light" | "dark"; items: Item[]; size: number; px: number; eaten?: boolean; busy?: boolean; order?: number; lift?: string | null; onLift?: (dish: string | null) => void }) {
  const now = useTheme(), theme = look ?? now;
  const pieces = useMemo(() => serve(items, size, theme), [items, size, theme]);
  const [gone, setGone] = useState<Piece[]>([]);
  const before = useRef(pieces);
  useEffect(() => {
    const here = new Set(pieces.map((p) => p.key)), left = before.current.filter((p) => !here.has(p.key));
    before.current = pieces;
    if (!left.length) return;
    setGone(left);
    const t = setTimeout(() => setGone([]), 420);
    return () => clearTimeout(t);
  }, [pieces]);
  const bare = eaten || busy;
  return (
    <span aria-hidden className="plate" data-bare={bare || undefined} style={{ width: size * px, height: size * px, "--n": order } as React.CSSProperties}>
      <Art a={plate(size, theme)} x={0} y={0} px={px} />
      {eaten && <Art a={crumbs(size)} x={0} y={0} px={px} className="crumbs" />}
      {gone.map((p) => <Art key={"x" + p.key} a={p} x={p.x} y={p.y} px={px} className="food leaving" />)}
      {pieces.map((p, i) => (
        <Art key={p.key} a={p} x={p.x} y={p.y} px={px} className={`food${lift === p.dish ? " lifted" : ""}`} style={{ "--i": i } as React.CSSProperties} />
      ))}
      {onLift && pieces.map((p) => <i key={p.key} className="touch" style={{ left: p.x * px, top: p.y * px, width: p.w * px, height: p.h * px }} onMouseEnter={() => onLift(p.dish)} onMouseLeave={() => onLift(null)} />)}
      {busy && <Shuffle size={size} px={px} />}
    </span>
  );
});

/** Empty katoris moving round the plate while the planner works. */
export function Shuffle({ size, px }: { size: number; px: number }) {
  const k = emptyKatori(size, useTheme()), reach = size * 0.46 * 0.52 * px;
  return (
    <span className="shuffle">
      {[0, 1, 2].map((i) => (
        <span key={i} style={{ "--turn": `${i * 120}deg`, "--reach": `${-reach}px` } as React.CSSProperties}>
          <img alt="" src={k.src} style={{ width: k.w * px, height: k.h * px }} />
        </span>
      ))}
    </span>
  );
}
