import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";

window.addEventListener("unhandledrejection", (event) => {
  console.log("UNHANDLED_REJECTION_DEBUG:", typeof event.reason, String(event.reason), JSON.stringify(event.reason));
});

window.onerror = (message, source, lineno, colno, error) => {
  console.log("WINDOW_ONERROR_DEBUG:", String(message), source, lineno, colno, typeof error, String(error));
};

createRoot(document.getElementById("root")!).render(<App />);
