/** Public, licensed assets. Large files stay on the source CDN, not in Git. */
export const REALISM_ASSETS = {
  vehicle: 'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/15cd02d304e54cb42a4db4eefe719f76190f4b68/Models/CarConcept/glTF-Binary/CarConcept.glb',
  sky: 'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/kloppenheim_06_puresky_1k.hdr',
  asphaltColor: 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/asphalt_02/asphalt_02_diff_1k.jpg',
  asphaltNormal: 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/asphalt_02/asphalt_02_nor_gl_1k.jpg',
  asphaltRoughness: 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/asphalt_02/asphalt_02_rough_1k.jpg',
} as const;

export const ASSET_CREDITS = [
  {
    title: 'Car Concept',
    author: 'Eric Chadwick · Darmstadt Graphics Group GmbH, 2024',
    license: 'CC BY 4.0',
    url: 'https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept',
    changes: 'Oyun ölçeğine uyarlama, boya rengi, animasyon bağlantıları ve marka işaretlerini kaldırma.',
  },
  {
    title: 'Kloppenheim 06 Pure Sky · Asphalt 02',
    author: 'Poly Haven',
    license: 'CC0',
    url: 'https://polyhaven.com/license',
    changes: 'Gerçek zamanlı ışıklandırma ve yol yüzeyinde kullanım.',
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
