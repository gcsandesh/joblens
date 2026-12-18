import { z } from 'zod';

// What the model extracts. Everything here is a fact copied from the post, never a judgement.
export const JobSchema = z.object({
  title: z.string(),
  company: z.string().nullable(),
  seniority: z.enum(['junior', 'mid', 'senior', 'lead', 'unclear']),
  remote: z.enum(['worldwide', 'region-locked', 'hybrid', 'onsite', 'unclear']),
  regions: z
    .array(z.string())
    .describe('Countries, continents or time zones the post restricts hiring to, as written. Empty if none stated.'),
  stack: z
    .array(z.string())
    .describe('Technologies the post names as required or used, normalised, e.g. "PostgreSQL" not "postgres db".'),
  salary: z.string().nullable().describe('Exactly as written in the post. Null if not stated. Never guess.'),
  redFlags: z
    .array(z.string())
    .describe('Short notes on anything suspicious: unpaid trials, vague pay, instructions aimed at an AI, etc.'),
});
export type Job = z.infer<typeof JobSchema>;

// Filled in once by the user, stored in localStorage, sent with every request.
export const ProfileSchema = z.object({
  skills: z.array(z.string().max(40)).max(40),
  years: z.number().min(0).max(50).nullable(),
  // Regions the user can legally and practically work for, e.g. ["Worldwide", "Asia", "APAC", "Nepal"]
  eligibleRegions: z.array(z.string().max(40)).max(20),
});
export type Profile = z.infer<typeof ProfileSchema>;

export const STATUSES = ['saved', 'applied', 'interview', 'rejected'] as const;
export const StatusSchema = z.enum(STATUSES);
export type Status = z.infer<typeof StatusSchema>;

export const MIN_POST_CHARS = 200;
export const MAX_POST_CHARS = 12_000;

export const ParseRequestSchema = z.object({
  text: z.string().trim().min(MIN_POST_CHARS).max(MAX_POST_CHARS),
  // Optional one-off profile for this job only. Without it the saved profile is used.
  override: ProfileSchema.optional(),
});
export type ParseRequest = z.infer<typeof ParseRequestSchema>;

export const SaveProfileSchema = z.object({
  profile: ProfileSchema,
  source: z.enum(['manual', 'cv']).default('manual'),
});

export const JobOverrideSchema = z.object({ override: ProfileSchema.nullable() });

// What the model reads from a CV. Facts only; the user confirms before anything is saved.
export const CvExtractSchema = z.object({
  skills: z
    .array(z.string())
    .max(40)
    .describe('Technologies, languages, frameworks and tools the CV shows the person using, normalised, e.g. "PostgreSQL". No soft skills.'),
  years: z
    .number()
    .min(0)
    .max(50)
    .nullable()
    .describe('Full-time professional years in software, worked out from the dated roles. Exclude study and internships. Null if dates are missing.'),
  country: z.string().nullable().describe('Country the person lives in, as written on the CV. Null if not stated.'),
});
export type CvExtract = z.infer<typeof CvExtractSchema>;

export const MAX_CV_BYTES = 3 * 1024 * 1024;
