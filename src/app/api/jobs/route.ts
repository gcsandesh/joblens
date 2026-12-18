import { desc, eq } from 'drizzle-orm';
import { getDb } from '@/db/client';
import { jobs } from '@/db/schema';
import { getOwnerId } from '@/server/owner';

export const runtime = 'nodejs';

export async function GET() {
  const ownerId = await getOwnerId();
  if (!ownerId) return Response.json([]);
  const rows = await getDb()
    .select({ id: jobs.id, parsed: jobs.parsed, fit: jobs.fit, status: jobs.status, profileOverride: jobs.profileOverride, createdAt: jobs.createdAt })
    .from(jobs)
    .where(eq(jobs.ownerId, ownerId))
    .orderBy(desc(jobs.createdAt))
    .limit(100);
  return Response.json(rows);
}
