import { Router, type IRouter } from "express";
import healthRouter from "./health";
import vehicleAssetsRouter from "./vehicle-assets";
import gameAssetsRouter from "./game-assets";
import gameAccountRouter from "./game-account";

const router: IRouter = Router();

router.use(healthRouter);
router.use(vehicleAssetsRouter);
router.use(gameAssetsRouter);
router.use(gameAccountRouter);

export default router;
