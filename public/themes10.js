(function () {
'use strict';
const API = (window.PG_API || '').replace(/\/$/, '');
const lang = () => localStorage.getItem('lang') || 'bn';
const t = (b, e) => lang() === 'en' ? e : b;
const bn = n => lang() === 'en' ? String(n) : String(n).replace(/\d/g, d => '০১২৩৪৫৬৭৮৯'[d]);
const CK = ['c1','c2','c3','c4','c5','c6','c7','c8','c9','c10'];
const DT = ['t1','t2','t3','t4','t5','t6','t7','t8','t9','t10'];
const CK_NAMES = () => ({ c1:t('ক্লাসিক ইনডিগো','Classic Indigo'),c2:t('সবুজ এমারল্ড','Emerald Green'),c3:t('মিনিমাল সাদা','Minimal White'),c4:t('ডার্ক প্রিমিয়াম','Dark Premium'),c5:t('অরোরা গ্লাস','Aurora Glass'),c6:t('সানসেট','Sunset'),c7:t('ওশান নীল','Ocean Blue'),c8:t('রোজ পিংক','Rose Pink'),c9:t('গোল্ড রয়্যাল','Gold Royal'),c10:t('ব্যাংক অ্যাপ','Bank App') });
const DT_NAMES = () => ({ t1:t('ইনডিগো গ্লাস','Indigo Glass'),t2:t('এমারল্ড','Emerald'),t3:t('ওশান','Ocean'),t4:t('সানসেট','Sunset'),t5:t('রোজ','Rose'),t6:t('গোল্ড','Gold'),t7:t('মিডনাইট ডার্ক','Midnight Dark'),t8:t('মিন্ট লাইট','Mint Light'),t9:t('ভায়োলেট','Violet'),t10:t('মনো মিনিমাল','Mono Minimal') });
async function api(path, body) {
  const h = { 'Content-Type': 'application/json' }; const tok = localStorage.getItem('tok'); if (tok) h.Authorization = 'Bearer ' + tok;
  const r = await fetch(API + path, { method: body ? 'POST' : 'GET', headers: h, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error_bn || j.error || 'Error'); return j;
}
function toast(msg) { const x = document.getElementById('toast'); if (!x) return; const tt = document.getElementById('toast-t'); if (tt) tt.textContent = msg; x.classList.add('show'); setTimeout(() => x.classList.remove('show'), 2600); }
/* ---------- apply ---------- */
function applyDash(id) { if (!DT.includes(id)) id = 't1'; document.body.dataset.dash = id; localStorage.setItem('dashTheme', id); }
function applyCk(id) { document.body.classList.remove(...CK.map(c => 'ck-' + c)); if (CK.includes(id)) { document.body.classList.add('ck-on', 'ck-' + id); } else document.body.classList.remove('ck-on'); }
applyDash(localStorage.getItem('dashTheme') || 't1');
let ckCache = {};
async function syncCheckout() {
  const h = location.hash || '';
  const m = h.match(/^#\/c\/([A-Za-z0-9]+)/);
  if (m) {
    if (ckCache[m[1]]) return applyCk(ckCache[m[1]]);
    try { const p = await api('/api/payment?ref=' + encodeURIComponent(m[1])); ckCache[m[1]] = p.checkoutDesign || 'c1'; applyCk(ckCache[m[1]]); }
    catch (e) { applyCk('c1'); }
  } else if (/^#\/(demo|sandbox)/.test(h)) {
    const sel = (localStorage.getItem('ckDesigns') || 'c1').split(',')[0]; applyCk(sel);
  } else applyCk(null);
}
window.addEventListener('hashchange', () => setTimeout(syncCheckout, 30));
/* ---------- mocks ---------- */
const ckMock = id => `<div class="ckmock ${id}"><div class="mh"><small>KRYO PAY · ${t('নিরাপদ চেকআউট','SECURE CHECKOUT')}</small><b>৳ 500.00</b><small>Ref P7B20C9E5</small></div><div class="mb"><div class="mstep"><i class="on"></i><i></i><i></i><i></i></div><b>${t('পেমেন্ট মাধ্যম বাছাই করুন','Choose a payment method')}</b><div class="mm"><span class="on">bKash</span><span>Nagad</span><span>Rocket</span></div><div class="mbtn">${t('পরবর্তী ধাপ','Next step')} →</div></div></div>`;
const dMock = id => `<div class="dmock ${id}"><div class="dh"><i></i><b>Kryo Pay</b><span aria-hidden="true" style="margin-left:auto;display:inline-flex;gap:4px"><i style="width:7px;height:7px;border-radius:50%;background:currentColor;opacity:.55"></i><i style="width:7px;height:7px;border-radius:50%;background:currentColor;opacity:.55"></i><i style="width:7px;height:7px;border-radius:50%;background:currentColor;opacity:.55"></i></span></div><div class="db"><div class="dstats"><span><b>৳25k</b>${t('সফল','Paid')}</span><span><b>3</b>${t('অপেক্ষায়','Pending')}</span><span><b>42</b>${t('মোট','Total')}</span></div><div class="dbar"></div><div class="drow"></div><div class="drow"></div></div></div>`;
function preview(html, title) {
  const m = document.createElement('div'); m.className = 't10modal';
  m.innerHTML = `<div class="box"><h2 style="margin:0 0 12px">${title}</h2>${html}<button type="button" class="ghost" style="width:100%;margin-top:14px">${t('বন্ধ করুন','Close')}</button></div>`;
  m.onclick = e => { if (e.target === m || e.target.closest('button')) m.remove(); };
  document.body.appendChild(m);
}
/* ---------- design section injection ---------- */
let state = null, injecting = false;
async function inject() {
  const dz = document.getElementById('dz'); if (!dz || document.getElementById('t10-ck') || injecting) return;
  if (!localStorage.getItem('tok')) return; injecting = true;
  try {
    const me = await api('/api/me'); const u = me.user || {};
    state = { ck: (u.checkoutDesigns && u.checkoutDesigns.length ? u.checkoutDesigns : ['c1']), next: u.nextCheckoutDesign || 'c1', dash: u.dashTheme || localStorage.getItem('dashTheme') || 't1' };
    applyDash(state.dash); localStorage.setItem('ckDesigns', state.ck.join(','));
    const wrap = document.createElement('div'); wrap.id = 't10-wrap';
    wrap.innerHTML = `
<div class="card sec sec-design" id="t10-ck"><h2>${t('চেকআউট পেজের ডিজাইন (১০টি)','Checkout page designs (10)')}</h2>
<p class="muted">${t('গ্রাহক পেমেন্ট করার সময় কোন চেকআউট ডিজাইন দেখবে বেছে নিন। একটি বাছলে সবসময় সেটিই আসবে, একাধিক বাছলে প্রতিটি নতুন পেমেন্টে একটার পর একটা ঘুরে ঘুরে আসবে। বাছাই সঙ্গে সঙ্গে সেভ হয়।','Choose the checkout design your customers see while paying. Pick one and it is always used; pick several and they rotate, one per new payment. Saves instantly.')}</p>
<div class="dtools"><span class="badge blue" id="t10-ckcount"></span><button type="button" class="small ghost" id="t10-ckall">${t('সব বাছুন','Select all')}</button><button type="button" class="small ghost" id="t10-ckone">${t('শুধু একটি রাখুন','Keep only one')}</button></div>
<p class="muted" id="t10-ckmode" style="margin:8px 0 0"></p><div class="t10gal" id="t10-ckgal"></div></div>
<div class="card sec sec-design" id="t10-dash"><h2>${t('ড্যাশবোর্ড থিম (১০টি)','Dashboard themes (10)')}</h2>
<p class="muted">${t('আপনার ড্যাশবোর্ডের রঙ ও গ্লাস লুক বেছে নিন। চাপ দিলেই সঙ্গে সঙ্গে বদলে যাবে এবং আপনার অ্যাকাউন্টে সেভ থাকবে।','Pick your dashboard colour and glass look. It applies instantly and stays saved on your account.')}</p>
<div class="t10gal" id="t10-dgal"></div></div>`;
    dz.after(wrap);
    paintCk(); paintDash();
    document.getElementById('t10-ckall').onclick = () => saveCk(CK.slice());
    document.getElementById('t10-ckone').onclick = () => saveCk([state.ck[0]]);
  } catch (e) { /* not logged in / old server */ }
  injecting = false;
}
function paintCk() {
  const g = document.getElementById('t10-ckgal'); if (!g) return; const names = CK_NAMES(); const multi = state.ck.length > 1;
  g.innerHTML = CK.map((id, i) => { const on = state.ck.includes(id);
    return `<div class="t10card${on ? ' sel' : ''}" data-ck="${id}"><span class="tickb">${on && multi ? bn(state.ck.indexOf(id) + 1) : svgIcon('check',18)}</span>${multi && on && id === state.next ? `<span class="nxt">${t('পরেরটি','Next')}</span>` : ''}${ckMock(id)}<div class="t10name">${bn(i + 1)}. ${names[id]}</div><button type="button" class="small ghost t10pv" data-ckpv="${id}">${t('দেখুন','Preview')}</button></div>`; }).join('');
  document.getElementById('t10-ckcount').textContent = t('বাছা হয়েছে: ','Selected: ') + bn(state.ck.length) + ' / ' + bn(10);
  document.getElementById('t10-ckmode').textContent = multi ? t('ঘুরে ঘুরে আসবে: প্রতিটি নতুন পেমেন্টে ক্রমানুসারে পরের চেকআউট ডিজাইন।','Rotating: each new payment gets the next checkout design in order.') : t('সব পেমেন্টে এই একটি চেকআউট ডিজাইনই আসবে।','Every payment will use this one checkout design.');
  g.querySelectorAll('[data-ck]').forEach(el => el.onclick = ev => { if (ev.target.closest('[data-ckpv]')) return; const id = el.dataset.ck; const on = state.ck.includes(id);
    if (on && state.ck.length === 1) { toast(t('কমপক্ষে একটি ডিজাইন রাখতে হবে','Keep at least one design')); return; }
    saveCk(on ? state.ck.filter(x => x !== id) : state.ck.concat(id)); });
  g.querySelectorAll('[data-ckpv]').forEach(b => b.onclick = ev => { ev.stopPropagation(); preview(ckMock(b.dataset.ckpv), CK_NAMES()[b.dataset.ckpv]); });
}
async function saveCk(list) {
  list = CK.filter(x => list.includes(x));
  try { await api('/api/design', { checkoutDesigns: list }); state.ck = list; localStorage.setItem('ckDesigns', list.join(','));
    const me = await api('/api/me'); state.next = (me.user || {}).nextCheckoutDesign || list[0]; paintCk(); toast(t('চেকআউট ডিজাইন সেভ হয়েছে','Checkout design saved')); }
  catch (e) { toast(e.message); }
}
function paintDash() {
  const g = document.getElementById('t10-dgal'); if (!g) return; const names = DT_NAMES();
  g.innerHTML = DT.map((id, i) => `<div class="t10card${state.dash === id ? ' sel' : ''}" data-dt="${id}"><span class="tickb">${svgIcon('check',18)}</span>${dMock(id)}<div class="t10name">${bn(i + 1)}. ${names[id]}</div><button type="button" class="small ghost t10pv" data-dtpv="${id}">${t('দেখুন','Preview')}</button></div>`).join('');
  g.querySelectorAll('[data-dt]').forEach(el => el.onclick = async ev => { if (ev.target.closest('[data-dtpv]')) return; const id = el.dataset.dt;
    state.dash = id; applyDash(id); paintDash();
    try { await api('/api/design', { dashTheme: id }); toast(t('ড্যাশবোর্ড থিম সেভ হয়েছে','Dashboard theme saved')); } catch (e) { toast(e.message); } });
  g.querySelectorAll('[data-dtpv]').forEach(b => b.onclick = ev => { ev.stopPropagation(); preview(dMock(b.dataset.dtpv), DT_NAMES()[b.dataset.dtpv]); });
}
new MutationObserver(() => { inject(); }).observe(document.documentElement, { childList: true, subtree: true });
document.addEventListener('DOMContentLoaded', () => { inject(); syncCheckout(); });
setTimeout(() => { inject(); syncCheckout(); }, 400);
window.THEMES10 = { CK, DT, CK_NAMES, DT_NAMES, applyDash, applyCk, ckMock, dMock };
})();
