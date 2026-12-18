import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import * as schema from './schema';

export type DB = ReturnType<typeof makeDb>;

export function makeDb(url: string) {
  // Small pool: Vercel functions are many short-lived processes. On Neon use the pooled
  // connection string (the one with -pooler in the host) and prepare: false.
  const client = postgres(url, { max: 3, prepare: false });
  return drizzle(client, { schema });
}

let cached: DB | undefined;
export function getDb(): DB {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  cached ??= makeDb(url);
  return cached;
}
