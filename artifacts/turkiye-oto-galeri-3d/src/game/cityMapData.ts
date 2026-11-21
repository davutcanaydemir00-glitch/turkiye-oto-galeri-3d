import { ISTANBUL_ROAD_SPACING, ISTANBUL_WORLD_BOUNDS } from './istanbulDistrict';
import { CITY_MARKET, CITY_MOSQUE, CITY_GALATA } from './cityLayout';

export type CityMapPoint = { x: number; z: number };
export type CityMapView = 'city' | 'nearby';
export type CityMapPlace = CityMapPoint & {
  id: string;
  label: string;
  kind: 'market' | 'fuel' | 'wash' | 'dealer' | 'service' | 'landmark';
};

/**
 * Scene-authored map pins. Coordinates are the actual fixture/landmark centers
 * from sceneKit.ts and istanbulDistrict.ts, in Three.js world metres.
 */
export const CITY_MAP_PLACES: readonly CityMapPlace[] = [
  { id: 'market', label: 'Oto pazarı', kind: 'market', ...CITY_MARKET },
  { id: 'fuel', label: 'Akaryakıt', kind: 'fuel', x: -15, z: 15 },
  { id: 'wash', label: 'Oto yıkama', kind: 'wash', x: 45, z: 15 },
  { id: 'dealer', label: 'Türkiye Oto Galeri', kind: 'dealer', x: -15, z: -19 },
  { id: 'service', label: 'Oto servis', kind: 'service', x: 15, z: 20.5 },
  { id: 'galata', label: 'Galata Kulesi', kind: 'landmark', ...CITY_GALATA },
  { id: 'mosque', label: 'Cami', kind: 'landmark', ...CITY_MOSQUE },
  { id: 'minaret', label: 'Minare', kind: 'landmark', x: 50.8, z: -50.8 },
];

/** Maps the authored ±510m city bounds to the SVG's 0–100 map coordinates. */
export function worldToCityMap(point: CityMapPoint) {
  const diameter = ISTANBUL_WORLD_BOUNDS * 2;
  return {
    x: ((point.x + ISTANBUL_WORLD_BOUNDS) / diameter) * 100,
    y: ((point.z + ISTANBUL_WORLD_BOUNDS) / diameter) * 100,
  };
}

/** The 17 authored street centerlines at 60m spacing, from -480m through 480m. */
export const CITY_MAP_STREET_COORDINATES = Array.from(
  { length: Math.floor((ISTANBUL_WORLD_BOUNDS * 2 - ISTANBUL_ROAD_SPACING) / ISTANBUL_ROAD_SPACING) + 1 },
  (_, index) => -ISTANBUL_WORLD_BOUNDS + ISTANBUL_ROAD_SPACING / 2 + index * ISTANBUL_ROAD_SPACING,
);

/** Nearby view shows a 280m square centered on the current player position. */
export const CITY_MAP_NEARBY_EXTENT = 280;

export function projectCityMapPoint(
  point: CityMapPoint,
  view: CityMapView,
  center: CityMapPoint,
) {
  if (view === 'city') return worldToCityMap(point);
  const halfExtent = CITY_MAP_NEARBY_EXTENT / 2;
  return {
    x: ((point.x - center.x + halfExtent) / CITY_MAP_NEARBY_EXTENT) * 100,
    y: ((point.z - center.z + halfExtent) / CITY_MAP_NEARBY_EXTENT) * 100,
  };
}

export function getCityMapStreetCoordinates(view: CityMapView, center: CityMapPoint) {
  if (view === 'city') return CITY_MAP_STREET_COORDINATES;
  const halfExtent = CITY_MAP_NEARBY_EXTENT / 2;
  return CITY_MAP_STREET_COORDINATES.filter(
    (coordinate) =>
      coordinate >= center.x - halfExtent &&
      coordinate <= center.x + halfExtent,
  );
}

export function clampCityMapCoordinate(value: number) {
  return Math.max(0, Math.min(100, value));
}
