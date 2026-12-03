import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { bodyLimit } from "hono/body-limit";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { secureHeaders } from "hono/secure-headers";
import "dotenv/config";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import type { Context, MiddlewareHandler } from "hono";
import { parseTestCases, programmingLanguages, validateCode } from "./executorClient.js";
import { consumeRateLimit } from "./rateLimit.js";
import { startPipelineWorker } from "./pipelineJobs.js";
import { buildMoodleCodeRunnerXml } from "./moodleXmlBuilder.js";
import { prisma } from "./db.js";
import { processInterviewSubmission } from "./interviewIntake.js";
import { startJobAnalysisWorker } from "./jobAnalysisWorker.js";
import { buildPrepPlan } from "./prepPlanBuilder.js";
import {
  createInterviewImageLink,
  deleteInterviewImages,
  interviewStorageConfigured,
} from "./interviewStorage.js";

type AppEnv = {
  Bindings: { incoming?: { socket?: { remoteAddress?: string } } };
  Variables: { userId: string };
};
const app = new Hono<AppEnv>();
const port = process.env.PORT ? parseInt(process.env.PORT) : 3000;
const isProduction = process.env.NODE_ENV === "production";
const configuredJwtSecret = (process.env.JWT_SECRET || "").trim();
if (isProduction && configuredJwtSecret.length < 32)
  throw new Error(
    "JWT_SECRET must contain at least 32 characters in production",
  );
const JWT_SECRET = configuredJwtSecret || randomBytes(32).toString("hex");
const allowedOrigins = (
  process.env.CORS_ORIGINS || "http://localhost:5173,http://127.0.0.1:5173,http://localhost:5174,http://127.0.0.1:5174"
)
  .split(",")
  .map((value) => value.trim())
  .filter(Boolean);
const SESSION_TTL = 8 * 60 * 60;
const AUTH_WINDOW = 15 * 60_000;
const JWT_OPTIONS = { issuer: "job-way", audience: "job-way-web" };
const SESSION_COOKIE = "jobway_session";
const ADMIN_SESSION_COOKIE = "jobway_admin_session";
const safeEqual = (left: string, right: string) => {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
};

const verifyBrowserOrigin: MiddlewareHandler<AppEnv> = async (c, next) => {
  const origin = c.req.header("origin");
  if ((origin && origin !== new URL(c.req.url).origin && !allowedOrigins.includes(origin)) ||
      (!origin && c.req.header("sec-fetch-site") === "cross-site")) {
    return c.json({ success: false, error: "Origin is not allowed" }, 403);
  }
  await next();
};

const requireJson: MiddlewareHandler<AppEnv> = async (c, next) => {
  const type = c.req.header("content-type")?.split(";", 1)[0]?.trim().toLowerCase();
  if (type !== "application/json") {
    return c.json({ success: false, error: "JSON body required" }, 415);
  }
  await next();
};

const rateLimitAuth: MiddlewareHandler<AppEnv> = async (c, next) => {
  const incoming = c.env?.incoming?.socket?.remoteAddress;
  // Vercel replaces X-Forwarded-For at its edge. The direct server uses
  // its socket peer, regardless of client-supplied forwarding headers.
  const address = process.env.VERCEL === "1" ? c.req.header("x-forwarded-for") : incoming;
  const key = address && isIP(address) ? address : "unknown";
  if (!await consumeRateLimit(`auth:${key}`, 10, AUTH_WINDOW)) {
    c.header("Retry-After", "900");
    return c.json({ success: false, error: "Too many attempts; try again later" }, 429);
  }
  await next();
};

async function issueSession(c: Context<AppEnv>, userId: string, cookieName = SESSION_COOKIE) {
  const sessionId = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + SESSION_TTL * 1000);
  const token = jwt.sign({ id: userId }, JWT_SECRET, {
    ...JWT_OPTIONS, jwtid: sessionId, algorithm: "HS256", expiresIn: SESSION_TTL,
  });
  await prisma.accountSession.create({ data: { id: sessionId, userId, expiresAt } });
  setCookie(c, cookieName, token, {
    httpOnly: true, secure: isProduction, sameSite: "Lax", path: "/", maxAge: SESSION_TTL,
  });
}

function readSession(c: Context<AppEnv>, cookieName = SESSION_COOKIE, allowBearer = true) {
  const bearer = /^Bearer (\S+)$/i.exec(c.req.header("authorization") || "")?.[1];
  const token = getCookie(c, cookieName) || (allowBearer ? bearer : undefined);
  if (!token) return null;
  try {
    const payload = jwt.verify(token, JWT_SECRET, { ...JWT_OPTIONS, algorithms: ["HS256"] });
    if (typeof payload === "string" || typeof payload.id !== "string" ||
        typeof payload.jti !== "string" || typeof payload.exp !== "number") {
      return null;
    }
    return { id: payload.jti, userId: payload.id };
  } catch {
    return null;
  }
}

const requireAuth: MiddlewareHandler<AppEnv> = async (c, next) => {
  const claims = readSession(c);
  if (!claims || !await prisma.accountSession.findFirst({
    where: { ...claims, expiresAt: { gt: new Date() } },
    select: { id: true },
  })) {
    return c.json({ success: false, error: "Invalid or expired session" }, 401);
  }
  const user = await prisma.user.findUnique({ where: { id: claims.userId }, select: { role: true } });
  if (!user || user.role !== "STUDENT")
    return c.json({ success: false, error: "Student account required" }, 403);
  c.set("userId", claims.userId);
  await next();
};

const requireAdmin: MiddlewareHandler<AppEnv> = async (c, next) => {
  const claims = readSession(c, ADMIN_SESSION_COOKIE, false);
  if (!claims || !await prisma.accountSession.findFirst({
    where: { ...claims, expiresAt: { gt: new Date() } },
    select: { id: true },
  })) return c.json({ success: false, error: "Admin authentication required" }, 401);
  const user = await prisma.user.findUnique({ where: { id: claims.userId }, select: { role: true } });
  if (!user || user.role !== "ADMIN")
    return c.json({ success: false, error: "Admin access required" }, 403);
  c.set("userId", claims.userId);
  await next();
};

const requireScraperToken = async (c: any, next: any) => {
  const configured = (process.env.SCRAPER_API_TOKEN || process.env.INGEST_TOKEN || "").trim();
  const supplied = c.req.header("x-scraper-token") || c.req.header("x-ingest-token") || "";
  if (configured.length < 32)
    return c.json({ success: false, error: "Scraper ingestion is not configured" }, 503);
  if (!safeEqual(supplied, configured))
    return c.json({ success: false, error: "Unauthorized scraper token" }, 401);
  await next();
};

const publicQuestion = (question: any) => {
  const { testCases: _testCases, metadata: _metadata, ...safe } = question;
  const tags = _metadata && Array.isArray(_metadata.tags)
    ? _metadata.tags.filter((value: unknown): value is string => typeof value === "string")
    : [];
  const sampleCases = parseTestCases(_testCases)?.slice(0, 1).map(({ input, expectedOutput }) => ({ input, expectedOutput })) || [];
  return { ...safe, tags, sampleCases };
};

