import assert from "node:assert/strict";
import { test } from "node:test";
import jwt from "jsonwebtoken";
import type { Prisma } from "@prisma/client";

process.env.VERCEL = "1";
process.env.JWT_SECRET = "security-tests-only-signing-secret".repeat(2);
process.env.EXECUTOR_TOKEN = "security-tests-only-executor-token".repeat(2);

const { default: app } = await import("./index.js");
const { prisma } = await import("./db.js");
const userId = "synthetic-user";
const sessionId = "synthetic-session";
const token = jwt.sign({ id: userId }, process.env.JWT_SECRET, {
  audience: "job-way-web", issuer: "job-way", expiresIn: 3600, jwtid: sessionId,
});
const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };

function stub(target: object, key: string, value: unknown) {
  const original = Reflect.get(target, key);
  assert(Reflect.set(target, key, value));
  return () => { Reflect.set(target, key, original); };
}

test("only the isolated grader can record a passing verdict", async () => {
  const calls = [
    stub(prisma.accountSession, "findFirst", async () => ({ id: sessionId })),
    stub(prisma, "$queryRaw", async () => [{ count: 1 }]),
    stub(prisma.question, "findUnique", async () => ({
      type: "Programming", gradingReviewedAt: new Date(),
      testCases: [{ input: "sample", expectedOutput: "fixture" }],
    })),
    stub(globalThis, "fetch", async () => Response.json({
      allPassed: false, passedCount: 0, totalCount: 1,
    })),
    stub(prisma.submission, "create", async ({ data }: Prisma.SubmissionCreateArgs) => ({
      ...data, id: "fixture-submission",
    })),
  ];
  try {
    const response = await app.request("/submissions", {
      method: "POST", headers,
      body: JSON.stringify({ questionId: "fixture-question", status: "Pass", code: "print(0)", language: "python" }),
    });
    assert.equal(response.status, 200);
    const { data } = await response.json();
    assert.equal(data.status, "Fail");
    assert.equal(data.userId, userId);
  } finally {
    for (const restore of calls) restore();
  }
});

test("logout revokes the session on the server", async () => {
  let active = true;
  const session = stub(prisma.accountSession, "findFirst", async () =>
    active ? { id: sessionId } : null);
  const removal = stub(prisma.accountSession, "deleteMany", async ({ where }: Prisma.AccountSessionDeleteManyArgs) => {
    assert.deepEqual(where, { id: sessionId, userId });
    active = false;
    return { count: 1 };
  });
  try {
    const before = await app.request("/users/different-user", { headers });
    assert.equal(before.status, 403);
    const logout = await app.request("/logout", { method: "POST", headers });
    assert.equal(logout.status, 200);
    const after = await app.request("/users/different-user", { headers });
    assert.equal(after.status, 401);
  } finally {
    session();
    removal();
  }
});
