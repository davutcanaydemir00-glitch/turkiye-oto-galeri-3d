const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const memo = new Map();

/** Keep every mesh/accessor/UV/material; remove unnecessary mobile texture memory. */
function optimizeGlbImages(input, label, maxSize = 1024) {
  const hash = createHash("sha256").update(input).update(String(maxSize)).digest("hex");
  if (memo.has(hash)) return memo.get(hash);
  const jsonLength = input.readUInt32LE(12);
  const doc = JSON.parse(input.subarray(20, 20 + jsonLength).toString());
  if (doc.buffers?.length !== 1 || doc.buffers[0].uri) throw new Error("Expected self-contained GLB buffer");
  const binary = input.subarray(28 + jsonLength);
  const replacements = new Map();
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), "android-glb-images-"));
  try {
    for (const [index, image] of (doc.images || []).entries()) {
      if (image.uri || image.bufferView === undefined) throw new Error("External image must be imported, not left as a runtime URL");
      const view = doc.bufferViews[image.bufferView];
      const bytes = binary.subarray(view.byteOffset || 0, (view.byteOffset || 0) + view.byteLength);
      const isPng = bytes.subarray(1, 4).toString() === "PNG";
      if (isPng && bytes.readUInt32BE(16) <= maxSize && bytes.readUInt32BE(20) <= maxSize) continue;
      const ext = isPng ? "png" : "jpg";
      const source = path.join(temporary, `${index}.${ext}`);
      const output = path.join(temporary, `${index}-mobile.${ext}`);
      fs.writeFileSync(source, bytes);
      const [width, height, colors] = execFileSync("magick", [source, "-format", "%w %h %k", "info:"], { timeout: 30000, encoding: "utf8" }).trim().split(/\s+/).map(Number);
      if (width <= maxSize && height <= maxSize) continue;
      // Only truly uniform maps are reduced further. Two-color alpha masks are NOT uniform.
      const size = colors === 1 ? 64 : maxSize;
      execFileSync("magick", [source, "-resize", `${size}x${size}>`, "-strip", "-quality", "90", "-define", "png:compression-level=9", output], { timeout: 30000 });
      replacements.set(image.bufferView, fs.readFileSync(output));
    }
    if (!replacements.size) {
      memo.set(hash, input);
      return input;
    }
    let offset = 0;
    const chunks = [];
    for (const [index, view] of doc.bufferViews.entries()) {
      if (view.buffer !== 0 || view.extensions?.EXT_meshopt_compression) throw new Error("Unsupported compressed/external buffer view");
      const original = binary.subarray(view.byteOffset || 0, (view.byteOffset || 0) + view.byteLength);
      const bytes = replacements.get(index) || original;
      // Geometry is copied byte-for-byte; only embedded image views can change.
      if (!replacements.has(index) && !bytes.equals(original)) throw new Error("Geometry preservation check failed");
      view.byteOffset = offset;
      view.byteLength = bytes.length;
      chunks.push(bytes);
      offset += bytes.length;
      const padding = (4 - (offset % 4)) % 4;
      if (padding) { chunks.push(Buffer.alloc(padding)); offset += padding; }
    }
    const bin = Buffer.concat(chunks);
    doc.buffers[0].byteLength = bin.length;
    const json = Buffer.from(JSON.stringify(doc));
    const paddedJson = Buffer.alloc(Math.ceil(json.length / 4) * 4, 32);
    json.copy(paddedJson);
    const output = Buffer.alloc(12 + 8 + paddedJson.length + 8 + bin.length);
    output.write("glTF"); output.writeUInt32LE(2, 4); output.writeUInt32LE(output.length, 8);
    output.writeUInt32LE(paddedJson.length, 12); output.writeUInt32LE(0x4e4f534a, 16);
    paddedJson.copy(output, 20);
    output.writeUInt32LE(bin.length, 20 + paddedJson.length);
    output.writeUInt32LE(0x004e4942, 24 + paddedJson.length);
    bin.copy(output, 28 + paddedJson.length);
    console.log(`MOBILE_TEXTURES ${label}: ${replacements.size} image maps optimized, geometry/UVs unchanged, ${input.length} -> ${output.length} bytes`);
    memo.set(hash, output);
    return output;
  } finally {
    fs.rmSync(temporary, { recursive: true, force: true });
  }
}
module.exports = { optimizeGlbImages };