// Allow m1's frontend to talk to your backend
app.use(
  "/*",
  cors({
    origin: allowedOrigins,
    allowHeaders: ["Content-Type", "Authorization", "X-Scraper-Token", "X-Ingest-Token"],
    allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    credentials: true,
  }),
);
app.use(
  "/*",
  secureHeaders({
    crossOriginResourcePolicy: "same-site",
    referrerPolicy: "no-referrer",
  }),
);
app.use(
  "/*",
  async (c, next) => {
    if (c.req.path === "/api/interview-submissions") return next();
    return bodyLimit({
      maxSize: 256 * 1024,
      onError: (context) => context.json({ success: false, error: "Request body too large" }, 413),
    })(c, next);
  },
);
app.use(
  "/api/interview-submissions",
  bodyLimit({
    maxSize: 16 * 1024 * 1024,
    onError: (c) => c.json({ success: false, error: "Submission is too large" }, 413),
  }),
);
app.use("/signup", verifyBrowserOrigin, requireJson, rateLimitAuth);
app.use("/login", verifyBrowserOrigin, requireJson, rateLimitAuth);
app.use("/admin/login", verifyBrowserOrigin, requireJson, rateLimitAuth);
app.use("/api/status/*", requireAdmin);
app.use("/api/staged", requireAdmin);
app.use("/api/staged/*", requireAdmin);
app.use("/api/admin/prep/*", requireAdmin);
// Student job targets and deterministic preparation plans.
app.get("/api/public/prep/roles", async (c) => {
  const roles = await prisma.roleProfile.findMany({
    where: { reviewed: true },
    orderBy: { title: "asc" },
    select: {
      id: true,
      title: true,
      summary: true,
      skills: {
        where: { skill: { active: true } },
        orderBy: [{ phase: "asc" }, { importance: "desc" }, { skill: { name: "asc" } }],
        select: {
          phase: true,
          importance: true,
          targetLevel: true,
          skill: { select: { name: true, category: true } },
        },
      },
    },
  });
  return c.json({ roles });
});

app.get("/api/prep-catalog", requireAuth, async (c) => {
  const [roles, skills] = await Promise.all([
    prisma.roleProfile.findMany({ where: { reviewed: true }, orderBy: { title: "asc" }, select: { id: true, title: true, summary: true } }),
    prisma.skill.findMany({ where: { active: true }, orderBy: [{ category: "asc" }, { name: "asc" }], select: { id: true, name: true, category: true } }),
  ]);
  return c.json({ roles, skills });
});

app.get("/api/job-targets", requireAuth, async (c) => {
  const rows = await prisma.jobTarget.findMany({ where: { ownerId: c.get("userId") }, orderBy: { createdAt: "desc" }, take: 50, select: { id: true, company: true, originalTitle: true, normalizedTitle: true, status: true, createdAt: true, failureCode: true, roleProfile: { select: { title: true } } } });
  return c.json({ jobTargets: rows });
});

app.post("/api/job-targets", verifyBrowserOrigin, requireAuth, requireJson, async (c) => {
  const userId = c.get("userId");
  if (!await consumeRateLimit(`job-target:${userId}`, 5, 60 * 60_000)) return c.json({ success: false, error: "Hourly job description limit reached" }, 429);
  const body = await c.req.json().catch(() => ({}));
  const company = typeof body.company === "string" ? body.company.trim() : "";
  const originalTitle = typeof body.title === "string" ? body.title.trim() : "";
  const descriptionText = typeof body.description === "string" ? body.description.trim() : "";
  const roleProfileId = typeof body.roleProfileId === "string" ? body.roleProfileId : null;
  const sourceUrl = typeof body.sourceUrl === "string" ? body.sourceUrl.trim() : "";
  if (company.length < 2 || company.length > 120 || originalTitle.length < 2 || originalTitle.length > 180 || descriptionText.length < 100 || descriptionText.length > 30_000 || (body.level && (typeof body.level !== "string" || body.level.length > 100)) || (body.location && (typeof body.location !== "string" || body.location.length > 160))) return c.json({ success: false, error: "Enter company, job title, and a job description between 100 and 30,000 characters" }, 400);
  if (sourceUrl) {
    try { const parsed = new URL(sourceUrl); if (parsed.protocol !== "https:" || parsed.username || parsed.password || sourceUrl.length > 2048) throw new Error(); }
    catch { return c.json({ success: false, error: "Source link must be a valid HTTPS URL" }, 400); }
  }
  if (roleProfileId && !await prisma.roleProfile.findUnique({ where: { id: roleProfileId } })) return c.json({ success: false, error: "Choose a valid role profile" }, 400);
  const created = await prisma.$transaction(async (tx) => {
    const target = await tx.jobTarget.create({ data: { ownerId: userId, company, originalTitle, roleProfileId, level: typeof body.level === "string" ? body.level.trim() || null : null, location: typeof body.location === "string" ? body.location.trim() || null : null, sourceUrl: sourceUrl || null, descriptionText, descriptionHash: await import("node:crypto").then(({ createHash }) => createHash("sha256").update(descriptionText).digest("hex")) } });
    await tx.jobAnalysisJob.create({ data: { jobTargetId: target.id } });
    return target;
  });
  return c.json({ jobTarget: { id: created.id, status: created.status } }, 201);
});

app.get("/api/job-targets/:id", requireAuth, async (c) => {
  const target = await prisma.jobTarget.findFirst({ where: { id: c.req.param("id"), ownerId: c.get("userId") }, include: { roleProfile: { select: { title: true } }, requirements: { include: { skill: { select: { id: true, name: true } } }, orderBy: [{ priority: "desc" }, { createdAt: "asc" }] } } });
  return target ? c.json({ jobTarget: target }) : c.json({ error: "Job target not found" }, 404);
});

