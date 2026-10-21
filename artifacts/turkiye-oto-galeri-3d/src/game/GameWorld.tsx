import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { Vehicle, VehicleClass } from './types';

type GameWorldProps = {
  vehicle: Vehicle;
  active: boolean;
  day: number;
  onSpeed: (speed: number) => void;
  onFuelUse: (amount: number) => void;
  onCrash: () => void;
};

type TouchControl = 'left' | 'right' | 'throttle' | 'brake';

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

function makeBox(
  parent: THREE.Group | THREE.Scene,
  size: [number, number, number],
  color: THREE.ColorRepresentation | THREE.Material,
  position: [number, number, number],
  materialOptions: THREE.MeshStandardMaterialParameters = {},
) {
  const material =
    color instanceof THREE.Material
      ? color
      : new THREE.MeshStandardMaterial({ color, ...materialOptions });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
  mesh.position.set(...position);
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function buildVehicle(
  color: string,
  scale = 1,
  tireUpgrade = 0,
  category?: VehicleClass,
  brakeUpgrade = 0,
  engineUpgrade = 0,
  suspensionUpgrade = 0,
) {
  const car = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({
    color,
    metalness: 0.4,
    roughness: 0.34,
  });
  const dark = new THREE.MeshStandardMaterial({
    color: '#171b1c',
    roughness: 0.64,
  });
  const glass = new THREE.MeshStandardMaterial({
    color: '#243c45',
    metalness: 0.24,
    roughness: 0.23,
  });
  const chrome = new THREE.MeshStandardMaterial({
    color: '#abb3af',
    metalness: 0.82,
    roughness: 0.25,
  });
  const lamp = new THREE.MeshStandardMaterial({
    color: '#fff0c6',
    emissive: '#ad8044',
    emissiveIntensity: 0.3,
  });

  makeBox(car, [1.78, 0.48, 3.8], paint, [0, 0.69, 0]);
  makeBox(car, [1.58, 0.16, 1.16], paint, [0, 1.02, -0.83]);
  makeBox(car, [1.49, 0.13, 1.12], paint, [0, 1.02, 0.78]);
  makeBox(car, [1.39, 0.58, 1.9], paint, [0, 1.16, 0.03]);
  makeBox(car, [1.28, 0.45, 1.7], glass, [0, 1.19, 0.03]);
  makeBox(car, [1.18, 0.045, 3.42], dark, [0, 0.43, 0]);
  makeBox(car, [1.73, 0.19, 0.14], dark, [0, 0.68, -1.91]);
  makeBox(car, [1.73, 0.18, 0.14], dark, [0, 0.66, 1.91]);
  makeBox(car, [0.55, 0.2, 0.07], lamp, [0, 0.76, -1.99]);
  makeBox(car, [0.48, 0.18, 0.07], '#df4438', [0, 0.76, 1.99], {
    color: '#df4438',
    emissive: '#6c170d',
  });
  makeBox(car, [0.04, 0.045, 0.26], chrome, [0, 0.58, -1.98]);
  makeBox(car, [1.75, 0.055, 0.05], chrome, [0, 0.71, -1.99]);
  if (category === 'Pickup') {
    makeBox(car, [1.38, 0.28, 0.9], paint, [0, 0.98, 1.22]);
  }
  if (category === 'SUV') {
    makeBox(car, [1.64, 0.07, 1.4], dark, [0, 1.58, 0.02]);
  }
  if (engineUpgrade > 0) {
    makeBox(car, [0.12, 0.09, 0.18], chrome, [-0.36, 0.39, 2.01]);
    if (engineUpgrade > 1) {
      makeBox(car, [0.12, 0.09, 0.18], chrome, [0.36, 0.39, 2.01]);
    }
  }

  const wheels: THREE.Mesh[] = [];
  for (const x of [-0.9, 0.9]) {
    for (const z of [-1.2, 1.2]) {
      const wheel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.39, 0.39, 0.22, 16),
        dark,
      );
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(x, 0.39, z);
      wheel.castShadow = false;
      car.add(wheel);
      const hub = new THREE.Mesh(
        new THREE.CylinderGeometry(0.16, 0.16, 0.235, 12),
        chrome,
      );
      hub.rotation.z = Math.PI / 2;
      hub.position.set(x + Math.sign(x) * 0.02, 0.39, z);
      const scaleBoost = 1 + Math.min(tireUpgrade, 3) * 0.055;
      wheel.scale.setScalar(scaleBoost);
      hub.scale.setScalar(scaleBoost);
      car.add(hub);
      wheels.push(wheel);
      if (brakeUpgrade > 0) {
        makeBox(
          car,
          [0.08, 0.3, 0.18],
          brakeUpgrade > 1 ? '#d7a74e' : '#c65b45',
          [x + Math.sign(x) * 0.1, 0.42, z - 0.04],
        );
      }
    }
  }

  const classScale =
    category === 'SUV'
      ? [1.06, 1.18, 1.02]
      : category === 'Pickup'
        ? [1.04, 1.12, 1.13]
        : category === 'Spor otomobil' || category === 'Performans'
          ? [1.05, 0.88, 1.04]
          : [1, 1, 1];
  car.scale.set(
    scale * classScale[0],
    scale * classScale[1],
    scale * classScale[2],
  );
  car.position.y = suspensionUpgrade * 0.055;
  car.userData.wheels = wheels;
  return car;
}

