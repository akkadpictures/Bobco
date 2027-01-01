// ============ Bob & Co — admin ============
let SETTINGS = {}, BARBERS = [], EXPCATS = [], PRICES = [], SERVICES = [], COFFEE = [], ENTRIES = [], PRODUCTS = [];

const RENT_ACC = "مؤونة الأجار";
// 💼 نظام رأس المال المشغّل يبدأ من 1 أيلول: شراء البضاعة ما بينطرح من الربح، وكل بيعة بتنطرح تكلفتها.
// قبل هالتاريخ: الحساب القديم متل ما هو (البضاعة مصروف، والبيعة بسعرها الكامل) — مشان ما تتغيّر الشهور المقفلة.
const CAP_START = "2026-09-01";
const isCapBuy = e => e.detail === "شراء بضاعة (للبيع)" && e.type !== "منتج" && e.entry_date >= CAP_START;
const BARBER_TYPES = ["حلاقة", "خدمة", "منتج"];
const CUT_PRICES = () => {
  const svc = n => { const s = SERVICES.find(x => x.name === n); return s ? +s.price : 0; };
  return {
    "شعر": +SETTINGS.price_cut_hair || 60000,
    "دقن": +SETTINGS.price_cut_beard || 40000,
    "كامل": +SETTINGS.price_cut_full || 90000,
    "طفل": +SETTINGS.price_cut_kid || 50000,
    "ستايل": svc("ستايل") || 30000,
    "شمع": svc("شمع") || 20000
  };
};
const svcPrice = name => { const s = SERVICES.find(x => x.name === name); return s ? +s.price : 0; };
const drinkPrice = name => { const c = COFFEE.find(x => x.name === name); return c ? +c.price : 0; };

const gate = document.getElementById("gate"), panel = document.getElementById("panel");
async function tryPin(){
  const v = document.getElementById("pin").value.trim();
  const { data } = await db.from("settings").select("value").eq("key", "admin_pin").single();
  if (data && v === data.value) {
    try { localStorage.setItem("bobco_admin_trusted", "1"); localStorage.setItem("bobco_admin", String(Date.now())); } catch (_) {}
    document.getElementById("pin").value = "";
    document.getElementById("gateErr").textContent = "";
    openPanel();
  } else {
    document.getElementById("gateErr").textContent = "الرمز غلط — جرّب كمان مرة";
    document.getElementById("pin").value = "";
  }
}
document.getElementById("gateBtn").addEventListener("click", tryPin);
document.getElementById("pin").addEventListener("keydown", e => { if (e.key === "Enter") tryPin(); });
// الدخول بيضل محفوظ عالجهاز 3 أيام (localStorage) — سفاري بيمسح sessionStorage كل ما يسكّر التاب بالخلفية
const ADMIN_KEEP_MS = 3 * 24 * 60 * 60 * 1000;
function adminRemembered(){
  try {
    const t = +localStorage.getItem("bobco_admin");
    if (t && Date.now() - t < ADMIN_KEEP_MS) return true;
    localStorage.removeItem("bobco_admin");
  } catch (_) {}
  return false;
}
// جهاز موثوق: بعد أول دخول بالرمز بيضل يفتح دغري عهالجهاز — بلا رمز ولا Face ID (قفل الموبايل نفسه هو الحماية)
function adminTrusted(){ try { return localStorage.getItem("bobco_admin_trusted") === "1"; } catch (_) { return false; } }
try { localStorage.removeItem("bobco_faceid"); localStorage.removeItem("bobco_faceid_asked"); } catch (_) {}
if (adminTrusted() || adminRemembered()) { try { localStorage.setItem("bobco_admin_trusted", "1"); } catch (_) {} openPanel(); }
function forgetDevice(){
  if (!confirm("بدك تطلع من هالجهاز؟ المرة الجاية بيطلب الرمز.")) return;
  try { localStorage.removeItem("bobco_admin_trusted"); localStorage.removeItem("bobco_admin"); } catch (_) {}
  location.reload();
}

document.querySelectorAll(".tab").forEach(t => t.addEventListener("click", () => {
  document.querySelectorAll(".tab").forEach(x => x.classList.toggle("on", x === t));
  document.querySelectorAll(".view").forEach(v => v.classList.toggle("on", v.id === "v-" + t.dataset.v));
}));

var panelLoaded; // var مقصودة: openPanel ممكن تنطلب قبل هالسطر
async function openPanel(){
  gate.style.display = "none";
  panel.style.display = "block";
  const fs = document.getElementById("fidSettings");
  if (fs) { fs.innerHTML = '<p class="muted" style="margin-bottom:14px">هالجهاز محفوظ — التطبيق بيفتح دغري بلا رمز. إذا ضاع الموبايل أو بدك تقفله، اطلع من هون.</p><button class="mini" id="forgetBtn">تسجيل خروج من هالجهاز</button>'; document.getElementById("forgetBtn").onclick = forgetDevice; }
  if (panelLoaded) { syncRate(); return; } // رجعة من القفل — البيانات محمّلة
  panelLoaded = true;
  await loadAll();
  renderDash(); renderLogForm(); renderLog(); renderDay(); renderBookings(); renderSettings(); renderStats(); renderPartners(); renderCoffeeInvest();
  syncRate();
}

// Supabase بيرجّع 1000 سطر كحد أقصى بالطلب — منجيب كل السجل على دفعات حتى ما تنقص القيود القديمة
async function fetchAllRows(makeQuery, step = 1000){
  let all = [], from = 0;
  while (true) {
    const { data, error } = await makeQuery().range(from, from + step - 1);
    if (error) { console.error(error); return { data: all, error }; }
    all = all.concat(data || []);
    if (!data || data.length < step) break;
    from += step;
  }
  return { data: all };
}

async function loadAll(){
  const [st, b, ec, pp, sv, cf, en, pr] = await Promise.all([
    db.from("settings").select("*"),
    db.from("barbers").select("*").order("sort"),
    db.from("expense_categories").select("*").order("sort"),
    db.from("price_periods").select("*").order("from_date"),
    db.from("services").select("*").order("sort"),
    db.from("coffee_items").select("*").order("sort"),
    fetchAllRows(() => db.from("entries").select("*").order("entry_date", { ascending: false }).order("created_at", { ascending: false }).order("id")),
    db.from("products").select("*").order("sort"),
  ]);
  try { const r = await db.from("usd_rates").select("day,rate").order("day"); USD_HIST = r.data || []; } catch(_) { USD_HIST = []; }
  SETTINGS = {}; (st.data || []).forEach(r => SETTINGS[r.key] = r.value);
  BARBERS = b.data || []; EXPCATS = ec.data || []; PRICES = pp.data || [];
  SERVICES = sv.data || []; COFFEE = cf.data || []; ENTRIES = en.data || []; PRODUCTS = pr.data || [];
}