app.patch("/api/job-targets/:id/requirements", verifyBrowserOrigin, requireAuth, requireJson, async (c) => {
  const userId = c.get("userId");
  const target = await prisma.jobTarget.findFirst({ where: { id: c.req.param("id"), ownerId: userId } });
  if (!target || target.status !== "AWAITING_CONFIRMATION") return c.json({ error: "Job target is not awaiting confirmation" }, 409);
  const body = await c.req.json().catch(() => ({}));
  if (!Array.isArray(body.requirements) || body.requirements.length > 150) return c.json({ error: "Invalid requirement list" }, 400);
  if ((body.normalizedTitle !== undefined && (typeof body.normalizedTitle !== "string" || body.normalizedTitle.trim().length < 2 || body.normalizedTitle.length > 180)) || (body.level !== undefined && (typeof body.level !== "string" || body.level.length > 100)) || (body.location !== undefined && (typeof body.location !== "string" || body.location.length > 160))) return c.json({ error: "Invalid title, level, or location" }, 400);
  const skills = await prisma.skill.findMany({ where: { active: true }, select: { id: true, name: true } });
  const skillById = new Map(skills.map((skill) => [skill.id, skill]));
  const updates = body.requirements.filter((item: any) => item && typeof item.id === "string").slice(0, 150);
  const currentRequirements = await prisma.jobRequirement.findMany({ where: { jobTargetId: target.id }, select: { id: true } });
  if (updates.length !== currentRequirements.length || new Set(updates.map((item: any) => item.id)).size !== currentRequirements.length || currentRequirements.some((row) => !updates.some((item: any) => item.id === row.id))) return c.json({ error: "Confirm each extracted requirement exactly once" }, 400);
  for (const item of updates) {
    if (!['REQUIRED', 'PREFERRED', 'RESPONSIBILITY', 'INFERRED'].includes(item.kind) || (item.skillId && !skillById.has(item.skillId)) || (item.dismissed !== undefined && typeof item.dismissed !== "boolean")) return c.json({ error: "Invalid skill mapping or requirement type" }, 400);
  }
  await prisma.$transaction(async (tx) => {
    for (const item of updates) {
      const skill = item.skillId ? skillById.get(item.skillId) : null;
      await tx.jobRequirement.updateMany({ where: { id: item.id, jobTargetId: target.id }, data: { skillId: skill?.id || null, proposedSkillName: skill?.name || String(item.proposedSkillName || "Unmapped").slice(0, 120), kind: item.kind, mappingStatus: item.dismissed ? "DISMISSED" : skill ? "USER_CONFIRMED" : "UNMAPPED_CONFIRMED" } });
    }
    await tx.jobTarget.update({ where: { id: target.id }, data: { status: "READY", ...(body.normalizedTitle !== undefined ? { normalizedTitle: body.normalizedTitle.trim() } : {}), ...(body.level !== undefined ? { level: body.level.trim() || null } : {}), ...(body.location !== undefined ? { location: body.location.trim() || null } : {}) } });
  });
  return c.json({ success: true });
});

app.post("/api/job-targets/:id/plan", verifyBrowserOrigin, requireAuth, async (c) => {
  try { return c.json({ plan: await buildPrepPlan(c.get("userId"), c.req.param("id")) }, 201); }
  catch (error) { const message = error instanceof Error ? error.message : "PLAN_FAILED"; return c.json({ error: message === "JOB_TARGET_NOT_FOUND" ? "Job target not found" : "Confirm job requirements before building a plan" }, message === "JOB_TARGET_NOT_FOUND" ? 404 : 409); }
});

app.get("/api/prep-plans/:id", requireAuth, async (c) => {
  const plan = await prisma.prepPlan.findFirst({ where: { id: c.req.param("id"), ownerId: c.get("userId") }, include: { jobTarget: { select: { company: true, normalizedTitle: true, originalTitle: true } }, items: { include: { question: { select: { id: true, title: true } }, skill: { select: { name: true } } }, orderBy: [{ phase: "asc" }, { orderIndex: "asc" }] } } });
  return plan ? c.json({ plan }) : c.json({ error: "Plan not found" }, 404);
});

app.get("/api/admin/prep/interview-evidence", async (c) => {
  const status = c.req.query("status") === "APPROVED" ? "APPROVED" : "PENDING_REVIEW";
  const evidence = await prisma.interviewEvidence.findMany({ where: { status, questionId: { not: null } }, orderBy: { createdAt: "desc" }, take: 100, include: { question: { select: { id: true, title: true, description: true, companies: true } } } });
  return c.json({ evidence });
});

app.get("/api/admin/users", requireAdmin, async (c) => {
  const users = await prisma.user.findMany({
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      username: true,
      email: true,
      role: true,
      createdAt: true,
      rank: true,
      reputation: true,
      contestRating: true,
      globalRanking: true,
      attendedContests: true,
      _count: { select: { submissions: true, jobTargets: true, prepPlans: true, interviewEvidence: true } },
    },
  });
  return c.json({ success: true, users });
});

app.get("/api/admin/prep/skill-mappings", async (c) => {
  const requirements = await prisma.jobRequirement.findMany({ where: { mappingStatus: "NEEDS_REVIEW" }, orderBy: { createdAt: "asc" }, take: 200, include: { jobTarget: { select: { company: true, originalTitle: true, normalizedTitle: true, sourceUrl: true } } } });
  return c.json({ requirements });
});

app.get("/api/admin/prep/role-skill-maps", async (c) => {
  const [roles, skills] = await Promise.all([
    prisma.roleProfile.findMany({
      orderBy: { title: "asc" },
      include: { skills: { include: { skill: true }, orderBy: [{ phase: "asc" }, { importance: "desc" }] } },
    }),
    prisma.skill.findMany({ where: { active: true }, orderBy: [{ category: "asc" }, { name: "asc" }], select: { id: true, name: true, category: true } }),
  ]);
  return c.json({ roles, skills });
});

app.patch("/api/admin/prep/role-skill-maps/:roleId", verifyBrowserOrigin, requireAdmin, requireJson, async (c) => {
  const roleId = c.req.param("roleId");
  const body = await c.req.json().catch(() => ({}));
  if (!Number.isInteger(body.version) || !Array.isArray(body.skills) || body.skills.length < 1 || body.skills.length > 200) {
    return c.json({ error: "Send the current role version and between 1 and 200 skill mappings" }, 400);
  }
  const skillIds = body.skills.map((item: any) => item?.skillId);
  if (skillIds.some((id: unknown) => typeof id !== "string") || new Set(skillIds).size !== skillIds.length || body.skills.some((item: any) =>
    !Number.isInteger(item.phase) || item.phase < 1 || item.phase > 4 ||
    !Number.isInteger(item.importance) || item.importance < 0 || item.importance > 100 ||
    (item.targetLevel !== null && item.targetLevel !== undefined && (typeof item.targetLevel !== "string" || item.targetLevel.trim().length > 80))
  )) return c.json({ error: "Each skill needs a unique ID, phase 1–4, importance 0–100, and optional target level" }, 400);

  const activeSkills = await prisma.skill.findMany({ where: { id: { in: skillIds }, active: true }, select: { id: true } });
  if (activeSkills.length !== skillIds.length) return c.json({ error: "Choose active skills from the catalog" }, 400);
  const saved = await prisma.$transaction(async (tx) => {
    const updated = await tx.roleProfile.updateMany({
      where: { id: roleId, version: body.version },
      data: { version: { increment: 1 }, reviewed: true },
    });
    if (!updated.count) return false;
    await tx.roleSkill.deleteMany({ where: { roleProfileId: roleId } });
    await tx.roleSkill.createMany({ data: body.skills.map((item: any) => ({
      roleProfileId: roleId,
      skillId: item.skillId,
      phase: item.phase,
      importance: item.importance,
      targetLevel: typeof item.targetLevel === "string" ? item.targetLevel.trim().slice(0, 80) || null : null,
    })) });
    return true;
  });
  if (!saved) {
    const exists = await prisma.roleProfile.findUnique({ where: { id: roleId }, select: { id: true } });
    return exists ? c.json({ error: "This role map changed. Refresh before saving again." }, 409) : c.json({ error: "Role profile not found" }, 404);
  }
  return c.json({ success: true });
});

