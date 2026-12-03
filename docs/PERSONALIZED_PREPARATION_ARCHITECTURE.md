# Personalized Job Preparation Architecture

**Status:** Phase A MVP and core Phase B evidence flow implemented in this repository
**Scope:** Turn a student's target job description into an explainable preparation roadmap, and use reviewed interview reports to add company-specific practice.
**Out of scope:** Faculty workflows and automatic job application.

## Executive recommendation

Treat the job description as the target, an internal skill graph as the curriculum map, reviewed interview reports as interview evidence, and the student's own progress as the personalization signal. AI extracts and explains. Application code validates, maps, orders, and stores the plan.

Do not ask a model to invent a whole roadmap from a company name. For the first version, ask students to paste a job description and its source URL. This gives a specific role, level, location, and description without building a broad crawler. Later, add opt-in connectors for published listings from employers using Greenhouse, Lever, or Ashby.

## Project fit

The current app already has a React/Vite frontend, a Hono/Prisma account and question API, PostgreSQL models for questions and staged questions, and a FastAPI placement API. Its current role phases, company profiles, and question-to-role tags are static files with deterministic fallback rules. Keep those as initial seed material, not as the long-term authority for employer requirements.

Put the new job target, skill map, evidence, and plan endpoints in the **Hono/Prisma service** so user identity and persisted data share one API and database. Keep the existing FastAPI static workflows available while the new job-specific workflow is introduced. The Hono service can enqueue extraction and plan work in its own durable job table; do not overload `PipelineJob`, which is tied to `StagedQuestion`.

The supplied scraper architecture is useful background for the existing source-to-queue-to-review pattern. This proposal carries forward durable processing and a maintainer review gate, while omitting its faculty-specific paths.

## Research: useful public sources

