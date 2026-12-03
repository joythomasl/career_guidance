# Skill map sources and import

Job Way combines its interview-practice curriculum with occupation-level skills from ESCO and software examples from O*NET. The role-to-occupation crosswalks are maintained in `backend/prisma/importEscoSkillMaps.ts` and `backend/prisma/importSkillMaps.ts` and are intentionally explicit: taxonomy occupations are broad labor-market proxies for a Job Way role, not employer-specific requirements.

## ESCO occupation-skill links

- **Dataset:** European Skills, Competences, Qualifications and Occupations (ESCO) v1.2.1, essential occupation-skill relations.
- **API:** <https://ec.europa.eu/esco/api/>
- **API documentation:** <https://esco.ec.europa.eu/en/use-esco/use-esco-services-api/esco-web-service-api>.
- **Reuse:** Free reuse is permitted with acknowledgment; adapted versions must be identified. See the [ESCO reuse conditions](https://esco.ec.europa.eu/en/about-esco/faq).
- **Attribution:** “This service uses the ESCO classification of the European Commission.” Job Way's occupation crosswalk and role map are adaptations, not European Commission-endorsed mappings.

The importer retains the ESCO skill concept URI, occupation concept URI/title/code, relation type, version, and crosswalk notes in `RoleSkillEvidence`.

## Imported source

- **Dataset:** O*NET 31.0 Software Skills, occupation-linked workplace software examples.
- **Download:** <https://www.onetcenter.org/dl_files/database/db_31_0_json/software_skills.json>
- **Documentation:** <https://www.onetcenter.org/dictionary/31.0/json/software_skills.html>
- **License:** CC BY 4.0, <https://creativecommons.org/licenses/by/4.0/>.
- **Attribution:** Includes information from the O*NET 31.0 Database by the U.S. Department of Labor, Employment and Training Administration (USDOL/ETA). O*NET® is a trademark of USDOL/ETA. Job Way has grouped source entries and mapped O*NET occupations to its role profiles. USDOL/ETA has not approved, endorsed, or tested those modifications.

Each imported role-skill row stores source details in `RoleSkillEvidence`; `SkillSource` stores dataset-level attribution and license. O*NET occupation code/title, source row count, and hot-technology/in-demand flags are retained for O*NET examples. Importing these broad mappings does not mark the occupation crosswalk as a company requirement; job descriptions and approved interview reports remain the sources for company-specific preparation.

## Role crosswalk

The importer maps the 12 current Job Way profiles to O*NET-SOC occupations for software technology examples. Several Job Way profiles span multiple occupations (for example, backend roles include software development, systems analysis, and database architecture); the selected codes are listed next to each role in the importer. These are an initial curated crosswalk and should be reviewed as the catalog evolves.

## Run / update

From `backend/`:

1. Apply the migration with `npx prisma migrate deploy`.
2. Ensure the role profiles exist by running `npm run seed:prep` if this is a fresh database.
3. Run `npm run import:skill-maps` and `npm run import:esco-skill-maps`.

The importers fetch pinned source data at runtime and upsert records, so re-running them is idempotent. They do not commit source datasets into this repository. The maps are capped to a small number of high-priority O*NET software examples and ESCO essential skills per profile, while keeping their full source occupation evidence for review.
