import { drop, shoreX } from "./horizon";

/** Street and plaza level outside. The floor of the branch is at 0. */
export const GY = -0.45;
/** The town is a grid of streets this far apart. The ground is painted with the same numbers. */
export const GRID = 62;
/** Half the width of a town street. */
export const STREET = 4.2;
/** How far from the branch people can go. */
export const LIMIT = 1500;
/** Roads around the grounds: the two avenues run along x, the side roads along z. */
export const SOUTH = 33;
export const NORTH = -30;
export const SIDE = 44;

/** Metres of land between a point and the water. */
export const inland = (x: number, z: number): number => x - shoreX(z);
export const onBridge = (x: number, z: number): boolean => x < -80 && Math.abs(z - SOUTH) < 7.4;
/** Height of the street, following the curve of the Earth. */
export const groundAt = (x: number, z: number): number => GY - drop(x, z);
/** Where the grid of the town begins. */
export const inTown = (x: number, z: number): boolean => Math.abs(x) > 90 || Math.abs(z - 2) > 86;

const gridLine = (v: number): boolean => Math.abs(v - Math.round(v / GRID) * GRID) < STREET;

/** Whether a street of the grid passes here. */
export const onStreet = (x: number, z: number): boolean => inTown(x, z) && inland(x, z) > 26 && (gridLine(x) || gridLine(z));

export function onRoad(x: number, z: number): boolean {
  if (Math.abs(x) <= 64 && ((z > 26 && z < 40) || (z > -36 && z < -24))) return true;
  if (z > -36 && z < 40 && Math.abs(Math.abs(x) - SIDE) < 6) return true;
  if (Math.abs(z - SOUTH) < 7 && Math.abs(x) >= 64) return true;
  if (Math.abs(z - NORTH) < 6 && x >= 64) return true;
  return onStreet(x, z);
}

/** The little wooden jetty on the west beach (z), where the boats are moored. */
export const JETTY_Z = 14;

/** Keeps people and cars out of the sea and on the map. */
export function stayOnLand(p: { x: number; z: number }, margin = 0): void {
  p.x = Math.max(-LIMIT, Math.min(LIMIT, p.x));
  p.z = Math.max(-LIMIT, Math.min(LIMIT, p.z));
  const edge = shoreX(p.z) + 13 + margin;
  if (p.x >= edge) return;
  if (Math.abs(p.z - SOUTH) < 7.6) {
    // Out on the bridge
    const side = 7.1 - margin;
    p.z = Math.max(SOUTH - side, Math.min(SOUTH + side, p.z));
  } else if (Math.abs(p.z - JETTY_Z) < 3.2) {
    // Out along the jetty to the boats — on its deck only. The pier ends at
    // shoreX-16; beyond (or beside) it is open water, and the land height
    // there is a fiction the visitor was visibly standing on.
    p.x = Math.max(p.x, shoreX(JETTY_Z) - 16.4);
    if (p.x < -80) {
      const side = Math.max(0.4, 1.7 - margin);
      p.z = Math.max(JETTY_Z - side, Math.min(JETTY_Z + side, p.z));
    }
  } else p.x = edge;
}
