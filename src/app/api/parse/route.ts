import { getDb } from '@/db/client';
import { getModel } from '@/lib/model';
import { handleParse } from '@/server/handle-parse';
import { getIpHash, getOrCreateOwnerId } from '@/server/owner';

export const runtime = 'nodejs';
export const maxDuration = 30;

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const { model, modelId } = getModel();
  const result = await handleParse(body, { ownerId: await getOrCreateOwnerId(), ipHash: await getIpHash() }, { db: getDb(), model, modelId });
  const headers: HeadersInit = 'retryAfterSec' in result && result.retryAfterSec ? { 'Retry-After': String(result.retryAfterSec) } : {};
  return Response.json(result.body, { status: result.status, headers });
}
