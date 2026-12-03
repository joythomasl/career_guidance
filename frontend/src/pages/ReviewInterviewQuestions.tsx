import { useEffect, useState } from "react";
import { API_BASE } from "../apiBase";
import RichQuestionText from "../components/RichQuestionText";
import "./ReviewInterviewQuestions.css";

type Staged = {
  id: string;
  title: string | null;
  description: string | null;
  category: string | null;
  subtopic: string | null;
  rawText: string;
  inputTags: string[];
  source: string;
  testCases?: Array<{ input: unknown; expectedOutput: unknown }> | null;
  updatedAt: string;
  sourceMetadata?: { company?: string; tags?: string[]; submittedAt?: string; content_type?: string };
  createdAt: string;
};
type Evidence = { id: string; company: string; roleTitle?: string | null; round?: string | null; reportedDetails?: string | null; createdAt: string; question?: { id: string; title: string } | null };
type AdminUser = { id: string; username: string; email: string | null; role: "STUDENT" | "ADMIN"; createdAt: string; rank: number; reputation: number; contestRating: number; globalRanking: number; attendedContests: number; _count: { submissions: number; jobTargets: number; prepPlans: number; interviewEvidence: number } };

export default function ReviewInterviewQuestions() {
  const [items, setItems] = useState<Staged[]>([]);
  const [images, setImages] = useState<Record<string, string[]>>({});
  const [evidence, setEvidence] = useState<Evidence[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [caseDrafts, setCaseDrafts] = useState<Record<string, string>>({});
  const [reviewedCases, setReviewedCases] = useState<Record<string, boolean>>({});
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState("");
  const [loading, setLoading] = useState(true);

  async function loadQueue() {
    setError("");
    const response = await fetch(`${API_BASE}/api/staged?status=STAGED`, { credentials: "include" });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || "Could not load review queue");
    setItems(body.data || []);
    setCaseDrafts((current) => {
      const next = { ...current };
      for (const item of (body.data || []) as Staged[]) {
        if (!(item.id in next)) next[item.id] = JSON.stringify(item.testCases || [], null, 2);
      }
      return next;
    });
    const [evidenceResponse, usersResponse] = await Promise.all([
      fetch(`${API_BASE}/api/admin/prep/interview-evidence?status=PENDING_REVIEW`, { credentials: "include" }),
      fetch(`${API_BASE}/api/admin/users`, { credentials: "include" }),
    ]);
    if (evidenceResponse.ok) { const evidenceBody = await evidenceResponse.json(); setEvidence(evidenceBody.evidence || []); }
    const usersBody = await usersResponse.json();
    if (!usersResponse.ok) throw new Error(usersBody.error || "Could not load users");
    setUsers(usersBody.users || []);
    const staged: Staged[] = body.data || [];
    const imageEntries = await Promise.all(staged.map(async (item) => {
      if (item.source !== "Student Interview") return [item.id, []] as const;
      const imageResponse = await fetch(`${API_BASE}/api/staged/${item.id}/attachments`, { credentials: "include" });
      if (!imageResponse.ok) return [item.id, []] as const;
      const imageBody = await imageResponse.json();
      return [item.id, imageBody.data || []] as const;
    }));
    setImages(Object.fromEntries(imageEntries));
    setLoading(false);
  }

  useEffect(() => {
    void loadQueue().catch((loadError) => {
      setError(loadError instanceof Error ? loadError.message : "Could not load admin dashboard");
      setLoading(false);
    });
    const timer = window.setInterval(() => { void loadQueue().catch(() => undefined); }, 30000);
    return () => window.clearInterval(timer);
  }, []);

  function hasTenDistinctCases(item: Staged, draft = caseDrafts[item.id] || "") {
    try {
      const cases = JSON.parse(draft) as Array<{ input?: unknown; expectedOutput?: unknown }>;
      return Array.isArray(cases) && cases.length === 10 &&
        cases.every((testCase) => testCase && "input" in testCase && "expectedOutput" in testCase) &&
        new Set(cases.map((testCase) => JSON.stringify(testCase.input))).size === 10;
    } catch { return false; }
  }

  async function saveCases(item: Staged) {
    setBusyId(item.id); setError("");
    try {
      const cases = JSON.parse(caseDrafts[item.id] || "[]");
      if (!Array.isArray(cases) || cases.length !== 10 || new Set(cases.map((testCase: { input?: unknown }) => JSON.stringify(testCase?.input))).size !== 10)
        throw new Error("Add ten distinct test cases before saving.");
      const response = await fetch(`${API_BASE}/api/staged/${item.id}`, {
        method: "PATCH", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ testCases: cases }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Could not save test cases");
      setItems((current) => current.map((row) => row.id === item.id ? body.data : row));
      setCaseDrafts((current) => ({ ...current, [item.id]: JSON.stringify(body.data.testCases || [], null, 2) }));
      setReviewedCases((current) => ({ ...current, [item.id]: false }));
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save test cases");
    } finally { setBusyId(""); }
  }

  async function moderate(id: string, action: "approve" | "reject") {
    setBusyId(id);
    setError("");
    try {
      const item = items.find((row) => row.id === id);
      const type = item?.sourceMetadata?.content_type?.toLowerCase();
      const isTheory = type === "theory" || type === "conceptual";
      if (action === "approve" && !isTheory && (!item || !hasTenDistinctCases(item) || !reviewedCases[id]))
        throw new Error("Save ten distinct test cases and confirm their expected outputs before approval.");
      const response = await fetch(`${API_BASE}/api/staged/${id}${action === "approve" ? "/approve" : ""}`, {
        method: action === "approve" ? "POST" : "DELETE",
        credentials: "include",
        ...(action === "approve" ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reviewedExpectedOutputs: reviewedCases[id] === true, stagedUpdatedAt: item?.updatedAt }) } : {}),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Could not update submission");
      setItems((current) => current.filter((item) => item.id !== id));
    } catch (moderateError) {
      setError(moderateError instanceof Error ? moderateError.message : "Could not update submission");
    } finally {
      setBusyId("");
    }
  }

  async function moderateEvidence(id: string, status: "APPROVED" | "REJECTED") {
    setBusyId(id); setError("");
    try {
      const response = await fetch(`${API_BASE}/api/admin/prep/interview-evidence/${id}`, { method: "PATCH", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }) });
      const body = await response.json(); if (!response.ok) throw new Error(body.error || "Could not update evidence");
      setEvidence((current) => current.filter((item) => item.id !== id));
    } catch (e) { setError(e instanceof Error ? e.message : "Could not update evidence"); }
    finally { setBusyId(""); }
  }

  return (
    <section className="review-page">
      <header className="review-header"><p className="review-eyebrow">Admin dashboard</p><h1>Questions and users</h1><p>Review AI-formatted submissions and view registered user accounts.</p></header>
      <button className="btn-primary review-refresh" onClick={() => void loadQueue().catch((loadError) => setError(loadError instanceof Error ? loadError.message : "Could not refresh dashboard"))}>Refresh dashboard</button>
      {error && <p className="review-error" role="alert">{error}</p>}
      <p className="review-count">{items.length} question{items.length === 1 ? "" : "s"} awaiting review</p>
      <section className="review-evidence"><h2>Matched interview reports awaiting approval</h2><p>Company and role evidence enters preparation plans only after approval.</p>{evidence.map((item) => <article className="review-card" key={item.id}><div className="review-card-top"><span>{item.company}{item.roleTitle ? ` · ${item.roleTitle}` : ""}{item.round ? ` · ${item.round}` : ""}</span><time>{new Date(item.createdAt).toLocaleString()}</time></div><h3>{item.question?.title || "Matched question"}</h3><p>{item.reportedDetails}</p><div className="review-actions"><button className="btn-primary" disabled={busyId === item.id} onClick={() => void moderateEvidence(item.id, "APPROVED")}>Approve evidence</button><button className="btn-secondary" disabled={busyId === item.id} onClick={() => void moderateEvidence(item.id, "REJECTED")}>Reject evidence</button></div></article>)}</section>
      <div className="review-list">
        {items.map((item) => (
          <article className="review-card" key={item.id}>
            <div className="review-card-top"><span>{item.source}</span><time>{new Date(item.createdAt).toLocaleString()}</time></div>
            <h2>{item.title || "Untitled submission"}</h2>
            <p className="review-company">Company: <strong>{item.sourceMetadata?.company || "Not provided"}</strong></p>
            <p className="review-taxonomy">{item.category || "General"} · {item.subtopic || "General"}</p>
            <RichQuestionText className="review-description" text={item.description || item.rawText} />
            <div className="review-tags">{(item.sourceMetadata?.tags || item.inputTags || []).map((tag) => <span key={tag}>{tag}</span>)}</div>
            {!!images[item.id]?.length && <div className="review-images">{images[item.id].map((url) => <a key={url} href={url} target="_blank" rel="noreferrer"><img src={url} alt="Student interview screenshot" /></a>)}</div>}
            <details><summary>Original student notes</summary><p>{item.rawText}</p></details>
            {!(item.sourceMetadata?.content_type && ["theory", "conceptual"].includes(item.sourceMetadata.content_type.toLowerCase())) && <div className="review-testcases"><label htmlFor={`testcases-${item.id}`}>Ten distinct test cases (JSON)</label><textarea id={`testcases-${item.id}`} rows={12} spellCheck={false} value={caseDrafts[item.id] || "[]"} onChange={(event) => { setCaseDrafts((current) => ({ ...current, [item.id]: event.target.value })); setReviewedCases((current) => ({ ...current, [item.id]: false })); }} /><button className="btn-secondary" disabled={busyId === item.id || !hasTenDistinctCases(item)} onClick={() => void saveCases(item)}>Save test cases</button><label className="review-cases-confirm"><input type="checkbox" checked={reviewedCases[item.id] || false} disabled={!hasTenDistinctCases(item) || caseDrafts[item.id] !== JSON.stringify(item.testCases || [], null, 2)} onChange={(event) => setReviewedCases((current) => ({ ...current, [item.id]: event.target.checked }))} />I reviewed all ten expected outputs.</label></div>}
            <div className="review-actions"><button className="btn-primary" disabled={busyId === item.id} onClick={() => void moderate(item.id, "approve")}>Approve and publish</button><button className="btn-secondary" disabled={busyId === item.id} onClick={() => void moderate(item.id, "reject")}>Reject</button></div>
          </article>
        ))}
      </div>
      {!loading && items.length === 0 && <div className="review-empty">The review queue is clear.</div>}
      <section className="admin-users">
        <h2>Users ({users.length})</h2>
        {users.length === 0 ? <div className="review-empty">No registered users found.</div> : <div className="admin-users-table-wrap"><table className="admin-users-table"><thead><tr><th>User</th><th>Role</th><th>Joined</th><th>Submissions</th><th>Job targets</th><th>Prep plans</th><th>Reputation</th></tr></thead><tbody>{users.map((user) => <tr key={user.id}><td><strong>{user.username}</strong><small>{user.email || "No email"}</small><small className="admin-user-id">{user.id}</small></td><td>{user.role}</td><td>{new Date(user.createdAt).toLocaleDateString()}</td><td>{user._count.submissions}</td><td>{user._count.jobTargets}</td><td>{user._count.prepPlans}</td><td>{user.reputation}</td></tr>)}</tbody></table></div>}
      </section>
    </section>
  );
}
