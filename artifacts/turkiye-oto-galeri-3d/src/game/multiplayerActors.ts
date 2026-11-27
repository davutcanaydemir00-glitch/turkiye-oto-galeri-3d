import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { createFleetVehicle, disposeFleetVehicle, getFleetAssetIdForProfile, loadFleetTemplate, setFleetDetailForDistance } from './fleetAssets';
import { getOwnedGameAssetUrl, loadCachedAsset } from './realismAssets';
import { WALKER_MODEL_FORWARD_OFFSET } from './journeyRules';
import type { MultiplayerMotion, MultiplayerPlayer } from './multiplayerTypes';
import type { VehicleVisualProfile } from './types';

export type RemoteActor = {
  playerId: string;
  group: THREE.Group;
  carRoot: THREE.Group;
  fallbackCar: THREE.Group;
  humanRoot: THREE.Group;
  label: THREE.Sprite;
  labelTexture: THREE.CanvasTexture;
  labelMaterial: THREE.SpriteMaterial;
  previous: MultiplayerMotion;
  target: MultiplayerMotion;
  receivedAt: number;
  updatedAt: number;
  seenAt: number;
  vehicleKey: string;
  model?: THREE.Group;
  human?: THREE.Group;
  mixer?: THREE.AnimationMixer;
  activeAction?: THREE.AnimationAction | null;
  actions: { idle?: THREE.AnimationAction; walk?: THREE.AnimationAction; run?: THREE.AnimationAction };
  ownedMaterials: Set<THREE.Material>;
  disposed: boolean;
};
type HumanTemplate = { scene: THREE.Group; animations: THREE.AnimationClip[] };
const humanTemplates = new Map<string, Promise<HumanTemplate>>();
const identities: Record<string, { height: number; model: string }> = {
  m08: { height: 1.78, model: 'person-rb-m08' }, m02: { height: 1.79, model: 'person-rb-m02' },
  m05: { height: 1.76, model: 'person-rb-m05' }, m14: { height: 1.81, model: 'person-rb-m14' },
  f04: { height: 1.68, model: 'person-rb-f04' }, f05: { height: 1.65, model: 'person-rb-f05' },
  f14: { height: 1.70, model: 'person-rb-f14' },
};
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));

function playerNameSprite(username: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 384; canvas.height = 88;
  const context = canvas.getContext('2d');
  if (context) {
    context.fillStyle = '#10272ee8';
    context.beginPath(); context.roundRect(4, 4, 376, 80, 16); context.fill();
    context.fillStyle = '#91c7a4'; context.fillRect(4, 4, 7, 80);
    context.fillStyle = '#f3f2e8';
    context.font = 'bold 34px sans-serif';
    context.fillText(username.slice(0, 20), 28, 56, 330);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({ map: texture, depthWrite: false, transparent: true });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(2.45, .56, 1);
  sprite.position.y = 2.5;
  return { sprite, texture, material };
}

function fallbackVehicle(color: string) {
  const group = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color, roughness: .42, metalness: .25 });
  const dark = new THREE.MeshStandardMaterial({ color: '#28383c', roughness: .3, metalness: .2 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.82, .62, 4.15), paint);
  body.position.y = .67; body.castShadow = true; body.receiveShadow = true;
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.48, .63, 1.95), dark);
  cabin.position.set(0, 1.22, -.1); cabin.castShadow = true;
  group.add(body, cabin);
  for (const x of [-.82, .82]) for (const z of [-1.32, 1.32]) {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(.34, .34, .22, 12), dark);
    wheel.rotation.z = Math.PI / 2; wheel.position.set(x, .38, z); group.add(wheel);
  }
  return group;
}

