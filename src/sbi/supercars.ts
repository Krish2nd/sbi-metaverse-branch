import * as THREE from "three";

/**
 * The luxury collection: real supercars (Ferrari, Lamborghini, McLaren) loaded from
 * `models/luxury/*.glb`, with the hand-drawn profile cars of `buildLuxuryCar` standing
 * in until the model arrives — and whenever it cannot load. Front is +z, origin at
 * ground centre, so they drop into the same Vehicle shape as the rest.
 */

import { steeringWheel } from "./steering";

export interface LuxSpec {
  name: string;
  paint: number;
  top: number;
  accel: number;
  length: number;
  width: number;
  wheelbase: number;
  wheelR: number;
  hoodH: number;
  roofRise: number;
  cabinX: number; // shape x of the windshield base (front +)
  cabinLen: number;
  roadster?: boolean;
  spoiler?: boolean;
  upright?: boolean;
  pillars?: boolean;
  blurb: [string, string, string];
  /** The real-car model file under models/luxury/, when there is one. */
  file?: string;
  /** Matches the model's paint material(s) by name, for repainting. */
  paintTest?: string;
  /** Side the real model's steering wheel sits on, measured from its geometry: +1 = car's left (+x). Absent: the built car's right-hand drive. */
  steerSide?: 1 | -1;
}

export const LUX_SPECS: LuxSpec[] = [
  {
    name: "Ferrari SF90 XX", paint: 0x9aa0a4, top: 72, accel: 10.5,
    length: 4.71, width: 1.98, wheelbase: 2.65, wheelR: 0.34,
    hoodH: 0.72, roofRise: 0.42, cabinX: 0.55, cabinLen: 1.9, spoiler: true,
    file: "sf90.glb", paintTest: "Paint_Material",
    steerSide: 1,
    blurb: ["Ferrari's plug-in hybrid flagship, in XX trim.", "फ़रारी की प्लग-इन हाइब्रिड फ्लैगशिप, XX अंदाज़ में।", "फेरारीचा प्लग-इन हायब्रिड फ्लॅगशिप, XX रूपात."],
  },
  {
    name: "Lamborghini Revuelto", paint: 0xe85d04, top: 72, accel: 11,
    length: 4.97, width: 2.05, wheelbase: 2.68, wheelR: 0.35,
    hoodH: 0.78, roofRise: 0.42, cabinX: 0.5, cabinLen: 1.95, spoiler: true,
    file: "revuelto.glb", paintTest: "Paint_Material",
    steerSide: 1,
    blurb: ["A V12 hybrid widemouth with scissor doors.", "V12 हाइब्रिड, चौड़े मुँह और सीज़र दरवाज़ों के साथ।", "V12 हायब्रिड, रुंद तोंड आणि सिझर दरवाजांसह."],
  },
  {
    name: "McLaren Elva", paint: 0x3a3f44, top: 66, accel: 10,
    length: 4.57, width: 2.0, wheelbase: 2.67, wheelR: 0.34,
    hoodH: 0.68, roofRise: 0, cabinX: 0.55, cabinLen: 1.7, roadster: true,
    file: "elva.glb", paintTest: "Paint_Material",
    steerSide: 1,
    blurb: ["A windscreen-less roadster built for the sea road.", "बिना विंडशील्ड वाली रोडस्टर, समुद्री सड़क के लिए बनी।", "विंडशील्ड नसलेली रोडस्टर, सागरी रस्त्यासाठी बनवलेली."],
  },
  {
    name: "McLaren Artura", paint: 0x2e6b34, top: 64, accel: 9.5,
    length: 4.54, width: 1.93, wheelbase: 2.64, wheelR: 0.34,
    hoodH: 0.74, roofRise: 0.42, cabinX: 0.58, cabinLen: 1.9,
    file: "artura.glb", paintTest: "Paint_Material",
    steerSide: 1,
    blurb: ["McLaren's hybrid coupé: light, sharp, flowing.", "मैक्लारेन की हाइब्रिड कूपे: हल्की, तेज़, बहती हुई।", "मॅक्लारेनचे हायब्रिड कूपे: हलके, तीक्ष्ण, वाहते."],
  },
  {
    name: "Lamborghini Estoque", paint: 0x8a8f94, top: 60, accel: 8.5,
    length: 5.22, width: 2.02, wheelbase: 3.01, wheelR: 0.35,
    hoodH: 0.82, roofRise: 0.42, cabinX: 0.45, cabinLen: 2.4, pillars: true,
    file: "estoque.glb", paintTest: "CARPAINT",
    steerSide: 1,
    blurb: ["The four-door Lamborghini concept saloon.", "चार दरवाज़ों वाली लैम्बोर्गिनी कॉन्सेप्ट सेडान।", "चार दारांची लॅम्बोर्गिनी कॉन्सेप्ट सेडान."],
  },
  {
    name: "Ferrari F40", paint: 0xb01818, top: 70, accel: 10,
    length: 4.36, width: 1.98, wheelbase: 2.45, wheelR: 0.34,
    hoodH: 0.78, roofRise: 0.4, cabinX: 0.35, cabinLen: 1.8, spoiler: true,
    file: "f40.glb", paintTest: "^material$",
    steerSide: 1,
    blurb: ["The last car Enzo Ferrari signed off. Raw, red, loud.", "वह आख़िरी कार जिस पर एंज़ो फ़रारी के दस्तख़त थे। कच्ची, लाल, शोर भरी।", "एन्झो फेरारीने सही केलेली शेवटची कार. कच्ची, लाल, गोंगाट करणारी."],
  },
  {
    name: "Lamborghini Urus", paint: 0xe85d04, top: 62, accel: 9.5,
    length: 5.11, width: 2.02, wheelbase: 2.9, wheelR: 0.37,
    hoodH: 0.95, roofRise: 0.45, cabinX: 0.55, cabinLen: 2.4, upright: true,
    file: "urus.glb", paintTest: "Paint_Material",
    steerSide: 1,
    blurb: ["The super-SUV: five doors, supercar pace.", "सुपर-SUV: पाँच दरवाज़े, सुपरकार की रफ़्तार।", "सुपर-SUV: पाच दारे, सुपरकारचा वेग."],
  },
];

