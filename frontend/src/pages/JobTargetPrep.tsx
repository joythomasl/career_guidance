import { FormEvent, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuthStore } from "../store/useAuthStore";
import { API_BASE } from "../apiBase";
import "./JobTargetPrep.css";

const API = API_BASE;
type Skill = { id: string; name: string; category: string };
type Requirement = { id: string; phrase: string; proposedSkillName: string; kind: string; skillId: string | null; evidenceQuote: string | null; evidenceVerified: boolean; mappingStatus: string };
type Target = { id: string; status: string; company: string; originalTitle: string; normalizedTitle?: string; level?: string | null; location?: string | null; failureCode?: string; requirements?: Requirement[] };
type Plan = { id: string; jobTarget: { company: string; originalTitle: string; normalizedTitle?: string }; items: Array<{ id: string; kind: string; title: string; explanation: string; phase: number; question?: { id: string; title: string } | null; skill?: { name: string } | null; sourceDetails: any }> };

export default function JobTargetPrep() {
  const { isAuthenticated } = useAuthStore();
  const [roles, setRoles] = useState<Array<{ id: string; title: string; summary: string }>>([]);
  const [skills, setSkills] = useState<Skill[]>([]);
  const [target, setTarget] = useState<Target | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [form, setForm] = useState({ company: "", title: "", roleProfileId: "", level: "", location: "", sourceUrl: "", description: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isAuthenticated) return;
    fetch(`${API}/api/prep-catalog`, { credentials: "include" }).then((r) => r.json()).then((data) => { setRoles(data.roles || []); setSkills(data.skills || []); }).catch(() => setError("Could not load preparation catalog."));
  }, [isAuthenticated]);

  useEffect(() => {
    if (!target || target.status !== "ANALYZING") return;
    const timer = window.setInterval(async () => {
      try {
        const response = await fetch(`${API}/api/job-targets/${target.id}`, { credentials: "include" });
        const data = await response.json();
        if (response.ok && data.jobTarget) setTarget(data.jobTarget);
      } catch { /* Poll again on the next interval. */ }
    }, 2500);
    return () => window.clearInterval(timer);
  }, [target?.id, target?.status]);

  async function createTarget(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(""); setPlan(null);
    try {
      const response = await fetch(`${API}/api/job-targets`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error || "Could not submit job description");
      setTarget({ id: data.jobTarget.id, status: data.jobTarget.status, company: form.company, originalTitle: form.title });
    } catch (e) { setError(e instanceof Error ? e.message : "Could not submit job description"); }
    finally { setBusy(false); }
  }

  async function confirmRequirements() {
    if (!target?.requirements) return;
    setBusy(true); setError("");
    try {
      const response = await fetch(`${API}/api/job-targets/${target.id}/requirements`, { method: "PATCH", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ normalizedTitle: target.normalizedTitle || target.originalTitle, level: target.level || "", location: target.location || "", requirements: target.requirements.map((item) => ({ id: item.id, kind: item.kind, skillId: item.skillId, proposedSkillName: item.proposedSkillName })) }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error || "Could not save confirmations");
      setTarget({ ...target, status: "READY", normalizedTitle: target.normalizedTitle || target.originalTitle });
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save confirmations"); }
    finally { setBusy(false); }
  }

  async function makePlan() {
    if (!target) return; setBusy(true); setError("");
    try {
      const response = await fetch(`${API}/api/job-targets/${target.id}/plan`, { method: "POST", credentials: "include" });
      const data = await response.json(); if (!response.ok) throw new Error(data.error || "Could not build preparation plan");
      setPlan(data.plan);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not build plan"); }
    finally { setBusy(false); }
  }

  if (!isAuthenticated) return <section className="job-prep"><div className="job-prep-card"><h1>Prepare for a specific job</h1><p>Log in to create a personalized plan.</p><Link className="btn-primary" to="/login">Log in</Link></div></section>;

  return <section className="job-prep"><div className="job-prep-card">
    <p className="job-prep-eyebrow">Job specific preparation</p><h1>Build a preparation plan</h1>
    <p>Paste a job description. We’ll extract its stated requirements, let you confirm the skill matches, then build a plan from the role catalog and approved practice questions.</p>
    {!target && <form className="job-prep-form" onSubmit={createTarget}>
      <div className="job-prep-grid"><label>Company<input required maxLength={120} value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} /></label><label>Job title<input required maxLength={180} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
      <label>Role baseline<select value={form.roleProfileId} onChange={(e) => setForm({ ...form, roleProfileId: e.target.value })}><option value="">No baseline selected</option>{roles.map((role) => <option key={role.id} value={role.id}>{role.title}</option>)}</select></label><label>Level<input value={form.level} onChange={(e) => setForm({ ...form, level: e.target.value })} placeholder="Intern, junior, senior…" /></label><label>Location<input value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} /></label><label>Posting link (optional)<input type="url" value={form.sourceUrl} onChange={(e) => setForm({ ...form, sourceUrl: e.target.value })} placeholder="https://…" /></label></div>
      <label>Job description<textarea required minLength={100} maxLength={30000} rows={12} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Paste the full description here. The app does not fetch the link automatically." /></label>
      <button className="btn-primary" disabled={busy}>{busy ? "Analyzing…" : "Analyze job description"}</button>
    </form>}
    {target?.status === "ANALYZING" && <p className="job-prep-note">Analyzing the pasted description. This usually takes a few seconds.</p>}
    {target?.status === "FAILED" && <div className="job-prep-alert">Analysis failed ({target.failureCode || "unknown error"}). Check that AI service is configured, then submit the description again.</div>}
      {target?.status === "AWAITING_CONFIRMATION" && <div className="job-prep-review"><h2>Confirm extracted requirements</h2><p>Check the formal title and each skill match before they affect your plan. Quotes are checked against the text you pasted.</p><div className="job-prep-grid"><label>Formal job title<input maxLength={180} value={target.normalizedTitle || target.originalTitle} onChange={(e) => setTarget({ ...target, normalizedTitle: e.target.value })} /></label><label>Level<input maxLength={100} value={target.level || ""} onChange={(e) => setTarget({ ...target, level: e.target.value })} /></label><label>Location<input maxLength={160} value={target.location || ""} onChange={(e) => setTarget({ ...target, location: e.target.value })} /></label></div>{target.requirements?.map((item) => <article className="job-requirement" key={item.id}><div><strong>{item.phrase}</strong><p>{item.evidenceQuote ? `“${item.evidenceQuote}”` : "No matching source quote; review this extraction."}</p><small>{item.kind.replace(/_/g, " ")} · {item.evidenceVerified ? "Quote found in pasted description" : "Quote not verified"}</small></div><div className="job-requirement-controls"><select aria-label="Requirement type" value={item.kind} onChange={(e) => setTarget({ ...target, requirements: target.requirements?.map((r) => r.id === item.id ? { ...r, kind: e.target.value } : r) })}>{["REQUIRED", "PREFERRED", "RESPONSIBILITY", "INFERRED"].map((kind) => <option key={kind}>{kind}</option>)}</select><select aria-label="Mapped skill" value={item.skillId || ""} onChange={(e) => setTarget({ ...target, requirements: target.requirements?.map((r) => r.id === item.id ? { ...r, skillId: e.target.value || null } : r) })}><option value="">Confirm as unmapped</option>{skills.map((skill) => <option key={skill.id} value={skill.id}>{skill.name}</option>)}</select></div></article>)}<button className="btn-primary" onClick={confirmRequirements} disabled={busy}>{busy ? "Saving…" : "Confirm and build plan"}</button></div>}
    {target?.status === "READY" && !plan && <div className="job-prep-note"><p>Requirements confirmed for {target.normalizedTitle || target.originalTitle}.</p><button className="btn-primary" disabled={busy} onClick={makePlan}>{busy ? "Building plan…" : "Build preparation plan"}</button></div>}
    {plan && <div className="job-prep-plan"><h2>{plan.jobTarget.normalizedTitle || plan.jobTarget.originalTitle} at {plan.jobTarget.company}</h2><p>This roadmap is based on the pasted description, the selected role baseline, and approved company interview reports. It does not estimate your chance of being hired.</p>{plan.items.map((item) => <article className="job-plan-item" key={item.id}><span>Phase {item.phase} · {item.kind.replace(/_/g, " ")}</span><h3>{item.question ? <Link to={`/problems/${item.question.id}`}>{item.title}</Link> : item.title}</h3><p>{item.explanation}</p>{item.skill && <small>Skill: {item.skill.name}</small>}{item.sourceDetails?.roleTargetLevels?.length > 0 && <small>Role target: {item.sourceDetails.roleTargetLevels.join(", ")}</small>}</article>)}</div>}
    {error && <div className="job-prep-alert" role="alert">{error}</div>}
  </div></section>;
}