app.patch("/api/admin/prep/skill-mappings/:id", verifyBrowserOrigin, requireAdmin, requireJson, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const requirement = await prisma.jobRequirement.findUnique({ where: { id: c.req.param("id") } });
  if (!requirement) return c.json({ error: "Requirement not found" }, 404);
  if (body.dismiss === true) {
    await prisma.jobRequirement.update({ where: { id: requirement.id }, data: { mappingStatus: "DISMISSED" } });
    return c.json({ success: true });
  }
  const skillId = typeof body.skillId === "string" ? body.skillId : "";
  const skill = await prisma.skill.findUnique({ where: { id: skillId } });
  if (!skill || !skill.active) return c.json({ error: "Choose an active catalog skill" }, 400);
  const alias = typeof body.alias === "string" ? body.alias.trim().slice(0, 120) : "";
  await prisma.$transaction(async (tx) => {
    await tx.jobRequirement.update({ where: { id: requirement.id }, data: { skillId: skill.id, proposedSkillName: skill.name, mappingStatus: "AUTO_MAPPED", sourceConfidence: 1 } });
    if (alias) {
      const normalized = alias.toLocaleLowerCase("en-US").replace(/[^a-z0-9+#.]+/g, " ").trim().replace(/\s+/g, " ");
      const existing = await tx.skillAlias.findFirst({ where: { normalized, language: "en", skillId: skill.id } });
      if (!existing) await tx.skillAlias.create({ data: { alias, normalized, language: "en", skillId: skill.id } });
    }
  });
  return c.json({ success: true });
});

app.patch("/api/admin/prep/interview-evidence/:id", verifyBrowserOrigin, requireAdmin, requireJson, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  if (!['APPROVED', 'REJECTED'].includes(body.status)) return c.json({ error: "Set status to APPROVED or REJECTED" }, 400);
  const evidence = await prisma.interviewEvidence.findUnique({ where: { id: c.req.param("id") }, include: { question: true } });
  if (!evidence) return c.json({ error: "Evidence not found" }, 404);
  const reviewed = await prisma.$transaction(async (tx) => {
    const claim = await tx.interviewEvidence.updateMany({
      where: { id: evidence.id, status: "PENDING_REVIEW" },
      data: { status: body.status, companyTagApplied: false, reviewNote: typeof body.reviewNote === "string" ? body.reviewNote.slice(0, 500) : null, reviewedAt: new Date() },
    });
    if (!claim.count) return false;
    if (body.status === "REJECTED" && evidence.questionId && evidence.companyTagApplied && !evidence.companyTagPreviouslyPresent) {
      const otherApproved = await tx.interviewEvidence.count({ where: { id: { not: evidence.id }, questionId: evidence.questionId, status: "APPROVED", company: { equals: evidence.company, mode: "insensitive" } } });
      if (!otherApproved) await tx.$executeRaw`UPDATE "Question" SET companies = ARRAY(SELECT company_name FROM unnest(companies) AS company_name WHERE lower(company_name) <> lower(${evidence.company})) WHERE id = ${evidence.questionId}`;
    }
    if (body.status === "APPROVED" && evidence.questionId && !evidence.companyTagPreviouslyPresent) {
      const applied = await tx.$executeRaw`UPDATE "Question" SET companies = array_append(companies, ${evidence.company}) WHERE id = ${evidence.questionId} AND NOT EXISTS (SELECT 1 FROM unnest(companies) existing WHERE lower(existing) = lower(${evidence.company}))`;
      if (applied > 0) await tx.interviewEvidence.update({ where: { id: evidence.id }, data: { companyTagApplied: true } });
    }
    return true;
  });
  if (!reviewed) return c.json({ error: "Evidence has already been reviewed" }, 409);
  return c.json({ success: true });
});

app.get("/", (c) => {
  return c.json({ status: "live", message: "Backend Engine is running 🚀" });
});

app.get("/health", (c) => {
  return c.json({
    status: "healthy",
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
  });
});

