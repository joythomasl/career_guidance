import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { normalizeSkillName, skillSlug } from "../src/skillCatalog.js";

const prisma = new PrismaClient();
const ESCO_VERSION = "v1.2.1";
const ESCO_BASE = "https://ec.europa.eu/esco/api";
const ESCO_API_DOCS = "https://esco.ec.europa.eu/en/use-esco/use-esco-services-api/esco-web-service-api";
const MAX_ESSENTIAL_SKILLS_PER_ROLE = 12;

type EscoOccupationMap = { uri: string; title: string };
type RoleMap = Record<string, EscoOccupationMap[]>;

// ESCO occupational profiles are broad proxies for Job Way's profiles.
// The concepts and URIs are explicit so maintainers can review this crosswalk.
const roleCrosswalk: RoleMap = {
  backend_swe: [
    { uri: "http://data.europa.eu/esco/occupation/f2b15a0e-e65a-438a-affb-29b9d50b77d1", title: "software developer" },
    { uri: "http://data.europa.eu/esco/occupation/e1c72b5f-4c5c-487c-a6df-e84b64a51dae", title: "ICT system architect" },
    { uri: "http://data.europa.eu/esco/occupation/8d9ec84d-cf2d-4179-87bc-335cda54a427", title: "database designer" },
  ],
  fullstack_swe: [
    { uri: "http://data.europa.eu/esco/occupation/f2b15a0e-e65a-438a-affb-29b9d50b77d1", title: "software developer" },
    { uri: "http://data.europa.eu/esco/occupation/c40a2919-48a9-40ea-b506-1f34f693496d", title: "web developer" },
  ],
  frontend_swe: [
    { uri: "http://data.europa.eu/esco/occupation/c40a2919-48a9-40ea-b506-1f34f693496d", title: "web developer" },
    { uri: "http://data.europa.eu/esco/occupation/30ed83ba-cc89-4d9f-a59d-5c783c1da56e", title: "web designer" },
    { uri: "http://data.europa.eu/esco/occupation/96e20037-0a25-4bf6-a25e-808d1605d890", title: "user interface designer" },
  ],
  ai_ml_swe: [{ uri: "http://data.europa.eu/esco/occupation/258e46f9-0075-4a2e-adae-1ff0477e0f30", title: "data scientist" }],
  data_swe: [
    { uri: "http://data.europa.eu/esco/occupation/2079755f-d809-49e6-8037-4de6180e54c0", title: "data engineer" },
    { uri: "http://data.europa.eu/esco/occupation/8d9ec84d-cf2d-4179-87bc-335cda54a427", title: "database designer" },
  ],
  cloud_devops_swe: [
    { uri: "http://data.europa.eu/esco/occupation/349ee6f6-c295-4c38-9b98-48765b55280e", title: "cloud engineer" },
    { uri: "http://data.europa.eu/esco/occupation/9e2e6e1e-363b-4e1b-a673-7bc0f7343300", title: "ICT system administrator" },
    { uri: "http://data.europa.eu/esco/occupation/81480b40-a318-47f3-9b2c-56b69ed67d95", title: "ICT network administrator" },
  ],
  systems_swe: [
    { uri: "http://data.europa.eu/esco/occupation/57af9090-55b4-4911-b2d0-86db01c00b02", title: "embedded systems software developer" },
    { uri: "http://data.europa.eu/esco/occupation/92bb3d8c-8a9f-4cd7-80ec-247bbf173004", title: "computer hardware engineer" },
  ],
  mobile_swe: [{ uri: "http://data.europa.eu/esco/occupation/2ed56c3f-61d6-4f7e-9ef8-8849eb102e4c", title: "mobile application developer" }],
  cybersecurity_swe: [
    { uri: "http://data.europa.eu/esco/occupation/0ce5a9f4-e00a-4bbe-b255-3c63407167a4", title: "cyber incident responder" },
    { uri: "http://data.europa.eu/esco/occupation/76ef0a87-6afe-4560-b5d0-9a086abe45c5", title: "ethical hacker" },
  ],
  qa_automation_swe: [{ uri: "http://data.europa.eu/esco/occupation/106f79e4-6264-45f1-9e7a-297435cd684b", title: "software tester" }],
  game_swe: [
    { uri: "http://data.europa.eu/esco/occupation/9ebaf3f0-0be0-47b7-b2b1-b3b04130fa81", title: "digital games developer" },
    { uri: "http://data.europa.eu/esco/occupation/d68ff35f-e34d-4e32-88ab-d6c06a6c25b9", title: "digital games designer" },
  ],
  product_ux_swe: [
    { uri: "http://data.europa.eu/esco/occupation/30ed83ba-cc89-4d9f-a59d-5c783c1da56e", title: "web designer" },
    { uri: "http://data.europa.eu/esco/occupation/96e20037-0a25-4bf6-a25e-808d1605d890", title: "user interface designer" },
  ],
  ml_engineer: [
    { uri: "http://data.europa.eu/esco/occupation/35553663-deab-4d9a-bf22-15c1625d28e8", title: "artificial intelligence engineer" },
    { uri: "http://data.europa.eu/esco/occupation/258e46f9-0075-4a2e-adae-1ff0477e0f30", title: "data scientist" },
  ],
  data_analyst: [{ uri: "http://data.europa.eu/esco/occupation/d3edb8f8-3a06-47a0-8fb9-9b212c006aa2", title: "data analyst" }],
  database_admin: [{ uri: "http://data.europa.eu/esco/occupation/8c57af09-719c-42b3-be40-6ed4946236cc", title: "database administrator" }],
  site_reliability_swe: [{ uri: "http://data.europa.eu/esco/occupation/cc867bee-ab5c-427f-9244-f7a204d9574b", title: "cloud DevOps engineer" }],
  cloud_architect: [
    { uri: "http://data.europa.eu/esco/occupation/2fb96c6c-8d0b-4ef0-b1ee-3e493305e4eb", title: "cloud architect" },
    { uri: "http://data.europa.eu/esco/occupation/349ee6f6-c295-4c38-9b98-48765b55280e", title: "cloud engineer" },
  ],
  it_support: [
    { uri: "http://data.europa.eu/esco/occupation/aaeec9a7-dc57-4485-890c-86b3eef735f9", title: "ICT help desk agent" },
    { uri: "http://data.europa.eu/esco/occupation/64c7d461-152c-477f-a8e2-c2c537e9d617", title: "ICT network technician" },
  ],
};

