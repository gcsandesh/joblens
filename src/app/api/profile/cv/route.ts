import { getDb } from '@/db/client';
import { getModel } from '@/lib/model';
import { MAX_CV_BYTES } from '@/lib/schemas';
import { handleCv } from '@/server/handle-cv';
import { getIpHash } from '@/server/owner';

export const runtime = 'nodejs';
export const maxDuration = 60;

// Returns a draft profile only. Nothing is saved here and the file is not stored.
export async function POST(request: Request) {
  const declared = Number(request.headers.get('content-length') ?? 0);
  if (declared > MAX_CV_BYTES + 64 * 1024) return Response.json({ error: 'PDF is over 3 MB' }, { status: 413 });
  const form = await request.formData().catch(() => null);
  const file = form?.get('cv');
  const bytes = file instanceof File ? new Uint8Array(await file.arrayBuffer()) : null;
  const { model, modelId } = getModel('cv');
  const result = await handleCv(bytes, { ipHash: await getIpHash() }, { db: getDb(), model, modelId });
  const headers: HeadersInit = 'retryAfterSec' in result && result.retryAfterSec ? { 'Retry-After': String(result.retryAfterSec) } : {};
  return Response.json(result.body, { status: result.status, headers });
}
