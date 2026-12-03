import { prisma } from "./db.js";

type SkillPlanNode = {
  skillId: string;
  skillName: string;
  category: string;
  phase: number;
  priority: number;
  targetLevels: string[];
  sources: Array<Record<string, unknown>>;
  requirementIds: string[];
  evidenceIds: string[];
};

export async function buildPrepPlan(ownerId: string, jobTargetId: string) {
  const target = await prisma.jobTarget.findFirst({
    where: { id: jobTargetId, ownerId },
    include: {
      roleProfile: { include: { skills: { include: { skill: true } } } },
      requirements: { where: { mappingStatus: { in: ["AUTO_MAPPED", "USER_CONFIRMED"] }, skillId: { not: null } }, include: { skill: true } },
    },
  });
  if (!target) throw new Error("JOB_TARGET_NOT_FOUND");
  if (target.status !== "READY") throw new Error("JOB_TARGET_NOT_CONFIRMED");

  const evidence = await prisma.interviewEvidence.findMany({
    where: {
      status: "APPROVED",
      company: { equals: target.company, mode: "insensitive" },
      questionId: { not: null },
      ...(target.roleProfileId ? { OR: [{ roleProfileId: target.roleProfileId }, { roleProfileId: null }] } : {}),
    },
    include: { question: { include: { skills: { include: { skill: true } } } } },
    orderBy: { createdAt: "desc" },
    take: 250,
  });

  const nodes = new Map<string, SkillPlanNode>();
  const addNode = (input: {
    skill: { id: string; name: string; category: string };
    phase: number;
    priority: number;
    targetLevel?: string | null;
    source: Record<string, unknown>;
    requirementId?: string;
    evidenceId?: string;
  }) => {
    const existing = nodes.get(input.skill.id) || {
      skillId: input.skill.id,
      skillName: input.skill.name,
      category: input.skill.category,
      phase: input.phase,
      priority: input.priority,
      targetLevels: [],
      sources: [],
      requirementIds: [],
      evidenceIds: [],
    };
    existing.priority = Math.max(existing.priority, input.priority);
    existing.phase = Math.min(existing.phase, input.phase);
    existing.sources.push(input.source);
    if (input.requirementId) existing.requirementIds.push(input.requirementId);
    if (input.evidenceId) existing.evidenceIds.push(input.evidenceId);
    if (input.targetLevel && !existing.targetLevels.includes(input.targetLevel)) existing.targetLevels.push(input.targetLevel);
    nodes.set(input.skill.id, existing);
  };

  for (const requirement of target.requirements) {
    if (!requirement.skill) continue;
    const priority = requirement.kind === "REQUIRED" ? 100 : requirement.kind === "RESPONSIBILITY" ? 85 : requirement.kind === "PREFERRED" ? 70 : 45;
    const roleSkill = target.roleProfile?.skills.find((item) => item.skillId === requirement.skillId);
    addNode({
      skill: requirement.skill,
      phase: roleSkill?.phase || (requirement.kind === "REQUIRED" ? 1 : 3),
      priority,
      targetLevel: roleSkill?.targetLevel,
      requirementId: requirement.id,
      source: {
        type: `JOB_${requirement.kind}`,
        phrase: requirement.phrase,
        evidenceQuote: requirement.evidenceVerified ? requirement.evidenceQuote : null,
        sourceUrl: target.sourceUrl,
        confidenceLabel: requirement.evidenceVerified ? "Matched to posting text" : "Needs source verification",
      },
    });
  }

  for (const roleSkill of target.roleProfile?.skills || []) {
    addNode({
      skill: roleSkill.skill,
      phase: roleSkill.phase,
      priority: Math.max(40, Math.min(65, roleSkill.importance * 0.65)),
      targetLevel: roleSkill.targetLevel,
      source: { type: "ROLE_BASELINE", roleTitle: target.roleProfile?.title, roleProfileVersion: target.roleProfile?.version, targetLevel: roleSkill.targetLevel },
    });
  }

  const evidenceQuestionIds = new Set<string>();
  for (const report of evidence) {
    if (!report.question) continue;
    evidenceQuestionIds.add(report.question.id);
    for (const link of report.question.skills) {
      addNode({
        skill: link.skill,
        phase: 4,
        priority: 55,
        evidenceId: report.id,
        source: { type: "INTERVIEW_EVIDENCE", company: report.company, reportDate: report.interviewDate?.toISOString() || null, roleTitle: report.roleTitle, round: report.round },
      });
    }
  }

  const relations = await prisma.skillRelation.findMany({
    where: { kind: "PREREQUISITE", reviewed: true, toSkillId: { in: [...nodes.keys()] } },
    include: { fromSkill: true },
  });
  for (const relation of relations) {
    if (!nodes.has(relation.fromSkillId)) {
      addNode({
        skill: relation.fromSkill,
        phase: Math.min(3, nodes.get(relation.toSkillId)?.phase || 1),
        priority: Math.max(40, (nodes.get(relation.toSkillId)?.priority || 50) - 1),
        source: { type: "PREREQUISITE", forSkillId: relation.toSkillId },
      });
    }
  }

  const orderedNodes: SkillPlanNode[] = [];
  const visited = new Set<string>();
  const visiting = new Set<string>();
  const prereqsByTarget = new Map<string, typeof relations>();
  for (const relation of relations) prereqsByTarget.set(relation.toSkillId, [...(prereqsByTarget.get(relation.toSkillId) || []), relation]);
  const visit = (skillId: string) => {
    if (visited.has(skillId) || visiting.has(skillId)) return;
    visiting.add(skillId);
    for (const relation of prereqsByTarget.get(skillId) || []) visit(relation.fromSkillId);
    visiting.delete(skillId);
    visited.add(skillId);
    const node = nodes.get(skillId);
    if (node) orderedNodes.push(node);
  };
  for (const node of [...nodes.values()].sort((left, right) => left.phase - right.phase || right.priority - left.priority || left.skillName.localeCompare(right.skillName))) visit(node.skillId);

  const skillIds = orderedNodes.map((node) => node.skillId);
  const links = skillIds.length
    ? await prisma.questionSkill.findMany({
        where: { skillId: { in: skillIds } },
        include: { question: true, skill: true },
        orderBy: { question: { difficulty: "asc" } },
      })
    : [];
  const solved = await prisma.submission.findMany({ where: { userId: ownerId }, select: { questionId: true, status: true } });
  const solvedQuestionIds = new Set(solved.filter((row) => row.status.toLowerCase() === "pass").map((row) => row.questionId));
  const linksBySkill = new Map<string, typeof links>();
  for (const link of links) linksBySkill.set(link.skillId, [...(linksBySkill.get(link.skillId) || []), link]);

  const plan = await prisma.$transaction(async (tx) => {
    const created = await tx.prepPlan.create({
      data: {
        ownerId,
        jobTargetId,
        roleProfileVersion: target.roleProfile?.version ?? null,
        catalogVersion: "jobway-starter-v1",
        extractionVersion: target.extractionVersion,
      },
    });
    const itemRows: Array<Record<string, unknown>> = [];
    const seenQuestionIds = new Set<string>();
    let orderIndex = 0;

    for (const [index, node] of orderedNodes.entries()) {
      const sourceTypes = [...new Set(node.sources.map((source) => String(source.type)))];
      const requirementId = node.requirementIds[0] || null;
      const sources = node.sources;
      const skillQuestions = (linksBySkill.get(node.skillId) || [])
        .filter((link) => !solvedQuestionIds.has(link.questionId))
        .slice(0, 2);
      const bestQuestions = [...skillQuestions];

      if (!bestQuestions.length) {
        itemRows.push({
          planId: created.id,
          skillId: node.skillId,
          requirementId,
          kind: "CONTENT_GAP",
          title: `Find learning material for ${node.skillName}`,
          explanation: "This skill matters to your target, but the approved question bank has no linked practice question yet.",
          phase: node.phase,
          orderIndex: orderIndex++,
          sourceType: sourceTypes.join("+") || "ROLE_BASELINE",
          sourceDetails: { skillSources: sources, interviewReportCount: node.evidenceIds.length, roleTargetLevels: node.targetLevels },
        });
        continue;
      }

      for (const link of bestQuestions) {
        if (seenQuestionIds.has(link.questionId)) continue;
        seenQuestionIds.add(link.questionId);
        const q = link.question;
        const questionEvidenceCount = evidence.filter((report) => report.questionId === q.id).length;
        const isInterviewQuestion = evidenceQuestionIds.has(q.id);
        itemRows.push({
          planId: created.id,
          skillId: node.skillId,
          requirementId,
          questionId: q.id,
          kind: "QUESTION",
          title: q.title,
          explanation: isInterviewQuestion
            ? `${node.skillName} practice. This question has ${questionEvidenceCount} approved interview report${questionEvidenceCount === 1 ? "" : "s"} for ${target.company}.`
            : `Practice ${node.skillName} using this approved question.`,
          phase: node.phase,
          orderIndex: orderIndex++,
          sourceType: isInterviewQuestion ? "INTERVIEW_EVIDENCE" : sourceTypes.join("+") || "ROLE_BASELINE",
          sourceDetails: {
            jobTargetId,
            questionCategory: q.category,
            subtopic: q.subtopic,
            difficulty: q.difficulty,
            sourceUrl: target.sourceUrl,
            skillSources: sources,
            roleTargetLevels: node.targetLevels,
            interviewReportCount: questionEvidenceCount,
            interviewEvidenceIds: evidence.filter((report) => report.questionId === q.id).map((report) => report.id),
            expiredPosting: Boolean(target.validThrough && target.validThrough < new Date()),
          },
        });
      }
      if (index === orderedNodes.length - 1 && !itemRows.length) {
        itemRows.push({
          planId: created.id, skillId: node.skillId, requirementId, kind: "SKILL_PRACTICE",
          title: `Prepare ${node.skillName}`, explanation: `Review the evidence and requirements for ${node.skillName}.`,
          phase: node.phase, orderIndex: orderIndex++, sourceType: sourceTypes.join("+"), sourceDetails: { skillSources: sources },
        });
      }
    }

    for (const report of evidence) {
      const question = report.question;
      if (!question || seenQuestionIds.has(question.id) || solvedQuestionIds.has(question.id)) continue;
      seenQuestionIds.add(question.id);
      itemRows.push({
        planId: created.id,
        skillId: question.skills[0]?.skillId || null,
        questionId: question.id,
        kind: "QUESTION",
        title: question.title,
        explanation: `Approved report from ${report.company}${report.roleTitle ? ` for ${report.roleTitle}` : ""}${report.round ? ` (${report.round})` : ""}.`,
        phase: 4,
        orderIndex: orderIndex++,
        sourceType: "INTERVIEW_EVIDENCE",
        sourceDetails: { interviewEvidenceId: report.id, company: report.company, interviewDate: report.interviewDate?.toISOString() || null, roleTitle: report.roleTitle, round: report.round },
      });
    }

    if (itemRows.length) await tx.prepPlanItem.createMany({ data: itemRows as any });
    return tx.prepPlan.findUnique({ where: { id: created.id }, include: { items: { include: { question: true, skill: true }, orderBy: { orderIndex: "asc" } } } });
  });
  return plan;
}
