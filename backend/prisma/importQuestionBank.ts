import "dotenv/config";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { prisma } from "../src/db.js";

type SourceQuestion = {
  id: string;
  title: string;
  title_slug?: string;
  source?: string;
  link?: string;
  type?: string;
  difficulty?: string;
  category?: string;
  topics?: string[];
  companies?: string[];
  software_roles?: string[];
  workflow_phase?: number;
  description: string;
  constraints?: string[];
  examples?: Array<{ input?: string; output?: string; explanation?: string }>;
  evaluation_rubric?: string[];
};

const questionInputs: Record<string, string[]> = {
  "lc-two-sum": [
    "4\n2 7 11 15\n9", "2\n3 3\n6", "5\n-3 4 1 7 8\n5", "5\n1 2 3 4 5\n9",
    "6\n0 4 3 0 9 2\n0", "6\n-10 -2 7 12 5 3\n5", "4\n1000000000 -1000000000 17 19\n0",
    "3\n-5 -1 -4\n-9", "8\n1 4 6 8 2 7 3 9\n10", "2\n-1 1\n0",
  ],
  "lc-longest-substring": ["abcabcbb", "bbbbb", "pwwkew", "", " ", "a", "dvdf", "abba", "tmmzuxt", "abcdefghijklmnopqrstuvwxyz"],
  "lc-trapping-rain-water": [
    "0 1 0 2 1 0 1 3 2 1 2 1", "", "5", "1 2 3 4 5", "5 4 3 2 1", "3 0 2 0 4",
    "4 2 0 3 2 5", "2 2 2 2", "100000 0 100000", "0 0 0 0 0 0 0",
  ],
  "lc-valid-parentheses": ["()[]{}", "", "(", ")", "([)]", "{[()()]}", "((()))", "[]{}()", "[", "{}{{[]}}"],
  "lc-kth-largest": [
    "2\n3 2 1 5 6 4", "1\n9", "5\n7 4 6 3 9 1", "4\n3 2 3 1 2 4 5 5 6", "1\n-8 -3 -10 -1",
    "4\n5 5 5 5 5 5", "3\n-5 -2 -9 -1 -7", "2\n2147483647 -2147483648 0", "1\n1 2 3 4 5", "5\n8 1 8 2 8 3 8 4 8",
  ],
  "lc-merge-k-lists": [
    "1 4 5;1 3 4;2 6", "", ";;", "-3 0;;-2 4", "9", "1 1 1;1 1;1",
    "-10 -5 0;2 3 8", ";1 2 3", "1 2 3;", "1000000000; -1000000000 0",
  ],
  "lc-number-islands": [
    "11110;11010;11000;00000", "1", "0", "10;01", "111;111", "101;010;101",
    "11000;11000;00100;00011", "000;000", "1001;0000;1001", "111;101;111",
  ],
  "lc-edit-distance": [
    "horse|ros", "intention|execution", "abc|abc", "|abc", "abc|", "|", "a|b", "kitten|sitting", "flaw|lawn", "abcd|abdc",
  ],
  "lc-best-stock": [
    "7 1 5 3 6 4", "7 6 4 3 1", "1 2 3 4 5", "5", "3 3 3 3", "2 1 4 1 7", "1 5 2 8", "9 1 2 3 0 10",
    "1000000000 0 1000000000", "4 2 7 1 8 3 9",
  ],
  "lc-group-anagrams": [
    "eat tea tan ate nat bat", "", "a", "abc bca xyz", "listen silent enlist google", "ab ba abc cab bca", "a a aa",
    "z x y", "rat tar art car arc", "abc def ghi",
  ],
  "lc-median-sorted": [
    "1 3;2", "1 2;3 4", ";1 2 3", "1 2 3;", "1;2", "0 0;0 0", "-5 -1;0 7", "1 2;", ";-4 -2", "1 3 8;2 7 10 11",
  ],
};

function line(input: string) { return input.replace(/\r?\n$/, ""); }
function numbers(text: string) { return text.trim() ? text.trim().split(/\s+/).map(Number) : []; }

