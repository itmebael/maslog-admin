(() => {
  if (new URLSearchParams(location.search).get('view') === 'registrations') return;
  if (window.MaslogConfig?.getSession()?.role !== 'admin') return;
  const content = document.querySelector('.main .content');
  if (!content) return;
  document.body.classList.add('account-directory');
  Array.from(content.children).forEach(child => { child.hidden = true; });
  const section = document.createElement('section');
  section.innerHTML = `<div class="card accounts-panel">
    <div class="accounts-heading"><a class="btn btn-primary" href="staff-account.html">＋ Add New Account</a></div>
    <div class="accounts-tabs" role="tablist" aria-label="Account categories"></div>
    <div class="accounts-filters"><input type="search" aria-label="Search accounts" placeholder="Search by name, email, or role…"><select aria-label="Status"><option value="all">All Status</option><option value="active">Active</option><option value="inactive">Inactive</option><option value="pending">Pending</option><option value="suspended">Suspended</option><option value="archived">Archived</option></select></div>
    <div class="accounts-table-wrap"><table class="accounts-table"><thead><tr><th>Name</th><th>Email Address</th><th>Role</th><th>Status</th><th>Last Login</th><th>Actions</th></tr></thead><tbody></tbody></table></div><div class="accounts-footer"><span>Loading accounts…</span><div><button type="button" data-prev aria-label="Previous page">‹</button> <span data-page>1</span> <button type="button" data-next aria-label="Next page">›</button></div></div></div>`;
  content.prepend(section);
  const [search, statusSelect] = section.querySelectorAll('.accounts-filters input, .accounts-filters select');
  const headerSearch = document.querySelector('.hero .search-group input');
  const headerForm = document.querySelector('.hero .search-group');
  const subtitle = document.querySelector('.hero .page-title p');
  if (subtitle) subtitle.textContent = 'Manage all user accounts, staff accounts, and system access.';
  if (headerSearch) {
    headerSearch.placeholder = 'Search accounts...';
    headerSearch.setAttribute('aria-label', 'Search accounts');
    headerSearch.addEventListener('input', () => { search.value = headerSearch.value; page = 1; render(); });
    search.addEventListener('input', () => { headerSearch.value = search.value; });
  }
  headerForm?.addEventListener('submit', event => {
    event.preventDefault();
    search.value = headerSearch?.value || '';
    page = 1;
    render();
  });
  const tabs = section.querySelector('.accounts-tabs'), body = section.querySelector('tbody');
  const info = section.querySelector('.accounts-footer > span');
  let users = [], category = 'all', page = 1;
  const labels = { all:'All Users', staff:'Staff Accounts', admin:'Admin Accounts', client:'Customer Accounts' };
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const roleName = code => ({staff:'Staff',admin:'Admin',client:'Customer'}[code] || code || 'Unassigned');
  function accountStatus(user) {
    const profile = Array.isArray(user.client_profiles) ? user.client_profiles[0] : user.client_profiles;
    if (user.roles?.role_code === 'client' && profile?.review_status === 'pending' && !['inactive','suspended'].includes(user.status)) return 'pending';
    return user.status;
  }
  function render() {
    tabs.replaceChildren();
    for (const [code, label] of Object.entries(labels)) {
      const tab = document.createElement('button');
      tab.type = 'button'; tab.setAttribute('role','tab'); tab.setAttribute('aria-selected', String(code === category));
      tab.textContent = `${label} (${users.filter(u => code === 'all' || u.roles?.role_code === code).length})`;
      tab.onclick = () => { category = code; statusSelect.value = 'all'; page = 1; render(); };
      tabs.append(tab);
    }
    const q = search.value.trim().toLowerCase();
    const filtered = users.filter(u => (category === 'all' || u.roles?.role_code === category) &&
      (statusSelect.value === 'all' || (statusSelect.value === 'archived' ? u.archived : !u.archived && accountStatus(u) === statusSelect.value)) &&
      [u.full_name,u.email,roleName(u.roles?.role_code),u.phone].join(' ').toLowerCase().includes(q));
    const pages = Math.max(1, Math.ceil(filtered.length / 8)); page = Math.min(page, pages);
    const visible = filtered.slice((page - 1) * 8, page * 8);
    body.innerHTML = visible.map(u => {
      const code = u.roles?.role_code || '';
      const initials = String(u.full_name || '?').split(/\s+/).filter(Boolean).slice(0,2).map(n => n[0]).join('').toUpperCase();
      const login = u.last_login_at ? new Date(u.last_login_at).toLocaleString('en-PH',{timeZone:'Asia/Manila',dateStyle:'medium',timeStyle:'short'}) : 'Never logged in';
      const status = u.archived ? 'archived' : accountStatus(u);
      return `<tr><td><div class="account-person"><span class="account-avatar">${escape(initials)}</span><div><strong>${escape(u.full_name || 'Name unavailable')}</strong><small>${escape(u.phone || 'No phone number')}</small></div></div></td><td>${escape(u.email)}</td><td><span class="account-role ${escape(code)}">${escape(roleName(code))}</span></td><td><span class="account-status ${escape(status)}">${escape(status)}</span></td><td>${escape(login)}</td><td><div class="account-actions"><button type="button" data-view="${u.id}">View</button>${code === 'staff' && !u.archived ? `<button type="button" data-edit="${u.id}">Edit</button>` : ''}${u.archived ? '' : `<button type="button" class="account-archive" data-archive="${u.id}" ${String(u.id) === String(MaslogConfig.getSession()?.userId) ? 'disabled title="You cannot archive your own account"' : ''}>Archive</button>`}</div></td></tr>`;
    }).join('') || '<tr><td colspan="6">No accounts match your filters.</td></tr>';
    info.textContent = `Showing ${filtered.length ? (page-1)*8+1 : 0}–${Math.min(page*8,filtered.length)} of ${filtered.length} users`;
    section.querySelector('[data-page]').textContent = `${page} / ${pages}`;
    section.querySelector('[data-prev]').disabled = page === 1;
    section.querySelector('[data-next]').disabled = page === pages;
  }
  const dialog = document.createElement('dialog'); dialog.className = 'account-dialog'; document.body.append(dialog);
  dialog.addEventListener('input', event => {
    const field = event.target;
    if (!field.matches('input[name="firstName"], input[name="middleName"], input[name="lastName"], input[name="full_name"]')) return;
    const start = field.selectionStart, end = field.selectionEnd;
    const value = field.value;
    field.value = value.replace(/\p{N}/gu, '').replace(/(^|\s)(\p{L})/gu, (_, space, letter) => space + letter.toLocaleUpperCase());
    if (start !== null) field.setSelectionRange(
      value.slice(0, start).replace(/\p{N}/gu, '').length,
      value.slice(0, end).replace(/\p{N}/gu, '').length
    );
  });
  const addAccount = section.querySelector('.accounts-heading a');
  addAccount.removeAttribute('href');
  addAccount.setAttribute('role', 'button');
  addAccount.tabIndex = 0;
  addAccount.onclick = openNewAccount;
  addAccount.onkeydown = event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openNewAccount(); } };
  function openNewAccount() {
    dialog.classList.add('account-create-dialog');
    dialog.innerHTML = `<form><header class="account-create-header"><h2>Add New Account</h2><button type="button" data-dismiss aria-label="Close">×</button></header><div class="account-create-body">
      <fieldset><legend>Account Information</legend><div class="account-form-grid">
      <label>First name<input name="firstName" required maxlength="80" autocomplete="given-name"></label>
      <label>Middle name (optional)<input name="middleName" maxlength="80" autocomplete="additional-name"></label>
      <label>Last name<input name="lastName" required maxlength="80" autocomplete="family-name"></label>
      <label>Suffix (optional)<select name="suffix"><option value="">None</option><option>Jr.</option><option>Sr.</option><option>II</option><option>III</option><option>IV</option><option>V</option></select></label><label>Email<input name="email" type="email" required maxlength="150" autocomplete="off"></label>
      <label>Phone<input name="phone" type="tel" inputmode="numeric" required pattern="[0-9]{11}" maxlength="11" placeholder="09XXXXXXXXX"></label>
      <label>Password<input name="password" type="password" required minlength="8" maxlength="8" autocomplete="new-password" placeholder="8 characters"></label>
      <label>Confirm Password<input name="confirmPassword" type="password" required minlength="8" maxlength="8" autocomplete="new-password" placeholder="Re-enter password" aria-describedby="passwordMatchMessage"><small id="passwordMatchMessage" class="password-match-message" aria-live="polite"></small></label>
      </div></fieldset>
      <fieldset><legend>Role &amp; Account Details</legend><div class="account-form-grid two-cols"><label>Role <span>*</span><select name="role" required><option value="">Select role</option><option value="staff">Staff</option><option value="admin">Admin</option><option value="client">Customer</option></select></label><label>Status <span>*</span><select name="status"><option value="active">Active</option><option value="inactive">Inactive</option><option value="pending">Pending</option></select></label></div></fieldset>
      <fieldset><legend>Personal Information</legend><div class="account-form-grid"><label>Gender <span>*</span><select name="gender" required><option value="">Select gender</option><option value="female">Female</option><option value="male">Male</option><option value="other">Other</option><option value="prefer_not_to_say">Prefer not to say</option></select></label><label>Date of Birth <span>*</span><input name="date_of_birth" type="date" required></label><label>Age<input name="age" readonly placeholder="Calculated from birth date"></label></div></fieldset>
      <fieldset><legend>Address Information</legend><div class="account-form-grid"><label>Region <span>*</span><input name="region" required></label><label>Province <span>*</span><input name="province" required maxlength="100" placeholder="Enter province"></label><label>City / Municipality <span>*</span><input name="city_municipality" required maxlength="100" placeholder="Enter city / municipality"></label><label>Barangay <span>*</span><input name="barangay" required maxlength="100" placeholder="Enter barangay"></label></div><div class="account-form-grid two-cols"><label>House No. / Street <span>*</span><input name="street_address" required maxlength="250" placeholder="Enter house number / street"></label><label>ZIP Code <span>*</span><input name="zip_code" required pattern="[0-9]{4}" maxlength="4" inputmode="numeric" placeholder="Enter 4-digit ZIP code"></label></div></fieldset>
      <p data-error role="status"></p><footer><button type="button" data-close>Cancel</button><button class="btn btn-primary" type="submit">Save Account</button></footer></div></form>`;
    dialog.querySelector('[data-dismiss]').onclick = () => dialog.close();
    const passwordInput = dialog.querySelector('[name="password"]');
    const confirmInput = dialog.querySelector('[name="confirmPassword"]');
    const identityFields = Array.from(dialog.querySelectorAll('[name="firstName"], [name="middleName"], [name="lastName"], [name="email"]'));
    const matchMessage = dialog.querySelector('#passwordMatchMessage');
    function validatePasswords() {
      const identity = Object.fromEntries(identityFields.map(field => [field.name, field.value]));
      passwordInput.setCustomValidity(MaslogDB.staffPasswordError(passwordInput.value, false, identity));
      const mismatch = confirmInput.value.length > 0 && passwordInput.value !== confirmInput.value;
      confirmInput.classList.toggle('password-mismatch', mismatch);
      confirmInput.setAttribute('aria-invalid', String(mismatch));
      confirmInput.setCustomValidity(mismatch ? 'Passwords do not match.' : '');
      matchMessage.textContent = mismatch ? 'Passwords do not match.' : '';
    }
    passwordInput.addEventListener('input', validatePasswords);
    confirmInput.addEventListener('input', validatePasswords);
    identityFields.forEach(field => field.addEventListener('input', validatePasswords));
    for (const input of [passwordInput, confirmInput]) {
      const wrapper = document.createElement('div');
      wrapper.className = 'account-password-field';
      input.before(wrapper); wrapper.append(input);
      const toggle = document.createElement('button');
      toggle.type = 'button'; toggle.className = 'account-password-toggle';
      toggle.setAttribute('aria-label', 'Show password');
      toggle.setAttribute('aria-pressed', 'false');
      const renderVisibility = () => {
        const visible = input.type === 'text';
        toggle.setAttribute('aria-label', visible ? 'Hide password' : 'Show password');
        toggle.setAttribute('aria-pressed', String(visible));
        toggle.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>' + (visible ? '' : '<path d="M3 3 21 21"/>') + '</svg>';
      };
      renderVisibility();
      toggle.onclick = (event) => {
        event.preventDefault();
        const visible = input.type === 'password';
        input.type = visible ? 'text' : 'password';
        renderVisibility();
      };
      wrapper.append(toggle);
    }
    for (const name of ['phone','zip_code']) {
      const input = dialog.querySelector('[name="' + name + '"]');
      input.oninput = () => { input.value = input.value.replace(/\D/g, '').slice(0, name === 'phone' ? 11 : 4); };
    }
    setupAddressDropdowns();
    dialog.querySelectorAll('label').forEach(label => {
      if (label.querySelector('input[required]') && !label.querySelector('span')) {
        const star = document.createElement('span'); star.textContent = ' *'; label.insertBefore(star,label.querySelector('input').closest('.account-password-field') || label.querySelector('input'));
      }
    });
    const birthInput = dialog.querySelector('[name="date_of_birth"]');
    const todayKey = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Manila'}).format(new Date());
    birthInput.max = todayKey;
    birthInput.onchange = () => {
      const [year,month,day] = birthInput.value.split('-').map(Number);
      const [nowYear,nowMonth,nowDay] = todayKey.split('-').map(Number);
      dialog.querySelector('[name="age"]').value = year ? nowYear-year-(nowMonth<month || (nowMonth===month && nowDay<day) ? 1 : 0) : '';
    };
    dialog.querySelector('[data-close]').onclick = () => dialog.close();
    dialog.querySelector('form').onsubmit = async event => {
      event.preventDefault();
      const submit = dialog.querySelector('[type="submit"]'); submit.disabled = true;
      const form = new FormData(event.target);
      const payload = Object.fromEntries(form);
      for (const [key, value] of Object.entries(payload)) {
        if (!/password/i.test(key) && typeof value === 'string' && /^n\/a$/i.test(value.trim())) {
          payload[key] = '';
          const field = event.target.elements.namedItem(key);
          if (field) field.value = '';
        }
      }
      try {
        if (!event.target.reportValidity()) return;
        const passwordError = MaslogDB.staffPasswordError(payload.password, true, payload);
        if (passwordError) throw new Error(passwordError);
        if (!/^[0-9]{11}$/.test(payload.phone)) throw new Error('Phone must contain exactly 11 digits.');
        if (payload.password !== payload.confirmPassword) throw new Error('Passwords do not match.');
        if (MaslogConfig.getSession()?.role !== 'admin') throw new Error('Sign in as an administrator to create accounts.');
        const profileDetails = Object.fromEntries(['suffix','region','gender','date_of_birth','province','city_municipality','barangay','street_address','zip_code'].map(key => [key,String(payload[key] || '').trim()]));
        for (const key of ['region','province','city_municipality','barangay']) {
          const select = dialog.querySelector(`[name="${key}"]`);
          if (!select.value || select.disabled) throw new Error('Select your province, city / municipality, and barangay.');
          profileDetails[key] = select.selectedOptions[0].textContent;
        }
        if (!profileDetails.date_of_birth || profileDetails.date_of_birth > todayKey) throw new Error('Choose a valid birth date.');
        // Confirm the migration exists before creating an account.
        const {error:schemaError} = await MaslogConfig.getClient().from('users').select(Object.keys(profileDetails).join(',')).limit(0);
        if (schemaError) throw new Error('Run sql/user-account-details.sql in Supabase before saving these fields.');
        let id;
        if (payload.role === 'client') {
          const names = [payload.firstName, payload.middleName, payload.lastName].map(value => value.trim());
          if (names.some((name, index) => (index !== 1 || name) && !/^[\p{L}][\p{L}\p{M} ]{0,79}$/u.test(name))) throw new Error('Names must contain letters and spaces only.');
          const {data:role,error:roleError} = await MaslogConfig.getClient().from('roles').select('id').eq('role_code','client').single();
          if (roleError) throw roleError;
          const {data,error} = await MaslogConfig.getClient().from('users').insert({role_id:role.id,first_name:names[0],middle_name:names[1] || null,last_name:names[2],full_name:[...names,payload.suffix].filter(Boolean).join(' '),email:payload.email.trim().toLowerCase(),phone:payload.phone,password_hash:await MaslogConfig.sha256(payload.password),status:payload.status,...profileDetails}).select('id').single();
          if(error) throw error; id=data.id;
        } else {
          id = await MaslogDB.saveStaffAccount({...payload,profileDetails,role:payload.role === 'admin' ? 'Admin' : 'Staff',status:payload.status === 'active' ? 'Active' : payload.status === 'pending' ? 'Pending' : 'Inactive'});
        }
        const {data:user,error} = await MaslogConfig.getClient().from('users').select('id, full_name, email, phone, status, last_login_at, roles(role_code), client_profiles!client_profiles_user_id_fkey(review_status)').eq('id',id).single();
        if(error) throw new Error('Account created, but the list could not refresh. Reload the page before trying again.');
        users.push(user); category=payload.role; statusSelect.value='all'; search.value=''; if (headerSearch) headerSearch.value=''; page=Math.ceil(users.filter(u=>u.roles?.role_code===category).length/8);
        dialog.close(); render();
      } catch(error) { dialog.querySelector('[data-error]').textContent = error.code === '23505' ? 'An account with this email already exists.' : error.message; }
      finally { submit.disabled=false; }
    };
    dialog.showModal();
  }
  function setupAddressDropdowns() {
    const selectors = {};
    for (const name of ['region','province','city_municipality','barangay']) {
      const input = dialog.querySelector(`[name="${name}"]`);
      const select = document.createElement('select'); select.name = name; select.required = true;
      input.replaceWith(select); selectors[name] = select;
    }
    const {region,province,city_municipality:city,barangay} = selectors;
    const regionNumbers = {
      '01': 'I', '02': 'II', '03': 'III', '04': 'IV-A', '05': 'V',
      '06': 'VI', '07': 'VII', '08': 'VIII', '09': 'IX', '10': 'X',
      '11': 'XI', '12': 'XII', '16': 'XIII', '17': 'IV-B', '18': 'NIR'
    };
    function regionLabel(row) {
      const number = regionNumbers[String(row.code).slice(0, 2)];
      return number ? `Region ${number} — ${row.name}` : row.name;
    }
    function reset(select, label) { select.replaceChildren(new Option(label,'')); select.disabled = true; }
    reset(city,'Select province first'); reset(barangay,'Select city / municipality first');
    reset(province,'Select region first');
    const zip = dialog.querySelector('[name="zip_code"]');
    const normalize = value => value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\([^)]*\)/g,'').replace(/\bcity of\b|\bcity\b/g,'').replace(/[^a-z0-9]/g,'');
    // ZIP dataset: karltanjuan/philippine_location; see philippine-zip-LICENSE.txt.
    const zipData = Promise.all(['philippine-zip-codes.json','philippine-zip-provinces.json','philippine-postal-areas.json','philippine-official-zip-codes.json'].map(url => fetch(url).then(r => { if (!r.ok) throw Error(); return r.json(); }).catch(() => [])));
    function provinceKey(value) {
      const key = normalize(value);
      return ({ compostelavalley:'davaodeoro', northcotabato:'cotabato',
        maguindanaodelnorte:'maguindanao', maguindanaodelsur:'maguindanao' })[key] || key;
    }
    let regionRequest = 0, provinceRequest = 0, cityRequest = 0;
    region.onchange = () => {
      const request = ++regionRequest; ++provinceRequest; ++cityRequest; zip.value = '';
      reset(province,'Select region first'); reset(city,'Select province first'); reset(barangay,'Select city / municipality first');
      if(region.value.startsWith('13')) {
        province.replaceChildren(new Option('Metro Manila','metro-manila')); province.disabled = false;
        load(city,'regions/'+region.value+'/cities-municipalities/','Select city / municipality',()=>request===regionRequest);
      } else if(region.value) load(province,'regions/'+region.value+'/provinces/','Select province',()=>request===regionRequest);
    };
    async function load(select,path,label,isCurrent = () => true) {
      reset(select,'Loading…');
      try {
        const response = await fetch(`https://psgc.gitlab.io/api/${path}`, {signal:AbortSignal.timeout(15000)});
        if(!response.ok) throw new Error('Address list unavailable');
        const rows = await response.json();
        if(!isCurrent() || !select.isConnected) return;
        if(!Array.isArray(rows) || !rows.length) throw new Error('No locations available');
        select.replaceChildren(new Option(label,''), ...rows.sort((a,b)=>select === region ? a.code.localeCompare(b.code) : a.name.localeCompare(b.name)).map(row=>new Option(select === region ? regionLabel(row) : row.name,row.code)));
        select.disabled = false;
      } catch(error) {
        if(!isCurrent() || !select.isConnected) return;
        reset(select,'Could not load locations');
        const message = dialog.querySelector('[data-error]');
        message.textContent = 'Address choices could not load. Check your connection and reopen the form to retry.';
      }
    }
    province.onchange = () => {
      const request = ++provinceRequest; ++cityRequest; zip.value = '';
      reset(city,'Select province first'); reset(barangay,'Select city / municipality first');
      if(province.value === 'metro-manila') load(city,'regions/'+region.value+'/cities-municipalities/','Select city / municipality',()=>request===provinceRequest);
      else if(province.value) load(city,`provinces/${province.value}/cities-municipalities/`,'Select city / municipality',()=>request===provinceRequest);
    };
    city.onchange = () => {
      const request = ++cityRequest; zip.value = '';
      reset(barangay,'Select city / municipality first');
      if(city.value) load(barangay,`cities-municipalities/${city.value}/barangays/`,'Select barangay',()=>request===cityRequest);
    };
    async function updateZipCode() {
      const selected = city.value, request = cityRequest;
      if (!selected) return;
      const data = await zipData;
      if (!data || request !== cityRequest || city.value !== selected || !city.isConnected) return;
      const [cities,provinces,postalAreas,officialRows] = data;
      const barangayName = barangay.disabled ? '' : normalize(barangay.selectedOptions[0]?.textContent || '');
      const cityName = normalize(city.selectedOptions[0].textContent);
      const selectedProvince = provinceKey(province.selectedOptions[0]?.textContent || '');
      const officialMatches = officialRows.filter(row => provinceKey(row.province) === selectedProvince && normalize(row.city) === cityName);
      const officialCodes = [...new Set(officialMatches.map(row => row.zip))];
      if (officialCodes.length === 1) {
        zip.value = officialCodes[0];
        zip.placeholder = '4-digit ZIP code';
        return;
      }
      // NCR postal areas are grouped by city rather than by Metro Manila.
      if (region.value.startsWith('13') && cityName === 'pateros') {
        zip.value = ['santaana','staana'].includes(barangayName) ? '1621' : '1620';
        zip.placeholder = '4-digit ZIP code';
        return;
      }
      const provinceRow = provinces.find(row => provinceKey(row.name) === selectedProvince);
      const matches = cities.filter(row => row.province === provinceRow?.key && normalize(row.name) === cityName && /^\d{4}$/.test(row.zipcode || ''));
      const provinceNames = [province.selectedOptions[0].textContent, ...provinces.filter(row => provinceKey(row.name) === selectedProvince).map(row => row.name)];
      const areaNames = provinceNames.map(name => normalize('PH ' + name + ' ' + city.selectedOptions[0].textContent));
      const cityAreaName = normalize('PH ' + city.selectedOptions[0].textContent);
      const barangayAreaName = cityAreaName + barangayName;
      const localMatches = region.value.startsWith('13') && barangayName
        ? postalAreas.filter(row => normalize(row.area) === barangayAreaName && /^\d{4}$/.test(row.zip)) : [];
      const areaMatches = localMatches.length ? localMatches : postalAreas.filter(row =>
        (areaNames.includes(normalize(row.area)) || (region.value.startsWith('13') && normalize(row.area) === cityAreaName)) && /^\d{4}$/.test(row.zip));
      const codes = [...new Set([...matches.map(row => row.zipcode), ...areaMatches.map(row => row.zip)])];
      zip.value = codes.length === 1 ? codes[0] : '';
      zip.placeholder = codes.length === 1 ? '4-digit ZIP code' : 'No unique ZIP found — enter manually';
    }
    city.addEventListener('change', updateZipCode);
    barangay.addEventListener('change', updateZipCode);
    load(region,'regions/','Select region');
  }
  function openAccount(id, editing) {
    dialog.classList.remove('account-create-dialog');
    const user = users.find(u => String(u.id) === id); if (!user) return;
    if (editing && user.roles?.role_code !== 'staff') return;
    if (!editing && user.roles?.role_code === 'client') {
      openRegistration(user);
      return;
    }
    dialog.innerHTML = `<form><h2>${editing ? 'Edit Account' : 'Account Details'}</h2><p>${escape(roleName(user.roles?.role_code))} · User ID ${user.id}</p><label>Name<input name="full_name" required maxlength="150" value="${escape(user.full_name)}"></label><label>Email<input name="email" type="email" required value="${escape(user.email)}"></label><label>Phone<input name="phone" value="${escape(user.phone)}"></label><label>Status<select name="status">${['active','inactive','pending','suspended'].map(s => `<option ${s===user.status?'selected':''}>${s}</option>`).join('')}</select></label><p data-error role="status"></p><footer>${user.roles?.role_code==='client'?'<a href="user-management.html?view=registrations">Review registration</a>':''}<button type="button" data-close>Close</button>${editing?'<button class="btn btn-primary" type="submit">Save Changes</button>':''}</footer></form>`;
    const phoneField = dialog.querySelector('[name="phone"]');
    phoneField.type = 'tel';
    phoneField.inputMode = 'numeric';
    const registrationLink = dialog.querySelector('a');
    if (registrationLink) registrationLink.onclick = event => {
      event.preventDefault();
      dialog.close();
      openRegistration(user);
    };
    if (!editing) dialog.querySelectorAll('input,select').forEach(field => { field.disabled = true; });
    dialog.querySelector('[data-close]').onclick = () => dialog.close();
    dialog.querySelector('form').onsubmit = async event => {
      event.preventDefault(); if (!editing) return;
      const submit = dialog.querySelector('[type="submit"]'); submit.disabled = true;
      try {
        const form = new FormData(event.target);
        const updates = {full_name:String(form.get('full_name')).trim(),email:String(form.get('email')).trim().toLowerCase(),phone:String(form.get('phone')).trim(),status:form.get('status')};
        if (String(user.id) === String(MaslogConfig.getSession()?.userId) && updates.status !== 'active') throw new Error('Keep your own admin account active.');
        const {error} = await MaslogConfig.getClient().from('users').update(updates).eq('id',user.id);
        if (error) throw error;
        Object.assign(user,updates); dialog.close(); render();
      } catch(error) { dialog.querySelector('[data-error]').textContent = error.message; }
      finally { submit.disabled = false; }
    };
    dialog.showModal();
  }
  function openRegistration(user) {
    const popup = document.createElement('dialog');
    popup.className = 'registration-dialog';
    const header = document.createElement('header');
    const title = document.createElement('h2');
    title.textContent = 'Account Details';
    const close = document.createElement('button');
    close.type = 'button'; close.textContent = '×'; close.setAttribute('aria-label','Close registration');
    close.onclick = () => popup.close();
    header.append(title, close);
    const frame = document.createElement('iframe');
    frame.title = 'Customer registration and verification';
    frame.src = `user-management.html?view=registrations&userId=${encodeURIComponent(user.id)}&popup=1`;
    popup.append(header, frame);
    popup.addEventListener('close', () => popup.remove());
    document.body.append(popup);
    popup.showModal();
  }
  async function archiveAccount(id, button) {
    const user = users.find(user => String(user.id) === id);
    if (!user || button.disabled) return;
    if (String(user.id) === String(MaslogConfig.getSession()?.userId)) return;
    if (!confirm(`Archive the account for ${user.full_name || user.email}? The account will remain available in the directory with Archived status.`)) return;
    button.disabled = true;
    try {
      await MaslogDB.archiveStaffAccount(user.id);
      user.archived = true;
      user.status = 'inactive';
      render();
    } catch (error) {
      info.textContent = error.message || 'Could not archive the account.';
      button.disabled = false;
    }
  }
  body.onclick = event => {
    const button = event.target.closest('button');
    if (button?.dataset.view) openAccount(button.dataset.view,false);
    if (button?.dataset.edit) openAccount(button.dataset.edit,true);
    if (button?.dataset.archive) archiveAccount(button.dataset.archive,button);
  };
  [search,statusSelect].forEach(field => field.addEventListener(field===search?'input':'change', () => {page=1;render();}));
  section.querySelector('[data-prev]').onclick = () => {page--;render();};
  section.querySelector('[data-next]').onclick = () => {page++;render();};
  (async () => {
    try {
      while (true) {
      const {data,error} = await MaslogConfig.getClient().from('users').select('id, full_name, email, phone, status, last_login_at, roles(role_code), client_profiles!client_profiles_user_id_fkey(review_status), staff_account_archives!staff_account_archives_user_id_fkey(user_id)').order('id').range(users.length,users.length+499);
        if(error) throw error; if(!data?.length) break; users.push(...data.map(user => ({...user, archived: Array.isArray(user.staff_account_archives) ? user.staff_account_archives.length > 0 : Boolean(user.staff_account_archives)})));
      }
      render();
    } catch(error) {info.textContent=error.message || 'Could not load accounts.';}
  })();
})();
