(function () {
  const rows = document.getElementById("logRows");
  const status = document.getElementById("logStatus");
  const more = document.getElementById("moreLogs");
  const refresh = document.getElementById("refreshLogs");
  const search = document.getElementById("logSearch");
  const date = document.getElementById("logDate");
  let logs = [];
  let busy = false;
  const dayFormat = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit" });
  function day(value) {
    const parts = Object.fromEntries(dayFormat.formatToParts(new Date(value)).map(p => [p.type, p.value]));
    return `${parts.year}-${parts.month}-${parts.day}`;
  }
  const fieldNames = { last_login_at: "last login time", password_hash: "password", full_name: "name", first_name: "first name", middle_name: "middle name", last_name: "last name", email: "email address", phone: "phone number", role_id: "account role", status: "account status", created_at: "date created", updated_at: "last updated" };
  const tableNames = { users: "User account", staff_profiles: "Staff profile", staff_account_archives: "Staff account archive", client_profiles: "Customer profile", bookings: "Booking", walk_in_transactions: "Walk-in transaction", qr_verifications: "QR verification", booking_feedback: "Feedback", admin_entrance_fees: "Entrance fee", admin_cottages: "Cottage", system_settings: "System settings", staff_properties: "Staff property", gcash_settings: "GCash settings", booking_settings: "Booking settings", unavailable_dates: "Unavailable date" };
  function readableDetails(log) {
    const details = String(log.details || "").trim();
    if (!details) return "No additional details.";
    const match = details.match(/Changed fields:\s*(.+)$/i);
    if (match) return `Updated ${match[1].split(/,\s*/).map(field => fieldNames[field] || field.replace(/_/g, " ")).join(", ")}.`;
    return details.replace(/\b(INSERT|UPDATE|DELETE)\b/g, action => ({ INSERT: "Added", UPDATE: "Updated", DELETE: "Deleted" })[action]).replace(/\s*#\d+/g, "").replace(/\s*\|\s*/g, ". ").replace(/_/g, " ");
  }
  function readableRecord(log) {
    if (!log.table_name) return "—";
    const label = tableNames[log.table_name] || log.table_name.replace(/_/g, " ").replace(/\b\w/g, letter => letter.toUpperCase());
    if (log.table_name === "users") return log.record_name || `User account (ID ${log.record_id})`;
    return `${label}${log.record_id ? `ID ${log.record_id}` : ""}`;
  }
  function render() {
    const query = search.value.trim().toLowerCase();
    const filtered = logs.filter(log => (!date.value || day(log.created_at) === date.value) &&
      [log.action, log.action.replace(/_/g, " "), log.users?.full_name, log.user_id, log.table_name, log.record_id, log.details].join(" ").toLowerCase().includes(query));
    rows.replaceChildren();
    filtered.forEach(log => {
      const tr = document.createElement("tr");
      const values = [new Date(log.created_at).toLocaleString("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "short" }),
        log.users?.full_name || (log.user_id ? `User ID ${log.user_id}` : "System (user removed)"),
        log.action.replace(/_/g, " ").replace(/\b\w/g, letter => letter.toUpperCase()),
        readableRecord(log), readableDetails(log)];
      values.forEach(value => {
        const td = document.createElement("td");
        td.textContent = value;
        td.className = "log-cell";
        tr.appendChild(td);
      });
      rows.appendChild(tr);
    });
    status.textContent = "";
    status.hidden = true;
    if (!filtered.length) {
      const td = document.createElement("td");
      td.colSpan = 5;
      td.textContent = logs.length ? "No activity matches these filters. Try changing your search or filters." : "No activity has been recorded yet.";
      const tr = document.createElement("tr");
      tr.appendChild(td);
      rows.appendChild(tr);
    }
  }
  async function load(reset) {
    if (busy || window.MaslogConfig?.getSession()?.role !== "admin") return;
    busy = true;
    refresh.disabled = more.disabled = true;
    status.hidden = false;
    status.textContent = "Loading logs...";
    try {
      const batch = await MaslogDB.fetchSystemLogs(reset ? 0 : logs.length);
      logs = reset ? batch : logs.concat(batch);
      more.hidden = batch.length < 100;
      render();
    } catch (error) {
      status.textContent = `Could not load system logs: ${error.message || "Please try again."}`;
    } finally {
      busy = false;
      refresh.disabled = more.disabled = false;
    }
  }
  search.addEventListener("input", render);
  date.addEventListener("change", render);
  refresh.addEventListener("click", () => load(true));
  more.addEventListener("click", () => load(false));
  load(true);
})();








