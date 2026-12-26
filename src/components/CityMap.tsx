import { useEffect, useRef, useState, type PointerEvent, type RefObject } from "react";
import { useLang } from "../bank/lang";
import { SIGHTS, type CityPlan, type Sight } from "../sbi/cityplan";
import { ICONS } from "../sbi/icons";
import { LIMIT } from "../sbi/roads";
import type { MapLive } from "./BranchMap";
import Icon from "./Icon";

function City({ plan }: { plan: CityPlan }) {
  return (
    <>
      <rect className="city-land" x={-2600} y={-1700} width={5200} height={3400} />
      <path className="city-sea" d={plan.sea} />
      <path className="city-street" d={plan.streets} />
      <path className="city-road" d="M-4200 33H1700M64 -30H1700M-44 -30H64M-44 33V-30M44 33V-30" />
      <path className="city-blocks" d={plan.buildings} />
      <rect className="city-bank" x={-20.4} y={-14.4} width={40.8} height={26.5} />
    </>
  );
}

/** Keeps everything that moves in place. `size` is how much the marks must grow for the zoom. */
function useCityLive(svg: RefObject<SVGSVGElement | null>, live: () => MapLive | null, size: number, follow?: { w: number; h: number }) {
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const part = (n: string) => el.querySelector<SVGGraphicsElement>(`[data-city=${n}]`)!;
    const dots = (g: SVGGraphicsElement, list: { x: number; z: number }[], r: number) => {
      while (g.childElementCount < list.length) g.append(document.createElementNS("http://www.w3.org/2000/svg", "circle"));
      while (g.childElementCount > list.length) g.lastElementChild!.remove();
      list.forEach((p, i) => {
        const c = g.children[i];
        c.setAttribute("r", (r * size).toFixed(2));
        c.setAttribute("cx", p.x.toFixed(1));
        c.setAttribute("cy", p.z.toFixed(1));
      });
    };
    const step = () => {
      const l = live();
      if (!l) return;
      part("me").setAttribute("transform", `translate(${l.me.x.toFixed(1)} ${l.me.z.toFixed(1)}) rotate(${((-l.me.yaw * 180) / Math.PI).toFixed(0)}) scale(${size.toFixed(3)})`);
      dots(part("cars"), l.cars, 3.2);
      dots(part("parked"), l.parked, 3.2);
      dots(part("friends"), l.friends, 5);
      const pin = part("pin");
      pin.style.display = l.pin ? "" : "none";
      if (l.pin) pin.setAttribute("transform", `translate(${l.pin.x.toFixed(1)} ${l.pin.z.toFixed(1)}) scale(${size.toFixed(3)})`);
      if (follow) el.setAttribute("viewBox", `${(l.me.x - follow.w / 2).toFixed(1)} ${(l.me.z - follow.h / 2).toFixed(1)} ${follow.w} ${follow.h}`);
    };
    step();
    const id = window.setInterval(step, 90);
    return () => window.clearInterval(id);
  }, [live, size]);
}

const CityMovers = () => (
  <>
    <g data-city="parked" className="city-parked" />
    <g data-city="cars" className="city-cars" />
    <g data-city="friends" className="map-friend" />
    <g data-city="pin"><path className="city-pin" d="M0 0C-9 -12 -10 -15 -10 -19A10 10 0 0 1 10 -19C10 -15 9 -12 0 0z" /><circle className="city-pin-dot" cy={-19} r={3.6} /></g>
    <g data-city="me"><path className="map-cone" d="M0 0L-13 -25A28 28 0 0 1 13 -25z" /><circle r={7} className="map-me city-me" /></g>
  </>
);

/** The small map in the corner while the visitor is out in the city. */
export function CityMini({ plan, live }: { plan: CityPlan; live: () => MapLive | null }) {
  const svg = useRef<SVGSVGElement>(null);
  useCityLive(svg, live, 1.15, { w: 250, h: 170 });
  return (
    <svg ref={svg} viewBox="0 0 250 170" aria-hidden="true">
      <City plan={plan} />
      <CityMovers />
    </svg>
  );
}

const SIZES = [260, 520, 1000, 2000, 3200];

