import Icon from "./Icon";
import { CloseButton } from "./MobileHud";
import { ACCEPTED_EXTENSIONS, PREFERRED_EXTENSIONS, type AssetSummary } from "../sbi/assets";

interface Props {
  placed: AssetSummary[];
  selected: string | null;
  busy: boolean;
  mode: "translate" | "rotate" | "scale";
  scale: number;
  onPick: () => void;
  onSelect: (id: string | null) => void;
  onMode: (mode: "translate" | "rotate" | "scale") => void;
  onNudge: (axis: "x" | "y" | "z", amount: number) => void;
  onRotate: (degrees: number) => void;
  onScale: (scale: number) => void;
  onAnim: (id: string, index: number) => void;
  onCollide: (id: string) => void;
  onDrive: (id: string) => void;
  onTurnRound: (id: string) => void;
  onRemove: (id: string) => void;
  onClose: () => void;
}

const fmt = (bytes: number): string =>
  bytes > 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/** Panel for placing and adjusting models the visitor brings from their device. */
export default function AssetPanel({
  placed,
  selected,
  busy,
  mode,
  scale,
  onPick,
  onSelect,
  onMode,
  onNudge,
  onRotate,
  onScale,
  onAnim,
  onCollide,
  onDrive,
  onTurnRound,
  onRemove,
  onClose,
}: Props) {
  const current = placed.find((a) => a.id === selected) ?? null;

  const step = "flex h-10 items-center justify-center gap-1 rounded-xl bg-fill text-sm font-medium hover:bg-fill-2";

  return (
    <div className="hud-panel at-right absolute z-40 text-sm">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="panel-title">Your 3D models</h2>
        <CloseButton onClick={onClose} label="Close asset panel" />
      </div>

      <button onClick={onPick} disabled={busy} className="btn btn-go w-full">
        <Icon name="upload" />
        {busy ? "Reading file…" : "Choose model file"}
      </button>
      <p className="mt-3 leading-relaxed text-ink-2">
        You can also drop a file onto the scene. Use <b className="text-ink">.glb</b> where you can: it holds the mesh, textures, materials and
        animations in one file. A <b className="text-ink">.gltf</b> needs its <code>.bin</code> and textures dropped with it. Convert <code>.fbx</code> and{" "}
        <code>.obj</code> to glTF first.
      </p>
      <p className="mt-2 text-ink-2">
        Accepted: <code>{ACCEPTED_EXTENSIONS}</code>. Preferred: <code>{PREFERRED_EXTENSIONS}</code>. For smooth phones, stay under 80 MB with textures of 2048 px or
        less.
      </p>

      <h3 className="mb-1.5 mt-5 text-base font-semibold">Placed ({placed.length})</h3>
      {placed.length === 0 ? (
        <p className="text-ink-2">Nothing placed yet.</p>
      ) : (
        <ul className="space-y-1">
          {placed.map((a) => (
            <li key={a.id} className={`flex items-center gap-1.5 rounded-xl py-1 pl-3 pr-1 ${a.id === selected ? "bg-soft" : "bg-fill"}`}>
              <button className="min-w-0 flex-1 py-1 text-left" onClick={() => onSelect(a.id === selected ? null : a.id)} title="Select to show the move handles">
                <span className="block truncate font-medium">{a.name}</span>
                <span className="block text-[13px] text-ink-2">
                  {a.triangles.toLocaleString()} triangles, {fmt(a.bytes)}
                  {a.animations.length > 0 && `, ${a.animations.length} animations`}
                </span>
              </button>
              <button onClick={() => onRemove(a.id)} className="icon-btn" title="Remove" aria-label={`Remove ${a.name}`}>
                <Icon name="trash" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {current && (
        <div className="mt-4 space-y-3 border-t border-line pt-4">
          <div className="truncate text-base font-semibold">{current.name}</div>

          <div className="grid grid-cols-3 gap-1 rounded-2xl bg-fill p-1">
            {(
              [
                ["translate", "Move", "move"],
                ["rotate", "Turn", "turn"],
                ["scale", "Scale", "size"],
              ] as const
            ).map(([m, label, icon]) => (
              <button
                key={m}
                aria-pressed={mode === m}
                onClick={() => onMode(m)}
                className={`flex h-9 items-center justify-center gap-1.5 rounded-xl font-medium ${mode === m ? "bg-panel text-link shadow-sm" : "text-ink-2"}`}
              >
                <Icon name={icon} className="h-[18px] w-[18px]" />
                {label}
              </button>
            ))}
          </div>
          <p className="text-ink-2">
            Drag the coloured handles in the scene. <kbd>V</kbd> switches between move, turn and scale. <kbd>Esc</kbd> lets go.
          </p>

          <div className="grid grid-cols-3 gap-1.5">
            <button onClick={() => onNudge("x", -0.25)} className={step}>X −</button>
            <button onClick={() => onNudge("y", 0.1)} className={step}>Up</button>
            <button onClick={() => onNudge("x", 0.25)} className={step}>X +</button>
            <button onClick={() => onNudge("z", -0.25)} className={step}>Z −</button>
            <button onClick={() => onNudge("y", -0.1)} className={step}>Down</button>
            <button onClick={() => onNudge("z", 0.25)} className={step}>Z +</button>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button onClick={() => onRotate(-15)} className={step}>Turn −15°</button>
            <button onClick={() => onRotate(15)} className={step}>Turn +15°</button>
          </div>

          <label className="block">
            <span className="flex justify-between text-ink-2">
              Scale <span className="font-medium tabular-nums text-ink">×{scale.toFixed(2)}</span>
            </span>
            <input type="range" min={0.05} max={12} step={0.05} value={scale} onChange={(e) => onScale(Number(e.target.value))} className="w-full" />
          </label>

          {current.animations.length > 0 && (
            <label className="block">
              <span className="text-ink-2">Animation</span>
              <select value={current.active} onChange={(e) => onAnim(current.id, Number(e.target.value))} className="select mt-1 w-full">
                {current.animations.map((name, i) => (
                  <option key={`${name}-${i}`} value={i}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="flex items-center justify-between gap-3">
            <span>
              <span className="block font-medium">Solid</span>
              <span className="block text-ink-2">You and the crowd walk around it.</span>
            </span>
            <input type="checkbox" className="switch" checked={current.collisions} onChange={() => onCollide(current.id)} />
          </label>

          <div>
            <button onClick={() => onDrive(current.id)} className="btn btn-go w-full"><Icon name="wheel" /> Drive it</button>
            <p className="mt-2 text-ink-2">Works for cars and anything else you like. A model inside the branch is moved to the car park first.</p>
            {current.driven && <button onClick={() => onTurnRound(current.id)} className={`${step} mt-2 w-full`}>It drives backwards: swap front and back</button>}
          </div>
        </div>
      )}

      <p className="mt-5 border-t border-line pt-3 text-[13px] leading-relaxed text-ink-2">
        Files stay on your device and are never uploaded. You are responsible for each asset's licence. Poly Haven, ambientCG, Quaternius and Kenney are CC0; other
        stores license each item separately.
      </p>
    </div>
  );
}
