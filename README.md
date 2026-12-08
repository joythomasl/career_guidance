<div align="center">

# Career Guide

### Choose a direction. Build relevant skills. Practise with purpose.

A career preparation platform for students and early-career developers. Explore software roles, create a roadmap, practise interview questions, and track preparation for company interviews.

[Open the live app](https://frontend-g3s7.vercel.app/) · [Get started locally](#run-locally) · [Deployment guide](docs/VERCEL_DEPLOYMENT.md) · [Report an issue](https://github.com/joythomasl/career_guidance/issues)

![React](https://img.shields.io/badge/React-18-149ECA?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-Frontend-3178C6?logo=typescript&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-Placement_API-009688?logo=fastapi&logoColor=white)
![Hono](https://img.shields.io/badge/Hono-Account_API-E36002?logo=hono&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-Frontend_build-646CFF?logo=vite&logoColor=white)

</div>

---

## What you can do

- **Explore roles:** browse a broad software role catalogue and use the career quiz to find possible directions.
- **Build a preparation plan:** follow role roadmaps or submit a job description for structured preparation guidance.
- **Practise DSA questions:** browse by topic and difficulty, write code in the practice workspace, and save progress to your account.
- **Check company readiness:** review company-tagged questions and see how your preparation aligns with available evidence.
- **Share interview questions:** submit questions and screenshots from interviews. AI can help formalize submissions; new questions are staged for admin review before entering the shared bank.
- **Track your profile:** view what you are preparing and what you have covered in the preparation graph and progress chart.
- **Review skill maps:** role maps use curated O*NET and ESCO occupational data alongside the app's interview-practice curriculum. They describe broad role skills, not guaranteed requirements for a particular employer.
- **See Guider Pro:** inspect the planned subscription features and pricing preview. Payment processing is not enabled.

## Live services

| Service | URL |
| --- | --- |
| Career Guide web app | [frontend-g3s7.vercel.app](https://frontend-g3s7.vercel.app/) |
| Account API health | [career-guidance-17ga.onrender.com/health](https://career-guidance-17ga.onrender.com/health) |
| Placement API health | [career-guidance-1-t9c7.onrender.com/health](https://career-guidance-1-t9c7.onrender.com/health) |

The public frontend sends `/account/*` and `/placement/*` requests through Vercel rewrites to the corresponding Render services. The Vercel build uses `VITE_API_BASE=/account` and `VITE_PLACEMENT_API=/placement`; the rewrite destinations are maintained in [`frontend/vercel.json`](frontend/vercel.json).

## Architecture

```mermaid
flowchart LR
    Student[Student or admin] --> Web[React + TypeScript + Vite]
    Web -->|/account/*| Account[Node.js + Hono API]
    Web -->|/placement/*| Placement[FastAPI placement API]
    Account -->|Prisma| DB[(Supabase PostgreSQL)]
    Account -->|Private screenshots| Storage[Supabase Storage]
    Account -->|Question formalization| AI[Groq API]
    Placement --> Catalog[Role, company and practice data]
    Executor[Optional isolated code executor] -.-> Placement
```

The frontend is hosted on Vercel. The Hono account service and FastAPI placement service are separate Render web services. Supabase provides PostgreSQL and private interview screenshot storage. Code execution is an optional service and is not available unless a dedicated, secured executor is configured.

## Run locally

### Requirements

- Git
- Node.js 22.12 or later and npm
- Python 3.11 or 3.12
- A PostgreSQL database for persistent accounts, moderation, and user progress

The frontend and bundled catalogue can be explored without configuring AI or the code executor. Account features need the Node API and database; AI formalization also needs a backend-only Groq key.

### 1. Configure the account API

In PowerShell from the repository root:

```powershell
Copy-Item backend/.env.example backend/.env
cd backend
npm ci
```

Edit `backend/.env` with the PostgreSQL connection values for `DATABASE_URL` and `DIRECT_URL`, a random `JWT_SECRET` (at least 32 characters), and any optional AI or screenshot-storage credentials. Apply the committed Prisma migrations to the intended database before using account features:

```powershell
npx prisma migrate deploy
npm run dev
```

The account API listens on port `3000` by default. Keep this terminal open.

### 2. Start the frontend and placement API

In another terminal, from the repository root:

```powershell
cd frontend
npm ci
npm run dev
```

This starts Vite and, when Python is installed, the FastAPI placement API. Open the local URL printed by Vite (usually **http://localhost:5173**). The placement API health check is **http://127.0.0.1:8000/health** and its development API docs are at **http://127.0.0.1:8000/docs**.

On macOS or Linux, the same npm commands apply. Copy the env file with `cp backend/.env.example backend/.env` from the repository root.

## Repository map

| Path | Purpose |
| --- | --- |
| [`frontend/`](frontend/) | React app, navigation, pages, styles, and bundled public content. |
| [`backend/src/`](backend/src/) | Hono account API, auth, admin review, AI processing, and database-backed features. |
| [`backend/main.py`](backend/main.py) | FastAPI placement API. |
| [`backend/prisma/`](backend/prisma/) | Prisma schema, migrations, seeders, and catalog importers. |
| [`executor/`](executor/) | Optional isolated code execution service. |
| [`scraper/`](scraper/) and [`pipeline/`](pipeline/) | Content collection and processing tools. |
| [`docs/`](docs/) | Deployment, architecture, database, skill map, and content runbooks. |

## Configuration and security

- Frontend build variables: `VITE_API_BASE` and `VITE_PLACEMENT_API`. In production, use the same-origin paths `/account` and `/placement`.
- Account API: `DATABASE_URL`, `DIRECT_URL`, `JWT_SECRET`, and `CORS_ORIGINS`. AI formalization uses `GROQ_API_KEY`.
- Screenshot uploads use `SUPABASE_URL`, backend-only `SUPABASE_SERVICE_ROLE_KEY`, and a **private** Supabase Storage bucket (default: `interview-submissions`).
- Placement API CORS and trusted-host settings use `JOBWAY_CORS_ORIGINS` and `JOBWAY_TRUSTED_HOSTS`.
- Optional isolated execution uses `JOBWAY_EXECUTOR_URL` and `JOBWAY_EXECUTOR_TOKEN` on the backend only.

Never put database URLs, service-role keys, AI keys, JWT secrets, or executor tokens in frontend variables, public JSON, or source control. See [`backend/.env.example`](backend/.env.example) for the local account API variable names.

## Deployment and content

Follow [`docs/VERCEL_DEPLOYMENT.md`](docs/VERCEL_DEPLOYMENT.md) for the full Vercel, Render, and Supabase setup, migrations, environment variables, verification steps, and free-tier limitations. Do not use the old Vercel Python bundling script: its expected `api/index.py` entry point is absent; the FastAPI service runs on Render.

For role map provenance, see [`docs/SKILL_MAP_SOURCES.md`](docs/SKILL_MAP_SOURCES.md). To refresh practice content, use [`docs/SCRAPER_RUNBOOK.md`](docs/SCRAPER_RUNBOOK.md) and review generated entries before publishing. Database schema and storage requirements are documented in [`docs/DATABASE_REQUIREMENTS.md`](docs/DATABASE_REQUIREMENTS.md).

## Contributing

Create a branch for your change, run the relevant checks, and open a pull request. Include reproduction steps for bug fixes and screenshots for interface changes. For catalogue updates, describe the source and how you verified the entries.
