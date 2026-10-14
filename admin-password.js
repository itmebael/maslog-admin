(function () {
  const form = document.getElementById("adminPasswordForm");
  const button = document.getElementById("adminPasswordSave");
  const status = document.getElementById("adminPasswordStatus");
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
