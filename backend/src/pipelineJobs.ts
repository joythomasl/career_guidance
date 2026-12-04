import { randomUUID } from "node:crypto";
import { processQuestionInBackground } from "./aiProcessor.js";
import { prisma } from "./db.js";

const maxAttempts = Math.max(1, Number(process.env.PIPELINE_MAX_ATTEMPTS || 20));
const leaseMs = Math.max(60_000, Number(process.env.PIPELINE_LEASE_MS || 120_000));
const pollMs = Math.max(250, Number(process.env.PIPELINE_POLL_MS || 1_000));
let ticking = false;

async function recoverUnqueuedQuestions() {
  for (;;) {
    const pending = await prisma.stagedQuestion.findMany({
      where: { status: { in: ["PENDING_AI", "PENDING_SANDBOX"] }, jobs: { none: {} } },
      select: { id: true },
      take: 100,
    });
    if (!pending.length) return;
    await prisma.pipelineJob.createMany({
      data: pending.map(({ id }) => ({ questionId: id })),
      skipDuplicates: true,
    });
    if (pending.length < 100) return;
  }
}

async function processNextJob() {
  if (ticking) return;
  ticking = true;
  try {
    const now = new Date();
    const job = await prisma.pipelineJob.findFirst({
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
      ? { state: "QUEUED", availableAt: { lte: now } }
      : { state: "RUNNING", leaseUntil: { lt: now } };
    const leaseToken = randomUUID();
    const claimed = await prisma.pipelineJob.updateMany({
      where: { id: job.id, ...eligible },
      data: { state: "RUNNING", attempts: { increment: 1 }, leaseUntil: new Date(Date.now() + leaseMs), leaseToken },
    });
    if (claimed.count !== 1) return;

    const heartbeat = setInterval(() => {
      void prisma.pipelineJob.updateMany({
        where: { id: job.id, state: "RUNNING", leaseToken },
        data: { leaseUntil: new Date(Date.now() + leaseMs) },
      }).catch(() => {});
    }, Math.max(15_000, Math.floor(leaseMs / 3)));

    try {
      await processQuestionInBackground(job.questionId);
      const question = await prisma.stagedQuestion.findUnique({ where: { id: job.questionId }, select: { status: true } });
      const stillPending = question && ["PENDING_AI", "PENDING_SANDBOX"].includes(question.status);
      const failed = question?.status.startsWith("FAILED") || false;
      const attempt = job.attempts + 1;
      const retry = stillPending && attempt < maxAttempts;
      await prisma.pipelineJob.updateMany({
        where: { id: job.id, state: "RUNNING", leaseToken },
        data: {
          state: retry ? "QUEUED" : stillPending || failed ? "FAILED" : "DONE",
          availableAt: retry ? new Date(Date.now() + Math.min(300_000, 2_000 * 2 ** Math.min(attempt - 1, 7))) : new Date(),
          leaseUntil: null,
          leaseToken: null,
          lastError: failed ? question?.status : stillPending ? "Processing returned without a terminal question status" : null,
        },
      });
    } catch (error) {
      const attempt = job.attempts + 1;
      const retry = attempt < maxAttempts;
      await prisma.pipelineJob.updateMany({
        where: { id: job.id, state: "RUNNING", leaseToken },
        data: {
          state: retry ? "QUEUED" : "FAILED",
          availableAt: new Date(Date.now() + Math.min(300_000, 2_000 * 2 ** Math.min(attempt - 1, 7))),
          leaseUntil: null,
          leaseToken: null,
          lastError: error instanceof Error ? error.name.slice(0, 120) : "UnknownError",
        },
      });
    } finally {
      clearInterval(heartbeat);
    }
  } finally {
    ticking = false;
  }
}

export function startPipelineWorker() {
  void recoverUnqueuedQuestions().catch(() => {});
  const handleWorkerError = (error: unknown) => {
    console.error(
      "Question processing worker tick failed:",
      error instanceof Error ? error.name : "UnknownError",
    );
  };
  const timer = setInterval(() => void processNextJob().catch(handleWorkerError), pollMs);
  timer.unref?.();
  void processNextJob().catch(handleWorkerError);
}
