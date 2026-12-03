# Vercel deployment

Job Way uses separate Vercel projects for the public Vite frontend and the FastAPI placement service.

## Placement API

Prepare a minimal deployment bundle that excludes the private solution and hidden-test bank:

```powershell
python scripts/prepare_vercel_api.py
cd .deploy/jobway-api
vercel link --project jobway-api
```

Configure these production variables in Vercel:

```text
JOBWAY_ENV=production
JOBWAY_SESSION_SECRET=<at least 32 random characters>
JOBWAY_CORS_ORIGINS=https://your-frontend.vercel.app
JOBWAY_TRUSTED_HOSTS=*.vercel.app
JOBWAY_ENABLE_PIPELINE_SCHEDULER=0
```

Deploy with `vercel --prod`. The service uses a signed HttpOnly cookie for anonymous roadmap progress, so it remains durable across serverless instances without writing to Vercel's filesystem.

The public-only deployment returns HTTP 503 from code-execution endpoints. Execution requires the isolated executor below and a private test bank supplied only to the trusted placement API. Configure `JOBWAY_EXECUTOR_URL` and `JOBWAY_EXECUTOR_TOKEN` on that API. Public Run cases come from the bundled examples and Submit uses the private bank.

## Frontend

Set the placement API URL on the frontend project:

```text
VITE_PLACEMENT_API=https://your-placement-api.vercel.app
```

Deploy from `frontend/` with `vercel --prod`.

## Account service

The Hono service exports its application for Vercel and requires PostgreSQL. Configure a pooled `DATABASE_URL`, a direct `DIRECT_URL`, a random `JWT_SECRET`, and explicit `CORS_ORIGINS`. For verified grading, set `EXECUTOR_URL` and `EXECUTOR_TOKEN` on the account service as well.

Configure `GROQ_API_KEY` only as a backend secret. The backend shares Groq calls through a PostgreSQL-backed per-minute request cap (`GROQ_REQUESTS_PER_MINUTE`, default `20`) and retries rate-limit or temporary server errors (`GROQ_MAX_RETRIES`, default `2`), honoring Groq's `Retry-After` header. Set the request cap at or below the lowest RPM quota among the models you use; token quotas can still require retries. Groq quotas are project/organization scoped, so rotating API keys does not add quota. Keep one authorized project key in the backend secret store rather than rotating keys to work around provider limits.

Apply the additive schema update to an existing database before switching traffic to the new app. Run this from `backend/` against the intended direct connection.

```sh
npx prisma db execute --schema prisma/schema.prisma --file prisma/security-hardening.sql
npx prisma generate
```

The repository uses `npx prisma db push` to initialize an empty development database. Run either the upgrade or schema initialization as appropriate for the target database. After upgrading, existing accounts sign in again. Historical submission verdicts stay in PostgreSQL and appear as unverified until regraded. Existing published questions require review before account grading is available.

For serverless hosting, schedule deletion of expired rows from `AccountSession` and `RateLimitBucket` through the database scheduler. The long-running Hono process performs that cleanup hourly.

Programming question approval requires the faculty service token and JSON fields `reviewedExpectedOutputs: true` and `stagedUpdatedAt` matching the reviewed staged record's `updatedAt`. Independently confirm all ten expected outputs before sending that acknowledgment.

## Isolated executor

Run one executor service per dedicated Linux worker host. Install Docker and register the gVisor `runsc` runtime, then verify that the host supports CPU, memory, swap, and PID cgroup limits. Use a dedicated Docker daemon for the executor. The trusted service needs access to that daemon. Individual submission containers receive no socket, host volumes, backend credentials, or network access.

From the repository root on the worker host:

```sh
docker build --target sandbox -t jobway-sandbox:local executor
cd executor
npm ci --omit=dev --ignore-scripts
NODE_ENV=production npm start
```

Supply `EXECUTOR_TOKEN` through the worker host's secret configuration. The service binds to loopback by default. Reach it through a private transport such as a TLS reverse proxy with restricted callers. Set `EXECUTOR_SANDBOX_IMAGE` to a prebuilt trusted local image when using a different tag. CPU, memory, PID, disk, output, wall time, and concurrent job limits apply on the worker. Without a usable isolation runtime the executor returns HTTP 503.

Run `npm run test:integration` in `executor/` against the configured worker to verify it before routing traffic. The default `npm test` uses an injected runner and can check admission controls without Docker.

[gVisor Docker setup](https://gvisor.dev/docs/user_guide/quick_start/docker/)
