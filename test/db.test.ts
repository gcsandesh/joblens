import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { MockLanguageModelV4 } from 'ai/test';
import { makeDb } from '@/db/client';
import { jobs, llmCalls, profiles } from '@/db/schema';
import { checkLimits } from '@/lib/rate-limit';
import { mockModel } from '@/lib/mock-model';
import { handleParse } from '@/server/handle-parse';
import { saveProfile } from '@/server/profile';

// Integration tests against a real Postgres. Skipped when DATABASE_URL is not set.
const url = process.env.DATABASE_URL;
const db = url ? makeDb(url) : undefined;
const d = db ? describe : describe.skip;

const profile = { skills: ['React', 'TypeScript', 'Node.js', 'PostgreSQL'], years: 3, eligibleRegions: ['Worldwide', 'Asia'] };
const text = 'A real looking job post. '.repeat(20);
const owner = '11111111-1111-4111-8111-111111111111';

function failing(text: string, finish: 'stop' | 'length', output: number) {
  return new MockLanguageModelV4({
    doGenerate: async () => ({
      content: text ? [{ type: 'text', text }] : [],
      finishReason: { unified: finish, raw: undefined },
      usage: { inputTokens: { total: 900, noCache: 900, cacheRead: undefined, cacheWrite: undefined }, outputTokens: { total: output, text: 5, reasoning: output - 5 } },
      warnings: [],
    }),
  });
}

d('postgres', () => {
  beforeEach(async () => {
    await db!.execute(sql`truncate jobs, llm_calls, rate_limits, profiles restart identity cascade`);
    await saveProfile(db!, owner, { profile });
  });
  afterAll(async () => {
    await db!.$client.end();
  });

  it('rate limit holds under 30 parallel requests (exactly 10 allowed)', async () => {
    const limits = [{ key: 'ip:test', max: 10, windowMs: 60_000 }];
    const now = Date.now();
    const results = await Promise.all(Array.from({ length: 30 }, () => checkLimits(db!, limits, now)));
    expect(results.filter((r) => r.allowed).length).toBe(10);
  });

  it('a new window resets the counter', async () => {
    const limits = [{ key: 'ip:test', max: 1, windowMs: 60_000 }];
    expect((await checkLimits(db!, limits, 0)).allowed).toBe(true);
    expect((await checkLimits(db!, limits, 1_000)).allowed).toBe(false);
    expect((await checkLimits(db!, limits, 60_000)).allowed).toBe(true);
  });

  it('happy path on Hydrogen saves the job and logs the call with a cost', async () => {
    const r = await handleParse({ text }, { ownerId: owner, ipHash: 'a' }, { db: db!, model: mockModel(), modelId: 'gemini-4-hydrogen' });
    expect(r.status).toBe(200);
    if (r.status !== 200) return;
    expect(r.body.fit.score).toBe(10);
    const [row] = await db!.select().from(jobs).where(eq(jobs.id, r.body.id));
    expect(row?.ownerId).toBe(owner);
    const calls = await db!.select().from(llmCalls);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.ok).toBe(true);
    expect(Number(calls[0]?.costUsd)).toBeCloseTo((900 * 1.5 + 250 * 7.5) / 1e6, 8);
  });

  it('rejects short posts with 400 before touching the model', async () => {
    const m = mockModel();
    const r = await handleParse({ text: 'too short' }, { ownerId: owner, ipHash: 'a' }, { db: db!, model: m, modelId: 'mock' });
    expect(r.status).toBe(400);
    expect(m.doGenerateCalls).toHaveLength(0);
  });

  it('schema failure returns 422, logs a failed call, saves no job', async () => {
    const r = await handleParse({ text }, { ownerId: owner, ipHash: 'a' }, { db: db!, model: failing('not json', 'stop', 5), modelId: 'mock' });
    expect(r.status).toBe(422);
    expect(await db!.select().from(jobs)).toHaveLength(0);
    const [call] = await db!.select().from(llmCalls);
    expect(call?.ok).toBe(false);
    expect(call?.error).toMatch(/^schema/);
  });

  it('truncation returns 422, logs the burnt tokens and their cost, saves no job', async () => {
    const r = await handleParse({ text }, { ownerId: owner, ipHash: 'a' }, { db: db!, model: failing('{"title":"De', 'length', 16000), modelId: 'gemini-4-hydrogen' });
    expect(r.status).toBe(422);
    expect(await db!.select().from(jobs)).toHaveLength(0);
    const [call] = await db!.select().from(llmCalls);
    expect(call?.error).toMatch(/^truncated/);
    expect(call?.outputTokens).toBe(16000);
    expect(Number(call?.costUsd)).toBeCloseTo((900 * 1.5 + 16000 * 7.5) / 1e6, 8);
  });

  it('11th request from one IP in the window gets 429 with Retry-After, and the model is not called', async () => {
    const m = mockModel();
    const deps = { db: db!, model: m, modelId: 'mock', now: () => 1_000 };
    for (let i = 0; i < 10; i++) expect((await handleParse({ text }, { ownerId: owner, ipHash: 'same' }, deps)).status).toBe(200);
    const r = await handleParse({ text }, { ownerId: owner, ipHash: 'same' }, deps);
    expect(r.status).toBe(429);
    if (r.status === 429) expect(r.retryAfterSec).toBeGreaterThan(0);
    expect(m.doGenerateCalls).toHaveLength(10);
  });
});
