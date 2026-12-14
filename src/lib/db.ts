// One Prisma client per process, cached on globalThis so `next dev` hot reload does not open a new one per edit.
import path from "node:path";
import type { PrismaClient } from "../generated/prisma/client.ts";
import { makeDb } from "./make-db.ts";

export { makeDb };

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

// Under `node --test` (which sets NODE_TEST_CONTEXT) a missing DATABASE_URL is an error: a test must never open the real database.
export function databaseUrl(): string {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  if (process.env.NODE_TEST_CONTEXT) throw new Error("A test opened the app database without DATABASE_URL. Use tempDb() from test/db.ts.");
  return `file:${path.join(process.cwd(), "prisma", "digest.db")}`;
}

export const db = globalForPrisma.prisma ?? makeDb(databaseUrl());

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;

export type Db = PrismaClient;