function priceAt(dateStr, sub){
  sub = sub || "كامل";
  let p = 0;
  for (const r of PRICES) if ((r.sub || "كامل") === sub && r.from_date <= dateStr) p = +r.price;
  return p;
}
// سعر نوع الحلاقة بتاريخ معيّن: إذا إلو فترة سعر مسجّلة (جدول فترات الأسعار) بيمشي عليها،
// وإلا عالسعر الثابت. هيك رفع السعر بيبلش من تاريخو وما بيغيّر ولا يوم قديم.
function cutPriceAt(sub, dateStr){
  if (PRICES.some(r => (r.sub || "كامل") === sub && r.from_date <= dateStr)) return priceAt(dateStr, sub);
  const cp = CUT_PRICES();
  return cp[sub] != null ? cp[sub] : priceAt(dateStr);
}
function commissionOf(name, dateStr){
  const b = BARBERS.find(x => x.name === name);
  if (!b) return 0;
  if (name === "علاء" && dateStr && dateStr >= "2026-08-01") return 0.5;
  return +b.commission;
}
// تارجت شهري (من 1 January 2027 — علي): أول 15 مليون حلاقة بالشهر بنسبتو العادية (40%)، وكل شي فوقها 50%
// نفس القاعدة بالاستقبال وبـ bob_drawer. الزيادة بتنحسب عالسطر اللي بيقطع فيه الحلاق الـ15 مليون وبعدو
const TIERS = { "علي": { from: "2027-01-01", cap: 15000000, hi: 0.5 } };
function cutRev(e){
  const unit = e.sub === "آخر" ? 0 : (e.sub ? cutPriceAt(e.sub, e.entry_date) : priceAt(e.entry_date));
  return (+e.count || 0) * unit + (+e.amount || 0);
}
let TIER_CACHE = { ref: null, len: -1, map: null };
// شغل الحلاقة للحلاق من أول الشهر لقبل هالسطر (بترتيب التاريخ ثم وقت التسجيل)
function tierPrevOf(e){
  if (TIER_CACHE.ref !== ENTRIES || TIER_CACHE.len !== ENTRIES.length) {
    const map = new Map(), acc = {};
    ENTRIES.filter(x => x.type === "حلاقة" && TIERS[x.detail] && x.entry_date >= TIERS[x.detail].from)
      .sort((a, b) => a.entry_date.localeCompare(b.entry_date) || String(a.created_at || "").localeCompare(String(b.created_at || "")) || String(a.id).localeCompare(String(b.id)))
      .forEach(x => { const k = x.detail + "|" + x.entry_date.slice(0, 7); map.set(x.id, acc[k] || 0); acc[k] = (acc[k] || 0) + cutRev(x); });
    TIER_CACHE = { ref: ENTRIES, len: ENTRIES.length, map };
  }
  if (e.id != null && TIER_CACHE.map.has(e.id)) return TIER_CACHE.map.get(e.id);
  // سطر مو بالقائمة (معاينة قبل الحفظ): كل اللي قبل يومو بنفس الشهر
  return ENTRIES.filter(x => x.type === "حلاقة" && x.detail === e.detail && x.entry_date.slice(0, 7) === e.entry_date.slice(0, 7) && x.entry_date < e.entry_date).reduce((s, x) => s + cutRev(x), 0);
}
function tierExtra(e, rev){
  const t = TIERS[e.detail];
  if (!t || !e.entry_date || e.entry_date < t.from) return 0;
  const prev = tierPrevOf(e), lo = commissionOf(e.detail, e.entry_date);
  const over = x => Math.max(0, x - t.cap) * (t.hi - lo);
  return Math.round(over(prev + rev)) - Math.round(over(prev));
}
function calc(e){
  if (e.type === "حلاقة") {
    const rev = cutRev(e);
    const comm = Math.round(rev * commissionOf(e.detail, e.entry_date)) + tierExtra(e, rev);
    return { rev, comm, net: rev - comm, usd: 0 };
  }
  if (e.type === "خدمة") {
    const rev = +e.amount || 0;
    const comm = commissionOf(e.detail) > 0 ? Math.round(rev * (+SETTINGS.services_commission || .5)) : 0;
    return { rev, comm, net: rev - comm, usd: 0 };
  }
  if (e.type === "منتج") {
    const sale = +e.amount || 0;
    // ربح البيعة = السعر − تكلفة القطعة (البضاعة رأس مال مشغّل، مو مصروف)
    return { rev: sale, comm: 0, net: sale - (e.entry_date >= CAP_START ? (+e.cost || 0) : 0), usd: 0 };
  }
  if (e.type === "كوفي")  return { rev: +e.amount || 0, comm: 0, net: +e.amount || 0, usd: 0 };
  if (e.type === "مصروف" || e.type === "مصروف شهري" || e.type === "مصروف ممول") return { rev: +e.amount || 0, comm: 0, net: -(+e.amount || 0), usd: 0 };
  if (e.type === "رصيد سابق") return { rev: +e.amount || 0, comm: 0, net: +e.amount || 0, usd: 0 };
  if (e.type === "تسوية") return { rev: +e.amount || 0, comm: 0, net: +e.amount || 0, usd: 0 };
  if (e.type === "نقل") return { rev: +e.amount || 0, comm: 0, net: 0, usd: 0 };
  if (e.type === "دولار") return { rev: 0, comm: 0, net: 0, usd: e.rate ? (+e.amount || 0) / +e.rate : 0 };
  return { rev: 0, comm: 0, net: 0, usd: 0 };
}
function totals(list){
  const t = { hRev: 0, hComm: 0, hNet: 0, products: 0, productSales: 0, coffee: 0, exp: 0, inv: 0, invExp: 0, profit: 0, prevBal: 0, settle: 0 };
  list.forEach(e => {
    const c = calc(e);
    if (e.type === "حلاقة" || e.type === "خدمة") { t.hRev += c.rev; t.hComm += c.comm; t.hNet += c.net; }
    if (e.type === "منتج") { t.products += c.net; t.productSales += c.rev; }
    if (e.type === "كوفي")  t.coffee += c.rev;
    if (e.type === "مصروف" || e.type === "مصروف شهري" || e.type === "مصروف ممول") {
      if (e.detail === "شراء بضاعة (للبيع)") { t.inv += c.rev; if (!isCapBuy(e)) t.invExp += c.rev; }
      else t.exp += c.rev;
    }
    if (e.type === "رصيد سابق") t.prevBal += c.net;
    if (e.type === "تسوية") t.settle += c.net;
  });
  // الربح العادي (حلاقة+منتجات+كوفي-مصاريف) + الرصيد السابق (للأشهر القديمة)
  t.profit = t.hNet + t.products + t.coffee - t.exp - t.invExp + t.prevBal + t.settle; // من أيلول: شراء البضاعة رأس مال مشغّل — ما بينطرح
  return t;
}
const inMonth = (e, ym) => e.entry_date.startsWith(ym);
// 💼 رأس المال المشغّل بالبضاعة = كل شراء بضاعة − تكلفة القطع المباعة (من أول دفعة مسجّلة)
// 💼 هل رأس المال المشغّل عم يرجع؟ — البضاعة من 1 أيلول (القطع اللي إلها تكلفة مسجّلة)
function renderCapital(){
  const box = document.getElementById("capitalStats");
  if (!box) return;
  let invested = 0, firstBuy = null;
  const by = {};
  ENTRIES.forEach(e => {
    if (e.entry_date < CAP_START) return;
    if (isCapBuy(e)) { invested += +e.amount || 0; if (!firstBuy || e.entry_date < firstBuy) firstBuy = e.entry_date; }
    if (e.type === "منتج") {
      const k = (e.sub || "—").trim();
      const r = by[k] || (by[k] = { n: 0, sale: 0, cost: 0 });
      r.n += 1; r.sale += +e.amount || 0; r.cost += +e.cost || 0;
    }
  });
  const rows = Object.entries(by).map(([name, r]) => ({ name, ...r, profit: r.sale - r.cost })).sort((a, b) => b.profit - a.profit);
  const capRows = rows.filter(r => r.cost > 0); // حسابات رأس المال عالبضاعة المكلفة بس
  const sale = capRows.reduce((s, r) => s + r.sale, 0), cost = capRows.reduce((s, r) => s + r.cost, 0), profit = sale - cost;
  const stock = invested - cost;
  const verdict = m => m >= .5 ? `<span class="trend up">ممتاز</span>` : m >= .3 ? `<span class="trend flat">مقبول</span>` : `<span class="trend down">ضعيف — ارفع السعر</span>`;
  const x = (a, b) => b ? (a / b).toFixed(2) + "×" : "—";
  const pct = (a, b) => b ? Math.round(a / b * 100) + "%" : "—";
  // سرعة الدوران: قديش تكلفة عم تنباع باليوم ← كم شهر ليخلص المخزون
  const days = firstBuy ? Math.max(1, Math.round((new Date(todayDam()) - new Date(firstBuy)) / 864e5)) : 0;
  const perDay = days ? cost / days : 0;
  const monthsLeft = perDay ? stock / perDay / 30 : null;
  const turn = monthsLeft === null ? "—" : monthsLeft > 24 ? "أكتر من سنتين ⚠️" : "~" + monthsLeft.toFixed(1) + " شهر";
  box.innerHTML = `<table>
    <tr><td>💰 المصاري المشغّلة بالبضاعة</td><td><strong>${fmtSYP(invested)}</strong> <span class="muted">(${fmtUSD(invested)})</span></td></tr>
    <tr><td>↩️ رجع منها (تكلفة القطع المباعة)</td><td>${fmtSYP(cost)} <span class="muted">(${pct(cost, invested)})</span></td></tr>
    <tr><td>✨ ربح فوقها</td><td class="pos"><strong>${fmtSYP(profit)}</strong></td></tr>
    <tr><td>📈 كل ليرة بتحطها بترجع</td><td><strong>${x(sale, cost)}</strong> — هامش ${pct(profit, cost)} ${cost ? verdict(profit / cost) : ""}</td></tr>
    <tr><td>📦 باقي مجمّد بالمخزون</td><td>${fmtSYP(stock)} <span class="muted">(${fmtUSD(stock)})</span></td></tr>
    <tr><td>⏳ بهالسرعة المخزون بيخلص خلال</td><td>${turn}</td></tr>
  </table>` + (rows.length ? `<table style="margin-top:14px">
    <tr><th>المنتج</th><th>بيعات</th><th>مبيع</th><th>تكلفة</th><th>ربح</th><th>العائد</th></tr>
    ${rows.map(r => `<tr><td><strong>${r.name}</strong></td><td>${r.n}</td><td>${fmt(r.sale)}</td><td>${r.cost ? fmt(r.cost) : "—"}</td><td class="pos">${fmt(r.profit)}</td><td>${r.cost ? x(r.sale, r.cost) + " " + verdict(r.profit / r.cost) : `<span class="trend up">ربح صافي</span>`}</td></tr>`).join("")}
  </table>` : `<div class="empty">لسا ما انباعت قطع من البضاعة الجديدة</div>`);
}
function stockCapital(){
  let bought = 0, sold = 0;
  ENTRIES.forEach(e => {
    if (e.entry_date < CAP_START) return;
    if (isCapBuy(e)) bought += (+e.amount || 0);
    if (e.type === "منتج") sold += (+e.cost || 0);
  });
  return bought - sold;
}
// ===== 💵 الدولار — مربوط بسعر صرف اليوم (يتحدّث تلقائياً من السوق) =====
const RATE = () => +(SETTINGS.usd_rate || 13000);
let USD_HIST = [];
// سعر الدولار بآخر الشهر (أو آخر سعر مسجّل قبله) — للأجار الشهري
function rateForMonth(ym){
  const end = ym + "-31"; let r = 0;
  for (const x of USD_HIST) if (x.day <= end) r = +x.rate;
  return r || RATE();
}
// 🏠⚡ المصاريف الثابتة لشهر: الأجار (السنوي ÷ 12 بسعر آخر الشهر) + الكهرباء (تقديري، إلا إذا في فاتورة كهرباء مسجّلة بالشهر)
// أرقام بس للصافي الحقيقي — ما بتنسجل ولا بتحرّك المؤونة. الكوفي ما بيتحمّل أجار ولا كهرباء (اتفاق الشراكة)
const FIXED_FROM = "2026-07";
function fixedOf(ym){
  if (ym < FIXED_FROM) return { rent: 0, elec: 0, total: 0, rentUsd: 0, elecActual: false, rate: 0 };
  const rentUsd = +(SETTINGS.rent_usd_yearly || 11000) / 12, rate = rateForMonth(ym);
  const rent = Math.round(rentUsd * rate);
  const elecRows = ENTRIES.filter(e => inMonth(e, ym) && (e.type === "مصروف" || e.type === "مصروف شهري" || e.type === "مصروف ممول") && /كهرب/.test((e.detail || "") + " " + (e.note || "")));
  const elecActual = elecRows.length > 0;
  const elec = elecActual ? 0 : +(SETTINGS.elec_monthly || 2000000);   // الفاتورة الفعلية بتكون محسوبة بالمصاريف أصلاً
  const other = +(SETTINGS.fixed_other_monthly || 0);
  return { rent, elec, other, total: rent + elec + other, rentUsd, elecActual, rate };
}
// الصافي الحقيقي وحصص الشركاء لشهر: الحلاقة بتتحمّل الثوابت، والكوفي لحالو بنسبته
function realOf(ym){
  const L = ENTRIES.filter(e => inMonth(e, ym)), t = totals(L), f = fixedOf(ym);
  const cofNet = L.filter(e => e.type === "كوفي").reduce((s, e) => s + (+e.amount || 0), 0)
    - L.filter(e => (e.type === "مصروف" || e.type === "مصروف شهري" || e.type === "مصروف ممول") && e.detail === "مصاريف كوفي").reduce((s, e) => s + (+e.amount || 0), 0);
  const barbReal = t.profit - cofNet - f.total, real = barbReal + cofNet;
  const os = +(SETTINGS.owner_share || .4), ps = +(SETTINGS.partner_share || .6);
  const cos = +(SETTINGS.coffee_owner_share || .8), cps = 1 - cos;
  const pn = SETTINGS.partner_name || "بلال";
  const draw = who => L.filter(e => e.type === "نقل" && e.detail === "سلفة " + who).reduce((s, e) => s + (+e.amount || 0), 0);
  return { t, f, cofNet, barbReal, real, owner: barbReal * os + cofNet * cos, partner: barbReal * ps + cofNet * cps,
           ownerDraw: draw("زيد"), partnerDraw: draw(pn), os, ps, cos, cps };
}
function fmtUSD(v){
  const u = (+v || 0) / RATE(), a = Math.abs(u);
  const s = a >= 10 ? new Intl.NumberFormat("en-US").format(Math.round(a)) : a.toFixed(1).replace(/\.0$/, "");
  return (u < 0 ? "−" : "") + "$" + s;
}
const usdLine = v => `<div class="u"><span dir="ltr">≈ ${fmtUSD(v)}</span></div>`;
const todayDam = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Damascus" }).format(new Date());
function rateNote(){
  const fresh = SETTINGS.usd_rate_date === todayDam();
  const at = (SETTINGS.usd_rate_at || "").slice(11, 16);
  return `<div class="rate-note ${fresh ? "" : "stale"}">💵 سعر الصرف ${fresh ? "اليوم" : "(آخر سعر متوفر " + (SETTINGS.usd_rate_date || "—") + ")"}: <strong>${fmt(RATE())} ل.س</strong>${fresh && at ? " · تحديث " + at : ""}</div>`;
}
async function syncRate(){
  try {
    const { data, error } = await db.rpc("refresh_usd_rate");
    if (error || !data) return;
    if (data.rate) SETTINGS.usd_rate = String(data.rate);
    if (data.date) SETTINGS.usd_rate_date = String(data.date);
    if (data.at) SETTINGS.usd_rate_at = String(data.at).length > 5 ? String(data.at) : data.date + " " + data.at;
    renderDash(); renderDay(); renderStats();
  } catch (_) {}
}
setInterval(() => { if (panel.style.display === "block") syncRate(); }, 30 * 60 * 1000);
document.addEventListener("visibilitychange", () => { if (!document.hidden && panel.style.display === "block") syncRate(); });

const kpi = (l, v, neg, hero) => `<div class="kpi ${hero ? "hero" : ""}"><div class="l">${l}</div><div class="v ${neg && v ? "neg" : ""}">${fmtSYP(v)}</div>${usdLine(v)}</div>`;

const dashMonth = document.getElementById("dashMonth");
dashMonth.value = todayDam().slice(0, 7);
dashMonth.addEventListener("change", renderDash);

function renderDash(){
  const ym = dashMonth.value;
  const mE = ENTRIES.filter(e => inMonth(e, ym));
  const m = totals(mE);
  const R = realOf(ym);
  const share = k => +(SETTINGS[k] || .5);
  const pn = SETTINGS.partner_name || "الشريك";

  renderCapital();
  document.getElementById("kpis").innerHTML = `
    ${rateNote()}
    ${kpi("إيراد الحلاقة والخدمات", m.hRev)}
    ${kpi("عمولات الحلاقين", m.hComm)}
    ${kpi("صافي الحلاقة", m.hNet)}
    ${kpi("مبيعات المنتجات", m.productSales)}
    ${kpi("إيراد الكوفي", m.coffee)}
    ${kpi("المصاريف التشغيلية", m.exp, true)}
    ${m.inv - m.invExp ? kpi("🛍 بضاعة جديدة (رأس مال مشغّل)", m.inv - m.invExp) : ""}
    ${m.invExp ? kpi("🛍 شراء بضاعة (للبيع)", m.invExp, true) : ""}
    ${kpi("💼 رأس المال بالبضاعة (مخزون)", stockCapital())}
    ${kpi("صافي الربح التشغيلي", m.profit)}
    ${kpi("🏠 الأجار (" + R.f.rentUsd.toFixed(0) + "$ بالشهر)", R.f.rent, true)}
    ${kpi(R.f.elecActual ? "⚡ الكهرباء (الفاتورة محسوبة بالمصاريف)" : "⚡ الكهرباء (تقديري)", R.f.elec, true)}
    ${R.f.other ? kpi("مصاريف ثابتة تانية", R.f.other, true) : ""}
    ${kpi("✨ الصافي الحقيقي (بعد الأجار والكهرباء)", R.real, false, true)}
    ${kpi("حصة زيد (حلاقة " + Math.round(R.os * 100) + "% · كوفي " + Math.round(R.cos * 100) + "%)", R.owner - R.ownerDraw)}
    ${kpi("حصة " + pn + " (حلاقة " + Math.round(R.ps * 100) + "% · كوفي " + Math.round(R.cps * 100) + "%)" + (R.partnerDraw ? " بعد السلف" : ""), R.partner - R.partnerDraw)}
  `;

  const rows = BARBERS.map(b => {
    const list = mE.filter(e => BARBER_TYPES.includes(e.type) && e.detail === b.name);
    let cnt = 0, rev = 0, comm = 0;
    list.forEach(e => { const c = calc(e); cnt += +e.count || 0; rev += c.rev; comm += c.comm; });
    return `<tr><td><strong>${b.name}</strong></td><td>${cnt}</td><td>${fmt(rev)}</td><td>${fmt(comm)}</td><td>${fmt(rev - comm)}</td></tr>`;
  }).join("");
  document.getElementById("barberStats").innerHTML =
    `<table><tr><th>الحلاق</th><th>عدد</th><th>الإيراد</th><th>العمولة</th><th>صافي للمحل</th></tr>${rows}</table>`;

  const isExp = e => (e.type === "مصروف" || e.type === "مصروف شهري" || e.type === "مصروف ممول") && !isCapBuy(e);
  const exRows = EXPCATS.map(c => {
    const mv = mE.filter(e => isExp(e) && e.detail === c.name).reduce((s, e) => s + (+e.amount || 0), 0);
    const av = ENTRIES.filter(e => isExp(e) && e.detail === c.name).reduce((s, e) => s + (+e.amount || 0), 0);
    return av || mv ? `<tr><td>${c.name}</td><td>${fmt(mv)}</td><td>${fmt(av)}</td></tr>` : "";
  }).join("");
  document.getElementById("expStats").innerHTML = exRows
    ? `<table><tr><th>البند</th><th>هذا الشهر</th><th>الإجمالي</th></tr>${exRows}</table>`
    : `<div class="empty">ما في مصاريف مسجلة بعد</div>`;

  const dE = ENTRIES.filter(e => e.type === "دولار");
  const syp = dE.reduce((s, e) => s + (+e.amount || 0), 0);
  const usdBy = acc => dE.filter(e => e.detail === acc).reduce((s, e) => s + calc(e).usd, 0);
  const usdAll = dE.reduce((s, e) => s + calc(e).usd, 0);
  document.getElementById("usdStats").innerHTML = `<table>
    <tr><td>ليرة انقلبت لدولار</td><td>${fmtSYP(syp)}</td></tr>
    <tr><td>إجمالي الدولار</td><td><strong>${usdAll.toFixed(2)} $</strong></td></tr>
    <tr><td>منه للمحل</td><td>${usdBy("المحل").toFixed(2)} $</td></tr>
    <tr><td>منه حصة زيد</td><td>${usdBy("حصتي").toFixed(2)} $</td></tr>
    <tr><td>منه حصة ${pn}</td><td>${usdBy("حصة " + pn).toFixed(2)} $</td></tr>
    <tr><td>منه ${RENT_ACC}</td><td>${usdBy(RENT_ACC).toFixed(2)} $</td></tr>
  </table>`;

  const months = [...new Set(ENTRIES.map(e => e.entry_date.slice(0, 7)))].sort().reverse();
  document.getElementById("monthsStats").innerHTML = months.length
    ? `<table><tr><th>الشهر</th><th>حلاقة</th><th>منتجات</th><th>كوفي</th><th>مصاريف</th><th>الربح التشغيلي</th><th>أجار وكهرباء</th><th>✨ الصافي الحقيقي</th></tr>` +
      months.map(mm => { const t = totals(ENTRIES.filter(e => inMonth(e, mm))), f = fixedOf(mm);
        return `<tr><td>${mm}</td><td>${fmt(t.hNet)}</td><td>${fmt(t.products)}</td><td>${fmt(t.coffee)}</td><td class="neg">${fmt(t.exp + t.invExp)}</td><td>${fmt(t.profit)}</td><td class="neg">${f.total ? fmt(f.total) : "—"}</td><td><strong>${fmt(t.profit - f.total)}</strong></td></tr>`; }).join("") + `</table>`
    : `<div class="empty">لسا ما في بيانات</div>`;

  renderRent(usdBy(RENT_ACC));
  renderCash();
}

