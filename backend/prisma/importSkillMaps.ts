import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { normalizeSkillName, skillSlug } from "../src/skillCatalog.js";

const prisma = new PrismaClient();
const ONET_VERSION = "31.0";
const MAX_TECH_SKILLS_PER_ROLE = 24;
const ONET_SOFTWARE_SKILLS_URL = `https://www.onetcenter.org/dl_files/database/db_${ONET_VERSION.replace(".", "_")}_json/software_skills.json`;
const ONET_SKILLS_DICTIONARY_URL = `https://www.onetcenter.org/dictionary/${ONET_VERSION}/json/software_skills.html`;

// The crosswalk connects Job Way's broader role profiles to standardized
// O*NET-SOC occupations. Each link is explicit so we can review it later.
const occupationCrosswalk: Record<string, Array<{ code: string; title: string }>> = {
  backend_swe: [
    { code: "15-1252.00", title: "Software Developers" },
    { code: "15-1211.00", title: "Computer Systems Analysts" },
    { code: "15-1243.00", title: "Database Architects" },
  ],
  fullstack_swe: [
    { code: "15-1252.00", title: "Software Developers" },
    { code: "15-1254.00", title: "Web Developers" },
  ],
  frontend_swe: [
    { code: "15-1254.00", title: "Web Developers" },
    { code: "15-1255.00", title: "Web and Digital Interface Designers" },
  ],
  ai_ml_swe: [{ code: "15-2051.00", title: "Data Scientists" }],
  data_swe: [
    { code: "15-1243.00", title: "Database Architects" },
    { code: "15-2051.00", title: "Data Scientists" },
  ],
  cloud_devops_swe: [
    { code: "15-1244.00", title: "Network and Computer Systems Administrators" },
    { code: "15-1241.00", title: "Computer Network Architects" },
  ],
  systems_swe: [
    { code: "15-1252.00", title: "Software Developers" },
    { code: "17-2061.00", title: "Computer Hardware Engineers" },
  ],
  mobile_swe: [{ code: "15-1252.00", title: "Software Developers" }],
  cybersecurity_swe: [{ code: "15-1212.00", title: "Information Security Analysts" }],
  qa_automation_swe: [{ code: "15-1253.00", title: "Software Quality Assurance Analysts and Testers" }],
  game_swe: [
    { code: "15-1255.01", title: "Video Game Designers" },
    { code: "15-1252.00", title: "Software Developers" },
  ],
  product_ux_swe: [
    { code: "15-1255.00", title: "Web and Digital Interface Designers" },
    { code: "15-1254.00", title: "Web Developers" },
  ],
  ml_engineer: [
    { code: "15-2051.00", title: "Data Scientists" },
    { code: "15-1252.00", title: "Software Developers" },
  ],
  data_analyst: [
    { code: "15-2051.00", title: "Data Scientists" },
    { code: "15-1243.00", title: "Database Architects" },
  ],
  database_admin: [{ code: "15-1242.00", title: "Database Administrators" }],
  site_reliability_swe: [
    { code: "15-1244.00", title: "Network and Computer Systems Administrators" },
    { code: "15-1252.00", title: "Software Developers" },
  ],
  cloud_architect: [
    { code: "15-1241.00", title: "Computer Network Architects" },
    { code: "15-1243.00", title: "Database Architects" },
  ],
  it_support: [
    { code: "15-1232.00", title: "Computer User Support Specialists" },
    { code: "15-1231.00", title: "Computer Network Support Specialists" },
  ],
};

type OnetRow = {
  onetsoc_code: string;
  title: string;
  workplace_example: string;
  element_name?: string;
  hot_technology?: string;
  in_demand?: string;
};

type OnetPayload = { row?: OnetRow[] };

function isMarked(value: string | undefined) {
  return value?.trim().toUpperCase() === "Y";
}

