/* ============ BOB & CO — Front App (Detailed Booking) ============ */
let BARBERS = [], SERVICES = [], COFFEE = [], SETTINGS = {};
const state = { services: new Set(), barber: null, date: null, slot: null };

const AR_D = ["٠","١","٢","٣","٤","٥","٦","٧","٨","٩"];
const arNum = s => String(s).replace(/[0-9]/g, d => AR_D[d]);

const DAY_NAMES = ['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'];
const DAY_SHORT = ['أحد','اثنين','ثلاثاء','أربعاء','خميس','جمعة','سبت'];
const MONTHS = ['كانون الثاني','شباط','آذار','نيسان','أيار','حزيران','تموز','آب','أيلول','تشرين الأول','تشرين الثاني','كانون الأول'];

// قسم العناية (الباقي بيروح لقسم الحلاقة تلقائياً)
const CARE_NAMES = ["تنضيف بشرة","عناية وجه","مساج ظهر","حمام زيت","بروتين"];
// أوصاف صغيرة تحت اسم الخدمة
const SVC_DESC = {
  "قص شعر": "قص شعر + ستايل",
  "كامل": "قص شعر + لحية + ستايل"
};
// خدمات بدون سعر — الحساب لاحقاً
const NO_PRICE = ["بروتين"];
// سعر 0 بقاعدة البيانات = السعر حسب الطلب
const noPriceOf = s => NO_PRICE.includes(s.name) || !(+s.price > 0);
// هل الخدمة قسم عناية؟ (يعتمد على عمود section بقاعدة البيانات، مع دعم القديم)
const isCare = s => (s.section ? s.section === "عناية" : ["تنضيف بشرة","عناية وجه","مساج ظهر","حمام زيت","بروتين"].includes(s.name));
// تعارض الخدمات — لما تختار وحدة، بتلغي المتعارضين معها (خدمات الراس الأساسية)
const CONFLICTS = {
  "كامل": ["قص شعر", "لحية", "ستايل", "حلاقة أطفال"],
  "قص شعر": ["كامل", "ستايل", "حلاقة أطفال"],
  "حلاقة أطفال": ["كامل", "قص شعر"],
  "ستايل": ["كامل", "قص شعر"],
  "لحية": ["كامل"]
};

const today = new Date(); today.setHours(0,0,0,0);
let calYear = today.getFullYear(), calMonth = today.getMonth();
const MAX_AHEAD = 2;

let takenCache = {};
// عطل يوم محدد اللي بتحطها السكرتيرة من الاستقبال — مفتاحها "رقم الحلاق|التاريخ"
let OFF_DAYS = new Set();
let OPEN_DAYS = new Set(); // فتح استثنائي بيوم العطلة الأسبوعية (بدوام الحلاق العادي)
async function loadOffDays(){
  const { data } = await db.from("bookings").select("barber_id,booking_date,status")
    .eq("source", "عطلة").gte("booking_date", iso(today));
  OFF_DAYS = new Set((data || []).filter(r => r.status !== "ملغى" && r.status !== "ملغي" && r.status !== "فتح").map(r => r.barber_id + "|" + r.booking_date));
  OPEN_DAYS = new Set((data || []).filter(r => r.status === "فتح").map(r => r.barber_id + "|" + r.booking_date));
}

const iso = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
const fmtDate = d => DAY_NAMES[d.getDay()] + ' ' + arNum(d.getDate()) + ' ' + MONTHS[d.getMonth()];
const sameDay = (a,b) => a && b && a.getTime() === b.getTime();

init();

async function init(){
  const [b, s, c, st] = await Promise.all([
    db.from("barbers").select("*").eq("active", true).order("sort"),
    db.from("services").select("*").eq("active", true).order("sort"),
    db.from("coffee_items").select("*").eq("active", true).order("sort"),
    db.from("settings").select("*")
  ]);
  BARBERS = b.data || [];
  SERVICES = s.data || [];
  COFFEE = c.data || [];
  (st.data || []).forEach(r => SETTINGS[r.key] = r.value);
  try { await loadOffDays(); } catch(e){ console.error(e); }

  renderBarbersSection();
  renderServices();
  renderBarberPick();
  renderMenu();
  applyShopInfo();
  setupNav();
  setupReveal();
  document.getElementById('calPrev').onclick = () => { calMonth--; if(calMonth < 0){ calMonth = 11; calYear--; } renderCalendar(); };
  document.getElementById('calNext').onclick = () => { calMonth++; if(calMonth > 11){ calMonth = 0; calYear++; } renderCalendar(); };
  document.getElementById('bookBtn').addEventListener('click', submitBooking);
  document.addEventListener('input', () => syncTicket());
  update();
}

