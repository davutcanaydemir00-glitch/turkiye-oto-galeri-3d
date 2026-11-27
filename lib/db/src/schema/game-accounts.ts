import { createInsertSchema } from "drizzle-zod";
import { sql } from "drizzle-orm";
import {
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";
import { z } from "zod/v4";

export const gameAccountsTable = pgTable(
  "game_accounts",
  {
    userId: text("user_id").primaryKey(),
    username: varchar("username", { length: 24 }).notNull(),
    characterId: varchar("character_id", { length: 24 }).notNull(),
    balance: integer("balance").notNull().default(0),
    saveRevision: integer("save_revision").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
  },
  (table) => [uniqueIndex("game_accounts_username_unique").on(table.username)],
);

export const gameSaveSnapshotsTable = pgTable("game_save_snapshots", {
  userId: text("user_id")
    .primaryKey()
    .references(() => gameAccountsTable.userId, { onDelete: "cascade" }),
  revision: integer("revision").notNull().default(1),
  save: jsonb("save").$type<Record<string, unknown>>().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const gameOwnedVehiclesTable = pgTable(
  "game_owned_vehicles",
  {
    ownerUserId: text("owner_user_id")
      .notNull()
      .references(() => gameAccountsTable.userId, { onDelete: "cascade" }),
    vehicleId: text("vehicle_id").notNull(),
    data: jsonb("data").$type<Record<string, unknown>>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
  },
  (table) => [
    primaryKey({ columns: [table.ownerUserId, table.vehicleId] }),
    index("game_owned_vehicles_owner_index").on(table.ownerUserId),
  ],
);

export const gameLedgerTable = pgTable(
  "game_ledger",
  {
    id: integer("id").generatedAlwaysAsIdentity().primaryKey(),
    ownerUserId: text("owner_user_id")
      .notNull()
      .references(() => gameAccountsTable.userId, { onDelete: "cascade" }),
    operationId: varchar("operation_id", { length: 96 }).notNull(),
    saveRevision: integer("save_revision").notNull().default(0),
    payloadHash: varchar("payload_hash", { length: 64 }).notNull().default(""),
    kind: varchar("kind", { length: 32 }).notNull(),
    amount: integer("amount").notNull(),
    balanceAfter: integer("balance_after").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("game_ledger_owner_operation_unique").on(table.ownerUserId, table.operationId),
    index("game_ledger_owner_created_index").on(table.ownerUserId, table.createdAt),
  ],
);

export const gameVehicleListingsTable = pgTable(
  "game_vehicle_listings",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    sellerUserId: text("seller_user_id")
      .notNull()
      .references(() => gameAccountsTable.userId, { onDelete: "cascade" }),
    vehicleId: varchar("vehicle_id", { length: 100 }).notNull(),
    vehicle: jsonb("vehicle").$type<Record<string, unknown>>().notNull(),
    price: integer("price").notNull(),
    status: varchar("status", { length: 16 }).notNull().default("active"),
    createOperationId: varchar("create_operation_id", { length: 96 }).notNull(),
    createPayloadHash: varchar("create_payload_hash", { length: 64 }).notNull(),
    buyerUserId: text("buyer_user_id").references(() => gameAccountsTable.userId, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
    soldAt: timestamp("sold_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("game_vehicle_listing_create_operation_unique").on(table.sellerUserId, table.createOperationId),
    uniqueIndex("game_vehicle_listing_active_vehicle_unique")
      .on(table.sellerUserId, table.vehicleId)
      .where(sql`${table.status} = 'active'`),
    index("game_vehicle_listing_status_created_index").on(table.status, table.createdAt),
    index("game_vehicle_listing_seller_status_index").on(table.sellerUserId, table.status),
  ],
);

export const gameVehicleTradesTable = pgTable(
  "game_vehicle_trades",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    listingId: varchar("listing_id", { length: 64 })
      .notNull()
      .references(() => gameVehicleListingsTable.id, { onDelete: "cascade" }),
    sellerUserId: text("seller_user_id")
      .notNull()
      .references(() => gameAccountsTable.userId, { onDelete: "cascade" }),
    buyerUserId: text("buyer_user_id")
      .notNull()
      .references(() => gameAccountsTable.userId, { onDelete: "cascade" }),
    buyerOperationId: varchar("buyer_operation_id", { length: 96 }).notNull(),
    payloadHash: varchar("payload_hash", { length: 64 }).notNull(),
    vehicle: jsonb("vehicle").$type<Record<string, unknown>>().notNull(),
    price: integer("price").notNull(),
    commission: integer("commission").notNull(),
    sellerProceeds: integer("seller_proceeds").notNull(),
    buyerRevision: integer("buyer_revision").notNull(),
    sellerRevision: integer("seller_revision").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("game_vehicle_trade_listing_unique").on(table.listingId),
    uniqueIndex("game_vehicle_trade_buyer_operation_unique").on(table.buyerUserId, table.buyerOperationId),
    index("game_vehicle_trade_buyer_created_index").on(table.buyerUserId, table.createdAt),
    index("game_vehicle_trade_seller_created_index").on(table.sellerUserId, table.createdAt),
  ],
);

export const insertGameAccountSchema = createInsertSchema(gameAccountsTable).omit({
  createdAt: true,
  updatedAt: true,
  claimedAt: true,
  saveRevision: true,
  balance: true,
});
export const insertGameSaveSnapshotSchema = createInsertSchema(gameSaveSnapshotsTable).omit({ updatedAt: true });
export const insertGameOwnedVehicleSchema = createInsertSchema(gameOwnedVehiclesTable).omit({
  createdAt: true,
  updatedAt: true,
});
export const insertGameLedgerSchema = createInsertSchema(gameLedgerTable).omit({ createdAt: true });

export type GameAccount = typeof gameAccountsTable.$inferSelect;
export type GameSaveSnapshot = typeof gameSaveSnapshotsTable.$inferSelect;
export type GameOwnedVehicle = typeof gameOwnedVehiclesTable.$inferSelect;
export type GameLedgerEntry = typeof gameLedgerTable.$inferSelect;
export type GameVehicleListing = typeof gameVehicleListingsTable.$inferSelect;
export type GameVehicleTrade = typeof gameVehicleTradesTable.$inferSelect;
export type InsertGameAccount = z.infer<typeof insertGameAccountSchema>;
export type InsertGameSaveSnapshot = z.infer<typeof insertGameSaveSnapshotSchema>;
export type InsertGameOwnedVehicle = z.infer<typeof insertGameOwnedVehicleSchema>;
export type InsertGameLedgerEntry = z.infer<typeof insertGameLedgerSchema>;
