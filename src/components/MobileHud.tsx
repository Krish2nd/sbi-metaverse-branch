import { useEffect, useState, type ReactNode } from "react";
import type { SkyTime } from "../sbi/horizon";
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
      className={`glass flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition active:scale-95 ${active ? "!border-amber-300 !bg-amber-400 text-amber-950" : "text-white"}`}
    >
      <Icon name={icon} className="h-[22px] w-[22px]" />
    </button>
  );
}

export function CloseButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button onClick={onClick} aria-label={label} className="hud-close ml-auto flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/10 text-slate-200 transition hover:bg-white/20 hover:text-white">
      <Icon name="close" className="h-4 w-4" />
    </button>
  );
}

function Tile({ icon, label, note, onClick }: { icon: IconName; label: string; note: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.06] p-3 text-left transition active:bg-white/15">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-400/15 text-amber-300">
        <Icon name={icon} className="h-[22px] w-[22px]" />
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-semibold leading-tight text-white">{label}</span>
        <span className="mt-0.5 block text-xs leading-tight text-slate-300">{note}</span>
      </span>
    </button>
  );
}

function Switch({ icon, label, on, onClick }: { icon: IconName; label: string; on: boolean; onClick: () => void }) {
  return (
    <button role="switch" aria-checked={on} onClick={onClick} className="flex w-full items-center gap-3 px-3.5 py-3 text-left active:bg-white/10">
      <Icon name={icon} className="h-5 w-5 text-sky-200" />
      <span className="flex-1 text-sm font-medium text-white">{label}</span>
      <span className={`relative h-6 w-11 rounded-full transition-colors ${on ? "bg-amber-400" : "bg-white/20"}`}>
        <span className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${on ? "translate-x-5" : ""}`} />
      </span>
    </button>
  );
}

export type ViewMode = "fp" | "tp" | "cinematic" | "orbit";

const VIEWS: { mode: ViewMode; label: string; icon: IconName }[] = [
  { mode: "fp", label: "Walk", icon: "walk" },
  { mode: "tp", label: "Avatar", icon: "user" },
  { mode: "cinematic", label: "Cinema", icon: "film" },
  { mode: "orbit", label: "Orbit", icon: "globe" },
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
  headset: boolean;
  onMode: (m: ViewMode) => void;
  onSky: (t: SkyTime) => void;
  onRain: () => void;
  onSound: () => void;
  simple: boolean;
  onPractice: () => void;
  onTogether: () => void;
  onTour: () => void;
  onScreen: () => void;
  onLift: () => void;
  onModels: () => void;
  onPhoneVr: () => void;
  onHeadset: () => void;
  onHelp: () => void;
  onClose: () => void;
}

/** Every control that does not need to be on screen while walking. */
export function MobileMenu(p: MenuProps) {
  return (
    <div role="dialog" aria-label="Menu" className="hud-panel hud-menu absolute z-40">
      <div className="mb-3 flex items-center">
        <h2 className="text-lg font-bold text-white">Menu</h2>
        <CloseButton onClick={p.onClose} label="Close menu" />
      </div>

      <button onClick={p.onPractice} className="mb-3 flex w-full items-center gap-3 rounded-2xl bg-amber-400 p-3 text-left text-amber-950 active:bg-amber-300">
        <Icon name="flag" className="h-7 w-7 shrink-0" />
        <span className="flex-1">
          <span className="block text-base font-bold leading-tight">Practice banking</span>
          <span className="block text-sm leading-tight">Safety missions, ATM, counter, loans</span>
        </span>
        <Icon name="next" className="h-5 w-5" />
      </button>

      <div className={`mb-3 grid-cols-4 gap-1 rounded-2xl bg-black/30 p-1 ${p.simple ? "hidden" : "grid"}`} role="group" aria-label="View">
        {VIEWS.map((v) => (
          <button
            key={v.mode}
            aria-pressed={p.mode === v.mode}
            onClick={() => p.onMode(v.mode)}
            className={`flex flex-col items-center gap-1 rounded-xl py-2.5 text-xs font-semibold transition ${p.mode === v.mode ? "bg-white text-[#0a2a66] shadow" : "text-slate-200 active:bg-white/10"}`}
          >
            <Icon name={v.icon} className="h-[22px] w-[22px]" />
            {v.label}
          </button>
        ))}
      </div>

      <div className="mb-3 grid grid-cols-2 gap-2">
        <Tile icon="users" label="Visit together" note="Invite friends" onClick={p.onTogether} />
        <Tile icon="flag" label="Guided tour" note="Both floors" onClick={p.onTour} />
        <Tile icon="screen" label="Help screen" note="Ask a question" onClick={p.onScreen} />
        <Tile icon="lift" label="Lifts" note="Call or ride" onClick={p.onLift} />
        {!p.simple && (<>
        <Tile icon="cube" label="My models" note="Add a 3D file" onClick={p.onModels} />
        <Tile icon="phone360" label="Phone VR" note="Look around" onClick={p.onPhoneVr} />
        <Tile icon="headset" label="VR headset" note={p.headset ? "Ready" : "Not connected"} onClick={p.onHeadset} />
        </>)}
      </div>

      <div className="divide-y divide-white/10 overflow-hidden rounded-2xl border border-white/10 bg-white/[0.06]">
        <div className="grid grid-cols-3 gap-1 p-1.5" role="group" aria-label="Time of day">
          {TIMES.map((t) => (
            <button
              key={t.time}
              aria-pressed={p.sky === t.time}
              onClick={() => p.onSky(t.time)}
              className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-semibold transition ${p.sky === t.time ? "bg-amber-400 text-amber-950" : "text-slate-200 active:bg-white/10"}`}
            >
              <Icon name={t.icon} className="h-[18px] w-[18px]" />
              {t.label}
            </button>
          ))}
        </div>
        <Switch icon="rain" label="Rain" on={p.rain} onClick={p.onRain} />
        <Switch icon={p.sound ? "sound" : "mute"} label="Sound and voice" on={p.sound} onClick={p.onSound} />
        <button onClick={p.onHelp} className="flex w-full items-center gap-3 px-3.5 py-3 text-left active:bg-white/10">
          <Icon name="sliders" className="h-5 w-5 text-sky-200" />
          <span className="flex-1 text-sm font-medium text-white">Help and settings</span>
          <Icon name="next" className="h-4 w-4 text-slate-400" />
        </button>
      </div>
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
      className={`glass flex touch-none items-center justify-center rounded-full transition active:scale-95 ${big ? "h-[68px] w-[68px]" : "h-[50px] w-[50px]"} ${lit ? "!border-amber-200 !bg-amber-400 text-amber-950" : "text-white"}`}
      onPointerDown={(e) => {
        e.preventDefault();
        onPress();
      }}
      onPointerUp={onRelease}
      onPointerLeave={onRelease}
      onPointerCancel={onRelease}
    >
      <Icon name={icon} className={big ? "h-8 w-8" : "h-6 w-6"} />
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
    <div className="ask-bar glass absolute z-30 rounded-[26px] p-2" role="group" aria-label="Help screen">
      <div aria-live="polite" className="ask-copy">
        {answer && (
          <>
            <p className="mb-1 text-sm font-bold text-white">{answer.question}</p>
            <p className="text-[13px] leading-relaxed text-slate-200">{answer.text}</p>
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
        <button type="button" onClick={onClose} aria-label="Step away from the screen" title="Step away" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/10 text-white active:bg-white/20">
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
          className="h-11 min-w-0 flex-1 rounded-full border border-white/15 bg-black/30 px-4 text-base text-white outline-none placeholder:text-slate-300 focus:border-sky-300"
        />
        {onMic && (
          <button type="button" onClick={onMic} aria-label={listening ? "Stop listening" : "Speak your question"} className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${listening ? "animate-pulse bg-red-500" : "bg-white/10 active:bg-white/20"}`}>
            <Icon name={listening ? "stop" : "mic"} />
          </button>
        )}
        <button type="submit" aria-label="Ask" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-amber-400 text-amber-950 active:bg-amber-300">
          <Icon name="send" />
        </button>
      </form>
    </div>
  );
}
