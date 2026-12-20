import { supabase } from "./supabase";

// Same-origin /api (proxied to the AI backend by Vercel). Falls back to
// VITE_API_BASE only if explicitly set.
export const API_BASE = (import.meta.env.VITE_API_BASE || "").replace(/\/+$/, "");

export async function apiFetch(path, { method = "GET", body, formData, signal } = {}) {
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  const token = sessionData?.session?.access_token;
  if (!token) throw new Error("Your session has expired. Sign in again.");

  const headers = { Authorization: `Bearer ${token}` };
  let payload;
  if (formData) {
    payload = formData;
  } else if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, { method, headers, body: payload, signal });
  } catch (err) {
    if (err?.name === "AbortError") throw err;
    throw new Error("The AI service is unreachable. Check your connection and try again.");
  }

  const contentType = response.headers.get("content-type") || "";
  let data = null;
  if (contentType.includes("application/json")) {
    data = await response.json().catch(() => null);
  } else {
    const text = await response.text().catch(() => "");
    data = { error: text ? `Request failed (HTTP ${response.status}).` : null };
  }

  if (!response.ok) {
    const message = data?.error || `Request failed (HTTP ${response.status}).`;
    const error = new Error(message);
    error.code = data?.code;
    error.fields = data?.fields;
    error.errors = data?.errors;
    error.status = response.status;
    throw error;
  }
  return data;
}
