import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";

window.addEventListener("unhandledrejection", (event) => {
  console.error("UNHANDLED_REJECTION_DEBUG:", typeof event.reason, JSON.stringify(event.reason), event.reason);
});

createRoot(document.getElementById("root")!).render(<App />);
