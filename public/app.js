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
  catch (e) { throw Object.assign(new Error(t('সার্ভারে পৌঁছানো যায়নি। ইন্টারনেট, API ঠিকানা (config.js-এ PG_API) ও Vercel-এ ALLOWED_ORIGIN সেটিং দেখুন।', 'Could not reach the server. Check your internet, the API address (PG_API in config.js) and the ALLOWED_ORIGIN setting in Vercel.')), { status: 0 }); }
  let j = {}; try { j = await r.json(); } catch (e) { /* ignore */ }
  if (!r.ok) { const fallback = r.status === 404 ? t('সার্ভারে এই অপশনটি পাওয়া যায়নি (404)। সর্বশেষ প্যাকেজ deploy করা হয়েছে কিনা দেখুন।', 'This option was not found on the server (404). Make sure the latest package is deployed.') : r.status >= 500 ? t('সার্ভারে সমস্যা হয়েছে (' + r.status + ')। Vercel logs ও Environment Variables দেখুন।', 'Server error (' + r.status + '). Check Vercel logs and Environment Variables.') : t('অনুরোধটি সফল হয়নি (' + r.status + '), আবার চেষ্টা করুন', 'Request failed (' + r.status + '), please try again');
    const e = new Error((LANG === 'en' ? j.error : (j.error_bn || j.error)) || fallback); e.status = r.status; e.code = j.code || ''; throw e; }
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
const USER_MENU = [
  ['overview', 'home', 'ড্যাশবোর্ড', 'Dashboard'], ['new', 'plus', 'নতুন পেমেন্ট', 'New payment'],
  ['links', 'link', 'পেমেন্ট লিংক', 'Payment links'], ['design', 'palette', 'ডিজাইন', 'Design'],
  ['device', 'phone', 'SMS ডিভাইস', 'SMS device'], ['api', 'code', 'API', 'API'],
  ['invoices', 'file-text', 'ইনভয়েস', 'Invoices'], ['shop', 'shop', 'পেমেন্ট পেজ', 'Payment page'],
  ['coupons', 'ticket', 'কুপন', 'Coupons'], ['refunds', 'refresh', 'রিফান্ড', 'Refunds'],
  ['customers', 'users', 'গ্রাহক', 'Customers'], ['team', 'users', 'টিম', 'Team'],
  ['reminders', 'bell', 'রিমাইন্ডার', 'Reminders'], ['reports', 'chart', 'রিপোর্ট', 'Reports'],
  ['stores', 'layers', 'দোকান', 'Stores'],
  ['settings', 'settings', 'সেটিংস', 'Settings'], ['billing', 'card', 'Billing ও প্ল্যান', 'Billing & plan'],
  ['notifications', 'bell', 'নোটিফিকেশন', 'Notifications'], ['account', 'user', 'অ্যাকাউন্ট', 'Account'],
  ['docs', 'book', 'ডকস', 'Docs']];
const ADMIN_MENU = [
  ['stats', 'chart', 'সারসংক্ষেপ', 'Overview'], ['p', 'shield', 'পেমেন্ট যাচাই', 'Payment checks'],
  ['users', 'users', 'ইউজার ও প্ল্যান', 'Users & plans'], ['payments', 'list', 'সব পেমেন্ট', 'All payments'],
  ['messages', 'mail', 'যোগাযোগ বার্তা', 'Messages'], ['auto', 'zap', 'অটো ম্যাচ', 'Auto match'],
  ['methods', 'wallet', 'মাধ্যম সেটিংস', 'Method settings'], ['gsettings', 'settings', 'সাইট সেটিংস', 'Site settings'],
  ['arefunds', 'refresh', 'রিফান্ড অনুরোধ', 'Refund requests'], ['acoupons', 'ticket', 'কুপন কোড', 'Coupon codes'],
  ['suspicious', 'alert', 'সন্দেহজনক', 'Suspicious'], ['activity', 'activity', 'লাইভ কার্যকলাপ', 'Live activity'],
  ['expiring', 'clock', 'মেয়াদ শেষ হচ্ছে', 'Expiring soon'], ['admins', 'shield', 'অ্যাডমিন অ্যাকাউন্ট', 'Admin accounts'],
  ['content', 'file-text', 'ওয়েবসাইট লেখা', 'Website content'], ['referrals', 'gift', 'রেফারেল', 'Referrals'],
  ['backup', 'download', 'ব্যাকআপ', 'Backup'], ['audit', 'history', 'অডিট লগ', 'Audit log']];
const MTYPES = ['Personal', 'Merchant', 'Agent', 'Bangla QR'];
const typeLabel = x => ({ 'Personal': t('Personal (Send Money)', 'Personal (Send Money)'), 'Merchant': t('Merchant (Payment)', 'Merchant (Payment)'), 'Agent': t('Agent (Cash In)', 'Agent (Cash In)'), 'Bangla QR': 'Bangla QR' }[x] || x);
function stepTemplate(type, lang) {
  const T = {
    'Personal': lang === 'en' ? ['Open your {name} app and log in.', 'Choose "Send Money".', '{number} Enter this number as the receiver.', 'Enter the amount ৳{amount}.', 'Enter your PIN and confirm. Keep the Transaction ID.']
      : ['আপনার {name} অ্যাপটি খুলে লগইন করুন।', '"Send Money" অপশনটি বাছাই করুন।', '{number} প্রাপক হিসেবে এই নম্বরটি দিন।', 'পরিমাণ হিসেবে ৳{amount} দিন।', 'PIN দিয়ে নিশ্চিত করুন। Transaction ID টি রেখে দিন।'],
    'Merchant': lang === 'en' ? ['Open your {name} app and log in.', 'Choose "Payment".', '{number} Enter this merchant number.', 'Enter the amount ৳{amount}.', 'Enter your PIN and confirm. Keep the Transaction ID.']
      : ['আপনার {name} অ্যাপটি খুলে লগইন করুন।', '"Payment" অপশনটি বাছাই করুন।', '{number} এই মার্চেন্ট নম্বরটি দিন।', 'পরিমাণ হিসেবে ৳{amount} দিন।', 'PIN দিয়ে নিশ্চিত করুন। Transaction ID টি রেখে দিন।'],
    'Agent': lang === 'en' ? ['Go to any {name} agent point (or open the {name} app).', 'Ask for "Cash In" (in the app, choose Cash In if available).', '{number} Give this number to the agent.', 'Pay the agent ৳{amount} in cash.', 'Wait for the confirmation SMS and keep the Transaction ID.']
      : ['যেকোনো {name} এজেন্ট পয়েন্টে যান (অথবা {name} অ্যাপ খুলুন)।', '"Cash In" করতে বলুন (অ্যাপে থাকলে Cash In বাছাই করুন)।', '{number} এজেন্টকে এই নম্বরটি দিন।', 'এজেন্টকে নগদ ৳{amount} দিন।', 'নিশ্চিতকরণ SMS আসা পর্যন্ত অপেক্ষা করুন এবং Transaction ID টি রেখে দিন।'],
    'Bangla QR': lang === 'en' ? ['Open your {name} app and log in.', '{qr} Download the Bangla QR image below. If you are on another phone, you can also scan it directly.', 'In the app, go to "Bangla QR" / QR scan and upload the downloaded QR image from your gallery (or scan it).', 'Check that the amount is ৳{amount}.', 'Enter your PIN and complete the payment. Keep the Transaction ID.']
      : ['আপনার {name} অ্যাপটি খুলে লগইন করুন।', '{qr} নিচের Bangla QR ছবিটি ডাউনলোড করুন। অন্য ফোনে থাকলে সরাসরি স্ক্যানও করতে পারেন।', 'অ্যাপে "Bangla QR" / QR স্ক্যান অপশনে গিয়ে গ্যালারি থেকে ডাউনলোড করা QR ছবিটি আপলোড করুন (অথবা স্ক্যান করুন)।', 'পরিমাণ ৳{amount} আছে কিনা দেখুন।', 'PIN দিয়ে পেমেন্ট সম্পন্ন করুন। Transaction ID টি রেখে দিন।']
  };
  return (T[type] || T.Personal).join('\n');
}
function chartSvg(days) {
  const list = (days || []).slice(-14); if (!list.length) return '';
  const max = Math.max(1, ...list.map(d => d.amount)); const W = 640, H = 150, bw = W / list.length;
  const bars = list.map((d, i) => { const h = Math.max(2, (d.amount / max) * (H - 34)); return `<g><rect x="${(i * bw + 4).toFixed(1)}" y="${(H - 22 - h).toFixed(1)}" width="${(bw - 8).toFixed(1)}" height="${h.toFixed(1)}" rx="4" fill="url(#chg)"><title>${esc(d.date)} · ৳${fmt(d.amount)} · ${d.count}</title></rect><text x="${(i * bw + bw / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle" font-size="9" fill="#64748b">${esc(d.date.slice(5))}</text></g>`; }).join('');
  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto" role="img"><defs><linearGradient id="chg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6366f1"/><stop offset="1" stop-color="#8b5cf6"/></linearGradient></defs>${bars}</svg>`;
}
const dlCsv = async (path, name) => { const tok = localStorage.getItem(path.includes('/admin/') ? 'atok' : 'tok'); const r = await fetch(API + path, { headers: { Authorization: 'Bearer ' + tok } }); if (!r.ok) throw new Error(t('ডাউনলোড হয়নি', 'Download failed')); const b = await r.blob(); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; a.click(); };
function menuBar(kind, active) {
  const items = kind === 'admin' ? ADMIN_MENU : USER_MENU;
  const href = id => kind === 'admin' ? (id === 'p' ? '#/admin' : '#/admin/' + id) : (id === 'docs' ? 'docs.html' : id === 'overview' ? '#/dashboard' : '#/dashboard/' + id);
  return `<nav class="menubar" id="menubar"><button type="button" class="menu-btn" id="menu-btn" aria-label="${t('মেনু', 'Menu')}">${ic('menu', 20)}<span>${t('মেনু', 'Menu')}</span></button><div class="menu-items">${items.map(x => `<a class="menu-item${x[0] === active ? ' on' : ''}" href="${href(x[0])}">${ic(x[1], 17)}<span>${t(x[2], x[3])}</span></a>`).join('')}</div></nav>`;
}
function page(inner, o = {}) {
  if (window.CZ) CZ.reset();
  const out = o.user ? `<a class="top-link" data-act="logout">${ic('logout', 18)}<span>${t('লগআউট', 'Log out')}</span></a>` : (o.admin ? `<a class="top-link" data-act="alogout">${ic('logout', 18)}<span>${t('লগআউট', 'Log out')}</span></a>` : '');
  const menu = o.menu ? menuBar(o.menu, o.active || '') : '';
  document.body.classList.toggle('dark', localStorage.getItem('theme') === 'dark');
  $('#root').innerHTML = `<header class="topbar${o.menu ? ' wide' : ''}"><a class="brand" href="#/"><span class="logo">${ic('shield', 20)}</span>${SITE}</a><div class="tr">${langSwitch()}<button type="button" class="theme-btn" data-theme-toggle aria-label="${t('ডার্ক মোড', 'Dark mode')}">${ic(localStorage.getItem('theme') === 'dark' ? 'sun' : 'moon', 17)}</button>${out}</div></header>${menu}${inner}`;
  const mb = $('#menu-btn'); if (mb) mb.onclick = () => $('#menubar').classList.toggle('open');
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
const hero = p => `<div class="hero"${p.brandColor ? ` style="background:linear-gradient(135deg,${esc(p.brandColor)},#312e81)"` : ''}>${p.merchantLogo ? `<img src="${esc(asset(p.merchantLogo))}" alt="" style="width:52px;height:52px;object-fit:contain;background:#fff;border-radius:14px;padding:5px;margin-bottom:8px">` : ''}<span class="lbl">${ic('lock', 14)}${SITE} Secure Checkout</span>${p.merchant ? `<div class="ref" style="font-size:15px;opacity:.95">${esc(p.merchant)}</div>` : ''}<div class="amount" style="overflow-wrap:anywhere">৳ ${fmt(p.amount)}</div><div class="ref">Ref: ${esc(p.ref)}</div>${p.note ? `<div class="ref">${esc(p.note)}</div>` : ''}${p.status === 'created' && p.expiresAt ? `<div class="ref" id="expiry"></div>` : ''}</div>`;
function expiryTick(p) { const el = $('#expiry'); if (!el || !p.expiresAt) return; const left = Math.max(0, Math.floor((p.expiresAt - Date.now()) / 1000)); el.textContent = t('মেয়াদ বাকি: ', 'Expires in: ') + bn(Math.floor(left / 60)) + ':' + bn(String(left % 60).padStart(2, '0')); if (left > 0) timer = setTimeout(() => expiryTick(p), 1000); else checkout(p.ref); }
const secure = () => `<div class="secure">${ic('lock', 14)}${t('SSL সুরক্ষিত চেকআউট', 'SSL secured checkout')}</div>`;
const badge = s => { const m = { created: ['clock', t('অপেক্ষায়', 'Waiting'), 'gray'], verifying: ['loader', t('যাচাই চলছে', 'Verifying'), 'amber'], paid: ['check', t('সফল', 'Successful'), 'green'], failed: ['x', t('ব্যর্থ', 'Failed'), 'red'], expired: ['clock', t('মেয়াদ শেষ', 'Expired'), 'gray'], cancelled: ['x', t('বাতিল', 'Cancelled'), 'gray'] }[s] || ['clock', s, 'gray']; return `<span class="badge ${m[2]}">${ic(m[0], 14, s === 'verifying' ? 'spin' : '')}${m[1]}</span>`; };
const okIcon = () => `<div class="status-wrap ok"><span class="pulse"></span><svg class="anim-icon" viewBox="0 0 52 52"><circle class="c" cx="26" cy="26" r="24"/><path class="t" d="M14 27l8 8 16-17"/></svg></div>`;
const failIcon = () => `<div class="status-wrap bad"><span class="pulse"></span><svg class="anim-icon" viewBox="0 0 52 52"><circle class="c" cx="26" cy="26" r="24"/><path class="t" d="M18 18l16 16"/><path class="t t2" d="M34 18L18 34"/></svg></div>`;
function confetti() { const c = ['#22c55e', '#4f46e5', '#f59e0b', '#ec4899', '#06b6d4']; for (let i = 0; i < 34; i++) { const d = document.createElement('i'); d.className = 'cf'; const a = Math.random() * Math.PI * 2, r = 90 + Math.random() * 170; d.style.background = c[i % 5]; d.style.setProperty('--x', Math.cos(a) * r + 'px'); d.style.setProperty('--y', (Math.sin(a) * r - 40) + 'px'); d.style.setProperty('--r', (Math.random() * 720 - 360) + 'deg'); d.style.animationDelay = (.55 + Math.random() * .2) + 's'; document.body.appendChild(d); setTimeout(() => d.remove(), 2600); } }
const err = m => `<div class="err">${ic('x', 18)}${esc(m)}</div>`;
const field = (icon, attrs) => `<div class="field">${ic(icon, 18)}<input ${attrs}></div>`;
async function busy(btn, fn) { btn.classList.add('loading'); try { return await fn(); } finally { btn.classList.remove('loading'); } }

// ---------- অথ ----------
function authPage(kind, e, presetEmail) {
  const reg = kind === 'register';
  document.title = (reg ? t('রেজিস্টার', 'Register') : t('লগইন', 'Log in')) + ' — ' + SITE;
  page(`<main class="wrap"><div class="card"><div class="auth-ic">${ic(reg ? 'user' : 'lock', 26)}</div><h1>${reg ? t('অ্যাকাউন্ট খুলুন', 'Create an account') : t('স্বাগতম', 'Welcome back')}</h1>
<p class="muted">${reg ? t('৩ দিনের ফ্রি ট্রায়াল — সব সুবিধা ফ্রি', '3-day free trial — all features free') : t('আপনার অ্যাকাউন্টে লগইন করুন', 'Log in to your account')}</p>${e ? err(e) : ''}
<form id="f">${reg ? field('user', `name="name" placeholder="${t('আপনার নাম / ব্যবসার নাম', 'Your name / business name')}" required`) : ''}${field('mail', `name="email" type="email" placeholder="${t('ইমেইল', 'Email')}" value="${esc(presetEmail || '')}" required`)}
${reg ? field('phone', `name="phone" placeholder="${t('মোবাইল নম্বর (01XXXXXXXXX)', 'Mobile number (01XXXXXXXXX)')}" inputmode="numeric" required`) : ''}
${field('lock', `name="pass" type="password" placeholder="${reg ? t('পাসওয়ার্ড (কমপক্ষে ৮ অক্ষর)', 'Password (at least 8 characters)') : t('পাসওয়ার্ড', 'Password')}" required`)}
${reg ? field('lock', `name="pass2" type="password" placeholder="${t('পাসওয়ার্ড আবার দিন', 'Confirm password')}" required`) + `<label style="display:flex;gap:8px;align-items:flex-start;margin:10px 0;font-size:14px"><input type="checkbox" name="terms" required style="margin-top:3px"><span>${t('আমি', 'I accept the')} <a href="terms.html" target="_blank">${t('শর্তাবলি', 'Terms')}</a> ${t('ও', 'and')} <a href="privacy.html" target="_blank">${t('গোপনীয়তা নীতি', 'Privacy Policy')}</a> ${t('মেনে নিচ্ছি', '')}</span></label>` : ''}
<button type="submit">${reg ? t('রেজিস্টার', 'Register') : t('লগইন', 'Log in')} ${ic('arrow', 18)}</button></form>
<p class="muted center" style="margin-top:10px"><a href="index.html">${ic('back', 14)} ${t('ওয়েবসাইটে ফিরুন', 'Back to website')}</a></p><p class="muted center" style="margin-top:16px">${reg ? t('আগে থেকে অ্যাকাউন্ট আছে?', 'Already have an account?') + ` <a href="#/login">${t('লগইন', 'Log in')}</a>` : `<a href="#/register">${t('নতুন অ্যাকাউন্ট খুলুন', 'Create a new account')}</a> · <a href="#/forgot">${t('পাসওয়ার্ড ভুলে গেছেন?', 'Forgot password?')}</a>`}</p></div></main>`);
  $('#f').onsubmit = async ev => {
    ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target)), b = ev.target.querySelector('button');
    if (reg && f.pass !== f.pass2) return authPage(kind, t('দুটি পাসওয়ার্ড মিলছে না', 'Passwords do not match'), f.email);
    try {
      const r = await busy(b, () => api(reg ? '/api/register' : '/api/login', { body: f }));
      if (reg && r.needsVerification) { sessionStorage.setItem('verifyEmail', f.email); location.hash = '#/verify'; return; }
      localStorage.setItem('tok', r.token); if (r.apiKey) sessionStorage.setItem('newApiKey', r.apiKey); location.hash = '#/dashboard';
    } catch (x) { if (x.code === 'EMAIL_NOT_VERIFIED') { sessionStorage.setItem('verifyEmail', f.email); location.hash = '#/verify'; return; } authPage(kind, x.message, f.email); }
  };
}
function verifyPage(e, msg) {
  document.title = t('ইমেইল যাচাই', 'Verify email') + ' — ' + SITE;
  const email = sessionStorage.getItem('verifyEmail') || '';
  page(`<main class="wrap"><div class="card"><div class="auth-ic">${ic('mail', 26)}</div><h1>${t('ইমেইল যাচাই করুন', 'Verify your email')}</h1>
<p class="muted">${t('আপনার ইমেইলে ৬ সংখ্যার কোড পাঠানো হয়েছে। কোডটি এখানে দিন।', 'A 6-digit code was sent to your email. Enter it here.')}</p>${e ? err(e) : ''}${msg ? `<div class="ok-msg">${ic('check', 18)}<span>${esc(msg)}</span></div>` : ''}
<form id="f">${field('mail', `name="email" type="email" placeholder="Email" value="${esc(email)}" required`)}${field('key', `name="code" placeholder="${t('৬ সংখ্যার কোড', '6-digit code')}" inputmode="numeric" maxlength="6" required`)}
<button type="submit">${t('যাচাই করুন', 'Verify')} ${ic('arrow', 18)}</button></form>
<p class="muted center" style="margin-top:14px"><a href="#" id="resend">${t('কোড আবার পাঠান', 'Resend code')}</a> · <a href="#/login">${t('লগইন', 'Log in')}</a></p></div></main>`);
  $('#f').onsubmit = async ev => { ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target));
    try { const r = await busy(ev.target.querySelector('button'), () => api('/api/verify', { body: f })); localStorage.setItem('tok', r.token); if (r.apiKey) sessionStorage.setItem('newApiKey', r.apiKey); location.hash = '#/dashboard'; }
    catch (x) { verifyPage(x.message); } };
  $('#resend').onclick = async ev => { ev.preventDefault(); try { await api('/api/resend-code', { body: { email: document.querySelector('[name=email]').value } }); verifyPage('', t('নতুন কোড পাঠানো হয়েছে', 'A new code has been sent')); } catch (x) { verifyPage(x.message); } };
}
function forgotPage(e, msg) {
  document.title = t('পাসওয়ার্ড রিসেট', 'Reset password') + ' — ' + SITE;
  page(`<main class="wrap"><div class="card"><div class="auth-ic">${ic('key', 26)}</div><h1>${t('পাসওয়ার্ড ভুলে গেছেন?', 'Forgot password?')}</h1>
<p class="muted">${t('ইমেইল দিন। ইমেইল সেটআপ থাকলে রিসেট লিংক ইমেইলে যাবে; না থাকলে সাইট অ্যাডমিনের কাছ থেকে রিসেট লিংক নিতে হবে।', 'Enter your email. If email is set up, the reset link will be emailed; otherwise ask the site admin for the reset link.')}</p>${e ? err(e) : ''}${msg ? `<div class="ok-msg">${ic('check', 18)}<span>${esc(msg)}</span></div>` : ''}
<form id="f">${field('mail', 'name="email" type="email" placeholder="Email" required')}<button type="submit">${t('রিসেট লিংক পাঠান', 'Send reset link')}</button></form>
<p class="muted center" style="margin-top:14px"><a href="#/login">${t('লগইনে ফিরুন', 'Back to log in')}</a></p></div></main>`);
  $('#f').onsubmit = async ev => { ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target));
    try { const r = await busy(ev.target.querySelector('button'), () => api('/api/forgot', { body: f })); forgotPage('', LANG === 'en' ? r.message : (r.message_bn || r.message)); } catch (x) { forgotPage(x.message); } };
}
function resetPage(token, email, e) {
  document.title = t('নতুন পাসওয়ার্ড', 'New password') + ' — ' + SITE;
  page(`<main class="wrap"><div class="card"><div class="auth-ic">${ic('lock', 26)}</div><h1>${t('নতুন পাসওয়ার্ড দিন', 'Set a new password')}</h1>${e ? err(e) : ''}
<form id="f">${field('mail', `name="email" type="email" placeholder="Email" value="${esc(email || '')}" required`)}${field('lock', `name="pass" type="password" placeholder="${t('নতুন পাসওয়ার্ড (কমপক্ষে ৮ অক্ষর)', 'New password (at least 8 characters)')}" required`)}${field('lock', `name="pass2" type="password" placeholder="${t('পাসওয়ার্ড আবার দিন', 'Confirm password')}" required`)}
<button type="submit">${t('পাসওয়ার্ড বদলান', 'Change password')}</button></form></div></main>`);
  $('#f').onsubmit = async ev => { ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target)); f.token = token;
    if (f.pass !== f.pass2) return resetPage(token, f.email, t('দুটি পাসওয়ার্ড মিলছে না', 'Passwords do not match'));
    try { await busy(ev.target.querySelector('button'), () => api('/api/reset', { body: f })); toast(t('পাসওয়ার্ড বদল হয়েছে, লগইন করুন', 'Password changed, please log in')); location.hash = '#/login'; } catch (x) { resetPage(token, f.email, x.message); } };
}