/** Colours the Tesla-style panel cycles the paint through. */
export const LUX_PAINTS: number[] = [0x11131a, 0xf2f2f4, 0x8f1d22, 0x1d4e89, 0x0f5132, 0xc7a23a, 0x5b2a86];

const darkPlastic = new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.85 });
const chrome = new THREE.MeshStandardMaterial({ color: 0xd7dde3, roughness: 0.28, metalness: 1 });
const rimMat = new THREE.MeshStandardMaterial({ color: 0xb9c0c7, roughness: 0.35, metalness: 0.9 });
const tireMat = new THREE.MeshStandardMaterial({ color: 0x0c0c0d, roughness: 0.95 });
const headMat = new THREE.MeshStandardMaterial({ color: 0x777764, emissive: 0xfff1c4, emissiveIntensity: 2.2 });
const tailMat = new THREE.MeshStandardMaterial({ color: 0x550000, emissive: 0xff2a1e, emissiveIntensity: 1.8 });
const grilleMat = new THREE.MeshStandardMaterial({ color: 0x0a0a0c, roughness: 0.5, metalness: 0.4 });
const glassMat = new THREE.MeshStandardMaterial({ name: "glass", color: 0x0d1219, roughness: 0.08, metalness: 0.85, envMapIntensity: 1.5 });
const leatherMat = new THREE.MeshStandardMaterial({ color: 0x8a5a33, roughness: 0.7 });
const plateMat = new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.6 });

function smoothShape(pts: [number, number][]): THREE.Shape {
  const sh = new THREE.Shape();
  sh.moveTo(pts[0][0], pts[0][1]);
  sh.splineThru(pts.slice(1).map(([x, y]) => new THREE.Vector2(x, y)));
  sh.lineTo(pts[0][0], pts[0][1]);
  return sh;
}

/** Extrudes a side profile across the width, then centres it: length along +z (front), width along x. */
function extrudedProfile(pts: [number, number][], width: number, bevel: number): THREE.ExtrudeGeometry {
  const geo = new THREE.ExtrudeGeometry(smoothShape(pts), {
    depth: width, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.9, bevelSegments: 2, steps: 1, curveSegments: 10,
  });
  geo.rotateY(-Math.PI / 2);
  geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  geo.translate(-(bb.min.x + bb.max.x) / 2, 0, -(bb.min.z + bb.max.z) / 2);
  return geo;
}

