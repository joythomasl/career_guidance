import { FormEvent, useState } from "react";
import { useAuthStore } from "../store/useAuthStore";
import { API_BASE } from "../apiBase";
import "./SubmitInterviewQuestion.css";

type SubmissionResult = {
  result: "matched" | "pending_review";
  message: string;
  question?: { title: string; companies: string[] };
  submission?: { title: string };
};

export default function SubmitInterviewQuestion() {
  const { isAuthenticated } = useAuthStore();
  const [company, setCompany] = useState("");
  const [details, setDetails] = useState("");
  const [tags, setTags] = useState("");
  const [roleTitle, setRoleTitle] = useState("");
  const [seniority, setSeniority] = useState("");
  const [round, setRound] = useState("");
  const [region, setRegion] = useState("");
  const [interviewDate, setInterviewDate] = useState("");
  const [screenshots, setScreenshots] = useState<FileList | null>(null);
  const [result, setResult] = useState<SubmissionResult | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setResult(null);
    const form = new FormData();
    form.set("company", company);
    form.set("details", details);
    form.set("tags", tags);
    form.set("roleTitle", roleTitle);
    form.set("seniority", seniority);
    form.set("round", round);
    form.set("region", region);
    form.set("interviewDate", interviewDate);
    Array.from(screenshots || []).forEach((file) => form.append("screenshots", file));
    try {
      const response = await fetch(`${API_BASE}/api/interview-submissions`, {
        method: "POST",
        credentials: "include",
        body: form,
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Submission failed");
      setResult(body);
      setCompany("");
      setDetails("");
      setTags("");
      setRoleTitle(""); setSeniority(""); setRound(""); setRegion(""); setInterviewDate("");
      setScreenshots(null);
      const input = document.getElementById("interview-screenshots") as HTMLInputElement | null;
      if (input) input.value = "";
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Submission failed");
    } finally {
      setBusy(false);
    }
  }

  if (!isAuthenticated) {
    return <section className="interview-page"><div className="interview-card"><h1>Share an interview question</h1><p>Please log in to submit a question.</p><a className="btn-primary" href="/login">Log in</a></div></section>;
  }

  return (
    <section className="interview-page">
      <div className="interview-card">
        <p className="interview-eyebrow">Help other students prepare</p>
        <h1>Share an interview question</h1>
        <p className="interview-intro">Describe what you remember. AI will clean up the wording and match it against the question bank. New questions go to a maintainer for review.</p>
        <form onSubmit={submit} className="interview-form">
          <label>Company name<input required maxLength={120} value={company} onChange={(event) => setCompany(event.target.value)} placeholder="e.g. Acme" /></label>
          <label>What did they ask?<textarea required minLength={20} maxLength={15000} rows={7} value={details} onChange={(event) => setDetails(event.target.value)} placeholder="Include the prompt, follow-up questions, constraints, or anything else you recall." /></label>
          <label>Tags<input value={tags} onChange={(event) => setTags(event.target.value)} placeholder="arrays, dynamic programming, behavioral" /><small>Separate tags with commas. AI may add topic tags.</small></label>
          <div className="interview-evidence-fields"><label>Role (optional)<input maxLength={120} value={roleTitle} onChange={(event) => setRoleTitle(event.target.value)} placeholder="Software Engineer" /></label><label>Seniority<input maxLength={120} value={seniority} onChange={(event) => setSeniority(event.target.value)} placeholder="Intern, junior, senior…" /></label><label>Interview round<input maxLength={120} value={round} onChange={(event) => setRound(event.target.value)} placeholder="Phone screen, onsite…" /></label><label>Region<input maxLength={120} value={region} onChange={(event) => setRegion(event.target.value)} placeholder="Country or region" /></label><label>Approximate date<input type="date" value={interviewDate} onChange={(event) => setInterviewDate(event.target.value)} /></label></div>
          <label>Screenshots (optional)<input id="interview-screenshots" type="file" accept="image/png,image/jpeg,image/webp" multiple onChange={(event) => setScreenshots(event.target.files)} /><small>Up to 3 PNG, JPEG, or WebP images, 5 MB each.</small></label>
          {error && <p className="interview-alert error" role="alert">{error}</p>}
          {result && <div className="interview-alert success" role="status"><strong>{result.result === "matched" ? "Question matched" : "Sent for review"}</strong><span>{result.message}</span>{result.question && <span>Matched: {result.question.title}</span>}{result.submission && <span>Formatted title: {result.submission.title}</span>}</div>}
          <button className="btn-primary" type="submit" disabled={busy}>{busy ? "Formatting question…" : "Submit question"}</button>
        </form>
      </div>
    </section>
  );
}