function gallery(sel, next) {
  const multi = sel.length > 1, names = CZ.NAMES();
  return CZ.IDS.map((id, i) => { const on = sel.includes(id);
    return `<div class="dc${on ? ' sel' : ''}" data-d="${id}" style="--i:${i}"><span class="tickb">${on && multi ? bn(sel.indexOf(id) + 1) : ic('check', 14)}</span>${multi && on && id === next ? `<span class="nxt">${t('পরেরটি', 'Next')}</span>` : ''}${CZ.thumbHtml(id)}<div class="dn">${bn(i + 1)}. ${names[id]}</div><button type="button" class="small ghost" data-pv="${id}">${t('দেখুন', 'Preview')}</button></div>`; }).join('');
}
// ---------- ড্যাশবোর্ড ----------
async function dashboard(section) {
  section = USER_MENU.some(x => x[0] === section) ? section : 'overview';
  let d; try { d = await api('/api/me'); } catch (x) { if (x.status === 401) { localStorage.removeItem('tok'); location.hash = '#/login'; return; } throw x; }
  const base = API || location.origin;
  const BK = d.settings.bank || d.settings.bankWallet || {};
  const dev = d.devices.map((v, i) => `<div class="dev" style="--i:${i}"><div class="dh"><b>${esc(v.name)}</b>${v.online ? `<span class="badge green">${ic('check', 13)}${t('সংযুক্ত', 'Connected')}</span>` : `<span class="badge gray">${ic('x', 13)}${t('সংযুক্ত নয়', 'Not connected')}</span>`}<span class="muted" style="font-size:12px">${t('শেষ দেখা:', 'Last seen:')} ${v.lastSeen ? esc(new Date(v.lastSeen).toLocaleString()) : t('কখনো নয়', 'never')}</span></div>
<div class="keyrow"><code>${esc(v.apiKeyMasked || 'dk_••••••••')}</code><button type="button" class="small ghost" data-pair="${esc(v.id)}">${t('Pairing code', 'Pairing code')}</button><button class="small red" data-deldev="${esc(v.id)}" style="padding:10px 12px">${ic('trash', 16)}</button></div><div class="muted" id="pair-${esc(v.id)}"></div></div>`).join('') || `<p class="muted center" style="padding:16px 0 4px">${t('এখনও কোনো ডিভাইস যোগ করা হয়নি', 'No device has been added yet')}</p>`;
  const rows = d.payments.map((p, i) => `<tr style="--i:${i}"><td><a href="#/c/${esc(p.ref)}">${esc(p.ref)}</a>${p.note ? `<div class="muted" style="font-size:12px">${esc(p.note)}</div>` : ''}</td><td>৳ ${fmt(p.amount)}</td><td>${esc(d.methods[p.method] || '—')}</td><td>${badge(p.status)}</td><td><div class="acts"><button type="button" class="small ghost" data-copy="${esc(p.checkoutUrl || '')}">${ic('copy', 15)}${t('লিংক', 'Link')}</button><button type="button" class="small ghost" data-detail="${esc(p.ref)}">${t('বিস্তারিত', 'Details')}</button><a class="small ghost" style="text-decoration:none" target="_blank" href="https://wa.me/?text=${encodeURIComponent(p.checkoutUrl || '')}">WhatsApp</a>${p.status === 'verifying' ? `<button class="small green" data-act2="paid" data-ref="${esc(p.ref)}">${ic('check', 15)}</button><button class="small red" data-act2="failed" data-ref="${esc(p.ref)}">${ic('x', 15)}</button>` : ''}</div></td></tr>`).join('');
  page(`<main class="wrap wide" data-sec="${section}"><div class="store-bar"><span class="muted" style="font-weight:600">${ic('layers', 16)} ${t('দোকান:', 'Store:')}</span><select id="store-switch" aria-label="${t('দোকান বাছুন', 'Choose store')}"><option value="">${t('প্রধান দোকান', 'Main store')}</option></select></div><div class="sec sec-overview" style="padding:0 4px"><h1>${t('হ্যালো,', 'Hello,')} ${esc(d.user.name)}</h1><p class="muted">${t('আপনার পেমেন্টের সারসংক্ষেপ', 'Your payments at a glance')}</p></div>
<div class="stats sec sec-overview"><div class="stat" style="--i:1"><div class="i g">${ic('trend', 20)}</div><b>৳ ${Math.round(d.stats.paid)}</b><span>${t('মোট সফল', 'Total successful')}</span></div>
<div class="stat" style="--i:2"><div class="i a">${ic('clock', 20)}</div><b>${d.stats.pending}</b><span>${t('যাচাইয়ের অপেক্ষায়', 'Awaiting verification')}</span></div>
<div class="stat" style="--i:3"><div class="i b">${ic('list', 20)}</div><b>${d.stats.total}</b><span>${t('মোট পেমেন্ট', 'Total payments')}</span></div></div>
${(LANG === 'en' ? d.announcementEn : d.announcement) || d.announcement ? `<div class="card sec sec-overview" style="border:1.5px solid #c7d2fe;background:#eef2ff"><b>${ic('bell', 16)} ${esc((LANG === 'en' ? d.announcementEn : d.announcement) || d.announcement)}</b></div>` : ''}
${(d.alerts || []).length ? `<div class="card sec sec-overview" style="border:1.5px solid #fde68a;background:#fffbeb">${d.alerts.map(a => `<div>${ic('clock', 15)} ${esc(LANG === 'en' ? a.title : a.titleBn)}</div>`).join('')}</div>` : ''}
<div class="card sec sec-overview"><h2>${ic('chart', 18)}${t('গত ১৪ দিনের সফল পেমেন্ট', 'Successful payments, last 14 days')}</h2>${chartSvg((d.chart || {}).days)}
${Object.keys((d.chart || {}).byMethod || {}).length ? `<p class="muted">${t('মাধ্যম অনুযায়ী মোট:', 'By method:')} ${Object.entries(d.chart.byMethod).map(([k, v]) => esc(d.methods[k] || k) + ' ৳' + fmt(v)).join(' · ')}</p>` : ''}</div>
${(() => { const pl = d.plan || {}; const days = Math.max(0, Math.ceil(((pl.expires || 0) - Date.now()) / 864e5)); return pl.active ? `<div class="card sec sec-overview sec-billing" style="border:1.5px solid #bbf7d0"><b>${esc(pl.label)}</b> — ${pl.trial ? t('ফ্রি ট্রায়াল, আর ', 'Free trial, ') + bn(days) + t(' দিন বাকি। ট্রায়াল শেষে প্ল্যান না নিলে নতুন পেমেন্ট লিংক তৈরি বন্ধ হবে।', ' day(s) left. After the trial, new payment links stop unless you choose a plan.') : t('আর ', '') + bn(days) + t(' দিন বাকি', ' day(s) left')}</div>` : `<div class="card sec sec-overview sec-billing" style="border:1.5px solid #fecaca"><b>${t('ট্রায়াল/প্ল্যান শেষ', 'Trial/plan ended')}</b> — ${t('নতুন পেমেন্ট লিংক তৈরি করতে নিচের Billing থেকে প্ল্যান বাছুন।', 'Choose a plan in Billing below to create new payment links.')}</div>`; })()}
<div class="card sec sec-overview sec-new"><h2>${ic('plus', 18)}${t('নতুন পেমেন্ট', 'New payment')}</h2><form id="np">${field('wallet', `name="amount" type="number" step="0.01" min="1" max="500000" placeholder="${t('পরিমাণ (৳) — ১ থেকে ৫,০০,০০০', 'Amount (৳) — 1 to 500,000')}" required`)}<div id="np-err"></div>${field('list', `name="note" placeholder="${t('নোট (ঐচ্ছিক)', 'Note (optional)')}"`)}<button type="submit">${t('চেকআউটে যান', 'Go to checkout')} ${ic('arrow', 18)}</button></form></div>
<div class="card sec sec-design" id="dz"><h2>${ic('settings', 18)}${t('কনফার্ম পেজের ডিজাইন', 'Confirmation page design')}</h2><p class="muted">${t('আপনার গ্রাহকরা পেমেন্ট সফল হলে কোন ডিজাইন দেখবে তা বেছে নিন। একটি বাছলে সবসময় সেটিই আসবে। একাধিক বাছলে প্রতিটি পেমেন্টে একটার পর একটা ঘুরে ঘুরে আসবে। বাছাই সঙ্গে সঙ্গে সেভ হয়।', 'Choose which design your customers see after a successful payment. Pick one and it is always used. Pick several and they rotate, one per payment, in order. Your choice saves instantly.')}</p>
<div class="dtools"><span class="badge blue" id="dcount"></span><button type="button" class="small ghost" id="dall">${ic('check', 15)}${t('সব বাছুন', 'Select all')}</button><button type="button" class="small ghost" id="done1">${t('শুধু একটি রাখুন', 'Keep only one')}</button></div><p class="muted" id="dmode" style="margin:8px 0 0"></p>
<div class="dgal" id="gal">${gallery(d.user.designs, d.user.nextDesign)}</div></div>
<div class="card sec sec-device" id="dev"><h2>${ic('phone', 18)}${t('SMS ডিভাইস (অটো ম্যাচ)', 'SMS device (auto match)')}</h2>
<p class="muted">${t('যে ফোনে টাকার SMS আসে সেটি এখানে যোগ করুন। ডিভাইসের নাম দিয়ে "যোগ করুন" চাপলে একটি API key পাবেন। SMS অ্যাপে নিচের সাইট URL ও সেই key বসালে অ্যাপে "সংযুক্ত" দেখাবে। key ভুল হলে "সংযুক্ত নয়" দেখাবে।', 'Add the phone that receives your payment SMS. Enter a device name and press "Add device" to get an API key. Enter the site URL below and that key in the SMS app and it will show "Connected". If the key is wrong it will show "Not connected".')}</p>
<div class="appbox"><div class="ai"><img src="assets/app/icon.png" alt="Pay SMS"></div><div class="at"><b>${t('Pay SMS অ্যাপ', 'Pay SMS app')}</b><span>Android</span></div><a class="btn" href="${esc(window.PG_APK || 'assets/app/pay-sms.apk')}" download="Pay-SMS.apk">${ic('download', 18)}${t('ডাউনলোড', 'Download')}</a></div>
<ol class="howto small-how"><li style="--i:0"><span class="n">${bn(1)}</span><span class="t">${t('ডাউনলোড হলে ফাইলটি খুলুন (Pay-SMS.apk)।', 'When the download finishes, open the file (Pay-SMS.apk).')}</span></li>
<li style="--i:1"><span class="n">${bn(2)}</span><span class="t">${t('ফোন "অজানা উৎস থেকে ইনস্টল" অনুমতি চাইলে অনুমতি দিন, তারপর "ইনস্টল" চাপুন। Google Play Protect আটকালে Play Store > Play Protect > সেটিংস থেকে "Scan apps with Play Protect" সাময়িক বন্ধ করে আবার চেষ্টা করুন।', 'If your phone asks for "install from unknown sources" permission, allow it, then tap "Install". If Google Play Protect blocks it, temporarily turn off "Scan apps with Play Protect" in Play Store > Play Protect > Settings and try again.')}</span></li>
<li style="--i:2"><span class="n">${bn(3)}</span><span class="t">${t('অ্যাপ খুলে SMS-এর অনুমতি দিন।', 'Open the app and allow SMS permission.')}</span></li>
<li style="--i:3"><span class="n">${bn(4)}</span><span class="t">${t('নিচের সাইট URL ও ডিভাইসের API key অ্যাপে বসিয়ে "সংযুক্ত করুন" চাপুন।', 'Enter the site URL and the device API key below in the app and tap "Connect".')}</span></li></ol>
<p class="muted" style="margin-bottom:4px">${t('সাইট URL (অ্যাপে বসান)', 'Site URL (enter in the app)')}</p><div class="keyrow"><code>${esc(base)}</code><button type="button" class="copy" data-copy="${esc(base)}">${ic('copy', 16)}${t('কপি', 'Copy')}</button></div>
<form id="nd" style="margin-top:14px">${field('phone', `name="name" placeholder="${t('ডিভাইসের নাম (যেমন: আমার Redmi)', 'Device name (e.g. My Redmi)')}" maxlength="40" required`)}<button type="submit">${ic('plus', 18)}${t('ডিভাইস যোগ করুন', 'Add device')}</button></form>${dev}</div>
<div class="card sec sec-api"><h2>${ic('code', 18)}${t('আপনার পেমেন্ট API', 'Your payment API')}</h2><p class="muted">API Key ${t('(নিরাপত্তার জন্য লুকানো; নতুন key একবারই দেখা যায়)', '(masked for safety; a new key is shown only once)')}</p>
<div class="keyrow"><code id="apikey-view">${esc(d.user.apiKeyMasked || t('কোনো key নেই', 'No key'))}</code></div>
<div id="newkey"></div>
<form id="keyform" style="margin-top:12px">${field('lock', `name="pass" type="password" placeholder="${t('নিশ্চিত করতে পাসওয়ার্ড দিন', 'Enter password to confirm')}" required`)}
<div style="display:flex;gap:8px;flex-wrap:wrap"><button type="submit" class="small">${t('নতুন API key তৈরি করুন', 'Regenerate API key')}</button><button type="button" class="small red" id="revoke-key">${t('Key বাতিল করুন', 'Revoke key')}</button></div></form>
<p class="muted">${t('API ব্যবহার:', 'API usage:')} <b>${bn(d.user.apiCalls || 0)}</b> ${t('বার', 'calls')} · ${t('শেষ ব্যবহার:', 'Last used:')} ${d.user.apiLastUsed ? esc(new Date(d.user.apiLastUsed).toLocaleString()) : t('কখনো নয়', 'never')}</p>
<div class="set-sec"><div class="set-sec-head"><h3>${ic('zap', 17)}Webhook</h3><p>${t('পেমেন্ট সফল/ব্যর্থ হলে এই URL-এ খবর যাবে (X-Signature সহ)। টেস্ট করে দেখুন এবং পাঠানোর লগ দেখুন।', 'Payment results are sent to this URL (with X-Signature). Test it and check the delivery log.')}</p></div>
<form id="whform">${field('link', `name="webhookUrl" placeholder="https://your-site.com/webhook" value="${esc(d.settings.webhookUrl || '')}" inputmode="url"`)}
<div style="display:flex;gap:8px;flex-wrap:wrap"><button type="submit" class="small">${t('Webhook URL সেভ করুন', 'Save webhook URL')}</button><button type="button" class="small ghost" id="wh-test">${t('টেস্ট পাঠান', 'Send test')}</button></div></form>
<div id="wh-msg"></div>
${(d.webhookLog || []).length ? `<div class="tw" style="margin-top:12px"><table><thead><tr><th>Ref</th><th>Event</th><th>${t('অবস্থা', 'Status')}</th><th>${t('সময়', 'Time')}</th></tr></thead><tbody>${d.webhookLog.map(w => `<tr><td>${esc(w.ref)}</td><td>${esc(w.event)}</td><td>${w.ok ? `<span class="badge green">${bn(w.status)}</span>` : `<span class="badge red">${bn(w.status || 0)} ${esc(w.err || '')}</span>`}</td><td>${esc(new Date(w.at).toLocaleString())}</td></tr>`).join('')}</tbody></table></div>` : `<p class="muted">${t('এখনো কোনো webhook পাঠানো হয়নি', 'No webhook sent yet')}</p>`}</div>
<p class="muted" style="margin-top:14px">${t('পেমেন্ট তৈরি:', 'Create payment:')} <code>POST ${esc(base)}/api/create</code><br>(Header <code>X-API-Key</code>, Body <code>amount</code>, <code>callback_url</code>)</p><p class="muted">${t('স্ট্যাটাস:', 'Status:')} <code>GET ${esc(base)}/api/status?ref=REF</code></p></div>
<div class="card sec sec-settings settings-card" id="settings"><div class="set-head"><div class="set-head-ic">${ic('settings', 22)}</div><div><h2>${t('সেটিংস — ওয়ালেট নম্বর ও প্রোফাইল', 'Settings — wallet numbers & profile')}</h2>
<p class="muted">${t('গ্রাহক টাকা পাঠাবে আপনার এই নম্বরগুলোতে। যে মাধ্যমের নম্বর দেবেন না, গ্রাহক সেটি বাছতে পারবে না।', 'Customers will send money to these numbers. A method without a number cannot be chosen at checkout.')}</p></div></div>
<form id="setform" novalidate>
<div class="set-sec"><div class="set-sec-head"><h3>${ic('user', 17)}${t('প্রোফাইল', 'Profile')}</h3><p>${t('ব্যবসার নাম গ্রাহকের চেকআউট পেজে দেখা যাবে।', 'Your business name appears on the customer checkout page.')}</p></div>
<div class="set-grid2"><div><label class="lb">${t('ব্যবসার নাম', 'Business name')}</label>${field('user', `name="businessName" placeholder="${t('ব্যবসার নাম (চেকআউটে দেখাবে)', 'Business name (shown at checkout)')}" value="${esc(d.settings.businessName || '')}"`)}</div>
<div><label class="lb">${t('আপনার মোবাইল নম্বর', 'Your mobile number')}</label>${field('phone', `name="phone" placeholder="01XXXXXXXXX" value="${esc(d.settings.phone || '')}" inputmode="numeric" autocomplete="tel"`)}</div></div></div>
<div class="set-sec"><div class="set-sec-head"><h3>${ic('wallet', 17)}${t('ওয়ালেট নম্বর', 'Wallet numbers')}</h3><p>${t('প্রতিটি মাধ্যমের ধরন বাছুন: Personal = Send Money, Merchant = Payment, Agent = Cash In, Bangla QR = একটাই QR সব MFS-এ (নম্বর লাগবে না)। নম্বর ১১ সংখ্যার (01 দিয়ে শুরু); ফাঁকা রাখলে সেই মাধ্যম চেকআউটে আসবে না।', 'Choose each method type: Personal = Send Money, Merchant = Payment, Agent = Cash In, Bangla QR = one QR for all MFS (no number needed). Numbers are 11 digits starting with 01; leave blank to hide that method.')}</p></div>
${['bkash', 'nagad', 'rocket', 'upay', 'tap', 'okwallet'].map(k => { const w = (d.settings.wallets || {})[k] || {}; const nm = { bkash: 'bKash', nagad: 'Nagad', rocket: 'Rocket', upay: 'Upay', tap: 'Tap', okwallet: 'OK Wallet' }[k]; return `<div class="wallet-row"><span class="wallet-chip"><img src="assets/logos/${k}.png" alt="${nm}" onerror="this.remove()"><b>${nm}</b></span><div class="field wallet-num">${ic('phone', 18)}<input name="w_${k}" data-wallet="${nm}" placeholder="01XXXXXXXXX" value="${esc(w.number || '')}" inputmode="numeric" autocomplete="off" maxlength="14"></div><select name="t_${k}" class="wallet-type" aria-label="${nm} ${t('ধরন', 'type')}">${MTYPES.map(x => `<option value="${x}" ${(w.type || 'Personal') === x ? 'selected' : ''}>${typeLabel(x)}</option>`).join('')}</select></div>`; }).join('')}
<p class="set-hint" id="wallet-hint">${ic('shield', 14)}${t('নম্বর যাচাই করে বসান — ভুল নম্বরে গ্রাহকের টাকা অন্যের কাছে চলে যেতে পারে।', 'Double-check each number — a wrong number can send customer money to someone else.')}</p>
</div>
<div class="set-sec"><div class="set-sec-head"><h3>${ic('bank', 17)}${t('ব্যাংক অ্যাকাউন্ট', 'Bank account')}</h3><p>${t('ব্যাংক মাধ্যমে পেমেন্ট নিলে এই তথ্য গ্রাহকের চেকআউটে দেখাবে। ফাঁকা রাখলে দেখাবে না।', 'Shown at checkout for bank payments. Leave blank to hide.')}</p></div>
<div class="set-grid2">
<div><label class="lb">${t('ব্যাংকের নাম', 'Bank name')}</label>${field('bank', `name="bankName" placeholder="${t('যেমন: Dutch-Bangla Bank', 'e.g. Dutch-Bangla Bank')}" value="${esc(BK.bankName || d.settings.bankName || '')}"`)}</div>
<div><label class="lb">${t('অ্যাকাউন্ট নম্বর', 'Account number')}</label>${field('card', `name="bankAccountNumber" placeholder="${t('অ্যাকাউন্ট নম্বর', 'Account number')}" value="${esc(BK.accountNumber || d.settings.bankAccountNumber || '')}" inputmode="numeric" autocomplete="off"`)}</div>
<div><label class="lb">${t('শাখা', 'Branch')}</label>${field('pin', `name="bankBranch" placeholder="${t('শাখার নাম', 'Branch name')}" value="${esc(BK.branch || d.settings.bankBranch || '')}"`)}</div>
<div><label class="lb">${t('অ্যাকাউন্টের নাম', 'Account name')}</label>${field('user', `name="bankAccountName" placeholder="${t('অ্যাকাউন্টধারীর নাম', 'Account holder name')}" value="${esc(BK.accountName || d.settings.bankAccountName || '')}"`)}</div></div></div>
<div class="set-sec"><div class="set-sec-head"><h3>${ic('link', 17)}${t('পেমেন্ট লিংক', 'Payment link')}</h3><p>${t('আপনার নিজের পেমেন্ট পেজের লিংক থাকলে এখানে বসান (ঐচ্ছিক)।', 'Add your own payment page link if you have one (optional).')}</p></div>
<label class="lb">${t('আপনার পেমেন্ট লিংক (ঐচ্ছিক)', 'Your payment link (optional)')}</label>${field('list', `name="paymentLink" placeholder="https://..." value="${esc(d.settings.paymentLink || '')}" inputmode="url"`)}</div>
<div class="set-sec"><div class="set-sec-head"><h3>${ic('mail', 17)}${t('SMS প্রেরক — নাম ও নম্বর', 'SMS senders — name & number')}</h3>
<p>${t('মোবাইল ব্যাংকিং মাধ্যমগুলো masking নামে SMS পাঠায় (যেমন bKash, Nagad)। কিছু ব্যাংক আবার নম্বর থেকে SMS পাঠায়। তাই প্রেরকের নাম এবং/অথবা নম্বর বসান — যেকোনো একটি মিললেই SMS গ্রহণ করা হবে। কিছু না বসালে সব SMS গ্রহণ করা হবে।', 'Mobile banking services send SMS from a masking name (such as bKash or Nagad). Some banks send from a number instead. Add the sender name and/or number — a match on either one accepts the SMS. Leave empty to accept all SMS.')}</p></div>
<div class="sender-chips"><span>${t('এক চাপে যোগ করুন:', 'Quick add:')}</span>${['bKash', 'Nagad', 'Rocket', 'Upay', 'Tap', 'OK Wallet'].map(n => `<button type="button" class="chip" data-chip="${n}">${ic('plus', 13)}${n}</button>`).join('')}</div>
<div class="sender-head"><span>${t('প্রেরকের নাম (masking)', 'Sender name (masking)')}</span><span>${t('প্রেরকের নম্বর (ঐচ্ছিক)', 'Sender number (optional)')}</span><span></span></div>
<div id="sender-list"></div>
<p class="set-empty" id="sender-empty">${t('এখনো কোনো প্রেরক যোগ করা হয়নি — সব SMS গ্রহণ করা হবে।', 'No sender added yet — all SMS will be accepted.')}</p>
<button type="button" class="small ghost sender-add" id="sender-add">${ic('plus', 16)}${t('প্রেরক যোগ করুন', 'Add sender')}</button>
<div class="webhook-row"><div><span class="lb" style="margin-top:0">SMS webhook</span><code>POST ${esc(base)}/api/sms/webhook</code><div class="muted" style="font-size:12.5px">Header <code>X-Device-Key</code> ${t('অথবা', 'or')} pairingCode</div></div><button type="button" class="copy" data-copy="${esc(base)}/api/sms/webhook">${ic('copy', 16)}${t('কপি', 'Copy')}</button></div>
</div>
<div class="set-sec"><div class="set-sec-head"><h3>${ic('qr', 17)}${t('আমার Bangla QR ও ব্র্যান্ডিং', 'My Bangla QR & branding')}</h3>
<p>${t('নিজের Bangla QR ছবি আপলোড করলে Bangla QR ধরনের সব মাধ্যমে এই একটাই QR দেখাবে। না দিলে অ্যাডমিনের গ্লোবাল Bangla QR ব্যবহার হবে। লোগো ও রঙ চেকআউট পেজে দেখাবে।', 'Upload your own Bangla QR image and this single QR is used for every Bangla QR method. If empty, the admin global Bangla QR is used. Logo and colour appear on checkout.')}</p></div>
<label class="lb">Bangla QR ${t('ছবি (PNG/JPG/WEBP, সর্বোচ্চ ১.৮ MB)', 'image (PNG/JPG/WEBP, max 1.8 MB)')}</label>
${d.settings.banglaQr ? `<div class="qrprev"><img src="${esc(asset(d.settings.banglaQr))}" alt="Bangla QR"><label class="sw" style="margin:0"><input type="checkbox" name="delBanglaQr"><s></s>${t('মুছুন', 'Remove')}</label></div>` : `<p class="muted">${t('নিজের QR দেওয়া নেই — গ্লোবাল QR চলবে (অ্যাডমিন আপলোড করে থাকলে)।', 'No own QR — the global QR will be used (if the admin uploaded one).')}</p>`}
<input type="file" name="banglaQr" accept="image/png,image/jpeg,image/webp">
<div class="set-grid2" style="margin-top:12px"><div><label class="lb">${t('ব্যবসার লোগো', 'Business logo')}</label>
${d.settings.logo ? `<div class="qrprev"><img src="${esc(asset(d.settings.logo))}" alt=""><label class="sw" style="margin:0"><input type="checkbox" name="delLogo"><s></s>${t('মুছুন', 'Remove')}</label></div>` : ''}
<input type="file" name="logo" accept="image/png,image/jpeg,image/webp"></div>
<div><label class="lb">${t('চেকআউটের রঙ', 'Checkout colour')}</label><input type="color" name="brandColor" value="${esc(d.settings.brandColor || '#4f46e5')}" style="width:100%;height:48px;border:1.5px solid var(--line);border-radius:12px;background:#fff;padding:4px"></div></div></div>
<div class="save-bar"><span class="muted">${t('সব ঠিক থাকলে সেভ করুন', 'Save when everything looks right')}</span><button type="submit" id="set-save">${ic('check', 18)}${t('সেটিংস সেভ করুন', 'Save settings')}</button></div></form></div>
<div class="card sec sec-billing" id="billing"><h2>${ic('trend', 18)}${t('Billing — প্ল্যান', 'Billing — plans')}</h2>
<p class="muted">${t('বর্তমান:', 'Current:')} <b>${esc((d.plan || {}).label || '')}</b>${(d.plan || {}).planRequest ? ' · ' + t('অনুরোধ পাঠানো হয়েছে:', 'Requested:') + ' ' + esc(String(d.plan.planRequest).split('|')[0]) : ''}</p>
<div style="display:grid;gap:10px">${[['starter', 'Starter', (d.plan.plans.starter || {}).price || 499, t('মাসে ১০০টি লিংক, ১টি SMS ডিভাইস, API', '100 links/month, 1 SMS device, API')], ['pro', 'Pro', (d.plan.plans.pro || {}).price || 999, t('আনলিমিটেড লিংক, ৫টি SMS ডিভাইস, অগ্রাধিকার সাপোর্ট', 'Unlimited links, 5 SMS devices, priority support')], ['business', 'Business', (d.plan.plans.business || {}).price || 1499, t('আনলিমিটেড, ১০টি ডিভাইস, ডেডিকেটেড সাপোর্ট', 'Unlimited, 10 devices, dedicated support')]].map(x => `<div style="display:flex;justify-content:space-between;gap:10px;align-items:center;border:1.5px solid #e2e8f0;border-radius:14px;padding:14px"><div><b>${x[1]}</b> — ৳${fmt(x[2])}/${t('মাস', 'month')}<div class="muted">${x[3]}</div></div><button type="button" class="small" data-plan="${x[0]}">${t('এই প্ল্যান নিন', 'Choose')}</button></div>`).join('')}</div>
${(() => { const u = d.plan.usage || {}; const pct = u.linksLimit ? Math.min(100, Math.round(u.linksThisMonth / u.linksLimit * 100)) : 0; return `<div class="usage"><div class="muted">${t('এই মাসে লিংক:', 'Links this month:')} <b>${bn(u.linksThisMonth || 0)}${u.linksLimit ? ' / ' + bn(u.linksLimit) : ' (' + t('আনলিমিটেড', 'unlimited') + ')'}</b> · ${t('ডিভাইস:', 'Devices:')} <b>${bn(u.devices || 0)} / ${bn(u.devicesLimit || 0)}</b></div>${u.linksLimit ? `<div class="meter"><i style="width:${pct}%"></i></div>` : ''}</div>`; })()}
<p class="muted" style="margin-top:10px">${t('প্ল্যান বাছলে নির্দেশনা আসবে: bKash-এ টাকা পাঠিয়ে অ্যাডমিনকে জানালে অ্যাডমিন প্ল্যান চালু করে দেবেন।', 'Choose a plan for instructions: pay by bKash and tell the admin; the admin activates your plan.')}</p><div id="plan-msg"></div>
<div class="set-sec"><div class="set-sec-head"><h3>${ic('gift', 17)}${t('রেফারেল', 'Referral')}</h3><p>${t('আপনার রেফারেল কোড শেয়ার করুন — কেউ যোগ দিলে ফ্রি দিন পাবেন।', 'Share your referral code — earn free days when someone joins.')}</p></div><div id="referral-box"><p class="muted">${t('লোড হচ্ছে…', 'Loading…')}</p></div></div>
<div class="set-sec"><div class="set-sec-head"><h3>${ic('ticket', 17)}${t('কুপন কোড ব্যবহার করুন', 'Redeem a coupon')}</h3><p>${t('অ্যাডমিনের দেওয়া কুপন কোড থাকলে এখানে বসান।', 'Enter an admin coupon code if you have one.')}</p></div>
<form id="coupon-redeem" style="display:flex;gap:8px;flex-wrap:wrap"><div class="field" style="flex:1 1 200px;margin:0">${ic('ticket', 17)}<input name="code" placeholder="${t('কুপন কোড', 'Coupon code')}" required></div><button type="submit" class="small" style="padding:13px 20px">${t('ব্যবহার করুন', 'Redeem')}</button></form><div id="coupon-redeem-msg"></div></div></div>
<div class="card sec sec-account"><h2>${ic('lock', 18)}${t('অ্যাকাউন্ট ও নিরাপত্তা', 'Account & security')}</h2>
<form id="pwform">${field('lock', `name="current" type="password" placeholder="${t('বর্তমান পাসওয়ার্ড', 'Current password')}" required`)}${field('lock', `name="pass" type="password" placeholder="${t('নতুন পাসওয়ার্ড (কমপক্ষে ৮ অক্ষর)', 'New password (at least 8 characters)')}" required`)}${field('lock', `name="pass2" type="password" placeholder="${t('নতুন পাসওয়ার্ড আবার দিন', 'Confirm new password')}" required`)}
<button type="submit" class="small">${t('পাসওয়ার্ড বদলান', 'Change password')}</button></form>
<form id="delform" style="margin-top:16px">${field('lock', `name="pass" type="password" placeholder="${t('অ্যাকাউন্ট মুছতে পাসওয়ার্ড দিন', 'Password to delete account')}" required`)}
<button type="submit" class="small red">${t('অ্যাকাউন্ট মুছে ফেলুন', 'Delete my account')}</button></form></div>
<div class="card sec sec-notifications"><h2>${ic('bell', 18)}${t('নোটিফিকেশন', 'Notifications')}${d.unread ? ` <span class="badge amber">${bn(d.unread)} ${t('নতুন', 'new')}</span>` : ''}</h2>
${(d.notifications || []).map(n => `<div class="notif${n.read ? '' : ' unread'}"><b>${esc(LANG === 'en' ? n.title : n.titleBn)}</b><div class="muted">${esc(n.body || '')} · ${esc(new Date(n.at).toLocaleString())}</div></div>`).join('') || `<p class="muted">${t('কোনো নোটিফিকেশন নেই', 'No notifications')}</p>`}
<button type="button" class="small ghost" id="notif-read" style="margin-top:10px">${t('সব পড়া হয়েছে', 'Mark all read')}</button></div>
<div class="card sec sec-overview sec-links"><h2>${ic('list', 18)}${t('পেমেন্ট লিংক ও সাম্প্রতিক পেমেন্ট', 'Payment links & recent payments')}</h2>
<div class="filters"><div class="field">${ic('search', 17)}<input id="pay-q" placeholder="${t('Ref / নোট / নম্বর / Trx খুঁজুন', 'Search ref / note / number / Trx')}"></div>
<select id="pay-status" class="wallet-type"><option value="">${t('সব স্ট্যাটাস', 'All statuses')}</option>${['created','verifying','paid','failed','expired','cancelled'].map(x => `<option value="${x}">${x}</option>`).join('')}</select>
<select id="pay-method" class="wallet-type"><option value="">${t('সব মাধ্যম', 'All methods')}</option>${Object.entries(d.methods).map(([k, v]) => `<option value="${esc(k)}">${esc(v)}</option>`).join('')}</select>
<input type="date" id="pay-from" class="wallet-type" aria-label="${t('থেকে', 'From')}"><input type="date" id="pay-to" class="wallet-type" aria-label="${t('পর্যন্ত', 'To')}">
<button type="button" class="small ghost" id="pay-export">${ic('download', 15)}CSV</button></div>
<div class="tw"><table><thead><tr><th>Ref</th><th>৳</th><th>${t('মাধ্যম', 'Method')}</th><th>${t('স্ট্যাটাস', 'Status')}</th><th></th></tr></thead><tbody id="pay-rows">${rows}</tbody></table></div>
<div id="pay-detail"></div></div>
${['invoices', 'shop', 'coupons', 'refunds', 'customers', 'team', 'reminders', 'reports', 'stores'].map(x => `<div class="card sec sec-${x}" id="sec-${x}"><p class="muted center" style="padding:18px 0">${t('লোড হচ্ছে…', 'Loading…')}</p></div>`).join('')}
</main>`, { user: 1, menu: 'user', active: section });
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
  $('#np').onsubmit = async ev => { ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target));
    if (!f.amount) { $('#np-err').innerHTML = err(t('পরিমাণ দিন', 'Enter an amount')); return; }
    if (Number(f.amount) < 1 || Number(f.amount) > 500000) { $('#np-err').innerHTML = err(t('পরিমাণ ৳১ থেকে ৳৫,০০,০০০-এর মধ্যে হতে হবে', 'Amount must be between ৳1 and ৳500,000')); return; }
    const sid = localStorage.getItem('storeId'); if (sid) f.storeId = sid;
    try { const r = await busy(ev.target.querySelector('button'), () => api('/api/payments', { body: f })); location.hash = '#/c/' + r.ref; } catch (x) { $('#np-err').innerHTML = err(x.message); } };
  const showNewKey = k => { const el = $('#newkey'); if (el && k) el.innerHTML = `<div class="ok-msg">${ic('check', 18)}<span>${t('নতুন API key (একবারই দেখা যাবে, এখনই সেভ করুন):', 'New API key (shown once, save it now):')}</span></div><div class="keyrow"><code>${esc(k)}</code><button type="button" class="copy" data-copy="${esc(k)}">${ic('copy', 16)}${t('কপি', 'Copy')}</button></div>`; };
  showNewKey(sessionStorage.getItem('newApiKey')); sessionStorage.removeItem('newApiKey');
  $('#keyform').onsubmit = async ev => { ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target));
    try { const r = await busy(ev.target.querySelector('button'), () => api('/api/apikey/regenerate', { body: f })); showNewKey(r.apiKey); toast(t('নতুন API key তৈরি হয়েছে', 'New API key created')); } catch (x) { toast(x.message); } };
  $('#revoke-key').onclick = async () => { const pass = document.querySelector('#keyform [name=pass]').value;
    if (!confirm(t('API key বাতিল করলে পুরনো key আর চলবে না। নিশ্চিত?', 'Revoking stops the old key from working. Sure?'))) return;
    try { await api('/api/apikey/revoke', { body: { pass } }); dashboard(section); } catch (x) { toast(x.message); } };
  // SMS প্রেরকের তালিকা (masking নাম + নম্বর)
  const senderRow = (name, number) => `<div class="sender-row"><div class="field">${ic('mail', 17)}<input class="s-name" placeholder="${t('যেমন bKash / Nagad / ব্যাংকের নাম', 'e.g. bKash / Nagad / bank name')}" value="${esc(name || '')}" maxlength="40" autocomplete="off"></div><div class="field">${ic('phone', 17)}<input class="s-num" placeholder="${t('যেমন 16247 / 01XXXXXXXXX', 'e.g. 16247 / 01XXXXXXXXX')}" value="${esc(number || '')}" inputmode="numeric" maxlength="15" autocomplete="off"></div><button type="button" class="sender-del" aria-label="${t('মুছুন', 'Remove')}">${ic('trash', 17)}</button></div>`;
  const senderList = $('#sender-list');
  const paintSenders = () => { $('#sender-empty').style.display = senderList.children.length ? 'none' : 'block';
    $$('.sender-del').forEach(b => b.onclick = () => { b.closest('.sender-row').remove(); paintSenders(); }); };
  const addSender = (name, number) => { senderList.insertAdjacentHTML('beforeend', senderRow(name, number)); paintSenders();
    const rows = senderList.querySelectorAll('.sender-row'); const last = rows[rows.length - 1]; if (last) last.querySelector(name ? '.s-num' : '.s-name').focus(); };
  ((d.settings.smsSenders && d.settings.smsSenders.length) ? d.settings.smsSenders : (d.settings.smsNumbers || []).map(n => ({ name: '', number: n })))
    .forEach(x => senderList.insertAdjacentHTML('beforeend', senderRow(x.name, x.number)));
  paintSenders();
  $('#sender-add').onclick = () => addSender('', '');
  $$('[data-chip]').forEach(c => c.onclick = () => {
    const exists = $$('.s-name').some(i => i.value.trim().toLowerCase().replace(/[^a-z0-9]/g, '') === c.dataset.chip.toLowerCase().replace(/[^a-z0-9]/g, ''));
    if (exists) { toast(t('এই প্রেরক আগেই যোগ করা আছে', 'This sender is already added')); return; }
    addSender(c.dataset.chip, '');
  });
  $('#setform').onsubmit = async ev => { ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target)); const wallets = {};
    for (const k of ['bkash', 'nagad', 'rocket', 'upay', 'tap', 'okwallet']) {
      const input = ev.target.querySelector('[name="w_' + k + '"]'); const digits = String(f['w_' + k] || '').replace(/\D/g, '').replace(/^880(?=1)/, '');
      if (f['t_' + k] !== 'Bangla QR' && digits && !/^01[3-9]\d{8}$/.test(digits)) { toast(input.dataset.wallet + t(' নম্বরটি ১১ সংখ্যার হতে হবে (01 দিয়ে শুরু)', ' number must be 11 digits starting with 01')); input.focus(); return; }
      wallets[k] = { number: digits, type: f['t_' + k] || 'Personal', enabled: true };
    }
    const smsSenders = $$('.sender-row').map(r => ({ name: r.querySelector('.s-name').value.trim(), number: r.querySelector('.s-num').value.trim() })).filter(x => x.name || x.number);
    try { const fd2 = new FormData(ev.target);
      const bank = { bankName: f.bankName || '', accountNumber: f.bankAccountNumber || '', branch: f.bankBranch || '', accountName: f.bankAccountName || '' };
      const body = { businessName: f.businessName, phone: f.phone, paymentLink: f.paymentLink, smsSenders, wallets, bank, bankWallet: bank, bankName: bank.bankName, bankAccountNumber: bank.accountNumber, bankBranch: bank.branch, bankAccountName: bank.accountName, brandColor: f.brandColor || '', delBanglaQr: fd2.get('delBanglaQr') === 'on', delLogo: fd2.get('delLogo') === 'on' };
      const bq = fd2.get('banglaQr'), lg = fd2.get('logo');
      if (bq && bq.size) body.banglaQr = await fileData(bq);
      if (lg && lg.size) body.logo = await fileData(lg);
      await busy($('#set-save'), () => api('/api/settings', { body })); toast(t('সেটিংস সেভ হয়েছে', 'Settings saved')); dashboard('settings'); } catch (x) { toast(x.message); } };
  $$('[data-plan]').forEach(b => b.onclick = async () => { try { const r = await api('/api/plan/request', { body: { plan: b.dataset.plan } }); $('#plan-msg').innerHTML = `<div class="ok-msg">${ic('check', 18)}<span>${esc(r.message)}</span></div>`; } catch (x) { toast(x.message); } });
  $('#pwform').onsubmit = async ev => { ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target));
    if (f.pass !== f.pass2) return toast(t('দুটি পাসওয়ার্ড মিলছে না', 'Passwords do not match'));
    try { await busy(ev.target.querySelector('button'), () => api('/api/password', { body: f })); toast(t('পাসওয়ার্ড বদল হয়েছে', 'Password changed')); ev.target.reset(); } catch (x) { toast(x.message); } };
  $('#delform').onsubmit = async ev => { ev.preventDefault(); if (!confirm(t('অ্যাকাউন্ট মুছলে সব ডাটা চলে যাবে। নিশ্চিত?', 'Deleting removes all your data. Sure?'))) return;
    const f = Object.fromEntries(new FormData(ev.target));
    try { await api('/api/account/delete', { body: f }); localStorage.removeItem('tok'); location.hash = '#/register'; } catch (x) { toast(x.message); } };
  $$('[data-pair]').forEach(b => b.onclick = async () => { try { const r = await api('/api/devices/pair-code', { body: { id: b.dataset.pair } }); const el = $('#pair-' + b.dataset.pair); if (el) el.textContent = t('Pairing code (১০ মিনিট): ', 'Pairing code (10 min): ') + r.pairingCode + ' · Webhook: ' + r.webhook; } catch (x) { toast(x.message); } });
  $('#nd').onsubmit = async ev => { ev.preventDefault(); try { const r = await api('/api/devices', { body: Object.fromEntries(new FormData(ev.target)) }); alert(t('ডিভাইস key (একবারই দেখা যাবে, এখনই সেভ করুন):\n', 'Device key (shown once, save it now):\n') + r.apiKey); dashboard('device'); } catch (x) { toast(x.message); } };
  $$('[data-deldev]').forEach(b => b.onclick = async () => { if (confirm(t('এই ডিভাইসটি মুছে ফেলবেন?', 'Delete this device?'))) { await api('/api/devices/delete', { body: { id: b.dataset.deldev } }); dashboard(section); } });
  $$('[data-act2]').forEach(b => b.onclick = async () => { await api('/api/payments/act', { body: { ref: b.dataset.ref, act: b.dataset.act2 } }); dashboard(section); });
  const whf = $('#whform'); if (whf) whf.onsubmit = async ev => { ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target));
    try { await api('/api/settings', { body: { webhookUrl: f.webhookUrl } }); toast(t('Webhook URL সেভ হয়েছে', 'Webhook URL saved')); } catch (x) { toast(x.message); } };
  const wht = $('#wh-test'); if (wht) wht.onclick = async () => { const url = document.querySelector('#whform [name=webhookUrl]').value;
    try { const r = await api('/api/webhook/test', { body: { url } }); $('#wh-msg').innerHTML = `<div class="${r.ok ? 'ok-msg' : 'err'}" style="margin-top:10px">${ic(r.ok ? 'check' : 'x', 18)}<span>Webhook test: HTTP ${bn(r.status || 0)}</span></div>`; } catch (x) { toast(x.message); } };
  const nr = $('#notif-read'); if (nr) nr.onclick = async () => { await api('/api/notifications/read', { body: {} }); dashboard('notifications'); };
  const paintRows = list => { $('#pay-rows').innerHTML = list.map((p, i) => `<tr style="--i:${i}"><td><a href="#/c/${esc(p.ref)}">${esc(p.ref)}</a>${p.note ? `<div class="muted" style="font-size:12px">${esc(p.note)}</div>` : ''}</td><td>৳ ${fmt(p.amount)}</td><td>${esc(d.methods[p.method] || '—')}</td><td>${badge(p.status)}</td><td><div class="acts"><button type="button" class="small ghost" data-copy="${esc(p.checkoutUrl || '')}">${ic('copy', 15)}${t('লিংক', 'Link')}</button><button type="button" class="small ghost" data-detail="${esc(p.ref)}">${t('বিস্তারিত', 'Details')}</button></div></td></tr>`).join('') || `<tr><td colspan="5" class="muted center">${t('কোনো পেমেন্ট মিলল না', 'No payments match')}</td></tr>`;
    bindDetail(); };
  const applyFilters = () => { const qv = ($('#pay-q').value || '').toLowerCase(), st = $('#pay-status').value, me = $('#pay-method').value;
    const from = $('#pay-from').value ? new Date($('#pay-from').value).getTime() : 0, to = $('#pay-to').value ? new Date($('#pay-to').value).getTime() + 864e5 : Infinity;
    paintRows(d.payments.filter(p => (!st || p.status === st) && (!me || p.method === me) && p.created >= from && p.created < to && (!qv || [p.ref, p.note, p.sender, p.trx].join(' ').toLowerCase().includes(qv)))); };
  ['pay-q','pay-status','pay-method','pay-from','pay-to'].forEach(id => { const el = document.getElementById(id); if (el) el.oninput = el.onchange = applyFilters; });
  const pe = $('#pay-export'); if (pe) pe.onclick = async () => { const qs = new URLSearchParams(); if ($('#pay-status').value) qs.set('status', $('#pay-status').value); if ($('#pay-method').value) qs.set('method', $('#pay-method').value); if ($('#pay-q').value) qs.set('q', $('#pay-q').value);
    try { await dlCsv('/api/payments/export?' + qs, 'payments.csv'); } catch (x) { toast(x.message); } };
  function bindDetail() { $$('[data-detail]').forEach(b => b.onclick = async () => { try { const r = await api('/api/payments/detail?ref=' + encodeURIComponent(b.dataset.detail)); const p = r.payment;
    $('#pay-detail').innerHTML = `<div class="set-sec" style="margin-top:14px"><h3>${ic('list', 17)}${esc(p.ref)} · ৳ ${fmt(p.amount)} ${badge(p.status)}</h3>
    <p class="muted">${t('তৈরি:', 'Created:')} ${esc(new Date(p.created).toLocaleString())} · ${t('মেয়াদ:', 'Expires:')} ${esc(new Date(p.expiresAt).toLocaleString())}${p.paidAt ? ' · ' + t('সফল:', 'Paid:') + ' ' + esc(new Date(p.paidAt).toLocaleString()) : ''}<br>
    ${t('মাধ্যম:', 'Method:')} ${esc(d.methods[p.method] || '—')} · ${t('প্রেরক:', 'Sender:')} ${esc(p.sender || '—')} · Trx: ${esc(p.trx || '—')}${p.adminNote ? '<br>' + t('নোট:', 'Note:') + ' ' + esc(p.adminNote) : ''}</p>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="small ghost" data-copy="${esc(p.checkoutUrl)}">${ic('copy', 15)}${t('লিংক কপি', 'Copy link')}</button>
    <a class="small ghost" style="text-decoration:none" target="_blank" href="https://wa.me/?text=${encodeURIComponent(p.checkoutUrl)}">WhatsApp</a>
    <button type="button" class="small ghost" id="wh-retry">${t('Webhook আবার পাঠান', 'Retry webhook')}</button></div>
    ${(r.webhookLog || []).length ? `<p class="muted" style="margin-top:10px">Webhook: ${r.webhookLog.map(w => esc(w.event) + ' HTTP ' + bn(w.status || 0)).join(' · ')}</p>` : ''}</div>`;
    const wr = $('#wh-retry'); if (wr) wr.onclick = async () => { try { const x = await api('/api/payments/webhook-retry', { body: { ref: p.ref } }); toast('Webhook HTTP ' + (x.status || 0)); } catch (e) { toast(e.message); } };
    $('#pay-detail').scrollIntoView({ behavior: 'smooth' }); } catch (x) { toast(x.message); } }); }
  bindDetail();
  loadStoreSwitcher();
  if (['invoices', 'shop', 'coupons', 'refunds', 'customers', 'team', 'reminders', 'reports', 'stores'].includes(section)) loadUserSection(section);
  if (section === 'billing' || section === 'account') loadReferral();
  const crf = $('#coupon-redeem'); if (crf) crf.onsubmit = async ev => { ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target));
    try { const r = await busy(ev.target.querySelector('button'), () => api('/api/coupon/redeem', { body: { code: f.code.trim() } }));
      $('#coupon-redeem-msg').innerHTML = `<div class="ok-msg" style="margin-top:10px">${ic('check', 18)}<span>${esc(r.message || t('কুপন ব্যবহার হয়েছে', 'Coupon redeemed'))}</span></div>`; ev.target.reset(); }
    catch (x) { $('#coupon-redeem-msg').innerHTML = err(x.message); } };
}

