(function () {
'use strict';
const API = (window.PG_API || '').replace(/\/$/, '');
let LANG = localStorage.getItem('lang') || 'bn';
const t = (b, e) => LANG === 'en' ? e : b;
const bn = n => LANG === 'en' ? String(n) : String(n).replace(/\d/g, d => '০১২৩৪৫৬৭৮৯'[d]);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const ic = (n, s = 20, c = '') => `<svg class="ic ${c}" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${(window.ICONS || {})[n] || ''}</svg>`;
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const asset = p => !p ? '' : (p.startsWith('/api/') ? API + p : p);
const SITE = 'MyPay';
let timer = null, pollN = 0;
window.PGH = { t, esc, fmt, ic, asset, bn, langSwitch, get lang() { return LANG; } };

async function api(path, o = {}) {
  const h = { 'Content-Type': 'application/json' };
  const tok = localStorage.getItem(o.admin ? 'atok' : 'tok'); if (tok) h.Authorization = 'Bearer ' + tok;
  let r; try { r = await fetch(API + path, { method: o.body ? 'POST' : (o.method || 'GET'), headers: h, body: o.body ? JSON.stringify(o.body) : undefined }); }
  catch (e) { throw Object.assign(new Error(t('সার্ভারে পৌঁছানো যায়নি। ইন্টারনেট দেখুন।', 'Could not reach the server. Check your internet.')), { status: 0 }); }
  let j = {}; try { j = await r.json(); } catch (e) { /* ignore */ }
  if (!r.ok) { const e = new Error((LANG === 'en' ? j.error : (j.error_bn || j.error)) || 'Error'); e.status = r.status; throw e; }
  return j;
}
function toast(msg) { const x = $('#toast'); $('#toast-i').innerHTML = ic('check', 18); $('#toast-t').textContent = msg; x.classList.add('show'); setTimeout(() => x.classList.remove('show'), 1800); }
function copyText(v) {
  const ok = () => toast(t('কপি হয়েছে', 'Copied'));
  if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(v).then(ok); else { const a = document.createElement('textarea'); a.value = v; document.body.appendChild(a); a.select(); document.execCommand('copy'); a.remove(); ok(); }
}
function stopTimer() { if (timer) { clearTimeout(timer); timer = null; } }

// ---------- কাঠামো ----------
function langSwitch() { return `<div class="lang">${ic('globe', 16)}<a class="${LANG === 'bn' ? 'on' : ''}" data-lang="bn">বাংলা</a><a class="${LANG === 'en' ? 'on' : ''}" data-lang="en">English</a></div>`; }
function page(inner, o = {}) {
  if (window.CZ) CZ.reset();
  const out = o.user ? `<a class="top-link" data-act="logout">${ic('logout', 18)}<span>${t('লগআউট', 'Log out')}</span></a>` : (o.admin ? `<a class="top-link" data-act="alogout">${ic('logout', 18)}<span>${t('লগআউট', 'Log out')}</span></a>` : '');
  $('#root').innerHTML = `<header class="topbar"><a class="brand" href="#/"><span class="logo">${ic('shield', 20)}</span>${SITE}</a><div class="tr">${langSwitch()}${out}</div></header>${inner}`;
  document.documentElement.lang = LANG;
}
function stepper(c, failed, spin = true) {
  const lab = [t('মাধ্যম', 'Method'), t('পেমেন্ট', 'Payment'), t('যাচাই', 'Verify'), t('নিশ্চিত', 'Done')], ico = ['wallet', 'qr', 'shield', failed ? 'x' : 'check'];
  let o = '<div class="steps">';
  for (let i = 0; i < 4; i++) {
    const sp = spin && c[i] === 'active' && i === 2;
    o += `<div class="step ${c[i]}"><div class="dot">${ic(sp ? 'loader' : ico[i], 18, sp ? 'spin' : '')}</div>${lab[i]}</div>`;
    if (i < 3) { const full = ['done', 'fail', 'active'].includes(c[i + 1]); o += `<div class="bar ${full ? 'full' : ''}${c[i + 1] === 'fail' ? ' bad' : ''}"><b></b></div>`; }
  }
  return o + '</div>';
}
const hero = p => `<div class="hero"><span class="lbl">${ic('lock', 14)}${SITE} Secure Checkout</span><div class="amount">৳ ${fmt(p.amount)}</div><div class="ref">Ref: ${esc(p.ref)}</div></div>`;
const secure = () => `<div class="secure">${ic('lock', 14)}${t('SSL সুরক্ষিত চেকআউট', 'SSL secured checkout')}</div>`;
const badge = s => { const m = { created: ['clock', t('অপেক্ষায়', 'Waiting'), 'gray'], verifying: ['loader', t('যাচাই চলছে', 'Verifying'), 'amber'], paid: ['check', t('সফল', 'Successful'), 'green'], failed: ['x', t('ব্যর্থ', 'Failed'), 'red'] }[s] || ['clock', s, 'gray']; return `<span class="badge ${m[2]}">${ic(m[0], 14, s === 'verifying' ? 'spin' : '')}${m[1]}</span>`; };
const okIcon = () => `<div class="status-wrap ok"><span class="pulse"></span><svg class="anim-icon" viewBox="0 0 52 52"><circle class="c" cx="26" cy="26" r="24"/><path class="t" d="M14 27l8 8 16-17"/></svg></div>`;
const failIcon = () => `<div class="status-wrap bad"><span class="pulse"></span><svg class="anim-icon" viewBox="0 0 52 52"><circle class="c" cx="26" cy="26" r="24"/><path class="t" d="M18 18l16 16"/><path class="t t2" d="M34 18L18 34"/></svg></div>`;
function confetti() { const c = ['#22c55e', '#4f46e5', '#f59e0b', '#ec4899', '#06b6d4']; for (let i = 0; i < 34; i++) { const d = document.createElement('i'); d.className = 'cf'; const a = Math.random() * Math.PI * 2, r = 90 + Math.random() * 170; d.style.background = c[i % 5]; d.style.setProperty('--x', Math.cos(a) * r + 'px'); d.style.setProperty('--y', (Math.sin(a) * r - 40) + 'px'); d.style.setProperty('--r', (Math.random() * 720 - 360) + 'deg'); d.style.animationDelay = (.55 + Math.random() * .2) + 's'; document.body.appendChild(d); setTimeout(() => d.remove(), 2600); } }
const err = m => `<div class="err">${ic('x', 18)}${esc(m)}</div>`;
const field = (icon, attrs) => `<div class="field">${ic(icon, 18)}<input ${attrs}></div>`;
async function busy(btn, fn) { btn.classList.add('loading'); try { return await fn(); } finally { btn.classList.remove('loading'); } }

// ---------- অথ ----------
function authPage(kind, e) {
  const reg = kind === 'register';
  page(`<main class="wrap"><div class="card"><div class="auth-ic">${ic(reg ? 'user' : 'lock', 26)}</div><h1>${reg ? t('অ্যাকাউন্ট খুলুন', 'Create an account') : t('স্বাগতম', 'Welcome back')}</h1>
<p class="muted">${reg ? t('মাত্র কয়েক সেকেন্ড লাগবে', 'It only takes a few seconds') : t('আপনার অ্যাকাউন্টে লগইন করুন', 'Log in to your account')}</p>${e ? err(e) : ''}
<form id="f">${reg ? field('user', `name="name" placeholder="${t('আপনার নাম', 'Your name')}" required`) : ''}${field('mail', `name="email" type="email" placeholder="${t('ইমেইল', 'Email')}" required`)}
${field('lock', `name="pass" type="password" placeholder="${reg ? t('পাসওয়ার্ড (কমপক্ষে ৬ অক্ষর)', 'Password (at least 6 characters)') : t('পাসওয়ার্ড', 'Password')}" required`)}
<button type="submit">${reg ? t('রেজিস্টার', 'Register') : t('লগইন', 'Log in')} ${ic('arrow', 18)}</button></form>
<p class="muted center" style="margin-top:10px"><a href="index.html">${ic('back', 14)} ${t('ওয়েবসাইটে ফিরুন', 'Back to website')}</a></p><p class="muted center" style="margin-top:16px">${reg ? t('আগে থেকে অ্যাকাউন্ট আছে?', 'Already have an account?') + ` <a href="#/login">${t('লগইন', 'Log in')}</a>` : `<a href="#/register">${t('নতুন অ্যাকাউন্ট খুলুন', 'Create a new account')}</a>`}</p></div></main>`);
  $('#f').onsubmit = async ev => {
    ev.preventDefault(); const f = new FormData(ev.target), b = ev.target.querySelector('button');
    try { const r = await busy(b, () => api(reg ? '/api/register' : '/api/login', { body: Object.fromEntries(f) })); localStorage.setItem('tok', r.token); location.hash = '#/dashboard'; }
    catch (x) { authPage(kind, x.message); }
  };
}

function gallery(sel, next) {
  const multi = sel.length > 1, names = CZ.NAMES();
  return CZ.IDS.map((id, i) => { const on = sel.includes(id);
    return `<div class="dc${on ? ' sel' : ''}" data-d="${id}" style="--i:${i}"><span class="tickb">${on && multi ? bn(sel.indexOf(id) + 1) : ic('check', 14)}</span>${multi && on && id === next ? `<span class="nxt">${t('পরেরটি', 'Next')}</span>` : ''}${CZ.thumbHtml(id)}<div class="dn">${bn(i + 1)}. ${names[id]}</div><button type="button" class="small ghost" data-pv="${id}">${t('দেখুন', 'Preview')}</button></div>`; }).join('');
}
// ---------- ড্যাশবোর্ড ----------
async function dashboard() {
  let d; try { d = await api('/api/me'); } catch (x) { if (x.status === 401) { localStorage.removeItem('tok'); location.hash = '#/login'; return; } throw x; }
  const base = API || location.origin;
  const dev = d.devices.map((v, i) => `<div class="dev" style="--i:${i}"><div class="dh"><b>${esc(v.name)}</b>${v.online ? `<span class="badge green">${ic('check', 13)}${t('সংযুক্ত', 'Connected')}</span>` : `<span class="badge gray">${ic('x', 13)}${t('সংযুক্ত নয়', 'Not connected')}</span>`}</div>
<div class="keyrow"><code>${esc(v.apiKey)}</code><button type="button" class="copy" data-copy="${esc(v.apiKey)}">${ic('copy', 16)}${t('কপি', 'Copy')}</button><button class="small red" data-deldev="${esc(v.id)}" style="padding:10px 12px">${ic('trash', 16)}</button></div></div>`).join('') || `<p class="muted center" style="padding:16px 0 4px">${t('এখনও কোনো ডিভাইস যোগ করা হয়নি', 'No device has been added yet')}</p>`;
  const rows = d.payments.map((p, i) => `<tr style="--i:${i}"><td><a href="#/c/${esc(p.ref)}">${esc(p.ref)}</a></td><td>${p.amount}</td><td>${esc(d.methods[p.method] || '—')}</td><td>${badge(p.status)}</td><td>${p.status === 'verifying' ? `<div class="acts"><button class="small green" data-act2="paid" data-ref="${esc(p.ref)}">${ic('check', 15)}</button><button class="small red" data-act2="failed" data-ref="${esc(p.ref)}">${ic('x', 15)}</button></div>` : ''}</td></tr>`).join('');
  page(`<main class="wrap wide"><div style="padding:0 4px"><h1>${t('হ্যালো,', 'Hello,')} ${esc(d.user.name)}</h1><p class="muted">${t('আপনার পেমেন্টের সারসংক্ষেপ', 'Your payments at a glance')}</p></div>
<div class="stats"><div class="stat" style="--i:1"><div class="i g">${ic('trend', 20)}</div><b>৳ ${Math.round(d.stats.paid)}</b><span>${t('মোট সফল', 'Total successful')}</span></div>
<div class="stat" style="--i:2"><div class="i a">${ic('clock', 20)}</div><b>${d.stats.pending}</b><span>${t('যাচাইয়ের অপেক্ষায়', 'Awaiting verification')}</span></div>
<div class="stat" style="--i:3"><div class="i b">${ic('list', 20)}</div><b>${d.stats.total}</b><span>${t('মোট পেমেন্ট', 'Total payments')}</span></div></div>
<div class="card"><h2>${ic('plus', 18)}${t('নতুন পেমেন্ট', 'New payment')}</h2><form id="np">${field('wallet', `name="amount" type="number" step="0.01" min="1" placeholder="${t('পরিমাণ (৳)', 'Amount (৳)')}" required`)}${field('list', `name="note" placeholder="${t('নোট (ঐচ্ছিক)', 'Note (optional)')}"`)}<button type="submit">${t('চেকআউটে যান', 'Go to checkout')} ${ic('arrow', 18)}</button></form></div>
<div class="card" id="dz"><h2>${ic('settings', 18)}${t('কনফার্ম পেজের ডিজাইন', 'Confirmation page design')}</h2><p class="muted">${t('আপনার গ্রাহকরা পেমেন্ট সফল হলে কোন ডিজাইন দেখবে তা বেছে নিন। একটি বাছলে সবসময় সেটিই আসবে। একাধিক বাছলে প্রতিটি পেমেন্টে একটার পর একটা ঘুরে ঘুরে আসবে। বাছাই সঙ্গে সঙ্গে সেভ হয়।', 'Choose which design your customers see after a successful payment. Pick one and it is always used. Pick several and they rotate, one per payment, in order. Your choice saves instantly.')}</p>
<div class="dtools"><span class="badge blue" id="dcount"></span><button type="button" class="small ghost" id="dall">${ic('check', 15)}${t('সব বাছুন', 'Select all')}</button><button type="button" class="small ghost" id="done1">${t('শুধু একটি রাখুন', 'Keep only one')}</button></div><p class="muted" id="dmode" style="margin:8px 0 0"></p>
<div class="dgal" id="gal">${gallery(d.user.designs, d.user.nextDesign)}</div></div>
<div class="card" id="dev"><h2>${ic('phone', 18)}${t('SMS ডিভাইস (অটো ম্যাচ)', 'SMS device (auto match)')}</h2>
<p class="muted">${t('যে ফোনে টাকার SMS আসে সেটি এখানে যোগ করুন। ডিভাইসের নাম দিয়ে "যোগ করুন" চাপলে একটি API key পাবেন। SMS অ্যাপে নিচের সাইট URL ও সেই key বসালে অ্যাপে "সংযুক্ত" দেখাবে। key ভুল হলে "সংযুক্ত নয়" দেখাবে।', 'Add the phone that receives your payment SMS. Enter a device name and press "Add device" to get an API key. Enter the site URL below and that key in the SMS app and it will show "Connected". If the key is wrong it will show "Not connected".')}</p>
<div class="appbox"><div class="ai"><img src="assets/app/icon.png" alt="Pay SMS"></div><div class="at"><b>${t('Pay SMS অ্যাপ', 'Pay SMS app')}</b><span>Android</span></div><a class="btn" href="${esc(window.PG_APK || 'assets/app/pay-sms.apk')}" download="Pay-SMS.apk">${ic('download', 18)}${t('ডাউনলোড', 'Download')}</a></div>
<ol class="howto small-how"><li style="--i:0"><span class="n">${bn(1)}</span><span class="t">${t('ডাউনলোড হলে ফাইলটি খুলুন (Pay-SMS.apk)।', 'When the download finishes, open the file (Pay-SMS.apk).')}</span></li>
<li style="--i:1"><span class="n">${bn(2)}</span><span class="t">${t('ফোন "অজানা উৎস থেকে ইনস্টল" অনুমতি চাইলে অনুমতি দিন, তারপর "ইনস্টল" চাপুন। Google Play Protect আটকালে Play Store > Play Protect > সেটিংস থেকে "Scan apps with Play Protect" সাময়িক বন্ধ করে আবার চেষ্টা করুন।', 'If your phone asks for "install from unknown sources" permission, allow it, then tap "Install". If Google Play Protect blocks it, temporarily turn off "Scan apps with Play Protect" in Play Store > Play Protect > Settings and try again.')}</span></li>
<li style="--i:2"><span class="n">${bn(3)}</span><span class="t">${t('অ্যাপ খুলে SMS-এর অনুমতি দিন।', 'Open the app and allow SMS permission.')}</span></li>
<li style="--i:3"><span class="n">${bn(4)}</span><span class="t">${t('নিচের সাইট URL ও ডিভাইসের API key অ্যাপে বসিয়ে "সংযুক্ত করুন" চাপুন।', 'Enter the site URL and the device API key below in the app and tap "Connect".')}</span></li></ol>
<p class="muted" style="margin-bottom:4px">${t('সাইট URL (অ্যাপে বসান)', 'Site URL (enter in the app)')}</p><div class="keyrow"><code>${esc(base)}</code><button type="button" class="copy" data-copy="${esc(base)}">${ic('copy', 16)}${t('কপি', 'Copy')}</button></div>
<form id="nd" style="margin-top:14px">${field('phone', `name="name" placeholder="${t('ডিভাইসের নাম (যেমন: আমার Redmi)', 'Device name (e.g. My Redmi)')}" maxlength="40" required`)}<button type="submit">${ic('plus', 18)}${t('ডিভাইস যোগ করুন', 'Add device')}</button></form>${dev}</div>
<div class="card"><h2>${ic('code', 18)}${t('আপনার পেমেন্ট API', 'Your payment API')}</h2><p class="muted">API Key</p><div class="keyrow"><code>${esc(d.user.apiKey)}</code><button type="button" class="copy" data-copy="${esc(d.user.apiKey)}">${ic('copy', 16)}${t('কপি', 'Copy')}</button></div>
<p class="muted" style="margin-top:14px">${t('পেমেন্ট তৈরি:', 'Create payment:')} <code>POST ${esc(base)}/api/create</code><br>(Header <code>X-API-Key</code>, Body <code>amount</code>, <code>callback_url</code>)</p><p class="muted">${t('স্ট্যাটাস:', 'Status:')} <code>GET ${esc(base)}/api/status?ref=REF</code></p></div>
<div class="card"><h2>${ic('list', 18)}${t('সাম্প্রতিক পেমেন্ট', 'Recent payments')}</h2><div class="tw"><table><thead><tr><th>Ref</th><th>৳</th><th>${t('মাধ্যম', 'Method')}</th><th>${t('স্ট্যাটাস', 'Status')}</th><th></th></tr></thead><tbody>${rows}</tbody></table></div></div></main>`, { user: 1 });
  let SEL = d.user.designs.slice(), NEXT = d.user.nextDesign;
  const paint = () => {
    $('#gal').innerHTML = gallery(SEL, NEXT); CZ.fitThumbs($('#gal'));
    $('#dcount').textContent = t('বাছা হয়েছে: ', 'Selected: ') + bn(SEL.length) + ' / ' + bn(CZ.IDS.length);
    $('#dmode').textContent = SEL.length > 1 ? t('ঘুরে ঘুরে আসবে: প্রতিটি সফল পেমেন্টে ক্রমানুসারে পরের ডিজাইন।', 'Rotating: each successful payment gets the next design in order.') : t('সব পেমেন্টে এই একটি ডিজাইনই আসবে।', 'Every payment will use this one design.');
    $$('.dc').forEach(el => el.onclick = ev => { if (ev.target.closest('[data-pv]')) return; const id = el.dataset.d; const on = SEL.includes(id); if (on && SEL.length === 1) { toast(t('কমপক্ষে একটি ডিজাইন রাখতে হবে', 'Keep at least one design')); return; } save(on ? SEL.filter(x => x !== id) : SEL.concat(id)); });
    $$('[data-pv]').forEach(b => b.onclick = ev => { ev.stopPropagation(); CZ.preview(b.dataset.pv); });
  };
  const save = async list => { list = CZ.IDS.filter(x => list.includes(x)); try { await api('/api/design', { body: { designs: list } }); SEL = list; const me = await api('/api/me'); NEXT = me.user.nextDesign; paint(); toast(t('ডিজাইন সেভ হয়েছে', 'Design saved')); } catch (x) { toast(x.message); } };
  $('#dall').onclick = () => save(CZ.IDS.slice()); $('#done1').onclick = () => save([SEL[0]]);
  paint();
  $('#np').onsubmit = async ev => { ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target)); const r = await busy(ev.target.querySelector('button'), () => api('/api/payments', { body: f })); location.hash = '#/c/' + r.ref; };
  $('#nd').onsubmit = async ev => { ev.preventDefault(); await api('/api/devices', { body: Object.fromEntries(new FormData(ev.target)) }); dashboard().then(() => { const e = $('#dev'); e && e.scrollIntoView(); }); };
  $$('[data-deldev]').forEach(b => b.onclick = async () => { if (confirm(t('এই ডিভাইসটি মুছে ফেলবেন?', 'Delete this device?'))) { await api('/api/devices/delete', { body: { id: b.dataset.deldev } }); dashboard(); } });
  $$('[data-act2]').forEach(b => b.onclick = async () => { await api('/api/payments/act', { body: { ref: b.dataset.ref, act: b.dataset.act2 } }); dashboard(); });
}