/* ---------- helpers ---------- */
function applyShopInfo(){
  const addr = SETTINGS.shop_address;
  const hours = SETTINGS.shop_hours_text;
  const insta = SETTINGS.shop_instagram;
  const fa = document.getElementById('footAddr');
  const fh = document.getElementById('footHours');
  if (fa && addr) fa.textContent = '📍 ' + addr;
  if (fh && hours) fh.textContent = '🕐 ' + hours;
  if (insta){
    const url = 'https://instagram.com/' + insta.replace(/^@/, '');
    document.querySelectorAll('#footInsta, .soc-pill[href*="instagram"]').forEach(a => a.href = url);
    const fn = document.getElementById('footInstaName'); if (fn) fn.textContent = '@' + insta.replace(/^@/, '');
  }
}
const svcById = id => SERVICES.find(s => s.id === id);
const visibleServices = () => SERVICES.slice();

function totalMins(){
  return [...state.services].reduce((t,id) => {
    const s = svcById(id);
    if(!s) return t;
    const d = Number(s.duration_min);
    return t + (Number.isFinite(d) ? d : 30);
  }, 0);
}

function calc(){
  const items = [...state.services].map(svcById).filter(Boolean);
  const sum = items.reduce((t,s) => t + Number(s.price||0), 0);
  return { items, sum, discount: 0, comboOn: false, mins: totalMins() };
}

/* ---------- barbers section (top of site) ---------- */
function renderBarbersSection(){
  const g = document.getElementById("barbersGrid");
  g.innerHTML = BARBERS.map(b => `
    <div class="barber-card rv">
      <h3 style="margin-top:6px">${b.name}</h3>
      <div class="role">${b.title||"حلاق"}</div>
      <button class="btn btn-olive" onclick="chooseBarber(${b.id})">احجز معه</button>
    </div>`).join("");
  observeNew(g);
}

window.chooseBarber = id => {
  state.barber = id;
  if (state.date && isDayOff(id, iso(state.date))) { state.date = null; state.slot = null; } // اليوم المختار عطلتو
  update();
  document.getElementById("book").scrollIntoView({behavior:"smooth"});
};

/* ---------- step 1: services ---------- */
function renderServices(){
  const barberBox = document.getElementById('svcBarber');
  const careBox = document.getElementById('svcCare');
  barberBox.innerHTML = ''; careBox.innerHTML = '';
  const groups = {};
  visibleServices().forEach(s => {
    // خدمات إلها مجموعة (متل الصبغة): كرت واحد، بتكبسو بتطلع الأنواع وفيك تختار أكتر من وحدة
    if (s.grp) {
      if (!groups[s.grp]) {
        const g = groups[s.grp] = document.createElement('div');
        g.className = 'svc svc-grp'; g.dataset.grp = s.grp;
        (isCare(s) ? careBox : barberBox).appendChild(g);
      }
      return;
    }
    const el = document.createElement('div');
    el.className = 'svc'; el.dataset.id = s.id;
    const noPrice = noPriceOf(s);
    const descTxt = s.description || SVC_DESC[s.name] || '';
    const desc = descTxt ? `<div class="svc-desc">${descTxt}</div>` : '';
    const metaLeft = noPrice ? '' : `<span>${arNum(s.duration_min)} دقيقة</span>`;
    const metaRight = noPrice ? `<b class="svc-later">الحساب لاحقاً</b>` : `<b>${fmtSYP(s.price)}</b>`;
    el.innerHTML = `<div class="check">✓</div><h3>${s.name}</h3>${desc}
      <div class="meta">${metaLeft}${metaRight}</div>`;
    el.onclick = () => {
      if(state.services.has(s.id)){
        state.services.delete(s.id);
      } else {
        state.services.add(s.id);
        // شيل الخدمات المتعارضة مع هالخدمة
        const conflicts = CONFLICTS[s.name] || [];
        conflicts.forEach(cn => {
          const cs = SERVICES.find(x => x.name === cn);
          if(cs) state.services.delete(cs.id);
        });
      }
      state.slot = null;
      update();
    };
    (isCare(s) ? careBox : barberBox).appendChild(el);
  });
  Object.entries(groups).forEach(([name, g]) => {
    const opts = SERVICES.filter(x => x.grp === name);
    const priced = opts.filter(x => !noPriceOf(x)).map(x => +x.price);
    const from = priced.length ? `<b>من ${fmtSYP(Math.min(...priced))}</b>` : `<b class="svc-later">حسب الطلب</b>`;
    g.innerHTML = `<div class="check">✓</div><h3>${name}</h3><div class="svc-desc grp-picked">اكبس لتختار النوع</div>
      <div class="meta"><span>${opts.length} أنواع</span>${from}</div>
      <div class="grp-opts">${opts.map(x => `<button type="button" class="gopt" data-id="${x.id}">
        <span class="gn">${x.name}${x.description ? `<small>${x.description}</small>` : ''}</span>
        <span class="gp">${noPriceOf(x) ? 'حسب الطلب' : fmtSYP(x.price)}</span></button>`).join('')}</div>`;
    g.onclick = e => { if (!e.target.closest('.gopt')) g.classList.toggle('open'); };
    g.querySelectorAll('.gopt').forEach(b => b.onclick = e => {
      e.stopPropagation();
      const id = Number(b.dataset.id);
      state.services.has(id) ? state.services.delete(id) : state.services.add(id);
      state.slot = null; update();
    });
  });
  document.getElementById('careWrap').style.display = careBox.children.length ? '' : 'none';
}

