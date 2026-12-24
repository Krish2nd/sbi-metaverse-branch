import * as THREE from "three";
import type { AutoWalk } from "./autowalk";
import { freeSpot, overlapsAt } from "./physics";
import type { Player } from "./player";
import type { Seat } from "./types";
import type { World } from "./world";

/** Where someone stands before they sit down, and after they get up. */
const FRONT = 0.72;
/** Longer than this for the few steps to a chair: go straight there. */
const PATIENCE = 6;

/** Takes the visitor to a chair: up from the old one if they sit, a few steps, and down. */
export class Chairs {
  /** Up from the old chair, then straight onto this one. */
  private next: Seat | null = null;
  private time = 0;
  private start = 0;

  constructor(private readonly world: World, private readonly walk: AutoWalk, private readonly player: Player, private readonly sit: (seat: Seat) => void) {}

  private away(s: Seat): number {
    return Math.hypot(s.pos.x - this.player.pos.x, s.pos.z - this.player.pos.z);
  }

  go(seat: Seat): void {
    const p = this.player;
    this.next = null;
    this.time = 0;
    this.start = this.away(seat);
    if (!p.seat && this.away(seat) < 1.3) return this.sit(seat);
    const from = p.seat ? this.front(p.seat) : p.pos;
    const to = this.front(seat);
    const trip = { label: "the chair", goal: new THREE.Vector3(to.x, seat.pos.y, to.z), seat };
    if (this.clear(from, to, seat.pos.y)) return this.walk.straight(p, trip);
    // Between a table and its chairs there is no room to walk: up, and straight over.
    const room = this.world.nav.grids[this.world.nav.floorOf(seat.pos.y)].nearWalkable(to.x, to.z, 0.5);
    if (!room || this.walk.start(p, trip)) this.next = seat;
  }

  /** Free floor in front of a chair. */
  private front(s: Seat): { x: number; z: number } {
    const x = s.pos.x + Math.sin(s.rotY) * FRONT, z = s.pos.z + Math.cos(s.rotY) * FRONT;
    return freeSpot(this.world.spatial, x, s.pos.y, z, this.player.radius + 0.02, this.player.height, this.player.pos) ?? { x, z };
  }
  /** Nothing stands on the straight line. */
  private clear(a: { x: number; z: number }, b: { x: number; z: number }, y: number): boolean {
    const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.15);
    for (let i = 1; i < n; i++)
      if (overlapsAt(this.world.spatial, a.x + ((b.x - a.x) * i) / n, y, a.z + ((b.z - a.z) * i) / n, this.player.radius, this.player.height, 0.25)) return false;
    return true;
  }

  /** The walk to a chair is over. */
  ended(seat: Seat): void {
    this.next = seat;
  }

  /** True once they were too far away to sit down after all. */
  update(dt: number): boolean {
    const seat = this.walk.trip?.seat;
    // The way round would lead far away from it.
    if (seat && ((this.time += dt) > PATIENCE || this.away(seat) > this.start + 1)) {
      this.walk.stop();
      this.next = seat;
    }
    if (!this.next) return false;
    if (this.player.seat) {
      this.player.stand(this.world.spatial);
      return false;
    }
    const to = this.next;
    this.next = null;
    if (this.away(to) > 5.2) return true;
    this.sit(to);
    return false;
  }
}
