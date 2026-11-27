import { readAssetBlob } from './assetBlob';

/** Project-owned licensed bytes are keyed by release to prevent stale CacheStorage hits. */
const basePrefix = import.meta.env?.BASE_URL || '/';
const basePath = basePrefix.endsWith('/') ? basePrefix : `${basePrefix}/`;
export const OWNED_GAME_ASSET_REVISION = 'mobile-characters-sky-v2';

export function getOwnedGameAssetUrl(id: string) {
  return `${basePath}api/game-assets/${id}?v=${OWNED_GAME_ASSET_REVISION}`;
}

export const REALISM_ASSETS = {
  sky: getOwnedGameAssetUrl('city-sky'),
  cityReflections: getOwnedGameAssetUrl('city-reflections'),
  asphaltColor: getOwnedGameAssetUrl('asphalt-color'),
  asphaltNormal: getOwnedGameAssetUrl('asphalt-normal'),
  asphaltRoughness: getOwnedGameAssetUrl('asphalt-roughness'),
  pavementColor: getOwnedGameAssetUrl('pavement-color'),
  pavementNormal: getOwnedGameAssetUrl('pavement-normal'),
  pavementRoughness: getOwnedGameAssetUrl('pavement-roughness'),
  concreteColor: getOwnedGameAssetUrl('concrete-color'),
  concreteNormal: getOwnedGameAssetUrl('concrete-normal'),
  concreteRoughness: getOwnedGameAssetUrl('concrete-roughness'),
  brickColor: getOwnedGameAssetUrl('brick-color'),
  brickNormal: getOwnedGameAssetUrl('brick-normal'),
  brickRoughness: getOwnedGameAssetUrl('brick-roughness'),
  facadePlasterColor: getOwnedGameAssetUrl('facade-plaster-color'),
  facadePlasterNormal: getOwnedGameAssetUrl('facade-plaster-normal'),
  facadePlasterRoughness: getOwnedGameAssetUrl('facade-plaster-roughness'),
  roofTilesColor: getOwnedGameAssetUrl('roof-tiles-color'),
  roofTilesNormal: getOwnedGameAssetUrl('roof-tiles-normal'),
  mountainRockColor: 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/rock_boulder_dry/rock_boulder_dry_diff_1k.jpg',
  mountainRockNormal: 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/rock_boulder_dry/rock_boulder_dry_nor_gl_1k.jpg',
} as const;

