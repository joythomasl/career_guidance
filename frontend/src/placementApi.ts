import { API_BASE as ACCOUNT_API_BASE } from "./apiBase";
import { useAuthStore } from "./store/useAuthStore";

export const API_BASE =
  import.meta.env.VITE_PLACEMENT_API ||
  (import.meta.env.DEV ? "http://127.0.0.1:8000" : "");

export type Difficulty = "Easy" | "Medium" | "Hard";
export interface Question {
  id: string;
  title: string;
  title_slug: string;
  source: string;
  type: string;
  difficulty: Difficulty;
  category: string;
  topics: string[];
  workflow_phase: number;
  software_roles: string[];
  companies: string[];
  description: string;
  starter_code: Record<string, string>;
  reference_solution?: Record<string, string>;
  test_cases: Array<{ input: string; expected: string }>;
  related_videos?: { topic_video?: Video; problem_videos?: Video[] };
  solved?: boolean;
  opted_out?: boolean;
  is_database_question?: boolean;
  database_question_id?: string;
}
export interface Video {
  video_id: string;
  title: string;
  channel: string;
}
export interface Role {
  id: string;
  title: string;
  icon?: string;
  summary: string;
  rationale: string;
  key_topics: string[];
  skill_map?: RoleSkillMap[];
  top_hiring_companies: string[];
  phases: Array<{
    number: number;
    title: string;
    description: string;
    topics: string[];
  }>;
  question_count?: number;
}
export interface RoleSkillMap {
  name: string;
  category: string;
  phase: number;
  importance: number;
  targetLevel: string | null;
}
export interface Company {
  name: string;
  problem_count: number;
  easy_pct: number;
  medium_pct: number;
  hard_pct: number;
  top_topics: string[];
}
export interface Phase {
  number: number;
  title: string;
  description: string;
  questions_by_difficulty: Record<Difficulty, Question[]>;
  opted_out_questions: Question[];
  total: number;
  solved: number;
  opted_out: number;
  progress_percentage: number;
}
export interface Workflow {
  mode: "role" | "company";
  target_id: string;
  title: string;
  overall_progress: number;
  phases: Phase[];
  skill_map?: RoleSkillMap[];
}

const LOCAL_SOLVED_KEY = "jobway-solved-questions";
const CHECKPOINT_COUNT = 16;

export interface ActiveWorkflowSelection {
  mode: "role" | "company";
  target_id: string;
}

export function getLocalSolvedQuestionIds(): string[] {
  try {
    const value = JSON.parse(localStorage.getItem(LOCAL_SOLVED_KEY) || "[]");
    return Array.isArray(value)
      ? value.filter((id): id is string => typeof id === "string")
      : [];
  } catch {
    return [];
  }
}

export function markQuestionSolvedLocally(questionId: string) {
  const solved = new Set(getLocalSolvedQuestionIds());
  solved.add(questionId);
  localStorage.setItem(LOCAL_SOLVED_KEY, JSON.stringify([...solved]));
}

export function getActiveWorkflowSelection(): ActiveWorkflowSelection {
  try {
    const value = JSON.parse(
      localStorage.getItem("jobway-active-workflow") || "null",
    ) as Partial<ActiveWorkflowSelection> | null;
    if (
      value &&
      (value.mode === "role" || value.mode === "company") &&
      typeof value.target_id === "string"
    ) {
      return { mode: value.mode, target_id: value.target_id };
    }
  } catch {
    /* Fall through to the default path. */
  }
  return { mode: "role", target_id: "backend_swe" };
}

export function getLocalCheckpointChecks(
  mode: "role" | "company",
  targetId: string,
): Record<string, boolean> {
  if (!useAuthStore.getState().isAuthenticated) return {};
  try {
    const value = JSON.parse(
      localStorage.getItem(`jobway-checks:${mode}:${targetId}`) || "{}",
    );
    return value && typeof value === "object"
      ? (value as Record<string, boolean>)
      : {};
  } catch {
    return {};
  }
}