/* ---------- step 2: barbers ---------- */
function renderBarberPick(){
  const box = document.getElementById('barberList');
  box.innerHTML = '';
  BARBERS.forEach(b => {
    const el = document.createElement('div');
    el.className = 'bpick'; el.dataset.id = b.id;
    el.innerHTML = `<h3 style="font-size:1.25rem;margin-top:8px">${b.name}</h3><p>${b.title||"حلاق"}</p>`;
    el.onclick = () => { state.barber = b.id; state.slot = null; update(); };
    box.appendChild(el);
  });
}

/* ---------- step 3: calendar ---------- */
function renderCalendar(){
  document.getElementById('calTitle').textContent = MONTHS[calMonth] + ' ' + arNum(calYear);

  const minM = today.getFullYear()*12 + today.getMonth();
  const curM = calYear*12 + calMonth;
  document.getElementById('calPrev').disabled = curM <= minM;
  document.getElementById('calNext').disabled = curM >= minM + MAX_AHEAD;

  const grid = document.getElementById('calGrid');
  grid.innerHTML = DAY_SHORT.map(d => `<div class="cal-dow">${d}</div>`).join('');

  const first = new Date(calYear, calMonth, 1);
  const daysInMonth = new Date(calYear, calMonth+1, 0).getDate();

  for(let i = 0; i < first.getDay(); i++){
    grid.insertAdjacentHTML('beforeend','<div class="cal-day blank"></div>');
  }
  for(let d = 1; d <= daysInMonth; d++){
    const date = new Date(calYear, calMonth, d);
    const el = document.createElement('div');
    el.className = 'cal-day';
    el.textContent = arNum(d);
    // أيام عطلة الحلاق المختار (الأسبوعية أو اللي حطتها السكرتيرة) مقفولة بالرزنامة
    const dayOff = !!state.barber && date >= today && isDayOff(state.barber, iso(date));
    if(date < today || dayOff) el.classList.add('off');
    if(dayOff) el.title = 'عطلة';
    if(sameDay(date, today)) el.classList.add('today');
    if(sameDay(date, state.date) && !dayOff) el.classList.add('on');
    if(date >= today && !dayOff) el.onclick = () => { state.date = date; state.slot = null; update(); };
    grid.appendChild(el);
  }
}

/* ---------- step 3: slots (duration-aware + real bookings) ---------- */
// الجمعة إلها دوام خاص للمحل (fri_open_time / fri_close_time) — باقي الأيام الدوام العادي
function slotGrid(d){
  d = d || state.date;
  const fri = d && d.getDay && d.getDay() === 5 && SETTINGS.fri_open_time;
  const [oh, om] = ((fri ? SETTINGS.fri_open_time : SETTINGS.open_time) || "12:00").split(":").map(Number);
  const [ch, cm] = ((fri ? (SETTINGS.fri_close_time || SETTINGS.close_time) : SETTINGS.close_time) || "22:00").split(":").map(Number);
  const step = Number(SETTINGS.slot_minutes || 30);
  return { open: oh*60+om, close: ch*60+cm, step };
}

