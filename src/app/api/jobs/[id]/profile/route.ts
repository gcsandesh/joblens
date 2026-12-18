import { z } from 'zod';
import { getDb } from '@/db/client';
import { setJobOverride } from '@/server/profile';
import { getOwnerId } from '@/server/owner';

export const runtime = 'nodejs';

// Body: { override: Profile } to tweak the profile for this job, or { override: null } to reset.
export async function PUT(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const ownerId = await getOwnerId();
  if (!ownerId || !z.uuid().safeParse(id).success) return Response.json({ error: 'Bad request' }, { status: 400 });
  const result = await setJobOverride(getDb(), ownerId, id, await request.json().catch(() => null));
  return Response.json(result.body, { status: result.status });
}