// ---------- গ্রাহকের চেকআউট ----------
const logoOf = m => asset(m.logo);
async function checkout(ref, step) {
  let p, ms;
  try { p = await api('/api/payment?ref=' + encodeURIComponent(ref)); ms = p.methods ? { methods: p.methods } : await api('/api/methods?ref=' + encodeURIComponent(ref)); } catch (x) { page(`<main class="wrap"><div class="card">${err(x.message)}</div></main>`); return; }
  const M = ms.methods, savedSel = sessionStorage.getItem('selMethod:' + ref), cur = M.find(x => x.key === (p.method || savedSel)); if (!p.method && savedSel) p.method = savedSel;
  if (p.status !== 'created') return statusView(p, M);
  if (step === 'pay' && cur) return payPage(p, cur);
  if (step === 'confirm' && cur) return confirmPage(p, cur);
  page(`<main class="wrap"><div class="card">${hero(p)}${stepper(['active', '', '', ''])}<h2>${ic('wallet', 18)}${t('পেমেন্ট মাধ্যম বাছাই করুন', 'Choose a payment method')}</h2><div class="grid">
${M.map((m, i) => `<div class="m${p.method === m.key ? ' sel' : ''}" style="--i:${i};${m.configured === false ? 'opacity:.45' : ''}" data-k="${esc(m.key)}" data-conf="${m.configured === false ? '0' : '1'}"><span class="tick">${ic('check', 14)}</span><div class="lg"><img src="${esc(logoOf(m))}" alt="${esc(m.name)}"></div>${esc(m.name)}${m.configured === false ? `<div class="muted" style="font-size:11px">${t('সেট করা হয়নি', 'Not set up')}</div>` : ''}</div>`).join('')}</div>
<div id="e"></div><button id="nx" ${p.method ? '' : 'disabled'}>${t('পরবর্তী ধাপ', 'Next step')} ${ic('arrow', 18)}</button><button type="button" class="ghost" id="cancel-pay" style="margin-top:10px">${t('পেমেন্ট বাতিল করুন', 'Cancel payment')}</button>${secure()}</div></main>`); expiryTick(p);
  let sel = p.method;
  $$('.m').forEach(el => el.onclick = () => {
    if (el.dataset.conf === '0') { $('#e').innerHTML = err(t('এই মার্চেন্ট এই মাধ্যমটি এখনো সেট করেননি। অন্য মাধ্যম বাছুন।', 'This merchant has not set up this method yet. Choose another method.')); return; }
    $$('.m').forEach(x => x.classList.remove('sel')); el.classList.add('sel'); sel = el.dataset.k; sessionStorage.setItem('selMethod:' + ref, sel); $('#nx').disabled = false; $('#e').innerHTML = ''; });
  const cp = $('#cancel-pay'); if (cp) cp.onclick = async () => { if (!confirm(t('পেমেন্ট বাতিল করবেন?', 'Cancel this payment?'))) return; try { await api('/api/payment/cancel', { body: { ref } }); checkout(ref); } catch (x) { $('#e').innerHTML = err(x.message); } };
  $('#nx').onclick = async ev => { try { await busy(ev.currentTarget, () => api('/api/payment/method', { body: { ref, method: sel } })); location.hash = `#/c/${ref}/pay`; } catch (x) { $('#e').innerHTML = err(x.message); } };
}
function payPage(p, m) {
  const amt = fmt(p.amount); const src = LANG === 'en' && (m.stepsEn || '').trim() ? m.stepsEn : m.steps; const hasNum = (m.number || '').trim() !== '';
  let showNum = false; const lines = [];
  String(src).replace(/\{name\}/g, m.name).replace(/\{amount\}/g, amt).split('\n').map(s => s.trim()).filter(Boolean).forEach(ln => {
    if (ln.includes('{number}')) { if (hasNum) showNum = true; ln = ln.replace('{number}', hasNum ? m.number : ''); } ln = ln.replace('{qr}', '').trim(); if (ln) lines.push(ln); });
  if (!lines.length) lines.push(LANG === 'en' ? `Send ৳${amt} using ${m.name}.` : `${m.name} দিয়ে ৳${amt} পাঠান।`);
  const isQr = m.mtype === 'Bangla QR'; if (hasNum && !isQr) showNum = true; const qrImg = m.qr ? asset(m.qr) : (isQr ? '' : (p.qrSvg || ''));
  const bk = m.bank || {}; const bankName = m.bankName || bk.bankName, branch = m.branch || bk.branch, accountName = m.accountName || bk.accountName, accountNumber = m.accountNumber || bk.accountNumber;
  const bankBox = (bankName || branch || accountName || accountNumber) ? `<div class="box"><div class="muted">${ic('bank', 15)} ${t('ব্যাংক তথ্য', 'Bank details')}</div>
  ${bankName ? `<div class="kv"><span>${t('ব্যাংক', 'Bank')}</span><b>${esc(bankName)}</b></div>` : ''}
  ${branch ? `<div class="kv"><span>${t('শাখা', 'Branch')}</span><b>${esc(branch)}</b></div>` : ''}
  ${accountName ? `<div class="kv"><span>${t('অ্যাকাউন্টের নাম', 'Account name')}</span><b>${esc(accountName)}</b></div>` : ''}
  ${accountNumber ? `<div class="row" style="margin-top:8px"><div class="num" style="font-size:19px">${esc(accountNumber)}</div><button type="button" class="copy" data-copy="${esc(String(accountNumber).replace(/[^0-9]/g, ''))}">${ic('copy', 16)}${t('কপি', 'Copy')}</button></div>` : ''}</div>` : '';
  page(`<main class="wrap"><div class="card">${hero(p)}${stepper(['done', 'active', '', ''])}
<div class="mhead"><div class="lg"><img src="${esc(logoOf(m))}" alt=""></div><div><h2>${esc(m.name)}${t(' দিয়ে পেমেন্ট', ' payment')}</h2><div class="muted">${t('নিচের নির্দেশনা অনুসরণ করুন', 'Follow the instructions below')}</div></div><a class="chg" href="#/c/${esc(p.ref)}">${ic('back', 14)}${t('বদলান', 'Change')}</a></div>
<ol class="howto">${lines.map((l, i) => `<li style="--i:${i}"><span class="n">${bn(i + 1)}</span><span class="t">${esc(l)}</span></li>`).join('')}</ol>
${qrImg ? `<div class="qrbox"><div class="bq"><img src="assets/logos/banglaqr.png" alt="Bangla QR"></div><div class="qr"><i></i><i></i><i></i><i></i><img src="${esc(qrImg)}" alt="QR"></div><div class="amt">৳ ${amt}</div><div class="muted">${t('স্ক্যান করুন অথবা ছবিটি ডাউনলোড করুন', 'Scan it or download the image')}</div><button type="button" class="ghost" id="dq">${ic('download', 18)}${t('QR ডাউনলোড করুন', 'Download QR')}</button></div>` : ''}
${isQr && !qrImg ? `<div class="err">${ic('x', 18)}${t('Bangla QR এখনো আপলোড করা হয়নি। অন্য মাধ্যম বাছুন অথবা মার্চেন্টের সাথে যোগাযোগ করুন।', 'Bangla QR has not been uploaded yet. Choose another method or contact the merchant.')}</div>` : ''}
${bankBox}
${showNum ? `<div class="box"><div class="muted">${qrImg ? t('অথবা সরাসরি ', 'Or send directly to ') : ''}${esc(m.name)} · ${esc(m.mlabel || typeLabel(m.mtype))}</div><div class="row"><div class="num">${esc(m.number)}</div><button type="button" class="copy" data-copy="${esc(String(m.number).replace(/[^0-9]/g, ''))}">${ic('copy', 16)}${t('কপি', 'Copy')}</button></div></div>` : ''}
<a class="btn green" href="#/c/${esc(p.ref)}/confirm" style="margin-top:16px">${ic('check', 20)}${t('আমি পেমেন্ট করেছি', 'I have paid')}</a><a class="back" href="#/c/${esc(p.ref)}" style="margin:14px 0 0">${ic('back', 14)}${t('মাধ্যম বদলান', 'Change method')}</a>${secure()}</div></main>`); expiryTick(p);
  const dq = $('#dq'); if (dq) dq.onclick = async () => { try { const b = await (await fetch(qrImg)).blob(); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `${SITE}-${m.key}-QR` + (m.qr ? '.png' : '.svg'); a.click(); } catch (e) { window.open(qrImg, '_blank'); } };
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
  if (p.status === 'paid') { CZ.show(Object.assign({}, p, { method: m ? { name: m.name, logo: m.logo } : null, createdAt: p.created }), p.design);
    const rl = document.createElement('div'); rl.className = 'receipt-link no-print';
    rl.innerHTML = `<a class="btn ghost" href="#/receipt/${esc(p.ref)}">${ic('receipt', 18)}${t('রিসিট দেখুন / প্রিন্ট করুন', 'View / print receipt')}</a>`;
    $('#root').appendChild(rl); return; }
  const c = { verifying: ['done', 'done', 'active', ''], paid: ['done', 'done', 'done', 'done'], failed: ['done', 'done', 'done', 'fail'], expired: ['done', '', '', 'fail'], cancelled: ['done', '', '', 'fail'] }[p.status] || ['done', '', '', ''];
  let body = '';
  const trxBox = `<div class="set-sec" style="text-align:left;margin-top:16px"><h3>${ic('key', 17)}${t('Transaction ID দিয়ে যাচাই করুন', 'Verify with Transaction ID')}</h3>
  <p class="muted" style="margin:0 0 6px">${t('টাকা পাঠিয়ে থাকলে SMS-এর Transaction ID ও আপনার নম্বর দিন — দ্রুত মিলিয়ে নেওয়া হবে।', 'If you have sent the money, enter the Transaction ID from the SMS and your number for a faster match.')}</p>
  <form id="trx-form">${field('key', `name="trx" placeholder="Transaction ID (${t('যেমন', 'e.g.')} 8N7A6D5EX)" autocapitalize="characters" autocomplete="off" required`)}
  ${field('phone', `name="sender" placeholder="${t('যে নম্বর থেকে পাঠিয়েছেন', 'Number you sent from')}" inputmode="numeric" autocomplete="off"`)}
  <div id="trx-err"></div><button type="submit" class="small" style="padding:12px 20px">${t('TrxID জমা দিন', 'Submit TrxID')}</button></form></div>`;
  if (p.status === 'verifying') body = `<div class="state"><div class="verify-ring">${ic('shield', 34)}</div><h2>${t('পেমেন্ট যাচাই করা হচ্ছে', 'Verifying your payment')}</h2><p class="muted">${t('অনুগ্রহ করে পেজ বন্ধ করবেন না', 'Please do not close this page')} <span class="dots"><span></span><span></span><span></span></span></p><p class="muted" id="slow" style="display:none;margin-top:10px">${t('টাকা মিলিয়ে নিতে একটু বেশি সময় লাগছে। আপনার পাঠানো সফল হয়ে থাকলে চিন্তা নেই, মিললেই এখানে নিশ্চিত দেখাবে।', 'Matching your payment is taking a little longer. If your transfer was successful, do not worry; it will show as confirmed here as soon as it matches.')}</p></div>` + trxBox;
  else if (p.status === 'paid') body = `<div class="state">${okIcon()}<h2>${t('পেমেন্ট নিশ্চিত হয়েছে', 'Payment confirmed')}</h2><p class="muted">${esc(m ? m.name : '')} · ৳ ${fmt(p.amount)}</p></div>`;
  else if (p.status === 'expired') body = `<div class="state">${failIcon()}<h2>${t('লিংকের মেয়াদ শেষ', 'Link expired')}</h2><p class="muted">${t('এই পেমেন্ট লিংক ১৫ মিনিটের জন্য ছিল। মার্চেন্টের কাছে নতুন লিংক চান। টাকা পাঠিয়ে থাকলে মার্চেন্টকে Ref নম্বরটি জানান।', 'This payment link was valid for 15 minutes. Ask the merchant for a new link. If you already sent money, tell the merchant the Ref number.')}</p></div>`;
  else if (p.status === 'cancelled') body = `<div class="state">${failIcon()}<h2>${t('পেমেন্ট বাতিল হয়েছে', 'Payment cancelled')}</h2><p class="muted">${t('এই পেমেন্টটি বাতিল করা হয়েছে।', 'This payment was cancelled.')}</p></div>`;
  else body = `<div class="state">${failIcon()}<h2>${t('পেমেন্ট যাচাই হয়নি', 'Payment not verified')}</h2><p class="muted">${t('পরিমাণ বা প্রেরকের নম্বর মেলেনি। আবার চেষ্টা করুন।', 'The amount or sender number did not match. Please try again.')}</p><button class="ghost" id="rt">${ic('refresh', 18)}${t('আবার চেষ্টা করুন', 'Try again')}</button></div>` + trxBox;
  page(`<main class="wrap"><div class="card">${hero(p)}${stepper(c, p.status === 'failed')}${body}${secure()}</div></main>`);
  const tf = $('#trx-form'); if (tf) tf.onsubmit = async ev => { ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target));
    try { await busy(ev.target.querySelector('button'), () => api('/api/payment/trx', { body: { ref: p.ref, trx: String(f.trx || '').trim(), sender: f.sender } }));
      toast(t('TrxID জমা হয়েছে, যাচাই চলছে', 'TrxID submitted, verifying')); checkout(p.ref); }
    catch (x) { $('#trx-err').innerHTML = err(x.message); } };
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
function adminLogin(e) {
  page(`<main class="wrap"><div class="card"><div class="auth-ic">${ic('key', 26)}</div><h1>${t('অ্যাডমিন', 'Admin')}</h1><p class="muted">${t('চালিয়ে যেতে পাসওয়ার্ড দিন', 'Enter the password to continue')}</p>${e ? err(e) : ''}<form id="f">${field('mail', `name="email" type="email" placeholder="${t('ইমেইল (সাপোর্ট অ্যাডমিন হলে)', 'Email (support admins only)')}" autocomplete="username"`)}${field('lock', 'name="password" type="password" placeholder="Admin password" required')}${field('key', `name="totp" placeholder="${t('2FA কোড (সেট থাকলে)', '2FA code (if set)')}" inputmode="numeric" maxlength="6"`)}<button type="submit">${t('প্রবেশ করুন', 'Enter')} ${ic('arrow', 18)}</button></form></div></main>`);
  $('#f').onsubmit = async ev => { ev.preventDefault(); try { const r = await busy(ev.target.querySelector('button'), () => api('/api/admin/login', { body: Object.fromEntries(new FormData(ev.target)) })); localStorage.setItem('atok', r.token); route(); } catch (x) { adminLogin(x.message); } };
}
async function admin(tab) {
  const A = { admin: true };
  try {
    if (NEW_ADMIN_TABS.includes(tab)) { await adminExtra(tab); }
    else if (tab === 'auto') {
      const d = await api('/api/admin/auto', A);
      page(`<main class="wrap wide" data-sec="auto"><div class="card sec sec-auto" style="margin-top:14px"><h2 style="font-size:19px">${ic('zap', 20)}${t('অটো ম্যাচ', 'Auto match')}</h2><p class="muted">${t('প্রতিটি ইউজার নিজের ড্যাশবোর্ড থেকে ডিভাইস যোগ করে API key পায়। সেই ডিভাইসের টাকার SMS শুধু ওই ইউজারের পেমেন্টের সাথেই মেলানো হয়।', "Each user adds a device from their own dashboard and gets an API key. SMS from that device is matched only with that user's payments.")}</p>
<div class="tw"><table><thead><tr><th>${t('ডিভাইস', 'Device')}</th><th>${t('ইউজার', 'User')}</th><th>${t('অবস্থা', 'Status')}</th></tr></thead><tbody>${d.devices.map((v, i) => `<tr style="--i:${i}"><td>${esc(v.name)}</td><td>${esc(v.user)}<div class="muted" style="font-size:12px">${esc(v.email)}</div></td><td>${v.online ? `<span class="badge green">${ic('check', 13)}${t('সংযুক্ত', 'Connected')}</span>` : `<span class="badge gray">${ic('x', 13)}${t('সংযুক্ত নয়', 'Not connected')}</span>`}</td></tr>`).join('')}</tbody></table></div>${d.devices.length ? '' : `<p class="muted center" style="padding:16px">${t('কোনো ডিভাইস নেই', 'No devices')}</p>`}</div>
<div class="card sec sec-auto"><h2>${ic('list', 18)}${t('SMS টেস্ট করুন', 'Test an SMS')}</h2><form id="ts"><textarea name="sms" placeholder='${t('এখানে একটা আসল "টাকা পেয়েছেন" SMS পেস্ট করুন', 'Paste a real "money received" SMS here')}'></textarea><button type="submit">${ic('check', 18)}${t('পড়ে দেখুন', 'Read it')}</button></form><div id="tr"></div></div>
<div class="card sec sec-auto"><h2>${ic('trend', 18)}${t('পাওয়া টাকার SMS', 'Received money SMS')}</h2><div class="tw"><table><thead><tr><th>৳</th><th>${t('প্রেরক', 'Sender')}</th><th>Trx ID</th><th>${t('অবস্থা', 'Status')}</th></tr></thead><tbody>${d.received.map((r, i) => `<tr style="--i:${i}"><td>${r.amount}</td><td>${esc(r.sender)}</td><td>${esc(r.trx)}</td><td>${r.matched ? `<span class="badge green">${ic('check', 13)}${t('মিলেছে · ', 'Matched · ')}${esc(r.matched)}</span>` : `<span class="badge amber">${ic('clock', 13)}${t('মেলার অপেক্ষায়', 'Waiting to match')}</span>`}</td></tr>`).join('')}</tbody></table></div>${d.received.length ? '' : `<p class="muted center" style="padding:20px">${t('এখনও কোনো SMS আসেনি', 'No SMS has arrived yet')}</p>`}</div></main>`, { admin: true, menu: 'admin', active: tab });
      $('#ts').onsubmit = async ev => { ev.preventDefault(); const r = await api('/api/admin/test', { body: Object.fromEntries(new FormData(ev.target)), admin: true });
        $('#tr').innerHTML = `<div class="${r.ok ? 'ok-msg' : 'err'}" style="margin-top:12px">${ic(r.ok ? 'check' : 'x', 18)}<span>${r.ok ? t('ঠিকভাবে পড়া গেছে', 'Read correctly') : t('পড়া যায়নি (পরিমাণ বা নম্বর পাওয়া যায়নি)', 'Could not read (amount or number not found)')} — ${t('পরিমাণ:', 'Amount:')} <b>${r.amount ?? '—'}</b>, ${t('প্রেরক:', 'Sender:')} <b>${esc(r.sender || '—')}</b>, Trx ID: <b>${esc(r.trx || '—')}</b></span></div>`; };
    } else if (tab === 'methods' || tab === 'backup') {
      const d = await api('/api/admin/methods', A);
      page(`<main class="wrap wide" data-sec="${tab}"><div id="msg"></div>
<div class="card sec sec-methods" style="border:1.5px solid #c7d2fe"><h2 style="font-size:19px">${ic('qr', 20)}${t('একটাই Bangla QR — সব MFS-এর জন্য', 'One Bangla QR — for all MFS')}</h2>
<p class="muted">${t('এখানে একটি Bangla QR ছবি আপলোড করুন। যে মাধ্যমের ধরন "Bangla QR" করা হবে, চেকআউটে সবগুলোতেই এই একই QR দেখাবে (bKash, Nagad, Rocket, Upay, Tap, OK Wallet)। কোনো মাধ্যমের নিজের QR আপলোড থাকলে সেটি আগে চলবে, আর মার্চেন্ট নিজের QR দিলে সেটিই সবার আগে।', 'Upload one Bangla QR image here. Every method whose type is "Bangla QR" will show this same QR at checkout (bKash, Nagad, Rocket, Upay, Tap, OK Wallet). A method-level QR overrides it, and a merchant own QR overrides both.')}</p>
${d.globalBanglaQr ? `<div class="qrprev"><img src="${esc(asset(d.globalBanglaQr))}" alt="Bangla QR"><span class="badge green">${ic('check', 13)}${t('গ্লোবাল Bangla QR সেট আছে', 'Global Bangla QR is set')}</span></div>` : `<div class="err">${ic('x', 18)}${t('গ্লোবাল Bangla QR এখনো আপলোড করা হয়নি — Bangla QR ধরনের মাধ্যম চেকআউটে কাজ করবে না।', 'Global Bangla QR not uploaded yet — Bangla QR type methods will not work at checkout.')}</div>`}
<form id="gqr" style="margin-top:12px"><input type="file" name="banglaQr" accept="image/png,image/jpeg,image/webp">
<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button type="submit" class="small">${ic('upload', 16)}${t('Bangla QR আপলোড করুন', 'Upload Bangla QR')}</button>
${d.globalBanglaQr ? `<button type="button" class="small red" id="gqr-del">${t('মুছুন', 'Remove')}</button>` : ''}</div></form></div>
<div class="card sec sec-methods"><h2 style="font-size:19px">${ic('settings', 20)}${t('পেমেন্ট মাধ্যম ও QR', 'Payment methods & QR')}</h2>
<p class="muted">${t('প্রতিটি মাধ্যমের নম্বর, QR ছবি ও ধাপগুলো এখান থেকে যেকোনো সময় বদলাতে পারবেন। প্রতি লাইন একটি নির্দেশনা (এক স্ক্রিনে সাজানো থাকে)। {name} ও {amount} নাম ও পরিমাণ বসায়। নম্বরটি নির্দেশনায় দেখাতে চাইলে সেই লাইনে {number} লিখুন (QR ছবি নিজে থেকেই নির্দেশনার নিচে দেখায়)।', 'You can change each method\'s number, QR image and steps here at any time. Each line is one instruction (shown together on one screen). {name} and {amount} insert the name and the amount. To show the number inside the instructions, write {number} on that line (the QR image automatically appears below the instructions).')}</p>
${d.methods.map((m, i) => `<details class="mc" style="--i:${i}" data-key="${esc(m.key)}"><summary><span class="lg"><img src="${esc(logoOf(m))}" alt=""></span>${esc(m.name)} ${m.enabled ? `<span class="badge green">${t('চালু', 'On')}</span>` : `<span class="badge gray">${t('বন্ধ', 'Off')}</span>`}${m.qr ? `<span class="badge green">${ic('qr', 13)}${t('QR আছে', 'Has QR')}</span>` : ''}${ic('chev', 18, 'ch')}</summary>
<form class="body mf"><div style="display:flex;align-items:center"><label class="sw"><input type="checkbox" name="enabled" ${m.enabled ? 'checked' : ''}><s></s>${t('চেকআউটে দেখান', 'Show at checkout')}</label></div>
<div class="row2"><div><label class="l">${t('নাম', 'Name')}</label><input name="name" value="${esc(m.name)}"></div><div><label class="l">${t('ধরন', 'Type')}</label><select name="mtype" class="wallet-type mtype-sel">${MTYPES.map(x => `<option value="${x}" ${m.mtype === x ? 'selected' : ''}>${typeLabel(x)}</option>`).join('')}</select></div></div>
<label class="l">${t('দেখানোর লেবেল (ঐচ্ছিক, যেমন Personal Send Money)', 'Display label (optional, e.g. Personal Send Money)')}</label><input name="mlabel" value="${esc(m.mlabel || '')}" placeholder="${esc(typeLabel(m.mtype))}">
<label class="l">${t('আপনার নম্বর / অ্যাকাউন্ট (ফাঁকা রাখলে দেখাবে না)', 'Your number / account (leave blank to hide)')}</label><input name="number" value="${esc(m.number)}">
<label class="l">${t('ধাপসমূহ, বাংলা (প্রতি লাইনে একটি)', 'Steps, Bangla (one per line)')}</label><textarea name="steps">${esc(m.steps)}</textarea>
<label class="l">${t('ধাপসমূহ, English (one per line)', 'Steps, English (one per line)')}</label><textarea name="stepsEn">${esc(m.stepsEn)}</textarea>
<label class="l">${t('এই মাধ্যমের নিজের QR (ঐচ্ছিক override — না দিলে গ্লোবাল Bangla QR চলবে)', 'This method own QR (optional override — otherwise the global Bangla QR is used)')}</label>${m.qr ? `<div class="qrprev"><img src="${esc(asset(m.qr))}" alt=""><label class="sw" style="margin:0"><input type="checkbox" name="delQr"><s></s>${t('মুছুন', 'Remove')}</label></div>` : ''}<input type="file" name="qr" accept="image/png,image/jpeg,image/webp">
<label class="l">${t('লোগো বদলান (ঐচ্ছিক)', 'Change logo (optional)')}</label><input type="file" name="logo" accept="image/png,image/jpeg,image/webp">
<div class="btns"><button type="submit">${ic('check', 18)}${t('সেভ করুন', 'Save')}</button><button type="button" class="red" data-del="${esc(m.key)}" style="width:auto;padding:14px 18px">${ic('trash', 18)}</button></div></form></details>`).join('')}</div>
<div class="card sec sec-methods"><h2>${ic('plus', 18)}${t('নতুন মাধ্যম যোগ করুন', 'Add a new method')}</h2><form id="nm"><div class="row2"><div><label class="l">${t('নাম', 'Name')}</label><input name="name" placeholder="${t('যেমন: Islami Bank mCash', 'e.g. Islami Bank mCash')}" required></div><div><label class="l">${t('কী (ইংরেজি ছোট হাতের, ঐচ্ছিক)', 'Key (lowercase English, optional)')}</label><input name="key" placeholder="islamibank"></div></div>
<label class="l">${t('লোগো', 'Logo')}</label><input type="file" name="logo" accept="image/png,image/jpeg,image/webp"><button type="submit">${ic('plus', 18)}${t('যোগ করুন', 'Add')}</button></form></div>
<div class="card sec sec-backup"><h2>${ic('download', 18)}${t('ব্যাকআপ', 'Backup')}</h2><p class="muted">${t('সব ইউজার, পেমেন্ট, ডিভাইস ও মাধ্যমের তথ্য একটি ফাইলে নামান (পাসওয়ার্ড বাদে)।', 'Download all users, payments, devices and methods in one file (passwords excluded).')}</p><button type="button" id="bk" class="ghost">${ic('download', 18)}${t('ব্যাকআপ নামান', 'Download backup')}</button><div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button type="button" id="bk-csv-users" class="small ghost">${ic('download', 15)}${t('ইউজার CSV', 'Users CSV')}</button><button type="button" id="bk-csv-pay" class="small ghost">${ic('download', 15)}${t('পেমেন্ট CSV', 'Payments CSV')}</button></div>
<div class="set-sec" style="margin-top:16px"><h3>${ic('upload', 17)}${t('ব্যাকআপ রিস্টোর', 'Restore backup')}</h3>
<p class="muted">${t('আগের ব্যাকআপ JSON ফাইল আপলোড করলে বর্তমান ডাটা তার দিয়ে বদলে যাবে। সাবধানে করুন।', 'Uploading a previous backup JSON replaces current data with it. Be careful.')}</p>
<input type="file" id="bk-restore-file" accept="application/json,.json">
<button type="button" id="bk-restore" class="red" style="margin-top:12px">${ic('upload', 18)}${t('রিস্টোর করুন', 'Restore')}</button><div id="bk-restore-msg"></div></div></div></main>`, { admin: true, menu: 'admin', active: tab });
      const msg = (m, bad) => { $('#msg').innerHTML = `<div class="${bad ? 'err' : 'ok-msg'}" style="margin-top:14px">${ic(bad ? 'x' : 'check', 18)}${esc(m)}</div>`; };
      $$('.mf').forEach(f => f.onsubmit = async ev => { ev.preventDefault(); const k = f.closest('details').dataset.key, fd = new FormData(f);
        const body = { key: k, name: fd.get('name'), mtype: fd.get('mtype'), mlabel: fd.get('mlabel'), number: fd.get('number'), steps: fd.get('steps'), stepsEn: fd.get('stepsEn'), stepsCustom: f.dataset.custom === '1', enabled: fd.get('enabled') === 'on', delQr: fd.get('delQr') === 'on' };
        try { body.qr = await fileData(fd.get('qr').size ? fd.get('qr') : null); body.logo = await fileData(fd.get('logo').size ? fd.get('logo') : null); await busy(f.querySelector('button'), () => api('/api/admin/method-save', { body, admin: true })); await admin(tab); $('#msg').innerHTML = `<div class="ok-msg" style="margin-top:14px">${ic('check', 18)}${t('সেভ হয়েছে', 'Saved')}</div>`; }
        catch (x) { msg(x.message, true); } });
      $$('.mf').forEach(f => { const sel = f.querySelector('.mtype-sel'), st = f.querySelector('[name=steps]'), se = f.querySelector('[name=stepsEn]');
        f.dataset.custom = ''; [st, se].forEach(x => x.addEventListener('input', () => { f.dataset.custom = '1'; }));
        if (sel) sel.onchange = () => { if (f.dataset.custom === '1' && !confirm(t('ধরন বদলালে ধাপগুলো নতুন ধরনের ডিফল্ট ধাপ দিয়ে বদলে যাবে। আপনার লেখা ধাপ মুছে যাবে। নিশ্চিত?', 'Changing the type replaces the steps with the new type default steps. Your edited steps will be lost. Sure?'))) { sel.value = sel.dataset.prev || sel.value; return; }
          st.value = stepTemplate(sel.value, 'bn'); se.value = stepTemplate(sel.value, 'en'); f.dataset.custom = ''; sel.dataset.prev = sel.value;
          toast(t('ধাপ বদলে গেছে: ', 'Steps updated: ') + typeLabel(sel.value)); };
        if (sel) sel.dataset.prev = sel.value; });
      const gq = $('#gqr'); if (gq) gq.onsubmit = async ev => { ev.preventDefault(); const fd = new FormData(ev.target); const file = fd.get('banglaQr');
        if (!file || !file.size) { msg(t('আগে একটি QR ছবি বাছুন', 'Choose a QR image first'), true); return; }
        try { await busy(ev.target.querySelector('button'), async () => api('/api/admin/settings', { body: { banglaQr: await fileData(file) }, admin: true })); await admin(tab); $('#msg').innerHTML = `<div class="ok-msg" style="margin-top:14px">${ic('check', 18)}${t('গ্লোবাল Bangla QR সেভ হয়েছে — এখন Bangla QR ধরনের সব মাধ্যমে এই QR দেখাবে', 'Global Bangla QR saved — all Bangla QR type methods will show this QR')}</div>`; } catch (x) { msg(x.message, true); } };
      const gqd = $('#gqr-del'); if (gqd) gqd.onclick = async () => { if (!confirm(t('গ্লোবাল Bangla QR মুছে ফেলবেন?', 'Remove the global Bangla QR?'))) return; await api('/api/admin/settings', { body: { delBanglaQr: true }, admin: true }); admin(tab); };
      $$('[data-del]').forEach(b => b.onclick = async () => { if (confirm(t('এই মাধ্যমটি মুছে ফেলবেন?', 'Delete this method?'))) { await api('/api/admin/method-delete', { body: { key: b.dataset.del }, admin: true }); admin(tab); } });
      $('#nm').onsubmit = async ev => { ev.preventDefault(); const fd = new FormData(ev.target); try { await api('/api/admin/method-add', { body: { name: fd.get('name'), key: fd.get('key'), logo: await fileData(fd.get('logo').size ? fd.get('logo') : null) }, admin: true }); await admin(tab); $('#msg').innerHTML = `<div class="ok-msg" style="margin-top:14px">${ic('check', 18)}${t('নতুন মাধ্যম যোগ হয়েছে (চালু করতে সেটিংস থেকে অন করুন)', 'New method added (turn it on in its settings to show it)')}</div>`; } catch (x) { msg(x.message, true); } };
      const bcu = $('#bk-csv-users'); if (bcu) bcu.onclick = async () => { try { await dlCsv('/api/admin/export-csv?type=users', 'admin-users.csv'); } catch (x) { msg(x.message, true); } };
      const bcp = $('#bk-csv-pay'); if (bcp) bcp.onclick = async () => { try { await dlCsv('/api/admin/export-csv?type=payments', 'admin-payments.csv'); } catch (x) { msg(x.message, true); } };
      $('#bk').onclick = async () => { const j = await api('/api/admin/export', A); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(j, null, 2)], { type: 'application/json' })); a.download = 'backup-' + new Date().toISOString().slice(0, 10) + '.json'; a.click(); };
      const bkr = $('#bk-restore'); if (bkr) bkr.onclick = async () => { const file = $('#bk-restore-file').files[0];
        if (!file) { msg(t('আগে ব্যাকআপ JSON ফাইল বাছুন', 'Choose a backup JSON file first'), true); return; }
        let data; try { data = JSON.parse(await file.text()); } catch (e) { msg(t('ফাইলটি ঠিক JSON নয়', 'That file is not valid JSON'), true); return; }
        if (!confirm(t('রিস্টোর করলে বর্তমান সব ডাটা ব্যাকআপের ডাটা দিয়ে বদলে যাবে। নিশ্চিত?', 'Restoring replaces all current data with the backup. Sure?'))) return;
        try { await busy(bkr, () => api('/api/admin/backup-restore', { body: { confirm: true, data }, admin: true }));
          $('#bk-restore-msg').innerHTML = `<div class="ok-msg" style="margin-top:12px">${ic('check', 18)}<span>${t('ব্যাকআপ রিস্টোর হয়েছে', 'Backup restored')}</span></div>`; }
        catch (x) { $('#bk-restore-msg').innerHTML = err(x.message); } };
    } else {
      const d = await api('/api/admin/overview', A); const nm = k => d.names[k] || k;
      page(`<main class="wrap wide" data-sec="${tab}"><div id="amsg"></div>
<div class="stats sec sec-stats" style="margin-top:14px">
<div class="stat"><div class="i b">${ic('users', 20)}</div><b>${bn((d.stats || {}).users || 0)}</b><span>${t('মোট ইউজার', 'Total users')}</span></div>
<div class="stat"><div class="i g">${ic('trend', 20)}</div><b>৳ ${fmt((d.stats || {}).paidToday || 0)}</b><span>${t('আজ সফল', 'Paid today')}</span></div>
<div class="stat"><div class="i a">${ic('clock', 20)}</div><b>${bn((d.stats || {}).pending || 0)}</b><span>${t('পেন্ডিং', 'Pending')}</span></div></div>
<div class="card sec sec-stats"><h2>${ic('chart', 18)}${t('সারসংক্ষেপ', 'Overview')}</h2>
<p class="muted">${t('মোট পেমেন্ট:', 'Total payments:')} <b>${bn((d.stats || {}).paymentsTotal || 0)}</b> · ${t('আজ:', 'Today:')} <b>${bn((d.stats || {}).paymentsToday || 0)}</b> · ${t('মোট সফল টাকা:', 'Total paid:')} <b>৳ ${fmt((d.stats || {}).paidAmount || 0)}</b><br>
${t('ট্রায়াল ইউজার:', 'Trial users:')} <b>${bn((d.stats || {}).trialUsers || 0)}</b> · ${t('পেইড ইউজার:', 'Paid users:')} <b>${bn((d.stats || {}).paidUsers || 0)}</b> · ${t('স্থগিত:', 'Suspended:')} <b>${bn((d.stats || {}).suspended || 0)}</b></p>
<h3 style="margin:14px 0 6px">${t('গত ১৪ দিনের সফল পেমেন্ট', 'Successful payments, last 14 days')}</h3>${chartSvg(d.chart)}</div>
<div class="card sec sec-payments"><h2>${ic('list', 18)}${t('সব পেমেন্ট', 'All payments')}</h2>
<div class="filters"><div class="field">${ic('search', 17)}<input id="ap-q" placeholder="${t('Ref / ইউজার / নম্বর / Trx খুঁজুন', 'Search ref / user / number / Trx')}"></div>
<select id="ap-status" class="wallet-type"><option value="">${t('সব স্ট্যাটাস', 'All statuses')}</option>${['created','verifying','paid','failed','expired','cancelled'].map(x => `<option value="${x}">${x}</option>`).join('')}</select>
<select id="ap-method" class="wallet-type"><option value="">${t('সব মাধ্যম', 'All methods')}</option>${Object.entries(d.names || {}).map(([k, v]) => `<option value="${esc(k)}">${esc(v)}</option>`).join('')}</select>
<button type="button" class="small ghost" id="ap-csv">${ic('download', 15)}CSV</button></div>
<div class="tw"><table><thead><tr><th>Ref</th><th>${t('ইউজার', 'User')}</th><th>৳</th><th>${t('মাধ্যম', 'Method')}</th><th>${t('স্ট্যাটাস', 'Status')}</th><th></th></tr></thead><tbody id="ap-rows"></tbody></table></div></div>
<div class="card sec sec-gsettings"><h2>${ic('settings', 18)}${t('সাইট সেটিংস', 'Site settings')}</h2>
<form id="gform"><div class="set-grid2">
<div><label class="lb">${t('সাইটের নাম', 'Site name')}</label>${field('store', `name="siteName" value="${esc((d.global || {}).siteName || '')}" placeholder="MyPay"`)}</div>
<div><label class="lb">Support WhatsApp</label>${field('phone', `name="supportWhatsapp" value="${esc((d.global || {}).supportWhatsapp || '')}" placeholder="8801XXXXXXXXX"`)}</div>
<div><label class="lb">Support Telegram</label>${field('send', `name="supportTelegram" value="${esc((d.global || {}).supportTelegram || '')}" placeholder="username"`)}</div>
<div><label class="lb">Support Email</label>${field('mail', `name="supportEmail" type="email" value="${esc((d.global || {}).supportEmail || '')}" placeholder="support@example.com"`)}</div></div>
<label class="lb">${t('ঘোষণা ব্যানার (বাংলা, ড্যাশবোর্ডে দেখাবে)', 'Announcement banner (Bangla, shown on dashboard)')}</label><textarea name="announcement">${esc((d.global || {}).announcement || '')}</textarea>
<label class="lb">${t('ঘোষণা ব্যানার (English)', 'Announcement banner (English)')}</label><textarea name="announcementEn">${esc((d.global || {}).announcementEn || '')}</textarea>
<div class="set-grid2" style="margin-top:12px">
<div><label class="lb">${t('ফ্রি ট্রায়াল (দিন)', 'Free trial (days)')}</label>${field('clock', `name="trialDays" type="number" min="0" max="90" value="${esc((d.global || {}).trialDays || 3)}"`)}</div>
<div><label class="lb">Starter ${t('দাম (৳/মাস)', 'price (৳/month)')}</label>${field('card', `name="priceStarter" type="number" min="0" value="${esc(((d.global || {}).prices || {}).starter || 499)}"`)}</div>
<div><label class="lb">Pro ${t('দাম (৳/মাস)', 'price (৳/month)')}</label>${field('card', `name="pricePro" type="number" min="0" value="${esc(((d.global || {}).prices || {}).pro || 999)}"`)}</div>
<div><label class="lb">Business ${t('দাম (৳/মাস)', 'price (৳/month)')}</label>${field('card', `name="priceBusiness" type="number" min="0" value="${esc(((d.global || {}).prices || {}).business || 1499)}"`)}</div></div>
<label class="lb">Bangla QR (${t('একটাই QR সব MFS-এ', 'one QR for all MFS')})</label>
${(d.global || {}).banglaQr ? `<div class="qrprev"><img src="${esc(asset(d.global.banglaQr))}" alt="Bangla QR"><label class="sw" style="margin:0"><input type="checkbox" name="delBanglaQr"><s></s>${t('মুছুন', 'Remove')}</label></div>` : `<p class="muted">${t('গ্লোবাল Bangla QR সেট নেই', 'Global Bangla QR not set')}</p>`}
<input type="file" name="banglaQr" accept="image/png,image/jpeg,image/webp">
<div style="display:flex;gap:18px;flex-wrap:wrap;margin:14px 0">
<label class="sw"><input type="checkbox" name="registrationOpen" ${(d.global || {}).registrationOpen !== '0' ? 'checked' : ''}><s></s>${t('রেজিস্ট্রেশন চালু', 'Registration open')}</label>
<label class="sw"><input type="checkbox" name="maintenance" ${(d.global || {}).maintenance === '1' ? 'checked' : ''}><s></s>${t('রক্ষণাবেক্ষণ মোড (maintenance)', 'Maintenance mode')}</label></div>
<button type="submit">${ic('check', 18)}${t('সাইট সেটিংস সেভ করুন', 'Save site settings')}</button></form></div>
<div class="card sec sec-p" style="margin-top:14px"><h2 style="font-size:20px">${ic('clock', 22)}${t('পেন্ডিং, মেলার অপেক্ষায় (', 'Pending, waiting to match (')}${bn(d.pending.length)})</h2>
<p class="muted">${t('টাকা এলে (অটো ম্যাচ চালু থাকলে) এগুলো নিজেই সবুজ টিকসহ Approved হয়ে যাবে। না মিললে এখানে পেন্ডিং থাকবে, আর আপনি অ্যাপ দেখে হাতে Approve বা Reject করতে পারবেন।', 'When the money arrives (with auto match on), these are approved automatically with a green tick. If it does not match, it stays pending here and you can approve or reject it manually after checking your app.')}</p>
<div class="tw"><table><thead><tr><th>Ref</th><th>৳</th><th>${t('মাধ্যম', 'Method')}</th><th>${t('প্রেরক', 'Sender')}</th><th>Trx ID</th><th></th></tr></thead><tbody>${d.pending.map((r, i) => `<tr style="--i:${i}"><td>${esc(r.ref)}</td><td>${r.amount}</td><td>${esc(nm(r.method))}</td><td>${esc(r.sender)}</td><td>${esc(r.trx)}</td><td><div class="acts"><button class="small green" data-a="paid" data-r="${esc(r.ref)}">${ic('check', 16)}Approve</button><button class="small red" data-a="failed" data-r="${esc(r.ref)}">${ic('x', 16)}Reject</button></div></td></tr>`).join('')}</tbody></table></div>${d.pending.length ? '' : `<p class="muted center" style="padding:20px">${t('কোনো পেন্ডিং পেমেন্ট নেই', 'No pending payments')}</p>`}</div>
<div class="card sec sec-p"><h2 style="font-size:18px">${ic('shield', 20)}${t('সাম্প্রতিক ফলাফল', 'Recent results')}</h2><div class="tw"><table><thead><tr><th></th><th>Ref</th><th>৳</th><th>${t('মাধ্যম', 'Method')}</th><th>Trx ID</th><th>${t('কীভাবে', 'How')}</th></tr></thead><tbody>${d.results.map((r, i) => { const ok = r.status === 'paid'; return `<tr style="--i:${i}"><td><span class="tk ${ok ? '' : 'bad'}">${ic(ok ? 'check' : 'x', 15)}</span></td><td>${esc(r.ref)}</td><td>${r.amount}</td><td>${esc(nm(r.method))}</td><td>${esc(r.trx)}</td><td>${r.via === 'auto' ? `<span class="badge blue">${ic('zap', 13)}${t('অটো মিলেছে', 'Auto matched')}</span>` : `<span class="badge gray">${ic('user', 13)}${t('হাতে', 'Manual')}</span>`}</td></tr>`; }).join('')}</tbody></table></div>${d.results.length ? '' : `<p class="muted center" style="padding:20px">${t('এখনও কিছু নেই', 'Nothing yet')}</p>`}</div><div class="card sec sec-users"><h2 style="font-size:18px">${ic('user', 20)}${t('ইউজার ও প্ল্যান', 'Users & plans')}</h2>
${(d.codes || []).length ? `<div class="err" style="margin-bottom:12px">${ic('key', 18)}<span>${t('ইমেইল সেটআপ নেই বলে কোড এখানে দেখাচ্ছে:', 'Email not set up, so codes show here:')} ${(d.codes || []).map(c => esc(c.email) + ' = <b>' + esc(c.code) + '</b> (' + esc(c.type) + ')').join(' · ')}</span></div>` : ''}
<div class="filters"><div class="field">${ic('search', 17)}<input id="au-q" placeholder="${t('নাম / ইমেইল / ফোন খুঁজুন', 'Search name / email / phone')}"></div><select id="au-plan" class="wallet-type"><option value="">${t('সব প্ল্যান', 'All plans')}</option><option value="trial">Trial</option><option value="starter">Starter</option><option value="pro">Pro</option><option value="business">Business</option><option value="suspended">${t('স্থগিত', 'Suspended')}</option></select></div><div id="au-detail"></div><div class="tw"><table><thead><tr><th>${t('ইউজার', 'User')}</th><th>${t('যাচাই', 'Verified')}</th><th>${t('প্ল্যান', 'Plan')}</th><th>${t('অনুরোধ', 'Request')}</th><th></th></tr></thead><tbody>
${(d.users || []).map(u => `<tr data-urow="${esc(((u.businessName || u.name) + ' ' + u.email + ' ' + (u.phone || '')).toLowerCase())}" data-uplan="${esc(u.plan)}" data-ususp="${u.suspended ? '1' : '0'}"><td>${esc(u.businessName || u.name)}${u.suspended ? ` <span class="badge red">${t('স্থগিত', 'Suspended')}</span>` : ''}<div class="muted" style="font-size:12px">${esc(u.email)} ${esc(u.phone || '')}</div></td><td>${u.verified ? '✓' : '—'}</td><td>${esc(u.planLabel)}${u.planActive ? '' : ' (' + t('শেষ', 'ended') + ')'}</td><td>${esc(String(u.planRequest || '').split('|')[0])}</td>
<td><div class="acts"><button class="small green" data-plan-act="starter" data-uid="${esc(u.id)}">Starter</button><button class="small green" data-plan-act="pro" data-uid="${esc(u.id)}">Pro</button><button class="small ghost" data-user-detail="${esc(u.id)}">${t('বিস্তারিত', 'Details')}</button><button class="small ${u.suspended ? 'green' : 'red'}" data-user-suspend="${esc(u.id)}" data-susp="${u.suspended ? '0' : '1'}">${u.suspended ? t('চালু করুন', 'Activate') : t('স্থগিত', 'Suspend')}</button><button class="small ghost" data-user-trial="${esc(u.id)}">+${t('ট্রায়াল', 'Trial')}</button><button class="small ghost" data-user-key="${esc(u.id)}">API key</button><button class="small red" data-user-del="${esc(u.id)}">${ic('trash', 14)}</button></div></td></tr>`).join('')}
</tbody></table></div>${(d.users || []).length ? '' : `<p class="muted center" style="padding:16px">${t('কোনো ইউজার নেই', 'No users')}</p>`}
<p class="muted">${t('Starter/Pro বাটনে ৩০ দিনের প্ল্যান চালু হবে (bKash-এ টাকা পাওয়ার পর চাপুন)।', 'Starter/Pro buttons activate a 30-day plan (press after receiving bKash payment).')}</p></div>
<div class="card sec sec-messages"><h2 style="font-size:18px">${ic('mail', 20)}${t('যোগাযোগ বার্তা', 'Contact messages')}</h2>
${(d.contacts || []).map(c => `<div class="notif${c.status === 'replied' ? '' : ' unread'}"><b>${esc(c.name)}</b> (${esc(c.email)}) — ${esc(c.subject || '')} ${c.status === 'replied' ? `<span class="badge green">${t('উত্তর দেওয়া হয়েছে', 'Replied')}</span>` : `<span class="badge amber">${t('নতুন', 'New')}</span>`}<br><span class="muted">${esc(c.message)}</span><div style="margin-top:8px"><button type="button" class="small ghost" data-contact-status="${esc(c.id)}" data-st="${c.status === 'replied' ? 'new' : 'replied'}">${c.status === 'replied' ? t('নতুন হিসেবে রাখুন', 'Mark new') : t('উত্তর দেওয়া হয়েছে', 'Mark replied')}</button> <a class="small ghost" style="text-decoration:none" href="mailto:${esc(c.email)}">${t('ইমেইলে উত্তর দিন', 'Reply by email')}</a></div></div>`).join('') || `<p class="muted">${t('কোনো বার্তা নেই', 'No messages')}</p>`}</div>
<div class="card sec sec-audit"><h2 style="font-size:18px">${ic('history', 20)}${t('অডিট লগ', 'Audit log')}</h2>
<div class="filters"><div class="field">${ic('search', 17)}<input id="audit-q" placeholder="${t('অডিট লগ খুঁজুন', 'Search audit log')}"></div></div><div class="tw"><table><thead><tr><th>${t('কাজ', 'Action')}</th><th>${t('বিস্তারিত', 'Detail')}</th><th>${t('সময়', 'Time')}</th></tr></thead><tbody>
${(d.audit || []).map(x => `<tr data-arow="${esc((x.action + ' ' + (x.detail || '')).toLowerCase())}"><td>${esc(x.action)}</td><td>${esc(x.detail || '')}</td><td>${esc(new Date(x.at).toLocaleString())}</td></tr>`).join('')}
</tbody></table></div>${(d.audit || []).length ? '' : `<p class="muted center" style="padding:16px">${t('কোনো লগ নেই', 'No log entries')}</p>`}</div>
</main>`, { admin: true, menu: 'admin', active: tab });
      $$('[data-a]').forEach(b => b.onclick = async () => { const note = prompt(t('নোট (ঐচ্ছিক):', 'Note (optional):'), '') || ''; await api('/api/admin/act', { body: { ref: b.dataset.r, act: b.dataset.a, note }, admin: true }); admin(tab); });
      $$('[data-plan-act]').forEach(b => b.onclick = async () => { if (!confirm(t('৩০ দিনের প্ল্যান চালু করবেন?', 'Activate 30-day plan?'))) return; await api('/api/admin/plan', { body: { id: b.dataset.uid, plan: b.dataset.planAct, days: 30 }, admin: true }); admin(tab); });
      $$('[data-user-del]').forEach(b => b.onclick = async () => { if (!confirm(t('এই ইউজার মুছে ফেলবেন?', 'Delete this user?'))) return; await api('/api/admin/user-delete', { body: { id: b.dataset.userDel }, admin: true }); admin(tab); });
      const amsg = (m, bad) => { const el = $('#amsg'); if (el) el.innerHTML = `<div class="${bad ? 'err' : 'ok-msg'}" style="margin:12px 0">${ic(bad ? 'x' : 'check', 18)}${esc(m)}</div>`; };
      const paintAp = () => { const qv = ($('#ap-q').value || '').toLowerCase(), st = $('#ap-status').value, me = $('#ap-method').value;
        const list = (d.payments || []).filter(x => (!st || x.status === st) && (!me || x.method === me) && (!qv || [x.ref, x.userEmail, x.userName, x.sender, x.trx, x.note].join(' ').toLowerCase().includes(qv)));
        $('#ap-rows').innerHTML = list.map(x => `<tr><td>${esc(x.ref)}<div class="muted" style="font-size:12px">${esc(new Date(x.created).toLocaleString())}</div></td><td>${esc(x.userName)}<div class="muted" style="font-size:12px">${esc(x.userEmail)}</div></td><td>৳ ${fmt(x.amount)}</td><td>${esc(nm(x.method))}</td><td>${badge(x.status)}${x.adminNote ? `<div class="muted" style="font-size:12px">${esc(x.adminNote)}</div>` : ''}</td>
        <td>${['created','verifying'].includes(x.status) ? `<div class="acts"><button class="small green" data-ap-act="paid" data-ref="${esc(x.ref)}">${ic('check', 15)}Approve</button><button class="small red" data-ap-act="failed" data-ref="${esc(x.ref)}">${ic('x', 15)}Reject</button></div>` : ''}</td></tr>`).join('') || `<tr><td colspan="6" class="muted center">${t('কোনো পেমেন্ট মিলল না', 'No payments match')}</td></tr>`;
        $$('[data-ap-act]').forEach(b => b.onclick = async () => { const note = prompt(t('নোট (ঐচ্ছিক):', 'Note (optional):'), '') || '';
          await api('/api/admin/act', { body: { ref: b.dataset.ref, act: b.dataset.apAct, note }, admin: true }); admin(tab); }); };
      if ($('#ap-rows')) { paintAp(); ['ap-q','ap-status','ap-method'].forEach(id => { const el = document.getElementById(id); el.oninput = el.onchange = paintAp; }); }
      const apc = $('#ap-csv'); if (apc) apc.onclick = async () => { try { await dlCsv('/api/admin/export-csv?type=payments', 'admin-payments.csv'); } catch (x) { amsg(x.message, true); } };
      const gf = $('#gform'); if (gf) gf.onsubmit = async ev => { ev.preventDefault(); const fd = new FormData(ev.target);
        const body = { siteName: fd.get('siteName'), supportWhatsapp: fd.get('supportWhatsapp'), supportTelegram: fd.get('supportTelegram'), supportEmail: fd.get('supportEmail'),
          announcement: fd.get('announcement'), announcementEn: fd.get('announcementEn'), trialDays: Number(fd.get('trialDays')),
          priceStarter: Number(fd.get('priceStarter')), pricePro: Number(fd.get('pricePro')), priceBusiness: Number(fd.get('priceBusiness')),
          registrationOpen: fd.get('registrationOpen') === 'on', maintenance: fd.get('maintenance') === 'on', delBanglaQr: fd.get('delBanglaQr') === 'on' };
        const file = fd.get('banglaQr'); if (file && file.size) body.banglaQr = await fileData(file);
        try { await busy(ev.target.querySelector('button'), () => api('/api/admin/settings', { body, admin: true })); amsg(t('সাইট সেটিংস সেভ হয়েছে', 'Site settings saved')); } catch (x) { amsg(x.message, true); } };
      const auFilter = () => { const qv = ($('#au-q').value || '').toLowerCase(), pl = $('#au-plan').value;
        $$('[data-urow]').forEach(r => { r.style.display = (!qv || r.dataset.urow.includes(qv)) && (!pl || (pl === 'suspended' ? r.dataset.ususp === '1' : r.dataset.uplan === pl)) ? '' : 'none'; }); };
      if ($('#au-q')) { $('#au-q').oninput = auFilter; $('#au-plan').onchange = auFilter; }
      $$('[data-user-suspend]').forEach(b => b.onclick = async () => { const susp = b.dataset.susp === '1';
        if (!confirm(susp ? t('এই ইউজারকে স্থগিত করবেন? লগইন ও নতুন পেমেন্ট বন্ধ হবে।', 'Suspend this user? Login and new payments will stop.') : t('এই ইউজারকে আবার চালু করবেন?', 'Activate this user again?'))) return;
        await api('/api/admin/user-suspend', { body: { id: b.dataset.userSuspend, suspend: susp }, admin: true }); admin(tab); });
      $$('[data-user-trial]').forEach(b => b.onclick = async () => { const days = Number(prompt(t('কত দিন ট্রায়াল বাড়াবেন?', 'Extend trial by how many days?'), '3')); if (!days) return;
        await api('/api/admin/user-trial', { body: { id: b.dataset.userTrial, days }, admin: true }); amsg(t('ট্রায়াল বাড়ানো হয়েছে', 'Trial extended')); });
      $$('[data-user-key]').forEach(b => b.onclick = async () => { if (!confirm(t('নতুন API key তৈরি হবে, পুরনোটা বন্ধ হয়ে যাবে। নিশ্চিত?', 'A new API key will be created and the old one stops working. Sure?'))) return;
        const r = await api('/api/admin/user-apikey-reset', { body: { id: b.dataset.userKey }, admin: true }); prompt(t('নতুন API key (একবারই দেখা যাবে, ইউজারকে নিরাপদে দিন):', 'New API key (shown once, give it to the user securely):'), r.apiKey); });
      $$('[data-user-detail]').forEach(b => b.onclick = async () => { try { const r = await api('/api/admin/user-detail?id=' + encodeURIComponent(b.dataset.userDetail), A); const u = r.user;
        $('#au-detail').innerHTML = `<div class="set-sec"><h3>${ic('user', 17)}${esc(u.businessName || u.name)} ${u.suspended ? `<span class="badge red">${t('স্থগিত', 'Suspended')}</span>` : ''}</h3>
        <p class="muted">${esc(u.email)} · ${esc(u.phone)} · ${t('প্ল্যান:', 'Plan:')} ${esc(u.planLabel)} · API: ${bn(u.apiCalls)} ${t('বার', 'calls')}<br>
        ${t('ডিভাইস:', 'Devices:')} ${r.devices.map(x => esc(x.name) + (x.online ? ' (' + t('সংযুক্ত', 'online') + ')' : ' (' + t('সংযুক্ত নয়', 'offline') + ')')).join(', ') || '—'}</p>
        <div class="tw"><table><thead><tr><th>Ref</th><th>৳</th><th>${t('মাধ্যম', 'Method')}</th><th>${t('স্ট্যাটাস', 'Status')}</th></tr></thead><tbody>
        ${r.payments.slice(0, 20).map(x => `<tr><td>${esc(x.ref)}</td><td>${fmt(x.amount)}</td><td>${esc(nm(x.method))}</td><td>${badge(x.status)}</td></tr>`).join('')}</tbody></table></div></div>`;
        $('#au-detail').scrollIntoView({ behavior: 'smooth' }); } catch (x) { amsg(x.message, true); } });
      $$('[data-contact-status]').forEach(b => b.onclick = async () => { await api('/api/admin/contact-status', { body: { id: b.dataset.contactStatus, status: b.dataset.st }, admin: true }); admin(tab); });
      const aq = $('#audit-q'); if (aq) aq.oninput = () => { const qv = aq.value.toLowerCase(); $$('[data-arow]').forEach(r => { r.style.display = !qv || r.dataset.arow.includes(qv) ? '' : 'none'; }); };
    }
  } catch (x) { if (x.status === 401) { localStorage.removeItem('atok'); return adminLogin(); } page(`<main class="wrap"><div class="card">${err(x.message)}</div></main>`); }
}

