// One Prisma client per process, cached on globalThis so `next dev` hot reload does not open a new one per edit.
import path from "node:path";
import { PrismaLibSql } from "@prisma/adapter-libsql";
import { PrismaClient } from "../generated/prisma/client.ts";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export function makeDb(url: string): PrismaClient {
  return new PrismaClient({ adapter: new PrismaLibSql({ url }) });
}

export const databaseUrl = () => process.env.DATABASE_URL ?? `file:${path.join(process.cwd(), "prisma", "digest.db")}`;

export const db = globalForPrisma.prisma ?? makeDb(databaseUrl());

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;

export type Db = PrismaClient;
