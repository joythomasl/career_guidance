import {
  BrowserRouter as Router,
  Routes,
  Route,
  Navigate,
  useLocation,
} from "react-router-dom";
import Navbar from "./components/Navbar";
import Login from "./pages/Login";
import Signup from "./pages/Signup";
import Dashboard from "./pages/Dashboard";
import CategoryView from "./pages/CategoryView";
import ProblemsList from "./pages/ProblemsList";
import ProblemDetails from "./pages/ProblemDetails";
import Profile from "./pages/Profile";
import OnboardingHub from "./components/OnboardingHub";
import WorkflowRoadmap from "./components/WorkflowRoadmap";
import CodingWorkspace from "./components/CodingWorkspace";
import CompanyChancesView from "./components/CompanyChancesView";
import PracticeHub from "./components/PracticeHub";
import SubmitInterviewQuestion from "./pages/SubmitInterviewQuestion";
import ReviewInterviewQuestions from "./pages/ReviewInterviewQuestions";
import JobTargetPrep from "./pages/JobTargetPrep";
import AdminLogin from "./pages/AdminLogin";
import AdminSkillMaps from "./pages/AdminSkillMaps";
import GuiderPro from "./pages/GuiderPro";
import { useAuthStore } from "./store/useAuthStore";
import { API_BASE } from "./apiBase";
import { useEffect, useState } from "react";

function AccountRedirect({ isAdmin }: { isAdmin: boolean }) {
  const { state } = useLocation();
  if (state?.returnTo === "/workflow") {
    return <Navigate to="/workflow" replace />;
  }
  if (typeof state?.returnTo === "string" && /^\/studio\/[^/\\?#]+$/.test(state.returnTo)) {
    return <Navigate to={state.returnTo} state={{ practiceDraft: state.practiceDraft }} replace />;
  }
  return <Navigate to={isAdmin ? "/admin/interview-review" : "/dashboard"} replace />;
}

function App() {
  const { isAuthenticated, user, login, logout } = useAuthStore();
  const [sessionChecked, setSessionChecked] = useState(false);

  useEffect(() => {
    let active = true;
    const sessionPath = window.location.pathname.startsWith("/admin")
      ? "/admin/session"
      : "/session";
    fetch(`${API_BASE}${sessionPath}`, { credentials: "include" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Session is not valid");
        const body = await response.json();
        if (body.success && body.user) login(body.user);
        else throw new Error("Session is not valid");
      })
      .catch(() => logout())
      .finally(() => { if (active) setSessionChecked(true); });
    return () => { active = false; };
  }, [login, logout]);

  if (!sessionChecked) return (
    <Router>
      <div className="app-container">
        <Navbar />
        <main className="app-content">
          <p className="session-status" role="status">Checking your session…</p>
        </main>
      </div>
    </Router>
  );

  return (
    <Router>
      <div className="app-container">
        <Navbar />
        <main className="app-content">
          <Routes>
            <Route path="/" element={<Navigate to="/prepare" replace />} />
            <Route
              path="/login"
              element={
                isAuthenticated ? (
                  <AccountRedirect isAdmin={user?.role === "ADMIN"} />
                ) : (
                  <Login />
                )
              }
            />
            <Route
              path="/signup"
              element={
                isAuthenticated ? (
                  <AccountRedirect isAdmin={user?.role === "ADMIN"} />
                ) : (
                  <Signup />
                )
              }
            />
            <Route path="/dashboard" element={<Dashboard />} />
            <Route
              path="/category/:name"
              element={
                isAuthenticated ? (
                  <CategoryView />
                ) : (
                  <Navigate to="/login" replace />
                )
              }
            />
            <Route path="/problems" element={<ProblemsList />} />
            <Route path="/problems/:id" element={<ProblemDetails />} />
            <Route path="/prepare" element={<OnboardingHub />} />
            <Route path="/prepare-job" element={<JobTargetPrep />} />
            <Route path="/workflow" element={<WorkflowRoadmap />} />
            <Route path="/practice" element={<PracticeHub />} />
            <Route path="/share-interview-question" element={<SubmitInterviewQuestion />} />
            <Route path="/guider-pro" element={<GuiderPro />} />
            <Route path="/admin/login" element={user?.role === "ADMIN" ? <Navigate to="/admin/interview-review" replace /> : <AdminLogin />} />
            <Route path="/admin" element={<Navigate to="/admin/interview-review" replace />} />
            <Route path="/admin/interview-review" element={user?.role === "ADMIN" ? <ReviewInterviewQuestions /> : <Navigate to="/admin/login" replace />} />
            <Route path="/admin/skill-maps" element={user?.role === "ADMIN" ? <AdminSkillMaps /> : <Navigate to="/admin/login" replace />} />
            <Route path="/studio/:questionId" element={<CodingWorkspace />} />
            <Route path="/companies/chances" element={<CompanyChancesView />} />
            <Route
              path="/profile"
              element={
                isAuthenticated ? <Profile /> : <Navigate to="/login" replace />
              }
            />
          </Routes>
        </main>
      </div>
    </Router>
  );
}

export default App;
