import { useEffect, useId, useRef, useState } from "react";
import { allowPhotos, Fail, photoReader, readPhoto, type Ingredient, type Spotted } from "../api";
import { Icon } from "../art/Icon";
import { inr, splitName } from "../format";
import { useData } from "../useData";
import { Sheet } from "./bits";
import { Goods, Search, useSearch } from "./Pick";

const SIDE = 1400; // the models look at 960 or 1024 across, so more would only be slower to send
/** Make the photo small enough to send. Drawing it again also drops the place and time phones hide inside photos. */
async function shrink(f: File): Promise<Blob> {
  const b = await createImageBitmap(f).catch(() => { throw new Fail(0, "bad_photo", "We can't open that photo. Please try a JPG or PNG."); });
  const k = Math.min(1, SIDE / Math.max(b.width, b.height)), c = document.createElement("canvas");
  c.width = Math.round(b.width * k); c.height = Math.round(b.height * k);
  c.getContext("2d")!.drawImage(b, 0, 0, c.width, c.height); b.close();
  return new Promise((ok, no) => c.toBlob((x) => (x ? ok(x) : no(new Fail(0, "bad_photo", "We can't open that photo. Please try a JPG or PNG."))), "image/jpeg", 0.88));
}
type Look = { url: string; file: File; found?: Spotted[]; fail?: string; again?: boolean };
/** A photo can work a minute later, or with another one. These are the times when the same photo is worth sending again. */
const LATER = ["photo_resting", "photo_busy", "offline"];
/** A photo of the kitchen, what we think is in it, and one press to add it. Nothing is added before that press. */
export function Snap({ all, has, add }: { all: Ingredient[]; has: (key: string) => boolean; add: (keys: string[]) => Promise<string | undefined> }) {
  const { data: reader, set: setReader } = useData(photoReader, []), yes = useRef<Promise<unknown> | null>(null), file = useRef<HTMLInputElement>(null), top = useRef<HTMLParagraphElement>(null), turn = useRef(0), hint = useId();
  const [open, setOpen] = useState(false), [look, setLook] = useState<Look | null>(null), [picked, setPicked] = useState<string[]>([]), [more, setMore] = useState<string[]>([]);
  const [q, setQ] = useState(""), search = useSearch(q), [at, setAt] = useState<number | null>(null), [busy, setBusy] = useState(false), [wrong, setWrong] = useState<string>(), [asking, setAsking] = useState(false);
  const url = look?.url, ready = look?.found !== undefined;
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  useEffect(() => { if (ready) top.current?.focus(); }, [ready]);
  if (!reader?.available) return null;
  const who = reader.provider, start = () => { if (who && !reader.allowed) { turn.current++; setLook(null); setAsking(true); setOpen(true); } else file.current?.click(); };
  /** The camera has to open from this very press, so the answer is saved while it does. The photo waits for that. */
  const allow = () => { yes.current = allowPhotos(true).then(setReader); yes.current.catch(() => {}); file.current?.click(); };
  const take = async (f: File | undefined) => {
    if (!f) return;
    const me = ++turn.current;
    setAsking(false); setOpen(true); setLook({ url: URL.createObjectURL(f), file: f }); setPicked([]); setMore([]); setQ(""); setWrong(undefined); setAt(null);
    try {
      await yes.current; yes.current = null;
      const found = await readPhoto(await shrink(f));
      if (me !== turn.current) return;
      setLook((l) => l && { ...l, found }); setPicked(found.filter((x) => x.sure).flatMap((x) => x.ingredients).filter((k) => !has(k)));
    } catch (e) { yes.current = null; if (me === turn.current) setLook((l) => l && { ...l, fail: inr((e as Fail).message), again: LATER.includes((e as Fail).code) }); }
  };
  const close = () => { turn.current++; setOpen(false); setAsking(false); };
  const flip = (i: Ingredient) => setPicked((p) => (p.includes(i.key) ? p.filter((k) => k !== i.key) : [...p, i.key]));
  const found = look?.found ?? [], item = (k: string) => all.find((i) => i.key === k), name = (k: string) => splitName(item(k)?.name ?? k)[0];
  const home = [...new Set(found.filter((x) => x.sure).flatMap((x) => x.ingredients).filter(has))], fresh = (sure: boolean) => [...new Set(found.filter((x) => x.sure === sure).flatMap((x) => x.ingredients))].filter((k) => !has(k)).flatMap((k) => item(k) ?? []);
  const sure = fresh(true), maybe = fresh(false).filter((i) => !sure.includes(i)), extra = more.flatMap((k) => item(k) ?? []), pin = (k: string) => found.findIndex((x) => x.ingredients.includes(k));
  const note = (i: Ingredient) => found[pin(i.key)]?.box && <small>number {pin(i.key) + 1}</small>, ring = at === null ? null : found[at]?.box; // the online reader does not say where things are
  const send = async () => { if (busy || !picked.length) return; setBusy(true); const w = await add(picked); setBusy(false); setWrong(w); if (!w) close(); };
  const again = <button type="button" className="btn" onClick={() => file.current?.click()}><Icon name="camera" /> {ready ? "Use another photo" : "Try another photo"}</button>;
  const list = (items: Ingredient[], say?: (i: Ingredient) => React.ReactNode) => <div onPointerOver={(e) => { const li = (e.target as Element).closest("li"); if (li) setAt(pin(items[[...li.parentElement!.children].indexOf(li)].key)); }} onPointerLeave={() => setAt(null)}><Goods items={items} pressed={(i) => picked.includes(i.key)} onPick={flip} note={say} /></div>;
  return (
    <div className="snap">
      <button type="button" className="btn btn-big" aria-describedby={hint} onClick={start}><Icon name="camera" /> Add from a photo</button>
      <p className="hint" id={hint}>Take a photo of a shelf, a basket or the fridge. You check the list before anything is added.</p>
      <input ref={file} type="file" accept="image/*" hidden aria-label="Photo of your kitchen" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; void take(f); }} />
      <Sheet open={open} title={asking ? "Read photos with AI?" : !look || look.fail ? "Add from a photo" : ready ? "Is this right?" : "Looking at your photo"} onClose={close}>{asking ? (
        <div className="snap-ask">
          <p className="lead">To find the food in your photo, it goes to an AI service outside this app ({who}).</p>
          <p>We first take out the place and time that phones hide in photos. We don't keep the photo, and your name and email are not sent with it. Please keep people, papers and medicines out of the picture.</p>
          <div className="row"><button type="button" className="btn btn-main btn-big" onClick={allow}><Icon name="camera" /> Yes, choose a photo</button><button type="button" className="btn btn-big" onClick={close}>No, I'll tap things in</button></div>
          <p className="hint">You can change this in Settings.</p>
        </div>) : look && (
        <div className="snap-in">
          <div className="snap-side"><div className="snap-pic" data-busy={!ready && !look.fail}>
            <img src={look.url} alt="The photo you chose" onError={(e) => { e.currentTarget.hidden = true; }} />
            {found.map((x, n) => x.box && <span key={n} className="pin" data-sure={x.sure} data-on={at === n} aria-hidden style={{ left: `${((x.box[0] + x.box[2]) / 2) * 100}%`, top: `${((x.box[1] + x.box[3]) / 2) * 100}%` }}>{n + 1}</span>)}
            {ring && <span className="ring" aria-hidden style={{ left: `${ring[0] * 100}%`, top: `${ring[1] * 100}%`, width: `${(ring[2] - ring[0]) * 100}%`, height: `${(ring[3] - ring[1]) * 100}%` }} />}
          </div>{ready && again}</div>
          <div className="snap-list">
            {look.fail ? <><p className="say" role="alert">{look.fail}</p><div className="row">{look.again && <button type="button" className="btn btn-main" onClick={() => void take(look.file)}>Try again</button>}{again}</div></>
              : !ready ? <p className="lead" role="status">{who ? "This takes a few seconds. We don't keep the photo." : "This takes about ten seconds. The photo is not saved."}</p> : <>
                <p className="lead" ref={top} tabIndex={-1}>{sure.length + maybe.length + home.length ? "We can miss things and mix things up. Tap to change what is ticked." : "We could not make out any food we know. Go closer, use good light, and take one shelf at a time."}</p>
                {home.length > 0 && <p className="hint">Already in your kitchen: {home.map(name).join(", ")}.</p>}
                {sure.length > 0 && <><h3>We think you have</h3>{list(sure, note)}</>}
                {maybe.length > 0 && <><h3>Maybe also</h3><p className="hint">We are not sure about these. Many are wrong, so tap only what you really have.</p>{list(maybe, note)}</>}
                {extra.length > 0 && <><h3>You added</h3>{list(extra)}</>}
                <div className="snap-more"><Search q={q} set={setQ} label="Something missing?" hint="salt, atta, haldi" />
                  <p className="hint" role="status">{q.trim() ? (search.found.length ? "" : search.looking ? "Looking for other spellings." : "We don't have an ingredient like that. Try another name.") : "Photos can't show what is in closed tins, or tell flours and white powders apart."}</p>
                  {q.trim() && search.found.length > 0 && <Goods items={search.found.slice(0, 6)} pressed={(i) => picked.includes(i.key) || has(i.key)} note={(i) => has(i.key) && <small>already in your kitchen</small>} onPick={(i) => { setQ(""); if (has(i.key) || picked.includes(i.key)) return; flip(i); if (pin(i.key) < 0) setMore((m) => [...new Set([...m, i.key])]); }} />}
                </div>
                <p className="say" role="alert" hidden={!wrong}>{wrong}</p>
                <div className="row snap-go"><button type="button" className="btn btn-main btn-big" aria-disabled={!picked.length} aria-busy={busy} onClick={() => void send()}>{busy ? "Adding" : picked.length ? `Add ${picked.length} ${picked.length === 1 ? "thing" : "things"} to my kitchen` : "Nothing ticked yet"}</button></div>
              </>}
          </div>
        </div>)}
      </Sheet>
    </div>
  );
}