type EscoSkillLink = { uri: string; title: string; skillType?: string };
type EscoOccupation = { uri: string; title: string; code?: string; _links?: { hasEssentialSkill?: EscoSkillLink[] } };

async function fetchOccupation(uri: string): Promise<EscoOccupation> {
  const url = new URL(`${ESCO_BASE}/resource/occupation`);
  url.search = new URLSearchParams({ uri, language: "en", selectedVersion: ESCO_VERSION }).toString();
  const response = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`ESCO occupation fetch failed with HTTP ${response.status}`);
  return await response.json() as EscoOccupation;
}

async function main() {
  const source = await prisma.skillSource.upsert({
    where: { sourceKey: `esco-essential-role-skills-${ESCO_VERSION}` },
    update: {
      name: `ESCO ${ESCO_VERSION} essential occupation skills`,
      version: ESCO_VERSION,
      sourceUrl: ESCO_API_DOCS,
      attribution: "This service uses the ESCO classification of the European Commission. Job Way has mapped and adapted ESCO occupation-skill relations to its role profiles; those mappings are Job Way's and are not endorsed by the European Commission.",
      license: "Free reuse subject to acknowledgment and clear indication of adaptations: https://esco.ec.europa.eu/en/about-esco/faq",
      importedAt: new Date(),
    },
    create: {
      sourceKey: `esco-essential-role-skills-${ESCO_VERSION}`,
      name: `ESCO ${ESCO_VERSION} essential occupation skills`,
      version: ESCO_VERSION,
      sourceUrl: ESCO_API_DOCS,
      attribution: "This service uses the ESCO classification of the European Commission. Job Way has mapped and adapted ESCO occupation-skill relations to its role profiles; those mappings are Job Way's and are not endorsed by the European Commission.",
      license: "Free reuse subject to acknowledgment and clear indication of adaptations: https://esco.ec.europa.eu/en/about-esco/faq",
    },
  });

  const profiles = await prisma.roleProfile.findMany({ select: { id: true } });
  const profileIds = new Set(profiles.map((role) => role.id));
  const missing = Object.keys(roleCrosswalk).filter((id) => !profileIds.has(id));
  if (missing.length) throw new Error(`Role profiles are missing. Run npm run seed:prep first. Missing: ${missing.join(", ")}`);

  const occupationCache = new Map<string, EscoOccupation>();
  const uniqueOccupations = [...new Map(Object.values(roleCrosswalk).flat().map((occupation) => [occupation.uri, occupation])).values()];
  for (const occupation of uniqueOccupations) {
    const record = await fetchOccupation(occupation.uri);
    if (normalizeSkillName(record.title) !== normalizeSkillName(occupation.title)) {
      throw new Error(`ESCO URI crosswalk mismatch: expected ${occupation.title}, received ${record.title}`);
    }
    occupationCache.set(occupation.uri, record);
  }

  let roleLinks = 0;
  let evidenceLinks = 0;
  for (const [roleProfileId, occupations] of Object.entries(roleCrosswalk)) {
    const grouped = new Map<string, { title: string; rows: Array<{ occupation: EscoOccupationMap; skill: EscoSkillLink }> }>();
    for (const occupation of occupations) {
      const record = occupationCache.get(occupation.uri)!;
      const essentialSkills = record._links?.hasEssentialSkill || [];
      for (const skill of essentialSkills) {
        if (!skill.title?.trim() || !skill.uri) continue;
        const key = normalizeSkillName(skill.title);
        const entry = grouped.get(key) || { title: skill.title.trim().replace(/\s+/g, " "), rows: [] };
        entry.rows.push({ occupation, skill });
        grouped.set(key, entry);
      }
    }

    const selected = [...grouped.entries()]
      .sort(([, left], [, right]) => {
        const leftSkillRows = left.rows.filter((row) => row.skill.skillType?.endsWith("/skill")).length;
        const rightSkillRows = right.rows.filter((row) => row.skill.skillType?.endsWith("/skill")).length;
        return rightSkillRows - leftSkillRows || right.rows.length - left.rows.length || left.title.localeCompare(right.title);
      })
      .slice(0, MAX_ESSENTIAL_SKILLS_PER_ROLE);

    for (const [, entry] of selected) {
      const slug = skillSlug(entry.title);
      let skill = await prisma.skill.findUnique({ where: { slug } });
      if (!skill) skill = await prisma.skill.create({ data: { slug, name: entry.title, category: "Role Competency" } });
      else if (!skill.active) skill = await prisma.skill.update({ where: { id: skill.id }, data: { active: true } });

      const normalized = normalizeSkillName(entry.title);
      const existingAlias = await prisma.skillAlias.findFirst({ where: { normalized, language: "en" }, select: { id: true, skillId: true } });
      if (!existingAlias || existingAlias.skillId === skill.id) {
        if (existingAlias) {
          await prisma.skillAlias.update({ where: { id: existingAlias.id }, data: { sourceId: source.id, sourceUri: entry.rows[0].skill.uri } });
        } else {
          await prisma.skillAlias.create({ data: { alias: entry.title, normalized, language: "en", skillId: skill.id, sourceId: source.id, sourceUri: entry.rows[0].skill.uri } });
        }
      }

      const occupationsForSkill = [...new Map(entry.rows.map((row) => [row.occupation.uri, {
        title: row.occupation.title,
        uri: row.occupation.uri,
        code: occupationCache.get(row.occupation.uri)?.code || null,
      }])).values()];
      const details = {
        source: "ESCO essential occupation skill relation",
        version: ESCO_VERSION,
        sourceUrl: ESCO_API_DOCS,
        skillConceptUri: entry.rows[0].skill.uri,
        skillType: entry.rows[0].skill.skillType || null,
        relation: "hasEssentialSkill",
        occupations: occupationsForSkill,
        mappingMethod: "Curated ESCO occupation crosswalk; essential skill concepts grouped by normalized English label.",
      };
      const existingRoleSkill = await prisma.roleSkill.findUnique({ where: { roleProfileId_skillId: { roleProfileId, skillId: skill.id } } });
      const roleSkill = existingRoleSkill
        ? await prisma.roleSkill.update({ where: { id: existingRoleSkill.id }, data: { phase: Math.min(existingRoleSkill.phase, 3), importance: Math.max(existingRoleSkill.importance, 80) } })
        : await prisma.roleSkill.create({ data: { roleProfileId, skillId: skill.id, phase: 3, importance: 80, sourceId: source.id, sourceDetails: details } });
      await prisma.roleSkillEvidence.upsert({
        where: { roleSkillId_sourceId: { roleSkillId: roleSkill.id, sourceId: source.id } },
        update: { sourceDetails: details },
        create: { roleSkillId: roleSkill.id, sourceId: source.id, sourceDetails: details },
      });
      roleLinks += 1;
      evidenceLinks += 1;
    }
  }

  console.log(`Imported ESCO ${ESCO_VERSION} essential occupation skills: ${roleLinks} role-skill links with ${evidenceLinks} source evidence records across ${Object.keys(roleCrosswalk).length} Job Way roles.`);
}

main()
  .catch((error) => {
    console.error("ESCO skill-map import failed:", error instanceof Error ? error.message : "Unknown error");
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