export const ASSET_CREDITS = [
  ...[
    ['Executive Sedan', 'sedan', 'realistic-cars'],
    ['Hot Hatchback', 'hatchback', 'realistic-cars'],
    ['Luxury SUV', 'SUV', 'realistic-cars'],
    ['EV Crossover', 'kompakt SUV', 'electric-cars-and-chargers'],
    ['Rear-Engine Sports Coupe', 'coupe', 'realistic-cars'],
    ['Pro Drift Coupe', '90’lar tarzı spor coupe', 'drift-and-drag-cars'],
    ['Grand Tourer', 'Grand Tourer', 'realistic-cars'],
    ['Mid-Engine Supercar', 'hypercar', 'realistic-cars'],
    ['Muscle Sedan', 'klasik', 'muscle-cars'],
    ['Muscle Wagon', 'station wagon', 'muscle-cars'],
    ['Desert Pre-Runner', 'açık kasa pickup', 'offroad-4x4s'],
    ['Overland Pickup', 'kapalı kasa pickup', 'offroad-4x4s'],
    ['Panel Van', 'panelvan', 'vans'],
    ['Passenger Van', 'yolcu vanı', 'vans'],
  ].map(([title, role, category]) => ({
    title: `"${title}" · ${role}`,
    author: 'vinish.dev',
    license: 'CC BY 4.0 · https://creativecommons.org/licenses/by/4.0/',
    url: `https://vinish.dev/free-3d-models/${category}`,
    changes: 'Mobil için ağ sadeleştirme ve 1K doku sınırı; oyun ölçeği, seçili boya, koyu cam, dönen ve direksiyonla yönlenen tekerlekler ve sürücü kamerası uyarlandı.',
  })),
  {
    title: 'Ferrari 458 Italia · ayrıntılı spor otomobil',
    author: 'vicent091036 · three.js model dağıtımı',
    license: 'CC BY 4.0 · https://creativecommons.org/licenses/by/4.0/',
    url: 'https://sketchfab.com/models/57bf6cc56931426e87494f554df1dab6',
    changes: 'Draco sıkıştırması çevrimdışı açıldı; oyun ölçeği, boya, cam, kokpit ve bağımsız tekerlek bağlantıları uyarlandı.',
  },
  {
    title: 'Apartman üstü oto garajı · galeri / servis',
    author: 'Innerscene · garage-with-apartment-above-60d5222c',
    license: 'CC0 · Kamu malı',
    url: 'https://www.innerscene.com/tools/library/3d-parts/garage-with-apartment-above-60d5222c',
    changes: 'Yol ölçeğinde normalize edildi; geometri ve authored exterior materials korunur.',
  },
  {
    title: 'Akdeniz villası · loggia / kiremit çatı',
    author: 'Innerscene · mediterranean-villa-3d-model-4658fb1b',
    license: 'CC0 · Kamu malı',
    url: 'https://www.innerscene.com/tools/library/3d-parts/mediterranean-villa-3d-model-4658fb1b',
    changes: 'Sokak çevresi yerleşimi; derin iç mobilyalar görünüm dışında tutulur.',
  },
  {
    title: 'Perakende binası',
    author: 'Innerscene · supermarket-building-52b858d3',
    license: 'CC0 · Kamu malı',
    url: 'https://www.innerscene.com/tools/library/3d-parts/supermarket-building-52b858d3',
    changes: 'Sokak bloğuna sığacak ölçekte normalize edildi.',
  },
  {
    title: 'Konut kulesi',
    author: 'Innerscene · residential-tower-ab650cbf',
    license: 'CC0 · Kamu malı',
    url: 'https://www.innerscene.com/tools/library/3d-parts/residential-tower-ab650cbf',
    changes: 'Çevresel skyline landmarkı; authored exterior detail is retained.',
  },
  {
    title: 'Olgun zeytin ağacı · 7 m',
    author: 'Innerscene · mature-olive-tree-bc261a43',
    license: 'CC0 · Kamu malı',
    url: 'https://www.innerscene.com/tools/library/3d-parts/mature-olive-tree-bc261a43',
    changes: 'Paylaşılan geometry/materiallarla instanced, cull ve kalite kademeli.',
  },
  {
    title: 'Kloppenheim 06 Pure Sky · Asphalt 02',
    author: 'Poly Haven',
    license: 'CC0',
    url: 'https://polyhaven.com/license',
    changes: 'Gerçek zamanlı ışıklandırma ve yol yüzeyinde kullanım.',
  },
  {
    title: 'Plaster001 · RoofingTiles012A · bina sıvası ve kiremit',
    author: 'ambientCG',
    license: 'CC0',
    url: 'https://ambientcg.com/view?id=Plaster001',
    changes: 'Şehir binalarının cephe sıvası ve kırma çatı kiremitleri; mobil için 1K/512 JPEG.',
  },
  {
    title: 'Potsdamer Platz · kentsel çevre yansıması',
    author: 'Poly Haven',
    license: 'CC0',
    url: 'https://polyhaven.com/a/potsdamer_platz',
    changes: 'Arabaların ve camların PBR çevre yansıması; gökyüzü ve İstanbul geometrisi yerine kullanılmaz.',
  },
  {
    title: 'Microsoft Rocketbox · gerçekçi insan karakterleri (oyuncu, yayalar, pazar, benzinlik personeli)',
    author: 'Microsoft Rocketbox Avatar Library',
    license: 'MIT · https://github.com/microsoft/Microsoft-Rocketbox/blob/master/LICENSE.md',
    url: 'https://github.com/microsoft/Microsoft-Rocketbox',
    changes: 'Male_Adult_02/05/08/14 ve Female_Adult_04/05/14 FBX → GLB. Gövde 1K, kafa 512 px dokular; uzak mesafe için 256 px kopya. Rocketbox bekleme/yürüme/koşma animasyonları yerinde oynatılacak şekilde sabitlendi.',
  },
  {
    title: 'Sam · rigged animated human driver',
    author: 'Innerscene · MakeHuman',
    license: 'CC0',
    url: 'https://www.innerscene.com/tools/library/3d-parts/locomotion-collection-sam-3d-person-animated-dc23800f',
    changes: 'SkeletonUtils.clone; source rig and seven clips retained; root normalized to 1.78 m; oversized maps downsampled to 1K with alpha.',
  },
  ...[
    ['Maya', 'locomotion-collection-maya-3d-person-animated-1499b2fd'],
    ['Jordan', 'locomotion-collection-jordan-3d-person-animated-911f1584'],
    ['Harper', 'locomotion-collection-harper-3d-person-animated-797e1e2a'],
  ].map(([name, slug]) => ({
    title: `${name} · animasyonlu gerçekçi yaya`,
    author: 'Innerscene · MakeHuman',
    license: 'CC0',
    url: `https://www.innerscene.com/tools/library/3d-parts/${slug}`,
    changes: 'Mobil ağ sadeleştirme, 1K doku; uzak mesafe için ayrıca sadeleştirilmiş (512 px doku) kopya. Kendi iskeleti ve yürüme/bekleme animasyonları korundu.',
  })),
  {
    title: 'Rock Boulder Dry · dağ kayalıkları',
    author: 'Poly Haven',
    license: 'CC0',
    url: 'https://polyhaven.com/a/rock_boulder_dry',
    changes: '1K diffuse ve OpenGL normal haritaları; dağ kayası yüzeylerinde tekrar kullanıldı.',
  },
] as const;

