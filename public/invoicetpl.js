(function () {
'use strict';
const API = (window.PG_API || '').replace(/\/$/, '');
const lang = () => localStorage.getItem('lang') || 'bn';
const t = (b, e) => lang() === 'en' ? e : b;
const bn = n => lang() === 'en' ? String(n) : String(n).replace(/\d/g, d => '০১২৩৪৫৬৭৮৯'[d]);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const INV = ['i1','i2','i3','i4','i5','i6','i7','i8','i9','i10'];
const NAMES = () => ({ i1:t('ক্লাসিক ইনডিগো','Classic Indigo'), i2:t('এমারল্ড লেজার','Emerald Ledger'), i3:t('মিনিমাল সাদা','Minimal White'), i4:t('ডার্ক প্রিমিয়াম','Dark Premium'), i5:t('অরোরা গ্লাস','Aurora Glass'), i6:t('সানসেট কোরাল','Sunset Coral'), i7:t('ওশান কর্পোরেট','Ocean Corporate'), i8:t('রোজ এলিগ্যান্ট','Rose Elegant'), i9:t('গোল্ড রয়্যাল','Gold Royal'), i10:t('ব্যাংক ফরমাল','Bank Formal') });
async function api(path, body) {
  const h = { 'Content-Type': 'application/json' }; const tok = localStorage.getItem('tok'); if (tok) h.Authorization = 'Bearer ' + tok;
  const r = await fetch(API + path, { method: body ? 'POST' : 'GET', headers: h, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error_bn || j.error || 'Error'); return j;
}
function toast(msg) { const x = document.getElementById('toast'); if (!x) return; const tt = document.getElementById('toast-t'); if (tt) tt.textContent = msg; x.classList.add('show'); setTimeout(() => x.classList.remove('show'), 3200); }
const mock = (id, big) => `<div class="invmock ${id}${big ? ' big' : ''}">
  <div class="ih"><span class="ilogo">K</span><span><b>Kryo Pay</b><small>${t('পেমেন্ট গেটওয়ে','PAYMENT GATEWAY')}</small></span><span class="ititle">${t('ইনভয়েস','INVOICE')}<small>INV-2026-001</small></span></div>
  <div class="imeta"><span>${t('গ্রাহক','Bill to')}<b>${t('রহিম উদ্দিন','Rahim Uddin')}</b></span><span>${t('তারিখ','Date')}<b>23 Dec 2026</b></span><span>${t('শেষ তারিখ','Due')}<b>30 Dec 2026</b></span></div>
  <div class="irow ihd"><span>${t('আইটেম','Item')}</span><span>${t('পরিমাণ','Qty')}</span><span>${t('মোট','Total')}</span></div>
  <div class="irow"><span>${t('ওয়েবসাইট সার্ভিস','Website service')}</span><span>${bn(1)}</span><span>৳ 5,000</span></div>
  <div class="irow"><span>${t('হোস্টিং','Hosting')}</span><span>${bn(1)}</span><span>৳ 1,200</span></div>
  <div class="itot"><span>${t('সর্বমোট','Total')}</span><b>৳ 6,200</b></div>
  <div class="ifoot">${t('ধন্যবাদ — Kryo Pay দিয়ে নিরাপদ পেমেন্ট','Thank you — secure payment via Kryo Pay')}</div></div>`;
function preview(id) {
  const m = document.createElement('div'); m.className = 't10modal invmodal';
  const locked = state && INV.indexOf(id) >= state.allow;
  m.innerHTML = `<div class="box"><h2 style="margin:0 0 4px">${esc(NAMES()[id])}</h2>
  <p class="muted" style="margin:0 0 12px">${locked ? t('এই টেমপ্লেট আপনার প্ল্যানে লক করা — প্রিভিউ দেখা যাবে, ব্যবহার করতে প্ল্যান আপগ্রেড করুন।','Locked on your plan — preview is free, upgrade to use it.') : t('ইনভয়েস পেজ, প্রিন্ট ও PDF-এ ঠিক এমন দেখাবে।','Your invoice page, print and PDF will look like this.')}</p>
  ${mock(id, true)}
  <button type="button" class="ghost" style="width:100%;margin-top:14px">${t('বন্ধ করুন','Close')}</button></div>`;
  m.onclick = e => { if (e.target === m || e.target.closest('button')) m.remove(); };
  document.body.appendChild(m);
}
let state = null, injecting = false;
function planFor(idx) {
  const c = (state && state.counts) || { trial: 2, starter: 5, pro: 10, business: 10 };
  if (idx < c.trial) return 'Trial'; if (idx < c.starter) return 'Starter'; if (idx < c.pro) return 'Pro'; return 'Business';
}
async function inject() {
  const anchor = document.getElementById('t10-dash') || document.getElementById('t10-wrap') || document.getElementById('dz');
  if (!anchor || document.getElementById('inv-tpl') || injecting) return;
  if (!localStorage.getItem('tok')) return; injecting = true;
  try {
    const me = await api('/api/me'); const u = me.user || {};
    state = { sel: (u.invoiceTemplates && u.invoiceTemplates.length ? u.invoiceTemplates : ['i1']),
      next: u.nextInvoiceTemplate || 'i1', allow: Number(u.invoiceTplAllowance) || 2,
      counts: u.invoiceTemplateCounts || { trial: 2, starter: 5, pro: 10, business: 10 },
      planLabel: (me.plan && me.plan.label) || '' };
    const wrap = document.createElement('div');
    wrap.innerHTML = `<div class="card sec sec-design" id="inv-tpl"><h2>${t('প্রফেশনাল ইনভয়েস টেমপ্লেট (১০টি)','Professional invoice templates (10)')}</h2>
<p class="muted">${t('গ্রাহকের ইনভয়েস পেজ, প্রিন্ট ও PDF কোন ডিজাইনে দেখাবে বেছে নিন। একটি বাছলে সব ইনভয়েসে সেটিই, একাধিক বাছলে প্রতিটি নতুন ইনভয়েসে ঘুরে ঘুরে আসবে। বাছাই সঙ্গে সঙ্গে সেভ হয়।','Choose the design for the customer invoice page, print and PDF. Pick one for every invoice, or several and they rotate per new invoice. Saves instantly.')}</p>
<p class="muted" id="inv-plan-note"></p>
<div class="dtools"><span class="badge blue" id="inv-count"></span><button type="button" class="small ghost" id="inv-all">${t('খোলা সব বাছুন','Select all unlocked')}</button><button type="button" class="small ghost" id="inv-one">${t('শুধু একটি রাখুন','Keep only one')}</button></div>
<p class="muted" id="inv-mode" style="margin:8px 0 0"></p><div class="t10gal invgal" id="inv-gal"></div></div>`;
    anchor.after(wrap.firstElementChild);
    paint();
    document.getElementById('inv-all').onclick = () => save(INV.slice(0, state.allow));
    document.getElementById('inv-one').onclick = () => save([state.sel[0]]);
  } catch (e) { /* not logged in / old server */ }
  injecting = false;
}
function paint() {
  const g = document.getElementById('inv-gal'); if (!g) return; const names = NAMES(); const multi = state.sel.length > 1;
  document.getElementById('inv-plan-note').innerHTML = t('আপনার প্ল্যানে প্রথম ','Your plan unlocks the first ') + '<b>' + bn(state.allow) + '</b>' + t('টি টেমপ্লেট খোলা', ' templates') +
    (state.planLabel ? ' (' + esc(state.planLabel) + ')' : '') + t(' — Trial ২টি, Starter ৫টি, Pro/Business ১০টি। লক করা টেমপ্লেটের প্রিভিউ দেখা যাবে।', ' — Trial 2, Starter 5, Pro/Business 10. Locked templates can still be previewed.');
  g.innerHTML = INV.map((id, i) => { const on = state.sel.includes(id); const locked = i >= state.allow;
    return `<div class="t10card invcard${on ? ' sel' : ''}${locked ? ' locked' : ''}" data-inv="${id}"><span class="tickb">${on && multi ? bn(state.sel.indexOf(id) + 1) : svgIcon('check',18)}</span>
    ${multi && on && id === state.next ? `<span class="nxt">${t('পরেরটি','Next')}</span>` : ''}
    ${locked ? `<span class="invlock"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" style="vertical-align:-1px"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg> ${planFor(i)}+</span>` : ''}${mock(id)}
    <div class="t10name">${bn(i + 1)}. ${names[id]}</div>
    <button type="button" class="small ghost t10pv" data-invpv="${id}">${t('দেখুন','Preview')}</button></div>`; }).join('');
  document.getElementById('inv-count').textContent = t('বাছা হয়েছে: ','Selected: ') + bn(state.sel.length) + ' / ' + bn(state.allow) + t(' খোলা',' unlocked');
  document.getElementById('inv-mode').textContent = multi ? t('ঘুরে ঘুরে আসবে: প্রতিটি নতুন ইনভয়েসে ক্রমানুসারে পরের টেমপ্লেট।','Rotating: each new invoice gets the next template in order.') : t('সব ইনভয়েসে এই একটি টেমপ্লেটই আসবে।','Every invoice will use this one template.');
  g.querySelectorAll('[data-inv]').forEach(el => el.onclick = ev => { if (ev.target.closest('[data-invpv]')) return; const id = el.dataset.inv;
    if (INV.indexOf(id) >= state.allow) { toast(t('এই টেমপ্লেট ', 'This template needs the ') + planFor(INV.indexOf(id)) + t(' প্ল্যানে খুলবে — Billing থেকে আপগ্রেড করুন',' plan — upgrade from Billing')); preview(id); return; }
    const on = state.sel.includes(id);
    if (on && state.sel.length === 1) { toast(t('কমপক্ষে একটি টেমপ্লেট রাখতে হবে','Keep at least one template')); return; }
    save(on ? state.sel.filter(x => x !== id) : state.sel.concat(id)); });
  g.querySelectorAll('[data-invpv]').forEach(b => b.onclick = ev => { ev.stopPropagation(); preview(b.dataset.invpv); });
}
async function save(list) {
  list = INV.filter(x => list.includes(x));
  try { await api('/api/design', { invoiceTemplates: list }); state.sel = list;
    const me = await api('/api/me'); state.next = (me.user || {}).nextInvoiceTemplate || list[0];
    state.allow = Number((me.user || {}).invoiceTplAllowance) || state.allow; paint();
    toast(t('ইনভয়েস টেমপ্লেট সেভ হয়েছে','Invoice template saved')); }
  catch (e) { toast(e.message); }
}
/* ---------- apply to public invoice page + print/PDF ---------- */
let invCache = {};
async function syncInvoice() {
  const m = (location.hash || '').match(/^#\/invoice\/([A-Za-z0-9]+)/);
  if (!m) { document.body.classList.remove('inv-on', ...INV.map(x => 'inv-' + x)); return; }
  let tpl = invCache[m[1]];
  if (!tpl) {
    try { const r = await api('/api/invoice?ref=' + encodeURIComponent(m[1])); tpl = (r.invoice || {}).template || 'i1'; invCache[m[1]] = tpl; }
    catch (e) { tpl = 'i1'; }
  }
  document.body.classList.remove(...INV.map(x => 'inv-' + x));
  document.body.classList.add('inv-on', 'inv-' + tpl);
  const card = document.querySelector('main.wrap .card');
  if (card && card.dataset.invTpl !== m[1] + tpl) {
    card.dataset.invTpl = m[1] + tpl; card.classList.add('inv-sheet');
    const bar = document.createElement('div'); bar.className = 'inv-printbar';
    bar.innerHTML = `<span>${t('ইনভয়েস টেমপ্লেট','Invoice template')}: <b>${esc(NAMES()[tpl] || tpl)}</b></span>
      <button type="button" class="small ghost" id="inv-print">${t('প্রিন্ট / PDF সেভ করুন','Print / Save PDF')}</button>`;
    card.prepend(bar);
    bar.querySelector('#inv-print').onclick = () => window.print();
  }
}
new MutationObserver(() => { inject(); syncInvoice(); }).observe(document.documentElement, { childList: true, subtree: true });
window.addEventListener('hashchange', () => setTimeout(syncInvoice, 60));
document.addEventListener('DOMContentLoaded', () => { inject(); syncInvoice(); });
setTimeout(() => { inject(); syncInvoice(); }, 500);
window.INVOICETPL = { INV, NAMES, mock, preview, syncInvoice };
})();
