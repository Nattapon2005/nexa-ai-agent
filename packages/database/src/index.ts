import { PrismaClient } from "@prisma/client";
const globalDb = globalThis as unknown as { nexaDb?: PrismaClient };
const cached = globalDb.nexaDb;
const isStale = Boolean(cached && !("aIBrainProfile" in cached));
export const db = !isStale && cached ? cached : new PrismaClient();
if (process.env.NODE_ENV !== "production") globalDb.nexaDb = db;
