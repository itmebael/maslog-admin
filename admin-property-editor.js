(function () {
    const DEFAULT_IMG = "backg.png";
    let state = { properties: [] };
    let selectedId = null;
    let filterType = "all";
    let draftPics = ["", "", "", "", ""];
    async function reloadProperties() {
      const fees = await MaslogDB.loadStaffFees();
      state.properties = fees.properties;
      renderList();
    }
    function money(n) {
      return "₱" + Number(n || 0).toLocaleString("en-PH");
    }
    function uid() {
      return "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    }
    function readFileAsDataURL(file) {
      return new Promise((resolve, reject) => {
        if (!file) return resolve("");
        if (file.size > 1.2 * 1024 * 1024) {
          showToast("Image too large (max ~1.2MB)");
          return reject(new Error("too large"));
        }
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
    }
    function setPicSlot(i, src) {
      const slot = document.querySelector(`.pic-slot[data-i="${i}"]`);
      if (!slot) return;
      const img = slot.querySelector("img");
      const empty = slot.querySelector(".empty");
      draftPics[i] = src || "";
      if (src) {
        img.src = src;
        img.hidden = false;
        empty.style.display = "none";
        slot.classList.add("has-img");
      } else {
        img.removeAttribute("src");
        img.hidden = true;
        empty.style.display = "";
        slot.classList.remove("has-img");
      }
    }
    function renderList() {
      const q = (document.getElementById("feeSearch").value || "").trim().toLowerCase();
      const list = document.getElementById("propList");
      const items = state.properties.filter((p) => {
        const typeOk = filterType === "all" || p.type === filterType;
        const qOk =
          !q ||
          p.name.toLowerCase().includes(q) ||
          p.type.toLowerCase().includes(q) ||
          (p.description || "").toLowerCase().includes(q);
        return typeOk && qOk;
      });

      if (!items.length) {
        list.innerHTML = '<p class="empty-list">No properties found. Click “Add Property”.</p>';
        return;
      }

      list.innerHTML = items
        .map((p) => {
          const thumb = (p.pictures || []).find(Boolean) || DEFAULT_IMG;
          const active = p.id === selectedId ? " active" : "";
          return `
            <button type="button" class="prop-item${active}" data-id="${p.id}">
              <img src="${thumb}" alt="" />
              <div>
                <span class="type-tag ${p.type}">${p.type}</span>
                <strong>${escapeHtml(p.name)}</strong>
                <small>${escapeHtml(p.description || "No description")}${p.available === false ? " · Not available" : ""}</small>
              </div>
              <span class="price">${money(p.price)}</span>
            </button>`;
        })
        .join("");

      list.querySelectorAll(".prop-item").forEach((btn) => {
        btn.addEventListener("click", () => selectProperty(btn.dataset.id));
      });
    }
    function escapeHtml(str) {
      return String(str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
    }
    function selectProperty(id) {
      selectedId = id;
      const p = state.properties.find((x) => x.id === id);
      if (!p) return;
      document.getElementById("editorTitle").textContent = "Edit Property";
      document.getElementById("propId").value = p.id;
      document.getElementById("propType").value = p.type;
      document.getElementById("propName").value = p.name;
      document.getElementById("propPrice").value = p.price;
      document.getElementById("propDesc").value = p.description || "";
      document.getElementById("propAvailable").value = p.available === false ? "false" : "true";
      const pics = [...(p.pictures || []), "", "", "", "", ""].slice(0, 5);
      pics.forEach((src, i) => setPicSlot(i, src));
      document.getElementById("btnDeleteProp").style.display = "";
      renderList();
    }
    function resetForm(isNew) {
      selectedId = null;
      document.getElementById("editorTitle").textContent = isNew ? "Add Property" : "Add / Edit Property";
      document.getElementById("propForm").reset();
      document.getElementById("propId").value = "";
      document.getElementById("propType").value = "cottage";
      for (let i = 0; i < 5; i++) setPicSlot(i, "");
      document.getElementById("btnDeleteProp").style.display = isNew ? "none" : "";
      renderList();
    }
    // Type filter
    document.querySelectorAll("#typeFilter button").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("#typeFilter button").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        filterType = btn.dataset.type;
        renderList();
      });
    });

    document.getElementById("feeSearch").addEventListener("input", renderList);

    document.getElementById("btnNewProp").addEventListener("click", () => resetForm(true));
    document.getElementById("btnResetProp").addEventListener("click", () => resetForm(true));

    document.getElementById("btnDeleteProp").addEventListener("click", async () => {
      const id = document.getElementById("propId").value;
      if (!id) return;
      if (!confirm("Delete this property?")) return;
      try {
        let result = { status: "deleted" };
        if (window.MaslogDB?.deleteStaffProperty && !String(id).startsWith("p")) {
          result = await MaslogDB.deleteStaffProperty(id);
        }
        if (result.status === "paused") {
          state.properties = state.properties.map((p) => p.id === id ? { ...p, available: false } : p);
        } else {
          state.properties = state.properties.filter((p) => p.id !== id);
        }
        resetForm(true);
        if (state.properties[0]) selectProperty(state.properties[0].id);
        showToast(result.status === "paused"
          ? "Property is linked to transaction history and was paused instead of deleted."
          : "Property deleted");
      } catch (err) {
        console.error(err);
        showToast(err?.message || "Unable to delete property");
      }
    });

    // Picture slots
    document.querySelectorAll(".pic-slot").forEach((slot) => {
      const i = +slot.dataset.i;
      slot.querySelector('input[type="file"]').addEventListener("change", async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
          const data = await readFileAsDataURL(file);
          setPicSlot(i, data);
        } catch { /* toast already shown */ }
        e.target.value = "";
      });
      slot.querySelector(".clear-pic").addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        setPicSlot(i, "");
      });
    });


    document.getElementById("propForm").addEventListener("submit", async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const button = form.querySelector('[type="submit"]');
      if (button.disabled || !form.reportValidity()) return;
      const item = {
        id: document.getElementById("propId").value || uid(),
        type: document.getElementById("propType").value,
        name: document.getElementById("propName").value.trim(),
        price: Number(document.getElementById("propPrice").value),
        description: document.getElementById("propDesc").value.trim(),
        available: document.getElementById("propAvailable").value === "true",
        pictures: [...draftPics],
      };
      if (!item.name || !Number.isFinite(item.price) || item.price < 0) return;
      button.disabled = true;
      try {
        const savedId = await MaslogDB.saveStaffProperty(item);
        document.getElementById("propId").value = savedId;
        await reloadProperties();
        selectProperty(String(savedId));
        showToast("Property saved for staff and online bookings");
      } catch (error) {
        showToast(error.message || "Could not save property");
      } finally { button.disabled = false; }
    });
    resetForm(true);
    reloadProperties().then(() => {
      if (state.properties[0]) selectProperty(state.properties[0].id);
    }).catch(error => {
      document.getElementById("propList").textContent = error.message || "Could not load properties. Please reload.";
    });
})();