export function getCompletedCheckpointCount(
  mode: "role" | "company",
  targetId: string,
): number {
  return Math.min(
    CHECKPOINT_COUNT,
    Object.values(getLocalCheckpointChecks(mode, targetId)).filter(Boolean)
      .length,
  );
}

export function calculateWorkflowTaskProgress(
  workflow: Workflow,
  completedCheckpoints: number,
): number {
  const requiredProblems = workflow.phases.reduce(
    (sum, phase) => sum + Math.max(0, phase.total - phase.opted_out),
    0,
  );
  const solvedProblems = workflow.phases.reduce(
    (sum, phase) =>
      sum + Math.min(phase.solved, Math.max(0, phase.total - phase.opted_out)),
    0,
  );
  const totalTasks = requiredProblems + CHECKPOINT_COUNT;
  const completedTasks =
    solvedProblems + Math.min(CHECKPOINT_COUNT, completedCheckpoints);
  return totalTasks ? Math.round((completedTasks / totalTasks) * 100) : 0;
}

function applyLocalProgress(workflow: Workflow): Workflow {
  const solvedIds = new Set(getLocalSolvedQuestionIds());
  const phases = workflow.phases.map((phase) => {
    const questionsByDifficulty = Object.fromEntries(
      Object.entries(phase.questions_by_difficulty).map(
        ([difficulty, items]) => [
          difficulty,
          items.map((question) => ({
            ...question,
            solved: question.solved || solvedIds.has(question.id),
          })),
        ],
      ),
    ) as Record<Difficulty, Question[]>;
    const available = Object.values(questionsByDifficulty).flat();
    const solved = available.filter((question) => question.solved).length;
    const optedOut = phase.opted_out_questions.length;
    const total = available.length + optedOut;
    const required = Math.max(0, total - optedOut);
    return {
      ...phase,
      questions_by_difficulty: questionsByDifficulty,
      total,
      solved,
      opted_out: optedOut,
      progress_percentage: required ? Math.round((solved / required) * 100) : 0,
    };
  });
  const total = phases.reduce(
    (sum, phase) => sum + Math.max(0, phase.total - phase.opted_out),
    0,
  );
  const solved = phases.reduce((sum, phase) => sum + phase.solved, 0);
  return {
    ...workflow,
    phases,
    overall_progress: total ? Math.round((solved / total) * 100) : 0,
  };
}

function normalizeTopic(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "").replace(/s$/, "");
}

function questionsForRolePhase(role: Role, phaseNumber: number, candidates: Question[]): Question[] {
  const mappedSkills = role.skill_map?.filter((skill) => skill.phase === phaseNumber).map((skill) => skill.name) || [];
  const staticTopics = role.phases.find((phase) => phase.number === phaseNumber)?.topics || [];
  const relevantTopics = new Set([...mappedSkills, ...staticTopics].map(normalizeTopic));
  if (relevantTopics.size) {
    return candidates.filter((question) => {
      const questionTopics = [...question.topics, question.category].map(normalizeTopic);
      return questionTopics.some((topic) => relevantTopics.has(topic));
    });
  }
  // An untagged phase can use questions explicitly curated for this role only.
  return candidates.filter((question) => question.software_roles?.includes(role.id));
}

