import { MockLanguageModelV4 } from 'ai/test';
import type { CvExtract, Job } from './schemas';

const canned: Job = {
  title: 'Full-stack Engineer (mock)',
  company: 'Mock Co',
  seniority: 'mid',
  remote: 'worldwide',
  regions: [],
  stack: ['React', 'TypeScript', 'Node.js', 'PostgreSQL'],
  salary: null,
  redFlags: [],
};

// Returns the same JSON for every post. For UI work and pipeline tests only, never for eval numbers.
export function mockModel(job: Job | CvExtract = canned, tokens = { input: 900, output: 250 }) {
  return new MockLanguageModelV4({
    modelId: 'mock',
    doGenerate: async () => ({
      content: [{ type: 'text', text: JSON.stringify(job) }],
      finishReason: { unified: 'stop', raw: undefined },
      usage: {
        inputTokens: { total: tokens.input, noCache: tokens.input, cacheRead: undefined, cacheWrite: undefined },
        outputTokens: { total: tokens.output, text: tokens.output, reasoning: undefined },
      },
      warnings: [],
    }),
  });
}

export const cannedCv: CvExtract = { skills: ['React', 'TypeScript', 'Node.js', 'MongoDB', 'Next.js'], years: 3, country: 'Nepal' };
