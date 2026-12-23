import { useEffect, useState } from "react";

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
    return <p role="status" className="mt-2.5 text-xs text-emerald-300">Installed. Open it from your home screen.</p>;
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
        className="mt-2.5 w-full rounded-2xl border border-white/25 bg-white/10 py-2.5 text-sm font-bold text-white transition hover:bg-white/20"
      >
        📲 Install app
      </button>
    );
  }
  if (isIos()) {
    return (
      <p className="mt-2.5 text-xs text-sky-100">
        📲 To install: tap <b>Share</b>, then <b>Add to Home Screen</b>.
      </p>
    );
  }
  if (isAndroid()) {
    return (
      <p className="mt-2.5 text-xs text-sky-100">
        📲 To install: open the browser menu <b>⋮</b>, then tap <b>Install app</b> or <b>Add to Home screen</b>.
      </p>
    );
  }
  return null;
}