// ---------- গ্রাহকের চেকআউট ----------
const logoOf = m => asset(m.logo);
async function checkout(ref, step) {
  let p, ms;
  try { [p, ms] = await Promise.all([api('/api/payment?ref=' + encodeURIComponent(ref)), api('/api/methods')]); } catch (x) { page(`<main class="wrap"><div class="card">${err(x.message)}</div></main>`); return; }
  const M = ms.methods, cur = M.find(x => x.key === p.method);
  if (p.status !== 'created') return statusView(p, M);
  if (step === 'pay' && cur) return payPage(p, cur);
  if (step === 'confirm' && cur) return confirmPage(p, cur);
  page(`<main class="wrap"><div class="card">${hero(p)}${stepper(['active', '', '', ''])}<h2>${ic('wallet', 18)}${t('পেমেন্ট মাধ্যম বাছাই করুন', 'Choose a payment method')}</h2><div class="grid">
${M.map((m, i) => `<div class="m${p.method === m.key ? ' sel' : ''}" style="--i:${i}" data-k="${esc(m.key)}"><span class="tick">${ic('check', 14)}</span><div class="lg"><img src="${esc(logoOf(m))}" alt="${esc(m.name)}"></div>${esc(m.name)}</div>`).join('')}</div>
<div id="e"></div><button id="nx" ${p.method ? '' : 'disabled'}>${t('পরবর্তী ধাপ', 'Next step')} ${ic('arrow', 18)}</button>${secure()}</div></main>`);
  let sel = p.method;
  $$('.m').forEach(el => el.onclick = () => { $$('.m').forEach(x => x.classList.remove('sel')); el.classList.add('sel'); sel = el.dataset.k; $('#nx').disabled = false; });
  $('#nx').onclick = async ev => { try { await busy(ev.currentTarget, () => api('/api/payment/method', { body: { ref, method: sel } })); location.hash = `#/c/${ref}/pay`; } catch (x) { $('#e').innerHTML = err(x.message); } };
}
function payPage(p, m) {
  const amt = fmt(p.amount); const src = LANG === 'en' && (m.stepsEn || '').trim() ? m.stepsEn : m.steps; const hasNum = (m.number || '').trim() !== '';
  let showNum = false; const lines = [];
  String(src).replace(/\{name\}/g, m.name).replace(/\{amount\}/g, amt).split('\n').map(s => s.trim()).filter(Boolean).forEach(ln => {
    if (ln.includes('{number}')) { if (hasNum) showNum = true; ln = ln.replace('{number}', hasNum ? m.number : ''); } ln = ln.replace('{qr}', '').trim(); if (ln) lines.push(ln); });
  if (!lines.length) lines.push(LANG === 'en' ? `Send ৳${amt} using ${m.name}.` : `${m.name} দিয়ে ৳${amt} পাঠান।`);
  if (!m.qr && hasNum) showNum = true;
  page(`<main class="wrap"><div class="card">${hero(p)}${stepper(['done', 'active', '', ''])}
<div class="mhead"><div class="lg"><img src="${esc(logoOf(m))}" alt=""></div><div><h2>${esc(m.name)}${t(' দিয়ে পেমেন্ট', ' payment')}</h2><div class="muted">${t('নিচের নির্দেশনা অনুসরণ করুন', 'Follow the instructions below')}</div></div><a class="chg" href="#/c/${esc(p.ref)}">${ic('back', 14)}${t('বদলান', 'Change')}</a></div>
<ol class="howto">${lines.map((l, i) => `<li style="--i:${i}"><span class="n">${bn(i + 1)}</span><span class="t">${esc(l)}</span></li>`).join('')}</ol>
${m.qr ? `<div class="qrbox"><div class="bq"><img src="assets/logos/banglaqr.png" alt="Bangla QR"></div><div class="qr"><i></i><i></i><i></i><i></i><img src="${esc(asset(m.qr))}" alt="QR"></div><div class="amt">৳ ${amt}</div><div class="muted">${t('স্ক্যান করুন অথবা ছবিটি ডাউনলোড করুন', 'Scan it or download the image')}</div><button type="button" class="ghost" id="dq">${ic('download', 18)}${t('QR ডাউনলোড করুন', 'Download QR')}</button></div>` : ''}
${showNum ? `<div class="box"><div class="muted">${m.qr ? t('অথবা সরাসরি ', 'Or send directly to ') : ''}${esc(m.name)} · ${esc(m.mtype)}</div><div class="row"><div class="num">${esc(m.number)}</div><button type="button" class="copy" data-copy="${esc(String(m.number).replace(/[^0-9]/g, ''))}">${ic('copy', 16)}${t('কপি', 'Copy')}</button></div></div>` : ''}
<a class="btn green" href="#/c/${esc(p.ref)}/confirm" style="margin-top:16px">${ic('check', 20)}${t('আমি পেমেন্ট করেছি', 'I have paid')}</a>${secure()}</div></main>`);
  const dq = $('#dq'); if (dq) dq.onclick = async () => { try { const b = await (await fetch(asset(m.qr))).blob(); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `${SITE}-${m.key}-QR.png`; a.click(); } catch (e) { window.open(asset(m.qr), '_blank'); } };
}
function confirmPage(p, m, e) {
  page(`<main class="wrap"><div class="card">${hero(p)}${stepper(['done', 'done', 'active', ''], false, false)}
<div class="state" style="padding-top:0"><div class="sic" style="margin-top:0">${ic('shield', 32)}</div><h2 style="margin-top:6px">${t('পেমেন্ট যাচাই করুন', 'Verify your payment')}</h2>
<p class="muted">${t('আমরা দেখব ', 'We will check whether your money has arrived in ')}${esc(m.name)}${t('-এ আপনার টাকা এসেছে কিনা। না মিললে পেমেন্ট পেন্ডিং থাকবে, নিশ্চিত দেখাবে না।', '. If it does not match, the payment stays pending and will not show as confirmed.')}</p></div>${e ? err(e) : ''}
<form id="cf"><label class="lb">${t('যে নম্বর থেকে টাকা পাঠিয়েছেন', 'The number you sent the money from')}</label>${field('phone', 'name="sender" placeholder="01XXXXXXXXX" inputmode="numeric" autocomplete="off" required')}
<label class="lb">Transaction ID <span style="font-weight:400">${t('(ঐচ্ছিক, দিলে আরও দ্রুত মেলে)', '(optional, matches faster if given)')}</span></label>${field('key', `name="trx" placeholder="${t('যেমন 8N7A6D5EX', 'e.g. 8N7A6D5EX')}" autocapitalize="characters" autocomplete="off"`)}
<button type="submit">${t('যাচাই করুন', 'Verify')} ${ic('arrow', 18)}</button></form><a class="back" href="#/c/${esc(p.ref)}/pay" style="margin:14px 0 0">${ic('back', 14)}${t('নির্দেশনায় ফিরুন', 'Back to instructions')}</a>${secure()}</div></main>`);
  $('#cf').onsubmit = async ev => { ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target)); f.ref = p.ref;
    try { await busy(ev.target.querySelector('button'), () => api('/api/payment/submit', { body: f })); location.hash = '#/c/' + p.ref; checkout(p.ref); } catch (x) { confirmPage(p, m, x.message); } };
}
function statusView(p, M) {
  const m = M.find(x => x.key === p.method);
  if (p.status === 'paid') { CZ.show(Object.assign({}, p, { method: m ? { name: m.name, logo: m.logo } : null, createdAt: p.created }), p.design); return; }
  const c = { verifying: ['done', 'done', 'active', ''], paid: ['done', 'done', 'done', 'done'], failed: ['done', 'done', 'done', 'fail'] }[p.status];
  let body = '';
  if (p.status === 'verifying') body = `<div class="state"><div class="verify-ring">${ic('shield', 34)}</div><h2>${t('পেমেন্ট যাচাই করা হচ্ছে', 'Verifying your payment')}</h2><p class="muted">${t('অনুগ্রহ করে পেজ বন্ধ করবেন না', 'Please do not close this page')} <span class="dots"><span></span><span></span><span></span></span></p><p class="muted" id="slow" style="display:none;margin-top:10px">${t('টাকা মিলিয়ে নিতে একটু বেশি সময় লাগছে। আপনার পাঠানো সফল হয়ে থাকলে চিন্তা নেই, মিললেই এখানে নিশ্চিত দেখাবে।', 'Matching your payment is taking a little longer. If your transfer was successful, do not worry; it will show as confirmed here as soon as it matches.')}</p></div>`;
  else if (p.status === 'paid') body = `<div class="state">${okIcon()}<h2>${t('পেমেন্ট নিশ্চিত হয়েছে', 'Payment confirmed')}</h2><p class="muted">${esc(m ? m.name : '')} · ৳ ${fmt(p.amount)}</p></div>`;
  else body = `<div class="state">${failIcon()}<h2>${t('পেমেন্ট যাচাই হয়নি', 'Payment not verified')}</h2><p class="muted">${t('পরিমাণ বা প্রেরকের নম্বর মেলেনি। আবার চেষ্টা করুন।', 'The amount or sender number did not match. Please try again.')}</p><button class="ghost" id="rt">${ic('refresh', 18)}${t('আবার চেষ্টা করুন', 'Try again')}</button></div>`;
  page(`<main class="wrap"><div class="card">${hero(p)}${stepper(c, p.status === 'failed')}${body}${secure()}</div></main>`);
  if (p.status === 'paid') confetti();
  if (p.status === 'failed') $('#rt').onclick = async () => { await api('/api/payment/retry', { body: { ref: p.ref } }); checkout(p.ref); };
  if (p.status === 'verifying') {
    pollN = 0; const t0 = Date.now(); const tick = async () => {
      if (!location.hash.startsWith('#/c/' + p.ref)) return;
      const slow = $('#slow'); if (slow && Date.now() - t0 > 45000) slow.style.display = 'block';
      try { const s = await api('/api/status?ref=' + encodeURIComponent(p.ref)); if (s.status !== 'verifying') return checkout(p.ref); } catch (e) { /* retry */ }
      pollN++; timer = setTimeout(tick, pollN < 15 ? 4000 : 10000);   // Redis কমান্ড বাঁচাতে ধীরে ধীরে ব্যবধান বাড়ে
    }; timer = setTimeout(tick, 4000);
  }
}

