import { FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import axios from "axios";
import { AlertCircle, Lock, Mail } from "lucide-react";
import { API_BASE } from "../apiBase";
import { useAuthStore } from "../store/useAuthStore";
import "./Auth.css";

export default function AdminLogin() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const navigate = useNavigate();
  const login = useAuthStore((state) => state.login);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setIsLoading(true);
    try {
      const response = await axios.post(
        `${API_BASE}/admin/login`,
        { email: email.trim(), password },
        { withCredentials: true, timeout: 8000 },
      );
      if (!response.data?.success || response.data.user?.role !== "ADMIN")
        throw new Error("This account does not have admin access.");
      login(response.data.user);
      navigate("/admin/interview-review");
    } catch (loginError: unknown) {
      setError(
        axios.isAxiosError(loginError)
          ? loginError.response?.data?.error || "Unable to sign in as admin. Check your details."
          : loginError instanceof Error ? loginError.message : "Unable to sign in as admin.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <div className="auth-container container flex-center">
      <div className="auth-card glass-panel animate-fade-in">
        <h2 className="auth-title">Admin sign in</h2>
        <p className="auth-subtitle">Use your maintainer account to review questions and manage users.</p>
        {error && <div className="auth-error flex-center" role="alert"><AlertCircle size={18} /><span>{error}</span></div>}
        <form onSubmit={handleSubmit} className="auth-form">
          <div className="input-group"><div className="input-icon"><Mail size={18} /></div><input type="email" className="input-field with-icon" placeholder="Admin email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="username" maxLength={254} required /></div>
          <div className="input-group"><div className="input-icon"><Lock size={18} /></div><input type="password" className="input-field with-icon" placeholder="Password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" maxLength={128} required /></div>
          <button type="submit" className="btn-primary auth-submit" disabled={isLoading}>{isLoading ? "Signing in..." : "Sign in as admin"}</button>
        </form>
        <div className="auth-footer"><p><Link to="/login">Student login</Link></p></div>
      </div>
    </div>
  );
}
