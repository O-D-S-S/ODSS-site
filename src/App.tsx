import type { ComponentType } from "react";
import TextPage from "./ui/TextPage.tsx";
import Home from "./pages/Home.tsx";
import Install from "./pages/Install.tsx";
import NotFound from "./pages/NotFound.tsx";
import Privacy from "./pages/Privacy.tsx";
import Sign from "./pages/Sign.tsx";
import Support from "./pages/Support.tsx";
import Terms from "./pages/Terms.tsx";

const PAGES = new Map<string, { title: string; Page: ComponentType }>([
  ["/install", { title: "Install ODSS · Post-install tips", Page: Install }],
  ["/privacy", { title: "Privacy policy · ODSS", Page: Privacy }],
  ["/sign", { title: "Approvals moved · ODSS", Page: Sign }],
  ["/support", { title: "Support · ODSS", Page: Support }],
  ["/terms", { title: "Terms of service · ODSS", Page: Terms }],
]);
const NOT_FOUND = { title: "Page not found · ODSS", Page: NotFound };

/** Every address is served by index.html; this picks the page. Links are plain links, so each one loads fresh. */
export default function App() {
  const path = location.pathname.replace(/\/+$/, "");
  if (path === "") return <Home />; // its title is the one in index.html
  const { title, Page } = PAGES.get(path) ?? NOT_FOUND;
  document.title = title;
  return <TextPage><Page /></TextPage>;
}
