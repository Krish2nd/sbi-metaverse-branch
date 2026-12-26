import { useEffect, useState, type ReactNode } from "react";
import type { SkyTime } from "../sbi/horizon";
import type { QualityTier } from "../sbi/quality";
import { LEAN } from "../sbi/lean";
import type { IconName } from "../sbi/icons";
import Icon from "./Icon";

/** Phones in either orientation. Tablets and desktops keep the full toolbar. Mirrors the query in index.css. */
export const COMPACT_QUERY = "(max-width: 767px), (max-height: 500px)";

export function useMedia(query: string): boolean {
  const [on, setOn] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const update = () => setOn(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, [query]);
  return on;
}

export function RoundButton({ icon, label, onClick, active = false }: { icon: IconName; label: string; onClick: () => void; active?: boolean }) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`glass flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition active:scale-95 ${active ? "hud-on" : ""}`}
    >
      <Icon name={icon} solid={active} className="h-[18px] w-[18px]" />
    </button>
  );
}

/** A panel closed by its ✕ (or an outside tap) stamps the time here; for a
 *  few hundred ms after, toggle buttons ignore clicks. That kills the
 *  fall-through click: the panel unmounts during the press, and the tap's
 *  click would otherwise land on the ☰/chat toggle underneath it and
 *  instantly reopen what was just closed. */
let lastPanelCloseAt = 0;
export function stampPanelClosed() {
  lastPanelCloseAt = performance.now();
}
export function panelRecentlyClosed(): boolean {
  return performance.now() - lastPanelCloseAt < 450;
}

export function CloseButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button
      onPointerDown={(e) => {
        // Close on the press itself: a finger that slides off the ✕ before
        // lifting still closes, and the stamp stops this tap's click from
        // reopening anything underneath (see panelRecentlyClosed).
        e.preventDefault();
        stampPanelClosed();
        onClick();
      }}
      onClick={onClick}
      aria-label={label}
      className="icon-btn -mr-1.5 ml-auto"
    >
      <Icon name="close" className="h-5 w-5" />
    </button>
  );
}

function Row({ icon, label, note, onClick }: { icon: IconName; label: string; note?: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="flex w-full items-center gap-3.5 rounded-xl px-2 py-2.5 text-left transition hover:bg-fill active:bg-fill-2">
      <Icon name={icon} className="h-6 w-6 shrink-0 text-ink-2" />
      <span className="flex-1 text-base font-medium leading-tight">{label}</span>
      {note && <span className="text-sm text-ink-2">{note}</span>}
    </button>
  );
}

function Switch({ icon, label, on, onClick }: { icon: IconName; label: string; on: boolean; onClick: () => void }) {
  return (
    <button role="switch" aria-checked={on} onClick={onClick} className="flex w-full items-center gap-3.5 rounded-xl px-2 py-2.5 text-left transition hover:bg-fill active:bg-fill-2">
      <Icon name={icon} className="h-6 w-6 shrink-0 text-ink-2" />
      <span className="flex-1 text-base font-medium leading-tight">{label}</span>
      <span className={`relative h-6 w-10 rounded-full transition-colors ${on ? "bg-accent" : "bg-ink-2/45"}`}>
        <span className={`absolute left-[3px] top-[3px] h-[18px] w-[18px] rounded-full bg-white transition-transform ${on ? "translate-x-4" : ""}`} />
      </span>
    </button>
  );
}

export type ViewMode = "fp" | "tp" | "cinematic" | "orbit";

/** The ways to look at the world. The keys 1 to 4 follow this order. */
export const VIEWS: { mode: ViewMode; label: string; icon: IconName; note: string }[] = [
  { mode: "tp", label: "Avatar", icon: "user", note: "See yourself walk around" },
  { mode: "fp", label: "POV", icon: "eye", note: "See through your own eyes" },
  { mode: "cinematic", label: "Cinema", icon: "film", note: "The camera flies by itself" },
  { mode: "orbit", label: "Orbit", icon: "globe", note: "Look at the branch from above" },
];

const TIMES: { time: SkyTime; label: string; icon: IconName }[] = [
  { time: "day", label: "Day", icon: "sun" },
  { time: "sunset", label: "Sunset", icon: "sunset" },
  { time: "night", label: "Night", icon: "moon" },
];

