import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App";

// Needed to install the app and to open it offline. Dev builds have no sw.js.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    // Ask the browser to keep our caches put between visits (granted for
    // installed/engaged apps; harmless where ignored).
    navigator.storage?.persist?.().catch(() => undefined);
    navigator.serviceWorker
      .register("./sw.js")
      // update() beats the browser's 24-hour throttle on checking for a new
      // worker, so a fresh deploy reaches this device on the next launch.
      .then((registration) => registration.update().catch(() => undefined))
      .catch(() => undefined);
  });
}

// Keep sheets and text fields above the on-screen keyboard.
const viewport = window.visualViewport;
if (viewport) {
  const update = () => {
    const covered = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
    document.documentElement.style.setProperty("--kb", `${viewport.scale > 1.01 ? 0 : Math.round(covered)}px`);
  };
  viewport.addEventListener("resize", update);
  viewport.addEventListener("scroll", update);
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
