import type { Usage } from './parse';

// USD per 1M tokens, paid tier, thinking billed as output. Sources: Google's Gemini pricing page and
// the 3.8 Flash and Hydrogen "what's new" pages. 3.8 Flash's intro price ends 31 Dec 2026.
// Update this table when Google's pricing page changes.
type Price = { from: string; input: number; output: number };
const PRICES: Record<string, Price[]> = {
  'gemini-3.8-flash': [
    { from: '2026-01-01', input: 0.75, output: 3.75 },
    { from: '2027-01-01', input: 1.5, output: 7.5 },
  ],
  'gemini-4-hydrogen': [{ from: '2026-11-12', input: 1.5, output: 7.5 }],
};

// What this call would cost on the paid tier. On the free tier you pay nothing, but the number
// is what you quote in the README and in interviews ("about $0.002 per parse").
export function estimateCostUsd(modelId: string, usage: Usage, at: Date = new Date()): number | null {
  const table = PRICES[modelId];
  if (!table) return null;
  const day = at.toISOString().slice(0, 10);
  const price = [...table].reverse().find((p) => p.from <= day);
  if (!price) return null;
  return (usage.inputTokens * price.input + usage.outputTokens * price.output) / 1_000_000;
}
