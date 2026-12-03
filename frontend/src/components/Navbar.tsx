import { Link, NavLink, useNavigate } from "react-router-dom";
import { useState } from "react";
import { useAuthStore } from "../store/useAuthStore";
import { API_BASE } from "../apiBase";
import {
  BookOpen,
  Briefcase,
  Code2,
  Compass,
  LogOut,
  Map,
  Network,
  Menu,
  User as UserIcon,
  X,
} from "lucide-react";
import "./Navbar.css";

export default function Navbar() {
  const { isAuthenticated, user, logout } = useAuthStore();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [logoutError, setLogoutError] = useState("");
  const [loggingOut, setLoggingOut] = useState(false);

  const handleLogout = async () => {
    setLoggingOut(true);
    setLogoutError("");
    try {
      const response = await fetch(`${API_BASE}/logout`, {
        method: "POST",
        credentials: "include",
      });
      if (!response.ok || (await response.json()).success !== true) {
        throw new Error("Server logout failed");
      }
      logout();
      navigate("/");
    } catch {
      setLogoutError("Could not sign out. Try again.");
    } finally {
      setLoggingOut(false);
    }
  };

  const navItems = user?.role === "ADMIN" ? [
    { to: "/admin/interview-review", label: "Admin dashboard", icon: Briefcase },
    { to: "/admin/skill-maps", label: "Role skill maps", icon: Network },
  ] : [
    { to: "/prepare", label: "Discover", icon: Compass },
    { to: "/workflow", label: "My plan", icon: Map },
    ...(isAuthenticated ? [{ to: "/prepare-job", label: "Job prep", icon: Briefcase }] : []),
    { to: "/dashboard", label: "Learn", icon: BookOpen },
    { to: "/practice", label: "Practice", icon: Code2 },
    ...(isAuthenticated ? [{ to: "/share-interview-question", label: "Share question", icon: BookOpen }] : []),
    {
      to: "/companies/chances",
      label: "Readiness",
      icon: Briefcase,
    },
  ];

  return (
    <nav className="navbar glass-header">
      <div className="container flex-between">
        <Link to="/" className="nav-brand flex-center">
          <Code2 size={28} className="brand-icon text-gradient" />
          <span className="brand-text">
            Job Way
          </span>
        </Link>

        <button
          type="button"
          className="nav-menu-button"
          aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
          aria-expanded={menuOpen}
          aria-controls="primary-navigation"
          onClick={() => setMenuOpen((open) => !open)}
        >
          {menuOpen ? <X /> : <Menu />}
        </button>

        <div
          id="primary-navigation"
          className={menuOpen ? "nav-links open" : "nav-links"}
        >
          <div className="nav-route-links">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    isActive ? "nav-link active" : "nav-link"
                  }
                  onClick={() => setMenuOpen(false)}
                >
                  <Icon />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </div>
          <div className="nav-account">
            {isAuthenticated ? (
              <div className="auth-group flex-center">
              <Link to={user?.role === "ADMIN" ? "/admin/interview-review" : "/profile"} className="nav-user flex-center">
                <UserIcon size={18} />
                <span>{user?.username}</span>
              </Link>
              <button
                onClick={handleLogout}
                className="btn-icon"
                aria-label="Logout"
                disabled={loggingOut}
              >
                <LogOut size={18} />
              </button>
              </div>
            ) : (
              <div className="auth-group flex-center">
                <Link to="/login" className="nav-login">
                  Log in
                </Link>
                <Link to="/signup" className="btn-primary">
                  Sign up
                </Link>
                <Link to="/admin/login" className="nav-login">
                  Admin
                </Link>
              </div>
            )}
            {logoutError && <p role="alert">{logoutError}</p>}
          </div>
        </div>
      </div>
    </nav>
  );
}
