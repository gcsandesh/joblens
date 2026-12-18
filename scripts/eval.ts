import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { estimateCostUsd } from '../src/lib/cost';
import { getModel } from '../src/lib/model';
import { parseJob, thinkingLevel } from '../src/lib/parse';
import { scoreCase, summarise, type CaseResult, type Fixture } from '../evals/score';

const dir = join(import.meta.dirname, '..', 'evals');
const fixtures: Fixture[] = readdirSync(join(dir, 'fixtures'))
  .filter((f) => f.endsWith('.json'))
  .sort()
  .map((f) => JSON.parse(readFileSync(join(dir, 'fixtures', f), 'utf8')) as Fixture);

const { model, modelId } = getModel();
const thinking = thinkingLevel();
const cases: CaseResult[] = [];
const costs: number[] = [];
let failures = 0;
let truncated = 0;

for (const fx of fixtures) {
  const r = await parseJob(fx.text, model, { timeoutMs: 60_000, thinking });
  if (!r.ok) {
    failures++;
    if (r.error.kind === 'truncated') truncated++;
    console.log(`x ${fx.id}: ${r.error.kind} ${r.error.message}`);
  } else {
    const c = scoreCase(fx, r.job);
    cases.push(c);
    const cost = estimateCostUsd(modelId, r.usage);
    if (cost !== null) costs.push(cost);
    console.log(`${c.score === 1 ? 'ok' : '..'} ${fx.id}: ${(c.score * 100).toFixed(0)}%${c.missed.length ? ` missed ${c.missed.join(', ')}` : ''}`);
  }
  if (modelId !== 'mock') await new Promise((res) => setTimeout(res, 4000)); // stay under free tier requests per minute
}

const report = summarise(cases, { modelId, thinking, failures, truncated, costs });

// Every run is kept under runs/<model>-<level>.json, so the three README rows never overwrite each other.
// latest.json (the /evals page) only moves for real, non-mock runs of the default model and level,
// or when you pass PUBLISH=1.
const runsDir = join(dir, 'results', 'runs');
mkdirSync(runsDir, { recursive: true });
const tag = `${modelId}-${thinking}${modelId === 'mock' ? '.mock' : ''}`;
writeFileSync(join(runsDir, `${tag}.json`), JSON.stringify(report, null, 2) + '\n');
const isDefault = modelId === 'gemini-4-hydrogen' && thinking === 'low';
if (modelId !== 'mock' && (isDefault || process.env.PUBLISH === '1')) {
  writeFileSync(join(dir, 'results', 'latest.json'), JSON.stringify(report, null, 2) + '\n');
}
console.log(`\n${modelId} at ${thinking}: overall ${(report.overall * 100).toFixed(1)}% on ${report.n} posts, ${failures} failures (${truncated} truncated) -> runs/${tag}.json`);
console.table(Object.fromEntries(Object.entries(report.fieldAccuracy).map(([k, v]) => [k, `${(v! * 100).toFixed(0)}%`])));
