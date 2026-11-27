import { Router, type IRouter, type Request, type Response, type NextFunction } from "express";
import { getAuth } from "@clerk/express";
import { and, eq } from "drizzle-orm";
import {
  CreateGameProfileBody,
  CreateGameProfileResponse,
  GetGameProfileResponse,
  ImportGameSaveResponse,
  UpdateGameSaveResponse,
} from "@workspace/api-zod";
import {
  db,
  gameAccountsTable,
  gameLedgerTable,
  gameOwnedVehiclesTable,
  gameSaveSnapshotsTable,
} from "@workspace/db";
import {
  isValidGameCharacter,
  isValidGameUsername,
  parseGameSnapshot,
  validateSaveTransition,
} from "../lib/game-account-rules";

const router: IRouter = Router();

type AuthenticatedRequest = Request & { gameUserId: string };

function requireGameUser(req: Request, res: Response, next: NextFunction) {
  const userId = getAuth(req).userId;
  if (!userId) {
    res.status(401).json({ error: "Sign-in is required." });
    return;
  }
  (req as AuthenticatedRequest).gameUserId = userId;
  next();
}

function profileDto(profile: typeof gameAccountsTable.$inferSelect) {
  return {
    userId: profile.userId,
    username: profile.username,
    characterId: profile.characterId,
    createdAt: profile.createdAt.toISOString(),
  };
}

