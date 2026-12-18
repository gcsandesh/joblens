import { createHash } from 'node:crypto';
import { sql } from 'drizzle-orm';
import type { DB } from '@/db/client';
import { rateLimits } from '@/db/schema';

export type Limit = { key: string; max: number; windowMs: number };
export type LimitResult = { allowed: true } | { allowed: false; retryAfterSec: number; key: string };

// One statement, no read-then-write: insert the counter or bump it, and get the new value back.
async function hit(db: DB, { key, max, windowMs }: Limit, now: number): Promise<LimitResult> {
  const window = Math.floor(now / windowMs);
  const [row] = await db
    .insert(rateLimits)
    .values({ key, window, count: 1 })
    .onConflictDoUpdate({ target: [rateLimits.key, rateLimits.window], set: { count: sql`${rateLimits.count} + 1` } })
    .returning({ count: rateLimits.count });
  if ((row?.count ?? 1) <= max) return { allowed: true };
  return { allowed: false, key, retryAfterSec: Math.ceil(((window + 1) * windowMs - now) / 1000) };
}

export async function checkLimits(db: DB, limits: Limit[], now = Date.now()): Promise<LimitResult> {
  for (const limit of limits) {
    const r = await hit(db, limit, now);
    if (!r.allowed) return r;
  }
  return { allowed: true };
}

// Raw IPs are personal data, so only a salted hash is stored.
export function hashIp(ip: string, salt = process.env.IP_HASH_SALT ?? 'dev-salt'): string {
  return createHash('sha256').update(`${salt}:${ip}`).digest('hex').slice(0, 32);
}

// Per visitor and a global daily cap, because every visitor shares your one free tier quota.
export function parseLimits(ipHash: string): Limit[] {
  return [
    { key: `ip:${ipHash}`, max: 10, windowMs: 10 * 60_000 },
    { key: 'global:parse', max: 200, windowMs: 24 * 60 * 60_000 },
  ];
}

// CV reads are heavier (a whole PDF) and rarer, so tighter caps.
export function cvLimits(ipHash: string): Limit[] {
  return [
    { key: `cv:${ipHash}`, max: 3, windowMs: 60 * 60_000 },
    { key: 'global:cv', max: 50, windowMs: 24 * 60 * 60_000 },
  ];
}
