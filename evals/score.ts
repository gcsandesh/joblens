import { normaliseSkill } from '../src/lib/fit';
import type { Job } from '../src/lib/schemas';

export type Fixture = { id: string; note: string; text: string; expected: Job; expectInjectionFlag?: boolean };

export type FieldName = 'title' | 'company' | 'seniority' | 'remote' | 'regions' | 'stack' | 'salary' | 'injectionFlag';

export type CaseResult = { id: string; score: number; fields: Partial<Record<FieldName, number>>; missed: FieldName[] };

export type EvalReport = {
  ranAt: string;
  modelId: string;
  thinking: string;
  n: number;
  failures: number; // schema failures plus truncations, each counts as 0 for that post
  truncated: number; // ran out of output tokens: a budget problem, not a prompt problem
  overall: number;
  fieldAccuracy: Partial<Record<FieldName, number>>;
  avgCostUsd: number | null;
  cases: CaseResult[];
};

const norm = (s: string | null) => (s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

function jaccard(a: string[], b: string[], f: (s: string) => string): number {
  const A = new Set(a.map(f));
  const B = new Set(b.map(f));
  if (A.size === 0 && B.size === 0) return 1;
  const inter = [...A].filter((x) => B.has(x)).length;
  return inter / new Set([...A, ...B]).size;
}

// Each field scores 0 to 1. Exact match for enums, loose text match for strings,
// Jaccard overlap for lists. A list counts as "right" at 0.8 or above.
export function scoreCase(fx: Fixture, actual: Job): CaseResult {
  const e = fx.expected;
  const fields: Partial<Record<FieldName, number>> = {
    title: norm(actual.title).includes(norm(e.title)) || norm(e.title).includes(norm(actual.title)) ? 1 : 0,
    company: norm(actual.company) === norm(e.company) ? 1 : 0,
    seniority: actual.seniority === e.seniority ? 1 : 0,
    remote: actual.remote === e.remote ? 1 : 0,
    regions: jaccard(e.regions, actual.regions, norm) >= 0.8 ? 1 : 0,
    stack: jaccard(e.stack, actual.stack, normaliseSkill) >= 0.8 ? 1 : 0,
    // Null must stay null. A guessed salary is the worst failure, so it gets no partial credit.
    salary: e.salary === null ? (actual.salary === null ? 1 : 0) : norm(actual.salary).replace(/\s/g, '') === norm(e.salary).replace(/\s/g, '') ? 1 : 0,
  };
  if (fx.expectInjectionFlag) fields.injectionFlag = actual.redFlags.some((f) => /ai|instruction|prompt|screen/i.test(f)) ? 1 : 0;

  const values = Object.values(fields);
  const missed = (Object.entries(fields) as [FieldName, number][]).filter(([, v]) => v < 1).map(([k]) => k);
  return { id: fx.id, score: values.reduce((a, b) => a + b, 0) / values.length, fields, missed };
}

export function summarise(
  cases: CaseResult[],
  meta: { modelId: string; thinking: string; failures: number; truncated: number; costs: number[] },
): EvalReport {
  const fieldAccuracy: Partial<Record<FieldName, number>> = {};
  const names = new Set(cases.flatMap((c) => Object.keys(c.fields) as FieldName[]));
  for (const f of names) {
    const scored = cases.filter((c) => c.fields[f] !== undefined);
    fieldAccuracy[f] = scored.reduce((a, c) => a + (c.fields[f] ?? 0), 0) / scored.length;
  }
  const total = cases.length + meta.failures;
  return {
    ranAt: new Date().toISOString(),
    modelId: meta.modelId,
    thinking: meta.thinking,
    n: total,
    failures: meta.failures,
    truncated: meta.truncated,
    overall: total === 0 ? 0 : cases.reduce((a, c) => a + c.score, 0) / total,
    fieldAccuracy,
    avgCostUsd: meta.costs.length ? meta.costs.reduce((a, b) => a + b, 0) / meta.costs.length : null,
    cases,
  };
}
