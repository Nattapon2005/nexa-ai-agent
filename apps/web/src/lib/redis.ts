import { Redis } from "ioredis";
const globalRedis = globalThis as unknown as { nexaRedis?: Redis };
export const redis = globalRedis.nexaRedis ?? new Redis(process.env.REDIS_URL ?? "redis://localhost:6379", {maxRetriesPerRequest:2,lazyConnect:true});
if (process.env.NODE_ENV !== "production") globalRedis.nexaRedis = redis;
