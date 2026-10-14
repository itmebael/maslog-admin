(() => {
  if (!document.documentElement.classList.contains('registration-popup')) return;
  const detail = document.getElementById('detailBody');
  const name = document.getElementById('detailName');
  const summary = document.createElement('div'); summary.className='registration-summary';
  summary.innerHTML='<div class="registration-avatar"></div><div><h3></h3><p data-email></p><p data-date></p></div><span class="registration-status"></span>';
  const tabs = document.createElement('div'); tabs.className='registration-tabs'; tabs.setAttribute('role','tablist');
  const personal = document.createElement('section'); personal.className='registration-personal'; personal.hidden=true;
  const bookings = document.createElement('section'); bookings.className='registration-bookings'; bookings.hidden=true;
  const photos=detail.querySelector('.detail-grid'), checks=detail.querySelector('.check-row');
  const meta=detail.querySelector('.meta-list');
  name.hidden=true;
  detail.prepend(summary,tabs);
  detail.insertBefore(personal,photos); detail.insertBefore(bookings,photos);
  for (const [label, section] of [['Personal Information',personal],['ID / Selfie',photos],['Booking Info',bookings]]) {
    const button=document.createElement('button'); button.type='button'; button.textContent=label; button.setAttribute('role','tab');
    button.onclick=()=>{
      personal.hidden=section!==personal; bookings.hidden=section!==bookings; photos.hidden=section!==photos; checks.hidden=section!==photos; meta.hidden=section!==photos;
      tabs.querySelectorAll('button').forEach(tab=>tab.setAttribute('aria-selected',String(tab===button)));
    };
    tabs.append(button);
  }
  tabs.children[1].click();
  photos.prepend(document.getElementById('dValidId').closest('.photo-card'));
  const actions=detail.querySelector('.detail-actions');
  actions.prepend(document.getElementById('btnApprove'));
  const refresh=()=>{
    summary.querySelector('h3').textContent=name.textContent;
    summary.querySelector('.registration-avatar').textContent=name.textContent.trim().split(/\s+/).slice(0,2).map(n=>n[0]).join('').toUpperCase();
    summary.querySelector('[data-email]').textContent=document.getElementById('dEmail').textContent;
    summary.querySelector('[data-date]').textContent='Registered '+document.getElementById('dSubmitted').textContent;
    const status=document.getElementById('dStatus').textContent;
    summary.querySelector('.registration-status').textContent=status==='pending'?'Pending Approval':status;
  };
  new MutationObserver(refresh).observe(meta,{childList:true,subtree:true,characterData:true});
  refresh();
  const id=new URLSearchParams(location.search).get('userId');
  const row=(label,value)=>{const p=document.createElement('p');const span=document.createElement('span');span.textContent=label;const strong=document.createElement('strong');strong.textContent=value||'Not provided';p.append(span,strong);return p;};
  personal.textContent='Loading personal information…';bookings.textContent='Loading bookings…';
  (async()=>{
    try{
      const {data,error}=await MaslogConfig.getClient().from('users').select('full_name, email, phone, gender, date_of_birth, province, city_municipality, barangay, street_address, zip_code').eq('id',id).single();
      if(error)throw error;
      personal.replaceChildren(...[['Name',data.full_name],['Email',data.email],['Gender',data.gender],['Date of Birth',data.date_of_birth],['Province',data.province],['City / Municipality',data.city_municipality],['Barangay',data.barangay],['House / Street',data.street_address],['ZIP Code',data.zip_code],['Contact Number',data.phone]].map(([label,value])=>row(label,value)));
    }catch(error){personal.textContent='Personal information could not load. Run the user-account-details SQL migration if needed.';}
    try{
      const {data,error}=await MaslogConfig.getClient().from('bookings').select('booking_code, booking_date, property_name, booking_status').eq('client_user_id',id).order('created_at',{ascending:false});
      if(error)throw error;
      bookings.replaceChildren(...(data||[]).map(booking=>row(booking.booking_code,`${booking.booking_date} · ${booking.property_name||'Entrance'} · ${booking.booking_status}`)));
      if(!data?.length)bookings.textContent='No bookings recorded for this customer.';
    }catch(error){bookings.textContent='Bookings could not load.';}
  })();
})();