// Student-submitted questions are normalized by AI, matched to the public bank,
// or placed in the existing moderator review queue.
app.post("/api/interview-submissions", verifyBrowserOrigin, requireAuth, async (c) => {
  try {
    const userId = c.get("userId");
    if (!await consumeRateLimit(`interview-submission:${userId}`, 5, 60 * 60_000)) return c.json({ success: false, error: "You have reached the hourly submission limit. Try again later." }, 429);
    const form = await c.req.formData();
    const company = String(form.get("company") || "").trim();
    const details = String(form.get("details") || "").trim();
    const roleTitle = String(form.get("roleTitle") || "").trim();
    const seniority = String(form.get("seniority") || "").trim();
    const round = String(form.get("round") || "").trim();
    const region = String(form.get("region") || "").trim();
    const roleProfileId = String(form.get("roleProfileId") || "").trim() || null;
    const interviewDateRaw = String(form.get("interviewDate") || "").trim();
    const interviewDate = interviewDateRaw ? new Date(interviewDateRaw) : null;
    const rawTags = String(form.get("tags") || "");
    const tags = [...new Set(rawTags.split(",").map((tag) => tag.trim().replace(/^#/, "")).filter(Boolean))].slice(0, 12);
    if (company.length < 2 || company.length > 120 || details.length < 20 || details.length > 15_000 || tags.some((tag) => tag.length > 60) || [roleTitle, seniority, round, region].some((value) => value.length > 120) || (interviewDate && Number.isNaN(interviewDate.getTime()))) {
      return c.json({ success: false, error: "Enter a company, at least 20 characters of interview details, and valid tags" }, 400);
    }
    if (roleProfileId && !await prisma.roleProfile.findUnique({ where: { id: roleProfileId } })) return c.json({ success: false, error: "Choose a valid role profile" }, 400);

    const files = form.getAll("screenshots").filter((value): value is File => value instanceof File && value.size > 0);
    if (files.length > 3) return c.json({ success: false, error: "Attach up to 3 screenshots" }, 400);
    if (files.length && !interviewStorageConfigured()) {
      return c.json({ success: false, error: "Screenshot storage is not configured yet" }, 503);
    }
    const images = [];
    for (const file of files) {
      if (file.size > 5 * 1024 * 1024) return c.json({ success: false, error: "Each screenshot must be 5 MB or smaller" }, 400);
      const bytes = new Uint8Array(await file.arrayBuffer());
      const isPng = file.type === "image/png" && bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value);
      const isJpeg = file.type === "image/jpeg" && bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
      const isWebp = file.type === "image/webp" && bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
      if (!isPng && !isJpeg && !isWebp) return c.json({ success: false, error: "Screenshots must be PNG, JPEG, or WebP images" }, 400);
      images.push({ bytes, contentType: file.type });
    }

    const result = await processInterviewSubmission({ userId, company, details, tags, images, roleTitle, seniority, round, region, interviewDate, roleProfileId });
    if (result.result === "matched") {
      return c.json({
        success: true,
        result: result.result,
        message: "The existing question was matched and its company tag was updated.",
        question: result.question,
        evidenceId: result.evidenceId,
      });
    }
    return c.json({
      success: true,
      result: result.result,
      message: "Your question was formatted and sent to the maintainer for review.",
      submission: result.submission,
    }, 201);
  } catch (error) {
    console.error("Interview submission failed:", error instanceof Error ? error.name : "UnknownError");
    return c.json({ success: false, error: error instanceof Error && error.message === "AI question formatting is not configured" ? error.message : "Could not process this submission. Please try again." }, 500);
  }
});

// Phase 1: Ingestion API (For Scraper & Student Feeder)
app.post("/api/ingest", requireScraperToken, async (c) => {
  try {
    const body = await c.req.json();
    const { raw_text, source, external_id, source_url, tags, hints, source_metadata } = body || {};

    if (
      typeof raw_text !== "string" ||
      !raw_text.trim() ||
      raw_text.length > 50_000 ||
      (source !== undefined && (typeof source !== "string" || source.length > 100)) ||
      (external_id !== undefined && (typeof external_id !== "string" || external_id.length > 240)) ||
      (source_url !== undefined && (typeof source_url !== "string" || source_url.length > 2048 || (() => { try { const parsed = new URL(source_url); return parsed.protocol !== "https:" || Boolean(parsed.username || parsed.password); } catch { return true; } })())) ||
      (tags !== undefined && (!Array.isArray(tags) || tags.length > 15 || tags.some((v: unknown) => typeof v !== "string" || v.length > 80))) ||
      (hints !== undefined && (!Array.isArray(hints) || hints.length > 12 || hints.some((v: unknown) => typeof v !== "string" || v.length > 600))) ||
      (source_metadata !== undefined && (source_metadata === null || typeof source_metadata !== "object" || Array.isArray(source_metadata)))
    ) {
      return c.json({ success: false, error: "Invalid scraper ingestion payload" }, 400);
    }

    if (external_id) {
      const prior = await prisma.stagedQuestion.findUnique({ where: { externalId: external_id } });
      if (prior) return c.json({ success: true, duplicate: true, questionId: prior.id, status: prior.status }, 200);
    }

    let stagedQuestion: Awaited<ReturnType<typeof prisma.stagedQuestion.create>>;
    try {
      stagedQuestion = await prisma.$transaction(async (tx) => {
        const staged = await tx.stagedQuestion.create({
          data: {
            rawText: raw_text.trim(),
            source: typeof source === "string" ? source.slice(0, 100) : "Scraper",
            externalId: external_id || null,
            sourceUrl: source_url || null,
            inputTags: Array.isArray(tags) ? tags : [],
            inputHints: Array.isArray(hints) ? hints : [],
            sourceMetadata: source_metadata || undefined,
            status: "PENDING_AI",
          },
        });
        await tx.pipelineJob.create({ data: { questionId: staged.id } });
        return staged;
      });
    } catch (error: any) {
      if (error?.code === "P2002" && external_id) {
        const prior = await prisma.stagedQuestion.findUnique({ where: { externalId: external_id } });
        if (prior) return c.json({ success: true, duplicate: true, questionId: prior.id, status: prior.status }, 200);
      }
      throw error;
    }

    return c.json({
      success: true,
      message: "Question queued for processing",
      questionId: stagedQuestion.id,
      status: stagedQuestion.status,
    });
  } catch (error) {
    console.error("Ingestion error:", error instanceof Error ? error.name : "UnknownError");
    return c.json({ success: false, error: "Failed to ingest question" }, 500);
  }
});

// Phase 1: Status Polling API
app.get("/api/status/:id", requireAdmin, async (c) => {
  try {
    const id = c.req.param("id");
    const stagedQuestion = await prisma.stagedQuestion.findUnique({
      where: { id },
    });

    if (!stagedQuestion) {
      return c.json({ success: false, error: "Question not found" }, 404);
    }

    return c.json({
      success: true,
      status: stagedQuestion.status,
      data: stagedQuestion,
    });
  } catch (error) {
    return c.json({ success: false, error: "Failed to fetch status" }, 500);
  }
});

// Phase 1: Staged Questions API for Faculty UI (Supports status filter)
app.get("/api/staged", requireAdmin, async (c) => {
  try {
    const status = c.req.query("status");
    const where = status ? { status } : {};
    const questions = await prisma.stagedQuestion.findMany({
      where,
      orderBy: { createdAt: "desc" },
    });
    return c.json({ success: true, data: questions });
  } catch (error) {
    return c.json(
      { success: false, error: "Failed to fetch staged questions" },
      500,
    );
  }
});

app.get("/api/staged/:id/attachments", async (c) => {
  try {
    const staged = await prisma.stagedQuestion.findUnique({ where: { id: c.req.param("id") }, select: { sourceMetadata: true } });
    if (!staged) return c.json({ success: false, error: "Submission not found" }, 404);
    const metadata = staged.sourceMetadata && typeof staged.sourceMetadata === "object" && !Array.isArray(staged.sourceMetadata)
      ? staged.sourceMetadata as Record<string, unknown>
      : {};
    const paths = Array.isArray(metadata.attachmentPaths) ? metadata.attachmentPaths.filter((value): value is string => typeof value === "string") : [];
    const urls = await Promise.all(paths.map((path) => createInterviewImageLink(path)));
    return c.json({ success: true, data: urls });
  } catch {
    return c.json({ success: false, error: "Could not load screenshot attachments" }, 500);
  }
});

// Phase 1: Export Selected / All Staged Questions as Moodle CodeRunner XML
app.post("/api/staged/export-xml", verifyBrowserOrigin, requireAdmin, requireJson, async (c) => {
  try {
    const { questionIds } = await c.req.json();
    let questions = [];

    if (Array.isArray(questionIds) && questionIds.length > 0) {
      questions = await prisma.stagedQuestion.findMany({
        where: { id: { in: questionIds } },
      });
    } else {
      questions = await prisma.stagedQuestion.findMany({
        where: { status: "STAGED" },
      });
    }

    const formatted = questions.map((q) => ({
      id: q.id,
      title: q.title || "Untitled Question",
      description: q.description || q.rawText,
      category: q.category || "DSA",
      subtopic: q.subtopic || "General",
      difficulty: "Medium",
      testCases: (q.testCases as any[]) || [],
    }));

    const xml = buildMoodleCodeRunnerXml(formatted);
    c.header("Content-Type", "application/xml");
    c.header(
      "Content-Disposition",
      'attachment; filename="moodle_coderunner_export.xml"',
    );
    return c.body(xml);
  } catch (error) {
    console.error("XML Export error:", error);
    return c.json({ success: false, error: "Failed to generate XML" }, 500);
  }
});

// Phase 1: Update Staged Question (Edit title, taxonomy, testcases)
app.patch("/api/staged/:id", verifyBrowserOrigin, requireAdmin, requireJson, async (c) => {
  try {
    const id = c.req.param("id");
    const body = await c.req.json();
    if (!body || typeof body !== "object" || Array.isArray(body))
      return c.json({ success: false, error: "Invalid question update" }, 400);
    if (body.testCases !== undefined) {
      const cases = parseTestCases(body.testCases);
      if (!cases || cases.length !== 10 || new Set(cases.map((item) => JSON.stringify(item.input))).size !== 10)
        return c.json({ success: false, error: "Provide exactly ten valid cases with distinct inputs" }, 400);
      body.testCases = cases;
    }
    const updated = await prisma.stagedQuestion.update({
      where: { id },
      data: {
        ...(body.title && { title: body.title }),
        ...(body.category && { category: body.category }),
        ...(body.subtopic && { subtopic: body.subtopic }),
        ...(body.description && { description: body.description }),
        ...(body.testCases && { testCases: body.testCases }),
      },
    });
    return c.json({ success: true, data: updated });
  } catch (error) {
    console.error("Update error:", error);
    return c.json({ success: false, error: "Failed to update question" }, 500);
  }
});

// Phase 1: Approve Staged Question API
app.post("/api/staged/:id/approve", verifyBrowserOrigin, requireAdmin, requireJson, async (c) => {
  try {
    const id = c.req.param("id");
    const staged = await prisma.stagedQuestion.findUnique({ where: { id } });
    if (!staged || staged.status !== "STAGED") {
      return c.json({ success: false, error: "Question not ready for approval" }, 400);
    }

    const metadata = staged.sourceMetadata && typeof staged.sourceMetadata === "object" && !Array.isArray(staged.sourceMetadata)
      ? staged.sourceMetadata as Record<string, any>
      : {};
    const isTheory = ["theory", "conceptual"].includes(String(metadata.content_type || "").toLowerCase());
    const cases = parseTestCases(staged.testCases);
    if (!isTheory) {
      const review = await c.req.json().catch(() => null);
      if (review?.reviewedExpectedOutputs !== true || review?.stagedUpdatedAt !== staged.updatedAt.toISOString() ||
          !cases || cases.length !== 10 ||
          new Set(cases.map(tc => JSON.stringify(tc.input))).size !== 10) {
        return c.json({
          success: false,
          error: "Review ten distinct test inputs and expected outputs for the current staged revision",
        }, 409);
      }
    }

    const question = await prisma.$transaction(async (tx) => {
      const claimed = await tx.stagedQuestion.updateMany({
        where: { id, status: "STAGED", updatedAt: staged.updatedAt },
        data: { status: "APPROVED" },
      });
      if (!claimed.count) return null;
      const created = await tx.question.create({
        data: {
          title: staged.title || "Untitled",
          description: staged.description || staged.rawText,
          category: staged.category || "General",
          subtopic: staged.subtopic || "General",
          type: isTheory ? "Theory" : "Programming",
          difficulty: ["Easy", "Medium", "Hard"].includes(metadata.difficulty) ? metadata.difficulty : "Medium",
          companies: typeof metadata.company === "string" ? [metadata.company] : [],
          testCases: staged.testCases || [],
          gradingReviewedAt: isTheory ? null : new Date(),
          metadata: {
            constraints: staged.constraints || "",
            tags: staged.inputTags,
            ...(isTheory && staged.curationMetadata && typeof staged.curationMetadata === "object" && !Array.isArray(staged.curationMetadata)
              ? staged.curationMetadata as Record<string, unknown>
              : {}),
            interviewEvidence: {
              attachmentPaths: Array.isArray(metadata.attachmentPaths) ? metadata.attachmentPaths : [],
              submittedBy: metadata.submittedBy || null,
              submittedAt: metadata.submittedAt || null,
            },
          },
        },
      });
      await tx.interviewEvidence.updateMany({ where: { stagedQuestionId: id }, data: { status: "APPROVED", questionId: created.id, reviewedAt: new Date() } });
      return created;    });
    if (!question) return c.json({ success: false, error: "The staged revision changed" }, 409);
    return c.json({ success: true, data: question });
  } catch (error) {
    console.error("Approval error:", error instanceof Error ? error.name : "UnknownError");
    return c.json({ success: false, error: "Failed to approve question" }, 500);
  }
});

// Phase 1: Discard Staged Question API
app.delete("/api/staged/:id", verifyBrowserOrigin, requireAdmin, async (c) => {
  try {
    const id = c.req.param("id");
    const staged = await prisma.stagedQuestion.findUnique({ where: { id }, select: { sourceMetadata: true } });
    await prisma.interviewEvidence.updateMany({ where: { stagedQuestionId: id }, data: { status: "REJECTED", reviewedAt: new Date() } });
    await prisma.stagedQuestion.delete({
      where: { id },
    });
    const metadata = staged?.sourceMetadata && typeof staged.sourceMetadata === "object" && !Array.isArray(staged.sourceMetadata)
      ? staged.sourceMetadata as Record<string, unknown>
      : {};
    const paths = Array.isArray(metadata.attachmentPaths) ? metadata.attachmentPaths.filter((value): value is string => typeof value === "string") : [];
    await deleteInterviewImages(paths);
    return c.json({ success: true, message: "Question discarded" });
  } catch (error) {
    console.error("Discard error:", error);
    return c.json({ success: false, error: "Failed to discard question" }, 500);
  }
});

// Phase 2: Native Signup API
app.get("/session", requireAuth, async (c) => {
  const user = await prisma.user.findUnique({
    where: { id: c.get("userId") },
    select: { id: true, username: true, email: true, role: true },
  });
  if (!user) {
    deleteCookie(c, "jobway_session", { path: "/", secure: isProduction });
    return c.json({ success: false, error: "Session expired" }, 401);
  }
  return c.json({ success: true, user });
});

app.get("/admin/session", requireAdmin, async (c) => {
  const user = await prisma.user.findUnique({
    where: { id: c.get("userId") },
    select: { id: true, username: true, email: true, role: true },
  });
  if (!user || user.role !== "ADMIN")
    return c.json({ success: false, error: "Admin session expired" }, 401);
  return c.json({ success: true, user });
});

app.post("/signup", async (c) => {
  try {
    const { email, password, username } = await c.req.json();
    const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";

    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) ||
      normalizedEmail.length > 254 ||
      typeof username !== "string" ||
      username.trim().length < 2 ||
      username.length > 40 ||
      typeof password !== "string" ||
      password.length < 12 ||
      bcrypt.truncates(password)
    ) {
      return c.json(
        {
          success: false,
          error:
            "Use a valid email, a 2–40 character username, and a password of 12 characters or more and at most 72 UTF-8 bytes",
        },
        400,
      );
    }

    // Check if user exists
    const existingUser = await prisma.user.findUnique({
      where: { email: normalizedEmail },
    });
    if (existingUser) {
      return c.json(
        {
          success: false,
          error: "Unable to create account with those details",
        },
        400,
      );
    }

    // Hash password and create user
    const hashedPassword = await bcrypt.hash(password, 12);
    const newUser = await prisma.user.create({
      data: {
        email: normalizedEmail,
        password: hashedPassword,
        username: username.trim(),
        role: "STUDENT",
      },
    });

    await issueSession(c, newUser.id);
    return c.json({
      success: true,
      user: { id: newUser.id, username: newUser.username, role: newUser.role },
    });
  } catch (error) {
    console.error("Signup error:", error);
    return c.json({ success: false, error: "Signup failed" }, 500);
  }
});

// Phase 2: Native Login API
app.post("/login", async (c) => {
  try {
    const { email, password } = await c.req.json();
    const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";

    if (
      !normalizedEmail ||
      normalizedEmail.length > 254 ||
      typeof password !== "string" ||
      password.length > 128
    ) {
      return c.json({ success: false, error: "Invalid credentials" }, 401);
    }

    const user = await prisma.user.findUnique({
      where: { email: normalizedEmail },
    });
    if (!user || user.role !== "STUDENT" || !user.password) {
      return c.json({ success: false, error: "Invalid credentials" }, 401);
    }

    const isValid = await bcrypt.compare(password, user.password);
    if (!isValid) {
      return c.json({ success: false, error: "Invalid credentials" }, 401);
    }

    await issueSession(c, user.id);
    return c.json({
      success: true,
      user: { id: user.id, username: user.username, role: user.role },
    });
  } catch (error) {
    console.error("Login error:", error);
    return c.json({ success: false, error: "Login failed" }, 500);
  }
});

app.post("/admin/login", async (c) => {
  try {
    const { email, password } = await c.req.json();
    const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
    if (!normalizedEmail || normalizedEmail.length > 254 || typeof password !== "string" || password.length > 128)
      return c.json({ success: false, error: "Invalid admin credentials" }, 401);

    const user = await prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (!user || user.role !== "ADMIN" || !user.password || !(await bcrypt.compare(password, user.password)))
      return c.json({ success: false, error: "Invalid admin credentials" }, 401);

    await issueSession(c, user.id, ADMIN_SESSION_COOKIE);
    return c.json({ success: true, user: { id: user.id, username: user.username, role: user.role } });
  } catch (error) {
    console.error("Admin login error:", error);
    return c.json({ success: false, error: "Admin login failed" }, 500);
  }
});

// Phase 2: Advanced User Profile API (LeetCode Style)
app.get("/users/:id", requireAuth, async (c) => {
  try {
    const userId = c.req.param("id");
    if (c.get("userId") !== userId)
      return c.json({ success: false, error: "Forbidden" }, 403);

    // Select only fields used in the profile and its activity summary.
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        submissions: {
          orderBy: { submittedAt: "asc" },
          select: {
            id: true, questionId: true, submittedAt: true, language: true, status: true, gradedAt: true,
            question: { select: { id: true, title: true, difficulty: true } },
          },
        },
      },
    });

    if (!user) {
      return c.json({ success: false, error: "User not found" }, 404);
    }

    // Process data for the frontend dashboard
    const passedSubmissions = user.submissions.filter(
      (sub) => sub.status === "Pass" && sub.gradedAt !== null,
    );

    // 1. Total Solved Count (Unique questions passed)
    const uniqueSolvedIds = new Set(
      passedSubmissions.map((sub) => sub.questionId),
    );
    const totalSolved = uniqueSolvedIds.size;

    // 2. Difficulty Breakdown (Easy, Medium, Hard)
    const difficultyStats = passedSubmissions.reduce((acc: any, sub) => {
      const diff = sub.question.difficulty || "Medium";
      if (!acc[diff]) acc[diff] = new Set();
      acc[diff].add(sub.questionId);
      return acc;
    }, {});

    const formattedDifficulty = {
      Easy: difficultyStats["Easy"]?.size || 0,
      Medium: difficultyStats["Medium"]?.size || 0,
      Hard: difficultyStats["Hard"]?.size || 0,
    };

    // 3. Calendar Data (Submissions grouped by date for heatmap)
    const calendarData = user.submissions.reduce((acc: any, sub) => {
      const dateString = sub.submittedAt.toISOString().split("T")[0];
      acc[dateString] = (acc[dateString] || 0) + 1;
      return acc;
    }, {});

    // Calculate Max Streak and Total Active Days
    const activeDays = Object.keys(calendarData).sort();
    const totalActiveDays = activeDays.length;
    let maxStreak = 0;
    let currentStreak = 0;
    let previousDate: Date | null = null;

    for (const dateStr of activeDays) {
      const date = new Date(dateStr);
      if (!previousDate) {
        currentStreak = 1;
      } else {
        const diffTime = Math.abs(date.getTime() - previousDate.getTime());
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
        if (diffDays === 1) {
          currentStreak++;
        } else {
          currentStreak = 1;
        }
      }
      maxStreak = Math.max(maxStreak, currentStreak);
      previousDate = date;
    }

    // Query for total questions
    const totalQuestions = await prisma.question.count();
    const totalEasy = await prisma.question.count({
      where: { difficulty: "Easy" },
    });
    const totalMedium = await prisma.question.count({
      where: { difficulty: "Medium" },
    });
    const totalHard = await prisma.question.count({
      where: { difficulty: "Hard" },
    });

    // Pass all the user fields from the schema as well
    return c.json({
      success: true,
      data: {
        username: user.username,
        joinedAt: user.createdAt,
        rank: user.rank,
        reputation: user.reputation,
        views: user.views,
        discuss: user.discuss,
        solution: user.solution,
        contestRating: user.contestRating,
        globalRanking: user.globalRanking,
        attendedContests: user.attendedContests,
        stats: {
          totalSolved,
          difficultyBreakdown: formattedDifficulty,
          calendarHeatmap: calendarData,
          totalActiveDays,
          maxStreak,
        },
        totalAvailable: {
          Total: totalQuestions,
          Easy: totalEasy,
          Medium: totalMedium,
          Hard: totalHard,
        },
        recentSubmissions: user.submissions.slice(-10).map(({ gradedAt, ...submission }) => ({
          ...submission,
          status: gradedAt ? submission.status : "Unverified",
        })),
      },
    });
  } catch (error) {
    console.error("User fetch error:", error);
    return c.json(
      { success: false, error: "Failed to fetch user profile" },
      500,
    );
  }
});

