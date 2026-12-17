import { Link, Navigate } from "react-router-dom";
import { ArrowRight, ShieldCheck, Sparkles, UserRoundCog, UsersRound } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { FullScreenLoader } from "../../components/ProtectedRoute";
import { APP_NAME, ROLE_HOME } from "../../utils/constants";

const ENTRIES = [
  {
    role: "master",
    to: "/login/master",
    title: "Master",
    description: "Full administration: staff accounts, candidates, clients, BD pipeline and every setting.",
    icon: ShieldCheck,
    iconBox: "border-violet-400/35 bg-violet-500/15 text-violet-200",
  },
  {
    role: "manager",
    to: "/login/manager",
    title: "Manager",
    description: "Approve internal and client shortlists, manage client allocations and lead the desk.",
    icon: UsersRound,
    iconBox: "border-sky-400/35 bg-sky-500/15 text-sky-200",
  },
  {
    role: "recruiter",
    to: "/login/recruiter",
    title: "Recruiter",
    description: "Add candidates, source them to active clients and track every submission.",
    icon: UserRoundCog,
    iconBox: "border-emerald-400/35 bg-emerald-500/15 text-emerald-200",
  },
];

export default function LoginSelector() {
  const { user, role, loading, configured } = useAuth();

  if (loading) return <FullScreenLoader />;
  if (user && role) return <Navigate to={ROLE_HOME[role] || "/"} replace />;

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-12">
      <div className="pointer-events-none absolute -top-48 left-1/2 h-[620px] w-[900px] -translate-x-1/2 rounded-full bg-gradient-to-b from-violet-600/25 via-indigo-700/10 to-transparent blur-3xl" aria-hidden="true" />
      <div className="relative w-full max-w-5xl">
        <div className="mb-9 text-center">
          <Link to="/" className="mb-6 inline-flex items-center gap-3">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-400 via-violet-600 to-indigo-700 text-white shadow-xl shadow-violet-950/50">
              <Sparkles className="h-6 w-6" aria-hidden="true" />
            </span>
            <span className="font-['Space_Grotesk'] text-2xl font-bold tracking-tight text-white">{APP_NAME}</span>
          </Link>
          <span className="eyebrow">Operations dashboard</span>
          <h1 className="font-['Space_Grotesk'] text-4xl font-bold tracking-tight text-white sm:text-5xl">Choose your entry.</h1>
          <p className="mx-auto mt-3 max-w-2xl text-sm leading-relaxed text-slate-400 sm:text-base">
            One secure sign-in for every desk. Pick the entry that matches your role. Access is checked against the Recruitify staff authorization tables on every session.
          </p>
        </div>

        {!configured ? (
          <div className="mx-auto mb-6 max-w-2xl rounded-xl border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-center text-sm text-amber-100" role="alert">
            Supabase is not configured. Copy <code className="rounded bg-black/25 px-1">.env.example</code> to <code className="rounded bg-black/25 px-1">.env</code> and add your project URL and anon key.
          </div>
        ) : null}

        <div className="grid gap-4 md:grid-cols-3">
          {ENTRIES.map((entry) => {
            const Icon = entry.icon;
            return (
              <Link
                key={entry.role}
                to={entry.to}
                className="card group flex flex-col p-6 transition duration-200 hover:-translate-y-1 hover:border-violet-400/45 hover:bg-slate-900/80"
              >
                <span className={`mb-5 flex h-12 w-12 items-center justify-center rounded-2xl border ${entry.iconBox}`}>
                  <Icon className="h-6 w-6" aria-hidden="true" />
                </span>
                <h2 className="font-['Space_Grotesk'] text-xl font-bold text-white">{entry.title}</h2>
                <p className="mt-2 flex-1 text-sm leading-relaxed text-slate-400">{entry.description}</p>
                <span className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-violet-300 transition group-hover:text-white">
                  Sign in as {entry.title}
                  <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" aria-hidden="true" />
                </span>
              </Link>
            );
          })}
        </div>

        <p className="mt-8 text-center text-xs leading-relaxed text-slate-500">
          Not authorized yet? Ask a master to add your email. New staff accounts are created by a master inside the dashboard. Passwords are handled only by Supabase Auth and are never stored in the application database.
        </p>
      </div>
    </div>
  );
}