function addRoadMarkings(scene: THREE.Scene, road: number, axis: 'x' | 'z') {
  const count = 9;
  for (let i = -count; i <= count; i++) {
    const position = i * 12;
    const size: [number, number, number] =
      axis === 'x' ? [4.3, 0.012, 0.15] : [0.15, 0.012, 4.3];
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(...size),
      new THREE.MeshBasicMaterial({ color: '#c8c2a9' }),
    );
    mesh.position.set(
      axis === 'x' ? position : road,
      0.035,
      axis === 'x' ? road : position,
    );
    scene.add(mesh);
  }
}

function createCity(scene: THREE.Scene) {
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(240, 240),
    new THREE.MeshStandardMaterial({ color: '#768172', roughness: 1 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.08;
  ground.receiveShadow = true;
  scene.add(ground);

  const asphalt = new THREE.MeshStandardMaterial({
    color: '#343a3a',
    roughness: 0.96,
  });
  for (const lane of [-60, -30, 0, 30, 60]) {
    makeBox(scene, [240, 0.16, 10], asphalt, [0, 0, lane]);
    makeBox(scene, [10, 0.16, 240], asphalt, [lane, 0, 0]);
  }

  for (const road of [-60, -30, 0, 30, 60]) {
    addRoadMarkings(scene, road, 'x');
    addRoadMarkings(scene, road, 'z');
  }

  const buildingColors = ['#b8a58e', '#c7c1ad', '#87928a', '#d1b998', '#9b9990'];
  const obstacles: THREE.Box3[] = [];
  let buildingIndex = 0;
  for (let blockX = -3; blockX <= 3; blockX++) {
    for (let blockZ = -3; blockZ <= 3; blockZ++) {
      const centerX = blockX * 30;
      const centerZ = blockZ * 30;
      if (Math.abs(centerX) < 18 && Math.abs(centerZ) < 18) continue;
      const width = 8 + (buildingIndex % 3) * 1.2;
      const depth = 7 + (buildingIndex % 2) * 1.5;
      const height = 5 + ((buildingIndex * 7) % 12);
      const x = centerX + (blockX % 2 === 0 ? -8 : 8);
      const z = centerZ + (blockZ % 2 === 0 ? -8 : 8);
      const building = makeBox(
        scene,
        [width, height, depth],
        buildingColors[buildingIndex % buildingColors.length],
        [x, height / 2, z],
        { roughness: 0.86 },
      );
      const windows = new THREE.Mesh(
        new THREE.BoxGeometry(width * 0.68, height * 0.57, 0.06),
        new THREE.MeshStandardMaterial({
          color: buildingIndex % 3 === 0 ? '#52666a' : '#6f817e',
          roughness: 0.32,
          metalness: 0.2,
        }),
      );
      windows.position.set(x, height * 0.58, z - depth / 2 - 0.035);
      scene.add(windows);
      building.updateMatrixWorld();
      obstacles.push(new THREE.Box3().setFromObject(building));
      buildingIndex++;
    }
  }

  const dealership = new THREE.Group();
  makeBox(dealership, [12, 4, 8], '#d3d0c2', [0, 2, -19]);
  makeBox(dealership, [12.1, 0.7, 0.3], '#c85d42', [0, 4.3, -19]);
  makeBox(dealership, [7.6, 1.15, 0.1], '#243236', [0, 2.2, -14.9]);
  for (const x of [-4, 0, 4]) {
    makeBox(dealership, [0.12, 3.1, 0.14], '#6f7670', [x, 1.6, -14.84]);
  }
  scene.add(dealership);

  const service = new THREE.Group();
  makeBox(service, [9, 3.6, 7], '#aeb5a7', [19, 1.8, 0]);
  makeBox(service, [9.1, 0.45, 0.3], '#385b50', [19, 3.8, -3.55]);
  scene.add(service);

  const station = new THREE.Group();
  makeBox(station, [10, 0.5, 8], '#d8d2bd', [-19, 0.25, 18]);
  makeBox(station, [10, 0.35, 7], '#bd523a', [-19, 3.5, 18]);
  for (const x of [-22, -16]) {
    makeBox(station, [0.22, 3.2, 0.22], '#e5e0d6', [x, 1.8, 18]);
  }
  for (const z of [16, 19]) {
    makeBox(station, [1.1, 1.55, 0.8], '#f0ece2', [-19, 0.78, z]);
    makeBox(station, [0.5, 0.65, 0.08], '#28746b', [-19, 0.85, z - 0.42]);
  }
  scene.add(station);

  const trees: THREE.Group[] = [];
  for (let i = 0; i < 16; i++) {
    const tree = new THREE.Group();
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.18, 1.15, 6),
      new THREE.MeshStandardMaterial({ color: '#63513e' }),
    );
    trunk.position.y = 0.58;
    tree.add(trunk);
    const leaves = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.82, 1),
      new THREE.MeshStandardMaterial({ color: i % 3 ? '#5d7860' : '#788460' }),
    );
    leaves.position.y = 1.55;
    leaves.scale.set(1, 1.15, 0.9);
    tree.add(leaves);
    const row = Math.floor(i / 4);
    const col = i % 4;
    tree.position.set(-45 + col * 28, 0, row % 2 ? 44 : -45 + row * 14);
    scene.add(tree);
    trees.push(tree);
  }

  const streetLights: THREE.Group[] = [];
  for (let i = -3; i <= 3; i++) {
    const light = new THREE.Group();
    makeBox(light, [0.12, 5, 0.12], '#4e5550', [0, 2.5, 0]);
    makeBox(light, [1.1, 0.12, 0.12], '#4e5550', [0.48, 4.85, 0]);
    makeBox(
      light,
      [0.44, 0.12, 0.36],
      '#f2d89b',
      [0.93, 4.8, 0],
      { emissive: '#d4a650', emissiveIntensity: 0.55 },
    );
    light.position.set(i * 25, 0, 6);
    scene.add(light);
    streetLights.push(light);
  }
  return { obstacles, trees, streetLights };
}

