import { useEffect, useState } from "react";
import axios from "axios";
import { useAuthStore } from "../store/useAuthStore";
import { API_BASE } from "../apiBase";
import { getActiveWorkflow, getCompletedCheckpointCount, type Workflow } from "../placementApi";
import {
  Award,
  Eye,
  MessageSquare,
  Code2,
  BarChart3,
} from "lucide-react";
import "./Profile.css";

interface UserData {
  username: string;
  joinedAt: string;
  reputation: number;
  views: number;
  discuss: number;
  solution: number;
  stats: {
    totalSolved: number;
    difficultyBreakdown: {
      Easy: number;
      Medium: number;
      Hard: number;
    };
    calendarHeatmap: Record<string, number>;
    totalActiveDays: number;
    maxStreak: number;
  };
  totalAvailable?: {
    Total: number;
    Easy: number;
    Medium: number;
    Hard: number;
  };
}

export default function Profile() {
  const { user } = useAuthStore();
  const [profileData, setProfileData] = useState<UserData | null>(null);
  const [prepWorkflow, setPrepWorkflow] = useState<Workflow | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getActiveWorkflow().then(setPrepWorkflow).catch(() => setPrepWorkflow(null));
  }, []);

  useEffect(() => {
    const fetchProfile = async () => {
      if (!user) {
        setLoading(false);
        return;
      }

      try {
        const response = await axios.get(
          `${API_BASE}/users/${encodeURIComponent(user.id)}`,
          {
            withCredentials: true,
            timeout: 4000,
          },
        );

        if (response.data && response.data.success) {
          setProfileData(response.data.data);
        } else setProfileData(null);
      } catch (err) {
        console.warn("Profile request failed.", err);
        setProfileData(null);
      } finally {
        setLoading(false);
      }
    };

    fetchProfile();
  }, [user]);

  if (loading) {
    return (
      <div className="container flex-center" style={{ minHeight: "60vh" }}>
        <div className="spinner"></div>
      </div>
    );
  }

  if (!profileData) {
    return (
      <div
        className="container flex-center"
        style={{ minHeight: "60vh", flexDirection: "column", gap: "1rem" }}
      >
        <h2>Profile Not Found</h2>
        <p className="text-muted">
          Please log in to view your profile dashboard.
        </p>
      </div>
    );
  }

  const reputation = profileData.reputation ?? 0;
  const solution = profileData.solution ?? 0;
  const discuss = profileData.discuss ?? 0;
  const views = profileData.views ?? 0;

  const phases = prepWorkflow?.phases ?? [];
  const completedPhases = phases.filter((phase) => phase.progress_percentage >= 100).length;
  const preparingPhases = phases.filter((phase) => phase.progress_percentage > 0 && phase.progress_percentage < 100).length;
  const notStartedPhases = Math.max(0, phases.length - completedPhases - preparingPhases);
  const phaseTotal = phases.length || 1;
  const preparedAngle = completedPhases / phaseTotal * 100;
  const preparingAngle = preparingPhases / phaseTotal * 100;
  const chartBackground = `conic-gradient(#78947b 0 ${preparedAngle}%, #c49a72 ${preparedAngle}% ${preparedAngle + preparingAngle}%, #eadfd2 ${preparedAngle + preparingAngle}% 100%)`;
  const activePhase = phases.find((phase) => phase.progress_percentage < 100);
  const checkpointsDone = prepWorkflow ? getCompletedCheckpointCount(prepWorkflow.mode, prepWorkflow.target_id) : 0;

  return (
    <div className="leetcode-profile-container career-profile animate-fade-in">
      {/* Left Sidebar */}
      <aside className="profile-sidebar">
        <div className="user-info-card glass-panel">
          <div className="avatar-section">
            <div className="avatar">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="#9ca3af"
                className="w-full h-full"
              >
                <path
                  fillRule="evenodd"
                  d="M12 2.25c-2.42 0-4.38 1.96-4.38 4.38 0 2.41 1.96 4.37 4.38 4.37s4.38-1.96 4.38-4.37c0-2.42-1.96-4.38-4.38-4.38ZM7.5 13.5c-3.13 0-5.67 2.37-6 5.43a.75.75 0 0 0 .75.82h19.5a.75.75 0 0 0 .75-.82c-.33-3.06-2.87-5.43-6-5.43H7.5Z"
                  clipRule="evenodd"
                />
              </svg>
            </div>
            <div className="user-details">
              <h1>{profileData.username}</h1>
              <p className="username-handle">
                @{profileData.username.toLowerCase()}
              </p>
              <p className="text-muted text-xs mt-1">
                Joined {new Date(profileData.joinedAt).toLocaleDateString()}
              </p>
            </div>
          </div>

          <p className="profile-note">Your practice history and milestones, all in one place.</p>
        </div>

        {/* Community Stats Card */}
        <div className="community-stats-card glass-panel">
          <h3>Community Activity</h3>
          <ul className="stats-list">
            <li>
              <span className="stat-label">
                <Eye size={16} className="icon-cyan" /> Views
              </span>
              <span className="stat-value">{views.toLocaleString()}</span>
            </li>
            <li>
              <span className="stat-label">
                <Code2 size={16} className="icon-green" /> Solutions
              </span>
              <span className="stat-value">{solution}</span>
            </li>
            <li>
              <span className="stat-label">
                <MessageSquare size={16} className="icon-orange" /> Discussions
              </span>
              <span className="stat-value">{discuss}</span>
            </li>
            <li>
              <span className="stat-label">
                <Award size={16} className="icon-orange" /> Reputation
              </span>
              <span className="stat-value">{reputation}</span>
            </li>
          </ul>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="profile-main">
        <section className="prep-overview glass-panel">
          <header><span className="prep-overview-icon"><BarChart3 /></span><div><p className="pro-eyebrow">YOUR PREPARATION</p><h2>{prepWorkflow?.title ?? "No preparation plan selected"}</h2></div></header>
          {prepWorkflow ? <>
            <div className="prep-summary"><article><small>Currently preparing</small><strong>{activePhase?.title ?? "All phases prepared"}</strong></article><article><small>Prepared</small><strong>{completedPhases} of {phases.length} phases</strong></article><article><small>Plan progress</small><strong>{prepWorkflow.overall_progress}%</strong></article></div>
            <div className="prep-phase-graph" role="img" aria-label="Preparation progress by roadmap phase">
              {phases.map((phase) => <div className="prep-phase-row" key={phase.number}><span>{phase.title}</span><div><i style={{ width: `${phase.progress_percentage}%` }} /></div><b>{phase.progress_percentage}%</b></div>)}
            </div>
            <section className="prep-pie-section" aria-label="Preparation status summary">
              <div className="prep-pie-chart" role="img" aria-label={`${completedPhases} phases prepared, ${preparingPhases} in progress, ${notStartedPhases} not started`} style={{ background: chartBackground }}>
                <div><strong>{prepWorkflow.overall_progress}%</strong><span>overall</span></div>
              </div>
              <div className="prep-pie-legend"><h3>Roadmap status</h3><p><i className="pie-prepared" />Prepared <b>{completedPhases}</b></p><p><i className="pie-preparing" />In progress <b>{preparingPhases}</b></p><p><i className="pie-upcoming" />Not started <b>{notStartedPhases}</b></p><small>Each slice represents one roadmap phase.</small></div>
            </section>
            <p className="prep-checkpoint-note">{checkpointsDone} study checkpoints completed in your roadmap.</p>
            <a className="btn-secondary" href="/workflow">Continue preparation</a>
          </> : <p className="prep-empty">Choose a role or company in Current Progress to see your preparation graph here.</p>}
        </section>
      </main>
    </div>
  );
}
