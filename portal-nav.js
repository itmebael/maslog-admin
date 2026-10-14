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
