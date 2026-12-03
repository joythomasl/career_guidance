CREATE TABLE "RoleSkillEvidence" (
    "id" TEXT NOT NULL,
    "roleSkillId" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "sourceDetails" JSONB NOT NULL,
    CONSTRAINT "RoleSkillEvidence_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "RoleSkillEvidence_roleSkillId_sourceId_key"
    ON "RoleSkillEvidence"("roleSkillId", "sourceId");
CREATE INDEX "RoleSkillEvidence_sourceId_idx"
    ON "RoleSkillEvidence"("sourceId");

ALTER TABLE "RoleSkillEvidence"
    ADD CONSTRAINT "RoleSkillEvidence_roleSkillId_fkey"
    FOREIGN KEY ("roleSkillId") REFERENCES "RoleSkill"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RoleSkillEvidence"
    ADD CONSTRAINT "RoleSkillEvidence_sourceId_fkey"
    FOREIGN KEY ("sourceId") REFERENCES "SkillSource"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
