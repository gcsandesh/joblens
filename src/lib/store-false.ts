// Adds top-level store:false to generateContent and streamGenerateContent bodies.
// Leaves embeddings, files and anything that already sets store untouched.
export function withStoreFalse(baseFetch: typeof fetch = fetch): typeof fetch {
  return async (url, init) => {
    const u = String(url);
    if (typeof init?.body === 'string' && /:(stream)?[gG]enerateContent/.test(u)) {
      const body = JSON.parse(init.body) as Record<string, unknown>;
      if (body.store === undefined) body.store = false;
      init = { ...init, body: JSON.stringify(body) };
    }
    return baseFetch(url, init);
  };
}
