import "dotenv/config";
import { readFile } from "node:fs/promises";
import { PrismaClient } from "@prisma/client";
import { normalizeSkillName, skillSlug, starterSkills } from "../src/skillCatalog.js";

const prisma = new PrismaClient();

type Phase = { number: number; topics?: string[] };
type RoleSeed = { id: string; title: string; summary?: string; key_topics?: string[]; phases?: Phase[] };

async function main() {
  const source = await prisma.skillSource.upsert({
    where: { sourceKey: "jobway-starter-catalog-v1" },
    update: {},
    create: {
      sourceKey: "jobway-starter-catalog-v1",
      name: "Job Way curated starter catalog",
      version: "1",
      sourceUrl: "https://csed.acm.org/knowledge-areas/",
      attribution: "Locally curated terms informed by CS2023 knowledge areas; CS2023 does not endorse Job Way mappings.",
      license: "See the upstream source terms before importing or redistributing source material.",
    },
  });

  const skillByLabel = new Map<string, string>();
  for (const seed of starterSkills) {
    const slug = skillSlug(seed.name);
    const skill = await prisma.skill.upsert({
      where: { slug },
      update: { name: seed.name, category: seed.category, active: true },
      create: { slug, name: seed.name, category: seed.category },
    });
    for (const label of [seed.name, ...seed.aliases]) {
      skillByLabel.set(normalizeSkillName(label), skill.id);
      const normalized = normalizeSkillName(label);
      const existing = await prisma.skillAlias.findFirst({ where: { normalized, language: "en", skillId: skill.id } });
      if (existing) {
        await prisma.skillAlias.update({ where: { id: existing.id }, data: { alias: label, sourceId: source.id } });
      } else {
        await prisma.skillAlias.create({ data: { alias: label, normalized, language: "en", skillId: skill.id, sourceId: source.id } });
      }
    }
  }

  const workflowUrl = new URL("../../frontend/public/workflows.json", import.meta.url);
  const workflowPayload = JSON.parse(await readFile(workflowUrl, "utf8")) as { roles?: RoleSeed[] };
  for (const role of workflowPayload.roles || []) {
    await prisma.roleProfile.upsert({
      where: { id: role.id },
      update: { title: role.title, summary: role.summary || "", reviewed: true },
      create: { id: role.id, title: role.title, summary: role.summary || "", version: 1, reviewed: true },
    });
    const topicPhase = new Map<string, number>();
    for (const phase of role.phases || []) {
      for (const topic of phase.topics || []) {
        const normalized = normalizeSkillName(topic);
        const existingPhase = topicPhase.get(normalized);
        if (existingPhase === undefined || phase.number < existingPhase) topicPhase.set(normalized, phase.number);
      }
    }
    const roleMap = new Map<string, { phase: number; importance: number }>();
    for (const topic of role.key_topics || []) {
      const skillId = skillByLabel.get(normalizeSkillName(topic));
      if (!skillId) continue;
      roleMap.set(skillId, { importance: 90, phase: topicPhase.get(normalizeSkillName(topic)) || 3 });
    }
    for (const phase of role.phases || []) {
      for (const topic of phase.topics || []) {
        const skillId = skillByLabel.get(normalizeSkillName(topic));
        if (!skillId) continue;
        const existing = roleMap.get(skillId);
        roleMap.set(skillId, {
          phase: Math.min(existing?.phase ?? phase.number, phase.number),
          importance: existing?.importance ?? 70,
        });
      }
    }
    for (const [skillId, mapping] of roleMap) {
      await prisma.roleSkill.upsert({
        where: { roleProfileId_skillId: { roleProfileId: role.id, skillId } },
        update: mapping,
        create: { roleProfileId: role.id, skillId, ...mapping },
      });
    }
  }

  const prerequisites: Array<[string, string]> = [
    ["Programming Fundamentals", "Data Structures"],
    ["Data Structures", "Algorithms"],
    ["Data Structures", "Trees"],
    ["Data Structures", "Graphs"],
    ["Data Structures", "Hash Tables"],
    ["Algorithms", "Dynamic Programming"],
    ["Data Modeling", "Database Systems"],
    ["Networking", "REST API Design"],
    ["Operating Systems", "Concurrency"],
    ["Database Systems", "Distributed Systems"],
    ["Software Engineering", "Software Testing"],
    ["Version Control", "Software Engineering"],
    ["Security Fundamentals", "Cryptography"],
  ];
  for (const [before, after] of prerequisites) {
    const fromSkillId = skillByLabel.get(normalizeSkillName(before));
    const toSkillId = skillByLabel.get(normalizeSkillName(after));
    if (!fromSkillId || !toSkillId || fromSkillId === toSkillId) continue;
    await prisma.skillRelation.upsert({
      where: { fromSkillId_toSkillId_kind: { fromSkillId, toSkillId, kind: "PREREQUISITE" } },
      update: { reviewed: true },
      create: { fromSkillId, toSkillId, kind: "PREREQUISITE", reviewed: true },
    });
  }

  const questions = await prisma.question.findMany({ select: { id: true, category: true, subtopic: true, metadata: true } });
  let linked = 0;
  for (const question of questions) {
    const metadata = question.metadata && typeof question.metadata === "object" && !Array.isArray(question.metadata)
      ? question.metadata as Record<string, unknown>
      : {};
    const rawLabels = [question.category, question.subtopic,
      ...(Array.isArray(metadata.tags) ? metadata.tags : []),
      ...(Array.isArray(metadata.topics) ? metadata.topics : []),
    ].filter((value): value is string => typeof value === "string");
    const skills = [...new Set(rawLabels.map((label) => skillByLabel.get(normalizeSkillName(label))).filter((id): id is string => Boolean(id)))];
    if (!skills.length) continue;
    const result = await prisma.questionSkill.createMany({
      data: skills.map((skillId) => ({ questionId: question.id, skillId, source: "CATALOG_SEED", confidence: 1 })),
      skipDuplicates: true,
    });
    linked += result.count;
  }
  console.log(`Seeded ${starterSkills.length} skills, ${workflowPayload.roles?.length || 0} role profiles, and ${linked} question-skill links.`);
}

main()
  .catch((error) => {
    console.error("Personalized preparation catalog seed failed:", error instanceof Error ? error.name : "UnknownError");
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
