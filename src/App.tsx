import { useEffect, useId, useRef, useState } from "react";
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
import { AvatarLibrary } from "./sbi/avatar";
import { GY } from "./sbi/city";
import type { BranchEvents, Door, Hotspot } from "./sbi/types";

type Mode = "fp" | "tp" | "cinematic" | "orbit";

interface Msg {
  from: "you" | "guide";
  text: string;
  actionHotspot?: string;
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
  const [day, setDay] = useState(true);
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
  const [atmOpen, setAtmOpen] = useState(false);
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
    setTimeout(() => {
      if (G.current !== g) return;
      const topic = contextOf(chatRef.current, threadId);
      g.guide.setContextTopic(topic);
      const res = g.guide.answer(text, g.player.pos);
      const nextContext = g.guide.getContextTopic();
      setChat((prev) =>
        applyContext(addMessage(prev, { from: "guide", text: res.text, actionHotspot: res.hotspotId }, threadId), threadId, nextContext)
      );
      // Restore the guide to the conversation actually on screen.
      const activeNow = chatRef.current.active;
      g.guide.setContextTopic(activeNow === threadId ? nextContext : contextOf(chatRef.current, activeNow));
      g.guide.speakLine(res.text);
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
      renderer.toneMappingExposure = 1.28;
      mount.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0x9fd0f5);
      scene.fog = new THREE.Fog(0x9fd0f5, 85, 250);
      const camera = new THREE.PerspectiveCamera(68, mount.clientWidth / mount.clientHeight, 0.06, 600);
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
      world = buildWorld(events);

      world.root.traverse((o) => {
        if (o instanceof THREE.Mesh && o.material && !Array.isArray(o.material) && o.material.transparent) o.castShadow = false;
      });
      scene.add(world.root);
      scene.environment = envRT.texture;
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

      const interactRay = (origin: THREE.Vector3, dir: THREE.Vector3): boolean => {
        raycaster.set(origin, dir);
        raycaster.far = 5.5;
        const hits = raycaster.intersectObjects(world.interactables, false);
        for (const hit of hits) {
          const h = hit.object.userData.hotspot as Hotspot | undefined;
          const d = hit.object.userData.door as Door | undefined;
          if (h) {
            audio.click();
            setPanel(h);
            if (h.action === "token") world.issueToken();
            else if (h.action === "atm" && !vrActive()) setAtmOpen(true);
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

      const quality = new QualityManager({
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
        get joy() { return joy; },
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
            if (modeRef.current === "fp") {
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
        if (e.code === "Space" && e.target instanceof HTMLElement && e.target.closest("button")) e.preventDefault();
        keys.add(e.code);
        if (e.code === "KeyE") interactAtNdc(0, 0);
        if (e.code === "KeyG") setChatOpen((v) => !v);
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
          raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
          raycaster.far = 4.2;
          const hits = raycaster.intersectObjects(world.interactables, false);
          let nh = "";
          for (const hit of hits) {
            const h = hit.object.userData.hotspot as Hotspot | undefined;
            const d = hit.object.userData.door as Door | undefined;
            if (h) {
              nh = `⌨️ E / tap — ${h.title}`;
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
          for (const h of world.hotspots) {
            const el = labels.get(h.id);
            if (!el) continue;
            const dXZ = Math.hypot(h.pos.x - p.x, h.pos.z - p.z);
            const dy = Math.abs(h.floorY - (p.y < -0.2 ? GY + 0.45 : Math.abs(p.y - 5.1) < 2 ? 5.1 : 0));
            if (dXZ > 14 || dy > 3.2 || curMode === "orbit") {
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
          }

          if (bubbleEl) {
            const now = performance.now() / 1000;
            if (guide.avatar.ready && (guide.speakingUntil > now || guide.mode === "tour" || guide.pos.distanceTo(p) < 7)) {
              const txt = guide.lastLine && guide.lastLine.length < 150 ? guide.lastLine : guide.speakingUntil > now ? guide.lastLine : "Ask me in chat (G)!";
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

        if (!vr.render(mount.clientWidth, mount.clientHeight)) renderer.render(scene, camera);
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
        people.dispose();
        assets.dispose();
        scene.traverse((ob) => {
          const m = ob as THREE.Mesh;
          if (m.isMesh && m.geometry) m.geometry.dispose();
          void m.userData;
        });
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
      showToast("Walk up the central ramp to the entrance — or press G to chat with your guide");
    }, 700);
  };

  const toggleDay = () => {
    const g = G.current;
    if (!g) return;
    const nd = !day;
    setDay(nd);
    g.world.setTimeOfDay(nd);
    g.vr.refreshMenu({ day: nd ? "☀️  DAY  → NIGHT" : "🌙  NIGHT → DAY" });
    const col = new THREE.Color(nd ? 0x9fd0f5 : 0x070d1e);
    g.scene.background = col;
    if (g.scene.fog) (g.scene.fog as THREE.Fog).color.copy(col);
  };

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

  const toggleMic = () => {
    if (!SRClass) return;
    const g = G.current;
    if (listening) {
      setListening(false);
      return;
    }
    try {
      const rec = new SRClass();
      rec.lang = "en-IN";
      rec.interimResults = false;
      rec.continuous = false;
      setListening(true);
      rec.onresult = (e) => {
        const txt = e.results[0]?.[0]?.transcript;
        if (txt) sendChat(txt);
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

  actionsRef.current = {
    day: toggleDay,
    sound: toggleSound,
    lobby: goLobby,
    tour: startTourFromUi,
    exit: () => G.current?.vr.exitImmersive(),
  };

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-slate-950 text-white">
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
          {peopleStatus !== "ready" && (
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
              <div className="hud-brand-sub text-[9px] font-medium text-sky-200">State Bank of India • Two-Storey Digital Flagship</div>
            </div>
            <span className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold ${day ? "bg-amber-300 text-amber-900" : "bg-indigo-300 text-indigo-950"}`}>
              {day ? "DAY" : "NIGHT"}
            </span>
          </div>

          {/* Top-center status */}
          <div className="pointer-events-none absolute left-1/2 top-2.5 z-20 flex -translate-x-1/2 flex-col items-center gap-1">
            {myToken != null && (
              <div className="rounded-full border border-emerald-300/40 bg-emerald-950/85 px-2.5 py-0.5 text-[10px] font-bold text-emerald-200 shadow-lg backdrop-blur">
                🎫 T-{String(myToken).padStart(3, "0")} • Serving T-{String(serving).padStart(3, "0")} • {queueAhead} ahead
              </div>
            )}
            {toast && (
              <div className="max-w-[72vw] rounded-xl border border-amber-300/30 bg-slate-950/85 px-3 py-1 text-center text-[10px] font-semibold text-amber-200 shadow-xl backdrop-blur">
                {toast}
              </div>
            )}
          </div>

          {/* Top-right controls */}
          <div className="absolute right-2.5 top-2.5 z-20 flex max-w-[62vw] flex-wrap items-center justify-end gap-1">
            <Pill active={mode === "fp"} onClick={() => switchMode("fp")} label="🚶 POV" title="First-person POV (key 1)" cls="hud-mode-label" />
            <Pill active={mode === "tp"} onClick={() => switchMode("tp")} label="🧍 Avatar" title="Third-person avatar (key 2)" cls="hud-mode-label" />
            <Pill active={mode === "cinematic"} onClick={() => switchMode("cinematic")} label="🎬 Cinema" title="Guided cinematic camera (key 3)" cls="hud-mode-label" />
            <Pill active={mode === "orbit"} onClick={() => switchMode("orbit")} label="🛰 Orbit" title="Orbit exterior view (key 4)" cls="hud-mode-label" />
            <Pill active={day} onClick={toggleDay} label={day ? "☀️" : "🌙"} title="Day / Night lighting" />
            <Pill active={sound} onClick={toggleSound} label={sound ? "🔊" : "🔇"} title="Ambient sound & voice" />
            <Pill active={chatOpen} onClick={() => setChatOpen((v) => !v)} label="🤖 Guide" title="Chat with AI guide (key G)" cls="hud-mode-label" />
            <Pill active={liftOpen} onClick={() => setLiftOpen((v) => !v)} label="🛗 Lift" title="Elevator control panel" cls="hud-mode-label" />
            <Pill
              active={false}
              onClick={() => void G.current?.vr.enterVR()}
              label="🥽 VR"
              title={
                vrAvail
                  ? "Enter immersive WebXR VR (Quest / PCVR) — thumbstick move, snap-turn, trigger to interact"
                  : "WebXR headset not detected here — use 📱 360° VR on a phone instead"
              }
              cls="hud-mode-label"
            />
            <Pill
              active={false}
              onClick={() => void G.current?.vr.startStereo360()}
              label="📱 360° VR"
              title="Fullscreen gyro look + stereoscopic side-by-side (phone / cardboard). Hold to walk, tap to interact."
              cls="hud-mode-label"
            />
            <Pill active={assetsOpen} onClick={() => setAssetsOpen((v) => !v)} label="📦 Assets" title="Place your own 3D models (.glb / .gltf) — move, rotate, scale, collide" cls="hud-mode-label" />
            <Pill active={helpOpen} onClick={() => setHelpOpen((v) => !v)} label="❓" title="Help, controls & graphics settings" />
          </div>

          {/* Tour banner */}
          {tourUi.running && (
            <div className="absolute left-1/2 top-20 z-20 flex w-[min(92vw,440px)] -translate-x-1/2 flex-col items-center gap-1.5 rounded-2xl border border-amber-300/35 bg-slate-950/85 px-3 py-2 shadow-xl backdrop-blur-md">
              <div className="text-center text-[11px] font-bold text-amber-200">🤖 Guided Tour — {tourUi.title}</div>
              <div className="flex flex-wrap justify-center gap-1.5">
                <button onClick={() => G.current?.guide.nextStop()} className="rounded-lg bg-sky-600 px-2 py-1 text-[10px] font-bold hover:bg-sky-500">Next stop ▶</button>
                <button
                  onClick={() => {
                    const g = G.current;
                    if (!g) return;
                    const gp = g.guide.pos;
                    g.player.teleport(gp.x + 1.4, gp.y, gp.z + 0.8, g.guide.yaw);
                    showToast("Teleported next to your guide");
                  }}
                  className="rounded-lg bg-amber-500 px-2 py-1 text-[10px] font-bold text-amber-950 hover:bg-amber-400"
                  title="Instantly teleport yourself next to the guide"
                >
                  Join Guide (teleport)
                </button>
                <button onClick={() => G.current?.guide.stopTour(true)} className="rounded-lg bg-red-700 px-2 py-1 text-[10px] font-bold hover:bg-red-600">Stop tour</button>
              </div>
            </div>
          )}

          {/* Crosshair & hint */}
          <div className="pointer-events-none absolute bottom-5 left-1/2 z-20 flex -translate-x-1/2 flex-col items-center gap-1.5">
            {mode === "fp" && <div className="h-3.5 w-3.5 rounded-full border-2 border-white/85 shadow" />}
            {hint && <div className="rounded-full border border-amber-300/50 bg-slate-950/85 px-3 py-1 text-[11px] font-bold text-amber-200 backdrop-blur">{hint}</div>}
            <div className="hud-bottom-tip rounded-full bg-slate-950/55 px-3 py-0.5 text-[10px] text-slate-200">
              WASD move • Shift run • Space jump • E interact • 1–4 cameras • G guide
            </div>
          </div>

          {/* Mobile joystick & buttons */}
          {isTouchDevice && (
            <>
              <div
                ref={joyRef}
                className="absolute bottom-6 left-4 z-20 flex h-28 w-28 touch-none items-center justify-center rounded-full border-2 border-white/30 bg-white/10 backdrop-blur-md"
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
                onPointerCancel={() => joystickReset()}
              >
                <div ref={knobRef} className="h-12 w-12 rounded-full border-2 border-white/60 bg-white/30 shadow-lg" />
              </div>
              <div className="absolute bottom-6 right-4 z-20 flex flex-col gap-2">
                <TouchActionBtn label="✋" onTap={() => G.current?.doInteractAt(0, 0)} />
                <TouchActionBtn label="⬆" onTap={() => G.current?.keys.add("Space")} onRelease={() => G.current?.keys.delete("Space")} />
                <TouchActionBtn label="🏃" onTap={(v) => { if (G.current) G.current.joy.run = v; }} />
              </div>
            </>
          )}

          {/* Hotspot detail card */}
          {panel && (
            <div className="hud-panel absolute bottom-20 right-2.5 z-30 w-[305px] rounded-2xl border border-white/20 bg-slate-950/92 p-3.5 shadow-2xl backdrop-blur-md">
              <div className="mb-1 flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-widest text-amber-300">Banking service</span>
                <button onClick={() => setPanel(null)} className="text-sm text-slate-400 hover:text-white">✕</button>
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
                    className="rounded-lg bg-amber-400 px-2.5 py-1.5 text-[11px] font-bold text-amber-950 hover:bg-amber-300"
                  >
                    🎫 Get Token
                  </button>
                )}
                {panel.action === "atm" && (
                  <button onClick={() => setAtmOpen(true)} className="rounded-lg bg-sky-400 px-2.5 py-1.5 text-[11px] font-bold text-sky-950 hover:bg-sky-300">
                    💳 ATM Demo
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
                <button onClick={() => setLiftOpen(false)} className="text-slate-400 hover:text-white">✕</button>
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
            <div className="hud-panel absolute bottom-20 left-2.5 z-30 flex h-[54vh] w-[330px] flex-col rounded-2xl border border-white/20 bg-slate-950/92 shadow-2xl backdrop-blur-md">
              <div className="flex items-center gap-2 border-b border-white/10 px-3 py-2">
                <div className="flex h-7 w-7 items-center justify-center rounded-full bg-[#0a3d91] text-xs font-bold">R</div>
                <div className="min-w-0">
                  <div className="text-xs font-extrabold">Riya — SBI AI Guide</div>
                  <div className="text-[10px] text-emerald-300">● context kept per conversation</div>
                </div>
                <button onClick={() => setChatOpen(false)} className="ml-auto text-slate-400 hover:text-white" aria-label="Close chat">✕</button>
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
              <div className="flex items-center justify-between gap-2 border-b border-white/10 px-3 py-1 text-[10px]">
                <span className="text-slate-400">Context</span>
                <span
                  data-chat-context={chatThread.context}
                  className="truncate font-semibold text-amber-200"
                  title="The guide follows up on this topic in this conversation"
                >
                  {chatThread.context || "nothing discussed yet"}
                </span>
              </div>

              <div className="flex flex-wrap gap-1 border-b border-white/10 px-2 py-1.5">
                <button onClick={startTourFromUi} className="rounded-lg bg-amber-400 px-2 py-1 text-[10px] font-bold text-amber-950 hover:bg-amber-300">🚩 Start Guided Tour</button>
                <button onClick={() => G.current?.guide.stopTour(true)} className="rounded-lg bg-white/10 px-2 py-1 text-[10px] font-bold text-slate-200 hover:bg-white/20">Stop Tour</button>
              </div>
              <div className="flex-1 space-y-2 overflow-y-auto px-3 py-2">
                {messages.map((m, i) => (
                  <div key={i} className={`flex flex-col ${m.from === "you" ? "items-end" : "items-start"}`}>
                    <div className={`max-w-[88%] rounded-xl px-2.5 py-1.5 text-[11px] leading-snug ${m.from === "you" ? "bg-[#0a3d91] text-white" : "bg-white/10 text-slate-100"}`}>
                      {m.text}
                    </div>
                    {m.actionHotspot && (
                      <button
                        onClick={() => {
                          const h = G.current?.world.hotspots.find((x) => x.id === m.actionHotspot);
                          if (h) guideMeTo(h);
                        }}
                        className="mt-1 rounded-lg bg-sky-500/20 px-2 py-0.5 text-[10px] font-bold text-sky-300 hover:bg-sky-500/30"
                      >
                        🤖 Walk me there →
                      </button>
                    )}
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap gap-1 px-2 pb-1.5">
                {["ATM", "Account opening", "Home loans", "Lockers", "Washrooms", "Lift to 1F"].map((q) => (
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
                  placeholder={SR_SUPPORTED ? "Type or tap 🎤 to speak…" : "Ask the guide anything…"}
                  className="min-w-0 flex-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs text-white outline-none focus:border-sky-400"
                />
                {SR_SUPPORTED && (
                  <button type="button" onClick={toggleMic} title="Voice input" className={`rounded-lg px-2 text-xs ${listening ? "bg-red-500 animate-pulse" : "bg-slate-700 hover:bg-slate-600"}`}>
                    {listening ? "■" : "🎤"}
                  </button>
                )}
                <button type="submit" className="rounded-lg bg-[#0a3d91] px-3 text-xs font-bold hover:bg-blue-700">➤</button>
              </form>
            </div>
          )}

          {/* Help / settings modal */}
          {helpOpen && (
            <div className="absolute left-1/2 top-1/2 z-40 w-[min(92vw,460px)] -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-white/20 bg-slate-950/96 p-4 shadow-2xl">
              <div className="mb-2 flex items-center justify-between">
                <div className="text-sm font-extrabold">Controls, Settings & Performance</div>
                <button onClick={() => setHelpOpen(false)} className="text-slate-400 hover:text-white">✕</button>
              </div>
              <ul className="space-y-1 text-[11px] leading-relaxed text-slate-300">
                <li>🚶 <b>1st person (1):</b> click scene to lock mouse, WASD walk, Shift run, Space jump, E interact.</li>
                <li>🧍 <b>3rd person (2):</b> your avatar follows your view — drag mouse or touch to turn, scroll/pinch to zoom.</li>
                <li>🎬 <b>Cinematic (3):</b> automated fly-through along walkable paths through the hall. 🛰 <b>Orbit (4):</b> free camera outside.</li>
                <li>📱 <b>Touch:</b> left joystick moves while right thumb drags the view — both work at once. Two fingers pinch-zoom.</li>
                <li>🛗 <b>Lifts:</b> take you between Ground (G) and First Floor (1); stairs on the west side work too.</li>
                <li>🔒 <b>Restricted rooms:</b> Vault, Staff areas and Manager cabin require guided tour or escort permission.</li>
                <li>📦 <b>Your own models:</b> open 📦 Assets, drop a <b>.glb</b> or <b>.gltf</b> onto the scene, then move / rotate / scale it with the handles. Tick <b>Collide</b> to make it solid and to reroute the crowd around it. Files are read from your device and are never uploaded.</li>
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
                  <li>🏛 <b>Branch, city &amp; furniture</b> — built here from primitives with hand-authored procedural PBR textures (no third-party files).</li>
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

      {atmOpen && <AtmDemo onClose={() => setAtmOpen(false)} audio={G.current?.audio} />}

      {!started && (
        <div className="absolute inset-0 z-50 flex items-center justify-center overflow-y-auto bg-gradient-to-br from-[#04122e] via-[#062a68] to-[#0f4bb3] p-4">
          <div className="my-auto w-[min(94vw,580px)] rounded-3xl border border-white/15 bg-white/5 p-5 text-center shadow-2xl backdrop-blur-xl sm:p-7">
            <div className="mx-auto mb-3 flex h-20 w-20 items-center justify-center rounded-full bg-white shadow-2xl">
              <SbiLogo className="h-16 w-16" />
            </div>
            <h1 className="text-2xl font-black tracking-tight sm:text-3xl">SBI Metaverse Flagship</h1>
            <p className="mt-1 text-xs font-bold uppercase tracking-[0.22em] text-amber-300">Two-Storey Digital Twin • State Bank of India</p>
            <p className="mx-auto mt-3 max-w-md text-xs leading-relaxed text-sky-100/90 sm:text-sm">
              Explore a full-scale two-storey SBI campus with PBR materials, working elevators, stairs &amp; accessible ramp, 24×7 ATM suite,
              teller counters, locker vault, washrooms, cabins and a living neighbourhood — guided by Riya, your AI avatar.
            </p>
            <div className="mt-4 grid grid-cols-2 gap-1.5 text-left text-[11px] font-medium text-sky-100 sm:grid-cols-3">
              {[
                "🚶 1st-person walkthrough",
                "🧍 3rd-person avatar",
                "🎬 Cinematic flythrough",
                "🛰 Orbit campus view",
                "🛗 Working lifts & stairs",
                "🤖 Guided 15-stop tour",
                "🎫 Token queue & PA",
                "💳 Virtual ATM demo",
                "🔒 Permission zones",
                "🌗 Day & night lighting",
                "🚦 City & traffic signals",
                "🥽 WebXR headset VR",
                "📱 360° stereo phone VR",
                "📱 Multitouch mobile",
              ].map((f) => (
                <div key={f} className="rounded-lg bg-white/10 px-2 py-1.5">{f}</div>
              ))}
            </div>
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

const isTouchDevice = typeof window !== "undefined" && ("ontouchstart" in window || navigator.maxTouchPoints > 0);

function Pill({ active, onClick, label, title, cls }: { active: boolean; onClick: () => void; label: string; title?: string; cls?: string }) {
  return (
    <button
      onClick={onClick}
      title={title}
      className={`rounded-xl border px-2 py-1 text-[11px] font-bold shadow-lg backdrop-blur-md transition ${cls ?? ""} ${
        active ? "border-amber-300 bg-amber-400 text-amber-950" : "border-white/15 bg-slate-900/75 text-slate-100 hover:bg-slate-800"
      }`}
    >
      {label}
    </button>
  );
}

function TouchActionBtn({ label, onTap, onRelease }: { label: string; onTap: (v: boolean) => void; onRelease?: () => void }) {
  const [on, setOn] = useState(false);
  const isToggle = label === "🏃";
  return (
    <button
      className={`flex h-12 w-12 items-center justify-center rounded-full border-2 text-lg font-bold shadow-xl backdrop-blur-md ${on ? "border-amber-300 bg-amber-400 text-amber-950" : "border-white/30 bg-slate-900/70 text-white"}`}
      onPointerDown={(e) => {
        e.preventDefault();
        if (isToggle) {
          const nv = !on;
          setOn(nv);
          onTap(nv);
        } else {
          onTap(true);
        }
      }}
      onPointerUp={() => {
        if (!isToggle) onRelease?.();
      }}
      onPointerLeave={() => {
        if (!isToggle) onRelease?.();
      }}
    >
      {label}
    </button>
  );
}

function AtmDemo({ onClose, audio }: { onClose: () => void; audio?: BranchAudio }) {
  const [balance, setBalance] = useState(148500);
  const [lines, setLines] = useState<string[]>(["SBI VIRTUAL ATM — SIMULATION", "Virtual Card: **** 4021", "Account: SBIN0000000 (Demo)"]);
  const [busy, setBusy] = useState(false);

  const act = (label: string, delta: number) => {
    setBusy(true);
    audio?.beep(1250, 0.05, 0.08);
    setTimeout(() => {
      if (delta < 0 && balance < -delta) {
        setLines((l) => [...l.slice(-7), "Insufficient funds (demo)"]);
      } else {
        setBalance((b) => b + delta);
        setLines((l) => [...l.slice(-7), label]);
      }
      setBusy(false);
      audio?.beep(880, 0.1, 0.1);
    }, 650);
  };

  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm">
      <div className="w-[min(94vw,380px)] rounded-3xl border-4 border-slate-700 bg-gradient-to-b from-slate-200 to-slate-400 p-3 text-slate-900 shadow-2xl">
        <div className="rounded-t-2xl bg-[#062a68] px-4 py-2.5 text-white">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <SbiLogo className="h-6 w-6" />
              <span className="text-sm font-black">SBI ATM</span>
            </div>
            <span className="rounded bg-amber-400 px-1.5 py-0.5 text-[9px] font-black text-amber-950">DEMO MODE</span>
          </div>
        </div>
        <div className="rounded-b-2xl bg-slate-900 p-3.5 font-mono text-emerald-300">
          <div className="mb-2 min-h-[96px] whitespace-pre-wrap text-[11px] leading-relaxed">{lines.join("\n")}</div>
          <div className="mb-3 rounded bg-black/60 p-2 text-xs font-bold text-white">
            Balance: ₹ {balance.toLocaleString("en-IN")} {busy ? " • processing…" : ""}
          </div>
          <div className="grid grid-cols-3 gap-1.5 text-[11px] font-bold">
            <button disabled={busy} onClick={() => act("WITHDRAW ₹500 OK", -500)} className="rounded bg-[#0a3d91] py-2 text-white hover:bg-blue-700 disabled:opacity-50">₹500</button>
            <button disabled={busy} onClick={() => act("WITHDRAW ₹1000 OK", -1000)} className="rounded bg-[#0a3d91] py-2 text-white hover:bg-blue-700 disabled:opacity-50">₹1000</button>
            <button disabled={busy} onClick={() => act("WITHDRAW ₹2000 OK", -2000)} className="rounded bg-[#0a3d91] py-2 text-white hover:bg-blue-700 disabled:opacity-50">₹2000</button>
            <button disabled={busy} onClick={() => act("DEPOSIT ₹2000 OK", 2000)} className="rounded bg-emerald-700 py-2 text-white hover:bg-emerald-600 disabled:opacity-50">+₹2000</button>
            <button disabled={busy} onClick={() => { setLines((l) => [...l.slice(-5), `BAL: ₹${balance}`, "STATEMENT PRINTED"]); audio?.click(); }} className="rounded bg-slate-600 py-2 text-white hover:bg-slate-500 disabled:opacity-50">Statement</button>
            <button onClick={onClose} className="rounded bg-red-700 py-2 text-white hover:bg-red-600">Eject ✕</button>
          </div>
        </div>
      </div>
    </div>
  );
}
