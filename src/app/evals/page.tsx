import latest from '../../../evals/results/latest.json';
import type { EvalReport } from '../../../evals/score';

export const metadata = { title: 'JobLens evals' };

export default function EvalsPage() {
  const report = latest as EvalReport | { status: 'no-run-yet' };
  if ('status' in report) {
    return (
      <>
        <h1>Evals</h1>
        <p className="muted">No real eval run published yet. Run <code>npm run eval</code> with a Gemini key and commit <code>evals/results/latest.json</code>.</p>
      </>
    );
  }
  return (
    <>
      <h1>Evals</h1>
      <p>
        On {report.n} hand-labelled job posts, <strong>{report.modelId}</strong> at <strong>{report.thinking}</strong> thinking got{' '}
        <strong>{(report.overall * 100).toFixed(1)}%</strong> of fields right.
      </p>
      <p className="muted">
        Run on {report.ranAt.slice(0, 10)}. Schema failures: {report.failures - report.truncated}. Truncated: {report.truncated}. Average cost per parse on the paid tier:{' '}
        {report.avgCostUsd === null ? 'n/a' : `$${report.avgCostUsd.toFixed(5)}`}.
      </p>
      <table>
        <thead><tr><th>Field</th><th>Accuracy</th></tr></thead>
        <tbody>
          {Object.entries(report.fieldAccuracy).map(([field, acc]) => (
            <tr key={field}><td>{field}</td><td>{(acc * 100).toFixed(0)}%</td></tr>
          ))}
        </tbody>
      </table>
      <h2>Per post</h2>
      <table>
        <thead><tr><th>Case</th><th>Score</th><th>Missed</th></tr></thead>
        <tbody>
          {report.cases.map((c) => (
            <tr key={c.id}><td>{c.id}</td><td>{(c.score * 100).toFixed(0)}%</td><td className="muted">{c.missed.join(', ') || '-'}</td></tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