function renderCash(){
  // رصيد صندوق تموز (شغل النظام من 1 تموز)
  const CASH_START = "2026-07-01";
  let sypIn = 0, exp = 0, comm = 0, toUsd = 0, draw = 0, cofIn = 0, cofExp = 0, cofOut = 0, zShop = 0, zCof = 0, zUsdShop = 0, zUsdCof = 0, cofToUsd = 0, usdShop = 0, usdCof = 0, rentUsd = 0, drawerUsd = 0;
  const PERF_IN_DRAWER = "2026-11-04"; // من هاليوم العطر بيفوت عدرج الحلاقة (سوري عالسوري، دولار عالدولار)
  ENTRIES.forEach(e => {
    if (e.entry_date < CASH_START) return;
    const c = calc(e);
    if (e.type === "حلاقة" || e.type === "خدمة") { sypIn += c.rev; comm += c.comm; }
    if (e.type === "منتج") sypIn += c.rev; // سعر البيع الكامل (التكلفة مسجّلة كمصروف بضاعة)
    if (e.type === "كوفي") cofIn += c.rev;
    if (e.type === "تسوية") sypIn += c.rev;
    if (e.type === "عطر" && e.entry_date >= PERF_IN_DRAWER) {
      if (e.detail === "دولار") drawerUsd += (+e.amount || 0); else sypIn += (+e.cost || 0);
    }
    if (e.type === "مصروف" || e.type === "مصروف شهري") {
      if (e.detail === "مصاريف كوفي") cofExp += (+e.amount || 0);
      else exp += (+e.amount || 0);
    }
    if (e.type === "دولار" && e.detail === RENT_ACC && +e.rate === 1) {
      // نقل دولار جاهز من صندوق زيد للمؤونة: بيطلع من صندوق زيد وبيدخل المؤونة — ما بيمس الليرة
      const a = +e.amount || 0;
      rentUsd += a; if (e.sub !== "عطور") usdShop -= a; // sub=عطور: دولار العطور راح عالمؤونة مباشرة، ما مرّ بصندوق زيد
    } else if (e.type === "دولار") {
      const a = +e.amount || 0;
      if (e.detail === "صندوق الكوفي" || e.detail === "صندوق زيد — كوفي") usdCof += c.usd;
      else if (e.detail === "مؤونة الأجار") rentUsd += c.usd; // محجوزة — ذمة برا الصندوق
      else if (e.detail === "درج الحلاقة — دولار") drawerUsd += c.usd; // زبون دفع دولار / صرفة جوّا الدرج: الليرة بتطلع والدولار بيضل بالدرج
      else usdShop += c.usd;
      if (e.detail === "صندوق زيد — حلاقة") zUsdShop += a;
      else if (e.detail === "صندوق زيد — كوفي") zUsdCof += a;
      else if (e.detail === "صندوق الكوفي") cofToUsd += a;
      else toUsd += a;
    }
    if (e.type === "نقل" && e.sub === "عطور") return; // صندوق العطور القديم (قبل 4/11) — ما بيمس صندوق الحلاقة ولا الكوفي
    if (e.type === "نقل" && e.sub === "دولار") { const a = +e.amount || 0; drawerUsd -= a; usdShop += a; return; } // دولار طلع من درج الحلاقة لصندوق زيد (المبلغ بالدولار)
    if (e.type === "نقل") {
      const a = +e.amount || 0;
      if (e.sub === "كوفي") { cofOut += a; if (e.detail === "صندوق زيد") zCof += a; }
      else { draw += a; if (e.detail === "صندوق زيد") zShop += a; }
    }
  });
  const julySyp = sypIn - comm - exp - toUsd;   // النقل ما بينقص — بس بيغيّر مكان الفلوس
  const withPartner = julySyp - draw;            // باقي بصندوق الشريك
  const heldByYou = draw + (+(SETTINGS.opening_syp || 0)) - zUsdShop; // صندوق زيد: المنقول + ليرة ما قبل تموز

  // التحويشة (ما قبل تموز) — من الإعدادات
  const openSyp = +(SETTINGS.opening_syp || 0);
  const openUsd = +(SETTINGS.opening_usd || 0);

  // الصندوق الفعلي — ليرة ودولار منفصلين (بدون تحويل)
  const totalSyp = julySyp + openSyp;
  const totalUsd = openUsd + usdShop + usdCof;

  document.getElementById("cashStats").innerHTML = `<table>
    <tr><td><strong>رصيد الليرة</strong></td><td class="pos"><strong style="font-size:1.2rem">${fmtSYP(withPartner + zShop + openSyp - zUsdShop)}</strong></td></tr>
    <tr><td><strong>رصيد الدولار</strong></td><td class="pos"><strong style="font-size:1.2rem">${Math.round(openUsd + usdShop)} $</strong></td></tr>
    <tr><td colspan="2" style="padding-top:14px;font-size:.8rem;opacity:.55;font-weight:800">التفصيل ↓</td></tr>
    <tr><td>&nbsp;&nbsp;دخل ليرة (حلاقة + خدمات + منتجات + عطر من 4/11)</td><td class="pos">${fmtSYP(sypIn)}</td></tr>
    <tr><td>&nbsp;&nbsp;− عمولات الحلاقين</td><td class="neg">${fmtSYP(comm)}</td></tr>
    <tr><td>&nbsp;&nbsp;− مصاريف</td><td class="neg">${fmtSYP(exp)}</td></tr>
    <tr><td>&nbsp;&nbsp;− ليرة انقلبت دولار</td><td class="neg">${fmtSYP(toUsd)} <span style="opacity:.6">(${usdShop.toFixed(0)}$)</span></td></tr>
    <tr><td><strong>&nbsp;&nbsp;= صافي الحلاقة (تموز)</strong></td><td><strong>${fmtSYP(julySyp)}</strong></td></tr>
    <tr><td colspan="2" style="padding-top:12px;font-size:.8rem;opacity:.55;font-weight:800">وين الفلوس؟ ↓</td></tr>
    <tr><td>&nbsp;&nbsp;صندوق الشريك (درج الحلاقة)</td><td>${fmtSYP(withPartner)}${drawerUsd ? ` + ${Math.round(drawerUsd * 100) / 100} $` : ""}</td></tr>
    <tr><td>&nbsp;&nbsp;<strong>🏦 صندوق زيد — ليرة</strong></td><td><strong>${fmtSYP(zShop + openSyp - zUsdShop)}</strong></td></tr>
    <tr><td>&nbsp;&nbsp;<strong>💵 صندوق زيد — دولار</strong></td><td><strong>${Math.round(openUsd + usdShop)} $</strong></td></tr>
    <tr><td>&nbsp;&nbsp;<strong>🏦 صندوق زيد — مؤونة (بنك)</strong></td><td><strong>${Math.round(rentUsd)} $</strong></td></tr>
  </table>`;

  const cofBox = document.getElementById("coffeeCash");
  if (cofBox) cofBox.innerHTML = `<table>
    <tr><td><strong>رصيد الليرة</strong></td><td class="pos"><strong style="font-size:1.2rem">${fmtSYP(cofIn - cofExp - cofOut - cofToUsd + (zCof - zUsdCof))}</strong></td></tr>
    <tr><td><strong>رصيد الدولار</strong></td><td class="pos"><strong style="font-size:1.2rem">${usdCof.toFixed(0)} $</strong></td></tr>
    <tr><td colspan="2" style="padding-top:14px;font-size:.8rem;opacity:.55;font-weight:800">التفصيل ↓</td></tr>
    <tr><td>&nbsp;&nbsp;مبيعات الكوفي</td><td class="pos">${fmtSYP(cofIn)}</td></tr>
    <tr><td>&nbsp;&nbsp;− مصاريف الكوفي</td><td class="neg">${fmtSYP(cofExp)}</td></tr>
    <tr><td>&nbsp;&nbsp;− ليرة انقلبت دولار</td><td class="neg">${fmtSYP(cofToUsd + zUsdCof)} <span style="opacity:.6">(${usdCof.toFixed(0)}$)</span></td></tr>
    <tr><td><strong>&nbsp;&nbsp;= صافي الكوفي (تموز)</strong></td><td><strong>${fmtSYP(cofIn - cofExp - cofToUsd - zUsdCof)}</strong></td></tr>
    <tr><td colspan="2" style="padding-top:12px;font-size:.8rem;opacity:.55;font-weight:800">وين الفلوس؟ ↓</td></tr>
    <tr><td>&nbsp;&nbsp;بصندوق الكوفي</td><td>${fmtSYP(cofIn - cofExp - cofOut - cofToUsd)}</td></tr>
    <tr><td>&nbsp;&nbsp;<span style="color:var(--danger,#a33)">⚠️ دين الكوفي للموردين</span> <span style="opacity:.6;font-size:.8rem" id="cofSupNote"></span></td><td class="neg" id="cofSupDebt">…</td></tr>
    <tr><td>&nbsp;&nbsp;<span style="color:var(--danger,#a33)">⚠️ دين الكوفي لدرج الحلاقة</span></td><td class="neg">${fmtSYP(ENTRIES.filter(e => e.type === "نقل" && (e.detail || "").startsWith("دين الكوفي")).reduce((t, e) => t + (+e.amount || 0), 0) - ENTRIES.filter(e => e.type === "نقل" && (e.detail || "").startsWith("سداد دين الكوفي")).reduce((t, e) => t + (+e.amount || 0), 0))}</td></tr>
    <tr><td>&nbsp;&nbsp;<strong>🏦 صندوق زيد — ليرة</strong></td><td><strong>${fmtSYP(zCof - zUsdCof)}</strong></td></tr>
    <tr><td>&nbsp;&nbsp;<strong>💵 صندوق زيد — دولار</strong></td><td><strong>${usdCof.toFixed(0)} $</strong></td></tr>
    ${coffeeSplitRows()}
  </table>`;
  renderPerfumeBox(cofBox);
}

// 🧴 بطاقة العطور — للإحصاء. لحد 3/11 كان إلو صندوق لحالو؛ من 4/11 مصاريه بتفوت عدرج الحلاقة (شوف renderCash).
// الدفعة #1: 96 قنينة بتكلفة 1,008$ (مسجّلة سابقاً كمصروف ممول). المبيعات القديمة (قبل الفصل) كانت «منتج» ودخلت صندوق الحلاقة.
const PERFUME_BATCH = { bottles: 96, costUsd: 1008 };
function renderPerfumeBox(anchor){
  let box = document.getElementById("perfumeBox");
  if (!box){
    const host = anchor && anchor.closest(".card"); if (!host) return;
    const card = document.createElement("div"); card.className = "card";
    card.innerHTML = `<h2>🧴 صندوق العطور</h2><div class="table-scroll" id="perfumeBox"></div>`;
    host.after(card); box = card.querySelector("#perfumeBox");
  }
  // بيعة «عطر»: amount = قيمة البيعة بالدولار · cost = الليرة اللي انقبضت جوّا (0 إذا انقبض دولار) · count = عدد القناني.
  // النقل من الصندوق (نقل · sub عطور): detail فيه "دولار" يعني المبلغ بالدولار، غير هيك ليرة.
  const isPerf = e => e.type === "عطر";
  const sum = (l, f) => l.reduce((s, e) => s + f(e), 0);
  const nw = ENTRIES.filter(isPerf), out = ENTRIES.filter(e => e.type === "نقل" && e.sub === "عطور");
  const val = e => +e.amount || 0, sypIn = e => +e.cost || 0, cnt = e => +e.count || 1;
  const outUsd = e => /دولار|\$/.test(e.detail || "");
  const sold = sum(nw, cnt), total = sum(nw, val), sypTotal = sum(nw, sypIn);
  const old = nw.filter(e => e.entry_date < "2026-11-04"); // الصندوق القديم بس — بعد 4/11 المصاري بالدرج
  const usdCash = sum(old.filter(e => !sypIn(e)), val) - sum(out.filter(outUsd), val);
  const sypCash = sum(old, sypIn) - sum(out.filter(e => !outUsd(e)), val);
  box.innerHTML = `<table>
    <tr><td><strong>مبيعات عطر بوب</strong></td><td class="pos"><strong style="font-size:1.2rem">${fmt(total)} $</strong> <span style="opacity:.7">(${sold} قنينة)</span></td></tr>
    <tr><td>&nbsp;&nbsp;جوّاتهم مقبوض سوري</td><td>(${fmtSYP(sypTotal)})</td></tr>
    <tr><td colspan="2" style="padding-top:10px;font-size:.8rem;opacity:.6">من 4/11 مصاري العطر بتفوت عدرج الحلاقة — هالبطاقة للإحصاء بس${(usdCash || sypCash) ? ` · باقي من الصندوق القديم: ${fmt(usdCash)} $ + ${fmtSYP(sypCash)}` : ""}</td></tr>
    <tr><td colspan="2" style="padding-top:12px;font-size:.8rem;opacity:.55;font-weight:800">الدفعة #1 ↓</td></tr>
    <tr><td>&nbsp;&nbsp;انباع / الباقي</td><td>${sold} / ${PERFUME_BATCH.bottles - sold} قنينة</td></tr>
    <tr><td>&nbsp;&nbsp;<strong>استرداد التكلفة</strong></td><td><strong>${fmt(total)}$ من ${PERFUME_BATCH.costUsd}$</strong> <span style="opacity:.6">(${Math.round(total / PERFUME_BATCH.costUsd * 100)}%)</span></td></tr>
  </table>`;
}

