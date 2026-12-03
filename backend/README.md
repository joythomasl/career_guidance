# career_guidance backend

[Project overview](../README.md) · [Frontend guide](../frontend/README.md)

This directory contains two independent services. Start FastAPI for career discovery and roadmap practice. Add the TypeScript service when working on database-backed features.

## Placement API

Follow the [environment setup](../README.md#run-locally). Run Python commands from the repository root with the virtual environment active so Python can import both backend and pipeline.

~~~sh
python -m uvicorn backend.main:app --reload --port 8000
python -m unittest discover -s tests
~~~

Run tests in a separate terminal. Explore request schemas in [Swagger UI](http://127.0.0.1:8000/docs) during development.

| GET endpoint | Purpose |
| --- | --- |
| /health | Check service availability |
| /api/career/quiz | Load Career Compass scenarios |
| /api/workflows/roles | List available roles |
| /api/workflows/role/backend_swe | Inspect an example roadmap |
| /api/companies | Browse company profiles |
| /api/questions | Retrieve practice questions |

[Career Compass](career_compass.py) evaluates quiz responses. The [workflow engine](workflow_engine.py) selects questions by phase, role and topic. The [company predictor](company_predictor.py) estimates readiness from practice data.

The default development configuration accepts localhost and 127.0.0.1 on frontend port 5173. If Vite switches ports, restart it on 5173 or configure the allowed origins using the [deployment guide](../docs/VERCEL_DEPLOYMENT.md).

## Optional Hono service

Run the following inside backend. Configure PostgreSQL before applying migrations. Use DATABASE_URL for application access, DIRECT_URL for migrations, JWT_SECRET for signing and CORS_ORIGINS for allowed clients. Supply GROQ_API_KEY only for features that call Groq.

~~~sh
npm ci
npx prisma generate
npm test
~~~

For a configured development database, review the [Prisma files](prisma/) and confirm the target database before running migrations.

~~~sh
npx prisma migrate deploy
npm run dev
~~~

The Node tests cover XML generation and embeddings. They run separately from the Python suite.

## Deployment boundaries

Keep database credentials and AI keys on the server. Publish only public question data. Deploy the [executor](../executor/) separately when submissions require private tests. See the [deployment guide](../docs/VERCEL_DEPLOYMENT.md) for service configuration.
