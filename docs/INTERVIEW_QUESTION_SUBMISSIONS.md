# Student interview question submissions

Students who are logged in can use `/share-interview-question` to submit a company, their recollection, topic tags, and up to three screenshots. The API asks Groq's vision model to format the report as a question. It compares the formatted title to the current question bank:

- A confident match records private submission evidence for the existing question. The company tag is added only after an admin approves that evidence.
- Otherwise, the formatted question is created in the existing `STAGED` queue for maintainer review.

Admins sign in separately at `/admin/login`. The admin dashboard at `/admin/interview-review` shows the staged question queue, matched interview evidence awaiting approval, and registered users. Admin APIs require an admin account session; student sessions cannot access them. Approving matched evidence adds the company tag to its existing question. Approving a new staged question publishes it with the company tag; rejecting a staged item removes it and its screenshot objects.

Create or promote an admin account by setting `ADMIN_BOOTSTRAP_EMAIL`, `ADMIN_BOOTSTRAP_USERNAME`, and `ADMIN_BOOTSTRAP_PASSWORD` in the backend's private `.env` file, then run `npm run create-admin` from `backend/`. The password must be 12–128 characters. This command hashes the password and creates the admin user, or promotes the matching existing user. Admin bootstrap variables are not used for student signup and can be removed after the account is created.

## Required configuration

- `GROQ_API_KEY` on the Hono service.
- `INTERVIEW_INTAKE_MODEL` is optional; it defaults to `qwen/qwen3.8-27b`, which supports image input.
- `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` on the Hono service when accepting screenshots.
- A **private** Supabase Storage bucket named `interview-submissions`, or set `INTERVIEW_UPLOAD_BUCKET` to the private bucket's name.
- Apply Prisma migrations so the `User.role` field exists.

The Supabase service role key stays on the backend and must never be exposed as a `VITE_*` frontend variable. Screenshot files are limited to PNG, JPEG, or WebP, at most 3 per submission and 5 MB each. Screenshots are sent to the configured Groq model for processing and retained in private object storage for review evidence.

The queue uses the existing `StagedQuestion` table. Admin accounts use the `User` table with a `role` field added by the migration. The admin users endpoint returns profile and activity counts but never returns password hashes.