// ---------- অ্যাডমিন ----------
const fileData = f => new Promise((res, rej) => { if (!f) return res(null); const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); });
function adminTabs(a) { return `<div class="tabs"><a class="${a === 'p' ? 'on' : ''}" href="#/admin">${ic('shield', 16)}${t('পেমেন্ট যাচাই', 'Payment checks')}</a><a class="${a === 'a' ? 'on' : ''}" href="#/admin/auto">${ic('zap', 16)}${t('অটো ম্যাচ', 'Auto match')}</a><a class="${a === 'm' ? 'on' : ''}" href="#/admin/methods">${ic('settings', 16)}${t('মাধ্যম সেটিংস', 'Method settings')}</a></div>`; }
function adminLogin(e) {
  page(`<main class="wrap"><div class="card"><div class="auth-ic">${ic('key', 26)}</div><h1>${t('অ্যাডমিন', 'Admin')}</h1><p class="muted">${t('চালিয়ে যেতে পাসওয়ার্ড দিন', 'Enter the password to continue')}</p>${e ? err(e) : ''}<form id="f">${field('lock', 'name="password" type="password" placeholder="Admin password" required')}<button type="submit">${t('প্রবেশ করুন', 'Enter')} ${ic('arrow', 18)}</button></form></div></main>`);
  $('#f').onsubmit = async ev => { ev.preventDefault(); try { const r = await busy(ev.target.querySelector('button'), () => api('/api/admin/login', { body: Object.fromEntries(new FormData(ev.target)) })); localStorage.setItem('atok', r.token); route(); } catch (x) { adminLogin(x.message); } };
}
async function admin(tab) {
  const A = { admin: true };
  try {
    if (tab === 'auto') {
      const d = await api('/api/admin/auto', A);
      page(`<main class="wrap wide">${adminTabs('a')}<div class="card" style="margin-top:14px"><h2 style="font-size:19px">${ic('zap', 20)}${t('অটো ম্যাচ', 'Auto match')}</h2><p class="muted">${t('প্রতিটি ইউজার নিজের ড্যাশবোর্ড থেকে ডিভাইস যোগ করে API key পায়। সেই ডিভাইসের টাকার SMS শুধু ওই ইউজারের পেমেন্টের সাথেই মেলানো হয়।', "Each user adds a device from their own dashboard and gets an API key. SMS from that device is matched only with that user's payments.")}</p>
<div class="tw"><table><thead><tr><th>${t('ডিভাইস', 'Device')}</th><th>${t('ইউজার', 'User')}</th><th>${t('অবস্থা', 'Status')}</th></tr></thead><tbody>${d.devices.map((v, i) => `<tr style="--i:${i}"><td>${esc(v.name)}</td><td>${esc(v.user)}<div class="muted" style="font-size:12px">${esc(v.email)}</div></td><td>${v.online ? `<span class="badge green">${ic('check', 13)}${t('সংযুক্ত', 'Connected')}</span>` : `<span class="badge gray">${ic('x', 13)}${t('সংযুক্ত নয়', 'Not connected')}</span>`}</td></tr>`).join('')}</tbody></table></div>${d.devices.length ? '' : `<p class="muted center" style="padding:16px">${t('কোনো ডিভাইস নেই', 'No devices')}</p>`}</div>
<div class="card"><h2>${ic('list', 18)}${t('SMS টেস্ট করুন', 'Test an SMS')}</h2><form id="ts"><textarea name="sms" placeholder='${t('এখানে একটা আসল "টাকা পেয়েছেন" SMS পেস্ট করুন', 'Paste a real "money received" SMS here')}'></textarea><button type="submit">${ic('check', 18)}${t('পড়ে দেখুন', 'Read it')}</button></form><div id="tr"></div></div>
<div class="card"><h2>${ic('trend', 18)}${t('পাওয়া টাকার SMS', 'Received money SMS')}</h2><div class="tw"><table><thead><tr><th>৳</th><th>${t('প্রেরক', 'Sender')}</th><th>Trx ID</th><th>${t('অবস্থা', 'Status')}</th></tr></thead><tbody>${d.received.map((r, i) => `<tr style="--i:${i}"><td>${r.amount}</td><td>${esc(r.sender)}</td><td>${esc(r.trx)}</td><td>${r.matched ? `<span class="badge green">${ic('check', 13)}${t('মিলেছে · ', 'Matched · ')}${esc(r.matched)}</span>` : `<span class="badge amber">${ic('clock', 13)}${t('মেলার অপেক্ষায়', 'Waiting to match')}</span>`}</td></tr>`).join('')}</tbody></table></div>${d.received.length ? '' : `<p class="muted center" style="padding:20px">${t('এখনও কোনো SMS আসেনি', 'No SMS has arrived yet')}</p>`}</div></main>`, A);
      $('#ts').onsubmit = async ev => { ev.preventDefault(); const r = await api('/api/admin/test', { body: Object.fromEntries(new FormData(ev.target)), admin: true });
        $('#tr').innerHTML = `<div class="${r.ok ? 'ok-msg' : 'err'}" style="margin-top:12px">${ic(r.ok ? 'check' : 'x', 18)}<span>${r.ok ? t('ঠিকভাবে পড়া গেছে', 'Read correctly') : t('পড়া যায়নি (পরিমাণ বা নম্বর পাওয়া যায়নি)', 'Could not read (amount or number not found)')} — ${t('পরিমাণ:', 'Amount:')} <b>${r.amount ?? '—'}</b>, ${t('প্রেরক:', 'Sender:')} <b>${esc(r.sender || '—')}</b>, Trx ID: <b>${esc(r.trx || '—')}</b></span></div>`; };
    } else if (tab === 'methods') {
      const d = await api('/api/admin/methods', A);
      page(`<main class="wrap wide">${adminTabs('m')}<div id="msg"></div><div class="card"><h2 style="font-size:19px">${ic('settings', 20)}${t('পেমেন্ট মাধ্যম ও QR', 'Payment methods & QR')}</h2>
<p class="muted">${t('প্রতিটি মাধ্যমের নম্বর, QR ছবি ও ধাপগুলো এখান থেকে যেকোনো সময় বদলাতে পারবেন। প্রতি লাইন একটি নির্দেশনা (এক স্ক্রিনে সাজানো থাকে)। {name} ও {amount} নাম ও পরিমাণ বসায়। নম্বরটি নির্দেশনায় দেখাতে চাইলে সেই লাইনে {number} লিখুন (QR ছবি নিজে থেকেই নির্দেশনার নিচে দেখায়)।', 'You can change each method\'s number, QR image and steps here at any time. Each line is one instruction (shown together on one screen). {name} and {amount} insert the name and the amount. To show the number inside the instructions, write {number} on that line (the QR image automatically appears below the instructions).')}</p>
${d.methods.map((m, i) => `<details class="mc" style="--i:${i}" data-key="${esc(m.key)}"><summary><span class="lg"><img src="${esc(logoOf(m))}" alt=""></span>${esc(m.name)} ${m.enabled ? `<span class="badge green">${t('চালু', 'On')}</span>` : `<span class="badge gray">${t('বন্ধ', 'Off')}</span>`}${m.qr ? `<span class="badge green">${ic('qr', 13)}${t('QR আছে', 'Has QR')}</span>` : ''}${ic('chev', 18, 'ch')}</summary>
<form class="body mf"><div style="display:flex;align-items:center"><label class="sw"><input type="checkbox" name="enabled" ${m.enabled ? 'checked' : ''}><s></s>${t('চেকআউটে দেখান', 'Show at checkout')}</label></div>
<div class="row2"><div><label class="l">${t('নাম', 'Name')}</label><input name="name" value="${esc(m.name)}"></div><div><label class="l">${t('ধরন (যেমন Personal Send Money)', 'Type (e.g. Personal Send Money)')}</label><input name="mtype" value="${esc(m.mtype)}"></div></div>
<label class="l">${t('আপনার নম্বর / অ্যাকাউন্ট (ফাঁকা রাখলে দেখাবে না)', 'Your number / account (leave blank to hide)')}</label><input name="number" value="${esc(m.number)}">
<label class="l">${t('ধাপসমূহ, বাংলা (প্রতি লাইনে একটি)', 'Steps, Bangla (one per line)')}</label><textarea name="steps">${esc(m.steps)}</textarea>
<label class="l">${t('ধাপসমূহ, English (one per line)', 'Steps, English (one per line)')}</label><textarea name="stepsEn">${esc(m.stepsEn)}</textarea>
<label class="l">${t('Bangla QR ছবি', 'Bangla QR image')}</label>${m.qr ? `<div class="qrprev"><img src="${esc(asset(m.qr))}" alt=""><label class="sw" style="margin:0"><input type="checkbox" name="delQr"><s></s>${t('মুছুন', 'Remove')}</label></div>` : ''}<input type="file" name="qr" accept="image/png,image/jpeg,image/webp">
<label class="l">${t('লোগো বদলান (ঐচ্ছিক)', 'Change logo (optional)')}</label><input type="file" name="logo" accept="image/png,image/jpeg,image/webp">
<div class="btns"><button type="submit">${ic('check', 18)}${t('সেভ করুন', 'Save')}</button><button type="button" class="red" data-del="${esc(m.key)}" style="width:auto;padding:14px 18px">${ic('trash', 18)}</button></div></form></details>`).join('')}</div>
<div class="card"><h2>${ic('plus', 18)}${t('নতুন মাধ্যম যোগ করুন', 'Add a new method')}</h2><form id="nm"><div class="row2"><div><label class="l">${t('নাম', 'Name')}</label><input name="name" placeholder="${t('যেমন: Islami Bank mCash', 'e.g. Islami Bank mCash')}" required></div><div><label class="l">${t('কী (ইংরেজি ছোট হাতের, ঐচ্ছিক)', 'Key (lowercase English, optional)')}</label><input name="key" placeholder="islamibank"></div></div>
<label class="l">${t('লোগো', 'Logo')}</label><input type="file" name="logo" accept="image/png,image/jpeg,image/webp"><button type="submit">${ic('plus', 18)}${t('যোগ করুন', 'Add')}</button></form></div>
<div class="card"><h2>${ic('download', 18)}${t('ব্যাকআপ', 'Backup')}</h2><p class="muted">${t('সব ইউজার, পেমেন্ট, ডিভাইস ও মাধ্যমের তথ্য একটি ফাইলে নামান (পাসওয়ার্ড বাদে)।', 'Download all users, payments, devices and methods in one file (passwords excluded).')}</p><button type="button" id="bk" class="ghost">${ic('download', 18)}${t('ব্যাকআপ নামান', 'Download backup')}</button></div></main>`, A);
      const msg = (m, bad) => { $('#msg').innerHTML = `<div class="${bad ? 'err' : 'ok-msg'}" style="margin-top:14px">${ic(bad ? 'x' : 'check', 18)}${esc(m)}</div>`; };
      $$('.mf').forEach(f => f.onsubmit = async ev => { ev.preventDefault(); const k = f.closest('details').dataset.key, fd = new FormData(f);
        const body = { key: k, name: fd.get('name'), mtype: fd.get('mtype'), number: fd.get('number'), steps: fd.get('steps'), stepsEn: fd.get('stepsEn'), enabled: fd.get('enabled') === 'on', delQr: fd.get('delQr') === 'on' };
        try { body.qr = await fileData(fd.get('qr').size ? fd.get('qr') : null); body.logo = await fileData(fd.get('logo').size ? fd.get('logo') : null); await busy(f.querySelector('button'), () => api('/api/admin/method-save', { body, admin: true })); await admin('methods'); $('#msg').innerHTML = `<div class="ok-msg" style="margin-top:14px">${ic('check', 18)}${t('সেভ হয়েছে', 'Saved')}</div>`; }
        catch (x) { msg(x.message, true); } });
      $$('[data-del]').forEach(b => b.onclick = async () => { if (confirm(t('এই মাধ্যমটি মুছে ফেলবেন?', 'Delete this method?'))) { await api('/api/admin/method-delete', { body: { key: b.dataset.del }, admin: true }); admin('methods'); } });
      $('#nm').onsubmit = async ev => { ev.preventDefault(); const fd = new FormData(ev.target); try { await api('/api/admin/method-add', { body: { name: fd.get('name'), key: fd.get('key'), logo: await fileData(fd.get('logo').size ? fd.get('logo') : null) }, admin: true }); await admin('methods'); $('#msg').innerHTML = `<div class="ok-msg" style="margin-top:14px">${ic('check', 18)}${t('নতুন মাধ্যম যোগ হয়েছে (চালু করতে সেটিংস থেকে অন করুন)', 'New method added (turn it on in its settings to show it)')}</div>`; } catch (x) { msg(x.message, true); } };
      $('#bk').onclick = async () => { const j = await api('/api/admin/export', A); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(j, null, 2)], { type: 'application/json' })); a.download = 'backup-' + new Date().toISOString().slice(0, 10) + '.json'; a.click(); };
    } else {
      const d = await api('/api/admin/overview', A); const nm = k => d.names[k] || k;
      page(`<main class="wrap wide">${adminTabs('p')}<div class="card" style="margin-top:14px"><h2 style="font-size:20px">${ic('clock', 22)}${t('পেন্ডিং, মেলার অপেক্ষায় (', 'Pending, waiting to match (')}${bn(d.pending.length)})</h2>
<p class="muted">${t('টাকা এলে (অটো ম্যাচ চালু থাকলে) এগুলো নিজেই সবুজ টিকসহ Approved হয়ে যাবে। না মিললে এখানে পেন্ডিং থাকবে, আর আপনি অ্যাপ দেখে হাতে Approve বা Reject করতে পারবেন।', 'When the money arrives (with auto match on), these are approved automatically with a green tick. If it does not match, it stays pending here and you can approve or reject it manually after checking your app.')}</p>
<div class="tw"><table><thead><tr><th>Ref</th><th>৳</th><th>${t('মাধ্যম', 'Method')}</th><th>${t('প্রেরক', 'Sender')}</th><th>Trx ID</th><th></th></tr></thead><tbody>${d.pending.map((r, i) => `<tr style="--i:${i}"><td>${esc(r.ref)}</td><td>${r.amount}</td><td>${esc(nm(r.method))}</td><td>${esc(r.sender)}</td><td>${esc(r.trx)}</td><td><div class="acts"><button class="small green" data-a="paid" data-r="${esc(r.ref)}">${ic('check', 16)}Approve</button><button class="small red" data-a="failed" data-r="${esc(r.ref)}">${ic('x', 16)}Reject</button></div></td></tr>`).join('')}</tbody></table></div>${d.pending.length ? '' : `<p class="muted center" style="padding:20px">${t('কোনো পেন্ডিং পেমেন্ট নেই', 'No pending payments')}</p>`}</div>
<div class="card"><h2 style="font-size:18px">${ic('shield', 20)}${t('সাম্প্রতিক ফলাফল', 'Recent results')}</h2><div class="tw"><table><thead><tr><th></th><th>Ref</th><th>৳</th><th>${t('মাধ্যম', 'Method')}</th><th>Trx ID</th><th>${t('কীভাবে', 'How')}</th></tr></thead><tbody>${d.results.map((r, i) => { const ok = r.status === 'paid'; return `<tr style="--i:${i}"><td><span class="tk ${ok ? '' : 'bad'}">${ic(ok ? 'check' : 'x', 15)}</span></td><td>${esc(r.ref)}</td><td>${r.amount}</td><td>${esc(nm(r.method))}</td><td>${esc(r.trx)}</td><td>${r.via === 'auto' ? `<span class="badge blue">${ic('zap', 13)}${t('অটো মিলেছে', 'Auto matched')}</span>` : `<span class="badge gray">${ic('user', 13)}${t('হাতে', 'Manual')}</span>`}</td></tr>`; }).join('')}</tbody></table></div>${d.results.length ? '' : `<p class="muted center" style="padding:20px">${t('এখনও কিছু নেই', 'Nothing yet')}</p>`}</div></main>`, A);
      $$('[data-a]').forEach(b => b.onclick = async () => { await api('/api/admin/act', { body: { ref: b.dataset.r, act: b.dataset.a }, admin: true }); admin('p'); });
    }
  } catch (x) { if (x.status === 401) { localStorage.removeItem('atok'); return adminLogin(); } page(`<main class="wrap"><div class="card">${err(x.message)}</div></main>`); }
}