// ☕ شراكة الكوفي: صندوق الكوفي مع بلال — زيد 80% / بلال 20%.
// محمود كان بفترة تجربة من 1/10 وطلع (21/10/2026) — ما إلو حصة، ومبيعات ومصاريف فترتو رجعت لصندوق الكوفي تبع بلال.
function coffeeSplitRows(){
  const cofRev = ENTRIES.filter(e => e.type === "كوفي").reduce((s, e) => s + (+e.amount || 0), 0);
  const cofEx  = ENTRIES.filter(e => (e.type === "مصروف" || e.type === "مصروف شهري") && e.detail === "مصاريف كوفي").reduce((s, e) => s + (+e.amount || 0), 0);
  const net = cofRev - cofEx;
  return `
    <tr><td colspan="2" style="padding-top:14px;font-size:.8rem;opacity:.55;font-weight:800">شراكة الكوفي ↓</td></tr>
    <tr><td>&nbsp;&nbsp;صافي الكوفي</td><td>${fmtSYP(net)}</td></tr>
    <tr><td>&nbsp;&nbsp;&nbsp;&nbsp;حصة بلال 20% <span style="opacity:.6">(بذمة آخر السنة)</span></td><td>${fmtSYP(Math.round(net * 0.2))}</td></tr>
    <tr><td>&nbsp;&nbsp;&nbsp;&nbsp;حصة زيد 80% <span style="opacity:.6">(استرداد رأس المال)</span></td><td>${fmtSYP(Math.round(net * 0.8))}</td></tr>`;
}

function renderRent(collected){
  const yearly = +(SETTINGS.rent_usd_yearly || 11000);
  const paidUntilStr = SETTINGS.rent_paid_until || "2027-02-20";
  const paidUntil = new Date(paidUntilStr + "T00:00:00");
  const leaseStart = new Date(paidUntil); leaseStart.setFullYear(leaseStart.getFullYear() - 1);
  const now = new Date();

  const monthly = yearly / 12;
  let elapsed = (now.getFullYear() - leaseStart.getFullYear()) * 12 + (now.getMonth() - leaseStart.getMonth());
  if (now.getDate() >= leaseStart.getDate()) elapsed += 1;
  elapsed = Math.min(12, Math.max(0, elapsed));

  const shouldHave = elapsed * monthly;
  const gap = shouldHave - collected;
  const daysLeft = Math.max(0, Math.ceil((paidUntil - now) / 86400000));
  const pct = Math.min(100, Math.round((collected / yearly) * 100));
  const [Y, M, D] = paidUntilStr.split("-");
  const dueTxt = `${+D}/${+M}/${Y}`;

  document.getElementById("rentStats").innerHTML = `
    <table>
      <tr><td>الأجار السنوي</td><td><strong>${yearly.toFixed(0)} $</strong> — مدفوع لغاية ${dueTxt}</td></tr>
      <tr><td>المطلوب تحطوه عالجنب كل شهر</td><td><strong>${monthly.toFixed(2)} $</strong></td></tr>
      <tr><td>المفروض مجمّع لهلق (${elapsed} شهر من 12)</td><td>${shouldHave.toFixed(2)} $</td></tr>
      <tr><td>المجمّع فعلياً (حركات الدولار على حساب “${RENT_ACC}”)</td><td><strong>${collected.toFixed(2)} $</strong></td></tr>
      <tr><td>${gap > 0 ? "ناقصكن لتمشو عالجدول" : "زيادة عن الجدول 👌"}</td><td class="${gap > 0 ? "neg" : "pos"}"><strong>${Math.abs(gap).toFixed(2)} $</strong></td></tr>
      <tr><td>باقي عالدفعة الجاية</td><td>${daysLeft} يوم</td></tr>
    </table>
    <div class="rent-bar"><i style="width:${pct}%"></i></div>
    <div style="font-size:.82rem;opacity:.6">جاهزين ${pct}% من دفعة السنة الجاية — سجّلوا التحويلات من السجل اليومي ← دولار ← حساب “${RENT_ACC}”</div>`;
}

/* ---------- daily summary ---------- */
const dayPick = document.getElementById("dayPick");
dayPick.value = todayDam();
dayPick.addEventListener("change", renderDay);

function renderDay(){
  const d = dayPick.value;
  // المصاريف (عادي + شهري) ما بتظهر بصورة اليوم — بس بالملخص الشهري
  const list = ENTRIES.filter(e => e.entry_date === d && e.type !== "مصروف شهري" && e.type !== "مصروف" && e.type !== "مصروف ممول");
  const t = totals(list);
  // إجمالي اليوم = الكاش الفعلي اللي دخل
  const total = t.hRev + t.productSales + t.coffee + t.settle;
  const shopShare = total - t.hComm;
  // مصاريف الدرج لهاليوم (بلا مصاريف الكوفي وبلا الممولة من برا الدرج) — نفس صافي الدرج بالاستقبال
  const dayExp = ENTRIES.filter(e => e.entry_date === d && (e.type === "مصروف" || e.type === "مصروف شهري") && e.detail !== "مصاريف كوفي").reduce((s, e) => s + (+e.amount || 0), 0);
  const drawerNet = t.hRev + t.productSales + t.settle - t.hComm - dayExp;

  document.getElementById("dayKpis").innerHTML = `
    ${rateNote()}
    ${kpi("إجمالي اليوم (الكاش الداخل)", total, false, true)}
    ${kpi("إيراد الحلاقة والخدمات", t.hRev)}
    ${kpi("مبيعات المنتجات", t.productSales)}
    ${kpi("إيراد الكوفي", t.coffee)}
    ${kpi("حصة الحلاقين", t.hComm)}
    ${kpi("حصة المحل", shopShare)}
    ${kpi("مصاريف اليوم", dayExp, true)}
    ${kpi("صافي درج الحلاقة (بعد المصاريف)", drawerNet, false, true)}
  `;

  const rows = BARBERS.map(b => {
    const bl = list.filter(e => BARBER_TYPES.includes(e.type) && e.detail === b.name);
    if (!bl.length) return "";
    let cnt = 0, rev = 0, comm = 0;
    bl.forEach(e => { const c = calc(e); cnt += +e.count || 0; rev += c.rev; comm += c.comm; });
    return `<tr><td><strong>${b.name}</strong></td><td>${cnt}</td><td>${fmt(rev)}</td><td>${fmt(comm)}</td><td>${fmt(rev - comm)}</td></tr>`;
  }).join("");
  document.getElementById("dayBarbers").innerHTML = rows
    ? `<table><tr><th>الحلاق</th><th>عدد الحلاقات</th><th>المبيعات</th><th>حصة الحلاق</th><th>صافي للمحل</th></tr>${rows}</table>`
    : `<div class="empty">ما في حركات حلاقين بهاليوم بعد</div>`;
}

