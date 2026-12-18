import { createGoogleGenerativeAI } from '@ai-sdk/google';
import type { LanguageModel } from 'ai';
import { cannedCv, mockModel } from './mock-model';
import { withStoreFalse } from './store-false';

// Hydrogen is Google's recommended upgrade from 3.8 Flash and costs the same on paid from 1 Jan.
// 3.8 Flash stays as the eval comparison: CHAT_MODEL=gemini-3.8-flash npm run eval
export const MODEL_ID = process.env.CHAT_MODEL ?? 'gemini-4-hydrogen';

// New paid-tier projects (after 26 Oct 2026) store generateContent requests by default.
// @ai-sdk/google has no store option for normal calls yet, so the fetch wrapper adds store:false.
// Harmless on the free tier. Set GEMINI_STORE=1 to turn the wrapper off.
const google = createGoogleGenerativeAI(process.env.GEMINI_STORE === '1' ? {} : { fetch: withStoreFalse() });

// One place decides which model the app talks to. JOBLENS_MOCK=1 swaps in a canned model
// so you can build the UI without a key and without burning free tier quota.
export function getModel(task: 'job' | 'cv' = 'job'): { model: LanguageModel; modelId: string } {
  if (process.env.JOBLENS_MOCK === '1') return { model: task === 'cv' ? mockModel(cannedCv) : mockModel(), modelId: 'mock' };
  return { model: google(MODEL_ID), modelId: MODEL_ID };
}
