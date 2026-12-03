import { useEffect, useMemo, useState } from "react";
import { API_BASE } from "../apiBase";
import "./AdminSkillMaps.css";

type Skill = { id: string; name: string; category: string };
type RoleSkill = { skillId: string; phase: number; importance: number; targetLevel: string | null; skill: Skill };
type Role = { id: string; title: string; summary: string; version: number; skills: RoleSkill[] };
type Draft = { skillId: string; phase: number; importance: number; targetLevel: string };

export default function AdminSkillMaps() {
  const [roles, setRoles] = useState<Role[]>([]);
  const [skills, setSkills] = useState<Skill[]>([]);
  const [roleId, setRoleId] = useState("");
  const [draft, setDraft] = useState<Draft[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const role = roles.find((item) => item.id === roleId);
  const availableSkills = useMemo(() => skills.filter((skill) => !draft.some((item) => item.skillId === skill.id)), [skills, draft]);

  async function load(keepRoleId?: string) {
    const response = await fetch(`${API_BASE}/api/admin/prep/role-skill-maps`, { credentials: "include" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not load role skill maps");
    const nextRoles: Role[] = data.roles || [];
    setRoles(nextRoles);
    setSkills(data.skills || []);
    const nextRole = nextRoles.find((item) => item.id === keepRoleId) || nextRoles[0];
    setRoleId(nextRole?.id || "");
    setDraft((nextRole?.skills || []).map((item) => ({ skillId: item.skillId, phase: item.phase, importance: item.importance, targetLevel: item.targetLevel || "" })));
  }

  useEffect(() => { void load().catch((loadError) => setError(loadError instanceof Error ? loadError.message : "Could not load role maps")); }, []);

  function selectRole(nextId: string) {
    setRoleId(nextId);
    const selected = roles.find((item) => item.id === nextId);
    setDraft((selected?.skills || []).map((item) => ({ skillId: item.skillId, phase: item.phase, importance: item.importance, targetLevel: item.targetLevel || "" })));
    setError(""); setNotice("");
  }

  async function save() {
    if (!role) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch(`${API_BASE}/api/admin/prep/role-skill-maps/${encodeURIComponent(role.id)}`, {
        method: "PATCH", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ version: role.version, skills: draft.map((item) => ({ ...item, targetLevel: item.targetLevel || null })) }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not save role map");
      await load(role.id);
      setNotice("Role skill map saved.");
    } catch (saveError) { setError(saveError instanceof Error ? saveError.message : "Could not save role map"); }
    finally { setBusy(false); }
  }

  return <section className="skill-map-page">
    <header><p className="skill-map-eyebrow">Admin · Preparation catalog</p><h1>Role skill maps</h1><p>Maintain general role foundations. Company-specific skills come from confirmed job descriptions and approved interview evidence, not guessed company profiles.</p></header>
    {error && <p className="skill-map-alert" role="alert">{error}</p>}
    {notice && <p className="skill-map-notice" role="status">{notice}</p>}
    <div className="skill-map-card">
      <label className="skill-map-role">Role baseline<select value={roleId} onChange={(event) => selectRole(event.target.value)}>{roles.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
      {role && <><p className="skill-map-summary">{role.summary}</p><p className="skill-map-version">Map version {role.version} · {draft.length} skills</p></>}
      <div className="skill-map-rows">
        {draft.map((item, index) => <div className="skill-map-row" key={item.skillId}>
          <label>Skill<select value={item.skillId} onChange={(event) => setDraft((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, skillId: event.target.value } : row))}>{skills.filter((skill) => skill.id === item.skillId || !draft.some((row, rowIndex) => rowIndex !== index && row.skillId === skill.id)).map((skill) => <option key={skill.id} value={skill.id}>{skill.name} · {skill.category}</option>)}</select></label>
          <label>Phase<input type="number" min="1" max="4" value={item.phase} onChange={(event) => setDraft((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, phase: Number(event.target.value) } : row))} /></label>
          <label>Importance<input type="number" min="0" max="100" value={item.importance} onChange={(event) => setDraft((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, importance: Number(event.target.value) } : row))} /></label>
          <label>Target level (optional)<input maxLength={80} value={item.targetLevel} placeholder="Foundational, working…" onChange={(event) => setDraft((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, targetLevel: event.target.value } : row))} /></label>
          <button type="button" className="skill-map-remove" onClick={() => setDraft((current) => current.filter((_, rowIndex) => rowIndex !== index))} aria-label={`Remove ${skills.find((skill) => skill.id === item.skillId)?.name || "skill"}`}>Remove</button>
        </div>)}
      </div>
      <div className="skill-map-actions"><select aria-label="Add skill" value="" onChange={(event) => { if (event.target.value) setDraft((current) => [...current, { skillId: event.target.value, phase: 1, importance: 50, targetLevel: "" }]); }}><option value="">Add a skill…</option>{availableSkills.map((skill) => <option key={skill.id} value={skill.id}>{skill.name} · {skill.category}</option>)}</select><button type="button" className="btn-primary" disabled={busy || !role} onClick={() => void save()}>{busy ? "Saving…" : "Save role map"}</button></div>
    </div>
  </section>;
}