// ---------- নতুন সেকশন (ইউজার) ----------
const listOf = (x, ...keys) => { if (Array.isArray(x)) return x; for (const k of keys.concat(['items'])) if (x && Array.isArray(x[k])) return x[k]; return []; };
const dt = v => v ? esc(new Date(v).toLocaleString()) : '—';
const pubUrl = h => location.origin + location.pathname + h;
const stBadge = s => { const m = { pending: ['clock', t('অপেক্ষায়', 'Pending'), 'amber'], approved: ['check', t('অনুমোদিত', 'Approved'), 'green'], rejected: ['x', t('প্রত্যাখ্যাত', 'Rejected'), 'red'], done: ['check', t('সম্পন্ন', 'Done'), 'green'], active: ['check', t('চালু', 'Active'), 'green'], paid: ['check', t('পরিশোধিত', 'Paid'), 'green'], unpaid: ['clock', t('বাকি', 'Unpaid'), 'amber'], partial: ['clock', t('আংশিক', 'Partial'), 'amber'], sent: ['check', t('পাঠানো হয়েছে', 'Sent'), 'green'] }[s]; return m ? `<span class="badge ${m[2]}">${ic(m[0], 13)}${m[1]}</span>` : badge(s || '—'); };
function goCheckout(r) { const u = r && (r.checkoutUrl || r.url); if (u && u.includes('#/')) { location.hash = u.slice(u.indexOf('#')); return; } if (u && /^https?:/.test(u)) { location.href = u; return; } if (r && r.ref) location.hash = '#/c/' + r.ref; }
const emptyMsg = m => `<p class="muted center" style="padding:18px 0 6px">${esc(m)}</p>`;
const secHead = (icon, bnT, enT, bnS, enS) => `<h2 style="font-size:19px">${ic(icon, 20)}${t(bnT, enT)}</h2>${bnS ? `<p class="muted">${t(bnS, enS)}</p>` : ''}`;
async function loadStoreSwitcher() {
  const sel = $('#store-switch'); if (!sel) return;
  try { const stores = listOf(await api('/api/stores'), 'stores');
    sel.innerHTML = `<option value="">${t('প্রধান দোকান', 'Main store')}</option>` + stores.map(s => `<option value="${esc(s.id)}">${esc(s.name || s.businessName || s.id)}</option>`).join('');
    sel.value = localStorage.getItem('storeId') || ''; if (sel.value !== (localStorage.getItem('storeId') || '')) { localStorage.removeItem('storeId'); sel.value = ''; }
  } catch (e) { /* দোকান না থাকলে প্রধান দোকানই চলবে */ }
  sel.onchange = () => { if (sel.value) localStorage.setItem('storeId', sel.value); else localStorage.removeItem('storeId'); toast(t('দোকান বাছা হয়েছে', 'Store selected')); };
}
async function loadReferral() {
  const el = $('#referral-box'); if (!el) return;
  try { const r = await api('/api/referral'); const code = r.code || r.referralCode || '';
    el.innerHTML = `<div class="kv"><span>${t('আপনার কোড', 'Your code')}</span><b>${esc(code || '—')}</b></div>
    <div class="kv"><span>${t('রেফারেল সংখ্যা', 'Referrals')}</span><b>${bn(r.referrals ?? r.count ?? 0)}</b></div>
    <div class="kv"><span>${t('অর্জিত ফ্রি দিন', 'Free days earned')}</span><b>${bn(r.daysEarned ?? 0)}</b></div>
    ${code ? `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px"><button type="button" class="small ghost" data-copy="${esc(code)}">${ic('copy', 15)}${t('কোড কপি করুন', 'Copy code')}</button><a class="small ghost" style="text-decoration:none" target="_blank" href="https://wa.me/?text=${encodeURIComponent(t('আমার রেফারেল কোড: ', 'My referral code: ') + code)}">WhatsApp</a></div>` : ''}`;
  } catch (x) { el.innerHTML = `<p class="muted">${esc(x.message)}</p>`; }
}
async function loadUserSection(section) {
  const el = $('#sec-' + section); if (!el) return;
  try {
    if (section === 'invoices') await secInvoices(el);
    else if (section === 'shop') await secShop(el);
    else if (section === 'coupons') await secCoupons(el, false);
    else if (section === 'refunds') await secRefunds(el);
    else if (section === 'customers') await secCustomers(el);
    else if (section === 'team') await secTeam(el);
    else if (section === 'reminders') await secReminders(el);
    else if (section === 'reports') await secReports(el, 7);
    else if (section === 'stores') await secStores(el);
  } catch (x) { el.innerHTML = secHead('alert', 'লোড হয়নি', 'Could not load') + err(x.message) + `<button type="button" class="small ghost" id="sec-retry">${ic('refresh', 15)}${t('আবার চেষ্টা করুন', 'Try again')}</button>`;
    const rb = $('#sec-retry'); if (rb) rb.onclick = () => loadUserSection(section); }
}
const invTotal = v => v.total != null ? Number(v.total) : (v.items || []).reduce((a, i) => a + Number(i.qty || 1) * Number(i.price || 0), 0);
async function secInvoices(el) {
  const list = listOf(await api('/api/invoices'), 'invoices');
  const itemRow = () => `<div class="inv-item"><div class="field">${ic('list', 16)}<input class="ii-name" placeholder="${t('পণ্য/সেবার নাম', 'Item name')}" required></div><input class="ii-qty" type="number" min="1" step="1" value="1" aria-label="${t('পরিমাণ', 'Qty')}"><input class="ii-price" type="number" min="0" step="0.01" placeholder="${t('দাম ৳', 'Price ৳')}" required><button type="button" class="sender-del ii-del" aria-label="${t('মুছুন', 'Remove')}">${ic('trash', 16)}</button></div>`;
  el.innerHTML = secHead('file-text', 'ইনভয়েস', 'Invoices', 'গ্রাহককে ইনভয়েস লিংক পাঠান — তিনি পুরো বা আংশিক টাকা দিতে পারবেন।', 'Send customers an invoice link — they can pay in full or in part.') +
  `<form id="inv-form"><div class="set-grid2"><div>${field('user', `name="customer" placeholder="${t('গ্রাহকের নাম', 'Customer name')}" required`)}</div>
  <div>${field('phone', `name="phone" placeholder="${t('মোবাইল নম্বর', 'Mobile number')}" inputmode="numeric"`)}</div>
  <div>${field('mail', `name="email" type="email" placeholder="${t('ইমেইল (ঐচ্ছিক)', 'Email (optional)')}"`)}</div>
  <div><label class="lb" style="margin-top:0">${t('শেষ তারিখ (ঐচ্ছিক)', 'Due date (optional)')}</label><input name="dueDate" type="date"></div></div>
  <div id="inv-items">${itemRow()}</div><button type="button" class="small ghost" id="inv-add">${ic('plus', 15)}${t('আরেকটি আইটেম', 'Add item')}</button>
  ${field('list', `name="note" placeholder="${t('নোট (ঐচ্ছিক)', 'Note (optional)')}"`)}
  <button type="submit">${ic('plus', 18)}${t('ইনভয়েস তৈরি করুন', 'Create invoice')}</button></form>
  <h3 style="margin:22px 0 6px">${t('আপনার ইনভয়েস', 'Your invoices')}</h3>
  ${list.length ? `<div class="tw"><table><thead><tr><th>Ref</th><th>${t('গ্রাহক', 'Customer')}</th><th>${t('মোট', 'Total')}</th><th>${t('দেওয়া হয়েছে', 'Paid')}</th><th>${t('বাকি', 'Due')}</th><th>${t('অবস্থা', 'Status')}</th><th></th></tr></thead><tbody>
  ${list.map(v => { const tot = invTotal(v), paid = Number(v.paid ?? v.paidAmount ?? 0), due = v.due != null ? Number(v.due) : Math.max(0, tot - paid); const link = pubUrl('#/invoice/' + v.ref);
    return `<tr><td><a href="#/invoice/${esc(v.ref)}">${esc(v.ref)}</a><div class="muted" style="font-size:12px">${dt(v.createdAt || v.created)}</div></td><td>${esc(v.customer || '—')}<div class="muted" style="font-size:12px">${esc(v.phone || '')}</div></td><td>৳ ${fmt(tot)}</td><td>৳ ${fmt(paid)}</td><td>৳ ${fmt(due)}</td><td>${stBadge(v.status || (due <= 0 ? 'paid' : paid > 0 ? 'partial' : 'unpaid'))}</td>
    <td><div class="acts"><button type="button" class="small ghost" data-copy="${esc(link)}">${ic('copy', 14)}${t('লিংক', 'Link')}</button><a class="small ghost" style="text-decoration:none" target="_blank" href="https://wa.me/${esc(String(v.phone || '').replace(/\D/g, '').replace(/^0/, '880'))}?text=${encodeURIComponent(link)}">WhatsApp</a><button type="button" class="small red" data-inv-del="${esc(v.ref)}">${ic('trash', 14)}</button></div></td></tr>`; }).join('')}</tbody></table></div>` : emptyMsg(t('এখনো কোনো ইনভয়েস নেই', 'No invoices yet'))}`;
  const bindDel = () => $$('.ii-del').forEach(b => b.onclick = () => { if ($$('.inv-item').length > 1) b.closest('.inv-item').remove(); });
  bindDel(); $('#inv-add').onclick = () => { $('#inv-items').insertAdjacentHTML('beforeend', itemRow()); bindDel(); };
  $('#inv-form').onsubmit = async ev => { ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target));
    const items = $$('.inv-item').map(r => ({ name: r.querySelector('.ii-name').value.trim(), qty: Number(r.querySelector('.ii-qty').value || 1), price: Number(r.querySelector('.ii-price').value || 0) })).filter(i => i.name);
    const body = { customer: f.customer, phone: f.phone, email: f.email, items, note: f.note, dueDate: f.dueDate || undefined, storeId: localStorage.getItem('storeId') || undefined };
    try { const r = await busy(ev.target.querySelector('button[type=submit]'), () => api('/api/invoices', { body })); toast(t('ইনভয়েস তৈরি হয়েছে', 'Invoice created'));
      const ref = (r.invoice || r).ref; if (ref) copyText(pubUrl('#/invoice/' + ref)); secInvoices(el); } catch (x) { toast(x.message); } };
  $$('[data-inv-del]').forEach(b => b.onclick = async () => { if (!confirm(t('এই ইনভয়েস মুছে ফেলবেন?', 'Delete this invoice?'))) return;
    try { await api('/api/invoices/delete', { body: { ref: b.dataset.invDel } }); secInvoices(el); } catch (x) { toast(x.message); } });
}
async function secShop(el) {
  let shop = {}; try { const r = await api('/api/shop'); shop = r.shop || r || {}; } catch (e) { shop = {}; }
  const link = shop.slug ? pubUrl('#/shop/' + shop.slug) : '';
  el.innerHTML = secHead('shop', 'পেমেন্ট পেজ', 'Payment page', 'নিজের পেমেন্ট পেজের লিংক শেয়ার করুন — গ্রাহক নিজে পরিমাণ বসিয়ে টাকা দিতে পারবে।', 'Share your payment page link — customers enter the amount and pay.') +
  `<form id="shop-form"><div class="set-grid2"><div><label class="lb" style="margin-top:0">${t('লিংকের নাম (slug)', 'Link name (slug)')}</label>${field('link', `name="slug" placeholder="my-shop" value="${esc(shop.slug || '')}" required`)}</div>
  <div><label class="lb" style="margin-top:0">${t('পেজের নাম', 'Page name')}</label>${field('store', `name="name" placeholder="${t('আপনার ব্যবসার নাম', 'Your business name')}" value="${esc(shop.name || '')}"`)}</div></div>
  <label class="lb">${t('বিবরণ', 'Description')}</label><textarea name="desc" placeholder="${t('গ্রাহককে যা দেখাতে চান', 'What customers will see')}">${esc(shop.desc || shop.description || '')}</textarea>
  <label class="sw" style="margin:14px 0"><input type="checkbox" name="enabled" ${shop.enabled === false ? '' : 'checked'}><s></s>${t('পেজ চালু আছে', 'Page is live')}</label>
  <button type="submit">${ic('check', 18)}${t('পেমেন্ট পেজ সেভ করুন', 'Save payment page')}</button></form>
  ${link ? `<div class="set-sec" style="margin-top:16px"><h3>${ic('link', 17)}${t('আপনার পেমেন্ট পেজের লিংক', 'Your payment page link')}</h3>
  <div class="keyrow"><code>${esc(link)}</code><button type="button" class="copy" data-copy="${esc(link)}">${ic('copy', 15)}${t('কপি', 'Copy')}</button>
  <a class="small ghost" style="text-decoration:none" target="_blank" href="https://wa.me/?text=${encodeURIComponent(link)}">WhatsApp</a>
  <a class="small ghost" style="text-decoration:none" href="#/shop/${esc(shop.slug)}">${t('দেখুন', 'View')}</a></div></div>` : ''}`;
  $('#shop-form').onsubmit = async ev => { ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target));
    const body = { slug: String(f.slug || '').trim().toLowerCase().replace(/[^a-z0-9-]/g, '-'), name: f.name, desc: f.desc, enabled: !!f.enabled };
    try { await busy(ev.target.querySelector('button'), () => api('/api/shop', { body })); toast(t('পেমেন্ট পেজ সেভ হয়েছে', 'Payment page saved')); secShop(el); } catch (x) { toast(x.message); } };
}
async function secCoupons(el, adminFlag) {
  const base = adminFlag ? '/api/admin/coupons' : '/api/coupons';
  const list = listOf(await api(base, { admin: adminFlag }), 'coupons');
  el.innerHTML = secHead('ticket', adminFlag ? 'কুপন কোড' : 'কুপন', adminFlag ? 'Coupon codes' : 'Coupons',
    adminFlag ? 'ইউজাররা Billing থেকে এই কোড ব্যবহার করে ফ্রি দিন/ছাড় পাবে।' : 'গ্রাহক ইনভয়েস ও পেমেন্ট পেজে এই কোড ব্যবহার করে ছাড় পাবে।',
    adminFlag ? 'Users redeem these codes in Billing for free days/discounts.' : 'Customers use these codes on invoices and your payment page for a discount.') +
  `<form id="cpn-form"><div class="set-grid2">
  <div>${field('ticket', `name="code" placeholder="${t('কোড (যেমন EID100)', 'Code (e.g. EID100)')}" required`)}</div>
  <div><select name="type" class="wallet-type" style="padding:14px 10px"><option value="percent">${t('শতাংশ ছাড় (%)', 'Percent off (%)')}</option><option value="fixed">${t('নির্দিষ্ট টাকা ছাড় (৳)', 'Fixed amount off (৳)')}</option></select></div>
  <div>${field('percent', `name="value" type="number" min="1" step="0.01" placeholder="${t('ছাড়ের পরিমাণ', 'Discount value')}" required`)}</div>
  <div>${field('wallet', `name="minAmount" type="number" min="0" step="0.01" placeholder="${t('সর্বনিম্ন পেমেন্ট (৳, ঐচ্ছিক)', 'Minimum payment (৳, optional)')}"`)}</div>
  <div>${field('users', `name="maxUses" type="number" min="1" step="1" placeholder="${t('সর্বোচ্চ ব্যবহার (ঐচ্ছিক)', 'Max uses (optional)')}"`)}</div>
  <div>${field('clock', `name="expiresDays" type="number" min="1" step="1" placeholder="${t('মেয়াদ (দিন, ঐচ্ছিক)', 'Expires in days (optional)')}"`)}</div></div>
  <button type="submit">${ic('plus', 18)}${t('কুপন তৈরি করুন', 'Create coupon')}</button></form>
  ${list.length ? `<div class="tw" style="margin-top:16px"><table><thead><tr><th>${t('কোড', 'Code')}</th><th>${t('ছাড়', 'Discount')}</th><th>${t('সর্বনিম্ন', 'Minimum')}</th><th>${t('ব্যবহার', 'Used')}</th><th>${t('মেয়াদ শেষ', 'Expires')}</th><th></th></tr></thead><tbody>
  ${list.map(c => `<tr><td><b>${esc(c.code)}</b></td><td>${c.type === 'percent' ? bn(c.value) + '%' : '৳ ' + fmt(c.value || 0)}</td><td>${c.minAmount ? '৳ ' + fmt(c.minAmount) : '—'}</td><td>${bn(c.used ?? c.uses ?? 0)}${c.maxUses ? ' / ' + bn(c.maxUses) : ''}</td><td>${dt(c.expiresAt || c.expires)}</td>
  <td><div class="acts"><button type="button" class="small ghost" data-copy="${esc(c.code)}">${ic('copy', 14)}</button><button type="button" class="small red" data-cpn-del="${esc(c.code)}">${ic('trash', 14)}</button></div></td></tr>`).join('')}</tbody></table></div>` : emptyMsg(t('এখনো কোনো কুপন নেই', 'No coupons yet'))}`;
  $('#cpn-form').onsubmit = async ev => { ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target));
    const body = { code: String(f.code || '').trim().toUpperCase(), type: f.type, value: Number(f.value), minAmount: f.minAmount ? Number(f.minAmount) : undefined, maxUses: f.maxUses ? Number(f.maxUses) : undefined, expiresDays: f.expiresDays ? Number(f.expiresDays) : undefined };
    try { await busy(ev.target.querySelector('button'), () => api(base, { body, admin: adminFlag })); toast(t('কুপন তৈরি হয়েছে', 'Coupon created')); secCoupons(el, adminFlag); } catch (x) { toast(x.message); } };
  $$('[data-cpn-del]').forEach(b => b.onclick = async () => { if (!confirm(t('এই কুপন মুছে ফেলবেন?', 'Delete this coupon?'))) return;
    try { await api(base + '/delete', { body: { code: b.dataset.cpnDel }, admin: adminFlag }); secCoupons(el, adminFlag); } catch (x) { toast(x.message); } });
}
async function secRefunds(el) {
  const list = listOf(await api('/api/refunds'), 'refunds');
  el.innerHTML = secHead('refresh', 'রিফান্ড', 'Refunds', 'সফল পেমেন্টের রিফান্ড অনুরোধ পাঠান।', 'Request a refund for a successful payment.') +
  `<form id="rf-form"><div class="set-grid2"><div>${field('list', `name="ref" placeholder="${t('পেমেন্ট Ref', 'Payment ref')}" required`)}</div>
  <div>${field('wallet', `name="amount" type="number" min="1" step="0.01" placeholder="${t('পরিমাণ (৳)', 'Amount (৳)')}" required`)}</div></div>
  ${field('message', `name="reason" placeholder="${t('কারণ', 'Reason')}"`)}
  <button type="submit">${ic('send', 18)}${t('রিফান্ড অনুরোধ পাঠান', 'Send refund request')}</button></form>
  ${list.length ? `<div class="tw" style="margin-top:16px"><table><thead><tr><th>Ref</th><th>৳</th><th>${t('কারণ', 'Reason')}</th><th>${t('অবস্থা', 'Status')}</th><th>${t('সময়', 'Time')}</th></tr></thead><tbody>
  ${list.map(r => `<tr><td>${esc(r.ref || '—')}</td><td>৳ ${fmt(r.amount || 0)}</td><td>${esc(r.reason || '—')}${r.note ? `<div class="muted" style="font-size:12px">${esc(r.note)}</div>` : ''}</td><td>${stBadge(r.status)}</td><td>${dt(r.createdAt || r.created)}</td></tr>`).join('')}</tbody></table></div>` : emptyMsg(t('কোনো রিফান্ড অনুরোধ নেই', 'No refund requests'))}`;
  $('#rf-form').onsubmit = async ev => { ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target));
    try { await busy(ev.target.querySelector('button'), () => api('/api/refunds', { body: { ref: f.ref.trim(), amount: Number(f.amount), reason: f.reason } })); toast(t('রিফান্ড অনুরোধ পাঠানো হয়েছে', 'Refund request sent')); secRefunds(el); } catch (x) { toast(x.message); } };
}
async function secCustomers(el) {
  const list = listOf(await api('/api/customers'), 'customers');
  el.innerHTML = secHead('users', 'গ্রাহক', 'Customers', 'যারা আপনার কাছে টাকা দিয়েছেন তাদের তালিকা।', 'People who have paid you.') +
  `<div class="filters"><div class="field">${ic('search', 17)}<input id="cus-q" placeholder="${t('নাম / নম্বর খুঁজুন', 'Search name / number')}"></div></div>
  ${list.length ? `<div class="tw"><table><thead><tr><th>${t('গ্রাহক', 'Customer')}</th><th>${t('পেমেন্ট', 'Payments')}</th><th>${t('মোট টাকা', 'Total paid')}</th><th>${t('শেষ পেমেন্ট', 'Last payment')}</th><th></th></tr></thead><tbody>
  ${list.map(c => `<tr data-cus="${esc(((c.name || '') + ' ' + (c.phone || '') + ' ' + (c.key || '')).toLowerCase())}"><td><b>${esc(c.name || c.key || '—')}</b><div class="muted" style="font-size:12px">${esc(c.phone || '')}</div></td><td>${bn(c.count || 0)}</td><td>৳ ${fmt(c.total || 0)}</td><td>${dt(c.lastAt)}</td>
  <td>${c.phone ? `<a class="small ghost" style="text-decoration:none" target="_blank" href="https://wa.me/${esc(String(c.phone).replace(/\D/g, '').replace(/^0/, '880'))}">WhatsApp</a>` : ''}</td></tr>`).join('')}</tbody></table></div>` : emptyMsg(t('এখনো কোনো গ্রাহক নেই', 'No customers yet'))}`;
  const q = $('#cus-q'); if (q) q.oninput = () => { const v = q.value.toLowerCase(); $$('[data-cus]').forEach(r => { r.style.display = !v || r.dataset.cus.includes(v) ? '' : 'none'; }); };
}
async function secTeam(el) {
  const r = await api('/api/team'); const members = listOf(r, 'members'), invites = listOf(r, 'invites');
  el.innerHTML = secHead('users', 'টিম', 'Team', 'টিম সদস্য যোগ করুন — আমন্ত্রণ লিংক পাঠালে তারা আপনার ড্যাশবোর্ডে ঢুকতে পারবে।', 'Add team members — send them the invite link to access your dashboard.') +
  `<form id="team-form" style="display:flex;gap:8px;flex-wrap:wrap"><div class="field" style="flex:1 1 240px;margin:0">${ic('mail', 17)}<input name="email" type="email" placeholder="${t('সদস্যের ইমেইল', 'Member email')}" required></div>
  <button type="submit" class="small" style="padding:13px 20px">${ic('send', 16)}${t('আমন্ত্রণ পাঠান', 'Invite')}</button></form><div id="team-msg"></div>
  <h3 style="margin:20px 0 6px">${t('সদস্য', 'Members')}</h3>
  ${members.length ? `<div class="tw"><table><thead><tr><th>${t('সদস্য', 'Member')}</th><th>${t('ভূমিকা', 'Role')}</th><th>${t('অবস্থা', 'Status')}</th><th></th></tr></thead><tbody>
  ${members.map(m => `<tr><td><b>${esc(m.name || m.email || '—')}</b><div class="muted" style="font-size:12px">${esc(m.email || '')}</div></td><td>${esc(m.role || t('সদস্য', 'Member'))}</td><td>${stBadge(m.status || 'active')}</td>
  <td><button type="button" class="small red" data-team-revoke="${esc(m.email || '')}">${t('সরান', 'Remove')}</button></td></tr>`).join('')}</tbody></table></div>` : emptyMsg(t('এখনো কোনো টিম সদস্য নেই', 'No team members yet'))}
  ${invites.length ? `<h3 style="margin:20px 0 6px">${t('অপেক্ষমাণ আমন্ত্রণ', 'Pending invites')}</h3><div class="tw"><table><thead><tr><th>${t('ইমেইল', 'Email')}</th><th>${t('কোড', 'Code')}</th><th></th></tr></thead><tbody>
  ${invites.map(v => { const link = v.code ? pubUrl('#/team/' + v.code) : ''; return `<tr><td>${esc(v.email || '—')}</td><td><code>${esc(v.code || '—')}</code></td>
  <td><div class="acts">${link ? `<button type="button" class="small ghost" data-copy="${esc(link)}">${ic('copy', 14)}${t('লিংক', 'Link')}</button>` : ''}<button type="button" class="small red" data-team-revoke="${esc(v.email || '')}">${t('বাতিল', 'Revoke')}</button></div></td></tr>`; }).join('')}</tbody></table></div>` : ''}`;
  $('#team-form').onsubmit = async ev => { ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target));
    try { const x = await busy(ev.target.querySelector('button'), () => api('/api/team/invite', { body: { email: f.email.trim() } }));
      const link = x.code ? pubUrl('#/team/' + x.code) : '';
      $('#team-msg').innerHTML = `<div class="ok-msg" style="margin-top:12px">${ic('check', 18)}<span>${t('আমন্ত্রণ তৈরি হয়েছে। এই লিংকটি পাঠান:', 'Invite created. Send this link:')}</span></div>${link ? `<div class="keyrow"><code>${esc(link)}</code><button type="button" class="copy" data-copy="${esc(link)}">${ic('copy', 15)}${t('কপি', 'Copy')}</button><a class="small ghost" style="text-decoration:none" target="_blank" href="https://wa.me/?text=${encodeURIComponent(link)}">WhatsApp</a></div>` : ''}`;
    } catch (x) { toast(x.message); } };
  $$('[data-team-revoke]').forEach(b => b.onclick = async () => { if (!confirm(t('এই সদস্য/আমন্ত্রণ সরিয়ে ফেলবেন?', 'Remove this member/invite?'))) return;
    try { await api('/api/team/revoke', { body: { email: b.dataset.teamRevoke } }); secTeam(el); } catch (x) { toast(x.message); } });
}
async function secReminders(el) {
  const list = listOf(await api('/api/reminders'), 'reminders');
  el.innerHTML = secHead('bell', 'রিমাইন্ডার', 'Reminders', 'বাকি পেমেন্টের জন্য মনে করিয়ে দেওয়ার সময় ঠিক করুন।', 'Schedule reminders for unpaid payments.') +
  `<form id="rem-form"><div class="set-grid2"><div>${field('list', `name="ref" placeholder="${t('পেমেন্ট Ref', 'Payment ref')}" required`)}</div>
  <div>${field('phone', `name="phone" placeholder="${t('গ্রাহকের মোবাইল', 'Customer mobile')}" inputmode="numeric"`)}</div>
  <div><label class="lb" style="margin-top:0">${t('কখন মনে করাবেন', 'Remind at')}</label><input name="at" type="datetime-local" required></div>
  <div>${field('message', `name="note" placeholder="${t('নোট (ঐচ্ছিক)', 'Note (optional)')}"`)}</div></div>
  <button type="submit">${ic('bell', 18)}${t('রিমাইন্ডার সেট করুন', 'Set reminder')}</button></form>
  ${list.length ? `<div class="tw" style="margin-top:16px"><table><thead><tr><th>Ref</th><th>${t('সময়', 'Time')}</th><th>${t('নোট', 'Note')}</th><th>${t('অবস্থা', 'Status')}</th><th></th></tr></thead><tbody>
  ${list.map(r => `<tr><td>${esc(r.ref || '—')}<div class="muted" style="font-size:12px">${esc(r.phone || '')}</div></td><td>${dt(r.at || r.dueAt)}</td><td>${esc(r.note || '—')}</td><td>${stBadge(r.done ? 'done' : (r.status || 'pending'))}</td>
  <td><div class="acts"><button type="button" class="small ghost" data-rem-resend="${esc(r.ref || '')}" data-phone="${esc(r.phone || '')}">${ic('send', 14)}${t('আবার পাঠান', 'Resend')}</button>
  ${r.done ? '' : `<button type="button" class="small green" data-rem-done="${esc(r.id)}">${ic('check', 14)}${t('হয়েছে', 'Done')}</button>`}</div></td></tr>`).join('')}</tbody></table></div>` : emptyMsg(t('কোনো রিমাইন্ডার নেই', 'No reminders'))}`;
  $('#rem-form').onsubmit = async ev => { ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target));
    try { await busy(ev.target.querySelector('button'), () => api('/api/reminders', { body: { ref: f.ref.trim(), at: new Date(f.at).getTime(), note: f.note, phone: f.phone } })); toast(t('রিমাইন্ডার সেট হয়েছে', 'Reminder set')); secReminders(el); } catch (x) { toast(x.message); } };
  $$('[data-rem-done]').forEach(b => b.onclick = async () => { try { await api('/api/reminders/done', { body: { id: b.dataset.remDone } }); secReminders(el); } catch (x) { toast(x.message); } });
  $$('[data-rem-resend]').forEach(b => b.onclick = async () => { try { const r = await api('/api/reminders/resend', { body: { ref: b.dataset.remResend, phone: b.dataset.phone } });
    if (r.whatsappUrl) window.open(r.whatsappUrl, '_blank'); else if (r.checkoutUrl) copyText(r.checkoutUrl); toast(t('রিমাইন্ডার তৈরি হয়েছে', 'Reminder ready')); } catch (x) { toast(x.message); } });
}
async function secReports(el, days) {
  const r = await api('/api/reports?days=' + days);
  const dayList = listOf(r, 'days'); const totals = r.totals || {};
  const label = k => ({ paid: t('সফল টাকা', 'Paid amount'), amount: t('মোট টাকা', 'Total amount'), count: t('পেমেন্ট সংখ্যা', 'Payments'), paidCount: t('সফল পেমেন্ট', 'Paid payments'), pending: t('পেন্ডিং', 'Pending'), failed: t('ব্যর্থ', 'Failed'), total: t('মোট', 'Total'), refunds: t('রিফান্ড', 'Refunds'), customers: t('গ্রাহক', 'Customers') }[k] || k);
  const entries = Array.isArray(totals) ? totals.map(x => [x.label || x.key || '', x.value ?? x.amount ?? x.count]) : Object.entries(totals);
  el.innerHTML = secHead('chart', 'রিপোর্ট', 'Reports') +
  `<div class="filters"><select id="rep-days" class="wallet-type">${[7, 14, 30, 90].map(d => `<option value="${d}" ${d === days ? 'selected' : ''}>${t('গত ', 'Last ') + bn(d) + t(' দিন', ' days')}</option>`).join('')}</select></div>
  ${entries.length ? `<div class="stats" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr))">${entries.map(([k, v], i) => `<div class="stat" style="--i:${i}"><div class="i ${['g', 'b', 'a'][i % 3]}">${ic('chart', 20)}</div><b>${(/amount/i.test(k) || ['paid', 'total', 'refunds'].includes(k)) && Number(v) >= 100 ? '৳ ' + fmt(v) : bn(v ?? 0)}</b><span>${esc(label(k))}</span></div>`).join('')}</div>` : ''}
  ${dayList.length && dayList[0].date ? `<div class="set-sec"><h3>${ic('trend', 17)}${t('দিন অনুযায়ী সফল পেমেন্ট', 'Paid by day')}</h3>${chartSvg(dayList)}</div>` : ''}
  ${dayList.length ? `<div class="tw"><table><thead><tr><th>${t('তারিখ', 'Date')}</th><th>${t('পেমেন্ট', 'Payments')}</th><th>৳</th></tr></thead><tbody>
  ${dayList.map(d => `<tr><td>${esc(d.date || dt(d.at))}</td><td>${bn(d.count ?? d.paidCount ?? 0)}</td><td>৳ ${fmt(d.amount ?? d.paid ?? 0)}</td></tr>`).join('')}</tbody></table></div>` : emptyMsg(t('এই সময়ে কোনো ডাটা নেই', 'No data for this period'))}`;
  $('#rep-days').onchange = ev => secReports(el, Number(ev.target.value)).catch(x => toast(x.message));
}
async function secStores(el) {
  const stores = listOf(await api('/api/stores'), 'stores');
  const byId = {}; stores.forEach(s => { byId[s.id] = s; });
  const wnum = (s, k) => { const w = (s.wallets || {})[k]; return w ? (typeof w === 'string' ? w : (w.number || '')) : ''; };
  const senders = s => (s.smsSenders || []).map(x => typeof x === 'string' ? x : (x.name || x.number || '')).filter(Boolean).join(', ');
  el.innerHTML = secHead('layers', 'দোকান', 'Stores', 'একাধিক দোকান/ব্রাঞ্চের আলাদা ওয়ালেট নম্বর রাখুন। উপরের দোকান বাছাই থেকে সক্রিয় দোকান বদলান।', 'Keep separate wallet numbers per shop/branch. Switch the active store from the selector above.') +
  `<form id="store-form" style="display:flex;gap:8px;flex-wrap:wrap"><div class="field" style="flex:1 1 240px;margin:0">${ic('store', 17)}<input name="name" placeholder="${t('নতুন দোকানের নাম', 'New store name')}" required></div>
  <button type="submit" class="small" style="padding:13px 20px">${ic('plus', 16)}${t('দোকান যোগ করুন', 'Add store')}</button></form>
  ${stores.length ? stores.map(s => `<div class="set-sec" style="margin-top:16px"><h3>${ic('store', 17)}${esc(s.name || s.id)} ${localStorage.getItem('storeId') === String(s.id) ? `<span class="badge green">${t('সক্রিয়', 'Active')}</span>` : ''}</h3>
  <form data-store-form="${esc(s.id)}"><div class="set-grid2">
  <div><label class="lb" style="margin-top:0">${t('দোকানের নাম', 'Store name')}</label>${field('store', `name="name" value="${esc(s.name || '')}"`)}</div>
  <div><label class="lb" style="margin-top:0">${t('ব্যবসার নাম (চেকআউটে দেখাবে)', 'Business name (at checkout)')}</label>${field('user', `name="businessName" value="${esc(s.businessName || '')}"`)}</div>
  <div><label class="lb" style="margin-top:0">bKash</label>${field('phone', `name="w_bkash" placeholder="01XXXXXXXXX" value="${esc(wnum(s, 'bkash'))}" inputmode="numeric"`)}</div>
  <div><label class="lb" style="margin-top:0">Nagad</label>${field('phone', `name="w_nagad" placeholder="01XXXXXXXXX" value="${esc(wnum(s, 'nagad'))}" inputmode="numeric"`)}</div>
  <div><label class="lb" style="margin-top:0">Rocket</label>${field('phone', `name="w_rocket" placeholder="01XXXXXXXXX" value="${esc(wnum(s, 'rocket'))}" inputmode="numeric"`)}</div>
  <div><label class="lb" style="margin-top:0">${t('SMS প্রেরক (কমা দিয়ে)', 'SMS senders (comma separated)')}</label>${field('mail', `name="smsSenders" placeholder="bKash, Nagad" value="${esc(senders(s))}"`)}</div></div>
  <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px"><button type="submit" class="small">${ic('check', 15)}${t('সেভ করুন', 'Save')}</button>
  <button type="button" class="small ghost" data-store-use="${esc(s.id)}">${t('এই দোকান ব্যবহার করুন', 'Use this store')}</button>
  <button type="button" class="small red" data-store-del="${esc(s.id)}">${ic('trash', 14)}${t('মুছুন', 'Delete')}</button></div></form></div>`).join('') : emptyMsg(t('এখনো কোনো অতিরিক্ত দোকান নেই', 'No extra stores yet'))}`;
  $('#store-form').onsubmit = async ev => { ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target));
    try { await busy(ev.target.querySelector('button'), () => api('/api/stores', { body: { name: f.name.trim() } })); toast(t('দোকান যোগ হয়েছে', 'Store added')); loadStoreSwitcher(); secStores(el); } catch (x) { toast(x.message); } };
  $$('[data-store-form]').forEach(form => form.onsubmit = async ev => { ev.preventDefault(); const id = form.dataset.storeForm, f = Object.fromEntries(new FormData(form));
    const wallets = Object.assign({}, (byId[id] || {}).wallets || {});
    ['bkash', 'nagad', 'rocket'].forEach(k => { const prev = wallets[k]; wallets[k] = Object.assign({}, typeof prev === 'object' ? prev : {}, { number: String(f['w_' + k] || '').replace(/\D/g, ''), type: (prev && prev.type) || 'Personal', enabled: true }); });
    const smsSenders = String(f.smsSenders || '').split(',').map(x => x.trim()).filter(Boolean).map(name => ({ name, number: '' }));
    try { await busy(form.querySelector('button[type=submit]'), () => api('/api/stores/save', { body: { id, name: f.name, businessName: f.businessName, wallets, smsSenders } })); toast(t('দোকান সেভ হয়েছে', 'Store saved')); loadStoreSwitcher(); secStores(el); } catch (x) { toast(x.message); } });
  $$('[data-store-use]').forEach(b => b.onclick = () => { localStorage.setItem('storeId', b.dataset.storeUse); loadStoreSwitcher(); toast(t('সক্রিয় দোকান বদল হয়েছে', 'Active store changed')); secStores(el); });
  $$('[data-store-del]').forEach(b => b.onclick = async () => { if (!confirm(t('এই দোকান মুছে ফেলবেন?', 'Delete this store?'))) return;
    try { await api('/api/stores/delete', { body: { id: b.dataset.storeDel } }); if (localStorage.getItem('storeId') === b.dataset.storeDel) localStorage.removeItem('storeId'); loadStoreSwitcher(); secStores(el); } catch (x) { toast(x.message); } });
}

// ---------- নতুন সেকশন (অ্যাডমিন) ----------
const NEW_ADMIN_TABS = ['arefunds', 'acoupons', 'suspicious', 'activity', 'expiring', 'admins', 'content', 'referrals'];
function genericTable(items, emptyBn, emptyEn) {
  if (!items.length) return emptyMsg(t(emptyBn, emptyEn));
  const keys = []; items.forEach(x => Object.keys(x || {}).forEach(k => { if (!keys.includes(k) && keys.length < 7) keys.push(k); }));
  const cell = v => v == null ? '—' : typeof v === 'boolean' ? (v ? t('হ্যাঁ', 'Yes') : t('না', 'No'))
    : typeof v === 'object' ? esc(JSON.stringify(v))
    : /^\d{12,}$/.test(String(v)) ? dt(Number(v)) : esc(v);
  return `<div class="tw"><table><thead><tr>${keys.map(k => `<th>${esc(k)}</th>`).join('')}</tr></thead><tbody>
  ${items.map(x => `<tr>${keys.map(k => `<td>${cell(x[k])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
async function adminExtra(tab) {
  const meta = { arefunds: ['refresh', 'রিফান্ড অনুরোধ', 'Refund requests'], acoupons: ['ticket', 'কুপন কোড', 'Coupon codes'],
    suspicious: ['alert', 'সন্দেহজনক কার্যকলাপ', 'Suspicious activity'], activity: ['activity', 'লাইভ কার্যকলাপ', 'Live activity'],
    expiring: ['clock', 'মেয়াদ শেষ হচ্ছে', 'Expiring soon'], admins: ['shield', 'অ্যাডমিন অ্যাকাউন্ট', 'Admin accounts'],
    content: ['file-text', 'ওয়েবসাইট লেখা', 'Website content'], referrals: ['gift', 'রেফারেল', 'Referrals'] }[tab];
  page(`<main class="wrap wide" data-sec="${tab}"><div class="card sec sec-${tab}" id="asec" style="margin-top:14px"><p class="muted center" style="padding:18px 0">${t('লোড হচ্ছে…', 'Loading…')}</p></div></main>`, { admin: true, menu: 'admin', active: tab });
  const el = $('#asec');
  try {
    if (tab === 'acoupons') { await secCoupons(el, true); return; }
    if (tab === 'arefunds') {
      const list = listOf(await api('/api/admin/refunds', { admin: true }), 'refunds');
      el.innerHTML = secHead(meta[0], meta[1], meta[2]) + (list.length ? `<div class="tw"><table><thead><tr><th>Ref</th><th>${t('ইউজার', 'User')}</th><th>৳</th><th>${t('কারণ', 'Reason')}</th><th>${t('অবস্থা', 'Status')}</th><th>${t('সময়', 'Time')}</th><th></th></tr></thead><tbody>
      ${list.map(r => `<tr><td>${esc(r.ref || '—')}</td><td>${esc(r.userName || r.userEmail || r.email || '—')}</td><td>৳ ${fmt(r.amount || 0)}</td><td>${esc(r.reason || '—')}</td><td>${stBadge(r.status)}</td><td>${dt(r.createdAt || r.created)}</td>
      <td>${['pending', 'requested', ''].includes(r.status || '') ? `<div class="acts"><button type="button" class="small green" data-rf-act="approve" data-id="${esc(r.id)}">${ic('check', 14)}${t('অনুমোদন', 'Approve')}</button><button type="button" class="small red" data-rf-act="reject" data-id="${esc(r.id)}">${ic('x', 14)}${t('প্রত্যাখ্যান', 'Reject')}</button></div>` : ''}</td></tr>`).join('')}</tbody></table></div>` : emptyMsg(t('কোনো রিফান্ড অনুরোধ নেই', 'No refund requests')));
      $$('[data-rf-act]').forEach(b => b.onclick = async () => { const note = prompt(t('নোট (ঐচ্ছিক):', 'Note (optional):'), '') || '';
        try { await api('/api/admin/refunds/act', { body: { id: b.dataset.id, act: b.dataset.rfAct, note }, admin: true }); adminExtra(tab); } catch (x) { toast(x.message); } });
      return;
    }
    if (tab === 'admins') {
      const list = listOf(await api('/api/admin/admins', { admin: true }), 'admins', 'users');
      el.innerHTML = secHead(meta[0], meta[1], meta[2], 'সাপোর্ট অ্যাডমিন অ্যাকাউন্ট যোগ করুন — তারা ইমেইল + পাসওয়ার্ড দিয়ে অ্যাডমিন লগইন করবে।', 'Add support admin accounts — they log in with email + password.') +
      `<form id="adm-form"><div class="set-grid2"><div>${field('user', `name="name" placeholder="${t('নাম', 'Name')}"`)}</div>
      <div>${field('mail', `name="email" type="email" placeholder="${t('ইমেইল', 'Email')}" required`)}</div>
      <div>${field('lock', `name="password" type="password" placeholder="${t('পাসওয়ার্ড', 'Password')}" required`)}</div></div>
      <button type="submit">${ic('plus', 18)}${t('অ্যাডমিন যোগ করুন', 'Add admin')}</button></form>
      ${list.length ? `<div class="tw" style="margin-top:16px"><table><thead><tr><th>${t('নাম', 'Name')}</th><th>${t('ইমেইল', 'Email')}</th><th>${t('ভূমিকা', 'Role')}</th><th></th></tr></thead><tbody>
      ${list.map(a => `<tr><td><b>${esc(a.name || '—')}</b></td><td>${esc(a.email || '—')}</td><td>${esc(a.role || 'support')}</td>
      <td><button type="button" class="small red" data-adm-del="${esc(a.email || '')}" data-id="${esc(a.id || '')}">${ic('trash', 14)}${t('মুছুন', 'Delete')}</button></td></tr>`).join('')}</tbody></table></div>` : emptyMsg(t('কোনো অতিরিক্ত অ্যাডমিন নেই', 'No extra admins'))}`;
      $('#adm-form').onsubmit = async ev => { ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target));
        try { await busy(ev.target.querySelector('button'), () => api('/api/admin/admins', { body: f, admin: true })); toast(t('অ্যাডমিন যোগ হয়েছে', 'Admin added')); adminExtra(tab); } catch (x) { toast(x.message); } };
      $$('[data-adm-del]').forEach(b => b.onclick = async () => { if (!confirm(t('এই অ্যাডমিন অ্যাকাউন্ট মুছে ফেলবেন?', 'Delete this admin account?'))) return;
        try { await api('/api/admin/admins/delete', { body: { email: b.dataset.admDel, id: b.dataset.id || undefined }, admin: true }); adminExtra(tab); } catch (x) { toast(x.message); } });
      return;
    }
    if (tab === 'content') {
      let g = {}; try { const ov = await api('/api/admin/overview', { admin: true }); g = ov.global || ov.content || {}; } catch (e) { /* ফাঁকা ফর্ম */ }
      const F = [['contentHomeTitle', t('হোম শিরোনাম (English)', 'Home title (English)'), 0], ['contentHomeTitleBn', t('হোম শিরোনাম (বাংলা)', 'Home title (Bangla)'), 0],
        ['contentHomeSub', t('হোম উপ-শিরোনাম (English)', 'Home subtitle (English)'), 1], ['contentHomeSubBn', t('হোম উপ-শিরোনাম (বাংলা)', 'Home subtitle (Bangla)'), 1],
        ['contentFaq', 'FAQ', 1], ['contentPricingNote', t('দামের নোট (English)', 'Pricing note (English)'), 1], ['contentPricingNoteBn', t('দামের নোট (বাংলা)', 'Pricing note (Bangla)'), 1]];
      el.innerHTML = secHead(meta[0], meta[1], meta[2], 'ওয়েবসাইটের লেখা এখান থেকে বদলান।', 'Edit the website copy here.') +
      `<form id="content-form">${F.map(([k, lab, area]) => `<label class="lb">${esc(lab)}</label>${area ? `<textarea name="${k}">${esc(g[k] || '')}</textarea>` : `<input name="${k}" value="${esc(g[k] || '')}">`}`).join('')}
      <button type="submit">${ic('check', 18)}${t('লেখা সেভ করুন', 'Save content')}</button></form><div id="content-msg"></div>`;
      $('#content-form').onsubmit = async ev => { ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target));
        try { await busy(ev.target.querySelector('button'), () => api('/api/admin/settings', { body: f, admin: true }));
          $('#content-msg').innerHTML = `<div class="ok-msg" style="margin-top:12px">${ic('check', 18)}<span>${t('ওয়েবসাইটের লেখা সেভ হয়েছে', 'Website content saved')}</span></div>`; }
        catch (x) { $('#content-msg').innerHTML = err(x.message); } };
      return;
    }
    const paths = { suspicious: '/api/admin/suspicious', activity: '/api/admin/activity', expiring: '/api/admin/expiring', referrals: '/api/admin/referrals' };
    const r = await api(paths[tab], { admin: true });
    const items = listOf(r, 'users', 'referrals', 'activity', 'suspicious');
    el.innerHTML = secHead(meta[0], meta[1], meta[2]) +
      (tab === 'activity' ? `<button type="button" class="small ghost" id="act-refresh" style="margin-bottom:12px">${ic('refresh', 14)}${t('রিফ্রেশ', 'Refresh')}</button>` : '') +
      genericTable(items, 'কিছু নেই', 'Nothing here');
    const ar = $('#act-refresh'); if (ar) ar.onclick = () => adminExtra(tab);
  } catch (x) { if (x.status === 401) { localStorage.removeItem('atok'); return adminLogin(); }
    el.innerHTML = secHead(meta[0], meta[1], meta[2]) + err(x.message) + `<button type="button" class="small ghost" id="asec-retry">${ic('refresh', 14)}${t('আবার চেষ্টা করুন', 'Try again')}</button>`;
    const rb = $('#asec-retry'); if (rb) rb.onclick = () => adminExtra(tab); }
}

