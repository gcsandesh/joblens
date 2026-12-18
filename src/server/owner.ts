import { cookies, headers } from 'next/headers';
import { hashIp } from '@/lib/rate-limit';

const COOKIE = 'jl_owner';

// v1 has no login. Each browser gets a random id in an httpOnly cookie and only sees its own jobs.
export async function getOrCreateOwnerId(): Promise<string> {
  const jar = await cookies();
  const existing = jar.get(COOKIE)?.value;
  if (existing && /^[0-9a-f-]{36}$/.test(existing)) return existing;
  const id = crypto.randomUUID();
  jar.set(COOKIE, id, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 60 * 60 * 24 * 365, path: '/' });
  return id;
}

export async function getOwnerId(): Promise<string | null> {
  return (await cookies()).get(COOKIE)?.value ?? null;
}

export async function getIpHash(): Promise<string> {
  const h = await headers();
  // On Vercel the first x-forwarded-for entry is the client.
  const ip = h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip') || 'unknown';
  return hashIp(ip);
}
