(function () {
  const form = document.getElementById("adminPasswordForm");
  const button = document.getElementById("adminPasswordSave");
  const status = document.getElementById("adminPasswordStatus");
  const passwordControls = [];
  form.querySelectorAll('input[type="password"]').forEach(input => {
    const control = document.createElement("div");
    control.className = "admin-password-control";
    input.before(control);
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "admin-password-toggle";
    toggle.setAttribute("aria-controls", input.id);
    const label = form.querySelector(`label[for="${input.id}"]`).textContent.toLowerCase();
    toggle.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="2.5"/><path class="eye-slash" d="M3 3l18 18"/></svg>';
    function setVisible(visible) {
      input.type = visible ? "text" : "password";
      toggle.setAttribute("aria-label", `${visible ? "Hide" : "Show"} ${label}`);
      toggle.setAttribute("aria-pressed", String(visible));
      toggle.querySelector(".eye-slash").toggleAttribute("hidden", visible);
    }
    setVisible(false);
    toggle.addEventListener("click", () => setVisible(input.type === "password"));
    control.append(input, toggle);
    passwordControls.push(setVisible);
  });
  form.addEventListener("reset", () => passwordControls.forEach(setVisible => setVisible(false)));
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (button.disabled) return;
    const current = document.getElementById("adminCurrentPassword").value;
    const password = document.getElementById("adminNewPassword").value;
    const confirmation = document.getElementById("adminConfirmPassword").value;
    if (!/^(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9])(?=.*[^A-Za-z0-9\s]).{12,}$/s.test(password)) {
      status.textContent = "Use at least 12 characters with uppercase and lowercase letters, a number, and a symbol.";
      return;
    }
    if (password !== confirmation) { status.textContent = "New passwords do not match."; return; }
    if (password === current) { status.textContent = "Choose a different new password."; return; }
    button.disabled = true;
    status.textContent = "Saving password…";
    try {
      await MaslogDB.changeAdminPassword(current, password);
      form.reset();
      status.textContent = "Password changed. Redirecting to sign in…";
      location.replace("index.html");
    } catch (error) {
      status.textContent = error.message || "Unable to change password.";
      button.disabled = false;
    }
  });
})();