// ---------- পাবলিক পেজ: ইনভয়েস / শপ / রিসিট / টিম ----------
async function invoicePage(ref) {
  document.title = t('ইনভয়েস', 'Invoice') + ' — ' + SITE;
  let r; try { r = await api('/api/invoice?ref=' + encodeURIComponent(ref)); } catch (x) { page(`<main class="wrap"><div class="card">${err(x.message)}</div></main>`); return; }
  const v = r.invoice || r, merchant = r.merchant || {};
  const tot = invTotal(v), paid = Number(v.paid ?? v.paidAmount ?? 0), due = v.due != null ? Number(v.due) : Math.max(0, tot - paid);
  page(`<main class="wrap"><div class="card"><div class="hero"><span class="lbl">${ic('file-text', 14)}${t('ইনভয়েস', 'Invoice')}</span>
  ${merchant.name || merchant.businessName ? `<div class="ref" style="font-size:15px;opacity:.95">${esc(merchant.businessName || merchant.name)}</div>` : ''}
  <div class="amount">৳ ${fmt(due > 0 ? due : tot)}</div><div class="ref">Ref: ${esc(v.ref || ref)}${v.customer ? ' · ' + esc(v.customer) : ''}</div></div>
  ${(v.items || []).length ? `<div class="tw"><table><thead><tr><th>${t('আইটেম', 'Item')}</th><th>${t('পরিমাণ', 'Qty')}</th><th>${t('দাম', 'Price')}</th><th>${t('মোট', 'Total')}</th></tr></thead><tbody>
  ${v.items.map(i => `<tr><td>${esc(i.name)}</td><td>${bn(i.qty || 1)}</td><td>৳ ${fmt(i.price || 0)}</td><td>৳ ${fmt(Number(i.qty || 1) * Number(i.price || 0))}</td></tr>`).join('')}</tbody></table></div>` : ''}
  <div style="margin-top:12px"><div class="kv"><span>${t('সর্বমোট', 'Total')}</span><b>৳ ${fmt(tot)}</b></div>
  <div class="kv"><span>${t('দেওয়া হয়েছে', 'Paid')}</span><b>৳ ${fmt(paid)}</b></div>
  <div class="kv"><span>${t('বাকি', 'Due')}</span><b>৳ ${fmt(due)}</b></div>
  ${v.dueDate ? `<div class="kv"><span>${t('শেষ তারিখ', 'Due date')}</span><b>${dt(v.dueDate)}</b></div>` : ''}
  ${v.note ? `<p class="muted" style="margin-top:10px">${esc(v.note)}</p>` : ''}</div>
  ${due > 0 ? `<form id="inv-pay" style="margin-top:14px"><label class="lb">${t('কত টাকা দেবেন (আংশিকও দেওয়া যাবে)', 'Amount to pay (partial allowed)')}</label>
  ${field('wallet', `name="amount" type="number" min="1" step="0.01" max="${due}" value="${due}" required`)}
  ${field('ticket', `name="coupon" placeholder="${t('কুপন কোড (ঐচ্ছিক)', 'Coupon code (optional)')}"`)}
  <div id="inv-err"></div><button type="submit">${t('পেমেন্ট করুন', 'Pay now')} ${ic('arrow', 18)}</button></form>`
  : `<div class="state">${okIcon()}<h2>${t('ইনভয়েস পরিশোধিত', 'Invoice paid')}</h2></div>`}
  ${secure()}</div></main>`);
  const f = $('#inv-pay'); if (f) f.onsubmit = async ev => { ev.preventDefault(); const d = Object.fromEntries(new FormData(ev.target));
    try { const x = await busy(ev.target.querySelector('button'), () => api('/api/invoices/pay', { body: { ref, amount: Number(d.amount), coupon: d.coupon || undefined } })); goCheckout(x); }
    catch (x) { $('#inv-err').innerHTML = err(x.message); } };
}
async function shopPage(slug) {
  document.title = t('পেমেন্ট পেজ', 'Payment page') + ' — ' + SITE;
  let r; try { r = await api('/api/shop/page?slug=' + encodeURIComponent(slug)); } catch (x) { page(`<main class="wrap"><div class="card">${err(x.message)}</div></main>`); return; }
  const s = r.shop || r;
  if (s.enabled === false) { page(`<main class="wrap"><div class="card"><div class="state">${failIcon()}<h2>${t('পেজটি এখন বন্ধ আছে', 'This page is currently closed')}</h2></div></div></main>`); return; }
  page(`<main class="wrap"><div class="card"><div class="hero"><span class="lbl">${ic('shop', 14)}${SITE} ${t('পেমেন্ট পেজ', 'Payment page')}</span>
  <div class="amount" style="font-size:30px">${esc(s.name || s.businessName || slug)}</div>
  ${s.desc || s.description ? `<div class="ref">${esc(s.desc || s.description)}</div>` : ''}</div>
  <form id="shop-pay"><label class="lb">${t('পরিমাণ (৳)', 'Amount (৳)')}</label>
  ${field('wallet', `name="amount" type="number" min="1" step="0.01" placeholder="${t('পরিমাণ (৳)', 'Amount (৳)')}" required`)}
  ${field('user', `name="customerName" placeholder="${t('আপনার নাম', 'Your name')}"`)}
  ${field('phone', `name="customerPhone" placeholder="${t('মোবাইল নম্বর', 'Mobile number')}" inputmode="numeric"`)}
  ${field('list', `name="note" placeholder="${t('নোট (ঐচ্ছিক)', 'Note (optional)')}"`)}
  ${field('ticket', `name="coupon" placeholder="${t('কুপন কোড (ঐচ্ছিক)', 'Coupon code (optional)')}"`)}
  <div id="shop-err"></div><button type="submit">${t('পেমেন্ট করুন', 'Pay now')} ${ic('arrow', 18)}</button></form>${secure()}</div></main>`);
  $('#shop-pay').onsubmit = async ev => { ev.preventDefault(); const d = Object.fromEntries(new FormData(ev.target));
    try { const x = await busy(ev.target.querySelector('button'), () => api('/api/shop/pay', { body: { slug, amount: Number(d.amount), note: d.note, customerName: d.customerName, customerPhone: d.customerPhone, coupon: d.coupon || undefined } })); goCheckout(x); }
    catch (x) { $('#shop-err').innerHTML = err(x.message); } };
}
async function receiptPage(ref) {
  document.title = t('রিসিট', 'Receipt') + ' — ' + SITE;
  let r; try { r = await api('/api/payment/receipt?ref=' + encodeURIComponent(ref)); } catch (x) { page(`<main class="wrap"><div class="card">${err(x.message)}</div></main>`); return; }
  const p = r.payment || r, merchant = r.merchant || {}, site = r.site || {};
  const link = pubUrl('#/receipt/' + ref);
  page(`<main class="wrap"><div class="card"><div class="state" style="padding-bottom:0">${okIcon()}<h2>${t('পেমেন্ট রিসিট', 'Payment receipt')}</h2>
  <p class="muted">${esc(site.name || SITE)}${r.receiptNo ? ' · ' + t('রিসিট নং:', 'Receipt no:') + ' ' + esc(r.receiptNo) : ''}</p></div>
  <div style="margin-top:14px">
  <div class="kv"><span>Ref</span><b>${esc(p.ref || ref)}</b></div>
  <div class="kv"><span>${t('পরিমাণ', 'Amount')}</span><b>৳ ${fmt(p.amount || 0)}</b></div>
  <div class="kv"><span>${t('অবস্থা', 'Status')}</span><b>${stBadge(p.status || 'paid')}</b></div>
  ${merchant.name || merchant.businessName ? `<div class="kv"><span>${t('মার্চেন্ট', 'Merchant')}</span><b>${esc(merchant.businessName || merchant.name)}</b></div>` : ''}
  ${p.method ? `<div class="kv"><span>${t('মাধ্যম', 'Method')}</span><b>${esc(p.methodName || p.method)}</b></div>` : ''}
  ${p.sender ? `<div class="kv"><span>${t('প্রেরক', 'Sender')}</span><b>${esc(p.sender)}</b></div>` : ''}
  ${p.trx ? `<div class="kv"><span>Transaction ID</span><b>${esc(p.trx)}</b></div>` : ''}
  ${p.note ? `<div class="kv"><span>${t('নোট', 'Note')}</span><b>${esc(p.note)}</b></div>` : ''}
  <div class="kv"><span>${t('সময়', 'Time')}</span><b>${dt(p.paidAt || p.createdAt || p.created)}</b></div></div>
  <div class="no-print" style="display:flex;gap:8px;flex-wrap:wrap;margin-top:18px">
  <button type="button" class="small" id="rc-print">${ic('printer', 16)}${t('প্রিন্ট করুন', 'Print')}</button>
  <button type="button" class="small ghost" data-copy="${esc(link)}">${ic('copy', 15)}${t('লিংক কপি', 'Copy link')}</button>
  <a class="small ghost" style="text-decoration:none" target="_blank" href="https://wa.me/?text=${encodeURIComponent(link)}">${ic('share', 15)}WhatsApp</a></div>
  ${secure()}</div></main>`);
  $('#rc-print').onclick = () => window.print();
}
function teamAcceptPage(code, e) {
  document.title = t('টিমে যোগ দিন', 'Join the team') + ' — ' + SITE;
  page(`<main class="wrap"><div class="card"><div class="auth-ic">${ic('users', 26)}</div><h1>${t('টিমে যোগ দিন', 'Join the team')}</h1>
  <p class="muted">${t('আমন্ত্রণে যে ইমেইল দেওয়া হয়েছিল সেটি বসান।', 'Enter the email the invite was sent to.')}</p>${e ? err(e) : ''}
  <form id="team-accept">${field('mail', `name="email" type="email" placeholder="${t('ইমেইল', 'Email')}" required`)}
  <button type="submit">${t('যোগ দিন', 'Join')} ${ic('arrow', 18)}</button></form></div></main>`);
  $('#team-accept').onsubmit = async ev => { ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target));
    try { const r = await busy(ev.target.querySelector('button'), () => api('/api/team/accept', { body: { code, email: f.email.trim() } }));
      const tok = r.token || r.tok; if (tok) localStorage.setItem('tok', tok);
      toast(t('টিমে যোগ দেওয়া হয়েছে', 'You have joined the team')); location.hash = '#/dashboard'; }
    catch (x) { teamAcceptPage(code, x.message); } };
}

