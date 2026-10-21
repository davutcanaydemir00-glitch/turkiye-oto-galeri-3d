import * as THREE from 'three';
import type { VehicleClass } from './types';

export type ShapeSpec = {
  length: number;
  width: number;
  ride: number;
  roof: number;
  cabinStart: number;
  cabinEnd: number;
  cabinWidth: number;
  cabinBase: number;
  cabinRoof: number;
  wheelBase: number;
  wheelRadius: number;
  pickup?: boolean;
  van?: boolean;
  classic?: boolean;
  sport?: boolean;
};

export const SHAPES: Record<VehicleClass, ShapeSpec> = {
  'Şehir otomobili': { length: 3.75, width: 1.68, ride: .27, roof: .88, cabinStart: -.69, cabinEnd: .72, cabinWidth: .61, cabinBase: .89, cabinRoof: 1.39, wheelBase: 2.35, wheelRadius: .34 },
  Sedan: { length: 4.55, width: 1.82, ride: .28, roof: .94, cabinStart: -.9, cabinEnd: .88, cabinWidth: .67, cabinBase: .955, cabinRoof: 1.51, wheelBase: 2.72, wheelRadius: .36 },
  Hatchback: { length: 4.05, width: 1.78, ride: .28, roof: .92, cabinStart: -.75, cabinEnd: .94, cabinWidth: .65, cabinBase: .935, cabinRoof: 1.48, wheelBase: 2.52, wheelRadius: .35 },
  SUV: { length: 4.65, width: 1.91, ride: .33, roof: 1.12, cabinStart: -.98, cabinEnd: 1.01, cabinWidth: .72, cabinBase: 1.135, cabinRoof: 1.83, wheelBase: 2.78, wheelRadius: .405 },
  Pickup: { length: 5.15, width: 1.94, ride: .35, roof: 1.02, cabinStart: -.9, cabinEnd: .44, cabinWidth: .68, cabinBase: 1.035, cabinRoof: 1.75, wheelBase: 3.18, wheelRadius: .42, pickup: true },
  'Spor otomobil': { length: 4.45, width: 1.98, ride: .23, roof: .79, cabinStart: -.92, cabinEnd: .76, cabinWidth: .64, cabinBase: .805, cabinRoof: 1.29, wheelBase: 2.68, wheelRadius: .39, sport: true },
  'Lüks otomobil': { length: 5.0, width: 1.91, ride: .28, roof: .96, cabinStart: -1.03, cabinEnd: 1.0, cabinWidth: .69, cabinBase: .975, cabinRoof: 1.58, wheelBase: 3.02, wheelRadius: .37 },
  Klasik: { length: 4.8, width: 1.88, ride: .29, roof: .96, cabinStart: -.92, cabinEnd: .83, cabinWidth: .68, cabinBase: .975, cabinRoof: 1.52, wheelBase: 2.82, wheelRadius: .38, classic: true },
  'Hafif ticari': { length: 4.75, width: 1.9, ride: .32, roof: 1.98, cabinStart: -1.0, cabinEnd: .4, cabinWidth: .69, cabinBase: .97, cabinRoof: 1.91, wheelBase: 2.92, wheelRadius: .37, van: true },
  Performans: { length: 4.55, width: 2.0, ride: .22, roof: .76, cabinStart: -.97, cabinEnd: .75, cabinWidth: .65, cabinBase: .775, cabinRoof: 1.24, wheelBase: 2.75, wheelRadius: .4, sport: true },
};

export type WheelArchCut = { z: number; radius: number; centerY: number };

export function interpolate(stations: number[][], z: number, key: number) {
  let index = 0;
  while (index < stations.length - 2 && z > stations[index + 1][0]) index++;
  const a = stations[index];
  const b = stations[index + 1];
  const t = THREE.MathUtils.clamp((z - a[0]) / (b[0] - a[0]), 0, 1);
  const p0 = stations[Math.max(index - 1, 0)][key];
  const p1 = a[key];
  const p2 = b[key];
  const p3 = stations[Math.min(index + 2, stations.length - 1)][key];
  return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
}

function isWheelArchOpening(z: number, x: number, y: number, width: number, cuts: WheelArchCut[]) {
  if (Math.abs(x) < width * .72) return false;
  return cuts.some(({ z: axleZ, radius, centerY }) => {
    const dz = Math.abs(z - axleZ);
    if (dz > radius + .055) return false;
    const archTop = centerY + Math.sqrt(Math.max(0, radius * radius - dz * dz)) + .035;
    return y < archTop && y > centerY - radius - .08;
  });
}