function applyRoleQuestionMap(workflow: Workflow, role: Role, questionPool: Question[]): Workflow {
  const phases = workflow.phases.map((phase) => {
    const previousQuestions = [
      ...phase.questions_by_difficulty.Easy,
      ...phase.questions_by_difficulty.Medium,
      ...phase.questions_by_difficulty.Hard,
      ...phase.opted_out_questions,
    ];
    const previousById = new Map(previousQuestions.map((question) => [question.id, question]));
    const optedOutIds = new Set(phase.opted_out_questions.map((question) => question.id));
    const candidates = questionPool
      .filter((question) => question.is_database_question || question.workflow_phase === phase.number)
      .map((question) => {
        const previous = previousById.get(question.id);
        return {
          ...previous,
          ...question,
          solved: question.solved || previous?.solved,
          opted_out: question.opted_out || previous?.opted_out,
        };
      });
    const relevant = questionsForRolePhase(role, phase.number, candidates);
    const optedOut = relevant.filter((question) => optedOutIds.has(question.id) || question.opted_out);
    const active = relevant.filter((question) => !optedOutIds.has(question.id) && !question.opted_out);
    const solved = active.filter((question) => question.solved).length;
    const required = active.length;
    return {
      ...phase,
      questions_by_difficulty: {
        Easy: active.filter((question) => question.difficulty === "Easy"),
        Medium: active.filter((question) => question.difficulty === "Medium"),
        Hard: active.filter((question) => question.difficulty === "Hard"),
      },
      opted_out_questions: optedOut,
      total: relevant.length,
      solved,
      opted_out: optedOut.length,
      progress_percentage: required ? Math.round((solved / required) * 100) : 0,
    };
  });
  const total = phases.reduce((sum, phase) => sum + Math.max(0, phase.total - phase.opted_out), 0);
  const solved = phases.reduce((sum, phase) => sum + phase.solved, 0);
  return {
    ...workflow,
    phases,
    overall_progress: total ? Math.round((solved / total) * 100) : 0,
    skill_map: role.skill_map,
  };
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (!response.ok)
    throw new Error(
      (await response.text()) || `Request failed: ${response.status}`,
    );
  return response.json();
}

export async function getRoles(): Promise<Role[]> {
  let roles: Role[];
  try {
    roles = await request<Role[]>("/api/workflows/roles");
  } catch {
    const response = await fetch("/workflows.json");
    roles = (await response.json()).roles;
  }
  try {
    const response = await fetch(`${ACCOUNT_API_BASE}/api/public/prep/roles`);
    if (!response.ok) return roles;
    const data = (await response.json()) as {
      roles?: Array<{
        id: string;
        skills?: Array<Omit<RoleSkillMap, "name" | "category"> & { skill: Pick<RoleSkillMap, "name" | "category"> }>;
      }>;
    };
    const skillMaps = new Map((data.roles || []).map((role) => [
      role.id,
      (role.skills || []).map(({ skill, ...mapping }) => ({ ...mapping, ...skill })),
    ]));
    return roles.map((role) => {
      const skillMap = skillMaps.get(role.id);
      if (!skillMap?.length) return role;
      const orderedSkills = [...skillMap].sort((a, b) => a.phase - b.phase || b.importance - a.importance || a.name.localeCompare(b.name));
      return {
        ...role,
        skill_map: orderedSkills,
        key_topics: [...new Set(orderedSkills.map((skill) => skill.name))],
        phases: role.phases.map((phase) => {
          const topics = orderedSkills.filter((skill) => skill.phase === phase.number).map((skill) => skill.name);
          return topics.length ? { ...phase, topics } : phase;
        }),
      };
    });
  } catch {
    return roles;
  }
}
export async function getCompanies(): Promise<Company[]> {
  let companies: Company[];
  try {
    companies = await request<Company[]>("/api/companies?limit=500");
  } catch {
    const response = await fetch("/company_profiles.json");
    companies = Object.values((await response.json()).companies);
  }

  const questions = await getQuestions();
  const grouped = new Map<string, Question[]>();
  for (const question of questions) {
    for (const company of question.companies || []) {
      const key = company.trim().toLowerCase();
      if (!key) continue;
      const group = grouped.get(key) || [];
      group.push(question);
      grouped.set(key, group);
    }
  }

  const byName = new Map(companies.map((company) => [company.name.toLowerCase(), company]));
  for (const [key, companyQuestions] of grouped) {
    const current = byName.get(key);
    const count = companyQuestions.length;
    const topics = new Map<string, number>();
    for (const question of companyQuestions) {
      for (const topic of question.topics) topics.set(topic, (topics.get(topic) || 0) + 1);
    }
    const difficultyPct = (level: Difficulty) => count
      ? Math.round((companyQuestions.filter((question) => question.difficulty === level).length / count) * 100)
      : 0;
    byName.set(key, {
      name: current?.name || companyQuestions.find((question) => question.companies.some((name) => name.toLowerCase() === key))?.companies.find((name) => name.toLowerCase() === key) || key,
      problem_count: Math.max(current?.problem_count || 0, count),
      easy_pct: difficultyPct("Easy"),
      medium_pct: difficultyPct("Medium"),
      hard_pct: difficultyPct("Hard"),
      top_topics: [...topics.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 6).map(([topic]) => topic),
    });
  }
  return [...byName.values()].filter((company) => company.problem_count > 0);
}

