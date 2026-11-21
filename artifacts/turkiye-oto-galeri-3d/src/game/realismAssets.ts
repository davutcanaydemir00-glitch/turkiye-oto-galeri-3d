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
  mountainRockColor: 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/rock_boulder_dry/rock_boulder_dry_diff_1k.jpg',
  mountainRockNormal: 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/rock_boulder_dry/rock_boulder_dry_nor_gl_1k.jpg',
} as const;

export const ASSET_CREDITS = [
  ...[
    ['Station wagon / estate', 'generic-station-wagon-estate-car-dec07098'],
    ['İki kapılı coupe', 'generic-two-door-coupe-f57c8670'],
    ['90’lar Japon tarzı spor coupe', 'generic-1990s-japanese-style-sports-coupe-ace64592'],
    ['Önden motorlu Grand Tourer', 'generic-front-engine-grand-tourer-coupe-9a08f635'],
    ['Kompakt SUV', 'generic-compact-suv-9f157ee5'],
  ].map(([title, slug]) => ({
    title,
    author: 'Innerscene',
    license: 'CC0 · Kamu malı',
    url: `https://www.innerscene.com/tools/library/3d-parts/${slug}`,
    changes: 'Özgün gövde ve UV dokuları korundu; mobil doku optimizasyonu, boya, kokpit, dönen tekerlekler ve zemin hizası.',
  })),
  {
    title: 'Kırmızı dört kapılı sedan · sedan / lüks',
    author: 'Innerscene',
    license: 'CC0 · Kamu malı',
    url: 'https://www.innerscene.com/tools/library/3d-parts/red-four-door-sedan-1d32e180',
    changes: 'Oyun ölçeğine uyarlama, seçili boya rengi ve sürüş tekerlek bağlantıları.',
  },
  {
    title: 'Gümüş beş kapılı kompakt · şehir / hatchback',
    author: 'Innerscene',
    license: 'CC0 · Kamu malı',
    url: 'https://www.innerscene.com/tools/library/3d-parts/silver-five-door-compact-hatchback-6bf4a878',
    changes: 'Oyun ölçeğine uyarlama, seçili boya rengi ve sürüş tekerlek bağlantıları.',
  },
  {
    title: 'Adaçayı beş kapılı crossover · SUV',
    author: 'Innerscene',
    license: 'CC0 · Kamu malı',
    url: 'https://www.innerscene.com/tools/library/3d-parts/sage-five-door-crossover-suv-1db314ad',
    changes: 'Oyun ölçeğine uyarlama, seçili boya rengi ve sürüş tekerlek bağlantıları.',
  },
  {
    title: 'Açık kasalı çift kabin pickup',
    author: 'Innerscene',
    license: 'CC0 · Kamu malı',
    url: 'https://www.innerscene.com/tools/library/3d-parts/crew-cab-pickup-with-open-bed-4f02e0cc',
    changes: 'Oyun ölçeğine uyarlama, seçili boya rengi ve sürüş tekerlek bağlantıları.',
  },
  {
    title: 'Yüksek tavanlı panelvan',
    author: 'Innerscene',
    license: 'CC0 · Kamu malı',
    url: 'https://www.innerscene.com/tools/library/3d-parts/high-roof-cargo-panel-van-c4d5145f',
    changes: 'Oyun ölçeğine uyarlama, seçili boya rengi ve sürüş tekerlek bağlantıları.',
  },
  {
    title: '1980’ler sedan · klasik',
    author: 'Innerscene',
    license: 'CC0 · Kamu malı',
    url: 'https://www.innerscene.com/tools/library/3d-parts/sedan-car-42109739',
    changes: 'Oyun ölçeğine uyarlama, seçili boya rengi ve sürüş tekerlek bağlantıları.',
  },
  {
    title: 'Orta motorlu kapalı gövdeli süper otomobil · hypercar',
    author: 'Innerscene · generic-mid-engine-supercar-73f252c5',
    license: 'CC0 · Kamu malı',
    url: 'https://www.innerscene.com/tools/library/3d-parts/generic-mid-engine-supercar-73f252c5',
    changes: 'Oyun ölçeğinde normalize edilen aynı CC0 gövde, iki kayıtlı model kimliğine atanır; paint tint, wheel spin/steer and source-specific cockpit fit.',
  },
  {
    title: 'Yan camlı yolcu vanı',
    author: 'Innerscene',
    license: 'CC0 · Kamu malı',
    url: 'https://www.innerscene.com/tools/library/3d-parts/passenger-van-with-side-windows-474dd4a2',
    changes: 'Oyun ölçeğine uyarlama, seçili boya rengi ve sürüş tekerlek bağlantıları.',
  },
  {
    title: 'Ferrari 458 Italia · ayrıntılı spor otomobil',
    author: 'vicent091036 · three.js model dağıtımı',
    license: 'CC BY 4.0 · https://creativecommons.org/licenses/by/4.0/',
    url: 'https://sketchfab.com/models/57bf6cc56931426e87494f554df1dab6',
    changes: 'Draco sıkıştırması çevrimdışı açıldı; oyun ölçeği, boya, cam, kokpit ve bağımsız tekerlek bağlantıları uyarlandı.',
  },
  {
    title: 'Tonneau kapaklı çift kabin pickup',
    author: 'Innerscene',
    license: 'CC0 · Kamu malı',
    url: 'https://www.innerscene.com/tools/library/3d-parts/crew-cab-pickup-with-tonneau-cover-059c14f0',
    changes: 'Oyun ölçeğine uyarlama, seçili boya rengi ve sürüş tekerlek bağlantıları.',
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
    title: 'Potsdamer Platz · kentsel çevre yansıması',
    author: 'Poly Haven',
    license: 'CC0',
    url: 'https://polyhaven.com/a/potsdamer_platz',
    changes: 'Arabaların ve camların PBR çevre yansıması; gökyüzü ve İstanbul geometrisi yerine kullanılmaz.',
  },
  {
    title: 'Sam · rigged animated human driver',
    author: 'Innerscene · MakeHuman',
    license: 'CC0',
    url: 'https://www.innerscene.com/tools/library/3d-parts/locomotion-collection-sam-3d-person-animated-dc23800f',
    changes: 'SkeletonUtils.clone; source rig and seven clips retained; root normalized to 1.78 m; oversized maps downsampled to 1K with alpha.',
  },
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