function isDayOff(barberId, dateStr){
  const b = BARBERS.find(x => x.id === barberId);
  if (!b) return false;
  if (OFF_DAYS.has(barberId + "|" + dateStr)) return true;            // عطلة يوم محدد من الاستقبال
  if (OPEN_DAYS.has(barberId + "|" + dateStr)) return false;          // فتح استثنائي من الاستقبال
  if (b.day_off === null || b.day_off === undefined) return false;
  return new Date(dateStr + "T12:00:00").getDay() === +b.day_off;      // العطلة الأسبوعية الثابتة
}
async function getTaken(barberId, dateStr){
  const dD = new Date(dateStr + "T12:00:00");
  const key = barberId + "|" + dateStr;
  if(takenCache[key]) return takenCache[key];
  if (isDayOff(barberId, dateStr)){
    // يوم عطلة الحلاق — كل الفترات مقفولة
    const all = new Set(); const { open, close, step } = slotGrid(dD);
    for(let t = open; t < close; t += step) all.add(`${String(Math.floor(t/60)).padStart(2,"0")}:${String(t%60).padStart(2,"0")}`);
    takenCache[key] = all; return all;
  }
  const { data } = await db.from("bookings").select("booking_time,status,duration_min,service_ids,service_id,source")
    .eq("barber_id", barberId).eq("booking_date", dateStr);
  const { step } = slotGrid(dD);
  const toM = t => { const [h,m] = t.split(":").map(Number); return h*60+m; };
  const toL = t => `${String(Math.floor(t/60)).padStart(2,"0")}:${String(t%60).padStart(2,"0")}`;
  const taken = new Set();
  (data||[]).filter(r => r.status !== "ملغى" && r.status !== "ملغي" && r.source !== "عطلة").forEach(r => {
    // كل حجز بيحجب كل الفترات اللي بيغطيها حسب مدتو (مواعيد الاستقبال والأونلاين سوا)
    let mins = +r.duration_min || 0;
    if(!mins){
      const ids = (r.service_ids && r.service_ids.length) ? r.service_ids : (r.service_id ? [r.service_id] : []);
      mins = ids.reduce((s,id) => { const sv = SERVICES.find(x => x.id === id); return s + (sv ? (+sv.duration_min || step) : step); }, 0) || step;
    }
    const start = toM(r.booking_time);
    const { open: gridOpen } = slotGrid(dD);
    for(let t = gridOpen + Math.floor((start - gridOpen) / step) * step; t < start + mins; t += step) taken.add(toL(t));
  });
  // دوام الحلاق: أي فترة قبل بداية دوامو أو بعد نهايتو مقفولة أونلاين
  const bb = BARBERS.find(x => x.id === barberId);
  if (bb && (bb.work_start || bb.work_end)){
    const { open, close } = slotGrid(dD);
    const ws = bb.work_start ? toM(bb.work_start) : open, we = bb.work_end ? toM(bb.work_end) : close;
    for(let t = open; t < close; t += step) if (t < ws || t >= we) taken.add(toL(t));
  }
  takenCache[key] = taken;
  return taken;
}