function renderLogForm(){
  document.getElementById("eDate").value = todayDam();
  syncLogForm();
  document.getElementById("eType").addEventListener("change", syncLogForm);
  document.getElementById("eSub").addEventListener("change", syncSubUI);
  ["eDetail", "eCount", "eAmount", "eDate", "eCost", "eExtra"].forEach(id => {
    document.getElementById(id).addEventListener("input", commPreview);
    document.getElementById(id).addEventListener("change", commPreview);
  });
  document.getElementById("eAdd").addEventListener("click", addEntry);
  document.getElementById("eCancel").addEventListener("click", cancelEdit);
}
function syncLogForm(){
  const t = document.getElementById("eType").value;
  const dSel = document.getElementById("eDetail");
  const sSel = document.getElementById("eSub");
  const show = (id, on) => document.getElementById(id).style.display = on ? "" : "none";
  show("fDetail", t !== "كوفي");
  show("fSub", t === "حلاقة" || t === "خدمة" || t === "كوفي" || t === "نقل");
  show("fProdSelect", t === "منتج");
  show("fProdName", false);
  show("fCost", t === "منتج");
  show("fExtra", t === "منتج");
  show("fCount", t === "حلاقة" || t === "خدمة" || t === "كوفي");
  show("fRate", t === "دولار");
  document.getElementById("lAmount").textContent =
    t === "حلاقة" ? "خدمات إضافية (ل.س)" : t === "منتج" ? "سعر البيع (ل.س)" : t === "كوفي" ? "المبلغ (ل.س) — تلقائي مع المشروب" : "المبلغ (ل.س)";
  document.querySelector("#fCount label").textContent = t === "حلاقة" ? "عدد الحلاقات" : "العدد";
  const lD = document.getElementById("lDetail");
  const lS = document.getElementById("lSub");
  const activeBarbers = BARBERS.filter(b => b.active !== false);
  if (t === "حلاقة" || t === "خدمة") { lD.textContent = "الحلاق"; dSel.innerHTML = activeBarbers.map(b => `<option>${b.name}</option>`).join(""); }
  if (t === "منتج") {
    lD.textContent = "البائع"; dSel.innerHTML = `<option value="المحل">🏪 المحل (بدون حلاق)</option>` + activeBarbers.map(b => `<option>${b.name}</option>`).join("");
    const pSel = document.getElementById("eProdSelect");
    pSel.innerHTML = PRODUCTS.filter(p => p.active !== false).map(p => `<option value="${p.name}">${p.name} — بيع ${fmt(p.price)} / تكلفة ${fmt(p.cost)}</option>`).join("") + `<option value="__manual">✏️ منتج آخر (يدوي)</option>`;
    pSel.onchange = applyProductPick;
    applyProductPick();
  }
  if (t === "حلاقة") { lS.textContent = "نوع الحلاقة"; sSel.innerHTML = Object.keys(CUT_PRICES()).map(n => [n, cutPriceAt(n, document.getElementById("eDate").value || todayDam())]).map(([n, p]) => `<option value="${n}">${n} — ${fmt(p)}</option>`).join("") + `<option value="آخر">آخر — سعر يدوي</option>`; }
  if (t === "خدمة") { lS.textContent = "الخدمة"; sSel.innerHTML = SERVICES.filter(s => s.active !== false && s.section === "عناية").map(s => `<option value="${s.name}">${s.name}${+s.price ? " — " + fmt(s.price) : " — حسب الطلب"}</option>`).join("") + `<option value="آخر">آخر — سعر يدوي</option>`; }
  if (t === "كوفي") { lS.textContent = "المشروب"; sSel.innerHTML = `<option value="">— مبلغ يدوي —</option>` + COFFEE.filter(c => c.active !== false).map(c => `<option value="${c.name}">${c.name} — ${fmt(c.price)}</option>`).join(""); }
  if (t === "مصروف" || t === "مصروف شهري" || t === "مصروف ممول") { lD.textContent = "البند"; dSel.innerHTML = EXPCATS.map(c => `<option>${c.name}</option>`).join(""); }
  if (t === "دولار") { lD.textContent = "من حساب مين"; dSel.innerHTML = ["صندوق المحل", "صندوق الكوفي", "صندوق زيد — حلاقة", "صندوق زيد — كوفي", RENT_ACC].map(x => `<option>${x}</option>`).join(""); }
  if (t === "نقل") { lS.textContent = "من أي صندوق"; sSel.innerHTML = `<option value="محل">💈 صندوق المحل</option><option value="كوفي">☕ صندوق الكوفي</option>`; lD.textContent = "لوين"; dSel.innerHTML = ["صندوق زيد", RENT_ACC, "سلفة زيد", "سلفة " + (SETTINGS.partner_name || "الشريك")].map(x => `<option>${x}</option>`).join(""); }
  syncSubUI();
}
function applyProductPick(){
  const pSel = document.getElementById("eProdSelect");
  const nameField = document.getElementById("fProdName");
  const sel = pSel.value;
  if (sel === "__manual") {
    nameField.style.display = "";
    document.getElementById("eProdName").value = "";
    document.getElementById("eAmount").value = "";
    document.getElementById("eCost").value = "";
  } else {
    nameField.style.display = "none";
    const p = PRODUCTS.find(x => x.name === sel);
    if (p) {
      document.getElementById("eProdName").value = p.name;
      document.getElementById("eAmount").value = +p.price || 0;
      document.getElementById("eCost").value = +p.cost || 0;
    }
  }
  commPreview();
}
function syncSubUI(){
  const t = document.getElementById("eType").value;
  const sub = document.getElementById("eSub").value;
  const custom = t === "خدمة" && sub === "آخر";
  document.getElementById("fAmount").style.display = (t === "خدمة" && !custom) ? "none" : "";
  if (custom) document.getElementById("lAmount").textContent = "سعر الخدمة (ل.س)";
  if (t === "حلاقة" && sub === "آخر") document.getElementById("lAmount").textContent = "سعر الحلاقة (ل.س)";
  commPreview();
}
function commPreview(){
  const box = document.getElementById("commPrev");
  const t = document.getElementById("eType").value;
  if (t === "منتج") {
    const sale = (+document.getElementById("eAmount").value || 0) + (+document.getElementById("eExtra").value || 0);
    const cost = +document.getElementById("eCost").value || 0;
    const profit = sale - cost;
    box.innerHTML = `
      <span class="tag t-حلاقة">سعر البيع: ${fmt(sale)} ل.س</span>
      <span class="tag t-مصروف">التكلفة: ${fmt(cost)} ل.س</span>
      <span class="tag t-دولار">الربح: ${fmt(profit)} ل.س</span>`;
    return;
  }
  if (!BARBER_TYPES.includes(t)) { box.innerHTML = ""; return; }
  const subVal = document.getElementById("eSub").value;
  const cnt = +document.getElementById("eCount").value || 0;
  let amount = +document.getElementById("eAmount").value || 0;
  let sub = null;
  if (t === "حلاقة") sub = subVal || "كامل";
  if (t === "خدمة") { sub = subVal; if (subVal !== "آخر") amount = svcPrice(subVal) * Math.max(1, cnt); }
  const e = { type: t, detail: document.getElementById("eDetail").value, entry_date: document.getElementById("eDate").value,
    count: t === "حلاقة" ? cnt : null, amount, sub };
  const c = calc(e);
  if (!c.rev) { box.innerHTML = ""; return; }
  const who = e.detail === "المحل" ? "المحل" : e.detail || "";
  box.innerHTML = `
    <span class="tag t-حلاقة">الإجمالي: ${fmt(c.rev)} ل.س</span>
    <span class="tag t-مصروف">عمولة ${who}: ${fmt(c.comm)} ل.س</span>
    <span class="tag t-دولار">صافي للمحل: ${fmt(c.net)} ل.س</span>`;
}
let EDIT_ID = null;
window.editEntry = id => {
  const e = ENTRIES.find(x => String(x.id) === String(id));
  if (!e) return;
  document.getElementById("eType").value = e.type;
  syncLogForm();
  document.getElementById("eDate").value = e.entry_date;
  if (e.type !== "كوفي" && e.detail) document.getElementById("eDetail").value = e.detail;
  if (e.type === "حلاقة" || e.type === "خدمة" || e.type === "كوفي") document.getElementById("eSub").value = e.sub || "";
  if (e.type === "منتج") {
    const pSel = document.getElementById("eProdSelect");
    const known = PRODUCTS.find(p => p.name === e.sub);
    pSel.value = known ? e.sub : "__manual";
    applyProductPick();
    if (!known) document.getElementById("eProdName").value = e.sub || "";
    document.getElementById("eAmount").value = e.amount ?? "";
    document.getElementById("eCost").value = e.cost ?? "";
    document.getElementById("eExtra").value = "";
  }
  document.getElementById("eCount").value = e.count ?? "";
  if (e.type !== "منتج") document.getElementById("eAmount").value = e.amount ?? "";
  document.getElementById("eRate").value = e.rate ?? "";
  document.getElementById("eNote").value = e.note || "";
  syncSubUI();
  EDIT_ID = e.id;
  document.getElementById("eAdd").textContent = "حفظ التعديل";
  document.getElementById("eCancel").style.display = "";
  document.getElementById("eDate").scrollIntoView({ behavior: "smooth", block: "center" });
};
function cancelEdit(){
  EDIT_ID = null;
  document.getElementById("eAdd").textContent = "إضافة";
  document.getElementById("eCancel").style.display = "none";
  ["eCount", "eAmount", "eRate", "eNote", "eProdName", "eCost", "eExtra"].forEach(i => document.getElementById(i).value = "");
  commPreview();
}
async function addEntry(){
  const t = document.getElementById("eType").value;
  const subVal = document.getElementById("eSub").value;
  const cnt = +document.getElementById("eCount").value || 0;
  let amount = +document.getElementById("eAmount").value || 0;
  let cost = 0;
  let sub = null;
  if (t === "حلاقة") sub = subVal || "كامل";
  if (t === "خدمة") { sub = subVal; if (subVal !== "آخر") amount = svcPrice(subVal) * Math.max(1, cnt); }
  if (t === "منتج") {
    const pSel = document.getElementById("eProdSelect").value;
    sub = pSel === "__manual" ? document.getElementById("eProdName").value.trim() : pSel;
    amount = amount + (+document.getElementById("eExtra").value || 0); // سعر البيع + إضافي
    cost = +document.getElementById("eCost").value || 0;
  }
  if (t === "نقل") sub = subVal || "محل";
  if (t === "كوفي" && subVal) { sub = subVal; amount = drinkPrice(subVal) * Math.max(1, cnt); }
  const e = {
    entry_date: document.getElementById("eDate").value,
    type: t,
    detail: t === "كوفي" ? null : document.getElementById("eDetail").value,
    count: (t === "حلاقة" || t === "خدمة" || (t === "كوفي" && subVal)) ? Math.max(t === "حلاقة" ? 0 : 1, cnt) : null,
    amount: amount,
    cost: t === "منتج" ? cost : 0,
    rate: t === "دولار" ? +document.getElementById("eRate").value || null : null,
    sub: sub,
    note: document.getElementById("eNote").value.trim() || null,
  };
  if (!e.entry_date) return toast("اختار التاريخ");
  if (t === "حلاقة" && !e.count && !e.amount) return toast("اكتب عدد الحلاقات");
  if (t === "حلاقة" && e.sub === "آخر" && !e.amount) return toast("اكتب سعر الحلاقة");
  if (t === "خدمة" && !e.sub) return toast("اختار الخدمة");
  if (t === "خدمة" && e.sub === "آخر" && !e.amount) return toast("اكتب سعر الخدمة");
  if (t === "خدمة" && !e.count) e.count = 1;
  if (t === "منتج" && !e.sub) return toast("اكتب اسم المنتج");
  if (t !== "حلاقة" && t !== "خدمة" && !e.amount) return toast("اكتب المبلغ");
  if (t === "دولار" && !e.rate) return toast("اكتب سعر الصرف");
  const { error } = EDIT_ID
    ? await db.from("entries").update(e).eq("id", EDIT_ID)
    : await db.from("entries").insert(e);
  if (error) return toast("صار خطأ بالحفظ");
  toast(EDIT_ID ? "اتعدلت ✓" : "انحفظت ✓");
  if (EDIT_ID) cancelEdit();
  document.getElementById("eCount").value = ""; document.getElementById("eAmount").value = "";
  document.getElementById("eRate").value = ""; document.getElementById("eNote").value = "";
  document.getElementById("eProdName").value = "";
  document.getElementById("eCost").value = ""; document.getElementById("eExtra").value = "";
  await loadAll(); renderLog(); renderDay(); renderDash(); renderPartners(); renderCoffeeInvest(); renderStats();
}
let LOG_SHOWN = 40;
function renderLog(){
  const rows = ENTRIES.slice(0, LOG_SHOWN).map(e => {
    const c = calc(e);
    const isExp = e.type === "مصروف" || e.type === "مصروف شهري" || e.type === "مصروف ممول";
    const val = e.type === "دولار" ? c.usd.toFixed(2) + " $" : fmtSYP(Math.abs(isExp ? c.net : c.rev || c.net));
    const bayan = (e.detail || "—") + (e.sub ? " · " + e.sub : "");
    const isB = BARBER_TYPES.includes(e.type);
    const commTxt = isB ? fmt(c.comm) : "—";
    const netTxt = isB ? fmt(c.net) : (e.type === "كوفي" ? fmt(c.net) : "—");
    return `<tr>
      <td>${e.entry_date}</td>
      <td><span class="tag t-${(e.type === "مصروف شهري" || e.type === "مصروف ممول") ? "مصروف" : (e.type === "نقل" || e.type === "تسوية") ? "دولار" : e.type === "عطر" ? "منتج" : e.type}">${e.type}</span></td>
      <td>${bayan}</td>
      <td>${e.count ?? "—"}</td>
      <td class="${isExp ? "neg" : ""}">${isExp ? "−" : ""}${val}</td>
      <td class="neg">${commTxt}</td>
      <td class="pos"><strong>${netTxt}</strong></td>
      <td>${e.note || ""}</td>
      <td style="white-space:nowrap"><button class="mini" onclick="editEntry('${e.id}')">تعديل</button> <button class="mini danger" onclick="delEntry('${e.id}')">حذف</button></td>
    </tr>`;
  }).join("");
  document.getElementById("logTable").innerHTML = rows
    ? `<tr><th>التاريخ</th><th>النوع</th><th>البيان</th><th>عدد</th><th>القيمة</th><th>العمولة</th><th>صافي للمحل</th><th>ملاحظات</th><th></th></tr>` + rows
    : `<tr><td class="empty">السجل فاضي — ضيف أول حركة من فوق</td></tr>`;

  const logTable = document.getElementById("logTable");
  let more = document.getElementById("logMore");
  if (!more && logTable) {
    more = document.createElement("div");
    more.id = "logMore";
    more.style.cssText = "text-align:center;margin-top:14px;display:flex;gap:8px;justify-content:center;align-items:center;flex-wrap:wrap";
    const host = logTable.closest("table") || logTable;
    (host.parentNode || logTable.parentNode).insertBefore(more, (host.nextSibling || null));
  }
  if (more) {
    const remaining = ENTRIES.length - LOG_SHOWN;
    if (remaining > 0) {
      more.innerHTML = `<button class="mini" onclick="showMoreLog()">▼ عرض المزيد (باقي ${remaining} حركة)</button>` +
        (LOG_SHOWN > 40 ? ` <button class="mini" onclick="showLessLog()">▲ عرض أقل</button>` : "");
    } else if (LOG_SHOWN > 40) {
      more.innerHTML = `<span style="opacity:.6;font-size:.85rem">عم تشوف كل الحركات (${ENTRIES.length})</span> <button class="mini" onclick="showLessLog()">▲ عرض أقل</button>`;
    } else {
      more.innerHTML = "";
    }
  }
}
window.showMoreLog = () => { LOG_SHOWN += 40; renderLog(); };
window.showLessLog = () => { LOG_SHOWN = 40; renderLog(); document.getElementById("logTable").scrollIntoView({ behavior: "smooth", block: "start" }); };
async function delEntry(id){
  if (!confirm("متأكد بدك تحذف هالحركة؟")) return;
  await db.from("entries").delete().eq("id", id);
  await loadAll(); renderLog(); renderDay(); renderDash(); renderPartners(); renderCoffeeInvest(); renderStats();
  toast("انحذفت");
}

const bookDate = document.getElementById("bookDate");
bookDate.value = todayDam();
bookDate.addEventListener("change", renderBookings);
document.getElementById("bookAll").addEventListener("click", () => { bookDate.value = ""; renderBookings(); });

async function renderBookings(){
  let q = db.from("bookings").select("*, barbers(name), services(name, price)").order("booking_date").order("booking_time");
  if (bookDate.value) q = q.eq("booking_date", bookDate.value);
  else q = q.gte("booking_date", todayDam());
  const { data } = await q;
  const STATES = ["جديد", "مؤكد", "منجز", "ملغى"];
  // عدد الحجوزات المعلّقة (بانتظار التأكيد) — للتنبيه
  const pending = (data || []).filter(b => b.status === "بانتظار التأكيد").length;
  const tab = document.querySelector('.tab[data-v="bookings"]');
  if (tab) tab.innerHTML = "📅 الحجوزات" + (pending ? ` <span style="background:#c0392b;color:#fff;border-radius:999px;padding:1px 8px;font-size:.75rem">${pending}</span>` : "");
  const rows = (data || []).map(b => {
    const isPending = b.status === "بانتظار التأكيد";
    return `<tr${isPending ? ' style="background:#fdf3e3"' : ''}>
    <td>${b.booking_date}<br><strong>${b.booking_time}</strong></td>
    <td><strong>${b.customer_name}</strong><br><a href="tel:${b.phone}" dir="ltr">${b.phone}</a></td>
    <td>${b.barbers?.name || "—"}</td>
    <td>${b.services?.name || "—"}</td>
    <td><span class="tag s-${b.status}">${b.status}</span>${isPending ? ' <span style="font-size:.72rem;opacity:.7">⚠️ ما أرسل واتساب</span>' : ''}</td>
    <td>${STATES.filter(s => s !== b.status).map(s =>
      `<button class="mini ${s === "ملغى" ? "danger" : ""}" onclick="setBooking('${b.id}','${s}')">${s}</button>`).join(" ")}</td>
  </tr>`;
  }).join("");
  document.getElementById("bookTable").innerHTML = rows
    ? `<tr><th>الموعد</th><th>الزبون</th><th>الحلاق</th><th>الخدمة</th><th>الحالة</th><th>تغيير</th></tr>` + rows
    : `<tr><td class="empty">ما في حجوزات ${bookDate.value ? "بهاليوم" : "قادمة"}</td></tr>`;
}
async function setBooking(id, status){
  await db.from("bookings").update({ status }).eq("id", id);
  renderBookings(); toast("تحدّثت الحالة ✓");
}

