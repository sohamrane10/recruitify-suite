import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { ArrowLeft, LockKeyhole, ShieldCheck, Sparkles, UserRoundCog, UsersRound } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { FullScreenLoader } from "../../components/ProtectedRoute";
import { APP_NAME, ROLE_HOME, ROLE_LABELS } from "../../utils/constants";
import { isValidEmail } from "../../utils/validators";

const ROLE_META = {
  master: {
    icon: ShieldCheck,
    eyebrow: "Master entry",
    title: "Master sign in",
    subtitle: "Full control: staff, recruiters, managers, candidates, clients and BD pipeline.",
    accent: "from-violet-500/30 via-violet-700/10 to-transparent",
    iconBox: "border-violet-400/35 bg-violet-500/15 text-violet-200",
  },
  manager: {
    icon: UsersRound,
    eyebrow: "Manager entry",
    title: "Manager sign in",
    subtitle: "Review and approve shortlists, manage clients and keep the pipeline moving.",
    accent: "from-sky-500/25 via-blue-700/10 to-transparent",
    iconBox: "border-sky-400/35 bg-sky-500/15 text-sky-200",
  },
  recruiter: {
    icon: UserRoundCog,
    eyebrow: "Recruiter entry",
    title: "Recruiter sign in",
    subtitle: "Add candidates, source against active clients and see every open role in one place.",
    accent: "from-emerald-500/25 via-teal-700/10 to-transparent",
    iconBox: "border-emerald-400/35 bg-emerald-500/15 text-emerald-200",
  },
};

export default function AuthEntry({ expectedRole }) {
  const meta = ROLE_META[expectedRole];
  const Icon = meta.icon;
  const { user, role, loading, configured, signIn } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  if (loading) return <FullScreenLoader />;
  if (user && role) return <Navigate to={ROLE_HOME[role] || "/"} replace />;

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    if (!isValidEmail(email)) {
      setError("Enter a valid email address.");
      return;
    }
    if (!password) {
      setError("Enter your password.");
      return;
    }
    setSubmitting(true);
    try {
      await signIn(email, password, expectedRole);
      navigate(ROLE_HOME[expectedRole] || "/", { replace: true });
    } catch (err) {
      setError(err.message || "Could not sign in.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-10">
      <div className={`pointer-events-none absolute -top-40 left-1/2 h-[520px] w-[760px] -translate-x-1/2 rounded-full bg-gradient-to-b blur-3xl ${meta.accent}`} aria-hidden="true" />
      <div className="relative w-full max-w-md">
        <div className="mb-5 flex items-center justify-between gap-4">
          <Link to="/login" className="inline-flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-violet-400 via-violet-600 to-indigo-700 text-white shadow-lg shadow-violet-950/50">
              <Sparkles className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="font-['Space_Grotesk'] text-lg font-bold tracking-tight text-white">{APP_NAME}</span>
          </Link>
          <Link to="/login" className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 transition hover:text-white">
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> All entries
          </Link>
        </div>

        <div className="card p-6 sm:p-7">
          <span className={`mb-5 flex h-12 w-12 items-center justify-center rounded-2xl border ${meta.iconBox}`}>
            <Icon className="h-6 w-6" aria-hidden="true" />
          </span>
          <span className="eyebrow">{meta.eyebrow}</span>
          <h1 className="font-['Space_Grotesk'] text-3xl font-bold tracking-tight text-white">{meta.title}</h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-400">{meta.subtitle}</p>

          {!configured ? (
            <div className="mt-5 rounded-xl border border-amber-400/30 bg-amber-500/10 px-3.5 py-3 text-sm text-amber-100" role="alert">
              Supabase is not configured. Add <code className="rounded bg-black/25 px-1">VITE_SUPABASE_URL</code> and{" "}
              <code className="rounded bg-black/25 px-1">VITE_SUPABASE_ANON_KEY</code> to the dashboard environment, then reload.
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
            <div>
              <label htmlFor={`email-${expectedRole}`} className="label">Work email</label>
              <input
                id={`email-${expectedRole}`}
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="input"
                placeholder="you@company.com"
                disabled={submitting}
                data-autofocus
              />
            </div>
            <div>
              <label htmlFor={`password-${expectedRole}`} className="label">Password</label>
              <input
                id={`password-${expectedRole}`}
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="input"
                placeholder="Your Supabase Auth password"
                disabled={submitting}
              />
            </div>

            {error ? (
              <div className="rounded-xl border border-rose-400/35 bg-rose-500/10 px-3.5 py-3 text-sm text-rose-100" role="alert">
                {error}
              </div>
            ) : null}

            <button type="submit" className="btn btn-primary w-full" disabled={submitting || !configured}>
              {submitting ? (
                <>
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden="true" />
                  Signing in…
                </>
              ) : (
                <>
                  <LockKeyhole className="h-4 w-4" aria-hidden="true" />
                  Sign in as {ROLE_LABELS[expectedRole]}
                </>
              )}
            </button>
          </form>

          <p className="mt-5 text-xs leading-relaxed text-slate-500">
            This entry only accepts {ROLE_LABELS[expectedRole]} accounts. If your account has a different role, you will be signed out and asked to use the correct entry.
          </p>
        </div>
      </div>
    </div>
  );
}
