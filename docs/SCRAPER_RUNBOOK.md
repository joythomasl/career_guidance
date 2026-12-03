# Nightly scraper

The scheduled feeder collects a bounded LeetCode programming batch and a rotating theory batch, normalizes their source material, and submits each record to the Hono backend. The backend stores source metadata, deduplicates stable external IDs, and creates a PostgreSQL-backed `PipelineJob` in the same transaction as each staged question. The backend worker claims jobs atomically, renews leases while processing, retries interrupted jobs with bounded backoff, and recovers pending records after restart. An accepted response means **queued**, not approved or ready for use.

The worker currently runs inside the Hono service process. It is safe for multiple API instances to poll because each job claim is conditional and uses a lease token. A separate worker deployment can be introduced later without changing the persisted job shape.

## Configure

Set these GitHub Actions secrets on the repository:

- `FEEDER_API_URL`: the HTTPS origin of the Hono backend, without `/api/ingest` or another path.
- `SCRAPER_API_TOKEN`: a random token with at least 32 characters.

Set the same token as `SCRAPER_API_TOKEN` in the backend service. `INGEST_TOKEN` is accepted as a compatibility alias. The scraper token is separate from admin account sessions, `JWT_SECRET`, `EXECUTOR_TOKEN`, and all Groq credentials. Never put provider credentials in the scraper environment.

Apply the additive Prisma schema change before enabling the workflow. This checkout has no prior migration history, so synchronize its existing schema with:

```powershell
cd backend
npx prisma db push
npx prisma generate
```

## Run manually

From the repository root, with `FEEDER_API_URL` and `SCRAPER_API_TOKEN` in the environment:

```powershell
python -m pip install -r scraper/requirements.txt
python scraper/nightly_feeder.py 10 8
```

The first argument is the LeetCode limit; the second is the theory limit. The feeder checks `/health`, performs an authenticated empty-payload probe (expected HTTP 400), and then submits records to `/api/ingest`. Remote API origins must use HTTPS. Local `http://localhost:3000` is allowed for development.

The GitHub Actions schedule runs at 18:30 UTC (00:00 India time). Manual dispatch accepts custom limits. The workflow uses the latest default-branch version, so the workflow and secrets must be available there before scheduled runs begin.

Source-site layouts and access policies can change. A run with no collected records or any failed submission exits nonzero; review only the sanitized source and HTTP status in its logs. No direct database fallback is used.
