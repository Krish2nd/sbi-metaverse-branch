import { useEffect, useRef, useState, type MouseEvent, type RefObject } from "react";
import { useLang } from "../bank/lang";
import { DeskSheet } from "../bank/ui";
import { ICONS } from "../sbi/icons";
import { FLOOR_Y, PLACES, VOID, type FloorPlan, type Place } from "../sbi/places";
import type { CityPlan } from "../sbi/cityplan";
import CityMap, { CityMini } from "./CityMap";
import Icon from "./Icon";

/** What moves on the map. Read a few times a second, without going through React. */
export interface MapLive {
  me: { x: number; y: number; z: number; yaw: number };
  eva: { x: number; y: number; z: number };
  friends: { x: number; y: number; z: number }[];
  route: (floor: number) => { x: number; z: number }[];
  /** In the city: other people's cars, cars to drive, and the destination. */
  cars: { x: number; z: number }[];
  parked: { x: number; z: number }[];
  pin: { x: number; z: number; label: string } | null;
}
/** Whether someone is out in the city, where the plan of the branch does not help. */
export const outside = (p: { x: number; z: number }): boolean => Math.abs(p.x) > 31 || p.z < -22 || p.z > 26;
const floorAt = (y: number): 0 | 1 => (y > 2.6 ? 1 : 0);

function Ground({ plan, floor }: { plan: FloorPlan; floor: number }) {
  return (
    <>
      <path className="map-floor" d="M-20.4 -14.4H20.4V12.1H-20.4z" />
      {floor === 0 && <path className="map-path" d="M-2.3 12.1H2.3V24H-2.3z" />}
      {floor === 1 && <rect className="map-void" x={VOID.x0} y={VOID.z0} width={VOID.x1 - VOID.x0} height={VOID.z1 - VOID.z0} />}
      <path className="map-things" d={plan.things} />
      <path className="map-doors" d={plan.doors} />
      <path className="map-walls" d={plan.walls} />
    </>
  );
}

/** Keeps the visitor, Eva, friends and the route in place. */
function useLive(svg: RefObject<SVGSVGElement | null>, live: () => MapLive | null, floor: number | null, follow?: { w: number; h: number }, onFloor?: (f: 0 | 1) => void, off = false) {
  const told = useRef(onFloor);
  told.current = onFloor;
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const part = (n: string) => el.querySelector<SVGGraphicsElement>(`[data-live=${n}]`)!;
    const put = (g: SVGGraphicsElement, p: { x: number; y: number; z: number }, on: number, turn = 0) => {
      const here = floorAt(p.y) === on;
      g.style.display = here ? "" : "none";
      if (here) g.setAttribute("transform", `translate(${p.x.toFixed(2)} ${p.z.toFixed(2)}) rotate(${turn.toFixed(0)})`);
    };
    const step = () => {
      const l = live();
      if (!l) return;
      const mine = floorAt(l.me.y);
      const on = floor ?? mine;
      told.current?.(mine);
      put(part("me"), l.me, on, (-l.me.yaw * 180) / Math.PI);
      put(part("eva"), l.eva, on);
      const friends = part("friends");
      while (friends.childElementCount < l.friends.length) friends.append(document.createElementNS("http://www.w3.org/2000/svg", "circle"));
      while (friends.childElementCount > l.friends.length) friends.lastElementChild!.remove();
      l.friends.forEach((f, i) => {
        const c = friends.children[i];
        c.setAttribute("r", floorAt(f.y) === on ? "0.55" : "0");
        c.setAttribute("cx", f.x.toFixed(2));
        c.setAttribute("cy", f.z.toFixed(2));
      });
      const way = l.route(on);
      const from = mine === on ? [{ x: l.me.x, z: l.me.z }] : [];
      part("route").setAttribute("points", way.length ? [...from, ...way].map((p) => `${p.x.toFixed(1)},${p.z.toFixed(1)}`).join(" ") : "");
      const end = way[way.length - 1];
      const goal = part("goal");
      goal.style.display = end ? "" : "none";
      if (end) goal.setAttribute("transform", `translate(${end.x.toFixed(1)} ${end.z.toFixed(1)})`);
      if (follow) el.setAttribute("viewBox", `${(l.me.x - follow.w / 2).toFixed(2)} ${(l.me.z - follow.h / 2).toFixed(2)} ${follow.w} ${follow.h}`);
    };
    step();
    const id = window.setInterval(step, 90);
    return () => window.clearInterval(id);
  }, [floor, live, off]);
}
const Movers = () => (
  <>
    <polyline data-live="route" className="map-route" />
    <circle data-live="goal" r="0.6" className="map-goal" />
    <g data-live="friends" className="map-friend" />
    <circle data-live="eva" r="0.6" className="map-eva" />
    <g data-live="me"><path className="map-cone" d="M0 0L-2.1 -4A4.6 4.6 0 0 1 2.1 -4z" /><circle r="0.75" className="map-me" /></g>
  </>
);