// ---------- রাউটার ----------
async function route() {
  stopTimer(); window.scrollTo(0, 0);
  const rootEl = $('#root'); if (rootEl && !rootEl.innerHTML) rootEl.innerHTML = '<main class="wrap"><div class="card center"><p class="muted">' + t('লোড হচ্ছে…', 'Loading…') + '</p></div></main>';
  const h = location.hash.replace(/^#\/?/, ''), s = h.split('/'), tok = localStorage.getItem('tok');
  try {
    if (!h) { location.hash = tok ? '#/dashboard' : '#/login'; return; }
    if (s[0] === 'login') return authPage('login'); if (s[0] === 'register') return authPage('register');
    if (s[0] === 'verify') return verifyPage(); if (s[0] === 'forgot') return forgotPage();
    if (s[0] === 'reset') { const q = new URLSearchParams(h.split('?')[1] || ''); return resetPage(s[1] || '', q.get('email') || ''); }
    if (s[0] === 'dashboard') { if (!tok) { location.hash = '#/login'; return; } return dashboard(s[1] || 'overview'); }
    if (s[0] === 'c' && s[1]) return checkout(s[1], s[2]);
    if (s[0] === 'invoice' && s[1]) return invoicePage(decodeURIComponent(s[1]));
    if (s[0] === 'shop' && s[1]) return shopPage(decodeURIComponent(s[1]));
    if (s[0] === 'receipt' && s[1]) return receiptPage(decodeURIComponent(s[1]));
    if (s[0] === 'team' && s[1]) return teamAcceptPage(decodeURIComponent(s[1]));
    if (s[0] === 'admin') { if (!localStorage.getItem('atok')) return adminLogin(); return admin(ADMIN_MENU.some(x => x[0] === s[1]) ? s[1] : 'p'); }
    location.hash = '#/';
  } catch (x) { page(`<main class="wrap"><div class="card">${err(x.message)}</div></main>`); }
}
document.addEventListener('click', e => {
  const th = e.target.closest('[data-theme-toggle]'); if (th) { const dark = localStorage.getItem('theme') !== 'dark'; localStorage.setItem('theme', dark ? 'dark' : 'light'); document.body.classList.toggle('dark', dark); th.innerHTML = ic(dark ? 'sun' : 'moon', 17); return; }
  const l = e.target.closest('[data-lang]'); if (l) { LANG = l.dataset.lang; localStorage.setItem('lang', LANG); route(); return; }
  const c = e.target.closest('[data-copy]'); if (c) { copyText(c.dataset.copy); return; }
  const a = e.target.closest('[data-act]'); if (a) { if (a.dataset.act === 'logout') { localStorage.removeItem('tok'); location.hash = '#/login'; } if (a.dataset.act === 'alogout') { localStorage.removeItem('atok'); location.hash = '#/admin'; route(); } }
});
window.addEventListener('hashchange', route); window.addEventListener('resize', () => { if (window.CZ) CZ.fitThumbs(); }); route();
})();
