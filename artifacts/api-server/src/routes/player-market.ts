import { Router, type IRouter, type Request, type Response, type NextFunction } from "express";
import { getAuth } from "@clerk/express";
import {
  CreatePlayerListingBody,
  CreatePlayerListingResponse,
  CancelPlayerListingResponse,
  GetPlayerMarketResponse,
  GetPlayerTradeHistoryResponse,
  PurchasePlayerListingBody,
  PurchasePlayerListingParams,
  PurchasePlayerListingResponse,
  UpdatePlayerListingBody,
  UpdatePlayerListingParams,
  UpdatePlayerListingResponse,
} from "@workspace/api-zod";
import { randomUUID } from "node:crypto";
import { getClerkProxyHost } from "../middlewares/clerkProxyMiddleware";
import {
  cancelPlayerListing,
  createPlayerListing,
  getPlayerMarket,
  getPlayerTradeHistory,
  PlayerMarketError,
  purchasePlayerListing,
  updatePlayerListing,
} from "../lib/player-market-store";

const router: IRouter = Router();
type PlayerRequest = Request & { gameUserId: string };

function requireGameUser(req: Request, res: Response, next: NextFunction) {
  const origin = req.get("origin");
  if (origin) {
    let originHost = "";
    try { originHost = new URL(origin).host; } catch { /* rejected below */ }
    if (!originHost || originHost !== getClerkProxyHost(req)) {
      res.status(403).json({ error: "Başka bir siteden hesap işlemi yapılamaz." }); return;
    }
  }
  const userId = getAuth(req).userId;
  if (!userId) { res.status(401).json({ error: "Giriş yapman gerekiyor." }); return; }
  (req as PlayerRequest).gameUserId = userId;
  next();
}

function listingIdFrom(req: Request) {
  const parsed = UpdatePlayerListingParams.safeParse({
    listingId: Array.isArray(req.params.listingId) ? req.params.listingId[0] : req.params.listingId,
  });
  return parsed.success ? parsed.data.listingId : null;
}

function sendMarketError(res: Response, error: unknown) {
  if (error instanceof PlayerMarketError) {
    res.status(error.status).json({ error: error.message });
    return true;
  }
  return false;
}

router.get("/account/market/listings", requireGameUser, async (req, res): Promise<void> => {
  const data = await getPlayerMarket((req as PlayerRequest).gameUserId);
  res.json(GetPlayerMarketResponse.parse(data));
});

router.post("/account/market/listings", requireGameUser, async (req, res): Promise<void> => {
  const parsed = CreatePlayerListingBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "İlan bilgileri geçersiz." }); return; }
  try {
    const listing = await createPlayerListing({
      userId: (req as PlayerRequest).gameUserId,
      ...parsed.data,
    });
    res.status(201).json(CreatePlayerListingResponse.parse(listing));
  } catch (error) {
    if (!sendMarketError(res, error)) throw error;
  }
});

router.patch("/account/market/listings/:listingId", requireGameUser, async (req, res): Promise<void> => {
  const listingId = listingIdFrom(req);
  const parsed = UpdatePlayerListingBody.safeParse(req.body);
  if (!listingId || !parsed.success) { res.status(400).json({ error: "İlan bilgileri geçersiz." }); return; }
  try {
    const listing = await updatePlayerListing({
      userId: (req as PlayerRequest).gameUserId,
      listingId,
      ...parsed.data,
    });
    res.json(UpdatePlayerListingResponse.parse(listing));
  } catch (error) {
    if (!sendMarketError(res, error)) throw error;
  }
});

router.delete("/account/market/listings/:listingId", requireGameUser, async (req, res): Promise<void> => {
  const listingId = listingIdFrom(req);
  if (!listingId) { res.status(400).json({ error: "İlan kimliği geçersiz." }); return; }
  try {
    const listing = await cancelPlayerListing({
      userId: (req as PlayerRequest).gameUserId,
      listingId,
      operationId: randomUUID(),
    });
    res.json(CancelPlayerListingResponse.parse(listing));
  } catch (error) {
    if (!sendMarketError(res, error)) throw error;
  }
});

router.post("/account/market/listings/:listingId/purchase", requireGameUser, async (req, res): Promise<void> => {
  const listingId = Array.isArray(req.params.listingId) ? req.params.listingId[0] : req.params.listingId;
  const params = PurchasePlayerListingParams.safeParse({ listingId });
  const parsed = PurchasePlayerListingBody.safeParse(req.body);
  if (!params.success || !parsed.success) { res.status(400).json({ error: "Satın alma bilgileri geçersiz." }); return; }
  try {
    const result = await purchasePlayerListing({
      userId: (req as PlayerRequest).gameUserId,
      listingId: params.data.listingId,
      ...parsed.data,
    });
    res.json(PurchasePlayerListingResponse.parse(result));
  } catch (error) {
    if (!sendMarketError(res, error)) throw error;
  }
});

router.get("/account/market/history", requireGameUser, async (req, res): Promise<void> => {
  const data = await getPlayerTradeHistory((req as PlayerRequest).gameUserId);
  res.json(GetPlayerTradeHistoryResponse.parse(data));
});

export default router;
