import * as THREE from "three";

/**
 * Arm movement on top of whatever the body is doing: someone on a chair can wave without
 * getting up, and a hand can hold a cup while its owner walks.
 */

const qa = new THREE.Quaternion();
const qb = new THREE.Quaternion();
const va = new THREE.Vector3();
const vb = new THREE.Vector3();
const vc = new THREE.Vector3();
const vt = new THREE.Vector3();
const vd = new THREE.Vector3();
const ve = new THREE.Vector3();

/** Turns a bone so that the direction `from` becomes `to`, both in world space. */
function swing(bone: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3): void {
  qa.setFromUnitVectors(from.normalize(), to.normalize());
  bone.parent!.getWorldQuaternion(qb);
  bone.quaternion.premultiply(qb.clone().invert().multiply(qa).multiply(qb));
  bone.updateWorldMatrix(false, true);
}

/** Bends an arm so that the wrist reaches a point. The elbow goes towards `pole`. */
export function reach(upper: THREE.Object3D, fore: THREE.Object3D, hand: THREE.Object3D, target: THREE.Vector3, pole: THREE.Vector3): void {
  upper.updateWorldMatrix(true, true);
  va.setFromMatrixPosition(upper.matrixWorld);
  vb.setFromMatrixPosition(fore.matrixWorld);
  vc.setFromMatrixPosition(hand.matrixWorld);
  const l1 = va.distanceTo(vb);
  const l2 = vb.distanceTo(vc);
  vt.copy(target).sub(va);
  const d = THREE.MathUtils.clamp(vt.length(), Math.abs(l1 - l2) + 0.02, (l1 + l2) * 0.995);
  vt.normalize();
  // The elbow lies on a circle round the line from shoulder to wrist.
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  vd.copy(pole).addScaledVector(vt, -pole.dot(vt)).normalize();
  ve.copy(va).addScaledVector(vt, along).addScaledVector(vd, Math.sqrt(Math.max(0, l1 * l1 - along * along)));
  swing(upper, vb.sub(va), vd.copy(ve).sub(va));
  vb.setFromMatrixPosition(fore.matrixWorld);
  vc.setFromMatrixPosition(hand.matrixWorld);
  swing(fore, vc.sub(vb), vd.copy(va).addScaledVector(vt, d).sub(vb));
}

interface Part {
  bone: THREE.Object3D;
  at: { evaluate: (t: number) => ArrayLike<number> };
}

/** Plays the arms of a clip over the pose of the whole body. */
export class ArmLayer {
  private readonly parts: Part[] = [];
  private readonly length: number;
  private time = 0;
  weight = 0;

  constructor(root: THREE.Object3D, clip: THREE.AnimationClip, which: RegExp) {
    this.length = clip.duration;
    for (const track of clip.tracks) {
      const { nodeName, propertyName } = THREE.PropertyBinding.parseTrackName(track.name) as { nodeName: string; propertyName: string };
      if (propertyName !== "quaternion") continue;
      const bone = THREE.PropertyBinding.findNode(root, nodeName) as THREE.Object3D | null;
      if (!bone || !which.test(bone.name)) continue;
      this.parts.push({ bone, at: (track as unknown as { createInterpolant: () => Part["at"] }).createInterpolant() });
    }
  }

  get bones(): THREE.Object3D[] {
    return this.parts.map((p) => p.bone);
  }

  apply(on: boolean, dt: number): void {
    if (on && this.weight === 0) this.time = 0;
    this.weight = THREE.MathUtils.clamp(this.weight + (on ? dt : -dt) / 0.3, 0, 1);
    if (!this.weight) return;
    this.time = (this.time + dt) % this.length;
    const w = this.weight * this.weight * (3 - 2 * this.weight);
    for (const p of this.parts) {
      const v = p.at.evaluate(this.time);
      p.bone.quaternion.slerp(qa.set(v[0], v[1], v[2], v[3]).normalize(), w);
    }
  }
}
