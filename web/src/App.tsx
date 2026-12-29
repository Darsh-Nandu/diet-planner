import { Component, useEffect } from "react";
import { Icon, type IconName } from "./art/Icon";
import { HomeContext, useOpinions } from "./home";
import { stepOf, useStage } from "./path";
import { usePlan } from "./plan";
import { useArrival, useRoute } from "./route";
import { useSession, type Session } from "./session";
import { Charts } from "./pages/Charts";
import { DishPage } from "./pages/Dish";
import { Help } from "./pages/Help";
import { Kitchen } from "./pages/Kitchen";
import { Meals } from "./pages/Meals";
import { PlanPage } from "./pages/Plan";
import { Prices } from "./pages/Prices";
import { ProfilePage, Setup } from "./pages/Profile";
import { Settings } from "./pages/Settings";
import { Shopping } from "./pages/Shopping";
import { Start } from "./pages/Start";
import { TastePage } from "./pages/Taste";
import { Today } from "./pages/Today";
import { Weight } from "./pages/Weight";
import { Door, Landing } from "./pages/Welcome";
import { You } from "./pages/You";
import { Bar } from "./ui/Bar";
import { Quiet } from "./ui/bits";
import { ChatWindow, useChat } from "./ui/Chat";
import { Path } from "./ui/Path";
import { Plate } from "./ui/Plate";
import { switchTheme, useTheme } from "./ui/theme";

export function App() {
  const session = useSession();
  if (session.token === undefined) return <><TopBar /><main><Quiet title="Opening" busy /></main></>;
  if (session.token) return <Home key={session.token} session={session} />;
  return <Outside session={session} />;
}

function Outside({ session }: { session: Session }) {
  const { page } = useRoute(), door = page === "join" || page === "signin";
  useArrival();
  return <><TopBar end={page !== "signin" && <a className="top-link" href="#/signin">Sign in</a>} /><main><div key={door ? "door" : page} tabIndex={-1}>{door ? <Door session={session} isNew={page === "join"} /> : <Landing gone={session.gone} />}</div></main></>;
}

const PAGES: Record<string, () => React.ReactNode> = { start: () => <Start />, plan: () => <PlanPage />, shopping: () => <Shopping />, kitchen: () => <Kitchen />, prices: () => <Prices />, charts: () => <Charts />, dish: () => <DishPage />, you: () => <You />, profile: () => <ProfilePage />, weight: () => <Weight />, taste: () => <TastePage />, settings: () => <Settings />, help: () => <Help /> };
const TODAY = () => <Today />;
const TITLES: Record<string, string> = { start: "What is in your kitchen?", plan: "Days and budget", meals: "All meals", shopping: "Shopping list", kitchen: "Your kitchen", prices: "Your prices", charts: "Charts", dish: "Dish", you: "You", profile: "Your profile", weight: "Weight", taste: "Your taste", settings: "Settings", help: "Help" };
function Home({ session }: { session: Session }) {
  const state = usePlan(), taste = useOpinions(state), chat = useChat(state), { page } = useRoute(), first = state.phase === "profile" && page !== "settings", meals = !first && page === "meals", stage = useStage(state.plan);
  // Until there is a plan, only the next step is on offer. The tabs come with the first plan.
  const tabs = !first && (state.plan !== null || state.phase === "opening" || state.phase === "unreachable"), step = first ? 0 : stepOf(page, state.phase, stage, state.plan);
  useArrival();
  useEffect(() => { document.title = `${first ? "Your profile" : TITLES[page] ?? "Today"}, Thali`; }, [page, first]);
  return (
    <HomeContext value={{ state, session, taste, chat }}>
      <button type="button" className="skip" onClick={() => { const el = document.querySelector<HTMLElement>("main > :not([hidden]) h1"); el?.setAttribute("tabindex", "-1"); el?.focus(); }}>Skip to the page</button>
      <TopBar people={state.plan && state.phase === "ready" ? state.plan.household : undefined} page={tabs ? page : undefined} end={first ? <button type="button" className="top-link" onClick={() => void session.leave()}>Sign out</button> : <>{!tabs && <a className="top-link" href="#/you" aria-current={PARENT[page] === "you" || page === "you" ? "page" : undefined}><Icon name="person" /> You</a>}{["ready", "empty", "stopped"].includes(state.phase) && <button type="button" className="top-link top-ask" aria-haspopup="dialog" onClick={() => chat.setOpen(true)}><Icon name="chat" /> Ask</button>}<a className="top-link" href="#/help" aria-current={page === "help" ? "page" : undefined}><Icon name="help" /> Help</a></>} />
      {step > 0 && <Path at={step} />}
      <main data-nav={tabs || undefined}>
        {/* The meals stay in place while you visit another page, so you come back to the same spot. */}
        <div hidden={!meals} tabIndex={-1}><Meals /></div>
        {first && <div tabIndex={-1}><Setup /></div>}
        {!first && !meals && <div key={`${PAGES[page] ? page : ""}${chat.saved}`} tabIndex={-1}>{(PAGES[page] ?? TODAY)()}</div>}
      </main>
      <Bar state={state} />
      {!first && <ChatWindow />}
      {tabs && <nav className="nav-low" aria-label="Pages"><Links page={page} /></nav>}
    </HomeContext>
  );
}

/** The same order as the five steps: about you, what is at home, the meals, the list made from them, and cooking today. */
const NAV: [string, string, IconName][] = [["you", "You", "person"], ["kitchen", "Kitchen", "jar"], ["meals", "All meals", "plate"], ["shopping", "Shopping", "bag"], ["", "Today", "sun"]];
const PARENT: Record<string, string> = { help: "help", dish: "", prices: "kitchen", charts: "you", profile: "you", weight: "you", taste: "you", settings: "you" };
const Links = ({ page }: { page: string }) => <>{NAV.map(([id, name, icon]) => <a key={id} href={`#/${id}`} aria-current={(PARENT[page] ?? page) === id ? "page" : undefined}><Icon name={icon} /> <span>{name}</span></a>)}</>;
const LOGO = [{ dish: "dal_tadka", name: "" }, { dish: "roti", name: "", role: "staple" }, { dish: "palak_paneer", name: "" }];
function TopBar({ people, page, end }: { people?: number; page?: string; end?: React.ReactNode }) {
  const dark = useTheme() === "dark";
  return (
    <header className="top">
      <a className="name" href="#/"><Plate items={LOGO} size={36} px={1} /> Thali</a>
      {page !== undefined && <nav className="nav-top" aria-label="Pages"><Links page={page} /></nav>}
      <span className="top-end">
        {people && <span className="people">Cooking for {people}</span>}
        {end}
        <button type="button" className="btn btn-icon" aria-label={dark ? "Switch to the day look" : "Switch to the night look"} onClick={switchTheme}><Icon name={dark ? "sun" : "moon"} /></button>
      </span>
    </header>
  );
}

/** If the page itself breaks, say so plainly instead of going blank. */
export class Net extends Component<{ children: React.ReactNode }, { broke: boolean }> {
  state = { broke: false };
  static getDerivedStateFromError() { return { broke: true }; }
  render() {
    return this.state.broke ? <Quiet title="This page stopped working"><p>Your plan is saved. Loading the page again usually fixes it.</p><button type="button" className="btn btn-main" onClick={() => location.reload()}><Icon name="reload" /> Load again</button></Quiet> : this.props.children;
  }
}
