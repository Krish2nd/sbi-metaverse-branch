import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { buildWorld, type World } from "./sbi/world";
import { Player, type InputState } from "./sbi/player";
import { Guide } from "./sbi/guide";
import { NPCManager } from "./sbi/npcs";
import { BranchAudio } from "./sbi/audio";
import { QualityManager, type QualityTier } from "./sbi/quality";
import { VRExperience, type VRAction } from "./sbi/xr";
import { AssetManager, ACCEPTED_EXTENSIONS, type AssetSummary } from "./sbi/assets";
import { moveBody, resolveVertical, raycastColliders } from "./sbi/physics";
import { disposePropCaches } from "./sbi/props";
import AssetPanel from "./components/AssetPanel";
import InstallApp from "./components/InstallApp";
import Icon from "./components/Icon";
import { AskBar, CloseButton, COMPACT_QUERY, MobileMenu, RoundButton, TouchAction, useMedia } from "./components/MobileHud";
import BankDesk, { deskAt, DESKS } from "./bank";
import { accessStore, langStore, say, speechTag, useLang, useSaved, type Access, type Line } from "./bank/lang";
import { deskFor, riya, type Desk } from "./bank/riya";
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
import AiPanel from "./ai/AiPanel";
import { aiReady, aiStore, AiError, askAi, device } from "./ai/brain";
import VisitPanel from "./together/VisitPanel";
import { readCode } from "./together/protocol";
import { SharedVisit } from "./together/visit";
import { AvatarLibrary } from "./sbi/avatar";
import { Effects } from "./sbi/effects";
import { GY } from "./sbi/city";
import type { SkyTime } from "./sbi/horizon";
import { HallReflection, shadeRooms } from "./sbi/rooms";
import type { BranchEvents, Door, Hotspot } from "./sbi/types";

/** Quick questions under the chat. */
const CHIPS: Line[] = [
  ["ATM", "ATM कहाँ है?", "ATM कुठे आहे?"],
  ["Account opening", "खाता कैसे खोलें?", "खाते कसे उघडायचे?"],
  ["EMI for 20 lakh for 15 years", "20 लाख के लोन की 15 साल की EMI?", "20 लाख कर्जाचा 15 वर्षांचा EMI?"],
  ["I lost my card", "मेरा कार्ड खो गया", "माझे कार्ड हरवले"],
  ["Lockers", "लॉकर", "लॉकर"],
  ["Washrooms", "शौचालय कहाँ है?", "स्वच्छतागृह कुठे आहे?"],
];

type Mode = "fp" | "tp" | "cinematic" | "orbit";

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

interface GameRefs {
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
  sensitivity: number;
  tpDist: number;
  labels: Map<string, HTMLDivElement>;
  bubbleEl: HTMLDivElement | null;
  doInteractAt: (ndcX: number, ndcY: number) => void;
  dockScreen: () => void;
  applySky: (time: SkyTime, rain: boolean) => void;
  visit: (hotspotId: string) => void;
  vr: VRExperience;
  assets: AssetManager;
}

