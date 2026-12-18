import { getDb } from '@/db/client';
import { getSavedProfile, saveProfile } from '@/server/profile';
import { getOrCreateOwnerId, getOwnerId } from '@/server/owner';

export const runtime = 'nodejs';

export async function GET() {
  const ownerId = await getOwnerId();
  return Response.json({ profile: ownerId ? await getSavedProfile(getDb(), ownerId) : null });
}

export async function PUT(request: Request) {
  const body = await request.json().catch(() => null);
  const result = await saveProfile(getDb(), await getOrCreateOwnerId(), body);
  return Response.json(result.body, { status: result.status });
}