function expected(questionId: string, input: string): string {
  const raw = line(input);
  if (questionId === "lc-two-sum") {
    const values = numbers(raw);
    const n = values[0]; const array = values.slice(1, n + 1); const target = values[n + 1];
    for (let j = 1; j < n; j++) for (let i = 0; i < j; i++) if (array[i] + array[j] === target) return `${i} ${j}`;
    throw new Error("Two Sum fixture has no pair");
  }
  if (questionId === "lc-longest-substring") {
    let start = 0; let best = 0; const last = new Map<string, number>();
    for (let i = 0; i < raw.length; i++) { const ch = raw[i]; start = Math.max(start, (last.get(ch) ?? -1) + 1); last.set(ch, i); best = Math.max(best, i - start + 1); }
    return String(best);
  }
  if (questionId === "lc-trapping-rain-water") {
    const heights = numbers(raw); let left = 0; let right = heights.length - 1; let leftMax = 0; let rightMax = 0; let water = 0;
    while (left < right) { if (heights[left] <= heights[right]) { leftMax = Math.max(leftMax, heights[left]); water += leftMax - heights[left++]; } else { rightMax = Math.max(rightMax, heights[right]); water += rightMax - heights[right--]; } }
    return String(water);
  }
  if (questionId === "lc-valid-parentheses") {
    const stack: string[] = []; const pairs: Record<string, string> = { ")": "(", "]": "[", "}": "{" };
    for (const ch of raw) { if ("([{ ".includes(ch) && ch !== " ") stack.push(ch); else if (pairs[ch] && stack.pop() !== pairs[ch]) return "false"; }
    return stack.length === 0 ? "true" : "false";
  }
  if (questionId === "lc-kth-largest") { const values = numbers(raw); const k = values[0]; return String(values.slice(1).sort((a, b) => b - a)[k - 1]); }
  if (questionId === "lc-merge-k-lists") { return (raw ? raw.split(";").flatMap(numbers).sort((a, b) => a - b) : []).join(" "); }
  if (questionId === "lc-number-islands") {
    const grid = raw.split(";").map((row) => [...row]); const rows = grid.length; const cols = grid[0]?.length || 0; let count = 0;
    const visit = (r: number, c: number) => { if (r < 0 || c < 0 || r >= rows || c >= cols || grid[r][c] !== "1") return; grid[r][c] = "0"; visit(r - 1, c); visit(r + 1, c); visit(r, c - 1); visit(r, c + 1); };
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (grid[r][c] === "1") { count++; visit(r, c); }
    return String(count);
  }
  if (questionId === "lc-edit-distance") {
    const [a = "", b = ""] = raw.split("|"); const dp = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => i === 0 ? j : j === 0 ? i : 0));
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return String(dp[a.length][b.length]);
  }
  if (questionId === "lc-best-stock") {
    let low = Number.POSITIVE_INFINITY; let profit = 0;
    for (const price of numbers(raw)) { profit = Math.max(profit, price - low); low = Math.min(low, price); }
    return String(profit);
  }
  if (questionId === "lc-group-anagrams") {
    const groups = new Map<string, string[]>();
    for (const word of raw.trim().split(/\s+/).filter(Boolean)) { const key = [...word].sort().join(""); groups.set(key, [...(groups.get(key) || []), word]); }
    const ordered = [...groups.values()].map((words) => words.sort()).sort((a, b) => a[0].localeCompare(b[0], "en", { sensitivity: "variant" }));
    return ordered.map((words) => words.join(",")).join("|");
  }
  if (questionId === "lc-median-sorted") {
    const [leftRaw = "", rightRaw = ""] = raw.split(";"); const merged = [...numbers(leftRaw), ...numbers(rightRaw)].sort((a, b) => a - b);
    const middle = Math.floor(merged.length / 2); const median = merged.length % 2 ? merged[middle] : (merged[middle - 1] + merged[middle]) / 2;
    return String(median);
  }
  throw new Error(`No test oracle for ${questionId}`);
}

function normalized(value: string) { return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " "); }

async function main() {
  const root = resolve(fileURLToPath(new URL("../..", import.meta.url)));
  const sourcePath = resolve(root, "frontend/public/questions.json");
  const source = JSON.parse(await readFile(sourcePath, "utf8")) as SourceQuestion[];
  const casesById = new Map(Object.entries(questionInputs));
  const allTags = [...new Set(source.flatMap((q) => [...(q.topics || []), q.category || ""]).map(normalized).filter(Boolean))];
  const aliases = await prisma.skillAlias.findMany({ where: { normalized: { in: allTags } }, select: { normalized: true, skillId: true } });
  const skillIdsByTag = new Map<string, string[]>();
  for (const alias of aliases) skillIdsByTag.set(alias.normalized, [...(skillIdsByTag.get(alias.normalized) || []), alias.skillId]);
  let imported = 0; let linked = 0;

  for (const item of source) {
    const testCases = (casesById.get(item.id) || []).map((input) => ({ input: input.endsWith("\n") ? input : `${input}\n`, expectedOutput: expected(item.id, input) }));
    if (item.type === "Programming" && testCases.length !== 10) throw new Error(`${item.id} must have exactly 10 verified-format cases`);
    const tags = [...new Set([...(item.topics || []), item.category || ""].filter(Boolean))];
    const metadata = {
      source: item.source || "Job Way curated bank",
      sourceId: item.id,
      sourceSlug: item.title_slug || null,
      sourceUrl: item.link || null,
      sourceVerified: Boolean(item.verified),
      workflowPhase: item.workflow_phase ?? null,
      softwareRoles: item.software_roles || [],
      tags,
      constraints: item.constraints || [],
      examples: item.examples || [],
      evaluationRubric: item.evaluation_rubric || [],
      testCaseCount: testCases.length,
    };
    const where = { OR: [{ id: item.id }, { title: item.title }] };
    const existing = await prisma.question.findFirst({ where, select: { id: true, metadata: true } });
    const oldMetadata = existing?.metadata && typeof existing.metadata === "object" && !Array.isArray(existing.metadata)
      ? existing.metadata as Record<string, unknown>
      : {};
    const data = {
      title: item.title,
      description: item.description,
      category: item.category || "General",
      subtopic: item.topics?.[0] || "General",
      type: item.type || "Programming",
      difficulty: item.difficulty || "Medium",
      companies: item.companies || [],
      testCases: testCases as any,
      gradingReviewedAt: item.type === "Programming" ? new Date() : null,
      metadata: { ...oldMetadata, ...metadata } as any,
    };
    const question = existing
      ? await prisma.question.update({ where: { id: existing.id }, data })
      : await prisma.question.create({ data: { id: item.id, ...data } });
    imported++;

    const topicTags = [...new Set([...(item.topics || []), item.category || ""].map(normalized).filter(Boolean))];
    for (const tag of topicTags) {
      for (const skillId of new Set(skillIdsByTag.get(tag) || [])) {
        await prisma.questionSkill.upsert({
          where: { questionId_skillId: { questionId: question.id, skillId } },
          create: { questionId: question.id, skillId, source: "QUESTION_BANK_TOPIC", confidence: 0.9 },
          update: { source: "QUESTION_BANK_TOPIC", confidence: 0.9 },
        });
        linked++;
      }
    }
  }
  console.log(`Imported/updated ${imported} questions; refreshed ${linked} skill links; coding questions have 10 test cases each.`);
}

try { await main(); }
finally { await prisma.$disconnect(); }
