(() => {
  const style = document.createElement('style');
  style.textContent = `
    .rejection-dialog { box-sizing:border-box; margin:auto; width:min(460px,calc(100vw - 32px)); max-height:calc(100dvh - 32px); overflow:auto; padding:24px; border:1px solid #e1e7e5; border-radius:16px; background:#fff; color:#234c45; box-shadow:0 24px 70px #002d3433; font-family:inherit; }
    .rejection-dialog::backdrop { background:#002d3473; }
    .rejection-dialog h2 { margin:0 0 10px; font-size:22px; }
    .rejection-dialog p { margin:0 0 20px; font-size:14px; line-height:1.5; }
    .rejection-dialog label { display:block; margin-bottom:8px; font-size:14px; font-weight:600; }
    .rejection-dialog textarea { box-sizing:border-box; width:100%; min-height:120px; max-height:240px; resize:vertical; padding:12px; border:1px solid #bdcfca; border-radius:8px; font:inherit; font-size:14px; }
    .rejection-dialog footer { display:flex; flex-wrap:wrap; justify-content:flex-end; gap:10px; margin-top:20px; }
    .rejection-dialog button { padding:11px 18px; border:1px solid #dce8e3; border-radius:8px; background:#f5f8f6; color:#234c45; font:inherit; cursor:pointer; }
    .rejection-dialog button[type=submit] { background:#d92d43; border-color:#d92d43; color:white; }
    .rejection-dialog :focus-visible { outline:2px solid #087e52; outline-offset:3px; }
  `;
  document.head.append(style);
  let active = false;
  window.requestRejectionReason = function (title) {
    if (active) return Promise.resolve(null);
    active = true;
    return new Promise(resolve => {
      const previousFocus = document.activeElement;
      const dialog = document.createElement('dialog');
      dialog.className = 'rejection-dialog';
      dialog.setAttribute('aria-labelledby', 'rejection-title');
      dialog.setAttribute('aria-describedby', 'rejection-description');
      dialog.innerHTML = `<form><h2 id="rejection-title"></h2><p id="rejection-description">Please provide a reason before confirming this rejection.</p><label for="rejection-reason">Reason for rejection</label><textarea id="rejection-reason" maxlength="500" required placeholder="Enter the reason…"></textarea><footer><button type="button">Cancel</button><button type="submit">Confirm rejection</button></footer></form>`;
      dialog.querySelector('h2').textContent = title;
      const field = dialog.querySelector('textarea');
      const finish = value => {
        dialog.close();
        dialog.remove();
        active = false;
        previousFocus?.focus();
        resolve(value);
      };
      dialog.querySelector('button[type=button]').onclick = () => finish(null);
      dialog.addEventListener('cancel', event => { event.preventDefault(); finish(null); });
      field.oninput = () => field.setCustomValidity('');
      dialog.querySelector('form').onsubmit = event => {
        event.preventDefault();
        if (!field.value.trim()) {
          field.setCustomValidity('Please enter a reason for rejection.');
          field.reportValidity();
          return;
        }
        finish(field.value.trim());
      };
      document.body.append(dialog);
      dialog.showModal();
      field.focus();
    });
  };
})();
