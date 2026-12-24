import * as THREE from "three";
import type { MaterialLib } from "./materials";
import { drawSbiLogo, makeCanvas, toTex } from "./materials";
import { addSeat, coffeeTable, EAST, execDesk, flushSignOn, hangingSign, NORTH, Placer, placeCollider, planter, sofa, SOUTH, taskChair, visitorChair, waterCooler, WEST, type PropEnv } from "./props";
import type { StaffPost } from "./world";

const Y = 5.1;
const G = "FF";

export interface Place {
  x: number;
  y: number;
  z: number;
  rotY: number;
}
interface Room {
  env: PropEnv;
  mats: MaterialLib;
  staffPosts: StaffPost[];
  /** People who only sit. */
  sitters: Place[];
}

/** The wide window of the premium lounge, as a hole in the west wall: along z, then up. */
export const SEA_WINDOW = { z0: 0.95, z1: 6.25, y0: 5.66, y1: 8.32 };

/** A soft chair for one. Faces local +z. */
function armchair(env: PropEnv, x: number, z: number, rotY: number): void {
  const m = env.mats.mats;
  const p = new Placer(env, x, Y, z, rotY, G);
  for (const sx of [-0.33, 0.33]) for (const sz of [-0.3, 0.3]) p.cyl(m.sbiGold, 0.016, 0.012, 0.16, sx, 0.08, sz, 0, 0, 0, 8);
  p.box(m.leatherTan, 0.8, 0.2, 0.76, 0, 0.26, 0);
  p.box(m.leatherTan, 0.52, 0.11, 0.58, 0, 0.4, 0.07);
  p.box(m.leatherTan, 0.56, 0.52, 0.15, 0, 0.68, -0.3, -0.13);
  for (const s of [-1, 1]) p.box(m.leatherTan, 0.14, 0.3, 0.74, s * 0.34, 0.5, 0);
  placeCollider(env, x, Y, z, rotY, 0.82, 0.78, 0.9, "armchair");
  addSeat(env, x, Y, z, rotY, 0, 0.1);
}

/** A picture on a screen or a board, drawn once. */
function board(w: number, h: number, draw: (c: CanvasRenderingContext2D, w: number, h: number) => void): THREE.MeshBasicMaterial {
  const [c, ctx] = makeCanvas(w, h);
  draw(ctx, w, h);
  const tex = toTex(c);
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, color: 0xe2e2e2 });
}

