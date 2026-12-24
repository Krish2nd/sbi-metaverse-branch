import type { Line } from "../bank/lang";
import type { IconName } from "./icons";
import type { World } from "./world";

/** A place on the map. `id` is the hotspot people walk to. */
export interface Place {
  id: string;
  icon: IconName;
  name: Line;
  floor: 0 | 1;
  /** Where the mark is, in metres. */
  at: readonly [x: number, z: number];
  /** Needs permission. */
  locked?: boolean;
  /** Only in the list, because its neighbour already has the mark. */
  quiet?: boolean;
}

export const PLACES: readonly Place[] = [
  { id: "token", icon: "ticket", name: ["Token machine", "टोकन मशीन", "टोकन मशीन"], floor: 0, at: [3.7, 10.3] },
  { id: "reception", icon: "users", name: ["Reception", "रिसेप्शन", "स्वागत कक्ष"], floor: 0, at: [-7.2, 8.9] },
  { id: "teller3", icon: "counter", name: ["Counters 1 to 5", "काउंटर 1 से 5", "काउंटर 1 ते 5"], floor: 0, at: [16.9, -3] },
  { id: "atm1", icon: "cash", name: ["ATMs", "ATM", "ATM"], floor: 0, at: [18.7, 9.9] },
  { id: "cdm", icon: "deposit", name: ["Cash deposit machine", "कैश डिपॉज़िट मशीन", "कॅश डिपॉझिट मशीन"], floor: 0, at: [13.3, 8.9] },
  { id: "kiosk1", icon: "screen", name: ["Self-service kiosks", "सेल्फ-सर्विस कियोस्क", "सेल्फ-सर्व्हिस कियोस्क"], floor: 0, at: [19, 4] },
  { id: "passbook", icon: "id", name: ["Passbook printer", "पासबुक प्रिंटर", "पासबुक प्रिंटर"], floor: 0, at: [19, 6.6], quiet: true },
  { id: "acc_open", icon: "id", name: ["Account opening", "खाता खोलना", "खाते उघडणे"], floor: 0, at: [8.6, -3.7] },
  { id: "loan", icon: "percent", name: ["Loans", "लोन", "कर्ज"], floor: 0, at: [12.6, -3.7] },
  { id: "cservice", icon: "card", name: ["Customer service", "ग्राहक सेवा", "ग्राहक सेवा"], floor: 0, at: [8.6, 1.5] },
  { id: "insur", icon: "shield", name: ["Insurance and investment", "बीमा और निवेश", "विमा आणि गुंतवणूक"], floor: 0, at: [12.6, 1.5] },
  { id: "yono", icon: "cube", name: ["YONO help", "YONO मदद", "YONO मदत"], floor: 0, at: [10.6, -8] },
  { id: "forms", icon: "form", name: ["Writing desk with slips", "पर्चियों वाली मेज़", "स्लिपांचे टेबल"], floor: 0, at: [2.6, -3.6] },
  { id: "leaflets", icon: "leaflet", name: ["Leaflets", "जानकारी पर्चे", "माहितीपत्रके"], floor: 0, at: [-19, 8.7] },
  { id: "water", icon: "water", name: ["Drinking water", "पीने का पानी", "पिण्याचे पाणी"], floor: 0, at: [-14.2, -6.7] },
  { id: "lounge", icon: "seat", name: ["Waiting lounge", "प्रतीक्षा लाउंज", "प्रतीक्षा कक्ष"], floor: 0, at: [-8.7, 0.6] },
  { id: "priority", icon: "seat", name: ["Priority lounge", "प्राथमिकता लाउंज", "प्राधान्य लाउंज"], floor: 0, at: [-18, 3.9] },
  { id: "help_screen", icon: "screen", name: ["Digital help screen", "डिजिटल मदद स्क्रीन", "डिजिटल मदत स्क्रीन"], floor: 0, at: [5.4, 4.1] },
  { id: "lifts_gf", icon: "lift", name: ["Lifts", "लिफ़्ट", "लिफ्ट"], floor: 0, at: [-18.7, -2.2] },
  { id: "wc_men_gf", icon: "toilet", name: ["Men's washroom", "पुरुष शौचालय", "पुरुष स्वच्छतागृह"], floor: 0, at: [-13.1, -11.2] },
  { id: "wc_women_gf", icon: "toilet", name: ["Women's washroom", "महिला शौचालय", "महिला स्वच्छतागृह"], floor: 0, at: [-9.8, -11.2] },
  { id: "wc_acc_gf", icon: "toilet", name: ["Accessible washroom", "सुगम शौचालय", "सुलभ स्वच्छतागृह"], floor: 0, at: [-6.5, -11.2] },
  { id: "vault", icon: "lock", name: ["Lockers and vault", "लॉकर और तिजोरी", "लॉकर आणि तिजोरी"], floor: 0, at: [0, -11.2], locked: true },
  { id: "staff_cash", icon: "lock", name: ["Cash office", "कैश ऑफ़िस", "रोख कार्यालय"], floor: 0, at: [10.5, -11], locked: true },
  { id: "ramp", icon: "door", name: ["Main entrance and ramp", "मुख्य द्वार और रैंप", "मुख्य प्रवेशद्वार आणि रॅम्प"], floor: 0, at: [0, 15.6] },

  { id: "lifts_ff", icon: "lift", name: ["Lifts", "लिफ़्ट", "लिफ्ट"], floor: 1, at: [-18.7, -2.2] },
  { id: "conf", icon: "users", name: ["Conference hall", "सम्मेलन कक्ष", "परिषद कक्ष"], floor: 1, at: [-9.8, -11] },
  { id: "rm1", icon: "user", name: ["Wealth manager", "वेल्थ मैनेजर", "वेल्थ मॅनेजर"], floor: 1, at: [-2.7, -11] },
  { id: "rm2", icon: "user", name: ["NRI manager", "NRI मैनेजर", "NRI मॅनेजर"], floor: 1, at: [1.7, -11] },
  { id: "rm3", icon: "home", name: ["Home loan manager", "गृह लोन मैनेजर", "गृहकर्ज मॅनेजर"], floor: 1, at: [6.1, -11] },
  { id: "mgr", icon: "lock", name: ["Branch manager", "शाखा प्रबंधक", "शाखा व्यवस्थापक"], floor: 1, at: [11.8, -11], locked: true },
  { id: "ff_staff", icon: "lock", name: ["Operations office", "संचालन कार्यालय", "कामकाज कार्यालय"], floor: 1, at: [17.7, -11], locked: true },
  { id: "credit", icon: "percent", name: ["Loan processing", "लोन प्रोसेसिंग", "कर्ज प्रक्रिया"], floor: 1, at: [10.2, -4.6] },
  { id: "ff_print", icon: "upload", name: ["Printers", "प्रिंटर", "प्रिंटर"], floor: 1, at: [18.9, -2.6] },
  { id: "premium", icon: "seat", name: ["Premium lounge", "प्रीमियम लाउंज", "प्रीमियम लाउंज"], floor: 1, at: [-10.2, 2.2] },
  { id: "coffee", icon: "water", name: ["Coffee", "कॉफ़ी", "कॉफी"], floor: 1, at: [-13.4, 1.2] },
  { id: "forex", icon: "globe", name: ["Foreign exchange", "विदेशी मुद्रा", "परकीय चलन"], floor: 1, at: [8.4, 9.4] },
  { id: "tablets", icon: "practice", name: ["Practice table", "अभ्यास की मेज़", "सरावाचे टेबल"], floor: 1, at: [16.6, 8.8] },
  { id: "ff_wash", icon: "toilet", name: ["Washrooms", "शौचालय", "स्वच्छतागृह"], floor: 1, at: [-15.7, 9] },
  { id: "wc_ff_a", icon: "toilet", name: ["Accessible washroom", "सुगम शौचालय", "सुलभ स्वच्छतागृह"], floor: 1, at: [-11, 9] },
];