const ASSET_CACHE = 'gallery-realism-assets-v1';

/** Returns a blob URL and its cleanup. Cache failure must not break rendering. */
export async function loadCachedAsset(source: string, signal?: AbortSignal) {
  let cache: Cache | undefined;
  let response: Response | undefined;
  if ('caches' in globalThis) {
    try {
      cache = await caches.open(ASSET_CACHE);
      response = await cache.match(source);
    } catch (error) {
      console.warn('Görsel dosya önbelleği açılamadı.', error);
    }
  }
  if (!response) {
    const request = new AbortController();
    const abort = () => request.abort();
    if (signal?.aborted) abort();
    signal?.addEventListener('abort', abort, { once: true });
    const timeout = setTimeout(abort, 45_000);
    try {
      response = await fetch(source, { signal: request.signal, mode: 'cors' });
      if (!response.ok) throw new Error(`Görsel dosya indirilemedi (${response.status}).`);
      // Read the full body inside the timeout, not just the response headers.
      const blob = await readAssetBlob(response);
      if (cache) {
        try {
          await cache.put(source, new Response(blob, {
            headers: { 'Content-Type': response.headers.get('Content-Type') ?? blob.type },
          }));
        } catch (error) {
          console.warn('Görsel dosya çevrimdışı kullanım için saklanamadı.', error);
        }
      }
      if (signal?.aborted) throw new DOMException('İndirme iptal edildi.', 'AbortError');
      const url = URL.createObjectURL(blob);
      return { url, release: () => URL.revokeObjectURL(url) };
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener('abort', abort);
    }
  }
  const blob = await readAssetBlob(response);
  if (signal?.aborted) throw new DOMException('İndirme iptal edildi.', 'AbortError');
  const url = URL.createObjectURL(blob);
  return { url, release: () => URL.revokeObjectURL(url) };
}