// ---------- রাউটার ----------
async function route() {
  stopTimer(); window.scrollTo(0, 0);
  const h = location.hash.replace(/^#\/?/, ''), s = h.split('/'), tok = localStorage.getItem('tok');
  try {
    if (!h) { location.hash = tok ? '#/dashboard' : '#/login'; return; }
    if (s[0] === 'login') return authPage('login'); if (s[0] === 'register') return authPage('register');
    if (s[0] === 'dashboard') { if (!tok) { location.hash = '#/login'; return; } return dashboard(); }
    if (s[0] === 'c' && s[1]) return checkout(s[1], s[2]);
    if (s[0] === 'admin') { if (!localStorage.getItem('atok')) return adminLogin(); return admin(s[1] === 'auto' ? 'auto' : s[1] === 'methods' ? 'methods' : 'p'); }
    location.hash = '#/';
  } catch (x) { page(`<main class="wrap"><div class="card">${err(x.message)}</div></main>`); }
}
document.addEventListener('click', e => {
  const l = e.target.closest('[data-lang]'); if (l) { LANG = l.dataset.lang; localStorage.setItem('lang', LANG); route(); return; }
  const c = e.target.closest('[data-copy]'); if (c) { copyText(c.dataset.copy); return; }
  const a = e.target.closest('[data-act]'); if (a) { if (a.dataset.act === 'logout') { localStorage.removeItem('tok'); location.hash = '#/login'; } if (a.dataset.act === 'alogout') { localStorage.removeItem('atok'); location.hash = '#/admin'; route(); } }
});
window.addEventListener('hashchange', route); window.addEventListener('resize', () => { if (window.CZ) CZ.fitThumbs(); }); route();
})();
