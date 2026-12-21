import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../styles/base.css";
import "./sign.css";

// The sidebar reuses one named window ("odss-sign"). When it sends a new request to a window that
// is still open, only the #s=<session> part of the address changes, which doesn't reload the page:
// reload it so the window always shows the current request.
window.addEventListener("hashchange", () => location.reload());

const root = createRoot(document.getElementById("root"));
if (!window.ODSS || !window.StellarSdk || !window.ODSS.vault) {
  root.render(<p style={{ padding: 24 }}>ODSS could not load its Stellar scripts. Reload this window.</p>);
} else {
  // Loaded after the classic scripts, because logic.js reads window.ODSS when it is imported.
  import("./SignApp.jsx").then(({ default: SignApp }) => root.render(<StrictMode><SignApp /></StrictMode>));
}
