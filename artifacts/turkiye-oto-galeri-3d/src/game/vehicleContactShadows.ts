import * as THREE from 'three';

/**
 * Bounded, shared ambient contact shadows complement the moving sun frustum.
 * They stay below the body, including when inspecting a distant market car.
 * No render targets, per-frame raycasts, or full-screen effects are required.
 */
export function createVehicleContactShadows() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Vehicle contact-shadow texture could not be created.');
  const gradient = context.createRadialGradient(32, 32, 5, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(0,0,0,0.60)');
  gradient.addColorStop(.45, 'rgba(0,0,0,0.40)');
  gradient.addColorStop(.78, 'rgba(0,0,0,0.14)');
  gradient.addColorStop(1, 'rgba(0,0,0,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  const material = new THREE.MeshBasicMaterial({
    map: texture, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    toneMapped: false,
  });
  const geometry = new THREE.PlaneGeometry(1, 1);
  const shadows = new Set<THREE.Mesh>();
  return {
    add(parent: THREE.Group, bounds: THREE.Box3) {
      const previous = parent.getObjectByName('vehicle-ground-contact');
      previous?.removeFromParent();
      if (previous instanceof THREE.Mesh) shadows.delete(previous);
      const size = bounds.getSize(new THREE.Vector3());
      const center = bounds.getCenter(new THREE.Vector3());
      const shadow = new THREE.Mesh(geometry, material);
      shadow.name = 'vehicle-ground-contact';
      // Keep inside the vehicle envelope, so collider/visibility bounds do not grow.
      shadow.position.set(center.x, bounds.min.y + .014, center.z);
      shadow.rotation.x = -Math.PI / 2;
      shadow.scale.set(size.x * .99, size.z * .96, 1);
      shadow.userData.fleetSharedGeometry = true;
      shadow.userData.fleetSharedMaterial = true;
      parent.add(shadow);
      shadows.add(shadow);
    },
    dispose() {
      shadows.forEach(shadow => shadow.removeFromParent());
      shadows.clear();
      geometry.dispose();
      material.dispose();
      texture.dispose();
    },
  };
}
