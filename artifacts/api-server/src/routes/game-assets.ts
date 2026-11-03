import { Router, type IRouter } from "express";
import { serveGameAsset } from "../lib/game-assets";

const router: IRouter = Router();
router.get("/game-assets/:assetId", (req, res) => serveGameAsset(req, res, String(req.params.assetId)));
export default router;
