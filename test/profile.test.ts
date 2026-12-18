import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { makeDb } from '@/db/client';
import { jobs, llmCalls, profiles } from '@/db/schema';
import { cannedCv, mockModel } from '@/lib/mock-model';
import type { Job, Profile } from '@/lib/schemas';
import { draftProfile, handleCv, isPdf } from '@/server/handle-cv';
import { handleParse } from '@/server/handle-parse';
import { getSavedProfile, saveProfile, setJobOverride } from '@/server/profile';

// Pure helpers first, then integration tests against a real Postgres (skipped without DATABASE_URL).

const pdf = (extra = 2000) => new Uint8Array([...new TextEncoder().encode('%PDF-1.7\n'), ...new Uint8Array(extra)]);

describe('cv helpers', () => {
  it('draft profile adds Asia and APAC for Nepal, dedupes skills, rounds years', () => {
    const p = draftProfile({ skills: ['React', 'react', ' TypeScript ', ''], years: 2.6, country: 'Nepal' });
    expect(p).toEqual({ skills: ['React', 'TypeScript'], years: 3, eligibleRegions: ['Worldwide', 'Nepal', 'Asia', 'APAC'] });
  });
  it('draft profile with no country keeps only Worldwide', () => {
    expect(draftProfile({ skills: [], years: null, country: null }).eligibleRegions).toEqual(['Worldwide']);
  });
  it('only accepts real PDFs by magic bytes', () => {
    expect(isPdf(pdf())).toBe(true);
    expect(isPdf(new TextEncoder().encode('<html>not a pdf</html>'))).toBe(false);
  });
});

const url = process.env.DATABASE_URL;
const db = url ? makeDb(url) : undefined;
const d = db ? describe : describe.skip;

const me: Profile = { skills: ['React', 'TypeScript', 'Node.js', 'PostgreSQL'], years: 3, eligibleRegions: ['Worldwide', 'Asia'] };
const text = 'A real looking job post. '.repeat(20);
const owner = '22222222-2222-4222-8222-222222222222';
const stranger = '33333333-3333-4333-8333-333333333333';
const deps = () => ({ db: db!, model: mockModel(), modelId: 'mock' });