function lounge({ env, mats, staffPosts, sitters }: Room): void {
  const m = mats.mats;
  const b = env.b;
  // Rug, just above the stone
  b.box(m.rug, 9.2, 0.012, 4.5, -14.0, Y + 0.006, 3.0, { group: G, shadow: false });
  for (const z of [0.72, 5.28]) b.box(m.sbiGold, 9.2, 0.014, 0.05, -14.0, Y + 0.007, z, { group: G, shadow: false });

  // Chairs at the window look out to sea
  for (const z of [1.45, 2.75, 4.25, 5.35]) armchair(env, -18.0, z, WEST);
  for (const z of [2.1, 4.8]) {
    const p = new Placer(env, -18.75, Y, z, 0, G);
    p.cyl(m.marble, 0.24, 0.24, 0.03, 0, 0.5, 0, 0, 0, 0, 24);
    p.cyl(m.sbiGold, 0.02, 0.02, 0.48, 0, 0.25, 0, 0, 0, 0, 10);
    p.cyl(m.sbiGold, 0.16, 0.16, 0.015, 0, 0.01, 0, 0, 0, 0, 20);
    placeCollider(env, -18.75, Y, z, 0, 0.42, 0.42, 0.52, "side table");
  }
  sitters.push({ x: -18.1, y: Y, z: 5.35, rotY: WEST });

  sofa(env, -14.9, Y, 4.75, NORTH, G, true);
  coffeeTable(env, -14.9, Y, 3.62, G);

  // Coffee counter with a slatted wall behind it
  {
    const p = new Placer(env, -13.5, Y, 0.72, SOUTH, G);
    p.box(m.woodDark, 3.1, 2.5, 0.06, 0, 1.25, -0.3);
    for (let i = 0; i < 26; i++) p.box(m.wood, 0.06, 2.46, 0.04, -1.5 + i * 0.12, 1.25, -0.25);
    for (let i = 0; i < 26; i++) p.box(m.wood, 0.06, 2.46, 0.04, -1.5 + i * 0.12, 1.25, -0.35);
    p.box(m.sbiGold, 3.14, 0.04, 0.14, 0, 2.52, -0.3);
    p.box(m.wood, 2.9, 0.88, 0.5, 0, 0.46, 0.02);
    p.box(m.marble, 3.0, 0.05, 0.6, 0, 0.925, 0.02);
    p.box(m.goldGlow, 2.8, 0.015, 0.02, 0, 0.88, 0.285);
    for (const x of [-0.72, 0, 0.72]) p.box(m.sbiGold, 0.16, 0.014, 0.02, x, 0.7, 0.28);
    // Shelf with a warm strip of light, cups and jars
    p.box(m.wood, 2.4, 0.04, 0.22, 0, 1.72, -0.14);
    p.box(m.goldGlow, 2.3, 0.012, 0.02, 0, 1.692, -0.06);
    for (let i = 0; i < 9; i++) p.cyl(i % 3 ? m.whiteMatte : m.sbiBlue, 0.04, 0.03, 0.08, -1.05 + i * 0.16, 1.78, -0.12, 0, 0, 0, 12);
    for (const x of [0.6, 0.8, 1.0]) {
      p.cyl(m.leatherTan, 0.06, 0.06, 0.15, x, 1.815, -0.13, 0, 0, 0, 14);
      p.cyl(m.sbiGold, 0.062, 0.062, 0.025, x, 1.9, -0.13, 0, 0, 0, 14);
    }
    // The machine
    p.box(m.chrome, 0.46, 0.44, 0.38, -0.02, 1.17, -0.02);
    p.box(m.plasticDark, 0.5, 0.05, 0.42, -0.02, 1.41, -0.02);
    p.box(m.plasticDark, 0.34, 0.24, 0.03, -0.02, 1.12, 0.17);
    p.screen(m.screenGlow, 0.18, 0.09, -0.02, 1.32, 0.172);
    for (const x of [-0.08, 0.04]) p.cyl(m.steelDark, 0.012, 0.012, 0.07, x, 1.2, 0.21, 0, 0, 0, 8);
    p.box(m.steel, 0.36, 0.02, 0.18, -0.02, 0.962, 0.18);
    p.cyl(m.whiteMatte, 0.036, 0.027, 0.075, -0.02, 1.01, 0.21, 0, 0, 0, 14);
    for (let i = 0; i < 4; i++) p.cyl(m.whiteMatte, 0.037, 0.028, 0.075, -0.6, 0.99 + i * 0.02, 0.1, 0, 0, 0, 12);
    p.cyl(m.steel, 0.075, 0.075, 0.24, 0.62, 1.07, 0.06, 0, 0, 0, 18);
    p.cyl(m.plasticDark, 0.07, 0.075, 0.04, 0.62, 1.21, 0.06, 0, 0, 0, 18);
    placeCollider(env, -13.5, Y, 0.7, SOUTH, 3.12, 0.72, 2.5, "coffee counter");
    for (const x of [-14.6, -13.5, -12.4]) {
      b.cyl(m.steelDark, 0.008, 0.008, 1.2, x, 8.35, 1.35, { group: G });
      b.cyl(m.sbiGold, 0.05, 0.13, 0.16, x, 7.7, 1.35, { group: G });
      b.cyl(m.lightPanel, 0.1, 0.1, 0.02, x, 7.62, 1.35, { group: G, shadow: false });
    }
  }
  hangingSign(env, 3.0, 0.5, mats.sign("PREMIUM LOUNGE", "Coffee • Sea view • Planning", { logo: true, fs: 0.74 }), -13.5, 8.2, 0.42, NORTH, 9.0, G);

  // Ritu, the relationship manager
  execDesk(env, -11.5, Y, 2.5, EAST, G, 1.9);
  taskChair(env, -12.38, Y, 2.5, EAST, G, m.leatherBlack);
  staffPosts.push({ x: -12.38, y: Y, z: 2.5, rotY: EAST, state: "sit", style: "formal", female: true, waveOnApproach: true, job: "premium" });
  for (const z of [1.95, 3.05]) visitorChair(env, -10.64, Y, z, WEST, G);

  planter(env, -9.4, Y, 1.1, G, 1.25);
  planter(env, -9.5, Y, 5.0, G, 1.25);
  planter(env, -19.3, Y, 6.05, G, 0.9);
  // Tall lamp beside the sofa
  {
    const p = new Placer(env, -11.5, Y, 0.75, 0, G);
    p.cyl(m.steelDark, 0.15, 0.15, 0.02, 0, 0.01, 0, 0, 0, 0, 20);
    p.cyl(m.sbiGold, 0.012, 0.012, 1.5, 0, 0.76, 0, 0, 0, 0, 8);
    p.cyl(m.goldGlow, 0.13, 0.2, 0.26, 0, 1.6, 0, 0, 0, 0, 20);
    placeCollider(env, -11.5, Y, 0.75, 0, 0.3, 0.3, 1.7, "floor lamp");
  }
  waterCooler(env, -16.3, Y, 6.32, NORTH, G);
}

