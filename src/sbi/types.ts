import * as THREE from "three";

export interface Collider {
  min: THREE.Vector3;
  max: THREE.Vector3;
  enabled: boolean;
  label?: string;
  isDoor?: boolean;
  solidOnly?: boolean;
}

/** A place to sit. `pos` is on the floor under the cushion; people face along `rotY`. */
export interface Seat {
  pos: THREE.Vector3;
  rotY: number;
  /** Someone from the branch or another customer sits here. */
  taken: boolean;
  /** Eva's own desk chair: nobody may sit here, ever. */
  noSit?: boolean;
}

export interface Door {
  id: string;
  label: string;
  type: "slide" | "hinge" | "vault" | "barrier";
  center: THREE.Vector3;
  w: number;
  h: number;
  axis: "x" | "z";
  collider: Collider;
  locked: boolean;
  requiredAccess?: string;
  auto: boolean;
  open: number;
  target: number;
  speed: number;
  isExit?: boolean;
  apply: (t: number) => void;
}

export interface Hotspot {
  id: string;
  name: string;
  title: string;
  body: string;
  pos: THREE.Vector3;
  stand: THREE.Vector3;
  look: THREE.Vector3;
  floorY: number;
  action?: "token" | "atm" | "cdm" | "kiosk" | "info" | "lift" | "screen";
  area?: string;
}

export interface TourStop {
  id: string;
  title: string;
  pos: THREE.Vector3;
  look: THREE.Vector3;
  text: string;
  grant?: string;
}

export interface BranchEvents {
  onHotspot: (h: Hotspot) => void;
  onDoor: (d: Door) => void;
  onToken: (token: number, serving: number) => void;
  onServing: (serving: number) => void;
  onSay: (text: string) => void;
  onAccess: (area: string, granted: boolean) => void;
  onNotice: (text: string) => void;
}
