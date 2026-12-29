import { Icon } from "../art/Icon";
import { STEPS } from "../path";

/** The five steps of a plan, with the one you are on. Steps behind you can be opened again. */
export function Path({ at }: { at: number }) {
  return (
    <nav className="path" aria-label={`Step ${at} of ${STEPS.length}`}><ol className="frame">
      {STEPS.map(([to, name], i) => {
        const n = i + 1, done = n < at, inside = <><i>{done ? <Icon name="check" px={1} /> : n}</i><span>{name}</span>{done && <span className="sr">, done</span>}</>;
        return <li key={name} data-done={done || undefined} data-on={n === at || undefined}>{n <= at ? <a href={`#/${to}`} aria-current={n === at ? "step" : undefined}>{inside}</a> : <span>{inside}</span>}</li>;
      })}
    </ol></nav>
  );
}
/** The way on. It stays in sight at the bottom edge, so you never have to look for what comes next. */
export function Next({ say, children }: { say: React.ReactNode; children: React.ReactNode }) {
  return <div className="next"><div className="frame"><p>{say}</p>{children}</div></div>;
}
