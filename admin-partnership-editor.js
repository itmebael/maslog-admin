(function () {
  let partnerships = [];
  let selectedId = null;
  let draftLogo = "logo.png";

  function money(value) {
    return "₱" + Number(value || 0).toLocaleString("en-PH");
  }

  function escapeHtml(value) {
    return String(value || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function renderList() {
    const list = document.getElementById("partnershipList");
    if (!partnerships.length) {
      list.innerHTML = '<p class="empty-list">No partnerships found. Click “Add Partnership”.</p>';
      return;
    }
    list.innerHTML = partnerships.map((partnership) => `
      <button type="button" class="prop-item${String(partnership.id) === String(selectedId) ? " active" : ""}" data-id="${partnership.id}">
        <img class="partnership-logo" src="${escapeHtml(partnership.logo || "logo.png")}" alt="" />
        <div>
          <strong>${escapeHtml(partnership.name)}</strong>
          <small>${escapeHtml(partnership.description || "No description")}${partnership.available === false ? " · Not available" : ""}</small>
        </div>
        <span class="price">${money(partnership.perHour)} / hr<br>${money(partnership.perDay)} / day</span>
      </button>`).join("");

    list.querySelectorAll(".prop-item").forEach((button) => {
      button.addEventListener("click", () => selectPartnership(button.dataset.id));
    });
  }

  function selectPartnership(id) {
    const partnership = partnerships.find((item) => String(item.id) === String(id));
    if (!partnership) return;
    selectedId = partnership.id;
    document.getElementById("partnershipEditorTitle").textContent = "Edit Partnership";
    document.getElementById("partnershipId").value = partnership.id;
    document.getElementById("partnershipName").value = partnership.name || "";
    document.getElementById("partnershipHourly").value = partnership.perHour || 0;
    document.getElementById("partnershipDaily").value = partnership.perDay || 0;
    document.getElementById("partnershipDescription").value = partnership.description || "";
    document.getElementById("partnershipAvailable").value = partnership.available === false ? "false" : "true";
    draftLogo = partnership.logo || "logo.png";
    document.getElementById("partnershipLogoPreview").src = draftLogo;
    document.getElementById("partnershipLogo").value = "";
    document.getElementById("btnDeletePartnership").style.display = "";
    renderList();
  }

  function resetForm() {
    selectedId = null;
    document.getElementById("partnershipEditorTitle").textContent = "Add Partnership";
    document.getElementById("partnershipForm").reset();
    document.getElementById("partnershipId").value = "";
    document.getElementById("partnershipHourly").value = 0;
    document.getElementById("partnershipDaily").value = 0;
    document.getElementById("partnershipAvailable").value = "true";
    draftLogo = "logo.png";
    document.getElementById("partnershipLogoPreview").src = draftLogo;
    document.getElementById("partnershipLogo").value = "";
    document.getElementById("btnDeletePartnership").style.display = "none";
    renderList();
  }

  async function loadPartnerships() {
    const fees = await MaslogDB.loadStaffFees();
    partnerships = fees.partnerships || [];
    renderList();
    if (partnerships.length) selectPartnership(partnerships[0].id);
    else resetForm();
  }

  document.getElementById("btnNewPartnership").addEventListener("click", resetForm);
  document.getElementById("btnResetPartnership").addEventListener("click", resetForm);
  document.getElementById("partnershipLogo").addEventListener("change", (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 1.2 * 1024 * 1024) {
      showToast("Logo too large (max ~1.2MB)");
      event.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      draftLogo = reader.result;
      document.getElementById("partnershipLogoPreview").src = draftLogo;
    };
    reader.readAsDataURL(file);
  });
  document.getElementById("btnClearPartnershipLogo").addEventListener("click", () => {
    draftLogo = "logo.png";
    document.getElementById("partnershipLogoPreview").src = draftLogo;
    document.getElementById("partnershipLogo").value = "";
  });

  document.getElementById("btnDeletePartnership").addEventListener("click", async () => {
    const id = document.getElementById("partnershipId").value;
    if (!id || String(id).startsWith("new")) return;
    if (!confirm("Delete this partnership?")) return;
    try {
      await MaslogDB.deletePartnership(id);
      partnerships = partnerships.filter((item) => String(item.id) !== String(id));
      resetForm();
      if (partnerships.length) selectPartnership(partnerships[0].id);
      showToast("Partnership deleted");
    } catch (error) {
      showToast(error.message || "Unable to delete partnership");
    }
  });

  document.getElementById("partnershipForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    const button = form.querySelector('[type="submit"]');
    const item = {
      id: document.getElementById("partnershipId").value || "new-" + Date.now(),
      name: document.getElementById("partnershipName").value.trim(),
      perHour: Number(document.getElementById("partnershipHourly").value),
      perDay: Number(document.getElementById("partnershipDaily").value),
      description: document.getElementById("partnershipDescription").value.trim(),
      available: document.getElementById("partnershipAvailable").value === "true",
      logo: draftLogo,
    };
    if (!item.name || !Number.isFinite(item.perHour) || !Number.isFinite(item.perDay) || item.perHour < 0 || item.perDay < 0) return;
    button.disabled = true;
    try {
      const savedId = await MaslogDB.savePartnership(item);
      await loadPartnerships();
      selectPartnership(savedId);
      showToast("Partnership saved for staff and online bookings");
    } catch (error) {
      showToast(error.message || "Could not save partnership");
    } finally {
      button.disabled = false;
    }
  });

  loadPartnerships().catch((error) => {
    document.getElementById("partnershipList").textContent = error.message || "Could not load partnerships. Please reload.";
  });
})();
