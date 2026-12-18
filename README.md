# JobLens

Paste a job post, get structured data, an honest fit score and a tracker, with a public eval scorecard.
The LLM extracts, code decides: Gemini only turns the post into typed JSON, the fit score is plain TypeScript.

## Run

```bash
npm install
cp .env.example .env                      # set JOBLENS_MOCK=1 to work without a key
docker run -d --name jl-pg -e POSTGRES_USER=joblens -e POSTGRES_PASSWORD=joblens -e POSTGRES_DB=joblens -p 5432:5432 postgres:16
npm run db:migrate
npm run dev
DATABASE_URL=postgres://joblens:joblens@localhost:5432/joblens npm test
npm run leakcheck                         # before every push
```

## Eval (needs a Gemini key)

```bash
npm run eval                                                     # Hydrogen, low  -> also updates latest.json
THINKING_LEVEL=medium npm run eval                               # Hydrogen, medium
CHAT_MODEL=gemini-3.8-flash THINKING_LEVEL=medium npm run eval   # old default, comparison row
```

Each run is saved to `evals/results/runs/<model>-<level>.json`.
