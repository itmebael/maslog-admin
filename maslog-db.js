/**
 * Maslog Cold Spring â€” Supabase data layer (replaces localStorage / hardcoded data)
 */
(function (global) {
  const db = {};


  function sb() {
    return MaslogConfig.getClient();
  }

  function money(n) {
    return "\u20B1" + Number(n || 0).toLocaleString("en-PH");
  }

  function formatDate(d) {
    if (!d) return "â€”";
    const s = String(d).slice(0, 10);
    return new Date(s + "T12:00:00").toLocaleDateString("en-PH", {
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  }

  function initials(name) {
    return (name || "U")
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0])
      .join("")
      .toUpperCase();
  }

  const LOCAL_DOC_PREFIX = "local-doc:";
  const LOCAL_ASSET_PREFIX = "local-asset:";

  function saveLocalDoc(code, kind, dataUrl) {
    if (!dataUrl) return null;
    const key = `maslog_client_doc_${code}_${kind}`;
    try {
      localStorage.setItem(key, dataUrl);
      return `${LOCAL_DOC_PREFIX}${code}:${kind}`;
    } catch {
      return null;
    }
  }

  function resolveLocalDoc(ref) {
    if (!ref || !String(ref).startsWith(LOCAL_DOC_PREFIX)) return ref || "";
    const raw = String(ref).slice(LOCAL_DOC_PREFIX.length);
    const [code, kind] = raw.split(":");
    if (!code || !kind) return "";
    return localStorage.getItem(`maslog_client_doc_${code}_${kind}`) || "";
  }

  async function documentBackend(body) {
    let response;
    try {
      response = await fetch(`${MaslogConfig.SUPABASE_URL}/functions/v1/admin-documents`, {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: MaslogConfig.SUPABASE_KEY },
        body: JSON.stringify(body),
      });
    } catch {
      throw new Error("Cannot reach the admin login service. Confirm admin-documents is deployed in Supabase, then retry.");
    }
    const result = await response.json().catch(() => ({}));
    if (response.status === 404 && result.code === "NOT_FOUND") {
      throw new Error("Admin login service is not deployed. Deploy the Supabase Edge Function named admin-documents before signing in.");
    }
    if (!response.ok) throw new Error(result.error || "Admin document service is not deployed or unavailable");
    return result;
  }

  async function resolveClientDocument(ref, profileId, kind) {
    if (!ref || /^(local-doc:|data:|https?:\/\/)/i.test(String(ref))) {
      return resolveLocalDoc(ref);
    }
    const session = MaslogConfig.getSession();
    if (!session?.documentToken) throw new Error("Sign out and sign in again to view private documents.");
    const result = await documentBackend({ action: "document", token: session.documentToken, profileId, kind });
    return result.signedUrl || "";
  }

  function saveLocalAsset(scope, ownerId, index, dataUrl) {
    if (!dataUrl) return "";
    if (!String(dataUrl).startsWith("data:")) return dataUrl;
    const key = `maslog_${scope}_${ownerId}_${index}_${Date.now().toString(36)}`;
    try {
      localStorage.setItem(key, dataUrl);
      return `${LOCAL_ASSET_PREFIX}${key}`;
    } catch {
      return dataUrl;
    }
  }

  function resolveStoredAsset(ref) {
    if (!ref) return "";
    const value = String(ref);
    if (value.startsWith(LOCAL_ASSET_PREFIX)) {
      return localStorage.getItem(value.slice(LOCAL_ASSET_PREFIX.length)) || "";
    }
    return resolveLocalDoc(value);
  }

  async function getPropertyTypeId(code) {
    const normalized = String(code || "cottage").toLowerCase();
    const label = normalized.charAt(0).toUpperCase() + normalized.slice(1);
    const { data, error } = await sb().from("property_types").select("id").eq("code", normalized).maybeSingle();
    if (error) throw error;
    if (data?.id) return data.id;
    const { data: created, error: createError } = await sb()
      .from("property_types")
      .insert({ code: normalized, name: label })
      .select("id")
      .single();
    if (createError) throw createError;
    return created.id;
  }

  // â€”â€”â€” Auth â€”â€”â€”
  db.login = async function (email, password) {
    const { session } = await documentBackend({ action: "login", email: email.trim().toLowerCase(), password });
    MaslogConfig.saveSession(session);
    return session;
  };

  db.changeAdminPassword = async function (currentPassword, newPassword) {
    const session = MaslogConfig.getSession();
    if (!session?.documentToken) throw new Error("Sign in again before changing your password");
    await documentBackend({ action: "changePassword", token: session.documentToken, currentPassword, newPassword });
    MaslogConfig.clearSession();
  };

  db.startGoogleClientLogin = async function () {
    const redirectTo = `${location.origin}${location.pathname}`;
    if (typeof fetch === "function") {
      try {
        await fetch(`${MaslogConfig.SUPABASE_URL}/auth/v1/health`, {
          mode: "no-cors",
          cache: "no-store",
        });
      } catch {
        throw new Error(`Supabase project URL cannot be reached: ${MaslogConfig.SUPABASE_URL}`);
      }
    }
    const { error } = await sb().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo },
    });
    if (error) {
      const msg = String(error.message || error.msg || "").toLowerCase();
      if (msg.includes("unsupported provider") || msg.includes("provider is not enabled")) {
        throw new Error("Google login is not enabled for this Supabase project yet. Please sign in with email and password, or enable the Google provider in Supabase Auth.");
      }
      throw error;
    }
  };

  db.completeGoogleClientLogin = async function () {
    const params = new URLSearchParams(location.search);
    const code = params.get("code");
    if (code) {
      const { error } = await sb().auth.exchangeCodeForSession(code);
      if (error) throw error;
      history.replaceState(null, document.title, location.pathname);
    }

    const { data: authData, error: authError } = await sb().auth.getSession();
    if (authError) throw authError;
    const authUser = authData?.session?.user;
    const email = String(authUser?.email || "").trim().toLowerCase();
    if (!email) return null;

    if (!email.endsWith("@gmail.com")) {
      await sb().auth.signOut();
      throw new Error("Google login is only available for Gmail client accounts");
    }

    const { data: user, error } = await sb()
      .from("users")
      .select("id, email, full_name, phone, status, role_id, roles(role_code, role_name)")
      .eq("email", email)
      .maybeSingle();
    if (error) throw error;

    const roleCode = user?.roles?.role_code;
    if (!user || roleCode !== "client") {
      await sb().auth.signOut();
      throw new Error("This Google email is not registered as an approved client account");
    }
    if (user.status !== "active") {
      await sb().auth.signOut();
      throw new Error("Client account is not active (" + user.status + ")");
    }

    await sb().from("users").update({ last_login_at: new Date().toISOString() }).eq("id", user.id);

    const session = {
      userId: user.id,
      email: user.email,
      fullName: user.full_name,
      phone: user.phone,
      role: "client",
      portal: "client",
    };
    MaslogConfig.saveSession(session);
    await sb().auth.signOut();
    return session;
  };

  db.sendSignupEmailCode = async function (email) {
    const loginEmail = String(email || "").trim().toLowerCase();
    if (!loginEmail.endsWith("@gmail.com")) throw new Error("Use a valid Gmail address");

    const { data: existing, error: findError } = await sb()
      .from("users")
      .select("id")
      .eq("email", loginEmail)
      .maybeSingle();
    if (findError) throw findError;
    if (existing) throw new Error("This Gmail is already registered");

    const { error } = await sb().auth.signInWithOtp({
      email: loginEmail,
      options: {
        shouldCreateUser: true,
        emailRedirectTo: `${location.origin}${location.pathname}`,
      },
    });
    if (error) throw error;
    return true;
  };

  db.verifySignupEmailCode = async function (email, token) {
    const loginEmail = String(email || "").trim().toLowerCase();
    const cleanToken = String(token || "").replace(/\D/g, "");
    if (!loginEmail.endsWith("@gmail.com")) throw new Error("Use a valid Gmail address");
    if (cleanToken.length < 6) throw new Error("Enter the Gmail verification code from your email");

    const { data, error } = await sb().auth.verifyOtp({
      email: loginEmail,
      token: cleanToken,
      type: "email",
    });
    if (error) throw new Error("Invalid or expired Gmail verification code");
    const verifiedEmail = String(data?.user?.email || "").toLowerCase();
    if (verifiedEmail !== loginEmail) throw new Error("Gmail verification did not match this email");
    return true;
  };

  async function logPasswordReset(user, action, details) {
    if (!user?.id) return;
    try {
      const roleCode = user.roles?.role_code;
      const { error } = await sb().from("audit_logs").insert({
        user_id: user.id,
        portal: ["admin", "staff", "client"].includes(roleCode) ? roleCode : null,
        action,
        table_name: "users",
        record_id: String(user.id),
        details,
      });
      if (error) console.warn("Password reset audit log failed", error);
    } catch (err) {
      console.warn("Password reset audit log failed", err);
    }
  }

  db.sendPasswordResetCode = async function (email) {
    const loginEmail = String(email || "").trim().toLowerCase();
    if (!loginEmail) throw new Error("Enter the email address for the account");

    const { data: user, error } = await sb()
      .from("users")
      .select("id, email, full_name, roles(role_code)")
      .eq("email", loginEmail)
      .maybeSingle();
    if (error) throw error;

    if (user?.id) {
      const { error: otpError } = await sb().auth.signInWithOtp({
        email: loginEmail,
        options: {
          shouldCreateUser: true,
          emailRedirectTo: `${location.origin}${location.pathname}`,
        },
      });
      if (otpError) throw otpError;
      await logPasswordReset(user, "password_reset_code_sent", `Password reset code sent to ${user.email}`);
    }

    return true;
  };

  db.resetPasswordWithCode = async function (email, token, newPassword) {
    const loginEmail = String(email || "").trim().toLowerCase();
    const cleanToken = String(token || "").replace(/\D/g, "");
    if (!loginEmail) throw new Error("Enter the email address for the account");
    if (cleanToken.length < 6) throw new Error("Enter the password reset code from your email");
    if (String(newPassword || "").length < 8) throw new Error("Password must be at least 8 characters");

    const { data, error } = await sb().auth.verifyOtp({
      email: loginEmail,
      token: cleanToken,
      type: "email",
    });
    if (error) throw new Error("Invalid or expired password reset code");
    const verifiedEmail = String(data?.user?.email || "").toLowerCase();
    if (verifiedEmail !== loginEmail) throw new Error("Password reset code did not match this email");

    const { data: user, error: findError } = await sb()
      .from("users")
      .select("id, email, full_name, roles(role_code)")
      .eq("email", loginEmail)
      .maybeSingle();
    if (findError) throw findError;
    if (!user) throw new Error("No account found for this email");

    if (user.roles?.role_code === "admin" &&
        !/^(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9])(?=.*[^A-Za-z0-9\s]).{12,}$/s.test(String(newPassword || ""))) {
      throw new Error("Admin password must be at least 12 characters and include uppercase and lowercase letters, a number, and a symbol");
    }

    const hash = await MaslogConfig.sha256(newPassword);
    const { error: updateError } = await sb()
      .from("users")
      .update({ password_hash: hash, updated_at: new Date().toISOString() })
      .eq("id", user.id);
    if (updateError) throw updateError;

    await logPasswordReset(user, "password_reset_completed", `Password reset completed for ${user.email}`);
    await sb().auth.signOut().catch(() => {});
    return true;
  };

  db.requestPasswordReset = db.sendPasswordResetCode;

  db.logout = function () {
    const session = MaslogConfig.getSession();
    MaslogConfig.clearSession();
    return Promise.allSettled([
      session?.documentToken ? documentBackend({ action: "logout", token: session.documentToken }) : Promise.resolve(),
      sb().auth.signOut({ scope: "local" }),
    ]);
  };

  db.requireSession = function (allowedRoles) {
    const s = MaslogConfig.getSession();
    if (!s) return null;
    if (allowedRoles && !allowedRoles.includes(s.role) && !allowedRoles.includes(s.portal)) return null;
    return s;
  };

  // â€”â€”â€” Client signup â€”â€”â€”
  db.signUpClient = async function (payload) {
    const email = payload.email.trim().toLowerCase();
    const { data: existing } = await sb().from("users").select("id").eq("email", email).maybeSingle();
    if (existing) throw new Error("This Gmail is already registered");
    if (!payload.gmailVerified) throw new Error("Please verify your Gmail before submitting");

    const { data: authData, error: authErr } = await sb().auth.getUser();
    if (authErr) throw authErr;
    const verifiedEmail = String(authData?.user?.email || "").toLowerCase();
    if (verifiedEmail !== email) throw new Error("Please verify this Gmail address before submitting");

    const firstName = String(payload.firstName || "").trim();
    const middleInitial = String(payload.middleInitial || "").replace(/\./g, "").trim().slice(0, 1).toUpperCase();
    const lastName = String(payload.lastName || "").trim();
    const fullName = [firstName, middleInitial ? `${middleInitial}.` : "", lastName]
      .filter(Boolean)
      .join(" ")
      .trim() || String(payload.fullName || "").trim();
    if (!fullName || !firstName || !lastName) throw new Error("First name and last name are required");

    const hash = await MaslogConfig.sha256(payload.password);
    const { data: role, error: roleErr } = await sb()
      .from("roles")
      .select("id")
      .eq("role_code", "client")
      .maybeSingle();
    if (roleErr) throw roleErr;
    if (!role) throw new Error("Client role is missing in the database");

    const code = "USR-" + Date.now().toString(36).toUpperCase();
    // Registration documents must be available to reviewers on other devices.
    // These TEXT columns accept the submitted data URLs as well as hosted URLs.
    const selfiePath = payload.selfie || null;
    const validIdPath = payload.validId || null;

    const userRecord = {
      role_id: role.id,
      email,
      password_hash: hash,
      full_name: fullName,
      phone: payload.phone.trim(),
      status: "pending",
    };
    const splitNameFields = {
      first_name: firstName,
      middle_initial: middleInitial || null,
      last_name: lastName,
    };

    let { data: user, error: uErr } = await sb()
      .from("users")
      .insert({ ...userRecord, ...splitNameFields })
      .select("id")
      .single();

    if (uErr) {
      const msg = String(uErr.message || uErr.details || "").toLowerCase();
      const missingSplitNameColumn =
        ["first_name", "middle_initial", "last_name"].some((col) => msg.includes(col)) &&
        /(schema|column|cache|could not find)/i.test(msg);
      if (missingSplitNameColumn) {
        const retry = await sb().from("users").insert(userRecord).select("id").single();
        user = retry.data;
        uErr = retry.error;
      }
    }
    if (uErr) throw uErr;

    let idTypeId = null;
    if (payload.idType) {
      const { data: it } = await sb().from("id_types").select("id").eq("name", payload.idType).maybeSingle();
      idTypeId = it?.id || null;
    }

    const { error: cErr } = await sb().from("client_profiles").insert({
      user_id: user.id,
      registration_code: code,
      id_type_id: idTypeId,
      selfie_path: selfiePath,
      valid_id_path: validIdPath,
      gmail_verified: !!payload.gmailVerified,
      review_status: "pending",
    });
    if (cErr) {
      await sb().from("users").delete().eq("id", user.id);
      throw cErr;
    }
    await sb().auth.signOut().catch(() => {});
    return { userId: user.id, registrationCode: code };
  };

  // â€”â€”â€” Clients (User Management) â€”â€”â€”
  db.listPendingClients = async function (userId) {
    let query = sb()
      .from("client_profiles")
      .select(
        `id, user_id, registration_code, review_status, submitted_at, selfie_path, valid_id_path,
         gmail_verified, camera_verified, id_verified, gmail_staff_verified,
         id_types(name)`
      );
    if (userId) query = query.eq("user_id", userId);
    const { data, error } = await query.order("submitted_at", { ascending: false });
    if (error) throw error;

    const userIds = [...new Set((data || []).map((row) => row.user_id).filter(Boolean))];
    let usersById = {};
    if (userIds.length) {
      const { data: users, error: uErr } = await sb()
        .from("users")
        .select("id, full_name, email, phone, status")
        .in("id", userIds);
      if (uErr) throw uErr;
      usersById = Object.fromEntries((users || []).map((u) => [String(u.id), u]));
    }

    return Promise.all((data || []).map(async (row) => {
      const images = await Promise.allSettled([
        resolveClientDocument(row.selfie_path, row.id, "selfie"), resolveClientDocument(row.valid_id_path, row.id, "validId"),
      ]);
      return ({
      id: row.id,
      userId: row.user_id,
      registrationCode: row.registration_code,
      fullName: usersById[String(row.user_id)]?.full_name || "",
      email: usersById[String(row.user_id)]?.email || "",
      phone: usersById[String(row.user_id)]?.phone || "",
      idType: row.id_types?.name || "",
      selfie: images[0].status === "fulfilled" ? images[0].value : "",
      validId: images[1].status === "fulfilled" ? images[1].value : "",
      selfieError: images[0].status === "rejected" ? images[0].reason.message : "",
      validIdError: images[1].status === "rejected" ? images[1].reason.message : "",
      status: row.review_status,
      verified: {
        gmail: !!row.gmail_verified || !!row.gmail_staff_verified,
        selfie: !!row.camera_verified,
        id: !!row.id_verified,
      },
      gmailVerified: !!row.gmail_verified,
      cameraVerified: !!row.camera_verified,
      idVerified: !!row.id_verified,
      gmailStaffVerified: !!row.gmail_staff_verified,
      submittedAt: row.submitted_at,
      });
    }));
  };

  db.updateClientVerification = async function (profileId, userId, patch) {
    const updates = {};
    if (patch.rejectReason != null) updates.reject_reason = patch.rejectReason;
    if (patch.cameraVerified != null) updates.camera_verified = patch.cameraVerified;
    if (patch.idVerified != null) updates.id_verified = patch.idVerified;
    if (patch.gmailStaffVerified != null) updates.gmail_staff_verified = patch.gmailStaffVerified;
    if (patch.reviewStatus) {
      updates.review_status = patch.reviewStatus;
      updates.reviewed_at = new Date().toISOString();
      const session = MaslogConfig.getSession();
      const reviewerId = Number(session?.userId);
      if (Number.isFinite(reviewerId)) updates.reviewed_by = reviewerId;
    }
    const { error } = await sb().from("client_profiles").update(updates).eq("id", profileId);
    if (error) throw error;

    if (patch.reviewStatus === "approved") {
      const { error } = await sb().from("users").update({ status: "active" }).eq("id", userId);
      if (error) throw error;
    } else if (patch.reviewStatus === "rejected") {
      const { error } = await sb().from("users").update({ status: "rejected" }).eq("id", userId);
      if (error) throw error;
    }

    return { emailNotification: null };
  };

  db.getCurrentClient = async function () {
    const session = MaslogConfig.getSession();
    if (!session?.userId && !session?.email) return null;

    let q = sb()
      .from("client_profiles")
      .select(
        `id, user_id, registration_code, review_status, submitted_at, selfie_path, valid_id_path,
         gmail_verified, camera_verified, id_verified, gmail_staff_verified,
         id_types(name)`
      );

    const sessionUserId = Number(session.userId);
    if (Number.isFinite(sessionUserId)) {
      q = q.eq("user_id", sessionUserId);
    } else {
      // fallback via email join not direct â€” fetch user first
      const { data: u } = await sb().from("users").select("id").eq("email", session.email).maybeSingle();
      if (!u) return null;
      q = q.eq("user_id", u.id);
    }

    const { data: row, error } = await q.maybeSingle();
    if (error) throw error;
    if (!row) {
      let userQuery = sb().from("users").select("id, full_name, email, phone, status, created_at");
      if (Number.isFinite(sessionUserId)) {
        userQuery = userQuery.eq("id", sessionUserId);
      } else {
        userQuery = userQuery.eq("email", String(session.email || "").trim().toLowerCase());
      }
      const { data: fallbackUser, error: fallbackError } = await userQuery.maybeSingle();
      if (fallbackError) throw fallbackError;
      if (!fallbackUser) return null;

      const isActiveClient = fallbackUser.status === "active";
      return {
        id: null,
        userId: fallbackUser.id,
        fullName: fallbackUser.full_name || "",
        email: fallbackUser.email || "",
        phone: fallbackUser.phone || "",
        idType: "",
        selfie: "",
        idImage: "",
        status: isActiveClient ? "approved" : fallbackUser.status || "pending",
        verified: {
          gmail: isActiveClient,
          selfie: isActiveClient,
          id: isActiveClient,
        },
        registeredAt: fallbackUser.created_at || "",
      };
    }

    const { data: user, error: uErr } = await sb()
      .from("users")
      .select("id, full_name, email, phone, status, created_at")
      .eq("id", row.user_id)
      .maybeSingle();
    if (uErr) throw uErr;

    return {
      id: row.id,
      userId: row.user_id,
      fullName: user?.full_name || "",
      email: user?.email || "",
      phone: user?.phone || "",
      idType: row.id_types?.name || "",
      selfie: resolveLocalDoc(row.selfie_path),
      idImage: resolveLocalDoc(row.valid_id_path),
      status: row.review_status === "approved" ? "approved" : row.review_status,
      verified: {
        gmail: !!(row.gmail_verified || row.gmail_staff_verified),
        selfie: !!row.camera_verified,
        id: !!row.id_verified,
      },
      registeredAt: user?.created_at || row.submitted_at,
    };
  };

  db.isUserVerified = function (user) {
    if (!user) return false;
    if (user.status && user.status !== "approved") return false;
    const v = user.verified || {};
    return !!(v.selfie && v.id && v.gmail);
  };

  // â€”â€”â€” Staff accounts â€”â€”â€”
  db.listStaffAccounts = async function () {
    const { data: users, error } = await sb()
      .from("users")
      .select("id, email, first_name, middle_name, last_name, full_name, phone, status, created_at, role_id, roles(role_code, role_name)")
      .order("created_at", { ascending: false });
    if (error) throw error;

    const staffUsers = (users || []).filter((u) => ["admin", "staff"].includes(u.roles?.role_code));
    const userIds = staffUsers.map((u) => u.id);
    let profilesByUser = {};

    if (userIds.length) {
      const { data: profiles, error: pErr } = await sb()
        .from("staff_profiles")
        .select("user_id, staff_code, job_title, hire_date")
        .in("user_id", userIds);
      if (pErr) throw pErr;
      profilesByUser = Object.fromEntries((profiles || []).map((p) => [String(p.user_id), p]));
    }

    return mapStaff(staffUsers.map((u) => ({ ...u, staffProfile: profilesByUser[String(u.id)] || null })));
  };

  function mapStaff(users) {
    return (users || []).map((u) => ({
      id: String(u.id),
      name: u.full_name,
      firstName: u.first_name || "",
      middleName: u.middle_name || "",
      lastName: u.last_name || "",
      email: u.email,
      phone: u.phone || "",
      role: u.roles?.role_code === "admin" ? "Admin" : "Staff",
      roleCode: u.roles?.role_code,
      status: u.status === "active" ? "Active" : "Inactive",
      createdAt: (u.created_at || "").slice(0, 10),
      staffCode: u.staffProfile?.staff_code || "",
    }));
  }

  db.usesPersonalInfoInPassword = function (password, { firstName, middleName, lastName, email } = {}) {
    const normalize = (value) => String(value || "").normalize("NFKD").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
    const normalized = normalize(password);
    const namePassword = normalized.replace(/\p{N}/gu, "");
    const names = [firstName, middleName, lastName, [firstName, lastName].join(" "), [firstName, middleName, lastName].join(" ")];
    const username = String(email || "").trim().split("@")[0].split("+")[0];
    return names.some((name) => {
      const part = normalize(name);
      return part !== "" && namePassword === part;
    }) || [email, username].some((value) => {
      const part = normalize(value);
      if (!part) return false;
      const index = normalized.indexOf(part);
      return index !== -1 && /^\p{N}*$/u.test(normalized.slice(0, index) + normalized.slice(index + part.length));
    });
  };

  db.staffPasswordError = function (password, required, identity) {
    if (!password && !required) return "";
    if (db.usesPersonalInfoInPassword(password, identity)) {
      return "Choose a password that is different from your name or email address.";
    }
    const normalized = String(password).toLowerCase().replace(/[^a-z0-9]/g, "");
    const digits = normalized.replace(/[^0-9]/g, "");
    const letters = normalized.replace(/[^a-z]/g, "");
    const hasNumberSequence = digits.length >= 4 &&
      ("01234567890".includes(digits) || "09876543210".includes(digits) || /^(\d)\1+$/.test(digits));
    if (hasNumberSequence || /^(password|qwerty|letmein|welcome|admin)$/.test(letters) || normalized === "abc123") {
      return "This password is too common or predictable. Avoid common words and number patterns like 1234.";
    }
    return password.length === 8 ? "" : "Password must be exactly 8 characters";
  };

  db.saveStaffAccount = async function (payload, editingId) {
    const session = MaslogConfig.getSession();
    if (!session || session.role !== "admin") throw new Error("Only an administrator can manage staff accounts");
    if (editingId && String(editingId) === String(session.userId)) {
      throw new Error("You cannot edit your own account here");
    }
    const firstName = (payload.firstName || "").trim();
    const middleName = (payload.middleName || "").trim();
    const lastName = (payload.lastName || "").trim();
    for (const [label, name, required] of [["First name", firstName, true], ["Middle name", middleName, false], ["Last name", lastName, true]]) {
      if ((required || name) && (!/^[\p{L}][\p{L}\p{M} ]*$/u.test(name) || name.length > 80)) {
        throw new Error(`${label} must contain letters and spaces only and be between 1 and 80 characters`);
      }
    }
    const nameFields = { first_name: firstName, middle_name: middleName || null, last_name: lastName, full_name: [firstName, middleName, lastName, payload.suffix].filter(Boolean).join(" ") };
    if (!/^[0-9]{11}$/.test((payload.phone || "").trim())) {
      throw new Error("Contact number must contain exactly 11 digits");
    }
    const passwordError = db.staffPasswordError(payload.password || "", !editingId, payload);
    if (passwordError) throw new Error(passwordError);
    const email = payload.email.trim().toLowerCase();
    const roleCode = payload.role === "Admin" ? "admin" : "staff";
    const { data: role, error: roleErr } = await sb().from("roles").select("id").eq("role_code", roleCode).single();
    if (roleErr || !role) throw roleErr || new Error("Role not found in database");
    const status = payload.status === "Active" ? "active" : payload.status === "Pending" ? "pending" : "inactive";
    const profileDetails = {};
    for (const key of ["suffix", "region", "gender", "date_of_birth", "province", "city_municipality", "barangay", "street_address", "zip_code"]) {
      if (payload.profileDetails && Object.hasOwn(payload.profileDetails, key)) profileDetails[key] = payload.profileDetails[key];
    }

    if (editingId) {
      const updates = {
        ...nameFields,
        email,
        phone: payload.phone.trim(),
        role_id: role.id,
        status,
      };
      if (payload.password) {
        updates.password_hash = await MaslogConfig.sha256(payload.password);
      }
      const { error } = await sb().from("users").update(updates).eq("id", editingId);
      if (error) throw error;
      await sb()
        .from("staff_profiles")
        .upsert(
          {
            user_id: Number(editingId),
            job_title: payload.role === "Admin" ? "Administrator" : "Staff",
          },
          { onConflict: "user_id" }
        );
      return editingId;
    }

    const { data: exists } = await sb().from("users").select("id").eq("email", email).maybeSingle();
    if (exists) throw new Error("Email already exists");

    const hash = await MaslogConfig.sha256(payload.password);
    const { data: user, error } = await sb()
      .from("users")
      .insert({
        role_id: role.id,
        email,
        password_hash: hash,
        ...nameFields,
        ...profileDetails,
        phone: payload.phone.trim(),
        status,
      })
      .select("id")
      .single();
    if (error) throw error;

    const code = (roleCode === "admin" ? "ADM-" : "STF-") + String(user.id).padStart(3, "0");
    const sessionUserId = Number(MaslogConfig.getSession()?.userId);
    await sb().from("staff_profiles").insert({
      user_id: user.id,
      staff_code: code,
      job_title: payload.role === "Admin" ? "Administrator" : "Staff",
      hire_date: new Date().toISOString().slice(0, 10),
      created_by: Number.isFinite(sessionUserId) ? sessionUserId : null,
    });
    return user.id;
  };

  db.archiveStaffAccount = async function (userId) {
    const session = MaslogConfig.getSession();
    if (!session || session.role !== "admin") throw new Error("Only an administrator can manage staff accounts");
    if (String(userId) === String(session.userId)) throw new Error("You cannot archive your own account");
    const sessionUserId = Number(session.userId);
    const { error: archiveError } = await sb().from("staff_account_archives").upsert({
      user_id: Number(userId),
      archived_by: Number.isFinite(sessionUserId) ? sessionUserId : null,
      reason: "Account archived by administrator",
    }, { onConflict: "user_id" });
    if (archiveError) throw archiveError;
    const { error } = await sb()
      .from("users")
      .update({ status: "inactive", updated_at: new Date().toISOString() })
      .eq("id", userId);
    if (error) throw error;
  };

  db.deleteStaffAccount = db.archiveStaffAccount;

  // â€”â€”â€” Admin fees â€”â€”â€”
  db.getAdminEntranceFees = async function () {
    const { data, error } = await sb().from("admin_entrance_fees").select("*");
    if (error) throw error;
    const map = {};
    (data || []).forEach((r) => {
      map[r.fee_key] = Number(r.amount);
    });
    for (const key of ["adult", "child", "senior", "infant"]) {
      if (!Number.isFinite(map[key]) || map[key] < 0) throw new Error("Entrance fees are not configured. Run sql/supabase-entrance-fees.sql.");
    }
    return map;
  };

  db.saveAdminEntranceFees = async function (fees) {
    const labels = { adult: "Adult Entrance", child: "Child Entrance", senior: "Senior / PWD", infant: "Infant (0?3)" };
    const rows = Object.entries(fees).filter(([key]) => key in labels).map(([key, value]) => {
      const amount = Number(value);
      if (value === "" || value == null || !Number.isFinite(amount) || amount < 0) throw new Error("Enter valid non-negative entrance fees.");
      return { fee_key: key, label: labels[key], amount, updated_at: new Date().toISOString() };
    });
    if (!rows.length) throw new Error("No entrance fees supplied.");
    const { error } = await sb().from("admin_entrance_fees").upsert(rows, { onConflict: "fee_key" });
    if (error) throw error;
  };

  db.getSystemSettings = async function () {
    const { data, error } = await sb().from("system_settings").select("*").limit(1).maybeSingle();
    if (error) throw error;
    return data;
  };

  db.saveSystemSettings = async function (settings) {
    const textFields = ["resort_name", "contact_number", "address", "email", "receipt_header", "receipt_footer", "currency"];
    const row = {};
    textFields.forEach((key) => { if (settings[key] !== undefined) row[key] = settings[key]; });
    ["vat_rate", "senior_discount_pct", "pwd_discount_pct"].forEach((key) => {
      const value = Number(settings[key]);
      if (settings[key] === "" || !Number.isFinite(value) || value < 0 || value > 100) throw new Error("Tax and discount rates must be between 0 and 100.");
      row[key] = value;
    });
    ["auto_receipt_no", "qr_enabled", "show_logo_receipt"].forEach((key) => { row[key] = Boolean(settings[key]); });
    if (!String(row.resort_name || "").trim()) throw new Error("Enter a resort name.");
    if (row.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email)) throw new Error("Enter a valid email address.");
    row.updated_at = new Date().toISOString();
    const existing = await db.getSystemSettings();
    const query = existing
      ? sb().from("system_settings").update(row).eq("id", existing.id)
      : sb().from("system_settings").insert(row);
    const { error } = await query;
    if (error) throw error;
  };

  db.listAdminCottages = async function () {
    const { data, error } = await sb().from("admin_cottages").select("*").order("sort_order");
    if (error) throw error;
    return (data || []).map((c) => ({
      id: String(c.id),
      type: c.property_type || "cottage",
      name: c.name,
      capacity: c.capacity,
      features: c.features || "",
      rate: Number(c.rate),
      photoPath: c.photo_path || "",
      photo: resolveLocalDoc(c.photo_path),
      available: !!c.is_available,
    }));
  };

  db.saveAdminCottages = async function (cottages) {
    for (const c of cottages) {
      if (String(c.id).startsWith("c") || String(c.id).startsWith("new")) {
        const { data: inserted, error } = await sb().from("admin_cottages").insert({
          name: c.name,
          property_type: c.type || "cottage",
          capacity: c.capacity,
          features: c.features,
          rate: c.rate,
          photo_path: c.photoPath || "",
          is_available: c.available !== false,
        }).select("*").single();
        if (error) throw error;
        await syncAdminCottageToStaff(inserted);
      } else {
        const { data: updated, error } = await sb()
          .from("admin_cottages")
          .update({
            name: c.name,
            property_type: c.type || "cottage",
            capacity: c.capacity,
            features: c.features,
            rate: c.rate,
            photo_path: c.photoPath || "",
            is_available: c.available !== false,
            updated_at: new Date().toISOString(),
          })
          .eq("id", c.id)
          .select("*")
          .single();
        if (error) throw error;
        await syncAdminCottageToStaff(updated);
      }
    }
  };

  async function syncAdminCottageToStaff(cottage) {
    if (!cottage?.name) return;

    const { data: type, error: typeErr } = await sb()
      .from("property_types")
      .select("id")
      .eq("code", cottage.property_type || "cottage")
      .single();
    if (typeErr) throw typeErr;

    const description = [
      `Capacity ${Number(cottage.capacity || 0) || 1}`,
      cottage.features || "",
    ].filter(Boolean).join(" Â· ");

    const { data: existing, error: findErr } = await sb()
      .from("staff_properties")
      .select("id")
      .eq("property_type_id", type.id)
      .eq("name", cottage.name)
      .maybeSingle();
    if (findErr) throw findErr;

    let propertyId = existing?.id;
    const row = {
      property_type_id: type.id,
      name: cottage.name,
      price: Number(cottage.rate || 0),
      description,
      is_available: cottage.is_available !== false,
    };

    if (propertyId) {
      const { error } = await sb()
        .from("staff_properties")
        .update({ ...row, updated_at: new Date().toISOString() })
        .eq("id", propertyId);
      if (error) throw error;
    } else {
      const session = MaslogConfig.getSession();
      const { data: inserted, error } = await sb()
        .from("staff_properties")
        .insert({ ...row, created_by: session?.userId || null })
        .select("id")
        .single();
      if (error) throw error;
      propertyId = inserted.id;
    }

    await sb().from("staff_property_photos").delete().eq("property_id", propertyId);
    if (cottage.photo_path) {
      const { error } = await sb().from("staff_property_photos").insert({
        property_id: propertyId,
        photo_path: cottage.photo_path,
        sort_order: 1,
      });
      if (error) throw error;
    }
  }

  db.deleteAdminCottage = async function (id) {
    if (!id || String(id).startsWith("c") || String(id).startsWith("new")) return;
    const { data: cottage } = await sb().from("admin_cottages").select("name, property_type").eq("id", id).maybeSingle();
    const { error } = await sb().from("admin_cottages").delete().eq("id", id);
    if (error) throw error;
    if (cottage?.name) {
      const { data: type } = await sb().from("property_types").select("id").eq("code", cottage.property_type || "cottage").maybeSingle();
      if (type?.id) {
        await sb()
          .from("staff_properties")
          .delete()
          .eq("property_type_id", type.id)
          .eq("name", cottage.name);
      }
    }
  };

  // â€”â€”â€” Staff properties / gcash / booking settings â€”â€”â€”
  db.loadStaffFees = async function () {
    const { data: props, error } = await sb()
      .from("staff_properties")
      .select("id, name, price, description, is_available, property_types(code), staff_property_photos(photo_path, sort_order)")
      .order("id");
    if (error) throw error;

    return {
      properties: (props || []).map((p) => {
        const photos = (p.staff_property_photos || [])
          .sort((a, b) => a.sort_order - b.sort_order)
          .map((ph) => resolveStoredAsset(ph.photo_path));
        while (photos.length < 5) photos.push("");
        return {
          id: String(p.id),
          type: p.property_types?.code || "cottage",
          name: p.name,
          price: Number(p.price),
          description: p.description || "",
          available: p.is_available !== false,
          pictures: photos.slice(0, 5),
        };
      }),
    };
  };

  db.saveStaffProperty = async function (item) {
    const propertyTypeId = await getPropertyTypeId(item.type);
    const session = MaslogConfig.getSession();

    async function replacePhotos(propertyId) {
      const { error: deleteError } = await sb().from("staff_property_photos").delete().eq("property_id", propertyId);
      if (deleteError) {
        console.warn("Unable to clear staff property photos", deleteError);
        return;
      }
      const pics = (item.pictures || []).filter(Boolean).slice(0, 5);
      if (!pics.length) return;
      const rows = pics.map((photo, i) => ({
        property_id: Number(propertyId),
        photo_path: photo,
        sort_order: i + 1,
      }));
      const { error } = await sb().from("staff_property_photos").insert(rows);
      if (error) throw error;
    }

    if (item.id && !String(item.id).startsWith("p")) {
      const { error } = await sb()
        .from("staff_properties")
        .update({
          property_type_id: propertyTypeId,
          name: item.name,
          price: item.price,
          description: item.description,
          is_available: item.available !== false,
          updated_at: new Date().toISOString(),
        })
        .eq("id", item.id);
      if (error) throw error;
      await replacePhotos(item.id);
      return item.id;
    }

    const { data: row, error } = await sb()
      .from("staff_properties")
      .insert({
        property_type_id: propertyTypeId,
        name: item.name,
        price: item.price,
        description: item.description,
        is_available: item.available !== false,
        created_by: session?.userId || null,
      })
      .select("id")
      .single();
    if (error) throw error;
    await replacePhotos(row.id);
    return String(row.id);
  };

  db.deleteStaffProperty = async function (id) {
    const { error } = await sb().from("staff_properties").delete().eq("id", id);
    if (!error) return { status: "deleted" };
    if (error.code !== "23503") throw error;
    // Preserve transaction history if the database still has a restrictive FK.
    const { error: pauseError } = await sb().from("staff_properties")
      .update({ is_available: false }).eq("id", id);
    if (pauseError) throw pauseError;
    return { status: "paused" };
  };

  db.getGcashSettings = async function () {
    const { data, error } = await sb().from("gcash_settings").select("*").limit(1).maybeSingle();
    if (error) throw error;
    return {
      gcashName: data?.account_name || "Maslog Cold Spring",
      gcashNumber: data?.account_number || "",
      gcashQr: data?.qr_image_path || "",
    };
  };

  db.saveGcashSettings = async function (g) {
    const accountName = String(g.gcashName || "").trim();
    const accountNumber = String(g.gcashNumber || "").trim();
    if (!accountName || accountName.length > 150) throw new Error("Enter a GCash account name (up to 150 characters).");
    if (!/^09\d{9}$/.test(accountNumber)) throw new Error("Enter an 11-digit GCash mobile number starting with 09.");
    const { data: existing, error: lookupError } = await sb().from("gcash_settings").select("id").limit(1).maybeSingle();
    if (lookupError) throw lookupError;
    const row = {
      account_name: accountName,
      account_number: accountNumber,
      qr_image_path: g.gcashQr,
      updated_by: MaslogConfig.getSession()?.userId || null,
      updated_at: new Date().toISOString(),
    };
    if (existing) {
      const { error } = await sb().from("gcash_settings").update(row).eq("id", existing.id);
      if (error) throw error;
    } else {
      const { error } = await sb().from("gcash_settings").insert(row);
      if (error) throw error;
    }
  };

  db.getBookingSettings = async function () {
    const [{ data: settings }, { data: dates }, gcash, entranceFees] = await Promise.all([
      sb().from("booking_settings").select("*").limit(1).maybeSingle(),
      sb().from("unavailable_dates").select("block_date").order("block_date"),
      db.getGcashSettings(),
      db.getAdminEntranceFees(),
    ]);
    return {
      unavailableDates: (dates || []).map((d) => d.block_date),
      unavailablePropertyIds: [],
      entranceFees,
      agreement:
        settings?.agreement_text ||
        "You must arrive on your confirmed booking date. If you fail to show up without prior notice, 10% of your payment will not be refunded.",
      customerService: {
        phone: settings?.cs_phone || "",
        email: settings?.cs_email || "",
        hours: settings?.cs_hours || "",
        messenger: settings?.cs_messenger || "",
      },
      ...gcash,
    };
  };

  db.saveBookingSettings = async function (s) {
    if (s.entranceFees) await db.saveAdminEntranceFees(s.entranceFees);
    const { data: existing } = await sb().from("booking_settings").select("id").limit(1).maybeSingle();
    const entranceFees = s.entranceFees || await db.getAdminEntranceFees();
    const row = {
      entrance_adult: entranceFees.adult,
      entrance_child: entranceFees.child,
      entrance_senior: entranceFees.senior,
      agreement_text: s.agreement || "",
      cs_phone: s.customerService?.phone || "",
      cs_email: s.customerService?.email || "",
      cs_hours: s.customerService?.hours || "",
      cs_messenger: s.customerService?.messenger || "",
      updated_at: new Date().toISOString(),
    };
    if (existing) {
      const { error } = await sb().from("booking_settings").update(row).eq("id", existing.id);
      if (error) throw error;
    } else {
      const { error } = await sb().from("booking_settings").insert(row);
      if (error) throw error;
    }

    // sync unavailable dates
    if (Array.isArray(s.unavailableDates)) {
      await sb().from("unavailable_dates").delete().gte("id", 0);
      if (s.unavailableDates.length) {
        const { error } = await sb().from("unavailable_dates").insert(
          s.unavailableDates.map((block_date) => ({
            block_date,
            created_by: MaslogConfig.getSession()?.userId || null,
          }))
        );
        if (error) throw error;
      }
    }
  };

  // â€”â€”â€” Bookings â€”â€”â€”
  db.listResourceAvailability = async function (date) {
    const { data, error } = await sb().from("resource_reservations").select("id, resource_key, hours, booking_id, walk_in_item_id").eq("service_date", date);
    if (error) throw new Error("Availability could not be checked. Apply sql/supabase-availability.sql and retry.");
    return (data || []).filter((row) => row.resource_key.startsWith("property:")).map((row) => {
      const [start, end] = row.hours.replace(/[\[\]()]/g, "").split(",").map(Number);
      return { id: row.id, bookingId: row.booking_id, walkInItemId: row.walk_in_item_id, key: row.resource_key, start, end };
    });
  };
  db.releaseRental = async function (reservation) {
    const session = MaslogConfig.getSession();
    if (!["staff", "admin"].includes(session?.role)) throw new Error("Sign in as staff to release a rental.");
    if (!reservation.key?.startsWith("property:")) throw new Error("Select a property rental to release.");
    let result;
    if (reservation.bookingId) {
      const column = "property_released";
      result = await sb().from("bookings").update({ [column]: true }).eq("id", reservation.bookingId).select("id").single();
    } else if (reservation.walkInItemId) {
      result = await sb().from("walk_in_items").update({ rental_released: true }).eq("id", reservation.walkInItemId).select("id").single();
    } else throw new Error("Reservation record is missing. Refresh availability.");
    if (result.error) throw result.error;
  };

  db.formatHour = (hour) => hour === 24 ? "12:00 AM (next day)" : `${hour % 12 || 12}:00 ${hour < 12 ? "AM" : "PM"}`;
  db.isResourceFree = (rows, key, start = 0, duration = 24, schedule) =>
    Number.isInteger(start) && Number.isInteger(duration) && start >= 0 && duration > 0 && start + duration <= 24 &&
    (!schedule || (schedule.available !== false && ((start === 0 && duration === 24) || (start >= (schedule.openingHour ?? 0) && start + duration <= (schedule.closingHour ?? 24))))) &&
    !rows.some((row) => row.key === key && start < row.end && start + duration > row.start);
  db.availableStartHours = (rows, key, duration, schedule) => Array.from({ length: 24 }, (_, hour) => hour)
    .filter((hour) => db.isResourceFree(rows, key, hour, duration, schedule));

  db.availableTimeRanges = function (rows, key, schedule) {
    const ranges = [];
    for (const hour of db.availableStartHours(rows, key, 1, schedule)) {
      const last = ranges[ranges.length - 1];
      if (last && last.end === hour) last.end = hour + 1;
      else ranges.push({ start: hour, end: hour + 1 });
    }
    return ranges;
  };
  db.listBookedPropertyIds = async function (bookingDate) {
    return (await db.listResourceAvailability(bookingDate)).filter((row) => row.key.startsWith("property:")).map((row) => row.key.slice(9));
  };

  db.getTodayPropertyBookings = async function (day) {
    const [properties, bookings, reservations] = await Promise.all([
      sb().from("staff_properties").select("id, is_available"),
      sb().from("bookings").select("property_id").eq("booking_date", day)
        .not("property_id", "is", null).in("booking_status", ["confirmed", "completed"]),
      db.listResourceAvailability(day),
    ]);
    if (properties.error) throw properties.error;
    if (bookings.error) throw bookings.error;
    const bookedIds = new Set((bookings.data || []).map((row) => String(row.property_id)));
    const reservedKeys = new Set(reservations.map((row) => row.key));
    const counts = { booked: 0, available: 0, unavailable: 0 };
    for (const property of properties.data || []) {
      if (bookedIds.has(String(property.id))) counts.booked++;
      else if (property.is_available && !reservedKeys.has(`property:${property.id}`)) counts.available++;
      else counts.unavailable++;
    }
    return counts;
  };

  db.getVisitorCapacity = async function (date) {
    const { data, error } = await sb().rpc("get_visitor_capacity", { p_date: date });
    if (error) throw new Error("Visitor availability could not be checked. Please try again or contact staff.");
    if (!data?.length) throw new Error("Visitor capacity is not configured.");
    return data[0];
  };
  db.saveVisitorLimit = async function (limit) {
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 2147483647) throw new Error("Enter a positive whole-number visitor limit.");
    const { data, error } = await sb().from("visitor_capacity_settings").update({ daily_limit: limit }).eq("id", 1).select("daily_limit").single();
    if (error) throw error;
    return data.daily_limit;
  };
  db.assertVisitorCapacity = async function (date, count) {
    const capacity = await db.getVisitorCapacity(date);
    if (Number(count) > Number(capacity.remaining)) {
      throw new Error(Number(capacity.remaining) === 0
        ? "This day is full. Please choose another date."
        : "This day cannot accommodate your group. Please choose another date or fewer visitors.");
    }
    return capacity;
  };

  db.createBooking = async function (b) {
    await db.assertVisitorCapacity(b.date, Number(b.entrance?.adult ?? 1) + Number(b.entrance?.child || 0) + Number(b.entrance?.senior || 0));
    const session = MaslogConfig.getSession();
    let clientId = session?.userId;
    if (!clientId && b.email) {
      const { data: u } = await sb().from("users").select("id").eq("email", b.email).maybeSingle();
      clientId = u?.id;
    }
    if (!clientId) throw new Error("Please sign in as a client first");
    if (b.propertyId && (!Number.isSafeInteger(Number(b.propertyId)) || Number(b.propertyId) <= 0)) {
      throw new Error("Reload the property catalog and select the property again.");
    }
    if (b.propertyId) {
      const bookedIds = await db.listBookedPropertyIds(b.date);
      if (bookedIds.includes(String(b.propertyId))) {
        throw new Error("This property is already booked on your selected date");
      }
    }

    const bookingRates = (await db.getBookingSettings()).entranceFees;
    const code = "BK" + Date.now().toString(36).toUpperCase();
    // Persist the upload with the booking so staff can view it on another device.
    const receiptPath = b.receiptData || null;
    const { data: row, error } = await sb()
      .from("bookings")
      .insert({
        booking_code: code,
        client_user_id: clientId,
        booking_date: b.date,
        property_id: b.propertyId ? Number(b.propertyId) : null,
        property_name: b.propertyName || "",
        adults: b.entrance?.adult ?? 1,
        children: b.entrance?.child || 0,
        seniors: b.entrance?.senior || 0,
        payment_method: b.payment || "cash",
        payment_status: "pending",
        receipt_path: receiptPath,
        booking_status: "pending",
        total_amount: b.total || 0,
        agreement_accepted: true,
      })
      .select("id, booking_code")
      .single();
    if (error) throw error;

    const entranceAmount = Math.min(Number(b.total || 0), ["adult", "child", "senior"].reduce((sum, type) => sum + Number(b.entrance?.[type] ?? (type === "adult" ? 1 : 0)) * Number(bookingRates[type] || 0), 0));
    const { error: lineError } = await sb().from("booking_line_items").insert([
      { booking_id: row.id, item_type: "entrance", description: "Entrance fees", qty: 1, unit_price: entranceAmount, line_total: entranceAmount },
      { booking_id: row.id, item_type: "property", description: b.propertyName || "Property rentals", qty: 1, unit_price: Math.max(Number(b.total || 0) - entranceAmount, 0), line_total: Math.max(Number(b.total || 0) - entranceAmount, 0) },
    ]);
    if (lineError) {
      await sb().from("bookings").delete().eq("id", row.id);
      throw lineError;
    }
    const guestRows = [];
    [
      ["adult", "adult"],
      ["child", "child"],
      ["senior", "senior_pwd"],
    ].forEach(([type, databaseType]) => {
      (b.guestDetails?.[type] || []).forEach((guest, index) => {
        guestRows.push({
          booking_id: row.id,
          guest_type: databaseType,
          guest_index: index,
          guest_name: guest.name || null,
          discount_id_path: guest.idData
            ? saveLocalDoc(code, `booking-${databaseType}-${index}`, guest.idData)
            : null,
        });
      });
    });

    if (guestRows.length) {
      const { error: guestError } = await sb().from("booking_guest_details").insert(guestRows);
      if (guestError) {
        await sb().from("bookings").delete().eq("id", row.id);
        throw guestError;
      }
    }

    return row;
  };

  db.listClientBookings = async function (emailOrUserId) {
    let userId = emailOrUserId;
    if (typeof emailOrUserId === "string" && emailOrUserId.includes("@")) {
      const { data: u } = await sb().from("users").select("id").eq("email", emailOrUserId).maybeSingle();
      userId = u?.id;
    }
    if (typeof userId === "string" && !/^\d+$/.test(userId)) {
      const session = MaslogConfig.getSession();
      if (session?.email) {
        const { data: u } = await sb().from("users").select("id").eq("email", session.email).maybeSingle();
        userId = u?.id;
      }
    }
    if (!userId) return [];
    const { data, error } = await sb()
      .from("bookings")
      .select("*")
      .eq("client_user_id", userId)
      .order("created_at", { ascending: false });
    if (error) throw error;

    const reviewerIds = [...new Set((data || []).map((b) => b.reviewed_by).filter(Boolean))];
    let reviewersById = {};
    if (reviewerIds.length) {
      const { data: reviewers, error: rErr } = await sb()
        .from("users")
        .select("id, full_name")
        .in("id", reviewerIds);
      if (rErr) throw rErr;
      reviewersById = Object.fromEntries((reviewers || []).map((u) => [String(u.id), u.full_name]));
    }

    return (data || []).map((b) => ({
      id: b.booking_code,
      status: b.booking_status,
      date: b.booking_date,
      propertyName: b.property_name,
      entrance: { adult: b.adults, child: b.children, senior: b.seniors },
      total: Number(b.total_amount),
      payment: b.payment_method,
      approvedBy: reviewersById[String(b.reviewed_by)] || "",
      email: "",
      createdAt: b.created_at,
    }));
  };

  db.listAdminBookings = async function () {
    const { data, error } = await sb()
      .from("bookings")
      .select("*, booking_line_items(item_type, line_total), qr_verifications(scan_result, verified_at, verified_by)")
      .order("created_at", { ascending: false });
    if (error) throw error;

    const userIds = [...new Set((data || []).flatMap((b) => [b.client_user_id, b.reviewed_by, ...(b.qr_verifications || []).map((q) => q.verified_by)]).filter(Boolean))];
    let usersById = {};
    if (userIds.length) {
      const { data: users, error: uErr } = await sb()
        .from("users")
        .select("id, full_name, email, phone")
        .in("id", userIds);
      if (uErr) throw uErr;
      usersById = Object.fromEntries((users || []).map((u) => [String(u.id), u]));
    }

    return (data || []).map((b) => {
      const user = usersById[String(b.client_user_id)] || {};
      const checkIn = (b.qr_verifications || []).filter((q) => q.scan_result === "valid")
        .sort((a, b) => String(a.verified_at).localeCompare(String(b.verified_at)))[0];
      const paymentStatus = b.payment_status || "pending";
      const bookingStatus = b.booking_status || "pending";
      const total = Number(b.total_amount || 0);
      const savedAmountPaid = b.amount_paid == null ? null : Number(b.amount_paid);
      const amountPaid = savedAmountPaid != null && savedAmountPaid > 0 ? savedAmountPaid
        : paymentStatus === "paid" || bookingStatus === "completed" ? total
        : ["unpaid", "pending"].includes(paymentStatus) ? 0 : null;
      return {
        checkedInAt: checkIn?.verified_at || null,
        checkedInBy: checkIn?.verified_by || null,
        checkedInByName: usersById[String(checkIn?.verified_by)]?.full_name || "",
        lineItems: b.booking_line_items || [],
        id: b.id,
        code: b.booking_code,
        customer: user.full_name || b.guest_name || "Client",
        contact: user.phone || user.email || "",
        date: b.booking_date,
        propertyName: b.property_name || "Entrance Fee Only",
        adults: Number(b.adults || 0),
        children: Number(b.children || 0),
        seniors: Number(b.seniors || 0),
        guests: Number(b.adults || 0) + Number(b.children || 0) + Number(b.seniors || 0),
        status: bookingStatus,
        paymentStatus,
        amountPaid,
        payment: b.payment_method || "cash",
        total,
        reviewedBy: b.reviewed_by,
        reviewedAt: b.reviewed_at,
        approvedBy: usersById[String(b.reviewed_by)]?.full_name || "",
        notes: b.notes || "",
        createdAt: b.created_at,
      };
    });
  };

  db.getAdminBookingDetails = async function (bookingId) {
    const { data, error } = await sb().from("bookings")
      .select("receipt_path, booking_guest_details(guest_type, guest_index, guest_name)")
      .eq("id", bookingId).single();
    if (error) throw error;
    return {
      visitors: data.booking_guest_details || [],
      receipt: resolveLocalDoc(data.receipt_path),
      hasReceipt: !!data.receipt_path,
    };
  };

  db.getBookingFeedback = async function (bookingId) {
    const { data, error } = await sb()
      .from("booking_feedback")
      .select("id, booking_id, client_user_id, rating, comment, created_at, updated_at")
      .eq("booking_id", bookingId)
      .maybeSingle();
    if (error) throw error;
    return data || null;
  };

  db.saveBookingFeedback = async function (bookingId, rating, comment) {
    const session = MaslogConfig.getSession();
    if (!session?.userId || session.role !== "client") {
      throw new Error("Only the customer who owns this booking can submit feedback.");
    }
    const numericRating = Number(rating);
    if (!Number.isInteger(numericRating) || numericRating < 1 || numericRating > 5) {
      throw new Error("Choose a rating from 1 to 5 stars.");
    }
    const { data: booking, error: bookingError } = await sb()
      .from("bookings")
      .select("id, client_user_id, booking_status")
      .eq("id", bookingId)
      .single();
    if (bookingError) throw bookingError;
    if (!booking?.client_user_id || String(booking.client_user_id) !== String(session.userId)) {
      throw new Error("You cannot give feedback for another customer's booking.");
    }
    if (!booking || !["completed"].includes(String(booking.booking_status).toLowerCase())) {
      throw new Error("Feedback is available after the booking is completed.");
    }
    const { data, error } = await sb()
      .from("booking_feedback")
      .upsert({
        booking_id: booking.id,
        client_user_id: booking.client_user_id,
        rating: numericRating,
        comment: String(comment || "").trim() || null,
        updated_at: new Date().toISOString(),
      }, { onConflict: "booking_id" })
      .select("id, booking_id, client_user_id, rating, comment, created_at, updated_at")
      .single();
    if (error) throw error;
    return data;
  };

  db.listAdminFeedback = async function () {
    const { data, error } = await sb()
      .from("booking_feedback")
      .select("rating, comment, created_at, bookings(property_name), users!client_user_id(full_name)")
      .order("created_at", { ascending: false });
    if (error) throw error;

    return (data || []).map((row) => ({
      customerName: row.users?.full_name?.trim() || "Name unavailable",
      propertyName: row.bookings?.property_name || "Entrance Fee Only",
      rating: Number(row.rating),
      comment: row.comment || "",
      createdAt: row.created_at,
    }));
  };

  db.countPendingBookings = async function () {
    const { count, error } = await sb()
      .from("bookings")
      .select("id", { count: "exact", head: true })
      .eq("booking_status", "pending");
    if (error) throw error;
    return count || 0;
  };

  db.getBookingNotificationCounts = async function () {
    const session = MaslogConfig.getSession();
    if (session?.role !== "admin") throw new Error("Only administrators can view booking alerts");
    const ids = await Promise.all(["pending", "cancelled"].map(async status => {
      const matches = [];
      for (let offset = 0; ; offset += 1000) {
        const { data, error } = await sb().from("bookings")
          .select("id").eq("booking_status", status).order("id").range(offset, offset + 999);
        if (error) throw error;
        matches.push(...(data || []).map(row => String(row.id)));
        if (!data || data.length < 1000) return matches;
      }
    }));
    return { pending: ids[0].length, cancelled: ids[1].length, pendingIds: ids[0], cancelledIds: ids[1] };
  };

  db.updateBookingStatus = async function (bookingId, status, reason = null) {
    const session = MaslogConfig.getSession();
    const updates = {
      booking_status: status,
      reviewed_at: new Date().toISOString(),
    };
    if (reason != null) updates.reject_reason = reason;
    const reviewerId = Number(session?.userId);
    if (Number.isFinite(reviewerId)) updates.reviewed_by = reviewerId;

    const { error } = await sb().from("bookings").update(updates).eq("id", bookingId);
    if (error) throw error;
  };

  db.cancelClientBooking = async function (bookingCode) {
    const session = MaslogConfig.getSession();
    const userId = Number(session?.userId);
    if (!bookingCode || !Number.isFinite(userId)) throw new Error("Please sign in as a client first");

    const { data, error } = await sb()
      .from("bookings")
      .update({
        booking_status: "cancelled",
        reviewed_at: new Date().toISOString(),
      })
      .eq("booking_code", bookingCode)
      .eq("client_user_id", userId)
      .in("booking_status", ["pending", "confirmed"])
      .select("id")
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new Error("Booking cannot be cancelled or was already released");
    return true;
  };

  db.hasValidQrVerification = async function (bookingId) {
    if (!bookingId) return false;
    const { data, error } = await sb()
      .from("qr_verifications")
      .select("id")
      .eq("booking_id", bookingId)
      .eq("scan_result", "valid")
      .limit(1);
    if (error) throw error;
    return !!data?.length;
  };

  db.recordQrVerification = async function ({ bookingId, receiptId = null, result, notes = "" }) {
    const session = MaslogConfig.getSession();
    const verifiedBy = Number(session?.userId);
    if (!Number.isFinite(verifiedBy)) throw new Error("Please login as staff before verifying QR codes.");

    const { error } = await sb().from("qr_verifications").insert({
      booking_id: bookingId || null,
      receipt_id: receiptId || null,
      verified_by: verifiedBy,
      scan_result: result,
      notes,
    });
    if (error) throw error;
  };

  db.listQrVerifications = async function () {
    const { data, error } = await sb()
      .from("qr_verifications")
      .select("id, scan_result, verified_at")
      .order("verified_at", { ascending: false });
    if (error) throw error;
    return (data || []).map((q) => ({
      id: q.id,
      status: q.scan_result,
      date: q.verified_at,
    }));
  };

  function localDayRange(date = new Date()) {
    const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const end = new Date(start);
    end.setDate(start.getDate() + 1);
    return { start: start.toISOString(), end: end.toISOString() };
  }

  function mapWalkIn(w) {
    const items = w.walk_in_items || [];
    const entranceTotal = items
      .filter((item) => item.item_type === "entrance")
      .reduce((sum, item) => sum + Number(item.line_total || 0), 0);
    const propertyTotal = items
      .filter((item) => item.item_type === "cottage" || /rental/i.test(item.item_name || ""))
      .reduce((sum, item) => sum + Number(item.line_total || 0), 0);
    const visitorCount = items
      .filter((item) => item.item_type === "entrance")
      .reduce((sum, item) => sum + Number(item.qty || 0), 0);
    return {
      id: w.id,
      code: w.trx_code,
      customer: w.guest_name || "Walk-in Guest",
      date: w.created_at,
      type: "Walk-in",
      status: w.status || "completed",
      payment: w.payment_method || "cash",
      total: Number(w.total_amount || 0),
      entranceTotal,
      propertyTotal,
      visitorCount,
      cashierUserId: w.cashier_user_id,
      createdAt: w.created_at,
    };
  }

  db.listAdminWalkIns = async function () {
    const rows = [];
    const batchSize = 500;
    while (true) {
      const { data, error } = await sb()
        .from("walk_in_transactions")
        .select("*, walk_in_items(item_type, item_name, qty, line_total)")
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(rows.length, rows.length + batchSize - 1);
      if (error) throw error;
      if (!data?.length) break;
      rows.push(...data);
    }
    return rows.map(mapWalkIn);
  };

  db.listStaffDailyWalkIns = async function () {
    const session = MaslogConfig.getSession();
    const cashierId = Number(session?.userId);
    if (!Number.isFinite(cashierId)) return [];
    const { start, end } = localDayRange();
    const { data, error } = await sb()
      .from("walk_in_transactions")
      .select("*, walk_in_items(item_type, item_name, qty, line_total)")
      .eq("cashier_user_id", cashierId)
      .gte("created_at", start)
      .lt("created_at", end)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return (data || []).map(mapWalkIn);
  };

  db.listTransactionStaff = async function (transactions) {
    const staff = await db.listStaffAccounts();
    const knownIds = new Set(staff.map((person) => String(person.id)));
    const historicalIds = [...new Set(transactions.flatMap((row) =>
      row.staffUserIds || [row.staffUserId]).filter((id) => id != null).map(String))]
      .filter((id) => !knownIds.has(id));
    if (!historicalIds.length) return staff;
    const { data, error } = await sb().from("users")
      .select("id, full_name, email").in("id", historicalIds);
    if (error) throw error;
    return [...staff, ...(data || []).map((user) => ({
      id: String(user.id), name: user.full_name, email: user.email,
    }))];
  };

  db.listStaffQrVerifications = async function () {
    const session = MaslogConfig.getSession();
    const staffId = Number(session?.userId);
    if (!Number.isFinite(staffId)) return [];
    const { data, error } = await sb()
      .from("qr_verifications")
      .select("id, scan_result, verified_at")
      .eq("verified_by", staffId)
      .order("verified_at", { ascending: false });
    if (error) throw error;
    return (data || []).map((q) => ({
      id: q.id,
      status: q.scan_result,
      date: q.verified_at,
    }));
  };

  db.listStaffDailyQrVerifications = async function () {
    const { start, end } = localDayRange();
    return (await db.listStaffQrVerifications()).filter((row) => row.date >= start && row.date < end);
  };

  db.getPropertyBookingsForRange = async function ({ from, to }) {
    const { data: properties, error: propertyError } = await sb()
      .from("staff_properties").select("id, is_available");
    if (propertyError) throw propertyError;

    const bookedIds = new Set();
    const pageSize = 500;
    for (let offset = 0; ; offset += pageSize) {
      let query = sb().from("bookings").select("property_id")
        .not("property_id", "is", null).in("booking_status", ["confirmed", "completed"]);
      if (from) query = query.gte("booking_date", from);
      if (to) query = query.lte("booking_date", to);
      const { data, error } = await query.order("id").range(offset, offset + pageSize - 1);
      if (error) throw error;
      for (const row of data || []) bookedIds.add(String(row.property_id));
      if (!data || data.length < pageSize) break;
    }

    const counts = { booked: 0, available: 0, unavailable: 0 };
    for (const property of properties || []) {
      if (bookedIds.has(String(property.id))) counts.booked++;
      else if (property.is_available) counts.available++;
      else counts.unavailable++;
    }
    return counts;
  };

  db.createWalkInTransaction = async function ({ code, items, paymentMethod, subtotal, tax, discount, total, guestName = "Walk-in Guest", qrPayload = "", serviceDate }) {
    serviceDate = serviceDate || new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());
    await db.assertVisitorCapacity(serviceDate, (items || []).filter(item => item.type === "fee").reduce((sum, item) => sum + Number(item.qty || 0), 0));
    const cashierId = Number(MaslogConfig.getSession()?.userId);
    if (!cashierId) throw new Error("Please sign in before saving a walk-in transaction.");
    for (const item of items || []) {
      if (["property", "cottage"].includes(item.type) && !item.propertyId) throw new Error("Reload the property catalog before booking.");
    }
    const { data, error } = await sb().rpc("create_reserved_walk_in", { payload: {
      code, items, cashierId, guestName, paymentMethod: paymentMethod || "cash",
      subtotal: Number(subtotal || 0), tax: Number(tax || 0), discount: Number(discount || 0), total: Number(total || 0), qrPayload,
      serviceDate: serviceDate || new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date()),
    } });
    if (error) throw new Error(error.code === "23P01" ? "A selected property time was just booked. Refresh availability and choose another slot." : error.message);
    return data;
  };

  db.listAdminTransactions = async function () {
    const [bookings, walkIns, settings] = await Promise.all([
      db.listAdminBookings(),
      db.listAdminWalkIns(),
      db.getBookingSettings().catch(() => null),
    ]);
    const rates = settings?.entranceFees || { adult: 0, child: 0, senior: 0 };
    return [
      ...bookings.map((b) => {
        const entranceTotal = b.lineItems?.length
          ? b.lineItems.filter((item) => item.item_type === "entrance").reduce((sum, item) => sum + Number(item.line_total || 0), 0)
          : Number(b.adults || 0) * Number(rates.adult || 0) +
          Number(b.children || 0) * Number(rates.child || 0) +
          Number(b.seniors || 0) * Number(rates.senior || 0);
        const total = Number(b.total || 0);
        return {
          source: "Online Booking",
          code: b.code,
          customer: b.customer,
          id: b.id,
          staffUserId: b.checkedInBy || b.reviewedBy,
          staffUserIds: [...new Set([b.checkedInBy, b.reviewedBy].filter(Boolean).map(String))],
          staffName: b.checkedInByName || b.approvedBy,
          date: b.checkedInAt || b.reviewedAt || b.createdAt,
          createdAt: b.createdAt,
          type: b.propertyName,
          status: ["cancelled", "rejected", "no_show"].includes(String(b.status).toLowerCase()) ? b.status
            : String(b.paymentStatus).toLowerCase() === "refunded" ? "refunded"
            : ["confirmed", "completed", "approved"].includes(String(b.status).toLowerCase())
              ? (b.checkedInAt ? "completed" : b.status)
              : "awaiting_check_in",
          paymentStatus: b.paymentStatus,
          amountPaid: b.amountPaid,
          total,
          entranceTotal: Math.min(entranceTotal, total),
          propertyTotal: Math.max(total - entranceTotal, 0),
          visitorCount: b.guests || 0,
        };
      }),
      ...walkIns.map((w) => ({
        source: "Walk-in",
        id: w.id,
        staffUserId: w.cashierUserId,
        staffUserIds: w.cashierUserId == null ? [] : [String(w.cashierUserId)],
        code: w.code,
        customer: w.customer,
        date: w.createdAt || w.date,
        type: "Walk-in Transaction",
        status: w.status,
        total: w.total,
        entranceTotal: w.entranceTotal || 0,
        propertyTotal: w.propertyTotal || 0,
        visitorCount: w.visitorCount || 0,
      })),
    ].sort((a, b) => new Date(b.date) - new Date(a.date));
  };

  db.revenueAmount = (row) => {
    const source = String(row.source || "").toLowerCase();
    const status = String(row.status || "").toLowerCase();
    if (["cancelled", "rejected", "no_show", "refunded"].includes(status)) return 0;
    if (source === "online booking") {
      const paymentStatus = String(row.paymentStatus || "").toLowerCase();
      if (status === "completed") return Number(row.amountPaid || row.total || 0);
      if (paymentStatus === "paid") return Number(row.amountPaid ?? row.total ?? 0);
      if (paymentStatus === "partial") return Number(row.amountPaid || 0);
      return 0;
    }
    return status === "completed" ? Number(row.total || 0) : 0;
  };

  db.isRevenueTransaction = (row) => ["paid", "confirmed", "approved", "completed"].includes(String(row.status).toLowerCase());

  db.listStaffTransactions = async function () {
    const userId = MaslogConfig.getSession()?.userId;
    if (!userId) return [];
    return (await db.listAdminTransactions()).filter((row) => String(row.staffUserId) === String(userId));
  };

  db.listStaffDailyTransactions = async function () {
    const { start, end } = localDayRange();
    return (await db.listStaffTransactions()).filter((row) => row.date >= start && row.date < end);
  };

  // Polling also works when Supabase Realtime is not enabled for these tables.
  db.watchTransactions = function (refresh) {
    let running = false;
    const update = async () => {
      if (running || document.hidden) return;
      running = true;
      try { await refresh(); } finally { running = false; }
    };
    const timer = setInterval(update, 15000);
    window.addEventListener("focus", update);
    document.addEventListener("visibilitychange", update);
    window.addEventListener("maslog:booking-status-changed", update);
    window.addEventListener("pagehide", () => clearInterval(timer), { once: true });
  };

  db.listNotifications = async function (userId) {
    if (!userId) return [];
    const { data, error } = await sb()
      .from("notifications")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return (data || []).map((n) => ({
      id: String(n.id),
      type: n.notif_type,
      title: n.title,
      message: n.message,
      href: n.href || "",
      time: new Date(n.created_at).getTime(),
      read: !!n.is_read,
    }));
  };

  db.markNotificationsRead = async function (userId, ids) {
    let q = sb().from("notifications").update({ is_read: true }).eq("user_id", userId);
    if (ids?.length) q = q.in("id", ids);
    const { error } = await q;
    if (error) throw error;
  };

  db.formatMoney = money;
  db.formatDate = formatDate;
  db.initials = initials;

  // Back-compat aliases used by older user-app.js patterns
  db.getCurrentUser = db.getCurrentClient;
  db.loadFees = db.loadStaffFees;
  db.loadSettings = db.getBookingSettings;
  db.saveSettings = db.saveBookingSettings;
  db.saveBooking = db.createBooking;
  db.loadBookings = async function () {
    const s = MaslogConfig.getSession();
    return db.listClientBookings(s?.userId || s?.email);
  };
  db.isDateUnavailable = function (dateStr, settings) {
    return (settings?.unavailableDates || []).includes(dateStr);
  };
  db.isPropertyUnavailable = function (propId, fees, settings) {
    const prop = (fees?.properties || []).find((p) => p.id === propId);
    if (prop && prop.available === false) return true;
    return (settings?.unavailablePropertyIds || []).includes(propId);
  };

  // Audit entries contain action metadata only, never submitted passwords or images.
  db.recordSystemLog = async function (action, tableName, recordId, details) {
    const session = MaslogConfig.getSession();
    if (!session?.userId) return;
    try {
      const { error } = await sb().from("audit_logs").insert({
        user_id: session.userId, portal: session.portal || session.role,
        action, table_name: tableName || null,
        record_id: recordId == null ? null : String(recordId).slice(0, 80),
        details: details || action.replace(/_/g, " "),
      });
      if (error) throw error;
    } catch (error) {
      console.warn("System log could not be saved", error);
    }
  };

  db.fetchSystemLogs = async function (offset = 0, limit = 100) {
    if (MaslogConfig.getSession()?.role !== "admin") throw new Error("Admin access required");
    const { data, error } = await sb().from("audit_logs")
      .select("id, user_id, portal, action, table_name, record_id, details, created_at, users(full_name)")
      .order("created_at", { ascending: false }).order("id", { ascending: false })
      .range(offset, offset + limit - 1);
    if (error) throw error;
    const logs = data || [];
    const userIds = [...new Set(logs.filter(log => log.table_name === "users" && log.record_id).map(log => String(log.record_id)).filter(id => /^\d+$/.test(id)))];
    if (userIds.length) {
      const { data: accounts, error: accountError } = await sb().from("users").select("id, full_name").in("id", userIds);
      if (!accountError) {
        const names = new Map((accounts || []).map(account => [String(account.id), account.full_name]));
        logs.forEach(log => { if (log.table_name === "users") log.record_name = names.get(String(log.record_id)) || ""; });
      }
    }
    return logs;
  };

  const auditedActions = {
    login: ["login", "users", (_, result) => result.userId],
    saveStaffAccount: ["staff_account_saved", "users", (_, result) => result],
    archiveStaffAccount: ["staff_account_archived", "users"],
    updateClientVerification: ["client_verification_updated", "client_profiles"],
    saveAdminEntranceFees: ["entrance_fees_updated", "admin_entrance_fees"],
    saveSystemSettings: ["system_settings_updated", "system_settings"],
    saveAdminCottages: ["cottages_updated", "admin_cottages"],
    deleteAdminCottage: ["cottage_deleted", "admin_cottages"],
    saveStaffProperty: ["property_saved", "staff_properties", (_, result) => result],
    deleteStaffProperty: ["property_removed", "staff_properties"],
    saveGcashSettings: ["gcash_settings_updated", "gcash_settings"],
    saveBookingSettings: ["booking_settings_updated", "booking_settings"],
    saveVisitorLimit: ["visitor_limit_updated", "visitor_capacity_settings"],
    updateBookingStatus: ["booking_status_updated", "bookings"],
    recordQrVerification: ["qr_verified", "qr_verifications", (args) => args[0].bookingId],
    releaseRental: ["rental_released", "resource_reservations", (args) => args[0].id],
    createWalkInTransaction: ["walk_in_created", "walk_in_transactions", (_, result) => result?.id],
  };
  Object.entries(auditedActions).forEach(([method, [action, table, identify]]) => {
    const original = db[method];
    db[method] = async function (...args) {
      const result = await original.apply(this, args);
      const id = identify ? identify(args, result) :
        (["string", "number"].includes(typeof args[0]) ? args[0] : null);
      const details = method === "updateBookingStatus" ? `Booking status changed to ${args[1]}` : null;
      await db.recordSystemLog(action, table, id, details);
      return result;
    };
  });

  global.MaslogDB = db;
  global.MaslogUser = db; // replace old localStorage helper
})(typeof window !== "undefined" ? window : globalThis);
