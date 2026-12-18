import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/db/client';
import { jobs } from '@/db/schema';
import { StatusSchema } from '@/lib/schemas';
import { getOwnerId } from '@/server/owner';

export const runtime = 'nodejs';

const Body = z.object({ status: StatusSchema });

// The owner check is in the WHERE clause, so a guessed id from another browser updates 0 rows.
export async function PATCH(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const ownerId = await getOwnerId();
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!ownerId || !z.uuid().safeParse(id).success || !body.success) return Response.json({ error: 'Bad request' }, { status: 400 });

  const updated = await getDb()
    .update(jobs)
    .set({ status: body.data.status })
    .where(and(eq(jobs.id, id), eq(jobs.ownerId, ownerId)))
    .returning({ id: jobs.id, status: jobs.status });
  if (updated.length === 0) return Response.json({ error: 'Not found' }, { status: 404 });
  return Response.json(updated[0]);
}

export async function DELETE(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const ownerId = await getOwnerId();
  if (!ownerId || !z.uuid().safeParse(id).success) return Response.json({ error: 'Bad request' }, { status: 400 });
  const deleted = await getDb().delete(jobs).where(and(eq(jobs.id, id), eq(jobs.ownerId, ownerId))).returning({ id: jobs.id });
  if (deleted.length === 0) return Response.json({ error: 'Not found' }, { status: 404 });
  return new Response(null, { status: 204 });
}