export default function GameWorld({
  vehicle,
  active,
  day,
  onSpeed,
  onFuelUse,
  onCrash,
}: GameWorldProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const fallbackCanvasRef = useRef<HTMLCanvasElement>(null);
  const [webGlFailed, setWebGlFailed] = useState(false);
  const speedCallback = useRef(onSpeed);
  const fuelCallback = useRef(onFuelUse);
  const crashCallback = useRef(onCrash);
  const activeRef = useRef(active);
  const colorRef = useRef(vehicle.color);
  const fuelRef = useRef(vehicle.fuel);
  const touchControls = useRef(new Set<TouchControl>());
  const audioContextRef = useRef<AudioContext | null>(null);
  const hornRef = useRef<() => void>(() => {});

  hornRef.current = () => {
    try {
      if (typeof window.AudioContext !== 'function') return;
      const context =
        audioContextRef.current ?? new window.AudioContext({ latencyHint: 'interactive' });
      audioContextRef.current = context;
      if (context.state === 'suspended') void context.resume();
      const gain = context.createGain();
      gain.gain.setValueAtTime(0.0001, context.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.12, context.currentTime + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.28);
      gain.connect(context.destination);
      for (const frequency of [360, 440]) {
        const oscillator = context.createOscillator();
        oscillator.type = 'square';
        oscillator.frequency.value = frequency;
        oscillator.connect(gain);
        oscillator.start();
        oscillator.stop(context.currentTime + 0.29);
      }
    } catch {
      // Ses desteklenmese de sürüş kontrolleri çalışmaya devam eder.
    }
  };

  useEffect(
    () => () => {
      if (audioContextRef.current) void audioContextRef.current.close();
      audioContextRef.current = null;
    },
    [],
  );

  useEffect(() => {
    speedCallback.current = onSpeed;
    fuelCallback.current = onFuelUse;
    crashCallback.current = onCrash;
    activeRef.current = active;
    colorRef.current = vehicle.color;
    fuelRef.current = vehicle.fuel;
  }, [onSpeed, onFuelUse, onCrash, active, vehicle.color, vehicle.fuel]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const scene = new THREE.Scene();
    const isNight = day % 5 === 0;
    const dayTint = isNight ? 0x111b28 : 0xd3d4cd;
    scene.background = new THREE.Color(dayTint);
    scene.fog = new THREE.Fog(
      dayTint,
      isNight ? 40 : 95,
      isNight ? 145 : 205,
    );
    const camera = new THREE.PerspectiveCamera(
      58,
      host.clientWidth / Math.max(host.clientHeight, 1),
      0.1,
      280,
    );
    let renderer: THREE.WebGLRenderer;
    try {
      const canvas = document.createElement('canvas');
      const context =
        canvas.getContext('webgl2', { antialias: true, powerPreference: 'high-performance' }) ??
        canvas.getContext('webgl', { antialias: true, powerPreference: 'high-performance' });
      if (!context) {
        setWebGlFailed(true);
        return;
      }
      renderer = new THREE.WebGLRenderer({
        canvas,
        context,
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
      });
    } catch (error) {
      console.warn('WebGL açılamadı; çizim yedeği gösteriliyor.', error);
      setWebGlFailed(true);
      return;
    }
    setWebGlFailed(false);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(host.clientWidth, host.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.domElement.className = 'game-world-canvas';
    renderer.domElement.setAttribute('aria-label', 'Türkiye şehir sürüş sahnesi');
    host.appendChild(renderer.domElement);

    scene.add(
      new THREE.HemisphereLight(
        isNight ? '#91a8c9' : '#e7e7d8',
        '#5d665f',
        isNight ? 0.58 : 2.1,
      ),
    );
    const sun = new THREE.DirectionalLight('#fff1d3', 2.1);
    sun.position.set(-35, 70, 45);
    sun.intensity = isNight ? 0.16 : 2.1;
    scene.add(sun);
    const { obstacles, trees, streetLights } = createCity(scene);

    const player = buildVehicle(
      colorRef.current,
      1,
      vehicle.tiresUpgrade ?? 0,
      vehicle.category,
      vehicle.brakesUpgrade ?? 0,
      vehicle.engineUpgrade ?? 0,
      vehicle.suspensionUpgrade ?? 0,
    );
    player.position.set(0, 0, -1);
    scene.add(player);
    const trafficCars: Array<{ car: THREE.Group; lane: number; phase: number }> = [];
    for (let i = 0; i < 7; i++) {
      const colors = ['#b57a43', '#477374', '#c0c3bb', '#788b9b'];
      const car = buildVehicle(colors[i % colors.length], 0.84);
      const lane = [-60, -30, 0, 30, 60][i % 5];
      car.position.set(-104 + i * 28, 0, lane - 2.6);
      car.rotation.y = Math.PI;
      scene.add(car);
      trafficCars.push({ car, lane, phase: i * 19 });
    }
    const pedestrians: THREE.Group[] = [];
    for (let i = 0; i < 9; i++) {
      const person = new THREE.Group();
      const shirt = ['#bb6c51', '#677c86', '#b3975a'][i % 3];
      makeBox(person, [0.35, 0.7, 0.26], shirt, [0, 1, 0]);
      const head = new THREE.Mesh(
        new THREE.SphereGeometry(0.22, 8, 6),
        new THREE.MeshStandardMaterial({ color: '#c99d78' }),
      );
      head.position.y = 1.48;
      person.add(head);
      person.position.set(-50 + i * 12, 0, i % 2 ? 11 : -12);
      scene.add(person);
      pedestrians.push(person);
    }

    const keys = new Set<string>();
    const touch = touchControls.current;
    let velocity = 0;
    let steering = 0;
    let distance = 0;
    let lastFuelStep = 0;
    let lastCrashAt = 0;
    let lastTelemetryAt = 0;
    let cameraInterior = false;
    let animationId = 0;
    let lastFrame = performance.now();
    const cameraOffset = new THREE.Vector3(0, 5.1, 10.5);
    const playerForward = new THREE.Vector3(0, 0, -1);

    const keyDown = (event: KeyboardEvent) => {
      if (
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(
          event.key,
        )
      ) {
        event.preventDefault();
      }
      const key = event.key.toLowerCase();
      if (key === 'h' && !event.repeat) hornRef.current();
      keys.add(key);
      if (key === 'c' && !event.repeat) cameraInterior = !cameraInterior;
      if (key === 'r' && !event.repeat) {
        player.position.set(0, 0, -1);
        player.rotation.y = 0;
        velocity = 0;
      }
    };
    const keyUp = (event: KeyboardEvent) => keys.delete(event.key.toLowerCase());
    window.addEventListener('keydown', keyDown, { passive: false });
    window.addEventListener('keyup', keyUp);

    const resizeObserver = new ResizeObserver(() => {
      const width = host.clientWidth;
      const height = Math.max(host.clientHeight, 1);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    });
    resizeObserver.observe(host);

    const tick = (now: number) => {
      animationId = requestAnimationFrame(tick);
      const dt = Math.min((now - lastFrame) / 1000, 0.05);
      lastFrame = now;

      if (activeRef.current && fuelRef.current > 0) {
        const throttle =
          keys.has('w') ||
          keys.has('arrowup') ||
          touch.has('throttle');
        const brake =
          keys.has('s') ||
          keys.has('arrowdown') ||
          touch.has('brake');
        const left = keys.has('a') || keys.has('arrowleft') || touch.has('left');
        const right =
          keys.has('d') || keys.has('arrowright') || touch.has('right');
        const handbrake = keys.has(' ');

        if (throttle) {
          velocity += clamp(30 / vehicle.acceleration, 1.5, 4.2) * dt;
        }
        const brakeStrength = 29 + (vehicle.brakesUpgrade ?? 0) * 4;
        if (brake) velocity -= (velocity > 0 ? brakeStrength : 14) * dt;
        if (!throttle && !brake) velocity *= Math.max(0, 1 - dt * 0.5);
        if (handbrake) velocity *= Math.max(0, 1 - dt * 1.4);
        velocity = clamp(velocity, -8, vehicle.topSpeed / 3.6);

        const steeringInput = Number(right) - Number(left);
        steering += (steeringInput - steering) * Math.min(dt * 5, 1);
        const steeringScale = Math.min(1, Math.abs(velocity) / 6);
        player.rotation.y +=
          steering *
          steeringScale *
          dt *
          (velocity < 0 ? -1 : 1) *
          (1.35 + (vehicle.tiresUpgrade ?? 0) * 0.09);

        const previous = player.position.clone();
        playerForward.set(0, 0, -1).applyAxisAngle(
          new THREE.Vector3(0, 1, 0),
          player.rotation.y,
        );
        player.position.addScaledVector(playerForward, velocity * dt);
        player.position.x = clamp(player.position.x, -114, 114);
        player.position.z = clamp(player.position.z, -114, 114);

        const hitBuilding = obstacles.some((obstacle) => {
          const point = new THREE.Vector3(
            player.position.x,
            0.8,
            player.position.z,
          );
          return obstacle.containsPoint(point);
        });
        const hitTraffic = trafficCars.some(({ car }) =>
          car.position.distanceTo(player.position) < 2.5,
        );
        if ((hitBuilding || hitTraffic) && now - lastCrashAt > 1800) {
          player.position.copy(previous);
          velocity *= -0.17;
          lastCrashAt = now;
          crashCallback.current();
        }

        distance += Math.abs(velocity) * dt;
        const wheels = player.userData.wheels as THREE.Mesh[];
        for (const wheel of wheels) {
          wheel.rotation.x += velocity * dt * 0.45;
        }
        if (now - lastTelemetryAt > 220) {
          speedCallback.current(Math.round(Math.abs(velocity) * 3.6));
          lastTelemetryAt = now;
        }
        if (distance >= 350 && now - lastFuelStep > 4500) {
          fuelCallback.current(0.07);
          distance = 0;
          lastFuelStep = now;
        }
      } else {
        velocity *= Math.max(0, 1 - dt * 1.8);
      }

      trafficCars.forEach(({ car, lane, phase }) => {
        const x = ((now / 1000 * 3 + phase) % 224) - 112;
        car.position.x = x;
        car.position.z = lane - 2.6;
      });
      pedestrians.forEach((person, index) => {
        person.position.x = -50 + index * 12 + Math.sin(now * 0.00045 + index) * 1.3;
      });
      trees.forEach((tree, index) => {
        tree.rotation.y = Math.sin(now * 0.00025 + index) * 0.08;
      });

      if (cameraInterior) {
        const insideOffset = new THREE.Vector3(0, 1.4, -0.1).applyAxisAngle(
          new THREE.Vector3(0, 1, 0),
          player.rotation.y,
        );
        camera.position.copy(player.position).add(insideOffset);
      } else {
        const rotatedOffset = cameraOffset
          .clone()
          .applyAxisAngle(new THREE.Vector3(0, 1, 0), player.rotation.y);
        camera.position.lerp(
          player.position.clone().add(rotatedOffset),
          Math.min(dt * 4.2, 1),
        );
      }
      const lookTarget = player.position
        .clone()
        .add(
          playerForward
            .clone()
            .multiplyScalar(cameraInterior ? -4 : 4)
            .add(new THREE.Vector3(0, cameraInterior ? 0.35 : 1, 0)),
        );
      camera.lookAt(lookTarget);
      renderer.render(scene, camera);
    };
    animationId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(animationId);
      resizeObserver.disconnect();
      window.removeEventListener('keydown', keyDown);
      window.removeEventListener('keyup', keyUp);
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose();
          const materials = Array.isArray(object.material)
            ? object.material
            : [object.material];
          materials.forEach((material) => material.dispose());
        }
      });
      renderer.dispose();
      renderer.domElement.remove();
      touch.clear();
      keys.clear();
    };
  }, [
    day,
    vehicle.color,
    vehicle.topSpeed,
    vehicle.acceleration,
    vehicle.category,
    vehicle.tiresUpgrade,
    vehicle.brakesUpgrade,
    vehicle.engineUpgrade,
    vehicle.suspensionUpgrade,
  ]);

  useEffect(() => {
    const canvas = fallbackCanvasRef.current;
    if (!canvas || !webGlFailed) return;
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) return;

    const keys = new Set<string>();
    let velocity = 0;
    let steering = 0;
    let laneOffset = 0;
    let distance = 0;
    let lastFuelStep = 0;
    let lastTelemetryAt = 0;
    let animationId = 0;
    let lastFrame = performance.now();
    const keyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) {
        event.preventDefault();
      }
      if (key === 'h' && !event.repeat) hornRef.current();
      keys.add(key);
      if (key === 'r') velocity = 0;
    };
    const keyUp = (event: KeyboardEvent) => keys.delete(event.key.toLowerCase());
    window.addEventListener('keydown', keyDown, { passive: false });
    window.addEventListener('keyup', keyUp);

    const drawCar = (
      x: number,
      y: number,
      width: number,
      height: number,
      color: string,
      playerCar = false,
    ) => {
      context.save();
      context.translate(x, y);
      if (playerCar) context.rotate(steering * 0.055);
      const w = width;
      const h = height;
      context.fillStyle = '#172626';
      context.fillRect(-w * 0.52, -h * 0.27, w * 0.14, h * 0.36);
      context.fillRect(w * 0.38, -h * 0.27, w * 0.14, h * 0.36);
      context.fillRect(-w * 0.52, h * 0.42, w * 0.14, h * 0.35);
      context.fillRect(w * 0.38, h * 0.42, w * 0.14, h * 0.35);
      context.beginPath();
      context.moveTo(-w * 0.43, h * 0.72);
      context.lineTo(-w * 0.5, -h * 0.08);
      context.lineTo(-w * 0.32, -h * 0.55);
      context.lineTo(-w * 0.19, -h * 0.72);
      context.lineTo(w * 0.19, -h * 0.72);
      context.lineTo(w * 0.32, -h * 0.55);
      context.lineTo(w * 0.5, -h * 0.08);
      context.lineTo(w * 0.43, h * 0.72);
      context.closePath();
      context.fillStyle = color;
      context.fill();
      context.strokeStyle = '#f1ead46b';
      context.lineWidth = 1.2;
      context.stroke();
      context.beginPath();
      context.moveTo(-w * 0.31, -h * 0.39);
      context.lineTo(-w * 0.22, -h * 0.61);
      context.lineTo(w * 0.22, -h * 0.61);
      context.lineTo(w * 0.31, -h * 0.39);
      context.closePath();
      context.fillStyle = '#263f45';
      context.fill();
      context.fillStyle = playerCar ? '#f15c46' : '#f1ca81';
      context.fillRect(-w * 0.37, h * 0.47, w * 0.16, h * 0.1);
      context.fillRect(w * 0.21, h * 0.47, w * 0.16, h * 0.1);
      context.restore();
    };

    const tick = (now: number) => {
      animationId = requestAnimationFrame(tick);
      const dt = Math.min((now - lastFrame) / 1000, 0.05);
      lastFrame = now;
      const width = Math.max(1, canvas.clientWidth);
      const height = Math.max(1, canvas.clientHeight);
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
      }
      context.setTransform(dpr, 0, 0, dpr, 0, 0);

      const throttle = keys.has('w') || keys.has('arrowup') || touchControls.current.has('throttle');
      const brake = keys.has('s') || keys.has('arrowdown') || touchControls.current.has('brake');
      const left = keys.has('a') || keys.has('arrowleft') || touchControls.current.has('left');
      const right = keys.has('d') || keys.has('arrowright') || touchControls.current.has('right');
      if (activeRef.current && fuelRef.current > 0) {
        if (throttle) velocity += clamp(30 / vehicle.acceleration, 1.5, 4.2) * dt;
        const brakeStrength = 22 + (vehicle.brakesUpgrade ?? 0) * 3;
        if (brake) velocity -= (velocity > 0 ? brakeStrength : 12) * dt;
        if (!throttle && !brake) velocity *= Math.max(0, 1 - dt * 0.42);
        velocity = clamp(velocity, -8, vehicle.topSpeed / 3.6);
        steering +=
          ((Number(right) - Number(left)) - steering) *
          Math.min(dt * (4 + (vehicle.tiresUpgrade ?? 0) * 0.25), 1);
        laneOffset += velocity * dt;
        distance += Math.abs(velocity) * dt;
        if (now - lastTelemetryAt > 220) {
          speedCallback.current(Math.round(Math.abs(velocity) * 3.6));
          lastTelemetryAt = now;
        }
        if (distance >= 350 && now - lastFuelStep > 4500) {
          fuelCallback.current(0.07);
          distance = 0;
          lastFuelStep = now;
        }
      } else {
        velocity *= Math.max(0, 1 - dt * 1.7);
      }

      const horizon = height * 0.4;
      const sky = context.createLinearGradient(0, 0, 0, horizon);
      const isNight = day % 5 === 0;
      sky.addColorStop(0, isNight ? '#172434' : '#92a99f');
      sky.addColorStop(1, isNight ? '#506273' : '#c4c7ae');
      context.fillStyle = sky;
      context.fillRect(0, 0, width, horizon + 3);
      context.fillStyle = isNight ? '#e3d8b0' : '#ecd7a6';
      context.beginPath();
      context.arc(width * 0.79, height * 0.14, Math.max(8, width * 0.026), 0, Math.PI * 2);
      context.fill();

      const skylineWidth = width / 15;
      for (let index = 0; index < 18; index++) {
        const buildingX = (index / 18) * width;
        const buildingHeight = height * (0.08 + ((index * 17) % 10) / 100);
        context.fillStyle = ['#66786c', '#586b61', '#758276'][index % 3];
        context.fillRect(
          buildingX,
          horizon - buildingHeight,
          skylineWidth * (0.65 + (index % 4) * 0.1),
          buildingHeight,
        );
        context.fillStyle = isNight ? '#e9c978' : '#a7b5a5';
        for (let row = 0; row < 3; row++) {
          context.fillRect(
            buildingX + 4 + (row % 2) * 9,
            horizon - buildingHeight + 8 + row * 12,
            3,
            4,
          );
        }
      }

      const ground = context.createLinearGradient(0, horizon, 0, height);
      ground.addColorStop(0, isNight ? '#526155' : '#87937a');
      ground.addColorStop(1, isNight ? '#182526' : '#394b42');
      context.fillStyle = ground;
      context.fillRect(0, horizon, width, height - horizon);

      const center = width / 2 + steering * width * 0.055;
      const roadTop = horizon + height * 0.07;
      context.beginPath();
      context.moveTo(center - width * 0.095, roadTop);
      context.lineTo(center + width * 0.095, roadTop);
      context.lineTo(center + width * 0.53, height);
      context.lineTo(center - width * 0.53, height);
      context.closePath();
      context.fillStyle = isNight ? '#293436' : '#343a3a';
      context.fill();

      const roadEdge = context.createLinearGradient(0, horizon, 0, height);
      roadEdge.addColorStop(0, '#c3bd9d');
      roadEdge.addColorStop(1, '#e4d9ae');
      context.strokeStyle = roadEdge;
      context.lineWidth = Math.max(1, width * 0.002);
      context.beginPath();
      context.moveTo(center - width * 0.095, roadTop);
      context.lineTo(center - width * 0.53, height);
      context.moveTo(center + width * 0.095, roadTop);
      context.lineTo(center + width * 0.53, height);
      context.stroke();

      const dashSize = Math.max(8, height * 0.037);
      const dashGap = dashSize * 1.8;
      const dashOffset = (laneOffset * 1.8) % dashGap;
      for (let y = roadTop + dashOffset - dashGap; y < height; y += dashGap) {
        const t = (y - roadTop) / (height - roadTop);
        const dashWidth = Math.max(2, width * (0.003 + t * 0.012));
        const dashHeight = dashSize * Math.max(0.3, t + 0.3);
        context.fillStyle = '#e4dec5cc';
        context.fillRect(center - dashWidth / 2, y, dashWidth, dashHeight);
      }

      for (let index = 0; index < 3; index++) {
        const t = ((now / 6500 + index * 0.34) % 1);
        const y = roadTop + t * t * (height - roadTop);
        const x = center + (index % 2 === 0 ? -1 : 1) * width * (0.19 + t * 0.2);
        drawCar(x, y, width * (0.025 + t * 0.055), height * (0.035 + t * 0.08), ['#bd724a', '#728899', '#9f9f93'][index]);
      }

      drawCar(
        center + steering * width * 0.09,
        height * 0.81,
        Math.min(width * 0.2, 142),
        Math.min(height * 0.21, 126),
        vehicle.color,
        true,
      );
      if (isNight) {
        context.fillStyle = '#ffe0a21c';
        context.beginPath();
        context.moveTo(center - width * 0.18, height * 0.7);
        context.lineTo(center + width * 0.18, height * 0.7);
        context.lineTo(center + width * 0.48, horizon + height * 0.06);
        context.lineTo(center - width * 0.48, horizon + height * 0.06);
        context.fill();
      }
    };
    animationId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(animationId);
      window.removeEventListener('keydown', keyDown);
      window.removeEventListener('keyup', keyUp);
      keys.clear();
    };
  }, [
    webGlFailed,
    active,
    day,
    vehicle.color,
    vehicle.topSpeed,
    vehicle.acceleration,
    vehicle.tiresUpgrade,
    vehicle.brakesUpgrade,
  ]);

  const setControl = (control: TouchControl, pressed: boolean) => {
    if (pressed) touchControls.current.add(control);
    else touchControls.current.delete(control);
  };

  return (
    <div className={`world-frame ${active ? 'world-active' : ''}`}>
      <div className="game-world-host" ref={hostRef} />
      {webGlFailed && (
        <canvas
          className="world-fallback-canvas"
          ref={fallbackCanvasRef}
          aria-label="WebGL kullanılamıyor; sürüş yedek görünümü"
        />
      )}
      <div className="world-location" aria-hidden="true">
        <span className="location-pulse" />
        İstanbul · Galata çevresi
      </div>
      <div className="world-car-tag" aria-hidden="true">
        <span className="car-tag-dot" style={{ backgroundColor: vehicle.color }} />
        {vehicle.name}
      </div>
      <div className="touch-controls" aria-label="Dokunmatik sürüş kontrolleri">
        <div className="touch-steering">
          <button
            aria-label="Sola dön"
            data-testid="drive-left"
            onPointerDown={() => setControl('left', true)}
            onPointerUp={() => setControl('left', false)}
            onPointerCancel={() => setControl('left', false)}
            onPointerLeave={() => setControl('left', false)}
          >
            ←
          </button>
          <button
            aria-label="Sağa dön"
            data-testid="drive-right"
            onPointerDown={() => setControl('right', true)}
            onPointerUp={() => setControl('right', false)}
            onPointerCancel={() => setControl('right', false)}
            onPointerLeave={() => setControl('right', false)}
          >
            →
          </button>
        </div>
        <button
          className="horn-control"
          aria-label="Korna çal"
          data-testid="drive-horn"
          onPointerDown={(event) => {
            event.preventDefault();
            hornRef.current();
          }}
        >
          KORNA
        </button>
        <div className="touch-pedals">
          <button
            aria-label="Fren"
            data-testid="drive-brake"
            className="pedal-brake"
            onPointerDown={() => setControl('brake', true)}
            onPointerUp={() => setControl('brake', false)}
            onPointerCancel={() => setControl('brake', false)}
            onPointerLeave={() => setControl('brake', false)}
          >
            FREN
          </button>
          <button
            aria-label="Gaz"
            data-testid="drive-throttle"
            className="pedal-gas"
            onPointerDown={() => setControl('throttle', true)}
            onPointerUp={() => setControl('throttle', false)}
            onPointerCancel={() => setControl('throttle', false)}
            onPointerLeave={() => setControl('throttle', false)}
          >
            GAZ
          </button>
        </div>
      </div>
      <div className="world-key-hint" aria-hidden="true">
        {webGlFailed
          ? 'WASD sürüş · H korna · R kurtarma'
          : 'WASD sürüş · C kamera · H korna · R kurtarma'}
      </div>
      {webGlFailed && (
        <div className="world-fallback-label" role="status">
          3D hızlandırma bulunamadı · yedek sürüş görünümü
        </div>
      )}
    </div>
  );
}
