export const programmingLanguages = ["python", "javascript", "c", "cpp", "java"];

export function parseTestCases(value: unknown) {
  if (!Array.isArray(value) || !value.length || value.length > 10) return null;
  const cases: { input: unknown; expectedOutput: unknown }[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object" || Array.isArray(item) || item.input == null) return null;
    const expectedOutput = item.expectedOutput ?? item.expected ?? item.output;
    if (expectedOutput == null) return null;
    const fields = [item.input, expectedOutput];
    if (fields.some(field => Buffer.byteLength(typeof field === "string" ? field : JSON.stringify(field)) > 64_000)) {
      return null;
    }
    cases.push({ input: item.input, expectedOutput });
  }
  return cases;
}

export async function validateCode(
  language: string,
  code: string,
  testCases: NonNullable<ReturnType<typeof parseTestCases>>,
) {
  const executorUrl = (process.env.EXECUTOR_URL || "http://127.0.0.1:8080").replace(/\/+$/, "");
  const executorToken = (process.env.EXECUTOR_TOKEN || "").trim();
  if (executorToken.length < 32) throw new Error("Executor is unconfigured");
  const response = await fetch(`${executorUrl}/validate`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${executorToken}` },
    body: JSON.stringify({ language, code, testCases }),
    redirect: "error",
    signal: AbortSignal.timeout(55_000),
  });
  if (!response.ok) throw new Error(`Executor returned HTTP ${response.status}`);
  const result = await response.json();
  if (
    result?.totalCount !== testCases.length ||
    !Number.isInteger(result.passedCount) ||
    result.passedCount < 0 ||
    result.passedCount > testCases.length ||
    result.allPassed !== (result.passedCount === testCases.length)
  ) {
    throw new Error("Invalid executor verdict");
  }
  return result as {
    allPassed: boolean;
    passedCount: number;
    totalCount: number;
    stage?: string;
    error?: string;
    results?: { passed: boolean; actualOutput?: string; expectedOutput?: string; error?: string; timeMs?: number }[];
  };
}
