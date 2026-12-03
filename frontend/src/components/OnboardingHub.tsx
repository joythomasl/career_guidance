import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, BrainCircuit, Building2, Code2, Search } from "lucide-react";
import CareerQuizModal from "./CareerQuizModal";
import { Company, getCompanies, getRoles, Role, selectWorkflow } from "../placementApi";
import "./SimpleHome.css";

export default function OnboardingHub() {
  const [roles, setRoles] = useState<Role[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [query, setQuery] = useState("");
  const [selectedCompany, setSelectedCompany] = useState<Company | null>(null);
  const [quizOpen, setQuizOpen] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    getRoles().then(setRoles).catch(() => setRoles([]));
    getCompanies().then((items) => {
      setCompanies(items);
      setSelectedCompany(items.find((company) => company.name === "Amazon") || items[0] || null);
    }).catch(() => setCompanies([]));
  }, []);

  const companyMatches = useMemo(
    () => companies.filter((company) => company.name.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 6),
    [companies, query],
  );

  const startWorkflow = async (mode: "role" | "company", target: string) => {
    await selectWorkflow(mode, target);
    navigate("/workflow");
  };

  return (
    <div className="simple-home">
      <div className="simple-home__content">
        <header className="simple-home__hero">
          <p className="simple-home__eyebrow">JOB WAY</p>
          <h1>Get ready for your next software role.</h1>
          <p className="simple-home__intro">
            Choose a career path, prepare for a company, or start practicing.
          </p>
          <div className="simple-home__actions">
            <button className="simple-button simple-button--primary" onClick={() => setQuizOpen(true)}>
              Find a career path <BrainCircuit size={17} />
            </button>
            <a className="simple-button simple-button--secondary" href="#roles">
              Browse roles
            </a>
          </div>
        </header>

        <section id="roles" className="simple-section">
          <div className="simple-section__heading">
            <div>
              <p className="simple-home__eyebrow">CAREER PATHS</p>
              <h2>Choose a role</h2>
            </div>
            <span>{roles.length} paths</span>
          </div>
          <div className="simple-role-grid">
            {roles.map((role) => (
              <button className="simple-role-card" key={role.id} onClick={() => startWorkflow("role", role.id)}>
                <span className="simple-role-card__icon"><Code2 size={18} /></span>
                <strong>{role.title}</strong>
                <span>{role.summary}</span>
                {role.key_topics.length > 0 && (
                  <span className="simple-role-card__topics">
                    Skills: {role.key_topics.slice(0, 4).join(" · ")}
                  </span>
                )}
                <span className="simple-role-card__link">View roadmap <ArrowRight size={15} /></span>
              </button>
            ))}
            {!roles.length && <p className="simple-empty">Career paths are loading or unavailable.</p>}
          </div>
        </section>

        <section className="simple-section simple-company-section">
          <div className="simple-section__heading">
            <div>
              <p className="simple-home__eyebrow">COMPANY PREPARATION</p>
              <h2>Choose a company</h2>
            </div>
            <Building2 size={20} />
          </div>
          <label className="simple-search">
            <Search size={18} />
            <span className="sr-only">Search companies</span>
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search companies" />
          </label>
          <div className="simple-company-list">
            {companyMatches.map((company) => (
              <button
                type="button"
                key={company.name}
                className={selectedCompany?.name === company.name ? "is-selected" : ""}
                aria-pressed={selectedCompany?.name === company.name}
                onClick={() => setSelectedCompany(company)}
              >
                {company.name}
              </button>
            ))}
            {!companyMatches.length && <p className="simple-empty">No matching companies.</p>}
          </div>
          {selectedCompany && (
            <div className="simple-company-summary">
              <div>
                <strong>{selectedCompany.name}</strong>
                <span>{selectedCompany.problem_count || 0} tracked practice questions</span>
              </div>
              <div className="simple-home__actions">
                <button className="simple-button simple-button--primary" onClick={() => startWorkflow("company", selectedCompany.name)}>
                  Build roadmap <ArrowRight size={16} />
                </button>
                <button className="simple-button simple-button--secondary" onClick={() => navigate(`/practice?mode=company&company=${encodeURIComponent(selectedCompany.name)}`)}>
                  Practice questions
                </button>
              </div>
            </div>
          )}
        </section>

        <section className="simple-practice-card">
          <div>
            <p className="simple-home__eyebrow">PRACTICE</p>
            <h2>Start with coding questions</h2>
            <p>Practice by topic and difficulty in the coding workspace.</p>
          </div>
          <button className="simple-button simple-button--primary" onClick={() => navigate("/practice?mode=dsa")}>
            Open practice <ArrowRight size={16} />
          </button>
        </section>
      </div>

      {quizOpen && <CareerQuizModal roles={roles} onClose={() => setQuizOpen(false)} onStarted={() => navigate("/workflow")} />}
    </div>
  );
}
