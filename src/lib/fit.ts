import type { Job, Profile } from './schemas';

// The LLM extracts, code decides. The fit score is plain TypeScript so it is free, instant,
// testable, and a prompt injection line in a post cannot talk its way to a 10.

const ALIASES: Record<string, string> = {
  node: 'nodejs',
  'node.js': 'nodejs',
  postgres: 'postgresql',
  pg: 'postgresql',
  ts: 'typescript',
  js: 'javascript',
  mongo: 'mongodb',
  next: 'nextjs',
  'next.js': 'nextjs',
  'react.js': 'react',
  reactjs: 'react',
  'express.js': 'express',
  expressjs: 'express',
  nest: 'nestjs',
  'nest.js': 'nestjs',
};

export function normaliseSkill(s: string): string {
  const lower = s.trim().toLowerCase();
  const aliased = ALIASES[lower] ?? lower;
  return ALIASES[aliased.replace(/[\s.]/g, '')] ?? aliased.replace(/[\s.]/g, '');
}

export type Fit = {
  score: number; // 0 to 10, in steps of 0.5
  matched: string[];
  missing: string[];
  blockers: string[];
  notes: string[];
};

const BLOCKER_CAP = 3;

function regionAllowed(job: Job, profile: Profile): boolean {
  const mine = profile.eligibleRegions.map((r) => r.toLowerCase());
  return job.regions.some((r) => {
    const theirs = r.toLowerCase();
    return mine.some((m) => theirs.includes(m) || m.includes(theirs));
  });
}

export function scoreFit(job: Job, profile: Profile): Fit {
  const mySkills = new Set(profile.skills.map(normaliseSkill));
  const matched = job.stack.filter((s) => mySkills.has(normaliseSkill(s)));
  const missing = job.stack.filter((s) => !mySkills.has(normaliseSkill(s)));
  const blockers: string[] = [];
  const notes: string[] = [];

  let score = job.stack.length === 0 ? 5 : (10 * matched.length) / job.stack.length;
  if (job.stack.length === 0) notes.push('No stack listed, skill match unknown');

  if (job.remote === 'onsite' || job.remote === 'hybrid') blockers.push(`Not remote (${job.remote})`);
  if (job.remote === 'region-locked' && !regionAllowed(job, profile)) {
    blockers.push(`Region locked to ${job.regions.join(', ') || 'an unstated region'}`);
  }
  if (job.remote === 'unclear') notes.push('Remote policy unclear, check before applying');

  if ((job.seniority === 'senior' || job.seniority === 'lead') && profile.years !== null && profile.years < 5) {
    score -= 2;
    notes.push(`${job.seniority} role, you listed ${profile.years} years`);
  }
  if (job.salary === null) notes.push('No salary in the post');

  score -= Math.min(job.redFlags.length, 2);
  if (blockers.length > 0) score = Math.min(score, BLOCKER_CAP);

  score = Math.round(Math.max(0, Math.min(10, score)) * 2) / 2;
  return { score, matched, missing, blockers, notes };
}