interface MenuProps {
  mode: ViewMode;
  sky: SkyTime;
  rain: boolean;
  sound: boolean;
  /** Announcements over the loudspeakers. */
  calls: boolean;
  onCalls: () => void;
  headset: boolean;
  onMode: (m: ViewMode) => void;
  onSky: (t: SkyTime) => void;
  onRain: () => void;
  onSound: () => void;
  /** Eva walks along with the visitor. */
  company: boolean;
  onCompany: () => void;
  onStartOver: () => void;
  simple: boolean;
  /** The desktop toolbar already shows the main activities and the views. */
  short: boolean;
  onPractice: () => void;
  onTogether: () => void;
  onAvatar: () => void;
  onMap: () => void;
  onTour: () => void;
  onScreen: () => void;
  onLift: () => void;
  onModels: () => void;
  onPhoneVr: () => void;
  onHeadset: () => void;
  onHelp: () => void;
  onClose: () => void;
  /** Graphics quality, chosen right at the top of the menu so it is never buried. */
  quality: QualityTier;
  onQuality: (q: QualityTier) => void;
  /** Freeze-watchdog summary shown under the version line. */
  freezeNote?: string;
}

/** Every control that does not need to be on screen while walking. */
export function MobileMenu(p: MenuProps) {
  return (
    <div role="dialog" aria-label="Menu" className="hud-panel hud-menu at-right absolute z-40">
      <div className="mb-2 flex items-center">
        <h2 className="panel-title">Menu</h2>
        <CloseButton onClick={p.onClose} label="Close menu" />
      </div>

      <h3 className="mb-1.5 flex items-baseline gap-2 text-[15px] font-semibold">
        Graphics quality <span className="text-sm font-normal text-ink-2">{p.quality === "auto" ? (LEAN ? "Starts low" : "Starts high") : "As chosen"}</span>
      </h3>
      <div className="hud-seg mb-3 grid grid-cols-4" role="group" aria-label="Graphics quality">
        {([
          ["auto", "Auto"],
          ["high", "High"],
          ["medium", "Medium"],
          ["low", "Low"],
        ] as const).map(([v, label]) => (
          <button
            key={v}
            aria-pressed={p.quality === v}
            onClick={() => p.onQuality(v)}
            className={`hud-seg-btn ${p.quality === v ? "is-on" : ""}`}
          >
            {label}
          </button>
        ))}
      </div>

      {!p.short && (
        <>
          <button onClick={p.onPractice} className="hud-hero mb-3 flex w-full items-center gap-3.5 p-3.5 text-left text-white">
            <Icon name="practice" solid className="h-8 w-8 shrink-0" />
            <span className="flex-1">
              <span className="block text-[17px] font-semibold leading-tight">Practice banking</span>
              <span className="block text-sm leading-snug">Safety missions, ATM, counter, loans</span>
            </span>
            <Icon name="next" className="h-5 w-5" />
          </button>
          {!p.simple && (
            <>
            <h3 className="mb-1.5 flex items-baseline gap-2 text-[15px] font-semibold">
              View mode <span className="text-sm font-normal text-ink-2">{VIEWS.find((v) => v.mode === p.mode)?.note}</span>
            </h3>
            <div className="hud-seg mb-3 grid grid-cols-4" role="group" aria-label="View mode">
              {VIEWS.map((v) => (
                <button
                  key={v.mode}
                  aria-pressed={p.mode === v.mode}
                  onClick={() => p.onMode(v.mode)}
                  className={`hud-seg-btn flex flex-col items-center gap-1 ${p.mode === v.mode ? "is-on" : ""}`}
                >
                  <Icon name={v.icon} solid={p.mode === v.mode} className="h-6 w-6" />
                  {v.label}
                </button>
              ))}
            </div>
            </>
          )}
        </>
      )}

      <div className="-mx-2">
        {!p.short && (
          <>
            <Row icon="shirt" label="Your avatar" note="Person, clothes, name" onClick={p.onAvatar} />
            <Row icon="map" label="Map" note="Tap and walk there" onClick={p.onMap} />
            <Row icon="users" label="Visit together" onClick={p.onTogether} />
          </>
        )}
        <Row icon="flag" label="Guided tour" note="Both floors" onClick={p.onTour} />
        <Row icon="screen" label="Help screen" note="Ask a question" onClick={p.onScreen} />
        <Row icon="lift" label="Lifts" note="Call or ride" onClick={p.onLift} />
        {!p.simple && (
          <>
            <Row icon="cube" label="My models" note="Add a 3D file" onClick={p.onModels} />
            <Row icon="phone360" label="Phone VR" note="Look around" onClick={p.onPhoneVr} />
            <Row icon="headset" label="VR headset" note={p.headset ? "Ready" : "Not connected"} onClick={p.onHeadset} />
          </>
        )}
      </div>

      <div className="hud-seg my-3 grid grid-cols-3" role="group" aria-label="Time of day">
        {TIMES.map((t) => (
          <button
            key={t.time}
            aria-pressed={p.sky === t.time}
            onClick={() => p.onSky(t.time)}
            className={`hud-seg-btn flex items-center justify-center gap-1.5 ${p.sky === t.time ? "is-on" : ""}`}
          >
            <Icon name={t.icon} solid={p.sky === t.time} className="h-5 w-5" />
            {t.label}
          </button>
        ))}
      </div>
      <div className="-mx-2">
        <Switch icon="rain" label="Rain" on={p.rain} onClick={p.onRain} />
        <Switch icon={p.sound ? "sound" : "mute"} label="Sound and voice" on={p.sound} onClick={p.onSound} />
        <Switch icon="speaker" label="Announcements" on={p.calls && p.sound} onClick={p.onCalls} />
        <Switch icon="walk" label="Eva walks with me" on={p.company} onClick={p.onCompany} />
        <Row icon="home" label="Start over" note="From the front" onClick={p.onStartOver} />
        <Row icon="sliders" label="Help and settings" onClick={p.onHelp} />
      </div>
      <div className="pt-3 text-center text-[11px] text-ink-2">Version R88</div>
      {p.freezeNote && <div className="pb-3 text-center text-[11px] text-ink-2">{p.freezeNote}</div>}
    </div>
  );
}

