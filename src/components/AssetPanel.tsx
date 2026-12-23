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
  onRemove,
  onClose,
}: Props) {
  const current = placed.find((a) => a.id === selected) ?? null;

  return (
    <div className="hud-panel absolute right-2 top-14 z-40 w-[288px] max-h-[calc(100vh-120px)] overflow-y-auto rounded-2xl border border-white/15 bg-slate-950/90 p-3 text-xs shadow-2xl backdrop-blur-md">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-sm font-black text-white">📦 Your 3D models</h2>
        <button onClick={onClose} className="text-slate-400 hover:text-white" aria-label="Close asset panel">
          ✕
        </button>
      </div>

      <button
        onClick={onPick}
        disabled={busy}
        className="w-full rounded-xl bg-amber-400 py-2 text-xs font-black text-amber-950 transition hover:bg-amber-300 disabled:opacity-60"
      >
        {busy ? "Reading file…" : "⬆ Choose model file"}
      </button>
      <p className="mt-2 leading-relaxed text-[11px] text-slate-300">
        Drop a file anywhere on the scene, or browse. Best format: <b>.glb</b> (one self-contained file with the mesh,
        textures, materials and animations). <b>.gltf</b> works only if its <code>.bin</code> and textures are dropped
        with it. <code>.fbx</code> and <code>.obj</code> need converting to glTF first.
      </p>
      <p className="mt-1.5 text-[11px] text-slate-400">
        Accepted: <code>{ACCEPTED_EXTENSIONS}</code> · preferred: <code>{PREFERRED_EXTENSIONS}</code> · keep files under
        80 MB and textures at or below 2048 px for smooth phones.
      </p>

      <div className="mt-3">
        <h3 className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
          Placed ({placed.length})
        </h3>
        {placed.length === 0 ? (
          <p className="mt-1 text-[11px] text-slate-500">Nothing placed yet.</p>
        ) : (
          <ul className="mt-1.5 space-y-1">
            {placed.map((a) => (
              <li key={a.id}>
                <div
                  className={`flex items-center gap-1.5 rounded-lg px-2 py-1.5 ${a.id === selected ? "bg-sky-500/25 ring-1 ring-sky-400" : "bg-white/5"}`}
                >
                  <button
                    className="min-w-0 flex-1 text-left"
                    onClick={() => onSelect(a.id === selected ? null : a.id)}
                    title="Select to show the move handles"
                  >
                    <div className="truncate font-semibold text-white">{a.name}</div>
                    <div className="text-[10px] text-slate-400">
                      {a.triangles.toLocaleString()} tris · {fmt(a.bytes)}
                      {a.animations.length > 0 && ` · ${a.animations.length} anim`}
                    </div>
                  </button>
                  <button
                    onClick={() => onRemove(a.id)}
                    className="rounded bg-red-600/80 px-1.5 py-1 text-[10px] font-bold text-white hover:bg-red-500"
                    title="Remove"
                  >
                    ✕
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {current && (
        <div className="mt-3 space-y-2 rounded-xl border border-white/10 bg-white/5 p-2.5">
          <div className="truncate text-[11px] font-bold text-sky-200">{current.name}</div>

          <div className="flex gap-1">
            {(
              [
                ["translate", "✥ Move"],
                ["rotate", "⟳ Turn"],
                ["scale", "⤢ Scale"],
              ] as const
            ).map(([m, label]) => (
              <button
                key={m}
                onClick={() => onMode(m)}
                className={`flex-1 rounded-lg px-1.5 py-1.5 text-[10px] font-bold ${mode === m ? "bg-amber-400 text-amber-950" : "bg-slate-800 text-slate-200 hover:bg-slate-700"}`}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="text-[10px] text-slate-400">
            Drag the coloured handles in the scene. Press <b>V</b> to switch move / turn / scale, <b>Esc</b> to let go.
          </p>

          <div className="grid grid-cols-3 gap-1">
            <button onClick={() => onNudge("x", -0.25)} className="rounded bg-slate-800 py-1 text-[10px] hover:bg-slate-700">← X</button>
            <button onClick={() => onNudge("y", 0.1)} className="rounded bg-slate-800 py-1 text-[10px] hover:bg-slate-700">▲ Y</button>
            <button onClick={() => onNudge("x", 0.25)} className="rounded bg-slate-800 py-1 text-[10px] hover:bg-slate-700">X →</button>
            <button onClick={() => onNudge("z", -0.25)} className="rounded bg-slate-800 py-1 text-[10px] hover:bg-slate-700">↑ Z</button>
            <button onClick={() => onNudge("y", -0.1)} className="rounded bg-slate-800 py-1 text-[10px] hover:bg-slate-700">▼ Y</button>
            <button onClick={() => onNudge("z", 0.25)} className="rounded bg-slate-800 py-1 text-[10px] hover:bg-slate-700">Z ↓</button>
          </div>

          <div className="flex gap-1">
            <button onClick={() => onRotate(-15)} className="flex-1 rounded bg-slate-800 py-1 text-[10px] hover:bg-slate-700">⟲ 15°</button>
            <button onClick={() => onRotate(15)} className="flex-1 rounded bg-slate-800 py-1 text-[10px] hover:bg-slate-700">15° ⟳</button>
          </div>

          <label className="block">
            <span className="text-[10px] text-slate-400">Scale ×{scale.toFixed(2)}</span>
            <input
              type="range"
              min={0.05}
              max={12}
              step={0.05}
              value={scale}
              onChange={(e) => onScale(Number(e.target.value))}
              className="w-full accent-amber-400"
            />
          </label>

          {current.animations.length > 0 && (
            <label className="block">
              <span className="text-[10px] text-slate-400">Animation</span>
              <select
                value={current.active}
                onChange={(e) => onAnim(current.id, Number(e.target.value))}
                className="mt-0.5 w-full rounded-lg border border-white/20 bg-slate-900 px-2 py-1 text-[11px]"
              >
                {current.animations.map((name, i) => (
                  <option key={`${name}-${i}`} value={i}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="flex items-center justify-between gap-2 rounded-lg bg-slate-900/70 px-2 py-1.5">
            <span className="text-[11px] font-semibold">Solid (collisions)</span>
            <input
              type="checkbox"
              checked={current.collisions}
              onChange={() => onCollide(current.id)}
              className="h-4 w-4 accent-emerald-400"
            />
          </label>
          <p className="text-[10px] leading-relaxed text-slate-400">
            On: you and the crowd walk around it. Off: purely visual.
          </p>
        </div>
      )}

      <p className="mt-3 rounded-xl bg-white/5 p-2 text-[10px] leading-relaxed text-slate-400">
        Files stay on your device — they are read locally and never uploaded. You are responsible for each asset's
        licence; Poly Haven, ambientCG, Quaternius and Kenney are CC0, other stores license per item.
      </p>
    </div>
  );
}
