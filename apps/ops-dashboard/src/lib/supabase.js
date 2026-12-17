import { createClient } from "@supabase/supabase-js";

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL || "").trim();
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || "").trim();

export const supabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

// A harmless fallback keeps the UI bootable without env files. Real requests
// only work when VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are configured.
export const supabase = createClient(
  supabaseUrl || "https://placeholder.supabase.co",
  supabaseAnonKey || "placeholder-anon-key",
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
  }
);

export const AI_PLATFORM_URL = (import.meta.env.VITE_AI_PLATFORM_URL || "http://localhost:5000").replace(/\/+$/, "");

/** Create an isolated Supabase client for creating a new staff auth user without replacing the admin session. */
export function createTempAuthClient() {
  return createClient(
    supabaseUrl || "https://placeholder.supabase.co",
    supabaseAnonKey || "placeholder-anon-key",
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    }
  );
}

export function getErrorMessage(error, fallback = "Something went wrong. Please try again.") {
  const raw = error?.message || (typeof error === "string" ? error : "") || "";
  if (/invalid login credentials/i.test(raw)) return "Invalid email or password.";
  if (/email not confirmed/i.test(raw)) return "Confirm your email address before signing in.";
  if (/failed to fetch|networkerror|load failed/i.test(raw)) {
    return "Network error. Check your connection and confirm the Supabase URL and anon key are set.";
  }
  if (/row-level security/i.test(raw)) return "Your role does not have permission for that action.";
  return raw || fallback;
}
