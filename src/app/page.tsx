'use client';

import { useEffect, useState } from 'react';
import type { Fit } from '@/lib/fit';
import { MAX_POST_CHARS, MIN_POST_CHARS, STATUSES, type Job, type Profile, type Status } from '@/lib/schemas';

type Row = { id: string; parsed: Job; fit: Fit; status: Status; createdAt: string };
type ParseOk = { id: string; job: Job; fit: Fit; usage: { inputTokens: number; outputTokens: number }; costUsd: number | null };

const DEFAULT_PROFILE: Profile = {
  skills: ['React', 'TypeScript', 'Node.js', 'Express', 'MongoDB', 'Next.js'],
  years: null,
  eligibleRegions: ['Worldwide', 'Asia', 'APAC', 'Nepal'],
};

const list = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);

function loadProfile(): Profile {
  try {
    const raw = localStorage.getItem('jl_profile');
    return raw ? (JSON.parse(raw) as Profile) : DEFAULT_PROFILE;
  } catch {
    return DEFAULT_PROFILE;
  }
}

export default function Home() {
  const [text, setText] = useState('');
  const [profile, setProfile] = useState<Profile>(DEFAULT_PROFILE);
  const [result, setResult] = useState<ParseOk | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);

  useEffect(() => {
    setProfile(loadProfile());
    void refresh();
  }, []);

  function saveProfile(p: Profile) {
    setProfile(p);
    try {
      localStorage.setItem('jl_profile', JSON.stringify(p));
    } catch {
      /* private window, keep it in memory */
    }
  }

  async function refresh() {
    const res = await fetch('/api/jobs');
    if (res.ok) setRows((await res.json()) as Row[]);
  }

  async function parse() {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch('/api/parse', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, profile }) });
      const body = await res.json();
      if (!res.ok) {
        const wait = res.headers.get('retry-after');
        setError(`${body.error ?? 'Something went wrong'}${wait ? ` (try again in ${wait}s)` : ''}`);
        return;
      }
      setResult(body as ParseOk);
      void refresh();
    } catch {
      setError('Network error');
    } finally {
      setBusy(false);
    }
  }

  async function setStatus(id: string, status: Status) {
    setRows((rs) => rs.map((r) => (r.id === id ? { ...r, status } : r)));
    await fetch(`/api/jobs/${id}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ status }) });
  }

  const len = text.trim().length;

  return (
    <>
      <h1>Paste a job post</h1>
      <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste the full job description here" maxLength={MAX_POST_CHARS} />
      <div className="row" style={{ justifyContent: 'space-between', marginTop: 8 }}>
        <span className="muted">
          {len} / {MAX_POST_CHARS} characters{len > 0 && len < MIN_POST_CHARS ? `, need at least ${MIN_POST_CHARS}` : ''}
        </span>
        <button onClick={parse} disabled={busy || len < MIN_POST_CHARS}>
          {busy ? 'Reading...' : 'Parse and score'}
        </button>
      </div>
      {error && <p className="error">{error}</p>}

      <details className="card">
        <summary>Your profile (saved in this browser only)</summary>
        <label className="muted">Skills, comma separated</label>
        <input defaultValue={profile.skills.join(', ')} key={`s${profile.skills.join()}`} onBlur={(e) => saveProfile({ ...profile, skills: list(e.target.value) })} />
        <label className="muted">Years of experience</label>
        <input type="number" min={0} defaultValue={profile.years ?? ''} key={`y${profile.years}`} onBlur={(e) => saveProfile({ ...profile, years: e.target.value === '' ? null : Number(e.target.value) })} />
        <label className="muted">Regions you can work for, comma separated</label>
        <input defaultValue={profile.eligibleRegions.join(', ')} key={`r${profile.eligibleRegions.join()}`} onBlur={(e) => saveProfile({ ...profile, eligibleRegions: list(e.target.value) })} />
      </details>

      {result && <ResultCard r={result} />}

      <h2>Tracker</h2>
      {rows.length === 0 ? (
        <p className="muted">Nothing saved yet. Every parse lands here.</p>
      ) : (
        <table>
          <thead>
            <tr><th>Fit</th><th>Role</th><th>Remote</th><th>Status</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>{r.fit.score}</td>
                <td>{r.parsed.title}<div className="muted">{r.parsed.company ?? 'Company not named'}</div></td>
                <td>{r.parsed.remote}</td>
                <td>
                  <select value={r.status} onChange={(e) => setStatus(r.id, e.target.value as Status)}>
                    {STATUSES.map((s) => <option key={s}>{s}</option>)}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

function ResultCard({ r }: { r: ParseOk }) {
  const { job, fit } = r;
  return (
    <div className="card">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div>
          <strong>{job.title}</strong>
          <div className="muted">{job.company ?? 'Company not named'} · {job.seniority} · {job.remote}{job.regions.length ? ` (${job.regions.join(', ')})` : ''}</div>
        </div>
        <div className="score">{fit.score}<span className="muted">/10</span></div>
      </div>
      <p>{fit.matched.map((s) => <span key={s} className="chip ok">{s}</span>)}{fit.missing.map((s) => <span key={s} className="chip">{s}</span>)}</p>
      {fit.blockers.map((b) => <p key={b} className="error">Blocker: {b}</p>)}
      {[...fit.notes, ...job.redFlags.map((f) => `Red flag: ${f}`)].map((n) => <p key={n} className="muted">{n}</p>)}
      <p className="muted">Salary: {job.salary ?? 'not stated'}</p>
      <p className="muted">
        {r.usage.inputTokens} in / {r.usage.outputTokens} out tokens
        {r.costUsd !== null ? `, about $${r.costUsd.toFixed(4)} on the paid tier` : ''}
      </p>
    </div>
  );
}
