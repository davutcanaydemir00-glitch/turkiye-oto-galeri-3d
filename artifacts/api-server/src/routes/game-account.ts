import { Router, type IRouter, type Request, type Response, type NextFunction } from "express";
import { getAuth } from "@clerk/express";
import { eq } from "drizzle-orm";
import { CreateGameProfileBody, CreateGameProfileResponse, GetGameProfileResponse } from "@workspace/api-zod";
import { db, gameAccountsTable, gameSaveSnapshotsTable } from "@workspace/db";
import { isValidGameCharacter, isValidGameUsername, parseGameSnapshot } from "../lib/game-account-rules";
import { commitGameSave, GameSaveError } from "../lib/game-save-store";
import { getClerkProxyHost } from "../middlewares/clerkProxyMiddleware";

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
function profileDto(profile: typeof gameAccountsTable.$inferSelect) {
  return { userId: profile.userId, username: profile.username, characterId: profile.characterId, createdAt: profile.createdAt.toISOString() };
}
function record(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

router.get("/account/profile", requireGameUser, async (req, res) => {
  const [profile] = await db.select().from(gameAccountsTable)
    .where(eq(gameAccountsTable.userId, (req as PlayerRequest).gameUserId)).limit(1);
  res.json(GetGameProfileResponse.parse({ profile: profile ? profileDto(profile) : null }));
});

router.post("/account/profile", requireGameUser, async (req, res) => {
  const parsed = CreateGameProfileBody.safeParse(req.body);
  if (!parsed.success || !isValidGameUsername(parsed.data?.username) || !isValidGameCharacter(parsed.data?.characterId)) {
    res.status(400).json({ error: "Kullanıcı adı 3–20 harf, sayı veya alt çizgi olmalı; geçerli bir karakter seç." }); return;
  }
  try {
    const [profile] = await db.insert(gameAccountsTable).values({
      userId: (req as PlayerRequest).gameUserId,
      username: parsed.data.username.normalize("NFC").trim().toLocaleLowerCase("tr-TR"),
      characterId: parsed.data.characterId,
    }).returning();
    res.status(201).json(CreateGameProfileResponse.parse(profileDto(profile)));
  } catch (error) {
    const cause = record(record(error).cause);
    if (record(error).code === "23505" || cause.code === "23505") {
      res.status(409).json({ error: "Bu kullanıcı adı alınmış veya profil zaten oluşturulmuş." }); return;
    }
    throw error;
  }
});

router.get("/account/save", requireGameUser, async (req, res) => {
  const userId = (req as PlayerRequest).gameUserId;
  const [account] = await db.select().from(gameAccountsTable).where(eq(gameAccountsTable.userId, userId)).limit(1);
  if (!account) { res.status(409).json({ error: "Önce oyun profilini oluştur." }); return; }
  const [snapshot] = await db.select().from(gameSaveSnapshotsTable).where(eq(gameSaveSnapshotsTable.userId, userId)).limit(1);
  res.json({
    snapshot: snapshot ? { revision: snapshot.revision, save: snapshot.save, updatedAt: snapshot.updatedAt.toISOString() } : null,
    imported: account.claimedAt !== null,
  });
});

function saveHandler(importing: boolean) {
  return async (req: Request, res: Response) => {
    const body = record(req.body);
    const save = parseGameSnapshot(body.save);
    if (!save || typeof body.operationId !== "string" || !/^[a-zA-Z0-9:_-]{8,80}$/.test(body.operationId) ||
        (!importing && (!Number.isInteger(body.expectedRevision) || Number(body.expectedRevision) < 1))) {
      res.status(400).json({ error: "Kayıt dosyası veya işlem kimliği geçersiz." }); return;
    }
    try {
      const result = await commitGameSave({
        userId: (req as PlayerRequest).gameUserId, operationId: body.operationId,
        save, ...(importing ? {} : { expectedRevision: Number(body.expectedRevision) }),
      });
      res.status(importing ? 201 : 200).json(result);
    } catch (error) {
      if (error instanceof GameSaveError) {
        res.status(error.status).json({ error: error.message }); return;
      }
      throw error;
    }
  };
}
router.post("/account/save/import", requireGameUser, saveHandler(true));
router.put("/account/save", requireGameUser, saveHandler(false));
export default router;
