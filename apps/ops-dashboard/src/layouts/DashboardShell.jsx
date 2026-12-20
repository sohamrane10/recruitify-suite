import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft, LogOut, Menu, Moon, Sun, X } from "lucide-react";
import ChatbotWidget from "../components/ChatbotWidget";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { APP_NAME, ROLE_HOME, ROLE_LABELS, displayName, getInitials } from "../utils/constants";

export default function DashboardShell({ navGroups = [], workspaceLabel = "Workspace" }) {
  const { user, role, signOut } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
    window.scrollTo(0, 0);
  }, [location.pathname]);

  const name = displayName(user);
  const email = user?.email || "";
  const initials = getInitials(name, email);
  const home = ROLE_HOME[role] || "/";

  async function handleSignOut() {
    await signOut();
    navigate("/login", { replace: true });
  }

  function handleBack() {
    if (location.key !== "default" && window.history.length > 1) {
      navigate(-1);
    } else {
      navigate(home);
    }
  }

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[264px_minmax(0,1fr)]">
      <button
        type="button"
        aria-label="Close navigation"
        onClick={() => setMobileOpen(false)}
        className={`fixed inset-0 z-40 bg-black/70 backdrop-blur-sm transition lg:hidden ${
          mobileOpen ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
      />

      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-[272px] flex-col gap-6 overflow-y-auto border-r border-white/10 bg-[#070707]/95 px-4 py-5 backdrop-blur-xl transition-transform duration-200 lg:sticky lg:top-0 lg:z-30 lg:h-screen lg:w-auto lg:translate-x-0 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between gap-2 px-2">
          <NavLink to={home} className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 font-display text-xl leading-none text-white">
              R
            </span>
            <span className="leading-tight">
              <strong className="block font-display text-xl font-normal tracking-tight text-white">{APP_NAME}</strong>
              <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-neutral-400">{workspaceLabel}</span>
            </span>
          </NavLink>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="rounded-lg p-1.5 text-neutral-400 hover:bg-white/10 hover:text-white lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <nav className="flex flex-1 flex-col gap-6" aria-label="Primary">
          {navGroups.map((group) => (
            <div key={group.label}>
              <p className="px-3 pb-2 text-[10px] font-bold uppercase tracking-[0.16em] text-neutral-500">{group.label}</p>
              <div className="flex flex-col gap-1">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      className={({ isActive }) =>
                        `flex items-center gap-3 rounded-xl border px-3 py-2.5 text-sm font-medium transition ${
                          isActive
                            ? "border-blue-500/40 bg-blue-600/15 text-white"
                            : "border-transparent text-neutral-300 hover:bg-white/[0.05] hover:text-white"
                        }`
                      }
                    >
                      {Icon ? <Icon className="h-[18px] w-[18px] flex-none text-blue-400" aria-hidden="true" /> : null}
                      <span>{item.label}</span>
                    </NavLink>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 flex-none items-center justify-center rounded-xl bg-blue-600 text-xs font-bold text-white">
              {initials}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-white">{name}</p>
              <p className="truncate text-xs text-neutral-400">{email}</p>
            </div>
          </div>
          <div className="mt-3 flex items-center justify-between gap-2">
            <span className="rounded-full border border-blue-500/30 bg-blue-600/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-blue-300">
              {ROLE_LABELS[role] || "Staff"}
            </span>
            <button type="button" onClick={handleSignOut} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-neutral-300 transition hover:bg-white/[0.06] hover:text-white">
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Sign out
            </button>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex min-h-16 items-center gap-3 border-b border-white/10 bg-[#070707]/80 px-4 backdrop-blur-xl sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="rounded-xl border border-white/10 bg-white/[0.04] p-2 text-neutral-200 lg:hidden"
            aria-label="Open navigation"
            aria-expanded={mobileOpen}
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={handleBack}
            className="inline-flex h-8 flex-none items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2 text-[11px] font-semibold text-neutral-200 transition hover:border-blue-400/50 hover:bg-white/[0.08] hover:text-white"
            aria-label="Go back"
            title="Go back to the previous page"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Back</span>
          </button>
          <p className="flex-1 text-sm font-semibold text-neutral-200">Operations</p>
          <button
            type="button"
            onClick={toggleTheme}
            className="flex h-8 w-8 flex-none items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-neutral-200 transition hover:border-blue-400/50 hover:bg-white/[0.08] hover:text-white"
            aria-label={theme === "light" ? "Switch to dark mode" : "Switch to light mode"}
            title={theme === "light" ? "Switch to dark mode" : "Switch to light mode"}
          >
            {theme === "light" ? <Moon className="h-4 w-4" aria-hidden="true" /> : <Sun className="h-4 w-4" aria-hidden="true" />}
          </button>
          <span className="hidden text-xs text-neutral-400 sm:inline">{ROLE_LABELS[role] || "Staff"} access</span>
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-[11px] font-bold text-white" aria-hidden="true">
            {initials}
          </span>
        </header>

        <main className="mx-auto w-full max-w-[1500px] flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <Outlet />
        </main>
      </div>
      <ChatbotWidget />
    </div>
  );
}
