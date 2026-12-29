import { useEffect, useRef, useState } from "react";
import { call, type Fail, type Item, type Reader } from "../api";
import { hangCloth } from "../art/cloth";
import { Icon } from "../art/Icon";
import { inr, today } from "../format";
import { useHome } from "../home";
import { Head } from "../ui/bits";
import { Glide } from "../ui/Meal";
import { useData } from "../useData";
import { Plate } from "../ui/Plate";
import { switchTheme, useTheme } from "../ui/theme";

const DINNER: Item[] = [{ dish: "dal_tadka", name: "", role: "main", servings: 1 }, { dish: "roti", name: "", role: "staple", servings: 1 }, { dish: "palak_paneer", name: "", role: "main", servings: 1 }];
/** A small piece of the same table in the other light. */
function Look({ look, name, on }: { look: "light" | "dark"; name: string; on: boolean }) {
  const box = useRef<HTMLButtonElement>(null);
  useEffect(() => { hangCloth(look, box.current!); }, [look]);
  return <button ref={box} type="button" className="look" data-theme={look} aria-pressed={on} onClick={() => { if (!on) switchTheme(); }}><span className="look-cloth"><Plate items={DINNER} size={64} px={2} look={look} /></span><span className="look-name">{name}{on && <Icon name="check" />}</span></button>;
}
/** Whether something may go to the AI company that reads it. Not shown when this server has none, or reads it itself. */
function Smart({ path, name, say }: { path: "/chat/smart" | "/pantry/photo"; name: string; say: (who: string) => string }) {
  const { data, set } = useData(() => call<Reader>("GET", path), [path]), [wrong, setWrong] = useState("");
  if (!data?.available || !data.provider) return null;
  const flip = async () => { try { set(await call("PUT", path, { allowed: !data.allowed })); setWrong(""); } catch (e) { setWrong(inr((e as Fail).message)); } };
  return <li><div className="rowline"><h2>{name}</h2><div><p>{data.allowed ? "On" : "Off"}. {say(data.provider)}</p><p className="hint" role="alert">{wrong}</p></div><button type="button" className="btn" onClick={() => void flip()}>{data.allowed ? "Turn it off" : "Turn it on"}</button></div></li>;
}
export function Settings() {
  const { session } = useHome(), dark = useTheme() === "dark";
  const [said, setSaid] = useState(""), [busy, setBusy] = useState(""), [sure, setSure] = useState(false), [word, setWord] = useState(""), [wrong, setWrong] = useState("");
  const save = async () => {
    setBusy("export"); setSaid(""); setWrong("");
    try {
      const url = URL.createObjectURL(new Blob([JSON.stringify(await call("GET", "/me/export"), null, 2)], { type: "application/json" })), a = document.createElement("a");
      a.href = url; a.download = `my-meal-planner-data-${today()}.json`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      setSaid("Your file is ready. It holds health answers, so keep it somewhere private.");
    } catch (e) { setWrong(inr((e as Fail).message)); }
    setBusy("");
  };
  const erase = async () => {
    if (word !== "DELETE" || busy) return;
    setBusy("delete"); setWrong("");
    try { await call("DELETE", "/me", { confirm: "DELETE" }); await session.leave(true); } catch (e) { setWrong(inr((e as Fail).message)); setBusy(""); }
  };
  return (
    <>
      <Head title="Settings" />
      <div className="frame"><ul className="rows">
        <li><div className="rowline looks"><h2>Look</h2><div role="group" aria-label="Look"><Look look="light" name="Day" on={!dark} /><Look look="dark" name="Night" on={dark} /></div></div></li>
        <li><div className="rowline"><h2>Your data</h2><div><p>Your profile, plans, kitchen, prices and log are stored in encrypted form. Your email address itself is not stored, only a code made from it. Your dish ratings are stored without encryption, with no name next to them.</p><p className="hint" role="status">{said}</p></div><button type="button" className="btn" disabled={busy === "export"} onClick={() => void save()}><Icon name="save" /> {busy === "export" ? "Getting it" : "Download my data"}</button></div></li>
        <Smart path="/chat/smart" name="Smart chat" say={(who) => `When it is on, your chat messages go to an AI service outside this app (${who}), with your planned meals, kitchen list, diet and the foods you never want. Your email and saved health answers are not sent.`} />
        <Smart path="/pantry/photo" name="Kitchen photos" say={(who) => `When it is on, the photos you add in Kitchen go to an AI service outside this app (${who}), which finds the food in them. We don't keep them.`} />
        <li><div className="rowline"><h2>Sign out</h2><p>You stay signed in on your other devices.</p><button type="button" className="btn" onClick={() => void session.leave()}>Sign out</button></div></li>
        <li><div className="rowline"><h2>Delete my account</h2><p>This removes your account and everything in it from our database, at once. We can't bring it back.</p><button type="button" className="btn" aria-expanded={sure} onClick={() => { setSure(!sure); setWord(""); }}><Icon name="bin" /> {sure ? "Keep my account" : "Delete it"}</button></div>
          <Glide open={sure}><form className="step erase" onSubmit={(e) => { e.preventDefault(); void erase(); }}>
            <p>You may want to download your data first. Then type DELETE in capital letters.</p>
            <div className="field"><label htmlFor="erase">Type DELETE</label><span><input id="erase" value={word} autoComplete="off" autoCapitalize="characters" onChange={(e) => setWord(e.target.value)} /></span></div>
            <button type="submit" className="btn btn-main" disabled={word !== "DELETE" || busy === "delete"}>{busy === "delete" ? "Deleting" : "Delete my account for good"}</button>
          </form></Glide></li>
      </ul>
      <p className="say" role="alert" hidden={!wrong}>{wrong}</p></div>
    </>
  );
}