const RATES: [string, string, string][] = [["US dollar", "USD", "88"], ["Euro", "EUR", "102"], ["Pound", "GBP", "117"], ["Dirham", "AED", "24"]];

function forex({ env, mats, staffPosts, sitters }: Room): void {
  const m = mats.mats;
  // Curved look: a wood front with a steel top edge
  execDesk(env, 8.4, Y, 9.5, NORTH, G, 2.3);
  taskChair(env, 8.4, Y, 10.4, NORTH, G);
  staffPosts.push({ x: 8.4, y: Y, z: 10.4, rotY: NORTH, state: "type", style: "formal", female: false, waveOnApproach: true, job: "forex" });
  for (const x of [7.85, 8.95]) visitorChair(env, x, Y, 8.62, SOUTH, G);
  const rates = board(768, 432, (c, w, h) => {
    c.fillStyle = "#04152f";
    c.fillRect(0, 0, w, h);
    drawSbiLogo(c, 58, 52, 30);
    c.fillStyle = "#fff";
    c.font = "bold 40px Arial";
    c.textBaseline = "middle";
    c.fillText("FOREIGN EXCHANGE", 108, 54);
    c.font = "bold 38px Arial";
    RATES.forEach(([name, code, rate], i) => {
      const y = 134 + i * 62;
      c.fillStyle = i % 2 ? "#0a2450" : "#0d2c61";
      c.fillRect(24, y - 28, w - 48, 56);
      c.fillStyle = "#f2b632";
      c.fillText(code, 48, y);
      c.fillStyle = "#cfe0ff";
      c.fillText(name, 190, y);
      c.fillStyle = "#fff";
      c.textAlign = "right";
      c.fillText(`₹${rate}`, w - 50, y);
      c.textAlign = "left";
    });
    c.fillStyle = "#9fb6da";
    c.font = "26px Arial";
    c.fillText("Practice rates, not today's rates", 48, 398);
  });
  flushSignOn(env, 2.7, 1.52, rates, 8.4, 7.05, 11.7, 0, -1, G, m.plasticDark);
  // Wood behind the desk, up to the board
  for (let i = 0; i < 44; i++) env.b.box(m.wood, 0.07, 2.9, 0.04, 6.25 + i * 0.1, Y + 1.45, 11.78, { group: G, shadow: false });
  env.b.solid(8.4, Y, 11.74, 4.44, 2.94, 0.14, "forex wall");
  env.b.box(m.sbiGold, 4.44, 0.04, 0.07, 8.4, Y + 2.92, 11.77, { group: G, shadow: false });
  // Waiting place beside the desk
  sofa(env, 12.0, Y, 9.7, WEST, G);
  sitters.push({ x: 11.9, y: Y, z: 9.14, rotY: WEST });
  planter(env, 5.7, Y, 11.1, G, 1.25);
  planter(env, 12.1, Y, 11.25, G);
}

function practiceTable({ env, mats, sitters }: Room): void {
  const m = mats.mats;
  const p = new Placer(env, 16.6, Y, 8.7, 0, G);
  p.box(m.wood, 3.0, 0.05, 0.95, 0, 0.74, 0);
  p.box(m.sbiGold, 3.02, 0.012, 0.97, 0, 0.71, 0);
  for (const x of [-1.32, 1.32]) p.box(m.steelDark, 0.07, 0.7, 0.8, x, 0.35, 0);
  p.box(m.steelDark, 2.6, 0.05, 0.05, 0, 0.3, 0);
  // Four tablets on stands, two on each side
  for (const s of [-1, 1])
    for (const x of [-0.75, 0.75]) {
      const q = new Placer(env, 16.6 + x, Y + 0.765, 8.7 + s * 0.24, s > 0 ? SOUTH : NORTH, G);
      q.box(m.steelDark, 0.12, 0.012, 0.1, 0, 0.006, 0);
      q.box(m.steelDark, 0.02, 0.12, 0.02, 0, 0.06, -0.03);
      q.box(m.plasticDark, 0.3, 0.21, 0.012, 0, 0.13, 0, -0.5);
      q.screen(m.screenGlow, 0.27, 0.18, 0, 0.134, 0.0085, -0.5);
    }
  placeCollider(env, 16.6, Y, 8.7, 0, 3.02, 0.97, 0.9, "practice table");
  for (const x of [15.85, 17.35]) {
    visitorChair(env, x, Y, 7.86, SOUTH, G);
    visitorChair(env, x, Y, 9.54, NORTH, G);
  }
  sitters.push({ x: 15.85, y: Y, z: 9.54, rotY: NORTH });
  hangingSign(env, 2.8, 0.5, mats.sign("PRACTICE TABLE", "Try it here first. No real money.", { logo: true, fs: 0.72 }), 16.6, 7.9, 8.7, NORTH, 9.0, G);
  planter(env, 19.2, Y, 11.2, G, 1.25);
  flushSignOn(env, 0.95, 1.42, mats.poster("STOP. THINK.", "Never share your OTP", "Call 1930"), 19.8, 6.9, 8.0, -1, 0, G);
  flushSignOn(env, 0.95, 1.42, mats.poster("PRACTISE FIRST", "UPI, ATM, slips, cards", "Free"), 19.8, 6.9, 9.6, -1, 0, G);
}