// Phase 3: Record Submission API
app.post("/submissions", verifyBrowserOrigin, requireAuth, requireJson, async (c) => {
  try {
    const body = await c.req.json();
    const { questionId, code, language } = body || {};
    const userId = c.get("userId");
    const runtime = language === "python3" ? "python" : language;
    if (
      typeof questionId !== "string" || !questionId || questionId.length > 100 ||
      typeof code !== "string" || !code.trim() || code.length > 50_000 ||
      !programmingLanguages.includes(runtime)
    ) {
      return c.json({ success: false, error: "Invalid submission" }, 400);
    }
    if (!await consumeRateLimit(`submission:${userId}`, 8, 60_000)) {
      c.header("Retry-After", "60");
      return c.json({ success: false, error: "Too many submissions" }, 429);
    }

    const question = await prisma.question.findUnique({
      where: { id: questionId },
      select: { type: true, testCases: true, gradingReviewedAt: true },
    });
    if (!question) return c.json({ success: false, error: "Question not found" }, 404);
    const testCases = parseTestCases(question.testCases);
    if (question.type !== "Programming" || !question.gradingReviewedAt || !testCases) {
      return c.json({ success: false, error: "Verified grading is unavailable for this question" }, 409);
    }

    let status: "Pass" | "Fail";
    let passedCount = 0;
    let totalCount = testCases.length;
    try {
      const verdict = await validateCode(runtime, code, testCases);
      status = verdict.allPassed ? "Pass" : "Fail";
      passedCount = verdict.passedCount;
      totalCount = verdict.totalCount;
    } catch {
      return c.json({ success: false, error: "Isolated grading is unavailable; retry shortly" }, 503);
    }
    const submission = await prisma.submission.create({
      data: { userId, questionId, code, language: runtime, status, gradedAt: new Date() },
    });
    return c.json({
      success: true,
      data: submission,
      result: { all_passed: status === "Pass", passed_count: passedCount, total_count: totalCount },
    });
  } catch (error) {
    console.error("Submission error:", error instanceof Error ? error.name : "UnknownError");
    return c.json({ success: false, error: "Failed to record submission" }, 500);
  }
});

