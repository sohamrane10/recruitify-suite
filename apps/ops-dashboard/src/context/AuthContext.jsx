import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { getErrorMessage, supabase, supabaseConfigured } from "../lib/supabase";
import { ROLE_LABELS } from "../utils/constants";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [user, setUser] = useState(null);
  const [role, setRole] = useState(null);
  const [loading, setLoading] = useState(true);
  const activeRef = useRef(true);

  const resolveRole = useCallback(async (authUser) => {
    if (!authUser) return null;
    if (!supabaseConfigured) return null;
    const { data, error } = await supabase.rpc("current_staff_role");
    if (error) {
      console.error("Role lookup failed:", error.message);
      return null;
    }
    return typeof data === "string" && data ? data : null;
  }, []);

  const applySession = useCallback(
    async (nextSession) => {
      setSession(nextSession);
      setUser(nextSession?.user ?? null);
      if (!nextSession?.user) {
        setRole(null);
        setLoading(false);
        return;
      }
      setLoading(true);
      const nextRole = await resolveRole(nextSession.user);
      if (!activeRef.current) return;
      if (!nextRole) {
        // Authenticated with Supabase but not authorized as staff. Drop the local session.
        await supabase.auth.signOut({ scope: "local" }).catch(() => {});
        if (!activeRef.current) return;
        setSession(null);
        setUser(null);
        setRole(null);
        setLoading(false);
        return;
      }
      setRole(nextRole);
      setLoading(false);
    },
    [resolveRole]
  );

  useEffect(() => {
    activeRef.current = true;
    if (!supabaseConfigured) {
      setLoading(false);
      return undefined;
    }

    supabase.auth.getSession().then(({ data }) => {
      if (!activeRef.current) return;
      applySession(data.session ?? null);
    });

    const { data: subscriptionData } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (event === "INITIAL_SESSION") return;
      window.setTimeout(() => {
        if (activeRef.current) applySession(nextSession);
      }, 0);
    });

    return () => {
      activeRef.current = false;
      subscriptionData.subscription.unsubscribe();
    };
  }, [applySession]);

  const signIn = useCallback(
    async (email, password, expectedRole = null) => {
      if (!supabaseConfigured) {
        throw new Error("Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to the dashboard environment.");
      }
      const { data, error } = await supabase.auth.signInWithPassword({
        email: String(email || "").trim().toLowerCase(),
        password,
      });
      if (error) throw new Error(getErrorMessage(error, "Could not sign in."));

      const nextRole = await resolveRole(data.user);
      if (!nextRole) {
        await supabase.auth.signOut({ scope: "local" }).catch(() => {});
        throw new Error("This account is not an authorized Recruitify staff member. Ask a master to add your email.");
      }
      if (expectedRole && nextRole !== expectedRole) {
        await supabase.auth.signOut({ scope: "local" }).catch(() => {});
        throw new Error(
          `This account is a ${ROLE_LABELS[nextRole]}. Use the ${ROLE_LABELS[nextRole]} entry instead of the ${ROLE_LABELS[expectedRole]} entry.`
        );
      }

      setSession(data.session);
      setUser(data.user);
      setRole(nextRole);
      setLoading(false);
      return nextRole;
    },
    [resolveRole]
  );

  const signOut = useCallback(async () => {
    try {
      if (supabaseConfigured) await supabase.auth.signOut();
    } finally {
      setSession(null);
      setUser(null);
      setRole(null);
      setLoading(false);
    }
  }, []);

  const refreshRole = useCallback(async () => {
    if (!user) return null;
    const nextRole = await resolveRole(user);
    if (nextRole) setRole(nextRole);
    return nextRole;
  }, [resolveRole, user]);

  const value = useMemo(
    () => ({
      session,
      user,
      role,
      loading,
      configured: supabaseConfigured,
      signIn,
      signOut,
      refreshRole,
    }),
    [session, user, role, loading, signIn, signOut, refreshRole]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider.");
  return context;
}
