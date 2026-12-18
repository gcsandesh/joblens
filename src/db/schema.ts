import { sql } from 'drizzle-orm';
import { bigint, boolean, integer, jsonb, numeric, pgTable, primaryKey, text, timestamp, uuid, index } from 'drizzle-orm/pg-core';
import type { Job, Profile } from '@/lib/schemas';
import type { Fit } from '@/lib/fit';

export const jobs = pgTable(
  'jobs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ownerId: text('owner_id').notNull(), // anonymous cookie id in v1
    rawText: text('raw_text').notNull(),
    parsed: jsonb('parsed').$type<Job>().notNull(),
    fit: jsonb('fit').$type<Fit>().notNull(),
    // Set when the user tweaked their profile for this one job. Null means the saved profile applies.
    profileOverride: jsonb('profile_override').$type<Profile>(),
    status: text('status', { enum: ['saved', 'applied', 'interview', 'rejected'] }).notNull().default('saved'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('jobs_owner_created_idx').on(t.ownerId, t.createdAt.desc())],
);

export const llmCalls = pgTable('llm_calls', {
  id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
  jobId: uuid('job_id').references(() => jobs.id, { onDelete: 'set null' }),
  model: text('model').notNull(),
  inputTokens: integer('input_tokens').notNull().default(0),
  outputTokens: integer('output_tokens').notNull().default(0),
  costUsd: numeric('cost_usd', { precision: 12, scale: 8 }),
  ok: boolean('ok').notNull(),
  error: text('error'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().default(sql`now()`),
});

// Fixed window counters. One row per (key, window). The upsert in rate-limit.ts is atomic,
// so 30 parallel requests can never sneak past a limit of 10 (same lesson as the oversell drill).
export const rateLimits = pgTable(
  'rate_limits',
  {
    key: text('key').notNull(),
    window: bigint('window', { mode: 'number' }).notNull(),
    count: integer('count').notNull(),
  },
  (t) => [primaryKey({ columns: [t.key, t.window] })],
);

// One saved profile per owner (the anonymous cookie id until there is a login).
// Every new parse scores against it unless the job has its own override.
export const profiles = pgTable('profiles', {
  ownerId: text('owner_id').primaryKey(),
  profile: jsonb('profile').$type<Profile>().notNull(),
  source: text('source', { enum: ['manual', 'cv'] }).notNull().default('manual'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});
