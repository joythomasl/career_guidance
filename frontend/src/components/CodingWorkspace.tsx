import { useEffect, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  CheckCircle2,
  Play,
  Send,
  TerminalSquare,
} from "lucide-react";
import {
  getQuestions,
  markQuestionSolvedLocally,
  post,
  Question,
} from "../placementApi";
import { API_BASE as ACCOUNT_API_BASE } from "../apiBase";
import { useAuthStore } from "../store/useAuthStore";
import RichQuestionText from "./RichQuestionText";
import VideoSidePanel from "./VideoSidePanel";
import "./PlacementPortal.css";

interface Execution {
  all_passed?: boolean;
  passed_count?: number;
  total_count?: number;
  error?: string;
  conceptual?: boolean;
  matched_key_points?: string[];
  results?: Array<{
    test_case: number;
    status: string;
    input: string;
    expected: string;
    actual: string;
    runtime_ms: number;
  }>;
}

export default function CodingWorkspace() {
  const { questionId } = useParams();
  const { pathname, state } = useLocation();
  const navigate = useNavigate();
  const [question, setQuestion] = useState<Question>();
  const [language, setLanguage] = useState<"python" | "java">("python");
  const [code, setCode] = useState("");
  const [output, setOutput] = useState<Execution>();
  const [busy, setBusy] = useState(false);
  const [showAllCompanies, setShowAllCompanies] = useState(false);
  useEffect(() => {
    let active = true;
    const draft = state?.practiceDraft;
    const draftLanguage = draft?.language === "java" ? "java" : "python";
    getQuestions().then((items) => {
      if (!active) return;
      const selected = items.find(
        (item) => item.id === questionId || item.title_slug === questionId,
      );
      setQuestion(selected);
      setLanguage(draftLanguage);
      setCode(typeof draft?.code === "string" ? draft.code : selected?.starter_code?.[draftLanguage] || "");
    });
    return () => { active = false; };
  }, [questionId, state]);
  const selectLanguage = (nextLanguage: "python" | "java") => {
    setLanguage(nextLanguage);
    setCode(question?.starter_code?.[nextLanguage] || "");
  };
  const companies = question?.companies || [];
  const visibleCompanies = showAllCompanies ? companies : companies.slice(0, 3);
  const redirectToLogin = () => {
    navigate("/login", { replace: true, state: { returnTo: pathname, practiceDraft: { code, language } } });
  };
  const execute = async (mode: "run" | "submit") => {
    if (!question) return;
    const { user, logout } = useAuthStore.getState();
    if (mode === "submit" && !user) {
      redirectToLogin();
      return;
    }
    setBusy(true);
    setOutput(undefined);
    try {
      const isConceptualQuestion = question.type === "Conceptual";
      const databaseQuestionId = question.is_database_question ? question.database_question_id : undefined;
      // These practice endpoints evaluate answers without requiring an account.
      // Validate the account session before using them to record completion.
      if (mode === "submit" && (!databaseQuestionId || isConceptualQuestion)) {
        const session = await fetch(`${ACCOUNT_API_BASE}/session`, { credentials: "include", cache: "no-store" });
        if (session.status === 401) {
          logout();
          redirectToLogin();
          return;
        }
        if (!session.ok) throw new Error("Could not verify your session. Try again shortly.");
        const account = await session.json();
        if (!account.success || account.user?.id !== user?.id) {
          logout();
          redirectToLogin();
          return;
        }
      }
      let result: Execution;
      if (databaseQuestionId) {
        const endpoint = isConceptualQuestion
          ? `/api/questions/${encodeURIComponent(databaseQuestionId)}/self-check`
          : mode === "run"
            ? `/api/questions/${encodeURIComponent(databaseQuestionId)}/run`
            : "/submissions";
        const payload = isConceptualQuestion
          ? { answer: code }
          : mode === "run"
            ? { language, code }
            : { questionId: databaseQuestionId, language, code };
        const response = await fetch(`${ACCOUNT_API_BASE}${endpoint}`, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (mode === "submit" && response.status === 401) {
          logout();
          redirectToLogin();
          return;
        }
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "Question could not be evaluated");
        result = mode === "run" ? data.data : data.result;
        if (isConceptualQuestion) result = data.data;
      } else {
        result = await post<Execution>(`/api/code/${mode}`, {
          question_id: question.id,
          language,
          source_code: code,
        });
      }
      if (mode === "submit" && result.all_passed && useAuthStore.getState().user?.id === user?.id) {
        markQuestionSolvedLocally(question.id);
        if (question.database_question_id && question.database_question_id !== question.id) {
          markQuestionSolvedLocally(question.database_question_id);
        }
        setQuestion((current) =>
          current?.id === question.id ? { ...current, solved: true } : current,
        );
      }
      setOutput(result);
    } catch (error) {
      setOutput({
        error: error instanceof Error ? error.message : "Runner unavailable",
      });
    } finally {
      setBusy(false);
    }
  };
  if (!question)
    return <div className="portal-page loading-state">Loading workspace…</div>;
  const isConceptual = question.type === "Conceptual";
  return (
    <div className="studio-shell">
      <div className="studio-topbar">
        <button className="ghost-button" onClick={() => navigate("/workflow")}>
          <ArrowLeft size={16} /> Roadmap
        </button>
        <div>
          <span>
            {question.source} · {question.category}
          </span>
          <strong>{question.title}</strong>
        </div>
        <span className={`difficulty ${question.difficulty.toLowerCase()}`}>
          {question.difficulty}
        </span>
      </div>
      <div className="studio-grid">
        <section className="problem-pane">
          <div className="pane-label">Problem brief</div>
          <h1>{question.title}</h1>
          <div className="chip-row">
            {question.topics.map((t) => (
              <span className="chip" key={t}>
                {t}
              </span>
            ))}
            {visibleCompanies.map((c) => (
              <span className="chip company-chip" key={c}>
                {c}
              </span>
            ))}
            {companies.length > 3 && (
              <button
                className="chip company-chip company-toggle"
                type="button"
                aria-expanded={showAllCompanies}
                onClick={() => setShowAllCompanies((expanded) => !expanded)}
              >
                {showAllCompanies ? "Show fewer" : `+ ${companies.length - 3} more companies`}
              </button>
            )}
          </div>
          <RichQuestionText className="problem-copy question-rich-text" text={question.description} />
          {question.test_cases?.[0] && (
            <div className="example-box">
              <span>Example input</span>
              <pre>{question.test_cases[0].input}</pre>
              <span>Expected output</span>
              <pre>{question.test_cases[0].expected}</pre>
            </div>
          )}
          <div className="workspace-tip">
            <CheckCircle2 />
            <div>
              <strong>
                {isConceptual
                  ? "Structure your explanation"
                  : "Submission standard"}
              </strong>
              <p>
                {isConceptual
                  ? "Cover the trade-offs and named key concepts."
                  : "Run checks the visible sample. Submit validates private edge cases without exposing their inputs."}
              </p>
            </div>
          </div>
        </section>
        <section className="editor-pane">
          <header>
            <div className="language-tabs">
              <button
                className={language === "python" ? "active" : ""}
                onClick={() => selectLanguage("python")}
              >
                Python
              </button>
              <button
                className={language === "java" ? "active" : ""}
                onClick={() => selectLanguage("java")}
              >
                Java
              </button>
            </div>
            <span className="pane-label">Your private workspace</span>
          </header>
          <textarea
            className="code-editor"
            spellCheck={false}
            value={code}
            onChange={(event) => setCode(event.target.value)}
            aria-label="Code editor"
            maxLength={50000}
          />
          <div className="editor-actions">
            <button
              className="btn-secondary"
              onClick={() => execute("run")}
              disabled={busy}
            >
              <Play size={16} />{" "}
              {isConceptual ? "Check draft" : "Run sample checks"}
            </button>
            <button
              className="btn-primary"
              onClick={() => execute("submit")}
              disabled={busy}
            >
              <Send size={16} />{" "}
              {busy
                ? "Evaluating…"
                : isConceptual
                  ? "Submit self-check"
                  : "Submit hidden tests"}
            </button>
          </div>
          <div className="console">
            <div className="console-title">
              <TerminalSquare size={15} /> Execution console{" "}
              {output && (
                <span
                  className={
                    output.all_passed ? "console-pass" : "console-fail"
                  }
                >
                  {output.all_passed ? "All checks passed" : "Needs work"}
                </span>
              )}
            </div>
            {!output ? (
              <p>Results will appear here.</p>
            ) : output.error ? (
              <pre>{output.error}</pre>
            ) : output.conceptual ? (
              <p>
                Matched key points:{" "}
                {output.matched_key_points?.join(", ") || "none yet"}
              </p>
            ) : (
              <div className="test-results">
                <p>
                  {output.passed_count}/{output.total_count} checks passed
                </p>
                {output.results?.map((item) => (
                  <div
                    className={
                      item.status === "Passed" ? "test pass" : "test fail"
                    }
                    key={item.test_case}
                  >
                    <strong>
                      #{item.test_case} {item.status}
                    </strong>
                    <span>{item.runtime_ms} ms</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
        <VideoSidePanel
          key={question.id}
          topic={question.related_videos?.topic_video}
          problem={question.related_videos?.problem_videos?.[0]}
          topicSearch={`${question.topics[0] || question.category} programming tutorial`}
          problemSearch={`${question.title} solution walkthrough`}
        />
      </div>
    </div>
  );
}