function snapshotDto(row: typeof gameSaveSnapshotsTable.$inferSelect) {
  return {
    revision: row.revision,
    save: row.save,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasAccount(userId: string) {
  return db.select({ userId: gameAccountsTable.userId })
    .from(gameAccountsTable)
    .where(eq(gameAccountsTable.userId, userId))
    .limit(1);
}

router.get("/account/profile", requireGameUser, async (req, res): Promise<void> => {
  const userId = (req as AuthenticatedRequest).gameUserId;
  const [profile] = await hasAccount(userId);
  res.json(GetGameProfileResponse.parse({ profile: profile ?? null }));
});

router.post("/account/profile", requireGameUser, async (req, res): Promise<void> => {
  const parsed = CreateGameProfileBody.safeParse(req.body);
  if (!parsed.success || !isValidGameUsername(parsed.data?.username) ||
      !isValidGameCharacter(parsed.data?.characterId)) {
    res.status(400).json({ error: "Kullanıcı adı 3–20 harf, sayı veya alt çizgi olmalı; geçerli bir karakter seç." });
    return;
  }
  const userId = (req as AuthenticatedRequest).gameUserId;
  const username = parsed.data.username.trim().toLocaleLowerCase("tr-TR");
  const [existing] = await hasAccount(userId);
  if (existing) {
    res.status(409).json({ error: "Bu hesap için oyun profili zaten oluşturulmuş." });
    return;
  }
  try {
    const [profile] = await db.insert(gameAccountsTable).values({
      userId,
      username,
      characterId: parsed.data.characterId,
    }).returning();
    res.status(201).json(CreateGameProfileResponse.parse(profileDto(profile)));
  } catch (error) {
    const code = typeof error === "object" && error !== null && "code" in error
      ? String((error as { code: unknown }).code)
      : "";
    if (code === "23505") {
      res.status(409).json({ error: "Bu kullanıcı adı alınmış. Başka bir ad dene." });
      return;
    }
    throw error;
  }
});

router.get("/account/save", requireGameUser, async (req, res): Promise<void> => {
  const userId = (req as AuthenticatedRequest).gameUserId;
  const [account] = await db.select().from(gameAccountsTable).where(eq(gameAccountsTable.userId, userId)).limit(1);
  if (!account) {
    res.status(409).json({ error: "Önce oyun profilini oluştur." });
    return;
  }
  const [snapshot] = await db.select().from(gameSaveSnapshotsTable)
    .where(eq(gameSaveSnapshotsTable.userId, userId)).limit(1);
  // Do not round-trip the save through a generated Zod object: Zod strips
  // unknown keys, while saves intentionally retain future game fields.
  res.json({
    snapshot: snapshot ? snapshotDto(snapshot) : null,
    imported: account.claimedAt !== null,
  });
});

router.post("/account/save/import", requireGameUser, async (req, res): Promise<void> => {
  const body = isRecord(req.body) ? req.body : {};
  const operationIdInput = body.operationId;
  const save = parseGameSnapshot(body.save);
  if (typeof operationIdInput !== "string" || !/^[a-zA-Z0-9:_-]{8,80}$/.test(operationIdInput) || !save) {
    res.status(400).json({ error: "Kayıt dosyası geçersiz veya çok büyük." });
    return;
  }
  const userId = (req as AuthenticatedRequest).gameUserId;
  const operationId = `import:${operationIdInput}`;
  const [retry] = await db.select().from(gameLedgerTable).where(and(
    eq(gameLedgerTable.ownerUserId, userId),
    eq(gameLedgerTable.operationId, operationId),
  )).limit(1);
  if (retry?.kind === "import") {
    const [account] = await db.select().from(gameAccountsTable).where(eq(gameAccountsTable.userId, userId)).limit(1);
    if (account) {
      res.status(201).json(ImportGameSaveResponse.parse({
        revision: account.saveRevision,
        balance: retry.balanceAfter,
        savedAt: retry.createdAt.toISOString(),
      }));
      return;
    }
  }

  const result = await db.transaction(async (tx) => {
    const [account] = await tx.select().from(gameAccountsTable)
      .where(eq(gameAccountsTable.userId, userId)).for("update").limit(1);
    if (!account) return { status: 409 as const, message: "Önce oyun profilini oluştur." };
    const [existing] = await tx.select().from(gameSaveSnapshotsTable)
      .where(eq(gameSaveSnapshotsTable.userId, userId)).for("update").limit(1);
    if (account.claimedAt || existing) return { status: 409 as const, message: "Bu hesaba bir kayıt zaten aktarılmış." };
    const now = new Date();
    await tx.insert(gameSaveSnapshotsTable).values({
      userId,
      revision: 1,
      save,
      updatedAt: now,
    });
    await tx.delete(gameOwnedVehiclesTable).where(eq(gameOwnedVehiclesTable.ownerUserId, userId));
    if (save.ownedCars.length) {
      await tx.insert(gameOwnedVehiclesTable).values(save.ownedCars.map((vehicle) => ({
        ownerUserId: userId,
        vehicleId: String(vehicle.id),
        data: vehicle,
      })));
    }
    await tx.update(gameAccountsTable).set({
      balance: save.money,
      saveRevision: 1,
      claimedAt: now,
      updatedAt: now,
    }).where(eq(gameAccountsTable.userId, userId));
    await tx.insert(gameLedgerTable).values({
      ownerUserId: userId,
      operationId,
      kind: "import",
      amount: save.money,
      balanceAfter: save.money,
    });
    return { status: 201 as const, revision: 1, balance: save.money, savedAt: now.toISOString() };
  });
  if (result.status !== 201) {
    res.status(result.status).json({ error: result.message });
    return;
  }
  res.status(201).json(ImportGameSaveResponse.parse(result));
});

router.put("/account/save", requireGameUser, async (req, res): Promise<void> => {
  const body = isRecord(req.body) ? req.body : {};
  const operationIdInput = body.operationId;
  const expectedRevision = body.expectedRevision;
  const save = parseGameSnapshot(body.save);
  if (
    typeof operationIdInput !== "string" ||
    !/^[a-zA-Z0-9:_-]{8,80}$/.test(operationIdInput) ||
    !Number.isInteger(expectedRevision) ||
    (expectedRevision as number) < 1 ||
    !save
  ) {
    res.status(400).json({ error: "Kayıt dosyası geçersiz veya çok büyük." });
    return;
  }
  const userId = (req as AuthenticatedRequest).gameUserId;
  const operationId = `save:${operationIdInput}`;
  const [retry] = await db.select().from(gameLedgerTable).where(and(
    eq(gameLedgerTable.ownerUserId, userId),
    eq(gameLedgerTable.operationId, operationId),
  )).limit(1);
  if (retry?.kind === "save") {
    const [account] = await db.select().from(gameAccountsTable).where(eq(gameAccountsTable.userId, userId)).limit(1);
    if (account) {
      res.json(UpdateGameSaveResponse.parse({
        revision: account.saveRevision,
        balance: retry.balanceAfter,
        savedAt: retry.createdAt.toISOString(),
      }));
      return;
    }
  }

  const result = await db.transaction(async (tx) => {
    const [account] = await tx.select().from(gameAccountsTable)
      .where(eq(gameAccountsTable.userId, userId)).for("update").limit(1);
    if (!account || !account.claimedAt) {
      return { status: 409 as const, message: "Önce yerel kaydını buluta aktar." };
    }
    const [current] = await tx.select().from(gameSaveSnapshotsTable)
      .where(eq(gameSaveSnapshotsTable.userId, userId)).for("update").limit(1);
    if (!current) return { status: 409 as const, message: "Bulut kaydı bulunamadı." };
    if (current.revision !== expectedRevision || account.saveRevision !== current.revision) {
      return { status: 409 as const, message: "Bulut kaydı başka bir cihazda değişmiş. Güncel kaydı yükleyip tekrar dene." };
    }
    const previous = parseGameSnapshot(current.save);
    if (!previous) return { status: 500 as const, message: "Sunucudaki kayıt okunamadı." };
    const transition = validateSaveTransition(previous, save);
    if (!transition.ok) {
      return { status: 409 as const, message: "Bu kayıt para veya araç sahipliği kurallarını geçemedi." };
    }
    const now = new Date();
    const revision = current.revision + 1;
    await tx.update(gameSaveSnapshotsTable)
      .set({ revision, save, updatedAt: now })
      .where(eq(gameSaveSnapshotsTable.userId, userId));
    await tx.delete(gameOwnedVehiclesTable).where(eq(gameOwnedVehiclesTable.ownerUserId, userId));
    if (save.ownedCars.length) {
      await tx.insert(gameOwnedVehiclesTable).values(save.ownedCars.map((vehicle) => ({
        ownerUserId: userId,
        vehicleId: String(vehicle.id),
        data: vehicle,
      })));
    }
    await tx.update(gameAccountsTable).set({
      balance: save.money,
      saveRevision: revision,
      updatedAt: now,
    }).where(eq(gameAccountsTable.userId, userId));
    await tx.insert(gameLedgerTable).values({
      ownerUserId: userId,
      operationId,
      kind: "save",
      amount: transition.balanceDelta,
      balanceAfter: save.money,
    });
    return { status: 200 as const, revision, balance: save.money, savedAt: now.toISOString() };
  });
  if (result.status !== 200) {
    res.status(result.status).json({ error: result.message });
    return;
  }
  res.json(UpdateGameSaveResponse.parse(result));
});

export default router;