interface ApprovedQuestionRecord {
  id: string;
  title: string;
  description: string;
  category: string;
  subtopic?: string;
  type: string;
  difficulty: string;
  companies?: string[];
  tags?: string[];
  sampleCases?: Array<{ input: unknown; expectedOutput: unknown }>;
}

async function getApprovedQuestionRecords(): Promise<ApprovedQuestionRecord[]> {
  try {
    const response = await fetch(`${ACCOUNT_API_BASE}/questions`, {
      credentials: "include",
      cache: "no-store",
    });
    if (!response.ok) return [];
    const payload = (await response.json()) as { success?: boolean; data?: ApprovedQuestionRecord[] };
    return payload.success && Array.isArray(payload.data) ? payload.data : [];
  } catch {
    return [];
  }
}

async function getPlacementQuestionRecords(): Promise<Question[]> {
  try {
    return await request<Question[]>("/api/questions");
  } catch {
    const response = await fetch("/questions.json");
    return (await response.json()) as Question[];
  }
}

function mapApprovedQuestion(question: ApprovedQuestionRecord, solved: Set<string>): Question {
  const difficulty: Difficulty = question.difficulty === "Easy" || question.difficulty === "Hard"
    ? question.difficulty
    : "Medium";
  const topics = [...new Set([...(question.tags || []), question.subtopic || ""]
    .map((topic) => topic.trim())
    .filter((topic) => topic && topic.toLowerCase() !== "general"))];
  const companies = [...new Set((question.companies || []).map((name) => name.trim()).filter(Boolean))];
  const sampleCases = (question.sampleCases || []).map((test) => ({
    input: typeof test.input === "string" ? test.input : JSON.stringify(test.input ?? ""),
    expected: typeof test.expectedOutput === "string" ? test.expectedOutput : JSON.stringify(test.expectedOutput ?? ""),
  }));
  return {
    id: question.id,
    database_question_id: question.id,
    is_database_question: true,
    title: question.title,
    title_slug: question.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || question.id,
    source: "Approved question bank",
    type: question.type === "Theory" ? "Conceptual" : "Programming",
    difficulty,
    category: question.category || "General",
    topics,
    workflow_phase: 1,
    software_roles: [],
    companies,
    description: question.description,
    starter_code: {
      python: "# Read input from stdin and print your answer.\n",
      java: "import java.util.*;\n\npublic class Main {\n    public static void main(String[] args) {\n        Scanner scanner = new Scanner(System.in);\n        // Read input and print your answer.\n    }\n}\n",
    },
    test_cases: sampleCases,
    solved: solved.has(question.id),
  };
}

function mergeApprovedQuestions(base: Question[], approved: Question[]): Question[] {
  const merged = [...base];
  const byTitle = new Map(merged.map((question, index) => [question.title.trim().toLowerCase(), index]));
  for (const question of approved) {
    const key = question.title.trim().toLowerCase();
    const index = byTitle.get(key);
    if (index === undefined) {
      byTitle.set(key, merged.length);
      merged.push(question);
      continue;
    }
    const existing = merged[index];
    merged[index] = {
      ...existing,
      ...question,
      id: existing.id,
      database_question_id: question.database_question_id,
      is_database_question: true,
      title_slug: existing.title_slug || question.title_slug,
      topics: [...new Set([...existing.topics, ...question.topics])],
      companies: [...new Set([...existing.companies, ...question.companies])],
      test_cases: question.test_cases.length ? question.test_cases : existing.test_cases,
      starter_code: { ...question.starter_code, ...existing.starter_code },
      software_roles: existing.software_roles || [],
      workflow_phase: existing.workflow_phase || question.workflow_phase,
      related_videos: existing.related_videos,
      solved: existing.solved || question.solved,
    };
  }
  return merged;
}

