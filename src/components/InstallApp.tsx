import { useEffect, useState } from "react";
import Icon from "./Icon";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

// The browser can offer installation before React mounts, so listen from module load.
let offer: BeforeInstallPromptEvent | null = null;
let installed = false;
const changed = new EventTarget();
const notify = () => changed.dispatchEvent(new Event("change"));

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  offer = event as BeforeInstallPromptEvent;
  notify();
});
window.addEventListener("appinstalled", () => {
  offer = null;
  installed = true;
  notify();
});

const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches ||
  Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
// iPadOS reports itself as a Mac, so check for touch as well.
const isIos = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) || (/macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const isAndroid = () => /android/i.test(navigator.userAgent);

/** Start-screen install button, or the manual steps where the browser has no install prompt. */
export default function InstallApp() {
  const [, rerender] = useState(0);

  useEffect(() => {
    const update = () => rerender((n) => n + 1);
    changed.addEventListener("change", update);
    update();
    return () => changed.removeEventListener("change", update);
  }, []);

  if (isStandalone()) return null;
  if (installed) {
    return <p role="status" className="start-small mt-3">Installed. Open it from your home screen.</p>;
  }
  if (offer) {
    const install = async () => {
      const current = offer;
      if (!current) return;
      offer = null; // each offer can only be used once
      await current.prompt();
      await current.userChoice;
      notify();
    };
    return (
      <button
        onClick={() => void install()}
        className="mt-3 inline-flex min-h-12 items-center gap-2 rounded-2xl px-4 text-base font-medium text-link hover:bg-fill sm:ml-2"
      >
        <Icon name="download" /> Install app
      </button>
    );
  }
  if (isIos()) {
    return (
      <p className="start-small mt-3">
        To install, tap <b>Share</b>, then <b>Add to Home Screen</b>.
      </p>
    );
  }
  if (isAndroid()) {
    return (
      <p className="start-small mt-3">
        To install, open the browser menu <b>⋮</b>, then tap <b>Install app</b> or <b>Add to Home screen</b>.
      </p>
    );
  }
  return null;
}
