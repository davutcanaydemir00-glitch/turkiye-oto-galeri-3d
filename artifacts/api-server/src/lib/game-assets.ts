import { Storage } from "@google-cloud/storage";
import { createHash } from "node:crypto";
import type { Request, Response } from "express";
import manifestData from "./game-asset-manifest.json";

export type OwnedGameAsset = {
  id: string;
  title: string;
  objectKey: string;
  sha256: string;
  byteSize: number;
  contentType: string;
  sourceUrl: string;
  sourcePage: string;
  license: string;
};

export const gameAssetManifest = manifestData as Record<string, OwnedGameAsset>;
const client = new Storage({
  projectId: "",
  credentials: {
    type: "external_account",
    audience: "replit",
    subject_token_type: "access_token",
    token_url: "http://127.0.0.1:1106/token",
    credential_source: {
      url: "http://127.0.0.1:1106/credential",
      format: { type: "json", subject_token_field_name: "access_token" },
    },
    universe_domain: "googleapis.com",
  },
});

const cache = new Map<string, Buffer>();
const pending = new Map<string, Promise<Buffer>>();
const waiting: Array<() => void> = [];
const MAX_CACHE_BYTES = 64 * 1024 * 1024;
let cacheBytes = 0;
let activeDownloads = 0;

async function readOwnedAsset(bucket: string, prefix: string, asset: OwnedGameAsset): Promise<Buffer> {
  const cached = cache.get(asset.sha256);
  if (cached) {
    cache.delete(asset.sha256);
    cache.set(asset.sha256, cached);
    return cached;
  }
  const existing = pending.get(asset.sha256);
  if (existing) return existing;
  const download = (async () => {
    await new Promise<void>(resolve => {
      const start = () => { activeDownloads++; resolve(); };
      if (activeDownloads < 3) start();
      else waiting.push(start);
    });
    try {
      // Do not destroy the SDK's lazy pipeline when a browser navigates away.
      // The bounded, shared download completes independently of client cancellation.
      const [bytes] = await client.bucket(bucket).file(`${prefix}/${asset.objectKey}`).download();
      if (bytes.length !== asset.byteSize || createHash("sha256").update(bytes).digest("hex") !== asset.sha256) {
        throw new Error("Stored asset failed byte-size or SHA-256 validation");
      }
      while (cacheBytes + bytes.length > MAX_CACHE_BYTES && cache.size) {
        const oldest = cache.keys().next().value!;
        cacheBytes -= cache.get(oldest)!.length;
        cache.delete(oldest);
      }
      if (bytes.length <= MAX_CACHE_BYTES) {
        cache.set(asset.sha256, bytes);
        cacheBytes += bytes.length;
      }
      return bytes;
    } finally {
      activeDownloads--;
      waiting.shift()?.();
    }
  })().finally(() => pending.delete(asset.sha256));
  pending.set(asset.sha256, download);
  return download;
}

/** Only the imported, licensed allowlist is public. No arbitrary bucket paths. */
export async function serveGameAsset(req: Request, res: Response, id: string): Promise<void> {
  const asset = Object.hasOwn(gameAssetManifest, id) ? gameAssetManifest[id] : undefined;
  if (!asset) {
    res.status(404).json({ code: "ASSET_NOT_FOUND", message: "Oyun varlığı bulunamadı." });
    return;
  }
  const publicRoot = process.env.PUBLIC_OBJECT_SEARCH_PATHS?.split(",")[0]?.trim();
  const match = publicRoot?.match(/^\/([^/]+)\/(.+)$/);
  if (!match) {
    res.status(503).json({ code: "ASSET_STORAGE_UNAVAILABLE", message: "Model deposu şu anda kullanılamıyor." });
    return;
  }
  const etag = `"${asset.sha256}"`;
  res.setHeader("ETag", etag);
  res.setHeader("Cache-Control", "public, max-age=86400");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (req.headers["if-none-match"]?.split(",").map(value => value.trim()).includes(etag)) {
    res.status(304).end();
    return;
  }
  try {
    const bytes = await readOwnedAsset(match[1], match[2], asset);
    if (res.destroyed || res.writableEnded) return;
    res.setHeader("Content-Type", asset.contentType);
    res.setHeader("Content-Length", bytes.length);
    res.end(bytes);
  } catch (error) {
    req.log.error({ assetId: id, reason: error instanceof Error ? error.message : "Unknown storage error" }, "Owned game asset could not be read");
    if (!res.destroyed && !res.writableEnded) {
      res.setHeader("Cache-Control", "no-store");
      res.status(503).json({ code: "ASSET_STORAGE_UNAVAILABLE", message: "Model yüklenemedi. Tekrar deneyebilirsin." });
    }
  }
}
