import "@fontsource-variable/anek-latin/wdth.css";
import { createRoot } from "react-dom/client";
import { App, Net } from "./App";
import "./styles.css";
import "./pages.css";
import { startTheme } from "./ui/theme";

startTheme();
createRoot(document.getElementById("root")!).render(<Net><App /></Net>);