export default function App() {
  const mountRef = useRef<HTMLDivElement>(null);
  const labelsRef = useRef<HTMLDivElement>(null);
  const joyRef = useRef<HTMLDivElement>(null);
  const knobRef = useRef<HTMLDivElement>(null);
  const G = useRef<GameRefs | null>(null);
  const modeRef = useRef<Mode>("fp");
  const sensitivityRef = useRef(1);
  const tpDistRef = useRef(4.2);

  const [started, setStarted] = useState(false);
  const [mode, setModeState] = useState<Mode>("fp");
  const [sky, setSky] = useState<SkyTime>("day");
  const [rain, setRain] = useState(false);
  const [sound, setSound] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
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
  const [queueAhead, setQueueAhead] = useState(0);
  const [desk, setDesk] = useState<Desk | null>(null);
  const deskRef = useRef(desk);
  deskRef.current = desk;
  const { t: tr } = useLang();
  const access = useSaved(accessStore);
  const setAccess = (k: keyof Access) => accessStore.set((a) => ({ ...a, [k]: !a[k] }));
  const [caption, setCaption] = useState("");
  const [hint, setHint] = useState("");
  const [toast, setToast] = useState<string | null>(null);
  const [tourUi, setTourUi] = useState<{ running: boolean; title: string }>({ running: false, title: "" });
  const [fpsInfo, setFpsInfo] = useState({ fps: 60, tier: "medium" });
  const [qualityMode, setQualityMode] = useState<"auto" | QualityTier>("auto");
  const [sensitivity, setSensitivity] = useState(1);
  const [listening, setListening] = useState(false);
  const [booting, setBooting] = useState(true);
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
  const [running, setRunning] = useState(false);
  // Standing at the digital help screen: the camera faces the glass and taps go to its buttons.
  const [docked, setDockedState] = useState(false);
  const dockedRef = useRef(false);
  const [screenAnswer, setScreenAnswer] = useState<{ question: string; text: string } | null>(null);
  const chatLogRef = useRef<HTMLDivElement>(null);
  const askInputRef = useRef<HTMLInputElement>(null);
  /** The side sheets that are not banking activities. */
  const [extra, setExtra] = useState<"visit" | "ai" | null>(null);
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
  };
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
      g.camera.position.set(36, 30, 44);
      g.controls.target.set(0, 3.5, 0);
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
      const own = riya(text, langStore.get());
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
          if (why === "key") showToast("Google no longer accepts your key. Riya is using her prepared answers.");
          else if (why === "busy") showToast("The free AI limit is used up for now. Riya is using her prepared answers.");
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

  useEffect(() => {
    const mount = mountRef.current;
    const labelsEl = labelsRef.current;
    if (!mount || !labelsEl) return;

    let disposed = false;
    const timers: number[] = [];

    try {
      const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
      renderer.setSize(mount.clientWidth, mount.clientHeight);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.12;
      mount.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      const haze = new THREE.FogExp2(0xcfe0ec, 0.0004);
      scene.fog = haze;
      const camera = new THREE.PerspectiveCamera(68, mount.clientWidth / mount.clientHeight, 0.06, 14000);
      camera.rotation.order = "YXZ";

      const pmrem = new THREE.PMREMGenerator(renderer);
      const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);

      const audio = new BranchAudio();
      let world: World;
      const events: BranchEvents = {
        onHotspot: (h) => setPanel(h),
        onDoor: (d: Door) => {
          const g = G.current;
          if (!g) return;
          if (!g.world.canOpen(d)) {
            showToast(`🔒 ${d.label} — restricted area. Join the guided tour or ask the AI guide for access.`);
            g.audio.beep(210, 0.22, 0.12);
          } else {
            showToast(`${d.open > 0.5 ? "Closing" : "Opening"} — ${d.label}`);
            g.audio.doorChime();
          }
        },
        onToken: (t, s) => {
          setMyToken(t);
          setServing(s);
          setQueueAhead(Math.max(0, t - s - 1));
          audio.tokenBeep();
          showToast(`🎫 Token T-${String(t).padStart(3, "0")} issued — wait in the lounge`);
          pushMsg({
            from: "guide",
            text: `You received token T-${String(t).padStart(3, "0")}. Now serving is T-${String(s).padStart(3, "0")} — I'll announce when it's your turn!`,
          });
        },
        onServing: (s) => {
          setServing(s);
          const g = G.current;
          if (g && g.world.myToken != null) {
            setQueueAhead(Math.max(0, g.world.myToken - s - 1));
            if (s === g.world.myToken) {
              audio.announce(`Token number T-${String(s).padStart(3, "0")}, please proceed to the counter.`);
              showToast(`🔔 Token T-${String(s).padStart(3, "0")} is being served — proceed to a counter!`);
            }
          }
        },
        onSay: (text) => pushMsg({ from: "guide", text }),
        onAccess: (area) => {
          showToast(`🔓 Permission granted: ${area.toUpperCase()} zone unlocked for your visit`);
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
      guide.pos.set(1.45, -0.32, 18.1); // Greet visitors at the side of the entrance ramp.
      const player = new Player(world.root, people);
      player.teleport(0, GY, 20.8, 0);

      const npcs = new NPCManager(world, people);
      world.root.add(npcs.group);

      // Elevator riders: player feet & guide feet positions (live references)
      world.elevators.riders.length = 0;
      world.elevators.riders.push(player.pos, guide.pos);
      world.elevators.onDing = () => {
        audio.liftDing();
      };
      player.onStep = (run) => audio.footstep(run);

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
        el.className =
          "pointer-events-none absolute left-0 top-0 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-full border border-white/30 bg-[#062a68]/85 px-2 py-0.5 text-[10px] font-semibold text-white shadow-md backdrop-blur-sm";
        el.textContent = h.name;
        el.style.display = "none";
        labelsEl.appendChild(el);
        labels.set(h.id, el);
      }
      const bubbleEl = document.createElement("div");
      bubbleEl.className =
        "pointer-events-none absolute left-0 top-0 max-w-[250px] -translate-x-1/2 -translate-y-full rounded-xl border border-[#0a3d91]/25 bg-white/95 px-2.5 py-1.5 text-[10px] leading-snug text-slate-800 shadow-xl backdrop-blur";
      bubbleEl.style.display = "none";
      labelsEl.appendChild(bubbleEl);

      const keys = new Set<string>();
      let frames = 0;
      const loopErrors: string[] = [];
      const joy = { f: 0, b: 0, l: 0, r: 0, run: false };
      const raycaster = new THREE.Raycaster();

      let vrInstance: VRExperience | null = null;
      const vrActive = () => !!vrInstance && (vrInstance.presenting || vrInstance.stereo);

      let dockScreen = () => {};
      let visit: (id: string) => void = () => {};
      let screenLang = langStore.get();
      const interactRay = (origin: THREE.Vector3, dir: THREE.Vector3): boolean => {
        raycaster.set(origin, dir);
        raycaster.far = 5.5;
        const hits = raycaster.intersectObjects(world.interactables, false);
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

      const interactAtNdc = (nx: number, ny: number): boolean => {
        const origin = camera.position.clone();
        const dir = new THREE.Vector3(nx, ny, 0.5).unproject(camera).sub(origin).normalize();
        return interactRay(origin, dir);
      };

      const together = new SharedVisit(scene, people);
      together.onEvent = (kind, name, text) => {
        if (kind === "join") showToast(`👋 ${name} joined the visit`);
        else if (kind === "leave") showToast(`${name} left the visit`);
        else if (kind === "wave") showToast(`👋 ${name} waves at you`);
        else if (kind === "full") showToast("Someone else tried to join, but the visit is full");
        else if (extraRef.current !== "visit") showToast(`${name}: ${text}`);
        if (kind !== "leave") audio.beep(kind === "say" ? 940 : 740, 0.12, 0.07);
      };
      setVisit(together);
      const effects = (effectsRef = new Effects(renderer));
      effects.glow = 0.1;
      const quality = new QualityManager({
        onDetail: (tier) => {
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
        mode: "fp",
        sensitivity: 1,
        tpDist: 4.2,
        labels,
        bubbleEl,
        doInteractAt: interactAtNdc,
        dockScreen: () => dockScreen(),
        applySky,
        visit: (id) => visit(id),
        assets,
      };
      G.current = game;
      setBooting(false);
      // Read-only console/debug probe; also used by the automated UI tests.
      (window as unknown as { __sbi?: unknown }).__sbi = {
        get world() { return world; },
        get assets() { return assets; },
        get npcs() { return npcs; },
        get player() { return player; },
        applySky,
        get guide() { return guide; },
        get physics() { return { moveBody, resolveVertical, raycastColliders }; },
        // Debug/introspection surface for the automated UI tests.
        get keys() { return keys; },
        get input() { return inputState; },
        get mode() { return modeRef.current; },
        get gizmoDragging() { return assets.gizmo.dragging; },
        get focused() { return document.activeElement?.tagName ?? null; },
        get frames() { return frames; },
        get loopErrors() { return loopErrors; },
        get quality() { return quality; },
        get effects() { return effects; },
        get visit() { return together; },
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
          const s = sensitivityRef.current;
          player.yaw -= e.movementX * 0.0022 * s;
          player.pitch = Math.max(-1.42, Math.min(1.42, player.pitch - e.movementY * 0.0022 * s));
        } else if (mouseDrag && modeRef.current === "tp") {
          const s = sensitivityRef.current;
          player.yaw -= (e.clientX - dragX) * 0.004 * s;
          player.pitch = Math.max(-1.2, Math.min(1.2, player.pitch - (e.clientY - dragY) * 0.003 * s));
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
        const s = sensitivityRef.current;
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          const prev = touches.get(t.identifier);
          if (prev) {
            const dx = t.clientX - prev.x,
              dy = t.clientY - prev.y;
            touchStartDistMoved += Math.abs(dx) + Math.abs(dy);
            touches.set(t.identifier, { x: t.clientX, y: t.clientY });
            if (touches.size === 1 && (modeRef.current === "fp" || modeRef.current === "tp")) {
              player.yaw -= dx * 0.0045 * s;
              player.pitch = Math.max(-1.4, Math.min(1.4, player.pitch - dy * 0.0045 * s));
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
        if (e.code === "KeyE") interactAtNdc(0, 0);
        if (e.code === "Escape") {
          setDocked(false);
          setDesk(null);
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
        if (e.code === "Digit1") switchMode("fp");
        if (e.code === "Digit2") switchMode("tp");
        if (e.code === "Digit3") switchMode("cinematic");
        if (e.code === "Digit4") switchMode("orbit");
      };
      const onKeyUp = (e: KeyboardEvent) => keys.delete(e.code);
      const onBlur = () => {
        keys.clear();
      };
      const onResize = () => {
        if (disposed) return;
        camera.aspect = mount.clientWidth / mount.clientHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(mount.clientWidth, mount.clientHeight);
      };
      const onContextLost = (e: Event) => {
        e.preventDefault();
        showToast("Graphics context interrupted — restoring…");
      };
      const onContextRestored = () => {
        showToast("Graphics restored");
      };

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
      let uiTimer = 0;
      let fpsUiTimer = 0;
      let annTimer = 55;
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
        if (modeRef.current !== "fp") switchMode("fp");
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
        if (modeRef.current === "orbit" || modeRef.current === "cinematic") switchMode("fp");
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
        captionTimer = window.setTimeout(() => setCaption(""), seconds * 1000 + 800);
      };
      let captionTimer = 0;
      world.helpScreen.actions = {
        answer: (question) => {
          const own = riya(question, langStore.get());
          if (own) {
            screenLang = own.lang;
            return own;
          }
          screenLang = "en";
          // The screen keeps its own thread of thought, separate from the chat.
          const topic = guide.getContextTopic();
          guide.setContextTopic("");
          const res = guide.answer(question, player.pos);
          guide.setContextTopic(topic);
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
        "Attention please: customer tokens above T-020 may be served at counters three and four.",
        "A friendly reminder to keep your KYC updated at the customer service desk.",
        "SBI YONO users can open an instant digital savings account with our YONO help desk.",
        "Lockers are open today from 9 AM to 5 PM. Please contact our ground floor vault lobby.",
      ];

      const loop = () => {
        if (disposed) return;
        try {
        const dtMs = clock.getDelta() * 1000;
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
        const npcT = npcs.triggers;
        const triggers: THREE.Vector3[] = [player.pos, guide.pos];
        for (let i = 0; i < npcT.length && triggers.length < 11; i += 3) triggers.push(npcT[i]);
        if (curMode === "cinematic") triggers.push(camera.position);

        const kf = (keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0) - (keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0);
        const kr = (keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0) - (keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0);
        const allowMove = curMode === "fp" || curMode === "tp";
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

        if (dockedRef.current) {
          const walking = inputState.f || inputState.b || inputState.l || inputState.r;
          if (walking || curMode !== "fp" || vr.active || Math.hypot(player.pos.x - dockAt.x, player.pos.z - dockAt.z) > 0.8) setDocked(false);
        }
        world.helpScreen.update(dt, world.serving, dockedRef.current);

        // Update order: elevators/doors first so riders follow fresh cab Y
        world.update(dt, t, triggers);
        if (curMode !== "orbit" && !vr.active) {
          player.update(dt, world.spatial, inputState, world.baseGround);
        }
        guide.update(dt, player.pos);
        // The crowd steps around the visitor and the guide instead of walking
        // through them; reusing the array avoids a per-frame allocation.
        crowdObstacles[0].copy(player.pos);
        crowdObstacles[1].copy(guide.pos);
        npcs.setObstacles(crowdObstacles);
        npcs.update(dt, t, player.pos, world, world.city, vr.active ? player.pos : camera.position);

        together.update(dt, player.pos, player.yaw);
        // Advance uploads' animations and keep their colliders in step.
        assets.update(dt);
        const p = player.pos;
        // Camera poses (skipped while immersive — headset pose / gyro owns the camera)
        if (!vr.active) {
        if (curMode === "fp") {
          camPosTmp.set(p.x, player.smoothEyeY, p.z);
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
          headPos.set(p.x, p.y + 1.55, p.z);
          desPos.set(headPos.x - fx * tpDistRef.current, headPos.y + 1.05 - player.pitch * 3.0, headPos.z - fz * tpDistRef.current);
          desPos.y = Math.max(desPos.y, p.y + 0.45);
          const tHit = raycastColliders(world.spatial, headPos, desPos, 0.24);
          desPos.lerpVectors(headPos, desPos, Math.max(0.1, tHit));
          camera.position.lerp(desPos, Math.min(1, dt * 16));
          // ensure never inside geometry after smoothing
          const tHit2 = raycastColliders(world.spatial, headPos, camera.position, 0.2);
          if (tHit2 < 1) camera.position.lerpVectors(headPos, camera.position, Math.max(0.08, tHit2));
          camLookTmp.set(p.x + fx * 0.8, p.y + 1.4 + player.pitch * 1.5, p.z + fz * 0.8);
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

        // Reveal the avatar only after the follow camera clears its shoulders.
        const followClearance = (camera.position.x - p.x) ** 2 + (camera.position.z - p.z) ** 2;
        player.setAvatarVisible(!vr.active && curMode === "tp" && followClearance > 0.85 ** 2);

        // HUD hints, labels & tour UI at ~15Hz (throttled -> cheap)
        uiTimer += dt;
        if (uiTimer > 0.066 && !vr.active) {
          uiTimer = 0;
          audio.setRainIndoors(Math.abs(camera.position.x) < 20 && camera.position.z > -14 && camera.position.z < 12);
          raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
          raycaster.far = 4.2;
          const hits = raycaster.intersectObjects(world.interactables, false);
          let nh = "";
          for (const hit of hits) {
            const h = hit.object.userData.hotspot as Hotspot | undefined;
            const d = hit.object.userData.door as Door | undefined;
            if (h) {
              nh = dockedRef.current && h.action === "screen" ? "" : `⌨️ E / tap — ${h.title}`;
              break;
            }
            if (d) {
              nh = world.canOpen(d) ? `🚪 E / tap — ${d.label}` : `🔒 ${d.label} — restricted`;
              break;
            }
          }
          if (nh !== hintRef.current) {
            hintRef.current = nh;
            setHint(nh);
          }

          const w = mount.clientWidth,
            hh = mount.clientHeight;
          const proj = new THREE.Vector3();
          const crowded = compactRef.current;
          const shown: { el: HTMLDivElement; d: number; x: number; y: number; w: number }[] = [];
          for (const h of world.hotspots) {
            const el = labels.get(h.id);
            if (!el) continue;
            const dXZ = Math.hypot(h.pos.x - p.x, h.pos.z - p.z);
            const dy = Math.abs(h.floorY - (p.y < -0.2 ? GY + 0.45 : Math.abs(p.y - 5.1) < 2 ? 5.1 : 0));
            if (dXZ > 14 || dy > 3.2 || curMode === "orbit" || dockedRef.current) {
              el.style.display = "none";
              continue;
            }
            proj.set(h.pos.x, h.floorY + 2.45, h.pos.z).project(camera);
            if (proj.z > 1 || proj.x < -1.05 || proj.x > 1.05 || proj.y < -1.05 || proj.y > 1.05) {
              el.style.display = "none";
              continue;
            }
            el.style.display = "block";
            el.style.left = `${(proj.x * 0.5 + 0.5) * w}px`;
            el.style.top = `${(-proj.y * 0.5 + 0.5) * hh}px`;
            const close = dXZ < 3.2;
            el.style.background = close ? "rgba(242,182,50,0.95)" : "";
            el.style.color = close ? "#062a68" : "";
            if (crowded) shown.push({ el, d: dXZ, x: (proj.x * 0.5 + 0.5) * w, y: (-proj.y * 0.5 + 0.5) * hh, w: h.name.length * 6.6 + 24 });
          }
          // On a phone, keep the nearest few labels and never let them overlap.
          if (crowded) {
            const kept: typeof shown = [];
            for (const l of shown.sort((a, b) => a.d - b.d)) {
              const free =
                kept.length < 4 &&
                l.y > 90 &&
                l.x - l.w / 2 > 4 &&
                l.x + l.w / 2 < w - 4 &&
                kept.every((k) => Math.abs(k.x - l.x) > (k.w + l.w) / 2 + 6 || Math.abs(k.y - l.y) > 28);
              if (free) kept.push(l);
              else l.el.style.display = "none";
            }
          }

          if (bubbleEl) {
            const now = performance.now() / 1000;
            if (!dockedRef.current && guide.avatar.ready && (guide.speakingUntil > now || guide.mode === "tour" || guide.pos.distanceTo(p) < 7)) {
              const txt = guide.lastLine && guide.lastLine.length < 150 ? guide.lastLine : guide.speakingUntil > now ? guide.lastLine : isTouchDevice ? "Tap the chat button to ask me." : "Ask me in chat (G)!";
              if (txt) {
                proj.set(guide.pos.x, guide.pos.y + 2.5, guide.pos.z).project(camera);
                const dist = guide.pos.distanceTo(camera.position);
                if (proj.z < 1 && dist < 20 && guide.lastLine) {
                  bubbleEl.style.display = "block";
                  bubbleEl.style.left = `${(proj.x * 0.5 + 0.5) * w}px`;
                  bubbleEl.style.top = `${(-proj.y * 0.5 + 0.5) * hh}px`;
                  bubbleEl.textContent = txt;
                } else bubbleEl.style.display = "none";
              }
            } else bubbleEl.style.display = "none";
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
          setFpsInfo({ fps: quality.fps, tier: quality.tier });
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
        if (!vr.render(mount.clientWidth, mount.clientHeight) && (vr.active || !effects.render(scene, camera))) renderer.render(scene, camera);
        } catch (err) {
          // One bad frame must not permanently kill the experience: report it,
          // skip the frame, and keep the loop alive.
          loopErrors.push(err instanceof Error ? err.message : String(err));
          if (loopErrors.length === 1) console.error("[SBI] render loop error:", err);
          if (loopErrors.length < 4) showToast(`Render hiccup — recovering (${loopErrors.length})`);
        }
      };
      camera.position.set(0, GY + 1.6, 22);
      camera.rotation.set(0, 0, 0);
      renderer.setAnimationLoop(loop);
      loadPeople();
      void world.city.loadModels().then((ok) => {
        if (!disposed && !ok) showToast("Detailed cars and trees could not load. Simple ones are shown.");
      });

      // Cleanup of resources and listeners on unmount
      const cleanup = () => {
        if (disposed) return;
        disposed = true;
        renderer.setAnimationLoop(null);
        vr.dispose();
        for (const tm of timers) clearTimeout(tm);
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
        controls.dispose();
        audio.stopSpeech();
        guide.dispose();
        together.dispose();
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

  const enter = () => {
    setStarted(true);
    if (invited) setExtra("visit");
    if (aiStore.get().mode === "device") void device.load();
    const g = G.current;
    if (!g) return;
    g.audio.ensure();
    if (!g.audio.enabled) {
      g.audio.toggle();
      setSound(true);
    }
    setTimeout(() => {
      if (G.current !== g) return;
      g.guide.greet();
      showToast(isTouchDevice ? "Walk up the ramp to the entrance. Tap the chat button to talk to your guide." : "Walk up the central ramp to the entrance — or press G to chat with your guide");
    }, 700);
  };

  const setSkyTo = (time: SkyTime, rainy: boolean) => {
    const g = G.current;
    if (!g) return;
    setSky(time);
    setRain(rainy);
    g.applySky(time, rainy);
    g.audio.setRain(rainy);
    g.vr.refreshMenu({ day: time === "day" ? "☀️  DAY  → SUNSET" : time === "sunset" ? "🌇  SUNSET → NIGHT" : "🌙  NIGHT → DAY" });
  };
  const toggleDay = () => setSkyTo(sky === "day" ? "sunset" : sky === "sunset" ? "night" : "day", rain);

  const toggleSound = () => {
    const g = G.current;
    if (!g) return;
    const on = g.audio.toggle();
    setSound(on);
    g.vr.refreshMenu({ audio: on ? "🔊  AUDIO ON" : "🔇  AUDIO OFF" });
  };

  const goLobby = () => {
    const g = G.current;
    if (!g) return;
    g.player.teleport(0, 0, 9.6, 0);
    showToast("🏠 Teleported to the entrance lobby");
  };

  const startTourFromUi = () => {
    const g = G.current;
    if (!g) return;
    g.guide.startTour();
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
    showToast(`Lift ${liftId + 1} called to your floor (${fl === 0 ? "G" : "1F"}) — step in when doors open!`);
  };

  const guideMeTo = (h: Hotspot) => {
    const g = G.current;
    if (!g) return;
    if (h.area && !g.world.hasAccess(h.area)) {
      g.world.grant(h.area);
      showToast(`Guide arranged permission for you to visit ${h.title}`);
    }
    g.guide.escortTo(h.stand, h.look, h.title);
    setPanel(null);
    showToast(`🤖 Riya is walking to ${h.title} — follow her!`);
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
  const openExtra = (what: "visit" | "ai") => {
    openOnly(null);
    setDocked(false);
    setDesk(null);
    if (document.pointerLockElement) document.exitPointerLock();
    setExtra(what);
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
    if (modeRef.current !== "fp" && modeRef.current !== "tp") switchMode("fp");
    if (compact) setExtra(null);
  };
  const bankBranch: Branch = {
    serving,
    takeToken: () => G.current?.world.issueToken() ?? 0,
    callNow: () => G.current?.world.callToken(),
    visit: (id) => G.current?.visit(id),
    speak: (text) => void G.current?.audio.speak(text, speechTag(langStore.get())),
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
    practice: () => (deskRef.current ? setDesk(null) : openDesk("hub")),
  };

  // Keep the scene centred in the part of the window that the practice panel leaves free.
  useEffect(() => {
    const cam = G.current?.camera;
    if (!cam) return;
    if ((!desk && !extra) || immersive) return cam.clearViewOffset();
    const fit = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      if (!compact) cam.setViewOffset(w, h, 221, 0, w, h);
      else if (landscape) cam.setViewOffset(w, h, Math.min(440, w * 0.58) / 2, 0, w, h);
      else cam.setViewOffset(w, h, 0, h * 0.36, w, h);
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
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
  const sheetOpen = compact && (menuOpen || chatOpen || liftOpen || assetsOpen || helpOpen || !!panel || !!desk || !!extra);
  // A side sheet in landscape leaves the joystick thumb free.
  const showSticks = isTouchDevice && !docked && (!sheetOpen || landscape);
  const restricted = hint.startsWith("🔒");
  const hintName = restricted ? hint.replace(/^🔒 | — restricted$/gu, "") : hint.replace(/^.*? — /u, "");
  const joinGuide = () => {
    const g = G.current;
    if (!g) return;
    const gp = g.guide.pos;
    g.player.teleport(gp.x + 1.4, gp.y, gp.z + 0.8, g.guide.yaw);
    showToast("Teleported next to your guide");
  };
  const statusPills = (
    <>
      {myToken != null && !docked && (
        <div className="hud-pill border-emerald-300/40 bg-emerald-950/85 text-emerald-200">
          🎫 T-{String(myToken).padStart(3, "0")} • Serving T-{String(serving).padStart(3, "0")} • {queueAhead} ahead
        </div>
      )}
      {toast && <div className="hud-toast">{toast}</div>}
    </>
  );

  return (
    <div className={`relative h-dvh w-screen overflow-hidden bg-slate-950 text-white ${access.large ? "large-text" : ""}`}>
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
            <>
              <div className="hud-top absolute inset-x-0 top-0 z-20 flex items-center gap-2">
                <div className="glass flex h-11 min-w-0 items-center gap-2.5 rounded-full pl-1.5 pr-4">
                  <SbiLogo className="h-8 w-8 shrink-0" />
                  <div className="min-w-0 leading-tight">
                    <div className="truncate text-sm font-bold text-white">SBI Metaverse</div>
                    <div className="truncate text-xs text-sky-200">{MODE_NAMES[mode]}</div>
                  </div>
                </div>
                <div className="flex-1" />
                <RoundButton icon="chat" label="Chat with the guide" active={chatOpen} onClick={() => openOnly(chatOpen ? null : "chat")} />
                <RoundButton icon="grid" label="Menu" active={menuOpen} onClick={() => openOnly(menuOpen ? null : "menu")} />
              </div>
              <div className={`hud-status pointer-events-none absolute left-1/2 z-20 -translate-x-1/2 flex-col items-center gap-2 ${(desk || extra) && landscape ? "hidden" : "flex"}`}>
                {tourUi.running && (
                  <div className="glass pointer-events-auto flex w-full items-center gap-1.5 rounded-2xl py-1.5 pl-3.5 pr-1.5">
                    <Icon name="flag" className="h-5 w-5 shrink-0 text-amber-300" />
                    <div className="min-w-0 flex-1 truncate text-sm font-semibold text-white">{tourUi.title}</div>
                    <button onClick={joinGuide} className="h-9 rounded-xl bg-white/10 px-3 text-xs font-semibold active:bg-white/20">Join</button>
                    <button onClick={() => G.current?.guide.nextStop()} className="h-9 rounded-xl bg-amber-400 px-3 text-xs font-bold text-amber-950 active:bg-amber-300">Next</button>
                    <button onClick={() => G.current?.guide.stopTour(true)} aria-label="Stop tour" className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 active:bg-white/20">
                      <Icon name="close" className="h-4 w-4" />
                    </button>
                  </div>
                )}
                {statusPills}
                {peopleStatus !== "ready" && !toast && !docked && (
                  <div role="status" className="hud-pill pointer-events-auto border-white/15 bg-slate-950/70 text-slate-100">
                    {peopleStatus === "loading" ? "Loading people..." : "Some people could not load."}
                    {peopleStatus === "partial" && <button className="ml-2 font-semibold text-sky-300 underline" onClick={loadPeople}>Retry</button>}
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
          {peopleStatus !== "ready" && !docked && !desk && (
            <div role="status" className="absolute bottom-16 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-lg bg-slate-950/90 px-3 py-2 text-xs text-slate-100">
              {peopleStatus === "loading" ? "Loading branch characters..." : "Some characters could not load."}
              {peopleStatus === "partial" && <button className="font-semibold text-sky-300 underline" onClick={loadPeople}>Retry</button>}
            </div>
          )}
          {/* Top-left brand */}
          <div className="absolute left-2.5 top-2.5 z-20 flex items-center gap-2 rounded-2xl border border-white/15 bg-[#062a68]/85 px-3 py-1.5 shadow-xl backdrop-blur-md">
            <SbiLogo className="h-7 w-7 shrink-0" />
            <div className="leading-tight">
              <div className="text-xs font-black tracking-wide">SBI METAVERSE BRANCH</div>
              <div className="text-[9px] font-medium text-sky-200">State Bank of India • Two-Storey Digital Flagship</div>
            </div>
            <span className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold ${sky === "day" ? "bg-amber-300 text-amber-900" : sky === "sunset" ? "bg-orange-400 text-orange-950" : "bg-indigo-300 text-indigo-950"}`}>
              {sky.toUpperCase()}
            </span>
          </div>

          {/* Top-center status */}
          <div className="pointer-events-none absolute left-2.5 top-16 z-20 flex max-w-[36vw] flex-col items-start gap-1">{statusPills}</div>

          {/* Top-right controls */}
          <div className="absolute right-2.5 top-2.5 z-20 flex max-w-[62vw] flex-wrap items-center justify-end gap-1">
            <Pill active={!!desk} onClick={() => actionsRef.current.practice()} label="🎓 Practice" title="Practice banking: missions, counter, ATM, loans (key B)" />
            <Pill active={extra === "visit" || !!visitCode} onClick={() => (extra === "visit" ? setExtra(null) : openExtra("visit"))} label="👥 Together" title="Walk around with friends" />
            <Pill active={mode === "fp"} onClick={() => switchMode("fp")} label="🚶 POV" title="First-person POV (key 1)" />
            {!access.simple && (<>
            <Pill active={mode === "tp"} onClick={() => switchMode("tp")} label="🧍 Avatar" title="Third-person avatar (key 2)" />
            <Pill active={mode === "cinematic"} onClick={() => switchMode("cinematic")} label="🎬 Cinema" title="Guided cinematic camera (key 3)" />
            <Pill active={mode === "orbit"} onClick={() => switchMode("orbit")} label="🛰 Orbit" title="Orbit exterior view (key 4)" />
            </>)}
            <Pill active={sky !== "night"} onClick={toggleDay} label={sky === "day" ? "☀️" : sky === "sunset" ? "🌇" : "🌙"} title="Change the time: day, sunset, night (key N)" />
            {!access.simple && <Pill active={rain} onClick={() => setSkyTo(sky, !rain)} label="🌧" title={rain ? "Stop the rain" : "Make it rain"} />}
            <Pill active={sound} onClick={toggleSound} label={sound ? "🔊" : "🔇"} title="Ambient sound & voice" />
            <Pill active={chatOpen} onClick={() => { setDesk(null); setChatOpen((v) => !v); }} label="🤖 Guide" title="Chat with AI guide (key G)" />
            <Pill active={docked} onClick={() => (docked ? setDocked(false) : G.current?.dockScreen())} label="🖥 Help screen" title="Ask a question at the digital help screen" />
            {!access.simple && (<>
            <Pill active={liftOpen} onClick={() => setLiftOpen((v) => !v)} label="🛗 Lift" title="Elevator control panel" />
            <Pill
              active={false}
              onClick={() => void G.current?.vr.enterVR()}
              label="🥽 VR"
              title={
                vrAvail
                  ? "Enter immersive WebXR VR (Quest / PCVR) — thumbstick move, snap-turn, trigger to interact"
                  : "WebXR headset not detected here — use 📱 360° VR on a phone instead"
              }
             
            />
            <Pill
              active={false}
              onClick={() => void G.current?.vr.startStereo360()}
              label="📱 360° VR"
              title="Fullscreen gyro look + stereoscopic side-by-side (phone / cardboard). Hold to walk, tap to interact."
             
            />
            <Pill active={assetsOpen} onClick={() => setAssetsOpen((v) => !v)} label="📦 Assets" title="Place your own 3D models (.glb / .gltf) — move, rotate, scale, collide" />
            </>)}
            <Pill active={helpOpen} onClick={() => setHelpOpen((v) => !v)} label="❓" title="Help, controls & graphics settings" />
          </div>

          {/* Tour banner */}
          {tourUi.running && (
            <div className="absolute left-1/2 top-20 z-20 flex w-[min(92vw,440px)] -translate-x-1/2 flex-col items-center gap-1.5 rounded-2xl border border-amber-300/35 bg-slate-950/85 px-3 py-2 shadow-xl backdrop-blur-md">
              <div className="text-center text-[11px] font-bold text-amber-200">🤖 Guided Tour — {tourUi.title}</div>
              <div className="flex flex-wrap justify-center gap-1.5">
                <button onClick={() => G.current?.guide.nextStop()} className="rounded-lg bg-sky-600 px-2 py-1 text-[10px] font-bold hover:bg-sky-500">Next stop ▶</button>
                <button
                  onClick={joinGuide}
                  className="rounded-lg bg-amber-500 px-2 py-1 text-[10px] font-bold text-amber-950 hover:bg-amber-400"
                  title="Instantly teleport yourself next to the guide"
                >
                  Join Guide (teleport)
                </button>
                <button onClick={() => G.current?.guide.stopTour(true)} className="rounded-lg bg-red-700 px-2 py-1 text-[10px] font-bold hover:bg-red-600">Stop tour</button>
              </div>
            </div>
          )}

            </>
          )}

          {mode === "fp" && !docked && !sheetOpen && !desk && (
            <div className="pointer-events-none absolute left-1/2 top-1/2 z-20 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white/90 shadow-[0_0_4px_rgba(0,0,0,.6)]" />
          )}

          {/* What the visitor is looking at */}
          {compact ? (
            hint && !sheetOpen && !docked && (
              <button onClick={() => G.current?.doInteractAt(0, 0)} className="hud-hint glass absolute left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full py-2 pl-3 pr-4 text-sm font-semibold text-white active:scale-95">
                <Icon name={restricted ? "lock" : "tap"} className="h-5 w-5 shrink-0 text-amber-300" />
                <span className="truncate">{hintName}</span>
              </button>
            )
          ) : (
            !docked && !desk && (
              <div className="pointer-events-none absolute bottom-5 left-1/2 z-20 flex -translate-x-1/2 flex-col items-center gap-1.5">
                {hint && <div className="rounded-full border border-amber-300/50 bg-slate-950/85 px-3 py-1 text-[11px] font-bold text-amber-200 backdrop-blur">{hint}</div>}
                {!isTouchDevice && (
                  <div className="rounded-full bg-slate-950/55 px-3 py-0.5 text-[10px] text-slate-200">
                    WASD move • Shift run • Space jump • E interact • 1–4 cameras • G guide
                  </div>
                )}
              </div>
            )
          )}

          {/* Touch joystick & actions */}
          {showSticks && (mode === "fp" || mode === "tp") && (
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
              </div>
              {!sheetOpen && (
                <div className="hud-actions absolute z-20 flex items-end gap-3">
                  <TouchAction icon="jump" label="Jump" onPress={() => G.current?.keys.add("Space")} onRelease={() => G.current?.keys.delete("Space")} />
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
                    <TouchAction icon="tap" label="Interact" big lit={!!hint && !restricted} onPress={() => G.current?.doInteractAt(0, 0)} />
                  </div>
                </div>
              )}
            </>
          )}

          {compact && menuOpen && (
            <MobileMenu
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
              onPractice={() => openDesk("hub")}
              onTogether={() => openExtra("visit")}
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
          {extra === "visit" && visit && (
            <VisitPanel
              visit={visit}
              invited={invited}
              onGoTo={goToFriend}
              onClose={() => {
                setExtra(null);
                setInvited(null);
              }}
            />
          )}

          {/* Hotspot detail card */}
          {panel && (
            <div className="hud-panel absolute bottom-20 right-2.5 z-30 w-[305px] rounded-2xl border border-white/20 bg-slate-950/92 p-3.5 shadow-2xl backdrop-blur-md">
              <div className="mb-1 flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-widest text-amber-300">Banking service</span>
                <CloseButton onClick={() => setPanel(null)} label="Close details" />
              </div>
              <h3 className="mb-1 text-sm font-extrabold text-white">{panel.title}</h3>
              <p className="mb-2.5 text-[11px] leading-relaxed text-slate-300">{panel.body}</p>
              {panel.area && !G.current?.world.hasAccess(panel.area) && (
                <div className="mb-2 rounded-lg bg-red-500/15 px-2 py-1 text-[10px] font-semibold text-red-300">
                  🔒 Permission-based zone — joining the guided tour or asking your guide grants access.
                </div>
              )}
              <div className="flex flex-wrap gap-1.5">
                {panel.action === "token" && (
                  <button
                    onClick={() => {
                      G.current?.world.issueToken();
                    }}
                    className="rounded-lg bg-sky-400 px-2.5 py-1.5 text-[11px] font-bold text-sky-950 hover:bg-sky-300"
                  >
                    🎫 Get Token
                  </button>
                )}
                {deskAt(panel.id) && (
                  <button onClick={() => openDesk(deskAt(panel.id)!, true)} className="rounded-lg bg-amber-400 px-2.5 py-1.5 text-[11px] font-bold text-amber-950 hover:bg-amber-300">
                    {tr(...DESKS[deskAt(panel.id)!].button)}
                  </button>
                )}
                {panel.action === "lift" && (
                  <button onClick={() => { callLiftHere(0); callLiftHere(1); setLiftOpen(true); }} className="rounded-lg bg-sky-500 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-sky-400">
                    🛗 Call Lift Here
                  </button>
                )}
                <button onClick={() => guideMeTo(panel)} className="rounded-lg bg-[#0a3d91] px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-blue-600">
                  🤖 Walk Me There
                </button>
                <button
                  onClick={() => {
                    setChatOpen(true);
                    sendChat(`Tell me about ${panel.title}`);
                  }}
                  className="rounded-lg bg-white/10 px-2.5 py-1.5 text-[11px] font-bold text-sky-200 hover:bg-white/20"
                >
                  Ask Guide
                </button>
              </div>
            </div>
          )}

          {/* Lift Panel */}
          {liftOpen && G.current && (
            <div className="hud-panel absolute bottom-20 left-1/2 z-30 w-[min(92vw,360px)] -translate-x-1/2 rounded-2xl border border-white/20 bg-slate-950/92 p-3.5 shadow-2xl backdrop-blur-md">
              <div className="mb-2 flex items-center justify-between">
                <div className="text-xs font-extrabold">🛗 Elevator Control Panel</div>
                <CloseButton onClick={() => setLiftOpen(false)} label="Close lift panel" />
              </div>
              <div className="space-y-2">
                {[0, 1].map((i) => {
                  const car = G.current!.world.elevators.cars[i];
                  const inCar = car && G.current!.world.elevators.isInsideCar(i, G.current!.player.pos);
                  return (
                    <div key={i} className="rounded-xl bg-white/5 p-2.5">
                      <div className="mb-1.5 flex items-center justify-between text-[11px] font-bold">
                        <span>{car.name}</span>
                        <span className="text-amber-300">{Math.abs(car.y) < 0.2 ? "Ground (G)" : Math.abs(car.y - 5.1) < 0.2 ? "Floor 1" : `Travelling (${car.y.toFixed(1)}m)`} • {car.state}</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <button onClick={() => callLiftHere(i)} className="rounded-lg bg-[#0a3d91] px-2.5 py-1 text-[10px] font-bold hover:bg-blue-600">
                          Call to my floor ({G.current!.player.pos.y > 2.5 ? "1F" : "G"})
                        </button>
                        <button
                          onClick={() => {
                            G.current?.world.elevators.selectFloor(i, 0);
                            G.current?.audio.click();
                          }}
                          className={`rounded-lg px-2.5 py-1 text-[10px] font-bold ${inCar ? "bg-amber-400 text-amber-950" : "bg-white/10 text-slate-200"}`}
                          title={inCar ? "Ride cab to Ground Floor" : "Send car to Ground Floor"}
                        >
                          G (Ground)
                        </button>
                        <button
                          onClick={() => {
                            G.current?.world.elevators.selectFloor(i, 1);
                            G.current?.audio.click();
                          }}
                          className={`rounded-lg px-2.5 py-1 text-[10px] font-bold ${inCar ? "bg-amber-400 text-amber-950" : "bg-white/10 text-slate-200"}`}
                          title={inCar ? "Ride cab to First Floor" : "Send car to First Floor"}
                        >
                          1 (First Floor)
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="mt-2 text-[10px] text-slate-400">Doors stay open while anyone stands in the doorway (safety sensor). Walk inside and choose G or 1.</p>
            </div>
          )}

          {/* AI Guide chat */}
          {chatOpen && (
            <div className="hud-panel hud-chat absolute bottom-20 left-2.5 z-30 flex h-[54vh] w-[330px] flex-col rounded-2xl border border-white/20 bg-slate-950/92 shadow-2xl backdrop-blur-md">
              <div className="flex items-center gap-2 border-b border-white/10 px-3 py-2">
                <div className="flex h-7 w-7 items-center justify-center rounded-full bg-[#0a3d91] text-xs font-bold">R</div>
                <div className="min-w-0">
                  <div className="text-xs font-extrabold">Riya — SBI AI Guide</div>
                  <div className="text-[10px] text-emerald-300">● {tr("context kept per conversation", "हर बातचीत अलग रहती है", "प्रत्येक संभाषण वेगळे राहते")}</div>
                </div>
                <span className="ml-auto" />
                <LangPicker />
                <span className="shrink-0">
                  <CloseButton onClick={() => setChatOpen(false)} label="Close chat" />
                </span>
              </div>

              {/* Conversation switcher: each thread keeps its own messages and guide topic. */}
              <div className="flex items-center gap-1.5 border-b border-white/10 px-2 py-1.5">
                <label className="sr-only" htmlFor="chat-thread-select">Conversation</label>
                <select
                  id="chat-thread-select"
                  data-chat-active={chat.active}
                  data-thread-count={chat.threads.length}
                  value={chat.active}
                  onChange={(e) => switchThread(e.target.value)}
                  title="Switch conversation — each one keeps its own history and context"
                  className="min-w-0 flex-1 rounded-lg border border-white/15 bg-slate-900 px-1.5 py-1 text-[10px] font-semibold text-sky-100 outline-none focus:border-sky-400"
                >
                  {chat.threads.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title} · {t.messages.length} msg{t.messages.length === 1 ? "" : "s"}
                    </option>
                  ))}
                </select>
                <button
                  onClick={startNewThread}
                  title="New conversation — keeps the others and their context"
                  className="whitespace-nowrap rounded-lg bg-white/10 px-2 py-1 text-[10px] font-bold text-sky-200 hover:bg-white/20"
                >
                  ＋ New
                </button>
                {chat.threads.length > 1 && (
                  <button
                    onClick={() => deleteThread(chat.active)}
                    title="Delete this conversation"
                    className="rounded-lg bg-red-600/70 px-2 py-1 text-[10px] font-bold text-white hover:bg-red-500"
                  >
                    🗑
                  </button>
                )}
              </div>
              <div className={`chat-extra items-center justify-between gap-2 border-b border-white/10 px-3 py-1 text-[10px] ${chatThread.context ? "flex" : "hidden"}`}>
                <span className="text-slate-400">Context</span>
                <span
                  data-chat-context={chatThread.context}
                  className="truncate font-semibold text-amber-200"
                  title="The guide follows up on this topic in this conversation"
                >
                  {chatThread.context || "nothing discussed yet"}
                </span>
              </div>

              <div className="chat-extra flex flex-wrap gap-1 border-b border-white/10 px-2 py-1.5">
                <button onClick={startTourFromUi} className="rounded-lg bg-amber-400 px-2 py-1 text-[10px] font-bold text-amber-950 hover:bg-amber-300">🚩 {tr("Start Guided Tour", "गाइड के साथ घूमें", "गाइडसोबत फिरा")}</button>
                <button onClick={() => G.current?.guide.stopTour(true)} className="rounded-lg bg-white/10 px-2 py-1 text-[10px] font-bold text-slate-200 hover:bg-white/20">{tr("Stop Tour", "टूर रोकें", "टूर थांबवा")}</button>
                <button onClick={() => openExtra("ai")} className="ml-auto rounded-lg bg-white/10 px-2 py-1 text-[10px] font-bold text-sky-200 hover:bg-white/20">{aiMode === "off" ? tr("Use real AI", "असली AI चालू करें", "खरे AI सुरू करा") : tr("AI is on", "AI चालू है", "AI सुरू आहे")}</button>
              </div>
              <div ref={chatLogRef} className="chat-log flex-1 space-y-2 overflow-y-auto px-3 py-2">
                {messages.map((m, i) => (
                  <div key={i} className={`flex flex-col ${m.from === "you" ? "items-end" : "items-start"}`}>
                    <div className={`max-w-[88%] rounded-xl px-2.5 py-1.5 text-[11px] leading-snug ${m.from === "you" ? "bg-[#0a3d91] text-white" : "bg-white/10 text-slate-100"}`}>
                      {m.text}
                    </div>
                    {m.ai && <span className="mt-0.5 text-[10px] text-slate-400">{tr("AI answer. Check anything important with the bank.", "AI का उत्तर। ज़रूरी बात बैंक से जाँचें।", "AI चे उत्तर. महत्त्वाची गोष्ट बँकेकडून तपासा.")}</span>}
                    {m.actionHotspot && (
                      <button
                        onClick={() => {
                          const h = G.current?.world.hotspots.find((x) => x.id === m.actionHotspot);
                          if (h) guideMeTo(h);
                        }}
                        className="mt-1 rounded-lg bg-sky-500/20 px-2 py-0.5 text-[10px] font-bold text-sky-300 hover:bg-sky-500/30"
                      >
                        🤖 {tr("Walk me there", "मुझे वहाँ ले चलें", "मला तिथे घेऊन चला")} →
                      </button>
                    )}
                    {m.desk && m.desk in DESKS && (
                      <button onClick={() => openDesk(m.desk as Desk, true)} className="mt-1 rounded-lg bg-amber-400 px-2.5 py-1 text-[10px] font-bold text-amber-950 hover:bg-amber-300">
                        {tr(...DESKS[m.desk as Desk].button)}
                      </button>
                    )}
                  </div>
                ))}
                {draft?.thread === chat.active && (
                  <div role="status" className="max-w-[88%] rounded-xl bg-white/10 px-2.5 py-1.5 text-[11px] leading-snug text-slate-100">
                    {draft.text || tr("Riya is thinking…", "रिया सोच रही है…", "रिया विचार करत आहे…")}
                  </div>
                )}
              </div>
              <div className="chat-topics flex flex-wrap gap-1 px-2 pb-1.5">
                {CHIPS.map((c) => say(langStore.get(), c)).map((q) => (
                  <button key={q} onClick={() => sendChat(q)} className="rounded-full border border-sky-400/30 bg-sky-400/10 px-2 py-0.5 text-[10px] text-sky-200 hover:bg-sky-400/25">
                    {q}
                  </button>
                ))}
              </div>
              <form
                className="flex gap-1.5 border-t border-white/10 p-2"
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
                  placeholder={tr(...((SR_SUPPORTED ? ["Type or tap 🎤 to speak…", "लिखें या 🎤 दबाकर बोलें…", "लिहा किंवा 🎤 दाबून बोला…"] : ["Ask the guide anything…", "गाइड से कुछ भी पूछें…", "गाइडला काहीही विचारा…"]) as Line))}
                  className="min-w-0 flex-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs text-white outline-none focus:border-sky-400"
                />
                {SR_SUPPORTED && (
                  <button type="button" onClick={() => toggleMic()} title="Voice input" className={`rounded-lg px-2 text-xs ${listening ? "bg-red-500 animate-pulse" : "bg-slate-700 hover:bg-slate-600"}`}>
                    {listening ? "■" : "🎤"}
                  </button>
                )}
                <button type="submit" className="rounded-lg bg-[#0a3d91] px-3 text-xs font-bold hover:bg-blue-700">➤</button>
              </form>
            </div>
          )}

          {/* Help / settings modal */}
          {helpOpen && (
            <div className="hud-panel absolute left-1/2 top-1/2 z-40 w-[min(92vw,460px)] -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-white/20 bg-slate-950/96 p-4 shadow-2xl">
              <div className="mb-2 flex items-center justify-between">
                <div className="text-sm font-extrabold">Controls, Settings & Performance</div>
                <CloseButton onClick={() => setHelpOpen(false)} label="Close help" />
              </div>
              <ul className="space-y-1 text-[11px] leading-relaxed text-slate-300">
                <li>🚶 <b>1st person (1):</b> click scene to lock mouse, WASD walk, Shift run, Space jump, E interact.</li>
                <li>🧍 <b>3rd person (2):</b> your avatar follows your view — drag mouse or touch to turn, scroll/pinch to zoom.</li>
                <li>🎬 <b>Cinematic (3):</b> automated fly-through along walkable paths through the hall. 🛰 <b>Orbit (4):</b> free camera outside.</li>
                <li>🖥 <b>Help screen:</b> walk up to the tall screen inside the hall and tap it, then touch a topic or type a question. Your guide can walk you to any place it shows.</li>
                <li>🎓 <b>Practice banking (B):</b> visit a counter, use the ATM, work out a loan, open a sample account and play three safety missions. All of it uses pretend money kept on this device.</li>
                <li>🌇 <b>Sky (N):</b> day, sunset and night, with rain on or off.</li>
                <li>📱 <b>Touch:</b> left joystick moves while right thumb drags the view — both work at once. Two fingers pinch-zoom.</li>
                <li>🛗 <b>Lifts:</b> take you between Ground (G) and First Floor (1); stairs on the west side work too.</li>
                <li>🔒 <b>Restricted rooms:</b> Vault, Staff areas and Manager cabin require guided tour or escort permission.</li>
                <li>📦 <b>Your own models:</b> open 📦 Assets (My models on a phone), drop a <b>.glb</b> or <b>.gltf</b> onto the scene, then move / rotate / scale it with the handles. Tick <b>Collide</b> to make it solid and to reroute the crowd around it. Files are read from your device and are never uploaded.</li>
              </ul>
              <div className="mt-3 space-y-2 rounded-xl bg-white/5 p-3 text-xs">
                <label className="flex items-center justify-between">
                  <span>Camera sensitivity</span>
                  <input
                    type="range"
                    min={0.3}
                    max={2.5}
                    step={0.1}
                    value={sensitivity}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setSensitivity(v);
                      sensitivityRef.current = v;
                      if (G.current) G.current.sensitivity = v;
                    }}
                  />
                </label>
                <div className="flex items-center justify-between gap-2">
                  <span>Language for Riya and practice</span>
                  <LangPicker />
                </div>
                {(
                  [
                    ["large", "Larger text"],
                    ["captions", "Captions for speech"],
                    ["simple", "Simple mode: fewer buttons"],
                  ] as const
                ).map(([k, label]) => (
                  <label key={k} className="flex cursor-pointer items-center justify-between gap-2">
                    <span>{label}</span>
                    <input type="checkbox" checked={access[k]} onChange={() => setAccess(k)} className="h-5 w-5 accent-amber-400" />
                  </label>
                ))}
                <div className="flex items-center justify-between gap-2">
                  <span>Graphics quality</span>
                  <select
                    value={qualityMode}
                    onChange={(e) => {
                      const v = e.target.value as "auto" | QualityTier;
                      setQualityMode(v);
                      G.current?.quality.setMode(v);
                    }}
                    className="rounded-lg border border-white/20 bg-slate-900 px-2 py-1 text-xs"
                  >
                    <option value="auto">Auto benchmark</option>
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low (60 FPS priority)</option>
                  </select>
                </div>
                <div className="flex items-center justify-between text-[11px] text-emerald-300">
                  <span>Measured performance</span>
                  <span>{fpsInfo.fps} FPS • tier: {fpsInfo.tier}</span>
                </div>
              </div>
              <details className="mt-3 rounded-xl bg-white/5 p-3 text-[11px] text-slate-300">
                <summary className="cursor-pointer font-semibold text-sky-200">Asset sources &amp; licences</summary>
                <ul className="mt-2 space-y-1 leading-relaxed">
                  <li>🧍 <b>People &amp; motion</b> — Microsoft Rocketbox Avatar Library, MIT Licence. Rigs, faces, clothing and captured walks/runs/sits are from that library; converted for the web with rocketbox-threejs (MIT). See <a className="underline" href="./models/people/CREDITS.txt" target="_blank" rel="noreferrer">models/people/CREDITS.txt</a>.</li>
                  <li>🚗 <b>Cars</b> — <a className="underline" href="https://sketchfab.com/3d-models/20f9af9b8a404d5cb022ac6fe87f21f5" target="_blank" rel="noreferrer">Generic passenger car pack</a> by Comrade1280, <a className="underline" href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>, adapted for the web.</li>
                  <li>🌳 <b>Trees</b> — generated with <a className="underline" href="https://github.com/dgreenheck/ez-tree" target="_blank" rel="noreferrer">EZ-Tree</a> by Daniel Greenheck (MIT); bark from Poly Haven (CC0). Details of all changes are in <a className="underline" href="./models/street/CREDITS.txt" target="_blank" rel="noreferrer">models/street/CREDITS.txt</a>.</li>
                  <li>👥 <b>Visiting together</b> — <a className="underline" href="https://github.com/dmotz/trystero" target="_blank" rel="noreferrer">Trystero</a> (MIT). <b>AI on this computer</b> — <a className="underline" href="https://github.com/mlc-ai/web-llm" target="_blank" rel="noreferrer">WebLLM</a> with Alibaba's Qwen3.5 2B, both Apache 2.0.</li>
                  <li>🏛 <b>Branch, roads &amp; furniture</b> — built here from primitives with hand-authored procedural PBR textures (no third-party files).</li>
                  <li>📦 <b>Models you place</b> — your files, your licence. Check each asset's terms before uploading: <a className="underline" href="https://polyhaven.com/" target="_blank" rel="noreferrer">Poly Haven</a> and <a className="underline" href="https://ambientcg.com/" target="_blank" rel="noreferrer">ambientCG</a> are CC0; <a className="underline" href="https://quaternius.com/" target="_blank" rel="noreferrer">Quaternius</a> and <a className="underline" href="https://kenney.nl/assets" target="_blank" rel="noreferrer">Kenney</a> are CC0; Sketchfab, CGTrader, TurboSquid, Fab, Mixamo, MakeHuman and ActorCore assets are licensed per item and usually need attribution or a paid licence.</li>
                  <li>🔎 No SBI branding or real-person likeness is included beyond the generic branding already in the scene — add approved files only.</li>
                </ul>
              </details>
            </div>
          )}
        </>
      )}

      {started && immersive && G.current?.vr.stereo && (
        <button
          onClick={() => G.current?.vr.stopStereo360()}
          className="absolute right-3 top-3 z-50 rounded-xl border border-white/40 bg-red-600/95 px-3.5 py-2.5 text-xs font-black text-white shadow-2xl"
        >
          ✕ Exit 360° VR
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
          onCollide={(id: string) => G.current?.assets.toggleCollisions(id)}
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

      {!started && (
        <div className="absolute inset-0 z-50 flex items-center justify-center overflow-y-auto bg-gradient-to-br from-[#04122e] via-[#062a68] to-[#0f4bb3] p-4">
          <div className="start-card my-auto w-[min(94vw,580px)] rounded-3xl border border-white/15 bg-white/5 p-5 text-center shadow-2xl backdrop-blur-xl sm:p-7">
            <div>
            <div className="start-logo mx-auto mb-3 flex h-20 w-20 items-center justify-center rounded-full bg-white shadow-2xl">
              <SbiLogo className="h-16 w-16" />
            </div>
            <h1 className="text-2xl font-black tracking-tight sm:text-3xl">SBI Metaverse Flagship</h1>
            <p className="mt-1 text-xs font-bold uppercase tracking-[0.22em] text-amber-300">Two-Storey Digital Twin • State Bank of India</p>
            <p className="start-text mx-auto mt-3 max-w-md text-xs leading-relaxed text-sky-100/90 sm:text-sm">
              Explore a full-scale two-storey SBI campus with PBR materials, working elevators, stairs &amp; accessible ramp, 24×7 ATM suite,
              teller counters, locker vault, washrooms, cabins and a living neighbourhood — guided by Riya, your AI avatar.
            </p>
            <ul className="start-short mt-5 grid grid-cols-4 gap-2 text-xs font-medium text-sky-100">
              {(
                [
                  ["walk", "Walk around"],
                  ["screen", "Ask the screen"],
                  ["flag", "Take the tour"],
                  ["cash", "Practise banking"],
                ] as [IconName, string][]
              ).map(([icon, label]) => (
                <li key={label} className="flex flex-col items-center gap-1.5">
                  <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/15 bg-white/10 text-amber-300">
                    <Icon name={icon} className="h-6 w-6" />
                  </span>
                  {label}
                </li>
              ))}
            </ul>
            <div className="start-full mt-4 grid grid-cols-2 gap-1.5 text-left text-[11px] font-medium text-sky-100 sm:grid-cols-3">
              {[
                "🚶 1st-person walkthrough",
                "🧍 3rd-person avatar",
                "🎬 Cinematic flythrough",
                "🛰 Orbit campus view",
                "🛗 Working lifts & stairs",
                "🤖 Guided 15-stop tour",
                "🎫 Token queue & PA",
                "🎓 Practice banking",
                "🖥 Digital help screen",
                "🔒 Permission zones",
                "🌇 Sunset, night & rain",
                "🗣 हिन्दी • मराठी • English",
                "🥽 WebXR headset VR",
                "📱 360° stereo phone VR",
                "👥 Visit with friends",
              ].map((f) => (
                <div key={f} className="rounded-lg bg-white/10 px-2 py-1.5">{f}</div>
              ))}
            </div>
            </div>
            <div>
            {invited && <p className="mt-4 rounded-xl bg-white/10 px-3 py-2 text-sm font-semibold text-white">👋 A friend invited you to visit together.</p>}
            <button
              onClick={enter}
              disabled={booting || !!bootError}
              className="mt-5 w-full rounded-2xl bg-amber-400 py-3 text-base font-black text-amber-950 shadow-lg transition hover:bg-amber-300 disabled:opacity-60"
            >
              {bootError ? "Unable to load 3D" : booting ? "Preparing campus…" : "🏦 Enter the Branch"}
            </button>
            <InstallApp />
            {bootError && <p className="mt-2 text-xs text-red-300">{bootError}</p>}
            {!booting && !bootError && peopleStatus === "loading" && <p role="status" className="mt-2 text-xs text-sky-200">Loading branch characters...</p>}
            <p className="mt-2.5 text-[10px] text-sky-200/80">
              Sound &amp; guide voice start automatically — toggle 🔊 anytime. Simulated demo banking only; never enter real PINs.
            </p>
            <p className="mt-2 text-[11px] font-semibold text-amber-200">
              Unofficial demo. Not affiliated with or endorsed by State Bank of India.
            </p>
            </div>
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
        <circle cx="50" cy="50" r="48" fill="#1558d6" />
        <circle cx="50" cy="45.7" r="10.1" fill="#fff" />
        <rect x="46.5" y="45.7" width="7" height="56" fill="#fff" />
      </g>
    </svg>
  );
}

const NO_SUBSCRIBE = () => () => {};

const isTouchDevice = typeof window !== "undefined" && ("ontouchstart" in window || navigator.maxTouchPoints > 0);

function Pill({ active, onClick, label, title }: { active: boolean; onClick: () => void; label: string; title?: string }) {
  return (
    <button
      onClick={onClick}
      title={title}
      className={`rounded-xl border px-2 py-1 text-[11px] font-bold shadow-lg backdrop-blur-md transition ${
        active ? "border-amber-300 bg-amber-400 text-amber-950" : "border-white/15 bg-slate-900/75 text-slate-100 hover:bg-slate-800"
      }`}
    >
      {label}
    </button>
  );
}

const MODE_NAMES: Record<Mode, string> = { fp: "Walk", tp: "Avatar view", cinematic: "Cinema view", orbit: "Orbit view" };