export function createRemoteActor(peer: MultiplayerPlayer, now: number): RemoteActor {
  const group = new THREE.Group();
  group.name = `multiplayer:${peer.playerId}`;
  const carRoot = new THREE.Group();
  const fallbackCar = fallbackVehicle(peer.vehicle.color);
  carRoot.add(fallbackCar);
  const humanRoot = new THREE.Group();
  humanRoot.visible = false;
  const humanPlaceholder = new THREE.Mesh(
    new THREE.CapsuleGeometry(.22, 1.05, 4, 8),
    new THREE.MeshStandardMaterial({ color: '#647c70', roughness: .8 }),
  );
  humanPlaceholder.position.y = .78;
  humanPlaceholder.userData.remoteHumanPlaceholder = true;
  humanRoot.add(humanPlaceholder);
  group.add(carRoot, humanRoot);
  const labelData = playerNameSprite(peer.username);
  group.add(labelData.sprite);
  return {
    playerId: peer.playerId, group, carRoot, fallbackCar, humanRoot,
    label: labelData.sprite, labelTexture: labelData.texture, labelMaterial: labelData.material,
    previous: peer.motion, target: peer.motion, receivedAt: now, updatedAt: peer.updatedAt,
    seenAt: now, vehicleKey: '', actions: {}, ownedMaterials: new Set(), disposed: false,
  };
}

export async function loadRemoteVehicle(actor: RemoteActor, peer: MultiplayerPlayer) {
  const key = `${peer.vehicle.visualProfile}:${peer.vehicle.color}`;
  if (actor.vehicleKey === key || actor.disposed) return;
  actor.vehicleKey = key;
  const profile = peer.vehicle.visualProfile as VehicleVisualProfile;
  const assetId = getFleetAssetIdForProfile(profile);
  try {
    await loadFleetTemplate(assetId);
    const model = await createFleetVehicle(assetId, peer.vehicle.color, { visualProfile: profile, withFarLod: true });
    if (actor.disposed || actor.vehicleKey !== key) { disposeFleetVehicle(model); return; }
    if (actor.model) { actor.carRoot.remove(actor.model); disposeFleetVehicle(actor.model); }
    actor.model = model;
    actor.carRoot.add(model);
    actor.fallbackCar.visible = false;
  } catch {
    if (!actor.disposed) actor.fallbackCar.visible = true;
  }
}

async function getHumanTemplate(identity: string): Promise<HumanTemplate | null> {
  const entry = identities[identity] ?? identities.m08;
  let promise = humanTemplates.get(entry.model);
  if (!promise) {
    promise = (async () => {
      const asset = await loadCachedAsset(getOwnedGameAssetUrl(entry.model));
      try {
        const gltf = await new GLTFLoader().loadAsync(asset.url);
        return { scene: gltf.scene, animations: gltf.animations };
      } finally { asset.release(); }
    })();
    humanTemplates.set(entry.model, promise);
    void promise.catch(() => humanTemplates.delete(entry.model));
  }
  try { return await promise; } catch { return null; }
}

export async function loadRemoteHuman(actor: RemoteActor, identity: string) {
  if (actor.human || actor.disposed) return;
  const config = identities[identity] ?? identities.m08;
  const template = await getHumanTemplate(identity);
  if (!template || actor.disposed || actor.human) return;
  const human = SkeletonUtils.clone(template.scene) as THREE.Group;
  human.name = `multiplayer-human:${actor.playerId}`;
  human.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(human);
  const size = bounds.getSize(new THREE.Vector3());
  const scale = config.height / Math.max(size.y, .001);
  human.scale.setScalar(scale);
  human.position.y = -bounds.min.y * scale;
  human.rotation.y = WALKER_MODEL_FORWARD_OFFSET;
  human.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    object.castShadow = true;
    object.receiveShadow = false;
    const originals = Array.isArray(object.material) ? object.material : [object.material];
    const materials = originals.map((material) => {
      const clone = material.clone();
      actor.ownedMaterials.add(clone);
      return clone;
    });
    object.material = Array.isArray(object.material) ? materials : materials[0];
  });
  actor.human = human;
  actor.humanRoot.add(human);
  actor.mixer = new THREE.AnimationMixer(human);
  for (const clip of template.animations) {
    const name = clip.name.toLowerCase();
    const action = actor.mixer.clipAction(clip);
    if (/idle/.test(name)) actor.actions.idle ??= action;
    if (/walk/.test(name)) actor.actions.walk ??= action;
    if (/run|jog/.test(name)) actor.actions.run ??= action;
  }
  const idle = actor.actions.idle ?? actor.actions.walk ?? actor.actions.run;
  idle?.play(); actor.activeAction = idle ?? null;
}