function renderSettings(){
  document.getElementById("svcTable").innerHTML = editTable(SERVICES, "services",
    [["name", "الخدمة", "text"], ["section", "القسم", ["حلاقة","عناية"]], ["price", "السعر", "number"], ["duration_min", "الدقائق", "number"], ["description", "وصف صغير (اختياري)", "text"]], true);
  const prodBox = document.getElementById("prodTable");
  if (prodBox) prodBox.innerHTML = editTable(PRODUCTS, "products",
    [["name", "المنتج", "text"], ["price", "سعر البيع", "number"], ["cost", "التكلفة", "number"]], true);
  document.getElementById("cofTable").innerHTML = editTable(COFFEE, "coffee_items",
    [["name", "المشروب", "text"], ["category", "الفئة", "text"], ["price", "السعر", "number"]], true);
  document.getElementById("barbTable").innerHTML = editTable(BARBERS, "barbers",
    [["name", "الاسم", "text"], ["title", "اللقب", "text"], ["commission", "العمولة (0.4 = 40%)", "number"]], true);
  document.getElementById("priceTable").innerHTML = editTable(PRICES, "price_periods",
    [["sub", "النوع", ["كامل", "شعر", "دقن", "طفل"]], ["from_date", "من تاريخ", "date"], ["price", "السعر", "number"], ["note", "ملاحظة", "text"]], false);
  const expBox = document.getElementById("expTable");
  if (expBox) expBox.innerHTML = editTable(EXPCATS, "expense_categories",
    [["name", "البند", "text"]], false, true);
  const cp = CUT_PRICES();
  document.getElementById("cutBox").innerHTML = `
    <div class="form-grid">
      <div class="field"><label>شعر</label><input class="cell" style="border:1px solid var(--line)" id="cpHair" type="number" value="${cp["شعر"]}"></div>
      <div class="field"><label>دقن</label><input class="cell" style="border:1px solid var(--line)" id="cpBeard" type="number" value="${cp["دقن"]}"></div>
      <div class="field"><label>كامل</label><input class="cell" style="border:1px solid var(--line)" id="cpFull" type="number" value="${cp["كامل"]}"></div>
      <div class="field"><label>طفل</label><input class="cell" style="border:1px solid var(--line)" id="cpKid" type="number" value="${cp["طفل"]}"></div>
      <div class="field"><label>نسبة الخدمات (0.5 = 50%)</label><input class="cell" style="border:1px solid var(--line)" id="cpSrv" type="number" step="0.05" value="${+SETTINGS.services_commission || .5}"></div>
      <button class="mini" onclick="saveCutPrices()">حفظ الأسعار والنسب</button>
    </div>`;
  document.getElementById("shareBox").innerHTML = `
    <div class="form-grid">
      <div class="field"><label>حصة زيد</label><input class="cell" style="border:1px solid var(--line)" id="shOwner" type="number" step="0.05" value="${SETTINGS.owner_share || .5}"></div>
      <div class="field"><label>حصة ${SETTINGS.partner_name || "الشريك"}</label><input class="cell" style="border:1px solid var(--line)" id="shPartner" type="number" step="0.05" value="${SETTINGS.partner_share || .5}"></div>
      <button class="mini" onclick="saveShares()">حفظ النسب</button>
    </div>
    <div style="border-top:1px solid var(--line);margin:18px 0 14px"></div>
    <h2 style="font-size:.98rem">🏠⚡ المصاريف الثابتة (للصافي الحقيقي)</h2>
    <p class="muted" style="margin:-6px 0 12px">أرقام بس للحساب — ما بتنسجل ولا بتنقل شي للمؤونة. الأجار بينقسم على 12 بسعر آخر كل شهر، والكهرباء تقديري لحد ما تنسجل الفاتورة. الحلاقة بتتحمّلهم، والكوفي لا.</p>
    <div class="form-grid">
      <div class="field"><label>الأجار السنوي ($)</label><input class="cell" style="border:1px solid var(--line)" id="fxRent" type="number" value="${SETTINGS.rent_usd_yearly || 11000}"></div>
      <div class="field"><label>الكهرباء بالشهر (ليرة قديمة)</label><input class="cell" style="border:1px solid var(--line)" id="fxElec" type="number" value="${SETTINGS.elec_monthly || 2000000}"></div>
      <div class="field"><label>مصاريف ثابتة تانية بالشهر</label><input class="cell" style="border:1px solid var(--line)" id="fxOther" type="number" value="${SETTINGS.fixed_other_monthly || 0}"></div>
      <div class="field"><label>حصة زيد من الكوفي (0.8 = 80%)</label><input class="cell" style="border:1px solid var(--line)" id="fxCof" type="number" step="0.05" value="${SETTINGS.coffee_owner_share || .8}"></div>
      <button class="mini" onclick="saveFixed()">حفظ المصاريف الثابتة</button>
    </div>`;
  const shopBox = document.getElementById("shopBox");
  if (shopBox) shopBox.innerHTML = `
    <div class="form-grid">
      <div class="field"><label>العنوان (بيظهر بأسفل الموقع)</label><input class="cell" style="border:1px solid var(--line)" id="shopAddr" type="text" value="${SETTINGS.shop_address || ""}"></div>
      <div class="field"><label>حساب إنستغرام (بدون @)</label><input class="cell" style="border:1px solid var(--line)" id="shopInsta" type="text" value="${SETTINGS.shop_instagram || ""}"></div>
      <div class="field"><label>نص ساعات الدوام</label><input class="cell" style="border:1px solid var(--line)" id="shopHours" type="text" value="${SETTINGS.shop_hours_text || ""}"></div>
      <div class="field"><label>وقت الفتح (للحجز)</label><input class="cell" style="border:1px solid var(--line)" id="shopOpen" type="time" value="${SETTINGS.open_time || "11:00"}"></div>
      <div class="field"><label>وقت الإغلاق (للحجز)</label><input class="cell" style="border:1px solid var(--line)" id="shopClose" type="time" value="${SETTINGS.close_time || "23:00"}"></div>
      <button class="mini" onclick="saveShopInfo()">حفظ معلومات المحل</button>
    </div>
    <div style="border-top:1px solid var(--line);margin:18px 0 14px"></div>
    <h2 style="font-size:.98rem">🏦 رصيد ما قبل تموز (شغلك القديم)</h2>
    <p class="muted" style="margin:-6px 0 12px">اللي جمعته قبل ما يبلّش النظام. بينضاف للصندوق والإحصائيات. سعر الصرف للعرض بالإحصائيات فقط.</p>
    <div class="form-grid">
      <div class="field"><label>ليرة قديمة (ل.س)</label><input class="cell" style="border:1px solid var(--line)" id="openSyp" type="number" value="${SETTINGS.opening_syp || 0}"></div>
      <div class="field"><label>دولار قديم ($)</label><input class="cell" style="border:1px solid var(--line)" id="openUsd" type="number" value="${SETTINGS.opening_usd || 0}"></div>
      <div class="field"><label>سعر صرف الدولار (ل.س) — تلقائي كل ساعة${SETTINGS.usd_rate_at ? " · آخر تحديث " + SETTINGS.usd_rate_at : ""}</label><input class="cell" style="border:1px solid var(--line)" id="usdRate" type="number" value="${SETTINGS.usd_rate || 13000}"></div>
      <button class="mini" onclick="saveOpening()">حفظ</button>
    </div>`;
}
function editTable(list, table, cols, canToggle, canDelete){
  if (!list.length) return `<div class="empty">فاضي</div>`;
  const cell = (r, c) => {
    if (Array.isArray(c[2])) { // select: c[2] = array of options
      return `<select class="cell" style="border:1px solid var(--line)" onchange="saveField('${table}',${JSON.stringify(r.id)},'${c[0]}',this.value)">` +
        c[2].map(o => `<option ${String(r[c[0]] ?? "") === o ? "selected" : ""}>${o}</option>`).join("") + `</select>`;
    }
    return `<input class="cell" type="${c[2]}" value="${r[c[0]] ?? ""}" ${c[2] === "number" ? 'step="any" inputmode="numeric"' : ""} onchange="saveField('${table}',${JSON.stringify(r.id)},'${c[0]}',this.value)">`;
  };
  return `<table><tr>${cols.map(c => `<th>${c[1]}</th>`).join("")}<th></th></tr>` +
    list.map(r => `<tr>
      ${cols.map(c => `<td>${cell(r, c)}</td>`).join("")}
      <td style="white-space:nowrap">${canToggle ? `<button class="mini ${r.active ? "danger" : ""}" onclick="toggleRow('${table}',${JSON.stringify(r.id)},${!r.active})">${r.active ? "إخفاء" : "إظهار"}</button>` : ""}${canDelete ? ` <button class="mini danger" onclick="deleteRow('${table}',${JSON.stringify(r.id)})">حذف</button>` : ""}</td>
    </tr>`).join("") + `</table>`;
}
async function deleteRow(table, id){
  if (!confirm("متأكد بدك تحذف؟")) return;
  await db.from(table).delete().eq("id", id);
  await loadAll(); renderSettings(); syncLogForm(); renderDash(); toast("انحذف");
}
async function saveField(table, id, field, value){
  const { error } = await db.from(table).update({ [field]: value === "" ? null : value }).eq("id", id);
  if (error) return toast("ما انحفظ — تأكد من القيمة");
  toast("انحفظ ✓"); await loadAll(); renderDash();
}
async function toggleRow(table, id, active){
  await db.from(table).update({ active }).eq("id", id);
  await loadAll(); renderSettings(); syncLogForm(); toast(active ? "صار ظاهر بالموقع" : "انخفى من الموقع");
}
async function addService(){
  await db.from("services").insert({ name: "خدمة جديدة", price: 0, section: "حلاقة", sort: SERVICES.length + 1 });
  await loadAll(); renderSettings(); toast("انضافت — عدّل الاسم والقسم والسعر");
}
async function addCoffee(){
  await db.from("coffee_items").insert({ name: "مشروب جديد", category: "مشروبات ساخنة", price: 0, sort: COFFEE.length + 1 });
  await loadAll(); renderSettings();
}
async function addProduct(){
  await db.from("products").insert({ name: "منتج جديد", price: 0, cost: 0, active: true, sort: PRODUCTS.length + 1 });
  await loadAll(); renderSettings(); syncLogForm(); toast("انضاف — عدّل الاسم وسعر البيع والتكلفة");
}
async function addBarber(){
  const name = prompt("اسم الحلاق الجديد:");
  if (!name || !name.trim()) return;
  await db.from("barbers").insert({ name: name.trim(), title: "حلاق", commission: 0.4, active: true, sort: BARBERS.length + 1 });
  await loadAll(); renderSettings(); syncLogForm(); toast("انضاف ✓");
}
async function addPrice(){
  await db.from("price_periods").insert({ from_date: todayDam(), price: 0, note: "عرض جديد" });
  await loadAll(); renderSettings();
}
async function saveCutPrices(){
  await db.from("settings").upsert([
    { key: "price_cut_hair", value: String(+document.getElementById("cpHair").value || 60000) },
    { key: "price_cut_beard", value: String(+document.getElementById("cpBeard").value || 40000) },
    { key: "price_cut_full", value: String(+document.getElementById("cpFull").value || 90000) },
    { key: "price_cut_kid", value: String(+document.getElementById("cpKid").value || 50000) },
    { key: "services_commission", value: String(+document.getElementById("cpSrv").value || .5) },
  ]);
  await loadAll(); renderSettings(); syncLogForm(); renderDay(); renderDash(); toast("انحفظت ✓");
}
async function saveShares(){
  const o = +document.getElementById("shOwner").value, p = +document.getElementById("shPartner").value;
  if (Math.abs(o + p - 1) > .001) return toast("⚠ مجموع النسب لازم يساوي 1");
  await db.from("settings").upsert([{ key: "owner_share", value: String(o) }, { key: "partner_share", value: String(p) }]);
  await loadAll(); renderDash(); toast("انحفظت النسب ✓");
}
async function saveFixed(){
  const v = id => String(+document.getElementById(id).value || 0);
  await db.from("settings").upsert([{ key: "rent_usd_yearly", value: v("fxRent") }, { key: "elec_monthly", value: v("fxElec") },
    { key: "fixed_other_monthly", value: v("fxOther") }, { key: "coffee_owner_share", value: v("fxCof") }]);
  await loadAll(); renderDash(); toast("انحفظت المصاريف الثابتة ✓");
}
async function saveShopInfo(){
  await db.from("settings").upsert([
    { key: "shop_address", value: document.getElementById("shopAddr").value.trim() },
    { key: "shop_instagram", value: document.getElementById("shopInsta").value.trim().replace(/^@/, "") },
    { key: "shop_hours_text", value: document.getElementById("shopHours").value.trim() },
    { key: "open_time", value: document.getElementById("shopOpen").value || "11:00" },
    { key: "close_time", value: document.getElementById("shopClose").value || "23:00" },
  ]);
  await loadAll(); toast("انحفظت معلومات المحل ✓ — بتظهر بالموقع خلال دقيقة");
}
async function saveOpening(){
  await db.from("settings").upsert([
    { key: "opening_syp", value: String(+document.getElementById("openSyp").value || 0) },
    { key: "opening_usd", value: String(+document.getElementById("openUsd").value || 0) },
    { key: "usd_rate", value: String(+document.getElementById("usdRate").value || 13000) },
  ]);
  await loadAll(); renderDash(); renderStats(); toast("انحفظ ✓");
}
async function addExpCat(){
  const name = prompt("اسم البند الجديد (مثال: أجار):");
  if (!name || !name.trim()) return;
  await db.from("expense_categories").insert({ name: name.trim(), sort: (EXPCATS.length ? Math.max(...EXPCATS.map(c => +c.sort || 0)) : 0) + 1 });
  await loadAll(); renderSettings(); syncLogForm(); toast("انضاف البند ✓");
}
async function savePin(){
  const v = document.getElementById("newPin").value.trim();
  if (v.length < 4) return toast("الرمز لازم يكون 4 خانات عالأقل");
  await db.from("settings").upsert({ key: "admin_pin", value: v });
  document.getElementById("newPin").value = "";
  toast("تغيّر الرمز ✓");
}

/* ============ 📈 الإحصائيات ============ */
const AR_MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const AR_DAYS = ["الأحد","الاثنين","الثلاثاء","الأربعاء","الخميس","الجمعة","السبت"];
const monthLabel = ym => { const [y,m]=ym.split("-"); return AR_MONTHS[+m-1]+" "+y; };
const CHART_COLORS = ["#5a6b3b","#c9a227","#8a9b5e","#b5843a","#6b8fa3","#a3546b","#7a6ba3","#a37a54"];

const statRange = document.getElementById("statRange");
if (statRange) statRange.addEventListener("change", renderStats);

// نضيف خيارات السنين تلقائياً حسب البيانات الموجودة
function ensureYearOptions(){
  if (!statRange) return;
  const years = [...new Set(ENTRIES.filter(e => e.entry_date >= "2026-07-01" || e.type === "رصيد سابق").map(e => e.entry_date.slice(0,4)))].sort();
  years.forEach(y => {
    if (![...statRange.options].some(o => o.value === "year-" + y)) {
      const opt = document.createElement("option");
      opt.value = "year-" + y;
      opt.textContent = "سنة " + y;
      statRange.appendChild(opt);
    }
  });
  // خيار لكل شهر لحالو حسب البيانات الموجودة
  const mns = [...new Set(ENTRIES.filter(e => e.entry_date >= "2026-07-01").map(e => e.entry_date.slice(0,7)))].sort();
  mns.forEach(ym => {
    if (![...statRange.options].some(o => o.value === "m:" + ym)) {
      const opt = document.createElement("option");
      opt.value = "m:" + ym;
      opt.textContent = "شهر " + monthLabel(ym);
      statRange.appendChild(opt);
    }
  });
}

function statEntries(){
  // حركات النظام من 1 تموز + حركات "رصيد سابق" (أيار/حزيران للمقارنة)
  let list = ENTRIES.filter(e => e.entry_date >= "2026-07-01" || e.type === "رصيد سابق");
  const r = statRange ? statRange.value : "all";
  const allMonths = [...new Set(list.map(e => e.entry_date.slice(0,7)))].sort();

  if (r === "current") {
    const cur = allMonths[allMonths.length - 1]; // آخر شهر فيه بيانات
    list = list.filter(e => e.entry_date.slice(0,7) === cur);
  } else if (r === "3" || r === "6") {
    const months = allMonths.slice().reverse().slice(0, +r);
    list = list.filter(e => months.includes(e.entry_date.slice(0,7)));
  } else if (r.startsWith("m:")) {
    const ym = r.slice(2);
    list = list.filter(e => e.entry_date.slice(0,7) === ym);
  } else if (r.startsWith("year-")) {
    const y = r.slice(5);
    list = list.filter(e => e.entry_date.slice(0,4) === y);
  }
  // "all" = كل الأشهر (بدون فلترة)
  return list;
}

