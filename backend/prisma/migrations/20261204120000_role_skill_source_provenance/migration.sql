ALTER TABLE "RoleSkill"
  ADD COLUMN "sourceId" TEXT,
  ADD COLUMN "sourceDetails" JSONB;

CREATE INDEX "RoleSkill_sourceId_idx" ON "RoleSkill"("sourceId");

ALTER TABLE "RoleSkill"
  ADD CONSTRAINT "RoleSkill_sourceId_fkey"
  FOREIGN KEY ("sourceId") REFERENCES "SkillSource"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
