# JobLens

Paste a job post, get structured data, an honest fit score and a tracker, with a public eval scorecard.
The LLM extracts, code decides: Gemini only turns the post into typed JSON, the fit score is plain TypeScript.

## What it does

- **Profile, saved once.** Skills, years and the regions you can work for are stored per browser (an anonymous cookie id until there is a login). Every parse scores against it. Saving a new profile rescores your saved jobs for free, since scoring is plain code.
- **Fill it from your CV.** Upload a PDF, Gemini reads skills, years and country into a draft, you check it and save. The file is read once and never stored.
- **Per-job tweaks.** Change the profile for one job only (say, count a skill you are learning). That job gets a custom score; the saved profile stays the same. One click goes back to the saved profile.
- **Tracker** with saved / applied / interview / rejected.
- **Eval scorecard** at `/evals`.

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

## Deploy on Vercel

1. Import the repo in Vercel (works with a private repo).
2. Storage tab: add a Neon Postgres database. It sets `DATABASE_URL` (pooled) and `DATABASE_URL_UNPOOLED` for you.
3. Settings, Environment Variables: `GOOGLE_GENERATIVE_AI_API_KEY`, `IP_HASH_SALT` (any long random string), optionally `CHAT_MODEL` and `THINKING_LEVEL`.
4. Create the tables once from your machine: `npx vercel env pull .env && npm run db:migrate`.
5. Redeploy. Rate limits: 10 parses per visitor per 10 minutes, 200 a day in total, 3 CV reads per visitor per hour, 50 a day.
