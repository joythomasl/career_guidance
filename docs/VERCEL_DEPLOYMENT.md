# Hackathon deployment plan

This deployment uses Vercel for the Vite frontend, Render for the Node/Hono account API and FastAPI placement API, and Supabase for PostgreSQL and interview screenshot storage. The executor is optional and should remain disabled unless it is deployed on a dedicated Linux host with Docker and gVisor.

## Service map

| Service | Host | Browser path |
| --- | --- | --- |
| React/Vite frontend | Vercel | `/` |
| Node/Hono account API | Render Web Service, Dockerfile `backend/Dockerfile` | `/account/*` |
| FastAPI placement API | Render Web Service, Python | `/placement/*` |
| PostgreSQL and private image storage | Supabase | Server-side only |
| Isolated code executor | Dedicated gVisor host, optional | Backend-to-executor only |

The Vercel paths proxy API requests through the frontend origin so the browser can use the existing HttpOnly login cookies without relying on cross-site cookies.

## 1. Deploy the account API to Render

Create a Render Web Service connected to this repository. Use the repository root as the build context and `backend/Dockerfile` as the Dockerfile path. Set the health check path to `/health`.

Add these environment variables in Render. Use the Supabase **Connect** panel for the database strings; do not type pooler hosts or usernames by hand.

```text
NODE_ENV=production
DATABASE_URL=<Supabase runtime PostgreSQL URI>
DIRECT_URL=<Supabase migration PostgreSQL URI>
JWT_SECRET=<random secret, at least 32 characters>
CORS_ORIGINS=https://<your-vercel-site>.vercel.app
GROQ_API_KEY=<authorized Groq project key>
GROQ_REQUESTS_PER_MINUTE=20
SUPABASE_URL=https://<project-ref>.supabase.co
SUPABASE_SERVICE_ROLE_KEY=<server-only Supabase secret key>
INTERVIEW_UPLOAD_BUCKET=interview-submissions
```

Keep the Supabase service key and Groq key in Render secrets. Never add either to a `VITE_` variable or frontend file. Create a **private** Supabase Storage bucket named `interview-submissions` for student screenshots. The backend returns signed, expiring links for review.

For a long-running Render service on IPv4, Supabase's session pooler is generally the compatible runtime connection. Use the connection string copied from the Supabase dashboard. Use an appropriate direct/session connection for migrations. If the Node service is moved to serverless hosting, use Supabase transaction pooling as documented for serverless clients and adjust Prisma's pool settings accordingly.

## 2. Deploy the placement API to Render

Create another Render Web Service from the same repository, using the repository root as its working directory.

Build command:

```sh
pip install -r backend/requirements.txt
```

Start command:

```sh
uvicorn backend.main:app --host 0.0.0.0 --port $PORT
```

Configure:

```text
JOBWAY_ENV=production
JOBWAY_CORS_ORIGINS=https://<your-vercel-site>.vercel.app
JOBWAY_TRUSTED_HOSTS=<your-placement-service>.onrender.com
JOBWAY_ENABLE_PIPELINE_SCHEDULER=0
```

Set `JOBWAY_EXECUTOR_URL` and `JOBWAY_EXECUTOR_TOKEN` only if a secured executor is available. Otherwise, leave execution unconfigured; the placement API is designed to report execution as unavailable rather than run untrusted code itself.

## 3. Configure the Vercel proxy destinations

After creating both Render services, copy their public hostnames from the Render dashboard. In `frontend/vercel.json`, replace:

```text
https://your-account-api.onrender.com
https://your-placement-api.onrender.com
```

with the two actual Render service origins. Keep the `/account/:path*` and `/placement/:path*` rewrites before the final `/(.*) -> /index.html` rewrite. The account rewrite strips `/account` before forwarding; the placement rewrite strips `/placement`.

Then set these Vercel **Production** environment variables for the frontend project:

```text
VITE_API_BASE=/account
VITE_PLACEMENT_API=/placement
```

Vercel project settings:

- Root Directory: `frontend`
- Build command: `npm run build`
- Output directory: `dist`
- Framework preset: Vite

Deploy the frontend again after changing rewrite destinations or environment variables. Add the final Vercel origin to both Render services' CORS settings and redeploy those services if necessary.

## 4. Apply database migrations and initialize records

Before sending traffic to the APIs:

1. Export a Supabase backup and verify it is stored somewhere outside the project.
2. From `backend/`, run `npx prisma migrate status` against the intended Supabase project.
3. Apply pending committed migrations with `npx prisma migrate deploy`. Do not use `prisma db push` as a substitute for reviewing production migrations.
4. Confirm the migration status is current.
5. Check that required role/skill data and questions are present. Run seed/import commands only for missing records, after reviewing what they change.
6. Create or verify the admin login against this same database using the one-time `npm run create-admin` bootstrap procedure. Supply its password privately; do not commit it.

The Vercel-only Python bundle instructions previously documented here are removed. `scripts/prepare_vercel_api.py` expects `api/index.py`, which is not present in the repository. This plan deploys FastAPI on Render instead.

## 5. Decide on code execution separately

The executor starts per-submission Docker containers using the gVisor `runsc` runtime, Docker resource limits, and network isolation. It needs a dedicated Linux Docker host and should not be exposed as a public, unauthenticated execution API. Do not deploy it as an ordinary free web service. For the hackathon demo, leave it disabled unless a dedicated secured host has been configured and verified.

On a dedicated host, build the sandbox image from `executor/Dockerfile`, install and register gVisor, configure a random `EXECUTOR_TOKEN` of at least 32 characters, and make the executor reachable only by the backend through a private connection or restricted TLS proxy. Put `EXECUTOR_URL` and `EXECUTOR_TOKEN` in the backend's secret environment. Never send either secret to the frontend.

## 6. Verify before sharing the site

Check both Render `/health` endpoints and then verify these flows on the Vercel production URL:

- Refresh a nested SPA route such as `/practice` or `/profile`.
- Student signup, login, logout, and session restore.
- Admin login, question review, and user list.
- Role roadmap, company readiness, job description preparation, and question loading.
- Interview submission, AI formalization, and screenshot upload/review.
- Expected behavior when code execution is disabled.

Inspect browser network errors and Render logs for CORS, cookie, database, and storage failures. Free Render services sleep after inactivity, so allow for a cold start during a demo. Supabase Free projects can pause after low database activity and do not include automatic downloadable backups; plan manual exports and resume the project before a presentation.

## Free-tier trade-offs

This setup is suitable for a small demonstration, not a reliability guarantee. Expect cold starts from free Render services and possible inactivity pausing for Supabase Free. Vercel Hobby is intended for personal, non-commercial projects; confirm that the plan terms fit your event and usage. Keep an eye on provider quotas and have a manual backup of the database.
