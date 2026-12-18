import { and, eq, isNull } from 'drizzle-orm';
import type { DB } from '@/db/client';
import { jobs, profiles } from '@/db/schema';
import { scoreFit, type Fit } from '@/lib/fit';
import { JobOverrideSchema, SaveProfileSchema, type Profile } from '@/lib/schemas';

export async function getSavedProfile(db: DB, ownerId: string): Promise<Profile | null> {
  const [row] = await db.select({ profile: profiles.profile }).from(profiles).where(eq(profiles.ownerId, ownerId));
  return row?.profile ?? null;
}

export type SaveProfileResult =
  | { status: 200; body: { profile: Profile; rescored: number } }
  | { status: 400; body: { error: string; detail?: unknown } };

// Saving the profile also rescores every saved job that has no override of its own.
// The fit score is plain TypeScript, so this is free and instant: no model calls.
export async function saveProfile(db: DB, ownerId: string, input: unknown): Promise<SaveProfileResult> {
  const req = SaveProfileSchema.safeParse(input);
  if (!req.success) return { status: 400, body: { error: 'Invalid profile', detail: req.error.issues } };
  const { profile, source } = req.data;

  const rescored = await db.transaction(async (tx) => {
    await tx
      .insert(profiles)
      .values({ ownerId, profile, source })
      .onConflictDoUpdate({ target: profiles.ownerId, set: { profile, source, updatedAt: new Date() } });
    const rows = await tx
      .select({ id: jobs.id, parsed: jobs.parsed })
      .from(jobs)
      .where(and(eq(jobs.ownerId, ownerId), isNull(jobs.profileOverride)));
    for (const r of rows) {
      await tx.update(jobs).set({ fit: scoreFit(r.parsed, profile) }).where(eq(jobs.id, r.id));
    }
    return rows.length;
  });

  return { status: 200, body: { profile, rescored } };
}

export type JobOverrideResult =
  | { status: 200; body: { id: string; fit: Fit; profileOverride: Profile | null } }
  | { status: 400 | 404 | 409; body: { error: string; detail?: unknown } };

// Tweak the profile for one job (or pass null to go back to the saved profile) and rescore it.
// The owner check is in the WHERE clause, so another browser's job id finds nothing.
export async function setJobOverride(db: DB, ownerId: string, jobId: string, input: unknown): Promise<JobOverrideResult> {
  const req = JobOverrideSchema.safeParse(input);
  if (!req.success) return { status: 400, body: { error: 'Invalid override', detail: req.error.issues } };

  const [row] = await db
    .select({ parsed: jobs.parsed })
    .from(jobs)
    .where(and(eq(jobs.id, jobId), eq(jobs.ownerId, ownerId)));
  if (!row) return { status: 404, body: { error: 'Not found' } };

  const override = req.data.override;
  const effective = override ?? (await getSavedProfile(db, ownerId));
  if (!effective) return { status: 409, body: { error: 'Save your profile first' } };

  const fit = scoreFit(row.parsed, effective);
  await db.update(jobs).set({ fit, profileOverride: override }).where(and(eq(jobs.id, jobId), eq(jobs.ownerId, ownerId)));
  return { status: 200, body: { id: jobId, fit, profileOverride: override } };
}
