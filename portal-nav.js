/**
 * Keeps the Admin sidebar and session guard on the correct portal path.
 */
(function () {
  const page = (location.pathname.split("/").pop() || "").toLowerCase();
  function getSavedSession() {
    try {
      return window.MaslogConfig?.getSession() || null;
    } catch {
      return null;
    }
  }

  function applyShell() {
    let redirecting = false;
    try {
      const session = getSavedSession();
      if (!session || session.role !== "admin") {
        redirecting = true;
        location.replace("index.html");
        return;
      }
      localStorage.setItem("portal", "admin");
      setupBookingNotifications();
      refreshPendingBookingBadge();
      const nav = document.querySelector(".sidebar .nav");
      if (nav && !nav.querySelector('a[href="system-logs.html"]')) {
        const link = document.createElement("a");
        link.href = "system-logs.html";
        link.innerHTML = '<svg viewBox="0 0 24 24"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 7h8M8 12h8M8 17h5"/></svg>System Logs';
        if (page === "system-logs.html") link.className = "active";
        nav.appendChild(link);
      }
      setupMobileMenu();
    } finally {
      if (!redirecting) document.documentElement.classList.add("portal-nav-ready");
    }
  }

  function setupMobileMenu() {
    const sidebar = document.querySelector(".sidebar");
    if (!sidebar || document.querySelector(".mobile-menu-toggle")) return;

    if (!document.querySelector('link[href*="admin.css"]')) {
      const style = document.createElement("style");
      style.textContent = `
        .mobile-menu-toggle, .mobile-menu-backdrop { display: none; }
        @media (max-width: 900px) {
          body.menu-open { overflow: hidden; }
          .mobile-menu-toggle { position: fixed; top: .85rem; left: .85rem; z-index: 1002; width: 44px; height: 44px; display: grid; place-items: center; border: 1px solid rgba(255,255,255,.25); border-radius: 12px; background: #0d3b2e; color: #fff; box-shadow: 0 6px 18px rgba(0,0,0,.2); }
          .mobile-menu-toggle svg { width: 22px; height: 22px; stroke: currentColor; fill: none; stroke-width: 2; }
          .mobile-menu-backdrop { position: fixed; inset: 0; z-index: 1000; display: block; background: rgba(8,28,18,.45); opacity: 0; pointer-events: none; transition: opacity .2s ease; }
          .mobile-menu-backdrop.open { opacity: 1; pointer-events: auto; }
          .shell { flex-direction: column; }
          .sidebar { width: min(290px, 86vw); height: 100vh; position: fixed; inset: 0 auto 0 0; z-index: 1001; transform: translateX(-105%); transition: transform .22s ease; box-shadow: 18px 0 40px rgba(0,0,0,.2); }
          .sidebar.mobile-open { transform: translateX(0); }
          .nav { display: flex; flex-direction: column; }
          .btn-logout { margin-top: .5rem; }
          .hero { padding: 4.5rem 1.25rem 4rem; }
          .content { padding: 0 1.25rem 1.5rem; }
        }
      `;
      document.head.appendChild(style);
    }

    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "mobile-menu-toggle";
    toggle.setAttribute("aria-label", "Open menu");
    toggle.setAttribute("aria-expanded", "false");
    if (!sidebar.id) sidebar.id = "admin-sidebar";
    toggle.setAttribute("aria-controls", sidebar.id);
    toggle.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg>';

    const backdrop = document.createElement("div");
    backdrop.className = "mobile-menu-backdrop";
    backdrop.setAttribute("aria-hidden", "true");
    document.body.append(toggle, backdrop);

    function closeMenu() {
      sidebar.classList.remove("mobile-open");
      backdrop.classList.remove("open");
      document.body.classList.remove("menu-open");
      toggle.setAttribute("aria-expanded", "false");
      toggle.setAttribute("aria-label", "Open menu");
    }

    function toggleMenu() {
      const open = !sidebar.classList.contains("mobile-open");
      sidebar.classList.toggle("mobile-open", open);
      backdrop.classList.toggle("open", open);
      document.body.classList.toggle("menu-open", open);
      toggle.setAttribute("aria-expanded", String(open));
      toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    }

    toggle.addEventListener("click", toggleMenu);
    backdrop.addEventListener("click", closeMenu);
    sidebar.querySelectorAll(".nav a, .btn-logout").forEach((link) => link.addEventListener("click", closeMenu));
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") closeMenu();
    });
    window.matchMedia("(max-width: 900px)").addEventListener("change", closeMenu);
  }

  function findOnlineBookingLink() {
    return document.querySelector('.sidebar .nav a[href="online-booking.html"]');
  }

  function setupBookingNotifications() {
    const host = document.querySelector(".top-actions");
    if (!host || document.querySelector(".booking-notifications")) return;
    const style = document.createElement("style");
    style.textContent = `
      .shell .hero .top-actions { display:flex; flex-direction:row; align-items:center; justify-content:flex-end; flex:1 1 0; width:auto; min-width:0; margin-left:auto; gap:16px; }
      .hero .top-actions .booking-profile-actions { display:flex; flex-direction:row; align-items:center; justify-content:flex-end; gap:16px; flex:none; align-self:center; margin-left:auto; max-width:100%; }
      .hero .booking-profile-actions .profile { align-self:center; }
      @media (max-width:900px) {
        .shell .hero .top-actions { flex:none; width:100%; gap:12px; }
        .hero .top-actions .booking-profile-actions { gap:12px; }
      }
      .booking-notifications { position:relative; color:#243c34; }
      .booking-notification-bell { position:relative; width:44px; height:44px; display:grid; place-items:center; border:1px solid #dce9e2; border-radius:50%; background:white; color:#0d3b2e; cursor:pointer; }
      .booking-notification-bell svg { width:23px; height:23px; fill:none; stroke:currentColor; stroke-width:1.8; }
      .booking-notification-count { position:absolute; top:-5px; right:-7px; min-width:21px; padding:2px 5px; border-radius:20px; background:#c92b36; color:white; font-size:11px; font-weight:700; }
      .booking-notification-panel { position:fixed; box-sizing:border-box; width:min(350px,calc(100vw - 32px)); z-index:1100; overflow-y:auto; color:#243c34; background:white; border:1px solid #dce9e2; border-radius:12px; box-shadow:0 12px 32px #102f3026; padding:16px; text-align:left; }
      .booking-notification-panel[hidden], .booking-notification-count[hidden] { display:none!important; }
      .booking-notification-panel h3 { font-size:16px; margin:0 0 12px; color:#0d3b2e; }
      .booking-notification-panel .notification-header { display:flex; align-items:center; justify-content:space-between; gap:12px; padding-bottom:12px; border-bottom:1px solid #e7eee9; margin-bottom:4px; }
      .booking-notification-panel .notification-header h3 { margin:0; line-height:1.4; }
      .booking-notification-panel .notification-close { display:grid; place-items:center; flex:0 0 32px; width:32px; height:32px; padding:0; border:0; border-radius:8px; background:#f2f7f4; color:#365747; font:24px/1 Arial,sans-serif; cursor:pointer; }
      .booking-notification-panel .notification-close:hover { background:#e2eee6; }
      .booking-notification-panel .notification-close:focus-visible { outline:2px solid #17643b; outline-offset:2px; }
      .booking-notification-panel a strong { flex-shrink:0; width:32px; text-align:right; font-variant-numeric:tabular-nums; }
      .booking-notification-panel a { display:flex; justify-content:space-between; gap:16px; padding:12px 4px; color:#243c34; border-bottom:1px solid #eef1f4; text-decoration:none; font-size:14px; }
      .booking-notification-panel a:hover { background:#f0f8f3; }
      .booking-notification-panel p { margin:12px 0 0; font-size:12px; color:#61756a; }
    `;
    document.head.append(style);
    const root = document.createElement("div"); root.className = "booking-notifications";
    root.innerHTML = `<button class="booking-notification-bell" type="button" aria-label="Booking notifications" aria-expanded="false" aria-controls="booking-notification-panel"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg><span class="booking-notification-count" hidden></span></button><section class="booking-notification-panel" id="booking-notification-panel" aria-label="Booking notifications" hidden><h3>Booking notifications</h3><a href="online-booking.html?status=pending">Pending requests <strong data-pending>—</strong></a><a href="online-booking.html?status=cancelled">Cancelled bookings <strong data-cancelled>—</strong></a><p role="status">Loading notifications…</p></section>`;
    const profileActions = document.createElement("div");
    profileActions.className = "booking-profile-actions";
    const profile = host.querySelector(".profile");
    if (profile) {
      profile.before(profileActions);
      profileActions.append(root, profile);
    } else {
      profileActions.append(root);
      host.prepend(profileActions);
    }
    const button = root.querySelector("button"), panel = root.querySelector("section");
    const badge = root.querySelector(".booking-notification-count"), message = root.querySelector("p");
    // Keep the dropdown outside the banner's stacking context.
    document.body.append(panel);
    function positionPanel() {
      if (panel.hidden) return;
      const rect = button.getBoundingClientRect();
      const width = panel.getBoundingClientRect().width;
      const top = Math.max(16, Math.min(rect.bottom + 8, window.innerHeight - 80));
      panel.style.left = Math.max(16, Math.min(rect.right - width, window.innerWidth - width - 16)) + "px";
      panel.style.top = top + "px";
      panel.style.maxHeight = Math.max(48, window.innerHeight - top - 16) + "px";
    }
    window.addEventListener("resize", positionPanel);
    window.addEventListener("scroll", positionPanel, true);
    const close = () => {
      panel.hidden = true;
      button.setAttribute("aria-expanded", "false");
    };
    button.onclick = () => {
      panel.hidden = !panel.hidden;
      button.setAttribute("aria-expanded", String(!panel.hidden));
      if (!panel.hidden) { positionPanel(); refresh(); }
    };
    const closeButton = document.createElement("button");
    closeButton.type = "button";
    closeButton.setAttribute("aria-label", "Close notifications");
    closeButton.textContent = "\u00d7";
    closeButton.className = "notification-close";
    const notificationHeader = document.createElement("div");
    notificationHeader.className = "notification-header";
    notificationHeader.append(panel.querySelector("h3"), closeButton);
    panel.prepend(notificationHeader);
    closeButton.addEventListener("click", () => { close(); button.focus(); });
    document.addEventListener("keydown", event => { if (event.key === "Escape" && !panel.hidden) { close(); button.focus(); } });
    let running = false;
    const readKey = `maslog_notification_reads:admin:${getSavedSession()?.userId || getSavedSession()?.email || "admin"}`;
    let read = new Set();
    try { read = new Set(JSON.parse(localStorage.getItem(readKey) || "[]")); } catch { /* Use memory when storage is unavailable. */ }
    let currentCounts = null;
    function renderUnread() {
      if (!currentCounts) return;
      const pending = (currentCounts.pendingIds || []).filter(id => !read.has(`pending:${id}`)).length;
      const cancelled = (currentCounts.cancelledIds || []).filter(id => !read.has(`cancelled:${id}`)).length;
      panel.querySelector("[data-pending]").textContent = pending;
      panel.querySelector("[data-cancelled]").textContent = cancelled;
      const total = pending + cancelled;
      badge.textContent = total > 99 ? "99+" : String(total);badge.hidden = !total;
      button.setAttribute("aria-label", `Unread booking notifications: ${pending} pending, ${cancelled} cancelled`);
      message.textContent = total ? "Unread booking updates" : "You're all caught up.";
    }
    panel.querySelectorAll("a").forEach(link => link.addEventListener("click", () => {
      if (!currentCounts) return;
      const status = link.querySelector("[data-pending]") ? "pending" : "cancelled";
      (currentCounts[`${status}Ids`] || []).forEach(id => read.add(`${status}:${id}`));
      try { localStorage.setItem(readKey, JSON.stringify([...read])); } catch { /* Keep read state in memory. */ }
      renderUnread();
    }));
    async function refresh() {
      if (running || document.hidden) return;
      running = true;
      try {
        const db = await waitForMaslogDB();
        if (!db?.getBookingNotificationCounts) throw Error("Notifications unavailable");
        const counts = await db.getBookingNotificationCounts();
        currentCounts = counts;
        renderUnread();
        setPendingBookingBadge(counts.pending);
      } catch {
        message.textContent = "Could not refresh notifications. Open the bell to retry.";
      } finally { running = false; }
    }
    refresh();
    setInterval(refresh, 30000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("maslog:booking-status-changed", refresh);
  }

  function setPendingBookingBadge(count) {
    const link = findOnlineBookingLink();
    if (!link) return;

    link.querySelector(".nav-badge")?.remove();
    if (!count) return;

    const badge = document.createElement("span");
    badge.className = "nav-badge";
    badge.textContent = String(count);
    badge.setAttribute("aria-label", `${count} pending booking${count === 1 ? "" : "s"}`);
    link.appendChild(badge);
  }

  function waitForMaslogDB(attemptsLeft = 20) {
    if (window.MaslogDB?.countPendingBookings) return Promise.resolve(window.MaslogDB);
    if (attemptsLeft <= 0) return Promise.resolve(null);
    return new Promise((resolve) => {
      setTimeout(() => resolve(waitForMaslogDB(attemptsLeft - 1)), 100);
    });
  }

  async function refreshPendingBookingBadge() {
    try {
      const db = await waitForMaslogDB();
      if (!db) return;
      const count = await db.countPendingBookings();
      setPendingBookingBadge(count);
    } catch {
      setPendingBookingBadge(0);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", applyShell);
  } else {
    applyShell();
  }
  window.addEventListener("maslog:booking-status-changed", refreshPendingBookingBadge);
  // Re-check pages restored from the back/forward cache after an explicit logout.
  window.addEventListener("pageshow", (event) => {
    if (event.persisted && getSavedSession()?.role !== "admin") location.replace("index.html");
  });
})();