function bodyProfile(s: LuxSpec): [number, number][] {
  const L = s.length, hood = s.hoodH, roof = hood + s.roofRise;
  const deck = hood + (s.upright ? 0.16 : 0.07);
  const cabF = s.cabinX, cabR = s.cabinX - s.cabinLen;
  return s.roadster
    ? [
        [-L / 2 + 0.18, 0.16], [-L / 2, 0.36], [-L / 2 + 0.1, deck], [cabR + 0.3, deck + 0.03],
        [cabF - 0.15, hood + 0.1], [cabF + 0.32, hood + 0.46], [cabF + 0.52, hood - 0.02],
        [L / 2 - 0.55, hood - 0.08], [L / 2 - 0.1, hood - 0.32], [L / 2 - 0.02, 0.3], [L / 2 - 0.38, 0.15],
      ]
    : [
        [-L / 2 + 0.18, 0.16], [-L / 2, 0.36], [-L / 2 + 0.05, deck], [cabR + 0.45, roof - 0.14],
        [cabR + 0.95, roof - 0.02], [cabF - 0.2, roof], [cabF + 0.42, hood + 0.02],
        [L / 2 - 0.55, hood - 0.07], [L / 2 - 0.1, hood - 0.32], [L / 2 - 0.02, 0.3], [L / 2 - 0.38, 0.15],
      ];
}

function glassProfile(s: LuxSpec): [number, number][] {
  const hood = s.hoodH, roof = hood + s.roofRise, cabF = s.cabinX, cabR = s.cabinX - s.cabinLen;
  return [
    [cabF + 0.5, hood - 0.06], [cabF + 0.08, roof - 0.1], [cabR + 0.8, roof - 0.06],
    [cabR - 0.05, hood + 0.1], [cabF + 0.5, hood - 0.06],
  ];
}

export interface LuxCar {
  group: THREE.Group;
  /** Wheels to spin with speed and steer with the front pair. */
  wheels: { front: THREE.Group[]; all: THREE.Group[]; r: number; angle: number };
  paintMat: THREE.MeshPhysicalMaterial;
  /** The steering wheel's spin group: the driver's hands hold its rim. */
  wheel: THREE.Group;
}