app.post("/api/questions/:id/run", verifyBrowserOrigin, requireJson, async (c) => {
  try {
    const incoming = c.env?.incoming?.socket?.remoteAddress;
    const address = incoming && isIP(incoming) ? incoming : "unknown";
    if (!await consumeRateLimit(`practice-run:${address}`, 12, 60_000)) {
      c.header("Retry-After", "60");
      return c.json({ success: false, error: "Too many runs. Try again shortly." }, 429);
    }

    const body = await c.req.json();
    const questionId = c.req.param("id");
    const code = body?.code;
    const language = body?.language;
    const runtime = language === "python3" ? "python" : language;
    if (typeof code !== "string" || !code.trim() || code.length > 50_000 || !programmingLanguages.includes(runtime)) {
      return c.json({ success: false, error: "Enter code and choose a supported language" }, 400);
    }

    const question = await prisma.question.findUnique({
      where: { id: questionId },
      select: { type: true, testCases: true, gradingReviewedAt: true },
    });
    if (!question) return c.json({ success: false, error: "Question not found" }, 404);
    const cases = parseTestCases(question.testCases);
    if (question.type !== "Programming" || !question.gradingReviewedAt || !cases?.length) {
      return c.json({ success: false, error: "Verified practice checks are unavailable for this question" }, 409);
    }

    const sample = cases.slice(0, 1);
    const verdict = await validateCode(runtime, code, sample);
    const displayText = (value: unknown) => typeof value === "string" ? value : JSON.stringify(value ?? "");
    return c.json({
      success: true,
      data: {
        all_passed: verdict.allPassed,
        passed_count: verdict.passedCount,
        total_count: verdict.totalCount,
        results: (verdict.results || []).map((result, index) => ({
          test_case: index + 1,
          status: result.passed ? "Passed" : "Failed",
          input: displayText(sample[index]?.input),
          expected: displayText(result.expectedOutput),
          actual: displayText(result.actualOutput),
          runtime_ms: result.timeMs || 0,
        })),
      },
    });
  } catch (error) {
    console.error("Practice run error:", error instanceof Error ? error.name : "UnknownError");
    return c.json({ success: false, error: "Isolated practice runner is unavailable; retry shortly" }, 503);
  }
});