| Source | Use in this app | Limits and handling |
| --- | --- | --- |
| [CS2023, ACM/IEEE-CS/AAAI](https://csed.acm.org/) | Seed broad computing fundamentals such as algorithms, data management, networks, operating systems, security, software engineering, and HCI. Its knowledge areas are a curriculum reference, not proof that a specific employer requires a skill. | Map only the subset relevant to the app's software roles; keep the source/version on imported concepts. |
| [ESCO](https://esco.ec.europa.eu/en/use-esco) | Occupation names, skill concepts, aliases, and cross-language mappings. ESCO is exposed as downloadable files and APIs and is intended for uses including career guidance. | It is a European classification. Preserve its concept IDs and attribution; add local aliases and extensions without silently changing source concepts. ESCO requests acknowledgment when integrated. |
| [O*NET](https://www.onetonline.org/) | Occupational task, skill, knowledge, and in-demand skill data. Its Web Services can be used by applications; O*NET software-demand pages can inform US market signals. | US labor-market data is not a substitute for regional postings. O*NET API use requires attribution; the downloadable database has versioned licensing, including CC BY 4.0 for applicable 31.0 data. |
| [SFIA](https://sfia-online.org/en/the-sfia-framework) | A useful reference for describing skill proficiency and responsibility levels. | SFIA states that use is licensed, and some product/service uses require a fee-bearing licence. Do not import or redistribute SFIA content until the correct licence is confirmed. |
| [Schema.org `JobPosting`](https://schema.org/JobPosting) | Parse structured metadata when present on a careers page: title, description, organization, location, skills, date posted, and valid-through date. | It is a vocabulary, not a job search API; many postings will have missing or inconsistent fields. Keep the source URL and extraction timestamp. |
| [Greenhouse Job Board API](https://docs.greenhouse.io/job-board) | Retrieve published job listings and full descriptions for companies whose public careers board uses Greenhouse. | The board token is company-specific; use only public board content and retain the canonical posting link. |
| [Lever Postings API](https://hire.lever.co/developer/support) | Retrieve published postings and content for Lever-hosted public job boards. | Use the public Postings API for student-facing listings; avoid authenticated employer endpoints and internal jobs. |
| [Ashby Job Postings API](https://developers.ashbyhq.com/docs/public-job-posting-api) | Retrieve published roles, descriptions, team, location, work mode, and publication time for an Ashby job board. | Requires the employer's public job-board name. Missing fields should remain unknown, not be guessed. |
| [W3C SKOS Primer](https://www.w3.org/TR/skos-primer/) | A design reference for stable skill concepts, preferred labels, alternate labels/synonyms, and broader/narrower/related links. | We can implement this small conceptual model in ordinary relational tables; the app does not need an RDF server. |
| [W3C PROV-O](https://www.w3.org/TR/prov-o/) | A reference for recording which source and processing activity produced an extracted requirement or roadmap item. | Store provenance as ordinary foreign keys/JSON columns unless cross-system RDF interoperability becomes necessary. |
| [OWASP SSRF Prevention](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html) | Security guidance for any future server-side job-URL fetcher. | Do not let an arbitrary pasted URL make the API fetch internal addresses or cloud metadata. Prefer paste-first; later connectors should use fixed hosts, validated destinations, bounded responses, and redirects disabled. |
| [OWASP Prompt Injection](https://genai.owasp.org/llmrisk/llm01-prompt-injection/) | Treat job descriptions, webpages, interview submissions, and screenshots as untrusted data during AI extraction. | The extractor gets no tools or write access. Validate its structured output; model instructions alone are not a security boundary. |

ESCO's public guidance allows reuse with attribution and asks that adapted data be identified. O*NET use also has attribution and version terms. SFIA has a distinct licensing constraint, so it should be a reference for design unless licensing is secured.

## Target architecture

```mermaid
flowchart LR
  Student[Student: paste job description or select a published listing] --> Web[React/Vite]
  Web --> API[Hono API: auth, validation, job target endpoints]
  API --> DB[(PostgreSQL / Prisma)]
  API --> Queue[JobAnalysisJob: durable extraction queue]
  Queue --> Worker[Hono analysis worker]
  Worker --> LLM[Groq: structured extraction only]
  Worker --> Skills[Skill catalog + aliases + prerequisite graph]
  Worker --> Evidence[Approved role and interview evidence]
  Skills --> Builder[Deterministic roadmap builder]
  Evidence --> Builder
  DB --> Builder
  Builder --> DB
  Web --> Plan[Roadmap with sources, priorities, and confidence]

  Admin[Maintainer review UI] --> API
  Admin --> Review[Review unmapped skills and interview reports]
  Review --> DB

  ATS[Optional fixed-host Greenhouse / Lever / Ashby connectors] --> API
```

The diagram separates extraction from recommendations. The model suggests structured skill evidence; the roadmap builder decides what to teach and in what order from approved records.

## Data model to add

Use normalized PostgreSQL records instead of keeping the future skill map only in JSON files.

| Entity | Important fields |
| --- | --- |
| `Skill` | Stable internal ID, preferred name, description, category, active flag. |
| `SkillAlias` | Alias, language, `skillId`, source taxonomy and source concept URI. Supports terms such as “Postgres” mapping to “PostgreSQL”. |
| `SkillRelation` | `fromSkillId`, `toSkillId`, relation type (`PREREQUISITE`, `BROADER`, `RELATED`), and maintainer-reviewed status. |
| `SkillSource` | Taxonomy name/version, source URI, import date, attribution/licence metadata. |
| `RoleProfile` / `RoleSkill` | Role, baseline skill, minimum target level, importance, phase/order, and reviewer/version. Seed from current workflow roles, then review. |
| `JobTarget` | Owner, source URL, company, original title, normalized title, location, level, posted/expiry dates, description hash, status, and timestamps. Store only the description material needed for user review and extraction. |
| `JobRequirement` | Job target, canonical skill, requirement kind (`REQUIRED`, `PREFERRED`, `RESPONSIBILITY`, `INFERRED`), source excerpt, text offsets when available, extraction confidence, and mapping/review status. |
| `InterviewEvidence` | Question or staged-question ID, company, role, level, round, interview date, region, submitter, moderation status, and source/evidence metadata. |
| `PrepPlan` / `PrepPlanItem` | Owner, target job, generated-at time, skill, order/phase, linked learning resource/question, priority reasons, source evidence IDs, and plan version. |
| `JobAnalysisJob` | Job target, queued/running/done/failed state, attempts, lease timestamps, and sanitized failure class. Separate from the scraper's question-specific `PipelineJob`. |

Add interview context to the student question form over time: role, seniority, interview round, and approximate date. Keep those optional where the student does not know. The current company-and-question submission alone cannot support reliable role-specific interview patterns.

## Processing and roadmap rules

### 1. Acquire a target job

- MVP: student pastes the title, company, location/level if known, source URL, and job-description text. The URL is stored as provenance but is not fetched by the server.
- Later: add employer-configured ATS adapters for public listings. Use Greenhouse, Lever, or Ashby public endpoints only when the target employer actually uses them.
- If a page includes Schema.org `JobPosting` metadata, use it as a structured hint; keep the displayed posting as the source of truth.
- Record posted/valid-through dates and flag a posting as stale or expired when appropriate.

### 2. Extract structured requirements

The Hono worker sends the description as untrusted content to a server-side model and requests JSON only. Suggested output fields:

```json
{
  "title_normalized": "Backend Software Engineer II",
  "level": "mid-level",
  "location": "Bengaluru, India",
  "requirements": [
    {
      "phrase": "Experience building REST APIs in Java",
      "skills": ["Java", "REST API design"],
      "kind": "REQUIRED",
      "evidence_quote": "..."
    }
  ]
}
```

The server validates shape, field lengths, and enum values. Each skill maps to an internal concept using aliases and reviewed crosswalks. Ambiguous or new mappings become `NEEDS_REVIEW` or are shown for student confirmation. Never treat a model confidence number as factual probability.

### 3. Build the plan deterministically

1. Start with explicit required skills from this job description.
2. Add preferred skills separately; do not present them as mandatory.
3. Add the reviewed baseline for the selected role and level.
4. Add company interview practice only from approved reports tagged to that company and, where known, the same role/round.
5. Compare skills with the student's solved questions, self-assessment, or quiz evidence; put known gaps first.
6. Order learning by prerequisite relations and role phases. Use curated resources/questions for each skill.
7. If a skill has no learning content, display a content gap instead of inventing an item.

The UI should explain each item, for example: “Required in this posting,” “Backend role foundation,” or “Reported in 4 approved interview submissions.” Keep interview frequency, job requirements, and general role foundations visually distinct. Do not display a hiring probability.

For evidence strength, show source and sample count. A single student report is a useful clue, not a company-wide rule. Deduplicate repeated reports and only count moderated evidence. Choose and publish a freshness window once enough dated reports exist; until then, show the dates and avoid implying that old reports describe current interviews.

### 4. Human review and learner correction

- Student confirms the extracted title, level, and skills before generating or saving a plan.
- Maintainers review new skill aliases, unsupported skills, and interview reports.
- Approval updates the canonical taxonomy/evidence. Rejection keeps it out of recommendations.
- The plan records the extraction version and evidence IDs so it can be regenerated and explained later.

## Proposed API boundaries

Student-facing Hono endpoints, using the existing signed-in user:

- `POST /api/job-targets` - create a target from pasted description and source metadata.
- `GET /api/job-targets/:id` - read extraction state and editable structured requirements.
- `PATCH /api/job-targets/:id/requirements` - confirm/correct mapped skills.
- `POST /api/job-targets/:id/plan` - build or refresh the deterministic plan.
- `GET /api/prep-plans/:id` - return the roadmap and its evidence/source labels.

Maintainer-only endpoints:

- `GET /api/admin/skill-mappings?status=NEEDS_REVIEW`
- `POST /api/admin/skill-mappings/:id/approve`
- `POST /api/admin/interview-evidence/:id/approve` and reject equivalent
- `POST /api/admin/skill-catalog/import` for versioned source imports, with a preview/dry-run before applying.

Moderation and admin routes require an authenticated account with the `ADMIN` role. Student accounts cannot access those routes. Admin bootstrap credentials are used only by the explicit account-creation command and must stay in backend-only configuration.

## Trust, privacy, and source handling

- Prefer paste-first. If URL retrieval is added, use fixed ATS integrations or strict host allowlists, HTTPS, redirects disabled, response-size/time limits, and network-level private-address blocking. Arbitrary server-side URL fetching creates SSRF risk.
- Treat job descriptions, external pages, user screenshots, and interview recollections as untrusted. Give the model no tools, secrets, or database mutation access. Validate all output before persistence.
- Minimize retained job-description text. Keep source URL, content hash, dates, extracted skill/evidence excerpts, and the user's editable target. Define a retention policy for full text and user-submitted screenshots.
- Store the upstream framework version, source URI, license/attribution, import date, and any local adaptation. Include required attribution in the app's About/Data Sources page.
- Do not merge all signals into a black-box score. Separate “posting requirement,” “role baseline,” and “interview evidence,” each with source and confidence context.

## Implementation status and sequence

### Implemented in this repository

- Added versioned Prisma models for skills, aliases/sources, role profiles, job targets, extracted requirements, analysis jobs, plans, question-skill links, and interview evidence.
- Added a full initial migration at `backend/prisma/migrations/20261203120000_init/migration.sql` for a fresh database, including the existing application tables and personalized-preparation schema.
- Added a starter skill/role/question mapping seed. Run `npm run seed:prep` from `backend/` after applying the schema. The role baselines are local starter mappings derived from existing workflow topics; they are not employer-specific requirements.
- Completed the starter role-topic skill aliases and fixed seed precedence so key role skills retain their higher importance. Admins can edit each role baseline's linked skills, phase, importance, and optional target level at `/admin/skill-maps`; saves are version-checked.
- Company-specific maps remain evidence-backed per job target: confirmed requirements from the student's pasted posting, the selected general role baseline, and approved interview reports. The system does not publish a guessed company-wide role profile from a company name alone.
- Added authenticated job target APIs, a lease-based Groq extraction worker, skill confirmation, and deterministic plan generation. The worker starts with the Hono API process and uses `GROQ_API_KEY`; `JOB_REQUIREMENT_MODEL` optionally selects the extraction model.
- Added `/prepare-job`, where students paste a job description, review extracted requirements, and open practice questions or visible content gaps. The source URL is recorded for provenance but never fetched by the server.
- Added interview evidence metadata, a maintainer review queue for matched reports and staged new questions, and approval gating so only approved reports contribute company-specific plan items.
- Added maintainer review endpoints for unmapped skill requirements. The existing admin page currently exposes matched interview evidence and staged questions; skill mapping review is available through the protected API.

For a fresh empty database, apply the migrations with `npx prisma migrate deploy`, then seed. For a database that already has application tables, baseline its existing schema before using the initial migration so it does not try to recreate those tables. Set `DATABASE_URL`, `DIRECT_URL`, `GROQ_API_KEY`, and `JWT_SECRET` on the backend. Create an admin role account with `npm run create-admin`. Set the existing `VITE_API_BASE` on the frontend when the API is hosted separately.

### Deferred phases

#### Phase A follow-up - useful MVP refinements

- Expand the curated seed with versioned, attributable ESCO terms after checking reuse and attribution conditions.
- Improve question-to-skill coverage and add links to learning resources beyond the question bank.
- Keep paste-first ingestion; do not crawl employer sites in this phase.

#### Phase B follow-up - evidence quality

- Add report deduplication and review of new skill aliases.
- Display richer provenance, report counts, freshness information, and confidence explanations in the roadmap.

### Phase C - job listing adapters

- Support selected employer public boards on Greenhouse, Lever, and Ashby.
- Discover job boards through configured company records rather than trying to crawl the whole web.
- Refresh listings on a bounded schedule, mark withdrawn/expired postings, and let students save a specific posting.

### Phase D - evaluate before ranking

- Collect student feedback about whether recommended skills/resources helped and whether reports matched their interview.
- Audit extraction/mapping errors by role, region, and level.
- Calibrate any aggregate frequency or freshness thresholds using the collected data; do not ship a “chance of getting hired” score without suitable outcome data and validation.

## Deployment shape

- **Frontend:** existing React/Vite app on Vercel.
- **API and durable records:** existing Hono service on Render, backed by Supabase Postgres/Prisma.
- **Analysis worker:** initially a single worker process using the new Postgres-backed job table; split it from the web API if throughput warrants it.
- **LLM:** existing backend-side Groq integration with a dedicated structured extraction model setting; no AI secrets in the browser.
- **Optional job sources:** bounded scheduled importer for configured ATS boards; user-pasted jobs work without any crawler.
- **Storage:** only needed for retained documents/screenshots. Keep uploaded content private and use short-lived signed access when review is needed.

## Success criteria

- Every displayed requirement points to a posting excerpt or a named role-baseline source.
- Every interview-practice recommendation links to an approved report count/date range, or is clearly labeled as an individual report.
- A student can correct title, level, and skill mappings before the plan is committed.
- Missing taxonomy matches and missing learning content are visible to maintainers.
- Expired postings and unreviewed interview reports do not silently influence the active plan.
- Re-running plan generation with unchanged source, catalog, and learner state produces the same ordered items (apart from explanatory copy/timestamps).

## Web sources and interpretation notes

- [CS2023 main curriculum](https://csed.acm.org/) and [knowledge areas](https://csed.acm.org/knowledge-areas/): computing curriculum taxonomy.
- [ESCO overview](https://esco.ec.europa.eu/en/use-esco), [API](https://esco.ec.europa.eu/en/use-esco/use-esco-services-api), and [reuse/attribution FAQ](https://esco.ec.europa.eu/en/about-esco/faq?page=1): occupation and skill identifiers and reuse terms.
- [O*NET Web Services](https://www.onetonline.org/help/onet/webservices), [software developer in-demand skills](https://www.onetonline.org/link/demand/15-1252.00), and [database license](https://www.onetcenter.org/license_db.html): occupational and US job-market signals with attribution/version requirements.
- [SFIA 9 skills](https://sfia-online.org/en/the-sfia-framework) and [licensing](https://sfia-online.org/en/about-sfia/licensing-sfia): proficiency/level reference and usage conditions.
- [Schema.org JobPosting](https://schema.org/JobPosting): common job posting metadata vocabulary.
- [Greenhouse Job Board API](https://docs.greenhouse.io/job-board), [Lever's public Postings API description](https://hire.lever.co/developer/support) and [Lever Postings API reference](https://github.com/lever/postings-api), and [Ashby public Job Postings API](https://developers.ashbyhq.com/docs/public-job-posting-api): official structured published listings.
- [W3C SKOS Primer](https://www.w3.org/TR/skos-primer/) and [W3C PROV-O](https://www.w3.org/TR/prov-o/): concept/alias/relationship and provenance design references.
- [OWASP SSRF Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html) and [OWASP LLM Prompt Injection](https://genai.owasp.org/llmrisk/llm01-prompt-injection/): URL-fetch and LLM-input trust boundaries.
