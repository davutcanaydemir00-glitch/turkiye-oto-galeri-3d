export type WorldRegion = 'city' | 'village' | 'mountain' | 'highway';
export type WeatherMode = 'clear' | 'cloudy' | 'rain' | 'fog';
export type GraphicsQuality = 'low' | 'medium' | 'high' | 'automatic';

export type WorldPreferences = {
  region: WorldRegion;
  weather: WeatherMode;
  quality: GraphicsQuality;
  soundEnabled: boolean;
  volume: number;
};

export const WORLD_PREFERENCES_KEY = 'turkiye-oto-galeri-world-preferences-v1';
export const DEFAULT_WORLD_PREFERENCES: WorldPreferences = {
  region: 'city',
  weather: 'clear',
  quality: 'automatic',
  soundEnabled: true,
  volume: 0.55,
};

const regions: WorldRegion[] = ['city', 'village', 'mountain', 'highway'];
const weatherModes: WeatherMode[] = ['clear', 'cloudy', 'rain', 'fog'];
const qualities: GraphicsQuality[] = ['low', 'medium', 'high', 'automatic'];

export function normalizeWorldPreferences(value: unknown): WorldPreferences {
  if (!value || typeof value !== 'object') return { ...DEFAULT_WORLD_PREFERENCES };
  const input = value as Partial<WorldPreferences>;
  return {
    region: regions.includes(input.region as WorldRegion) ? input.region! : 'city',
    weather: weatherModes.includes(input.weather as WeatherMode) ? input.weather! : 'clear',
    quality: qualities.includes(input.quality as GraphicsQuality) ? input.quality! : 'automatic',
    soundEnabled: typeof input.soundEnabled === 'boolean' ? input.soundEnabled : true,
    volume: typeof input.volume === 'number' && Number.isFinite(input.volume)
      ? Math.max(0, Math.min(1, input.volume))
      : 0.55,
  };
}

export function readWorldPreferences(storage?: Pick<Storage, 'getItem'>): WorldPreferences {
  try {
    const raw = (storage ?? (typeof localStorage === 'undefined' ? undefined : localStorage))
      ?.getItem(WORLD_PREFERENCES_KEY);
    return raw ? normalizeWorldPreferences(JSON.parse(raw)) : { ...DEFAULT_WORLD_PREFERENCES };
  } catch {
    return { ...DEFAULT_WORLD_PREFERENCES };
  }
}

export function writeWorldPreferences(
  preferences: WorldPreferences,
  storage?: Pick<Storage, 'setItem'>,
): boolean {
  try {
    const target = storage ?? (typeof localStorage === 'undefined' ? undefined : localStorage);
    if (!target) return false;
    target.setItem(WORLD_PREFERENCES_KEY, JSON.stringify(normalizeWorldPreferences(preferences)));
    return true;
  } catch {
    return false;
  }
}

export function resolveGraphicsQuality(
  requested: GraphicsQuality,
  width: number,
  deviceMemory = typeof navigator !== 'undefined' ? (navigator as Navigator & { deviceMemory?: number }).deviceMemory : undefined,
  touchDevice = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches,
): Exclude<GraphicsQuality, 'automatic'> {
  if (requested !== 'automatic') return requested;
  if (width < 620 || (deviceMemory !== undefined && deviceMemory <= 4)) return 'low';
  // Phones and tablets: only clearly strong devices start on medium.
  if (touchDevice) return deviceMemory !== undefined && deviceMemory >= 8 ? 'medium' : 'low';
  return 'medium';
}
