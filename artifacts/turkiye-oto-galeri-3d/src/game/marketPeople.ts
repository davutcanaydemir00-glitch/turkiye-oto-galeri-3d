import * as THREE from 'three';
import { createPedestrian } from './sceneKit';
import { formatLira, type Vehicle } from './types';

export type MarketPerson = {
  group: THREE.Group;
  setDetailedCharacter: (character: THREE.Group, animations: THREE.AnimationClip[]) => void;
  clearDetailedCharacter: (character?: THREE.Group) => void;
  /** Low-detail realistic body shown beyond the close-up range, replacing the primitive figure. */
  setFarCharacter: (character: THREE.Group, animations: THREE.AnimationClip[]) => void;
  hasFarCharacter: () => boolean;
  update: (dt: number, target: THREE.Vector3, focus: THREE.Vector3, elapsed: number, showLabel?: boolean, cullRadius?: number) => void;
  dispose: () => void;
};

/** Seller labels use one small canvas; detailed humans are assigned from a bounded shared pool. */
export function createMarketPerson(car: Vehicle, index: number, owned: boolean, asking?: number): MarketPerson {
  const group = new THREE.Group();
  const person = createPedestrian(index);
  person.rotation.y = Math.PI;
  person.position.y = -0.14;
  group.add(person);
  const ownedMaterials = new Set<THREE.Material>();
  person.traverse((object) => {
    if (object instanceof THREE.Mesh) {
      (Array.isArray(object.material) ? object.material : [object.material]).forEach((material) => ownedMaterials.add(material));
    }
  });
  let detailed: THREE.Group | null = null;
  let mixer: THREE.AnimationMixer | null = null;
  let walkAction: THREE.AnimationAction | null = null;
  let idleAction: THREE.AnimationAction | null = null;
  let activeAction: THREE.AnimationAction | null = null;
  let far: THREE.Group | null = null;
  let farMixer: THREE.AnimationMixer | null = null;
  let farIdle: THREE.AnimationAction | null = null;
  let farWalk: THREE.AnimationAction | null = null;
  let farActive: THREE.AnimationAction | null = null;
  let farClock = 0;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  if (ctx) {
    ctx.fillStyle = '#10272e'; ctx.fillRect(0, 0, 512, 192);
    ctx.fillStyle = owned ? '#9edbb7' : '#e9c681'; ctx.fillRect(0, 0, 7, 192);
    ctx.font = 'bold 26px sans-serif'; ctx.fillText(owned ? asking ? 'ALICI TEKLİFİ VAR' : 'SENİN ARACIN' : 'SAHİBİNDEN · SATILIK', 24, 35);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 28px sans-serif'; ctx.fillText(car.name, 24, 77, 465);
    ctx.fillStyle = '#becdd1'; ctx.font = '23px sans-serif';
    ctx.fillText(`${car.km.toLocaleString('tr-TR')} km · Hasar %${100 - car.condition}`, 24, 117);
    ctx.fillStyle = '#e9c681'; ctx.font = 'bold 32px sans-serif';
    ctx.fillText(formatLira(asking ?? car.price), 24, 165);
  }
  const labelMaterial = new THREE.SpriteMaterial({ map: texture, depthWrite: false });
  const label = new THREE.Sprite(labelMaterial);
  label.position.set(0, 2.7, 0);
  label.scale.set(3, 1.125, 1);
  group.add(label);
  group.name = `market-${owned ? 'buyer' : 'seller'}:${car.id}`;

  const clearDetailedCharacter = (character?: THREE.Group) => {
    if (!detailed || (character && detailed !== character)) return;
    mixer?.stopAllAction();
    if (mixer) mixer.uncacheRoot(detailed);
    group.remove(detailed);
    detailed.visible = false;
    detailed = null;
    mixer = null;
    walkAction = null;
    idleAction = null;
    activeAction = null;
  };

  return {
    group,
    setDetailedCharacter(character, animations) {
      if (detailed === character) return;
      clearDetailedCharacter();
      detailed = character;
      detailed.visible = false;
      group.add(detailed);
      mixer = new THREE.AnimationMixer(detailed);
      const walkClip = animations.find((clip) => /walk/i.test(clip.name));
      const idleClip = animations.find((clip) => /idle/i.test(clip.name));
      walkAction = walkClip ? mixer.clipAction(walkClip) : null;
      idleAction = idleClip ? mixer.clipAction(idleClip) : null;
    },
    clearDetailedCharacter,
    setFarCharacter(character, animations) {
      if (far === character) return;
      if (far) group.remove(far);
      farMixer?.stopAllAction();
      far = character;
      far.visible = false;
      group.add(far);
      farMixer = new THREE.AnimationMixer(far);
      const walkClip = animations.find((clip) => /walk/i.test(clip.name));
      const idleClip = animations.find((clip) => /idle/i.test(clip.name));
      farWalk = walkClip ? farMixer.clipAction(walkClip) : null;
      farIdle = idleClip ? farMixer.clipAction(idleClip) : null;
      farActive = null;
      farClock = index * 0.37;
    },
    hasFarCharacter: () => !!far,
    update(dt, target, focus, elapsed, showLabel = true, cullRadius = 80) {
      const distanceSq = group.position.distanceToSquared(focus);
      group.visible = distanceSq < cullRadius ** 2;
      const moving = owned && !!asking && group.position.distanceTo(target) > .08;
      if (moving) {
        const direction = target.clone().sub(group.position);
        const distance = direction.length();
        group.position.addScaledVector(direction.normalize(), Math.min(dt * .9, distance));
      }
      group.rotation.y = Math.atan2(focus.x - group.position.x, focus.z - group.position.z) + Math.PI;
      const legs = person.userData.legs as THREE.Object3D[] | undefined;
      const closeHuman = !!detailed && distanceSq < 28 ** 2;
      const farHuman = !closeHuman && !!far;
      person.visible = !closeHuman && !farHuman;
      if (detailed) detailed.visible = closeHuman;
      if (far) far.visible = farHuman;
      if (farHuman && group.visible) {
        const nextFar = moving ? farWalk ?? farIdle : farIdle ?? farWalk;
        if (nextFar && nextFar !== farActive) {
          farActive?.stop();
          nextFar.reset().play();
          farActive = nextFar;
        }
        // Distant people animate at ~10 Hz to keep skinning cost low.
        farClock += dt;
        if (farClock >= 0.1) { farMixer?.update(farClock); farClock = 0; }
      }
      legs?.forEach((leg, i) => { leg.rotation.x = !closeHuman && moving ? Math.sin(elapsed * 6 + i * Math.PI) * .35 : 0; });
      if (closeHuman) {
        const nextAction = moving ? walkAction ?? idleAction : idleAction ?? walkAction;
        if (nextAction && nextAction !== activeAction) {
          nextAction.reset().fadeIn(0.2).play();
          activeAction?.fadeOut(0.2);
          activeAction = nextAction;
        }
        mixer?.update(dt);
      }
      label.visible = showLabel && distanceSq < 18 ** 2;
    },
    dispose() {
      clearDetailedCharacter();
      farMixer?.stopAllAction();
      if (far) { farMixer?.uncacheRoot(far); group.remove(far); far = null; }
      texture.dispose();
      labelMaterial.dispose();
      ownedMaterials.forEach((material) => material.dispose());
      group.removeFromParent();
    },
  };
}
