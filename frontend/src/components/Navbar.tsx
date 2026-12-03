import { Link, NavLink, useNavigate } from "react-router-dom";
import { useEffect, useState } from "react";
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

  useEffect(() => {
    if (!menuOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        document.getElementById("navigation-menu-toggle")?.focus();
      }
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [menuOpen]);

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
      setMenuOpen(false);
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
    <nav className="sidebar" aria-label="Main navigation">
      <div className="sidebar-heading">
        <Link to="/" className="nav-brand" onClick={() => setMenuOpen(false)}>
          <span className="brand-mark" aria-hidden="true"><Compass size={19} /></span>
          <span>Career Guider</span>
        </Link>

        <button
          type="button"
          id="navigation-menu-toggle"
          className="nav-menu-button"
          aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
          aria-expanded={menuOpen}
          aria-controls="primary-navigation"
          onClick={() => setMenuOpen((open) => !open)}
        >
          {menuOpen ? <X /> : <Menu />}
        </button>
      </div>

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
                <Icon aria-hidden="true" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </div>
        <div className="nav-account">
          {isAuthenticated ? (
            <div className="nav-member">
              <Link to={user?.role === "ADMIN" ? "/admin/interview-review" : "/profile"} className="nav-user" onClick={() => setMenuOpen(false)}>
                <UserIcon size={18} aria-hidden="true" />
                <span>{user?.username}</span>
              </Link>
              <button type="button" onClick={handleLogout} className="btn-icon" aria-label="Logout" disabled={loggingOut}>
                <LogOut size={18} aria-hidden="true" />
              </button>
            </div>
          ) : (
            <div className="nav-guest">
              <Link to="/login" className="nav-login" onClick={() => setMenuOpen(false)}>Log in</Link>
              <Link to="/signup" className="nav-signup" onClick={() => setMenuOpen(false)}>Sign up</Link>
              <Link to="/admin/login" className="nav-admin" onClick={() => setMenuOpen(false)}>Admin</Link>
            </div>
          )}
          {logoutError && <p role="alert">{logoutError}</p>}
        </div>
      </div>
    </nav>
  );
}
