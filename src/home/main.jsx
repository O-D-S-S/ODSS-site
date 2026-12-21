import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../styles/base.css";
import "./home.css";
import "../legal/legal.css";
import Home from "./Home.jsx";

createRoot(document.getElementById("root")).render(<StrictMode><Home /></StrictMode>);