export function buildLuxuryCar(s: LuxSpec): LuxCar {
  const { length: L, width: W, hoodH: hood } = s;
  const group = new THREE.Group();
  const paintMat = new THREE.MeshPhysicalMaterial({
    color: s.paint, metalness: 0.15, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.12, envMapIntensity: 1.25,
  });
  const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, rx = 0): THREE.Mesh => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    if (rx) m.rotation.x = rx;
    m.castShadow = true;
    group.add(m);
    return m;
  };
  const box = (mat: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number, rx = 0, shadow = false): THREE.Mesh => {
    const m = mesh(new THREE.BoxGeometry(w, h, d), mat, x, y, z, rx);
    m.castShadow = shadow;
    return m;
  };

  // Body and skirt
  mesh(extrudedProfile(bodyProfile(s), W - 0.18, 0.08), paintMat);
  box(darkPlastic, W - 0.3, 0.34, L - 0.7, 0, 0.17, 0);

  const cabF = s.cabinX, cabR = s.cabinX - s.cabinLen, cabMidZ = (cabF + cabR) / 2;
  let wheelSpin: THREE.Group | undefined;
  if (s.roadster) {
    // Windscreen wedge, open cockpit with two leather seats.
    const ws: [number, number][] = [[cabF + 0.55, hood - 0.02], [cabF + 0.3, hood + 0.5], [cabF + 0.02, hood - 0.02]];
    mesh(extrudedProfile(ws, W - 0.34, 0.03), glassMat);
    box(darkPlastic, W - 0.55, 0.22, s.cabinLen + 0.25, 0, hood + 0.02, cabMidZ - 0.1);
    for (const sx of [-0.37, 0.37]) {
      box(leatherMat, 0.52, 0.16, 0.5, sx, hood + 0.1, cabMidZ + 0.15);
      box(leatherMat, 0.52, 0.52, 0.14, sx, hood + 0.34, cabMidZ - 0.18, -0.25);
    }
    box(darkPlastic, W - 0.6, 0.16, 0.25, 0, hood + 0.12, cabF - 0.05);
    const wheel = steeringWheel();
    wheel.tilt.position.set(-0.37, hood + 0.28, cabF - 0.38);
    group.add(wheel.tilt);
    wheelSpin = wheel.spin;
  } else {
    mesh(extrudedProfile(glassProfile(s), W - 0.5, 0.05), glassMat);
    const wheel = steeringWheel();
    wheel.tilt.position.set(-0.37, hood + 0.28, cabF - 0.38);
    group.add(wheel.tilt);
    wheelSpin = wheel.spin;
    if (s.pillars)
      for (const sx of [-1, 1])
        for (const pz of [cabF - 0.55, cabMidZ, cabR + 0.45])
          box(paintMat, 0.05, s.roofRise - 0.04, 0.1, sx * (W / 2 - 0.22), hood + s.roofRise / 2, pz);
  }

  // Face and tail
  for (const sx of [-1, 1]) {
    box(headMat, 0.42, 0.09, 0.06, sx * (W / 2 - 0.34), hood - 0.2, L / 2 - 0.04, -0.15);
    box(paintMat, 0.05, 0.09, 0.16, sx * (W / 2 + 0.04), hood + 0.28, cabF + 0.08);
  }
  if (s.upright) {
    box(chrome, W * 0.42, 0.4, 0.04, 0, 0.52, L / 2 - 0.01);
    box(grilleMat, W * 0.36, 0.34, 0.05, 0, 0.52, L / 2 + 0.01);
  } else box(grilleMat, W * 0.46, 0.16, 0.05, 0, 0.44, L / 2 + 0.005);
  box(darkPlastic, W * 0.78, 0.06, 0.34, 0, 0.14, L / 2 - 0.18);
  box(tailMat, W * 0.7, 0.08, 0.05, 0, hood + (s.upright ? 0.02 : -0.05), -L / 2 - 0.01);
  box(plateMat, 0.44, 0.11, 0.02, 0, 0.42, -L / 2 - 0.03);
  for (const sx of [-0.55, 0.55]) {
    const ex = mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.14, 10).rotateX(Math.PI / 2), chrome, sx, 0.3, -L / 2 - 0.04);
    ex.castShadow = false;
  }
  if (s.spoiler) {
    box(darkPlastic, 0.06, 0.3, 0.12, -W * 0.28, hood + 0.22, -L / 2 + 0.36);
    box(darkPlastic, 0.06, 0.3, 0.12, W * 0.28, hood + 0.22, -L / 2 + 0.36);
    box(paintMat, W * 0.82, 0.05, 0.32, 0, hood + 0.4, -L / 2 + 0.34, 0.16, true);
  }

  // Wheels: tyre, rim, hub and spokes, in a group that spins and (at the front) steers.
  const mkWheel = (x: number, z: number): THREE.Group => {
    const g = new THREE.Group();
    g.position.set(x, s.wheelR, z);
    g.rotation.order = "YXZ";
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(s.wheelR, s.wheelR, 0.26, 20).rotateZ(Math.PI / 2), tireMat);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(s.wheelR * 0.6, s.wheelR * 0.6, 0.27, 14).rotateZ(Math.PI / 2), rimMat);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(s.wheelR * 0.18, s.wheelR * 0.18, 0.29, 10).rotateZ(Math.PI / 2), chrome);
    tire.castShadow = true;
    g.add(tire, rim, hub);
    const faceX = (x < 0 ? -1 : 1) * 0.14;
    for (let k = 0; k < 3; k++) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.05, s.wheelR * 1.08, 0.09), rimMat);
      spoke.position.x = faceX;
      spoke.rotation.x = (k * Math.PI) / 3;
      g.add(spoke);
    }
    group.add(g);
    return g;
  };
  const front = [mkWheel(-(W / 2 - 0.04), s.wheelbase / 2), mkWheel(W / 2 - 0.04, s.wheelbase / 2)];
  const rear = [mkWheel(-(W / 2 - 0.04), -s.wheelbase / 2), mkWheel(W / 2 - 0.04, -s.wheelbase / 2)];
  const wheels = { front, all: [...front, ...rear], r: s.wheelR, angle: 0 };
  const paints = [s.paint, ...LUX_PAINTS.filter((p) => p !== s.paint)];
  group.userData.wheels = wheels;
  group.userData.paintMat = paintMat;
  group.userData.paints = paints;
  group.userData.paintIdx = 0;
  return { group, wheels, paintMat, wheel: wheelSpin as THREE.Group };
}