/** The small map in the corner. */
export function MiniMap({ plans, city, live, onOpen }: { plans: FloorPlan[]; city: CityPlan; live: () => MapLive | null; onOpen: () => void }) {
  const [out, setOut] = useState(false);
  const [floor, setFloor] = useState<0 | 1>(0);
  useEffect(() => {
    const id = window.setInterval(() => {
      const me = live()?.me;
      if (me) setOut(outside(me));
    }, 300);
    return () => window.clearInterval(id);
  }, [live]);
  return (
    <button className="mini-map" onClick={onOpen} aria-label="Open the map" title="Open the map and choose a place (key M)">
      {out ? <CityMini plan={city} live={live} /> : <FloorMini plans={plans} live={live} floor={floor} onFloor={setFloor} />}
      <span className="mini-map-n" aria-hidden="true">N</span>
      <span className="mini-map-name">{out ? "City" : floor ? "First floor" : "Ground floor"}</span>
    </button>
  );
}
function FloorMini({ plans, live, floor, onFloor }: { plans: FloorPlan[]; live: () => MapLive | null; floor: 0 | 1; onFloor: (f: 0 | 1) => void }) {
  const svg = useRef<SVGSVGElement>(null);
  useLive(svg, live, null, { w: 25, h: 17 }, onFloor);
  return (
    <svg ref={svg} viewBox="0 0 25 17" aria-hidden="true">
      <Ground plan={plans[floor]} floor={floor} />
      {PLACES.filter((p) => p.floor === floor && !p.quiet).map((p) => <Mark key={p.id} p={p} size={1.9} />)}
      <Movers />
    </svg>
  );
}

function Mark({ p, size, on = false }: { p: Place; size: number; on?: boolean }) {
  return (
    <g transform={`translate(${p.at[0]} ${p.at[1]})`} className={`map-mark ${p.locked ? "is-locked" : ""} ${on ? "is-on" : ""}`}>
      <circle r={size / 2} />
      <path d={ICONS[p.icon]} transform={`translate(${-size * 0.33} ${-size * 0.33}) scale(${(size * 0.66) / 256})`} />
    </g>
  );
}

