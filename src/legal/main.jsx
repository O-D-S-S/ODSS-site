import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../styles/base.css";
import "../home/home.css";
import "./legal.css";
import Legal from "./Legal.jsx";

const root = document.getElementById("root");
createRoot(root).render(<StrictMode><Legal page={root.dataset.page} /></StrictMode>);
