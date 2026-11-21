import * as THREE from 'three';
import { createPedestrian } from './sceneKit';
import { formatLira, type Vehicle } from './types';

/** Modest canvas labels and low-poly people: no extra GLB downloads per seller. */
export function createMarketPerson(car: Vehicle, index: number, owned: boolean, asking?: number) {
  const group = new THREE.Group();
  const person = createPedestrian(index);
  person.rotation.y = Math.PI / 2;
  group.add(person);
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
  const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthWrite: false }));
  label.position.set(0, 3, 0);
  label.scale.set(4.8, 1.8, 1);
  group.add(label);
  group.name = `market-${owned ? 'buyer' : 'seller'}:${car.id}`;
  return {
    group,
    update(dt: number, target: THREE.Vector3, focus: THREE.Vector3, elapsed: number) {
      group.visible = group.position.distanceToSquared(focus) < 80 ** 2;
      // Buyers approach a listed car; sellers wait beside theirs.
      const moving = owned && !!asking && group.position.distanceTo(target) > .08;
      if (moving) {
        const direction = target.clone().sub(group.position);
        const distance = direction.length();
        group.position.addScaledVector(direction.normalize(), Math.min(dt * .9, distance));
      }
      person.rotation.y = Math.atan2(focus.x - group.position.x, focus.z - group.position.z);
      const legs = person.userData.legs as THREE.Object3D[] | undefined;
      legs?.forEach((leg, i) => { leg.rotation.x = moving ? Math.sin(elapsed * 6 + i * Math.PI) * .35 : 0; });
      label.visible = group.position.distanceToSquared(focus) < 55 ** 2;
    },
    dispose() {
      texture.dispose();
      group.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          // Pedestrian geometry is cached and shared by other people.
          (Array.isArray(object.material) ? object.material : [object.material]).forEach((mat) => mat.dispose());
        } else if (object instanceof THREE.Sprite) object.material.dispose();
      });
      group.removeFromParent();
    },
  };
}