export async function getQuestions(): Promise<Question[]> {
  const solved = new Set(getLocalSolvedQuestionIds());
  const [base, approvedRecords] = await Promise.all([
    getPlacementQuestionRecords(),
    getApprovedQuestionRecords(),
  ]);
  const approved = approvedRecords.map((question) => mapApprovedQuestion(question, solved));
  return mergeApprovedQuestions(base, approved).map((question) => ({
    ...question,
    solved: question.solved || solved.has(question.id) || Boolean(question.database_question_id && solved.has(question.database_question_id)),
  }));
}
export async function selectWorkflow(
  mode: "role" | "company",
  target_id: string,
) {
  localStorage.setItem(
    "jobway-active-workflow",
    JSON.stringify({ mode, target_id }),
  );
  try {
    await request("/api/workflow/select", {
      method: "POST",
      body: JSON.stringify({ mode, target_id }),
    });
  } catch {
    /* local fallback is intentional */
  }
}
export async function getActiveWorkflow(): Promise<Workflow> {
  try {
    const active = await request<Workflow & { active_workflow?: null }>(
      "/api/workflow/active",
    );
    if (active.active_workflow === null) throw new Error("No active workflow");
    const workflow = applyLocalProgress(active);
    if (workflow.mode !== "role") return workflow;
    const [roles, questionPool] = await Promise.all([getRoles(), getQuestions()]);
    const role = roles.find((item) => item.id === workflow.target_id);
    return role?.skill_map?.length ? applyRoleQuestionMap(workflow, role, questionPool) : workflow;
  } catch {
    const selected = getActiveWorkflowSelection();
    const [roles, questions] = await Promise.all([getRoles(), getQuestions()]);
    const role =
      roles.find((item) => item.id === selected.target_id) || roles[0];
    const phases: Phase[] = role.phases.map((definition) => {
      const phaseCandidates = questions.filter((question) => question.workflow_phase === definition.number);
      const companyQuestions = phaseCandidates.filter((question) => question.companies?.some((value) => value.toLowerCase() === selected.target_id.toLowerCase()));
      const source = selected.mode === "company"
        ? companyQuestions.length ? companyQuestions : phaseCandidates
        : questionsForRolePhase(role, definition.number, phaseCandidates);
      return {
        number: definition.number,
        title:
          selected.mode === "company"
            ? `${selected.target_id} — ${definition.title}`
            : definition.title,
        description: definition.description,
        questions_by_difficulty: {
          Easy: source.filter((q) => q.difficulty === "Easy"),
          Medium: source.filter((q) => q.difficulty === "Medium"),
          Hard: source.filter((q) => q.difficulty === "Hard"),
        },
        opted_out_questions: [],
        total: source.length,
        solved: 0,
        opted_out: 0,
        progress_percentage: 0,
      };
    });
    const localWorkflow = applyLocalProgress({
      mode: selected.mode,
      target_id: selected.target_id,
      title:
        selected.mode === "company"
          ? `${selected.target_id} Custom Preparation Path`
          : `${role.title} Workflow`,
      overall_progress: 0,
      phases,
    });
    return selected.mode === "role" && role.skill_map?.length
      ? applyRoleQuestionMap(localWorkflow, role, questions)
      : localWorkflow;
  }
}
export const post = <T>(path: string, body: unknown) =>
  request<T>(path, { method: "POST", body: JSON.stringify(body) });
