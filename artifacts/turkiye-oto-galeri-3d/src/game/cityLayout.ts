export const CITY_ROAD_SPACING = 60;
export const CITY_HALF_SIZE = 510;
export const CITY_ROAD_HALF_WIDTH = 5.5;
export const CITY_ASPHALT_Y = 0.02;
export const CITY_SIDEWALK_Y = 0.2;
export const CITY_SIDEWALK_OUTER = 9.2;
export const CITY_BUILDING_SETBACK = 15;
export const CITY_MARKET = { x: 90, z: 30 };
export const CITY_MOSQUE = { x: -30, z: -210 };
export const CITY_GALATA = { x: 390, z: -390 };
export const CITY_ROADS = Array.from({ length: 17 }, (_, i) => -480 + i * CITY_ROAD_SPACING);
export type SidewalkSite = { x: number; z: number; rotation: number; scale: number };

export function distanceToCityRoadAxis(value: number) {
  return Math.abs(value - Math.round(value / CITY_ROAD_SPACING) * CITY_ROAD_SPACING);
}

/** The visible surface, including walkable paving, is also the wheel/foot height. */
export function cityGroundHeight(x: number, z: number) {
  const dx = distanceToCityRoadAxis(x), dz = distanceToCityRoadAxis(z);
  if (dx <= CITY_ROAD_HALF_WIDTH || dz <= CITY_ROAD_HALF_WIDTH) return CITY_ASPHALT_Y;
  if (Math.min(dx, dz) <= CITY_SIDEWALK_OUTER && Math.abs(x) <= 489.2 && Math.abs(z) <= 489.2) return CITY_SIDEWALK_Y;
  if (Math.abs(x - CITY_MARKET.x) <= 24 && Math.abs(z - CITY_MARKET.z) <= 24) return .025;
  if (Math.abs(x + 15) <= 6.5 && Math.abs(z - 15) <= 4.5) return .16;
  if (Math.abs(x - 45) <= 4 && Math.abs(z - 15) <= 5) return .14;
  if (x >= 420 && x <= 430 && Math.abs(z) <= 475) return .015;
  if (x >= 450 && x <= 490 && Math.abs(z) <= 490) return -.01;
  return -.05;
}

export function sidewalkSites(kind: 'lamp' | 'tree'): SidewalkSite[] {
  const sites: SidewalkSite[] = [];
  for (const axis of CITY_ROADS) {
    for (let midpoint = -450; midpoint <= 450; midpoint += 120) {
      for (const side of [-1, 1]) {
        const offset = kind === 'tree' ? 10.7 : 8.1;
        const along = midpoint + (kind === 'tree' ? 14 : 0);
        sites.push(
          { x: axis + side * offset, z: along, rotation: side > 0 ? Math.PI : 0, scale: 1 },
          { x: along, z: axis + side * offset, rotation: side > 0 ? Math.PI / 2 : -Math.PI / 2, scale: 1 },
        );
      }
    }
  }
  return sites;
}
