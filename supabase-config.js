/**
 * Supabase client for Maslog Cold Spring (static HTML app)
 * Publishable key is safe for browser use (RLS must be configured).
 */
(function (global) {
  // Keep number-only fields clean while users type or paste. Native validation
  // continues to enforce required values, ranges, and digit counts.
  document.addEventListener("input", (event) => {
    const field = event.target;
    if (!(field instanceof HTMLInputElement)) return;
    const numberOnly = field.type === "number" || field.type === "tel" ||
      field.inputMode === "numeric";
    if (!numberOnly) return;
    const start = field.selectionStart;
    const before = field.value;
    const after = before.replace(/\D/g, "");
    if (before === after) return;
    const removedBeforeCaret = start === null ? 0 : before.slice(0, start).length - before.slice(0, start).replace(/\D/g, "").length;
    field.value = after;
    if (start !== null && field.type !== "number") field.setSelectionRange(Math.max(0, start - removedBeforeCaret), Math.max(0, start - removedBeforeCaret));
  });

  const SUPABASE_URL = "https://ghabfpeaoksvqfntgrff.supabase.co";
  const SUPABASE_KEY = "sb_publishable_Bs7EYqOC__GO21Z1T6f6Mw_AdN8rBbo";

  function getClient() {
    if (global.__maslogSupabase) return global.__maslogSupabase;
    if (!global.supabase || !global.supabase.createClient) {
      throw new Error("Supabase JS not loaded. Include @supabase/supabase-js before this file.");
    }
    global.__maslogSupabase = global.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: {
        flowType: "pkce",
        detectSessionInUrl: true,
        persistSession: true,
        autoRefreshToken: true,
      },
    });
    return global.__maslogSupabase;
  }

  async function sha256(text) {
    const data = new TextEncoder().encode(String(text));
    const buf = await crypto.subtle.digest("SHA-256", data);
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }

  const SESSION_KEY = "maslog_admin_session_v2";
  const LEGACY_SESSION_KEY = "maslog_session_v2";

  function saveSession(session) {
    localStorage.setItem(session?.role === "admin" ? SESSION_KEY : LEGACY_SESSION_KEY, JSON.stringify(session));
  }

  function readSession(key) {
    try {
      return JSON.parse(localStorage.getItem(key) || "null");
    } catch {
      return null;
    }
  }

  function getSession() {
    const saved = readSession(SESSION_KEY);
    if (saved?.role === "admin") return saved;
    const legacy = readSession(LEGACY_SESSION_KEY);
    if (legacy?.role === "admin") {
      saveSession(legacy);
      return legacy;
    }
    return null;
  }

  function clearSession() {
    localStorage.removeItem(SESSION_KEY);
    // Remove an old Admin session too, so it cannot be restored after logout.
    if (readSession(LEGACY_SESSION_KEY)?.role === "admin") {
      localStorage.removeItem(LEGACY_SESSION_KEY);
    }
  }

  global.MaslogConfig = {
    SUPABASE_URL,
    SUPABASE_KEY,
    getClient,
    sha256,
    saveSession,
    getSession,
    clearSession,
    SESSION_KEY,
  };
})(typeof window !== "undefined" ? window : globalThis);
