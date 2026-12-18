'use client';

import { useEffect, useState } from 'react';
import type { Fit } from '@/lib/fit';
import { MAX_CV_BYTES, MAX_POST_CHARS, MIN_POST_CHARS, STATUSES, type Job, type Profile, type Status } from '@/lib/schemas';

type Row = { id: string; parsed: Job; fit: Fit; status: Status; profileOverride: Profile | null; createdAt: string };
type ParseOk = { id: string; job: Job; fit: Fit; usage: { inputTokens: number; outputTokens: number }; costUsd: number | null };

const EMPTY: Profile = { skills: [], years: null, eligibleRegions: ['Worldwide'] };
const list = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);

// Profiles from v2 lived in localStorage. Offer them once as a starting draft.
function legacyProfile(): Profile | null {
  try {
    const raw = localStorage.getItem('jl_profile');
    return raw ? (JSON.parse(raw) as Profile) : null;
  } catch {
    return null;
  }
}

async function readError(res: Response): Promise<string> {
  const body = await res.json().catch(() => ({}));
  const wait = res.headers.get('retry-after');
  return `${(body as { error?: string }).error ?? 'Something went wrong'}${wait ? ` (try again in ${wait}s)` : ''}`;
}

export default function Home() {
  const [saved, setSaved] = useState<Profile | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [text, setText] = useState('');
  const [result, setResult] = useState<ParseOk | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);

  useEffect(() => {
    void (async () => {
      const res = await fetch('/api/profile');
      if (res.ok) setSaved(((await res.json()) as { profile: Profile | null }).profile);
      setLoaded(true);
      void refresh();
    })();
  }, []);

  async function refresh() {
    const res = await fetch('/api/jobs');
    if (res.ok) setRows((await res.json()) as Row[]);
  }

  async function parse() {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch('/api/parse', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) });
      if (!res.ok) return setError(await readError(res));
      setResult((await res.json()) as ParseOk);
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

  async function setOverride(id: string, override: Profile | null): Promise<string | null> {
    const res = await fetch(`/api/jobs/${id}/profile`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ override }) });
    if (!res.ok) return readError(res);
    const body = (await res.json()) as { fit: Fit; profileOverride: Profile | null };
    setRows((rs) => rs.map((r) => (r.id === id ? { ...r, fit: body.fit, profileOverride: body.profileOverride } : r)));
    setResult((cur) => (cur && cur.id === id ? { ...cur, fit: body.fit } : cur));
    return null;
  }

  const len = text.trim().length;
  if (!loaded) return <p className="muted">Loading...</p>;

  return (
    <>
      <ProfileCard
        saved={saved}
        onSaved={(p) => {
          setSaved(p);
          void refresh();
        }}
      />

      <h1>Paste a job post</h1>
      <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste the full job description here" maxLength={MAX_POST_CHARS} />
      <div className="row" style={{ justifyContent: 'space-between', marginTop: 8 }}>
        <span className="muted">
          {len} / {MAX_POST_CHARS} characters{len > 0 && len < MIN_POST_CHARS ? `, need at least ${MIN_POST_CHARS}` : ''}
        </span>
        <button onClick={parse} disabled={busy || !saved || len < MIN_POST_CHARS} title={saved ? undefined : 'Save your profile first'}>
          {busy ? 'Reading...' : 'Parse and score'}
        </button>
      </div>
      {!saved && <p className="muted">Save your profile above first, so the score is about you.</p>}
      {error && <p className="error">{error}</p>}

      {result && saved && (
        <ResultCard
          r={result}
          base={rows.find((x) => x.id === result.id)?.profileOverride ?? saved}
          custom={!!rows.find((x) => x.id === result.id)?.profileOverride}
          onOverride={(o) => setOverride(result.id, o)}
        />
      )}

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
              <TrackerRow key={r.id} r={r} saved={saved} onStatus={(s) => setStatus(r.id, s)} onOverride={(o) => setOverride(r.id, o)} />
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

function ProfileCard({ saved, onSaved }: { saved: Profile | null; onSaved: (p: Profile) => void }) {
  const [draft, setDraft] = useState<Profile>(saved ?? EMPTY);
  const [source, setSource] = useState<'manual' | 'cv'>('manual');
  const [open, setOpen] = useState(!saved);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [reading, setReading] = useState(false);

  useEffect(() => {
    if (!saved) {
      const old = legacyProfile();
      if (old) {
        setDraft(old);
        setMsg('Loaded the profile this browser used before. Check it and save.');
      }
    }
  }, [saved]);

  async function fromCv(file: File | undefined) {
    if (!file) return;
    setErr(null);
    setMsg(null);
    if (file.size > MAX_CV_BYTES) return setErr('PDF is over 3 MB');
    setReading(true);
    try {
      const form = new FormData();
      form.append('cv', file);
      const res = await fetch('/api/profile/cv', { method: 'POST', body: form });
      if (!res.ok) return setErr(await readError(res));
      const { draft: d } = (await res.json()) as { draft: Profile };
      setDraft(d);
      setSource('cv');
      setMsg('Filled from your CV. Check it, especially the regions you can work for, then save.');
    } catch {
      setErr('Network error');
    } finally {
      setReading(false);
    }
  }

  async function save() {
    setErr(null);
    const res = await fetch('/api/profile', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ profile: draft, source }) });
    if (!res.ok) return setErr(await readError(res));
    const body = (await res.json()) as { profile: Profile; rescored: number };
    onSaved(body.profile);
    setMsg(body.rescored > 0 ? `Saved. Rescored ${body.rescored} saved job${body.rescored === 1 ? '' : 's'}.` : 'Saved.');
    setSource('manual');
    setOpen(false);
  }

  return (
    <details className="card" open={open} onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
      <summary>
        {saved ? `Your profile: ${saved.skills.slice(0, 6).join(', ')}${saved.skills.length > 6 ? '...' : ''}` : 'Set up your profile first'}
      </summary>
      <div className="row" style={{ marginTop: 12 }}>
        <label className="button-like">
          {reading ? 'Reading CV...' : 'Fill from CV (PDF)'}
          <input type="file" accept="application/pdf" hidden disabled={reading} onChange={(e) => void fromCv(e.target.files?.[0])} />
        </label>
        <span className="muted">Read once to fill the form, never stored. On this free demo Google may use it to improve its models, so remove your phone and address first.</span>
      </div>
      <ProfileFields value={draft} onChange={setDraft} />
      {msg && <p className="muted">{msg}</p>}
      {err && <p className="error">{err}</p>}
      <div className="row" style={{ marginTop: 8 }}>
        <button onClick={save} disabled={draft.skills.length === 0}>Save profile</button>
        {saved && <span className="muted">Saving rescores every saved job that has no custom profile.</span>}
      </div>
    </details>
  );
}

