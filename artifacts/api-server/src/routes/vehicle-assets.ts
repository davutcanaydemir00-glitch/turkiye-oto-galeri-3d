import { createHash } from "node:crypto";
import { Router, type IRouter } from "express";

// Original unbranded Innerscene models, individually verified as CC0.
// The sports model retains its separate Khronos CC BY 4.0 attribution.
const sources: Record<string, { model: string; preview: string }> = Object.fromEntries(
  Object.entries({
    sedan: "red-four-door-sedan-1d32e180",
    hatch: "silver-five-door-compact-hatchback-6bf4a878",
    suv: "sage-five-door-crossover-suv-1db314ad",
    pickup: "crew-cab-pickup-with-open-bed-4f02e0cc",
    van: "high-roof-cargo-panel-van-c4d5145f",
    classic: "sedan-car-42109739",
    "passenger-van": "passenger-van-with-side-windows-474dd4a2",
    "pickup-covered": "crew-cab-pickup-with-tonneau-cover-059c14f0",
  }).map(([id, slug]) => [id, {
    model: `https://www.innerscene.com/api/library/${slug}/download`,
    preview: `https://www.innerscene.com/api/library/${slug}/preview`,
  }]),
);
const khronos = "https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/15cd02d304e54cb42a4db4eefe719f76190f4b68/Models/CarConcept";
sources.sport = {
  model: `${khronos}/glTF-Binary/CarConcept.glb`,
  preview: `${khronos}/screenshot/screenshot.jpg`,
};
// Original creator: Unity Fan. Keep the original model source and credit.
sources.hypercar = {
  model: "https://raw.githubusercontent.com/Vivekkk-1/3D-Models/12456afdb10de69cfd332c6788dc22b0028dc97d/Cars/free_concept_car_037_-_public_domain_cc0.glb",
  preview: "https://media.sketchfab.com/models/646a3a31b0224379b6e767abc34d58dd/thumbnails/47fdb2e215734bce8c6a6aa2fc7a6031/c3170ad12c084e2b9fcafbe7d000e04a.jpeg",
};

type Asset = { bytes: Buffer; type: string; etag: string; expires: number };
const cache = new Map<string, Asset>();
const pending = new Map<string, Promise<Asset>>();
const failedUntil = new Map<string, number>();
const MAX_CACHE = 64 * 1024 * 1024;
let cachedBytes = 0;

async function download(url: string, kind: "model" | "preview"): Promise<Asset> {
  const request = {
    signal: AbortSignal.timeout(45_000),
    headers: { Accept: kind === "model" ? "model/gltf-binary" : "image/jpeg" },
  };
  let response = await fetch(url, request);
  // Some source downloads briefly return a gateway error on a cold request.
  // Retry once within the same deadline; never hide a missing/forbidden file.
  if ([502, 503, 504].includes(response.status)) {
    await response.body?.cancel();
    await new Promise((resolve) => setTimeout(resolve, 350));
    response = await fetch(url, request);
  }
  if (!response.ok || !response.body) throw new Error(`Asset source returned ${response.status}`);
  const limit = (kind === "model" ? 20 : 4) * 1024 * 1024;
  if (Number(response.headers.get("content-length")) > limit) {
    await response.body.cancel();
    throw new Error("Asset exceeded its size limit");
  }
  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let size = 0;
  while (true) {
    const next = await reader.read();
    if (next.done) break;
    size += next.value.length;
    if (size > limit) {
      await reader.cancel();
      throw new Error("Asset exceeded its size limit");
    }
    chunks.push(Buffer.from(next.value));
  }
  const bytes = Buffer.concat(chunks);
  if (kind === "model" && (
    bytes.length < 12 || bytes.toString("ascii", 0, 4) !== "glTF" ||
    bytes.readUInt32LE(4) !== 2 || bytes.readUInt32LE(8) !== bytes.length
  )) throw new Error("The source did not return a valid GLB 2.0 file");
  if (kind === "preview" && !(bytes[0] === 0xff && bytes[1] === 0xd8)) {
    throw new Error("The source did not return a JPEG preview");
  }
  return {
    bytes,
    type: kind === "model" ? "model/gltf-binary" : "image/jpeg",
    etag: `"${createHash("sha256").update(bytes).digest("hex")}"`,
    expires: Date.now() + 24 * 60 * 60 * 1000,
  };
}

async function getAsset(id: string, kind: "model" | "preview"): Promise<Asset> {
  const key = `${id}/${kind}`;
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) {
    cache.delete(key);
    cache.set(key, hit);
    return hit;
  }
  if (hit) {
    cachedBytes -= hit.bytes.length;
    cache.delete(key);
  }
  const inFlight = pending.get(key);
  if (inFlight) return inFlight;
  if ((failedUntil.get(key) ?? 0) > Date.now()) throw new Error("Asset source is temporarily unavailable");
  const request = download(sources[id][kind], kind).then((asset) => {
    while (cachedBytes + asset.bytes.length > MAX_CACHE && cache.size) {
      const oldest = cache.keys().next().value!;
      cachedBytes -= cache.get(oldest)!.bytes.length;
      cache.delete(oldest);
    }
    cache.set(key, asset);
    cachedBytes += asset.bytes.length;
    failedUntil.delete(key);
    return asset;
  }).catch((error: unknown) => {
    failedUntil.set(key, Date.now() + 15_000);
    throw error;
  }).finally(() => { pending.delete(key); });
  pending.set(key, request);
  return request;
}

const router: IRouter = Router();
router.get("/vehicle-assets/:assetId/:kind", async (req, res): Promise<void> => {
  const { assetId, kind } = req.params;
  if (!Object.hasOwn(sources, assetId) || (kind !== "model" && kind !== "preview")) {
    res.status(404).json({ code: "ASSET_NOT_FOUND", message: "Araç görseli bulunamadı." });
    return;
  }
  try {
    const asset = await getAsset(assetId, kind);
    res.set({
      "Content-Type": asset.type,
      "Cache-Control": "public, max-age=86400",
      "X-Content-Type-Options": "nosniff",
      ETag: asset.etag,
    });
    if (req.headers["if-none-match"] === asset.etag) {
      res.status(304).end();
      return;
    }
    res.set("Content-Length", String(asset.bytes.length));
    res.end(asset.bytes);
  } catch (error) {
    req.log.warn({ err: error, assetId, kind }, "Vehicle source asset unavailable");
    res.set({ "Cache-Control": "no-store", "Retry-After": "15" });
    res.status(502).json({
      code: "ASSET_SOURCE_UNAVAILABLE",
      message: "Araç modeli kaynağından yüklenemedi. Biraz sonra yeniden deneyin.",
    });
  }
});

export default router;