let STAT_MM = [];
const EN_M = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const STAT_KEYS = { profit: "ربح كل شهر", daily: "الربح الصافي باليوم", hRev: "دخل الحلاقة والخدمات باليوم", hNet: "صافي الحلاقة باليوم", cof: "صافي الكوفي باليوم", prod: "ربح المنتجات باليوم", rev: "الإيراد بكل شهر", exp: "المصاريف بكل شهر" };
// كبسة على بطاقة بالإحصائيات: بتفتح الرقم شهر بشهر (والأعلى معلّم)
function statDetail(key){
  const rows = STAT_MM.filter(m => !(m.ym < "2026-07")), title = STAT_KEYS[key]; if (!title || !rows.length) return;
  const max = Math.max(...rows.map(r => r[key]));
  const neg = key === "exp";
  let d = document.getElementById("statDlg");
  if (!d) { d = document.createElement("div"); d.id = "statDlg"; d.onclick = e => { if (e.target === d) d.remove(); }; document.body.appendChild(d); }
  d.innerHTML = `<div class="box"><div class="hd"><b>${title}</b><button onclick="document.getElementById('statDlg').remove()">✕</button></div>
    ${rows.slice().reverse().map(r => `<div class="rw${r[key] === max && !neg ? " top" : ""}"><span>${EN_M[+r.ym.slice(5) - 1]} ${r.ym.slice(0, 4)} <small>${r.d} يوم</small></span><b>${fmt(Math.round(r[key]))}</b></div>`).join("")}
    <p class="muted" style="margin:10px 0 0;font-size:.8rem">بالليرة القديمة${key !== "profit" && key !== "rev" && key !== "exp" ? " · الوسطي = مجموع الشهر ÷ أيام الشغل" : ""}</p></div>`;
}
document.addEventListener("click", e => { const k = e.target.closest("[data-sk]"); if (k) statDetail(k.dataset.sk); });
function renderStats(){
  if (!document.getElementById("statHighlights")) return;
  ensureYearOptions();
  const list = statEntries();

  // ---- تجميع شهري ----
  const byMonth = {};
  list.forEach(e => {
    const ym = e.entry_date.slice(0,7);
    if (!byMonth[ym]) byMonth[ym] = [];
    byMonth[ym].push(e);
  });
  const months = Object.keys(byMonth).sort();
  const monthTotals = months.map(ym => ({ ym, t: totals(byMonth[ym]) }));

  // ---- البطاقات المميزة ----
  const allT = totals(list);
  // أفضل شهر (بالربح)
  let bestMonth = null;
  monthTotals.forEach(m => { if (!bestMonth || m.t.profit > bestMonth.t.profit) bestMonth = m; });
  // مقارنة آخر شهرين
  let trend = null, curDaily = 0, prevDaily = 0, hasPrev = false;
  if (monthTotals.length >= 1) {
    // المقارنة دايماً مع الشهر السابق من كل البيانات، حتى لو الفلتر عشهر واحد
    const allData = ENTRIES.filter(e => e.entry_date >= "2026-07-01");
    const allYms = [...new Set(allData.map(e => e.entry_date.slice(0,7)))].sort();
    const curYm = monthTotals[monthTotals.length-1].ym;
    const idx = allYms.indexOf(curYm);
    const prevYm = idx > 0 ? allYms[idx-1] : null;
    const workDays = ym => [...new Set(allData.filter(e => e.entry_date.slice(0,7) === ym && (e.type==="حلاقة"||e.type==="خدمة"||e.type==="كوفي"||e.type==="منتج")).map(e=>e.entry_date))].length;
    const curT = totals(allData.filter(e => e.entry_date.slice(0,7) === curYm));
    const dc = workDays(curYm);
    curDaily = dc ? curT.profit / dc : 0;
    if (prevYm) {
      const prevT = totals(allData.filter(e => e.entry_date.slice(0,7) === prevYm));
      const dp = workDays(prevYm);
      prevDaily = dp ? prevT.profit / dp : 0;
      hasPrev = prevDaily !== 0;
      if (prevDaily > 0) trend = ((curDaily - prevDaily) / prevDaily * 100);
    }
  }
  // متوسط الدخل اليومي
  const days = [...new Set(list.filter(e => e.type!=="مصروف"&&e.type!=="مصروف شهري"&&e.type!=="مصروف ممول"&&e.type!=="دولار"&&e.type!=="نقل"&&e.type!=="رصيد سابق").map(e=>e.entry_date))];
  const totalRev = allT.hRev + allT.productSales + allT.coffee;
  const dN = days.length || 1;
  const cofExpAll = list.filter(e => (e.type==="مصروف"||e.type==="مصروف شهري"||e.type==="مصروف ممول") && e.detail==="مصاريف كوفي").reduce((a,e)=>a+(+e.amount||0),0);
  const shopExpOnly = allT.exp - cofExpAll;
  const avgHRev  = allT.hRev / dN;                       // دخل الحلاقة والخدمات
  const avgHNet  = (allT.hNet - shopExpOnly) / dN;       // صافي الحلاقة بعد العمولات والمصاريف
  const avgCof   = (allT.coffee - cofExpAll) / dN;       // صافي الكوفي
  const avgProd  = allT.products / dN;                   // ربح المنتجات
  const avgAll   = allT.profit / dN;                     // الصافي الإجمالي

  // تفاصيل كل بطاقة شهر بشهر (بتنفتح لما تكبس عالبطاقة)
  const mm = ym => {
    const L = byMonth[ym], t = totals(L);
    const d = [...new Set(L.filter(e => e.type!=="مصروف"&&e.type!=="مصروف شهري"&&e.type!=="مصروف ممول"&&e.type!=="دولار"&&e.type!=="نقل"&&e.type!=="رصيد سابق").map(e=>e.entry_date))].length || 1;
    const ce = L.filter(e => (e.type==="مصروف"||e.type==="مصروف شهري"||e.type==="مصروف ممول") && e.detail==="مصاريف كوفي").reduce((a,e)=>a+(+e.amount||0),0);
    return { ym, d, profit: t.profit, daily: t.profit / d, hRev: t.hRev / d, hNet: (t.hNet - (t.exp - ce)) / d, cof: (t.coffee - ce) / d, prod: t.products / d,
      rev: t.hRev + t.productSales + t.coffee, exp: t.exp };
  };
  STAT_MM = months.map(mm);
  const trendTag = trend===null ? "" :
    `<span class="trend ${trend>2?"up":trend<-2?"down":"flat"}">${trend>0?"▲":trend<0?"▼":"■"} ${Math.abs(trend).toFixed(0)}%</span>`;

  // سعر الصرف (من الإعدادات) لتحويل الدولار وعرضه بين قوسين
  const rate = RATE();
  const openUsd = +(SETTINGS.opening_usd || 0);
  const usdInSyp = openUsd * rate; // قيمة الدولار بالليرة
  const prevBalTotal = allT.prevBal; // مجموع الرصيد السابق (ليرة) ضمن الفترة المختارة
  const includesOld = prevBalTotal > 0; // الفترة المختارة فيها شهور قبل تموز؟
  // صافي تموز فما بعد (بدون الرصيد السابق)
  const julyOnward = allT.profit - prevBalTotal;
  // الدولار بيدخل بالإجمالي فقط لما الفترة تشمل ما قبل تموز
  const grandTotalSyp = allT.profit + (includesOld ? usdInSyp : 0);

  // بطاقة الإجمالي: العنوان والنص يتغيّروا حسب إذا في قديم بالفترة
  const heroLabel = includesOld ? "💰 إجمالي ربح المحل (شامل القديم والدولار)" : "💰 إجمالي ربح الفترة";
  const heroNote = includesOld
    ? `<div style="font-size:.78rem;opacity:.85;font-weight:600">(منها ${fmtShort(usdInSyp)} ل.س دولار محوّل — ${openUsd.toFixed(0)}$ × ${fmt(rate)})</div>`
    : "";
  const oldCard = includesOld ? `
    <div class="kpi" style="background:#efe1c9">
      <div class="l">🏦 صافي ما قبل تموز (أيار + حزيران)</div>
      <div class="v" style="font-size:1.15rem">${fmt(prevBalTotal)} ل.س</div>${usdLine(prevBalTotal)}
      <div style="font-size:.78rem;opacity:.7;font-weight:600">(+ الدولار ${openUsd.toFixed(0)}$ محفوظ منفصل)</div>
    </div>` : "";

  const sk = (key, html) => html.replace('<div class="kpi', `<div data-sk="${key}" class="kpi click`);
  document.getElementById("statHighlights").innerHTML = `
    ${rateNote()}
    <div class="kpi hero"><div class="l" style="opacity:.85">${heroLabel}</div><div class="v" style="color:var(--cream)">${fmt(grandTotalSyp)} ل.س</div>${usdLine(grandTotalSyp)}${heroNote}</div>
    ${includesOld ? kpi("✨ صافي تموز فما بعد", julyOnward) : ""}
    ${oldCard}
    ${sk("profit", `<div class="kpi"><div class="l">🏆 أفضل شهر</div><div class="v" style="font-size:1.1rem">${bestMonth?monthLabel(bestMonth.ym):"—"}</div><div style="font-size:.8rem;opacity:.65">${bestMonth?fmt(bestMonth.t.profit)+" ل.س":""}</div>${bestMonth?usdLine(bestMonth.t.profit):""}</div>`)}
    ${sk("daily", `<div class="kpi"><div class="l">📈 معدل الربح اليومي مقابل الشهر السابق ${trendTag}</div><div class="v">${monthTotals.length?fmt(Math.round(curDaily)):"—"} <span style="font-size:.75rem;opacity:.6">/يوم (السابق ${hasPrev?fmt(Math.round(prevDaily)):"—"})</span></div>${monthTotals.length?usdLine(curDaily):""}</div>`)}
    ${sk("hRev", kpi("💈 متوسط دخل الحلاقة والخدمات /يوم", Math.round(avgHRev)))}
    ${sk("hNet", kpi("✂️ متوسط صافي الحلاقة /يوم", Math.round(avgHNet)))}
    ${sk("cof", kpi("☕ متوسط صافي الكوفي /يوم", Math.round(avgCof)))}
    ${sk("prod", kpi("🧴 متوسط ربح المنتجات /يوم", Math.round(avgProd)))}
    ${sk("daily", kpi("✨ متوسط الربح الصافي الإجمالي /يوم", Math.round(avgAll), false, true))}
    ${sk("rev", kpi("💈 إجمالي الإيراد", totalRev))}
    ${sk("exp", kpi("💸 إجمالي المصاريف", allT.exp, true))}
  `;

  // ---- الربح عبر الأشهر (أعمدة) ----
  renderMonthlyBars(monthTotals);
  // ---- مصادر الدخل (دائري) ----
  renderSourcesDonut(allT, list);
  // ---- توزيع المصاريف (دائري) ----
  renderExpDonut(list);
  // ---- أيام الأسبوع ----
  renderWeekdayBars(list);
  // ---- الحلاقين ----
  renderBarbersStats(list);
  // ---- أنواع الخدمات (حتى اليدوي عن طريق الملاحظة) ----
  renderServiceTypes(list);
  // ---- أفضل الأيام ----
  renderTopDays(list);
  // ---- أكثر المنتجات ----
  renderTopProducts(list);
}

function renderMonthlyBars(monthTotals){
  const box = document.getElementById("statMonthlyChart");
  if (!monthTotals.length) { box.innerHTML = `<div class="empty">لسا ما في بيانات كفاية</div>`; return; }
  const max = Math.max(...monthTotals.map(m => m.t.profit), 1);
  const bestVal = Math.max(...monthTotals.map(m => m.t.profit));
  box.innerHTML = `<div class="mini-bars">` + monthTotals.map(m => {
    const h = Math.round((m.t.profit / max) * 120);
    const best = m.t.profit === bestVal;
    return `<div class="mb">
      <div class="mb-val">${fmtShort(m.t.profit)}</div>
      <div class="mb-bar ${best?"best":""}" style="height:${h}px"></div>
      <div class="mb-lbl">${AR_MONTHS[+m.ym.split("-")[1]-1]}<br>${m.ym.split("-")[0]}</div>
    </div>`;
  }).join("") + `</div>`;
}

function renderSourcesDonut(t, list){
  // الحلاقة لحال والخدمات لحال، والعطور (مبيع، بالليرة: المقبوض سوري أو الدولار × سعر اليوم)
  let cut = 0, care = 0, perf = 0;
  (list || []).forEach(e => {
    if (e.type === "حلاقة") cut += calc(e).rev;
    else if (e.type === "خدمة") care += calc(e).rev;
    else if (e.type === "عطر") perf += (+e.cost > 0) ? +e.cost : (+e.amount || 0) * RATE();
  });
  const parts = [
    { label: "الحلاقة", val: cut },
    { label: "الخدمات", val: care },
    { label: "الكوفي", val: t.coffee },
    { label: "ربح المنتجات", val: t.products },
    { label: "العطور", val: perf },
  ].filter(p => p.val > 0);
  document.getElementById("statSourcesChart").innerHTML = donut(parts);
}

function donut(parts){
  const total = parts.reduce((s,p)=>s+p.val,0);
  if (!total) return `<div class="empty">ما في بيانات</div>`;
  let acc = 0;
  const stops = parts.map((p,i) => {
    const start = acc/total*360; acc += p.val;
    const end = acc/total*360;
    return `${CHART_COLORS[i%CHART_COLORS.length]} ${start}deg ${end}deg`;
  }).join(",");
  const legend = parts.map((p,i) =>
    `<div class="li"><span class="dot" style="background:${CHART_COLORS[i%CHART_COLORS.length]}"></span>
     <span>${p.label} — <strong>${(p.val/total*100).toFixed(0)}%</strong> (${fmtShort(p.val)})</span></div>`
  ).join("");
  return `<div class="donut-wrap">
    <div style="width:150px;height:150px;border-radius:50%;background:conic-gradient(${stops});position:relative;flex-shrink:0">
      <div style="position:absolute;inset:26px;background:#fff;border-radius:50%;display:flex;align-items:center;justify-content:center;flex-direction:column">
        <div style="font-size:.72rem;opacity:.6">الإجمالي</div>
        <div style="font-weight:800;font-size:.9rem">${fmtShort(total)}</div>
      </div>
    </div>
    <div class="donut-legend">${legend}</div>
  </div>`;
}

function renderWeekdayBars(list){
  const byDay = [0,0,0,0,0,0,0], cntDay = [0,0,0,0,0,0,0];
  const seen = {};
  list.filter(e => e.type!=="مصروف"&&e.type!=="مصروف شهري"&&e.type!=="مصروف ممول"&&e.type!=="دولار"&&e.type!=="نقل"&&e.type!=="رصيد سابق").forEach(e => {
    const c = calc(e);
    const wd = new Date(e.entry_date+"T00:00:00").getDay();
    byDay[wd] += c.rev;
    if (!seen[e.entry_date]) { seen[e.entry_date]=wd; }
  });
  // عدد أيام فريدة لكل يوم أسبوع
  Object.values(seen).forEach(wd => cntDay[wd]++);
  const avg = byDay.map((v,i) => cntDay[i] ? v/cntDay[i] : 0);
  const max = Math.max(...avg, 1);
  const bestVal = Math.max(...avg);
  document.getElementById("statWeekChart").innerHTML = `<div class="mini-bars">` +
    avg.map((v,i) => {
      const h = Math.round((v/max)*120);
      return `<div class="mb">
        <div class="mb-val">${fmtShort(v)}</div>
        <div class="mb-bar ${v===bestVal&&v>0?"best":""}" style="height:${Math.max(3,h)}px"></div>
        <div class="mb-lbl">${AR_DAYS[i].replace("ال","")}</div>
      </div>`;
    }).join("") + `</div>
    <div style="font-size:.8rem;opacity:.6;margin-top:6px">💡 اليوم الذهبي = أعلى متوسط دخل. استغلّه بالعروض والحجوزات.</div>`;
}