async function renderSlots(){
  const box = document.getElementById('slotList');
  const hint = document.getElementById('slotHint');
  const picked = document.getElementById('pickedDate');
  box.innerHTML = '';

  if(!state.date){
    hint.textContent = 'اختار التاريخ من الرزنامة أولاً';
    picked.classList.remove('show');
    return;
  }
  picked.classList.add('show');
  picked.textContent = 'يوم ' + fmtDate(state.date);

  if(!state.barber){
    hint.textContent = 'اختار الحلاق لتظهر الأوقات المتاحة';
    return;
  }

  // يوم عطلة الحلاق الأسبوعي — محجوب بالكامل
  const pickedBarber = BARBERS.find(x => x.id === state.barber);
  if (pickedBarber && isDayOff(pickedBarber.id, iso(state.date))){
    box.innerHTML = `<span class="slots-empty">${pickedBarber.name} بعطلة هاليوم — اختار يوم تاني أو حلاق تاني</span>`;
    hint.textContent = '';
    return;
  }

  const mins = totalMins();
  hint.textContent = mins
    ? `مدة موعدك الكاملة: ${arNum(mins)} دقيقة — الأوقات المعروضة بتتسع لكل خدماتك سوا`
    : 'اختار خدماتك ليتحدد طول الموعد';

  box.innerHTML = '<span class="slots-empty">عم نجيب الأوقات...</span>';
  const dateStr = iso(state.date);
  const taken = await getTaken(state.barber, dateStr);
  box.innerHTML = '';

  const { open, close, step } = slotGrid();
  const need = Math.max(1, Math.ceil((mins || step) / step));
  const now = new Date();
  const isToday = sameDay(state.date, today);
  const nowMin = now.getHours()*60 + now.getMinutes();
  const toLabel = t => `${String(Math.floor(t/60)).padStart(2,"0")}:${String(t%60).padStart(2,"0")}`;

  let any = false;
  for(let t = open; t < close; t += step){
    if(mins && t + mins > close) break;
    const label = toLabel(t);
    const el = document.createElement('div');
    el.className = 'slot';
    el.dataset.slot = label;
    el.textContent = arNum(label);

    let busy = isToday && t <= nowMin;
    if(!busy){
      for(let k = 0; k < need; k++){
        if(taken.has(toLabel(t + k*step))){ busy = true; break; }
      }
    }
    if(busy) el.classList.add('busy');
    else { any = true; el.onclick = () => { state.slot = label; update(); }; }
    box.appendChild(el);
  }
  if(!box.children.length || !any){
    box.insertAdjacentHTML('beforeend', '<span class="slots-empty">ما في أوقات متاحة بتتسع لموعدك هاليوم — جرب يوم تاني</span>');
  }
  document.querySelectorAll('.slot').forEach(el => el.classList.toggle('on', state.slot === el.dataset.slot));
}

/* ---------- ticket ---------- */
function syncTicket(){
  const { items, sum, discount, comboOn, mins } = calc();
  document.getElementById('comboNote').classList.toggle('show', comboOn);

  const body = document.getElementById('ticketBody');
  const totals = document.getElementById('ticketTotals');
  if(!items.length){
    body.innerHTML = '<div class="empty-ticket">اختار خدماتك ليبلّش الحساب ✂</div>';
    totals.style.display = 'none';
  } else {
    body.innerHTML = items.map(s => {
        const priceTxt = noPriceOf(s) ? '<span class="p later">الحساب لاحقاً</span>' : `<span class="p">${fmtSYP(s.price)}</span>`;
        return `<div class="tline"><span class="n">${s.name}</span>${priceTxt}</div>`;
      }).join('')
      + (discount ? `<div class="tline discount"><span class="n">خصم كومبو ✦</span><span class="p">−${fmtSYP(discount)}</span></div>` : '');
    totals.style.display = 'block';
    document.getElementById('tGrand').textContent = fmtSYP(sum);
  }

  const meta = [];
  if(state.barber){ const b = BARBERS.find(x => x.id === state.barber); if(b) meta.push('الحلّاق: ' + b.name); }
  if(mins) meta.push('المدة: ' + arNum(mins) + ' دقيقة');
  if(state.date && state.slot) meta.push('الموعد: ' + fmtDate(state.date) + ' — الساعة ' + arNum(state.slot));
  else if(state.date) meta.push('التاريخ: ' + fmtDate(state.date));
  document.getElementById('ticketMeta').innerHTML = meta.join('<br>');

  const ready = items.length && state.barber && state.date && state.slot
    && document.getElementById('custName').value.trim()
    && document.getElementById('custPhone').value.trim();
  document.getElementById('bookBtn').disabled = !ready;
}

function update(){
  document.querySelectorAll('.svc:not(.svc-grp)').forEach(el => el.classList.toggle('on', state.services.has(Number(el.dataset.id))));
  document.querySelectorAll('.gopt').forEach(b => b.classList.toggle('on', state.services.has(Number(b.dataset.id))));
  document.querySelectorAll('.svc-grp').forEach(g => {
    const picked = SERVICES.filter(x => x.grp === g.dataset.grp && state.services.has(x.id));
    g.classList.toggle('on', picked.length > 0);
    if (picked.length) g.classList.add('open');
    const t = g.querySelector('.grp-picked'); if (t) t.textContent = picked.length ? picked.map(x => x.name).join(' + ') : 'اكبس لتختار النوع';
  });
  // الحلاق اللي بعطلة باليوم المختار: كرتو مقفول ومكتوب عليه «عطلة هاليوم»
  if (state.barber && state.date && isDayOff(state.barber, iso(state.date))) { state.date = null; state.slot = null; }
  document.querySelectorAll('.bpick').forEach(el => {
    const id = Number(el.dataset.id);
    const off = !!state.date && isDayOff(id, iso(state.date));
    el.classList.toggle('on', state.barber === id);
    el.style.opacity = off ? '.35' : '';
    el.style.pointerEvents = off ? 'none' : '';
    const p = el.querySelector('p');
    if (p){ if (p.dataset.t === undefined) p.dataset.t = p.textContent; p.textContent = off ? 'عطلة هاليوم' : p.dataset.t; }
  });
  renderCalendar();
  renderSlots();
  syncTicket();
}

