import type { LanguageModel } from 'ai';
import type { DB } from '@/db/client';
import { jobs, llmCalls } from '@/db/schema';
import { estimateCostUsd } from '@/lib/cost';
import { scoreFit, type Fit } from '@/lib/fit';
import { parseJob } from '@/lib/parse';
import { checkLimits, parseLimits } from '@/lib/rate-limit';
import { ParseRequestSchema, type Job } from '@/lib/schemas';
import { getSavedProfile } from './profile';

export type HandleParseDeps = { db: DB; model: LanguageModel; modelId: string; now?: () => number };

export type HandleParseResult =
  | { status: 200; body: { id: string; job: Job; fit: Fit; usage: { inputTokens: number; outputTokens: number }; costUsd: number | null } }
  | { status: 400 | 409 | 422 | 429 | 502 | 503 | 504; body: { error: string; detail?: unknown }; retryAfterSec?: number };

// Framework-free on purpose: the Next.js route only reads the request and the cookie, then calls this.
// That keeps the real logic testable against a real database with a mock model.
export async function handleParse(input: unknown, ctx: { ownerId: string; ipHash: string }, deps: HandleParseDeps): Promise<HandleParseResult> {
  const req = ParseRequestSchema.safeParse(input);
  if (!req.success) return { status: 400, body: { error: 'Invalid request', detail: req.error.issues } };

  // Checked before the rate limit and the model, so a missing profile costs nothing.
  const override = req.data.override;
  const profile = override ?? (await getSavedProfile(deps.db, ctx.ownerId));
  if (!profile) return { status: 409, body: { error: 'Save your profile first' } };

  const limit = await checkLimits(deps.db, parseLimits(ctx.ipHash), deps.now?.());
  if (!limit.allowed) {
    return { status: 429, body: { error: 'Too many requests, slow down' }, retryAfterSec: limit.retryAfterSec };
  }

  const result = await parseJob(req.data.text, deps.model);

  if (!result.ok) {
    const usage = result.error.kind === 'schema' || result.error.kind === 'truncated' ? result.error.usage : undefined;
    await deps.db.insert(llmCalls).values({
      model: deps.modelId,
      inputTokens: usage?.inputTokens ?? 0,
      outputTokens: usage?.outputTokens ?? 0,
      // Failed calls still cost money when tokens came back (a truncation bills the thinking).
      costUsd: usage ? (estimateCostUsd(deps.modelId, usage)?.toFixed(8) ?? null) : null,
      ok: false,
      error: `${result.error.kind}: ${result.error.message}`.slice(0, 500),
    });
    const status = { schema: 422, truncated: 422, rate_limited: 503, timeout: 504, upstream: 502 }[result.error.kind] as 422 | 503 | 504 | 502;
    return { status, body: { error: result.error.message } };
  }

  const fit = scoreFit(result.job, profile);
  const costUsd = estimateCostUsd(deps.modelId, result.usage);

  const id = await deps.db.transaction(async (tx) => {
    const [row] = await tx
      .insert(jobs)
      .values({ ownerId: ctx.ownerId, rawText: req.data.text, parsed: result.job, fit, profileOverride: override ?? null })
      .returning({ id: jobs.id });
    await tx.insert(llmCalls).values({
      jobId: row!.id,
      model: deps.modelId,
      inputTokens: result.usage.inputTokens,
      outputTokens: result.usage.outputTokens,
      costUsd: costUsd === null ? null : costUsd.toFixed(8),
      ok: true,
    });
    return row!.id;
  });

  return { status: 200, body: { id, job: result.job, fit, usage: result.usage, costUsd } };
}
