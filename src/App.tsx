import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { buildWorld, type Thing, type World } from "./sbi/world";
import { Player, type InputState } from "./sbi/player";
import { Guide } from "./sbi/guide";
import { NPCManager, rayPerson, type NPC } from "./sbi/npcs";
import { BranchAudio } from "./sbi/audio";
import { VOICE_OF } from "./sbi/voices";
import { settingsStore } from "./sbi/settings";
import { QualityManager, qualityStore, type QualityTier } from "./sbi/quality";
import { VRExperience, type VRAction } from "./sbi/xr";
import { AssetManager, ACCEPTED_EXTENSIONS, type AssetSummary } from "./sbi/assets";
import { freeSpot, overlapsAt, moveBody, resolveVertical, raycastColliders } from "./sbi/physics";
import { disposePropCaches } from "./sbi/props";
import AssetPanel from "./components/AssetPanel";
import { cityPlan, SIGHTS, type CityPlan } from "./sbi/cityplan";
import { Cockpit, Drive, type Vehicle } from "./sbi/drive";
import { Autopilot, GpsWalk } from "./sbi/autopilot";
import { Sail, type Boat } from "./sbi/boats";
import { groundAt, inTown, onRoad, stayOnLand } from "./sbi/roads";
import type { Obstacle } from "./sbi/traffic";
import InstallApp from "./components/InstallApp";
import Icon from "./components/Icon";
import { AskBar, CloseButton, COMPACT_QUERY, MobileMenu, panelRecentlyClosed, RoundButton, stampPanelClosed, TouchAction, useMedia, VIEWS } from "./components/MobileHud";
import BankDesk, { deskAt, DESKS } from "./bank";
import { accessStore, detectLang, langStore, say, speechTag, useLang, useSaved, type Access, type Line } from "./bank/lang";
import { deskFor, eva, type Desk } from "./bank/eva";
import { LangPicker, type Branch } from "./bank/ui";
import type { IconName } from "./sbi/icons";
import {
  addMessage,
  addThread,
  applyContext,
  applyTitle,
  contextOf,
  pickActive,
  removeThread,
  restoreChatState,
  saveChatState,
  setActiveThread,
  type ChatState,
} from "./sbi/chat";
import AvatarPanel, { Face } from "./components/AvatarPanel";
import BranchMap, { MiniMap, type MapLive } from "./components/BranchMap";
import { LeafletPanel, leafletCover, SlipPanel, slipPaper } from "./bank/objects";
import { LEAFLETS } from "./bank/leaflets";
import { slipStore } from "./bank/slip";
import { jobAt, STAFF, type Job } from "./bank/staff";
import TalkPanel from "./bank/talk";
import { AutoWalk } from "./sbi/autowalk";
import { Chairs } from "./sbi/chairs";
import { Held, SIPS, type HeldKind } from "./sbi/held";
import { CAST } from "./sbi/look";
import { meStore } from "./sbi/me";
import { floorPlans, PLACES, type FloorPlan, type Place } from "./sbi/places";
import AiPanel from "./ai/AiPanel";
import { aiReady, aiStore, AiError, askAi, device } from "./ai/brain";
import VisitPanel from "./together/VisitPanel";
import { readCode } from "./together/protocol";
import { SharedVisit } from "./together/visit";
import { Avatar, AvatarLibrary } from "./sbi/avatar";
import { GRIP_LEFT, GRIP_RIGHT, rimPoint } from "./sbi/steering";
import { Effects } from "./sbi/effects";
import { GY } from "./sbi/city";
import { shoreX, type SkyTime } from "./sbi/horizon";
import { HallReflection, shadeRooms } from "./sbi/rooms";
import type { BranchEvents, Door, Hotspot, Seat } from "./sbi/types";
import { companyWish, hello, LINES, waitLine } from "./sbi/greetings";
import { bootWentWell, forgetVisit, lastVisit, saveVisit, type Session } from "./sbi/session";
import { LEAN, releaseGpu } from "./sbi/lean";

/** Quick questions under the chat. */
const CHIPS: Line[] = [
  ["ATM", "ATM कहाँ है?", "ATM कुठे आहे?"],
  ["Account opening", "खाता कैसे खोलें?", "खाते कसे उघडायचे?"],
  ["EMI for 20 lakh for 15 years", "20 लाख के लोन की 15 साल की EMI?", "20 लाख कर्जाचा 15 वर्षांचा EMI?"],
  ["I lost my card", "मेरा कार्ड खो गया", "माझे कार्ड हरवले"],
  ["Lockers", "लॉकर", "लॉकर"],
  ["Washrooms", "शौचालय कहाँ है?", "स्वच्छतागृह कुठे आहे?"],
];

/** Marks a hint about a door the visitor may not open. */
const LOCKED = "locked:";

type Mode = "fp" | "tp" | "cinematic" | "orbit";
/** The side sheets that are not banking activities. */
type Extra = "visit" | "ai" | "me" | "map" | "talk" | "leaflets" | "slip";

/** What the hint says about things to take or use. */
const THINGS: Record<Thing, string> = { water: "Take a cup of water", coffee: "Take a cup of coffee", leaflets: "Take a leaflet", forms: "Fill in a slip" };

interface Msg {
  from: "you" | "guide";
  text: string;
  actionHotspot?: string;
  ai?: boolean;
}

interface SRInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
}
type SRConstructor = new () => SRInstance;
const SRClass: SRConstructor | undefined =
  typeof window !== "undefined"
    ? (window as unknown as { SpeechRecognition?: SRConstructor; webkitSpeechRecognition?: SRConstructor }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: SRConstructor }).webkitSpeechRecognition
    : undefined;
const SR_SUPPORTED = Boolean(SRClass);

/** The opening camera move: seconds, and the points it passes. */
// Shorter and lower than the old sweeping drop: a long fast descent reveals
// new geometry every frame, which is where the opening stutters lived.
const ARRIVAL = 3.4;
const FROM = new THREE.Vector3(17, 9.5, 41);
const OVER = new THREE.Vector3(9, 5.5, 39);
const DOWN = new THREE.Vector3(-5, 2.2, 31);
const FRONT = new THREE.Vector3(0, 4.6, 12);

/** What Sanjay says over each slide of the safe-banking class (the slides
 *  themselves are in upstairs.ts and turn every 14 seconds). */
const LECTURE: Line[] = [
  ["Keep these secret. OTP, PIN, CVV and password — the bank never asks for them, not on the phone, not in a message.",
   "इन्हें गुप्त रखें। OTP, PIN, CVV और पासवर्ड — बैंक इन्हें कभी नहीं माँगता, न फ़ोन पर, न मैसेज में।",
   "हे गुप्त ठेवा. OTP, PIN, CVV आणि पासवर्ड — बँक हे कधीच मागत नाही, ना फोनवर, ना संदेशात."],
  ["A PIN is only for paying. You never need your UPI PIN to receive money. If someone asks for it, stop.",
   "PIN सिर्फ़ भुगतान के लिए है। पैसे पाने के लिए UPI PIN कभी ज़रूरी नहीं। कोई माँगे तो रुक जाएँ।",
   "PIN फक्त पेमेंटसाठी आहे. पैसे मिळवण्यासाठी UPI PIN कधीच लागत नाही. कोणी मागितले तर थांबा."],
  ["If money is gone, call 1930 at once. Block the card or the account. Then report it at cybercrime.gov.in.",
   "पैसे चले गए हों तो तुरंत 1930 पर कॉल करें। कार्ड या खाता ब्लॉक करें। फिर cybercrime.gov.in पर रिपोर्ट करें।",
   "पैसे गेले असतील तर लगेच 1930 वर कॉल करा. कार्ड किंवा खाते ब्लॉक करा. मग cybercrime.gov.in वर तक्रार करा."],
];

interface GameRefs {
  drive: Drive;
  /** Gets into a model the visitor added. */
  driveModel: (id: string) => void;
  leaveCar: () => void;
  honk: () => void;
  city: CityPlan;
  /** Puts the visitor, and the car they drive, somewhere in the city. */
  goCity: (x: number, z: number, yaw?: number) => void;
  /** Tesla-style self-driving to a point, in the car being driven. */
  autopilotTo: (x: number, z: number, label: string) => void;
  /** Walk to a point on the city map without touching the controls. */
  walkGps: (x: number, z: number, label: string) => void;
  /** Take the wheel / stop the GPS walk. */
  cancelAuto: () => void;
  /** Next paint colour for a luxury car. */
  repaintLuxury: () => void;
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  world: World;
  player: Player;
  guide: Guide;
  npcs: NPCManager;
  people: AvatarLibrary;
  audio: BranchAudio;
  quality: QualityManager;
  controls: OrbitControls;
  keys: Set<string>;
  joy: { f: number; b: number; l: number; r: number; run: boolean };
  raycaster: THREE.Raycaster;
  camCurve: THREE.CatmullRomCurve3;
  mode: Mode;
  tpDist: number;
  labels: Map<string, HTMLDivElement>;
  bubbleEl: HTMLDivElement | null;
  interact: () => void;
  wave: () => void;
  walk: AutoWalk;
  held: Held;
  together: SharedVisit;
  plans: FloorPlan[];
  /** Takes or uses something in the branch. */
  use: (what: Thing) => void;
  /** Uses what is in the hand. */
  useHeld: () => void;
  /** Eva's prepared answer, outside her own conversations. */
  ask: (question: string) => { text: string; hotspotId?: string; desk?: Desk };
  /** Puts the visitor back where they were. */
  resume: (s: Session) => void;
  /** Forgets the visit and goes back to the front of the branch. */
  startOver: () => void;
  sitAsked: () => void;
  dropSeat: () => void;
  dockScreen: () => void;
  applySky: (time: SkyTime, rain: boolean) => void;
  visit: (hotspotId: string) => void;
  vr: VRExperience;
  assets: AssetManager;
}

/** Opening-screen avatar picker labels, in CAST order. */
const CAST_LABELS = (() => {
  let women = 0;
  let men = 0;
  return CAST.map((c) => (c.female ? `Woman ${++women}` : `Man ${++men}`));
})();

/** Opening-screen boot narration pool: middles are shuffled on every visit
    so the sequence stays fresh; it always ends on "Preparing the branch…". */
const BOOT_POOL = [
  "Building the branch…",
  "Loading people…",
  "Parking the cars…",
  "Launching the boats…",
  "Painting the sky…",
  "Waking the city…",
  "Polishing the glass…",
  "Counting the cash…",
  "Lighting the lamps…",
  "Warming up the engines…",
  "Rolling out the red carpet…",
  "Dusting the desks…",
];
const BOOT_FINAL = "Preparing the branch…";

/** Brace-screen branch features: one tip on the first go, then two at a
    time (previous tips removed), on 2s/4s timings. */
const BRACE_FEATURES: [string, string, string][] = [
  ["Luxury cars are waiting in Parking — take one for a spin.", "पार्किंग में लग्ज़री कारें तैयार हैं — एक की सैर कर लीजिए।", "पार्किंगमध्ये लक्झरी कारा तयार आहेत — एकाची सैर करून पहा."],
  ["Sail away — a boat ride near the bridge is calling.", "नाव खोलें — पुल के पास बोट राइड आपका इंतज़ार कर रही है।", "नौका विहारासाठी निघा — पुलाजवळ बोट राइड तुम्हाला बोलावत आहे."],
  ["Turn on Rain mode — let the monsoon mood wash over the branch.", "Rain मोड चालू करें — मानसून का मूड ब्रांच पर छा जाने दें।", "Rain मोड चालू करा — मान्सूनचा मूड ब्रँचवर पसरू द्या."],
  ["Switch to Night mode — watch the branch glow beneath the stars.", "Night मोड पर जाएँ — तारों के नीचे ब्रांच को चमकते देखें।", "Night मोडवर जा — ताऱ्यांखाली ब्रँच चमकताना पहा."],
  ["Evening mode paints the sky gold — pure cinema in every view.", "Evening मोड आसमान को सुनहरा रंग देता है — हर दृश्य में सिनेमा।", "Evening मोड आकाशाला सोनेरी रंग देतो — प्रत्येक दृश्यात सिनेमा."],
  ["See the world your way — POV, Avatar, Cinema or Orbit.", "दुनिया को अपने अंदाज़ में देखें — POV, Avatar, Cinema या Orbit।", "जग तुमच्या पद्धतीने पहा — POV, Avatar, Cinema किंवा Orbit."],
  ["Open the map and tap anywhere — the whole city is yours to reach.", "नक्शा खोलें और कहीं भी टैप करें — पूरा शहर आपकी पहुँच में है।", "नकाशा उघडा आणि कुठेही टॅप करा — संपूर्ण शहर तुमच्या आवाक्यात आहे."],
  ["Sit back in any car — Autopilot will chauffeur you there.", "किसी भी कार में आराम से बैठिए — Autopilot आपको वहाँ पहुँचा देगा।", "कोणत्याही कारमध्ये निवांत बसा — Autopilot तुम्हाला तिथे पोहोचवेल."],
  ["Practise banking tasks at the desks inside.", "अंदर डेस्क पर बैंकिंग कामों की प्रैक्टिस करें।", "आतल्या डेस्कवर बँकिंग कामांचा सराव करा."],
  ["Call Eva, your guide, from the chat button.", "चैट बटन से अपनी गाइड ईवा को बुलाएँ।", "चॅट बटणावरून तुमची गाइड ईव्हाला बोलवा."],
  ["Walk up the accessible ramp to the entrance.", "प्रवेश द्वार तक सुलभ रैंप पर चलें।", "प्रवेशद्वारापर्यंत सुलभ रॅम्पवरून चढा."],
  ["Tap glowing things to interact with them.", "चीज़ों से जुड़ने के लिए चमकती चीज़ें टैप करें।", "संवाद साधण्यासाठी चमकणाऱ्या गोष्टी टॅप करा."],
  ["Drive trips and earn ₹.", "ट्रिप चलाकर ₹ कमाएँ।", "फेऱ्या चालवून ₹ कमवा."],
  ["Repaint your luxury car any colour.", "अपनी लग्ज़री कार को कोई भी रंग दें।", "तुमच्या लक्झरी कारला कोणताही रंग द्या."],
  ["Wave to people with the wave button.", "वेव बटन से लोगों को हाथ हिलाएँ।", "वेव्ह बटणाने लोकांना हात हलवा."],
  ["Run faster with the run button.", "रन बटन से तेज़ दौड़ें।", "रन बटणाने वेगाने पळा."],
  ["Take the lift to the first floor.", "पहली मंज़िल के लिए लिफ्ट लें।", "पहिल्या मजल्यासाठी लिफ्ट घ्या."],
  ["Turn on captions to see every sound.", "हर आवाज़ देखने के लिए कैप्शन चालू करें।", "प्रत्येक आवाज पाहण्यासाठी कॅप्शन चालू करा."],
];

/** Warms the visitor's own tier + the drop's viewpoints behind the brace. */
let warmEntryShared: ((deadline?: number) => Promise<void>) | null = null;
/** Applies a graphics choice without blocking the tap (assigned during boot). */
let chooseTierShared: ((v: QualityTier) => void) | null = null;
/** Holds the render loop still while the High pipeline rehearses. */
let holdLoopShared = false;

/** Freeze watchdog log: every >1.5s stall during play, kept on the device. */
interface FreezeLog { at: string; after: string; gap: string; act: string }
let freezeLogs: FreezeLog[] = [];
try {
  const raw = localStorage.getItem("sbi-freezes");
  if (raw) freezeLogs = JSON.parse(raw) as FreezeLog[];
} catch { /* first run */ }
const saveFreezeLogs = () => {
  try { localStorage.setItem("sbi-freezes", JSON.stringify(freezeLogs.slice(-15))); } catch { /* full/blocked */ }
};
const fmtDur = (s: number) => {
  const t = Math.round(s);
  return t >= 60 ? `${Math.floor(t / 60)}m${t % 60}s` : `${t}s`;
};

