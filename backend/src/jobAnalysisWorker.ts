import { randomUUID } from "node:crypto";
import { prisma } from "./db.js";
import { processJobDescription } from "./jobDescriptionProcessor.js";

const maxAttempts = 4;
const leaseMs = 120_000;
const pollMs = Math.max(1_000, Number(process.env.JOB_ANALYSIS_POLL_MS || 2_000));
let ticking = false;

async function processNextJob() {
  if (ticking) return;
  ticking = true;
  try {
    const now = new Date();
    const job = await prisma.jobAnalysisJob.findFirst({
      where: {
        OR: [
          { state: "QUEUED", availableAt: { lte: now } },
          { state: "RUNNING", leaseUntil: { lt: now } },
        ],
      },
      orderBy: [{ availableAt: "asc" }, { createdAt: "asc" }],
    });
    if (!job) return;

    const eligible = job.state === "QUEUED"
      ? { state: "QUEUED" as const, availableAt: { lte: now } }
      : { state: "RUNNING" as const, leaseUntil: { lt: now } };
    const leaseToken = randomUUID();
    const claimed = await prisma.jobAnalysisJob.updateMany({
      where: { id: job.id, ...eligible },
      data: { state: "RUNNING", attempts: { increment: 1 }, leaseUntil: new Date(Date.now() + leaseMs), leaseToken },
    });
    if (claimed.count !== 1) return;
    const heartbeat = setInterval(() => {
      void prisma.jobAnalysisJob.updateMany({ where: { id: job.id, state: "RUNNING", leaseToken }, data: { leaseUntil: new Date(Date.now() + leaseMs) } }).catch(() => undefined);
    }, Math.floor(leaseMs / 3));

    try {
      await processJobDescription(job.jobTargetId);
      await prisma.jobAnalysisJob.updateMany({
        where: { id: job.id, state: "RUNNING", leaseToken },
        data: { state: "DONE", leaseUntil: null, leaseToken: null, lastError: null },
      });
    } catch (error) {
      const attempt = job.attempts + 1;
      const transient = error instanceof Error && ["AI_PROVIDER_NOT_CONFIGURED", "NO_REQUIREMENTS_EXTRACTED", "NO_MAPPABLE_REQUIREMENTS"].includes(error.message) === false;
      const retry = transient && attempt < maxAttempts;
      await prisma.$transaction(async (tx) => {
        await tx.jobAnalysisJob.updateMany({
          where: { id: job.id, state: "RUNNING", leaseToken },
          data: {
            state: retry ? "QUEUED" : "FAILED",
            availableAt: retry ? new Date(Date.now() + Math.min(300_000, 3_000 * 2 ** Math.min(attempt - 1, 6))) : new Date(),
            leaseUntil: null,
            leaseToken: null,
            lastError: error instanceof Error ? error.message.slice(0, 120) : "UNKNOWN_ERROR",
          },
        });
        if (!retry) {
          await tx.jobTarget.updateMany({ where: { id: job.jobTargetId, status: "ANALYZING" }, data: { status: "FAILED", failureCode: error instanceof Error ? error.message.slice(0, 120) : "UNKNOWN_ERROR" } });
        }
      });
    } finally {
      clearInterval(heartbeat);
    }
  } catch (error) {
    console.error("Job analysis worker tick failed:", error instanceof Error ? error.name : "UnknownError");
  } finally {
    ticking = false;
  }
}

export function startJobAnalysisWorker() {
  const timer = setInterval(() => void processNextJob(), pollMs);
  timer.unref?.();
  void processNextJob();
}