export function updateRemoteActor(actor: RemoteActor, peer: MultiplayerPlayer, now: number, dt: number, focus: THREE.Vector3) {
  actor.seenAt = now;
  if (peer.updatedAt !== actor.updatedAt) {
    actor.previous = actor.target;
    actor.target = peer.motion;
    actor.updatedAt = peer.updatedAt;
    actor.receivedAt = now;
  }
  const pose = {
    ...actor.target,
    ...interpolateRemote(actor.previous, actor.target, clamp((now - actor.receivedAt) / 130, 0, 1)),
  };
  actor.group.position.set(pose.x, 0, pose.z);
  actor.group.rotation.y = pose.yaw;
  actor.group.visible = actor.group.position.distanceToSquared(focus) < 260 ** 2;
  actor.carRoot.visible = actor.group.visible && !pose.onFoot;
  actor.humanRoot.visible = actor.group.visible && pose.onFoot;
  actor.label.position.y = pose.onFoot ? 2.3 : 2.65;
  actor.label.visible = actor.group.visible && actor.group.position.distanceToSquared(focus) < 180 ** 2;
  const nextAction = !pose.walking ? actor.actions.idle : pose.running ? actor.actions.run ?? actor.actions.walk : actor.actions.walk ?? actor.actions.idle;
  if (nextAction && nextAction !== actor.activeAction) {
    nextAction.reset().fadeIn(.18).play();
    actor.activeAction?.fadeOut(.18);
    actor.activeAction = nextAction;
  }
  actor.mixer?.update(dt);
  if (actor.model && actor.group.visible && now - actor.model.userData.lastDetailAt > 300) {
    actor.model.userData.lastDetailAt = now;
    setFleetDetailForDistance(actor.model, Math.sqrt(actor.group.position.distanceToSquared(focus)));
  }
  if (actor.model) {
    const wheels = actor.model.userData.wheels as THREE.Object3D[] | undefined;
    wheels?.forEach((wheel) => { wheel.rotation.x = pose.wheel; });
    const hubs = actor.model.userData.frontHubs as THREE.Object3D[] | undefined;
    hubs?.forEach((hub) => { hub.rotation.y = pose.steer * .5; });
  }
}
function interpolateRemote(a: MultiplayerMotion, b: MultiplayerMotion, alpha: number) {
  const t = clamp(alpha, 0, 1);
  const yawDelta = Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw));
  return {
    x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t,
    yaw: a.yaw + yawDelta * t, speed: a.speed + (b.speed - a.speed) * t,
    steer: a.steer + (b.steer - a.steer) * t, wheel: a.wheel + (b.wheel - a.wheel) * t,
  };
}

export function disposeRemoteActor(actor: RemoteActor) {
  actor.disposed = true;
  actor.mixer?.stopAllAction();
  actor.mixer?.uncacheRoot(actor.human ?? actor.humanRoot);
  actor.ownedMaterials.forEach((material) => material.dispose());
  actor.fallbackCar.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    object.geometry.dispose();
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    materials.forEach((material) => material.dispose());
  });
  actor.humanRoot.traverse((object) => {
    if (!(object instanceof THREE.Mesh) || !object.userData.remoteHumanPlaceholder) return;
    object.geometry.dispose();
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    materials.forEach((material) => material.dispose());
  });
  actor.labelTexture.dispose();
  actor.labelMaterial.dispose();
  if (actor.model) disposeFleetVehicle(actor.model);
  actor.group.removeFromParent();
}

