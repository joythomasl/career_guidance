# Career Guidance Database Requirements

This document is for the person provisioning and maintaining the database. It distinguishes the **database the current application requires** from the **additional schema needed for the proposed job-description roadmap**. Do not create future tables until that feature is approved for implementation.

## 1. Required database platform

- PostgreSQL compatible with the repository's Prisma ORM 6 setup.
- The PostgreSQL `vector` extension (`pgvector`) must be enabled. The current Prisma schema declares `extensions = [vector]` and contains a `vector(384)` column on `StagedQuestion`.
- Use a managed PostgreSQL service such as Supabase for hosted deployment, or a local PostgreSQL instance for development.
- Keep the database private. The React/Vite browser frontend must not receive a Postgres connection string or database credential. All database access goes through the Hono API using Prisma.
- Uploaded interview screenshots are files in a private object-storage bucket; PostgreSQL stores their object paths and related metadata, not the image bytes.

Supabase documents enabling pgvector through Database → Extensions → `vector`; its examples use `CREATE EXTENSION vector WITH SCHEMA extensions`. Verify that the extension is enabled before syncing the Prisma schema. [Supabase pgvector setup](https://supabase.com/docs/guides/ai/vector-columns)

## 2. Connection settings

The Hono API and Prisma CLI need two server-side environment variables in `backend/.env` for local development and in the backend service's secret configuration for deployment:

```dotenv
# Runtime connection used by the Node/Hono API.
DATABASE_URL="<PostgreSQL connection URL>"

# Direct/session connection used by Prisma schema operations and migrations.
DIRECT_URL="<direct or session-pooler PostgreSQL connection URL>"
```

For Supabase, copy the URLs from the project Dashboard's **Connect** dialog. Use a pooler URL appropriate to the running service for `DATABASE_URL` and a direct or session-mode URL for `DIRECT_URL`. Supabase's current Prisma guide describes a transaction-pooler URL for serverless runtime use and a direct/session connection for migrations; select based on the actual hosting network and Prisma configuration. [Supabase database connections](https://supabase.com/docs/guides/database/connecting-to-postgres) · [Supabase + Prisma](https://supabase.com/docs/guides/database/prisma)

Connection strings contain passwords. Keep them out of Git, frontend `VITE_*` variables, logs, screenshots, and public issue trackers. Percent-encode special characters in passwords when required by the URL format.

The repository's `backend/prisma.config.ts` has a placeholder fallback URL for tooling. It is not a real database and must not be used as a configured connection. Set both variables explicitly.

## 3. Current schema required by the application

The source of truth is [`backend/prisma/schema.prisma`](../backend/prisma/schema.prisma). The current models are:

| Model | Purpose | Important relationships and indexes |
| --- | --- | --- |
| `User` | Student accounts and profile statistics. Email and GitHub ID are optional unique identifiers; username is required. | Unique indexes on email and GitHub ID. Has many `Submission` rows. |
| `Question` | Approved coding and theory question bank, including company tags. | `companies` is a PostgreSQL `text[]`; has many `Submission` rows. Indexes on category and difficulty. |
| `Submission` | A student's result/answer for a question. | Foreign keys to `User` and `Question`; indexes on user ID, question ID, and their pair. |
| `StagedQuestion` | Incoming or AI-curated question awaiting review, including source and curation metadata. | `externalId` is unique when present; indexes on status and category; optional `embedding` is `vector(384)`. |
| `PipelineJob` | Durable background processing job for a staged question. | One-to-one unique `questionId`; cascades when its staged question is deleted; indexes on state/available time and state/lease time. |

Important data rules:

- `Question.metadata` and `StagedQuestion.sourceMetadata`/`curationMetadata` are JSON columns. They may contain tags, AI curation fields, and provenance.
- `Question.companies` is the approved company association used by company preparation.
- `StagedQuestion.embedding` requires pgvector even if a deployment has no embeddings populated yet.
- The current model uses strings for several statuses, categories, types, and difficulty values. Match the values documented in the source code when loading data.
- Do not insert a student-submitted question directly into `Question`. New questions go through the staged review lifecycle; a confident match updates the existing question's company metadata.
- The app's public API deliberately withholds private solution metadata and test cases. Do not expose database credentials or raw DB access to the browser.

The student interview-submission feature reuses the current models: unmatched questions are stored in `StagedQuestion`; matched-question evidence and tags are stored in question metadata. This did not add a new table or require a schema change. Screenshot object paths are stored in metadata; the private screenshot files themselves are in Supabase Storage.

## 4. Provisioning and first schema creation

1. Create a PostgreSQL database and a non-public application connection. Create separate development and production databases; never test schema experiments against production.
2. Enable pgvector and confirm the extension is available:

   ```sql
   SELECT extname, extversion
   FROM pg_extension
   WHERE extname = 'vector';
   ```

3. Set `DATABASE_URL` and `DIRECT_URL` for the backend. Use the dashboard's connection details rather than constructing hostnames manually.
4. From `backend/`, generate the Prisma client and synchronize a fresh development database:

   ```powershell
   npm ci
   npx prisma generate
   npx prisma db push
   ```

5. Check the application can connect, then load approved question data using the project's import/seed path after it has been checked against the current schema.
6. Before production use, establish a checked-in Prisma migration history. The current `backend/prisma/migrations` directory has no migration SQL. Create and review an initial migration against a disposable empty database; commit it. Apply production changes with `npx prisma migrate deploy`, not routine production `db push`.
7. Keep database backups enabled and document how to restore them before loading real student accounts or submissions.

Prisma documents that an existing database needs a baseline when adding Prisma Migrate; do not create a migration history by marking an empty migration as applied unless it actually matches the live schema. [Prisma migration deployment and baselining](https://www.prisma.io/docs/orm/v6/prisma-client/deployment/deploy-migrations-from-a-local-environment)

## 5. Additional database schema for personalized job roadmaps

These tables are **proposed** in [`PERSONALIZED_PREPARATION_ARCHITECTURE.md`](PERSONALIZED_PREPARATION_ARCHITECTURE.md); they are not in the current Prisma schema. Add them only when implementing the job-description-to-roadmap feature.

### Phase A: job-target roadmap MVP

| Proposed model | Minimum persisted data |
| --- | --- |
| `Skill` | Stable internal ID, display name, description, category, active state. |
| `SkillAlias` | Alias text, language, skill foreign key, source taxonomy/concept URI. Unique on normalized alias + language + skill/source as appropriate. |
| `SkillRelation` | From/to skill foreign keys, relation type (`PREREQUISITE`, `BROADER`, `RELATED`), review state. Prevent duplicate edges and self-relations. |
| `SkillSource` | Source name/version, URI, import time, attribution/license metadata. |
| `RoleProfile` | Stable role ID, title, description, version, review state. |
| `RoleSkill` | Role and skill foreign keys, baseline importance/level, phase/order, reviewer/version. |
| `JobTarget` | Owner user ID, company, source URL, original and normalized title, location/level, posted/expiry time, description hash, analysis status, timestamps. Store only the text needed for review/extraction and define its retention period. |
| `JobRequirement` | Job target and canonical skill foreign keys, kind (`REQUIRED`, `PREFERRED`, `RESPONSIBILITY`, `INFERRED`), evidence excerpt, optional source offsets, extraction confidence, mapping/review status. |
| `JobAnalysisJob` | Job target foreign key, queued/running/done/failed state, attempts, availability/lease timestamps, sanitized error class. Keep separate from question-specific `PipelineJob`. |
| `PrepPlan` | Owner, job target, generated time, plan version, skill-catalog version, source/extraction version. |
| `PrepPlanItem` | Plan, skill, order/phase, optional linked question/resource, priority reason, evidence references. |

### Phase B: reliable company interview evidence

Add `InterviewEvidence` if the evidence cannot be represented cleanly in the existing staged-question metadata. Store question/staged-question reference, company, role, level, round, approximate interview date, region, submitter, review status, and provenance. Do not count pending or rejected reports as approved company evidence.

The current student intake lacks role, level, round, date, and region fields. Add these as optional student inputs before using interview reports to claim role-specific company patterns.

## 6. Indexes and database constraints for future models

Add constraints/indexes with the future Prisma migration, based on query patterns:

- Foreign-key indexes for all owner, job-target, plan, skill, and question references.
- Unique normalized alias constraints to avoid multiple aliases resolving ambiguously without review.
- Unique prerequisite/relation edge constraints to prevent duplicate graph edges.
- Index job-analysis queue state + available time and lease expiration for worker polling.
- Index `JobTarget.ownerId` + created time and source posting identifier/canonical URL where available.
- Index `JobRequirement.jobTargetId`, `skillId`, `mappingStatus`, and requirement kind.
- Index `PrepPlan.ownerId` + generated time, and `PrepPlanItem.planId` + order.
- Add a PostgreSQL GIN index on `Question.companies` only if measured company-array lookups need it; it is not present in the current Prisma schema.

Use database foreign keys for ownership and integrity. New workflow state values should be Prisma enums or database constraints rather than unconstrained text wherever practical.

## 7. Required related services (not database tables)

- **AI:** Hono backend needs `GROQ_API_KEY` for interview-question formalization and future job requirement extraction. Never store provider keys in PostgreSQL unless a separate encrypted credential-management design is added.
- **Screenshot storage:** a private Supabase Storage bucket, `SUPABASE_URL`, and a backend-only `SUPABASE_SERVICE_ROLE_KEY`; PostgreSQL metadata stores object paths. Do not put the service-role key in the browser.
- **Backend secrets:** `JWT_SECRET`, `ADMIN_API_TOKEN`, and executor/scraper tokens are application secrets, not database rows.
- **Frontend:** never set `DATABASE_URL` or `DIRECT_URL` in Vercel `VITE_*` variables.

## 8. Readiness checklist for the database operator

- [ ] PostgreSQL database created for the intended environment.
- [ ] pgvector enabled and `vector` extension version query returns a row.
- [ ] Runtime and direct/session migration connection URLs copied from the provider and stored as secrets.
- [ ] Prisma client generated from the checked-in schema.
- [ ] Current schema applied to a disposable database and basic CRUD connectivity confirmed.
- [ ] Initial migration history reviewed, checked in, and tested from an empty database before production migration.
- [ ] Backups and a restore procedure in place.
- [ ] Production credentials are not committed or exposed to the frontend.
- [ ] If job-roadmap tables are added, their migrations are clearly separated from the current-schema bootstrap and source attribution/version columns are populated.

## References

- [Current Prisma schema](../backend/prisma/schema.prisma)
- [Prisma configuration](../backend/prisma.config.ts)
- [Current roadmap architecture proposal](PERSONALIZED_PREPARATION_ARCHITECTURE.md)
- [Supabase PostgreSQL connection methods](https://supabase.com/docs/guides/database/connecting-to-postgres)
- [Supabase and Prisma connection setup](https://supabase.com/docs/guides/database/prisma)
- [Supabase pgvector extension](https://supabase.com/docs/guides/ai/vector-columns)
- [Prisma migration deployment and baselining](https://www.prisma.io/docs/orm/v6/prisma-client/deployment/deploy-migrations-from-a-local-environment)