/** Touch action. Hold-type actions release when the finger lifts or slides off. */
export function TouchAction({
  icon,
  label,
  big = false,
  lit = false,
  onPress,
  onRelease,
}: {
  icon: IconName;
  label: string;
  big?: boolean;
  lit?: boolean;
  onPress: () => void;
  onRelease?: () => void;
}) {
  return (
    <button
      aria-label={label}
      aria-pressed={lit || undefined}
      className={`glass flex touch-none items-center justify-center rounded-full transition active:scale-95 ${big ? "h-[68px] w-[68px]" : "h-[50px] w-[50px]"} ${lit ? "hud-on" : ""}`}
      onPointerDown={(e) => {
        e.preventDefault();
        onPress();
      }}
      onPointerUp={onRelease}
      onPointerLeave={onRelease}
      onPointerCancel={onRelease}
    >
      <Icon name={icon} solid={lit} className={big ? "h-8 w-8" : "h-6 w-6"} />
    </button>
  );
}

/** Text and voice entry for the help screen, shown while the visitor stands at it. */
export function AskBar({
  answer,
  listening,
  onMic,
  onAsk,
  onClose,
  inputRef,
}: {
  answer: { question: string; text: string } | null;
  listening: boolean;
  onMic?: () => void;
  onAsk: (q: string) => void;
  onClose: () => void;
  inputRef: React.RefObject<HTMLInputElement | null>;
}): ReactNode {
  return (
    <div className="ask-bar glass absolute z-30 rounded-[20px] p-2" role="group" aria-label="Help screen">
      <div aria-live="polite" className="ask-copy">
        {answer && (
          <>
            <p className="mb-1 text-base font-semibold">{answer.question}</p>
            <p className="text-sm leading-relaxed">{answer.text}</p>
          </>
        )}
      </div>
      <form
        className="flex items-center gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          const el = inputRef.current;
          if (!el?.value.trim()) return;
          onAsk(el.value);
          el.value = "";
          el.blur();
        }}
      >
        <button type="button" onClick={onClose} aria-label="Step away from the screen" title="Step away" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-fill hover:bg-fill-2">
          <Icon name="back" />
        </button>
        <input
          ref={inputRef}
          name="screenq"
          aria-label="Your question"
          autoComplete="off"
          maxLength={160}
          enterKeyHint="send"
          onKeyDown={(e) => {
            if (e.key === "Escape") e.currentTarget.blur();
          }}
          placeholder="Ask a question"
          className="field min-w-0 flex-1 !text-base"
        />
        {onMic && (
          <button type="button" onClick={onMic} aria-label={listening ? "Stop listening" : "Speak your question"} className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${listening ? "animate-pulse bg-[#c92a20] text-white" : "bg-fill hover:bg-fill-2"}`}>
            <Icon name={listening ? "stop" : "mic"} />
          </button>
        )}
        <button type="submit" aria-label="Ask" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent text-on-accent">
          <Icon name="send" />
        </button>
      </form>
    </div>
  );
}
