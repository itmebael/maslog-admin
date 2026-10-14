const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};
async function digest(value) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, "0")).join("");
}
function token() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, "0")).join("");
}
function isAdmin(user) {
  return user?.status === "active" && user?.roles?.role_code === "admin";
}
function reply(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
}

export function createHandler(client) {
  return async request => {
    if (request.method === "OPTIONS") return new Response(null, { headers: cors });
    if (request.method !== "POST") return reply({ error: "Method not allowed" }, 405);
    try {
      const body = await request.json().catch(() => null);
      if (!body || typeof body !== "object") return reply({ error: "Invalid request" }, 400);
      if (body.action === "login") {
        const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
        const password = typeof body.password === "string" ? body.password : "";
        if (!email || email.length > 150 || !password || password.length > 1024) return reply({ error: "Invalid email or password" }, 401);
        const { data: user, error } = await client.from("users")
          .select("id,email,password_hash,full_name,phone,status,roles(role_code)").eq("email", email).maybeSingle();
        if (error) throw error;
        if (!isAdmin(user) || user.password_hash !== await digest(password)) return reply({ error: "Invalid admin email or password" }, 401);
        const sessionToken = token();
        // Keep the admin session valid until the user explicitly logs out or
        // changes their password. Store a far-future timestamp for deployments
        // whose sessions table still has a non-null expires_at column.
        const expiresAt = "9999-12-31T23:59:59.999Z";
        const { error: saveError } = await client.from("admin_document_sessions").insert({
          token_hash: await digest(sessionToken), user_id: user.id,
          password_hash: user.password_hash, expires_at: expiresAt,
        });
        if (saveError) throw saveError;
        await client.from("users").update({ last_login_at: new Date().toISOString() }).eq("id", user.id);
        return reply({ session: {
          userId: user.id, email: user.email, fullName: user.full_name, phone: user.phone,
          role: "admin", portal: "admin", documentToken: sessionToken, documentExpiresAt: expiresAt,
        } });
      }

      if (typeof body.token !== "string" || !/^[a-f0-9]{64}$/.test(body.token)) return reply({ error: "Sign in again to view documents" }, 401);
      const tokenHash = await digest(body.token);
      if (body.action === "logout") {
        const { error } = await client.from("admin_document_sessions").delete().eq("token_hash", tokenHash);
        if (error) throw error;
        return reply({ ok: true });
      }
      const { data: session, error: sessionError } = await client.from("admin_document_sessions")
        .select("user_id,password_hash,expires_at").eq("token_hash", tokenHash).maybeSingle();
      if (sessionError) throw sessionError;
      if (!session || (session.expires_at && new Date(session.expires_at).getTime() <= Date.now())) return reply({ error: "Admin session expired. Sign in again." }, 401);
      const { data: user, error: userError } = await client.from("users")
        .select("id,password_hash,status,roles(role_code)").eq("id", session.user_id).maybeSingle();
      if (userError) throw userError;
      if (!isAdmin(user) || user.password_hash !== session.password_hash) return reply({ error: "Admin session is no longer valid. Sign in again." }, 401);
      if (body.action === "changePassword") {
        const currentPassword = body.currentPassword;
        const newPassword = body.newPassword;
        if (typeof currentPassword !== "string" || currentPassword.length > 1024 ||
            await digest(currentPassword) !== user.password_hash) return reply({ error: "Current password is incorrect" }, 400);
        if (typeof newPassword !== "string" || newPassword.length > 1024 ||
            !/^(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9])(?=.*[^A-Za-z0-9\s]).{12,}$/s.test(newPassword)) {
          return reply({ error: "Use at least 12 characters with uppercase and lowercase letters, a number, and a symbol" }, 400);
        }
        if (newPassword === currentPassword) return reply({ error: "Choose a different new password" }, 400);
        const { data: updated, error: updateError } = await client.from("users")
          .update({ password_hash: await digest(newPassword), updated_at: new Date().toISOString() })
          .eq("id", user.id).eq("password_hash", user.password_hash).select("id").maybeSingle();
        if (updateError) throw updateError;
        if (!updated) return reply({ error: "Password changed elsewhere. Sign in again." }, 409);
        return reply({ ok: true });
      }
      if (body.action !== "document" || !/^\d+$/.test(String(body.profileId)) || !["selfie", "validId"].includes(body.kind)) return reply({ error: "Invalid document request" }, 400);
      const { data: profile, error: profileError } = await client.from("client_profiles")
        .select("selfie_path,valid_id_path").eq("id", body.profileId).maybeSingle();
      if (profileError) throw profileError;
      if (!profile) return reply({ error: "Registration not found" }, 404);
      const stored = profile[body.kind === "selfie" ? "selfie_path" : "valid_id_path"];
      if (!stored) return reply({ signedUrl: "" });
      if (/^(data:|https?:\/\/)/i.test(stored)) return reply({ signedUrl: stored });
      if (stored.startsWith("local-doc:")) return reply({ error: "This older document was saved only in the submitting browser." }, 404);
      const path = stored.trim().replace(/^\/?client-documents\//, "");
      const { data, error: storageError } = await client.storage.from("client-documents").createSignedUrl(path, 900);
      if (storageError || !data?.signedUrl) return reply({ error: "The uploaded file is missing from client-documents. Upload the document again." }, 404);
      return reply({ signedUrl: data.signedUrl });
    } catch (error) {
      console.error("admin-documents request failed:", error.message);
      return reply({ error: "Document service unavailable. Check the backend deployment and session table." }, 503);
    }
  };
}