/** The world beyond the branch. A tap sets a destination. */
export default function CityMap({ plan, live, onPin, onGo }: { plan: CityPlan; live: () => MapLive | null; onPin: (to: { x: number; z: number; label: string } | null) => void; onGo: () => void }) {
  const { t } = useLang();
  const svg = useRef<SVGSVGElement>(null);
  const [zoom, setZoom] = useState(2);
  const [mid, setMid] = useState(() => {
    const me = live()?.me;
    return { x: Math.max(-700, me?.x ?? 0), z: me?.z ?? 0 };
  });
  const [picked, setPicked] = useState<string | null>(() => live()?.pin?.label ?? null);
  const drag = useRef<{ x: number; y: number; mid: { x: number; z: number }; far: boolean } | null>(null);
  const w = SIZES[zoom];
  const h = w * 0.86;
  const size = w / 420;
  useCityLive(svg, live, size);
  const choose = (x: number, z: number, label: string) => {
    onPin({ x, z, label });
    setPicked(label);
  };
  const down = (e: PointerEvent<SVGSVGElement>) => {
    drag.current = { x: e.clientX, y: e.clientY, mid, far: false };
    // Touch drags are not captured: with touch-action pan-y a vertical drag
    // then belongs to the sheet's scroll (pointercancel clears the drag),
    // instead of the map trapping the gesture and panning itself.
    if (e.pointerType !== "touch") e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (Math.hypot(dx, dy) > 8) d.far = true;
    const k = w / e.currentTarget.clientWidth;
    const hold = (v: number) => Math.max(-LIMIT, Math.min(LIMIT, v));
    if (d.far) setMid({ x: hold(d.mid.x - dx * k), z: hold(d.mid.z - dy * k) });
  };
  const up = (e: PointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    drag.current = null;
    const m = svg.current?.getScreenCTM();
    if (!d || d.far || !m) return;
    const at = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    const near = SIGHTS.map((s) => ({ s, d: Math.hypot(s.at[0] - at.x, s.at[1] - at.y) })).sort((a, b) => a.d - b.d)[0];
    if (near.d < 14 * size) choose(near.s.at[0], near.s.at[1], t(...near.s.name));
    else choose(at.x, at.y, t("The place you tapped", "आपकी चुनी जगह", "तुम्ही निवडलेली जागा"));
  };
  const visit = (s: Sight) => {
    choose(s.at[0], s.at[1], t(...s.name));
    setMid({ x: s.at[0], z: s.at[1] });
  };
  return (
    <>
      <div className="relative">
        <svg
          ref={svg}
          className="branch-map city-map"
          viewBox={`${mid.x - w / 2} ${mid.z - h / 2} ${w} ${h}`}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={() => (drag.current = null)}
          role="img"
          aria-label={t("Map of the city. The list below has the main places.", "शहर का नक्शा। नीचे की सूची में मुख्य जगहें हैं।", "शहराचा नकाशा. खालच्या यादीत मुख्य ठिकाणे आहेत.")}
        >
          <City plan={plan} />
          {SIGHTS.map((s) => (
            <g key={s.id} transform={`translate(${s.at[0]} ${s.at[1]}) scale(${size})`} className="map-mark">
              <circle r={9.5} />
              <path d={ICONS[s.icon]} transform="translate(-6 -6) scale(0.047)" />
            </g>
          ))}
          <CityMovers />
        </svg>
        <div className="city-zoom">
          <button className="icon-btn" disabled={zoom === 0} aria-label={t("Zoom in", "पास से देखें", "जवळून पाहा")} onClick={() => setZoom((z) => Math.max(0, z - 1))}><Icon name="plus" /></button>
          <button className="icon-btn" disabled={zoom === SIZES.length - 1} aria-label={t("Zoom out", "दूर से देखें", "दुरून पाहा")} onClick={() => setZoom((z) => Math.min(SIZES.length - 1, z + 1))}><Icon name="minus" /></button>
        </div>
      </div>
      <div aria-live="polite">
        {picked ? (
          <div className="map-go-bar mt-3 flex flex-wrap items-center gap-2 rounded-2xl bg-soft py-1.5 pl-4 pr-1.5 text-link">
            <span className="min-w-0 flex-1 text-[15px] font-medium">{picked}</span>
            <button className="btn btn-sm btn-go" onClick={onGo}>{t("Go there now", "अभी वहाँ जाएँ", "आत्ता तिथे जा")}</button>
            <button className="btn btn-sm !bg-panel" onClick={() => { onPin(null); setPicked(null); }}>{t("Clear", "हटाएँ", "काढा")}</button>
          </div>
        ) : (
          <p className="mt-3 text-[15px] leading-snug text-ink-2">
            {t("Tap a place to mark it. On foot you walk there yourself; in a car, Autopilot drives.", "किसी जगह पर दबाकर निशान लगाएँ। पैदल जाएँगे तो आप खुद पहुँचेंगे; गाड़ी में होंगे तो ऑटोपायलट चलाएगा।", "एखाद्या जागेवर दाबून खूण करा. पायी गेल्यास तुम्ही स्वतः पोहोचाल; गाडीत असल्यास ऑटोपायलट चालवेल.")}
          </p>
        )}
      </div>
      <p className="city-key" aria-hidden="true">
        <span><i className="k-parked" />{t("Cars you can drive", "जो कारें आप चला सकते हैं", "तुम्ही चालवू शकता अशा गाड्या")}</span>
        <span><i className="k-cars" />{t("Other traffic", "बाकी गाड़ियाँ", "इतर वाहने")}</span>
      </p>
      <ul className="-mx-2 mt-2 grid grid-cols-2 gap-x-1">
        {SIGHTS.map((s) => (
          <li key={s.id}>
            <button data-sight={s.id} className="map-row" onClick={() => visit(s)}>
              <Icon name={s.icon} className="h-5 w-5 shrink-0" />
              <span>{t(...s.name)}</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
