import { Groq } from "groq-sdk";
import type { ChatCompletionCreateParamsNonStreaming } from "groq-sdk/resources/chat/completions";
import { prisma } from "./db.js";
import { consumeRateLimit } from "./rateLimit.js";

const requestsPerMinute = boundedInteger(process.env.GROQ_REQUESTS_PER_MINUTE, 20, 1, 120);
const maxRetries = boundedInteger(process.env.GROQ_MAX_RETRIES, 2, 0, 5);
const requestStarts: number[] = [];
const minRequestIntervalMs = Math.ceil(60_000 / requestsPerMinute);
let lastRequestStartedAt = 0;
let blockedUntil = 0;
let scheduling = Promise.resolve();
let client: Groq | undefined;

function boundedInteger(value: string | undefined, fallback: number, min: number, max: number) {
  const parsed = Number(value);
  return Number.isInteger(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
}

function getClient() {
  if (client) return client;
  const apiKey = (process.env.GROQ_API_KEY || "").trim().replace(/^['"]|['"]$/g, "");
  if (!apiKey) throw new Error("AI_PROVIDER_NOT_CONFIGURED");
  // Retries and request pacing are centralized below so the SDK cannot multiply them.
  client = new Groq({ apiKey, maxRetries: 0 });
  return client;
}

function wait(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, Math.max(0, ms)));
}

function errorStatus(error: any) {
  return Number(error?.status || error?.statusCode || 0);
}

function retryAfterMs(error: any) {
  const headers = error?.headers;
  const value = typeof headers?.get === "function"
    ? headers.get("retry-after")
    : headers?.["retry-after"] ?? headers?.["Retry-After"];
  if (typeof value !== "string" || !value.trim()) return 0;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(0, date - Date.now()) : 0;
}

async function reserveRequestSlot() {
  let release!: () => void;
  const previous = scheduling;
  scheduling = new Promise<void>((resolve) => { release = resolve; });
  await previous;
  try {
    while (true) {
      const now = Date.now();
      while (requestStarts.length && requestStarts[0] <= now - 60_000) requestStarts.shift();
      const intervalWait = Math.max(0, lastRequestStartedAt + minRequestIntervalMs - now);
      const windowWait = requestStarts.length >= requestsPerMinute
        ? Math.max(0, requestStarts[0] + 60_000 - now)
        : 0;
      const waitMs = Math.max(intervalWait, windowWait, blockedUntil - now, 0);
      if (!waitMs) {
        // Persist the provider-wide window in PostgreSQL so multiple backend instances
        // share one allowance. The local pacing below also prevents single-instance bursts.
        const reserved = await consumeRateLimit("groq:requests:global", requestsPerMinute, 60_000);
        if (reserved) {
          const startedAt = Date.now();
          requestStarts.push(startedAt);
          lastRequestStartedAt = startedAt;
          return;
        }
        const bucket = await prisma.rateLimitBucket.findUnique({
          where: { key: "groq:requests:global" },
          select: { expiresAt: true },
        });
        await wait(Math.max(250, (bucket?.expiresAt.getTime() || Date.now() + 1_000) - Date.now()));
        continue;
      }
      await wait(waitMs);
    }
  } finally {
    release();
  }
}

/** Shared, process-local pacing and bounded retry for every Groq call in this backend. */
export async function groqChatCompletion(body: ChatCompletionCreateParamsNonStreaming) {
  const groq = getClient();
  for (let attempt = 0; ; attempt += 1) {
    await reserveRequestSlot();
    try {
      return await groq.chat.completions.create(body);
    } catch (error) {
      const status = errorStatus(error);
      const retryable = status === 429 || status >= 500;
      if (!retryable || attempt >= maxRetries) throw error;

      const providerDelay = retryAfterMs(error);
      const backoff = Math.min(30_000, 1_000 * 2 ** attempt);
      const delay = Math.max(providerDelay, backoff);
      // A 429 applies to shared quota; pause later requests from this process too.
      if (status === 429) blockedUntil = Math.max(blockedUntil, Date.now() + delay);
      await wait(delay);
    }
  }
}