function importanceFor(rowCount: number, hot: boolean, inDemand: boolean) {
  return Math.min(95, 52 + Math.min(4, rowCount - 1) * 5 + (hot ? 12 : 0) + (inDemand ? 16 : 0));
}

async function fetchSoftwareSkills(): Promise<OnetRow[]> {
  const response = await fetch(ONET_SOFTWARE_SKILLS_URL, { signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`O*NET download failed with HTTP ${response.status}`);
  const payload = await response.json() as OnetPayload;
  if (!Array.isArray(payload.row)) throw new Error("O*NET software-skills file has no row array");
  return payload.row;
}

async function main() {
  const rows = await fetchSoftwareSkills();
  const allCodes = new Set(Object.values(occupationCrosswalk).flat().map((item) => item.code));
  const occupationRows = rows.filter((row) => allCodes.has(row.onetsoc_code) && row.workplace_example?.trim());
  const observed = new Set(occupationRows.map((row) => row.onetsoc_code));
  const missing = [...allCodes].filter((code) => !observed.has(code));
  if (missing.length) throw new Error(`O*NET ${ONET_VERSION} data did not include mapped occupation codes: ${missing.join(", ")}`);

  const source = await prisma.skillSource.upsert({
    where: { sourceKey: `onet-software-skills-${ONET_VERSION}` },
    update: {
      name: `O*NET ${ONET_VERSION} Software Skills`,
      version: ONET_VERSION,
      sourceUrl: "https://www.onetcenter.org/database.html",
      attribution: "Includes information from the O*NET 31.0 Database by USDOL/ETA. Job Way mapped and grouped O*NET occupation software examples into its role profiles; USDOL/ETA has not approved, endorsed, or tested these mappings.",
      license: "CC BY 4.0: https://creativecommons.org/licenses/by/4.0/",
      importedAt: new Date(),
    },
    create: {
      sourceKey: `onet-software-skills-${ONET_VERSION}`,
      name: `O*NET ${ONET_VERSION} Software Skills`,
      version: ONET_VERSION,
      sourceUrl: "https://www.onetcenter.org/database.html",
      attribution: "Includes information from the O*NET 31.0 Database by USDOL/ETA. Job Way mapped and grouped O*NET occupation software examples into its role profiles; USDOL/ETA has not approved, endorsed, or tested these mappings.",
      license: "CC BY 4.0: https://creativecommons.org/licenses/by/4.0/",
    },
  });

  const roles = await prisma.roleProfile.findMany({ select: { id: true, title: true } });
  const roleIds = new Set(roles.map((role) => role.id));
  const absentRoles = Object.keys(occupationCrosswalk).filter((id) => !roleIds.has(id));
  if (absentRoles.length) throw new Error(`Role profiles are missing. Run npm run seed:prep first. Missing: ${absentRoles.join(", ")}`);

  const normalizedRows = new Map<string, OnetRow[]>();
  for (const [roleId, occupations] of Object.entries(occupationCrosswalk)) {
    const roleCodes = new Set(occupations.map((occupation) => occupation.code));
    const roleRows = occupationRows.filter((row) => roleCodes.has(row.onetsoc_code));
    for (const row of roleRows) {
      const skillName = row.workplace_example.trim().replace(/\s+/g, " ");
      const key = `${roleId}:${normalizeSkillName(skillName)}`;
      normalizedRows.set(key, [...(normalizedRows.get(key) || []), row]);
    }
  }

  const skillCache = new Map<string, string>();
  const aliasesAdded = new Set<string>();
  let roleLinks = 0;
  let importedSourceRows = 0;
  for (const roleProfileId of Object.keys(occupationCrosswalk)) {
    const roleCandidates = [...normalizedRows.entries()]
      .filter(([key]) => key.startsWith(`${roleProfileId}:`))
      .sort(([, left], [, right]) => {
        const leftImportance = importanceFor(left.length, left.some((row) => isMarked(row.hot_technology)), left.some((row) => isMarked(row.in_demand)));
        const rightImportance = importanceFor(right.length, right.some((row) => isMarked(row.hot_technology)), right.some((row) => isMarked(row.in_demand)));
        return rightImportance - leftImportance || left[0].workplace_example.localeCompare(right[0].workplace_example);
      })
      .slice(0, MAX_TECH_SKILLS_PER_ROLE);
    for (const [key, skillRows] of roleCandidates) {
    const skillName = skillRows[0].workplace_example.trim().replace(/\s+/g, " ");
    const slug = skillSlug(skillName);
    let skillId = skillCache.get(slug);
    if (!skillId) {
      const existing = await prisma.skill.findUnique({ where: { slug }, select: { id: true } });
      const skill = existing
        ? await prisma.skill.update({ where: { id: existing.id }, data: { active: true } })
        : await prisma.skill.create({ data: { slug, name: skillName, category: "Technology" } });
      skillId = skill.id;
      skillCache.set(slug, skillId);

      const normalized = normalizeSkillName(skillName);
      const alias = await prisma.skillAlias.findFirst({ where: { normalized, language: "en" }, select: { id: true, skillId: true } });
      // Avoid making a previously unique alias ambiguous. The canonical skill name
      // remains resolvable even when an unrelated existing alias owns this label.
      if (!alias || alias.skillId === skillId) {
        const aliasKey = `${normalized}:${skillId}`;
        if (!aliasesAdded.has(aliasKey)) {
          if (alias) {
            await prisma.skillAlias.update({ where: { id: alias.id }, data: { sourceId: source.id, sourceUri: ONET_SKILLS_DICTIONARY_URL } });
          } else {
            await prisma.skillAlias.create({ data: { alias: skillName, normalized, language: "en", skillId, sourceId: source.id, sourceUri: ONET_SKILLS_DICTIONARY_URL } });
          }
          aliasesAdded.add(aliasKey);
        }
      }
    }

    const occupations = [...new Map(skillRows.map((row) => [row.onetsoc_code, row.title])).entries()]
      .map(([code, title]) => ({ code, title }));
    const hot = skillRows.some((row) => isMarked(row.hot_technology));
    const inDemand = skillRows.some((row) => isMarked(row.in_demand));
    const details = {
      source: "O*NET Software Skills",
      version: ONET_VERSION,
      sourceFile: ONET_SOFTWARE_SKILLS_URL,
      dataDictionary: ONET_SKILLS_DICTIONARY_URL,
      occupations,
      occupationRowCount: skillRows.length,
      hotTechnology: hot,
      inDemand,
      mappingMethod: "Curated O*NET-SOC occupation crosswalk; software examples merged by normalized label.",
    };
    const roleSkill = await prisma.roleSkill.upsert({
      where: { roleProfileId_skillId: { roleProfileId, skillId } },
      update: { phase: 3, importance: importanceFor(skillRows.length, hot, inDemand), sourceId: source.id, sourceDetails: details },
      create: { roleProfileId, skillId, phase: 3, importance: importanceFor(skillRows.length, hot, inDemand), sourceId: source.id, sourceDetails: details },
    });
    await prisma.roleSkillEvidence.upsert({
      where: { roleSkillId_sourceId: { roleSkillId: roleSkill.id, sourceId: source.id } },
      update: { sourceDetails: details },
      create: { roleSkillId: roleSkill.id, sourceId: source.id, sourceDetails: details },
    });
    roleLinks += 1;
    importedSourceRows += skillRows.length;
    }
  }

  console.log(`Imported O*NET ${ONET_VERSION} software skill maps: ${importedSourceRows} source rows mapped to ${roleLinks} role-skill links (up to ${MAX_TECH_SKILLS_PER_ROLE} per role) across ${Object.keys(occupationCrosswalk).length} Job Way roles.`);
}

main()
  .catch((error) => {
    console.error("O*NET skill-map import failed:", error instanceof Error ? error.message : "Unknown error");
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
