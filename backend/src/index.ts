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
  process.env.CORS_ORIGINS || "http://localhost:5173,http://127.0.0.1:5173"
)
  .split(",")
  .map((value) => value.trim())
  .filter(Boolean);
const SESSION_TTL = 8 * 60 * 60;
const AUTH_WINDOW = 15 * 60_000;
const JWT_OPTIONS = { issuer: "job-way", audience: "job-way-web" };
const SESSION_COOKIE = "jobway_session";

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

async function issueSession(c: Context<AppEnv>, userId: string) {
  const sessionId = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + SESSION_TTL * 1000);
  const token = jwt.sign({ id: userId }, JWT_SECRET, {
    ...JWT_OPTIONS, jwtid: sessionId, algorithm: "HS256", expiresIn: SESSION_TTL,
  });
  await prisma.accountSession.create({ data: { id: sessionId, userId, expiresAt } });
  setCookie(c, SESSION_COOKIE, token, {
    httpOnly: true, secure: isProduction, sameSite: "Lax", path: "/", maxAge: SESSION_TTL,
  });
}

function readSession(c: Context<AppEnv>) {
  const bearer = /^Bearer (\S+)$/i.exec(c.req.header("authorization") || "")?.[1];
  const token = getCookie(c, SESSION_COOKIE) || bearer;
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
  c.set("userId", claims.userId);
  await next();
};

const requireAdmin = async (c: any, next: any) => {
  const expected = (process.env.ADMIN_API_TOKEN || "").trim();
  const supplied =
    c.req.header("authorization")?.replace(/^Bearer\s+/i, "") || "";
  if (expected.length < 32)
    return c.json(
      { success: false, error: "Administrative API disabled" },
      503,
    );
  if (!safeEqual(supplied, expected))
    return c.json({ success: false, error: "Unauthorized" }, 401);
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
  return safe;
};

// Allow m1's frontend to talk to your backend
app.use(
  "/*",
  cors({
    origin: allowedOrigins,
    allowHeaders: ["Content-Type", "Authorization", "X-Scraper-Token", "X-Ingest-Token"],
    allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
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
  bodyLimit({
    maxSize: 256 * 1024,
    onError: (c) =>
      c.json({ success: false, error: "Request body too large" }, 413),
  }),
);
app.use("/signup", verifyBrowserOrigin, requireJson, rateLimitAuth);
app.use("/login", verifyBrowserOrigin, requireJson, rateLimitAuth);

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

// Phase 1: Export Selected / All Staged Questions as Moodle CodeRunner XML
app.post("/api/staged/export-xml", requireAdmin, async (c) => {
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
app.patch("/api/staged/:id", requireAdmin, async (c) => {
  try {
    const id = c.req.param("id");
    const body = await c.req.json();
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
app.post("/api/staged/:id/approve", requireAdmin, async (c) => {
  try {
    const id = c.req.param("id");
    const staged = await prisma.stagedQuestion.findUnique({ where: { id } });
    if (!staged || staged.status !== "STAGED") {
      return c.json({ success: false, error: "Question not ready for approval" }, 400);
    }

    const metadata = staged.sourceMetadata;
    const isTheory = metadata !== null && typeof metadata === "object" &&
      !Array.isArray(metadata) && metadata.content_type === "theory";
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

    const question = await prisma.$transaction(async tx => {
      const claimed = await tx.stagedQuestion.updateMany({
        where: { id, status: "STAGED", updatedAt: staged.updatedAt },
        data: { status: "APPROVED" },
      });
      if (!claimed.count) return null;
      return tx.question.create({
        data: {
          title: staged.title || "Untitled",
          description: staged.description || staged.rawText,
          category: staged.category || "General",
          subtopic: staged.subtopic || "General",
          type: isTheory ? "Theory" : "Programming",
          difficulty: "Medium",
          testCases: staged.testCases || [],
          gradingReviewedAt: isTheory ? null : new Date(),
          metadata: { constraints: staged.constraints || "" },
        },
      });
    });
    if (!question) return c.json({ success: false, error: "The staged revision changed" }, 409);
    return c.json({ success: true, data: question });
  } catch (error) {
    console.error("Approval error:", error instanceof Error ? error.name : "UnknownError");
    return c.json({ success: false, error: "Failed to approve question" }, 500);
  }
});

// Phase 1: Discard Staged Question API
app.delete("/api/staged/:id", requireAdmin, async (c) => {
  try {
    const id = c.req.param("id");
    await prisma.stagedQuestion.delete({
      where: { id },
    });
    return c.json({ success: true, message: "Question discarded" });
  } catch (error) {
    console.error("Discard error:", error);
    return c.json({ success: false, error: "Failed to discard question" }, 500);
  }
});

// Phase 2: Native Signup API
app.post("/signup", async (c) => {
  try {
    const { email, password, username } = await c.req.json();

    if (
      typeof email !== "string" ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      email.length > 254 ||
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
      where: { email: email.toLowerCase() },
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
        email: email.toLowerCase(),
        password: hashedPassword,
        username: username.trim(),
      },
    });

    await issueSession(c, newUser.id);
    return c.json({
      success: true,
      user: { id: newUser.id, username: newUser.username },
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

    if (
      typeof email !== "string" ||
      email.length > 254 ||
      typeof password !== "string" ||
      password.length > 128
    ) {
      return c.json({ success: false, error: "Invalid credentials" }, 401);
    }

    const user = await prisma.user.findUnique({
      where: { email: email.toLowerCase() },
    });
    if (!user || !user.password) {
      return c.json({ success: false, error: "Invalid credentials" }, 401);
    }

    const isValid = await bcrypt.compare(password, user.password);
    if (!isValid) {
      return c.json({ success: false, error: "Invalid credentials" }, 401);
    }

    await issueSession(c, user.id);
    return c.json({
      success: true,
      user: { id: user.id, username: user.username },
    });
  } catch (error) {
    console.error("Login error:", error);
    return c.json({ success: false, error: "Login failed" }, 500);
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
    try {
      const verdict = await validateCode(runtime, code, testCases);
      status = verdict.allPassed ? "Pass" : "Fail";
    } catch {
      return c.json({ success: false, error: "Isolated grading is unavailable; retry shortly" }, 503);
    }
    const submission = await prisma.submission.create({
      data: { userId, questionId, code, language: runtime, status, gradedAt: new Date() },
    });
    return c.json({ success: true, data: submission });
  } catch (error) {
    console.error("Submission error:", error instanceof Error ? error.name : "UnknownError");
    return c.json({ success: false, error: "Failed to record submission" }, 500);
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
  const claims = readSession(c);
  if (claims) await prisma.accountSession.deleteMany({ where: claims });
  deleteCookie(c, SESSION_COOKIE, { path: "/", secure: isProduction, httpOnly: true, sameSite: "Lax" });
  return c.json({ success: true });
});

export default app;

if (!process.env.VERCEL) {
  startPipelineWorker();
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
