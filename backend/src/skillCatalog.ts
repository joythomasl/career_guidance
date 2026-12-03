import { prisma } from "./db.js";

export const starterSkills = [
  { name: "Programming Fundamentals", category: "Programming", aliases: ["Programming", "Programming basics", "Coding fundamentals"] },
  { name: "Data Structures", category: "Algorithms", aliases: ["Data structure"] },
  { name: "Algorithms", category: "Algorithms", aliases: ["Algorithm design"] },
  { name: "Time and Space Complexity", category: "Algorithms", aliases: ["Big O", "Big-O", "Complexity analysis"] },
  { name: "Arrays", category: "Algorithms", aliases: ["Array"] },
  { name: "Strings", category: "Algorithms", aliases: ["String"] },
  { name: "Hash Tables", category: "Algorithms", aliases: ["Hash table", "Hashing", "Hash map", "Hash maps"] },
  { name: "Two Pointers", category: "Algorithms", aliases: ["Two pointer"] },
  { name: "Sliding Window", category: "Algorithms", aliases: [] },
  { name: "Linked Lists", category: "Algorithms", aliases: ["Linked list"] },
  { name: "Stacks and Queues", category: "Algorithms", aliases: ["Stack", "Queue", "Queues"] },
  { name: "Trees", category: "Algorithms", aliases: ["Tree", "Binary tree", "BST"] },
  { name: "Heaps", category: "Algorithms", aliases: ["Heap", "Priority queue"] },
  { name: "Sorting", category: "Algorithms", aliases: ["Sorting algorithms"] },
  { name: "Graphs", category: "Algorithms", aliases: ["Graph"] },
  { name: "Dynamic Programming", category: "Algorithms", aliases: ["DP"] },
  { name: "Backtracking", category: "Algorithms", aliases: [] },
  { name: "Greedy Algorithms", category: "Algorithms", aliases: ["Greedy"] },
  { name: "Math and Discrete Mathematics", category: "Mathematics", aliases: ["Math", "Mathematics", "Discrete math"] },
  { name: "Matrix Algorithms", category: "Algorithms", aliases: ["Matrix", "Matrices"] },
  { name: "SQL", category: "Data", aliases: ["Structured query language"] },
  { name: "Database Systems", category: "Data", aliases: ["DBMS", "Database", "Databases", "Data management"] },
  { name: "Data Modeling", category: "Data", aliases: ["Database design"] },
  { name: "Networking", category: "Systems", aliases: ["Networks", "Computer networks", "Network protocols"] },
  { name: "Operating Systems", category: "Systems", aliases: ["OS", "Operating system"] },
  { name: "Object-Oriented Programming", category: "Programming", aliases: ["OOP", "Object oriented programming"] },
  { name: "System Design", category: "Systems", aliases: ["Systems design", "Distributed systems design"] },
  { name: "Distributed Systems", category: "Systems", aliases: ["Distributed computing"] },
  { name: "Concurrency", category: "Systems", aliases: ["Parallel programming", "Multithreading"] },
  { name: "REST API Design", category: "Software Engineering", aliases: ["REST APIs", "REST API", "API design", "Web services"] },
  { name: "Software Testing", category: "Software Engineering", aliases: ["Testing", "Unit testing", "Test automation"] },
  { name: "Software Engineering", category: "Software Engineering", aliases: ["Software development", "Software architecture"] },
  { name: "Security Fundamentals", category: "Security", aliases: ["Security", "Application security", "Cybersecurity"] },
  { name: "Cloud Computing", category: "Cloud", aliases: ["Cloud", "AWS", "Azure", "Google Cloud", "GCP"] },
  { name: "Cloud Architecture", category: "Cloud", aliases: ["Cloud architecture design", "Cloud solution architecture"] },
  { name: "Reliability Engineering", category: "Systems", aliases: ["Site reliability engineering", "SRE"] },
  { name: "Monitoring and Observability", category: "Systems", aliases: ["Observability", "Monitoring", "Telemetry"] },
  { name: "Incident Management", category: "Systems", aliases: ["Incident response", "Incident handling"] },
  { name: "Machine Learning", category: "AI and Data", aliases: ["ML", "Machine learning systems"] },
  { name: "Artificial Intelligence", category: "AI and Data", aliases: ["AI"] },
  { name: "Data Engineering", category: "Data", aliases: ["Data pipelines", "ETL"] },
  { name: "Frontend Development", category: "Web Development", aliases: ["Frontend", "Front-end development", "UI development"] },
  { name: "Backend Development", category: "Web Development", aliases: ["Backend", "Back-end development", "Server-side development"] },
  { name: "Full-Stack Development", category: "Web Development", aliases: ["Full stack", "Full-stack development"] },
  { name: "Mobile Development", category: "Software Engineering", aliases: ["Mobile development", "Android development", "iOS development"] },
  { name: "Human-Computer Interaction", category: "User Experience", aliases: ["HCI", "User experience", "UX"] },
  { name: "User Interface Design", category: "User Experience", aliases: ["UI", "User interface", "UI design", "Interface design"] },
  { name: "Accessibility", category: "User Experience", aliases: ["Web accessibility", "Inclusive design"] },
  { name: "Data Analytics", category: "AI and Data", aliases: ["Analytics", "Data analysis", "Data analytics"] },
  { name: "Data Visualization", category: "AI and Data", aliases: ["Data visualisation", "Business intelligence reporting", "BI reporting"] },
  { name: "Statistics", category: "Mathematics", aliases: ["Statistical analysis", "Applied statistics"] },
  { name: "Database Administration", category: "Data", aliases: ["Database administrator", "Database operations", "DBA"] },
  { name: "Systems Administration", category: "Systems", aliases: ["System administration", "Linux administration", "Linux systems administration"] },
  { name: "IT Support and Troubleshooting", category: "IT Operations", aliases: ["Technical support", "IT support", "Troubleshooting", "Help desk support"] },
  { name: "Version Control", category: "Software Engineering", aliases: ["Git", "Source control"] },
  { name: "Java", category: "Programming Languages", aliases: ["Java programming"] },
  { name: "Python", category: "Programming Languages", aliases: ["Python programming"] },
  { name: "JavaScript", category: "Programming Languages", aliases: ["JS"] },
  { name: "TypeScript", category: "Programming Languages", aliases: ["TS"] },
  { name: "React", category: "Web Development", aliases: ["React.js", "ReactJS"] },
  { name: "Node.js", category: "Web Development", aliases: ["Node", "NodeJS"] },
  { name: "PostgreSQL", category: "Data", aliases: ["Postgres"] },
  { name: "Docker and Containers", category: "Cloud", aliases: ["Docker", "Containerization"] },
  { name: "Cryptography", category: "Security", aliases: ["Cryptographic algorithms", "Encryption"] },
] as const;

