import * as THREE from "three";

/**
 * A car's steering wheel: a rim in a group tilted at the dash, spinning on
 * its own axis with the steering. Builders hang the tilt group in the car
 * and keep the spin group as the place the driver's hands hold (see
 * `rimPoint`). One shared geometry/material for every wheel.
 */

export interface SteeringWheel {
  tilt: THREE.Group;
  spin: THREE.Group;
}

/** Where the hands grip the rim: just below 3 and 9 o'clock. The wheel's
    local +x is the driver's left (they face +z, so their right is -x), which
    is why the right hand grips at PI + 0.7 — swapped, the hands cross. */
export const GRIP_RIGHT = Math.PI + 0.7;
export const GRIP_LEFT = -0.7;

let rimGeo: THREE.TorusGeometry | undefined;
let spokeGeo: THREE.BoxGeometry | undefined;
let hubGeo: THREE.CylinderGeometry | undefined;
let wheelMat: THREE.MeshStandardMaterial | undefined;

export function steeringWheel(r = 0.19): SteeringWheel {
  rimGeo ??= new THREE.TorusGeometry(1, 0.11, 10, 28);
  spokeGeo ??= new THREE.BoxGeometry(2, 0.18, 0.1);
  hubGeo ??= new THREE.CylinderGeometry(0.22, 0.22, 0.12, 12);
  wheelMat ??= new THREE.MeshStandardMaterial({ color: 0x1d1f24, roughness: 0.7, metalness: 0.1 });
  const tilt = new THREE.Group();
  tilt.rotation.x = -0.5;
  const spin = new THREE.Group();
  tilt.add(spin);
  const rim = new THREE.Mesh(rimGeo, wheelMat);
  rim.scale.setScalar(r);
  spin.add(rim);
  const spoke = new THREE.Mesh(spokeGeo, wheelMat);
  spoke.scale.set(r, r, r);
  spin.add(spoke);
  const hub = new THREE.Mesh(hubGeo, wheelMat);
  hub.rotation.x = Math.PI / 2;
  hub.scale.setScalar(r);
  spin.add(hub);
  return { tilt, spin };
}

/** A point on the rim, in world space. The spin group's matrixWorld must be current. */
export function rimPoint(spin: THREE.Object3D, r: number, angle: number, out: THREE.Vector3): THREE.Vector3 {
  return spin.localToWorld(out.set(Math.cos(angle) * r, Math.sin(angle) * r, 0));
}
