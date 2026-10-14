(function () {
  const form = document.getElementById("gcashForm");
  const fields = document.getElementById("gcashFields");
  const name = document.getElementById("gcashName");
  const number = document.getElementById("gcashNumber");
  const fileInput = document.getElementById("gcashQrFile");
  const preview = document.getElementById("gcashQrPreview");
  const empty = document.getElementById("gcashQrEmpty");
  const remove = document.getElementById("gcashQrRemove");
  const status = document.getElementById("gcashStatus");
  const retry = document.getElementById("gcashRetry");
  let qr = "";

  function renderQr() {
    const displayable = /^(https?:\/\/|data:image\/(png|jpe?g|webp);base64,)/i.test(qr);
    preview.hidden = !displayable;
    if (displayable) preview.src = qr;
    else preview.removeAttribute("src");
    empty.hidden = displayable;
    empty.textContent = qr ? "The saved QR image cannot be previewed. Upload a replacement if needed." : "No QR image configured.";
    remove.disabled = !qr;
  }

  preview.addEventListener("error", () => {
    preview.hidden = true;
    empty.hidden = false;
    empty.textContent = "QR image could not be loaded. Upload a replacement if needed.";
  });

  async function load() {
    fields.disabled = true;
    retry.hidden = true;
    status.textContent = "Loading GCash settings...";
    try {
      const settings = await MaslogDB.getGcashSettings();
      name.value = settings.gcashName;
      number.value = settings.gcashNumber;
      qr = settings.gcashQr;
      renderQr();
      fields.disabled = false;
      status.textContent = "";
    } catch (error) {
      status.textContent = "Could not load GCash settings: " + error.message;
      retry.hidden = false;
    }
  }

  fileInput.addEventListener("change", async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 2 * 1024 * 1024) {
      status.textContent = "Choose a PNG, JPG, or WebP image no larger than 2 MB.";
      fileInput.value = "";
      return;
    }
    fields.disabled = true;
    status.textContent = "Reading QR image...";
    try {
      const data = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error("Could not read this image."));
        reader.readAsDataURL(file);
      });
      await new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = resolve;
        image.onerror = () => reject(new Error("This file is not a readable image."));
        image.src = data;
      });
      qr = data;
      renderQr();
      status.textContent = "QR image ready. Save to apply changes.";
    } catch (error) {
      status.textContent = error.message;
    } finally {
      fileInput.value = "";
      fields.disabled = false;
    }
  });

  remove.addEventListener("click", () => {
    qr = "";
    fileInput.value = "";
    renderQr();
    status.textContent = "QR image removed. Save to apply changes.";
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (fields.disabled || !form.reportValidity()) return;
    fields.disabled = true;
    status.textContent = "Saving GCash settings...";
    try {
      await MaslogDB.saveGcashSettings({ gcashName: name.value, gcashNumber: number.value, gcashQr: qr });
      status.textContent = "GCash settings saved for online bookings.";
    } catch (error) {
      status.textContent = "Could not save GCash settings: " + error.message;
    } finally {
      fields.disabled = false;
    }
  });
  retry.addEventListener("click", load);
  load();
})();