d('profiles (postgres)', () => {
  beforeEach(async () => {
    await db!.execute(sql`truncate jobs, llm_calls, rate_limits, profiles restart identity cascade`);
  });
  afterAll(async () => {
    await db!.$client.end();
  });

  it('parsing before a profile is saved returns 409 and never calls the model', async () => {
    const m = mockModel();
    const r = await handleParse({ text }, { ownerId: owner, ipHash: 'a' }, { db: db!, model: m, modelId: 'mock' });
    expect(r.status).toBe(409);
    expect(m.doGenerateCalls).toHaveLength(0);
  });

  it('saves and reads back a profile per owner, and a second save overwrites', async () => {
    expect((await saveProfile(db!, owner, { profile: me })).status).toBe(200);
    await saveProfile(db!, owner, { profile: { ...me, years: 4 }, source: 'cv' });
    expect((await getSavedProfile(db!, owner))?.years).toBe(4);
    expect(await getSavedProfile(db!, stranger)).toBeNull();
    const [row] = await db!.select().from(profiles).where(eq(profiles.ownerId, owner));
    expect(row?.source).toBe('cv');
  });

  it('rejects a bad profile with 400', async () => {
    expect((await saveProfile(db!, owner, { profile: { skills: 'React' } })).status).toBe(400);
  });

  it('parse uses the saved profile and stores no override', async () => {
    await saveProfile(db!, owner, { profile: me });
    const r = await handleParse({ text }, { ownerId: owner, ipHash: 'a' }, deps());
    expect(r.status).toBe(200);
    if (r.status !== 200) return;
    expect(r.body.fit.score).toBe(10);
    const [row] = await db!.select().from(jobs).where(eq(jobs.id, r.body.id));
    expect(row?.profileOverride).toBeNull();
  });

  it('a one-off override scores that job only and is stored on it', async () => {
    await saveProfile(db!, owner, { profile: me });
    const override = { ...me, skills: ['React'] };
    const r = await handleParse({ text, override }, { ownerId: owner, ipHash: 'a' }, deps());
    expect(r.status).toBe(200);
    if (r.status !== 200) return;
    expect(r.body.fit.score).toBe(2.5); // 1 of 4 stack items
    const [row] = await db!.select().from(jobs).where(eq(jobs.id, r.body.id));
    expect(row?.profileOverride?.skills).toEqual(['React']);
    expect((await getSavedProfile(db!, owner))?.skills).toEqual(me.skills);
  });

  it('saving a new profile rescores jobs without an override and leaves overridden ones alone', async () => {
    await saveProfile(db!, owner, { profile: me });
    const plain = await handleParse({ text }, { ownerId: owner, ipHash: 'a' }, deps());
    const custom = await handleParse({ text, override: { ...me, skills: ['React'] } }, { ownerId: owner, ipHash: 'a' }, deps());
    if (plain.status !== 200 || custom.status !== 200) throw new Error('setup failed');

    const res = await saveProfile(db!, owner, { profile: { ...me, skills: ['React', 'TypeScript'] } });
    expect(res.status === 200 && res.body.rescored).toBe(1);
    const [p] = await db!.select().from(jobs).where(eq(jobs.id, plain.body.id));
    const [c] = await db!.select().from(jobs).where(eq(jobs.id, custom.body.id));
    expect(p?.fit.score).toBe(5);
    expect(c?.fit.score).toBe(2.5);
  });

  it('setJobOverride rescores one job, null resets it to the saved profile, other owners get 404', async () => {
    await saveProfile(db!, owner, { profile: me });
    const r = await handleParse({ text }, { ownerId: owner, ipHash: 'a' }, deps());
    if (r.status !== 200) throw new Error('setup failed');

    const set = await setJobOverride(db!, owner, r.body.id, { override: { ...me, skills: ['React', 'TypeScript'] } });
    expect(set.status === 200 && set.body.fit.score).toBe(5);
    const reset = await setJobOverride(db!, owner, r.body.id, { override: null });
    expect(reset.status === 200 && reset.body.fit.score).toBe(10);
    const [row] = await db!.select().from(jobs).where(eq(jobs.id, r.body.id));
    expect(row?.profileOverride).toBeNull();

    expect((await setJobOverride(db!, stranger, r.body.id, { override: me })).status).toBe(404);
    expect((await setJobOverride(db!, owner, r.body.id, { override: { skills: 1 } })).status).toBe(400);
  });

  it('a stranger cannot see or rescore your profile through parse', async () => {
    await saveProfile(db!, owner, { profile: me });
    const r = await handleParse({ text }, { ownerId: stranger, ipHash: 'b' }, deps());
    expect(r.status).toBe(409);
  });

  it('CV upload returns a draft, logs the call, and saves nothing', async () => {
    const r = await handleCv(pdf(), { ipHash: 'cv1' }, { db: db!, model: mockModel(cannedCv), modelId: 'mock' });
    expect(r.status).toBe(200);
    if (r.status !== 200) return;
    expect(r.body.draft.skills).toContain('Next.js');
    expect(r.body.draft.eligibleRegions).toEqual(['Worldwide', 'Nepal', 'Asia', 'APAC']);
    expect(await db!.select().from(profiles)).toHaveLength(0);
    const [call] = await db!.select().from(llmCalls);
    expect(call?.ok).toBe(true);
  });

  it('CV upload refuses non-PDFs, empty and oversized files without calling the model', async () => {
    const m = mockModel(cannedCv);
    const dep = { db: db!, model: m, modelId: 'mock' };
    expect((await handleCv(new TextEncoder().encode('hello there'), { ipHash: 'x' }, dep)).status).toBe(400);
    expect((await handleCv(null, { ipHash: 'x' }, dep)).status).toBe(400);
    expect((await handleCv(pdf(3 * 1024 * 1024), { ipHash: 'x' }, dep)).status).toBe(413);
    expect(m.doGenerateCalls).toHaveLength(0);
  });

  it('4th CV upload from one IP in an hour gets 429', async () => {
    const m = mockModel(cannedCv);
    const dep = { db: db!, model: m, modelId: 'mock', now: () => 5_000 };
    for (let i = 0; i < 3; i++) expect((await handleCv(pdf(), { ipHash: 'same' }, dep)).status).toBe(200);
    expect((await handleCv(pdf(), { ipHash: 'same' }, dep)).status).toBe(429);
    expect(m.doGenerateCalls).toHaveLength(3);
  });

  it('a CV whose model output breaks the schema returns 422 and logs a failed call', async () => {
    const bad = mockModel({ nope: true } as unknown as Job);
    const r = await handleCv(pdf(), { ipHash: 'z' }, { db: db!, model: bad, modelId: 'mock' });
    expect(r.status).toBe(422);
    const [call] = await db!.select().from(llmCalls);
    expect(call?.ok).toBe(false);
  });
});
