<div align="center">

# Career Guidance

### Find a career direction. Build your skills. Practise with purpose.

Explore software roles, follow a structured roadmap, practise coding questions, and track your preparation for company interviews.

[Get started](#get-started) | [Explore the app](#what-you-can-do) | [Understand the architecture](#how-the-project-fits-together) | [Contribute](#contributing)

<br />

![React](https://img.shields.io/badge/React-18-149ECA?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-Frontend-3178C6?logo=typescript&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-Placement_API-009688?logo=fastapi&logoColor=white)
![Python](https://img.shields.io/badge/Python-3.11%2B-3776AB?logo=python&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-Frontend_build-646CFF?logo=vite&logoColor=white)

</div>

---

## About the project

Career Guidance is a career exploration and interview preparation app for students and early-career developers. Start with a career quiz or choose a role directly, then use its roadmap and practice catalogue to plan what to learn next. Company profiles help you compare your practice history with common interview topics.

The repository includes a React and TypeScript web app, a FastAPI placement API, an optional Node.js account service, content collection tools, and an isolated code execution service.

## What you can do

| Explore | Practise | Track progress |
| --- | --- | --- |
| **Career Compass** - answer scenario questions and explore suggested software roles. | **Coding workspace** - work through programming problems and run examples when an execution service is configured. | **Role roadmaps** - follow phased learning plans and adjust the questions you want to practise. |
| **Role catalogue** - browse paths across frontend, backend, mobile, data, AI, cloud, security, and more. | **Practice catalogue** - find questions by topic and difficulty. | **Company readiness** - compare solved questions and studied topics with company profiles. |

### A simple learning loop

```text
Explore a role  >  Follow its roadmap  >  Practise questions  >  Review your progress
       ^                                                           |
       +------------------ Choose what to learn next ---------------+
```

Bundled demo content lives in [`frontend/public/`](frontend/public/). It includes role workflows, quiz scenarios, company profiles, and practice questions. Counts may change as the catalogue is updated.

## How the project fits together

```mermaid
flowchart LR
    Person[Student] --> Web[React + TypeScript app]
    Web -->|Career, roadmap, progress requests| Placement[FastAPI placement API]
    Web -->|Bundled demo catalogue| Content[JSON content in frontend/public]
    Placement --> Content
    Tools[Scrapers and content pipeline] --> Content
    Web -. optional account features .-> Accounts[Node.js + Hono service]
    Accounts -.-> Database[(PostgreSQL via Prisma)]
    Placement -. optional code execution .-> Executor[Isolated executor service]
```

The local demo runs the React interface and FastAPI service with bundled content. The account service uses PostgreSQL. Code execution is an optional separately configured service with its own isolation requirements.

## Get started

### Requirements

- Git
- Python 3.11 or 3.12
- Node.js 22.12 or later and npm

The basic demo does not require a database, AI key, or executor service.

### 1. Start the placement API

From the repository root, create and install a Python environment, then start FastAPI:

```powershell
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r backend/requirements.txt
.venv\Scripts\python.exe -m uvicorn backend.main:app --reload --port 8000
```

On macOS or Linux, use `python3` to create the environment and `.venv/bin/python` in place of `.venv\Scripts\python.exe`.

### 2. Start the frontend

Keep the API terminal open. In a second terminal, from the repository root run:

```sh
cd frontend
npm ci
npm run dev:vite
```

Open **http://127.0.0.1:5173**. The API health check is at **http://127.0.0.1:8000/health**, and interactive API documentation is at **http://127.0.0.1:8000/docs**.

## Project map

| Folder | Purpose |
| --- | --- |
| [`frontend/`](frontend/) | React interface, routes, state, styles, and bundled public content. |
| [`backend/`](backend/) | FastAPI placement API and a separate Hono account service with Prisma. |
| [`executor/`](executor/) | Isolated service for running code submissions. |
| [`scraper/`](scraper/) | Collect and normalize questions, company tags, and study content. |
| [`pipeline/`](pipeline/) | Tag, verify, and prepare content for the app. |
| [`api/`](api/) | Serverless entry point for the placement API. |
| [`scripts/`](scripts/) | Deployment and maintenance utilities. |
| [`tests/`](tests/) and [`e2e/`](e2e/) | Python checks and browser-flow specifications. |
| [`docs/`](docs/) | Setup, deployment, data pipeline, and database guidance. |

## Optional services and configuration

| Variable | Used by | Purpose |
| --- | --- | --- |
| `VITE_PLACEMENT_API` | Frontend | Placement API origin when the API is hosted separately. |
| `DATABASE_URL`, `DIRECT_URL` | Account service | PostgreSQL connection strings for Prisma. |
| `JWT_SECRET`, `CORS_ORIGINS` | Account service | Token signing and allowed frontend origins. |
| `GROQ_API_KEY` | Account service | Optional server-side AI processing. |
| `JOBWAY_EXECUTOR_URL`, `JOBWAY_EXECUTOR_TOKEN` | Placement API | Optional isolated execution integration. |

Follow the [deployment guide](docs/VERCEL_DEPLOYMENT.md) for production configuration and the isolated executor. Keep secrets, private solutions, and hidden tests out of public frontend assets.

## Content and deployment

- Use the [scraper runbook](docs/SCRAPER_RUNBOOK.md) to refresh practice content. Review generated questions and company tags before publishing.
- Use the [Vercel deployment guide](docs/VERCEL_DEPLOYMENT.md) to deploy the frontend and placement API.
- Code submission execution needs a configured isolated executor and private test bank. The execution endpoint can return HTTP 503 when those services are unavailable.

## Contributing

Create a branch for your change, run the relevant checks, and open a pull request. Include reproduction steps for bug fixes and screenshots for interface changes. For catalogue updates, describe the source and how you verified the entries.

## Useful links

- [Deployment guide](docs/VERCEL_DEPLOYMENT.md)
- [Scraper runbook](docs/SCRAPER_RUNBOOK.md)
- [Database requirements](docs/DATABASE_REQUIREMENTS.md)
- [Report an issue](https://github.com/joythomasl/career_guidance/issues)

<div align="center">

Made for clearer career choices and more focused practice.

</div>
