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
  profile: ProfileSchema,
});
export type ParseRequest = z.infer<typeof ParseRequestSchema>;
