import { Router, type IRouter } from "express";
import healthRouter from "./health";
import vehicleAssetsRouter from "./vehicle-assets";

const router: IRouter = Router();

router.use(healthRouter);
router.use(vehicleAssetsRouter);

export default router;
