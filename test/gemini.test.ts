// The real @ai-sdk/google provider against a fake fetch: no key, no network.
// Proves the merged 23 Nov model swap and 28 Nov store wrapper behave together.
import { describe, expect, it } from 'vitest';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { parseJob } from '@/lib/parse';
import { withStoreFalse } from '@/lib/store-false';

const JOB = { title: 'Dev', company: null, seniority: 'mid', remote: 'worldwide', regions: [], stack: ['React'], salary: null, redFlags: [] };

type Captured = { url: string; body: Record<string, any> };
function fakeGemini(parts: unknown[], finishReason: string, thoughts: number, out: number, seen: Captured[]): typeof fetch {
  return (async (url: string | URL | Request, init?: RequestInit) => {
    seen.push({ url: String(url), body: JSON.parse(String(init?.body)) });
    return new Response(
      JSON.stringify({
        candidates: [{ content: { role: 'model', parts }, finishReason }],
        usageMetadata: { promptTokenCount: 900, candidatesTokenCount: out, thoughtsTokenCount: thoughts, totalTokenCount: 900 + out + thoughts },
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  }) as typeof fetch;
}
const hydrogen = (f: typeof fetch, wrap = true) =>
  createGoogleGenerativeAI({ apiKey: 'test', fetch: wrap ? withStoreFalse(f) : f })('gemini-4-hydrogen');
const post = 'x'.repeat(300);

describe('Hydrogen request shape', () => {
  it('sends low thinking, a 16k cap, no temperature, and top-level store:false', async () => {
    const seen: Captured[] = [];
    const r = await parseJob(post, hydrogen(fakeGemini([{ text: JSON.stringify(JOB) }], 'STOP', 300, 40, seen)));
    expect(r.ok).toBe(true);
    const body = seen[0]!.body;
    expect(seen[0]!.url).toMatch(/gemini-4-hydrogen:generateContent/);
    expect(body.generationConfig.thinkingConfig).toEqual({ thinkingLevel: 'low' });
    expect(body.generationConfig.maxOutputTokens).toBe(16000);
    expect('temperature' in body.generationConfig).toBe(false);
    expect(body.store).toBe(false);
    expect('store' in body.generationConfig).toBe(false);
    expect(body.generationConfig.responseJsonSchema ?? body.generationConfig.responseSchema).toBeTruthy();
  });
  it('passes the thinking level through when the eval asks for medium', async () => {
    const seen: Captured[] = [];
    await parseJob(post, hydrogen(fakeGemini([{ text: JSON.stringify(JOB) }], 'STOP', 300, 40, seen)), { thinking: 'medium' });
    expect(seen[0]!.body.generationConfig.thinkingConfig).toEqual({ thinkingLevel: 'medium' });
  });
  it('without the wrapper, store is not sent (the gap the wrapper closes)', async () => {
    const seen: Captured[] = [];
    await parseJob(post, hydrogen(fakeGemini([{ text: JSON.stringify(JOB) }], 'STOP', 300, 40, seen), false));
    expect('store' in seen[0]!.body).toBe(false);
  });
  it('counts thinking tokens as output, so cost.ts bills them', async () => {
    const r = await parseJob(post, hydrogen(fakeGemini([{ text: JSON.stringify(JOB) }], 'STOP', 300, 40, [])));
    expect(r.ok && r.usage.outputTokens).toBe(340);
  });
});

describe('truncation', () => {
  it('empty answer after thinking used the budget is truncated, not upstream', async () => {
    const r = await parseJob(post, hydrogen(fakeGemini([], 'MAX_TOKENS', 16000, 0, [])));
    expect(!r.ok && r.error.kind).toBe('truncated');
  });
  it('JSON cut mid-way is truncated and keeps usage', async () => {
    const r = await parseJob(post, hydrogen(fakeGemini([{ text: '{"title":"De' }], 'MAX_TOKENS', 15990, 10, [])));
    expect(!r.ok && r.error.kind).toBe('truncated');
    expect(!r.ok && r.error.kind === 'truncated' && r.error.usage?.outputTokens).toBe(16000);
  });
  it('valid JSON with the wrong shape is still a schema failure', async () => {
    const r = await parseJob(post, hydrogen(fakeGemini([{ text: '{"title":42}' }], 'STOP', 100, 5, [])));
    expect(!r.ok && r.error.kind).toBe('schema');
  });
});

describe('store wrapper', () => {
  it('leaves non-generateContent bodies and explicit store values alone', async () => {
    const seen: string[] = [];
    const base = (async (_u: unknown, init?: RequestInit) => {
      seen.push(String(init?.body));
      return new Response('{}');
    }) as typeof fetch;
    const f = withStoreFalse(base);
    await f('https://x/v1beta/models/text-embedding:embedContent', { method: 'POST', body: '{"a":1}' });
    await f('https://x/v1beta/models/m:generateContent', { method: 'POST', body: '{"store":true}' });
    await f('https://x/v1beta/models/m:streamGenerateContent?alt=sse', { method: 'POST', body: '{}' });
    expect(seen).toEqual(['{"a":1}', '{"store":true}', '{"store":false}']);
  });
});