/* ---------- submit ---------- */
const IS_MOBILE = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
async function submitBooking(){
  const name = document.getElementById('custName').value.trim();
  const phone = document.getElementById('custPhone').value.trim();
  if(!/^0?9\d{8}$/.test(phone.replace(/\s/g,""))) return toast("تأكد من رقم الموبايل (09XXXXXXXX)");

  const { items, sum, mins } = calc();
  const btn = document.getElementById('bookBtn');
  btn.disabled = true; btn.textContent = "عم نثبّت الحجز...";

  // رقم عليه «ما إجا» ولو مرة (أو موقّفتو السكرتيرة): الحجز إله بالاتصال بس. إذا الفحص نفسو فشل منكمّل عادي.
  try {
    const { data: ok, error: chkErr } = await db.rpc("can_book_online", { p_phone: phone });
    if (!chkErr && ok === false) {
      btn.disabled = false; btn.textContent = "ثبّت الحجز";
      let n = document.getElementById('callOnly');
      if (!n) { n = document.createElement('p'); n.id = 'callOnly'; n.style.cssText = "margin-top:12px;font-size:.92rem;line-height:1.7;text-align:center"; btn.insertAdjacentElement('afterend', n); }
      n.innerHTML = `الحجز لهالرقم بيتثبّت بالاتصال — <a href="tel:+963949534048" style="font-weight:800;text-decoration:underline">اتصل فينا</a> ومنحجزلك فوراً.`;
      return;
    }
  } catch (_) {}

  const ids = [...state.services];
  const code = 'BC-' + Math.floor(1000 + Math.random()*9000);
  const later = items.filter(noPriceOf);
  const laterNote = later.length ? ' · حساب ' + later.map(s => s.name).join(' و ') + ' لاحقاً' : '';
  const hasProtein = later.length > 0, laterNames = later.map(s => s.name).join(' و ');

  const { data: inserted, error } = await db.from("bookings").insert({
    customer_name: name, phone,
    barber_id: state.barber,
    service_id: ids[0],
    service_ids: ids,
    booking_date: iso(state.date),
    booking_time: state.slot,
    status: "بانتظار التأكيد",
    note: 'رمز الحجز: ' + code + laterNote
  }).select("id").single();

  btn.textContent = "ثبّت الحجز";
  if(error){
    btn.disabled = false; console.error(error);
    if (error.code === "23505" || /duplicate|conflict/i.test(error.message || "")) return toast("هالموعد انحجز هلق — اختار وقت تاني");
    return toast("صار خطأ، جرب مرة تانية");
  }

  const b = BARBERS.find(x => x.id === state.barber);
  const barberName = b ? b.name : "";
  const svcNames = items.map(s => s.name).join("، ");

  document.getElementById('confirmText').innerHTML =
    `أهلاً ${name}! لتثبيت موعدك مع <b>${barberName}</b> يوم <b>${fmtDate(state.date)}</b> الساعة <b>${arNum(state.slot)}</b><br>` +
    `${arNum(items.length)} خدمات · ${arNum(mins)} دقيقة · ${fmtSYP(sum)}` +
    (hasProtein ? `<br><span style="opacity:.7">+ ${laterNames} (الحساب لاحقاً)</span>` : '') +
    `<br><br><b style="color:var(--olive)">اضغط الزر الأخضر تحت لإرسال حجزك وتثبيته 👇</b>`;
  document.getElementById('confirmCode').textContent = code;

  const SHOP_WA = "971523177745"; // واتساب المحل (الإماراتي) — الرقم السوري للاتصال فقط
  const proteinTxt = hasProtein ? `\nملاحظة: حساب ${laterNames} لاحقاً` : '';
  const detailsRaw =
    `حجز جديد — Bob & Co\n` +
    `رمز الحجز: ${code}\n` +
    `الاسم: ${name}\n` +
    `الموبايل: ${phone}\n` +
    `الحلاق: ${barberName}\n` +
    `الخدمات: ${svcNames}\n` +
    `التاريخ: ${fmtDate(state.date)}\n` +
    `الوقت: ${state.slot}\n` +
    `المدة: ${mins} دقيقة\n` +
    `الإجمالي: ${fmtSYP(sum)}` + proteinTxt;
  const selfRaw =
    `تأكيد حجز — Bob & Co\n` +
    `رمز الحجز: ${code}\n` +
    `الاسم: ${name}\n` +
    `الحلاق: ${barberName}\n` +
    `التاريخ: ${fmtDate(state.date)} — الساعة ${state.slot}\n` +
    `الخدمات: ${svcNames}\n` +
    `الإجمالي: ${fmtSYP(sum)}` + proteinTxt + `\n` +
    `منستناك بـ Bob & Co ☕✂`;
  // عالموبايل منفتح تطبيق واتساب مباشرة (whatsapp://) بدل صفحة api.whatsapp.com اللي بتاخد وقت لتحمّل وتحوّل
  const waUrl = (ph, txt) => IS_MOBILE
    ? `whatsapp://send?${ph ? 'phone=' + ph + '&' : ''}text=${encodeURIComponent(txt)}`
    : `https://web.whatsapp.com/send?${ph ? 'phone=' + ph + '&' : ''}text=${encodeURIComponent(txt)}`;
  ['waShop', 'waSelf'].forEach(id => {
    const el = document.getElementById(id);
    el.href = waUrl(id === 'waShop' ? SHOP_WA : '', id === 'waShop' ? detailsRaw : selfRaw);
    if (IS_MOBILE) el.removeAttribute('target'); else el.target = '_blank';
  });

  // لما يكبس "أرسل واتساب" → يتثبّت الحجز (يتحوّل من "بانتظار التأكيد" لـ "جديد")
  const bookingId = inserted ? inserted.id : null;
  const waBtn = document.getElementById('waShop');
  // ما منستنى الداتابيز — واتساب بيفتح فوراً والتحديث بيكمّل بالخلفية
  waBtn.onclick = () => {
    if (bookingId) db.from("bookings").update({ status: "جديد" }).eq("id", bookingId).then(({ error }) => error && console.error(error));
    const chk = document.getElementById('confirmCheck');
    if (chk) chk.textContent = "✓ تم إرسال حجزك — منستناك!";
  };

  document.getElementById('bookLayout').style.display = 'none';
  document.getElementById('confirmBox').classList.add('show');
  takenCache = {};
  document.getElementById('book').scrollIntoView({behavior:"smooth"});
}