/** What the map draws of one floor: path data in metres. */
export interface FloorPlan {
  walls: string;
  doors: string;
  things: string;
}
export const FLOOR_Y = [0, 5.1] as const;

/** Draws the plan from the walls and furniture that also stop the visitor, so it is always right. */
export function floorPlans(world: World): FloorPlan[] {
  return FLOOR_Y.map((y, floor) => {
    const plan: FloorPlan = { walls: "", doors: "", things: "" };
    for (const c of world.colliders) {
      if (c.max.y < y + 0.35 || c.min.y > y + 1.6) continue;
      if (c.max.x < -20.6 || c.min.x > 20.6 || c.max.z < -14.6 || c.min.z > (floor ? 13 : 24)) continue;
      if (c.label === "ramp surface" || c.label === "FF slab" || c.label === "tree") continue;
      const x0 = Math.max(c.min.x, -20.6), x1 = Math.min(c.max.x, 20.6);
      const z0 = Math.max(c.min.z, -14.6), z1 = Math.min(c.max.z, 24);
      const kind = c.isDoor ? "doors" : c.max.y > y + 2.1 || /rail|balustrade/.test(c.label ?? "") ? "walls" : "things";
      const f = (n: number): number => Math.round(n * 100) / 100;
      plan[kind] += `M${f(x0)} ${f(z0)}h${f(x1 - x0)}v${f(z1 - z0)}h${f(x0 - x1)}z`;
    }
    return plan;
  });
}
/** The opening in the upper floor, above the hall. */
export const VOID = { x0: -4.2, x1: 4.1, z0: 1.2, z1: 7.2 } as const;
