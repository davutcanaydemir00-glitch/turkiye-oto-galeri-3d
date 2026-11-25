// Reproducible import of approved licensed assets into this project's storage.
// Source bytes stay out of Git. Never accepts user-supplied upstream URLs.
const fs = require("node:fs/promises");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { Storage } = require("@google-cloud/storage");
const { optimizeGlbImages } = require("./optimize-glb-images.cjs");
const publicRoot = process.env.PUBLIC_OBJECT_SEARCH_PATHS?.split(",")[0]?.trim();
const rootMatch = publicRoot?.match(/^\/([^/]+)\/(.+)$/);
if (!rootMatch) throw new Error("Project App Storage must be configured before importing assets.");
const client = new Storage({
  projectId: "",
  credentials: {
    type: "external_account", audience: "replit", subject_token_type: "access_token",
    token_url: "http://127.0.0.1:1106/token",
    credential_source: {
      url: "http://127.0.0.1:1106/credential",
      format: { type: "json", subject_token_field_name: "access_token" },
    },
    universe_domain: "googleapis.com",
  },
});
const bucket = client.bucket(rootMatch[1]);
const workspace = path.resolve(__dirname, "../../..");
const staging = path.join(workspace, "generated-artifacts/android-assets");
const manifestPath = path.resolve(__dirname, "../src/lib/game-asset-manifest.json");
const models = {
  "vehicle-sedan": ["red-four-door-sedan-1d32e180", "Detailed four-door sedan"],
  "vehicle-hatch": ["silver-five-door-compact-hatchback-6bf4a878", "Detailed compact hatchback"],
  "vehicle-suv": ["sage-five-door-crossover-suv-1db314ad", "Detailed crossover SUV"],
  "vehicle-pickup": ["crew-cab-pickup-with-open-bed-4f02e0cc", "Crew-cab pickup"],
  "vehicle-van": ["high-roof-cargo-panel-van-c4d5145f", "High-roof cargo van"],
  "vehicle-classic": ["sedan-car-42109739", "Classic sedan"],
  "vehicle-passenger-van": ["passenger-van-with-side-windows-474dd4a2", "Passenger van"],
  "vehicle-pickup-covered": ["crew-cab-pickup-with-tonneau-cover-059c14f0", "Covered pickup"],
  "vehicle-sport": ["generic-mid-engine-supercar-73f252c5", "Detailed mid-engine sports coupe"],
  "vehicle-hypercar": ["generic-mid-engine-supercar-73f252c5", "Detailed mid-engine sports coupe"],
  "vehicle-estate": ["generic-station-wagon-estate-car-dec07098", "Detailed five-door estate"],
  "vehicle-coupe": ["generic-two-door-coupe-f57c8670", "Detailed two-door coupe"],
  "vehicle-jdm": ["generic-1990s-japanese-style-sports-coupe-ace64592", "Detailed 1990s sports coupe"],
  "vehicle-grand-tourer": ["generic-front-engine-grand-tourer-coupe-9a08f635", "Detailed front-engine grand tourer"],
  "vehicle-compact-suv": ["generic-compact-suv-9f157ee5", "Detailed compact SUV"],
  "city-garage": ["garage-with-apartment-above-60d5222c", "Garage and apartment building"],
  "city-villa": ["mediterranean-villa-3d-model-4658fb1b", "Detailed Mediterranean villa"],
  "city-retail": ["supermarket-building-52b858d3", "Glazed retail building"],
  "city-tower": ["residential-tower-ab650cbf", "Balconied residential tower"],
  "city-olive": ["mature-olive-tree-bc261a43", "Detailed mature olive tree"],
  "driver-character": ["locomotion-collection-sam-3d-person-animated-dc23800f", "Sam detailed skinned driver with seven locomotion animations"],
  "crowd-maya": ["locomotion-collection-maya-3d-person-animated-1499b2fd", "Maya detailed skinned pedestrian with locomotion animations"],
  "crowd-harper": ["locomotion-collection-harper-3d-person-animated-797e1e2a", "Harper detailed skinned pedestrian with locomotion animations"],
  "crowd-jordan": ["locomotion-collection-jordan-3d-person-animated-911f1584", "Jordan detailed skinned pedestrian with locomotion animations"],
  // Distance LODs of the same CC0 people, so no crowd member falls back to a primitive figure.
  "crowd-sam-far": ["locomotion-collection-sam-3d-person-animated-dc23800f", "Sam distance LOD"],
  "crowd-maya-far": ["locomotion-collection-maya-3d-person-animated-1499b2fd", "Maya distance LOD"],
  "crowd-harper-far": ["locomotion-collection-harper-3d-person-animated-797e1e2a", "Harper distance LOD"],
  "crowd-jordan-far": ["locomotion-collection-jordan-3d-person-animated-911f1584", "Jordan distance LOD"],
};
const downloadCache = new Map();
async function download(url) {
  if (downloadCache.has(url)) return downloadCache.get(url);
  const promise = (async () => {
    let response = await fetch(url, { signal: AbortSignal.timeout(90000) });
    if ([502, 503, 504].includes(response.status)) {
      await response.body?.cancel();
      response = await fetch(url, { signal: AbortSignal.timeout(90000) });
    }
    if (!response.ok) throw new Error(`Asset download failed (${response.status}): ${url}`);
    const limit = 40 * 1024 * 1024;
    if (Number(response.headers.get("content-length")) > limit) throw new Error("Asset exceeds import size budget");
    const reader = response.body.getReader(), chunks = [];
    let size = 0;
    for (;;) {
      const item = await reader.read();
      if (item.done) break;
      size += item.value.length;
      if (size > limit) { await reader.cancel(); throw new Error("Asset exceeds import size budget"); }
      chunks.push(Buffer.from(item.value));
    }
    return Buffer.concat(chunks);
  })();
  downloadCache.set(url, promise);
  return promise;
}
async function main() {
  await fs.mkdir(staging, { recursive: true });
  const previousManifest = JSON.parse(await fs.readFile(manifestPath, "utf8"));
  const only = process.argv.find(value => value.startsWith("--only="))?.slice(7);
  const entries = [];
  for (const [id, [slug, title]] of Object.entries(models)) {
    const sourcePage = `https://www.innerscene.com/tools/library/3d-parts/${slug}`;
    entries.push({ id, title, sourcePage, sourceUrl: `https://www.innerscene.com/api/library/${slug}/download`, contentType: "model/gltf-binary", ext: "glb", license: "CC0-1.0" });
    if (id.startsWith("vehicle-")) entries.push({ id: id.replace("vehicle-", "preview-"), title: `${title} source preview`, sourcePage, sourceUrl: `https://www.innerscene.com/api/library/${slug}/preview`, contentType: "image/jpeg", ext: "jpg", license: "CC0-1.0" });
  }
  // A separate, authored curved body, not another trim of the generic hypercar.
  // Keep attribution with the shipped bytes and decode offline: Android clients
  // must not fetch external workers/WASM just to display an owned vehicle.
  Object.assign(entries.find(entry => entry.id === "vehicle-sport"), {
    title: "Ferrari 458 Italia by vicent091036",
    sourcePage: "https://sketchfab.com/models/57bf6cc56931426e87494f554df1dab6",
    sourceUrl: "https://raw.githubusercontent.com/mrdoob/three.js/r180/examples/models/gltf/ferrari.glb",
    license: "CC-BY-4.0",
    decodeDraco: true,
    triangleRatio: 0.45,
  });
  Object.assign(entries.find(entry => entry.id === "preview-sport"), {
    title: "Ferrari 458 Italia source preview by vicent091036 / three.js",
    sourcePage: "https://threejs.org/examples/webgl_materials_car.html",
    sourceUrl: "https://raw.githubusercontent.com/mrdoob/three.js/r180/examples/screenshots/webgl_materials_car.jpg",
    license: "CC-BY-4.0",
  });
  // Realistic CC BY 4.0 vehicle bodies by vinish.dev, replacing the boxy
  // generic shells. Each has Body + four named wheel nodes and a full cabin.
  const vinish = {
    sedan: ["realistic-cars/executive-sedan", "Executive Sedan"],
    hatch: ["realistic-cars/hot-hatchback", "Hot Hatchback"],
    suv: ["realistic-cars/luxury-suv", "Luxury SUV"],
    "compact-suv": ["electric-cars-and-chargers/ev-crossover", "EV Crossover"],
    coupe: ["realistic-cars/rear-engine-sports-coupe", "Rear-Engine Sports Coupe"],
    jdm: ["drift-and-drag-cars/pro-drift-coupe", "Pro Drift Coupe"],
    "grand-tourer": ["realistic-cars/grand-tourer", "Grand Tourer"],
    hypercar: ["realistic-cars/mid-engine-supercar", "Mid-Engine Supercar"],
    classic: ["muscle-cars/muscle-sedan", "Muscle Sedan"],
    estate: ["muscle-cars/muscle-wagon", "Muscle Wagon"],
    pickup: ["offroad-4x4s/desert-prerunner", "Desert Pre-Runner"],
    "pickup-covered": ["offroad-4x4s/overland-pickup", "Overland Pickup"],
    van: ["vans/panel-van", "Panel Van"],
    "passenger-van": ["vans/passenger-van", "Passenger Van"],
  };
  for (const [assetId, [modelPath, title]] of Object.entries(vinish)) {
    const category = modelPath.split("/")[0];
    const sourcePage = `https://vinish.dev/free-3d-models/${category}`;
    Object.assign(entries.find(entry => entry.id === `vehicle-${assetId}`), {
      title: `"${title}" by vinish.dev`, sourcePage, license: "CC-BY-4.0",
      sourceUrl: `https://vinish-models.pages.dev/${modelPath}.glb`, triangleRatio: 0.5,
    });
    // Distance LOD for parked/traffic copies: same nodes and material names,
    // far fewer triangles and small textures, so a row of cars stays cheap on phones.
    entries.push({
      id: `vehicle-${assetId}-far`, title: `"${title}" by vinish.dev distance LOD`, sourcePage, license: "CC-BY-4.0",
      sourceUrl: `https://vinish-models.pages.dev/${modelPath}.glb`, contentType: "model/gltf-binary", ext: "glb",
      triangleRatio: 0.1, simplifyError: 0.04, lockBorder: false, maxTextureSize: 256,
    });
    Object.assign(entries.find(entry => entry.id === `preview-${assetId}`), {
      title: `"${title}" by vinish.dev source preview`, sourcePage, license: "CC-BY-4.0",
      sourceUrl: `https://vinish-models.pages.dev/${modelPath}.webp`, convertToJpeg: true,
    });
  }
  Object.assign(entries.find(entry => entry.id === "driver-character"), {
    triangleRatio: 0.28,
  });
  for (const id of ["crowd-maya", "crowd-harper", "crowd-jordan"]) {
    Object.assign(entries.find(entry => entry.id === id), { triangleRatio: 0.28 });
  }
  for (const id of ["crowd-sam-far", "crowd-maya-far", "crowd-harper-far", "crowd-jordan-far"]) {
    Object.assign(entries.find(entry => entry.id === id), { triangleRatio: 0.03, simplifyError: 0.03, lockBorder: false, maxTextureSize: 512 });
  }
  for (const [prefix, polyId] of [["pavement", "pavement_02"], ["concrete", "concrete_wall_006"], ["brick", "red_brick_03"], ["asphalt", "asphalt_02"]]) {
    if (only && !only.split(",").some(id => id.startsWith(`${prefix}-`))) continue;
    const response = await fetch(`https://api.polyhaven.com/files/${polyId}`);
    if (!response.ok) throw new Error(`PBR source metadata unavailable: ${polyId}`);
    const metadata = await response.json();
    for (const [kind, keys] of [["color", ["Diffuse", "diff", "diffuse"]], ["normal", ["nor_gl"]], ["roughness", ["Rough", "rough"]]]) {
      const sourceUrl = keys.map(key => metadata[key]?.["1k"]?.jpg?.url).find(Boolean);
      if (!sourceUrl) throw new Error(`Missing licensed 1K ${kind} texture for ${polyId}`);
      entries.push({ id: `${prefix}-${kind}`, title: `${polyId} 1K ${kind}`, sourcePage: `https://polyhaven.com/a/${polyId}`, sourceUrl, contentType: "image/jpeg", ext: "jpg", license: "CC0-1.0" });
    }
  }
  entries.push({
    id: "city-sky", title: "Kloppenheim 06 Pure Sky 1K HDRI", ext: "hdr", license: "CC0-1.0",
    contentType: "application/octet-stream", sourcePage: "https://polyhaven.com/a/kloppenheim_06_puresky",
    sourceUrl: "https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/kloppenheim_06_puresky_1k.hdr",
  });
  entries.push({
    id: "city-reflections", title: "Potsdamer Platz urban reflection environment 1K HDRI", ext: "hdr", license: "CC0-1.0",
    contentType: "application/octet-stream", sourcePage: "https://polyhaven.com/a/potsdamer_platz",
    sourceUrl: "https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/potsdamer_platz_1k.hdr",
  });
  const requestedIds = only ? new Set(only.split(",")) : null;
  const selectedEntries = requestedIds ? entries.filter(entry => requestedIds.has(entry.id)) : entries;
  if (requestedIds && selectedEntries.length !== requestedIds.size) throw new Error("An asset is missing from the approved import allowlist");
  if (!selectedEntries.length) throw new Error("Requested asset is not on the approved import allowlist");
  const manifest = { ...previousManifest };
  let cursor = 0;
  async function worker() {
    while (cursor < selectedEntries.length) {
      const entry = selectedEntries[cursor++];
      const previous = previousManifest[entry.id];
      const sourceBytes = previous?.sourceUrl === entry.sourceUrl && !entry.decodeDraco && !entry.triangleRatio && !entry.convertToJpeg
        ? await fs.readFile(path.join(staging, `${entry.id}.${entry.ext}`)).catch(() => download(entry.sourceUrl))
        : await download(entry.sourceUrl);
      const sourceSha256 = previous?.sourceUrl === entry.sourceUrl && previous?.sourceSha256
        ? previous.sourceSha256
        : createHash("sha256").update(sourceBytes).digest("hex");
      let modelBytes = sourceBytes;
      if (entry.decodeDraco || entry.triangleRatio) {
        const { NodeIO } = await import("@gltf-transform/core");
        const { ALL_EXTENSIONS } = await import("@gltf-transform/extensions");
        const draco = require("draco3dgltf");
        const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
          "draco3d.decoder": await draco.createDecoderModule(),
        });
        const document = await io.readBinary(new Uint8Array(sourceBytes));
        document.getRoot().listExtensionsUsed()
          .filter(extension => extension.extensionName === "KHR_draco_mesh_compression")
          .forEach(extension => extension.dispose());
        if (entry.triangleRatio) {
          const { simplify, weld } = await import("@gltf-transform/functions");
          const { MeshoptSimplifier } = await import("meshoptimizer");
          await MeshoptSimplifier.ready;
          await document.transform(
            weld(),
            simplify({ simplifier: MeshoptSimplifier, ratio: entry.triangleRatio, error: entry.simplifyError ?? 0.001, lockBorder: entry.lockBorder ?? true }),
          );
        }
        modelBytes = Buffer.from(await io.writeBinary(document));
      }
      let bytes = entry.ext === "glb" ? optimizeGlbImages(modelBytes, entry.id, entry.maxTextureSize) : sourceBytes;
      if (entry.convertToJpeg) {
        const { execFileSync } = require("node:child_process");
        bytes = execFileSync("magick", ["-", "-background", "#e9ecee", "-flatten", "-quality", "88", "jpg:-"], { input: sourceBytes, timeout: 30000, maxBuffer: 8 * 1024 * 1024 });
      }
      if (entry.ext === "glb" && (bytes.length < 20 || bytes.toString("ascii", 0, 4) !== "glTF" || bytes.readUInt32LE(4) !== 2 || bytes.readUInt32LE(8) !== bytes.length)) throw new Error(`Invalid actual GLB: ${entry.id}`);
      if (entry.ext === "jpg" && !(bytes[0] === 255 && bytes[1] === 216)) throw new Error(`Invalid JPEG: ${entry.id}`);
      if (entry.ext === "hdr" && !/^#\?(RADIANCE|RGBE)/.test(bytes.subarray(0, 20).toString())) throw new Error(`Invalid HDR: ${entry.id}`);
      const sha256 = createHash("sha256").update(bytes).digest("hex");
      const objectKey = `android-street/assets/${sha256}.${entry.ext}`;
      const object = bucket.file(`${rootMatch[2]}/${objectKey}`);
      const [exists] = await object.exists();
      if (!exists) await object.save(bytes, { resumable: false, validation: "crc32c", metadata: { contentType: entry.contentType, cacheControl: "public, max-age=31536000, immutable" } });
      await fs.writeFile(path.join(staging, `${entry.id}.${entry.ext}`), bytes);
      manifest[entry.id] = {
        id: entry.id, title: entry.title, objectKey, sha256, byteSize: bytes.length,
        contentType: entry.contentType, sourceUrl: entry.sourceUrl, sourcePage: entry.sourcePage, license: entry.license,
        sourceSha256,
        processing: entry.ext === "glb" ? `${entry.decodeDraco ? "Draco decoded offline. " : ""}${entry.triangleRatio ? `Silhouette-constrained mobile mesh simplification, ratio ${entry.triangleRatio}; hierarchy, skin and clips preserved. ` : "Original geometry preserved. "}UVs and material graph preserved; embedded images capped at 1024, uniform color maps at 64.` : "Original source bytes.",
      };
      console.log(`IMPORTED ${entry.id} ${bytes.length} bytes ${sha256.slice(0, 12)}`);
    }
  }
  await Promise.all([worker(), worker(), worker()]);
  await fs.writeFile(manifestPath, JSON.stringify(Object.fromEntries(Object.entries(manifest).sort()), null, 2) + "\n");
  console.log(`COMPLETE: ${Object.keys(manifest).length} verified assets persisted to project storage; manifest saved.`);
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