window.resetAll = () => {
  state.services.clear(); state.barber = null; state.date = null; state.slot = null;
  calYear = today.getFullYear(); calMonth = today.getMonth();
  document.getElementById('custName').value = '';
  document.getElementById('custPhone').value = '';
  document.getElementById('confirmBox').classList.remove('show');
  document.getElementById('bookLayout').style.display = '';
  update();
};

/* ---------- Coffee menu ---------- */
function renderMenu(){
  const cats = {};
  COFFEE.forEach(i => (cats[i.category] = cats[i.category] || []).push(i));
  document.getElementById("menuBoard").innerHTML = Object.entries(cats).map(([cat, items]) => `
    <div class="menu-cat rv">
      <h3>${cat}</h3>
      ${items.map(i => `<div class="mi"><span class="nm">${i.name}</span><span class="dots"></span><span class="pr">${fmtSYP(i.price)}</span></div>`).join("")}
    </div>`).join("");
  observeNew(document.getElementById("menuBoard"));
}

/* ---------- Nav & reveal ---------- */
function setupNav(){
  const nav = document.getElementById("nav");
  const onScroll = () => nav.classList.toggle("solid", window.scrollY > 60);
  window.addEventListener("scroll", onScroll, {passive:true});
  onScroll();
}

let _io;
function setupReveal(){
  _io = new IntersectionObserver(es => es.forEach(e => {
    if(e.isIntersecting){ e.target.classList.add("in"); _io.unobserve(e.target); }
  }), {threshold:.12});
  document.querySelectorAll(".rv").forEach(el => _io.observe(el));
}
function observeNew(root){
  if(_io) root.querySelectorAll(".rv").forEach(el => _io.observe(el));
  else root.querySelectorAll(".rv").forEach(el => el.classList.add("in"));
}