function renderBarbersStats(list){
  const rows = BARBERS.filter(b => b.active!==false).map(b => {
    const bl = list.filter(e => BARBER_TYPES.includes(e.type) && e.detail === b.name);
    let cnt=0, rev=0, comm=0;
    bl.forEach(e => { const c=calc(e); cnt+=+e.count||0; rev+=c.rev; comm+=c.comm; });
    return { name:b.name, cnt, rev, comm, net:rev-comm };
  }).filter(r => r.rev > 0).sort((a,b)=>b.rev-a.rev);
  if (!rows.length) { document.getElementById("statBarbersChart").innerHTML = `<div class="empty">ما في بيانات</div>`; return; }
  const max = Math.max(...rows.map(r=>r.rev));
  document.getElementById("statBarbersChart").innerHTML = rows.map((r,i) => `
    <div class="bar-row">
      <span class="bl">${i===0?"🥇 ":i===1?"🥈 ":i===2?"🥉 ":""}${r.name}</span>
      <span class="bar-track"><span class="bar-fill" style="width:${(r.rev/max*100).toFixed(0)}%;background:${CHART_COLORS[i%CHART_COLORS.length]}"></span></span>
      <span class="bar-val">${fmtShort(r.rev)} · ${r.cnt} حلاقة</span>
    </div>`).join("");
}

function renderServiceTypes(list){
  const box = document.getElementById("statServiceTypes");
  if (!box) return;
  const agg = {};
  const add = (name, cnt, rev) => {
    if (!rev) return;
    if (!agg[name]) agg[name] = { cnt: 0, rev: 0 };
    agg[name].cnt += cnt; agg[name].rev += rev;
  };
  list.forEach(e => {
    const c = calc(e);
    if (e.type === "حلاقة") {
      const name = e.sub === "آخر" ? ((e.note || "يدوي — بدون اسم").trim()) : (e.sub || "حلاقة");
      add(name, +e.count || 1, c.rev);
    }
    if (e.type === "خدمة") {
      const name = (e.sub && e.sub !== "آخر") ? e.sub : ((e.note || "خدمة يدوية").trim());
      add(name, 1, c.rev);
    }
  });
  const rows = Object.entries(agg).map(([n, v]) => ({ n, ...v })).sort((a, b) => b.rev - a.rev);
  if (!rows.length) { box.innerHTML = `<div class="empty">ما في بيانات</div>`; return; }
  const totalRev = rows.reduce((s, r) => s + r.rev, 0);
  box.innerHTML = `<table>
    <tr><th>الخدمة</th><th>العدد</th><th>الإيراد</th><th>٪</th></tr>` +
    rows.map(r => `<tr><td><strong>${r.n}</strong></td><td>${r.cnt}</td><td>${fmt(r.rev)}</td><td>${(r.rev / totalRev * 100).toFixed(0)}%</td></tr>`).join("") +
    `</table>
    <div class="muted" style="font-size:.78rem;margin-top:8px">اليدوي ("آخر") بينحسب من الملاحظة — اكتبو اسم الخدمة بالملاحظة وبتطلع هون لحالها.</div>`;
}

function renderTopDays(list){
  const byDay = {};
  list.filter(e => e.type!=="مصروف"&&e.type!=="مصروف شهري"&&e.type!=="مصروف ممول"&&e.type!=="دولار"&&e.type!=="نقل"&&e.type!=="رصيد سابق").forEach(e => {
    const c = calc(e);
    byDay[e.entry_date] = (byDay[e.entry_date]||0) + c.rev;
  });
  const top = Object.entries(byDay).map(([d,v])=>({d,v})).sort((a,b)=>b.v-a.v).slice(0,5);
  if (!top.length) { document.getElementById("statTopDays").innerHTML = `<div class="empty">ما في بيانات</div>`; return; }
  document.getElementById("statTopDays").innerHTML = `<table>
    <tr><th>#</th><th>التاريخ</th><th>اليوم</th><th>الدخل</th></tr>` +
    top.map((r,i) => {
      const wd = AR_DAYS[new Date(r.d+"T00:00:00").getDay()];
      return `<tr><td>${["🥇","🥈","🥉","4","5"][i]}</td><td>${r.d}</td><td>${wd}</td><td><strong>${fmt(r.v)}</strong></td></tr>`;
    }).join("") + `</table>`;
}

function renderTopProducts(list){
  const byProd = {};
  list.filter(e => e.type==="منتج").forEach(e => {
    const k = e.sub || "منتج";
    if (!byProd[k]) byProd[k] = { cnt:0, sales:0, profit:0 };
    byProd[k].cnt++;
    const c = calc(e);
    byProd[k].sales += c.rev;
    byProd[k].profit += c.net;
  });
  const top = Object.entries(byProd).map(([name,d])=>({name,...d})).sort((a,b)=>b.sales-a.sales).slice(0,6);
  if (!top.length) { document.getElementById("statTopProducts").innerHTML = `<div class="empty">ما في مبيعات منتجات بعد</div>`; return; }
  document.getElementById("statTopProducts").innerHTML = `<table>
    <tr><th>المنتج</th><th>عدد</th><th>مبيعات</th><th>ربح</th></tr>` +
    top.map(r => `<tr><td><strong>${r.name}</strong></td><td>${r.cnt}</td><td>${fmt(r.sales)}</td><td class="pos">${fmt(r.profit)}</td></tr>`).join("") + `</table>`;
}

// اختصار الأرقام (1.2م، 350ألف)
function fmtShort(n){
  n = +n || 0;
  if (Math.abs(n) >= 1000000) return (n/1000000).toFixed(1).replace(/\.0$/,"") + "م";
  if (Math.abs(n) >= 1000) return Math.round(n/1000) + "ألف";
  return String(Math.round(n));
}


/* ===== 🤝 حساب الشركاء ===== */
function renderPartners(){
  const box = document.getElementById("partnersBox");
  if (!box) return;
  const pn = SETTINGS.partner_name || "الشريك";
  const share = k => +(SETTINGS[k] || .5);
  // صافي ربح المحل من 1 تموز (بدون الكوفي — صندوق منفصل)
  const list = ENTRIES.filter(e => e.entry_date >= "2026-07-01");
  let rev = 0, comm = 0, exp = 0;
  list.forEach(e => {
    const c = calc(e);
    if (e.type === "حلاقة" || e.type === "خدمة") { rev += c.rev; comm += c.comm; }
    if (e.type === "منتج") rev += c.net; // ربح البيعة بعد التكلفة
    if ((e.type === "مصروف" || e.type === "مصروف شهري" || e.type === "مصروف ممول") && e.detail !== "مصاريف كوفي" && !isCapBuy(e)) exp += (+e.amount || 0);
  });
  const profit = rev - comm - exp;
  const drawOf = who => list.filter(e => e.type === "نقل" && e.detail === "سلفة " + who)
                            .reduce((s, e) => s + (+e.amount || 0), 0);
  const rows = [
    { name: "زيد", sh: share("owner_share"), draw: drawOf("زيد") },
    { name: pn, sh: share("partner_share"), draw: drawOf(pn) },
  ];
  box.innerHTML = `<table>
    <tr><th>الشريك</th><th>النسبة</th><th>حصته من الربح</th><th>سحب/سلفة</th><th>الباقي إله</th></tr>
    ${rows.map(r => {
      const due = profit * r.sh;
      return `<tr><td><strong>${r.name}</strong></td><td>${Math.round(r.sh*100)}%</td>
        <td>${fmt(due)}</td><td class="neg">${fmt(r.draw)}</td>
        <td class="${due - r.draw >= 0 ? "pos" : "neg"}"><strong>${fmt(due - r.draw)}</strong></td></tr>`;
    }).join("")}
    <tr><td colspan="2"><strong>صافي ربح المحل</strong></td><td colspan="3"><strong>${fmtSYP(profit)}</strong></td></tr>
  </table>
  <div style="margin-top:8px;font-size:.8rem;opacity:.6;line-height:1.7">
    💡 السلفة بتتسجّل من السجل اليومي ← 🏦 نقل ← "سلفة [الاسم]". ما بتنقص من الربح — بتتخصم من حصة صاحبها بس.
  </div>`;
}


/* ===== ☕ استثمار الكوفي ===== */
function renderCoffeeInvest(){
  const box = document.getElementById("coffeeInvest");
  if (!box) return;
  const rate    = +(SETTINGS.usd_rate || 13000);
  const capital = +(SETTINGS.coffee_capital_usd || 5000);
  const start   = SETTINGS.coffee_start || "2026-05-01";
  const z1 = +(SETTINGS.coffee_zaid_1 || .8),  b1 = +(SETTINGS.coffee_bilal_1 || .2);
  const z3 = +(SETTINGS.coffee_zaid_3 || .4),  b3 = +(SETTINGS.coffee_bilal_3 || .6);
  const pn = SETTINGS.partner_name || "بلال";

  // حركات الكوفي مرتّبة بالتاريخ (مبيعات − مصاريف كوفي)
  const mv = ENTRIES.filter(e => e.type === "كوفي"
      || ((e.type === "مصروف" || e.type === "مصروف شهري" || e.type === "مصروف ممول") && e.detail === "مصاريف كوفي"))
    .map(e => ({ d: e.entry_date, v: e.type === "كوفي" ? (+e.amount || 0) : -(+e.amount || 0) }))
    .sort((a, b) => a.d < b.d ? -1 : 1);

  let profit = 0, zaidUsd = 0, recDate = null;
  mv.forEach(m => {
    profit += m.v;
    if (!recDate) {
      zaidUsd += (m.v * z1) / rate;
      if (zaidUsd >= capital) recDate = m.d;
    }
  });
  const zaidNow = Math.min(zaidUsd, capital);
  const pct = Math.max(0, Math.min(100, zaidNow / capital * 100));

  const days = (a, b) => Math.round((new Date(b) - new Date(a)) / 86400000);
  const today = todayDam();

  let phase, ph2End = null;
  if (!recDate) phase = 1;
  else {
    ph2End = new Date(new Date(recDate).getTime() + days(start, recDate) * 86400000)
             .toISOString().slice(0, 10);
    phase = today <= ph2End ? 2 : 3;
  }
  const curZ = phase === 3 ? z3 : z1;
  const curB = phase === 3 ? b3 : b1;
  const phTxt = { 1: "١ — استرداد رأس المال", 2: "٢ — مساواة المدة", 3: "٣ — تشغيل عادي" }[phase];

  box.innerHTML = `<table>
    <tr><td>المرحلة الحالية</td><td><strong>${phTxt}</strong></td></tr>
    <tr><td>النسبة المعمول فيها هلق</td><td><strong>زيد ${Math.round(curZ*100)}% · ${pn} ${Math.round(curB*100)}%</strong></td></tr>
    <tr><td>بداية الاستثمار</td><td>${start}</td></tr>
    <tr><td>صافي ربح الكوفي التراكمي</td><td class="pos">${fmtSYP(profit)}</td></tr>
    <tr><td>رجع لزيد من رأس ماله</td><td><strong>${zaidNow.toFixed(0)}$ من ${capital}$</strong></td></tr>
    ${recDate ? `<tr><td>تاريخ استرداد رأس المال</td><td>${recDate}</td></tr>
      <tr><td>نهاية مرحلة مساواة المدة</td><td>${ph2End} ${phase===2?`(باقي ${days(today, ph2End)} يوم)`:"— انتهت"}</td></tr>` : ""}
  </table>
  <div class="rent-bar" style="margin-top:12px"><i style="width:${pct}%"></i></div>
  <div style="margin-top:8px;font-size:.8rem;opacity:.65;line-height:1.8">
    جاهز ${pct.toFixed(1)}% من استرداد الـ ${capital}$ · سعر الصرف ${fmt(rate)}<br>
    بعد الاسترداد بتضل النسبة ${Math.round(z1*100)}/${Math.round(b1*100)} مدة مساوية لمدة الاسترداد، وبعدها بترجع ${pn} ${Math.round(b3*100)}% · زيد ${Math.round(z3*100)}%.
  </div>`;
}

// دين الكوفي للموردين = المصاريف المسجّلة «دين» بصفحة الكوفي ولسّا ما اندفعت (لما تندفع بتتعدّل لـ«من الصندوق»)
async function fillCoffeeSupDebt(){
  const el = document.getElementById("cofSupDebt"); if (!el) return;
  // نفس حساب صفحة الكوفي: لكل مورّد = دين افتتاحي + بضاعة بالدين − دفعات · والديون بلا اسم مورّد بتنحسب لحالها
  const { data } = await db.from("coffee_sales").select("kind,what,amount,pay,items").in("kind", ["supplier", "supplier_pay", "expense"]);
  const rows = data || [];
  const supOf = r => (r.items && !Array.isArray(r.items) && r.items.supplier) || "";
  const names = rows.filter(r => r.kind === "supplier").map(r => r.what);
  const owed = [];
  rows.filter(r => r.kind === "supplier").forEach(s => {
    const bal = (+s.amount || 0)
      + rows.filter(r => r.kind === "expense" && r.pay === "debt" && supOf(r) === s.what).reduce((t, r) => t + (+r.amount || 0), 0)
      - rows.filter(r => r.kind === "supplier_pay" && r.what === s.what).reduce((t, r) => t + (+r.amount || 0), 0);
    if (bal > 0) owed.push({ n: s.what, bal });
  });
  const orphan = rows.filter(r => r.kind === "expense" && r.pay === "debt" && !names.includes(supOf(r))).reduce((t, r) => t + (+r.amount || 0), 0);
  if (orphan > 0) owed.push({ n: "بلا اسم مورّد", bal: orphan });
  el.textContent = fmtSYP(owed.reduce((t, x) => t + x.bal, 0));
  const n = document.getElementById("cofSupNote"); if (n) n.textContent = owed.length ? "(" + owed.map(x => x.n).join("، ") + ")" : "";
}
new MutationObserver(() => { const el = document.getElementById("cofSupDebt"); if (el && el.textContent === "…") fillCoffeeSupDebt(); }).observe(document.body, { childList: true, subtree: true });
