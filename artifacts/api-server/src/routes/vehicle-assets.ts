import { Router, type IRouter } from "express";
import { serveGameAsset } from "../lib/game-assets";

const vehicleIds = new Set([
  "sedan", "hatch", "suv", "pickup", "van", "classic", "sport", "hypercar",
  "passenger-van", "pickup-covered",
  "estate", "coupe", "jdm", "grand-tourer", "compact-suv",
]);
const router: IRouter = Router();

router.get("/vehicle-assets/:assetId/:kind", async (req, res): Promise<void> => {
  const { assetId, kind } = req.params;
  if (!vehicleIds.has(assetId) || (kind !== "model" && kind !== "preview" && kind !== "far")) {
    res.status(404).json({ code: "ASSET_NOT_FOUND", message: "Araç görseli bulunamadı." });
    return;
  }
  // Validated bytes are project-owned; no runtime dependency on model websites.
  if (kind === "far") {
    // Only the vinish bodies have a distance LOD; the client falls back on 404.
    await serveGameAsset(req, res, `vehicle-${assetId}-far`);
    return;
  }
  await serveGameAsset(req, res, `${kind === "model" ? "vehicle" : "preview"}-${assetId}`);
});

export default router;