export function normalizeSkillName(value: string) {
  return value.toLocaleLowerCase("en-US").replace(/[^a-z0-9+#.]+/g, " ").trim().replace(/\s+/g, " ");
}

export function skillSlug(value: string) {
  return normalizeSkillName(value).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export async function resolveSkillNames(names: string[]) {
  const aliases = await prisma.skillAlias.findMany({ include: { skill: true } });
  const skills = await prisma.skill.findMany({ where: { active: true } });
  const byName = new Map<string, string[]>();
  for (const skill of skills) {
    const key = normalizeSkillName(skill.name);
    byName.set(key, [...(byName.get(key) || []), skill.id]);
  }
  for (const alias of aliases) {
    const key = normalizeSkillName(alias.normalized || alias.alias);
    byName.set(key, [...(byName.get(key) || []), alias.skillId]);
  }
  return names.map((name) => {
    const ids = [...new Set(byName.get(normalizeSkillName(name)) || [])];
    return { name, skillId: ids.length === 1 ? ids[0] : null, ambiguous: ids.length > 1 };
  });
}

export async function syncQuestionSkills(questionId: string, labels: string[]) {
  const matches = await resolveSkillNames(labels);
  const rows = matches
    .filter((match): match is typeof match & { skillId: string } => Boolean(match.skillId))
    .map((match) => ({ questionId, skillId: match.skillId, source: "TAG_MATCH", confidence: 1 }));
  if (rows.length) await prisma.questionSkill.createMany({ data: rows, skipDuplicates: true });
}