const SLIDES: [string, string[]][] = [
  ["Keep these secret", ["OTP, PIN, CVV and password.", "The bank never asks for them,", "not on the phone, not in a message."]],
  ["A PIN is only for paying", ["You never need your UPI PIN", "to receive money.", "If someone asks for it, stop."]],
  ["If money is gone", ["Call 1930 at once.", "Block the card or the account.", "Then report it at cybercrime.gov.in."]],
];

/** The open class. Gives back what turns the pages on the big screen. */
function classroom({ env, mats, staffPosts, sitters }: Room, root: THREE.Object3D): (t: number) => void {
  const m = mats.mats;
  const [canvas, c] = makeCanvas(1024, 512);
  const tex = toTex(canvas);
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  const draw = (i: number): void => {
    const [title, lines] = SLIDES[i];
    c.fillStyle = "#f6f8fc";
    c.fillRect(0, 0, 1024, 512);
    c.fillStyle = "#0a3d91";
    c.fillRect(0, 0, 1024, 118);
    drawSbiLogo(c, 70, 59, 36);
    c.textBaseline = "middle";
    c.fillStyle = "#fff";
    c.font = "bold 54px Arial";
    c.fillText(title, 134, 62);
    c.fillStyle = "#1a2b45";
    c.font = "bold 46px Arial";
    lines.forEach((l, k) => c.fillText(l, 60, 200 + k * 82));
    SLIDES.forEach((_, k) => {
      c.fillStyle = k === i ? "#f2b632" : "#c3cee0";
      c.fillRect(60 + k * 60, 462, 44, 10);
    });
    tex.needsUpdate = true;
  };
  draw(0);
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 2.1), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, color: 0xd8d8d8 }));
  screen.position.set(-10.1, Y + 1.95, -13.74);
  root.add(screen);
  env.b.box(m.plasticDark, 4.32, 2.22, 0.05, -10.1, Y + 1.95, -13.77, { group: G });

  // A small stand for the teacher's notes
  const p = new Placer(env, -7.3, Y, -11.95, SOUTH, G);
  p.box(m.wood, 0.55, 0.05, 0.42, 0, 1.06, 0, 0.18);
  p.box(m.woodDark, 0.1, 1.04, 0.1, 0, 0.52, 0);
  p.box(m.woodDark, 0.46, 0.04, 0.36, 0, 0.02, 0);
  p.box(m.paper, 0.22, 0.01, 0.3, 0, 1.092, 0, 0.18);
  placeCollider(env, -7.3, Y, -11.95, SOUTH, 0.55, 0.42, 1.1, "lectern");
  staffPosts.push({ x: -6.7, y: Y, z: -12.35, rotY: -0.35, state: "stand", style: "formal", female: false, waveOnApproach: true, job: "trainer" });

  // Two rows, with the way in through the middle
  for (const z of [-11.0, -9.65]) for (const x of [-12.8, -11.8, -10.8, -8.4, -7.4, -6.4]) visitorChair(env, x, Y, z, NORTH, G);
  for (const [x, z] of [[-11.8, -11.0], [-8.4, -11.0], [-12.8, -9.65], [-6.4, -9.65]]) sitters.push({ x, y: Y, z, rotY: NORTH });
  planter(env, -14.0, Y, -13.1, G, 1.25);
  planter(env, -5.5, Y, -13.2, G);

  let page = 0;
  return (t) => {
    const now = Math.floor(t / 14) % SLIDES.length;
    if (now !== page) draw((page = now));
  };
}

/** The premium lounge, the exchange desk, the practice table and the open class. */
export function buildUpstairs(room: Room, root: THREE.Object3D): (t: number) => void {
  lounge(room);
  forex(room);
  practiceTable(room);
  return classroom(room, root);
}
