import { Link } from "react-router-dom";
import {
  ArrowUpRight,
  BrainCircuit,
  Check,
  Moon,
  Settings as SettingsIcon,
  Sun,
  UserRound,
  Video,
  Workflow,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { useTheme } from "../../context/ThemeContext";
import { ROLE_LABELS, displayName, getInitials } from "../../utils/constants";

const THEME_OPTIONS = [
  {
    value: "dark",
    label: "Dark mode",
    hint: "Black glass surfaces with rich blue accents. Default.",
    icon: Moon,
  },
  {
    value: "light",
    label: "Light mode",
    hint: "White surfaces with rich blue accents for bright rooms.",
    icon: Sun,
  },
];

const SHORTCUTS = [
  { to: "/app/pipeline", label: "Pipeline and custom stages", hint: "Build a pipeline for any organisation", icon: Workflow },
  { to: "/app/interviews", label: "AI interviews", hint: "Run a 7-minute interview", icon: Video },
  { to: "/app/psychometric", label: "Psychometric tests", hint: "Generate a tailored questionnaire", icon: BrainCircuit },
];

export default function Settings() {
  const { user, role } = useAuth();
  const { theme, setTheme } = useTheme();
  const name = displayName(user);
  const email = user?.email || "";
  const initials = getInitials(name, email);

  return (
    <div>
      <div className="mb-6">
        <span className="eyebrow">Settings</span>
        <h1 className="page-title">Make the workspace yours</h1>
        <p className="mt-2 max-w-2xl text-sm text-neutral-400">
          Choose how Recruitify looks, check your account, and jump to common tools.
        </p>
      </div>

      <div className="grid items-start gap-5 xl:grid-cols-[1.1fr_0.9fr]">
        <div className="space-y-5">
          <section className="card p-5 sm:p-6">
            <div className="mb-4 flex items-center gap-2">
              <SettingsIcon className="h-4 w-4 text-blue-300" aria-hidden="true" />
              <h2 className="text-lg font-bold text-white">Appearance</h2>
            </div>
            <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Theme">
              {THEME_OPTIONS.map((option) => {
                const Icon = option.icon;
                const selected = theme === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setTheme(option.value)}
                    className={`relative rounded-2xl border p-4 text-left transition hover:-translate-y-0.5 ${
                      selected
                        ? "border-blue-500/60 bg-blue-600/10"
                        : "border-white/10 bg-white/[0.025] hover:border-white/20"
                    }`}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-blue-400/30 bg-blue-600/15 text-blue-200">
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      {selected ? (
                        <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-blue-600 text-white">
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                      ) : null}
                    </span>
                    <strong className="mt-3 block text-sm font-bold text-white">{option.label}</strong>
                    <span className="mt-1 block text-xs leading-relaxed text-neutral-400">{option.hint}</span>
                  </button>
                );
              })}
            </div>
            <p className="mt-3 text-xs text-neutral-500">
              The theme is saved in this browser and applies to every page, including the AI guide and dialogs.
            </p>
          </section>

          <section className="card p-5 sm:p-6">
            <span className="eyebrow">Shortcuts</span>
            <h2 className="mb-4 text-lg font-bold text-white">Workspace tools</h2>
            <div className="grid gap-2.5 sm:grid-cols-3">
              {SHORTCUTS.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    className="group rounded-2xl border border-white/10 bg-white/[0.025] p-3.5 transition hover:-translate-y-0.5 hover:border-blue-400/45 hover:bg-white/[0.05]"
                  >
                    <span className="mb-2 flex h-8 w-8 items-center justify-center rounded-lg border border-blue-400/30 bg-blue-600/15 text-blue-200">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <strong className="flex items-center gap-1 text-sm font-bold text-white">
                      {item.label}
                      <ArrowUpRight className="h-3.5 w-3.5 text-neutral-500 transition group-hover:text-blue-300" aria-hidden="true" />
                    </strong>
                    <span className="mt-0.5 block text-xs leading-relaxed text-neutral-400">{item.hint}</span>
                  </Link>
                );
              })}
            </div>
          </section>
        </div>

        <section className="card p-5 sm:p-6">
          <span className="eyebrow">Account</span>
          <h2 className="mb-4 text-lg font-bold text-white">Signed-in profile</h2>
          <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.025] p-4">
            <span className="flex h-12 w-12 flex-none items-center justify-center rounded-xl bg-blue-600 text-sm font-bold text-white">
              {initials}
            </span>
            <div className="min-w-0">
              <strong className="block truncate text-sm text-white">{name}</strong>
              <span className="block truncate text-xs text-neutral-400">{email}</span>
            </div>
          </div>
          <dl className="mt-4 grid gap-3 text-sm">
            <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.025] px-3.5 py-3">
              <dt className="flex items-center gap-2 text-xs text-neutral-400">
                <UserRound className="h-3.5 w-3.5" aria-hidden="true" /> Access role
              </dt>
              <dd className="font-semibold text-white">{ROLE_LABELS[role] || "Staff"}</dd>
            </div>
            <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.025] px-3.5 py-3">
              <dt className="text-xs text-neutral-400">Active theme</dt>
              <dd className="font-semibold text-white">{theme === "light" ? "Light mode" : "Dark mode"}</dd>
            </div>
          </dl>
          <p className="mt-4 text-xs leading-relaxed text-neutral-500">
            Account details come from your staff sign-in. Ask a master to change your role or email.
          </p>
        </section>
      </div>
    </div>
  );
}