export default function App() {
  const mountRef = useRef<HTMLDivElement>(null);
  const labelsRef = useRef<HTMLDivElement>(null);
  const joyRef = useRef<HTMLDivElement>(null);
  const knobRef = useRef<HTMLDivElement>(null);
  const G = useRef<GameRefs | null>(null);
  const modeRef = useRef<Mode>("tp");
  const tpDistRef = useRef(4.2);

  // A visit that was cut short, for example because the phone closed the page in the background
  const [last, setLast] = useState(() => lastVisit());
  const [started, setStarted] = useState(!!last?.now);
  const startedRef = useRef(started);
  startedRef.current = started;
  const [company, setCompanyState] = useState(false);
  const [mode, setModeState] = useState<Mode>("tp");
  const [sky, setSky] = useState<SkyTime>(last?.now ? last.session.sky : "day");
  const [rain, setRain] = useState(!!last?.now && last.session.rain);
  const [sound, setSound] = useState(false);
  const [chatOpen, setChatOpen] = useState(!!last?.now && last.session.chat);
  const [helpOpen, setHelpOpen] = useState(false);
  const [liftOpen, setLiftOpen] = useState(false);
  const [liftTick, setLiftTick] = useState(0);
  // Conversations are threads: each keeps its own transcript and the guide
  // topic it was discussing. Restored from the previous visit when present.
  const [chat, setChat] = useState<ChatState>(() => restoreChatState());
  const chatRef = useRef(chat);
  chatRef.current = chat;
  const chatThread = pickActive(chat);
  const messages = chatThread.messages;
  const [panel, setPanel] = useState<Hotspot | null>(null);
  const [myToken, setMyToken] = useState<number | null>(null);
  const [serving, setServing] = useState(11);
  /** The notice about the token: once for each token, and gone for good once it is closed. */
  const [tokenNote, setTokenNote] = useState(false);
  const [desk, setDesk] = useState<Desk | null>(last?.now ? last.session.desk : null);
  const deskRef = useRef(desk);
  deskRef.current = desk;
  // The browser's own bars match the panels.
  useEffect(() => {
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", sky === "night" && started ? "#17191e" : "#ffffff");
  }, [sky, started]);
  const { t: tr } = useLang();
  const access = useSaved(accessStore);
  const setAccess = (k: keyof Access) => accessStore.set((a) => ({ ...a, [k]: !a[k] }));
  const [caption, setCaption] = useState("");
  const [hint, setHint] = useState("");
  /** The name of the car the visitor drives. */
  const [driving, setDriving] = useState<string | null>(null);
  /** True while sailing; the harbour purse earned on the water. */
  const [aboard, setAboard] = useState(false);
  const [seaEarned, setSeaEarned] = useState<number>(() => {
    try {
      return Number(localStorage.getItem("sbi-sea-earned") ?? 0) || 0;
    } catch {
      return 0;
    }
  });
  const autoSpeedRef = useRef<HTMLSpanElement>(null);
  const driveSpeedRef = useRef<HTMLSpanElement>(null);
  const [autoUi, setAutoUi] = useState<{ label: string; active: boolean; arrived?: boolean } | null>(null);
  const autoUiRef = useRef<(v: { label: string; active: boolean; arrived?: boolean } | null) => void>(() => undefined);
  autoUiRef.current = (v) => setAutoUi(v);
  const [freezeNote, setFreezeNote] = useState(() =>
    freezeLogs.length
      ? `${freezeLogs.length} freeze${freezeLogs.length === 1 ? "" : "s"} logged · last ${freezeLogs[freezeLogs.length - 1].gap} (${freezeLogs[freezeLogs.length - 1].act.split(" ")[0]})`
      : ""
  );
  const freezeUiRef = useRef<(v: string) => void>(() => undefined);
  freezeUiRef.current = (v) => setFreezeNote(v);
  const [gpsUi, setGpsUi] = useState<{ label: string } | null>(null);
  const gpsUiRef = useRef<(v: { label: string } | null) => void>(() => undefined);
  gpsUiRef.current = (v) => setGpsUi(v);
  const pinRef = useRef<{ x: number; z: number; label: string } | null>(null);
  const [pin, setPinState] = useState<string | null>(null);
  const wayRef = useRef<HTMLSpanElement>(null);
  const [statusNode, setStatusNode] = useState<HTMLDivElement | null>(null);
  const setPin = (to: { x: number; z: number; label: string } | null) => {
    pinRef.current = to;
    setPinState(to?.label ?? null);
  };
  /** Seconds since the opening camera move began, or -1. */
  const arriveRef = useRef(-1);
  const arrivedRef = useRef<() => void>(() => {});
  const [toast, setToast] = useState<string | null>(null);
  const [tourUi, setTourUi] = useState<{ running: boolean; title: string }>({ running: false, title: "" });
  const [fpsInfo, setFpsInfo] = useState({ fps: 60 });
  const quality = useSaved(qualityStore);
  const settings = useSaved(settingsStore);
  const [listening, setListening] = useState(false);
  const [booting, setBooting] = useState(true);
  const [bootSeq] = useState<string[]>(() => [...BOOT_POOL].sort(() => Math.random() - 0.5).concat(BOOT_FINAL));
  const [bootLine, setBootLine] = useState(0);
  useEffect(() => {
    if (!booting) return;
    setBootLine(0);
    const id = window.setInterval(() => {
      setBootLine((i) => Math.min(i + 1, BOOT_POOL.length));
    }, 1200);
    return () => window.clearInterval(id);
  }, [booting]);
  const bootPct = Math.round(12 + (bootLine / BOOT_POOL.length) * 84);
  const [bracing, setBracing] = useState(false);
  const [braceStart, setBraceStart] = useState(0);
  const [braceGo, setBraceGo] = useState(0);
  const [braceMs, setBraceMs] = useState(980);
  // Branch features on the brace screen: the first go shows one tip for
  // 2 seconds; the second go shows two tips for 4 seconds — the previous
  // tip is removed, never carried over — then the drop takes over. Fresh
  // starting point per entry, tips in sequence.
  useEffect(() => {
    if (!bracing) return;
    setBraceStart(Math.floor(Math.random() * BRACE_FEATURES.length));
    setBraceGo(0);
    let alive = true;
    let id = 0;
    const step = () => {
      if (!alive) return;
      setBraceGo((g) => g + 1);
      id = window.setTimeout(step, 4000);
    };
    id = window.setTimeout(step, 2000);
    return () => {
      alive = false;
      window.clearTimeout(id);
    };
  }, [bracing]);
  const [bootError, setBootError] = useState<string | null>(null);
  const [peopleStatus, setPeopleStatus] = useState<"loading" | "ready" | "partial">("loading");
  const [vrAvail, setVrAvail] = useState<boolean | null>(null);
  const [immersive, setImmersive] = useState(false);
  const [assetsOpen, setAssetsOpen] = useState(false);
  const [placed, setPlaced] = useState<AssetSummary[]>([]);
  const [selectedAsset, setSelectedAsset] = useState<string | null>(null);
  const [gizmoMode, setGizmoMode] = useState<"translate" | "rotate" | "scale">("translate");
  const [assetScale, setAssetScale] = useState(1);
  const [assetBusy, setAssetBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const compact = useMedia(COMPACT_QUERY);
  const landscape = useMedia("(orientation: landscape)");
  const compactRef = useRef(compact);
  compactRef.current = compact;
  const [menuOpen, setMenuOpen] = useState(false);
  const [inBranch, setInBranch] = useState(false);
  const inBranchRef = useRef(false);
  const [carDetailOpen, setCarDetailOpen] = useState(false);
  // The movement keys are a reminder for the first half minute; Help lists them all.
  const [showKeys, setShowKeys] = useState(true);
  useEffect(() => {
    if (!started) return;
    const id = window.setTimeout(() => setShowKeys(false), 30000);
    return () => window.clearTimeout(id);
  }, [started]);
  // Keep the portrait map dial (and the notices under it) clear of the
  // status stack: publish its live height as --status-h whenever the
  // opening toast, a waypoint pill or a people notice changes it.
  // The status stack only mounts once the visitor has entered (started),
  // so observe it via the callback-ref node, not a mount-time ref — the
  // old version looked before the HUD existed and never measured anything.
  useEffect(() => {
    if (!statusNode || typeof ResizeObserver === "undefined") return;
    const root = document.documentElement.style;
    const ro = new ResizeObserver(() => {
      root.setProperty("--status-h", `${statusNode.offsetHeight}px`);
    });
    ro.observe(statusNode);
    return () => {
      ro.disconnect();
      root.removeProperty("--status-h");
    };
  }, [statusNode]);
  const [running, setRunning] = useState(false);
  // Standing at the digital help screen: the camera faces the glass and taps go to its buttons.
  const [docked, setDockedState] = useState(false);
  const dockedRef = useRef(false);
  const undockTo = useRef<Mode | null>(null);
  const [screenAnswer, setScreenAnswer] = useState<{ question: string; text: string } | null>(null);
  const chatLogRef = useRef<HTMLDivElement>(null);
  const askInputRef = useRef<HTMLInputElement>(null);
  const [extra, setExtra] = useState<Extra | null>(null);
  const me = useSaved(meStore);
  const startFacesRef = useRef<HTMLDivElement>(null);
  const pickFace = (who: number) => {
    const next = ((who % CAST.length) + CAST.length) % CAST.length;
    meStore.set((m) => ({ ...m, look: { ...m.look, who: next } }));
  };
  // Keep the chosen face centred in the opening-screen picker row.
  useEffect(() => {
    const box = startFacesRef.current;
    const tile = box?.querySelector<HTMLElement>("[data-on='true']");
    if (box && tile) {
      box.scrollTo({ left: tile.offsetLeft - (box.clientWidth - tile.clientWidth) / 2, behavior: "smooth" });
    }
  }, [me.look.who]);
  const slip = useSaved(slipStore);
  /** The member of staff the visitor talks to. */
  const [talkTo, setTalkTo] = useState<Job | null>(null);
  const talkRef = useRef<Job | null>(null);
  talkRef.current = extra === "talk" ? talkTo : null;
  /** The staff member currently answering, even after their panel is closed. */
  const speechJobRef = useRef<Job | null>(null);
  const speechUntilRef = useRef(0);
  const [leaflet, setLeaflet] = useState<string | null>(null);
  const [held, setHeld] = useState<{ kind: HeldKind; sips: number; coffee: boolean } | null>(null);
  /** Where the visitor is walking to on their own. */
  /** The chair the visitor chose: to sit down on, or to move to from another one. */
  const [seatAsk, setSeatAsk] = useState<"sit" | "move" | null>(null);
  const [trip, setTrip] = useState<{ id?: string; label: string } | null>(null);
  const [mapNote, setMapNote] = useState<{ text: string; action?: { label: string; run: () => void } } | null>(null);
  /** Which way the camera looks at the avatar while the visitor dresses it. */
  const mirrorRef = useRef<number | null>(null);
  const [invited, setInvited] = useState<string | null>(() => (/visit=/i.test(location.hash) ? readCode(location.hash) : null));
  const [visit, setVisit] = useState<SharedVisit | null>(null);
  /** An AI answer being written, and the conversation it belongs to. */
  const [draft, setDraft] = useState<{ thread: string; text: string } | null>(null);
  const extraRef = useRef(extra);
  extraRef.current = extra;
  const setDocked = (on: boolean) => {
    if (dockedRef.current === on) return;
    dockedRef.current = on;
    setDockedState(on);
    // The help screen is read through the visitor's own eyes; afterwards the avatar is back.
    if (!on && undockTo.current) {
      const back = undockTo.current;
      undockTo.current = null;
      if (modeRef.current === "fp") switchMode(back);
    }
  };
  const chatOpenRef = useRef(chatOpen);
  chatOpenRef.current = chatOpen;
  const skyRef = useRef({ sky, rain });
  skyRef.current = { sky, rain };
  const actionsRef = useRef<Record<string, () => void>>({
    day: () => {},
    sound: () => {},
    lobby: () => {},
    tour: () => {},
    exit: () => {},
  });

  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hintRef = useRef("");
  const showToast = (t: string) => {
    setToast(t);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 4200);
  };
  /** Adds a message to the active conversation (or to a named thread, for replies). */
  const pushMsg = (m: Msg, threadId?: string) => {
    setChat((prev) => addMessage(prev, m, threadId ?? prev.active));
  };

  /** Switching conversations also swaps the guide's context, both ways. */
  const switchThread = (id: string) => {
    const th = chatRef.current.threads.find((t) => t.id === id);
    if (!th) return;
    setChat((prev) => setActiveThread(prev, id));
    G.current?.guide.setContextTopic(th.context);
    setChatOpen(true);
  };

  const startNewThread = () => {
    setChat((prev) => addThread(prev));
    G.current?.guide.setContextTopic("");
    setChatOpen(true);
  };

  const deleteThread = (id: string) => {
    const cur = chatRef.current;
    const next = removeThread(cur, id);
    setChat(next);
    if (cur.active === id) G.current?.guide.setContextTopic(contextOf(next, next.active));
  };

  const switchMode = (m: Mode) => {
    modeRef.current = m;
    setModeState(m);
    const g = G.current;
    if (!g) return;
    g.mode = m;
    if (m === "orbit") {
      g.controls.enabled = true;
      g.player.setAvatarVisible(false);
      const at = g.player.pos;
      const far = Math.abs(at.x) > 40 || Math.abs(at.z) > 45;
      if (g.drive.car || far) {
        g.camera.position.set(at.x + Math.sin(g.player.yaw) * 11, at.y + 7, at.z + Math.cos(g.player.yaw) * 11);
        g.controls.target.set(at.x, at.y + 1, at.z);
      } else {
        g.camera.position.set(36, 30, 44);
        g.controls.target.set(0, 3.5, 0);
      }
      g.controls.update();
      if (document.pointerLockElement) document.exitPointerLock();
    } else {
      g.controls.enabled = false;
      if (m !== "tp") g.player.setAvatarVisible(false);
      if (m !== "fp" && document.pointerLockElement) document.exitPointerLock();
    }
  };

  const sendChat = (text: string) => {
    const g = G.current;
    if (!g) return;
    // Pin the question to the conversation that was active when it was asked, so
    // a reply that arrives after you switch chats still lands in its own thread.
    const threadId = chatRef.current.active;
    setChat((prev) => applyTitle(addMessage(prev, { from: "you", text }, threadId), threadId, text));
    const history = chatRef.current.threads.find((t) => t.id === threadId)?.messages.slice(1) ?? [];
    setTimeout(async () => {
      if (G.current !== g) return;
      const topic = contextOf(chatRef.current, threadId);
      g.guide.setContextTopic(topic);
      const wish = companyWish(text, detectLang(text, langStore.get()));
      if (wish) {
        setCompany(wish.company);
        setChat((prev) => addMessage(prev, { from: "guide", text: wish.reply }, threadId));
        g.guide.speakLine(wish.reply, speechTag(detectLang(text, langStore.get())));
        return;
      }
      // Asking a question calls her: from her desk she walks to you as she answers.
      g.guide.summon();
      const own = eva(text, langStore.get());
      const res = own ?? { ...g.guide.answer(text, g.player.pos), desk: deskFor(text), lang: "en" as const, fixed: false };
      const nextContext = g.guide.getContextTopic();
      // Restore the guide to the conversation actually on screen.
      const restore = () => {
        const activeNow = chatRef.current.active;
        g.guide.setContextTopic(activeNow === threadId ? nextContext : contextOf(chatRef.current, activeNow));
      };
      restore();
      let answer = res.text;
      let ai = false;
      if (!res.fixed && aiReady(res.lang)) {
        setDraft({ thread: threadId, text: "" });
        try {
          answer = await askAi(text, history, res.lang, g.world.serving, (part) => setDraft({ thread: threadId, text: part }));
          ai = true;
        } catch (e) {
          const why = e instanceof AiError ? e.trouble : "failed";
          if (why === "key") showToast("Google no longer accepts your key. Eva is using her prepared answers.");
          else if (why === "busy") showToast("The free AI limit is used up for now. Eva is using her prepared answers.");
        }
        setDraft(null);
        if (G.current !== g) return;
      }
      setChat((prev) =>
        applyContext(addMessage(prev, { from: "guide", text: answer, actionHotspot: res.hotspotId, desk: res.desk, ...(ai ? { ai } : {}) }, threadId), threadId, nextContext)
      );
      restore();
      g.guide.speakLine(answer, speechTag(res.lang));
    }, 350);
  };

  const loadPeople = () => {
    const library = G.current?.people;
    if (!library) return;
    setPeopleStatus("loading");
    void library.load().then((missing) => {
      if (G.current?.people === library) setPeopleStatus(missing ? "partial" : "ready");
    });
  };

  /**
   * Everyone loads at boot, before Enter: Eva and the visitor first, then the
   * rest of the crowd straight after — no idle waits, no timers. The render
   * loop does not draw behind the opening card, so the decoding cost lands
   * there instead of hitching the first minutes inside.
   */
  const loadLeadPeople = (): Promise<number> => {
    const library = G.current?.people;
    if (!library) return Promise.resolve(0);
    setPeopleStatus("loading");
    return library.loadLead().then(async (leadMissing) => {
      if (G.current?.people !== library) return leadMissing;
      const rest = await library.load();
      if (G.current?.people === library) setPeopleStatus(leadMissing || rest ? "partial" : "ready");
      return leadMissing + rest;
    });
  };

  useEffect(() => {
    const mount = mountRef.current;
    const labelsEl = labelsRef.current;
    if (!mount || !labelsEl) return;

    let disposed = false;
    const timers: number[] = [];

    try {
      // Anti-aliasing everywhere: without it, phone edges shimmer and High
      // looks worse than it is. (At High the effects chain renders into its
      // own MSAA target, so this mainly sharpens the plain path below High.)
      const renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: LEAN ? "low-power" : "high-performance",
      });
      renderer.setSize(mount.clientWidth, mount.clientHeight);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.shadowMap.enabled = true;
      // The shadow map is refreshed every presented frame (see the loop):
      // refreshing it only every few frames made every moving shadow step.
      // Its cost is bounded instead by the fixed per-tier map size.
      renderer.shadowMap.autoUpdate = false;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.12;
      // Shader-error readbacks stall compiles on some mobile drivers; the
      // built app doesn't need them (dev builds keep the checks).
      renderer.debug.checkShaderErrors = !import.meta.env.PROD;
      mount.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      const haze = new THREE.FogExp2(0xcfe0ec, 0.0004);
      scene.fog = haze;
      const camera = new THREE.PerspectiveCamera(68, mount.clientWidth / mount.clientHeight, 0.1, 14000);
      camera.rotation.order = "YXZ";

      const pmrem = new THREE.PMREMGenerator(renderer);
      let envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);

      const audio = new BranchAudio();
      let world: World;
      const events: BranchEvents = {
        onHotspot: (h) => setPanel(h),
        onDoor: (d: Door) => {
          const g = G.current;
          if (!g) return;
          if (!g.world.canOpen(d)) {
            showToast(`${d.label} is a restricted area. Join the guided tour or ask Eva for access.`);
            g.audio.beep(210, 0.22, 0.12);
          } else {
            showToast(`${d.open > 0.5 ? "Closing" : "Opening"} — ${d.label}`);
            g.audio.doorChime();
          }
        },
        onToken: (t, s) => {
          setMyToken(t);
          setServing(s);
          setTokenNote(true);
          audio.tokenBeep();
          showToast(`Your token is T-${String(t).padStart(3, "0")}. Please wait in the lounge.`);
          pushMsg({
            from: "guide",
            text: `You received token T-${String(t).padStart(3, "0")}. Now serving is T-${String(s).padStart(3, "0")} — I'll announce when it's your turn!`,
          });
        },
        onServing: (s) => {
          setServing(s);
          const g = G.current;
          if (g && g.world.myToken != null) {
            if (s >= g.world.myToken) setTokenNote(false);
            if (s === g.world.myToken) {
              audio.announce(`Token number ${s}, please proceed to the counter.`);
              showToast(`Token T-${String(s).padStart(3, "0")} is being served. Please go to a counter.`);
            }
          }
        },
        onSay: (text) => pushMsg({ from: "guide", text }),
        onAccess: (area) => {
          showToast(`You now have permission to enter: ${area}`);
          pushMsg({ from: "guide", text: `Access granted — doors to the ${area} area are now unlocked for your guided visit.` });
        },
        onNotice: (t) => showToast(t),
      };
      shadeRooms();
      world = buildWorld(events);

      world.root.traverse((o) => {
        if (o instanceof THREE.Mesh && o.material && !Array.isArray(o.material) && o.material.transparent) o.castShadow = false;
      });
      scene.add(world.root);
      const reflection = new HallReflection(world.mats.mats.floorTile as THREE.MeshStandardMaterial, pmrem);
      let effectsRef: Effects | null = null;
      const applySky = (time: SkyTime, rain: boolean) => {
        const look = world.setSky(time, rain);
        haze.color.copy(look.haze);
        haze.density = look.fogDensity;
        renderer.setClearColor(look.haze);
        renderer.shadowMap.needsUpdate = true;
        void reflection.show(time);
        if (effectsRef) effectsRef.glow = time === "night" ? 0.62 : time === "sunset" ? 0.4 : rain ? 0.3 : 0.1;
      };
      scene.environment = envRT.texture;
      applySky("day", false);
      world.root.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial;
          if (m && m.isMeshStandardMaterial && m.envMapIntensity === 1) m.envMapIntensity = 0.7;
        }
      });

      const people = new AvatarLibrary();
      const guide = new Guide(world.root, people);
      guide.attach(world, audio, (text) => pushMsg({ from: "guide", text }));
      guide.setContextTopic(contextOf(chatRef.current, chatRef.current.active));
      // She starts seated at her desk (the Guide constructor places her there).
      const player = new Player(world.root, people, meStore.get().look);
      player.teleport(0, GY, 20.8, 0);

      const npcs = new NPCManager(world, people);
      world.root.add(npcs.group);
      // A driver at every traffic car's steering wheel, hands posed on the
      // rim and then frozen — the car group carries them, so they cost
      // little more than their own draw calls.
      const trafficDrivers: { avatar: Avatar; car: THREE.Group; posed: boolean }[] = [];
      const drvTmpR = new THREE.Vector3();
      const drvTmpL = new THREE.Vector3();
      const poseTrafficDriver = (d: (typeof trafficDrivers)[number]): void => {
        const spin = d.car.userData.steerWheel as THREE.Object3D | undefined;
        if (!spin || !d.avatar.ready) return;
        d.car.updateMatrixWorld(true);
        d.avatar.driveR.copy(rimPoint(spin, 0.19, GRIP_RIGHT, drvTmpR));
        d.avatar.driveL.copy(rimPoint(spin, 0.19, GRIP_LEFT, drvTmpL));
        d.avatar.arms = "drive";
        d.avatar.update("sit", performance.now() / 1000, 0.4, 0, 0);
        d.posed = true;
      };
      world.city.trafficGroups.forEach((car, i) => {
        const avatar = people.create({ role: "customer", female: i % 2 === 0 }, 40 + i * 7);
        avatar.group.position.set(-0.37, -0.2, -0.12);
        car.add(avatar.group);
        trafficDrivers.push({ avatar, car, posed: false });
      });
      npcs.onWelcome = () => {
        if (guide.speakingUntil > performance.now() / 1000 || talkRef.current || deskRef.current) return;
        const lang = langStore.get();
        const text = say(lang, LINES.guard[0]);
        const seconds = audio.speak(text, speechTag(lang), "guard");
        const guard = npcs.npcs.find((n) => n.role === "guard");
        if (guard) npcs.talk(guard, seconds, text);
        showToast(text);
      };

      // Elevator riders: player feet & guide feet positions (live references)
      world.elevators.riders.length = 0;
      world.elevators.riders.push(player.pos, guide.pos);
      world.elevators.onDing = () => {
        audio.liftDing();
      };
      player.onStep = (run) => audio.footstep(run);
      world.city.hooks.horn = () => audio.horn();

      const controls = new OrbitControls(camera, renderer.domElement);
      controls.target.set(0, 4, 2);
      controls.enableDamping = true;
      controls.dampingFactor = 0.08;
      controls.maxPolarAngle = Math.PI * 0.495;
      controls.minDistance = 5;
      controls.maxDistance = 115;
      controls.enabled = false;

      // Camera spline for cinematic mode from A*-verified public floor paths
      const anchors: [number, number][] = [
        [0, 9.8],
        [-4.5, 3.5],
        [2.5, -0.4],
        [14.5, -4.5],
        [16.8, 4.8],
        [15.4, 10.2],
        [1.5, 10.2],
        [0, 9.8],
      ];
      const crowdObstacles = [new THREE.Vector3(), new THREE.Vector3()];
      const pts3: THREE.Vector3[] = [new THREE.Vector3(0, 1.2, 25), new THREE.Vector3(0, 1.4, 18.5), new THREE.Vector3(0, 1.7, 14.0)];
      for (let i = 0; i < anchors.length - 1; i++) {
        const a = new THREE.Vector3(anchors[i][0], 0, anchors[i][1]);
        const b = new THREE.Vector3(anchors[i + 1][0], 0, anchors[i + 1][1]);
        const seg = world.nav.pathOn(0, a, b);
        for (const p of seg) pts3.push(new THREE.Vector3(p.x, 1.65, p.z));
      }
      const camCurve = new THREE.CatmullRomCurve3(pts3, true, "centripetal", 0.35);

      // Labels (projected at 15Hz)
      const labels = new Map<string, HTMLDivElement>();
      for (const h of world.hotspots) {
        const el = document.createElement("div");
        el.className = "place-label";
        el.textContent = h.name;
        el.style.display = "none";
        labelsEl.appendChild(el);
        labels.set(h.id, el);
      }
      const bubbleEl = document.createElement("div");
      bubbleEl.className = "guide-bubble";
      bubbleEl.style.display = "none";
      labelsEl.appendChild(bubbleEl);

      const keys = new Set<string>();
      let frames = 0;
      const loopErrors: string[] = [];
      const joy = { f: 0, b: 0, l: 0, r: 0, run: false };
      const walk = new AutoWalk(world);
      const held = new Held(scene);
      /** A filled-in slip stays in the hand, or in the pocket while the hand holds something else. */
      const pocket = () => {
        const s = slipStore.get();
        if (s && !held.kind) held.take("slip", slipPaper(s));
      };
      held.onChange = () => {
        setHeld(held.kind ? { kind: held.kind, sips: held.sips, coffee: held.coffee } : null);
        if (held.kind !== "leaflet") setLeaflet(null);
        if (!held.kind) pocket();
      };
      pocket();
      walk.onStop = () => setTrip(null);
      player.onJump = () => walk.stop();
      walk.onEnd = (to, arrived) => {
        if (to.seat) return chairs.ended(to.seat);
        showToast(arrived ? `You are at ${to.label}` : "Someone is in the way. Choose the place again to go on.");
      };
      const raycaster = new THREE.Raycaster();
      const screenCentre = new THREE.Vector2(0, 0);
      const labelProj = new THREE.Vector3();

      let vrInstance: VRExperience | null = null;
      const vrActive = () => !!vrInstance && (vrInstance.presenting || vrInstance.stereo);

      let dockScreen = () => {};
      let visit: (id: string) => void = () => {};
      let screenLang = langStore.get();
      /** Behind the avatar, the camera is further away from what the visitor can reach. */
      const reach = (r: number): number => r + (modeRef.current === "tp" && !vrActive() ? tpDistRef.current : 0);
      const open = (origin: THREE.Vector3, dir: THREE.Vector3, distance: number, slack: number): boolean =>
        raycastColliders(world.spatial, origin, new THREE.Vector3().copy(origin).addScaledVector(dir, distance), 0.01) * distance > distance - slack;
      type Aim = { seat: Seat } | { person: NPC } | { guide: true } | null;
      /** Why this seat is not the visitor's to take right now, or null when it is free. */
      const seatClaim = (seat: Seat): string | null => {
        if (seat.noSit) return "That's Eva's chair — please pick another seat";
        if (guide.deskBusy && seat.pos.distanceToSquared(guide.deskChair) < 0.0144) return "Eva is sitting there";
        if (seat.taken) return "Someone is sitting there";
        if (together.isAt(seat.pos)) return "Your friend is sitting there";
        return null;
      };
      const seatFree = (seat: Seat): boolean => {
        const why = seatClaim(seat);
        if (why) showToast(why);
        return !why;
      };
      /** A free seat or a person the ray points at, before any door or place. */
      const aimAt = (origin: THREE.Vector3, dir: THREE.Vector3, far: number, hits: THREE.Intersection[]): Aim => {
        if (vrActive() || dockedRef.current || modeRef.current === "orbit" || modeRef.current === "cinematic") return null;
        for (const hit of hits) {
          if (hit.object.userData.door || hit.object.userData.helpScreen) break;
          const seat = hit.object.userData.seat as Seat | undefined;
          if (!seat || seat === player.seat || seatClaim(seat)) continue;
          if (Math.abs(seat.pos.y - player.pos.y) > 0.9 || Math.hypot(seat.pos.x - player.pos.x, seat.pos.z - player.pos.z) > 3.4) continue;
          if (open(origin, dir, hit.distance, 0.7)) return { seat };
        }
        const first = hits.find((h) => !h.object.userData.seat)?.distance ?? far;
        const who = npcs.pick(origin, dir, first);
        const her = rayPerson(origin, dir, guide.pos, 1.75);
        if (her !== null && her < Math.min(first, who?.distance ?? far)) return open(origin, dir, her, 0.5) ? { guide: true } : null;
        return who && open(origin, dir, who.distance, 0.5) ? { person: who.person } : null;
      };
      /** The chair they were asked about, until they answer or walk off. */
      let asked: Seat | null = null;
      const askSeat = (seat: Seat | null) => {
        asked = seat;
        setSeatAsk(seat && (player.seat ? "move" : "sit"));
      };
      /** Gets up first if they sit, walks to the front of the chair, and sits down there. */
      const sitDown = (seat: Seat) => {
        askSeat(null);
        if (!seatFree(seat)) return;
        chairs.go(seat);
      };
      const takeSeat = (seat: Seat) => {
        if (!seatFree(seat)) return;
        audio.click();
        // Behind the avatar, turn round to see them from the front.
        player.sit(seat, modeRef.current === "tp" ? seat.rotY + 0.6 : undefined);
      };
      const chairs = new Chairs(world, walk, player, takeSeat);
      const waveHand = () => {
        // On a chair they stay seated and wave from there.
        player.wave(player.seat ? 3 : 2.4);
        together.wave();
        const near = npcs.greetNear(player.pos);
        const evaNear = guide.pos.distanceTo(player.pos) < 8;
        if (evaNear) guide.wave();
        const lang = langStore.get();
        const hi = say(lang, ["Hi!", "नमस्ते!", "नमस्कार!"]);
        if (guide.speakingUntil < performance.now() / 1000 && !talkRef.current) audio.speak(hi, speechTag(lang), CAST[meStore.get().look.who].female ? "woman" : "man");
        showToast(near || evaNear ? `${hi} People near you wave back.` : `${hi} Nobody is close enough to see it.`);
      };

      // -------- Driving --------
      const drive = new Drive(world.spatial, world.city.ranRed);
      drive.onThud = (v) => audio.thud(Math.min(1, v / 15));
      const cockpit = new Cockpit();
      scene.add(cockpit.group);
      const auto = new Autopilot();
      const autoParkedSpots = world.city.parked.map(() => ({ x: 0, z: 0 }));
      const gps = new GpsWalk();
      const autoTo = (x: number, z: number, label: string): void => {
        if (!drive.car) return showToast("Get in a car first — the luxury cars are in the west car park.");
        walk.stop();
        gps.cancel();
        gpsUiRef.current(null);
        auto.plan(drive.x, drive.z, drive.yaw, x, z, label);
        autoUiRef.current({ label, active: true });
        showToast(`Autopilot on — heading to ${label}. Touch a control to take the wheel.`);
      };
      const walkGpsTo = (x: number, z: number, label: string): void => {
        if (drive.car) return showToast("Get out of the car first, then walk there");
        if (player.pos.y > 2.5) return showToast("Head downstairs first, and I will walk you there.");
        walk.stop();
        auto.cancel();
        autoUiRef.current(null);
        const inside = Math.abs(player.pos.x) < 23 && player.pos.z > -16 && player.pos.z < 15;
        gps.plan(player.pos.x, player.pos.z, x, z, label, inside);
        gpsUiRef.current({ label });
        showToast(`Walking to ${label}…`);
      };
      const cancelAuto = (): void => {
        const was = auto.active || gps.active;
        auto.cancel();
        gps.cancel();
        autoUiRef.current(null);
        gpsUiRef.current(null);
        if (was) showToast("Your turn — you have the controls.");
      };
      const repaint = (): void => {
        const car = drive.car;
        const mat = car?.root.userData.paintMat as THREE.MeshPhysicalMaterial | undefined;
        const rep = car?.root.userData.repaint as ((hex: number) => void) | undefined;
        const paints = car?.root.userData.paints as number[] | undefined;
        if (!car || (!mat && !rep) || !paints?.length) return;
        const i = (((car.root.userData.paintIdx as number) ?? 0) + 1) % paints.length;
        car.root.userData.paintIdx = i;
        if (rep) rep(paints[i]);
        else mat!.color.setHex(paints[i]);
        car.paint = paints[i];
        audio.click();
      };
      const carSpots: Obstacle[] = [];
      let lastYaw = 0;
      let lookedAt = -9;
      /** The car within arm's reach, if any. */
      const carNear = (): Vehicle | null => {
        if (drive.car || player.seat || vrActive() || modeRef.current === "orbit" || modeRef.current === "cinematic") return null;
        let best: Vehicle | null = null;
        // Only when actually touching the car: at the old range the prompt
        // offered to drive every car the visitor merely walked past.
        let near = 0.5;
        for (const car of [...world.city.parked, ...assets.vehicles]) {
          const { x, z } = car.root.position;
          const dx = player.pos.x - x, dz = player.pos.z - z;
          if (Math.abs(car.root.position.y + car.lift - player.pos.y) > 1.2 || Math.hypot(dx, dz) > 5) continue;
          const yaw = car.root.rotation.y + car.turn;
          const along = Math.abs(dx * Math.sin(yaw) + dz * Math.cos(yaw)), off = Math.abs(dx * Math.cos(yaw) - dz * Math.sin(yaw));
          const d = Math.hypot(Math.max(0, along - car.half), Math.max(0, off - car.side));
          if (d < near) [near, best] = [d, car];
        }
        return best;
      };
      const getIn = (car: Vehicle) => {
        walk.stop();
        gps.cancel();
        auto.cancel();
        gpsUiRef.current(null);
        autoUiRef.current(null);
        askSeat(null);
        held.putAway();
        audio.click();
        drive.enter(car);
        if (car.own) world.city.seeInside(car.root, true);
        // Seat the visitor at once: the loop ejects anyone found >2 m from the car
        // before ride() gets its first frame, which nose-on entry (the limousine!)
        // would always trigger.
        player.pos.set(drive.x, drive.y, drive.z);
        player.yaw = lastYaw = drive.yaw + Math.PI;
        player.pitch = 0;
        blend = 0;
        fromPos.copy(camera.position);
        fromQuat.copy(camera.quaternion);
        if (modeRef.current !== "fp" && modeRef.current !== "tp") switchMode("tp");
        setDriving(car.name);
        showToast(isTouchDevice ? "Push the stick forward to drive. Keep left, and stop when the light is red." : "W and S drive, A and D steer, Space brakes. Keep left, and stop when the light is red.");
      };
      /** `out`: also steps out beside the car. Without it something else has already moved the visitor. */
      const quitCar = (out: boolean) => {
        const car = drive.car;
        if (!car) return;
        cockpit.show(false);
        car.root.visible = true;
        if (car.own) world.city.seeInside(car.root, false);
        audio.engine(null);
        if (out) {
          const door = drive.door(new THREE.Vector3());
          const free = freeSpot(world.spatial, door.x, door.y, door.z, player.radius + 0.02, player.height) ?? door;
          player.teleport(free.x, drive.y, free.z);
        }
        auto.cancel();
        autoUiRef.current(null);
        drive.leave();
        setDriving(null);
      };

      // ---------------- Sailing the boats at the jetty ----------------
      const sail = new Sail();
      let lastSailYaw = 0;
      /** 0..1 as the skipper settles into the helm seat after boarding. */
      let boatSeat = 0;
      const helmTmp = new THREE.Vector3();
      let seaTimer = 0;
      let seaFound = new Set<string>();
      try {
        seaFound = new Set(JSON.parse(localStorage.getItem("sbi-sea-found") ?? "[]") as string[]);
      } catch {
        seaFound = new Set();
      }
      let seaBonusAt = 750;
      const SEA_SPOTS = [
        { id: "bridge", x: -460, z: 33, r: 70, pay: 400, label: "Bridge Tower reached" },
        { id: "midbay", x: -320, z: -160, r: 60, pay: 300, label: "Mid-Bay buoy found" },
        { id: "fartower", x: -760, z: 33, r: 70, pay: 500, label: "Far Tower reached" },
        { id: "southrock", x: -260, z: 380, r: 70, pay: 300, label: "South Rocks reached" },
        { id: "sunset", x: -950, z: -40, r: 90, pay: 600, label: "Sunset Point reached" },
        { id: "horizon", x: -1700, z: 220, r: 140, pay: 1000, label: "Far Horizon reached" },
      ];
      const earnSea = (amount: number, label: string): void => {
        setSeaEarned((prev) => {
          const next = prev + amount;
          try {
            localStorage.setItem("sbi-sea-earned", String(next));
          } catch {
            /* the purse lives in memory anyway */
          }
          return next;
        });
        showToast(`${label} · +₹${amount.toLocaleString("en-IN")}`);
        audio.beep(880, 0.18, 0.08);
      };
      /** The boat within stepping distance, if any (its side, not its centre). */
      const boatNear = (): Boat | null => {
        if (sail.boat || drive.car || player.seat || vrActive() || modeRef.current === "orbit" || modeRef.current === "cinematic") return null;
        let best: Boat | null = null;
        // A step across the water gap from the pier head to the hull, not
        // "somewhere on the jetty" as it was at five metres.
        let near = 2.2;
        for (const boat of world.city.boats) {
          if (!boat.loaded) continue;
          const dx = player.pos.x - boat.x, dz = player.pos.z - boat.z;
          if (Math.abs(player.pos.y - GY) > 2) continue;
          const along = Math.abs(dx * Math.sin(boat.yaw) + dz * Math.cos(boat.yaw));
          const off = Math.abs(dx * Math.cos(boat.yaw) - dz * Math.sin(boat.yaw));
          const d = Math.hypot(Math.max(0, along - boat.len / 2), Math.max(0, off - boat.beam / 2));
          if (d < near) [near, best] = [d, boat];
        }
        return best;
      };
      const boardBoat = (boat: Boat): void => {
        if (!boat.loaded) return showToast("The boat is still being readied — a moment.");
        walk.stop();
        gps.cancel();
        auto.cancel();
        gpsUiRef.current(null);
        autoUiRef.current(null);
        askSeat(null);
        held.putAway();
        audio.click();
        sail.enter(boat);
        lastSailYaw = boat.yaw;
        boatSeat = 0;
        player.pos.copy(sail.helm(new THREE.Vector3()));
        player.yaw = lastYaw = boat.yaw + Math.PI;
        player.pitch = 0;
        blend = 0;
        fromPos.copy(camera.position);
        fromQuat.copy(camera.quaternion);
        if (modeRef.current !== "fp" && modeRef.current !== "tp") switchMode("tp");
        setDriving(boat.name);
        setAboard(true);
        showToast(
          isTouchDevice
            ? "Push the stick forward to sail. Reach the sea marks to earn rupees."
            : "W to sail, S to slow or reverse, A/D steer. Reach the sea marks to earn rupees."
        );
      };
      /** Steps back ashore at the jetty end. */
      const leaveBoat = (): void => {
        if (!sail.boat) return;
        sail.leave();
        audio.engine(null);
        setDriving(null);
        setAboard(false);
        player.teleport(shoreX(14) - 15.5, GY + 0.14, 14, Math.PI / 2);
      };

      const driveModel = (id: string) => {
        if (drive.car) return showToast("Get out of this car first");
        const car = assets.vehicle(id);
        if (!car) return;
        const at = car.root.position;
        // Indoors there is no room to drive, so it goes to the car park.
        if ((Math.abs(at.x) < 23 && at.z > -17 && at.z < 16) || at.y + car.lift > 0.3) {
          at.set(-29.4, GY - car.lift, 12.5);
          car.root.rotation.y = Math.PI - car.turn;
        } else at.y = groundAt(at.x, at.z) - car.lift;
        setAssetsOpen(false);
        getIn(car);
        setPlaced(assets.summary);
      };
      const goCity = (x: number, z: number, yaw?: number) => {
        const to = { x, z };
        stayOnLand(to, 1.2);
        const y = Math.abs(x) < 21 && z > -15 && z < 13 ? 0 : groundAt(to.x, to.z);
        if (drive.car) {
          // The nearest piece of road the car fits on, pointing along it.
          let best: { x: number; z: number } | null = null;
          for (let r = 0; r < 90 && !best; r += 2)
            for (let k = 0; k < Math.max(1, r * 1.5) && !best; k++) {
              const a = (k / Math.max(1, r * 1.5)) * Math.PI * 2;
              const p = { x: to.x + Math.cos(a) * r, z: to.z + Math.sin(a) * r };
              if ([[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]].every(([dx, dz]) => onRoad(p.x + dx, p.z + dz)) && !overlapsAt(world.spatial, p.x, groundAt(p.x, p.z), p.z, 2.4, 1.4, 0.26)) best = p;
            }
          if (!best) return showToast("There is no road for the car there");
          const alongX = onRoad(best.x + 11, best.z) && onRoad(best.x - 11, best.z);
          drive.x = best.x;
          drive.z = best.z;
          drive.y = groundAt(best.x, best.z);
          drive.yaw = alongX ? Math.PI / 2 : 0;
          drive.speed = 0;
          drive.place();
          player.yaw = lastYaw = drive.yaw + Math.PI;
          player.pos.set(drive.x, drive.y, drive.z);
          return;
        }
        const free = freeSpot(world.spatial, to.x, y, to.z, player.radius, player.height) ?? to;
        player.teleport(free.x, y, free.z, yaw ?? player.yaw);
        player.pitch = 0;
        if (modeRef.current !== "fp" && modeRef.current !== "tp") switchMode("tp");
      };

      /** Something to take or use that the ray reaches before a door or a person. */
      const thingAt = (origin: THREE.Vector3, dir: THREE.Vector3, hits: THREE.Intersection[]): Thing | null => {
        if (vrActive() || dockedRef.current || modeRef.current === "orbit" || modeRef.current === "cinematic") return null;
        for (const hit of hits) {
          if (hit.object.userData.door || hit.object.userData.helpScreen) return null;
          const kind = hit.object.userData.thing as Thing | undefined;
          const place = hit.object.userData.hotspot as Hotspot | undefined;
          if (place?.id === "leaflets" || place?.id === "forms") return place.id;
          if (kind) return Math.hypot(hit.point.x - player.pos.x, hit.point.z - player.pos.z) < 2.6 && open(origin, dir, hit.distance, 0.6) ? kind : null;
        }
        return null;
      };
      const useThing = (what: Thing) => {
        setPanel(null);
        if (what === "water" || what === "coffee") {
          if (held.kind === "cup" && held.sips === SIPS && held.coffee === (what === "coffee")) return showToast("Your cup is full");
          held.take("cup", undefined, what === "coffee");
          audio.water("pour");
          return showToast(`You take a cup of ${what}. ${isTouchDevice ? "Tap Drink above." : "Press F to drink."}`);
        }
        audio.paper();
        if (what === "leaflets") setLeaflet(null);
        actionsRef.current[what]();
      };
      const useHeld = () => {
        if (held.kind === "cup") {
          if (!held.drink()) return;
          audio.water("sip");
          if (held.sips === 1) timers.push(window.setTimeout(() => showToast("The cup is empty. You throw it in the bin."), 1900));
        } else if (held.kind) actionsRef.current[held.kind === "slip" ? "forms" : "leaflets"]();
      };
      /** Eva's prepared answers, without touching the thread of her own conversations. */
      const askEva = (question: string) => {
        guide.summon();
        const own = eva(question, langStore.get());
        if (own) return own;
        const topic = guide.getContextTopic();
        guide.setContextTopic("");
        const res = guide.answer(question, player.pos);
        guide.setContextTopic(topic);
        return { ...res, desk: deskFor(question), lang: "en" as const };
      };

      /** `sure`: they pressed the key or button that already says "Sit down". A click on a chair asks first. */
      const interactRay = (origin: THREE.Vector3, dir: THREE.Vector3, sure = false): boolean => {
        if (extraRef.current === "me" || drive.car) return false; // the scene is a mirror now, or passes by
        raycaster.set(origin, dir);
        raycaster.far = reach(5.5);
        const hits = raycaster.intersectObjects(world.interactables, false);
        const aim = aimAt(origin, dir, raycaster.far, hits);
        if (!aim || !("seat" in aim)) askSeat(null);
        if (aim) {
          if ("seat" in aim) {
            if (sure || aim.seat === asked) sitDown(aim.seat);
            else {
              audio.click();
              askSeat(aim.seat);
            }
          }
          else if ("guide" in aim) {
            guide.wave();
            actionsRef.current.talk();
          } else {
            audio.click();
            npcs.greet(aim.person);
            const job = aim.person.job;
            if (job) {
              setTalkTo(job);
              actionsRef.current.staff();
            } else showToast(hello(aim.person.role, langStore.get()));
          }
          return true;
        }
        const car = carNear();
        const shell = car && raycaster.intersectObject(car.root, true)[0];
        if (car && shell && shell.distance < (hits.find((h) => !h.object.userData.seat)?.distance ?? Infinity)) {
          getIn(car);
          return true;
        }
        const thing = thingAt(origin, dir, hits);
        if (thing) {
          useThing(thing);
          return true;
        }
        for (const hit of hits) {
          const h = hit.object.userData.hotspot as Hotspot | undefined;
          const d = hit.object.userData.door as Door | undefined;
          if (hit.object.userData.helpScreen || h?.action === "screen") {
            const glass = hits.find((x) => x.object.userData.helpScreen);
            // In a headset the visitor touches it directly; otherwise step up to it first.
            if (dockedRef.current || vrActive()) {
              if (glass?.uv) world.helpScreen.tap(glass.uv);
            } else dockScreen();
            return true;
          }
          if (dockedRef.current && !vrActive()) continue; // only the glass responds while standing at it
          if (h) {
            audio.click();
            setPanel(h);
            if (h.action === "token") world.issueToken();
            else if (h.action === "atm" && !vrActive()) actionsRef.current.atm();
            if (vrActive()) {
              // DOM panels are invisible in the headset — the guide narrates instead
              const first = h.body.split(". ")[0];
              G.current?.guide.say(`${h.title}. ${first}.`);
            }
            return true;
          }
          if (d) {
            world.tryDoor(d);
            return true;
          }
        }
        return false;
      };

      const interactAtNdc = (nx: number, ny: number, sure = false): boolean => {
        const origin = camera.position.clone();
        const dir = new THREE.Vector3(nx, ny, 0.5).unproject(camera).sub(origin).normalize();
        if (interactRay(origin, dir, sure)) return true;
        const car = sure && carNear();
        if (car) {
          getIn(car);
          return true;
        }
        const boat = sure && boatNear();
        if (boat) {
          boardBoat(boat);
          return true;
        }
        // Pressing "use" with nothing in view gets up from a chair.
        if (!sure || !player.seat) return false;
        player.stand(world.spatial);
        return true;
      };

      const together = new SharedVisit(scene, people);
      together.onEvent = (kind, name, text) => {
        if (kind === "join") showToast(`${name} joined the visit`);
        else if (kind === "leave") showToast(`${name} left the visit`);
        else if (kind === "wave") showToast(`${name} waves at you`);
        else if (kind === "full") showToast("Someone else tried to join, but the visit is full");
        else if (extraRef.current !== "visit") showToast(`${name}: ${text}`);
        if (kind !== "leave") audio.beep(kind === "say" ? 940 : 740, 0.12, 0.07);
      };
      setVisit(together);
      together.seatAt = (p) => world.seats.find((s) => s.pos.distanceTo(p) < 0.12)?.rotY;
      const told = new Map<string, number>();
      guide.onWait = (why) => {
        if (!why || !startedRef.current || !guide.met || guide.speakingUntil > performance.now() / 1000) return;
        const line = waitLine(why, langStore.get());
        if (!line || (told.get(why) ?? -1e9) > elapsedSim - 75 || guide.pos.distanceTo(player.pos) > 16) return;
        told.set(why, elapsedSim);
        guide.speakLine(line, speechTag(langStore.get()));
      };
      const effects = (effectsRef = new Effects(renderer));
      effects.glow = 0.1;
      const quality = new QualityManager({
        onDetail: (tier) => {
          // The post-processing chain (soft shading where surfaces meet, glow,
          // vignette) belongs to High on every device — it is much of what makes
          // High look high. Phones that cannot hold the frame rate step down in
          // Auto instead; the frame cap keeps the heat in check either way.
          effects.setEnabled(tier === "high");
          world.city.setTufts(tier === "high" ? 1 : tier === "medium" ? 0.4 : 0);
        },
        onPixelRatio: (pr) => renderer.setPixelRatio(pr),
        onShadows: (enabled, size) => {
          renderer.shadowMap.enabled = enabled;
          world.sun.castShadow = enabled;
          if (world.sun.shadow.map && world.sun.shadow.mapSize.x !== size) {
            world.sun.shadow.map.dispose();
            world.sun.shadow.map = null;
          }
          world.sun.shadow.mapSize.set(size, size);
          renderer.shadowMap.needsUpdate = true;
          world.city.setLeafShadows(size > 768);
        },
        onInteriorLights: (full) => world.setInteriorLightsFull(full),
      });
      // Sliced compile used by the entry warm-up (below): a few materials
      // at a time while the loop is held, yielding between batches. A tier
      // tapped mid-compile is recorded in pendingTier and applied when the
      // warm-up ends, instead of switching underneath it.
      let pendingTier: QualityTier | null = null;
      let tierBusy = false;
      let bootWarmed = false;
      let modelsReady = false;
      const tick = () => new Promise<void>((r) => window.setTimeout(r, 0));
      const compileChunked = async (deadline = Infinity): Promise<boolean> => {
        const mats = new Set<THREE.Material>();
        scene.traverse((o) => {
          const m = (o as THREE.Mesh).material;
          if (m) for (const x of Array.isArray(m) ? m : [m]) mats.add(x);
        });
        const temp = new THREE.Scene();
        temp.environment = scene.environment;
        temp.fog = scene.fog;
        scene.traverse((o) => {
          if ((o as THREE.Light).isLight) temp.add((o as THREE.Light).clone());
        });
        const geo = new THREE.PlaneGeometry(1, 1);
        const batch: THREE.Mesh[] = [];
        for (let i = 0; i < 10; i++) {
          const m = new THREE.Mesh(geo);
          m.castShadow = m.receiveShadow = true;
          temp.add(m);
          batch.push(m);
        }
        const list = [...mats];
        let done = true;
        for (let i = 0; i < list.length; i += 10) {
          if (performance.now() > deadline) { done = false; break; }
          if (pendingTier && pendingTier !== "high" && pendingTier !== "auto") { done = false; break; }
          batch.forEach((m, j) => {
            const mat = list[i + j];
            m.material = mat ?? m.material;
            m.visible = !!mat;
          });
          renderer.compile(temp, camera);
          await tick();
        }
        geo.dispose();
        return done;
      };
      let warmingEntry = false;
      let warmedEntry = false;
      let entryPromise: Promise<void> | null = null;
      // Renders the drop's viewpoints once (start, middle, end of the
      // descent): whatever the descent is about to reveal — programs for
      // the materials in those views, texture uploads, the shadow pass —
      // is built now, while the brace overlay is opaque, instead of
      // hitching frame after frame of the drop itself. Best-effort and
      // deadline-checked between viewpoints.
      const sweepDropViews = async (deadline: number) => {
        const pos = camera.position.clone();
        const quat = camera.quaternion.clone();
        // Draw everything in the scene, not only what each viewpoint sees:
        // off-screen and hidden objects (skinned people indoors, instanced
        // trees, parked cars) compile their shader variants here, behind
        // the brace, instead of on first sight during play. Their flags
        // are restored exactly as found.
        const culled: THREE.Object3D[] = [];
        const hidden: THREE.Object3D[] = [];
        scene.traverse((o) => {
          if (o.frustumCulled) { o.frustumCulled = false; culled.push(o); }
          // Lights stay as they are: their number is part of every shader.
          if (!o.visible && !(o as THREE.Light).isLight) { o.visible = true; hidden.push(o); }
        });
        try {
          for (const pt of [FROM, OVER, DOWN]) {
            if (performance.now() > deadline) break;
            camera.position.copy(pt);
            camera.lookAt(FRONT);
            // The loop sets this per frame; the sweep bypasses the loop, so
            // ask for a shadow render here too (depth variants compile).
            renderer.shadowMap.needsUpdate = true;
            if (!effects.render(scene, camera)) renderer.render(scene, camera);
            await tick();
          }
        } finally {
          for (const o of culled) o.frustumCulled = true;
          for (const o of hidden) o.visible = false;
          camera.position.copy(pos);
          camera.quaternion.copy(quat);
        }
      };
      // Entry warm-up behind the brace, at the visitor's own tier (no
      // switching): compile every material under the settings the drop
      // will actually use, then render the drop's viewpoints once — all
      // deadline-bounded so the brace and drop keep their timings. This
      // is the cheap direction: R75 rehearsed High behind the brace,
      // whose full-size renders on a phone overran the brace window.
      warmEntryShared = (deadline = Infinity) => {
        if (warmingEntry) return entryPromise ?? Promise.resolve();
        if (warmedEntry) return Promise.resolve();
        warmingEntry = true;
        entryPromise = (async () => {
          let done = false;
          holdLoopShared = true;
          try {
            // Real-scene variants (skinned people, instanced trees,
            // vertex colours) compile only from the real scene — the
            // sliced planes below miss those defines. The boot warm-up
            // normally did this behind the opening card; if the visitor
            // entered via the failsafe first, do it here behind the
            // brace instead of letting it land during play.
            if (!bootWarmed && modelsReady) {
              await renderer.compileAsync(scene, camera);
              bootWarmed = true;
            }
            done = await compileChunked(deadline);
            try {
              await sweepDropViews(deadline);
            } catch {
              /* the sweep is best-effort */
            }
          } catch {
            /* whatever remains compiles on demand during the drop */
          }
          holdLoopShared = false;
          warmingEntry = false;
          warmedEntry = done;
          entryPromise = null;
          if (pendingTier) {
            const t = pendingTier;
            pendingTier = null;
            warmedEntry = false;
            quality.set(t);
          }
        })();
        return entryPromise;
      };
      // Presents one frame right now, in the same task as a tier switch:
      // setPixelRatio resized (and cleared) the canvas, so drawing here
      // means the compositor never gets to show the black clear — the
      // previous picture simply freezes for the compile instead.
      const presentOnce = () => {
        if (!effects.render(scene, camera)) renderer.render(scene, camera);
      };
      chooseTierShared = (v) => {
        if (warmingEntry) { pendingTier = v; return; }
        if (tierBusy || v === quality.mode) return;
        tierBusy = true;
        // A first switch to a tier needs that tier's shader variants.
        // Show a small "Applying graphics..." card first (the pixel-ratio
        // resize clears the canvas, so the card says the pause is expected),
        // then build the variants with the entry warm-up's sliced compiler:
        // batches of materials with a yield between, so the card and the UI
        // stay responsive instead of one synchronous compile stalling the
        // tap. The presenting frame below compiles whatever the slices
        // cannot reach (skinned/instanced real-scene variants) — a subset.
        const card = document.createElement("div");
        card.textContent = "Applying graphics\u2026";
        card.style.cssText = "position:fixed;left:50%;top:50%;translate:-50% -50%;z-index:9999;padding:12px 20px;border-radius:999px;background:rgba(10,22,44,.88);border:1px solid rgba(190,220,255,.4);color:#fff;font:600 15px system-ui;box-shadow:0 12px 32px rgba(2,6,18,.45)";
        document.body.appendChild(card);
        requestAnimationFrame(() => window.setTimeout(async () => {
          holdLoopShared = true;
          try {
            quality.set(v);
            await compileChunked();
            if (!disposed) presentOnce();
          } catch {
            /* anything left compiles on the next frames */
          } finally {
            holdLoopShared = false;
            card.remove();
            requestAnimationFrame(() => requestAnimationFrame(() => { tierBusy = false; }));
          }
        }, 0));
      };

      const assets = new AssetManager(camera, renderer, scene, world, {
        onNotice: (m) => showToast(m),
        onSelect: () => {
          setPlaced(G.current?.assets.summary ?? []);
          setSelectedAsset(G.current?.assets.selected ?? null);
          setGizmoMode(G.current?.assets.mode ?? "translate");
          setAssetScale(G.current?.assets.scaleOf() ?? 1);
        },
      });

      const vr = new VRExperience(renderer, scene, camera, world, player, mount, {
        interactRay,
        onAction: (act: VRAction) => {
          const g = G.current;
          if (!g) return;
          if (act === "tour") actionsRef.current.tour();
          else if (act === "daynight") actionsRef.current.day();
          else if (act === "lobby") actionsRef.current.lobby();
          else if (act === "audio") actionsRef.current.sound();
          else if (act === "exit") actionsRef.current.exit();
          void g;
        },
        onStateChange: () => setImmersive(vr.active),
        notice: (msg: string) => showToast(msg),
      });
      vrInstance = vr;

      const game: GameRefs = {
        drive,
        driveModel,
        leaveCar: () => (sail.boat ? leaveBoat() : (drive.leaving = true)),
        honk: () => audio.honk(),
        city: cityPlan(world),
        goCity,
        autopilotTo: autoTo,
        walkGps: walkGpsTo,
        cancelAuto,
        repaintLuxury: repaint,
        vr,
        renderer,
        scene,
        camera,
        world,
        player,
        guide,
        npcs,
        people,
        audio,
        quality,
        controls,
        keys,
        joy,
        raycaster,
        camCurve,
        mode: "tp",
        tpDist: 4.2,
        labels,
        bubbleEl,
        interact: () => (asked ? sitDown(asked) : void interactAtNdc(0, 0, true)),
        dockScreen: () => dockScreen(),
        applySky,
        visit: (id) => visit(id),
        assets,
        wave: waveHand,
        walk,
        held,
        together,
        plans: floorPlans(world),
        use: useThing,
        useHeld,
        ask: askEva,
        resume: (s) => resume(s),
        startOver: () => startOver(),
        sitAsked: () => asked && sitDown(asked),
        dropSeat: () => askSeat(null),
      };
      G.current = game;
      // Booting stays on: it clears below once the up-front loads finish, so
      // Enter is enabled only when the scene is actually ready to show.
      // Read-only console/debug probe; also used by the automated UI tests.
      (window as unknown as { __sbi?: unknown }).__sbi = {
        get world() { return world; },
        get assets() { return assets; },
        get npcs() { return npcs; },
        get sail() { return sail; },
        get boats() { return world.city.boats; },
        get player() { return player; },
        applySky,
        get guide() { return guide; },
        get audio() { return audio; },
        get physics() { return { moveBody, resolveVertical, raycastColliders }; },
        getIn: (v: Vehicle) => getIn(v),
        boatNear: () => boatNear(),
        boardBoat: () => {
          const b = boatNear();
          if (b) boardBoat(b);
          return b?.name ?? null;
        },
        leaveBoat: () => leaveBoat(),
        startOver: () => startOver(),
        // Debug/introspection surface for the automated UI tests.
        get keys() { return keys; },
        get input() { return inputState; },
        get mode() { return modeRef.current; },
        get gizmoDragging() { return assets.gizmo.dragging; },
        get focused() { return document.activeElement?.tagName ?? null; },
        get frames() { return frames; },
        get loopErrors() { return loopErrors; },
        get quality() { return quality; },
        get drive() { return drive; },
        get auto() { return auto; },
        get gps() { return gps; },
        get effects() { return effects; },
        get visit() { return together; },
        get walk() { return walk; },
        get held() { return held; },
        get joy() { return joy; },
        get docked() { return dockedRef.current; },
        get camera() { return camera; },
        get renderInfo() { return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }; },
        get allowMove() { return modeRef.current === "fp" || modeRef.current === "tp"; },
      };

      // -------- Event handlers --------
      const canvas = renderer.domElement;
      let downX = 0,
        downY = 0,
        downT = 0;
      const onPointerDown = (e: PointerEvent) => {
        if (e.pointerType === "touch") return;
        if (arriveRef.current >= 0) arriveRef.current = 99; // straight to the door
        downX = e.clientX;
        downY = e.clientY;
        downT = performance.now();
      };

      const onCanvasPointerUp = (e: PointerEvent) => {
        if (e.pointerType === "touch") return;
        if (vrInstance && vrInstance.stereo) return; // 360° mode uses its own tap handler
        const moved = Math.hypot(e.clientX - downX, e.clientY - downY);
        if (moved < 6 && performance.now() - downT < 600) {
          if (document.pointerLockElement === canvas) {
            interactAtNdc(0, 0);
          } else {
            const rect = canvas.getBoundingClientRect();
            interactAtNdc(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
            // The mouse pointer is needed to press buttons on the help screen.
            if (modeRef.current === "fp" && !dockedRef.current) {
              try {
                canvas.requestPointerLock();
              } catch {
                /* browsers may refuse without gesture — click again */
              }
            }
          }
        }
      };

      const onMouseMove = (e: MouseEvent) => {
        if (G.current?.assets.gizmo.dragging) return;
        if (document.pointerLockElement === canvas) {
          const s = settingsStore.get().look;
          walk.looked();
          player.yaw -= e.movementX * 0.0013 * s;
          player.pitch = Math.max(-1.42, Math.min(1.42, player.pitch - e.movementY * 0.0013 * s));
        } else if (mouseDrag && modeRef.current === "tp") {
          const s = settingsStore.get().look;
          walk.looked();
          player.yaw -= (e.clientX - dragX) * 0.0024 * s;
          player.pitch = Math.max(-1.2, Math.min(1.2, player.pitch - (e.clientY - dragY) * 0.0018 * s));
          dragX = e.clientX;
          dragY = e.clientY;
        }
      };
      let mouseDrag = false,
        dragX = 0,
        dragY = 0;
      const onMouseDownDrag = (e: MouseEvent) => {
        if (modeRef.current === "tp" && !document.pointerLockElement) {
          mouseDrag = true;
          dragX = e.clientX;
          dragY = e.clientY;
        }
      };
      const onMouseUpDrag = () => {
        mouseDrag = false;
      };
      const onWheel = (e: WheelEvent) => {
        if (modeRef.current === "tp") {
          tpDistRef.current = Math.max(2.2, Math.min(9, tpDistRef.current + e.deltaY * 0.004));
        }
      };

      // Multitouch tracking on canvas (simultaneous look + pinch zoom, joystick is a separate DOM element)
      const touches = new Map<number, { x: number; y: number }>();
      let lastPinchDist = 0;
      let touchStartDistMoved = 0;
      const onTouchStart = (e: TouchEvent) => {
        if (arriveRef.current >= 0) arriveRef.current = 99;
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          touches.set(t.identifier, { x: t.clientX, y: t.clientY });
        }
        touchStartDistMoved = 0;
        if (touches.size === 2) {
          const arr = [...touches.values()];
          lastPinchDist = Math.hypot(arr[0].x - arr[1].x, arr[0].y - arr[1].y);
        }
      };
      const onTouchMove = (e: TouchEvent) => {
        const s = settingsStore.get().look;
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          const prev = touches.get(t.identifier);
          if (prev) {
            const dx = t.clientX - prev.x,
              dy = t.clientY - prev.y;
            touchStartDistMoved += Math.abs(dx) + Math.abs(dy);
            touches.set(t.identifier, { x: t.clientX, y: t.clientY });
            if (touches.size === 1 && (modeRef.current === "fp" || modeRef.current === "tp")) {
              walk.looked();
              player.yaw -= dx * 0.0028 * s;
              player.pitch = Math.max(-1.4, Math.min(1.4, player.pitch - dy * 0.0024 * s));
            }
          }
        }
        if (touches.size === 2) {
          const arr = [...touches.values()];
          const d = Math.hypot(arr[0].x - arr[1].x, arr[0].y - arr[1].y);
          tpDistRef.current = Math.max(2.2, Math.min(9, tpDistRef.current - (d - lastPinchDist) * 0.012));
          lastPinchDist = d;
        }
      };
      const onTouchEnd = (e: TouchEvent) => {
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          touches.delete(t.identifier);
          if (touches.size === 0 && touchStartDistMoved < 14) {
            const rect = canvas.getBoundingClientRect();
            interactAtNdc(((t.clientX - rect.left) / rect.width) * 2 - 1, -((t.clientY - rect.top) / rect.height) * 2 + 1);
          }
        }
      };

      const onKeyDown = (e: KeyboardEvent) => {
        // Typing in a field belongs to the field, not the world.
        if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
        // Space means jump. If a HUD button still has focus from an earlier
        // click, the browser would also "click" it again — suppress that so the
        // jump works and the panel does not toggle underneath the visitor.
        if (e.code === "Space" && e.target instanceof HTMLElement && e.target.closest("button")) {
          if (e.target.closest(".desk")) return; // keyboard users press these buttons with Space
          e.preventDefault();
        }
        keys.add(e.code);
        if (arriveRef.current >= 0) arriveRef.current = 99;
        if (e.code === "KeyE") {
          if (sail.boat) leaveBoat();
          else if (drive.car) drive.leaving = true;
          else if (asked) sitDown(asked);
          else interactAtNdc(0, 0, true);
        }
        if (e.code === "KeyH" && !e.repeat) drive.car || sail.boat ? audio.honk() : waveHand();
        if (e.code === "KeyF" && !e.repeat) useHeld();
        if (e.code === "KeyM" && !e.repeat) actionsRef.current.map();
        if (e.code === "Escape") {
          walk.stop();
          setTrip(null);
          setExtra(null);
          setDocked(false);
          setDesk(null);
          setMenuOpen(false);
          setHelpOpen(false);
        }
        if (e.code === "KeyN") actionsRef.current.day();
        if (e.code === "KeyB") actionsRef.current.practice();
        if (e.code === "KeyG") {
          setDesk(null);
          setChatOpen((v) => !v);
        }
        // V cycles the placement handles (W/A/S/D and E are already movement),
        // Escape lets go of the selected model.
        if (e.code === "KeyV" && G.current?.assets.selected) {
          const next = { translate: "rotate", rotate: "scale", scale: "translate" } as const;
          const m = next[G.current.assets.mode];
          G.current.assets.setMode(m);
          setGizmoMode(m);
        }
        if (e.code === "Escape" && G.current?.assets.selected) {
          G.current.assets.select(null);
          setSelectedAsset(null);
        }
        if (e.code === "Digit1") switchMode("tp");
        if (e.code === "Digit2") switchMode("fp");
        if (e.code === "Digit3") switchMode("cinematic");
        if (e.code === "Digit4") switchMode("orbit");
      };
      const onKeyUp = (e: KeyboardEvent) => keys.delete(e.code);
      const onBlur = () => {
        keys.clear();
      };
      const onResize = () => {
        if (disposed) return;
        const w = mount.clientWidth, h = mount.clientHeight;
        // Mid-transition (rotating, folding chrome) the box can
        // momentarily report 0x0; sizing the renderer to that leaves a black
        // canvas behind, so wait for the next frame instead.
        if (w < 2 || h < 2) {
          requestAnimationFrame(onResize);
          return;
        }
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      };
      const onOrient = () => {
        // Rotating resizes in steps on some phones (and some report 0 briefly);
        // refit now and again once the new orientation has settled.
        onResize();
        window.setTimeout(onResize, 150);
        window.setTimeout(onResize, 450);
      };
      const onContextLost = (e: Event) => {
        e.preventDefault();
        contextGone = true;
        ctxLost++;
        freezeUiRef.current("Graphics memory reset — recovering…");
        window.clearTimeout(rescue);
        if (!document.hidden) rescueSoon();
      };
      const onContextRestored = () => {
        contextGone = false;
        freezeUiRef.current("");
        window.clearTimeout(rescue);
        // Pictures made on the graphics chip itself have to be made again.
        const old = envRT;
        envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
        scene.environment = envRT.texture;
        applySky(skyRef.current.sky, skyRef.current.rain); // outdoor surfaces hold it themselves
        old.dispose();
        reflection.renew();
        renderer.shadowMap.needsUpdate = true;
      };
      let contextGone = false;
      let ctxLost = 0;
      let lastLoopT = performance.now();
      let lastShowT = -1e9;
      let rescue = 0;
      /** The browser did not bring the picture back: load the page again and go on from here. */
      const rescueSoon = () => {
        rescue = window.setTimeout(() => {
          if (!contextGone || disposed) return;
          remember();
          location.reload();
        }, 10000);
      };

      // -------- Keeping the visit --------
      const remember = () => {
        if (!startedRef.current || disposed) return;
        const p = player.seat ? player.seat.pos : player.pos;
        const round = (n: number) => Math.round(n * 1000) / 1000;
        saveVisit({
          at: Date.now(),
          pos: [round(p.x), round(p.y), round(p.z)],
          yaw: round(player.yaw),
          facing: round(player.facingYaw),
          pitch: round(player.pitch),
          mode: modeRef.current,
          seat: player.seat ? world.seats.indexOf(player.seat) : -1,
          sky: skyRef.current.sky,
          rain: skyRef.current.rain,
          sound: audio.enabled || wantSound,
          serving: world.serving,
          token: world.myToken,
          access: world.access,
          met: guide.met,
          company: guide.walksAlong,
          tour: guide.mode === "tour" ? guide.tourIdx : -1,
          desk: deskRef.current,
          chat: chatOpenRef.current,
        });
      };
      let wantSound = false;
      /** Browsers allow sound only after a touch or a key. */
      const onFirstTouch = () => {
        if (!wantSound) return;
        wantSound = false;
        if (!audio.enabled) setSound(audio.toggle());
      };
      const resume = (s: Session) => {
        world.restore(s);
        setServing(s.serving);
        setMyToken(s.token);
        applySky(s.sky, s.rain);
        setSky(s.sky);
        setRain(s.rain);
        audio.setRain(s.rain);
        let [x, y, z] = s.pos;
        // Never inside a lift that may have moved on.
        if (x < -17.3 && z > -4.6 && z < 0.6) x = -16.3;
        const onFloor = Math.abs(y - GY) < 0.5 ? y : Math.abs(y) < 0.3 ? 0 : Math.abs(y - 5.1) < 0.3 ? 5.1 : y;
        y = onFloor;
        const seat = s.seat >= 0 ? world.seats[s.seat] : undefined;
        if (seat && Math.hypot(seat.pos.x - x, seat.pos.z - z) < 0.5) {
          player.teleport(seat.pos.x + Math.sin(seat.rotY) * 0.8, seat.pos.y, seat.pos.z + Math.cos(seat.rotY) * 0.8, s.yaw);
          if (!seatClaim(seat)) player.sit(seat, s.yaw);
        } else {
          // The car they were driving is back in the car park, so they start on the pavement, not in the road.
          for (let r = 1; onRoad(x, z) && r < 24; r++)
            for (let k = 0; k < 16; k++) {
              const to = { x: s.pos[0] + Math.cos((k / 8) * Math.PI) * r, z: s.pos[2] + Math.sin((k / 8) * Math.PI) * r };
              const at = { ...to };
              stayOnLand(at, 1);
              if (onRoad(at.x, at.z) || Math.hypot(at.x - to.x, at.z - to.z) > 0.5) continue;
              [x, z] = [at.x, at.z];
              y = groundAt(x, z);
              break;
            }
          const free = freeSpot(world.spatial, x, y, z, player.radius, player.height) ?? { x: 0, z: 20.8 };
          player.teleport(free.x, y, free.z, s.yaw);
        }
        player.pitch = s.pitch;
        if (!seat && s.facing !== undefined) player.faceYaw(s.facing);
        guide.met = s.met;
        // A returning visit starts with Eva at her desk again, unless a tour was running.
        guide.setCompany(false);
        setCompanyState(false);
        if (s.tour >= 0) {
          guide.startTour(s.tour);
          setCompanyState(true);
        }
        if (s.mode !== modeRef.current) switchMode(s.mode);
        wantSound = s.sound;
        blend = 1;
        const name = meStore.get().name.trim();
        showToast(`Welcome back${name ? `, ${name}` : ""}. You are where you left off.`);
      };
      /** Back to the start screen, with the branch as it was at first. */
      const startOver = () => {
        forgetVisit();
        setLast(null);
        setStarted(false);
        startedRef.current = false;
        if (document.pointerLockElement) document.exitPointerLock();
        if (audio.enabled) setSound(audio.toggle());
        audio.stopSpeech();
        walk.stop();
        together.leave();
        askSeat(null);
        if (sail.boat) leaveBoat();
        quitCar(false);
        // The whole world back to its first morning: parked cars in their bays
        // with their first paint, traffic and boats at their moorings, people
        // at their posts, lights at the start of their cycle.
        world.city.resetWorld();
        npcs.reset();
        setPin(null);
        world.restore({ serving: world.serving, token: null, access: [] });
        setMyToken(null);
        setTokenNote(false);
        setPanel(null);
        setDocked(false);
        setToast(null);
        applySky("day", false);
        setSky("day");
        setRain(false);
        audio.setRain(false);
        switchMode("tp");
        player.teleport(0, GY, 20.8, 0);
        player.pitch = 0;
        guide.met = false;
        guide.setCompany(false);
        setCompanyState(false);
      };
      let sleepTimer = 0;
      // The visibility handlers are installed before the loop is declared. Keep
      // a reference so a hidden tab can be resumed without duplicating loops.
      let resumeLoop: (() => void) | null = null;
      const onHide = () => {
        remember();
        keys.clear();
        // requestAnimationFrame may keep firing in a background tab or PWA.
        // Stop the GPU work instead of leaving the phone rendering in secret.
        renderer.setAnimationLoop(null);
        audio.sleep(true);
        // After a longer stretch away, hand back graphics memory so the
        // phone keeps the page. (Shorter absences used to purge everything
        // at 4s, and returning then re-uploaded every texture as a
        // multi-second freeze.)
        if (LEAN && !vr.active)
          sleepTimer = window.setTimeout(() => {
            if (document.hidden && !contextGone) releaseGpu(scene, [world.sun]);
          }, 20000);
      };
      const onShow = () => {
        lastShowT = performance.now();
        window.clearTimeout(sleepTimer);
        audio.sleep(false);
        if (resumeLoop && !disposed) renderer.setAnimationLoop(resumeLoop);
        if (contextGone) rescueSoon();
      };
      const onVisibility = () => (document.hidden ? onHide() : onShow());
      const saveTimer = window.setInterval(() => {
        if (!document.hidden) remember();
      }, 3000);
      timers.push(window.setTimeout(bootWentWell, 25_000));
      document.addEventListener("visibilitychange", onVisibility);
      window.addEventListener("pagehide", remember);
      window.addEventListener("pointerup", onFirstTouch);
      window.addEventListener("keydown", onFirstTouch);

      canvas.addEventListener("pointerdown", onPointerDown);
      canvas.addEventListener("pointerup", onCanvasPointerUp);
      canvas.addEventListener("mousedown", onMouseDownDrag);
      canvas.addEventListener("wheel", onWheel, { passive: true });
      window.addEventListener("mouseup", onMouseUpDrag);
      window.addEventListener("mousemove", onMouseMove);
      canvas.addEventListener("touchstart", onTouchStart, { passive: true });
      canvas.addEventListener("touchmove", onTouchMove, { passive: true });
      canvas.addEventListener("touchend", onTouchEnd);
      canvas.addEventListener("touchcancel", onTouchEnd);
      canvas.addEventListener("webglcontextlost", onContextLost);
      canvas.addEventListener("webglcontextrestored", onContextRestored);
      window.addEventListener("keydown", onKeyDown);
      window.addEventListener("keyup", onKeyUp);
      window.addEventListener("blur", onBlur);
      window.addEventListener("resize", onResize);
      window.visualViewport?.addEventListener("resize", onResize);
      window.addEventListener("orientationchange", onOrient);
      screen.orientation?.addEventListener("change", onOrient);


      // -------- Main loop --------
      const clock = new THREE.Clock();
      const inputState: InputState = { f: 0, b: 0, l: 0, r: 0, run: false, jump: false };
      const camPosTmp = new THREE.Vector3();
      const camLookTmp = new THREE.Vector3();
      const lookMat = new THREE.Matrix4();
      const targetQuat = new THREE.Quaternion();
      const fromPos = new THREE.Vector3();
      const fromQuat = new THREE.Quaternion();
      let blend = 1;
      let lastMode: Mode = modeRef.current;
      let elapsedSim = 0;
      let lecturePage = -1;
      let fpsUiTimer = 0;
      let lastFpsShown = 60;
      let annTimer = 55;
      let chirpTimer = 5;
      let farTimer = 5;
      let gullTimer = 18;
      let staffAwayFor = 0;
      let lastTourKey = "";
      const headPos = new THREE.Vector3();
      const desPos = new THREE.Vector3();
      // Facing the help screen from a distance that fits it to the current window
      const dockAt = new THREE.Vector3();
      dockScreen = () => {
        const screen = world.helpScreen;
        const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 2;
        const short = mount.clientHeight < 500;
        const d = Math.min(2.7, Math.max((screen.height * (short ? 1.05 : compactRef.current ? 1.27 : 1.44)) / half, (screen.width * (short ? 1.9 : 1.1)) / (half * camera.aspect)));
        dockAt.copy(screen.centre).addScaledVector(screen.normal, d);
        if (short) {
          // Stand a little to the left, so the glass sits right of the question field.
          dockAt.x -= screen.normal.z * 0.42;
          dockAt.z += screen.normal.x * 0.42;
        }
        const yaw = Math.atan2(screen.normal.x, screen.normal.z);
        if (modeRef.current !== "fp") {
          undockTo.current = "tp";
          switchMode("fp");
        }
        if (document.pointerLockElement) document.exitPointerLock();
        fromPos.copy(camera.position);
        fromQuat.copy(camera.quaternion);
        blend = 0;
        lastMode = "fp";
        player.teleport(dockAt.x, 0, dockAt.z, yaw);
        // Leave room under the glass for the question field.
        const aim = screen.centre.y - (short ? 0 : 0.15);
        player.pitch = Math.atan2(aim - player.smoothEyeY, d);
        setPanel(null);
        setMenuOpen(false);
        setChatOpen(false);
        setDocked(true);
      };
      visit = (id) => {
        const h = world.hotspots.find((x) => x.id === id);
        if (!h) return;
        if (modeRef.current === "orbit" || modeRef.current === "cinematic") switchMode("tp");
        if (document.pointerLockElement) document.exitPointerLock();
        fromPos.copy(camera.position);
        fromQuat.copy(camera.quaternion);
        blend = 0;
        lastMode = modeRef.current;
        player.teleport(h.stand.x, h.floorY, h.stand.z, Math.atan2(h.stand.x - h.look.x, h.stand.z - h.look.z));
        player.pitch = 0;
        setDocked(false);
      };
      audio.onLine = (text, seconds) => {
        window.clearTimeout(captionTimer);
        setCaption(text);
        captionTimer = window.setTimeout(() => setCaption(""), seconds * 1000 + 350);
      };
      let captionTimer = 0;
      world.helpScreen.actions = {
        answer: (question) => {
          // The screen keeps its own thread of thought, separate from the chat.
          const res = askEva(question);
          screenLang = res.lang;
          return res;
        },
        takeToken: () => ({ token: world.issueToken(), serving: world.serving }),
        walkTo: (id) => {
          const h = world.hotspots.find((x) => x.id === id);
          if (!h) return;
          setDocked(false);
          actionsRef.current.walk = () => guideMeTo(h);
          actionsRef.current.walk();
        },
        onType: () => {
          if (vrActive()) showToast("Leave VR to type a question");
          else askInputRef.current?.focus();
        },
        onTap: () => audio.click(),
        onAnswer: (text) => audio.speak(text, speechTag(screenLang)),
        onPage: () => setScreenAnswer(world.helpScreen.current),
      };

      const announcements = [
        "Your attention please. Customers with a deposit slip may also go to counter two.",
        "A friendly reminder. Please keep your K Y C up to date at the customer service desk.",
        "Would you like to open a savings account on your phone? The YONO desk will help you.",
        "Lockers are open today from nine in the morning to five in the evening.",
        "A class on safe banking is running in the conference hall on the first floor. Everyone is welcome.",
        "Coffee is served in the lounge on the first floor, with a view of the sea.",
        "Please remember. The bank never asks for your PIN or your O T P.",
      ];

      const carTurn = new THREE.Euler();
      const carBefore = new THREE.Vector3();
      let lastCar = 0;
      let ticks = 0;
      let lastTick = 0;
      let fastest = Infinity;
      let drawEvery = 1;
      let idleEvery = 1;
      // Quiet-phone saver: once no finger or key has moved for a few
      // seconds, draw at about 30/s instead of the limited rate above.
      // Any touch or key restores full rate on the next frame. Tracked
      // only on LEAN devices (where the limiter runs); VR never idles.
      let lastInput = performance.now();
      const fingers = new Set<number>();
      const onInput = (e: Event) => {
        lastInput = performance.now();
        if (e instanceof PointerEvent) {
          if (e.type === "pointerdown") fingers.add(e.pointerId);
          else if (e.type !== "pointermove") fingers.delete(e.pointerId);
        }
      };
      const inputEvents = ["pointerdown", "pointermove", "pointerup", "pointercancel", "keydown"];
      if (LEAN) for (const n of inputEvents) window.addEventListener(n, onInput, true);
      const loop = (time = performance.now()) => {
        if (disposed || document.hidden) return;
        if (holdLoopShared) { lastLoopT = performance.now(); return; }
        try {
        // The start screen is fully opaque: rendering the 3D branch behind it only makes heat.
        if (!startedRef.current) {
          clock.getDelta();
          lastLoopT = performance.now();
          return;
        }
        // Phones heat up drawing at 90–144 Hz: draw every Nth refresh
        // (toward 60/s), keeping frames evenly spaced — half the frame
        // work on a 144 Hz screen, unchanged at 60 Hz. Never in VR.
        // (The old cap ban fed a false 30 fps into an Auto that resized
        // mid-session; Auto is fixed-tier now and fps is only measured.)
        if (LEAN && !vr.active) {
          const gap = time - lastTick;
          lastTick = time;
          if (gap > 4) fastest = Math.min(fastest, gap);
          if (++ticks % 120 === 0) {
            drawEvery = Math.min(4, Math.max(1, Math.round(1000 / fastest / 60)));
            idleEvery = Math.max(drawEvery, Math.round(1000 / fastest / 30));
            fastest = Infinity;
          }
          const idle = fingers.size === 0 && performance.now() - lastInput > 5000;
          if (ticks % (idle ? idleEvery : drawEvery) !== 0) return;
        }
        const dtMs = clock.getDelta() * 1000;
        {
          const nowT = performance.now();
          const wallGap = nowT - lastLoopT;
          lastLoopT = nowT;
          if (wallGap > 1500 && startedRef.current && !document.hidden && !vr.active && nowT - lastShowT > 2000) {
            const act = drive.car ? "driving" : sail.boat ? "sailing" : player.seat ? "seated" : modeRef.current;
            const backS = nowT - lastShowT < 120000 ? `${Math.round((nowT - lastShowT) / 1000)}s` : "-";
            const heap = (((performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? 0) / 1048576);
            freezeLogs.push({
              at: new Date().toLocaleTimeString(),
              after: fmtDur(elapsedSim),
              gap: fmtDur(wallGap / 1000),
              act: `${act} models:${modelsReady ? "ready" : "LOADING"} ctx:${ctxLost} back:${backS} heap:${Math.round(heap)}MB`,
            });
            if (freezeLogs.length > 15) freezeLogs = freezeLogs.slice(-15);
            saveFreezeLogs();
            freezeUiRef.current(`${freezeLogs.length} freeze${freezeLogs.length === 1 ? "" : "s"} logged · last ${fmtDur(wallGap / 1000)} (${act})`);
          }
        }
        const dt = Math.min(0.05, dtMs / 1000);
        elapsedSim += dt;
        const t = elapsedSim;
        quality.update(dtMs);
        vr.update(dt);

        frames++;
        const curMode = modeRef.current;
        if (curMode !== lastMode) {
          blend = 0;
          fromPos.copy(camera.position);
          fromQuat.copy(camera.quaternion);
          lastMode = curMode;
        }

        // World physics & characters (doors/elevators updated inside world.update)
        audio.inBranch =
          Math.abs(player.pos.x) <= 20.4 && player.pos.z >= -14.4 && player.pos.z <= 14.2 && player.pos.y >= -1 && player.pos.y <= 6.2;
        // Bird song drifts in outside the glass; near the shore it is louder and a
        // gull occasionally cries over the water.
        chirpTimer -= dt;
        if (chirpTimer <= 0) {
          chirpTimer = 3.5 + Math.random() * 7;
          if (!audio.inBranch) audio.chirp(player.pos.z > 42 || player.pos.x < -45 ? 1.25 : 0.85);
        }
        gullTimer -= dt;
        if (gullTimer <= 0) {
          gullTimer = 22 + Math.random() * 30;
          if (player.pos.x < -45) audio.cry();
        }
        // Faint song from birds far across the grounds — never inside the branch.
        farTimer -= dt;
        if (farTimer <= 0) {
          farTimer = 6 + Math.random() * 9;
          if (!audio.inBranch) audio.farChirp();
        }
        const triggers: THREE.Vector3[] = [player.pos, guide.pos, ...npcs.triggers];
        if (curMode === "cinematic") triggers.push(camera.position);

        const kf = (keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0) - (keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0);
        const kr = (keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0) - (keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0);
        const allowMove = curMode === "fp" || curMode === "tp" || (curMode === "orbit" && !!drive.car);
        inputState.f = allowMove ? Math.max(-1, Math.min(1, kf + joy.f)) : 0;
        inputState.b = allowMove ? Math.max(-1, Math.min(1, kf + joy.f)) * -1 : 0;
        // Compute signed forward/right directly to avoid double counting
        const fwd = Math.max(-1, Math.min(1, kf + joy.f - joy.b));
        const rgt = Math.max(-1, Math.min(1, kr + joy.r - joy.l));
        inputState.f = allowMove ? Math.max(0, fwd) : 0;
        inputState.b = allowMove ? Math.max(0, -fwd) : 0;
        inputState.r = allowMove ? Math.max(0, rgt) : 0;
        inputState.l = allowMove ? Math.max(0, -rgt) : 0;
        inputState.run = keys.has("ShiftLeft") || keys.has("ShiftRight") || joy.run;
        inputState.jump = allowMove && keys.has("Space");

        // Their own keys or the joystick end a walk that the map started.
        inputState.brisk = false;
        const byHand = !!(kf || kr || joy.f || joy.b || joy.l || joy.r || inputState.jump);
        if (chairs.update(dt)) showToast("There is no way to that chair from here");
        if (walk.trip) {
          if (byHand || !allowMove || dockedRef.current || vr.active || drive.car) {
            if (drive.car) showToast("Get out of the car first, then walk there");
            walk.stop();
          } else walk.update(dt, player, inputState);
        } else if (gps.active) {
          if (byHand || !allowMove || dockedRef.current || vr.active || drive.car) {
            gps.cancel();
            gpsUiRef.current(null);
          } else {
            const st = gps.update(dt, player, inputState);
            if (st === "arrived") {
              gpsUiRef.current(null);
              showToast(`Arrived at ${gps.label}.`);
            } else if (st === "blocked") {
              gpsUiRef.current(null);
              showToast("I could not find a way through — walk a little yourself, then try again.");
            }
          }
        }
        if (byHand && extraRef.current === "me") setExtra(null);
        if (dockedRef.current) {
          const walking = inputState.f || inputState.b || inputState.l || inputState.r;
          if (walking || curMode !== "fp" || vr.active || Math.hypot(player.pos.x - dockAt.x, player.pos.z - dockAt.z) > 0.8) setDocked(false);
        }
        world.helpScreen.update(dt, world.serving, dockedRef.current);

        // Update order: elevators/doors first so riders follow fresh cab Y
        carSpots.length = 0;
        drive.spots(carSpots);
        for (const v of assets.vehicles) if (v !== drive.car) carSpots.push({ x: v.root.position.x, y: v.root.position.y + v.lift, z: v.root.position.z, r: v.side });
        world.update(dt, t, triggers, carSpots);
        const around = player.space.people;
        around.length = 0;
        around.push(guide.pos);
        for (const n of npcs.npcs) around.push(n.pos);
        together.addPlaces(around);
        // A car that joined the road where someone stands: they step out of it.
        if (!drive.car) for (const c of world.city.traffic) {
          if (c.enabled && player.pos.y < c.max.y && player.pos.x > c.min.x && player.pos.x < c.max.x && player.pos.z > c.min.z && player.pos.z < c.max.z) {
            const free = freeSpot(world.spatial, player.pos.x, player.pos.y, player.pos.z, player.radius, player.height);
            if (free) player.pos.set(free.x, player.pos.y, free.z);
          }
        }
        if (vr.active && player.seat) {
          // In a headset the visitor stands on their own feet.
          const free = freeSpot(world.spatial, player.pos.x, player.pos.y, player.pos.z, player.radius, player.height);
          if (free) player.teleport(free.x, player.pos.y, free.z);
        }
        if (drive.car && (vr.active || Math.hypot(player.pos.x - drive.x, player.pos.z - drive.z) > 2 || player.seat)) quitCar(vr.active); // something put them elsewhere
        if (sail.boat) {
          // Under way: the helm moves with the boat and the boat answers the stick.
          const hands = allowMove && !dockedRef.current;
          const steerNow = hands ? inputState.r - inputState.l : 0;
          sail.update(dt, hands ? inputState.f - inputState.b : 0, steerNow, t);
          player.pos.copy(sail.helm(helmTmp));
          player.yaw += Math.atan2(Math.sin(sail.yaw - lastSailYaw), Math.cos(sail.yaw - lastSailYaw));
          lastSailYaw = sail.yaw;
          // Seated at the helm. player.update does not run while sailing, so the
          // sit pose is set here; the avatar settles by the spec's seatDrop.
          // It eases down over half a second, rides the boat's own pitch and
          // roll, and keeps a hand forward — levelling the avatar while the
          // boat rolled underneath is what made the seat look pasted on.
          boatSeat = Math.min(1, boatSeat + dt / 0.55);
          const settle = boatSeat * boatSeat * (3 - 2 * boatSeat);
          player.avatar.group.position.set(player.pos.x, player.pos.y - (sail.boat.spec.seatDrop ?? 0) * settle, player.pos.z);
          player.avatar.group.rotation.set(
            sail.boat.group.rotation.x * settle,
            Math.atan2(-Math.sin(player.yaw), -Math.cos(player.yaw)),
            sail.boat.group.rotation.z * settle,
            "YXZ"
          );
          player.avatar.arms = "hold";
          player.avatar.update("sit", performance.now() / 1000, dt, steerNow * 0.6, 0);
          audio.engine(sail.speed, hands ? Math.max(0, inputState.f) : 0);
          seaTimer += dt;
          if (seaTimer > 0.8) {
            seaTimer = 0;
            const b = sail.boat;
            for (const spot of SEA_SPOTS) {
              if (seaFound.has(spot.id) || Math.hypot(b.x - spot.x, b.z - spot.z) >= spot.r) continue;
              seaFound.add(spot.id);
              try {
                localStorage.setItem("sbi-sea-found", JSON.stringify([...seaFound]));
              } catch {
                /* memory only */
              }
              earnSea(spot.pay, spot.label);
            }
            if (sail.metres >= seaBonusAt) {
              seaBonusAt += 750;
              earnSea(150, "Fair winds — distance sailed");
            }
          }
          if (curMode === "orbit") controls.target.set(player.pos.x, player.pos.y + 1, player.pos.z);
        } else if (drive.car) {
          const hands = allowMove && !dockedRef.current;
          let push = inputState.f - inputState.b;
          let steerIn = inputState.r - inputState.l;
          let stopIn = !hands || inputState.jump;
          if (auto.active && drive.car) {
            if (hands && (Math.abs(push) > 0.08 || Math.abs(steerIn) > 0.08)) {
              auto.cancel();
              autoUiRef.current(null);
              showToast("Autopilot off — you have the wheel.");
            } else if (hands) {
              // Vehicles Autopilot must not drive into: moving traffic and
              // the other parked cars (reused spots, no per-frame allocation
              // beyond the small list itself).
              for (let i = 0; i < autoParkedSpots.length; i++) {
                autoParkedSpots[i].x = world.city.parked[i].root.position.x;
                autoParkedSpots[i].z = world.city.parked[i].root.position.z;
              }
              const autoCars: { x: number; z: number }[] = [];
              for (const c of world.city.drivers.cars) if (c.group.visible) autoCars.push(c);
              for (let i = 0; i < world.city.parked.length; i++) if (world.city.parked[i] !== drive.car) autoCars.push(autoParkedSpots[i]);
              const o = auto.update(dt, { x: drive.x, z: drive.z, yaw: drive.yaw, speed: drive.speed, waits: drive.waits, half: drive.car.half, vehicles: autoCars }, drive.car.top ?? 19);
              push = o.push;
              steerIn = o.steer;
              stopIn = o.stop;
              if (o.status === "arrived") {
                autoUiRef.current({ label: auto.label, active: false, arrived: true });
                showToast(`Arrived at ${auto.label}.`);
              } else if (o.status === "blocked") {
                autoUiRef.current(null);
                showToast("Autopilot stopped — the way is blocked. You have the wheel.");
              }
            }
          }
          const fault = drive.update(dt, { push: hands ? push : 0, steer: hands ? steerIn : 0, stop: stopIn }, around);
          const luxWheels = (drive.car.root.userData.wheels ?? null) as { front: THREE.Group[]; all: THREE.Group[]; r: number; angle: number } | null;
          if (luxWheels) {
            luxWheels.angle = (luxWheels.angle + (drive.speed * dt) / luxWheels.r) % (Math.PI * 2);
            for (const w of luxWheels.all) w.rotation.x = luxWheels.angle;
            for (const w of luxWheels.front) w.rotation.y = drive.steer * 0.9;
          }
          if (drive.car.own) world.city.roll(drive.car.root as THREE.Group, drive.speed * dt, drive.steer);
          if (fault === "red") {
            audio.beep(230, 0.35, 0.12, "triangle");
            showToast("You passed a red light. Stop before the white line when it is red.");
          } else if (fault === "side") showToast("Keep to the left side of the road");
          audio.engine(drive.speed, Math.max(0, push));
          player.ride(dt, drive);
          // The view turns with the car, and swings back behind it after a look around.
          if (Math.abs(player.yaw - lastYaw) > 1e-4) lookedAt = t;
          player.yaw += Math.atan2(Math.sin(drive.yaw - lastCar), Math.cos(drive.yaw - lastCar));
          if (t - lookedAt > 1.4 && Math.abs(drive.speed) > 1.2) {
            const off = drive.yaw + Math.PI - player.yaw;
            player.yaw += Math.atan2(Math.sin(off), Math.cos(off)) * (1 - Math.exp(-dt * 2.6));
          }
          lastYaw = player.yaw;
          if (curMode === "orbit") {
            controls.target.set(drive.x, drive.y + 1, drive.z);
            camera.position.x += drive.x - carBefore.x;
            camera.position.z += drive.z - carBefore.z;
          }
          if (drive.leaving && Math.abs(drive.speed) < 0.3) quitCar(true);
        } else if (curMode !== "orbit" && !vr.active) {
          player.update(dt, world.spatial, inputState, inTown(player.pos.x, player.pos.z) ? groundAt(player.pos.x, player.pos.z) : world.baseGround);
        }
        lastCar = drive.yaw;
        carBefore.set(drive.x, 0, drive.z);
        if (cockpit.group.visible !== (!!drive.car && curMode === "fp" && blend > 0.6)) {
          const on = !cockpit.group.visible;
          cockpit.show(on, drive.car?.paint);
          if (drive.car) drive.car.root.visible = !on;
        }
        if (cockpit.group.visible) {
          cockpit.group.position.set(drive.x, drive.y, drive.z);
          cockpit.group.rotation.set(drive.pitch, drive.yaw, drive.roll, "YXZ");
          cockpit.update(drive.steer, drive.speed, drive.car?.top ?? 22);
        }
        guide.update(dt, player.pos);
        // The crowd steps around the visitor and the guide instead of walking
        // through them; reusing the array avoids a per-frame allocation.
        crowdObstacles[0].copy(player.pos);
        crowdObstacles[1].copy(guide.pos);
        npcs.setObstacles(crowdObstacles);
        npcs.raining = skyRef.current.rain;
        guide.raining = skyRef.current.rain;
        npcs.update(dt, t, player.pos, world, world.city, vr.active ? player.pos : camera.position);
        // The conference class: Sanjay narrates each slide as it turns, so the
        // lesson is actually spoken (voice, lips and captions) while the
        // visitor is in the hall — not just gestured at in silence. Leaving
        // and returning re-narrates the slide on show; a chat with him, a
        // desk panel or Eva speaking takes precedence and pauses the lesson.
        {
          const trainer = npcs.at("trainer");
          if (trainer) {
            const inHall = Math.abs(player.pos.y - trainer.pos.y) < 2 && Math.hypot(player.pos.x - trainer.pos.x, player.pos.z - trainer.pos.z) < 9.5;
            if (!inHall) lecturePage = -1;
            else if (!talkRef.current && !deskRef.current && guide.speakingUntil <= performance.now() / 1000) {
              const page = Math.floor(t / 14) % LECTURE.length;
              if (page !== lecturePage) {
                lecturePage = page;
                const text = say(langStore.get(), LECTURE[page]);
                const seconds = audio.speak(text, speechTag(langStore.get()), VOICE_OF.trainer);
                npcs.talk(trainer, seconds, text);
              }
            }
          }
        }

        // A staff answer keeps playing after the talk panel closes. It stops when the
        // visitor walks away from that person, or clearly turns away from them.
        {
          const job = speechJobRef.current;
          if (job) {
            const person = npcs.at(job);
            const nowSec = performance.now() / 1000;
            if (!person || nowSec > speechUntilRef.current) speechJobRef.current = null;
            else {
              const dx = person.pos.x - player.pos.x;
              const dz = person.pos.z - player.pos.z;
              const dist = Math.hypot(dx, dz);
              const dy = Math.abs(person.pos.y - player.pos.y);
              let dot = 1;
              if (dist > 0.01 && curMode !== "orbit" && curMode !== "cinematic" && !vr.active) {
                dot = (-Math.sin(player.yaw) * dx - Math.cos(player.yaw) * dz) / dist;
              }
              const tooFar = dist > 3.4 || dy > 2.4;
              const turnedAway = dot < -0.25;
              staffAwayFor = tooFar || turnedAway ? staffAwayFor + dt : 0;
              if (staffAwayFor > (tooFar ? 0.2 : 0.8)) {
                audio.stopSpeech();
                person.talkUntil = 0;
                person.avatar.arms = null;
                person.avatar.silence(t);
                speechJobRef.current = null;
                staffAwayFor = 0;
              }
            }
          } else staffAwayFor = 0;
        }

        // Passing traffic: volume, height and stereo position follow each nearby car.
        if (frames % 6 === 0) {
          const pvx = drive.car ? Math.sin(drive.yaw) * drive.speed : player.vel.x;
          const pvz = drive.car ? Math.cos(drive.yaw) * drive.speed : player.vel.z;
          const rx = Math.cos(player.yaw);
          const rz = -Math.sin(player.yaw);
          const nearCars: { dist: number; speed: number; closing: number; pan: number }[] = [];
          for (const c of world.city.drivers.cars) {
            if (!c.group.visible) continue;
            const dx = c.x - player.pos.x;
            const dz = c.z - player.pos.z;
            const dist = Math.hypot(dx, dz);
            if (dist > 42 || dist < 0.01) continue;
            const cvx = Math.sin(c.yaw) * c.speed;
            const cvz = Math.cos(c.yaw) * c.speed;
            const closing = -((cvx - pvx) * dx + (cvz - pvz) * dz) / dist;
            nearCars.push({ dist, speed: c.speed, closing, pan: (dx * rx + dz * rz) / dist });
          }
          nearCars.sort((a, b) => a.dist - b.dist);
          audio.traffic(audio.inBranch ? nearCars.slice(0, 2).map((c) => ({ ...c, dist: c.dist * 3.2 })) : nearCars.slice(0, 2));
          audio.plane(world.horizon.planes.soundLevel(player.pos) * (audio.inBranch ? 0.12 : 1));
          // Surf: full at the waterline, easing away inland, hushed inside the branch.
          const shoreDist = player.pos.x - shoreX(player.pos.z);
          audio.surf(Math.max(0, Math.min(1, 1 - shoreDist / 230)) * (audio.inBranch ? 0.05 : 1));
        }

        together.update(dt, player.pos, player.yaw);
        for (const d of trafficDrivers) if (!d.posed) poseTrafficDriver(d);
        // Advance uploads' animations and keep their colliders in step.
        assets.update(dt);
        const p = player.pos;
        // Camera poses (skipped while immersive — headset pose / gyro owns the camera)
        if (!vr.active) {
        if (curMode === "fp") {
          if (drive.car) camPosTmp.set(-0.36, 1.18, 0).applyEuler(carTurn.set(drive.pitch, drive.yaw, drive.roll, "YXZ")).add(p);
          else camPosTmp.set(p.x, player.smoothEyeY, p.z);
          camera.position.copy(camPosTmp);
          if (blend >= 1) {
            camera.rotation.set(player.pitch, player.yaw, 0, "YXZ");
          } else {
            lookMat.lookAt(camPosTmp, new THREE.Vector3(camPosTmp.x - Math.sin(player.yaw) * 4, camPosTmp.y + Math.tan(player.pitch) * 4, camPosTmp.z - Math.cos(player.yaw) * 4), new THREE.Vector3(0, 1, 0));
            targetQuat.setFromRotationMatrix(lookMat);
          }
        } else if (curMode === "tp") {
          const fx = -Math.sin(player.yaw),
            fz = -Math.cos(player.yaw);
          const car = drive.car;
          headPos.set(p.x, p.y + (car ? 1.9 : player.seat ? 1.42 : 1.55), p.z);
          const mirror = mirrorRef.current;
          const back = tpDistRef.current * (car ? 1.15 + car.half * 0.2 : 1);
          if (mirror === null) desPos.set(headPos.x - fx * back, headPos.y + (car ? 0.75 : 1.05) - player.pitch * 3.0, headPos.z - fz * back);
          else {
            const d = camera.aspect < 0.8 ? 4.6 : 2.7;
            desPos.set(headPos.x - Math.sin(mirror) * d, headPos.y - 0.15, headPos.z - Math.cos(mirror) * d);
          }
          desPos.y = Math.max(desPos.y, p.y + 0.45);
          if (car) car.body.enabled = false;
          const tHit = raycastColliders(world.spatial, headPos, desPos, 0.24);
          desPos.lerpVectors(headPos, desPos, Math.max(0.1, tHit));
          // Frame-rate independent damping: the old linear factor jumped
          // with every hitch in frame time, part of the driving tremble.
          camera.position.lerp(desPos, 1 - Math.exp(-dt * 11));
          // Ensure never inside geometry after smoothing — worth the second
          // raycast only when the first one already pulled the camera in.
          if (tHit < 1) {
            const tHit2 = raycastColliders(world.spatial, headPos, camera.position, 0.2);
            if (tHit2 < 1) camera.position.lerpVectors(headPos, camera.position, Math.max(0.08, tHit2));
          }
          if (car) car.body.enabled = true;
          if (car && mirror === null) camLookTmp.set(p.x + fx * 3, p.y + 1.15 + player.pitch * 2, p.z + fz * 3);
          else if (mirror === null) camLookTmp.set(p.x + fx * 0.8, p.y + (player.seat ? 1.05 : 1.4) + player.pitch * 1.5, p.z + fz * 0.8);
          else camLookTmp.set(p.x, p.y + (player.seat ? 0.85 : 0.98), p.z);
          camera.lookAt(camLookTmp);
          targetQuat.copy(camera.quaternion);
        } else if (curMode === "cinematic") {
          const u = (t % 110) / 110;
          camCurve.getPointAt(u, camPosTmp);
          camCurve.getPointAt((u + 0.018) % 1, camLookTmp);
          camLookTmp.y = Math.max(1.1, camLookTmp.y - 0.15);
          const tHit = raycastColliders(world.spatial, camPosTmp, camLookTmp, 0.15);
          void tHit;
          camera.position.lerp(camPosTmp, Math.min(1, dt * 4 + 0.05));
          lookMat.lookAt(camera.position, camLookTmp, new THREE.Vector3(0, 1, 0));
          targetQuat.setFromRotationMatrix(lookMat);
        } else {
          controls.update();
        }

        if (blend < 1) {
          blend = Math.min(1, blend + dt / 0.6);
          const e = blend * blend * (3 - 2 * blend);
          if (curMode !== "orbit") {
            camera.position.lerpVectors(fromPos, curMode === "fp" ? camPosTmp : curMode === "tp" ? camera.position : camera.position, e);
            if (curMode === "cinematic" || curMode === "tp") {
              camera.quaternion.slerpQuaternions(fromQuat, targetQuat, e);
            } else if (curMode === "fp") {
              camera.quaternion.slerpQuaternions(fromQuat, targetQuat, e);
            }
          }
        }
        }

        // The opening: from across the street down to the visitor at the ramp.
        if (arriveRef.current >= 0) {
          arriveRef.current += dt;
          const k = arriveRef.current / ARRIVAL;
          const skip = byHand || curMode !== "tp" || mirrorRef.current !== null || vr.active || !!drive.car || player.pos.z < 14;
          if (k >= 1 || skip) {
            arriveRef.current = -1;
            blend = 0;
            fromPos.copy(camera.position);
            fromQuat.copy(camera.quaternion);
            if (k >= 1 && k < 2) blend = 1;
            camera.position.copy(desPos);
            arrivedRef.current();
          } else {
            const e = k * k * (3 - 2 * k), u = 1 - e;
            // A curve through the air with two points to bend it.
            for (const a of ["x", "y", "z"] as const) camera.position[a] = u ** 3 * FROM[a] + 3 * u * u * e * OVER[a] + 3 * u * e * e * DOWN[a] + e ** 3 * desPos[a];
            camera.lookAt(camLookTmp.lerpVectors(FRONT, camLookTmp, e * e));
          }
        }

        // Reveal the avatar only after the follow camera clears its shoulders.
        const followClearance = (camera.position.x - p.x) ** 2 + (camera.position.z - p.z) ** 2;
        player.setAvatarVisible(!vr.active && curMode === "tp" && followClearance > 0.85 ** 2);
        held.update(dt, player, camera, curMode === "fp", vr.active || curMode === "orbit" || curMode === "cinematic" || dockedRef.current || !!drive.car);
        const partner = talkRef.current && npcs.at(talkRef.current);
        if (partner && partner.pos.distanceTo(player.pos) > 7.5) setExtra(null);

        // HUD hints, labels & tour UI every presented frame: at ~15 Hz the
        // labels lagged a turning camera in visible steps. Label moves use
        // transforms (below), so per-frame updates stay off the layout path.
        if (!vr.active) {
          audio.setRainIndoors(Math.abs(camera.position.x) < 20 && camera.position.z > -14 && camera.position.z < 12);
          {
            const insideBranch = Math.abs(p.x) < 20.4 && p.z >= -14.4 && p.z <= 12.1;
            if (insideBranch !== inBranchRef.current) {
              inBranchRef.current = insideBranch;
              setInBranch(insideBranch);
            }
          }
          raycaster.setFromCamera(screenCentre, camera);
          raycaster.far = reach(4.2);
          const hits = drive.car ? [] : raycaster.intersectObjects(world.interactables, false);
          if (autoSpeedRef.current) autoSpeedRef.current.textContent = `${Math.round(Math.abs(drive.speed) * 3.6)} km/h`;
          if (driveSpeedRef.current) driveSpeedRef.current.textContent = `${Math.round(Math.abs(drive.speed) * 3.6)} km/h`;
          const goal = pinRef.current;
          if (goal) {
            const gx = goal.x - p.x, gz = goal.z - p.z;
            const far = Math.hypot(gx, gz);
            if (far < 14) {
              setPin(null);
              showToast(`You are at: ${goal.label}`);
            } else if (wayRef.current) {
              wayRef.current.style.rotate = `${((Math.atan2(-gx, -gz) - player.yaw) * -180) / Math.PI}deg`;
              wayRef.current.nextElementSibling!.textContent = far < 995 ? `${Math.round(far / 10) * 10} m` : `${(far / 1000).toFixed(1)} km`;
            }
          }
          if (asked && (asked === player.seat || seatClaim(asked) || player.pos.distanceTo(asked.pos) > 3.8 || walk.trip)) askSeat(null);
          // Out of the branch, the queue is over.
          if (world.myToken !== null && p.z > 13.5) setTokenNote(false);
          let nh = "";
          let atPlace = false;
          const aim = drive.car ? null : aimAt(raycaster.ray.origin, raycaster.ray.direction, raycaster.far, hits);
          const thing = aim || drive.car ? null : thingAt(raycaster.ray.origin, raycaster.ray.direction, hits);
          if (thing) {
            nh = thing === (held.coffee ? "coffee" : "water") && held.kind === "cup" ? "Fill your cup again" : THINGS[thing];
            atPlace = true;
          } else if (aim) nh = "seat" in aim ? (player.seat ? "Get up and sit there" : "Sit down") : "guide" in aim ? "Talk to Eva" : "person" in aim && aim.person.job ? `Talk to ${STAFF[aim.person.job].name?.[0] ?? "the staff"}` : "Say hello";
          else for (const hit of hits) {
            const h = hit.object.userData.hotspot as Hotspot | undefined;
            const d = hit.object.userData.door as Door | undefined;
            if (h) {
              nh = dockedRef.current && h.action === "screen" ? "" : h.title;
              atPlace = h.id !== "ramp" && h.id !== "facade"; // these two take in the whole front
              break;
            }
            if (d) {
              nh = world.canOpen(d) ? d.label : `${LOCKED}${d.label}`;
              break;
            }
          }
          if (!nh && player.seat) nh = "Stand up";
          if (!nh || !atPlace) {
            const car = carNear();
            if (car && !aim) nh = "Drive this car";
            const boat = !car && boatNear();
            if (boat && !aim) nh = "Sail this boat";
          }
          if (nh !== hintRef.current) {
            hintRef.current = nh;
            setHint(nh);
          }

          const w = mount.clientWidth,
            hh = mount.clientHeight;
          const proj = labelProj;
          const crowded = compactRef.current;
          const shown: { el: HTMLDivElement; d: number; x: number; y: number; w: number }[] = [];
          // Branch tags are for inside the branch: from the street they would float
          // through the glass, and inside, street tags would do the same. The toggle
          // in the menu turns every tag off for experienced visitors.
          const tagsOn = accessStore.get().labels;
          const bubbleOn = accessStore.get().bubble;
          const playerInBranch = Math.abs(p.x) <= 20.4 && p.z >= -14.4 && p.z <= 14.2 && p.y >= -1 && p.y <= 6.2;
          for (const h of world.hotspots) {
            const el = labels.get(h.id);
            if (!el) continue;
            const hInBranch = Math.abs(h.pos.x) <= 20.4 && h.pos.z >= -14.4 && h.pos.z <= 14.2 && h.floorY >= -1 && h.floorY <= 6.2;
            if (!tagsOn || hInBranch !== playerInBranch) {
              if (el.style.display !== "none") el.style.display = "none";
              continue;
            }
            const dXZ = Math.hypot(h.pos.x - p.x, h.pos.z - p.z);
            const dy = Math.abs(h.floorY - (p.y < -0.2 ? GY + 0.45 : Math.abs(p.y - 5.1) < 2 ? 5.1 : 0));
            // Standing at a place, the hint names it and tags of things behind would only cover it.
            if (dXZ > (atPlace ? 3.2 : 14) || (atPlace && h.title === nh) || dy > 3.2 || curMode === "orbit" || dockedRef.current || drive.car) {
              if (el.style.display !== "none") el.style.display = "none";
              continue;
            }
            proj.set(h.pos.x, h.floorY + 2.45, h.pos.z).project(camera);
            if (proj.z > 1 || proj.x < -1.05 || proj.x > 1.05 || proj.y < -1.05 || proj.y > 1.05) {
              if (el.style.display !== "none") el.style.display = "none";
              continue;
            }
            if (el.style.display !== "block") el.style.display = "block";
            const lx = (proj.x * 0.5 + 0.5) * w;
            const ly = (-proj.y * 0.5 + 0.5) * hh;
            el.style.transform = `translate(${lx}px, ${ly}px)`;
            el.classList.toggle("is-near", dXZ < 3.2);
            shown.push({ el, d: dXZ, x: lx, y: ly, w: h.name.length * 7 + 24 });
          }
          // Keep the nearest few labels and never let them overlap.
          {
            const kept: typeof shown = [];
            for (const l of shown.sort((a, b) => a.d - b.d)) {
              const free =
                kept.length < (crowded ? 4 : 9) &&
                l.y > (crowded ? 90 : 100) &&
                l.x - l.w / 2 > 4 &&
                l.x + l.w / 2 < w - 4 &&
                kept.every((k) => Math.abs(k.x - l.x) > (k.w + l.w) / 2 + 6 || Math.abs(k.y - l.y) > 28);
              if (free) kept.push(l);
              else if (l.el.style.display !== "none") l.el.style.display = "none";
            }
          }

          if (bubbleEl) {
            const now = performance.now() / 1000;
            // One line, shown only while it is being spoken, then gone.
            if (!dockedRef.current && bubbleOn && guide.avatar.ready && guide.speakingUntil > now && guide.lastLine) {
              proj.set(guide.pos.x, guide.pos.y + 2.5, guide.pos.z).project(camera);
              const dist = guide.pos.distanceTo(camera.position);
              if (proj.z < 1 && dist < 20) {
                if (bubbleEl.style.display !== "block") bubbleEl.style.display = "block";
                bubbleEl.style.transform = `translate(${(proj.x * 0.5 + 0.5) * w}px, ${(-proj.y * 0.5 + 0.5) * hh}px)`;
                if (bubbleEl.textContent !== guide.lastLine) bubbleEl.textContent = guide.lastLine;
              } else if (bubbleEl.style.display !== "none") bubbleEl.style.display = "none";
            } else if (bubbleEl.style.display !== "none") bubbleEl.style.display = "none";
          }

          const running = guide.mode === "tour";
          const title = running ? guide.currentTourTitle : "";
          const key = `${running}|${title}`;
          if (key !== lastTourKey) {
            lastTourKey = key;
            setTourUi({ running, title });
          }
        }

        fpsUiTimer += dtMs / 1000;
        if (fpsUiTimer > 1) {
          fpsUiTimer = 0;
          // Only re-render when the displayed number actually changes: an
          // unconditional setState here re-rendered the whole app every second.
          if (quality.fps !== lastFpsShown) {
            lastFpsShown = quality.fps;
            setFpsInfo({ fps: quality.fps });
          }
          if (assetsOpen) setPlaced(assets.summary);
        }

        annTimer -= dt;
        if (annTimer < 0) {
          annTimer = 75 + Math.random() * 40;
          if (audio.enabled) {
            audio.announce(announcements[Math.floor(Math.random() * announcements.length)]);
          }
        }

        world.horizon.update(t, camera.position);
        // Every presented frame: an every-few-frames refresh stepped every moving shadow.
        renderer.shadowMap.needsUpdate = true;
        if (!vr.render(mount.clientWidth, mount.clientHeight) && (vr.active || !effects.render(scene, camera))) renderer.render(scene, camera);
        } catch (err) {
          // One bad frame must not permanently kill the experience: report it,
          // skip the frame, and keep the loop alive.
          loopErrors.push(err instanceof Error ? err.message : String(err));
          if (loopErrors.length === 1) console.error("[SBI] render loop error:", err);
          if (loopErrors.length < 4) showToast(`Render hiccup — recovering (${loopErrors.length})`);
        }
      };
      resumeLoop = loop;
      camera.position.set(0, GY + 1.6, 22);
      camera.rotation.set(0, 0, 0);
      const savedTier = qualityStore.get();
      // A saved High stays High on phones too: QualityManager applies it with
      // phone-safe shadows, so the visitor's choice is respected (and sharp).
      quality.set(savedTier);
      // Auto graphics steps are silent: no pop-up when the tier changes.
      if (last?.now) resume(last.session);
      renderer.setAnimationLoop(loop);
      // Everything loads up front, behind the opening card, with no idle
      // waits or settling pauses: the loop does not render before Enter, so
      // every decode and shader compile lands on card time, and the session
      // itself starts with nothing left to hitch on. Enter stays disabled
      // (booting) until this finishes — with a one-minute failsafe so a hung
      // download can never strand the visitor on the card forever.
      const far = world.horizon.farTrees.load().then(() => true, () => false);
      const bootLoads = Promise.all([loadLeadPeople(), world.city.loadModels(world.horizon.nearTrees), far]).then(async ([, near, distant]) => {
        modelsReady = true;
        if (!disposed && !(near && distant)) showToast("Detailed cars and trees could not load. Simple ones are shown.");
        // Street models landed (or not): re-pose the traffic drivers on
        // whichever steering wheels the cars ended up with.
        for (const d of trafficDrivers) d.posed = false;
        // Warm the graphics pipeline now the scene is complete: shader
        // compiles and texture uploads happen here, not on the first frames.
        // Sliced, and the synchronous full compile is skipped entirely if
        // the visitor already entered via the failsafe: landing that lump
        // during play was a multi-second freeze of its own.
        if (disposed) return;
        if (!startedRef.current) {
          try {
            await renderer.compileAsync(scene, camera);
            bootWarmed = true;
          } catch {
            /* whatever remains compiles on its first frame */
          }
        }
        if (disposed) return;
        try {
          const seen = new Set<THREE.Texture>();
          const textures: THREE.Texture[] = [];
          scene.traverse((o) => {
            const mat = (o as THREE.Mesh).material;
            for (const m of Array.isArray(mat) ? mat : mat ? [mat] : []) {
              for (const v of Object.values(m as unknown as Record<string, unknown>)) {
                if (v instanceof THREE.Texture && !seen.has(v)) {
                  seen.add(v);
                  textures.push(v);
                }
              }
            }
          });
          for (let i = 0; i < textures.length; i += 12) {
            if (disposed) return;
            for (const t of textures.slice(i, i + 12)) renderer.initTexture(t);
            await new Promise<void>((r) => window.setTimeout(r, 0));
          }
        } catch {
          /* warm-up only; first frames upload as usual */
        }
      });
      const enableBoot = () => { if (!disposed) setBooting(false); };
      void Promise.race([
        bootLoads,
        new Promise<void>((resolve) => { window.setTimeout(resolve, 60_000); }),
      ]).then(enableBoot, enableBoot);

      // Cleanup of resources and listeners on unmount
      const cleanup = () => {
        if (disposed) return;
        disposed = true;
        renderer.setAnimationLoop(null);
        vr.dispose();
        for (const tm of timers) clearTimeout(tm);
        window.clearInterval(saveTimer);
        window.clearTimeout(rescue);
        window.clearTimeout(sleepTimer);
        document.removeEventListener("visibilitychange", onVisibility);
        window.removeEventListener("pagehide", remember);
        for (const n of inputEvents) window.removeEventListener(n, onInput, true);
        window.removeEventListener("pointerup", onFirstTouch);
        window.removeEventListener("keydown", onFirstTouch);
        canvas.removeEventListener("pointerdown", onPointerDown);
        canvas.removeEventListener("pointerup", onCanvasPointerUp);
        canvas.removeEventListener("mousedown", onMouseDownDrag);
        canvas.removeEventListener("wheel", onWheel);
        window.removeEventListener("mouseup", onMouseUpDrag);
        window.removeEventListener("mousemove", onMouseMove);
        canvas.removeEventListener("touchstart", onTouchStart);
        canvas.removeEventListener("touchmove", onTouchMove);
        canvas.removeEventListener("touchend", onTouchEnd);
        canvas.removeEventListener("touchcancel", onTouchEnd);
        canvas.removeEventListener("webglcontextlost", onContextLost);
        canvas.removeEventListener("webglcontextrestored", onContextRestored);
        window.removeEventListener("keydown", onKeyDown);
        window.removeEventListener("keyup", onKeyUp);
        window.removeEventListener("blur", onBlur);
        window.removeEventListener("resize", onResize);
        window.visualViewport?.removeEventListener("resize", onResize);
        window.removeEventListener("orientationchange", onOrient);
        screen.orientation?.removeEventListener("change", onOrient);
        controls.dispose();
        audio.stopSpeech();
        guide.dispose();
        together.dispose();
        held.dispose();
        cockpit.dispose();
        people.dispose();
        assets.dispose();
        scene.traverse((ob) => {
          const m = ob as THREE.Mesh;
          if (m.isMesh && m.geometry) m.geometry.dispose();
          void m.userData;
        });
        world.city.dispose();
        world.horizon.dispose();
        world.facade.dispose();
        effects.dispose();
        reflection.dispose();
        world.helpScreen.dispose();
        world.mats.dispose();
        disposePropCaches();
        envRT.dispose();
        pmrem.dispose();
        renderer.dispose();
        if (renderer.domElement.parentNode === mount) mount.removeChild(renderer.domElement);
        labelsEl.innerHTML = "";
        G.current = null;
      };
      return cleanup;
    } catch (err) {
      console.error(err);
      setBootError(err instanceof Error ? err.message : "Unable to initialise 3D engine.");
      setStarted(false);
      setBooting(false);
      return undefined;
    }
  }, []);

  // Detect headset (WebXR) support once the engine exists
  useEffect(() => {
    const g = G.current;
    if (!g) return;
    let alive = true;
    g.vr.vrSupported().then((s) => {
      if (alive) setVrAvail(s);
    });
    return () => {
      alive = false;
    };
  }, [started]);

  // Poll lift status 4x/sec only while Lift Panel is open
  useEffect(() => {
    if (!liftOpen) return;
    const id = setInterval(() => setLiftTick((n) => n + 1), 250);
    return () => clearInterval(id);
  }, [liftOpen]);
  void liftTick;

  /** `back` continues an earlier visit instead of starting at the front of the branch. */
  const enter = (back = false) => {
    // The cinematic drop plays everywhere (see below). Only a reduced-motion
    // preference lands the visitor directly.
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setStarted(true);
    if (invited) setExtra("visit");
    const g = G.current;
    if (!g) return;
    // Audio and the on-device AI start a beat after the transition overlay
    // has painted: neither is needed for the first frame, and neither may
    // delay it. (The crowd is already loaded — boot fetched everyone up
    // front — so Enter itself has no decoding left to do.)
    const kickThings = () => {
      if (G.current !== g) return;
      g.audio.ensure();
      if (!g.audio.enabled) {
        g.audio.toggle();
        setSound(true);
      }
      if (aiStore.get().mode === "device") void device.load();
    };
    if (back && last) {
      kickThings();
      g.resume(last.session);
      setDesk(last.session.desk);
      return;
    }
    // "Brace yourself" beat: the overlay paints with the click, and behind it
    // the loop presents its first frames — shadow pass, effects targets and
    // the HUD mount all happen out of sight instead of as a blank hitch after
    // Enter. The drop starts as the overlay fades, so what follows is the
    // descent itself, not a freeze-then-jump.
    // Fresh entries get the full feature-tour brace (one tip for 2s, then
    // two tips for 4s, then the automatic drop) with graphics warming up
    // behind it; invited/calm land quickly, as before.
    const braceMs = invited || calm ? 980 : 6000;
    setBraceMs(braceMs);
    setBracing(true);
    window.setTimeout(kickThings, 60);
    // Behind the brace (fresh entries only — the short invited/calm brace
    // has no room for it): warm up graphics at the visitor's own tier now,
    // while the overlay is opaque — compile every material under the
    // settings the drop will use and render the descent's viewpoints once.
    // Deadline-bounded (no tier switching, no full-size High renders), so
    // the loop is released well before the drop and the timings never slip.
    if (braceMs > 2000) {
      window.setTimeout(() => {
        if (G.current !== g) return;
        void warmEntryShared?.(performance.now() + braceMs - 1800);
      }, 120);
    }
    window.setTimeout(() => { if (G.current === g) setBracing(false); }, braceMs);
    const begin = () => {
      if (G.current !== g) return;
      arrivedRef.current = () => {};
      showToast(
        isTouchDevice
          ? "Walk up the ramp to the entrance. Eva, your guide, sits at her desk by the door — tap the chat button to call her."
          : "Walk up the ramp to the entrance. Eva, your guide, sits at her desk by the door — press G to call her."
      );
    };
    if (invited || calm) window.setTimeout(begin, 700);
    else {
      arrivedRef.current = begin;
      window.setTimeout(() => { if (G.current === g) arriveRef.current = 0; }, braceMs - 400);
    }
  };

  // A visit that simply goes on needs the parts that "enter" would have started.
  useEffect(() => {
    if (!last?.now) return;
    if (invited) setExtra("visit");
    if (aiStore.get().mode === "device") void device.load();
  }, []);

  useEffect(() => {
    if (G.current) G.current.audio.announcements = settings.calls;
  }, [settings.calls, booting]);

  const setCompany = (on: boolean) => {
    G.current?.guide.setCompany(on);
    setCompanyState(on);
  };
  const setSkyTo = (time: SkyTime, rainy: boolean) => {
    const g = G.current;
    if (!g) return;
    setSky(time);
    setRain(rainy);
    g.applySky(time, rainy);
    g.audio.setRain(rainy);
    g.vr.refreshMenu({ day: time === "day" ? "Go to sunset" : time === "sunset" ? "Go to night" : "Go to day" });
  };
  const toggleDay = () => setSkyTo(sky === "day" ? "sunset" : sky === "sunset" ? "night" : "day", rain);

  const toggleSound = () => {
    const g = G.current;
    if (!g) return;
    const on = g.audio.toggle();
    setSound(on);
    g.vr.refreshMenu({ audio: on ? "Sound is on" : "Sound is off" });
  };

  /** Goes to the marked place at once, with the car if they are in one. */
  const goPinned = () => {
    const to = pinRef.current;
    if (!to || !G.current) return;
    // Driving: Autopilot takes the wheel. On foot: walk there without touching the controls.
    if (G.current.drive.car) G.current.autopilotTo(to.x, to.z, to.label);
    else G.current.walkGps(to.x, to.z, to.label);
    if (compact) setExtra(null);
  };
  const goLobby = () => {
    const g = G.current;
    if (!g) return;
    g.player.teleport(0, 0, 9.6, 0);
    showToast("You are in the entrance lobby");
  };

  const startTourFromUi = () => {
    const g = G.current;
    if (!g) return;
    g.guide.startTour();
    setCompanyState(true);
    pushMsg({ from: "guide", text: "Guided tour started! Walk with me — say 'Join Guide' anytime if you want to catch up instantly." });
  };

  const toggleMic = (onText: (text: string) => void = sendChat) => {
    if (!SRClass) return;
    const g = G.current;
    if (listening) {
      setListening(false);
      return;
    }
    try {
      const rec = new SRClass();
      rec.lang = speechTag(langStore.get());
      rec.interimResults = false;
      rec.continuous = false;
      setListening(true);
      rec.onresult = (e) => {
        const txt = e.results[0]?.[0]?.transcript;
        if (txt) onText(txt);
      };
      rec.onend = () => setListening(false);
      rec.onerror = () => {
        setListening(false);
        showToast("Voice capture unavailable (check microphone permission) — you can type in chat.");
      };
      rec.start();
      void g;
    } catch {
      setListening(false);
      showToast("Voice input couldn't start — type your question instead.");
    }
  };

  // Virtual joystick: React handlers so the pad works however many times the
  // HUD mounts. The imperative listeners in the engine effect ran before this
  // element existed (it renders only after "Enter the Branch"), which left the
  // navigation pad permanently dead.
  const joyPointer = useRef<number | null>(null);
  const joystickMove = (clientX: number, clientY: number) => {
    const g = G.current;
    const el = joyRef.current;
    const knob = knobRef.current;
    if (!g || !el || !knob) return;
    const r = el.getBoundingClientRect();
    let dx = clientX - (r.left + r.width / 2);
    let dy = clientY - (r.top + r.height / 2);
    const maxR = Math.max(1, r.width * 0.36);
    const len = Math.hypot(dx, dy);
    if (len > maxR) {
      dx = (dx / len) * maxR;
      dy = (dy / len) * maxR;
    }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    g.joy.r = Math.max(0, dx / maxR);
    g.joy.l = Math.max(0, -dx / maxR);
    g.joy.f = Math.max(0, -dy / maxR);
    g.joy.b = Math.max(0, dy / maxR);
  };
  const joystickReset = () => {
    const g = G.current;
    if (knobRef.current) knobRef.current.style.transform = "translate(0px, 0px)";
    if (g) g.joy.f = g.joy.b = g.joy.l = g.joy.r = 0;
  };

  // Conversations survive a reload; a storage failure just falls back to memory.
  useEffect(() => {
    saveChatState(chat);
  }, [chat]);

  const addAssetFiles = async (files: FileList | File[]): Promise<void> => {
    const g = G.current;
    if (!g) return;
    setAssetBusy(true);
    try {
      for (const file of Array.from(files)) await g.assets.addFile(file);
      setPlaced(g.assets.summary);
      setSelectedAsset(g.assets.selected);
      setAssetScale(g.assets.scaleOf());
    } finally {
      setAssetBusy(false);
    }
  };

  const callLiftHere = (liftId: number) => {
    const g = G.current;
    if (!g) return;
    const fl = g.player.pos.y > 2.5 ? 1 : 0;
    g.world.elevators.callTo(liftId, fl);
    g.audio.doorChime();
    showToast(`Lift ${liftId + 1} is coming to your floor. Step in when the doors open.`);
  };

  const guideMeTo = (h: Hotspot) => {
    const g = G.current;
    if (!g) return;
    if (h.area && !g.world.hasAccess(h.area)) {
      g.world.grant(h.area);
      showToast(`Guide arranged permission for you to visit ${h.title}`);
    }
    g.guide.escortTo(h.stand, h.look);
    setCompanyState(true);
    setPanel(null);
    showToast(`Eva is walking to ${h.title}. Follow her.`);
  };

  const liftsForPanel = G.current ? G.current.world.elevators.cars : [];
  const liftBarData = liftsForPanel.map((c) => ({
    id: c.id,
    name: c.name,
    floorTxt: Math.abs(c.y - 0) < 0.2 ? "G" : Math.abs(c.y - 5.1) < 0.2 ? "1" : `${c.y.toFixed(1)}m`,
    moving: c.state === "moving",
    state: c.state,
  }));
  void liftBarData;

  /** Opens a practice activity. From a list it also takes the visitor to the right place. */
  const openDesk = (d: Desk, travel = false) => {
    setExtra(null);
    setPanel(null);
    setMenuOpen(false);
    setChatOpen(false);
    setLiftOpen(false);
    setAssetsOpen(false);
    setHelpOpen(false);
    setDocked(false);
    if (document.pointerLockElement) document.exitPointerLock();
    const place = DESKS[d].place;
    if (travel && place) G.current?.visit(place);
    setDesk(d);
  };
  const openExtra = (what: Extra) => {
    openOnly(null);
    setDocked(false);
    setDesk(null);
    if (document.pointerLockElement) document.exitPointerLock();
    setExtra(what);
  };
  /** Walks to a point without Eva. A refusal is explained on the map, or in a notice. */
  const walkTo = (to: { id?: string; label: string; goal: THREE.Vector3; look?: THREE.Vector3 }): void => {
    const g = G.current;
    if (!g) return;
    setDocked(false);
    setPanel(null);
    if (modeRef.current !== "fp" && modeRef.current !== "tp") switchMode("tp");
    const no = g.walk.start(g.player, to);
    if (!no) {
      setTrip({ id: to.id, label: to.label });
      setMapNote(null);
      setDesk(null);
      if (compact) openOnly(null);
      if (compact || extraRef.current !== "map") setExtra(null);
      return;
    }
    const area = no === "blocked" ? undefined : no.requiredAccess;
    const text = no === "blocked" ? tr("There is no way to that spot.", "उस जगह तक रास्ता नहीं है।", "त्या जागेकडे जायला वाट नाही.") : tr("This room is private. Eva can ask for permission.", "यह कमरा निजी है। ईवा अनुमति ले सकती है।", "ही खोली खासगी आहे. ईवा परवानगी घेऊ शकते.");
    if (extraRef.current !== "map") return showToast(text);
    setMapNote({
      text,
      ...(area && {
        action: {
          label: tr("Ask for permission and go", "अनुमति लेकर जाएँ", "परवानगी घेऊन जा"),
          run: () => {
            g.world.grant(area);
            walkTo(to);
          },
        },
      }),
    });
  };
  /** Walks to a named place, facing it. */
  const walkToPlace = (id: string) => {
    const h = G.current?.world.hotspots.find((x) => x.id === id);
    if (!h) return;
    const p = PLACES.find((x) => x.id === id);
    walkTo({ id, label: p ? tr(...p.name) : h.name, goal: h.stand, look: h.look });
  };
  const walkToSpot = (x: number, y: number, z: number) => {
    const g = G.current;
    if (!g) return;
    const goal = new THREE.Vector3(x, y, z);
    if (g.walk.standable(goal)) walkTo({ label: tr("the spot you marked", "चुनी हुई जगह", "निवडलेली जागा"), goal });
    else setMapNote({ text: tr("You cannot stand there. Tap free floor or a place.", "वहाँ खड़े नहीं हो सकते। खाली फ़र्श या किसी जगह पर दबाएँ।", "तिथे उभे राहता येत नाही. मोकळ्या जागेवर किंवा ठिकाणावर दाबा.") });
  };
  const stopWalking = () => G.current?.walk.stop();
  /** Starts a talk with someone who works at a place. */
  const talkAt = (job: Job, place: string) => {
    const g = G.current;
    const who = g?.npcs.at(job);
    if (!g || !who) return;
    if (who.pos.distanceTo(g.player.pos) > 6) g.visit(place);
    setTalkTo(job);
    openExtra("talk");
  };
  /** A member of staff says a line, with their own voice and hands. */
  const staffSays = (text: string) => {
    const g = G.current;
    const who = talkTo && g?.npcs.at(talkTo);
    if (!g || !who) return;
    const seconds = g.audio.speak(text, speechTag(detectLang(text, langStore.get())), VOICE_OF[talkTo]);
    speechJobRef.current = talkTo;
    speechUntilRef.current = performance.now() / 1000 + seconds;
    g.npcs.talk(who, seconds, text);
  };
  const goToFriend = (id: string) => {
    const g = G.current;
    const at = visit?.placeOf(id);
    if (!g || !at) return;
    // Stand in front of them, face to face, unless something is in the way.
    const ahead = new THREE.Vector3(Math.sin(at.yaw), 0, Math.cos(at.yaw));
    const chest = at.pos.clone().setY(at.pos.y + 1.1);
    const reach = 1.5 * Math.min(1, raycastColliders(g.world.spatial, chest, chest.clone().addScaledVector(ahead, 1.5), 0.3));
    g.player.teleport(at.pos.x + ahead.x * reach, at.pos.y, at.pos.z + ahead.z * reach, at.yaw);
    g.player.pitch = 0;
    if (modeRef.current !== "fp" && modeRef.current !== "tp") switchMode("tp");
    if (compact) setExtra(null);
  };
  const bankBranch: Branch = {
    serving,
    takeToken: () => G.current?.world.issueToken() ?? 0,
    callNow: () => G.current?.world.callToken(),
    visit: (id) => G.current?.visit(id),
    speak: (text, voice = "teller") => void G.current?.audio.speak(text, speechTag(langStore.get()), voice),
    beep: (kind) => {
      const a = G.current?.audio;
      if (kind === "key") a?.click();
      else if (kind === "ok") a?.doorChime();
      else if (kind === "no") a?.beep(220, 0.22, 0.1, "triangle");
      else {
        a?.beep(740, 0.5, 0.09);
        window.setTimeout(() => a?.beep(880, 0.5, 0.09), 550);
      }
    },
    open: (d) => openDesk(d, true),
  };

  const visitCode = useSyncExternalStore(visit?.subscribe ?? NO_SUBSCRIBE, () => visit?.get().code ?? null);
  const aiMode = useSaved(aiStore).mode;

  actionsRef.current = {
    day: toggleDay,
    sound: toggleSound,
    lobby: goLobby,
    tour: startTourFromUi,
    exit: () => G.current?.vr.exitImmersive(),
    atm: () => openDesk("atm"),
    talk: () => openOnly("chat"),
    practice: () => (deskRef.current ? setDesk(null) : openDesk("hub")),
    map: () => (extraRef.current === "map" ? setExtra(null) : openExtra("map")),
    staff: () => openExtra("talk"),
    leaflets: () => openExtra("leaflets"),
    forms: () => openExtra("slip"),
  };

  // The avatar in the branch follows the choice, and friends are told a moment later.
  useEffect(() => {
    G.current?.player.become(me.look);
    const id = window.setTimeout(() => G.current?.together.get().code && G.current.together.rename(me), 500);
    return () => window.clearTimeout(id);
  }, [me]);
  // While choosing, the camera looks at the avatar from the front.
  useEffect(() => {
    const g = G.current;
    if (extra !== "me" || !g) return;
    const before = modeRef.current;
    const pitch = g.player.pitch;
    const facing = g.player.facingYaw;
    if (before !== "tp") switchMode("tp");
    g.walk.stop();
    g.player.pitch = 0;
    if (!g.player.seat) g.player.faceYaw(Math.atan2(-Math.sin(g.player.yaw), -Math.cos(g.player.yaw)));
    mirrorRef.current = g.player.seat ? g.player.seat.rotY + Math.PI : g.player.yaw;
    return () => {
      if (mirrorRef.current !== null && !g.player.seat) g.player.yaw = mirrorRef.current;
      mirrorRef.current = null;
      if (!g.player.seat) g.player.faceYaw(facing);
      g.player.pitch = pitch;
      if (before !== "tp" && modeRef.current === "tp") switchMode(before);
    };
  }, [extra === "me", booting]);
  // Paper in the hand is held up while it is being read.
  useEffect(() => {
    G.current?.held.read((extra === "leaflets" && !!leaflet) || (extra === "slip" && !!slip));
  }, [extra, leaflet, slip]);
  useEffect(() => {
    if (extra !== "map") setMapNote(null);
    // Closing a panel does not cut a spoken answer off. Staff answers stop when the
    // visitor walks or turns away (see the render loop); Eva finishes her sentence.
  }, [extra]);
  const [live] = useState(() => (): MapLive | null => {
    const g = G.current;
    if (!g) return null;
    const friends: THREE.Vector3[] = [];
    g.together.addPlaces(friends);
    return { me: { x: g.player.pos.x, y: g.player.pos.y, z: g.player.pos.z, yaw: g.player.yaw }, eva: g.guide.pos, friends, route: (f) => g.walk.routeOn(f), cars: g.world.city.drivers.cars.filter((c) => c.group.visible), parked: g.world.city.parked.filter((v) => v !== g.drive.car).map((v) => v.root.position), pin: pinRef.current };
  });

  // Keep the scene centred in the part of the window that the practice panel leaves free.
  useEffect(() => {
    const cam = G.current?.camera;
    if (!cam) return;
    if ((!desk && !extra) || immersive) return cam.clearViewOffset();
    const fit = () => {
      // Size the frustum from the canvas itself: after a rotation the window
      // and the canvas settle at different moments, and a frustum larger than
      // the canvas renders an empty (black) picture.
      const el = G.current?.renderer.domElement;
      const w = el?.clientWidth || window.innerWidth;
      const h = el?.clientHeight || window.innerHeight;
      if (w < 2 || h < 2) return;
      if (!compact) cam.setViewOffset(w, h, 221, 0, w, h);
      else if (landscape) cam.setViewOffset(w, h, Math.min(440, w * 0.58) / 2, 0, w, h);
      else cam.setViewOffset(w, h, 0, h * (extra === "me" ? 0.22 : 0.36), w, h);
    };
    fit();
    const later = () => window.setTimeout(fit, 200);
    window.addEventListener("resize", fit);
    window.addEventListener("orientationchange", later);
    return () => {
      window.removeEventListener("resize", fit);
      window.removeEventListener("orientationchange", later);
    };
  }, [desk, extra, compact, landscape, immersive]);

  // Keep the newest message in view.
  useEffect(() => {
    const el = chatLogRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, chatOpen, draft]);

  /** On a phone one sheet is open at a time. */
  const openOnly = (what: "menu" | "chat" | "lift" | "models" | "help" | null) => {
    setMenuOpen(what === "menu");
    setChatOpen(what === "chat");
    setLiftOpen(what === "lift");
    setAssetsOpen(what === "models");
    setHelpOpen(what === "help");
    setPanel(null);
    if (what) {
      setDocked(false);
      setExtra(null);
      setDesk(null);
    }
  };
  const toggleMenu = () => {
    if (panelRecentlyClosed()) return;
    openOnly(menuOpen ? null : "menu");
  };
  const sheetOpen = compact && (menuOpen || chatOpen || liftOpen || assetsOpen || helpOpen || !!panel || !!desk || !!extra);
  // A side sheet in landscape leaves the joystick thumb free.
  const showSticks = isTouchDevice && !docked && (!sheetOpen || landscape);
  // The car detail panel belongs to the current drive.
  useEffect(() => {
    if (!driving) setCarDetailOpen(false);
  }, [driving]);
  // Tap (not drag) outside an open sheet closes it, like a sheet in any app:
  // the ✕ stays, but nobody has to hunt for it. A drag that starts outside —
  // looking around past the sheet — never closes it, and the closing tap is
  // kept from also using whatever the visitor tapped behind the sheet.
  // On a phone every sheet follows this; on a computer only the menu family
  // does, so chat, practice and map panels stay put while the scene is used.
  useEffect(() => {
    const menuFamily = menuOpen || liftOpen || assetsOpen || helpOpen || !!panel;
    const phoneSheets = compact && (chatOpen || !!desk || !!extra);
    const detail = carDetailOpen && !!driving;
    if (!menuFamily && !phoneSheets && !detail) return;
    const INSIDE = ".hud-panel, .desk, .hud-top, .bar, .hud-status, .hud-side, .driving-bar, .hud-hint, .hud-stick, .hud-actions, .tesla, .ask-bar, .mini-map";
    let start: { x: number; y: number; t: number } | null = null;
    const inside = (e: Event) => e.target instanceof HTMLElement && !!e.target.closest(INSIDE);
    const closeSheets = () => {
      if (menuFamily) {
        setMenuOpen(false);
        setLiftOpen(false);
        setAssetsOpen(false);
        setHelpOpen(false);
        setPanel(null);
      }
      if (phoneSheets) {
        setChatOpen(false);
        setDesk(null);
        setExtra(null);
      }
      if (detail) setCarDetailOpen(false);
      stampPanelClosed();
    };
    const tapOutside = (x: number, y: number): boolean => {
      if (!start) return false;
      const moved = Math.hypot(x - start.x, y - start.y);
      const heldMs = performance.now() - start.t;
      start = null;
      return moved <= 10 && heldMs <= 600;
    };
    const down = (e: PointerEvent) => {
      // A second finger (pinch) cancels the pending tap.
      start = !e.isPrimary || inside(e) ? null : { x: e.clientX, y: e.clientY, t: performance.now() };
    };
    const up = (e: PointerEvent) => {
      if (inside(e)) {
        start = null;
        return;
      }
      if (!tapOutside(e.clientX, e.clientY)) return;
      e.preventDefault();
      e.stopPropagation();
      closeSheets();
    };
    const tEnd = (e: TouchEvent) => {
      const t = e.changedTouches[0];
      if (!t || inside(e) || !tapOutside(t.clientX, t.clientY)) return;
      e.preventDefault();
      e.stopPropagation();
      closeSheets();
    };
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("touchend", tEnd, true);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("touchend", tEnd, true);
    };
  }, [menuOpen, chatOpen, liftOpen, assetsOpen, helpOpen, panel, desk, extra, compact, carDetailOpen, driving]);
  const restricted = hint.startsWith(LOCKED);
  const hintName = restricted ? hint.slice(LOCKED.length) : hint;
  const joinGuide = () => {
    const g = G.current;
    if (!g) return;
    const gp = g.guide.pos;
    const free = freeSpot(g.world.spatial, gp.x + 1.4, gp.y, gp.z + 0.8, 0.32, 1.74, gp) ?? gp;
    g.player.teleport(free.x, gp.y, free.z, Math.atan2(free.x - gp.x, free.z - gp.z));
    showToast("You are next to Eva");
  };
  const luxCar = (() => { const c = driving ? G.current?.drive.car : undefined; return c?.luxury ? c : null; })();
  const drivingCar = driving ? G.current?.drive.car ?? undefined : undefined;
  const carName = driving ? G.current?.drive.car?.name ?? "" : "";
  // No background High rehearsal on menu open: switching tiers to warm up
  // resizes the WebGL canvas, and a resized canvas clears to black until
  // the next presented frame — with the loop held for the compile, the
  // first menu tap read as "whole screen black" for seconds (then again
  // when the tier switched back). A saved High tier warms behind the
  // brace at entry instead (its own size from the start, no resizing);
  // a deliberate High tap applies deferred and compiles on demand.

  const statusPills = (
    <>
      {tokenNote && myToken != null && !docked && (
        <div className="hud-pill pointer-events-auto !pr-1.5">
          <Icon name="ticket" solid className="h-5 w-5 shrink-0 text-link" />
          <span>
            {tr("Your token", "आपका टोकन", "तुमचे टोकन")} <b className="font-semibold">T-{String(myToken).padStart(3, "0")}</b>. {tr("Serving", "अभी", "सध्या")} T-{String(serving).padStart(3, "0")}
          </span>
          <button className="icon-btn" aria-label={tr("Close", "बंद करें", "बंद करा")} onClick={() => setTokenNote(false)}><Icon name="close" /></button>
        </div>
      )}
      {seatAsk && (
        <div role="alertdialog" aria-label={tr("Sit on this chair?", "इस कुर्सी पर बैठें?", "या खुर्चीवर बसायचे?")} className="hud-pill pointer-events-auto !pr-1.5">
          <Icon name="seat" solid className="h-5 w-5 shrink-0 text-link" />
          <span className="min-w-0">{seatAsk === "move" ? tr("Get up and sit there?", "उठकर वहाँ बैठें?", "उठून तिथे बसायचे?") : tr("Sit on this chair?", "इस कुर्सी पर बैठें?", "या खुर्चीवर बसायचे?")}</span>
          <button className="btn btn-sm btn-go" title="Key E" onClick={() => G.current?.sitAsked()}>{tr("Sit", "बैठें", "बसा")}</button>
          <button className="icon-btn" aria-label={tr("Not now", "अभी नहीं", "आता नको")} onClick={() => G.current?.dropSeat()}><Icon name="close" /></button>
        </div>
      )}

      {gpsUi && !docked && extra !== "map" && (
        <div className="hud-pill pointer-events-auto !pr-1.5">
          <Icon name="walk" solid className="h-5 w-5 shrink-0 text-link" />
          <span className="min-w-0 truncate">{tr(`Walking to ${gpsUi.label}`, `${gpsUi.label} की ओर चल रहे हैं`, `${gpsUi.label} कडे चालत आहे`)}</span>
          <button className="btn btn-sm" onClick={() => G.current?.cancelAuto()}>{tr("Stop", "रुकें", "थांबा")}</button>
        </div>
      )}
      {trip && extra !== "map" && (
        <div className="hud-pill pointer-events-auto !pr-1.5">
          <Icon name="walk" solid className="h-5 w-5 shrink-0 text-link" />
          <span className="min-w-0 truncate">Walking to {trip.label}</span>
          <button className="btn btn-sm" onClick={stopWalking}>Stop</button>
        </div>
      )}
      {held && !docked && !extra && !desk && (
        <div className="hud-pill hud-held pointer-events-auto !pr-1.5">
          <Icon name={held.kind === "cup" ? "water" : held.kind === "leaflet" ? "leaflet" : "form"} solid className="h-5 w-5 shrink-0 text-link" />
          <span className="min-w-0 truncate">
            {held.kind === "cup" ? `${held.coffee ? "Coffee" : "Water"}, ${held.sips} ${held.sips === 1 ? "sip" : "sips"} left` : held.kind === "leaflet" ? LEAFLETS.find((l) => l.id === leaflet)?.title[0] ?? "Leaflet" : `Slip for ₹${slip?.amount.toLocaleString("en-IN") ?? ""}`}
          </span>
          <button className="btn btn-sm btn-go" title="Key F" onClick={() => G.current?.useHeld()}>{held.kind === "cup" ? "Drink" : "Read"}</button>
          {held.kind !== "slip" && <button className="icon-btn" aria-label="Put it away" title="Put it away" onClick={() => { setLeaflet(null); G.current?.held.putAway(); }}><Icon name="close" /></button>}
        </div>
      )}
    </>
  );

  return (
    <div className={`relative h-dvh w-screen overflow-hidden bg-[#0a0e1a] font-sans text-ink ${sky === "night" && started ? "is-night" : ""} ${access.large ? "large-text" : ""}`}>
      <div
        ref={mountRef}
        className="absolute inset-0"
        onDragOver={(e) => {
          e.preventDefault();
        }}
        onDrop={(e) => {
          e.preventDefault();
          if (e.dataTransfer?.files?.length) void addAssetFiles(e.dataTransfer.files);
        }}
      />
      <div ref={labelsRef} className="pointer-events-none absolute inset-0 overflow-hidden" />

      {started && !immersive && (
        <>
          {compact ? (
            <div className="hud-top absolute inset-x-0 top-0 z-20 flex items-center gap-1.5">
              <div className="glass flex h-11 min-w-0 items-center gap-2 rounded-full pl-1.5 pr-3.5">
                <SbiLogo className="h-8 w-8 shrink-0" />
                <div className="min-w-0 leading-tight">
                  <div className="truncate text-sm font-semibold">SBI Metaverse</div>
                  <div className="truncate text-[11px] text-ink-2">{MODE_NAMES[mode]}</div>
                </div>
              </div>
              <div className="flex-1" />
              <div className="glass bar !gap-1.5 !rounded-full !p-1.5">
                {inBranch && (
                  <>
                    <RoundButton icon="pin" label={access.labels ? "Hide place name tags" : "Show place name tags"} active={access.labels} onClick={() => setAccess("labels")} />
                    <RoundButton icon="eye" label={access.bubble ? "Hide Eva's floating text" : "Show Eva's floating text"} active={access.bubble} onClick={() => setAccess("bubble")} />
                  </>
                )}
                <RoundButton icon="map" label="Map" active={extra === "map"} onClick={() => actionsRef.current.map()} />
                <RoundButton icon="chat" label="Chat with the guide" active={chatOpen} onClick={() => { if (!panelRecentlyClosed()) openOnly(chatOpen ? null : "chat"); }} />
                <RoundButton icon="more" label="Menu" active={menuOpen} onClick={toggleMenu} />
              </div>
            </div>
          ) : (
            <>
              <div className="glass absolute left-3 top-3 z-20 flex h-12 items-center gap-2.5 rounded-2xl pl-2 pr-4">
                <SbiLogo className="h-8 w-8 shrink-0" />
                <span className="text-[17px] font-semibold">SBI Metaverse</span>
              </div>

              <div className="glass bar absolute right-3 top-3 z-20" role="toolbar" aria-label="Activities">
                <button className={`tool tool-go ${desk ? "is-on" : ""}`} aria-pressed={!!desk} onClick={() => actionsRef.current.practice()} title="Missions, counter, ATM and loans (key B)">
                  <Icon name="practice" solid /> Practice banking
                </button>
                <Tool icon="chat" label="Ask Eva" on={chatOpen} title="Chat with the guide (key G)" onClick={() => { if (panelRecentlyClosed()) return; setDesk(null); setChatOpen((v) => !v); }} />
                <Tool icon="users" label="Visit together" on={extra === "visit" || !!visitCode} title="Walk around with friends" onClick={() => (extra === "visit" ? setExtra(null) : openExtra("visit"))} />
                <Tool icon="map" label="Map" on={extra === "map"} title="See both floors and walk to a place (key M)" onClick={() => actionsRef.current.map()} />
                <Tool icon="shirt" label="My avatar" on={extra === "me"} title="Choose your person, clothes and name" onClick={() => (extra === "me" ? setExtra(null) : openExtra("me"))} />
                <span className="mx-1 h-6 w-px shrink-0 bg-line" aria-hidden="true" />
                <button className="tool !px-2.5" aria-label={sound ? "Turn sound off" : "Turn sound on"} title={sound ? "Turn sound off" : "Turn sound on"} onClick={toggleSound}>
                  <Icon name={sound ? "sound" : "mute"} />
                </button>
                {inBranch && (
                  <>
                    <button className={`tool !px-2.5 ${access.labels ? "is-on" : ""}`} aria-label="Place name tags" aria-pressed={access.labels} title="Floating place name tags" onClick={() => setAccess("labels")}>
                      <Icon name="pin" />
                    </button>
                    <button className={`tool !px-2.5 ${access.bubble ? "is-on" : ""}`} aria-label="Eva's floating text" aria-pressed={access.bubble} title="Words floating above Eva while she speaks" onClick={() => setAccess("bubble")}>
                      <Icon name="eye" />
                    </button>
                  </>
                )}
                <span className="mx-1 h-6 w-px shrink-0 bg-line" aria-hidden="true" />
                <button className={`tool !px-2.5 ${menuOpen ? "is-on" : ""}`} aria-label="Menu" aria-expanded={menuOpen} title="Everything else: tour, lifts, time of day, VR, settings" onClick={toggleMenu}>
                  <Icon name="more" />
                </button>
              </div>

              {!access.simple && !docked && !driving && (
                <div className="glass bar views absolute bottom-3 left-1/2 z-20 -translate-x-1/2" role="group" aria-label="View mode">
                  <span className="flex items-center px-2.5 text-sm font-semibold text-ink-2" aria-hidden="true">View mode</span>
                  {VIEWS.map((v, i) => (
                    <button key={v.mode} className={`tool ${mode === v.mode ? "is-on" : ""}`} aria-pressed={mode === v.mode} aria-label={v.label} title={`${v.note} (key ${i + 1})`} onClick={() => switchMode(v.mode)}>
                      <Icon name={v.icon} solid={mode === v.mode} />
                      <span>{v.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </>
          )}

      {drivingCar && carDetailOpen && !docked && (
        <div className="tesla" role="group" aria-label={tr("Car details", "कार विवरण", "कार तपशील")}>
          <div className="tesla-head">
            <Icon name="wheel" solid className={`h-5 w-5 shrink-0 ${luxCar ? "text-[#e6bd28]" : "text-[#8fd0ff]"}`} />
            <span className="tesla-name">{drivingCar.name}</span>
            <span ref={autoSpeedRef} className="tesla-speed">0 km/h</span>
            <button className="icon-btn shrink-0" aria-label={tr("Close car details", "कार विवरण बंद करें", "कार तपशील बंद करा")} onPointerDown={(e) => { e.preventDefault(); stampPanelClosed(); setCarDetailOpen(false); }} onClick={() => setCarDetailOpen(false)}><Icon name="close" /></button>
          </div>
          <div className="tesla-body">
            {luxCar?.blurb && <p className="tesla-blurb">{tr(...luxCar.blurb)}</p>}
            <div className="tesla-specs">
              <span>{Math.round((drivingCar.top ?? 19) * 3.6)} km/h top</span>
              {luxCar && <span>0–100 · {((27.8 / (luxCar.accel ?? 4.4)) * 1.25).toFixed(1)}s</span>}
              <span>{tr("Autopilot", "ऑटोपायलट", "ऑटोपायलट")}</span>
            </div>
              {autoUi?.active ? (
                <div className="tesla-auto">
                  <span className="min-w-0 flex-1 truncate">{tr("Autopilot to", "ऑटोपायलट:", "ऑटोपायलट:")} {autoUi.label}</span>
                  <button className="btn btn-sm" onClick={() => G.current?.cancelAuto()}>{tr("Take over", "कमरा लें", "ताबा घ्या")}</button>
                </div>
              ) : autoUi?.arrived ? (
                <p className="tesla-done">
                  {tr(`Arrived at ${autoUi.label}.`, `${autoUi.label} पहुँच गए।`, `${autoUi.label} येथे पोहोचलात.`)}{" "}
                  <button className="btn btn-sm" onClick={() => setAutoUi(null)}>{tr("Drive myself", "खुद चलाएँ", "स्वतः चालवा")}</button>
                </p>
              ) : (
                <>
                  <p className="tesla-hint">{tr("Autopilot to…", "ऑटोपायलट से जाएँ…", "ऑटोपायलटने जा…")}</p>
                  <div className="tesla-dests">
                    {pin && pinRef.current && (
                      <button className="btn btn-sm btn-go" onClick={() => pinRef.current && G.current?.autopilotTo(pinRef.current.x, pinRef.current.z, pinRef.current.label)}>
                        {pin}
                      </button>
                    )}
                    {SIGHTS.map((sg) => (
                      <button key={sg.id} className="btn btn-sm" onClick={() => G.current?.autopilotTo(sg.at[0], sg.at[1], tr(...sg.name))}>
                        {tr(...sg.name)}
                      </button>
                    ))}
                  </div>
                </>
              )}
              {luxCar && (luxCar.root.userData.paintMat || luxCar.root.userData.repaint) && (
                <button className="btn btn-sm tesla-paint" onClick={() => G.current?.repaintLuxury()}>
                  <Icon name="shuffle" className="h-4 w-4" /> {tr("Change paint", "रंग बदलें", "रंग बदला")}
                </button>
              )}
              <p className="tesla-note">{tr("Touch the stick or a key to take the wheel yourself.", "स्टिक छूते ही नियंत्रण आपके हाथ में।", "स्टिक दाबताच नियंत्रण तुमच्याकडे.")}</p>
          </div>
        </div>
      )}
          <div className={`hud-side pointer-events-none absolute z-20 flex-col items-start gap-2 ${compact && (desk || extra) && landscape ? "hidden" : "flex"}`}>
            {tourUi.running && (
              <div className="glass pointer-events-auto flex w-full items-center gap-1.5 rounded-2xl py-1.5 pl-3.5 pr-1.5">
                <Icon name="flag" solid className="h-5 w-5 shrink-0 text-link" />
                <div className="min-w-0 flex-1 truncate text-[15px] font-medium">{tourUi.title}</div>
                <button onClick={joinGuide} title="Go to Eva at once" className="btn btn-sm">Join</button>
                <button onClick={() => G.current?.guide.nextStop()} title="Go to the next stop" className="btn btn-sm btn-go">Next</button>
                <button onClick={() => { G.current?.guide.stopTour(); setCompanyState(false); }} aria-label="Stop tour" title="Stop tour" className="icon-btn">
                  <Icon name="close" />
                </button>
              </div>
            )}
            {statusPills}
          </div>

          <div ref={(el) => { setStatusNode(el); }} className={`hud-status pointer-events-none absolute left-1/2 z-20 -translate-x-1/2 flex-col items-center gap-2 ${compact && (desk || extra) && landscape ? "hidden" : "flex"}`}>
            {pin && !docked && extra !== "map" && (
              <div className="hud-pill pointer-events-auto !pr-1.5">
                <span ref={wayRef} className="pin-arrow text-link"><Icon name="arrow" solid className="h-5 w-5" /></span>
                <b className="speed !min-w-0 !text-[14px]" />
                <span className="min-w-0 truncate">{pin}</span>
                <button className="icon-btn" aria-label={tr("Clear the destination", "मंज़िल हटाएँ", "ठिकाण काढा")} onClick={() => setPin(null)}><Icon name="close" /></button>
              </div>
            )}
            {toast && <div role="status" className="hud-toast">{toast}</div>}
            {peopleStatus !== "ready" && !toast && !docked && !desk && (
              <div role="status" className="hud-pill pointer-events-auto">
                {peopleStatus === "loading" ? "Loading people…" : "Some people could not load."}
                {peopleStatus === "partial" && <button className="font-semibold text-link" onClick={loadPeople}>Retry</button>}
              </div>
            )}
          </div>

            {driving && !docked && (
              <div className="driving-bar glass" role="group" aria-label={tr("Driving", "गाड़ी चलाना", "गाडी चालवणे")}>
                <Icon name="wheel" solid className="h-5 w-5 shrink-0 text-link" />
                <span className="min-w-0 max-w-[130px] truncate font-semibold">{carName}</span>
                <span className="mx-0.5 h-5 w-px shrink-0 bg-line" aria-hidden="true" />
          <span ref={driveSpeedRef} className="shrink-0 font-semibold text-[#ffcf4d] tabular-nums">0 km/h</span>
          {drivingCar && (
            <button className="icon-btn !h-8 !w-8 shrink-0" aria-label={carDetailOpen ? tr("Close car details", "कार विवरण बंद करें", "कार तपशील बंद करा") : tr("Car details", "कार विवरण", "कार तपशील")} aria-expanded={carDetailOpen} onClick={() => setCarDetailOpen((v) => !v)}>
              <Icon name="next" className={`h-4 w-4 transition-transform ${carDetailOpen ? "rotate-90" : ""}`} />
            </button>
          )}
                {aboard && <span className="speed">₹{seaEarned.toLocaleString("en-IN")}</span>}
                {!isTouchDevice && <button className="btn btn-sm" title="Key H" onClick={() => G.current?.honk()}>{tr("Horn", "हॉर्न", "हॉर्न")}</button>}
                <button className="btn btn-sm btn-go shrink-0" title="Key E" onClick={() => G.current?.leaveCar()}><Icon name="car" solid className="h-[18px] w-[18px]" />{tr("Get out", "बाहर निकलें", "बाहेर पडा")}</button>
              </div>
            )}


          {/* What the visitor is looking at */}
          {hint && !sheetOpen && !docked && !desk && (
            <button onClick={() => G.current?.interact()} className={`hud-hint glass absolute z-20 flex items-center gap-2.5 rounded-2xl py-2 pl-3 pr-4 text-[15px] font-medium ${compact ? "active:scale-95" : "pointer-events-none"}`}>
              {restricted ? <Icon name="lock" solid className="h-5 w-5 shrink-0 text-ink-2" /> : compact || isTouchDevice ? <Icon name="tap" solid className="h-5 w-5 shrink-0 text-link" /> : <kbd>E</kbd>}
              <span className="truncate">{hintName}</span>
              {restricted && <span className="shrink-0 text-ink-2">Restricted</span>}
            </button>
          )}
          {!access.simple && !docked && !chatOpen && mode !== "orbit" && mode !== "cinematic" && extra !== "map" && G.current && (
            <MiniMap plans={G.current.plans} city={G.current.city} live={live} onOpen={() => openExtra("map")} />
          )}
          {!compact && !isTouchDevice && showKeys && !docked && !chatOpen && !desk && (
            <div className={`glass pointer-events-none absolute left-3 z-20 flex h-12 items-center gap-4 "bottom-[68px]" rounded-2xl px-3.5 text-sm text-ink-2`}>
              <span className="flex items-center gap-1"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> {driving ? "drive" : "walk"}</span>
              <span className="hidden items-center gap-1.5 lg:flex"><kbd>{driving ? "Space" : "Shift"}</kbd> {driving ? "brake" : "run"}</span>
              <span className="hidden items-center gap-1.5 xl:flex"><kbd>E</kbd> {driving ? "get out" : "use"}</span>
              <span className="hidden items-center gap-1.5 xl:flex"><kbd>H</kbd> {driving ? "horn" : "wave"}</span>
            </div>
          )}

          {/* Touch joystick & actions */}
          {showSticks && (mode === "fp" || mode === "tp" || (mode === "orbit" && driving)) && (
            <>
              <div
                ref={joyRef}
                aria-label="Move"
                className="hud-stick absolute z-20 flex h-[124px] w-[124px] touch-none items-center justify-center rounded-full"
                onPointerDown={(e) => {
                  // Claim the pointer so dragging works even when the finger
                  // slides off the pad; stop the canvas from also treating it
                  // as a look/interact gesture.
                  e.preventDefault();
                  e.stopPropagation();
                  joyPointer.current = e.pointerId;
                  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                  joystickMove(e.clientX, e.clientY);
                }}
                onPointerMove={(e) => {
                  if (joyPointer.current !== e.pointerId) return;
                  joystickMove(e.clientX, e.clientY);
                }}
                onPointerUp={(e) => {
                  if (joyPointer.current !== e.pointerId) return;
                  joyPointer.current = null;
                  joystickReset();
                }}
                onPointerCancel={() => {
                  joyPointer.current = null;
                  joystickReset();
                }}
              >
                <div ref={knobRef} className="hud-knob h-12 w-12 rounded-full" />
                <span className="stick-tick n" aria-hidden="true" />
                <span className="stick-tick e" aria-hidden="true" />
                <span className="stick-tick s" aria-hidden="true" />
                <span className="stick-tick w" aria-hidden="true" />
              </div>
              {!sheetOpen && driving && (
                <div className="hud-actions absolute z-20 flex flex-col items-center gap-3">
                  <TouchAction icon="speaker" label="Horn" onPress={() => G.current?.honk()} />
                  <TouchAction icon="brake" label="Brake" big onPress={() => G.current?.keys.add("Space")} onRelease={() => G.current?.keys.delete("Space")} />
                </div>
              )}
              {!sheetOpen && !driving && (
                <div className="hud-actions absolute z-20 flex items-end gap-3">
 <div className="flex flex-col items-center gap-3">
                    <TouchAction icon="wave" label="Wave" onPress={() => G.current?.wave()} />
                    <TouchAction icon="jump" label="Jump" onPress={() => G.current?.keys.add("Space")} onRelease={() => G.current?.keys.delete("Space")} />
                  </div>
                  <div className="flex flex-col items-center gap-3">
                    <TouchAction
                      icon="run"
                      label="Run"
                      lit={running}
                      onPress={() => {
                        const on = !running;
                        setRunning(on);
                        if (G.current) G.current.joy.run = on;
                      }}
                    />
                    <TouchAction icon="tap" label="Interact" big lit={!!hint && !restricted} onPress={() => G.current?.interact()} />
                  </div>
                </div>
              )}
            </>
          )}

          {menuOpen && (
            <MobileMenu
              short={!compact}
              freezeNote={freezeNote}
              mode={mode}
              sky={sky}
              rain={rain}
              sound={sound}
              headset={!!vrAvail}
              onMode={(m) => {
                switchMode(m);
                openOnly(null);
              }}
              onSky={(t) => setSkyTo(t, rain)}
              onRain={() => setSkyTo(sky, !rain)}
              onSound={toggleSound}
              calls={settings.calls}
              onCalls={() => {
                settingsStore.set((s) => ({ ...s, calls: !s.calls || !sound }));
                if (!sound) toggleSound();
              }}
              company={company}
              onCompany={() => setCompany(!company)}
              onStartOver={() => {
                openOnly(null);
                G.current?.startOver();
              }}
              onPractice={() => openDesk("hub")}
              onTogether={() => openExtra("visit")}
              onAvatar={() => openExtra("me")}
              onMap={() => openExtra("map")}
              simple={access.simple}
              onTour={() => {
                openOnly(null);
                startTourFromUi();
              }}
              onScreen={() => {
                openOnly(null);
                G.current?.dockScreen();
              }}
              onLift={() => openOnly("lift")}
              onModels={() => openOnly("models")}
              onPhoneVr={() => {
                openOnly(null);
                void G.current?.vr.startStereo360();
              }}
              onHeadset={() => {
                openOnly(null);
                void G.current?.vr.enterVR();
              }}
              onHelp={() => openOnly("help")}
              quality={quality}
              onQuality={(v) => {
                qualityStore.set(v);
                if (chooseTierShared) chooseTierShared(v);
                else G.current?.quality.set(v);
              }}
              onClose={() => openOnly(null)}
            />
          )}

          {docked && (
            <AskBar
              answer={screenAnswer}
              listening={listening}
              onMic={SR_SUPPORTED ? () => toggleMic((q) => G.current?.world.helpScreen.ask(q)) : undefined}
              onAsk={(q) => G.current?.world.helpScreen.ask(q)}
              onClose={() => setDocked(false)}
              inputRef={askInputRef}
            />
          )}

          {extra === "ai" && <AiPanel onClose={() => setExtra(null)} />}
          {extra === "me" && <AvatarPanel onClose={() => setExtra(null)} />}
          {extra === "map" && G.current && (
            <BranchMap plans={G.current.plans} city={G.current.city} onPin={setPin} onGo={goPinned} live={live} driving={!!driving} going={trip} note={mapNote} onPlace={(p: Place) => walkToPlace(p.id)} onSpot={walkToSpot} onStop={stopWalking} onClose={() => setExtra(null)} />
          )}
          {extra === "talk" && talkTo && (
            <TalkPanel
              key={talkTo}
              job={talkTo}
              speak={staffSays}
              ask={(q) => G.current?.ask(q) ?? { text: "" }}
              onWalk={walkToPlace}
              onDesk={(d) => openDesk(d)}
              onDone={() => {
                const g = G.current;
                if (g?.held.kind === "slip") g.held.putAway();
                bankBranch.beep("ok");
              }}
              onClose={() => setExtra(null)}
            />
          )}
          {extra === "leaflets" && (
            <LeafletPanel
              open={leaflet}
              onTake={(l) => {
                G.current?.audio.paper();
                G.current?.held.take("leaflet", leafletCover(l, langStore.get()));
                setLeaflet(l.id);
              }}
              onPutBack={() => {
                G.current?.held.putAway();
                setLeaflet(null);
              }}
              onWalk={walkToPlace}
              onClose={() => setExtra(null)}
            />
          )}
          {extra === "slip" && (
            <SlipPanel
              beep={bankBranch.beep}
              onReady={(s) => G.current?.held.take("slip", slipPaper(s))}
              onTear={() => {
                G.current?.audio.paper();
                if (G.current?.held.kind === "slip") G.current.held.putAway();
              }}
              onWalk={walkToPlace}
              onClose={() => setExtra(null)}
            />
          )}
          {extra === "visit" && visit && (
            <VisitPanel
              visit={visit}
              invited={invited}
              onGoTo={goToFriend}
              onAvatar={() => openExtra("me")}
              onClose={() => {
                setExtra(null);
                setInvited(null);
              }}
            />
          )}

          {/* Hotspot detail card */}
          {panel && (
            <div className="hud-panel at-corner absolute z-30">
              <div className="mb-1 flex items-start justify-between gap-2">
                <h3 className="panel-title pt-1.5">{panel.title}</h3>
                <CloseButton onClick={() => setPanel(null)} label="Close details" />
              </div>
              <p className="mb-4 text-[15px] leading-relaxed text-ink-2">{panel.body}</p>
              {panel.area && !G.current?.world.hasAccess(panel.area) && (
                <div className="mb-4 flex items-start gap-2 rounded-xl bg-warn-soft px-3 py-2.5 text-sm text-warn">
                  <Icon name="lock" solid className="mt-0.5 h-[18px] w-[18px] shrink-0" />
                  You need permission here. Join the guided tour or let Eva take you.
                </div>
              )}
              <div className="grid gap-2">
                {(panel.id === "water" || panel.id === "coffee" || panel.id === "forms" || panel.id === "leaflets") && (
                  <button onClick={() => G.current?.use(panel.id as Thing)} className="btn btn-go">{THINGS[panel.id as Thing]}</button>
                )}
                {jobAt(panel.id) && (
                  <button onClick={() => talkAt(jobAt(panel.id)!, panel.id)} className="btn">
                    <Icon name="chat" /> {tr(`Talk to ${STAFF[jobAt(panel.id)!].name?.[0] ?? "the staff"}`, `${STAFF[jobAt(panel.id)!].name?.[1] ?? "कर्मचारी"} से बात करें`, `${STAFF[jobAt(panel.id)!].name?.[2] ?? "कर्मचाऱ्यां"}शी बोला`)}
                  </button>
                )}
                {deskAt(panel.id) && (
                  <button onClick={() => openDesk(deskAt(panel.id)!, true)} className="btn btn-go">
                    {tr(...DESKS[deskAt(panel.id)!].button)}
                  </button>
                )}
                {panel.action === "token" && (
                  <button onClick={() => G.current?.world.issueToken()} className={`btn ${deskAt(panel.id) ? "" : "btn-go"}`}>
                    <Icon name="ticket" /> Get a token
                  </button>
                )}
                {panel.action === "lift" && (
                  <button onClick={() => { callLiftHere(0); callLiftHere(1); setLiftOpen(true); }} className="btn btn-go">
                    <Icon name="lift" /> Call the lift here
                  </button>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <button onClick={() => guideMeTo(panel)} className="btn !px-2 !text-[15px]">Walk me there</button>
                  <button
                    onClick={() => {
                      setChatOpen(true);
                      sendChat(`Tell me about ${panel.title}`);
                    }}
                    className="btn !px-2 !text-[15px]"
                  >
                    Ask Eva
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Lift Panel */}
          {liftOpen && G.current && (
            <div className="hud-panel at-centre absolute z-30">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="panel-title">Lifts</h2>
                <CloseButton onClick={() => setLiftOpen(false)} label="Close lift panel" />
              </div>
              <div className="space-y-4">
                {[0, 1].map((i) => {
                  const car = G.current!.world.elevators.cars[i];
                  const inCar = car && G.current!.world.elevators.isInsideCar(i, G.current!.player.pos);
                  const send = (floor: 0 | 1) => {
                    G.current?.world.elevators.selectFloor(i, floor);
                    G.current?.audio.click();
                  };
                  return (
                    <div key={i}>
                      <div className="mb-2 flex items-baseline justify-between">
                        <span className="text-base font-medium">{car.name}</span>
                        <span className="text-sm text-ink-2">
                          {car.state === "moving" ? "Moving" : Math.abs(car.y) < 0.2 ? "Ground floor" : Math.abs(car.y - 5.1) < 0.2 ? "First floor" : "Between floors"}
                        </span>
                      </div>
                      <div className="grid grid-cols-[1fr_auto_auto] gap-2">
                        <button onClick={() => callLiftHere(i)} className={`btn btn-sm !min-h-11 ${inCar ? "" : "btn-go"}`}>Call to my floor</button>
                        <button onClick={() => send(0)} aria-label="Ground floor" title={inCar ? "Ride to the ground floor" : "Send the lift to the ground floor"} className={`btn btn-sm !min-h-11 !min-w-11 ${inCar ? "btn-go" : ""}`}>G</button>
                        <button onClick={() => send(1)} aria-label="First floor" title={inCar ? "Ride to the first floor" : "Send the lift to the first floor"} className={`btn btn-sm !min-h-11 !min-w-11 ${inCar ? "btn-go" : ""}`}>1</button>
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="mt-4 text-sm leading-snug text-ink-2">Walk in, then choose G or 1. The doors stay open while someone stands in them.</p>
            </div>
          )}

          {/* AI Guide chat */}
          {chatOpen && (
            <div className="hud-panel hud-chat absolute z-30">
              <div className="flex items-center gap-3 px-4 pb-2 pt-3">
                <img src="./art/eva.jpg" alt="" width={44} height={44} className="h-11 w-11 shrink-0 rounded-full" />
                <div className="min-w-0 flex-1 leading-tight">
                  <h2 className="text-[19px] font-semibold leading-tight">{tr("Eva", "ईवा", "ईवा")}</h2>
                  <p className="truncate text-sm text-ink-2">{tr("Your branch guide", "आपकी शाखा गाइड", "तुमची शाखा गाइड")}</p>
                </div>
                <LangPicker />
                <CloseButton onClick={() => setChatOpen(false)} label="Close chat" />
              </div>

              {/* Conversation switcher: each thread keeps its own messages and guide topic. */}
              <div className="flex items-center gap-1.5 px-4 pb-2">
                <label className="sr-only" htmlFor="chat-thread-select">Conversation</label>
                <select
                  id="chat-thread-select"
                  data-chat-active={chat.active}
                  data-thread-count={chat.threads.length}
                  value={chat.active}
                  onChange={(e) => switchThread(e.target.value)}
                  title="Switch conversation. Each one keeps its own history."
                  className="select flex-1"
                >
                  {chat.threads.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title} ({t.messages.length})
                    </option>
                  ))}
                </select>
                <button onClick={startNewThread} title="Start a new conversation" className="btn btn-sm !min-h-[38px]">
                  <Icon name="plus" className="h-4 w-4" /> New
                </button>
                {chat.threads.length > 1 && (
                  <button onClick={() => deleteThread(chat.active)} title="Delete this conversation" aria-label="Delete this conversation" className="icon-btn">
                    <Icon name="trash" />
                  </button>
                )}
              </div>
              <div className="chat-extra flex gap-2 border-b border-line px-4 pb-3">
                {tourUi.running ? (
                  <button onClick={() => { G.current?.guide.stopTour(); setCompanyState(false); }} className="btn btn-sm flex-1">
                    <Icon name="stop" className="h-4 w-4" /> {tr("Stop tour", "टूर रोकें", "टूर थांबवा")}
                  </button>
                ) : (
                  <button onClick={startTourFromUi} className="btn btn-sm flex-1">
                    <Icon name="flag" className="h-4 w-4" /> {tr("Start guided tour", "गाइड के साथ घूमें", "गाइडसोबत फिरा")}
                  </button>
                )}
                <button onClick={() => openExtra("ai")} className="btn btn-sm flex-1">
                  <Icon name="cpu" className="h-4 w-4" /> {aiMode === "off" ? tr("Use real AI", "असली AI चालू करें", "खरे AI सुरू करा") : tr("AI is on", "AI चालू है", "AI सुरू आहे")}
                </button>
              </div>
              {/* The topic the guide follows up on, for screen readers and the tests. */}
              <span className="sr-only" data-chat-context={chatThread.context}>{chatThread.context || "nothing discussed yet"}</span>
              <div ref={chatLogRef} className="chat-log flex-1 space-y-2.5 overflow-y-auto px-4 py-3">
                {messages.map((m, i) => (
                  <div key={i} className={`flex flex-col ${m.from === "you" ? "items-end" : "items-start"}`}>
                    <div className={`max-w-[90%] rounded-[18px] px-3.5 py-2 text-[15px] leading-snug ${m.from === "you" ? "rounded-br-md bg-accent text-on-accent" : "rounded-bl-md bg-fill"}`}>
                      {m.text}
                    </div>
                    {m.ai && <span className="mt-1 text-[13px] text-ink-2">{tr("AI answer. Check anything important with the bank.", "AI का उत्तर। ज़रूरी बात बैंक से जाँचें।", "AI चे उत्तर. महत्त्वाची गोष्ट बँकेकडून तपासा.")}</span>}
                    {m.actionHotspot && (
                      <button
                        onClick={() => {
                          const h = G.current?.world.hotspots.find((x) => x.id === m.actionHotspot);
                          if (h) guideMeTo(h);
                        }}
                        className="mt-1.5 inline-flex items-center gap-1.5 rounded-xl bg-soft px-3 py-1.5 text-sm font-medium text-link"
                      >
                        <Icon name="walk" className="h-[18px] w-[18px]" /> {tr("Walk me there", "मुझे वहाँ ले चलें", "मला तिथे घेऊन चला")}
                      </button>
                    )}
                    {m.desk && m.desk in DESKS && (
                      <button onClick={() => openDesk(m.desk as Desk, true)} className="btn btn-go btn-sm mt-1.5">
                        {tr(...DESKS[m.desk as Desk].button)}
                      </button>
                    )}
                  </div>
                ))}
                {draft?.thread === chat.active && (
                  <div role="status" className="max-w-[90%] rounded-[18px] rounded-bl-md bg-fill px-3.5 py-2 text-[15px] leading-snug">
                    {draft.text || tr("Eva is thinking…", "ईवा सोच रही है…", "ईवा विचार करत आहे…")}
                  </div>
                )}
              </div>
              <div className="chat-topics flex flex-wrap gap-1.5 px-4 pb-2.5 pt-1">
                {CHIPS.map((c) => say(langStore.get(), c)).map((q) => (
                  <button key={q} onClick={() => sendChat(q)} className="rounded-full border border-line px-3 py-1 text-sm hover:bg-fill">
                    {q}
                  </button>
                ))}
              </div>
              <form
                className="flex gap-1.5 px-3 pb-3 pt-1"
                onSubmit={(e) => {
                  e.preventDefault();
                  const el = e.currentTarget.elements.namedItem("chatq") as HTMLInputElement;
                  if (el.value.trim()) {
                    sendChat(el.value.trim());
                    el.value = "";
                  }
                  // Hand the keyboard back to the scene: otherwise W/A/S/D keep
                  // typing into this field and G cannot close the chat.
                  el.blur();
                }}
              >
                <input
                  name="chatq"
                  onKeyDown={(e) => {
                    if (e.key === "Escape") (e.target as HTMLInputElement).blur();
                  }}
                  placeholder={tr(...((SR_SUPPORTED ? ["Type or speak…", "लिखें या बोलें…", "लिहा किंवा बोला…"] : ["Ask Eva anything…", "गाइड से कुछ भी पूछें…", "गाइडला काहीही विचारा…"]) as Line))}
                  autoComplete="off"
                  className="field flex-1"
                />
                {SR_SUPPORTED && (
                  <button type="button" onClick={() => toggleMic()} title="Voice input" aria-label={listening ? "Stop listening" : "Voice input"} className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${listening ? "animate-pulse bg-[#c92a20] text-white" : "bg-fill hover:bg-fill-2"}`}>
                    <Icon name={listening ? "stop" : "mic"} />
                  </button>
                )}
                <button type="submit" aria-label="Send" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent text-on-accent">
                  <Icon name="send" />
                </button>
              </form>
            </div>
          )}

          {/* Help and settings */}
          {helpOpen && (
            <div className="hud-panel at-right absolute z-40 text-[15px]">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="panel-title">Help and settings</h2>
                <CloseButton onClick={() => setHelpOpen(false)} label="Close help" />
              </div>
              <div className="space-y-3.5">
                <label className="flex items-center justify-between gap-4">
                  <span>Camera sensitivity</span>
                  <input
                    className="w-36"
                    type="range"
                    min={0.3}
                    max={2.5}
                    step={0.1}
                    value={settings.look}
                    onChange={(e) => settingsStore.set((s) => ({ ...s, look: Number(e.target.value) }))}
                  />
                </label>
                <div className="flex items-center justify-between gap-2">
                  <span>Language for Eva and practice</span>
                  <LangPicker />
                </div>
                {(
                  [
                    ["large", "Larger text"],
                    ["captions", "Captions for speech"],
                    ["simple", "Simple mode with fewer buttons"],
                    ["labels", "Place name tags"],
                    ["bubble", "Eva's floating text above her"],
                  ] as const
                ).map(([k, label]) => (
                  <label key={k} className="flex cursor-pointer items-center justify-between gap-2">
                    <span>{label}</span>
                    <input type="checkbox" checked={access[k]} onChange={() => setAccess(k)} className="switch" />
                  </label>
                ))}
                <p className="text-sm text-ink-2">Graphics quality is at the top of the main menu now, where it is easy to reach.</p>
                <div className="flex items-center justify-between text-ink-2">
                  <span>Speed now</span>
                  <span className="tabular-nums">{fpsInfo.fps} frames a second</span>
                </div>
              </div>
              <h3 className="mb-2 mt-6 text-[17px] font-semibold">How to</h3>
              <dl className="space-y-2.5 leading-snug [&_dd]:text-ink-2 [&_dt]:font-medium">
                {!isTouchDevice && (
                  <div>
                    <dt>Walk</dt>
                    <dd>Click the scene to look around with the mouse. <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> walk, <kbd>Shift</kbd> runs, <kbd>Space</kbd> jumps and <kbd>E</kbd> uses what you look at.</dd>
                  </div>
                )}
                <div>
                  <dt>Sit and greet</dt>
                  <dd>{isTouchDevice ? "Tap" : "Click"} a free chair, sofa or bench and confirm to sit down. Walk to stand up. {isTouchDevice ? "Tap" : "Click"} a person to say hello{isTouchDevice ? ", or use the hand button to wave." : <>, or press <kbd>H</kbd> to wave.</>}</dd>
                </div>
                <div>
                  <dt>Eva, your guide</dt>
                  <dd>Eva sits at her own desk by the entrance. Open the chat and ask anything, or tell her “come with me” and she will walk to you; “wait here” sends her back to her desk. In the customer areas she waits outside private rooms.</dd>
                </div>
                {isTouchDevice && (
                  <div>
                    <dt>Walk</dt>
                    <dd>Move with the left thumb and drag the view with the right. Pinch to zoom.</dd>
                  </div>
                )}
                <div>
                  <dt>Views</dt>
                  {isTouchDevice ? (
                    <dd>The menu has four: walk, see your avatar, watch a film of the branch, or circle it from outside.</dd>
                  ) : (
                    <dd><kbd>1</kbd> walk, <kbd>2</kbd> see your avatar, <kbd>3</kbd> watch a film of the branch, <kbd>4</kbd> circle it from outside.</dd>
                  )}
                </div>
                <div>
                  <dt>Practice banking</dt>
                  <dd>{isTouchDevice ? "The menu" : <kbd>B</kbd>} opens the counter, ATM, loan calculator, account opening and three safety missions. The money is pretend and stays on this device.</dd>
                </div>
                <div>
                  <dt>Eva and the help screen</dt>
                  <dd>{isTouchDevice ? "The speech bubble" : <kbd>G</kbd>} opens the chat. You can also tap the tall screen in the hall, touch a topic or type a question. Eva can walk you to any place.</dd>
                </div>
                <div>
                  <dt>Map</dt>
                  <dd>{isTouchDevice ? "Tap the map button" : <>Press <kbd>M</kbd></>}, then a place or any free floor, and you walk there, by lift if needed. Any step of your own stops the walk.</dd>
                </div>
                <div>
                  <dt>Your avatar</dt>
                  <dd>Choose the person, clothes and name under {isTouchDevice ? "Your avatar in the menu" : "My avatar"}. {isTouchDevice ? "The hand button waves" : <><kbd>H</kbd> waves</>}, also from a chair.</dd>
                </div>
                <div>
                  <dt>Staff</dt>
                  <dd>Everyone at a desk answers questions about their own work. Look at them and {isTouchDevice ? "tap the hand" : <>press <kbd>E</kbd></>}.</dd>
                </div>
                <div>
                  <dt>Things to use</dt>
                  <dd>Take water from the cooler, a leaflet from a stand, or fill in a slip at the writing desk and hand it over at counter 1 or 2. {isTouchDevice ? "The bar at the top shows what you hold." : <><kbd>F</kbd> uses what you hold.</>}</dd>
                </div>
                <div>
                  <dt>Time and weather</dt>
                  <dd>{isTouchDevice ? "Day, sunset, night and rain are in the menu." : <><kbd>N</kbd> changes between day, sunset and night. Rain is in the menu.</>}</dd>
                </div>
                <div>
                  <dt>Lifts and stairs</dt>
                  <dd>Both go between the ground and first floor. The stairs are on the west side.</dd>
                </div>
                <div>
                  <dt>Restricted rooms</dt>
                  <dd>The vault, staff areas and manager's cabin need the guided tour or Eva's permission.</dd>
                </div>
                <div>
                  <dt>Your own models</dt>
                  <dd>Open My models in the menu, or drop a .glb or .gltf file onto the scene. Files are read on your device and never uploaded.</dd>
                </div>
              </dl>
              <details className="mt-6 border-t border-line pt-3 text-sm text-ink-2">
                <summary className="cursor-pointer py-1 text-[15px] font-medium text-ink">Asset sources &amp; licences</summary>
                <ul className="mt-2 space-y-2 leading-relaxed [&_b]:font-medium [&_b]:text-ink">
                  <li><b>Typeface and icons.</b> <a className="underline" href="https://github.com/EkType/Anek" target="_blank" rel="noreferrer">Anek</a> by Ek Type (SIL Open Font License 1.1) and <a className="underline" href="https://phosphoricons.com" target="_blank" rel="noreferrer">Phosphor Icons</a> (MIT).</li>
                  <li><b>People &amp; motion.</b> Microsoft Rocketbox Avatar Library, MIT Licence. Rigs, faces, clothing and captured walks/runs/sits are from that library; converted for the web with rocketbox-threejs (MIT). See <a className="underline" href="./models/people/CREDITS.txt" target="_blank" rel="noreferrer">models/people/CREDITS.txt</a>.</li>
                  <li><b>Cars.</b> <a className="underline" href="https://sketchfab.com/3d-models/20f9af9b8a404d5cb022ac6fe87f21f5" target="_blank" rel="noreferrer">Generic passenger car pack</a> by Comrade1280, <a className="underline" href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>, adapted for the web.</li>
                  <li><b>Luxury supercars.</b> Ferrari SF90 XX, Lamborghini Revuelto, McLaren Elva, McLaren Artura, Lamborghini Estoque and Lamborghini Urus by <b>Ddiaz Design</b>, and Ferrari F40 by <b>Black Snow</b>, via Sketchfab under <a className="underline" href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>; resized and recoloured for the web.</li>
                  <li><b>Boats.</b> Cruiser motor yacht by <a className="underline" href="https://sketchfab.com/3d-models/boat-bd6166ae8e294bd4a7d4e46be7f80f5d" target="_blank" rel="noreferrer">milamila</a>, <a className="underline" href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>; catamaran sailboat from <a className="underline" href="https://mint.gg/free-3d-models" target="_blank" rel="noreferrer">Mint</a>, CC0. See <a className="underline" href="./models/boats/CREDITS.txt" target="_blank" rel="noreferrer">boat credits</a>. <b>Birdsong.</b> American robin recording by G. McGrane (public domain) and common blackbird by Diana Tudor (<a className="underline" href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>), via Wikimedia Commons.</li>
                  <li><b>Trees.</b> generated with <a className="underline" href="https://github.com/dgreenheck/ez-tree" target="_blank" rel="noreferrer">EZ-Tree</a> by Daniel Greenheck (MIT); bark from Poly Haven (CC0). The palms are built here with an AI-generated leaf picture. Details of all changes are in <a className="underline" href="./models/street/CREDITS.txt" target="_blank" rel="noreferrer">models/street/CREDITS.txt</a>.</li>
                  <li><b>Visiting together.</b> <a className="underline" href="https://github.com/dmotz/trystero" target="_blank" rel="noreferrer">Trystero</a> (MIT). <b>AI on this computer.</b> <a className="underline" href="https://github.com/mlc-ai/web-llm" target="_blank" rel="noreferrer">WebLLM</a> with Alibaba's Qwen3.5 2B, both Apache 2.0.</li>
                  <li><b>Branch, roads &amp; furniture.</b> built here from primitives with hand-authored procedural PBR textures (no third-party files).</li>
                  <li><b>Models you place.</b> your files, your licence. Check each asset's terms before uploading: <a className="underline" href="https://polyhaven.com/" target="_blank" rel="noreferrer">Poly Haven</a> and <a className="underline" href="https://ambientcg.com/" target="_blank" rel="noreferrer">ambientCG</a> are CC0; <a className="underline" href="https://quaternius.com/" target="_blank" rel="noreferrer">Quaternius</a> and <a className="underline" href="https://kenney.nl/assets" target="_blank" rel="noreferrer">Kenney</a> are CC0; Sketchfab, CGTrader, TurboSquid, Fab, Mixamo, MakeHuman and ActorCore assets are licensed per item and usually need attribution or a paid licence.</li>
                  <li>No SBI branding or real-person likeness is included beyond the generic branding already in the scene. Add approved files only.</li>
                </ul>
              </details>
            </div>
          )}
        </>
      )}

      {started && immersive && G.current?.vr.stereo && (
        <button
          onClick={() => G.current?.vr.stopStereo360()}
          className="btn btn-stop absolute right-3 top-3 z-50"
        >
          <Icon name="close" /> Exit 360° VR
        </button>
      )}

<input
        ref={fileInputRef}
        type="file"
        accept={ACCEPTED_EXTENSIONS}
        multiple
        className="hidden"
        onChange={(e) => {
          // Snapshot first: resetting value empties the live FileList, so a
          // deferred read would see nothing.
          const files = e.target.files ? Array.from(e.target.files) : [];
          e.target.value = "";
          if (files.length) void addAssetFiles(files);
        }}
      />

      {started && assetsOpen && !immersive && (
        <AssetPanel
          placed={placed}
          selected={selectedAsset}
          busy={assetBusy}
          mode={gizmoMode}
          scale={assetScale}
          onPick={() => fileInputRef.current?.click()}
          onSelect={(id: string | null) => {
            G.current?.assets.select(id);
            setSelectedAsset(id);
            setAssetScale(G.current?.assets.scaleOf() ?? 1);
          }}
          onMode={(m: "translate" | "rotate" | "scale") => {
            G.current?.assets.setMode(m);
            setGizmoMode(m);
          }}
          onNudge={(axis: "x" | "y" | "z", amount: number) => G.current?.assets.nudge(axis, amount)}
          onRotate={(deg: number) => G.current?.assets.rotate(deg)}
          onScale={(v: number) => {
            G.current?.assets.setScale(v);
            setAssetScale(v);
          }}
          onAnim={(id: string, index: number) => G.current?.assets.setAnimation(id, index)}
          onCollide={(id: string) => {
            G.current?.assets.toggleCollisions(id);
            setPlaced(G.current?.assets.summary ?? []);
          }}
          onDrive={(id: string) => G.current?.driveModel(id)}
          onTurnRound={(id: string) => G.current?.assets.turnRound(id)}
          onRemove={(id: string) => {
            G.current?.assets.remove(id);
            setPlaced(G.current?.assets.summary ?? []);
            setSelectedAsset(G.current?.assets.selected ?? null);
          }}
          onClose={() => setAssetsOpen(false)}
        />
      )}

      {desk && started && !immersive && <BankDesk desk={desk} branch={bankBranch} onClose={() => setDesk(null)} />}
      {/* The open chat already shows the same words. */}
      {access.captions && caption && started && !immersive && !chatOpen && (
        <p className={`caption ${desk || (compact && sheetOpen) ? "beside-desk" : ""}`} aria-hidden="true">
          {caption}
        </p>
      )}

      {bracing && (
        <div role="status" className="brace" style={{ animationDuration: `${braceMs}ms` }}>
          <div className="brace-card">
            <div className="brace-hud" aria-hidden="true">
              <span className="brace-ring r1" />
              <span className="brace-ring r2" />
              <SbiLogo className="h-14 w-14" />
            </div>
            <p className="brace-title">Brace yourself</p>
            <p className="brace-sub">Entering the SBI Metaverse Branch…</p>
            <div className="brace-features" key={`${braceStart}-${braceGo}`}>
              {(braceGo === 0
                ? [braceStart]
                : [braceStart + (braceGo - 1) * 2 + 1, braceStart + (braceGo - 1) * 2 + 2]
              ).map((raw) => {
                const i = raw % BRACE_FEATURES.length;
                return (
                  <p key={i} className="brace-feat">
                    <span className="brace-dot" aria-hidden="true">✦</span>
                    <span>{tr(...BRACE_FEATURES[i])}</span>
                  </p>
                );
              })}
            </div>
          </div>
        </div>
      )}
      {started && booting && (
        <div role="status" className="going-back">
          <SbiLogo className="h-14 w-14" />
          <p>{tr("Taking you back to where you were…", "आपको वहीं ले जा रहे हैं जहाँ आप थे…", "तुम्ही जिथे होता तिथे परत नेत आहोत…")}</p>
        </div>
      )}
      {!started && (
        <div className="start">
          <div className="start-card">
            <div className="start-hero">
              <img src="./art/welcome.jpg" alt="The SBI branch at sunset, from across the street" className="start-branch" />
              <span className="start-corners" aria-hidden="true"><i /><i /><i /><i /></span>
            </div>
            <div className="start-logo" aria-hidden="true">
              <SbiLogo className="h-full w-full" />
            </div>
            <h1 className="start-brand">SBI Metaverse</h1>
            <div className="start-sub">Digital Branch · Virtual World</div>
            {invited && (
              <p className="start-invite">
                <Icon name="users" solid className="h-5 w-5 shrink-0" /> A friend invited you to visit together.
              </p>
            )}
            <div className="start-pick">
              <div className="start-pick-head">
                <i />
                <span>Choose your avatar first</span>
                <i />
              </div>
              <div className="start-pick-row">
                <button type="button" className="start-arrow" aria-label="Previous avatar" onClick={() => pickFace(me.look.who - 1)}>
                  ‹
                </button>
                <div className="start-faces" ref={startFacesRef}>
                  {CAST.map((c, i) => (
                    <button
                      key={c.file}
                      type="button"
                      data-on={me.look.who === i}
                      aria-pressed={me.look.who === i}
                      aria-label={CAST_LABELS[i]}
                      className={`start-face${me.look.who === i ? " is-on" : ""}`}
                      onClick={() => pickFace(i)}
                    >
                      <Face who={i} className="h-full w-full" />
                      {me.look.who === i && <span className="start-face-tag">Selected</span>}
                    </button>
                  ))}
                </div>
                <button type="button" className="start-arrow" aria-label="Next avatar" onClick={() => pickFace(me.look.who + 1)}>
                  ›
                </button>
              </div>
            </div>
            <button onClick={() => enter()} disabled={booting || !!bootError} className="start-go">
              {bootError ? "Unable to load 3D" : booting ? bootSeq[bootLine] : "Enter the Branch"}
            </button>
            <div className="start-bar" aria-hidden="true">
              <span style={{ width: booting ? `${bootPct}%` : "100%" }} />
            </div>
            <p className="start-ready">{bootError ? "" : booting ? `${bootPct}%` : "Assets loaded · Ready to explore"}</p>
            {last && !invited && !bootError && (
              <button onClick={() => enter(true)} disabled={booting} className="start-again">Continue your last visit</button>
            )}
            <InstallApp />
            {bootError && <p className="start-error">{bootError}</p>}
          </div>
          <div className="start-foot">
            <p>Developed by <span>Krishna Yadav</span></p>
          </div>
        </div>
      )}
    </div>
  );
}

function SbiLogo({ className }: { className?: string }) {
  const uid = useId().replace(/:/g, "");
  return (
    <svg viewBox="0 0 100 100" className={className} role="img" aria-label="State Bank of India">
      <defs>
        <clipPath id={`sbic${uid}`}>
          <circle cx="50" cy="50" r="48" />
        </clipPath>
      </defs>
      <g clipPath={`url(#sbic${uid})`}>
        <circle cx="50" cy="50" r="48" fill="#1166dd" />
        <circle cx="50" cy="50" r="8.6" fill="#fff" />
        <rect x="47.2" y="50" width="5.6" height="52" fill="#fff" />
      </g>
    </svg>
  );
}

const NO_SUBSCRIBE = () => () => {};

const isTouchDevice = typeof window !== "undefined" && ("ontouchstart" in window || navigator.maxTouchPoints > 0);

function Tool({ icon, label, on, title, onClick }: { icon: IconName; label: string; on: boolean; title: string; onClick: () => void }) {
  return (
    <button className={`tool ${on ? "is-on" : ""}`} aria-pressed={on} title={title} onClick={onClick}>
      <Icon name={icon} solid={on} /> {label}
    </button>
  );
}

const MODE_NAMES: Record<Mode, string> = { fp: "POV view", tp: "Avatar view", cinematic: "Cinema view", orbit: "Orbit view" };