function panelProfile(width: number, bottom: number, sill: number, shoulder: number, top: number) {
  const right = [
    [0, top],
    [width * .45, top],
    [width * .78, top - .012],
    [width * .92, shoulder + .02],
    [width, shoulder - .025],
    [width * .985, sill],
    [width * .9, bottom + .025],
    [width * .62, bottom],
    [0, bottom],
  ];
  return [...right, ...right.slice(1, -1).reverse().map(([x, y]) => [-x, y])];
}

function cabinProfile(width: number, bottom: number, top: number) {
  const right = [
    [0, top],
    [width * .58, top],
    [width * .76, top - .015],
    [width * .82, top - .05],
    [width * .88, top - .13],
    [width * .94, (top + bottom) * .5 + .035],
    [width * .975, bottom + .09],
    [width * .89, bottom],
    [0, bottom],
  ];
  return [...right, ...right.slice(1, -1).reverse().map(([x, y]) => [-x, y])];
}

export function createVehicleShell(stations: number[][], segments = 64, rings = 48, wheelCuts: WheelArchCut[] = [], cabin = false) {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const minZ = stations[0][0];
  const maxZ = stations[stations.length - 1][0];
  for (let iz = 0; iz <= segments; iz++) {
    const z = minZ + (maxZ - minZ) * iz / segments;
    const width = Math.max(0.025, interpolate(stations, z, 1));
    const bottom = interpolate(stations, z, 2);
    const sill = cabin ? bottom : interpolate(stations, z, 3);
    const shoulder = cabin ? bottom : interpolate(stations, z, 4);
    const top = interpolate(stations, z, cabin ? 3 : 5);
    const profile = cabin ? cabinProfile(width, bottom, top) : panelProfile(width, bottom, sill, shoulder, top);
    for (let ir = 0; ir <= rings; ir++) {
      const profilePosition = ir / rings * profile.length;
      const profileIndex = Math.floor(profilePosition) % profile.length;
      const nextIndex = (profileIndex + 1) % profile.length;
      const blend = profilePosition - Math.floor(profilePosition);
      const x = THREE.MathUtils.lerp(profile[profileIndex][0], profile[nextIndex][0], blend);
      const y = THREE.MathUtils.lerp(profile[profileIndex][1], profile[nextIndex][1], blend);
      positions.push(x, y, z);
      uvs.push(iz / segments, ir / rings);
      if (iz < segments && ir < rings) {
        const a = iz * (rings + 1) + ir;
        const b = a + rings + 1;
        const sampleZ = z + (maxZ - minZ) / segments * .5;
        const midPosition = (ir + .5) / rings * profile.length;
        const midIndex = Math.floor(midPosition) % profile.length;
        const midBlend = midPosition - Math.floor(midPosition);
        const sampleX = THREE.MathUtils.lerp(profile[midIndex][0], profile[(midIndex + 1) % profile.length][0], midBlend);
        const sampleY = THREE.MathUtils.lerp(profile[midIndex][1], profile[(midIndex + 1) % profile.length][1], midBlend);
        if (!cabin && isWheelArchOpening(sampleZ, sampleX, sampleY, width, wheelCuts)) continue;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  }
  for (const end of [0, segments]) {
    const capStart = positions.length / 3;
    for (let ir = 0; ir <= rings; ir++) {
      const source = (end * (rings + 1) + ir) * 3;
      positions.push(positions[source], positions[source + 1], positions[source + 2]);
      uvs.push(ir / rings, end / segments);
    }
    const stationZ = end === 0 ? minZ : maxZ;
    const centerY = (interpolate(stations, stationZ, 2) + interpolate(stations, stationZ, cabin ? 3 : 5)) * .5;
    const centerIndex = positions.length / 3;
    positions.push(0, centerY, stationZ);
    uvs.push(.5, .5);
    for (let ir = 0; ir < rings; ir++) {
      const p0 = capStart + ir;
      const p1 = p0 + 1;
      if (end === 0) indices.push(centerIndex, p0, p1);
      else indices.push(centerIndex, p1, p0);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function bodyStations(spec: ShapeSpec): number[][] {
  const half = spec.length * .5;
  const frontAxle = -spec.wheelBase * .5;
  const rearAxle = spec.wheelBase * .5;
  const width = spec.width * .5;
  const bottom = spec.ride;
  const top = spec.roof;
  const station = (z: number, widthFactor: number, hoodHeight: number) =>
    [z, width * widthFactor, bottom, bottom + .16, hoodHeight - .13, hoodHeight];
  const sections = [
    station(-half, .7, Math.max(bottom + .3, top - .23)),
    station(-half + .16, .89, top - .09),
    station(-half + .43, .98, top),
    station(frontAxle - .22, 1, top),
    station(frontAxle + .25, 1.015, top - .015),
    station(-.12, 1.01, top - .02),
    station(rearAxle - .24, 1.015, top - .01),
    station(rearAxle + .22, .99, top - .03),
    station(half - .4, .96, top - .08),
    station(half - .13, .83, top - .18),
    station(half, .67, Math.max(bottom + .3, top - .28)),
  ];
  if (spec.pickup) {
    for (const section of sections) {
      if (section[0] > spec.cabinEnd + .1) {
        section[3] = bottom + .47;
        section[4] = bottom + .62;
        section[5] = bottom + .48;
      }
    }
  }
  if (spec.van) {
    for (const section of sections) {
      if (section[0] < spec.cabinEnd + .35) {
        section[1] = Math.min(section[1], spec.cabinWidth * 1.08);
        section[5] = spec.ride + .42;
        section[4] = spec.ride + .35;
      }
    }
  }
  return sections.sort((a, b) => a[0] - b[0]);
}

export function cabinStations(spec: ShapeSpec): number[][] {
  const frontFoot = spec.cabinStart - .46;
  const rearFoot = spec.cabinEnd + .46;
  const width = spec.cabinWidth;
  const base = spec.cabinBase;
  return [
    [frontFoot, width * .78, base - .08, base - .025],
    [spec.cabinStart - .12, width * .95, base - .03, spec.cabinRoof - .14],
    [spec.cabinStart, width, base, spec.cabinRoof],
    [(spec.cabinStart + spec.cabinEnd) * .5, width * 1.01, base, spec.cabinRoof + .01],
    [spec.cabinEnd, width * .99, base, spec.cabinRoof],
    [spec.cabinEnd + .12, width * .94, base - .03, spec.cabinRoof - .12],
    [rearFoot, width * .77, base - .08, base - .025],
  ].sort((a, b) => a[0] - b[0]);
}

export function bodySurfaceY(stations: number[][], z: number, x: number) {
  const width = interpolate(stations, z, 1);
  const bottom = interpolate(stations, z, 2);
  const profile = panelProfile(width, bottom, interpolate(stations, z, 3), interpolate(stations, z, 4), interpolate(stations, z, 5));
  const targetX = Math.abs(x);
  for (let i = 0; i < 8; i++) {
    const [x0, y0] = profile[i];
    const [x1, y1] = profile[i + 1];
    if (targetX <= x1) {
      const t = (targetX - x0) / Math.max(x1 - x0, .0001);
      return THREE.MathUtils.lerp(y0, y1, THREE.MathUtils.clamp(t, 0, 1));
    }
  }
  return profile[8][1];
}

export function cabinSidePoint(stations: number[][], z: number, vertical: number, side: number, offset = .006) {
  const width = interpolate(stations, z, 1);
  const base = interpolate(stations, z, 2);
  const top = interpolate(stations, z, 3);
  const controls = [
    [0, .82, top - .05],
    [.32, .88, top - .13],
    [.68, .94, (top + base) * .5 + .035],
    [1, .975, base + .09],
  ];
  let index = 0;
  while (index < controls.length - 2 && vertical > controls[index + 1][0]) index++;
  const start = controls[index];
  const end = controls[index + 1];
  const t = (vertical - start[0]) / (end[0] - start[0]);
  return new THREE.Vector3(side * (width * THREE.MathUtils.lerp(start[1], end[1], t) + offset), THREE.MathUtils.lerp(start[2], end[2], t), z);
}

export function cabinRoofY(width: number, top: number, x: number) {
  const fraction = Math.abs(x) / width;
  if (fraction <= .58) return top;
  if (fraction <= .76) return THREE.MathUtils.lerp(top, top - .015, (fraction - .58) / .18);
  return THREE.MathUtils.lerp(top - .015, top - .05, THREE.MathUtils.clamp((fraction - .76) / .06, 0, 1));
}

export function gridSurface(rows: number, columns: number, pointAt: (u: number, v: number) => THREE.Vector3) {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let row = 0; row <= rows; row++) {
    const v = row / rows;
    for (let column = 0; column <= columns; column++) {
      const u = column / columns;
      const p = pointAt(u, v);
      positions.push(p.x, p.y, p.z);
      uvs.push(u, v);
      if (row < rows && column < columns) {
        const a = row * (columns + 1) + column;
        const b = a + columns + 1;
        indices.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
