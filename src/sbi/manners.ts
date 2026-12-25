import * as THREE from "three";
import { GY } from "./city";

/** Why the guide is not at the visitor's side. */
export type Waiting = "washroom" | "private" | "stairs" | "outside" | "asked";

export interface Post {
  why: Waiting;
  at: THREE.Vector3;
  /** What she looks at while she waits. */
  look: THREE.Vector3;
}

const F1 = 5.1;
/** Just inside the main doors, clear of the way in and of their sensor. */
const ENTRANCE = { at: new THREE.Vector3(1.9, 0, 8.4), look: new THREE.Vector3(0, 0, 13) };
/** Where she meets people for the first time, beside the ramp. */
const WELCOME = { at: new THREE.Vector3(1.45, -0.32, 18.1), look: new THREE.Vector3(0, 0, 21) };

/**
 * Her own desk just inside the doors, on the east side of the lobby.
 * `chair` is where she sits facing the entrance; `approach` is the clear spot
 * behind the chair where she walks to settle into it, and rises to.
 */
export const DESK = {
  desk: new THREE.Vector3(8.8, 0, 9.55),
  chair: new THREE.Vector3(8.8, 0, 10.42),
  approach: new THREE.Vector3(8.8, 0, 11.3),
  look: new THREE.Vector3(2.0, 0, 7.9),
};
const DESK_POST = { at: DESK.approach, look: DESK.look };

const DOORS: { y: number; x: number; z: number; why: Waiting }[] = [
  ...[-13, -9.7, -6.45].map((x) => ({ y: 0, x, z: -8.6, why: "washroom" as const })),
  ...[0, 7.4].map((x) => ({ y: 0, x, z: -8.6, why: "private" as const })),
  ...[-2.7, 1.7, 6.1, 12, 18.9].map((x) => ({ y: F1, x, z: -8.6, why: "private" as const })),
  ...[-18.1, -14.5, -10.9].map((x) => ({ y: F1, x, z: 6.7, why: "washroom" as const })),
];

export const indoors = (p: THREE.Vector3): boolean => Math.abs(p.x) < 19.95 && p.z > -13.95 && p.z < 11.95 && p.y > -0.3;

function besideDoor(y: number, x: number, north: boolean): Post | null {
  let best: (typeof DOORS)[number] | null = null;
  for (const d of DOORS) if (d.y === y && d.z < 0 === north && (!best || Math.abs(d.x - x) < Math.abs(best.x - x))) best = d;
  if (!best) return null;
  const side = best.x > 17 ? -1.5 : 1.5;
  return {
    why: best.why,
    at: new THREE.Vector3(best.x + side, y, best.z + (north ? 1.35 : -1.35)),
    look: new THREE.Vector3(best.x, y, best.z),
  };
}

/**
 * Where a good host stands. She walks with the visitor through the public halls, waits by
 * the door of a washroom, a cabin or a staff area, takes the lift instead of the stairs, and
 * does not leave the branch. Null means she stays at the visitor's side.
 */
export function postFor(p: THREE.Vector3, state: { met: boolean; asked: boolean }): Post | null {
  if (!indoors(p)) {
    // Nobody has been inside yet: she waits where she said hello.
    return state.met ? { why: state.asked ? "asked" : "outside", ...(state.asked ? DESK_POST : ENTRANCE) } : { why: "outside", ...WELCOME };
  }
  if (state.asked) return { why: "asked", ...DESK_POST };
  // The fire stairs, including the landings between the floors
  if (p.x < -14.6 && p.z < -4.5) {
    const y = p.y > 3.6 ? F1 : 0;
    return { why: "stairs", at: new THREE.Vector3(-12.9, y, -5.2), look: new THREE.Vector3(-14.7, y, -5.7) };
  }
  const y = p.y > 2.6 ? F1 : 0;
  if (p.z < -8.6 && !(y === F1 && p.x < -4.6)) return besideDoor(y, p.x, true);
  if (y === F1 && p.z > 6.7 && p.x < -9.1) return besideDoor(y, p.x, false);
  // Behind the teller counters
  if (y === 0 && p.x > 17 && p.z < 2.4) return { why: "private", at: new THREE.Vector3(16.6, 0, 3.9), look: new THREE.Vector3(18.1, 0, 2.4) };
  return null;
}

/** Outdoors she stays with a visitor she has just led there, up to this far. */
export const OUTING = 7;
export const isOutside = (p: THREE.Vector3): boolean => !indoors(p) && p.y < GY + 0.6;
