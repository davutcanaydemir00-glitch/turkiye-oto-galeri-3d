import * as THREE from 'three';

/**
 * A fuel-station employee: a Rocketbox body that idles at a post and can walk to a
 * point (e.g. beside the customer's car) and back. The body is attached once loaded.
 */
export type StaffActor = {
  group: THREE.Group;
  setCharacter: (character: THREE.Group, animations: THREE.AnimationClip[]) => void;
  /** Walk to a point, then face `yaw`. */
  walkTo: (x: number, z: number, yaw: number) => void;
  arrived: () => boolean;
  update: (dt: number, groundAt: (x: number, z: number) => number, focus: THREE.Vector3, cullRadius: number) => void;
  dispose: () => void;
};

export function createStaffActor(name: string, x: number, z: number, yaw: number, ground: number): StaffActor {
  const group = new THREE.Group();
  group.name = name;
  group.position.set(x, ground, z);
  group.rotation.y = yaw;
  const target = new THREE.Vector3(x, ground, z);
  let targetYaw = yaw;
  let character: THREE.Group | null = null;
  let mixer: THREE.AnimationMixer | null = null;
  let idle: THREE.AnimationAction | null = null;
  let walk: THREE.AnimationAction | null = null;
  let active: THREE.AnimationAction | null = null;
  let moving = false;
  const play = (next: THREE.AnimationAction | null) => {
    if (!next || next === active) return;
    next.reset().fadeIn(0.2).play();
    active?.fadeOut(0.2);
    active = next;
  };
  const distanceToTarget = () => Math.hypot(target.x - group.position.x, target.z - group.position.z);
  return {
    group,
    setCharacter(model, animations) {
      character = model;
      group.add(model);
      mixer = new THREE.AnimationMixer(model);
      const idleClip = animations.find((clip) => /idle/i.test(clip.name));
      const walkClip = animations.find((clip) => /walk/i.test(clip.name));
      idle = idleClip ? mixer.clipAction(idleClip) : null;
      walk = walkClip ? mixer.clipAction(walkClip) : null;
      active = null;
      play(moving ? walk : idle);
    },
    walkTo(nextX, nextZ, nextYaw) {
      target.set(nextX, 0, nextZ);
      targetYaw = nextYaw;
    },
    arrived: () => distanceToTarget() < 0.12,
    update(dt, groundAt, focus, cullRadius) {
      group.visible = !!character && group.position.distanceToSquared(focus) < cullRadius ** 2;
      const distance = distanceToTarget();
      moving = distance > 0.12;
      if (moving) {
        const step = Math.min(distance, 1.45 * dt);
        const dx = (target.x - group.position.x) / distance;
        const dz = (target.z - group.position.z) / distance;
        group.position.x += dx * step;
        group.position.z += dz * step;
        // The actor's forward is local -Z.
        group.rotation.y = Math.atan2(-dx, -dz);
      } else {
        let delta = targetYaw - group.rotation.y;
        delta = Math.atan2(Math.sin(delta), Math.cos(delta));
        group.rotation.y += delta * Math.min(1, dt * 6);
      }
      group.position.y = groundAt(group.position.x, group.position.z);
      if (!group.visible) return;
      play(moving ? walk ?? idle : idle ?? walk);
      mixer?.update(dt);
    },
    dispose() {
      mixer?.stopAllAction();
      if (character) mixer?.uncacheRoot(character);
      group.removeFromParent();
    },
  };
}
