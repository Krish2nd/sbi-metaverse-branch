import type { Line } from "../bank/lang";
import type { IconName } from "./icons";
import { GRID, inland, inTown, LIMIT, onStreet } from "./roads";
import type { World } from "./world";

/** The world outside the branch as drawings for the map, in metres. North is up. */
export interface CityPlan {
  sea: string;
  streets: string;
  buildings: string;
}

/** A place in the city. Every one of them is on or beside a street, where a car can stop. */
export interface Sight {
  id: string;
  icon: IconName;
  name: Line;
  at: readonly [x: number, z: number];
  /** Camera direction on arrival. */
  yaw: number;
}

const W = Math.PI / 2;
export const SIGHTS: readonly Sight[] = [
  { id: "bank", icon: "door", name: ["The branch", "शाखा", "शाखा"], at: [0, 22], yaw: 0 },
  { id: "cars", icon: "car", name: ["Car park", "कार पार्किंग", "कार पार्किंग"], at: [-29.4, 9.6], yaw: 0 },
  { id: "promenade", icon: "walk", name: ["Sea front", "समुद्र किनारा", "समुद्रकिनारा"], at: [-82, 6], yaw: W },
  { id: "bridge", icon: "flag", name: ["Sea bridge", "समुद्री पुल", "सागरी पूल"], at: [-420, 29.5], yaw: -W * 0.6 },
  { id: "avenue", icon: "flag", name: ["Long avenue", "लंबा मार्ग", "लांब मार्ग"], at: [330, 29.5], yaw: -W },
  { id: "north", icon: "cube", name: ["North towers", "उत्तर के टावर", "उत्तरेचे टॉवर"], at: [434, -470], yaw: 0 },
  { id: "south", icon: "cube", name: ["South towers", "दक्षिण के टावर", "दक्षिणेचे टॉवर"], at: [744, 400], yaw: Math.PI },
  { id: "bay", icon: "globe", name: ["Bay view", "खाड़ी का नज़ारा", "खाडीचे दृश्य"], at: [-186, 560], yaw: W },
];

export function cityPlan(world: World): CityPlan {
  let sea = `M-2600 ${-LIMIT - 200}`;
  for (let z = -LIMIT - 200; z <= LIMIT + 200; z += 20) sea += `L${(12 - inland(0, z)).toFixed(0)} ${z}`;
  sea += `L-2600 ${LIMIT + 200}z`;
  let streets = "";
  const n = Math.floor(LIMIT / GRID);
  for (let i = -n; i <= n; i++)
    for (const along of [true, false]) {
      const k = i * GRID;
      let from: number | null = null;
      for (let s = -LIMIT; s <= LIMIT + 10; s += 10) {
        const [x, z] = along ? [k, s] : [s, k];
        const on = s <= LIMIT && inTown(x, z) && onStreet(x, z);
        if (on && from === null) from = s;
        else if (!on && from !== null) {
          streets += along ? `M${k} ${from}V${s - 10}` : `M${from} ${k}H${s - 10}`;
          from = null;
        }
      }
    }
  const buildings = world.horizon.buildings
    .filter(([x, z]) => Math.abs(x) < LIMIT + 60 && Math.abs(z) < LIMIT + 60)
    .map(([x, z, w, d]) => `M${(x - w / 2).toFixed(0)} ${(z - d / 2).toFixed(0)}h${w.toFixed(0)}v${d.toFixed(0)}h${(-w).toFixed(0)}z`)
    .join("");
  return { sea, streets, buildings };
}
