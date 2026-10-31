/** Public, licensed assets. Large files stay on the source CDN, not in Git. */
export const REALISM_ASSETS = {
  vehicle: 'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/15cd02d304e54cb42a4db4eefe719f76190f4b68/Models/CarConcept/glTF-Binary/CarConcept.glb',
  sky: 'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/kloppenheim_06_puresky_1k.hdr',
  asphaltColor: 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/asphalt_02/asphalt_02_diff_1k.jpg',
  asphaltNormal: 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/asphalt_02/asphalt_02_nor_gl_1k.jpg',
  asphaltRoughness: 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/asphalt_02/asphalt_02_rough_1k.jpg',
  mountainRockColor: 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/rock_boulder_dry/rock_boulder_dry_diff_1k.jpg',
  mountainRockNormal: 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/rock_boulder_dry/rock_boulder_dry_nor_gl_1k.jpg',
} as const;

export const ASSET_CREDITS = [
  {
    title: 'Car Concept · spor / performans',
    author: 'Eric Chadwick · Darmstadt Graphics Group GmbH, 2024',
    license: 'CC BY 4.0',
    url: 'https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept',
    changes: 'Oyun ölçeğine uyarlama, boya rengi, animasyon bağlantıları ve marka işaretlerini kaldırma.',
  },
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
    title: '037 konsept otomobil · hiper performans',
    author: 'Unity Fan',
    license: 'CC0 · Kamu malı',
    url: 'https://sketchfab.com/3d-models/free-concept-car-037-public-domain-cc0-646a3a31b0224379b6e767abc34d58dd',
    changes: 'Oyun ölçeğine uyarlama, seçili boya rengi, tekerlek bağlantıları ve pist paketi geometrisi.',
  },
  {
    title: 'Yan camlı yolcu vanı',
    author: 'Innerscene',
    license: 'CC0 · Kamu malı',
    url: 'https://www.innerscene.com/tools/library/3d-parts/passenger-van-with-side-windows-474dd4a2',
    changes: 'Oyun ölçeğine uyarlama, seçili boya rengi ve sürüş tekerlek bağlantıları.',
  },
  {
    title: 'Tonneau kapaklı çift kabin pickup',
    author: 'Innerscene',
    license: 'CC0 · Kamu malı',
    url: 'https://www.innerscene.com/tools/library/3d-parts/crew-cab-pickup-with-tonneau-cover-059c14f0',
    changes: 'Oyun ölçeğine uyarlama, seçili boya rengi ve sürüş tekerlek bağlantıları.',
  },
  {
    title: 'Kloppenheim 06 Pure Sky · Asphalt 02',
    author: 'Poly Haven',
    license: 'CC0',
    url: 'https://polyhaven.com/license',
    changes: 'Gerçek zamanlı ışıklandırma ve yol yüzeyinde kullanım.',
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
      const blob = await response.blob();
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
  const blob = await response.blob();
  if (signal?.aborted) throw new DOMException('İndirme iptal edildi.', 'AbortError');
  const url = URL.createObjectURL(blob);
  return { url, release: () => URL.revokeObjectURL(url) };
}