/** The whole plan. A tap on a place or on free floor makes the visitor walk there. */
export default function BranchMap({
  plans,
  city,
  onPin,
  onGo,
  live,
  going,
  driving,
  note,
  onPlace,
  onSpot,
  onStop,
  onClose,
}: {
  plans: FloorPlan[];
  city: CityPlan;
  onPin: (to: { x: number; z: number; label: string } | null) => void;
  onGo: () => void;
  live: () => MapLive | null;
  /** The place being walked to. */
  going: { id?: string; label: string } | null;
  /** At the wheel the city is what matters. */
  driving: boolean;
  note: { text: string; action?: { label: string; run: () => void } } | null;
  onPlace: (p: Place) => void;
  onSpot: (x: number, y: number, z: number) => void;
  onStop: () => void;
  onClose: () => void;
}) {
  const { t } = useLang();
  const svg = useRef<SVGSVGElement>(null);
  const [floor, setFloor] = useState<0 | 1>(() => floorAt(live()?.me.y ?? 0));
  const [away, setAway] = useState(() => {
    const me = live()?.me;
    return !!me && (driving || outside(me));
  });
  useLive(svg, live, floor, undefined, undefined, away);
  const here = PLACES.filter((p) => p.floor === floor);
  const tap = (e: MouseEvent<SVGSVGElement>) => {
    const m = svg.current?.getScreenCTM();
    if (!m) return;
    const at = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    // A mark is easier to hit than its size suggests.
    const near = here.filter((p) => !p.quiet).map((p) => ({ p, d: Math.hypot(p.at[0] - at.x, p.at[1] - at.y) })).sort((a, b) => a.d - b.d)[0];
    if (near && near.d < 1.35) onPlace(near.p);
    else onSpot(at.x, FLOOR_Y[floor], at.y);
  };
  return (
    <DeskSheet title={t("Map", "नक्शा", "नकाशा")} icon="map" onClose={onClose}>
      <div className="map-tabs" role="group" aria-label={t("Floor", "मंज़िल", "मजला")}>
        {([0, 1] as const).map((f) => (
          <button key={f} aria-pressed={!away && floor === f} onClick={() => { setFloor(f); setAway(false); }}>
            {f ? t("First floor", "पहली मंज़िल", "पहिला मजला") : t("Ground floor", "भूतल", "तळमजला")}
          </button>
        ))}
        <button aria-pressed={away} onClick={() => setAway(true)}>{t("City", "शहर", "शहर")}</button>
      </div>
      {away ? <CityMap plan={city} live={live} onPin={onPin} onGo={onGo} /> : <>
      <svg ref={svg} className="branch-map" viewBox={floor ? "-21 -15 42 28" : "-21 -15 42 36"} onClick={tap} role="img" aria-label={t("Plan of this floor. The list below has the same places.", "इस मंज़िल का नक्शा। नीचे की सूची में यही जगहें हैं।", "या मजल्याचा नकाशा. खालच्या यादीत हीच ठिकाणे आहेत.")}>
        <Ground plan={plans[floor]} floor={floor} />
        {here.filter((p) => !p.quiet).map((p) => (
          <Mark key={p.id} p={p} size={2.5} on={going?.id === p.id} />
        ))}
        <Movers />
      </svg>
      <div aria-live="polite">
        {going ? (
          <div className="mt-3 flex items-center gap-2 rounded-2xl bg-soft py-1.5 pl-4 pr-1.5 text-link">
            <Icon name="walk" solid className="h-5 w-5 shrink-0" />
            <span className="min-w-0 flex-1 text-[15px] font-medium">{t(`Walking to ${going.label}`, `${going.label} की ओर चल रहे हैं`, `${going.label} कडे चालत आहे`)}</span>
            <button className="btn btn-sm !bg-panel" onClick={onStop}>{t("Stop", "रुकें", "थांबा")}</button>
          </div>
        ) : note ? (
          <div className="map-go-bar mt-3 rounded-2xl bg-warn-soft px-4 py-3 text-[15px] leading-snug text-warn">
            {note.text}
            {note.action && <button className="btn btn-sm btn-go mt-2.5 flex" onClick={note.action.run}>{note.action.label}</button>}
          </div>
        ) : (
          <p className="mt-3 text-[15px] leading-snug text-ink-2">{t("Tap a place, or any free floor, and you walk there.", "किसी जगह या खाली फ़र्श पर दबाएँ, आप वहाँ चलकर जाएँगे।", "एखाद्या ठिकाणावर किंवा मोकळ्या जागेवर दाबा, तुम्ही तिथे चालत जाल.")}</p>
        )}
      </div>
      <ul className="-mx-2 mt-3 grid grid-cols-2 gap-x-1">
        {here.map((p) => (
          <li key={p.id}>
            <button data-place={p.id} className={`map-row ${going?.id === p.id ? "is-on" : ""}`} onClick={() => onPlace(p)}>
              <Icon name={p.icon} className="h-5 w-5 shrink-0" />
              <span>{t(...p.name)}</span>
            </button>
          </li>
        ))}
      </ul>
      </>}
    </DeskSheet>
  );
}
