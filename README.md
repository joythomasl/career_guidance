# [**career_guidance**](https://github.com/joythomasl/career_guidance)

> Which software career fits my interests, and what should I practise first?

**career_guidance** helps students explore 12 software career paths, choose a role or target company, and work through a personalised technical interview roadmap.

[Run locally](#run-locally) · [Frontend guide](frontend/README.md) · [Backend guide](backend/README.md) · [Deployment](docs/VERCEL_DEPLOYMENT.md)

## From career discovery to interview practice

| Step | What students can do |
| --- | --- |
| Discover a role | Answer scenario questions in Career Compass and explore suggested roles across engineering, data, design and testing. |
| Build a roadmap | Choose a role for a four-phase learning plan or select a company for targeted practice. |
| Adapt the plan | Swap questions, skip material and track solved problems as priorities change. |
| Practise | Read problem statements, work on code and use video explanations where available. Running submissions requires additional infrastructure. |
| Review readiness | Compare practice progress with company profiles and identify topics to revisit. Readiness scores are study indicators, not hiring probabilities. |

### Example student journey

A student who enjoys building APIs can choose **Backend & Distributed Systems SWE**. The roadmap starts with algorithm fundamentals, moves through backend data structures and distributed systems, and ends with an interview sprint. The student can swap a familiar problem for another exercise and return to the roadmap to review progress.

## Run locally

Use Git, Python 3.11 or 3.12, and Node.js 22.12+ with npm. The basic demo uses bundled data and needs no database or AI key.

~~~powershell
git clone https://github.com/joythomasl/career_guidance.git
cd career_guidance
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r backend/requirements.txt
.venv\Scripts\python.exe -m uvicorn backend.main:app --reload --port 8000
~~~

On macOS or Linux, use python3 to create the environment and replace the Windows Python path with .venv/bin/python.

Keep the API running. Open a second terminal at the repository root.

~~~sh
cd frontend
npm ci
npm run dev:vite
~~~

Open [the app](http://127.0.0.1:5173). Check [API health](http://127.0.0.1:8000/health) and [interactive API documentation](http://127.0.0.1:8000/docs). Try opening a role roadmap to confirm that questions load.

## Architecture

| Directory | Responsibility |
| --- | --- |
| [frontend](frontend/README.md) | React, TypeScript, Vite and Zustand power the student interface. Public JSON supplies the practice catalogue. |
| [backend](backend/README.md) | Python and FastAPI handle career matching, roadmaps and readiness. A separate Hono and Prisma service supports database-backed features. |
| [executor](executor/) | Separate code execution service for configured deployments. |
| [pipeline](pipeline/) and [scraper](scraper/) | Collect, normalise, tag and verify practice content. See the [scraper runbook](docs/SCRAPER_RUNBOOK.md). |
| [api](api/) and [scripts](scripts/) | Serverless entry point and deployment preparation. |
| [tests](tests/) and [e2e](e2e/) | Python tests and browser flow specifications. |

## Optional services and deployment

The expanded stack includes PostgreSQL, Groq-assisted processing and Moodle XML export utilities. The basic startup commands launch only the interface and placement API.

Follow the [deployment guide](docs/VERCEL_DEPLOYMENT.md) to configure the frontend and API separately. Keep private tests, solutions and service credentials outside the public frontend. The public API bundle can return HTTP 503 for code execution until a separate executor and private test store are configured.

## Contributing

Create a branch, make a focused change and run the checks in the relevant component guide. Include reproduction steps for fixes and screenshots for interface changes in your pull request.