app.post("/api/questions/:id/self-check", verifyBrowserOrigin, requireJson, async (c) => {
  try {
    const incoming = c.env?.incoming?.socket?.remoteAddress;
    const address = incoming && isIP(incoming) ? incoming : "unknown";
    if (!await consumeRateLimit(`practice-self-check:${address}`, 20, 60_000)) {
      c.header("Retry-After", "60");
      return c.json({ success: false, error: "Too many checks. Try again shortly." }, 429);
    }

    const body = await c.req.json();
    const answer = typeof body?.answer === "string" ? body.answer.trim() : "";
    if (answer.length < 10 || answer.length > 8_000) {
      return c.json({ success: false, error: "Write an answer between 10 and 8,000 characters" }, 400);
    }
    const question = await prisma.question.findUnique({
      where: { id: c.req.param("id") },
      select: { type: true, metadata: true },
    });
    if (!question) return c.json({ success: false, error: "Question not found" }, 404);
    if (question.type !== "Theory") return c.json({ success: false, error: "This question requires code practice" }, 409);

    const metadata = question.metadata && typeof question.metadata === "object" && !Array.isArray(question.metadata)
      ? question.metadata as Record<string, unknown>
      : {};
    const expected = [
      ...(Array.isArray(metadata.expected_keywords) ? metadata.expected_keywords : []),
      ...(Array.isArray(metadata.expected_concepts) ? metadata.expected_concepts : []),
    ].filter((value): value is string => typeof value === "string" && value.trim().length > 1).slice(0, 30);
    if (!expected.length) return c.json({ success: false, error: "A maintainer has not configured this self-check yet" }, 409);

    const normalizedAnswer = answer.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    const matched = expected.filter((phrase) => {
      const normalizedPhrase = phrase.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
      return normalizedPhrase && normalizedAnswer.includes(normalizedPhrase);
    });
    const threshold = Math.max(1, Math.ceil(expected.length * 0.6));
    return c.json({
      success: true,
      data: {
        conceptual: true,
        all_passed: matched.length >= threshold,
        matched_key_points: matched,
        passed_count: matched.length,
        total_count: expected.length,
      },
    });
  } catch (error) {
    console.error("Theory self-check error:", error instanceof Error ? error.name : "UnknownError");
    return c.json({ success: false, error: "Could not check this answer right now" }, 500);
  }
});

// Phase 2: GET Questions API
app.get("/questions", async (c) => {
  try {
    const questions = await prisma.question.findMany();
    return c.json({ success: true, data: questions.map(publicQuestion) });
  } catch (error) {
    console.error(error);
    return c.json({ success: false, error: "Failed to fetch questions" }, 500);
  }
});

// GET Single Question API
app.get("/questions/:id", async (c) => {
  try {
    const id = c.req.param("id");
    const question = await prisma.question.findUnique({
      where: { id },
    });
    if (!question) {
      return c.json({ success: false, error: "Question not found" }, 404);
    }
    return c.json({ success: true, data: publicQuestion(question) });
  } catch (error) {
    console.error(error);
    return c.json({ success: false, error: "Failed to fetch question" }, 500);
  }
});

app.post("/logout", verifyBrowserOrigin, async (c) => {
  for (const cookieName of [SESSION_COOKIE, ADMIN_SESSION_COOKIE]) {
    const claims = readSession(c, cookieName, false);
    if (claims) await prisma.accountSession.deleteMany({ where: claims });
    deleteCookie(c, cookieName, { path: "/", secure: isProduction, httpOnly: true, sameSite: "Lax" });
  }  return c.json({ success: true });
});

export default app;

if (!process.env.VERCEL) {
  startPipelineWorker();
  startJobAnalysisWorker();
  const cleanExpired = () => {
    const now = new Date();
    void Promise.all([
      prisma.accountSession.deleteMany({ where: { expiresAt: { lte: now } } }),
      prisma.rateLimitBucket.deleteMany({ where: { expiresAt: { lte: now } } }),
    ]).catch(() => console.warn("Could not clean expired security records"));
  };
  setInterval(cleanExpired, 60 * 60_000).unref();
  cleanExpired();
  serve({
    fetch: app.fetch,
    port,
    hostname: "0.0.0.0",
  });
}
