-- CreateExtension
CREATE EXTENSION IF NOT EXISTS "vector" WITH SCHEMA "extensions";

-- CreateEnum
CREATE TYPE "JobTargetStatus" AS ENUM ('ANALYZING', 'AWAITING_CONFIRMATION', 'READY', 'FAILED');

-- CreateEnum
CREATE TYPE "JobRequirementKind" AS ENUM ('REQUIRED', 'PREFERRED', 'RESPONSIBILITY', 'INFERRED');

-- CreateEnum
CREATE TYPE "RequirementMappingStatus" AS ENUM ('AUTO_MAPPED', 'NEEDS_REVIEW', 'USER_CONFIRMED', 'UNMAPPED_CONFIRMED', 'DISMISSED');

-- CreateEnum
CREATE TYPE "JobAnalysisState" AS ENUM ('QUEUED', 'RUNNING', 'DONE', 'FAILED');

-- CreateEnum
CREATE TYPE "SkillRelationType" AS ENUM ('PREREQUISITE', 'BROADER', 'RELATED');

-- CreateEnum
CREATE TYPE "InterviewEvidenceStatus" AS ENUM ('PENDING_REVIEW', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "PrepItemKind" AS ENUM ('QUESTION', 'CONTENT_GAP', 'SKILL_PRACTICE');

-- CreateTable
CREATE TABLE "StagedQuestion" (
    "id" TEXT NOT NULL,
    "rawText" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'Scraper',
    "externalId" TEXT,
    "sourceUrl" TEXT,
    "inputTags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "inputHints" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "sourceMetadata" JSONB,
    "curationMetadata" JSONB,
    "status" TEXT NOT NULL DEFAULT 'PENDING_AI',
    "title" TEXT,
    "description" TEXT,
    "constraints" TEXT,
    "category" TEXT,
    "subtopic" TEXT DEFAULT 'General',
    "solutionCode" TEXT,
    "solutionLang" TEXT DEFAULT 'python',
    "taxonomyPath" TEXT,
    "embedding" vector(384),
    "testCases" JSONB,
    "sandboxVerdict" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StagedQuestion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PipelineJob" (
    "id" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'QUEUED',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "availableAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leaseUntil" TIMESTAMP(3),
    "leaseToken" TEXT,
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PipelineJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "githubId" TEXT,
    "email" TEXT,
    "password" TEXT,
    "username" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "rank" INTEGER NOT NULL DEFAULT 1000000,
    "reputation" INTEGER NOT NULL DEFAULT 0,
    "views" INTEGER NOT NULL DEFAULT 0,
    "discuss" INTEGER NOT NULL DEFAULT 0,
    "solution" INTEGER NOT NULL DEFAULT 0,
    "contestRating" INTEGER NOT NULL DEFAULT 1400,
    "globalRanking" INTEGER NOT NULL DEFAULT 100000,
    "attendedContests" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Question" (
    "id" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "subtopic" TEXT NOT NULL DEFAULT 'General',
    "type" TEXT NOT NULL DEFAULT 'Programming',
    "difficulty" TEXT NOT NULL DEFAULT 'Medium',
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "testCases" JSONB,
    "metadata" JSONB,
    "companies" TEXT[] DEFAULT ARRAY[]::TEXT[],

    CONSTRAINT "Question_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Submission" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "score" INTEGER,
    "feedback" TEXT,
    "code" TEXT NOT NULL,
    "language" TEXT NOT NULL,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Submission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SkillSource" (
    "id" TEXT NOT NULL,
    "sourceKey" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "version" TEXT,
    "sourceUrl" TEXT,
    "attribution" TEXT,
    "license" TEXT,
    "importedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SkillSource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Skill" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "category" TEXT NOT NULL DEFAULT 'General',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Skill_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SkillAlias" (
    "id" TEXT NOT NULL,
    "alias" TEXT NOT NULL,
    "normalized" TEXT NOT NULL,
    "language" TEXT NOT NULL DEFAULT 'en',
    "skillId" TEXT NOT NULL,
    "sourceId" TEXT,
    "sourceUri" TEXT,

    CONSTRAINT "SkillAlias_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SkillRelation" (
    "id" TEXT NOT NULL,
    "fromSkillId" TEXT NOT NULL,
    "toSkillId" TEXT NOT NULL,
    "kind" "SkillRelationType" NOT NULL,
    "reviewed" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "SkillRelation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RoleProfile" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "reviewed" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "RoleProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RoleSkill" (
    "id" TEXT NOT NULL,
    "roleProfileId" TEXT NOT NULL,
    "skillId" TEXT NOT NULL,
    "phase" INTEGER NOT NULL DEFAULT 1,
    "importance" INTEGER NOT NULL DEFAULT 50,
    "targetLevel" TEXT,

    CONSTRAINT "RoleSkill_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JobTarget" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "company" TEXT NOT NULL,
    "sourceUrl" TEXT,
    "sourceProvider" TEXT NOT NULL DEFAULT 'PASTED',
    "externalPostingId" TEXT,
    "originalTitle" TEXT NOT NULL,
    "normalizedTitle" TEXT,
    "roleProfileId" TEXT,
    "level" TEXT,
    "location" TEXT,
    "descriptionText" TEXT NOT NULL,
    "descriptionHash" TEXT NOT NULL,
    "postedAt" TIMESTAMP(3),
    "validThrough" TIMESTAMP(3),
    "status" "JobTargetStatus" NOT NULL DEFAULT 'ANALYZING',
    "extractionModel" TEXT,
    "extractionVersion" TEXT,
    "failureCode" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "analyzedAt" TIMESTAMP(3),

    CONSTRAINT "JobTarget_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JobRequirement" (
    "id" TEXT NOT NULL,
    "jobTargetId" TEXT NOT NULL,
    "skillId" TEXT,
    "phrase" TEXT NOT NULL,
    "proposedSkillName" TEXT NOT NULL,
    "evidenceQuote" TEXT,
    "evidenceVerified" BOOLEAN NOT NULL DEFAULT false,
    "kind" "JobRequirementKind" NOT NULL,
    "mappingStatus" "RequirementMappingStatus" NOT NULL DEFAULT 'NEEDS_REVIEW',
    "sourceConfidence" DOUBLE PRECISION NOT NULL DEFAULT 0.5,
    "priority" INTEGER NOT NULL DEFAULT 50,
    "roleTargetLevel" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JobRequirement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JobAnalysisJob" (
    "id" TEXT NOT NULL,
    "jobTargetId" TEXT NOT NULL,
    "state" "JobAnalysisState" NOT NULL DEFAULT 'QUEUED',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "availableAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leaseUntil" TIMESTAMP(3),
    "leaseToken" TEXT,
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "JobAnalysisJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PrepPlan" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "jobTargetId" TEXT NOT NULL,
    "roleProfileVersion" INTEGER,
    "catalogVersion" TEXT NOT NULL DEFAULT 'local-v1',
    "extractionVersion" TEXT,
    "generatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PrepPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PrepPlanItem" (
    "id" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "skillId" TEXT,
    "requirementId" TEXT,
    "questionId" TEXT,
    "kind" "PrepItemKind" NOT NULL,
    "title" TEXT NOT NULL,
    "explanation" TEXT NOT NULL,
    "phase" INTEGER NOT NULL DEFAULT 1,
    "orderIndex" INTEGER NOT NULL,
    "sourceType" TEXT NOT NULL,
    "sourceDetails" JSONB NOT NULL,

    CONSTRAINT "PrepPlanItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuestionSkill" (
    "id" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "skillId" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'TAG_MATCH',
    "confidence" DOUBLE PRECISION NOT NULL DEFAULT 1,

    CONSTRAINT "QuestionSkill_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InterviewEvidence" (
    "id" TEXT NOT NULL,
    "company" TEXT NOT NULL,
    "roleTitle" TEXT,
    "roleProfileId" TEXT,
    "seniority" TEXT,
    "round" TEXT,
    "interviewDate" TIMESTAMP(3),
    "region" TEXT,
    "reportedDetails" TEXT,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "attachmentPaths" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" "InterviewEvidenceStatus" NOT NULL DEFAULT 'PENDING_REVIEW',
    "source" TEXT NOT NULL DEFAULT 'STUDENT',
    "sourceUrl" TEXT,
    "submittedById" TEXT,
    "stagedQuestionId" TEXT,
    "questionId" TEXT,
    "companyTagApplied" BOOLEAN NOT NULL DEFAULT false,
    "companyTagPreviouslyPresent" BOOLEAN NOT NULL DEFAULT false,
    "reviewNote" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InterviewEvidence_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "StagedQuestion_externalId_key" ON "StagedQuestion"("externalId");

-- CreateIndex
CREATE INDEX "StagedQuestion_status_idx" ON "StagedQuestion"("status");

-- CreateIndex
CREATE INDEX "StagedQuestion_category_idx" ON "StagedQuestion"("category");

-- CreateIndex
CREATE UNIQUE INDEX "PipelineJob_questionId_key" ON "PipelineJob"("questionId");

-- CreateIndex
CREATE INDEX "PipelineJob_state_availableAt_idx" ON "PipelineJob"("state", "availableAt");

-- CreateIndex
CREATE INDEX "PipelineJob_state_leaseUntil_idx" ON "PipelineJob"("state", "leaseUntil");

-- CreateIndex
CREATE UNIQUE INDEX "User_githubId_key" ON "User"("githubId");

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "User_email_idx" ON "User"("email");

-- CreateIndex
CREATE INDEX "Question_difficulty_idx" ON "Question"("difficulty");

-- CreateIndex
CREATE INDEX "Question_category_idx" ON "Question"("category");

-- CreateIndex
CREATE INDEX "Submission_userId_idx" ON "Submission"("userId");

-- CreateIndex
CREATE INDEX "Submission_questionId_idx" ON "Submission"("questionId");

-- CreateIndex
CREATE INDEX "Submission_userId_questionId_idx" ON "Submission"("userId", "questionId");

-- CreateIndex
CREATE UNIQUE INDEX "SkillSource_sourceKey_key" ON "SkillSource"("sourceKey");

-- CreateIndex
CREATE UNIQUE INDEX "Skill_slug_key" ON "Skill"("slug");

-- CreateIndex
CREATE INDEX "Skill_category_active_idx" ON "Skill"("category", "active");

-- CreateIndex
CREATE INDEX "SkillAlias_normalized_language_idx" ON "SkillAlias"("normalized", "language");

-- CreateIndex
CREATE INDEX "SkillAlias_skillId_idx" ON "SkillAlias"("skillId");

-- CreateIndex
CREATE INDEX "SkillRelation_toSkillId_kind_idx" ON "SkillRelation"("toSkillId", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "SkillRelation_fromSkillId_toSkillId_kind_key" ON "SkillRelation"("fromSkillId", "toSkillId", "kind");

-- CreateIndex
CREATE INDEX "RoleSkill_roleProfileId_phase_importance_idx" ON "RoleSkill"("roleProfileId", "phase", "importance");

-- CreateIndex
CREATE UNIQUE INDEX "RoleSkill_roleProfileId_skillId_key" ON "RoleSkill"("roleProfileId", "skillId");

-- CreateIndex
CREATE INDEX "JobTarget_ownerId_createdAt_idx" ON "JobTarget"("ownerId", "createdAt");

-- CreateIndex
CREATE INDEX "JobTarget_status_updatedAt_idx" ON "JobTarget"("status", "updatedAt");

-- CreateIndex
CREATE INDEX "JobTarget_company_normalizedTitle_idx" ON "JobTarget"("company", "normalizedTitle");

-- CreateIndex
CREATE INDEX "JobTarget_descriptionHash_idx" ON "JobTarget"("descriptionHash");

-- CreateIndex
CREATE INDEX "JobRequirement_jobTargetId_kind_mappingStatus_idx" ON "JobRequirement"("jobTargetId", "kind", "mappingStatus");

-- CreateIndex
CREATE INDEX "JobRequirement_skillId_idx" ON "JobRequirement"("skillId");

-- CreateIndex
CREATE INDEX "JobAnalysisJob_state_availableAt_idx" ON "JobAnalysisJob"("state", "availableAt");

-- CreateIndex
CREATE INDEX "JobAnalysisJob_state_leaseUntil_idx" ON "JobAnalysisJob"("state", "leaseUntil");

-- CreateIndex
CREATE INDEX "PrepPlan_ownerId_generatedAt_idx" ON "PrepPlan"("ownerId", "generatedAt");

-- CreateIndex
CREATE INDEX "PrepPlan_jobTargetId_generatedAt_idx" ON "PrepPlan"("jobTargetId", "generatedAt");

-- CreateIndex
CREATE INDEX "PrepPlanItem_planId_phase_orderIndex_idx" ON "PrepPlanItem"("planId", "phase", "orderIndex");

-- CreateIndex
CREATE INDEX "PrepPlanItem_skillId_idx" ON "PrepPlanItem"("skillId");

-- CreateIndex
CREATE UNIQUE INDEX "PrepPlanItem_planId_orderIndex_key" ON "PrepPlanItem"("planId", "orderIndex");

-- CreateIndex
CREATE INDEX "QuestionSkill_skillId_questionId_idx" ON "QuestionSkill"("skillId", "questionId");

-- CreateIndex
CREATE UNIQUE INDEX "QuestionSkill_questionId_skillId_key" ON "QuestionSkill"("questionId", "skillId");

-- CreateIndex
CREATE UNIQUE INDEX "InterviewEvidence_stagedQuestionId_key" ON "InterviewEvidence"("stagedQuestionId");

-- CreateIndex
CREATE INDEX "InterviewEvidence_company_roleProfileId_status_idx" ON "InterviewEvidence"("company", "roleProfileId", "status");

-- CreateIndex
CREATE INDEX "InterviewEvidence_status_createdAt_idx" ON "InterviewEvidence"("status", "createdAt");

-- CreateIndex
CREATE INDEX "InterviewEvidence_questionId_status_idx" ON "InterviewEvidence"("questionId", "status");

-- AddForeignKey
ALTER TABLE "PipelineJob" ADD CONSTRAINT "PipelineJob_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "StagedQuestion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Submission" ADD CONSTRAINT "Submission_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Submission" ADD CONSTRAINT "Submission_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "Question"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SkillAlias" ADD CONSTRAINT "SkillAlias_skillId_fkey" FOREIGN KEY ("skillId") REFERENCES "Skill"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SkillAlias" ADD CONSTRAINT "SkillAlias_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "SkillSource"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SkillRelation" ADD CONSTRAINT "SkillRelation_fromSkillId_fkey" FOREIGN KEY ("fromSkillId") REFERENCES "Skill"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SkillRelation" ADD CONSTRAINT "SkillRelation_toSkillId_fkey" FOREIGN KEY ("toSkillId") REFERENCES "Skill"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoleSkill" ADD CONSTRAINT "RoleSkill_roleProfileId_fkey" FOREIGN KEY ("roleProfileId") REFERENCES "RoleProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoleSkill" ADD CONSTRAINT "RoleSkill_skillId_fkey" FOREIGN KEY ("skillId") REFERENCES "Skill"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobTarget" ADD CONSTRAINT "JobTarget_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobTarget" ADD CONSTRAINT "JobTarget_roleProfileId_fkey" FOREIGN KEY ("roleProfileId") REFERENCES "RoleProfile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobRequirement" ADD CONSTRAINT "JobRequirement_jobTargetId_fkey" FOREIGN KEY ("jobTargetId") REFERENCES "JobTarget"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobRequirement" ADD CONSTRAINT "JobRequirement_skillId_fkey" FOREIGN KEY ("skillId") REFERENCES "Skill"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobAnalysisJob" ADD CONSTRAINT "JobAnalysisJob_jobTargetId_fkey" FOREIGN KEY ("jobTargetId") REFERENCES "JobTarget"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrepPlan" ADD CONSTRAINT "PrepPlan_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrepPlan" ADD CONSTRAINT "PrepPlan_jobTargetId_fkey" FOREIGN KEY ("jobTargetId") REFERENCES "JobTarget"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrepPlanItem" ADD CONSTRAINT "PrepPlanItem_planId_fkey" FOREIGN KEY ("planId") REFERENCES "PrepPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrepPlanItem" ADD CONSTRAINT "PrepPlanItem_skillId_fkey" FOREIGN KEY ("skillId") REFERENCES "Skill"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrepPlanItem" ADD CONSTRAINT "PrepPlanItem_requirementId_fkey" FOREIGN KEY ("requirementId") REFERENCES "JobRequirement"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrepPlanItem" ADD CONSTRAINT "PrepPlanItem_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "Question"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuestionSkill" ADD CONSTRAINT "QuestionSkill_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "Question"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuestionSkill" ADD CONSTRAINT "QuestionSkill_skillId_fkey" FOREIGN KEY ("skillId") REFERENCES "Skill"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InterviewEvidence" ADD CONSTRAINT "InterviewEvidence_submittedById_fkey" FOREIGN KEY ("submittedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InterviewEvidence" ADD CONSTRAINT "InterviewEvidence_stagedQuestionId_fkey" FOREIGN KEY ("stagedQuestionId") REFERENCES "StagedQuestion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InterviewEvidence" ADD CONSTRAINT "InterviewEvidence_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "Question"("id") ON DELETE SET NULL ON UPDATE CASCADE;
