<div align="center">

# [**career_guidance**](https://github.com/joythomasl/career_guidance)

### Find your role. Build your roadmap. Practise for interviews.

![React](https://img.shields.io/badge/React-18-61DAFB?style=flat-square&logo=react&logoColor=white&labelColor=172033)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-007F73?style=flat-square&logo=fastapi&logoColor=white)
![Python](https://img.shields.io/badge/Python-376B96?style=flat-square&logo=python&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-6544C7?style=flat-square&logo=vite&logoColor=white)

[Explore features](#features) · [See the architecture](#architecture) · [Run locally](#run-locally) · [Developer guide](#developer-guide)

</div>

> **“I enjoy building software, but which role should I choose, and what should I learn next?”**

**career_guidance** helps students answer both questions. Start with a career assessment or choose a target company directly. Follow a phased practice plan, work through interview questions and use your progress to decide what to study next.

| Career paths | Quiz scenarios | Company profiles | Roadmap phases |
| :---: | :---: | :---: | :---: |
| **12** | **18** | **10** | **4** |

These figures describe the bundled [demo data](frontend/public/). The starter catalogue contains 14 practice questions.

## Features

| | Student experience |
| --- | --- |
| 🧭 **Career Compass** | Explore roles through scenarios about interests and working preferences. Use the recommendations as starting points for exploration. |
| 🗺️ **Personal roadmaps** | Choose a role or company, follow a sequence of topics and swap or skip questions as your priorities change. |
| 💻 **Coding workspace** | Read a problem, draft a solution and consult video explanations where available. Running submissions requires a configured execution service. |
| 📊 **Company readiness** | Compare solved work with company profiles, identify missing topics and pick a suggested problem. |
| 📚 **Practice catalogue** | Explore questions by topic and difficulty. Maintainers can refresh content through the data pipeline and use export utilities for teaching workflows. |

### A walkthrough for your first demo

Imagine a student who enjoys designing APIs. Select **Backend & Distributed Systems SWE** and open its roadmap.

| Phase | Roadmap milestone | Example study goal |
| :---: | --- | --- |
| 01 | Core Algorithmic Foundations | Explain the time complexity of a solution. |
| 02 | Backend Data Structures | Decide when a hash map would help. |
| 03 | Distributed Systems Core | Explain how a service handles partial failures. |
| 04 | Backend Interview Sprint | Practise explaining a solution under time pressure. |

Open a question, review its topics and try swapping it. After recording progress, revisit company readiness to choose the next exercise.

<details>
<summary><strong>Explore all 12 career paths</strong></summary>

| Area | Available paths |
| --- | --- |
| Application development | Frontend and UI Engineering, Full-Stack Product, Mobile App Development |
| Infrastructure | Backend and Distributed Systems, Cloud/DevOps/SRE, Systems and Low-Level Engineering |
| Data and AI | AI/ML and Data Science, Data and Platform Engineering |
| Specialist roles | Cybersecurity, QA and Automation, Game Development, Product and UX Engineering |

See the [roadmap definitions](frontend/public/workflows.json) for individual phases and topics.

</details>

### How readiness is calculated

| Weight | What the [predictor](backend/company_predictor.py) measures |
| ---: | --- |
| **55%** | Coverage of company practice problems, weighted by difficulty |
| **30%** | Overlap between practised topics and the company’s required topics |
| **15%** | Coverage of core computer science topics |

For example, 60% problem coverage, 80% topic overlap and full core coverage give **72/100**, placing the company in **Within reach**.

> [!NOTE]
> Scores below 45 are **Stretch targets**, 45 to below 75 are **Within reach**, and 75 or above are **High chance**. These labels describe practice coverage. They do not predict a hiring decision.

## Architecture

```mermaid
flowchart TD
    UI["React + TypeScript · Student dashboard"]
    UI -->|Quiz, roadmaps and progress| API["FastAPI placement service"]
    UI -->|Bundled content| JSON["Public JSON catalogue"]
    UI -.->|Optional account features| NODE["Node.js + Hono"]
    API --> JSON
    PIPE["Content collection and tagging"] --> JSON
    API -.-> RUN["Code execution service"]
    NODE -.-> DB["Prisma + PostgreSQL"]
    NODE -.-> AI["Groq processing"]
    classDef ui fill:#312e81,color:#fff,stroke:#818cf8
    classDef core fill:#115e59,color:#fff,stroke:#2dd4bf
    classDef extra fill:#334155,color:#fff,stroke:#94a3b8
    class UI ui
    class API,JSON,PIPE core
    class NODE,DB,AI,RUN extra
```

Solid arrows show the main data flow. Dashed arrows show optional integrations. The local demo starts the React interface and FastAPI service using the bundled catalogue.

## Run locally

Use Git, Python 3.11 or 3.12, and Node.js 22.12+ with npm. The basic demo uses bundled data and needs no database or AI key.

```powershell
git clone https://github.com/joythomasl/career_guidance.git
cd career_guidance
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r backend/requirements.txt
.venv\Scripts\python.exe -m uvicorn backend.main:app --reload --port 8000
```

On macOS or Linux, use python3 to create the environment and replace the Windows Python path with .venv/bin/python.

Keep the API running. Open a second terminal at the repository root.

```sh
cd frontend
npm ci
npm run dev:vite
```

Open [the app](http://127.0.0.1:5173). Check [API health](http://127.0.0.1:8000/health) and [interactive API documentation](http://127.0.0.1:8000/docs). Try opening a role roadmap to confirm that questions load.

## Developer guide

| Location | What to change |
| --- | --- |
| [frontend](frontend/README.md) | React views, Zustand state, routing and API configuration |
| [backend](backend/README.md) | Career matching, roadmap logic, readiness scoring and the separate Hono service |
| [executor](executor/) | Submission execution |
| [scraper](scraper/) and [pipeline](pipeline/) | Content collection, normalisation, tagging and verification |
| [api](api/) and [scripts](scripts/) | Serverless entry point and deployment preparation |
| [tests](tests/) and [e2e](e2e/) | Python checks and browser flow specifications |

<details>
<summary><strong>API quick reference</strong></summary>

All examples use GET. Start FastAPI before opening the local links.

| Endpoint | Result |
| --- | --- |
| [/health](http://127.0.0.1:8000/health) | Service status |
| [/api/career/quiz](http://127.0.0.1:8000/api/career/quiz) | Assessment scenarios |
| [/api/workflows/roles](http://127.0.0.1:8000/api/workflows/roles) | Available career paths |
| [/api/workflows/role/backend_swe](http://127.0.0.1:8000/api/workflows/role/backend_swe) | Example backend roadmap |
| [/api/questions](http://127.0.0.1:8000/api/questions) | Practice catalogue |
| [/api/companies](http://127.0.0.1:8000/api/companies) | Company profiles |

</details>

<details>
<summary><strong>Environment and optional services</strong></summary>

| Setting | Where it belongs |
| --- | --- |
| `VITE_PLACEMENT_API` | Frontend API origin for a separate deployment |
| `DATABASE_URL`, `DIRECT_URL` | PostgreSQL connections for the Prisma service |
| `JWT_SECRET`, `CORS_ORIGINS` | Account service configuration |
| `GROQ_API_KEY` | Server-side AI processing |

The [deployment guide](docs/VERCEL_DEPLOYMENT.md) covers API origins, the PostgreSQL upgrade, and isolated execution. The extended service includes Groq processing and Moodle XML utilities. Keep credentials, private solutions and hidden tests outside public assets.

</details>

<details>
<summary><strong>Verification and testing</strong></summary>

From the repository root, activate the Python environment and run the following checks. Install the Node dependencies in each service before running its tests.

```sh
python -m unittest discover -s tests
npm --prefix frontend test
npm --prefix frontend run typecheck
npm --prefix frontend run build
npm --prefix backend ci
npm --prefix backend test
```

For a manual smoke test, open Career Compass, select a role, inspect a roadmap and confirm that a practice question opens. Browser scenarios are available in [e2e](e2e/).

</details>

## Data and deployment

- **Refresh practice content** using the [scraper runbook](docs/SCRAPER_RUNBOOK.md). Review generated questions and company tags before publishing.
- **Deploy the interface and placement API** using the [Vercel guide](docs/VERCEL_DEPLOYMENT.md). Set the frontend API origin and allow the deployed frontend origin on the API.
- **Enable submissions separately.** Follow the [isolated executor setup](docs/VERCEL_DEPLOYMENT.md#isolated-executor) and supply the private test bank only to the placement API. Execution returns HTTP 503 when isolation or the private bank is unavailable.

## Contributing

Create a branch for one change, run the relevant checks and open a pull request. Include reproduction steps for fixes and screenshots for interface changes. For catalogue updates, identify the source and explain how you verified the entries.

---

<div align="center">

**[career_guidance](https://github.com/joythomasl/career_guidance)** · [Report an issue](https://github.com/joythomasl/career_guidance/issues) · [Back to features](#features)

</div>