function ProfileFields({ value, onChange }: { value: Profile; onChange: (p: Profile) => void }) {
  return (
    <>
      <label className="muted">Skills, comma separated</label>
      <input defaultValue={value.skills.join(', ')} key={`s${value.skills.join()}`} onBlur={(e) => onChange({ ...value, skills: list(e.target.value) })} />
      <label className="muted">Years of experience</label>
      <input type="number" min={0} max={50} defaultValue={value.years ?? ''} key={`y${value.years}`} onBlur={(e) => onChange({ ...value, years: e.target.value === '' ? null : Number(e.target.value) })} />
      <label className="muted">Regions you can work for, comma separated (for example Worldwide, Asia, APAC, Nepal)</label>
      <input defaultValue={value.eligibleRegions.join(', ')} key={`r${value.eligibleRegions.join()}`} onBlur={(e) => onChange({ ...value, eligibleRegions: list(e.target.value) })} />
    </>
  );
}

// Edit the profile for one job only. The saved profile is not touched.
function OverrideEditor({ base, custom, onApply }: { base: Profile; custom: boolean; onApply: (o: Profile | null) => Promise<string | null> }) {
  const [draft, setDraft] = useState<Profile>(base);
  const [err, setErr] = useState<string | null>(null);
  return (
    <details className="sub">
      <summary>{custom ? 'Custom profile for this job (edit)' : 'Adjust profile for this job only'}</summary>
      <ProfileFields value={draft} onChange={setDraft} />
      {err && <p className="error">{err}</p>}
      <div className="row" style={{ marginTop: 8 }}>
        <button onClick={async () => setErr(await onApply(draft))}>Rescore this job</button>
        {custom && (
          <button className="secondary" onClick={async () => setErr(await onApply(null))}>
            Use my saved profile
          </button>
        )}
      </div>
    </details>
  );
}

function TrackerRow({ r, saved, onStatus, onOverride }: { r: Row; saved: Profile | null; onStatus: (s: Status) => void; onOverride: (o: Profile | null) => Promise<string | null> }) {
  return (
    <tr>
      <td>
        {r.fit.score}
        {r.profileOverride && <div className="chip">custom</div>}
      </td>
      <td>
        {r.parsed.title}
        <div className="muted">{r.parsed.company ?? 'Company not named'}</div>
        {saved && <OverrideEditor key={JSON.stringify(r.profileOverride)} base={r.profileOverride ?? saved} custom={!!r.profileOverride} onApply={onOverride} />}
      </td>
      <td>{r.parsed.remote}</td>
      <td>
        <select value={r.status} onChange={(e) => onStatus(e.target.value as Status)}>
          {STATUSES.map((s) => <option key={s}>{s}</option>)}
        </select>
      </td>
    </tr>
  );
}

function ResultCard({ r, base, custom, onOverride }: { r: ParseOk; base: Profile; custom: boolean; onOverride: (o: Profile | null) => Promise<string | null> }) {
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
      <OverrideEditor key={JSON.stringify(base) + String(custom)} base={base} custom={custom} onApply={onOverride} />
      <p className="muted">
        {r.usage.inputTokens} in / {r.usage.outputTokens} out tokens
        {r.costUsd !== null ? `, about $${r.costUsd.toFixed(4)} on the paid tier` : ''}
      </p>
    </div>
  );
}
