(function () {
'use strict';
const API = (window.PG_API || '').replace(/\/$/, '');
const VERSION = 'v18'; // Kryo Pay build version — প্রতি change-এ bump
let LANG = localStorage.getItem('lang') === 'en' ? 'en' : 'bn';
const t = (b, e) => LANG === 'en' ? e : b;
const bn = n => LANG === 'en' ? String(n) : String(n).replace(/\d/g, d => '০১২৩৪৫৬৭৮৯'[d]);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const ic = (n, s = 20, c = '') => `<svg class="ic ${c}" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${(window.ICONS || {})[n] || ''}</svg>`;
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const asset = p => !p ? '' : (p.startsWith('/api/') ? API + p : p);
window.logoFallback = img => { const sp = document.createElement('span'); sp.className = 'lg-fallback'; sp.textContent = img.alt || 'Bank Transfer'; img.replaceWith(sp); };
let SITE = 'Kryo Pay';
let timer = null, pollN = 0;
window.PGH = { t, esc, fmt, ic, asset, bn, langSwitch, langOptions, get lang() { return LANG; } };
/* Boot placeholder retired as soon as app.js runs: the app.html 4s
   "taking longer" card must only appear if app.js never loaded, never
   while a logged-in dashboard is simply waiting on /api/me. */
const bootEl = document.getElementById('root-loading'); if (bootEl) bootEl.removeAttribute('id');

async function api(path, o = {}) {
  const h = { 'Content-Type': 'application/json' };
  const tok = localStorage.getItem(o.admin ? 'atok' : 'tok'); if (tok) h.Authorization = 'Bearer ' + tok;
  let r; const doFetch=()=>fetch(API + path, { method: o.body ? 'POST' : (o.method || 'GET'), headers: h, body: o.body ? JSON.stringify(o.body) : undefined, signal: AbortSignal.timeout ? AbortSignal.timeout(12000) : undefined }); try { r = await doFetch(); } catch(e1){ if(!o.body){ await new Promise(res=>setTimeout(res,600)); r=await doFetch(); } else throw e1; } try{ if(false){} }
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

// Secret key modal — in-page card with copy button, never browser popup
function showSecretModal(title, secret, note) {
  document.querySelectorAll('.secret-modal').forEach(x => x.remove());
  const ov = document.createElement('div'); ov.className = 'secret-modal'; ov.setAttribute('role','dialog'); ov.setAttribute('aria-modal','true'); ov.setAttribute('aria-label', title);
  ov.innerHTML = `<div class="secret-card"><button type="button" class="secret-x" aria-label="${t('বন্ধ করুন','Close')}">${ic('x',18)}</button><div class="secret-ic">${ic('key',22)}</div><h3>${esc(title)}</h3><p class="muted">${esc(note || t('একবারই দেখা যাবে — এখনই সেভ করুন। কারো সাথে শেয়ার করবেন না।','Shown only once — save it now. Do not share it with anyone.'))}</p><div class="keyrow secret-row"><code>${esc(secret)}</code><button type="button" class="copybtn secret-copy" title="${t('কপি করুন','Copy')}" aria-label="${t('কপি করুন','Copy')}">${ic('copy',16)}<span>${t('কপি করুন','Copy')}</span></button></div><div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px"><button type="button" class="secret-copy2">${ic('copy',16)}${t('Key কপি করুন','Copy key')}</button><button type="button" class="ghost secret-done">${t('সেভ করেছি','I saved it')}</button></div></div>`;
  document.body.appendChild(ov);
  const close = () => { ov.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = e => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  ov.addEventListener('click', e => { if (e.target === ov) close(); });
  ov.querySelector('.secret-x').onclick = close;
  ov.querySelector('.secret-done').onclick = close;
  const doCopy = () => copyText(secret);
  ov.querySelector('.secret-copy').onclick = doCopy;
  ov.querySelector('.secret-copy2').onclick = doCopy;
  const c = ov.querySelector('.secret-copy2'); if (c) c.focus();
}

function stopTimer() { if (timer) { clearTimeout(timer); timer = null; } }

// ---------- কাঠামো ----------
function langOptions() { const on = 'background:linear-gradient(135deg,#4f46e5,#7c3aed);color:#fff;box-shadow:0 4px 10px -3px rgba(79,70,229,.5)', off = 'background:transparent;color:inherit;box-shadow:none'; const b = (code, label) => `<button type="button" class="${LANG === code ? 'on' : ''}" style="${LANG === code ? on : off}" data-lang="${code}" aria-pressed="${LANG === code}">${label}</button>`; return `<div class="lang" role="group" aria-label="Language">${b('bn', 'বাংলা')}${b('en', 'English')}</div>`; }
/* v12 clean header: no language pill in the header. Pages without a site
   menu get a hamburger whose panel holds বাংলা / English; dashboard/admin
   pages put the options inside the menu (menuBar) instead. */
function langSwitch() { return `<div class="lang-menu"><button type="button" class="lang-menu-btn" data-lang-menu aria-haspopup="true" aria-expanded="false" aria-label="${t('মেনু', 'Menu')}">${ic('menu', 20)}</button><div class="lang-menu-panel" hidden><span class="menu-lang-label">${ic('globe', 16)}${t('ভাষা', 'Language')}</span>${langOptions()}</div></div>`; }
const USER_MENU = [
  ['overview', 'home', 'ড্যাশবোর্ড', 'Dashboard'], ['paymethods', 'wallet', 'পেমেন্ট মেথড', 'Payment methods'], ['new', 'plus', 'নতুন পেমেন্ট', 'New payment'],
  ['links', 'link', 'পেমেন্ট লিংক', 'Payment links'], ['design', 'palette', 'ডিজাইন', 'Design'],
  ['device', 'phone', 'SMS ডিভাইস', 'SMS device'], ['api', 'code', 'API', 'API'],
  ['invoices', 'file-text', 'ইনভয়েস', 'Invoices'], ['shop', 'shop', 'পেমেন্ট পেজ', 'Payment page'], ['digital', 'download', 'ডিজিটাল পণ্য', 'Digital products'],
  ['coupons', 'ticket', 'কুপন', 'Coupons'], ['refunds', 'refresh', 'রিফান্ড', 'Refunds'],
  ['customers', 'users', 'গ্রাহক', 'Customers'], ['team', 'users', 'টিম', 'Team'],
  ['reminders', 'bell', 'রিমাইন্ডার', 'Reminders'], ['reports', 'chart', 'রিপোর্ট', 'Reports'],
  ['stores', 'layers', 'দোকান', 'Stores'], ['wallet', 'wallet', 'ওয়ালেট ব্যালেন্স', 'Wallet balance'], ['smsdata', 'message', 'SMS ডেটা', 'SMS data'],
  ['tickets', 'message', 'সাপোর্ট টিকিট', 'Support tickets'], ['tutorials', 'play', 'টিউটোরিয়াল', 'Tutorials'], ['settings', 'settings', 'সেটিংস', 'Settings'], ['billing', 'card', 'Billing ও প্ল্যান', 'Billing & plan'],
  ['activity', 'activity', 'অ্যাক্টিভিটি ফিড', 'Activity feed'], ['exports', 'download', 'এক্সপোর্ট সেন্টার', 'Export center'], ['playground', 'code', 'API প্লেগ্রাউন্ড', 'API playground'], ['themes', 'palette', 'সেভ করা থিম', 'Saved themes'],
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
  ['atopups', 'wallet', 'টপ-আপ ও ব্যালেন্স', 'Top-ups & balance'], ['awithdrawals', 'wallet', 'উইথড্র অনুরোধ', 'Withdrawals'], ['atickets', 'message', 'সাপোর্ট টিকিট', 'Support tickets'], ['alive', 'zap', 'লাইভ স্ট্যাটস', 'Live stats'], ['acontrol', 'settings', 'কন্ট্রোল সেন্টার', 'Control center'], ['ahealth', 'shield', 'সিস্টেম হেলথ', 'System health'], ['backup', 'download', 'ব্যাকআপ', 'Backup'], ['audit', 'history', 'অডিট লগ', 'Audit log']];
const MTYPES = ['Personal', 'Merchant', 'Agent', 'Bangla QR'];
const typeLabel = x => ({ 'Personal': t('Personal (Send Money)', 'Personal (Send Money)'), 'Merchant': t('Merchant (Payment)', 'Merchant (Payment)'), 'Agent': t('Agent (Cash In)', 'Agent (Cash In)'), 'Bangla QR': 'Bangla QR' }[x] || x);
const WALLET_DEFS = [
  { key: 'bkash', name: 'bKash', logo: 'assets/logos/bkash.png', kind: 'mfs' },
  { key: 'nagad', name: 'Nagad', logo: 'assets/logos/nagad.png', kind: 'mfs' },
  { key: 'rocket', name: 'Rocket', logo: 'assets/logos/rocket.png', kind: 'mfs' },
  { key: 'upay', name: 'Upay', logo: 'assets/logos/upay.png', kind: 'mfs' },
  { key: 'tap', name: 'Tap', logo: 'assets/logos/tap.png', kind: 'mfs' },
  { key: 'okwallet', name: 'OK Wallet', logo: 'assets/logos/okwallet.png', kind: 'mfs' },
  { key: 'cellfin', name: 'CellFin', logo: 'assets/logos/cellfin.svg', kind: 'mfs' },
  { key: 'ipay', name: 'iPay', logo: 'assets/logos/ipay.svg', kind: 'mfs' },
  { key: 'surecash', name: 'SureCash', logo: 'assets/logos/surecash.svg', kind: 'mfs' },
  { key: 'mcash', name: 'mCash', logo: 'assets/logos/mcash.svg', kind: 'mfs' },
  { key: 'mycash', name: 'myCash', logo: 'assets/logos/mycash.svg', kind: 'mfs' },
  { key: 'tallypay', name: 'TallyPay', logo: 'assets/logos/tallypay.svg', kind: 'mfs' },
  { key: 'bank', name: 'Bank Transfer', logo: 'assets/logos/bank.svg', kind: 'bank' },
  { key: 'banglaqr', name: 'Bangla QR', logo: 'assets/logos/banglaqr.png', kind: 'qr' },
  { key: 'ucash', name: 'UCash', logo: 'assets/logos/ucash.svg', kind: 'mfs' },
  { key: 'npsb', name: 'NPSB', logo: 'assets/logos/npsb.svg', kind: 'bank' },
  { key: 'banglamultiqr', name: 'Bangla Multiple QR', logo: 'assets/logos/banglamultiqr.svg', kind: 'qr' },
  { key: 'bank_islami', name: 'Islami Bank', logo: 'assets/logos/bank_islami.svg', kind: 'bank' },
  { key: 'bank_ab', name: 'AB Bank', logo: 'assets/logos/bank_ab.png', kind: 'bank' },
  { key: 'bank_city', name: 'City Bank', logo: 'assets/logos/bank_city.svg', kind: 'bank' },
  { key: 'bank_sonali', name: 'Sonali Bank', logo: 'assets/logos/bank_sonali.svg', kind: 'bank' },
  { key: 'bank_dbbl', name: 'DBBL', logo: 'assets/logos/bank_dbbl.svg', kind: 'bank' },
  { key: 'bank_basic', name: 'Basic Bank', logo: 'assets/logos/bank_basic.svg', kind: 'bank' },
  { key: 'bank_ebl', name: 'EBL', logo: 'assets/logos/bank_ebl.svg', kind: 'bank' },
  { key: 'bank_brac', name: 'BRAC Bank', logo: 'assets/logos/bank_brac.svg', kind: 'bank' },
  { key: 'bank_asia', name: 'Bank Asia', logo: 'assets/logos/bank_asia.svg', kind: 'bank' },
  { key: 'bank_agrani', name: 'Agrani Bank', logo: 'assets/logos/bank_agrani.svg', kind: 'bank' },
  { key: 'bank_jamuna', name: 'Jamuna Bank', logo: 'assets/logos/bank_jamuna.svg', kind: 'bank' },
  { key: 'bank_ific', name: 'IFIC Bank', logo: 'assets/logos/bank_ific.svg', kind: 'bank' },
  { key: 'binance', name: 'Binance Pay', logo: 'assets/logos/binance.svg', kind: 'crypto' },
  { key: 'bybit', name: 'Bybit', logo: 'assets/logos/bybit.svg', kind: 'crypto' },
  { key: 'payeer', name: 'Payeer', logo: 'assets/logos/payeer.svg', kind: 'crypto' },
  { key: 'nowpayments', name: 'NOWPayments', logo: 'assets/logos/nowpayments.svg', kind: 'crypto' },
  { key: 'oxapay', name: 'OxaPay', logo: 'assets/logos/oxapay.svg', kind: 'crypto' },
  { key: 'cryptomus', name: 'Cryptomus', logo: 'assets/logos/cryptomus.svg', kind: 'crypto' },
  { key: 'coinpayments', name: 'CoinPayments', logo: 'assets/logos/coinpayments.svg', kind: 'crypto' },
  { key: 'upi', name: 'UPI', logo: 'assets/logos/upi.svg', kind: 'mfs' },
  { key: 'grm', name: 'GRM', logo: 'assets/logos/grm.svg', kind: 'mfs' },
  { key: 'tallykhataqr', name: 'BanglaQR TallyKhata', logo: 'assets/logos/tallykhataqr.svg', kind: 'qr' },
  { key: 'cryptocoin', name: 'Crypto (Multi-coin)', logo: 'assets/logos/cryptocoin.svg', kind: 'crypto' }];
const COINS_FE=[['USDT','Tether USD',['TRC20','BEP20','ERC20','Polygon','Solana']],['BTC','Bitcoin',['Bitcoin','Lightning','BEP20']],['ETH','Ethereum',['ERC20','BEP20','Arbitrum','Polygon']],['BNB','BNB',['BEP20','BEP2']],['TRX','TRON',['TRC20']],['LTC','Litecoin',['Litecoin']],['DOGE','Dogecoin',['Dogecoin']],['XRP','XRP',['XRP Ledger']],['SOL','Solana',['Solana']],['TON','Toncoin',['TON']],['NEAR','NEAR Protocol',['NEAR']],['AVAX','Avalanche',['Avalanche C-Chain','BEP20']],['ADA','Cardano',['Cardano']],['DOT','Polkadot',['Polkadot']]];
const walletDef = k => WALLET_DEFS.find(x => x.key === k) || {};
const CRYPTO_KEYS_FE = ['binance','bybit','payeer','nowpayments','oxapay','cryptomus','coinpayments'];
const isCryptoKey = k => CRYPTO_KEYS_FE.includes(k);
const isCryptoMethod = m => !!m && (m.kind === 'crypto' || isCryptoKey(m.key));
const cryptoRiskText = m => { const v = LANG === 'en' ? (m && m.cryptoRisk) : (m && m.cryptoRiskBn); return (v && String(v).trim()) || t('ক্রিপ্টো পাঠানো ফেরত নেওয়া যায় না। UID / ঠিকানা ও নেটওয়ার্ক ভালো করে মিলিয়ে নিন — ভুল ঠিকানা বা ভুল নেটওয়ার্কে পাঠালে টাকা হারাতে পারেন। পাঠানোর পর TxID জমা দিন, মার্চেন্ট যাচাই করে নিশ্চিত করবেন।', 'Crypto transfers cannot be reversed. Check the UID / address and network carefully — sending to a wrong address or on a wrong network can lose your money. After sending, submit the TxID; the merchant verifies and confirms.'); };
const safeReturnUrl = u => { u = String(u || '').trim(); return /^(https?:\/\/|\/(?!\/))/i.test(u) ? u : ''; };
const returnBtn = (u, label) => { const x = safeReturnUrl(u); return x ? `<a class="btn green return-btn" href="${esc(x)}" rel="noopener">${ic('arrow', 18)}${label}</a>` : ''; };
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
  const href = id => kind === 'admin' ? (id === 'p' ? '#/admin' : '#/admin/' + id) : (id === 'docs' ? 'docs.html' : id === 'digital' ? '#/digital' : id === 'overview' ? '#/dashboard' : '#/dashboard/' + id);
  return `<nav class="menubar" id="menubar"><button type="button" class="menu-btn" id="menu-btn" aria-label="${t('মেনু', 'Menu')}">${ic('menu', 20)}<span>${t('মেনু', 'Menu')}</span></button><div class="menu-items">${items.map(x => `<a class="menu-item${x[0] === active ? ' on' : ''}" href="${href(x[0])}">${ic(x[1], 17)}<span>${t(x[2], x[3])}</span></a>`).join('')}<div class="menu-lang"><span class="menu-lang-label">${ic('globe', 16)}${t('ভাষা', 'Language')}</span>${langOptions()}</div></div></nav>`;
}
function page(inner, o = {}) {
  /* Stale async render guard: a slow dashboard/admin response must never
     overwrite a newer route (admin/dashboard mismatch without reload). */
  if (o.menu) {
    const hs = KP_LOC.hash.replace(/^#\/?/, '').split('/');
    const want = o.menu === 'admin' ? 'admin' : 'dashboard';
    if (hs[0] !== want) return false;
    if (o.active) {
      const cur = hs[1] || (o.menu === 'admin' ? 'p' : 'overview');
      if (cur !== o.active) return false;
    }
  }
  if (window.CZ) CZ.reset();
  const out = o.user ? `<button type="button" class="top-link" data-act="logout">${ic('logout', 18)}<span>${t('লগআউট', 'Log out')}</span></button>` : (o.admin ? `<button type="button" class="top-link" data-act="alogout">${ic('logout', 18)}<span>${t('লগআউট', 'Log out')}</span></button>` : '');
  const menu = o.menu ? menuBar(o.menu, o.active || '') : '';
  document.body.classList.toggle('dark', localStorage.getItem('theme') === 'dark');
  const brandHref = o.menu === 'admin' ? '#/admin' : o.menu ? '#/dashboard' : 'index.html';
  $('#root').innerHTML = `<header class="topbar${o.menu ? ' wide' : ''}"><a class="brand" href="${brandHref}" aria-label="${SITE}"><img class="logo-mark" src="assets/brand/logo-mark.png" alt="${SITE}" width="38" height="38"><span class="brand-name">${SITE}</span></a><div class="tr">${o.menu ? '' : langSwitch()}<button type="button" class="theme-btn" data-theme-toggle aria-label="${t('ডার্ক মোড', 'Dark mode')}">${ic(localStorage.getItem('theme') === 'dark' ? 'sun' : 'moon', 17)}</button>${out}</div></header>${menu}${inner}`;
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
const hero = p => `<div class="hero"${p.brandColor ? ` style="background:linear-gradient(135deg,${esc(p.brandColor)},#312e81)"` : ''}>${p.merchantLogo ? `<img src="${esc(asset(p.merchantLogo))}" alt="" style="width:52px;height:52px;object-fit:contain;background:#fff;border-radius:14px;padding:5px;margin-bottom:8px">` : ''}<span class="lbl">${ic('lock', 14)}${esc(p.site || SITE)} Secure Checkout</span>${p.merchant ? `<div class="ref" style="font-size:15px;opacity:.95">${esc(p.merchant)}</div>` : ''}<div class="amount" style="overflow-wrap:anywhere">৳ ${fmt(p.payAmount || p.amount)}</div>${Number(p.feeAmount||0)>0?`<div class="ref">${t('পরিমাণ','Amount')} ৳${fmt(p.baseAmount||p.amount)} + ${t('ফি','Fee')} ${p.feeType==='flat'?t('নির্দিষ্ট','flat'):bn(p.feePercent||0)+'%'} (৳${fmt(p.feeAmount)})${p.feeBearer==='merchant'?t(' — মার্চেন্ট বহন করবেন',' — borne by merchant'):''}</div>`:''}${Number(p.uniqueSuffix||0)>0?`<div class="ref"><b>${t('ঠিক এই পরিমাণটাই পাঠান (অটো যাচাইয়ের জন্য)','Send exactly this amount (for auto verification)')}: ৳${fmt(p.payAmount)}</b></div>`:''}<div class="ref">Ref: ${esc(p.ref)}</div>${p.note ? `<div class="ref">${esc(p.note)}</div>` : ''}${p.status === 'created' && p.expiresAt ? `<div class="ref" id="expiry"></div>` : ''}</div>`;
function expiryTick(p) { const el = $('#expiry'); if (!el || !p.expiresAt) return; const left = Math.max(0, Math.floor((p.expiresAt - Date.now()) / 1000)); el.textContent = t('মেয়াদ বাকি: ', 'Expires in: ') + bn(Math.floor(left / 60)) + ':' + bn(String(left % 60).padStart(2, '0')); if (left > 0) timer = setTimeout(() => expiryTick(p), 1000); else checkout(p.ref); }
const secure = () => `<div class="secure">${ic('lock', 14)}${t('SSL সুরক্ষিত চেকআউট', 'SSL secured checkout')}</div>`;
const badge = s => { const m = { created: ['clock', t('অপেক্ষায়', 'Waiting'), 'gray'], verifying: ['loader', t('যাচাই চলছে', 'Verifying'), 'amber'], paid: ['check', t('সফল', 'Successful'), 'green'], failed: ['x', t('ব্যর্থ', 'Failed'), 'red'], expired: ['clock', t('মেয়াদ শেষ', 'Expired'), 'gray'], cancelled: ['x', t('বাতিল', 'Cancelled'), 'gray'] }[s] || ['clock', s, 'gray']; return `<span class="badge ${m[2]}">${ic(m[0], 14, s === 'verifying' ? 'spin' : '')}${m[1]}</span>`; };
const okIcon = () => `<div class="status-wrap ok"><span class="pulse"></span><svg class="anim-icon" viewBox="0 0 52 52"><circle class="c" cx="26" cy="26" r="24"/><path class="t" d="M14 27l8 8 16-17"/></svg></div>`;
const failIcon = () => `<div class="status-wrap bad"><span class="pulse"></span><svg class="anim-icon" viewBox="0 0 52 52"><circle class="c" cx="26" cy="26" r="24"/><path class="t" d="M18 18l16 16"/><path class="t t2" d="M34 18L18 34"/></svg></div>`;
function confetti() { const c = ['#22c55e', '#4f46e5', '#f59e0b', '#ec4899', '#06b6d4']; for (let i = 0; i < 34; i++) { const d = document.createElement('i'); d.className = 'cf'; const a = Math.random() * Math.PI * 2, r = 90 + Math.random() * 170; d.style.background = c[i % 5]; d.style.setProperty('--x', Math.cos(a) * r + 'px'); d.style.setProperty('--y', (Math.sin(a) * r - 40) + 'px'); d.style.setProperty('--r', (Math.random() * 720 - 360) + 'deg'); d.style.animationDelay = (.55 + Math.random() * .2) + 's'; document.body.appendChild(d); setTimeout(() => d.remove(), 2600); } }
const err = m => `<div class="err">${ic('x', 18)}${esc(m)}</div>`;
const notFoundCard = (titleBn, titleEn, msg) => `<main class="wrap"><div class="card"><div class="state">${failIcon()}<h2>${t(titleBn, titleEn)}</h2><p class="muted">${esc(msg || '')}</p><p class="muted">${t('লিংকটি ঠিকমতো কপি হয়েছে কিনা দেখুন। পেমেন্টের লিংক হলে মার্চেন্টের কাছ থেকে নতুন লিংক চান।', 'Check that the link was copied fully. For a payment link, ask the merchant for a new one.')}</p><div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center;margin-top:14px"><a class="btn" href="/">${t('হোমপেজ', 'Home')}</a><a class="btn ghost" href="/demo">${t('ডেমো দেখুন', 'Watch demo')}</a><a class="btn ghost" href="/pricing">${t('মূল্য', 'Pricing')}</a><a class="btn ghost" href="/contact">${t('সাপোর্ট', 'Support')}</a></div></div>${secure()}</div></main>`;
const field = (icon, attrs) => `<div class="field">${ic(icon, 18)}<input ${attrs}></div>`;
async function busy(btn, fn) { if (btn.disabled) return; btn.disabled = true; btn.classList.add('loading'); try { return await fn(); } finally { btn.disabled = false; btn.classList.remove('loading'); } }

// ---------- অথ ----------
function authPage(kind, e, presetEmail, preset) { preset = preset || {};
  const reg = kind === 'register';
  document.title = (reg ? t('রেজিস্টার', 'Register') : t('লগইন', 'Log in')) + ' — ' + SITE;
  page(`<main class="wrap"><div class="card"><div class="auth-ic">${ic(reg ? 'user' : 'lock', 26)}</div><h1>${reg ? t('অ্যাকাউন্ট খুলুন', 'Create an account') : t('স্বাগতম', 'Welcome back')}</h1>
<p class="muted">${reg ? t('৩ দিনের ফ্রি ট্রায়াল — সব সুবিধা ফ্রি', '3-day free trial — all features free') : t('আপনার অ্যাকাউন্টে লগইন করুন', 'Log in to your account')}</p>${e ? err(e) : ''}
<form id="f">${reg ? field('user', `name="name" autocomplete="name" value="${esc(preset.name || '')}" placeholder="${t('আপনার নাম / ব্যবসার নাম', 'Your name / business name')}" required`) : ''}${field('mail', `name="email" type="email" placeholder="${t('ইমেইল', 'Email')}" value="${esc(presetEmail || '')}" required`)}
${reg ? field('phone', `name="phone" autocomplete="tel" value="${esc(preset.phone || '')}" pattern="01[0-9]{9}" title="01XXXXXXXXX" placeholder="${t('মোবাইল নম্বর (01XXXXXXXXX)', 'Mobile number (01XXXXXXXXX)')}" inputmode="numeric" required`) : ''}
<div class="field">${ic('lock', 18)}<input name="pass" type="password" minlength="8" autocomplete="${reg ? 'new-password' : 'current-password'}" aria-label="${t('পাসওয়ার্ড', 'Password')}" placeholder="${reg ? t('পাসওয়ার্ড (কমপক্ষে ৮ অক্ষর)', 'Password (at least 8 characters)') : t('পাসওয়ার্ড', 'Password')}" required><button type="button" class="small ghost" data-showpass aria-label="${t('পাসওয়ার্ড দেখান', 'Show password')}" style="flex:none">${ic('eye', 16)}</button></div>
${reg ? `<div class="field">${ic('lock', 18)}<input name="pass2" type="password" autocomplete="new-password" aria-label="${t('পাসওয়ার্ড আবার দিন', 'Confirm password')}" placeholder="${t('পাসওয়ার্ড আবার দিন', 'Confirm password')}" required><button type="button" class="small ghost" data-showpass aria-label="${t('পাসওয়ার্ড দেখান', 'Show password')}" style="flex:none">${ic('eye', 16)}</button></div>` + `<label class="terms-check"><input type="checkbox" name="terms" required oninvalid="this.setCustomValidity(document.documentElement.lang==='en'?'Please accept the Terms and Privacy Policy':'শর্তাবলি ও গোপনীয়তা নীতি মেনে নিতে টিক দিন')" oninput="this.setCustomValidity('')"><span class="terms-text">${t('আমি', 'I accept the')} <a href="/terms" target="_blank" rel="noopener">${t('শর্তাবলি', 'Terms')}</a> ${t('ও', 'and')} <a href="/privacy" target="_blank" rel="noopener">${t('গোপনীয়তা নীতি', 'Privacy Policy')}</a> ${t('মেনে নিচ্ছি', '')}</span></label>` : ''}
<button type="submit">${reg ? t('রেজিস্টার', 'Register') : t('লগইন', 'Log in')} ${ic('arrow', 18)}</button></form>
<p class="muted center" style="margin-top:10px"><a href="index.html">${ic('back', 14)} ${t('ওয়েবসাইটে ফিরুন', 'Back to website')}</a></p><p class="muted center" style="margin-top:16px">${reg ? t('আগে থেকে অ্যাকাউন্ট আছে?', 'Already have an account?') + ` <a href="/users/login">${t('লগইন', 'Log in')}</a>` : `<a href="/users/register">${t('নতুন অ্যাকাউন্ট খুলুন', 'Create a new account')}</a> · <a href="/users/forgot">${t('পাসওয়ার্ড ভুলে গেছেন?', 'Forgot password?')}</a>`}</p></div></main>`);
  $$('[data-showpass]').forEach(btn => btn.onclick = () => { const inp = btn.parentElement.querySelector('input'); const show = inp.type === 'password'; inp.type = show ? 'text' : 'password'; btn.setAttribute('aria-label', show ? t('পাসওয়ার্ড লুকান', 'Hide password') : t('পাসওয়ার্ড দেখান', 'Show password')); inp.focus(); });
  $('#f').onsubmit = async ev => {
    ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target)), b = ev.target.querySelector('button[type=submit]') || ev.target.querySelector('button');
    if (reg && f.pass !== f.pass2) return authPage(kind, t('দুটি পাসওয়ার্ড মিলছে না', 'Passwords do not match'), f.email, f);
    try {
      const r = await busy(b, () => api(reg ? '/api/register' : '/api/login', { body: f }));
      if (reg && r.needsVerification) { sessionStorage.setItem('verifyEmail', f.email); KP_LOC.hash = '#/verify'; return; }
      localStorage.setItem('tok', r.token); if (r.apiKey) sessionStorage.setItem('newApiKey', r.apiKey); KP_LOC.hash = '#/dashboard';
    } catch (x) { if (x.code === 'EMAIL_NOT_VERIFIED') { sessionStorage.setItem('verifyEmail', f.email); KP_LOC.hash = '#/verify'; return; } authPage(kind, x.message, f.email, f); }
  };
}
function verifyPage(e, msg) {
  document.title = t('ইমেইল যাচাই', 'Verify email') + ' — ' + SITE;
  const email = sessionStorage.getItem('verifyEmail') || '';
  page(`<main class="wrap"><div class="card"><div class="auth-ic">${ic('mail', 26)}</div><h1>${t('ইমেইল যাচাই করুন', 'Verify your email')}</h1>
<p class="muted">${t('আপনার ইমেইলে ৬ সংখ্যার কোড পাঠানো হয়েছে। কোডটি এখানে দিন।', 'A 6-digit code was sent to your email. Enter it here.')}</p>${e ? err(e) : ''}${msg ? `<div class="ok-msg">${ic('check', 18)}<span>${esc(msg)}</span></div>` : ''}
<form id="f">${field('mail', `name="email" type="email" placeholder="Email" value="${esc(email)}" required`)}${field('key', `name="code" placeholder="${t('৬ সংখ্যার কোড', '6-digit code')}" inputmode="numeric" maxlength="6" required`)}
<button type="submit">${t('যাচাই করুন', 'Verify')} ${ic('arrow', 18)}</button></form>
<p class="muted center" style="margin-top:14px"><a href="#" id="resend">${t('কোড আবার পাঠান', 'Resend code')}</a> · <a href="/users/login">${t('লগইন', 'Log in')}</a></p></div></main>`);
  $('#f').onsubmit = async ev => { ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target));
    try { const r = await busy(ev.target.querySelector('button'), () => api('/api/verify', { body: f })); localStorage.setItem('tok', r.token); if (r.apiKey) sessionStorage.setItem('newApiKey', r.apiKey); KP_LOC.hash = '#/dashboard'; }
    catch (x) { verifyPage(x.message); } };
  $('#resend').onclick = async ev => { ev.preventDefault(); try { await api('/api/resend-code', { body: { email: document.querySelector('[name=email]').value } }); verifyPage('', t('নতুন কোড পাঠানো হয়েছে', 'A new code has been sent')); } catch (x) { verifyPage(x.message); } };
}
function forgotPage(e, msg) {
  document.title = t('পাসওয়ার্ড রিসেট', 'Reset password') + ' — ' + SITE;
  page(`<main class="wrap"><div class="card"><div class="auth-ic">${ic('key', 26)}</div><h1>${t('পাসওয়ার্ড ভুলে গেছেন?', 'Forgot password?')}</h1>
<p class="muted">${t('অ্যাকাউন্টের ইমেইল দিন। অ্যাকাউন্ট থাকলে রিসেট লিংক সেই ইমেইলে যাবে — ইনবক্স ও স্প্যাম ফোল্ডার দেখুন। লিংক না এলে সাপোর্টে যোগাযোগ করুন।', 'Enter your account email. If an account exists, a reset link will be emailed — check your inbox and spam folder. If it does not arrive, contact support.')}</p>${e ? err(e) : ''}${msg ? `<div class="ok-msg">${ic('check', 18)}<span>${esc(msg)}</span></div>` : ''}
<form id="f">${field('mail', 'name="email" type="email" placeholder="Email" required')}<button type="submit">${t('রিসেট লিংক পাঠান', 'Send reset link')}</button></form>
<p class="muted center" style="margin-top:14px"><a href="/users/login">${t('লগইনে ফিরুন', 'Back to log in')}</a> · <a href="/contact">${t('সাপোর্ট', 'Support')}</a></p></div></main>`);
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
    try { await busy(ev.target.querySelector('button'), () => api('/api/reset', { body: f })); toast(t('পাসওয়ার্ড বদল হয়েছে, লগইন করুন', 'Password changed, please log in')); KP_LOC.hash = '#/login'; } catch (x) { resetPage(token, f.email, x.message); } };
}

function gallery(sel, next) {
  const multi = sel.length > 1, names = CZ.NAMES();
  return CZ.IDS.map((id, i) => { const on = sel.includes(id);
    return `<div class="dc${on ? ' sel' : ''}" data-d="${id}" style="--i:${i}"><span class="tickb">${on && multi ? bn(sel.indexOf(id) + 1) : ic('check', 14)}</span>${multi && on && id === next ? `<span class="nxt">${t('পরেরটি', 'Next')}</span>` : ''}${CZ.thumbHtml(id)}<div class="dn">${bn(i + 1)}. ${names[id]}</div><button type="button" class="small ghost" data-pv="${id}">${t('দেখুন', 'Preview')}</button></div>`; }).join('');
}
// ---------- ড্যাশবোর্ড ----------
async function dashboard(section) {
  if (section === 'digital') { KP_LOC.hash = '#/digital'; return; }
  section = USER_MENU.some(x => x[0] === section) ? section : 'overview';
  if (!document.querySelector(`#root main[data-sec="${section}"] .sec`)) page(`<main class="wrap wide" data-sec="${section}"><div class="card center" style="text-align:center;padding:38px 22px"><p class="muted">${t('লোড হচ্ছে…', 'Loading…')}</p></div></main>`, { user: 1, menu: 'user', active: section });
  let d; try { d = await api('/api/me'); } catch (x) { if (x.status === 401) { localStorage.removeItem('tok'); KP_LOC.hash = '#/login'; return; } throw x; }
  const base = API || location.origin;
  const BK = d.settings.bank || d.settings.bankWallet || {};
  const dev = d.devices.map((v, i) => `<div class="dev" style="--i:${i}"><div class="dh"><b>${esc(v.name)}</b>${v.online ? `<span class="badge green">${ic('check', 13)}${t('সংযুক্ত', 'Connected')}</span>` : `<span class="badge gray">${ic('x', 13)}${t('সংযুক্ত নয়', 'Not connected')}</span>`}<span class="muted" style="font-size:12px">${t('শেষ দেখা:', 'Last seen:')} ${v.lastSeen ? esc(new Date(v.lastSeen).toLocaleString()) : t('কখনো নয়', 'never')}</span></div>
<div class="keyrow"><code>${esc(v.apiKeyMasked || 'dk_••••••••')}</code><button type="button" class="small ghost" data-copy-masked="1" title="${t('Key লুকানো কেন?','Why is the key hidden?')}" aria-label="${t('Key লুকানো কেন?','Why is the key hidden?')}">${ic('lock',15)}<span>${t('লুকানো কেন?','Why hidden?')}</span></button><button type="button" class="small ghost" data-pair="${esc(v.id)}">${t('Pairing code', 'Pairing code')}</button><button class="small red" data-deldev="${esc(v.id)}" style="padding:10px 12px">${ic('trash', 16)}</button></div><div class="muted" id="pair-${esc(v.id)}"></div></div>`).join('') || `<p class="muted center" style="padding:16px 0 4px">${t('এখনও কোনো ডিভাইস যোগ করা হয়নি', 'No device has been added yet')}</p>`;
  const rows = d.payments.map((p, i) => `<tr style="--i:${i}"><td><a href="/c/${esc(p.ref)}">${esc(p.ref)}</a>${p.note ? `<div class="muted" style="font-size:12px">${esc(p.note)}</div>` : ''}</td><td>৳ ${fmt(p.amount)}</td><td>${esc(d.methods[p.method] || '—')}</td><td>${badge(p.status)}</td><td><div class="acts"><button type="button" class="small ghost" data-copy="${esc(pubLink(p.checkoutUrl) || pubUrl('#/c/' + p.ref))}">${ic('copy', 15)}${t('লিংক', 'Link')}</button><button type="button" class="small ghost" data-detail="${esc(p.ref)}">${t('বিস্তারিত', 'Details')}</button><a class="small ghost" style="text-decoration:none" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(pubLink(p.checkoutUrl) || pubUrl('#/c/' + p.ref))}">WhatsApp</a>${['verifying','created'].includes(p.status) ? `<button class="small green" data-act2="paid" data-ref="${esc(p.ref)}">${ic('check', 15)}${t('অনুমোদন','Approve')}</button><button class="small red" data-act2="failed" data-ref="${esc(p.ref)}">${ic('x', 15)}${t('বাতিল','Reject')}</button>` : ''}</div></td></tr>`).join('');
  page(`<main class="wrap wide" data-sec="${section}"><div class="store-bar"><span class="muted" style="font-weight:600">${ic('layers', 16)} ${t('দোকান:', 'Store:')}</span><select id="store-switch" aria-label="${t('দোকান বাছুন', 'Choose store')}"><option value="">${t('প্রধান দোকান', 'Main store')}</option></select></div><div class="sec sec-overview" style="padding:0 4px"><h1>${t('হ্যালো,', 'Hello,')} ${esc(d.user.name)}</h1><p class="muted">${t('আপনার পেমেন্টের সারসংক্ষেপ', 'Your payments at a glance')}</p></div>
<div class="stats sec sec-overview"><div class="stat" style="--i:1"><div class="i g">${ic('trend', 20)}</div><b>৳ ${Math.round(d.stats.paid)}</b><span>${t('মোট সফল', 'Total successful')}</span></div>
<div class="stat" style="--i:2"><div class="i a">${ic('clock', 20)}</div><b>${d.stats.pending}</b><span>${t('যাচাইয়ের অপেক্ষায়', 'Awaiting verification')}</span></div>
<div class="stat" style="--i:3"><div class="i b">${ic('list', 20)}</div><b>${d.stats.total}</b><span>${t('মোট পেমেন্ট', 'Total payments')}</span></div></div>
${(LANG === 'en' ? d.announcementEn : d.announcement) || d.announcement ? `<div class="card sec sec-overview" style="border:1.5px solid #c7d2fe;background:#eef2ff"><b>${ic('bell', 16)} ${esc((LANG === 'en' ? d.announcementEn : d.announcement) || d.announcement)}</b></div>` : ''}
${(() => { const ws = d.settings.wallets || {}; const anyM = Object.values(ws).some(w => w && typeof w === 'object' && w.enabled !== false && (w.number || (w.numbers || []).length || w.address || w.uid)) || !!d.settings.banglaQr; return anyM ? '' : `<div class="card sec sec-overview" style="border:1.5px solid #f59e0b;background:#fffbeb"><b>${ic('wallet',16)} ${t('পেমেন্ট মেথড সেট করুন','Set up payment methods')}</b><p class="muted" style="margin:6px 0">${t('এখনো কোনো পেমেন্ট নম্বর/অ্যাকাউন্ট যোগ করা হয়নি — গ্রাহক চেকআউটে কোনো মাধ্যম পাবেন না। bKash/Nagad/ব্যাংক নম্বর যোগ করে চালু করুন।','No payment number/account added yet — customers will see no method at checkout. Add your bKash/Nagad/bank numbers and enable them.')}</p><a class="btn" href="/users/dashboard/paymethods">${t('পেমেন্ট মেথড সেট করুন','Set up payment methods')}</a></div>`; })()}
${d.onboarding ? `<div class="card sec sec-overview" style="border:1.5px solid ${d.onboarding.supportComplete?'#bbf7d0':'#fde68a'};background:${d.onboarding.supportComplete?'#f0fdf4':'#fffbeb'}"><b>${ic('shield',16)} ${t('অ্যাকাউন্ট শক্তি','Account strength')}: ${bn(d.onboarding.percent)}%</b><div class="meter" style="margin:8px 0"><i style="width:${d.onboarding.percent}%"></i></div>${d.onboarding.supportComplete?t('সাপোর্ট যোগাযোগ সেট আছে — গ্রাহক চেকআউটে দেখতে পাবেন।','Support contacts are set — customers see them at checkout.'):t('বাধ্যতামূলক: সেটিংসে সাপোর্ট WhatsApp ও সাপোর্ট যোগাযোগ বসান — গ্রাহক চেকআউটে দেখতে পাবেন।','Required: set support WhatsApp and support contact in Settings — customers see them at checkout.')} <a href="/users/dashboard/settings">${t('সেটিংসে যান','Go to Settings')}</a></div>` : ''}
${(d.alerts || []).length ? `<div class="card sec sec-overview" style="border:1.5px solid #fde68a;background:#fffbeb">${d.alerts.map(a => `<div>${ic('clock', 15)} ${esc(LANG === 'en' ? a.title : a.titleBn)}</div>`).join('')}</div>` : ''}
${(d.limitAlerts || []).length ? `<div class="card sec" style="border:1.5px solid #fca5a5;background:#fef2f2" role="alert"><b>${svgIcon('alert',18)} ${t('রিসিভ লিমিটের reminder', 'Receive limit reminder')}</b>${d.limitAlerts.map(x => `<div style="margin-top:6px">${esc(x.name)} <b>${esc(x.number)}</b> — ${x.level==='full' ? t('লিমিট পূর্ণ', 'limit full') : t('লিমিট প্রায় পূর্ণ', 'limit near full')} (${bn(x.pct)}%) · ${t('আজ', 'Today')} ৳${fmt(x.dayUsed)}${x.limitDay ? ' / ৳' + fmt(x.limitDay) : ''} · ${t('মাস', 'Month')} ৳${fmt(x.monthUsed)}${x.limitMonth ? ' / ৳' + fmt(x.limitMonth) : ''}<div class="muted" style="font-size:12px">${t('মাধ্যমটি চেকআউটে লুকানো হয়নি — গ্রাহক সতর্কতা দেখবেন। কমা দিয়ে আরেকটি নম্বর যোগ করুন অথবা Merchant/Agent ধরন নিন (লিমিট অনেক বেশি)।', 'The method is not hidden at checkout — customers see a warning. Add another number with a comma, or switch to Merchant/Agent (much higher limit).')}</div></div>`).join('')}</div>` : ''}
<div class="card sec sec-overview"><h2>${ic('chart', 18)}${t('গত ১৪ দিনের সফল পেমেন্ট', 'Successful payments, last 14 days')}</h2>${chartSvg((d.chart || {}).days)}
${Object.keys((d.chart || {}).byMethod || {}).length ? `<p class="muted">${t('মাধ্যম অনুযায়ী মোট:', 'By method:')} ${Object.entries(d.chart.byMethod).map(([k, v]) => esc(d.methods[k] || k) + ' ৳' + fmt(v)).join(' · ')}</p>` : ''}</div>
${(() => { const pl = d.plan || {}; const days = Math.max(0, Math.ceil(((pl.expires || 0) - Date.now()) / 864e5)); return pl.active ? `<div class="card sec sec-overview sec-billing" style="border:1.5px solid #bbf7d0"><b>${esc(pl.label)}</b> — ${pl.trial ? t('ফ্রি ট্রায়াল, আর ', 'Free trial, ') + bn(days) + t(' দিন বাকি। ট্রায়াল শেষে প্ল্যান না নিলে নতুন পেমেন্ট লিংক তৈরি বন্ধ হবে।', ' day(s) left. After the trial, new payment links stop unless you choose a plan.') : t('আর ', '') + bn(days) + t(' দিন বাকি', ' day(s) left')}</div>` : `<div class="card sec sec-overview sec-billing" style="border:1.5px solid #fecaca"><b>${t('ট্রায়াল/প্ল্যান শেষ', 'Trial/plan ended')}</b> — ${t('নতুন পেমেন্ট লিংক তৈরি করতে নিচের Billing থেকে প্ল্যান বাছুন।', 'Choose a plan in Billing below to create new payment links.')}</div>`; })()}
<div class="card sec sec-overview sec-new"><h2>${ic('link', 18)}${t('গ্রাহকের জন্য পেমেন্ট লিংক তৈরি করুন', 'Create a payment link for your customer')}</h2><p class="muted">${t('লিংক তৈরি করে গ্রাহককে পাঠান — গ্রাহক লিংক খুলে পেমেন্ট করবে। আপনাকে নিজে পেমেন্ট করতে হবে না।', 'Create the link and send it to your customer — the customer opens it and pays. You do not pay yourself.')}</p><form id="np">${field('wallet', `name="amount" type="number" step="0.01" min="1" max="500000" placeholder="${t('পরিমাণ (৳) — ১ থেকে ৫,০০,০০০', 'Amount (৳) — 1 to 500,000')}" required`)}<div id="np-err"></div>${field('list', `name="note" placeholder="${t('নোট (ঐচ্ছিক)', 'Note (optional)')}"`)}<button type="submit">${ic('link', 18)}${t('পেমেন্ট লিংক তৈরি করুন', 'Create payment link')}</button></form><div id="np-share"></div><div id="quick-link" style="margin-top:10px"></div></div>
<div class="card sec sec-design" id="dz"><h2>${ic('settings', 18)}${t('কনফার্ম পেজের ডিজাইন', 'Confirmation page design')}</h2><p class="muted">${t('আপনার গ্রাহকরা পেমেন্ট সফল হলে কোন ডিজাইন দেখবে তা বেছে নিন। একটি বাছলে সবসময় সেটিই আসবে। একাধিক বাছলে প্রতিটি পেমেন্টে একটার পর একটা ঘুরে ঘুরে আসবে। বাছাই সঙ্গে সঙ্গে সেভ হয়।', 'Choose which design your customers see after a successful payment. Pick one and it is always used. Pick several and they rotate, one per payment, in order. Your choice saves instantly.')}</p>
<div class="dtools"><span class="badge blue" id="dcount"></span><button type="button" class="small ghost" id="dall">${ic('check', 15)}${t('সব বাছুন', 'Select all')}</button><button type="button" class="small ghost" id="done1">${t('শুধু একটি রাখুন', 'Keep only one')}</button></div><p class="muted" id="dmode" style="margin:8px 0 0"></p>
<div class="dgal" id="gal">${gallery(d.user.designs, d.user.nextDesign)}</div></div>
<div class="card sec sec-device" id="dev"><h2>${ic('phone', 18)}${t('SMS ডিভাইস (অটো ম্যাচ)', 'SMS device (auto match)')}</h2>
<p class="muted">${t('যে ফোনে টাকার SMS আসে সেটি এখানে যোগ করুন। ডিভাইসের নাম দিয়ে "যোগ করুন" চাপলে একটি API key পাবেন। SMS অ্যাপে নিচের সাইট URL ও সেই key বসালে অ্যাপে "সংযুক্ত" দেখাবে। key ভুল হলে "সংযুক্ত নয়" দেখাবে।', 'Add the phone that receives your payment SMS. Enter a device name and press "Add device" to get an API key. Enter the site URL below and that key in the SMS app and it will show "Connected". If the key is wrong it will show "Not connected".')}</p>
<div class="appbox"><div class="ai"><img src="assets/app/icon.png" alt="Pay SMS"></div><div class="at"><b>${t('Kryo Pay মোবাইল অ্যাপ', 'Kryo Pay mobile app')}</b><span>Android · v3.4</span></div><a class="btn" href="${esc(window.PG_APK || 'assets/app/kryopay-app-v3.4.apk')}" download="kryopay-app-v3.4.apk">${ic('download', 18)}${t('ডাউনলোড', 'Download')}</a></div>
<ol class="howto small-how"><li style="--i:0"><span class="n">${bn(1)}</span><span class="t">${t('ডাউনলোড হলে ফাইলটি খুলুন (kryopay-app-v3.4.apk)। আগের ডাউনলোড থাকলে নামের শেষে (1) যোগ হতে পারে — সেটি ঠিক আছে, শুধু নাম যেন .apk দিয়েই শেষ হয়। .apk-এর পরে (1) থাকলে ফাইলটি rename করে (1) মুছে দিন, তারপর খুলুন।', 'When the download finishes, open the file (kryopay-app-v3.4.apk). If you downloaded it before, (1) may be added to the name — that is fine, as long as the name still ends with .apk. If (1) comes after .apk, rename the file to remove it, then open it.')}</span></li>
<li style="--i:1"><span class="n">${bn(2)}</span><span class="t">${t('ফোন "অজানা উৎস থেকে ইনস্টল" অনুমতি চাইলে অনুমতি দিন, তারপর "ইনস্টল" চাপুন। Google Play Protect আটকালে Play Store > Play Protect > সেটিংস থেকে "Scan apps with Play Protect" সাময়িক বন্ধ করে আবার চেষ্টা করুন।', 'If your phone asks for "install from unknown sources" permission, allow it, then tap "Install". If Google Play Protect blocks it, temporarily turn off "Scan apps with Play Protect" in Play Store > Play Protect > Settings and try again.')}</span></li>
<li style="--i:2"><span class="n">${bn(3)}</span><span class="t">${t('অ্যাপ খুলে SMS-এর অনুমতি দিন।', 'Open the app and allow SMS permission.')}</span></li>
<li style="--i:3"><span class="n">${bn(4)}</span><span class="t">${t('নিচের সাইট URL ও ডিভাইসের API key অ্যাপে বসিয়ে "সংযুক্ত করুন" চাপুন।', 'Enter the site URL and the device API key below in the app and tap "Connect".')}</span></li></ol>
<p class="muted" style="margin-bottom:4px">${t('সাইট URL (অ্যাপে বসান)', 'Site URL (enter in the app)')}</p><div class="keyrow"><code>${esc(base)}</code><button type="button" class="copy" data-copy="${esc(base)}">${ic('copy', 16)}${t('কপি', 'Copy')}</button></div>
<form id="nd" style="margin-top:14px">${field('phone', `name="name" placeholder="${t('ডিভাইসের নাম (যেমন: আমার Redmi)', 'Device name (e.g. My Redmi)')}" maxlength="40" required`)}<button type="submit">${ic('plus', 18)}${t('ডিভাইস যোগ করুন', 'Add device')}</button></form><div id="newdevkey"></div>${dev}</div>
<div class="card sec sec-api"><h2>${ic('code', 18)}${t('আপনার পেমেন্ট API', 'Your payment API')}</h2><p class="muted">API Key ${t('(নিরাপত্তার জন্য লুকানো; নতুন key একবারই দেখা যায়)', '(masked for safety; a new key is shown only once)')}</p>
<div class="keyrow"><code id="apikey-view">${esc(d.user.apiKeyMasked || t('কোনো key নেই', 'No key'))}</code><button type="button" class="small ghost" data-copy-masked="1" title="${t('Key লুকানো কেন?','Why is the key hidden?')}" aria-label="${t('Key লুকানো কেন?','Why is the key hidden?')}">${ic('lock',15)}<span>${t('লুকানো কেন?','Why hidden?')}</span></button></div>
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
<div class="card sec sec-paymethods"><h2>${ic('wallet', 20)}${t('পেমেন্ট মেথড সেটআপ', 'Payment method setup')}</h2><p class="muted">${t('আপনার সব পেমেন্ট নম্বর/অ্যাকাউন্ট যোগ করুন, কোন মাধ্যম ব্যবহার করবেন তা টগল দিয়ে চালু/বন্ধ করুন। শুধু চালু + নম্বর দেওয়া মাধ্যমই গ্রাহকের চেকআউটে দেখাবে। এক মাধ্যমে একাধিক নম্বর কমা দিয়ে দিন — ঘুরে ঘুরে (rotation) দেখাবে।', 'Add all your payment numbers/accounts and use the toggle to enable/disable each method. Only enabled methods with a number appear at customer checkout. Multiple numbers per method: separate with commas — they rotate.')}</p></div>
<div class="card sec sec-settings sec-paymethods settings-card" id="settings"><div class="set-head"><div class="set-head-ic">${ic('settings', 22)}</div><div><h2>${t('সেটিংস — ওয়ালেট নম্বর ও প্রোফাইল', 'Settings — wallet numbers & profile')}</h2>
<p class="muted">${t('গ্রাহক টাকা পাঠাবে আপনার এই নম্বরগুলোতে। যে মাধ্যমের নম্বর দেবেন না, গ্রাহক সেটি বাছতে পারবে না।', 'Customers will send money to these numbers. A method without a number cannot be chosen at checkout.')}</p></div></div>
<form id="setform" novalidate>
<div class="set-sec"><div class="set-sec-head"><h3>${ic('user', 17)}${t('প্রোফাইল', 'Profile')}</h3><p>${t('ব্যবসার নাম গ্রাহকের চেকআউট পেজে দেখা যাবে।', 'Your business name appears on the customer checkout page.')}</p></div>
<div class="set-grid2"><div><label class="lb">${t('ব্যবসার নাম', 'Business name')}</label>${field('user', `name="businessName" placeholder="${t('ব্যবসার নাম (চেকআউটে দেখাবে)', 'Business name (shown at checkout)')}" value="${esc(d.settings.businessName || d.user.businessName || d.user.name || '')}"`)}</div>
<div><label class="lb">${t('আপনার মোবাইল নম্বর', 'Your mobile number')}</label>${field('phone', `name="phone" placeholder="01XXXXXXXXX" value="${esc(d.settings.phone || '')}" inputmode="numeric" autocomplete="tel"`)}</div></div></div>
<div class="set-sec"><div class="set-sec-head"><h3>${ic('message', 17)}${t('সাপোর্ট যোগাযোগ (বাধ্যতামূলক)', 'Support contacts (required)')}</h3><p>${t('গ্রাহক চেকআউট পেজে এই WhatsApp ও যোগাযোগ দেখতে পাবেন। অ্যাকাউন্ট শক্তি: ','Customers see this WhatsApp and contact at checkout. Account strength: ')}${bn((d.onboarding||{}).percent||0)}%</p></div>
<div class="set-grid2"><div><label class="lb">${t('সাপোর্ট WhatsApp নম্বর *', 'Support WhatsApp number *')}</label>${field('phone', `name="supportWhatsapp" placeholder="8801XXXXXXXXX" value="${esc(d.settings.supportWhatsapp || '')}" inputmode="numeric" required`)}</div>
<div><label class="lb">${t('সাপোর্ট যোগাযোগ (ইমেইল/ফোন/Telegram) *', 'Support contact (email/phone/Telegram) *')}</label>${field('mail', `name="supportContact" placeholder="support@your-shop.com" value="${esc(d.settings.supportContact || '')}" required`)}</div>
<div><label class="lb">${t('সাপোর্ট ইমেইল', 'Support email')}</label>${field('mail', `name="supportEmail" type="email" placeholder="support@your-shop.com" value="${esc(d.settings.supportEmail || '')}"`)}</div></div></div>
<div class="set-sec" id="set-wallets"><div class="set-sec-head"><h3>${ic('wallet', 17)}${t('ওয়ালেট নম্বর', 'Wallet numbers')}</h3><p>${t('প্রতিটি মাধ্যমের ধরন বাছুন: Personal = Send Money, Merchant = Payment, Agent = Cash In, Bangla QR = একটাই QR সব MFS-এ (নম্বর লাগবে না)। নম্বর ১১ সংখ্যার (01 দিয়ে শুরু); ফাঁকা রাখলে সেই মাধ্যম চেকআউটে আসবে না। Binance Pay / Bybit-এর জন্য নম্বরের বদলে UID / ওয়ালেট ঠিকানা ও নেটওয়ার্ক দিন।', 'Choose each method type: Personal = Send Money, Merchant = Payment, Agent = Cash In, Bangla QR = one QR for all MFS (no number needed). Numbers are 11 digits starting with 01; leave blank to hide that method. For Binance Pay / Bybit, enter a UID / wallet address and network instead of a number.')}</p></div>
${WALLET_DEFS.map(def => { const k = def.key, w0 = (d.settings.wallets || {})[k], w = typeof w0 === 'string' ? { number: w0 } : (w0 || {}), nm = def.name;
  const nums = (w.numbers && w.numbers.length) ? w.numbers : (w.number ? [w.number] : []);
  const chips = nums.length ? `<div class="num-chips">${nums.map(n => `<span class="badge gray">${esc(n)}</span>`).join(' ')}<span class="muted" style="font-size:11px">${bn(nums.length)} ${t('টি নম্বর · চেকআউটে ঘুরে ঘুরে দেখাবে, প্রতি নম্বরের লিমিট হিসাব আলাদা', 'numbers · shown to customers in rotation, limit tracked separately per number')}</span></div>` : '';
  const limInputs = `<div class="recv-lim"><input name="ld_${k}" type="number" min="0" step="1" placeholder="${t('দৈনিক লিমিট ৳ (ফাঁকা = ডিফল্ট)', 'Daily limit ৳ (blank = default)')}" value="${esc(w.limitDay || '')}" aria-label="${nm} daily receive limit"><input name="lm_${k}" type="number" min="0" step="1" placeholder="${t('মাসিক লিমিট ৳ (ফাঁকা = ডিফল্ট)', 'Monthly limit ৳ (blank = default)')}" value="${esc(w.limitMonth || '')}" aria-label="${nm} monthly receive limit"></div>`;
  if (def.kind === 'crypto') return `<div class="wallet-row crypto-row"><span class="wallet-chip"><img src="${def.logo}" alt="${nm}" onerror="logoFallback(this)"><b>${nm}</b><span class="badge amber">Crypto</span></span><label class="sw" style="margin:0"><input type="checkbox" name="en_${k}" ${w.enabled === false ? '' : 'checked'}><s></s>${t('চালু', 'On')}</label><div class="field wallet-num">${ic('key', 18)}<input name="w_${k}" data-wallet="${nm}" placeholder="${t('UID / ওয়ালেট ঠিকানা', 'UID / wallet address')}" value="${esc(w.address || w.number || '')}" autocomplete="off" maxlength="160" aria-label="${nm} UID / ${t('ঠিকানা', 'address')}"></div><div class="field wallet-net">${ic('globe', 18)}<input name="n_${k}" placeholder="${t('নেটওয়ার্ক (যেমন Binance Pay / TRC20)', 'Network (e.g. Binance Pay / TRC20)')}" value="${esc(w.network || '')}" autocomplete="off" maxlength="60" aria-label="${nm} ${t('নেটওয়ার্ক', 'network')}"></div>${['payeer','nowpayments','oxapay','cryptomus','coinpayments'].includes(k) ? `<div class="field wallet-net">${ic('lock', 18)}<input name="ak_${k}" type="password" placeholder="${t('Merchant API key (ঐচ্ছিক, ফাঁকা = আগেরটা)', 'Merchant API key (optional, blank = keep)')}${w.apiKeyLast4 ? ' ••••' + esc(w.apiKeyLast4) : ''}" autocomplete="off" maxlength="200" aria-label="${nm} API key"></div><p class="muted" style="font-size:12px;margin:4px 0 0">${t('বাইরের প্রসেসর: টাকা সরাসরি আপনার অ্যাকাউন্টে যাবে, TxID/hash দিয়ে হাতে যাচাই হবে — অটো যাচাই নেই।', 'External processor: money goes directly to your account, verified manually by TxID/hash — no automatic verification.')}</p>` : ''}</div>`;
  if (def.kind === 'qr') return `<div class="wallet-row"><span class="wallet-chip"><img src="${def.logo}" alt="${nm}" onerror="logoFallback(this)"><b>${nm}</b></span><p class="muted" style="margin:0">${t('আপনার/অ্যাডমিনের Bangla QR ছবিটাই এখানে দেখাবে — আলাদা নম্বর লাগবে না। নিচে QR আপলোড করুন।', 'Your/admin Bangla QR image is shown here — no separate number needed. Upload the QR below.')}</p><label class="sw" style="margin:0"><input type="checkbox" name="en_${k}" ${w.enabled === false ? '' : 'checked'}><s></s>${t('চালু', 'On')}</label></div>`;
  if (def.kind === 'bank') return `<div class="wallet-row"><span class="wallet-chip"><img src="${def.logo}" alt="${nm}" onerror="logoFallback(this)"><b>${nm}</b><span class="badge blue">Bank</span></span><label class="sw" style="margin:0"><input type="checkbox" name="en_${k}" ${w.enabled === false ? '' : 'checked'}><s></s>${t('চালু', 'On')}</label><div class="field wallet-num">${ic('card', 18)}<input name="w_${k}" data-wallet="${nm}" placeholder="${t('অ্যাকাউন্ট নম্বর (একাধিক হলে কমা দিয়ে)', 'Account number (comma for multiple)')}" value="${esc(nums.join(', '))}" autocomplete="off" maxlength="220" aria-label="${nm} ${t('অ্যাকাউন্ট নম্বর', 'account number')}"></div><div class="field wallet-net">${ic('pin', 18)}<input name="br_${k}" placeholder="${t('শাখা', 'Branch')}" value="${esc(w.branch || '')}" autocomplete="off" maxlength="80" aria-label="${nm} ${t('শাখা', 'branch')}"></div><div class="field wallet-net">${ic('user', 18)}<input name="an_${k}" placeholder="${t('অ্যাকাউন্টের নাম', 'Account name')}" value="${esc(w.accountName || '')}" autocomplete="off" maxlength="80" aria-label="${nm} ${t('অ্যাকাউন্টের নাম', 'account name')}"></div>${chips}${limInputs}</div>`;
  return `<div class="wallet-row"><span class="wallet-chip"><img src="${def.logo}" alt="${nm}" onerror="logoFallback(this)"><b>${nm}</b></span><label class="sw" style="margin:0"><input type="checkbox" name="en_${k}" ${w.enabled === false ? '' : 'checked'}><s></s>${t('চালু', 'On')}</label><div class="field wallet-num">${ic('phone', 18)}<input name="w_${k}" data-wallet="${nm}" placeholder="${k==='upi'?'yourname@upi, other@upi':k==='grm'?t('GRM নম্বর/ID (কমা দিয়ে একাধিক)','GRM number/ID (comma for multiple)'):'01XXXXXXXXX, 01YYYYYYYYY'}" value="${esc(nums.join(', '))}" autocomplete="off" maxlength="220"></div><select name="t_${k}" class="wallet-type" aria-label="${nm} ${t('ধরন', 'type')}">${MTYPES.map(x => `<option value="${x}" ${(w.type || 'Personal') === x ? 'selected' : ''}>${typeLabel(x)}</option>`).join('')}</select>${chips}${limInputs}</div>`; }).join('')}
<p class="set-hint risk-hint">${ic('alert', 14)}${t('ক্রিপ্টো (Binance Pay / Bybit): UID / ঠিকানা ও নেটওয়ার্ক ঠিকমতো বসান। গ্রাহক ভুল নেটওয়ার্কে পাঠালে টাকা ফেরত পাওয়া নাও যেতে পারে — চেকআউটে এই সতর্কতা ও TxID জমা দেওয়ার নির্দেশনা দেখানো হবে।', 'Crypto (Binance Pay / Bybit): enter the UID / address and network exactly. If a customer sends on the wrong network the money may not be recoverable — checkout shows this warning and asks for the TxID.')}</p>
<p class="set-hint" id="wallet-hint">${ic('shield', 14)}${t('নম্বর যাচাই করে বসান — ভুল নম্বরে গ্রাহকের টাকা অন্যের কাছে চলে যেতে পারে।', 'Double-check each number — a wrong number can send customer money to someone else.')}</p>
<p class="set-hint">${ic('refresh', 14)}${t('এক মাধ্যমে একাধিক নম্বর কমা দিয়ে দিন (যেমন 01711111111, 01822222222) — চেকআউটে নম্বরগুলো ঘুরে ঘুরে গ্রাহককে দেখাবে, লিমিট শেষ নম্বর বাদ যাবে। নম্বর বদলালে নতুন নম্বরের হিসাব শূন্য থেকে শুরু হবে। Personal লিমিট দিনে ৳৫০,০০০ / মাসে ৳৩,০০,০০০; Merchant ও Agent-এর লিমিট অনেক বেশি (অ্যাডমিন/নিজে বদলানো যায়)।', 'Add multiple numbers per method separated by comma (e.g. 01711111111, 01822222222) — they rotate at checkout and full-limit numbers are skipped. A changed number starts its own fresh accounting. Personal limit ৳50,000/day, ৳300,000/month; Merchant and Agent limits are much higher (admin/you can change them).')}</p>
${(d.receiveUsage || []).length ? `<div class="recv-usage"><h4>${ic('chart', 16)}${t('নম্বর অনুযায়ী রিসিভ লিমিট ব্যবহার', 'Receive limit usage per number')}</h4>${d.receiveUsage.map(m => m.numbers.map(n => `<div class="recv-row"><span class="badge gray">${esc(m.name)}</span><b>${esc(n.number)}</b><span class="muted" style="font-size:12px">${esc(m.mtype)}</span><div class="recv-bar"><i style="width:${n.dayPercent}%"></i></div><span style="font-size:12px">${t('আজ', 'Today')} ৳${fmt(n.dayUsed)}${n.limitDay ? ' / ৳' + fmt(n.limitDay) : ''}</span><div class="recv-bar"><i style="width:${n.monthPercent}%"></i></div><span style="font-size:12px">${t('মাস', 'Month')} ৳${fmt(n.monthUsed)}${n.limitMonth ? ' / ৳' + fmt(n.limitMonth) : ''}</span>${n.atLimit ? `<span class="badge red">${t('লিমিট শেষ', 'Limit full')}</span>` : ''}</div>`).join('')).join('')}</div>` : ''}
</div>
<div class="set-sec" id="set-bank"><div class="set-sec-head"><h3>${ic('bank', 17)}${t('ব্যাংক অ্যাকাউন্ট', 'Bank account')}</h3><p>${t('ব্যাংক মাধ্যমে পেমেন্ট নিলে এই তথ্য গ্রাহকের চেকআউটে দেখাবে। ফাঁকা রাখলে দেখাবে না।', 'Shown at checkout for bank payments. Leave blank to hide.')}</p></div>
<div class="set-grid2">
<div><label class="lb">${t('ব্যাংকের নাম', 'Bank name')}</label>${field('bank', `name="bankName" placeholder="${t('যেমন: Dutch-Bangla Bank', 'e.g. Dutch-Bangla Bank')}" value="${esc(BK.bankName || d.settings.bankName || '')}"`)}</div>
<div><label class="lb">${t('অ্যাকাউন্ট নম্বর', 'Account number')}</label>${field('card', `name="bankAccountNumber" placeholder="${t('অ্যাকাউন্ট নম্বর', 'Account number')}" value="${esc(BK.accountNumber || d.settings.bankAccountNumber || '')}" inputmode="numeric" autocomplete="off"`)}</div>
<div><label class="lb">${t('শাখা', 'Branch')}</label>${field('pin', `name="bankBranch" placeholder="${t('শাখার নাম', 'Branch name')}" value="${esc(BK.branch || d.settings.bankBranch || '')}"`)}</div>
<div><label class="lb">${t('অ্যাকাউন্টের নাম', 'Account name')}</label>${field('user', `name="bankAccountName" placeholder="${t('অ্যাকাউন্টধারীর নাম', 'Account holder name')}" value="${esc(BK.accountName || d.settings.bankAccountName || '')}"`)}</div></div></div>
<div class="set-sec"><div class="set-sec-head"><h3>${ic('link', 17)}${t('পেমেন্ট লিংক', 'Payment link')}</h3><p>${t('আপনার নিজের পেমেন্ট পেজের লিংক থাকলে এখানে বসান (ঐচ্ছিক)।', 'Add your own payment page link if you have one (optional).')}</p></div>
<label class="lb">${t('আপনার পেমেন্ট লিংক (ঐচ্ছিক)', 'Your payment link (optional)')}</label>${field('list', `name="paymentLink" placeholder="https://..." value="${esc(d.settings.paymentLink || '')}" inputmode="url"`)}</div>
<div class="set-sec"><div class="set-sec-head"><h3>${ic('mail', 17)}${t('SMS প্রেরক — নাম ও নম্বর', 'SMS senders — name & number')}</h3>
<p>${t('মোবাইল ব্যাংকিং মাধ্যমগুলো masking নামে SMS পাঠায় (যেমন bKash, Nagad)। কিছু ব্যাংক আবার নম্বর থেকে SMS পাঠায়। তাই প্রেরকের নাম এবং/অথবা নম্বর বসান — যেকোনো একটি মিললেই SMS গ্রহণ করা হবে। কিছু না বসালে সব SMS গ্রহণ করা হবে।', 'Mobile banking services send SMS from a masking name (such as bKash or Nagad). Some banks send from a number instead. Add the sender name and/or number — a match on either one accepts the SMS. Leave empty to accept all SMS.')}</p></div>
<div class="sender-chips"><span>${t('এক চাপে যোগ করুন:', 'Quick add:')}</span>${['bKash', 'Nagad', 'Rocket', 'Upay', 'Tap', 'OK Wallet', 'iPay', 'SureCash', 'mCash', 'myCash'].map(n => `<button type="button" class="chip" data-chip="${n}">${ic('plus', 13)}${n}</button>`).join('')}</div>
<div class="sender-head"><span>${t('প্রেরকের নাম (masking)', 'Sender name (masking)')}</span><span>${t('প্রেরকের নম্বর (ঐচ্ছিক)', 'Sender number (optional)')}</span><span></span></div>
<div id="sender-list"></div>
<p class="set-empty" id="sender-empty">${t('এখনো কোনো প্রেরক যোগ করা হয়নি — সব SMS গ্রহণ করা হবে।', 'No sender added yet — all SMS will be accepted.')}</p>
<button type="button" class="small ghost sender-add" id="sender-add">${ic('plus', 16)}${t('প্রেরক যোগ করুন', 'Add sender')}</button>
<div class="webhook-row"><div><span class="lb" style="margin-top:0">SMS webhook</span><code>POST ${esc(base)}/api/sms/webhook</code><div class="muted" style="font-size:12.5px">Header <code>X-Device-Key</code> ${t('অথবা', 'or')} pairingCode</div></div><button type="button" class="copy" data-copy="${esc(base)}/api/sms/webhook">${ic('copy', 16)}${t('কপি', 'Copy')}</button></div>
</div>
<div class="set-sec" id="set-qr"><div class="set-sec-head"><h3>${ic('qr', 17)}${t('আমার Bangla QR ও ব্র্যান্ডিং', 'My Bangla QR & branding')}</h3>
<p>${t('নিজের Bangla QR ছবি আপলোড করলে Bangla QR ধরনের সব মাধ্যমে এই একটাই QR দেখাবে। না দিলে অ্যাডমিনের গ্লোবাল Bangla QR ব্যবহার হবে। লোগো ও রঙ চেকআউট পেজে দেখাবে।', 'Upload your own Bangla QR image and this single QR is used for every Bangla QR method. If empty, the admin global Bangla QR is used. Logo and colour appear on checkout.')}</p></div>
<label class="sw" style="margin:0 0 10px"><input type="checkbox" name="banglaQrEnabled" ${((d.settings.wallets || {}).banglaqr || {}).enabled === false ? '' : 'checked'}><s></s>${t('চেকআউটে Bangla QR মাধ্যম দেখান', 'Show Bangla QR method at checkout')}</label><label class="lb">Bangla QR ${t('ছবি (PNG/JPG/WEBP, সর্বোচ্চ ১.৮ MB)', 'image (PNG/JPG/WEBP, max 1.8 MB)')}</label>
${d.settings.banglaQr ? `<div class="qrprev"><img src="${esc(asset(d.settings.banglaQr))}" alt="Bangla QR"><label class="sw" style="margin:0"><input type="checkbox" name="delBanglaQr"><s></s>${t('মুছুন', 'Remove')}</label></div>` : `<p class="muted">${t('নিজের QR দেওয়া নেই — গ্লোবাল QR চলবে (অ্যাডমিন আপলোড করে থাকলে)।', 'No own QR — the global QR will be used (if the admin uploaded one).')}</p>`}
<input type="file" name="banglaQr" accept="image/png,image/jpeg,image/webp">
<div class="set-grid2" style="margin-top:12px"><div><label class="lb">${t('ব্যবসার লোগো', 'Business logo')}</label>
${d.settings.logo ? `<div class="qrprev"><img src="${esc(asset(d.settings.logo))}" alt=""><label class="sw" style="margin:0"><input type="checkbox" name="delLogo"><s></s>${t('মুছুন', 'Remove')}</label></div>` : ''}
<input type="file" name="logo" accept="image/png,image/jpeg,image/webp"></div>
<div><label class="lb">${t('চেকআউটের রঙ', 'Checkout colour')}</label><input type="color" name="brandColor" value="${esc(d.settings.brandColor || '#4f46e5')}" style="width:100%;height:48px;border:1.5px solid var(--line);border-radius:12px;background:#fff;padding:4px"></div></div></div>
<div class="save-bar"><span class="muted">${t('সব ঠিক থাকলে সেভ করুন', 'Save when everything looks right')}</span><button type="submit" id="set-save">${ic('check', 18)}${t('সেটিংস সেভ করুন', 'Save settings')}</button></div></form></div>

<div class="card sec sec-settings" id="adv-settings"><h2>${ic('shield', 18)}${t('যাচাই, ফি, থিম ও Telegram', 'Verification, fees, theme & Telegram')}</h2>
<p class="muted">${t('যাচাইয়ের ধরন: TrxID = গ্রাহক Transaction ID দেবে; Sender Number Auto = প্রেরকের নম্বর মিললেই অটো; Unique Amount Auto = পরিমাণের সাথে অনন্য পয়সা (যেমন ৳100.37) যোগ হবে, SMS-এর পরিমাণ মিললেই অটো নিশ্চিত।', 'Verification: TrxID = customer enters Transaction ID; Sender Number Auto = matches sender number; Unique Amount Auto = adds unique paisa (e.g. ৳100.37) and auto-confirms when the SMS amount matches.')}</p>
<form id="advform">
<div class="set-grid2"><div><label class="lb">${t('ডিফল্ট যাচাইয়ের ধরন', 'Default verification mode')}</label><select name="verifyMode" class="wallet-type" style="width:100%">
${[['trx','TrxID'],['sender','Sender Number Auto'],['unique','Unique Amount Auto']].map(x=>`<option value="${x[0]}" ${d.settings.verifyMode===x[0]?'selected':''}>${x[1]}</option>`).join('')}</select></div>
<div><label class="lb">${t('যাচাইয়ের সময় (মিনিট)', 'Verification window (minutes)')}</label>${field('clock', `name="verifyWindowMin" type="number" min="1" max="180" value="${esc(d.settings.verifyWindowMin || 15)}"`)}</div></div>
<div class="set-grid2"><div><label class="lb">Telegram Bot Token ${d.settings.hasTelegramBot ? '('+esc(d.settings.telegramBotMasked)+')' : ''}</label>${field('key', `name="telegramBotToken" placeholder="${t('নতুন token বসালে বদলে যাবে, ফাঁকা = আগেরটাই', 'Enter to replace, blank = keep current')}" autocomplete="off"`)}</div>
<div><label class="lb">Telegram Chat ID</label>${field('send', `name="telegramChatId" value="${esc(d.settings.telegramChatId || '')}" placeholder="-1001234567890" autocomplete="off"`)}</div></div>
<label class="sw"><input type="checkbox" name="telegramNotify" ${d.settings.telegramNotify !== false ? 'checked' : ''}><s></s>${t('Telegram নোটিফিকেশন চালু (পেমেন্ট পেন্ডিং/সফল হলে)', 'Telegram notifications on (payment pending/success)')}</label>
<h3 style="margin-top:16px">${t('প্রতি মাধ্যম: ফি (শতকরা % অথবা নির্দিষ্ট ৳), ফি কে দেবে, যাচাই, চেকআউট থিম', 'Per method: fee (percent % or flat ৳), fee bearer, verification, checkout theme')}</h3>
<div class="tw"><table><thead><tr><th>${t('মাধ্যম','Method')}</th><th>${t('ফি ধরন','Fee type')}</th><th>${t('ফি %','Fee %')}</th><th>${t('নির্দিষ্ট ফি ৳','Flat fee ৳')}</th><th>${t('ফি কে দেবে','Fee bearer')}</th><th>${t('যাচাই','Verification')}</th><th>${t('থিম','Theme')}</th></tr></thead><tbody>
${[...WALLET_DEFS, {key:'cellfin2',name:''}].filter(x=>x.name).concat([{key:'bank',name:'Bank Transfer'},{key:'banglaqr',name:'Bangla QR'}]).filter((x,i,a)=>a.findIndex(y=>y.key===x.key)===i).map(def=>{ const w=(d.settings.wallets||{})[def.key]||{}; return `<tr><td><b>${esc(def.name)}</b></td>
<td><select name="feetype_${def.key}"><option value="percent" ${w.feeType!=='flat'?'selected':''}>${t('শতকরা %','Percent %')}</option><option value="flat" ${w.feeType==='flat'?'selected':''}>${t('নির্দিষ্ট ৳','Flat ৳')}</option></select></td>
<td><input name="fee_${def.key}" type="number" min="0" max="50" step="0.01" value="${esc(w.feePercent||0)}" style="width:80px"></td>
<td><input name="feeflat_${def.key}" type="number" min="0" step="0.01" value="${esc(w.feeFlat||0)}" style="width:90px"></td>
<td><select name="bearer_${def.key}"><option value="customer" ${w.feeBearer!=='merchant'?'selected':''}>${t('গ্রাহক','Customer')}</option><option value="merchant" ${w.feeBearer==='merchant'?'selected':''}>${t('মার্চেন্ট','Merchant')}</option></select></td>
<td><select name="mode_${def.key}"><option value="">${t('ডিফল্ট','Default')}</option>${[['trx','TrxID'],['sender','Sender Auto'],['unique','Unique Amount']].map(x=>`<option value="${x[0]}" ${w.verifyMode===x[0]?'selected':''}>${x[1]}</option>`).join('')}</select></td>
<td><select name="design_${def.key}"><option value="">${t('ডিফল্ট','Default')}</option>${[1,2,3,4,5,6,7,8,9,10].map(i=>`<option value="d${i}" ${w.design==='d'+i?'selected':''}>Design ${i}</option>`).join('')}</select></td></tr>`; }).join('')}
</tbody></table></div>
<h3 style="margin-top:18px">${t('ক্রিপ্টো ও প্রসেসর — টাকা সরাসরি আপনার ওয়ালেট/অ্যাকাউন্টে', 'Crypto & processors — money goes directly to your wallet/account')}</h3>
<p class="muted">${t('USDT থেকে BDT করা আপনার নিজের কাজ — এখানে কোনো exchanger/custody নেই। Read-only API key/secret দিলেও তা hashed আকারে থাকে, কখনো দেখানো হয় না; না দিলে ম্যানুয়াল যাচাই হবে।', 'Converting USDT to BDT is your own job — no exchanger/custody here. Read-only API key/secret, if given, is stored hashed and never shown; without it, verification is manual.')}</p>
<div class="set-grid2"><div><label class="lb">${t('ডলার রেট (1$ = কত টাকা)', 'Dollar rate (1$ = BDT)')}</label>${field('percent', `name="cryptoRate" type="number" min="1" max="1000" step="0.01" value="${esc(d.settings.cryptoRate || 120)}"`)}</div></div>
${CRYPTO_KEYS_FE.map(k=>{ const w=(d.settings.wallets||{})[k]||{}; const nm=(WALLET_DEFS.find(x=>x.key===k)||{}).name||k; const ca=(d.settings.cryptoApi||{})[k]||{};
 return `<div class="set-sec" style="margin-top:12px"><h3>${nm}</h3><div class="set-grid2">
 <div><label class="lb">UID</label>${field('key', `name="c_uid_${k}" value="${esc(w.uid || w.number || '')}" autocomplete="off"`)}</div>
 <div><label class="lb">${t('এই মাধ্যমের রেট (ফাঁকা = উপরের রেট)', 'Rate for this method (blank = rate above)')}</label>${field('percent', `name="c_rate_${k}" type="number" min="0" max="1000" step="0.01" value="${esc(w.rate || '')}"`)}</div>
 <div><label class="lb">USDT TRC20 ${t('ঠিকানা', 'address')}</label>${field('key', `name="c_trc20_${k}" placeholder="T..." value="${esc(w.trc20 || '')}" autocomplete="off"`)}</div>
 <div><label class="lb">USDT BEP20 ${t('ঠিকানা', 'address')}</label>${field('key', `name="c_bep20_${k}" placeholder="0x..." value="${esc(w.bep20 || '')}" autocomplete="off"`)}</div>
 <div><label class="lb">UID QR ${t('ছবি (ঐচ্ছিক, না দিলে অটো QR)', 'image (optional, auto QR if empty)')}</label><input type="file" name="c_qr_uid_${k}" accept="image/png,image/jpeg,image/webp"></div>
 <div><label class="lb">TRC20 QR ${t('ছবি (ঐচ্ছিক)', 'image (optional)')}</label><input type="file" name="c_qr_trc20_${k}" accept="image/png,image/jpeg,image/webp"></div>
 <div><label class="lb">BEP20 QR ${t('ছবি (ঐচ্ছিক)', 'image (optional)')}</label><input type="file" name="c_qr_bep20_${k}" accept="image/png,image/jpeg,image/webp"></div>
 <div><label class="lb">Read-only API Key ${ca.hasApiKey ? '('+esc(ca.apiKeyMasked)+')' : ''}</label>${field('key', `name="c_apikey_${k}" placeholder="${t('নতুন দিলে বদলে যাবে, ফাঁকা = আগেরটা','Enter to replace, blank = keep')}" autocomplete="off"`)}</div>
 <div><label class="lb">Read-only API Secret ${ca.hasApiSecret ? '('+t('সেট আছে','set')+')' : ''}</label>${field('lock', `name="c_apisecret_${k}" type="password" placeholder="${t('নতুন দিলে বদলে যাবে, ফাঁকা = আগেরটা','Enter to replace, blank = keep')}" autocomplete="off"`)}</div>
 </div></div>`; }).join('')}
<h3 style="margin-top:18px">${t('মাল্টি-কয়েন ক্রিপ্টো — প্রতি কয়েনে ঠিকানা, নেটওয়ার্ক ও রেট', 'Multi-coin crypto — address, network & rate per coin')}</h3>
<p class="muted">${t('গ্রাহক কয়েন বাছলে ঠিক পরিমাণ দেখানো হবে (টাকা ÷ রেট)। রেট ফাঁকা থাকলে অ্যাডমিনের রেট চলবে। TXID হাতে যাচাই হবে — অটো on-chain যাচাই নেই।', 'Customers choosing a coin see the exact amount (BDT ÷ rate). Blank rate uses the admin rate. TXID is verified manually — no automatic on-chain verification.')}</p>
<div class="tw"><table><thead><tr><th>${t('কয়েন','Coin')}</th><th>${t('ঠিকানা','Address')}</th><th>${t('নেটওয়ার্ক','Network')}</th><th>${t('রেট (১ কয়েন = ৳)','Rate (1 coin = ৳)')}</th></tr></thead><tbody>
${COINS_FE.map(c=>{ const x=(d.settings.cryptoCoins||{})[c[0]]||{}; return `<tr><td><img src="assets/methods/coins/${c[0]}.svg" alt="${c[0]}" style="width:20px;height:20px;vertical-align:-4px;margin-right:6px" onerror="logoFallback(this)"><b>${c[0]}</b><div class="muted" style="font-size:11px">${c[1]}</div></td><td><input name="coin_addr_${c[0]}" value="${esc(x.address||'')}" autocomplete="off" style="min-width:220px"></td><td><select name="coin_net_${c[0]}">${c[2].map(n=>`<option value="${esc(n)}" ${x.network===n?'selected':''}>${esc(n)}</option>`).join('')}</select></td><td><input name="coin_rate_${c[0]}" type="number" min="0" step="any" value="${esc(x.rate||'')}" style="width:130px"></td></tr>`; }).join('')}
</tbody></table></div>
<h3 style="margin-top:18px">${t('Webhook এনক্রিপশন (ঐচ্ছিক)', 'Webhook encryption (optional)')}</h3>
<p class="muted">${t('চালু করলে webhook payload AES-256-GCM দিয়ে এনক্রিপ্ট হয়ে যাবে। আপনার secret দিয়ে ডিক্রিপ্ট করতে হবে — ডকসে PHP/Python/Node উদাহরণ আছে।', 'When on, webhook payloads are AES-256-GCM encrypted. Decrypt with your secret — PHP/Python/Node samples are in the docs.')}</p>
<div class="set-grid2"><div><label class="lb">Webhook secret ${d.settings.hasWebhookSecret ? '('+esc(d.settings.webhookSecretMasked)+')' : ''}</label>${field('key', `name="webhookSecret" type="password" placeholder="${t('নতুন দিলে বদলে যাবে, ফাঁকা = আগেরটা','Enter to replace, blank = keep')}" autocomplete="off"`)}</div></div>
<label class="sw"><input type="checkbox" name="webhookEncryption" ${d.settings.webhookEncryption ? 'checked' : ''}><s></s>${t('AES-256-GCM এনক্রিপ্টেড webhook চালু', 'AES-256-GCM encrypted webhook on')}</label>
<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px"><button type="submit" class="small">${t('সেভ করুন', 'Save')}</button>
<button type="button" class="small ghost" id="tg-test">${t('Telegram টেস্ট পাঠান', 'Send Telegram test')}</button></div>
<div id="adv-msg"></div></form></div>
<div class="card sec sec-billing" id="wallet-card"><h2>${ic('wallet', 18)}${t('ওয়ালেট ব্যালেন্স', 'Wallet balance')}</h2>
<p style="font-size:26px;font-weight:800;margin:6px 0">৳ ${fmt(d.balance || 0)} <span class="muted" style="font-size:16px">≈ $ ${fmt(d.balanceUsd || 0)} (1$ = ৳${fmt(d.usdRate || 120)})</span></p>
<p class="muted">${t('Add Funds করে ব্যালেন্স থেকে সরাসরি প্ল্যান কিনুন/নবায়ন করুন।', 'Add funds and buy/renew your plan directly from balance.')}</p>
${d.addFundTutorialUrl ? `<p style="margin:8px 0"><a class="small ghost" style="text-decoration:none" target="_blank" rel="noopener" href="${esc(d.addFundTutorialUrl)}">${ic('play', 15)}${t('Add Funds টিউটোরিয়াল ভিডিও দেখুন', 'Watch the Add Funds tutorial video')}</a></p>` : ''}
<div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0">${[100,500,1000,5000].map(a=>`<button type="button" class="chip" data-amt-chip="${a}" data-amt-form="topup-form">৳${bn(a)}</button>`).join('')}</div>
<form id="topup-form" style="display:flex;gap:8px;flex-wrap:wrap"><select name="currency" class="wallet-type"><option value="BDT">BDT ৳</option><option value="USD">USD $</option></select>${field('wallet', `name="amount" type="number" min="10" max="500000" step="0.01" placeholder="${t('টপ-আপ পরিমাণ (৳১০–৫,০০,০০০)', 'Top-up amount (BDT 10-500,000)')}" required`)}
<button type="submit" class="small">${t('Add Funds', 'Add Funds')}</button></form><div id="topup-msg"></div>
<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">${['starter','pro','business'].map(pl=>`<button type="button" class="small ghost" data-plan-balance="${pl}">${t('ব্যালেন্স থেকে কিনুন', 'Buy from balance')}: ${pl}</button>`).join('')}</div></div>
<div class="card sec sec-billing" id="billing"><h2>${ic('trend', 18)}${t('Billing — প্ল্যান', 'Billing — plans')}</h2>
<p class="muted">${t('বর্তমান:', 'Current:')} <b>${esc((d.plan || {}).label || '')}</b>${(d.plan || {}).planRequest ? ' · ' + t('অনুরোধ পাঠানো হয়েছে:', 'Requested:') + ' ' + esc(String(d.plan.planRequest).split('|')[0]) : ''}</p>
${(() => { const plans = (d.plan && d.plan.plans) || {}; const lim = v => v === undefined || v === null ? '—' : (Number(v) === 0 ? t('আনলিমিটেড', 'Unlimited') : bn(v));
  const cards = [['trial', 'Trial', 0, t('ফ্রি ট্রায়াল চলাকালে', 'During the free trial')], ['starter', 'Starter', 499, t('ছোট ব্যবসার জন্য, API সহ', 'For small businesses, with API')], ['pro', 'Pro', 999, t('বাড়তে থাকা ব্যবসার জন্য, অগ্রাধিকার সাপোর্ট', 'For growing businesses, priority support')], ['business', 'Business', 1499, t('বড় ব্যবসার জন্য, ডেডিকেটেড সাপোর্ট', 'For larger businesses, dedicated support')]].filter(x => x[0] !== 'trial' || plans.trial);
  return `<div class="plan-grid">${cards.map(x => { const pl = plans[x[0]] || {}; return `<div class="plan-card"><div><b>${x[1]}</b>${x[0] === 'trial' ? ` <span class="badge green">${t('ফ্রি', 'Free')}</span>` : ` — ৳${fmt(pl.price || x[2])}/${t('মাস', 'month')}`}<div class="muted">${x[3]}</div><div class="plan-limits"><span>${ic('store', 14)}${t('দোকান', 'Stores')}: <b>${lim(pl.stores)}</b></span><span>${ic('phone', 14)}${t('ডিভাইস', 'Devices')}: <b>${lim(pl.devices)}</b></span><span>${ic('list', 14)}${t('লেনদেন/মাস', 'Transactions/month')}: <b>${lim(pl.tx)}</b></span></div></div>${x[0] === 'trial' ? '' : `<button type="button" class="small" data-plan="${x[0]}">${t('এই প্ল্যান নিন', 'Choose')}</button>`}</div>`; }).join('')}</div>`; })()}
${(() => { const u = (d.plan && d.plan.usage) || {};
  const rows = [[t('দোকান', 'Stores'), u.stores, u.storesLimit], [t('SMS ডিভাইস', 'SMS devices'), u.devices, u.devicesLimit], [t('এই মাসে লেনদেন', 'Transactions this month'), u.txThisMonth, u.txLimit], [t('এই মাসে লিংক', 'Links this month'), u.linksThisMonth, u.linksLimit]].filter(r => r[1] !== undefined || r[2] !== undefined);
  if (!rows.length) return '';
  return `<div class="usage-box"><h3>${ic('chart', 16)}${t('ব্যবহার', 'Usage')}</h3>${rows.map(r => { const used = Number(r[1] || 0), limit = r[2] === undefined || r[2] === null ? null : Number(r[2]); const unlim = limit === 0; const pct = limit ? Math.min(100, Math.round(used / limit * 100)) : 100;
    return `<div class="usage"><div class="usage-head"><span>${r[0]}</span><b>${bn(used)}${unlim ? ' · ' + t('আনলিমিটেড', 'Unlimited') : limit ? ' / ' + bn(limit) : ''}</b></div><div class="meter${unlim ? ' unlim' : ''}${limit && used > limit ? ' over' : ''}"><i style="width:${pct}%"></i></div></div>`; }).join('')}</div>`; })()}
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
${['invoices', 'shop', 'coupons', 'refunds', 'customers', 'team', 'reminders', 'reports', 'stores', 'wallet', 'smsdata', 'tickets', 'tutorials', 'activity', 'exports', 'playground', 'themes'].map(x => `<div class="card sec sec-${x}" id="sec-${x}"><p class="muted center" style="padding:18px 0">${t('লোড হচ্ছে…', 'Loading…')}</p></div>`).join('')}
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
    try { const r = await busy(ev.target.querySelector('button'), () => api('/api/payments', { body: f }));
      const link = pubLink(r.checkoutUrl) || pubUrl('#/c/' + r.ref); const amt = f.amount;
      const shareText = t('আপনার পেমেন্ট লিংক (৳' + amt + '): ', 'Your payment link (BDT ' + amt + '): ') + link;
      $('#np-share').innerHTML = `<div class="ok-msg" style="margin-top:14px">${ic('check', 18)}<span><b>${t('পেমেন্ট লিংক তৈরি হয়েছে!', 'Payment link created!')}</b> ${t('এই লিংকটি গ্রাহককে পাঠান — গ্রাহক পেমেন্ট করবে, আপনাকে পেমেন্ট করতে হবে না।', 'Send this link to your customer — the customer pays, you do not pay.')}</span></div>
      <div class="keyrow" style="margin-top:10px"><code style="overflow-wrap:anywhere">${esc(link)}</code><button type="button" class="copy" data-copy="${esc(link)}">${ic('copy', 15)}${t('লিংক কপি করুন', 'Copy link')}</button></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">
      <a class="small" style="text-decoration:none;background:#22c55e;color:#fff" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(shareText)}">WhatsApp ${t('এ পাঠান', 'share')}</a>
      <a class="small" style="text-decoration:none;background:#229ed9;color:#fff" target="_blank" rel="noopener" href="https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(shareText)}">Telegram ${t('এ পাঠান', 'share')}</a>
      <button type="button" class="small ghost" id="np-share-btn">${ic('share', 15)}${t('শেয়ার করুন', 'Share')}</button>
      <a class="small ghost" style="text-decoration:none" target="_blank" rel="noopener" href="${esc(link)}">${t('গ্রাহক যা দেখবে (প্রিভিউ)', 'Customer preview')}</a></div>
      ${r.linkQrSvg ? `<div style="text-align:center;margin-top:14px"><div class="muted">${t('অথবা গ্রাহককে এই QR স্ক্যান করতে বলুন', 'Or ask the customer to scan this QR')}</div><img src="${esc(r.linkQrSvg)}" alt="Payment link QR" style="width:180px;height:180px;background:#fff;border-radius:14px;padding:8px;margin-top:8px"></div>` : ''}`;
      const sb = $('#np-share-btn'); if (sb) sb.onclick = async () => { if (navigator.share) { try { await navigator.share({ title: SITE, text: shareText, url: link }); } catch (e) {} } else copyText(link); };
      $('#np-share').scrollIntoView({ behavior: 'smooth', block: 'center' });
    } catch (x) { $('#np-err').innerHTML = err(x.message); } };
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
  $('#setform').onsubmit = async ev => { ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target)); const wallets = Object.assign({}, d.settings.wallets || {});
    for (const def of WALLET_DEFS) { const k = def.key; const prev = (typeof wallets[k] === 'object' && wallets[k]) ? wallets[k] : {};
      if (k === 'cryptocoin') { wallets[k] = Object.assign({}, prev, { number: '', type: 'Crypto', enabled: !!ev.target.querySelector('[name="en_' + k + '"]')?.checked }); continue; }
      if (k === 'upi' || k === 'grm') { const ids = String(f['w_' + k] || '').split(/[,;\n]+/).map(x => x.trim()).filter(Boolean); for (const idv of ids) if (!/^[A-Za-z0-9._@-]{3,80}$/.test(idv)) { toast(def.name + t(' ID সঠিক নয়: ', ' ID is not valid: ') + idv); return; } wallets[k] = Object.assign({}, prev, { number: ids[0] || '', numbers: ids, limitDay: Number(f['ld_' + k]) || 0, limitMonth: Number(f['lm_' + k]) || 0, type: f['t_' + k] || 'Personal', enabled: !!ev.target.querySelector('[name="en_' + k + '"]')?.checked }); continue; }
      if (def.kind === 'crypto') { const addr = String(f['w_' + k] || '').trim(); wallets[k] = Object.assign({}, prev, { number: addr, uid: addr, address: addr, type: 'Crypto', enabled: !!ev.target.querySelector('[name="en_' + k + '"]')?.checked, network: String(f['n_' + k] || '').trim() }); if (f['ak_' + k]) wallets[k].apiKey = String(f['ak_' + k]).trim(); continue; }
      if (def.kind === 'qr') { wallets[k] = Object.assign({}, prev, { number: '', type: 'Bangla QR', enabled: !!ev.target.querySelector('[name="en_' + k + '"]')?.checked }); continue; }
      const input = ev.target.querySelector('[name="w_' + k + '"]');
      const list = String(f['w_' + k] || '').split(/[,;\n]+/).map(x => x.replace(/\D/g, '').replace(/^880(?=1)/, '')).filter(Boolean);
      if (list.length > 10) { toast(def.name + t(' সর্বোচ্চ ১০টি নম্বর', ' max 10 numbers')); input.focus(); return; }
      if (def.kind === 'bank') { for (const digits of list) if (digits.length < 6) { toast(def.name + t(' অ্যাকাউন্ট নম্বর খুব ছোট: ', ' account number is too short: ') + digits); input.focus(); return; }
        wallets[k] = Object.assign({}, prev, { number: list[0] || '', numbers: list, accountNumber: list[0] || '', limitDay: Number(f['ld_' + k]) || 0, limitMonth: Number(f['lm_' + k]) || 0, bankName: def.name === 'NPSB' ? 'NPSB' : def.name, branch: String(f['br_' + k] || '').trim(), accountName: String(f['an_' + k] || '').trim(), type: 'Bank', enabled: !!ev.target.querySelector('[name="en_' + k + '"]')?.checked, network: '' }); continue; }
      for (const digits of list) { if (f['t_' + k] !== 'Bangla QR' && k !== 'tallypay' && !/^01[3-9]\d{8}$/.test(digits)) { toast(input.dataset.wallet + t(' নম্বরটি ১১ সংখ্যার হতে হবে (01 দিয়ে শুরু): ', ' number must be 11 digits starting with 01: ') + digits); input.focus(); return; }
        if (k === 'tallypay' && digits.length < 6) { toast('TallyPay' + t(' নম্বর খুব ছোট: ', ' number is too short: ') + digits); input.focus(); return; } }
      wallets[k] = Object.assign({}, prev, { number: list[0] || '', numbers: list, limitDay: Number(f['ld_' + k]) || 0, limitMonth: Number(f['lm_' + k]) || 0, type: f['t_' + k] || 'Personal', enabled: !!ev.target.querySelector('[name="en_' + k + '"]')?.checked, network: '' });
    }
    for (const def of WALLET_DEFS) { const w = wallets[def.key]; if (w && w.enabled && def.kind !== 'qr' && def.key !== 'cryptocoin' && !(w.number || (w.numbers || []).length || w.address)) { toast(def.name + t(' চালু আছে কিন্তু নম্বর/অ্যাকাউন্ট দেওয়া হয়নি — নম্বর দিন অথবা টগল বন্ধ করুন', ' is enabled but has no number/account — add one or turn the toggle off')); return; } }
    wallets.banglaqr = Object.assign({}, (typeof wallets.banglaqr === 'object' ? wallets.banglaqr : {}), { number: '', type: 'Bangla QR', enabled: !!ev.target.querySelector('[name="banglaQrEnabled"]').checked }); const smsSenders = $$('.sender-row').map(r => ({ name: r.querySelector('.s-name').value.trim(), number: r.querySelector('.s-num').value.trim() })).filter(x => x.name || x.number);
    try { const fd2 = new FormData(ev.target);
      const bank = { bankName: f.bankName || '', accountNumber: f.bankAccountNumber || '', branch: f.bankBranch || '', accountName: f.bankAccountName || '' };
      const body = { businessName: f.businessName, phone: f.phone, supportWhatsapp: f.supportWhatsapp, supportContact: f.supportContact, supportEmail: f.supportEmail, paymentLink: f.paymentLink, smsSenders, wallets, bank, bankWallet: bank, bankName: bank.bankName, bankAccountNumber: bank.accountNumber, bankBranch: bank.branch, bankAccountName: bank.accountName, brandColor: f.brandColor || '', delBanglaQr: fd2.get('delBanglaQr') === 'on', delLogo: fd2.get('delLogo') === 'on' };
      const bq = fd2.get('banglaQr'), lg = fd2.get('logo');
      if (bq && bq.size) body.banglaQr = await fileData(bq);
      if (lg && lg.size) body.logo = await fileData(lg);
      await busy($('#set-save'), () => api('/api/settings', { body })); toast(t('সেটিংস সেভ হয়েছে', 'Settings saved')); dashboard(KP_LOC.hash.includes('paymethods') ? 'paymethods' : 'settings'); } catch (x) { toast(x.message); } };
  const ql = $('#quick-link'); if (ql) { ql.innerHTML = `<button type="button" class="small ghost" id="quick-btn">${t('Quick payment link বানান (পরিমাণ উপরে দিন, অথবা ফাঁকা = পেমেন্ট পেজ লিংক)','Create quick payment link (amount above, or blank = payment page link)')}</button> <span id="quick-out"></span>`;
    $('#quick-btn').onclick = async () => { const amt = document.querySelector('#np [name=amount]')?.value;
      try { const r = await api('/api/links/quick', { body: amt ? { amount: Number(amt) } : {} });
        const qlink = pubLink(r.link); $('#quick-out').innerHTML = `<div class="ok-msg" style="margin-top:10px">${ic('check',18)}<span>${t('লিংক তৈরি — গ্রাহককে পাঠান, গ্রাহক পেমেন্ট করবে।','Link created — send it to your customer, the customer pays.')}</span></div><div class="keyrow"><code style="overflow-wrap:anywhere">${esc(qlink)}</code><button type="button" class="copy" data-copy="${esc(qlink)}">${ic('copy',15)}${t('কপি','Copy')}</button><a class="small" style="text-decoration:none;background:#22c55e;color:#fff" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(qlink)}">WhatsApp</a><a class="small" style="text-decoration:none;background:#229ed9;color:#fff" target="_blank" rel="noopener" href="https://t.me/share/url?url=${encodeURIComponent(qlink)}">Telegram</a><button type="button" class="small ghost" id="quick-share">${ic('share',15)}${t('শেয়ার করুন','Share')}</button></div>`; const qsb = $('#quick-share'); if (qsb) qsb.onclick = async () => { if (navigator.share) { try { await navigator.share({ title: SITE, url: qlink }); } catch (e) {} } else copyText(qlink); };
      } catch (x) { toast(x.message); } }; }
  $$('[data-plan]').forEach(b => b.onclick = async () => { try { const r = await api('/api/plan/request', { body: { plan: b.dataset.plan } }); $('#plan-msg').innerHTML = `<div class="ok-msg">${ic('check', 18)}<span>${esc(r.message)}</span></div>`; } catch (x) { toast(x.message); } });

  const advf = $('#advform'); if (advf) advf.onsubmit = async ev => { ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target));
    const wallets = Object.assign({}, d.settings.wallets || {});
    for (const k of Object.keys(f)) { const m = /^(feetype|feeflat|fee|bearer|mode|design)_(.+)$/.exec(k); if (!m) continue;
      wallets[m[2]] = Object.assign({}, wallets[m[2]] || {}, m[1] === 'feetype' ? { feeType: f[k] === 'flat' ? 'flat' : 'percent' } : m[1] === 'feeflat' ? { feeFlat: Number(f[k]) || 0 } : m[1] === 'fee' ? { feePercent: Number(f[k]) || 0 } : m[1] === 'bearer' ? { feeBearer: f[k] } : m[1] === 'mode' ? { verifyMode: f[k] } : { design: f[k] }); }
    for (const k of CRYPTO_KEYS_FE) wallets[k] = Object.assign({}, wallets[k] || {}, { uid: f['c_uid_'+k] || '', number: f['c_uid_'+k] || '', trc20: f['c_trc20_'+k] || '', bep20: f['c_bep20_'+k] || '', rate: Number(f['c_rate_'+k]) || 0 });
    const cryptoQrImages = {}; for (const k of CRYPTO_KEYS_FE) for (const n of ['uid','trc20','bep20']) { const el = ev.target.querySelector(`[name="c_qr_${n}_${k}"]`); if (el && el.files[0]) cryptoQrImages[k+'_'+n] = await fileData(el.files[0]); }
    const cryptoApi = {}; for (const k of CRYPTO_KEYS_FE) cryptoApi[k] = { apiKey: f['c_apikey_'+k] || '', apiSecret: f['c_apisecret_'+k] || '' };
    const cryptoCoins = {}; for (const c of COINS_FE) cryptoCoins[c[0]] = { address: f['coin_addr_'+c[0]] || '', network: f['coin_net_'+c[0]] || c[2][0], rate: Number(f['coin_rate_'+c[0]]) || 0 };
    try { await busy(ev.target.querySelector('button[type=submit]'), () => api('/api/settings', { body: { cryptoCoins, webhookEncryption: !!ev.target.querySelector('[name=webhookEncryption]')?.checked, webhookSecret: f.webhookSecret || '', cryptoRate: Number(f.cryptoRate) || 120, cryptoQrImages, cryptoApi, verifyMode: f.verifyMode, verifyWindowMin: Number(f.verifyWindowMin) || 15, telegramBotToken: f.telegramBotToken || '', telegramChatId: f.telegramChatId || '', telegramNotify: !!ev.target.querySelector('[name=telegramNotify]').checked, wallets } }));
      toast(t('সেভ হয়েছে', 'Saved')); dashboard('settings'); } catch (x) { $('#adv-msg').innerHTML = err(x.message); } };
  const tgt = $('#tg-test'); if (tgt) tgt.onclick = async () => { try { await api('/api/telegram/test', { body: {} }); toast(t('Telegram টেস্ট পাঠানো হয়েছে', 'Telegram test sent')); } catch (x) { toast(x.message); } };
  $$('[data-amt-chip]').forEach(c => c.onclick = () => { const inp = document.querySelector('#' + c.dataset.amtForm + ' [name=amount]'); if (inp) { inp.value = c.dataset.amtChip; inp.focus(); } });
  const tpf = $('#topup-form'); if (tpf) tpf.onsubmit = async ev => { ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target));
    try { const r = await busy(ev.target.querySelector('button'), () => api('/api/wallet/topup', { body: { amount: Number(f.amount), currency: f.currency || 'BDT', amountUsd: f.currency === 'USD' ? Number(f.amount) : undefined } }));
      $('#topup-msg').innerHTML = `<div class="ok-msg" style="margin-top:10px"><span>${esc(r.message || '')} ${r.checkoutUrl ? `<a href="${esc(r.checkoutUrl)}">${t('চেকআউটে পেমেন্ট করুন', 'Pay at checkout')}</a>` : ''}</span></div>`; } catch (x) { $('#topup-msg').innerHTML = err(x.message); } };
  $$('[data-plan-balance]').forEach(b => b.onclick = async () => { try { const r = await api('/api/plan/buy-balance', { body: { plan: b.dataset.planBalance } });
    toast(t('প্ল্যান চালু হয়েছে', 'Plan activated') + ' · ৳' + fmt(r.balance)); dashboard('billing'); } catch (x) { toast(x.message); } });
  $('#pwform').onsubmit = async ev => { ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target));
    if (f.pass !== f.pass2) return toast(t('দুটি পাসওয়ার্ড মিলছে না', 'Passwords do not match'));
    try { await busy(ev.target.querySelector('button'), () => api('/api/password', { body: f })); toast(t('পাসওয়ার্ড বদল হয়েছে', 'Password changed')); ev.target.reset(); } catch (x) { toast(x.message); } };
  $('#delform').onsubmit = async ev => { ev.preventDefault(); if (!confirm(t('অ্যাকাউন্ট মুছলে সব ডাটা চলে যাবে। নিশ্চিত?', 'Deleting removes all your data. Sure?'))) return;
    const f = Object.fromEntries(new FormData(ev.target));
    try { await api('/api/account/delete', { body: f }); localStorage.removeItem('tok'); KP_LOC.hash = '#/register'; } catch (x) { toast(x.message); } };
  $$('[data-pair]').forEach(b => b.onclick = async () => { try { const r = await api('/api/devices/pair-code', { body: { id: b.dataset.pair } }); const el = $('#pair-' + b.dataset.pair); if (el) el.innerHTML = `<div class="keyrow" style="margin-top:8px"><span>${t('Pairing code (১০ মিনিট):','Pairing code (10 min):')}</span><code>${esc(r.pairingCode)}</code><button type="button" class="copybtn" data-copy="${esc(r.pairingCode)}" title="${t('কপি করুন','Copy')}" aria-label="${t('কপি করুন','Copy')}">${ic('copy',15)}<span>${t('কপি করুন','Copy')}</span></button></div><div class="keyrow" style="margin-top:6px"><span>Webhook:</span><code>${esc(r.webhook)}</code><button type="button" class="copybtn" data-copy="${esc(r.webhook)}" title="${t('কপি করুন','Copy')}" aria-label="${t('কপি করুন','Copy')}">${ic('copy',15)}<span>${t('কপি করুন','Copy')}</span></button></div>`; } catch (x) { toast(x.message); } });
  $('#nd').onsubmit = async ev => { ev.preventDefault(); try { const r = await api('/api/devices', { body: Object.fromEntries(new FormData(ev.target)) }); const dk = $('#newdevkey'); if (dk) dk.innerHTML = `<div class="ok-msg">${ic('check',18)}<span>${t('ডিভাইস key (একবারই দেখা যাবে, এখনই সেভ করুন):','Device key (shown once, save it now):')}</span></div><div class="keyrow"><code>${esc(r.apiKey)}</code><button type="button" class="copybtn" data-copy="${esc(r.apiKey)}" title="${t('কপি করুন','Copy')}" aria-label="${t('কপি করুন','Copy')}">${ic('copy',15)}<span>${t('কপি করুন','Copy')}</span></button></div>`; showSecretModal(t('ডিভাইস key','Device key'), r.apiKey, t('একবারই দেখা যাবে — এখনই সেভ করুন। SMS অ্যাপে সাইট URL ও এই key বসান, অথবা pairing code ব্যবহার করুন।','Shown only once — save it now. Enter the site URL and this key in the SMS app, or use a pairing code.')); toast(t('ডিভাইস যোগ হয়েছে','Device added')); } catch (x) { toast(x.message); } };
  $$('[data-deldev]').forEach(b => b.onclick = async () => { if (confirm(t('এই ডিভাইসটি মুছে ফেলবেন?', 'Delete this device?'))) { await api('/api/devices/delete', { body: { id: b.dataset.deldev } }); dashboard(section); } });
  $$('[data-act2]').forEach(b => b.onclick = async () => { await api('/api/payments/act', { body: { ref: b.dataset.ref, act: b.dataset.act2 } }); dashboard(section); });
  const whf = $('#whform'); if (whf) whf.onsubmit = async ev => { ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target));
    try { await api('/api/settings', { body: { webhookUrl: f.webhookUrl } }); toast(t('Webhook URL সেভ হয়েছে', 'Webhook URL saved')); } catch (x) { toast(x.message); } };
  const wht = $('#wh-test'); if (wht) wht.onclick = async () => { const url = document.querySelector('#whform [name=webhookUrl]').value;
    try { const r = await api('/api/webhook/test', { body: { url } }); $('#wh-msg').innerHTML = `<div class="${r.ok ? 'ok-msg' : 'err'}" style="margin-top:10px">${ic(r.ok ? 'check' : 'x', 18)}<span>Webhook test: HTTP ${bn(r.status || 0)}</span></div>`; } catch (x) { toast(x.message); } };
  const nr = $('#notif-read'); if (nr) nr.onclick = async () => { await api('/api/notifications/read', { body: {} }); dashboard('notifications'); };
  const paintRows = list => { $('#pay-rows').innerHTML = list.map((p, i) => `<tr style="--i:${i}"><td><a href="/c/${esc(p.ref)}">${esc(p.ref)}</a>${p.note ? `<div class="muted" style="font-size:12px">${esc(p.note)}</div>` : ''}</td><td>৳ ${fmt(p.amount)}</td><td>${esc(d.methods[p.method] || '—')}</td><td>${badge(p.status)}</td><td><div class="acts"><button type="button" class="small ghost" data-copy="${esc(pubLink(p.checkoutUrl) || pubUrl('#/c/' + p.ref))}">${ic('copy', 15)}${t('লিংক', 'Link')}</button><button type="button" class="small ghost" data-detail="${esc(p.ref)}">${t('বিস্তারিত', 'Details')}</button></div></td></tr>`).join('') || `<tr><td colspan="5" class="muted center">${t('কোনো পেমেন্ট মিলল না', 'No payments match')}</td></tr>`;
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
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="small ghost" data-copy="${esc(pubLink(p.checkoutUrl) || pubUrl('#/c/' + p.ref))}">${ic('copy', 15)}${t('লিংক কপি', 'Copy link')}</button>
    <a class="small ghost" style="text-decoration:none" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(pubLink(p.checkoutUrl) || pubUrl('#/c/' + p.ref))}">WhatsApp</a>
    <button type="button" class="small ghost" id="wh-retry">${t('Webhook আবার পাঠান', 'Retry webhook')}</button></div>
    ${(r.webhookLog || []).length ? `<p class="muted" style="margin-top:10px">Webhook: ${r.webhookLog.map(w => esc(w.event) + ' HTTP ' + bn(w.status || 0)).join(' · ')}</p>` : ''}</div>`;
    const wr = $('#wh-retry'); if (wr) wr.onclick = async () => { try { const x = await api('/api/payments/webhook-retry', { body: { ref: p.ref } }); toast('Webhook HTTP ' + (x.status || 0)); } catch (e) { toast(e.message); } };
    $('#pay-detail').scrollIntoView({ behavior: 'smooth' }); } catch (x) { toast(x.message); } }); }
  bindDetail();
  loadStoreSwitcher();
  if (['invoices', 'shop', 'coupons', 'refunds', 'customers', 'team', 'reminders', 'reports', 'stores', 'wallet', 'smsdata', 'tickets', 'tutorials', 'activity', 'exports', 'playground', 'themes'].includes(section)) loadUserSection(section);
  initGlass(section);
  if (section === 'billing' || section === 'account') loadReferral();
  const crf = $('#coupon-redeem'); if (crf) crf.onsubmit = async ev => { ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target));
    try { const r = await busy(ev.target.querySelector('button'), () => api('/api/coupon/redeem', { body: { code: f.code.trim() } }));
      $('#coupon-redeem-msg').innerHTML = `<div class="ok-msg" style="margin-top:10px">${ic('check', 18)}<span>${esc(r.message || t('কুপন ব্যবহার হয়েছে', 'Coupon redeemed'))}</span></div>`; ev.target.reset(); }
    catch (x) { $('#coupon-redeem-msg').innerHTML = err(x.message); } };
}

// ---------- গ্রাহকের চেকআউট ----------
const isBdMobileFE = v => /^(?:\+?880|0)1[3-9]\d{8}$/.test(String(v || '').replace(/[\s-]/g, ''));
const logoOf = m => { const k = m && m.key; if (k === 'bank_ab') return 'assets/logos/bank_ab.png'; if (k === 'bank') return 'assets/logos/bank.svg'; return asset(m && m.logo) || walletDef(k).logo || ''; };
async function checkout(ref, step) {
  let p, ms;
  try { p = await api('/api/payment?ref=' + encodeURIComponent(ref)); ms = p.methods ? { methods: p.methods } : await api('/api/methods?ref=' + encodeURIComponent(ref)); } catch (x) { page(notFoundCard('পেমেন্ট লিংক পাওয়া যায়নি', 'Payment link not found', x.message)); return; }
  const M = (ms.methods || []).filter(m => (m.configured === true || m.limitReached) && (m.number || m.accountNumber || m.address || (m.addresses || []).length || (m.coins || []).some(c => c.configured) || (m.kind === 'qr' && m.qr) || (m.kind === 'crypto' && (m.uid || m.qr)))) /* configured-only: unconfigured/limit-only and empty crypto/QR never shown */.map(m => { const def = walletDef(m.key); return Object.assign({}, def, m, { name: m.name || def.name || m.key, logo: m.logo || def.logo || '', kind: m.kind || def.kind || 'mfs' }); }), savedSel = sessionStorage.getItem('selMethod:' + ref), cur = M.find(x => x.key === (p.method || savedSel)); if (!p.method && savedSel) p.method = savedSel;
  if (p.status !== 'created') return statusView(p, M);
  if (step === 'pay' && cur) return payPage(p, cur);
  if (step === 'confirm' && cur) return confirmPage(p, cur);
  page(`<main class="wrap"><div class="card">${hero(p)}${stepper(['active', '', '', ''])}<h2>${ic('wallet', 18)}${t('পেমেন্ট মাধ্যম বাছাই করুন', 'Choose a payment method')}</h2>
${M.some(m => isCryptoMethod(m)) && M.some(m => !isCryptoMethod(m)) ? `<div style="display:flex;gap:8px;margin:10px 0"><button type="button" class="small" data-mtab="mfs">MFS / Bank / QR</button><button type="button" class="small ghost" data-mtab="crypto">Crypto</button></div>` : ''}
<div class="grid">
${M.length ? '' : `<div class="err">${t('মার্চেন্ট এখনো কোনো পেমেন্ট মাধ্যম সেট করেননি। মার্চেন্টের সাথে যোগাযোগ করুন।', 'The merchant has not set up any payment method yet. Please contact the merchant.')}</div>`}${M.map((m, i) => `<div class="m${p.method === m.key ? ' sel' : ''}" style="--i:${i};${m.configured === false ? 'opacity:.45' : ''}" data-k="${esc(m.key)}" data-kind="${isCryptoMethod(m) ? 'crypto' : 'mfs'}" data-conf="${m.configured === false ? '0' : '1'}"><span class="tick">${ic('check', 14)}</span><div class="lg"><img src="${esc(logoOf(m))}" alt="${esc(m.name)}" onerror="logoFallback(this)"></div>${esc(m.name)}${isCryptoMethod(m) ? `<div class="muted" style="font-size:11px">Crypto${m.network ? ' · ' + esc(m.network) : ''}</div>` : ''}${m.configured === false && !m.limitReached ? `<div class="muted" style="font-size:11px">${t('সেট করা হয়নি', 'Not set up')}</div>` : ''}${(m.limitWarning==='full'||m.limitReached) ? `<div style="font-size:11px;color:#dc2626;font-weight:700">${svgIcon('alert',18)} ${t('লিমিট পূর্ণ — পেমেন্ট ব্যর্থ হতে পারে, অন্য নম্বর/মাধ্যম চেষ্টা করুন', 'Limit full — may fail, try another number/method')}</div>` : m.limitWarning==='near' ? `<div style="font-size:11px;color:#d97706;font-weight:700">${svgIcon('alert',18)} ${t('লিমিট প্রায় পূর্ণ', 'Limit near full')}</div>` : ''}</div>`).join('')}</div>
<div id="coin-box" style="display:none;margin:10px 0"><label class="lb">${t('কয়েন বাছুন','Choose coin')}</label><select id="coin-sel" class="wallet-type" style="width:100%"></select><label class="lb">${t('নেটওয়ার্ক','Network')}</label><select id="coin-net" class="wallet-type" style="width:100%"></select><p class="muted" id="coin-info"></p></div>
${(p.supportWhatsapp||p.supportContact) ? `<div class="box" style="margin:10px 0"><b>${t('মার্চেন্ট সাপোর্ট','Merchant support')}</b>${p.supportWhatsapp?`<div class="kv"><span>WhatsApp</span><a target="_blank" rel="noopener" href="https://wa.me/${esc(String(p.supportWhatsapp).replace(/\D/g,''))}">${esc(p.supportWhatsapp)}</a></div>`:''}${p.supportContact?`<div class="kv"><span>${t('যোগাযোগ','Contact')}</span><b>${esc(p.supportContact)}</b></div>`:''}</div>` : ''}
<div id="e"></div><button id="nx" ${p.method ? '' : 'disabled'}>${t('পরবর্তী ধাপ', 'Next step')} ${ic('arrow', 18)}</button><button type="button" class="ghost" id="cancel-pay" style="margin-top:10px">${t('পেমেন্ট বাতিল করুন', 'Cancel payment')}</button>${secure()}</div></main>`); expiryTick(p);
  let sel = p.method;
  const setTab = tab => { $$('[data-mtab]').forEach(b => b.className = 'small' + (b.dataset.mtab === tab ? '' : ' ghost'));
    $$('.m').forEach(el => el.style.display = el.dataset.kind === tab ? '' : 'none'); };
  $$('[data-mtab]').forEach(b => b.onclick = () => setTab(b.dataset.mtab));
  setTab(M.some(m => !isCryptoMethod(m)) ? 'mfs' : 'crypto');
  const paintCoin = () => { const mm = M.find(x => x.key === sel); const box = $('#coin-box'); if (!box) return;
    if (!mm || mm.key !== 'cryptocoin') { box.style.display = 'none'; return; }
    const coins = (mm.coins || []).filter(c => c.configured); box.style.display = coins.length ? 'block' : 'none';
    const cs = $('#coin-sel'); cs.innerHTML = coins.map(c => `<option value="${esc(c.symbol)}">${esc(c.symbol)} — ${esc(c.name)}${c.rate ? ' · 1 ' + esc(c.symbol) + ' = ৳' + fmt(c.rate) : ''}</option>`).join('');
    const paintNet = () => { const c = coins.find(x => x.symbol === cs.value) || coins[0]; if (!c) return;
      $('#coin-net').innerHTML = (c.networks || [c.network]).map(n => `<option value="${esc(n)}" ${n === c.network ? 'selected' : ''}>${esc(n)}</option>`).join('');
      $('#coin-info').innerHTML = '<img src="assets/methods/coins/'+c.symbol+'.svg" alt="" style="width:18px;height:18px;vertical-align:-3px;margin-right:6px" onerror="logoFallback(this)">' + esc( c.rate ? t('ঠিক পরিমাণ: ','Exact amount: ') + (Number(p.payAmount || p.amount) / c.rate).toFixed(c.decimals || 8).replace(/0+$/,'').replace(/\.$/,'') + ' ' + c.symbol + ' · ' + c.address : t('এই কয়েনের রেট সেট নেই','Rate not set for this coin')) ; };
    cs.onchange = paintNet; paintNet(); };
  let autoTimer = null;
  $$('.m').forEach(el => el.onclick = () => {
    if (el.dataset.conf === '0') return;
    $$('.m').forEach(x => x.classList.remove('sel')); el.classList.add('sel'); sel = el.dataset.k; sessionStorage.setItem('selMethod:' + ref, sel); $('#nx').disabled = false; $('#e').innerHTML = ''; paintCoin();
    clearTimeout(autoTimer); const nx = $('#nx');
    if (sel === 'cryptocoin') { nx.innerHTML = t('পরবর্তী ধাপ', 'Next step') + ' ' + ic('arrow', 18); return; } /* coin/network choice first, no auto-advance */
    nx.innerHTML = t('পরের ধাপে যাচ্ছে…', 'Going to next step…');
    const hashAtClick = KP_LOC.hash;
    autoTimer = setTimeout(() => { if (sel === el.dataset.k && $('#nx') === nx && KP_LOC.hash === hashAtClick) nx.click(); }, 1500); });
  paintCoin();
  const cp = $('#cancel-pay'); if (cp) cp.onclick = async () => { clearTimeout(autoTimer); if (!confirm(t('পেমেন্ট বাতিল করবেন?', 'Cancel this payment?'))) return; try { await api('/api/payment/cancel', { body: { ref } }); checkout(ref); } catch (x) { $('#e').innerHTML = err(x.message); } };
  $('#nx').onclick = async ev => { try { await busy(ev.currentTarget, () => api('/api/payment/method', { body: { ref, method: sel, coin: sel === 'cryptocoin' ? ($('#coin-sel') || {}).value : undefined, network: sel === 'cryptocoin' ? ($('#coin-net') || {}).value : undefined } })); KP_LOC.hash = `#/c/${ref}/pay`; } catch (x) { $('#e').innerHTML = err(x.message); } };
}
function payPage(p, m) {
  const amt = fmt(p.payAmount || p.amount); const crypto = isCryptoMethod(m), network = m.network || '';
  const src = LANG === 'en' && (m.stepsEn || '').trim() ? m.stepsEn : m.steps; const hasNum = (m.number || '').trim() !== '' && !(crypto && isBdMobileFE(m.number));
  let showNum = false; let lines = [];
  if (crypto && (!String(src || '').trim() || /send money|cash in|\bPIN\b/i.test(String(src || '')))) {
    lines = LANG === 'en'
      ? [`Open your ${m.name} app or website.`, network ? `Choose the ${network} network — sending on a wrong network can lose your money.` : 'Choose exactly the network the merchant gave — sending on a wrong network can lose your money.', `Send crypto worth ৳${amt} to the UID / address below.`, 'Copy the TxID (transaction hash) after sending.', 'Submit the TxID in the next step — the merchant verifies and confirms.']
      : [`আপনার ${m.name} অ্যাপ বা ওয়েবসাইট খুলুন।`, network ? `নেটওয়ার্ক হিসেবে ${network} বাছুন — ভুল নেটওয়ার্কে পাঠালে টাকা হারাতে পারেন।` : 'মার্চেন্টের দেওয়া নেটওয়ার্কই বাছুন — ভুল নেটওয়ার্কে পাঠালে টাকা হারাতে পারেন।', `নিচের UID / ঠিকানায় ৳${amt} সমমূল্যের ক্রিপ্টো পাঠান।`, 'পাঠানোর পর TxID (transaction hash) কপি করে রাখুন।', 'পরের ধাপে TxID জমা দিন — মার্চেন্ট যাচাই করে নিশ্চিত করবেন।'];
    if (hasNum) showNum = true;
  } else String(src || '').replace(/\{name\}/g, m.name).replace(/\{amount\}/g, amt).replace(/\{network\}/g, network).split('\n').map(s => s.trim()).filter(Boolean).forEach(ln => {
    if (ln.includes('{number}')) { if (hasNum) showNum = true; ln = ln.replace('{number}', hasNum ? m.number : ''); } ln = ln.replace('{qr}', '').trim(); if (ln) lines.push(ln); });
  if (!lines.length) lines.push(LANG === 'en' ? `Send ৳${amt} using ${m.name}.` : `${m.name} দিয়ে ৳${amt} পাঠান।`);
  const isQr = !crypto && m.mtype === 'Bangla QR'; if (hasNum && !isQr) showNum = true; const qrImg = crypto ? (m.qr ? asset(m.qr) : '') : (m.qr ? asset(m.qr) : (isQr ? '' : (p.qrSvg || '')));
  const rate = Number(p.cryptoRate || m.cryptoRate || 120); const coinSym = p.cryptoCoin || 'USDT'; const usdt = crypto ? String(p.cryptoAmount || (Number(p.payAmount || p.amount) / rate).toFixed(8).replace(/0+$/,'').replace(/\.$/,'')) : '';
  const cryptoBox = crypto ? `<div class="box" style="text-align:center"><div class="muted">${t('ঠিক এই পরিমাণ পাঠান','Send exactly this amount')} ${esc(coinSym)}${p.cryptoNetwork ? ' · ' + esc(p.cryptoNetwork) : ''}</div>
  <div style="font-size:30px;font-weight:800">${esc(usdt)} ${esc(coinSym)}</div>
  <div class="muted">1 ${esc(coinSym)} = ৳${fmt(rate)} · ৳${fmt(p.payAmount || p.amount)} ÷ ${fmt(rate)}</div>
  <button type="button" class="copy" data-copy="${esc(usdt)}" style="margin-top:8px">${ic('copy',16)}${t('পরিমাণ কপি','Copy amount')}</button>
  <p class="muted" style="margin-top:10px">${esc(LANG==='en' ? (m.externalNote||m.directNote||'') : (m.externalNoteBn||m.directNoteBn||m.directNote||''))}</p></div>
  ${(m.addresses||[]).filter(a => !p.cryptoNetwork || a.network === p.cryptoNetwork || !(m.addresses||[]).some(x => x.network === p.cryptoNetwork)).map(a=>`<div class="box" style="text-align:center"><div class="muted"><b>${esc(a.network)}</b> ${a.network==='UID'?'':t('নেটওয়ার্ক — ভুল নেটওয়ার্কে পাঠালে টাকা হারাতে পারেন','network — wrong network can lose your money')}</div>
  ${a.qr?`<img src="${esc(asset(a.qr))}" alt="QR" style="width:190px;height:190px;object-fit:contain;background:#fff;border-radius:14px;padding:8px;margin:8px auto">`:''}
  <div class="row"><div class="num" style="font-size:15px;letter-spacing:0;overflow-wrap:anywhere">${esc(a.address)}</div><button type="button" class="copy" data-copy="${esc(a.address)}">${ic('copy',16)}${t('কপি','Copy')}</button></div></div>`).join('')}` : '';
  const riskBox = crypto ? `<div class="risk-box">${ic('alert', 18)}<div><b>${t('ক্রিপ্টো ঝুঁকি', 'Crypto risk')}</b><p>${esc(cryptoRiskText(m))}</p>${network ? `<p>${t('নেটওয়ার্ক:', 'Network:')} <b>${esc(network)}</b></p>` : ''}</div></div>` : '';
  const bk = m.bank || {}; const bankName = m.bankName || bk.bankName, branch = m.branch || bk.branch, accountName = m.accountName || bk.accountName, accountNumber = m.accountNumber || bk.accountNumber;
  const bankBox = (m.kind === 'bank' || String(m.key || '').startsWith('bank') || m.key === 'npsb') && (bankName || branch || accountName || accountNumber) ? `<div class="box"><div class="muted">${ic('bank', 15)} ${t('ব্যাংক তথ্য', 'Bank details')}</div>
  ${bankName ? `<div class="kv"><span>${t('ব্যাংক', 'Bank')}</span><b>${esc(bankName)}</b></div>` : ''}
  ${branch ? `<div class="kv"><span>${t('শাখা', 'Branch')}</span><b>${esc(branch)}</b></div>` : ''}
  ${accountName ? `<div class="kv"><span>${t('অ্যাকাউন্টের নাম', 'Account name')}</span><b>${esc(accountName)}</b></div>` : ''}
  ${accountNumber ? `<div class="row" style="margin-top:8px"><div class="num" style="font-size:19px">${esc(accountNumber)}</div><button type="button" class="copy" data-copy="${esc(String(accountNumber).replace(/[^0-9]/g, ''))}">${ic('copy', 16)}${t('কপি', 'Copy')}</button></div>` : ''}</div>` : '';
  page(`<main class="wrap"><div class="card">${hero(p)}${stepper(['done', 'active', '', ''])}${cryptoBox}
<div class="mhead"><div class="lg"><img src="${esc(logoOf(m))}" alt=""></div><div><h2>${esc(m.name)}${t(' দিয়ে পেমেন্ট', ' payment')}</h2><div class="muted">${t('নিচের নির্দেশনা অনুসরণ করুন', 'Follow the instructions below')}</div></div><a class="chg" href="/c/${esc(p.ref)}">${ic('back', 14)}${t('বদলান', 'Change')}</a></div>
<ol class="howto">${lines.map((l, i) => `<li style="--i:${i}"><span class="n">${bn(i + 1)}</span><span class="t">${esc(l)}</span></li>`).join('')}</ol>${riskBox}
${qrImg ? `<div class="qrbox">${crypto ? `<div class="muted" style="font-weight:700">${esc(m.name)} QR${network ? ' · ' + esc(network) : ''}</div>` : `<div class="bq"><img src="assets/logos/banglaqr.png" alt="Bangla QR"></div>`}<div class="qr"><i></i><i></i><i></i><i></i><img src="${esc(qrImg)}" alt="QR"></div><div class="amt">৳ ${amt}</div><div class="muted">${t('স্ক্যান করুন অথবা ছবিটি ডাউনলোড করুন', 'Scan it or download the image')}</div><button type="button" class="ghost" id="dq">${ic('download', 18)}${t('QR ডাউনলোড করুন', 'Download QR')}</button></div>` : ''}
${isQr && !qrImg ? `<div class="err">${ic('x', 18)}${t('Bangla QR এখনো আপলোড করা হয়নি। অন্য মাধ্যম বাছুন অথবা মার্চেন্টের সাথে যোগাযোগ করুন।', 'Bangla QR has not been uploaded yet. Choose another method or contact the merchant.')}</div>` : ''}
${bankBox}
${showNum ? `<div class="box"><div class="muted">${crypto ? t('UID / ওয়ালেট ঠিকানা', 'UID / wallet address') + (network ? ' · ' + esc(network) : '') : (qrImg ? t('অথবা সরাসরি ', 'Or send directly to ') : '') + esc(m.name) + ' · ' + esc(m.mlabel || typeLabel(m.mtype))}</div><div class="row"><div class="num" style="${crypto ? 'font-size:16px;letter-spacing:0;overflow-wrap:anywhere' : ''}">${esc(m.number)}</div><button type="button" class="copy" data-copy="${esc(crypto ? String(m.number).trim() : String(m.number).replace(/[^0-9]/g, ''))}">${ic('copy', 16)}${t('কপি', 'Copy')}</button></div>${crypto && network ? `<div class="kv"><span>${t('নেটওয়ার্ক', 'Network')}</span><b>${esc(network)}</b></div>` : ''}</div>` : ''}
${crypto && p.cryptoAddress && !isBdMobileFE(p.cryptoAddress) && p.cryptoAddress !== m.number && !(m.addresses || []).some(a => a.address === p.cryptoAddress) ? `<div class="box"><div class="muted">${esc(coinSym)} ${t('ঠিকানা','address')}${p.cryptoNetwork ? ' · ' + esc(p.cryptoNetwork) : ''}</div><div class="row"><div class="num" style="font-size:15px;letter-spacing:0;overflow-wrap:anywhere">${esc(p.cryptoAddress)}</div><button type="button" class="copy" data-copy="${esc(p.cryptoAddress)}">${ic('copy',16)}${t('কপি','Copy')}</button></div><p class="muted">${t('TXID হাতে যাচাই হবে — অটো on-chain যাচাই নেই।','TXID is verified manually — no automatic on-chain verification.')}</p></div>` : ''}
${(p.supportWhatsapp||p.supportContact) ? `<div class="box" style="margin-top:10px"><b>${t('মার্চেন্ট সাপোর্ট','Merchant support')}</b>${p.supportWhatsapp?`<div class="kv"><span>WhatsApp</span><a target="_blank" rel="noopener" href="https://wa.me/${esc(String(p.supportWhatsapp).replace(/\D/g,''))}">${esc(p.supportWhatsapp)}</a></div>`:''}${p.supportContact?`<div class="kv"><span>${t('যোগাযোগ','Contact')}</span><b>${esc(p.supportContact)}</b></div>`:''}</div>` : ''}
<a class="btn green" href="/c/${esc(p.ref)}/confirm" style="margin-top:16px">${ic('check', 20)}${t('আমি পেমেন্ট করেছি', 'I have paid')}</a><a class="back" href="/c/${esc(p.ref)}" style="margin:14px 0 0">${ic('back', 14)}${t('মাধ্যম বদলান', 'Change method')}</a>${secure()}</div></main>`); expiryTick(p);
  const dq = $('#dq'); if (dq) dq.onclick = async () => { try { const b = await (await fetch(qrImg)).blob(); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `${SITE}-${m.key}-QR` + (m.qr ? '.png' : '.svg'); a.click(); } catch (e) { window.open(qrImg, '_blank'); } };
}
function confirmPage(p, m, e) {
  const crypto = isCryptoMethod(m); const vmode = p.verifyMode || m.verifyMode || 'sender';
  page(`<main class="wrap"><div class="card">${hero(p)}${stepper(['done', 'done', 'active', ''], false, false)}
<div class="state" style="padding-top:0"><div class="sic" style="margin-top:0">${ic('shield', 32)}</div><h2 style="margin-top:6px">${t('পেমেন্ট যাচাই করুন', 'Verify your payment')}</h2>
<p class="muted">${crypto ? t('TxID (transaction hash) দিন — মার্চেন্ট যাচাই করে নিশ্চিত করবেন। না মিললে পেমেন্ট পেন্ডিং থাকবে, নিশ্চিত দেখাবে না।', 'Enter the TxID (transaction hash) — the merchant verifies and confirms. If it does not match, the payment stays pending and will not show as confirmed.') : t('আমরা দেখব ', 'We will check whether your money has arrived in ') + esc(m.name) + t('-এ আপনার টাকা এসেছে কিনা। না মিললে পেমেন্ট পেন্ডিং থাকবে, নিশ্চিত দেখাবে না।', '. If it does not match, the payment stays pending and will not show as confirmed.')}</p></div>${e ? err(e) : ''}
<form id="cf">${crypto ? `<label class="lb">${t('কোনভাবে পাঠিয়েছেন','How did you send')}</label><select name="network" class="wallet-type" style="width:100%">
  ${m.key==='cryptocoin' ? `<option value="${esc(p.cryptoNetwork||'')}">${esc(p.cryptoCoin||'')} · ${esc(p.cryptoNetwork||'')} (TXID)</option>` : `<option value="UID">${m.key==='binance'?'Binance UID / Order ID':'Bybit UID (manual verification)'}</option><option value="TRC20">USDT TRC20 (TxHash)</option><option value="BEP20">USDT BEP20 (TxHash)</option>`}</select>
  ${m.key==='bybit'?`<p class="muted">${t('Bybit UID পেমেন্ট মার্চেন্ট হাতে যাচাই করবেন।','Bybit UID payments are verified manually by the merchant.')}</p>`:''}
  <input type="hidden" name="sender" value="">` : `<label class="lb">${t('যে নম্বর থেকে টাকা পাঠিয়েছেন', 'The number you sent the money from')} <span style="font-weight:400">${vmode === 'unique' ? t('(ঐচ্ছিক — পরিমাণ দিয়েই মিলবে)', '(optional — matched by amount)') : t('(অবশ্যই দিতে হবে)', '(required)')}</span></label>${field('phone', 'name="sender" placeholder="01XXXXXXXXX" inputmode="numeric" autocomplete="off"' + (vmode === 'unique' ? '' : ' required'))}`}
<label class="lb">${crypto ? (m.key==='binance' ? 'TxHash / Binance Order ID' : 'TxHash / Order ID') + ' <span style="font-weight:400">' + t('(অবশ্যই দিতে হবে)', '(required)') + '</span>' : 'Transaction ID <span style="font-weight:400">' + t('(ঐচ্ছিক, দিলে আরও দ্রুত মেলে)', '(optional, matches faster if given)') + '</span>'}</label>${field('key', `name="trx" placeholder="${crypto ? t('যেমন 0x… / TxID', 'e.g. 0x… / TxID') : t('যেমন 8N7A6D5EX', 'e.g. 8N7A6D5EX')}" autocapitalize="characters" autocomplete="off"${crypto ? ' required' : ''}`)}
${crypto ? `<p class="muted">${ic('alert', 14)} ${esc(cryptoRiskText(m))}</p>` : ''}
<button type="submit">${t('যাচাই করুন', 'Verify')} ${ic('arrow', 18)}</button></form><a class="back" href="/c/${esc(p.ref)}/pay" style="margin:14px 0 0">${ic('back', 14)}${t('নির্দেশনায় ফিরুন', 'Back to instructions')}</a>${secure()}</div></main>`);
  $('#cf').onsubmit = async ev => { ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target)); f.ref = p.ref; if (crypto) f.trx = String(f.trx || '').trim();
    try { await busy(ev.target.querySelector('button'), () => crypto ? api('/api/crypto/verify', { body: { payment_id: p.ref, tx_hash: f.trx, network: f.network } }) : api('/api/payment/submit', { body: f })); KP_LOC.hash = '#/c/' + p.ref; checkout(p.ref); } catch (x) { confirmPage(p, m, x.message); } };
}
function statusView(p, M) {
  const m = M.find(x => x.key === p.method);
  if (p.status === 'paid') { CZ.show(Object.assign({}, p, { method: m ? { name: m.name, logo: m.logo } : null, createdAt: p.created }), p.design);
    const rl = document.createElement('div'); rl.className = 'receipt-link no-print';
    rl.innerHTML = returnBtn(p.successUrl || p.returnUrl, t('মার্চেন্টের সাইটে ফিরুন', 'Return to merchant')) + `<a class="btn ghost" href="/receipt/${esc(p.ref)}">${ic('receipt', 18)}${t('রিসিট দেখুন / প্রিন্ট করুন', 'View / print receipt')}</a>`;
    $('#root').appendChild(rl); return; }
  const c = { verifying: ['done', 'done', 'active', ''], paid: ['done', 'done', 'done', 'done'], failed: ['done', 'done', 'done', 'fail'], expired: ['done', 'fail', '', ''], cancelled: ['done', 'fail', '', ''] }[p.status] || ['done', '', '', ''];
  let body = '';
  const crypto = isCryptoMethod(m) || isCryptoKey(p.method);
  const cancelBtn = returnBtn(p.cancelUrl || p.returnUrl, t('মার্চেন্টের সাইটে ফিরুন', 'Return to merchant'));
  const trxBox = `<div class="set-sec" style="text-align:left;margin-top:16px"><h3>${ic('key', 17)}${crypto ? 'TxID (transaction hash)' : t('Transaction ID দিয়ে যাচাই করুন', 'Verify with Transaction ID')}</h3>
  <p class="muted" style="margin:0 0 6px">${crypto ? t('ক্রিপ্টো পাঠিয়ে থাকলে TxID (transaction hash) দিন — মার্চেন্ট যাচাই করে নিশ্চিত করবেন।', 'If you have sent crypto, enter the TxID (transaction hash) — the merchant verifies and confirms.') : t('টাকা পাঠিয়ে থাকলে SMS-এর Transaction ID ও আপনার নম্বর দিন — দ্রুত মিলিয়ে নেওয়া হবে।', 'If you have sent the money, enter the Transaction ID from the SMS and your number for a faster match.')}</p>
  <form id="trx-form">${field('key', `name="trx" placeholder="${crypto ? 'TxID' : 'Transaction ID (' + t('ঐচ্ছিক, যেমন', 'optional, e.g.') + ' 8N7A6D5EX)'}" autocapitalize="characters" autocomplete="off"${crypto ? ' required' : ''}`)}
  ${crypto ? '' : field('phone', `name="sender" placeholder="${t('যে নম্বর থেকে পাঠিয়েছেন (অবশ্যই)', 'Number you sent from (required)')}" inputmode="numeric" autocomplete="off" required`)}
  <div id="trx-err"></div><button type="submit" class="small" style="padding:12px 20px">${crypto ? t('TxID জমা দিন', 'Submit TxID') : t('জমা দিন', 'Submit')}</button></form></div>`;
  if (p.status === 'verifying') body = `<div class="state"><div class="verify-ring">${ic('shield', 34)}</div><h2>${t('পেমেন্ট যাচাই করা হচ্ছে', 'Verifying your payment')}</h2><p class="muted">${t('অনুগ্রহ করে পেজ বন্ধ করবেন না', 'Please do not close this page')} <span class="dots"><span></span><span></span><span></span></span></p><p class="muted" id="slow" style="display:none;margin-top:10px">${t('টাকা মিলিয়ে নিতে একটু বেশি সময় লাগছে। আপনার পাঠানো সফল হয়ে থাকলে চিন্তা নেই, মিললেই এখানে নিশ্চিত দেখাবে।', 'Matching your payment is taking a little longer. If your transfer was successful, do not worry; it will show as confirmed here as soon as it matches.')}</p></div>` + trxBox;
  else if (p.status === 'paid') body = `<div class="state">${okIcon()}<h2>${t('পেমেন্ট নিশ্চিত হয়েছে', 'Payment confirmed')}</h2><p class="muted">${esc(m ? m.name : '')} · ৳ ${fmt(p.amount)}</p></div>`;
  else if (p.status === 'expired') body = `<div class="state">${failIcon()}<h2>${t('লিংকের মেয়াদ শেষ', 'Link expired')}</h2><p class="muted">${t('এই পেমেন্ট লিংকের মেয়াদ শেষ হয়ে গেছে। মার্চেন্টের কাছে নতুন লিংক চান। টাকা পাঠিয়ে থাকলে মার্চেন্টকে Ref নম্বরটি জানান।', 'This payment link has expired. Ask the merchant for a new link. If you already sent money, tell the merchant the Ref number.')}</p></div>` + cancelBtn;
  else if (p.status === 'cancelled') body = `<div class="state">${failIcon()}<h2>${t('পেমেন্ট বাতিল হয়েছে', 'Payment cancelled')}</h2><p class="muted">${t('এই পেমেন্টটি বাতিল করা হয়েছে।', 'This payment was cancelled.')}</p></div>` + cancelBtn;
  else body = `<div class="state">${failIcon()}<h2>${t('পেমেন্ট যাচাই হয়নি', 'Payment not verified')}</h2><p class="muted">${t('পরিমাণ বা প্রেরকের নম্বর মেলেনি। আবার চেষ্টা করুন।', 'The amount or sender number did not match. Please try again.')}</p><button class="ghost" id="rt">${ic('refresh', 18)}${t('আবার চেষ্টা করুন', 'Try again')}</button></div>` + cancelBtn + trxBox;
  page(`<main class="wrap"><div class="card">${hero(p)}${stepper(c, ['failed', 'expired', 'cancelled'].includes(p.status))}${body}${secure()}</div></main>`);
  const tf = $('#trx-form'); if (tf) tf.onsubmit = async ev => { ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target));
    try { await busy(ev.target.querySelector('button'), () => api('/api/payment/trx', { body: { ref: p.ref, trx: String(f.trx || '').trim(), sender: f.sender } }));
      toast(t('TrxID জমা হয়েছে, যাচাই চলছে', 'TrxID submitted, verifying')); checkout(p.ref); }
    catch (x) { $('#trx-err').innerHTML = err(x.message); } };
  if (p.status === 'paid') confetti();
  if (p.status === 'failed') $('#rt').onclick = async () => { await api('/api/payment/retry', { body: { ref: p.ref } }); checkout(p.ref); };
  if (p.status === 'verifying') {
    pollN = 0; const t0 = Date.now(); const tick = async () => {
      if (!KP_LOC.hash.startsWith('#/c/' + p.ref)) return;
      const slow = $('#slow'); if (slow && Date.now() - t0 > 45000) slow.style.display = 'block';
      try { const s = await api('/api/status?ref=' + encodeURIComponent(p.ref)); if (s.status !== 'verifying') return checkout(p.ref); } catch (e) { /* retry */ }
      pollN++; timer = setTimeout(tick, pollN < 15 ? 4000 : 10000);   // Redis কমান্ড বাঁচাতে ধীরে ধীরে ব্যবধান বাড়ে
    }; timer = setTimeout(tick, 4000);
  }
}

// ---------- অ্যাডমিন ----------
const fileData = f => new Promise((res, rej) => { if (!f) return res(null); const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); });
function adminLogin(e, needTotp, keepPass) {
  document.title = t('অ্যাডমিন লগইন', 'Admin login') + ' — ' + SITE;
  page(`<main class="wrap"><div class="card"><div class="auth-ic">${ic('key', 26)}</div><h1>${t('অ্যাডমিন', 'Admin')}</h1><p class="muted">${t('চালিয়ে যেতে পাসওয়ার্ড দিন', 'Enter the password to continue')}</p>${e ? err(e) : ''}<form id="f">${field('lock', `name="password" type="password" placeholder="Admin password" autocomplete="current-password" required value="${esc(keepPass || '')}"`)}${needTotp ? field('key', `name="totp" placeholder="${t('2FA কোড', '2FA code')}" inputmode="numeric" maxlength="6" autocomplete="one-time-code" required`) : ''}<button type="submit">${t('প্রবেশ করুন', 'Enter')} ${ic('arrow', 18)}</button></form></div></main>`);
  $('#f').onsubmit = async ev => { ev.preventDefault(); const data = Object.fromEntries(new FormData(ev.target)); try { const r = await busy(ev.target.querySelector('button'), () => api('/api/admin/login', { body: data })); localStorage.setItem('atok', r.token); route(); } catch (x) { adminLogin(x.message, /2FA/.test(x.message || ''), /2FA/.test(x.message || '') ? data.password : ''); } };
}
async function admin(tab) {
  const A = { admin: true };
  try {
    if (NEW_ADMIN_TABS.includes(tab)) { await adminExtra(tab); }
    else if (tab === 'auto') {
      const d = await api('/api/admin/auto', A);
  try { const la=(d.limitAlerts||[]); const sig=la.map(x=>x.key+x.number+x.level).join('|');
    if (la.length && sessionStorage.getItem('limitPopup')!==sig) { sessionStorage.setItem('limitPopup',sig);
      const ov=document.createElement('div'); ov.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px';
      ov.innerHTML='<div style="background:var(--card,#fff);color:inherit;border-radius:18px;max-width:440px;width:100%;padding:22px;box-shadow:0 20px 60px rgba(0,0,0,.3)"><b style="font-size:17px">' + svgIcon('alert',18) + ' '+t('রিসিভ লিমিটের reminder','Receive limit reminder')+'</b>'+la.map(x=>'<div style="margin-top:10px">'+esc(x.name)+' <b>'+esc(x.number)+'</b> — '+(x.level==='full'?t('লিমিট পূর্ণ','limit full'):t('লিমিট প্রায় পূর্ণ','limit near full'))+' ('+bn(x.pct)+'%)</div>').join('')+'<p class="muted" style="font-size:13px">'+t('মাধ্যমটি লুকানো হয়নি — চেকআউটে গ্রাহক সতর্কতা দেখবেন। কমা দিয়ে আরেকটি নম্বর যোগ করুন অথবা Merchant/Agent ধরন নিন।','The method is not hidden — customers see a warning at checkout. Add another number with a comma, or switch to Merchant/Agent.')+'</p><button type="button" class="primary" style="width:100%" onclick="this.closest(\'div[style*=fixed]\').remove()">'+t('বুঝেছি','Got it')+'</button></div>';
      ov.onclick=e=>{ if(e.target===ov) ov.remove(); }; document.body.appendChild(ov); } } catch(e) {}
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
<div class="row2"><div><label class="l">${t('ফি ধরন', 'Fee type')}</label><select name="feeType"><option value="percent" ${m.feeType!=='flat'?'selected':''}>${t('শতকরা %','Percent %')}</option><option value="flat" ${m.feeType==='flat'?'selected':''}>${t('নির্দিষ্ট ৳','Flat ৳')}</option></select></div>
<div><label class="l">${t('ফি %', 'Fee %')}</label><input name="feePercent" type="number" min="0" max="50" step="0.01" value="${esc(m.feePercent || 0)}"></div>
<div><label class="l">${t('নির্দিষ্ট ফি ৳', 'Flat fee ৳')}</label><input name="feeFlat" type="number" min="0" step="0.01" value="${esc(m.feeFlat || 0)}"></div>
<div><label class="l">${t('ফি কে দেবে', 'Fee bearer')}</label><select name="feeBearer"><option value="customer" ${m.feeBearer !== 'merchant' ? 'selected' : ''}>${t('গ্রাহক','Customer')}</option><option value="merchant" ${m.feeBearer === 'merchant' ? 'selected' : ''}>${t('মার্চেন্ট','Merchant')}</option></select></div></div>
<div class="row2"><div><label class="l">${t('যাচাইয়ের ধরন', 'Verification mode')}</label><select name="verifyMode">${[['trx','TrxID'],['sender','Sender Number Auto'],['unique','Unique Amount Auto']].map(x=>`<option value="${x[0]}" ${m.verifyMode===x[0]?'selected':''}>${x[1]}</option>`).join('')}</select></div>
<div><label class="l">${t('চেকআউট থিম', 'Checkout theme')}</label><select name="design"><option value="">${t('ডিফল্ট','Default')}</option>${[1,2,3,4,5,6,7,8,9,10].map(i=>`<option value="d${i}" ${m.design==='d'+i?'selected':''}>Design ${i}</option>`).join('')}</select></div></div>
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
        const body = { key: k, name: fd.get('name'), mtype: fd.get('mtype'), mlabel: fd.get('mlabel'), number: fd.get('number'), steps: fd.get('steps'), stepsEn: fd.get('stepsEn'), stepsCustom: f.dataset.custom === '1', enabled: fd.get('enabled') === 'on', delQr: fd.get('delQr') === 'on', feePercent: Number(fd.get('feePercent')) || 0, feeFlat: Number(fd.get('feeFlat')) || 0, feeType: fd.get('feeType') || 'percent', feeBearer: fd.get('feeBearer'), verifyMode: fd.get('verifyMode'), design: fd.get('design') };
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
<div><label class="lb">${t('সাইটের নাম', 'Site name')}</label>${field('store', `name="siteName" value="${esc((d.global || {}).siteName || '')}" placeholder="Kryo Pay"`)}</div>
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
<div class="set-sec"><div class="set-sec-head"><h3>${ic('card', 17)}${t('প্ল্যানের সীমা', 'Plan limits')}</h3><p>${t('প্রতিটি প্ল্যানে দোকান, ডিভাইস ও মাসিক লেনদেনের সীমা। 0 দিলে আনলিমিটেড; ফাঁকা রাখলে আগের / ডিফল্ট মান থাকবে।', 'Stores, devices, monthly transaction limits and unlocked invoice templates (first N of 10) per plan. Enter 0 for unlimited; leave blank to keep the previous / default value.')}</p></div>
${[['Trial', 'limitTrial'], ['Starter', 'limitStarter'], ['Pro', 'limitPro'], ['Business', 'limitBusiness']].map(([label, prefix]) => `<div class="limit-plan"><b>${label}</b><div class="set-grid3">${[['Stores', 'দোকান', 'Stores'], ['Devices', 'ডিভাইস', 'Devices'], ['Tx', 'লেনদেন/মাস', 'Transactions/month'], ['InvTpl', 'ইনভয়েস টেমপ্লেট (১-১০)', 'Invoice templates (1-10)']].map(([suffix, bnL, enL]) => { const name = suffix === 'InvTpl' ? 'invTpl' + label : prefix + suffix, val = (d.global || {})[name] ?? (suffix === 'InvTpl' ? { Trial: 2, Starter: 5, Pro: 10, Business: 10 }[label] : undefined); return `<div><label class="lb">${t(bnL, enL)}</label>${field('list', `name="${name}" type="number" min="0" step="1" placeholder="0 = ${t('আনলিমিটেড', 'unlimited')}" value="${esc(val === undefined || val === null ? '' : val)}"`)}</div>`; }).join('')}</div></div>`).join('')}</div>
<div class="set-sec"><div class="set-sec-head"><h3>${ic('wallet', 17)}${t('রিসিভ লিমিট (প্রতি নম্বরে)', 'Receive limits (per number)')}</h3><p>${t('Personal: Bangladesh Bank MFS সীমা দিনে ৳৫০,০০০ / মাসে ৳৩,০০,০০০। Merchant/Agent/Bangla QR-এ নির্দিষ্ট কেন্দ্রীয় ক্যাপ নেই, প্রোভাইডার অনুযায়ী বদলায় — তাই বেশি ডিফল্ট দেওয়া, নিজের প্রোভাইডারের লিমিট অনুযায়ী বদলে নিন। 0 = সীমাহীন। ইউজার নিজের ওয়ালেটে আলাদা লিমিট বসালে সেটাই চলবে।', 'Personal: Bangladesh Bank MFS cap ৳50,000/day, ৳300,000/month. Merchant/Agent/Bangla QR have no fixed central cap and vary by provider — higher defaults are set, adjust to your provider. 0 = unlimited. A user-set wallet limit overrides these.')}</p></div>
<div class="set-grid2">${[['Personal','recvLimitPersonal',50000,300000],['Merchant','recvLimitMerchant',500000,5000000],['Agent','recvLimitAgent',300000,3000000],['Bangla QR','recvLimitBanglaQR',500000,5000000]].map(([label,prefix,dd,mm]) => `<div><label class="lb">${label} — ${t('দৈনিক ৳', 'daily ৳')}</label>${field('wallet', `name="${prefix}Day" type="number" min="0" step="1" value="${esc((d.global || {})[prefix + 'Day'] ?? dd)}"`)}<label class="lb">${label} — ${t('মাসিক ৳', 'monthly ৳')}</label>${field('wallet', `name="${prefix}Month" type="number" min="0" step="1" value="${esc((d.global || {})[prefix + 'Month'] ?? mm)}"`)}</div>`).join('')}</div></div>
<div class="set-sec"><div class="set-sec-head"><h3>${ic('chart', 17)}${t('হোমপেজের সংখ্যা', 'Homepage stats')}</h3><p>${t('হোমপেজে দেখানোর সংখ্যা (যেমন 500+)। ফাঁকা রাখলে সেই সংখ্যাটি হোমপেজে দেখাবে না।', 'Numbers shown on the homepage (e.g. 500+). Leave empty to hide that stat on the homepage.')}</p></div>
<div class="set-grid2"><div><label class="lb">${t('মার্চেন্ট সংখ্যা', 'Merchants')}</label>${field('users', `name="statsMerchants" placeholder="${t('যেমন 500+ (ফাঁকা = লুকানো)', 'e.g. 500+ (empty = hide)')}" value="${esc((d.global || {}).statsMerchants || '')}"`)}</div>
<div><label class="lb">${t('ডলার রেট ডিফল্ট (1$ = ৳)', 'Default dollar rate (1$ = BDT)')}</label>${field('percent', `name="cryptoRate" type="number" min="1" max="1000" step="0.01" value="${esc((d.global || {}).cryptoRate || 120)}"`)}<label class="lb">${t('প্রসেস করা পেমেন্ট', 'Payments processed')}</label>${field('trend', `name="statsProcessed" placeholder="${t('যেমন 1,00,000+ (ফাঁকা = লুকানো)', 'e.g. 100,000+ (empty = hide)')}" value="${esc((d.global || {}).statsProcessed || '')}"`)}</div></div></div>
<div class="set-sec"><div class="set-sec-head"><h3>${ic('wallet', 17)}${t('Add Funds টিউটোরিয়াল ও রেফারেল কমিশন','Add Funds tutorial & referral commission')}</h3><p>${t('টিউটোরিয়াল ভিডিওর লিংক Add Funds অংশে দেখাবে। রেফারেল কমিশন: প্ল্যান কেনার টাকার শতকরা হার, লেভেল ১-৪।','The tutorial video link shows in Add Funds. Referral commission: percent of plan purchase, levels 1-4.')}</p></div>
<div class="set-grid2"><div><label class="lb">${t('Add Funds টিউটোরিয়াল ভিডিও URL','Add Funds tutorial video URL')}</label>${field('play', `name="addFundTutorialUrl" placeholder="https://youtube.com/..." value="${esc((d.global || {}).addFundTutorialUrl || '')}"`)}</div></div>
<div class="set-grid2" style="margin-top:10px">${[1,2,3,4].map(i=>`<div><label class="lb">${t('রেফারেল কমিশন লেভেল','Referral commission level')} ${bn(i)} (%)</label>${field('percent', `name="referralCommissionL${i}" type="number" min="0" max="100" step="0.1" value="${esc((d.global || {})['referralCommissionL'+i] ?? [10,5,3,2][i-1])}"`)}</div>`).join('')}</div></div>
<div class="set-sec"><div class="set-sec-head"><h3>${ic('percent',17)}${t('USD রেট, কয়েন রেট ও টিউটোরিয়াল','USD rate, coin rates & tutorials')}</h3><p>${t('USD ব্যালেন্স দেখানো ও Add Balance USD-এর জন্য BDT/USD রেট। কয়েন রেট JSON: {"BTC": 12000000} — মার্চেন্ট নিজের রেট না দিলে এটাই ব্যবহার হবে।','BDT/USD rate for USD balance display and Add Balance USD. Coin rates JSON: {"BTC": 12000000} — used when the merchant has no own rate.')}</p></div>
<div class="set-grid2"><div><label class="lb">${t('USD রেট (1$ = ৳)','USD rate (1$ = BDT)')}</label>${field('percent', `name="usdRate" type="number" min="1" max="1000" step="0.01" value="${esc((d.global || {}).usdRate || 120)}"`)}</div>
<div><label class="lb">${t('কয়েন রেট JSON','Coin rates JSON')}</label>${field('list', `name="coinRates" placeholder='{"BTC":12000000,"ETH":400000}' value="${esc((d.global || {}).coinRates || '{}')}"`)}</div></div>
<label class="lb">${t('টিউটোরিয়াল ভিডিও (প্রতি লাইনে: শিরোনাম | URL | ক্যাটাগরি)','Tutorial videos (one per line: Title | URL | category)')}</label>
<textarea name="tutorialVideos" rows="4" placeholder="Setup guide | https://youtube.com/watch?v=... | Setup">${esc((() => { try { return JSON.parse((d.global||{}).tutorialVideos || '[]').map(v => [v.title, v.url, v.category || ''].join(' | ')).join('\n'); } catch (e) { return ''; } })())}</textarea></div>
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
${(d.users || []).map(u => `<tr data-urow="${esc(((u.businessName || u.name) + ' ' + u.email + ' ' + (u.phone || '')).toLowerCase())}" data-uplan="${esc(u.plan)}" data-ususp="${u.suspended ? '1' : '0'}"><td>${esc(u.businessName || u.name)}${u.suspended ? ` <span class="badge red">${t('স্থগিত', 'Suspended')}</span>` : ''}<div class="muted" style="font-size:12px">${esc(u.email)} ${esc(u.phone || '')}</div></td><td>${u.verified ? svgIcon('check',18) : '—'}</td><td>${esc(u.planLabel)}${u.planActive ? '' : ' (' + t('শেষ', 'ended') + ')'}</td><td>${esc(String(u.planRequest || '').split('|')[0])}</td>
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
        ['limitTrialStores', 'limitTrialDevices', 'limitTrialTx', 'limitStarterStores', 'limitStarterDevices', 'limitStarterTx', 'limitProStores', 'limitProDevices', 'limitProTx', 'limitBusinessStores', 'limitBusinessDevices', 'limitBusinessTx', 'invTplTrial', 'invTplStarter', 'invTplPro', 'invTplBusiness'].forEach(k => { const v = fd.get(k); body[k] = v === '' || v === null ? '' : Number(v); });
        body.addFundTutorialUrl = String(fd.get('addFundTutorialUrl') || '').trim(); [1,2,3,4].forEach(i => { const v = fd.get('referralCommissionL' + i); if (v !== null && v !== '') body['referralCommissionL' + i] = Number(v); });
        body.statsMerchants = String(fd.get('statsMerchants') || '').trim(); body.statsProcessed = String(fd.get('statsProcessed') || '').trim();
        ['recvLimitPersonalDay','recvLimitPersonalMonth','recvLimitMerchantDay','recvLimitMerchantMonth','recvLimitAgentDay','recvLimitAgentMonth','recvLimitBanglaQRDay','recvLimitBanglaQRMonth'].forEach(k => { const v = fd.get(k); if (v !== null && v !== '') body[k] = Number(v); });
        body.usdRate = fd.get('usdRate'); body.coinRates = String(fd.get('coinRates') || '{}').trim(); body.tutorialVideos = String(fd.get('tutorialVideos') || '');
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
        const r = await api('/api/admin/user-apikey-reset', { body: { id: b.dataset.userKey }, admin: true }); showSecretModal(t('নতুন API key','New API key'), r.apiKey, t('একবারই দেখা যাবে — ইউজারকে নিরাপদে দিন।','Shown only once — give it to the user securely.')); });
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
const pubUrl = h => { const base=/vercel\.app$/i.test(location.hostname)?'https://kryopay.kesug.com':location.origin; const m=String(h||'').match(/^#\/(c|invoice|pay|shop|subscribe|receipt)\/(.+)$/); if(m){const map={c:'p',invoice:'i',pay:'pay',shop:'s',subscribe:'sub',receipt:'r'};return base+'/'+map[m[1]]+'/'+m[2];} return base+'/users/dashboard'+h; };
const pubLink = u => { const s=String(u||''); const i=s.indexOf('#/'); if(i>-1) return pubUrl(s.slice(i)); const m=s.match(/\/(p|i|pay|s|sub|r)\/[^\s]+/); return m?('https://kryopay.kesug.com'+m[0]):s; }; /* API checkoutUrl may carry vercel.app host: customer links always main URL */
const stBadge = s => { const m = { pending: ['clock', t('অপেক্ষায়', 'Pending'), 'amber'], approved: ['check', t('অনুমোদিত', 'Approved'), 'green'], rejected: ['x', t('প্রত্যাখ্যাত', 'Rejected'), 'red'], done: ['check', t('সম্পন্ন', 'Done'), 'green'], active: ['check', t('চালু', 'Active'), 'green'], paid: ['check', t('পরিশোধিত', 'Paid'), 'green'], unpaid: ['clock', t('বাকি', 'Unpaid'), 'amber'], partial: ['clock', t('আংশিক', 'Partial'), 'amber'], sent: ['check', t('পাঠানো হয়েছে', 'Sent'), 'green'], overdue: ['alert', t('মেয়াদ পেরিয়েছে', 'Overdue'), 'red'], open: ['clock', t('খোলা', 'Open'), 'amber'], replied: ['check', t('উত্তর দেওয়া হয়েছে', 'Replied'), 'green'], closed: ['x', t('বন্ধ', 'Closed'), 'red'] }[s]; return m ? `<span class="badge ${m[2]}">${ic(m[0], 13)}${m[1]}</span>` : badge(s || '—'); };
function goCheckout(r) { const u = r && (r.checkoutUrl || r.url); if (u && u.includes('#/')) { KP_LOC.hash = u.slice(u.indexOf('#')); return; } if (u && /^https?:/.test(u)) { location.href = u; return; } if (r && r.ref) KP_LOC.hash = '#/c/' + r.ref; }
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
    <div class="kv"><span>${t('মোট কমিশন আয়', 'Total commission earned')}</span><b>৳ ${fmt(r.earnings || 0)}</b></div>
    ${(r.levels || []).length ? `<div class="tw" style="margin-top:10px"><table><thead><tr><th>${t('লেভেল','Level')}</th><th>${t('সদস্য','Members')}</th><th>${t('কমিশন হার','Commission rate')}</th><th>${t('আয়','Earnings')}</th></tr></thead><tbody>${r.levels.map((x,i)=>`<tr><td>${t('লেভেল','Level')} ${bn(x.level)}</td><td>${bn(x.count||0)}</td><td>${bn((r.commissionRates||[])[i] ?? 0)}%</td><td>৳ ${fmt(x.earnings||0)}</td></tr>`).join('')}</tbody></table></div>` : ''}
    ${(r.tree || []).length ? `<h3 style="margin-top:14px">${t('আপনার রেফারেল ট্রি (৪ লেভেল পর্যন্ত)','Your referral tree (up to 4 levels)')}</h3><div class="ref-tree">${(function render(nodes){ return '<ul style="margin:4px 0 4px 18px;padding:0">' + nodes.map(n=>`<li style="margin:4px 0"><b>${esc(n.name||n.email||'')}</b> <span class="muted">${esc(n.email||'')} · ${t('লেভেল','Level')} ${bn(n.level)} · ${t('রেফারেল','Referrals')} ${bn(n.referrals||0)} · ${t('আয়','Earnings')} ৳${fmt(n.earnings||0)}</span>${(n.children||[]).length?render(n.children):''}</li>`).join('') + '</ul>'; })(r.tree)}</div>` : `<p class="muted" style="margin-top:10px">${t('এখনো কেউ আপনার কোডে যোগ দেয়নি।','No one has joined with your code yet.')}</p>`}
    ${(LANG==='en'?(r.affiliateTerms||r.terms):(r.affiliateTermsBn||r.termsBn||r.affiliateTerms||r.terms)) ? `<div class="set-sec" style="margin-top:12px"><h3>${t('অ্যাফিলিয়েট শর্ত ও কমিশন নোট','Affiliate terms & commission note')}</h3><p class="muted" style="white-space:pre-wrap">${esc(LANG==='en'?(r.affiliateTerms||r.terms):(r.affiliateTermsBn||r.termsBn||r.affiliateTerms||r.terms))}</p></div>` : ''}
    <div class="set-sec" style="margin-top:14px"><h3>${t('অ্যাফিলিয়েট উইথড্র','Affiliate withdraw')}</h3>
    <p class="muted">${t('ব্যালেন্স','Balance')}: ৳ ${fmt(r.balance||0)} ≈ $ ${fmt(r.balanceUsd||0)} (1$ = ৳${fmt(r.usdRate||120)})</p>
    <form id="wd-form" style="display:flex;gap:8px;flex-wrap:wrap"><select name="method" class="wallet-type"><option value="bkash">bKash</option><option value="nagad">Nagad</option><option value="rocket">Rocket</option><option value="upay">Upay</option><option value="binance">Binance</option><option value="crypto">Crypto</option></select>
    ${field('wallet', `name="amount" type="number" min="10" step="0.01" placeholder="${t('পরিমাণ (৳)','Amount (BDT)')}" required`)}
    ${field('key', `name="account" placeholder="${t('নম্বর / UID / ঠিকানা','Number / UID / address')}" required`)}
    ${field('list', `name="network" placeholder="${t('নেটওয়ার্ক (ক্রিপ্টো হলে)','Network (crypto)')}"`)}
    <button type="submit" class="small">${t('উইথড্র অনুরোধ','Request withdraw')}</button></form><div id="wd-msg"></div>
    ${(r.withdrawals||[]).length ? `<div class="tw" style="margin-top:10px"><table><thead><tr><th>#</th><th>৳</th><th>${t('মাধ্যম','Method')}</th><th>${t('অ্যাকাউন্ট','Account')}</th><th>${t('অবস্থা','Status')}</th></tr></thead><tbody>${r.withdrawals.map(w=>`<tr><td>${esc(w.id)}</td><td>৳${fmt(w.amount)}</td><td>${esc(w.method)}</td><td>${esc(w.account)}</td><td>${esc(w.status)}</td></tr>`).join('')}</tbody></table></div>` : ''}</div>
    ${code ? `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px"><button type="button" class="small ghost" data-copy="${esc(code)}">${ic('copy', 15)}${t('কোড কপি করুন', 'Copy code')}</button><a class="small ghost" style="text-decoration:none" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(t('আমার রেফারেল কোড: ', 'My referral code: ') + code)}">WhatsApp</a></div>` : ''}`;
    const wf = $('#wd-form'); if (wf) wf.onsubmit = async ev => { ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target));
      try { await api('/api/affiliate/withdraw', { body: { amount: Number(f.amount), method: f.method, account: f.account, network: f.network } }); toast(t('উইথড্র অনুরোধ পাঠানো হয়েছে','Withdraw request sent')); loadReferral(); }
      catch (x) { $('#wd-msg').innerHTML = err(x.message); } };
  } catch (x) { el.innerHTML = `<p class="muted">${esc(x.message)}</p>`; }
}
async function secTutorials(el) {
  const d = await api('/api/tutorials'); const list = d.tutorialVideos || [];
  el.innerHTML = secHead('play', 'টিউটোরিয়াল ভিডিও', 'Tutorial videos', 'সেটআপ ও ব্যবহারের ভিডিও গাইড।', 'Video guides for setup and usage.') +
    (d.addFundTutorialUrl ? `<p><a class="small ghost" style="text-decoration:none" target="_blank" rel="noopener" href="${esc(d.addFundTutorialUrl)}">${ic('play',15)}${t('Add Funds টিউটোরিয়াল','Add Funds tutorial')}</a></p>` : '') +
    (list.length ? list.map(v => `<div class="set-sec" style="margin-top:10px"><h3>${ic('play',17)} ${esc(LANG==='en'?v.title:(v.titleBn||v.title))}</h3><p class="muted">${esc(v.category||'')}</p><a class="small ghost" style="text-decoration:none" target="_blank" rel="noopener" href="${esc(v.url)}">${t('ভিডিও দেখুন','Watch video')}</a></div>`).join('') : emptyMsg(t('এখনো কোনো টিউটোরিয়াল ভিডিও যোগ করা হয়নি','No tutorial videos added yet')));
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
    else if (section === 'wallet') await secWallet(el);
    else if (section === 'smsdata') await secSmsData(el);
    else if (section === 'tickets') await secTickets(el);
    else if (section === 'tutorials') await secTutorials(el);
    else if (section === 'activity') await secActivity(el);
    else if (section === 'exports') await secExports(el);
    else if (section === 'playground') await secPlayground(el);
    else if (section === 'themes') await secThemes(el);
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
  <div><label class="lb" style="margin-top:0">${t('শেষ তারিখ (ঐচ্ছিক)', 'Due date (optional)')}</label><input name="dueDate" type="date"></div>
  <div>${field('home', `name="address" placeholder="${t('গ্রাহকের ঠিকানা (ঐচ্ছিক)', 'Customer address (optional)')}"`)}</div></div>
  <div id="inv-items">${itemRow()}</div><button type="button" class="small ghost" id="inv-add">${ic('plus', 15)}${t('আরেকটি আইটেম', 'Add item')}</button>
  ${field('list', `name="note" placeholder="${t('নোট (ঐচ্ছিক)', 'Note (optional)')}"`)}
  <button type="submit">${ic('plus', 18)}${t('ইনভয়েস তৈরি করুন', 'Create invoice')}</button></form>
  <h3 style="margin:22px 0 6px">${t('আপনার ইনভয়েস', 'Your invoices')}</h3>
  ${list.length ? `<div class="tw"><table><thead><tr><th>Ref</th><th>${t('গ্রাহক', 'Customer')}</th><th>${t('মোট', 'Total')}</th><th>${t('দেওয়া হয়েছে', 'Paid')}</th><th>${t('বাকি', 'Due')}</th><th>${t('অবস্থা', 'Status')}</th><th></th></tr></thead><tbody>
  ${list.map(v => { const tot = invTotal(v), paid = Number(v.paid ?? v.paidAmount ?? 0), due = v.due != null ? Number(v.due) : Math.max(0, tot - paid); const link = pubUrl('#/invoice/' + v.ref);
    return `<tr><td><a href="/invoice/${esc(v.ref)}">${esc(v.ref)}</a><div class="muted" style="font-size:12px">${dt(v.createdAt || v.created)}</div></td><td>${esc(v.customer || '—')}<div class="muted" style="font-size:12px">${esc(v.phone || '')}${v.address ? ' · ' + esc(v.address) : ''}${v.dueDate ? ' · ' + t('শেষ তারিখ','Due') + ': ' + esc(v.dueDate) : ''}</div></td><td>৳ ${fmt(tot)}</td><td>৳ ${fmt(paid)}</td><td>৳ ${fmt(due)}</td><td>${stBadge(v.status || (due <= 0 ? 'paid' : paid > 0 ? 'partial' : 'unpaid'))}</td>
    <td><div class="acts"><button type="button" class="small ghost" data-copy="${esc(link)}">${ic('copy', 14)}${t('লিংক', 'Link')}</button><a class="small ghost" style="text-decoration:none" target="_blank" rel="noopener" href="https://wa.me/${esc(String(v.phone || '').replace(/\D/g, '').replace(/^0/, '880'))}?text=${encodeURIComponent(link)}">WhatsApp</a><button type="button" class="small red" data-inv-del="${esc(v.ref)}">${ic('trash', 14)}</button></div></td></tr>`; }).join('')}</tbody></table></div>` : emptyMsg(t('এখনো কোনো ইনভয়েস নেই', 'No invoices yet'))}`;
  const bindDel = () => $$('.ii-del').forEach(b => b.onclick = () => { if ($$('.inv-item').length > 1) b.closest('.inv-item').remove(); });
  bindDel(); $('#inv-add').onclick = () => { $('#inv-items').insertAdjacentHTML('beforeend', itemRow()); bindDel(); };
  $('#inv-form').onsubmit = async ev => { ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target));
    const items = $$('.inv-item').map(r => ({ name: r.querySelector('.ii-name').value.trim(), qty: Number(r.querySelector('.ii-qty').value || 1), price: Number(r.querySelector('.ii-price').value || 0) })).filter(i => i.name);
    const body = { customer: f.customer, phone: f.phone, email: f.email, address: f.address || undefined, items, note: f.note, dueDate: f.dueDate || undefined, storeId: localStorage.getItem('storeId') || undefined };
    try { const r = await busy(ev.target.querySelector('button[type=submit]'), () => api('/api/invoices', { body })); toast(t('ইনভয়েস তৈরি হয়েছে', 'Invoice created'));
      const ref = (r.invoice || r).ref; if (ref) copyText(pubUrl('#/invoice/' + ref)); secInvoices(el); } catch (x) { toast(x.message); } };
  $$('[data-inv-del]').forEach(b => b.onclick = async () => { if (!confirm(t('এই ইনভয়েস মুছে ফেলবেন?', 'Delete this invoice?'))) return;
    try { await api('/api/invoices/delete', { body: { ref: b.dataset.invDel } }); secInvoices(el); } catch (x) { toast(x.message); } });
}

const ticketThread = tk => (tk.messages || []).map(m => `<div class="notif${m.from === 'admin' ? ' unread' : ''}"><b>${m.from === 'admin' ? t('সাপোর্ট', 'Support') : esc(m.name || t('আপনি', 'You'))}</b> <span class="muted" style="font-size:12px">${dt(m.at)}</span><div style="white-space:pre-wrap;margin-top:4px">${esc(m.text || '')}</div></div>`).join('');
async function secTickets(el) {
  const list = listOf(await api('/api/tickets'), 'tickets');
  el.innerHTML = secHead('message', 'সাপোর্ট টিকিট', 'Support tickets', 'সমস্যা হলে টিকিট খুলুন — অ্যাডমিন উত্তর দিলে এখানেই দেখতে পাবেন।', 'Open a ticket if you need help — admin replies appear here.') +
  `<form id="ticket-form"><div class="set-grid2"><div>${field('list', `name="subject" placeholder="${t('বিষয়', 'Subject')}" required`)}</div>
  <div><label class="lb" style="margin-top:0">${t('বিভাগ', 'Category')}</label><select name="category" class="wallet-type" style="width:100%">
  ${[['general',t('সাধারণ','General')],['payment',t('পেমেন্ট','Payment')],['technical',t('কারিগরি','Technical')],['billing',t('বিলিং/প্ল্যান','Billing/plan')],['account',t('অ্যাকাউন্ট','Account')],['other',t('অন্যান্য','Other')]].map(x=>`<option value="${x[0]}">${x[1]}</option>`).join('')}</select></div>
  <div><label class="lb" style="margin-top:0">${t('অগ্রাধিকার', 'Priority')}</label><select name="priority" class="wallet-type" style="width:100%">
  ${[['low',t('কম','Low')],['normal',t('সাধারণ','Normal')],['high',t('বেশি','High')],['urgent',t('জরুরি','Urgent')]].map(x=>`<option value="${x[0]}" ${x[0]==='normal'?'selected':''}>${x[1]}</option>`).join('')}</select></div></div>
  <label class="lb">${t('বার্তা', 'Message')}</label><textarea name="message" required placeholder="${t('সমস্যাটি বিস্তারিত লিখুন', 'Describe the problem in detail')}"></textarea>
  <button type="submit">${ic('send', 18)}${t('টিকিট পাঠান', 'Send ticket')}</button></form>
  <h3 style="margin:22px 0 6px">${t('আপনার টিকিট', 'Your tickets')}</h3>` +
  (list.length ? list.map(tk => `<div class="set-sec" style="margin-top:12px"><h3>${esc(tk.subject)} ${stBadge(tk.status)}</h3>
    <p class="muted">${esc(tk.id)} · ${esc(tk.category)} · ${esc(tk.priority)} · ${dt(tk.created)}</p>${ticketThread(tk)}
    ${tk.status !== 'closed' ? `<form class="ticket-reply" data-id="${esc(tk.id)}" style="margin-top:10px"><textarea name="message" required placeholder="${t('উত্তর লিখুন', 'Write a reply')}"></textarea>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"><button type="submit" class="small">${t('উত্তর পাঠান', 'Send reply')}</button>
    <button type="button" class="small ghost" data-ticket-close="${esc(tk.id)}">${t('টিকিট বন্ধ করুন', 'Close ticket')}</button></div></form>` : ''}</div>`).join('')
    : emptyMsg(t('এখনো কোনো টিকিট নেই', 'No tickets yet')));
  $('#ticket-form').onsubmit = async ev => { ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target));
    try { await busy(ev.target.querySelector('button[type=submit]'), () => api('/api/tickets', { body: f })); toast(t('টিকিট পাঠানো হয়েছে', 'Ticket sent')); secTickets(el); } catch (x) { toast(x.message); } };
  $$('.ticket-reply').forEach(fm => fm.onsubmit = async ev => { ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target));
    try { await api('/api/tickets/reply', { body: { id: fm.dataset.id, message: f.message } }); secTickets(el); } catch (x) { toast(x.message); } });
  $$('[data-ticket-close]').forEach(b => b.onclick = async () => { if (!confirm(t('এই টিকিট বন্ধ করবেন?', 'Close this ticket?'))) return;
    try { await api('/api/tickets/close', { body: { id: b.dataset.ticketClose } }); secTickets(el); } catch (x) { toast(x.message); } });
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
  <a class="small ghost" style="text-decoration:none" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(link)}">WhatsApp</a>
  <a class="small ghost" style="text-decoration:none" href="/shop/${esc(shop.slug)}">${t('দেখুন', 'View')}</a></div></div>` : ''}`;
  $('#shop-form').onsubmit = async ev => { ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target));
    const body = { slug: String(f.slug || '').trim().toLowerCase().replace(/[^a-z0-9-]/g, '-'), name: f.name, desc: f.desc, enabled: !!f.enabled };
    try { await busy(ev.target.querySelector('button'), () => api('/api/shop', { body })); toast(t('পেমেন্ট পেজ সেভ হয়েছে', 'Payment page saved')); secShop(el); } catch (x) { toast(x.message); } };
  // ই-স্টোর লাইট: পণ্য + অর্ডার
  try {
    const pr = await api('/api/estore/products'); const products = pr.products || [];
    const ordr = await api('/api/estore/orders').catch(() => ({ orders: [] }));
    el.insertAdjacentHTML('beforeend', `<div class="set-sec" style="margin-top:18px"><h3>${ic('shop',17)}${t('ই-স্টোর — পণ্য','E-store — products')}</h3>
    <p class="muted">${t('পণ্য যোগ করলে স্টোরফ্রন্ট পেজে দেখাবে, গ্রাহক অর্ডার করে চেকআউটে পেমেন্ট করবে। পণ্য/অর্ডারের তথ্য ৩০ দিন রাখা হয়।','Products show on your storefront page; customers order and pay at checkout. Product/order data is kept for 30 days.')}</p>
    <form id="prod-form"><div class="set-grid2"><div><label class="lb">${t('পণ্যের নাম','Product name')}</label>${field('store', `name="name" required`)}</div>
    <div><label class="lb">${t('দাম (৳)','Price (BDT)')}</label>${field('wallet', `name="price" type="number" min="1" step="0.01" required`)}</div>
    <div><label class="lb">${t('স্টক (ফাঁকা = সীমাহীন)','Stock (blank = unlimited)')}</label>${field('list', `name="stock" type="number" min="0" step="1"`)}</div>
    <div><label class="lb">${t('ছবি (ঐচ্ছিক)','Image (optional)')}</label><input type="file" name="image" accept="image/png,image/jpeg,image/webp"></div></div>
    <label class="lb">${t('বিবরণ','Description')}</label><textarea name="desc"></textarea>
    <button type="submit" class="small" style="margin-top:10px">${ic('plus',16)}${t('পণ্য যোগ করুন','Add product')}</button></form>
    ${products.length ? `<div class="tw" style="margin-top:12px"><table><thead><tr><th>${t('পণ্য','Product')}</th><th>৳</th><th>${t('স্টক','Stock')}</th><th></th></tr></thead><tbody>${products.map(x=>`<tr><td>${x.image?`<img src="${esc(asset(x.image))}" alt="" style="width:36px;height:36px;object-fit:cover;border-radius:8px;vertical-align:middle;margin-right:8px">`:''}<b>${esc(x.name)}</b><div class="muted" style="font-size:12px">${esc(x.desc||'')}</div></td><td>৳${fmt(x.price)}</td><td>${x.stock===null?t('সীমাহীন','Unlimited'):bn(x.stock)}</td><td><button type="button" class="small red" data-prod-del="${esc(x.id)}">${t('মুছুন','Delete')}</button></td></tr>`).join('')}</tbody></table></div>` : `<p class="muted" style="margin-top:10px">${t('এখনো কোনো পণ্য নেই','No products yet')}</p>`}
    <h3 style="margin-top:16px">${t('অর্ডার','Orders')}</h3>
    ${(ordr.orders||[]).length ? `<div class="tw"><table><thead><tr><th>#</th><th>${t('পণ্য','Product')}</th><th>৳</th><th>${t('গ্রাহক','Customer')}</th><th>${t('অবস্থা','Status')}</th><th>Ref</th></tr></thead><tbody>${ordr.orders.map(o=>`<tr><td>${esc(o.id)}</td><td>${esc(o.productName)} × ${bn(o.qty)}</td><td>৳${fmt(o.amount)}</td><td>${esc(o.customerName||'')} ${esc(o.customerPhone||'')}</td><td>${esc(o.status)}</td><td>${esc(o.paymentRef||'')}</td></tr>`).join('')}</tbody></table></div>` : `<p class="muted">${t('এখনো কোনো অর্ডার নেই','No orders yet')}</p>`}
    </div>`);
    $('#prod-form').onsubmit = async ev => { ev.preventDefault(); const fd = new FormData(ev.target); const f = Object.fromEntries(fd);
      const body = { name: f.name, price: Number(f.price), stock: f.stock === '' ? '' : Number(f.stock), desc: f.desc };
      const img = fd.get('image'); if (img && img.size) body.image = await fileData(img);
      try { await api('/api/estore/products', { body }); toast(t('পণ্য যোগ হয়েছে','Product added')); secShop(el); } catch (x) { toast(x.message); } };
    $$('[data-prod-del]').forEach(b => b.onclick = async () => { if (!confirm(t('পণ্যটি মুছে ফেলবেন?','Delete this product?'))) return;
      await api('/api/estore/products/delete', { body: { id: b.dataset.prodDel } }); secShop(el); });
  } catch (x) { /* e-store optional */ }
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
  <td>${c.phone ? `<a class="small ghost" style="text-decoration:none" target="_blank" rel="noopener" href="https://wa.me/${esc(String(c.phone).replace(/\D/g, '').replace(/^0/, '880'))}">WhatsApp</a>` : ''}</td></tr>`).join('')}</tbody></table></div>` : emptyMsg(t('এখনো কোনো গ্রাহক নেই', 'No customers yet'))}`;
  const q = $('#cus-q'); if (q) q.oninput = () => { const v = q.value.toLowerCase(); $$('[data-cus]').forEach(r => { r.style.display = !v || r.dataset.cus.includes(v) ? '' : 'none'; }); };
}
async function secTeam(el) {
  const r = await api('/api/team'); const members = listOf(r, 'members'), invites = listOf(r, 'invites');
  el.innerHTML = secHead('users', 'টিম', 'Team', 'টিম সদস্য যোগ করুন — আমন্ত্রণ লিংক পাঠালে তারা আপনার ড্যাশবোর্ডে ঢুকতে পারবে।', 'Add team members — send them the invite link to access your dashboard.') +
  `<form id="team-form" style="display:flex;gap:8px;flex-wrap:wrap"><div class="field" style="flex:1 1 240px;margin:0">${ic('mail', 17)}<input name="email" type="email" placeholder="${t('সদস্যের ইমেইল', 'Member email')}" required></div>
  <select name="role" style="padding:12px;border-radius:12px"><option value="cashier">${t('ক্যাশিয়ার (শুধু লিংক)', 'Cashier (link only)')}</option><option value="manager">${t('ম্যানেজার', 'Manager')}</option><option value="view">${t('শুধু দেখা', 'View only')}</option></select>
  <button type="submit" class="small" style="padding:13px 20px">${ic('send', 16)}${t('আমন্ত্রণ পাঠান', 'Invite')}</button></form><div id="team-msg"></div>
  <h3 style="margin:20px 0 6px">${t('সদস্য', 'Members')}</h3>
  ${members.length ? `<div class="tw"><table><thead><tr><th>${t('সদস্য', 'Member')}</th><th>${t('ভূমিকা', 'Role')}</th><th>${t('অবস্থা', 'Status')}</th><th></th></tr></thead><tbody>
  ${members.map(m => `<tr><td><b>${esc(m.name || m.email || '—')}</b><div class="muted" style="font-size:12px">${esc(m.email || '')}</div></td><td>${esc(m.role || t('সদস্য', 'Member'))}</td><td>${stBadge(m.status || 'active')}</td>
  <td><button type="button" class="small red" data-team-revoke="${esc(m.email || '')}">${t('সরান', 'Remove')}</button></td></tr>`).join('')}</tbody></table></div>` : emptyMsg(t('এখনো কোনো টিম সদস্য নেই', 'No team members yet'))}
  ${invites.length ? `<h3 style="margin:20px 0 6px">${t('অপেক্ষমাণ আমন্ত্রণ', 'Pending invites')}</h3><div class="tw"><table><thead><tr><th>${t('ইমেইল', 'Email')}</th><th>${t('কোড', 'Code')}</th><th></th></tr></thead><tbody>
  ${invites.map(v => { const link = v.code ? pubUrl('#/team/' + v.code) : ''; return `<tr><td>${esc(v.email || '—')}</td><td><code>${esc(v.code || '—')}</code></td>
  <td><div class="acts">${link ? `<button type="button" class="small ghost" data-copy="${esc(link)}">${ic('copy', 14)}${t('লিংক', 'Link')}</button>` : ''}<button type="button" class="small red" data-team-revoke="${esc(v.email || '')}">${t('বাতিল', 'Revoke')}</button></div></td></tr>`; }).join('')}</tbody></table></div>` : ''}`;
  $('#team-form').onsubmit = async ev => { ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target));
    try { const x = await busy(ev.target.querySelector('button'), () => api('/api/team/invite', { body: { email: f.email.trim(), role: f.role || 'cashier' } }));
      const link = x.code ? pubUrl('#/team/' + x.code) : '';
      $('#team-msg').innerHTML = `<div class="ok-msg" style="margin-top:12px">${ic('check', 18)}<span>${t('আমন্ত্রণ তৈরি হয়েছে। এই লিংকটি পাঠান:', 'Invite created. Send this link:')}</span></div>${link ? `<div class="keyrow"><code>${esc(link)}</code><button type="button" class="copy" data-copy="${esc(link)}">${ic('copy', 15)}${t('কপি', 'Copy')}</button><a class="small ghost" style="text-decoration:none" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(link)}">WhatsApp</a></div>` : ''}`;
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

async function secWallet(el) {
  const d = await api('/api/wallet');
  el.innerHTML = secHead('wallet', 'ওয়ালেট ব্যালেন্স', 'Wallet balance', 'Add Funds, ব্যালেন্স থেকে প্ল্যান কেনা এবং সব লেনদেনের হিসাব।', 'Add funds, buy plans from balance, and see every ledger entry.') +
  `<p style="font-size:30px;font-weight:800;margin:8px 0">৳ ${fmt(d.balance || 0)} <span class="muted" style="font-size:16px">≈ $ ${fmt(d.balanceUsd || 0)} (1$ = ৳${fmt(d.usdRate || 120)})</span></p>
  ${d.tutorialUrl ? `<p style="margin:8px 0"><a class="small ghost" style="text-decoration:none" target="_blank" rel="noopener" href="${esc(d.tutorialUrl)}">${ic('play', 15)}${t('Add Funds টিউটোরিয়াল ভিডিও দেখুন','Watch the Add Funds tutorial video')}</a></p>` : ''}
  <div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0">${(d.quickAmounts||[100,500,1000,5000]).map(a=>`<button type="button" class="chip" data-amt-chip2="${a}">৳${bn(a)}</button>`).join('')}</div>
  <form id="topup2" style="display:flex;gap:8px;flex-wrap:wrap"><select name="currency" class="wallet-type"><option value="BDT">BDT ৳</option><option value="USD">USD $</option></select>${field('wallet', `name="amount" type="number" min="10" max="500000" step="0.01" placeholder="${t('টপ-আপ পরিমাণ (৳১০–৫,০০,০০০)', 'Top-up amount (BDT 10-500,000)')}" required`)}<button type="submit" class="small">${t('Add Funds / Add Balance', 'Add Funds / Add Balance')}</button></form><div id="topup2-msg"></div>
  <div style="display:flex;gap:8px;flex-wrap:wrap;margin:12px 0">${['starter','pro','business'].map(pl=>`<button type="button" class="small ghost" data-buy-bal="${pl}">${t('ব্যালেন্স থেকে কিনুন','Buy from balance')}: ${pl}</button>`).join('')}</div>
  <h3>${t('টপ-আপ অনুরোধ', 'Top-up requests')}</h3>${(d.topups||[]).length ? `<div class="tw"><table><thead><tr><th>#</th><th>${t('পরিমাণ','Amount')}</th><th>${t('অবস্থা','Status')}</th><th>${t('সময়','Time')}</th></tr></thead><tbody>${d.topups.map(x=>`<tr><td>${esc(x.id)}</td><td>৳${fmt(x.amount)}</td><td>${esc(x.status)}</td><td>${dt(x.created)}</td></tr>`).join('')}</tbody></table></div>` : emptyMsg(t('কোনো টপ-আপ নেই','No top-ups yet'))}
  <h3>${t('হিসাব (Ledger)', 'Ledger')}</h3>${(d.ledger||[]).length ? `<div class="tw"><table><thead><tr><th>${t('ধরন','Type')}</th><th>${t('পরিমাণ','Amount')}</th><th>${t('ব্যালেন্স','Balance')}</th><th>${t('নোট','Note')}</th><th>${t('সময়','Time')}</th></tr></thead><tbody>${d.ledger.map(x=>`<tr><td>${esc(x.type)}</td><td>${Number(x.amount)>=0?'+':'−'}৳${fmt(Math.abs(x.amount))}</td><td>৳${fmt(x.balanceAfter)}</td><td>${esc(x.note||'')}</td><td>${dt(x.at)}</td></tr>`).join('')}</tbody></table></div>` : emptyMsg(t('কোনো হিসাব নেই','No ledger entries yet'))}`;
  $$('[data-amt-chip2]').forEach(c => c.onclick = () => { const inp = document.querySelector('#topup2 [name=amount]'); if (inp) { inp.value = c.dataset.amtChip2; inp.focus(); } });
  $('#topup2').onsubmit = async ev => { ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target));
    try { const r = await api('/api/wallet/topup', { body: { amount: Number(f.amount), currency: f.currency || 'BDT', amountUsd: f.currency === 'USD' ? Number(f.amount) : undefined } });
      $('#topup2-msg').innerHTML = `<div class="ok-msg" style="margin-top:10px"><span>${esc(r.message||'')} ${r.checkoutUrl?`<a href="${esc(r.checkoutUrl)}">${t('চেকআউটে পেমেন্ট করুন','Pay at checkout')}</a>`:''}</span></div>`; } catch (x) { $('#topup2-msg').innerHTML = err(x.message); } };
  $$('[data-buy-bal]').forEach(b => b.onclick = async () => { try { await api('/api/plan/buy-balance', { body: { plan: b.dataset.buyBal } }); toast(t('প্ল্যান চালু হয়েছে','Plan activated')); secWallet(el); } catch (x) { toast(x.message); } });
}
async function secSmsData(el) {
  const draw = async (q, gw) => {
    const d = await api('/api/sms/stored?' + new URLSearchParams({ q: q || '', gateway: gw || '' }));
    el.innerHTML = secHead('message', 'SMS ডেটা (Stored Data)', 'SMS data (Stored Data)', 'ডিভাইস থেকে আসা SMS আর নিজে বসানো SMS — খুঁজুন, মিল দেখুন। SMS না এলে এখানে পেস্ট করলেই পেমেন্ট মিলিয়ে নেওয়া হবে।', 'SMS from your device and pasted SMS — search and check matches. If an SMS did not arrive, paste it here to match the payment.') +
    `<form id="sms-paste"><label class="lb">${t('SMS পেস্ট করুন', 'Paste SMS')}</label><textarea name="text" rows="3" placeholder="${t('যেমন: You have received Tk 102.37 from 017XXXXXXXX. TrxID ABC123XYZ', 'e.g. You have received Tk 102.37 from 017XXXXXXXX. TrxID ABC123XYZ')}" required></textarea>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"><select name="gateway"><option value="">${t('গেটওয়ে (ঐচ্ছিক)', 'Gateway (optional)')}</option>${WALLET_DEFS.map(x=>`<option value="${x.key}">${x.name}</option>`).join('')}<option value="bank">Bank</option><option value="banglaqr">Bangla QR</option></select>
    <button type="submit" class="small">${t('মিলিয়ে দেখুন', 'Match now')}</button></div><div id="sms-paste-msg"></div></form>
    <form id="sms-search" style="display:flex;gap:8px;flex-wrap:wrap;margin:14px 0">${field('search', `name="q" placeholder="${t('খুঁজুন: TrxID / নম্বর / লেখা', 'Search: TrxID / number / text')}" value="${esc(q||'')}"`)}
    <select name="gateway"><option value="">${t('সব গেটওয়ে', 'All gateways')}</option>${WALLET_DEFS.map(x=>`<option value="${x.key}" ${gw===x.key?'selected':''}>${x.name}</option>`).join('')}</select>
    <button type="submit" class="small ghost">${t('খুঁজুন', 'Search')}</button></form>
    ${(d.items||[]).length ? `<div class="tw"><table><thead><tr><th>${t('পরিমাণ','Amount')}</th><th>${t('প্রেরক','Sender')}</th><th>TrxID</th><th>${t('গেটওয়ে','Gateway')}</th><th>${t('মিলেছে','Matched')}</th><th>${t('সময়','Time')}</th></tr></thead><tbody>
    ${d.items.map(x=>`<tr><td>৳${fmt(x.amount)}</td><td>${esc(x.sender||'—')}</td><td>${esc(x.trx||'—')}</td><td>${esc(x.gateway||'—')} <span class="badge gray">${esc(x.source||'')}</span></td><td>${x.matched?`<span class="badge green">${ic('check',13)}${t('মিলেছে · ','Matched · ')}${esc(x.matched)}</span>`:x.state==='waiting'?`<span class="badge amber">${ic('clock',13)}${t('মিল খোঁজা চলছে','Waiting to match')}</span>`:`<span class="badge red">${ic('x',13)}${t('মেলেনি','Not matched')}</span><div class="muted" style="font-size:12px;max-width:320px">${esc(t(x.reasonBn||'',x.reasonEn||''))}</div><a href="/users/dashboard/links">${t('পেমেন্ট হাতে অনুমোদন করুন','Approve payment manually')}</a>`}</td><td>${dt(x.created)}</td></tr>`).join('')}</tbody></table></div>` : emptyMsg(t('কোনো SMS ডেটা নেই','No SMS data yet'))}`;
    $('#sms-paste').onsubmit = async ev => { ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target));
      try { const r = await api('/api/sms/manual', { body: f });
        toast(r.matchedRef ? t('পেমেন্ট মিলেছে: ','Payment matched: ') + r.matchedRef : t('SMS সেভ হয়েছে, এখনো কোনো পেমেন্ট মেলেনি','SMS saved, no payment matched yet'));
        draw(q, gw); } catch (x) { $('#sms-paste-msg').innerHTML = err(x.message); } };
    $('#sms-search').onsubmit = ev => { ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target)); draw(f.q, f.gateway); };
  };
  await draw('', '');
}
async function secStores(el) {
  const stores = listOf(await api('/api/stores'), 'stores');
  const byId = {}; stores.forEach(s => { byId[s.id] = s; });
  const wnum = (s, k) => { const w = (s.wallets || {})[k]; return w ? (typeof w === 'string' ? w : (w.number || '')) : ''; };
  const wnet = (s, k) => { const w = (s.wallets || {})[k]; return w && typeof w === 'object' ? (w.network || '') : ''; };
  const senders = s => (s.smsSenders || []).map(x => typeof x === 'string' ? x : (x.name || x.number || '')).filter(Boolean).join(', ');
  el.innerHTML = secHead('layers', 'দোকান', 'Stores', 'একাধিক দোকান/ব্রাঞ্চের আলাদা ওয়ালেট নম্বর রাখুন। উপরের দোকান বাছাই থেকে সক্রিয় দোকান বদলান।', 'Keep separate wallet numbers per shop/branch. Switch the active store from the selector above.') +
  `<form id="store-form" style="display:flex;gap:8px;flex-wrap:wrap"><div class="field" style="flex:1 1 240px;margin:0">${ic('store', 17)}<input name="name" placeholder="${t('নতুন দোকানের নাম', 'New store name')}" required></div>
  <button type="submit" class="small" style="padding:13px 20px">${ic('plus', 16)}${t('দোকান যোগ করুন', 'Add store')}</button></form>
  ${stores.length ? stores.map(s => `<div class="set-sec" style="margin-top:16px"><h3>${ic('store', 17)}${esc(s.name || s.id)} ${localStorage.getItem('storeId') === String(s.id) ? `<span class="badge green">${t('সক্রিয়', 'Active')}</span>` : ''}</h3>
  <form data-store-form="${esc(s.id)}"><div class="set-grid2">
  <div><label class="lb" style="margin-top:0">${t('দোকানের নাম', 'Store name')}</label>${field('store', `name="name" value="${esc(s.name || '')}"`)}</div>
  <div><label class="lb" style="margin-top:0">${t('ব্যবসার নাম (চেকআউটে দেখাবে)', 'Business name (at checkout)')}</label>${field('user', `name="businessName" value="${esc(s.businessName || '')}"`)}</div>
   <div><label class="lb" style="margin-top:0">${t('ডোমেইন', 'Domain')}</label>${field('globe', `name="domain" placeholder="shop.example.com" value="${esc(s.domain || '')}"`)}</div>
   <div><label class="lb" style="margin-top:0">WhatsApp</label>${field('phone', `name="whatsapp" placeholder="8801XXXXXXXXX" value="${esc(s.whatsapp || '')}" inputmode="numeric"`)}</div>
   <div><label class="lb" style="margin-top:0">${t('সাপোর্ট ইমেইল', 'Support email')}</label>${field('mail', `name="supportEmail" type="email" placeholder="help@example.com" value="${esc(s.supportEmail || '')}"`)}</div>
   <div><label class="lb" style="margin-top:0">${t('লোগো', 'Logo')}</label>${s.logo ? `<div class="qrprev"><img src="${esc(asset(s.logo))}" alt=""><label class="sw" style="margin:0"><input type="checkbox" name="delLogo"><s></s>${t('মুছুন','Remove')}</label></div>` : ''}<input type="file" name="logo" accept="image/png,image/jpeg,image/webp"></div>
   <div><label class="lb" style="margin-top:0">${t('স্টোর API key', 'Store API key')}</label><div class="keyrow"><code>${esc(s.apiKeyMasked || t('কোনো key নেই','No key'))}</code><button type="button" class="small ghost" data-copy-masked="1" title="${t('Key লুকানো কেন?','Why is the key hidden?')}" aria-label="${t('Key লুকানো কেন?','Why is the key hidden?')}">${ic('lock',15)}<span>${t('লুকানো কেন?','Why hidden?')}</span></button></div>
   <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"><button type="button" class="small ghost" data-store-key="${esc(s.id)}">${t('Key তৈরি/নতুন করুন','Generate / reset key')}</button>
   <button type="button" class="small red" data-store-key-revoke="${esc(s.id)}">${t('Key বাতিল','Revoke key')}</button></div><div id="store-key-${esc(s.id)}"></div></div>
  ${WALLET_DEFS.map(def => `<div><label class="lb" style="margin-top:0">${def.name}${def.kind === 'crypto' ? ' — UID / ' + t('ঠিকানা', 'address') : ''}</label>${field(def.kind === 'crypto' ? 'key' : 'phone', `name="w_${def.key}" placeholder="${def.kind === 'crypto' ? t('UID / ওয়ালেট ঠিকানা', 'UID / wallet address') : '01XXXXXXXXX'}" value="${esc(wnum(s, def.key))}"${def.kind === 'crypto' ? '' : ' inputmode="numeric"'} autocomplete="off"`)}</div>${def.kind === 'crypto' ? `<div><label class="lb" style="margin-top:0">${def.name} ${t('নেটওয়ার্ক', 'network')}</label>${field('globe', `name="n_${def.key}" placeholder="${t('যেমন Binance Pay / TRC20', 'e.g. Binance Pay / TRC20')}" value="${esc(wnet(s, def.key))}" autocomplete="off"`)}</div>` : ''}`).join('')}


  <div><label class="lb" style="margin-top:0">${t('SMS প্রেরক (কমা দিয়ে)', 'SMS senders (comma separated)')}</label>${field('mail', `name="smsSenders" placeholder="bKash, Nagad" value="${esc(senders(s))}"`)}</div></div>
  <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px"><button type="submit" class="small">${ic('check', 15)}${t('সেভ করুন', 'Save')}</button>
  <button type="button" class="small ghost" data-store-use="${esc(s.id)}">${t('এই দোকান ব্যবহার করুন', 'Use this store')}</button>
  <button type="button" class="small red" data-store-del="${esc(s.id)}">${ic('trash', 14)}${t('মুছুন', 'Delete')}</button></div></form></div>`).join('') : emptyMsg(t('এখনো কোনো অতিরিক্ত দোকান নেই', 'No extra stores yet'))}`;
  $('#store-form').onsubmit = async ev => { ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target));
    try { await busy(ev.target.querySelector('button'), () => api('/api/stores', { body: { name: f.name.trim() } })); toast(t('দোকান যোগ হয়েছে', 'Store added')); loadStoreSwitcher(); secStores(el); } catch (x) { toast(x.message); } };
  $$('[data-store-form]').forEach(form => form.onsubmit = async ev => { ev.preventDefault(); const id = form.dataset.storeForm, f = Object.fromEntries(new FormData(form));
    const wallets = Object.assign({}, (byId[id] || {}).wallets || {});
    WALLET_DEFS.forEach(def => { const k = def.key, prev = wallets[k]; wallets[k] = Object.assign({}, typeof prev === 'object' ? prev : {}, def.kind === 'crypto'
      ? { number: String(f['w_' + k] || '').trim(), uid: String(f['w_' + k] || '').trim(), address: String(f['w_' + k] || '').trim(), type: 'Crypto', enabled: true, network: String(f['n_' + k] || '').trim() }
      : def.kind === 'qr' ? { number: '', type: 'Bangla QR', enabled: true }
      : def.kind === 'bank' ? { number: String(f['w_' + k] || '').replace(/\D/g, ''), accountNumber: String(f['w_' + k] || '').replace(/\D/g, ''), bankName: def.name, branch: (prev && prev.branch) || '', accountName: (prev && prev.accountName) || '', type: 'Bank', enabled: !!ev.target.querySelector('[name="en_' + k + '"]')?.checked, network: '' }
      : { number: String(f['w_' + k] || '').replace(/\D/g, ''), type: (prev && prev.type) || 'Personal', enabled: true, network: '' }); });
    const smsSenders = String(f.smsSenders || '').split(',').map(x => x.trim()).filter(Boolean).map(name => ({ name, number: '' }));
    try { const logoFile = form.querySelector('[name=logo]'); const logo = logoFile && logoFile.files[0] ? await fileData(logoFile.files[0]) : '';
    await busy(form.querySelector('button[type=submit]'), () => api('/api/stores/save', { body: { id, name: f.name, businessName: f.businessName, domain: f.domain, whatsapp: f.whatsapp, supportEmail: f.supportEmail, logo, delLogo: !!form.querySelector('[name=delLogo]')?.checked, wallets, smsSenders } })); toast(t('দোকান সেভ হয়েছে', 'Store saved')); loadStoreSwitcher(); secStores(el); } catch (x) { toast(x.message); } });
  $$('[data-store-use]').forEach(b => b.onclick = () => { localStorage.setItem('storeId', b.dataset.storeUse); loadStoreSwitcher(); toast(t('সক্রিয় দোকান বদল হয়েছে', 'Active store changed')); secStores(el); });
  $$('[data-store-key]').forEach(b => b.onclick = async () => { try { const r = await api('/api/stores/apikey', { body: { id: b.dataset.storeKey } });
    $('#store-key-' + b.dataset.storeKey).innerHTML = `<div class="ok-msg" style="margin-top:8px"><span>${t('এখনই সেভ করুন, একবারই দেখাবে:','Save now, shown once:')} <code>${esc(r.apiKey)}</code></span></div>`; } catch (x) { toast(x.message); } });
  $$('[data-store-key-revoke]').forEach(b => b.onclick = async () => { if (!confirm(t('স্টোর API key বাতিল করবেন?','Revoke store API key?'))) return;
    try { await api('/api/stores/apikey', { body: { id: b.dataset.storeKeyRevoke, action: 'revoke' } }); toast(t('Key বাতিল হয়েছে','Key revoked')); secStores(el); } catch (x) { toast(x.message); } });
  $$('[data-store-del]').forEach(b => b.onclick = async () => { if (!confirm(t('এই দোকান মুছে ফেলবেন?', 'Delete this store?'))) return;
    try { await api('/api/stores/delete', { body: { id: b.dataset.storeDel } }); if (localStorage.getItem('storeId') === b.dataset.storeDel) localStorage.removeItem('storeId'); loadStoreSwitcher(); secStores(el); } catch (x) { toast(x.message); } });
}

// ---------- নতুন সেকশন (অ্যাডমিন) ----------
const NEW_ADMIN_TABS = ['arefunds', 'acoupons', 'suspicious', 'activity', 'expiring', 'admins', 'content', 'referrals', 'atopups', 'atickets', 'awithdrawals', 'alive', 'acontrol', 'ahealth'];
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
    content: ['file-text', 'ওয়েবসাইট লেখা', 'Website content'], referrals: ['gift', 'রেফারেল', 'Referrals'], atopups: ['wallet', 'টপ-আপ ও ব্যালেন্স', 'Top-ups & balance'], atickets: ['message', 'সাপোর্ট টিকিট', 'Support tickets'], awithdrawals: ['wallet', 'অ্যাফিলিয়েট উইথড্র', 'Affiliate withdrawals'], alive: ['zap', 'লাইভ স্ট্যাটস', 'Live stats'], acontrol: ['settings', 'কন্ট্রোল সেন্টার', 'Control center'], ahealth: ['shield', 'সিস্টেম হেলথ', 'System health'] }[tab];
  page(`<main class="wrap wide" data-sec="${tab}"><div class="card sec sec-${tab}" id="asec" style="margin-top:14px"><p class="muted center" style="padding:18px 0">${t('লোড হচ্ছে…', 'Loading…')}</p></div></main>`, { admin: true, menu: 'admin', active: tab });
  const el = $('#asec');
  try {
    if (tab === 'alive') { await secAdminLive(el); return; }
    if (tab === 'acontrol') { await secAdminControl(el); return; }
    if (tab === 'ahealth') { await secAdminHealth(el); return; }
    if (tab === 'acoupons') { await secCoupons(el, true); return; }
    if (tab === 'atopups') {
      const list = listOf(await api('/api/admin/topups', { admin: true }), 'topups');
      el.innerHTML = secHead(meta[0], meta[1], meta[2]) +
      `<form id="wadj" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px">${field('mail', `name="email" type="email" placeholder="${t('ইউজারের ইমেইল','User email')}" required`)}
      ${field('wallet', `name="amount" type="number" step="1" placeholder="${t('পরিমাণ (+/- ৳)','Amount (+/- ৳)')}" required`)}
      ${field('list', `name="note" placeholder="${t('নোট','Note')}"`)}<button type="submit" class="small">${t('ব্যালেন্স বদলান','Adjust balance')}</button></form><div id="wadj-msg"></div>` +
      (list.length ? `<div class="tw"><table><thead><tr><th>#</th><th>${t('ইউজার','User')}</th><th>৳</th><th>${t('অবস্থা','Status')}</th><th>${t('সময়','Time')}</th><th></th></tr></thead><tbody>
      ${list.map(x=>`<tr><td>${esc(x.id)}</td><td>${esc(x.name||'')}<div class="muted" style="font-size:12px">${esc(x.email||'')}</div></td><td>৳${fmt(x.amount)}</td><td>${esc(x.status)}</td><td>${dt(x.created)}</td>
      <td>${x.status==='pending'?`<div class="acts"><button type="button" class="small green" data-top-act="approve" data-id="${esc(x.id)}">${t('অনুমোদন','Approve')}</button><button type="button" class="small red" data-top-act="reject" data-id="${esc(x.id)}">${t('বাতিল','Reject')}</button></div>`:''}</td></tr>`).join('')}
      </tbody></table></div>` : emptyMsg(t('কোনো টপ-আপ অনুরোধ নেই','No top-up requests')));
      $('#wadj').onsubmit = async ev => { ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target));
        try { const r = await api('/api/admin/wallet-adjust', { body: { email: f.email, amount: Number(f.amount), note: f.note }, admin: true });
          $('#wadj-msg').innerHTML = `<div class="ok-msg">${esc(r.email)} · ৳${fmt(r.balance)}</div>`; } catch (x) { $('#wadj-msg').innerHTML = err(x.message); } };
      $$('[data-top-act]').forEach(b => b.onclick = async () => { try { await api('/api/admin/topups/act', { body: { id: b.dataset.id, act: b.dataset.topAct }, admin: true }); admin(tab); } catch (x) { toast(x.message); } });
      return;
    }
    if (tab === 'awithdrawals') {
      const list = listOf(await api('/api/admin/withdrawals', { admin: true }), 'withdrawals');
      el.innerHTML = secHead(meta[0], meta[1], meta[2], 'অ্যাফিলিয়েট উইথড্র অনুরোধ অনুমোদন/বাতিল করুন। বাতিল হলে টাকা ব্যালেন্সে ফিরে যাবে।', 'Approve or reject affiliate withdraw requests. Rejection refunds the balance.') +
      (list.length ? `<div class="tw"><table><thead><tr><th>#</th><th>${t('ইউজার','User')}</th><th>৳</th><th>${t('মাধ্যম','Method')}</th><th>${t('অ্যাকাউন্ট','Account')}</th><th>${t('অবস্থা','Status')}</th><th>${t('সময়','Time')}</th><th></th></tr></thead><tbody>
      ${list.map(w=>`<tr><td>${esc(w.id)}</td><td>${esc(w.userName||'')}<div class="muted" style="font-size:12px">${esc(w.userEmail||'')}</div></td><td>৳${fmt(w.amount)}</td><td>${esc(w.method)}${w.network?' · '+esc(w.network):''}</td><td>${esc(w.account)}</td><td>${esc(w.status)}</td><td>${dt(w.created)}</td>
      <td>${w.status==='pending'?`<div class="acts"><button type="button" class="small green" data-wd-act="approve" data-id="${esc(w.id)}">${t('অনুমোদন','Approve')}</button><button type="button" class="small red" data-wd-act="reject" data-id="${esc(w.id)}">${t('বাতিল','Reject')}</button></div>`:''}</td></tr>`).join('')}</tbody></table></div>`
      : emptyMsg(t('কোনো উইথড্র অনুরোধ নেই','No withdraw requests')));
      $$('[data-wd-act]').forEach(b => b.onclick = async () => { const note = prompt(t('নোট (ঐচ্ছিক):','Note (optional):'), '') || '';
        try { await api('/api/admin/withdrawals/act', { body: { id: b.dataset.id, act: b.dataset.wdAct, note }, admin: true }); adminExtra(tab); } catch (x) { toast(x.message); } });
      return;
    }
    if (tab === 'atickets') {
      const list = listOf(await api('/api/admin/tickets', { admin: true }), 'tickets');
      el.innerHTML = secHead(meta[0], meta[1], meta[2], 'ইউজারের টিকিটে উত্তর দিন, অবস্থা বদলান।', 'Reply to user tickets and change status.') +
      (list.length ? list.map(tk => `<div class="set-sec" style="margin-top:12px"><h3>${esc(tk.subject)} ${stBadge(tk.status)}</h3>
        <p class="muted">${esc(tk.id)} · ${esc(tk.userName || '')} ${esc(tk.userEmail || '')} · ${esc(tk.category)} · ${esc(tk.priority)} · ${dt(tk.created)}</p>${ticketThread(tk)}
        <form class="aticket-reply" data-id="${esc(tk.id)}" style="margin-top:10px"><textarea name="message" placeholder="${t('উত্তর লিখুন', 'Write a reply')}"></textarea>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px;align-items:center"><select name="status" class="wallet-type">
        ${[['replied',t('উত্তর দেওয়া হয়েছে','Replied')],['open',t('খোলা','Open')],['closed',t('বন্ধ','Closed')]].map(x=>`<option value="${x[0]}" ${tk.status===x[0]?'selected':''}>${x[1]}</option>`).join('')}</select>
        <button type="submit" class="small">${t('উত্তর/সেভ করুন', 'Reply / save')}</button></div></form></div>`).join('')
        : emptyMsg(t('কোনো সাপোর্ট টিকিট নেই', 'No support tickets')));
      $$('.aticket-reply').forEach(fm => fm.onsubmit = async ev => { ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target));
        try { await api('/api/admin/tickets', { body: { id: fm.dataset.id, message: f.message, status: f.status }, admin: true }); toast(t('সেভ হয়েছে', 'Saved')); adminExtra(tab); } catch (x) { toast(x.message); } });
      return;
    }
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
        ['contentFaq', 'FAQ', 1], ['contentPricingNote', t('দামের নোট (English)', 'Pricing note (English)'), 1], ['contentPricingNoteBn', t('দামের নোট (বাংলা)', 'Pricing note (Bangla)'), 1], ['affiliateTerms', t('অ্যাফিলিয়েট শর্ত/কমিশন নোট (English)', 'Affiliate terms/commission note (English)'), 1], ['affiliateTermsBn', t('অ্যাফিলিয়েট শর্ত/কমিশন নোট (বাংলা)', 'Affiliate terms/commission note (Bangla)'), 1]];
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
  let r; try { r = await api('/api/invoice?ref=' + encodeURIComponent(ref)); } catch (x) { page(notFoundCard('ইনভয়েস পাওয়া যায়নি', 'Invoice not found', x.message)); return; }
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
  ${v.dueDate ? `<div class="kv"><span>${t('শেষ তারিখ', 'Due date')}</span><b>${esc(v.dueDate)}${v.overdue || v.status==='overdue' ? ' · ' + stBadge('overdue') : ''}</b></div>` : ''}
  ${(v.address || v.customerAddress) ? `<div class="kv"><span>${t('গ্রাহকের ঠিকানা', 'Customer address')}</span><b>${esc(v.address || v.customerAddress)}</b></div>` : ''}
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
  let r; try { r = await api('/api/shop/page?slug=' + encodeURIComponent(slug)); } catch (x) { page(notFoundCard('পেমেন্ট পেজ পাওয়া যায়নি', 'Payment page not found', x.message)); return; }
  const s = r.shop || r;
  if (s.enabled === false) { page(`<main class="wrap"><div class="card"><div class="state">${failIcon()}<h2>${t('পেজটি এখন বন্ধ আছে', 'This page is currently closed')}</h2></div></div></main>`); return; }
  const products = r.products || [];
  page(`<main class="wrap"><div class="card"><div class="hero"><span class="lbl">${ic('shop', 14)}${SITE} ${t('পেমেন্ট পেজ', 'Payment page')}</span>
  <div class="amount" style="font-size:30px">${esc(s.name || s.businessName || slug)}</div>
  ${s.desc || s.description ? `<div class="ref">${esc(s.desc || s.description)}</div>` : ''}</div>
  ${(s.supportWhatsapp||s.supportContact) ? `<div class="box" style="margin:10px 0"><b>${t('সাপোর্ট','Support')}</b>${s.supportWhatsapp?`<div class="kv"><span>WhatsApp</span><a target="_blank" rel="noopener" href="https://wa.me/${esc(String(s.supportWhatsapp).replace(/\D/g,''))}">${esc(s.supportWhatsapp)}</a></div>`:''}${s.supportContact?`<div class="kv"><span>${t('যোগাযোগ','Contact')}</span><b>${esc(s.supportContact)}</b></div>`:''}</div>` : ''}
  ${products.length ? `<h2>${ic('shop',18)}${t('পণ্য','Products')}</h2><p class="muted">${t('অর্ডারের তথ্য ৩০ দিন রাখা হয়।','Order data is kept for 30 days.')}</p><div class="grid">${products.map(x=>`<div class="m" style="cursor:default;text-align:left">${x.image?`<img src="${esc(asset(x.image))}" alt="" style="width:100%;height:120px;object-fit:cover;border-radius:12px">`:''}<b>${esc(x.name)}</b><div class="muted">${esc(x.desc||'')}</div><div style="font-size:20px;font-weight:800;margin:6px 0">৳ ${fmt(x.price)}</div>${x.stock!==null&&x.stock!==undefined?`<div class="muted">${t('স্টক','Stock')}: ${bn(x.stock)}</div>`:''}<form class="order-form" data-pid="${esc(x.id)}">${field('user', `name="customerName" placeholder="${t('আপনার নাম','Your name')}"`)}${field('phone', `name="customerPhone" placeholder="${t('মোবাইল নম্বর','Mobile number')}" inputmode="numeric"`)}<label class="lb">${t('পরিমাণ','Quantity')}</label><input name="qty" type="number" min="1" max="100" value="1" style="width:100%;padding:10px;border:1.5px solid var(--line);border-radius:12px"><button type="submit" class="small" style="margin-top:10px;width:100%">${t('অর্ডার করুন','Order now')}</button></form></div>`).join('')}</div><div id="order-err"></div><h2 style="margin-top:18px">${t('অথবা নিজে পরিমাণ দিয়ে পেমেন্ট করুন','Or pay a custom amount')}</h2>` : ''}
  <form id="shop-pay"><label class="lb">${t('পরিমাণ (৳)', 'Amount (৳)')}</label>
  ${field('wallet', `name="amount" type="number" min="1" step="0.01" placeholder="${t('পরিমাণ (৳)', 'Amount (৳)')}" required`)}
  ${field('user', `name="customerName" placeholder="${t('আপনার নাম', 'Your name')}"`)}
  ${field('phone', `name="customerPhone" placeholder="${t('মোবাইল নম্বর', 'Mobile number')}" inputmode="numeric"`)}
  ${field('list', `name="note" placeholder="${t('নোট (ঐচ্ছিক)', 'Note (optional)')}"`)}
  ${field('ticket', `name="coupon" placeholder="${t('কুপন কোড (ঐচ্ছিক)', 'Coupon code (optional)')}"`)}
  <div id="shop-err"></div><button type="submit">${t('পেমেন্ট করুন', 'Pay now')} ${ic('arrow', 18)}</button></form>${secure()}</div></main>`);
  $$('.order-form').forEach(fm => fm.onsubmit = async ev => { ev.preventDefault(); const d = Object.fromEntries(new FormData(ev.target));
    try { const x = await busy(ev.target.querySelector('button'), () => api('/api/estore/order', { body: { slug, productId: fm.dataset.pid, qty: Number(d.qty || 1), customerName: d.customerName, customerPhone: d.customerPhone } })); goCheckout(x); }
    catch (x) { $('#order-err').innerHTML = err(x.message); } });
  $('#shop-pay').onsubmit = async ev => { ev.preventDefault(); const d = Object.fromEntries(new FormData(ev.target));
    try { const x = await busy(ev.target.querySelector('button'), () => api('/api/shop/pay', { body: { slug, amount: Number(d.amount), note: d.note, customerName: d.customerName, customerPhone: d.customerPhone, coupon: d.coupon || undefined } })); goCheckout(x); }
    catch (x) { $('#shop-err').innerHTML = err(x.message); } };
}
async function receiptPage(ref) {
  document.title = t('রিসিট', 'Receipt') + ' — ' + SITE;
  let r; try { r = await api('/api/payment/receipt?ref=' + encodeURIComponent(ref)); } catch (x) { page(notFoundCard('রিসিট পাওয়া যায়নি', 'Receipt not found', x.message)); return; }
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
  <a class="small ghost" style="text-decoration:none" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(link)}">${ic('share', 15)}WhatsApp</a></div>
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
      toast(t('টিমে যোগ দেওয়া হয়েছে', 'You have joined the team')); KP_LOC.hash = '#/dashboard'; }
    catch (x) { teamAcceptPage(code, x.message); } };
}

// ---------- ডেমো চেকআউট (লগইন ছাড়া, আসল চেকআউটের মতো) ----------
async function demoPage() {
  document.title = t('ডেমো চেকআউট', 'Demo checkout') + ' — ' + SITE;
  const demoSteps = m => {
    const crypto = isCryptoMethod(m);
    if (crypto) return LANG === 'en'
      ? [`Open your ${m.name} app or website.`, 'Choose exactly the network shown below — sending on a wrong network can lose your money.', 'Send the exact crypto amount shown to the demo UID / address.', 'Copy the TxID (transaction hash) after sending.', 'Submit the TxID in the next step to verify.']
      : [`আপনার ${m.name} অ্যাপ বা ওয়েবসাইট খুলুন।`, 'নিচে দেখানো নেটওয়ার্কই বাছুন — ভুল নেটওয়ার্কে পাঠালে টাকা হারাতে পারেন।', 'দেখানো ঠিক পরিমাণ ক্রিপ্টো ডেমো UID / ঠিকানায় পাঠান।', 'পাঠানোর পর TxID (transaction hash) কপি করে রাখুন।', 'পরের ধাপে TxID জমা দিয়ে যাচাই করুন।'];
    if (m.kind === 'qr') return LANG === 'en'
      ? [`Open any MFS app (bKash, Nagad, Rocket…) and choose "Scan QR".`, 'Scan the Bangla QR shown below.', 'Check the amount, then enter your PIN to confirm.', 'Copy the Transaction ID from the success screen.', 'Submit it in the next step to verify.']
      : ['যেকোনো MFS অ্যাপ (bKash, Nagad, Rocket…) খুলে "Scan QR" বাছুন।', 'নিচের Bangla QR স্ক্যান করুন।', 'পরিমাণ মিলিয়ে PIN দিয়ে নিশ্চিত করুন।', 'সফল স্ক্রিন থেকে Transaction ID কপি করে রাখুন।', 'পরের ধাপে সেটি জমা দিয়ে যাচাই করুন।'];
    if (m.kind === 'bank') return LANG === 'en'
      ? [`Open your bank app / internet banking and choose fund transfer (NPSB/BEFTN).`, 'Enter the demo account number shown below.', 'Send the exact amount and save the reference.', 'Copy the Transaction ID / reference number.', 'Submit it in the next step to verify.']
      : ['আপনার ব্যাংক অ্যাপ / ইন্টারনেট ব্যাংকিং খুলে ফান্ড ট্রান্সফার (NPSB/BEFTN) বাছুন।', 'নিচের ডেমো অ্যাকাউন্ট নম্বর বসান।', 'ঠিক পরিমাণ পাঠিয়ে রেফারেন্স সংরক্ষণ করুন।', 'Transaction ID / রেফারেন্স নম্বর কপি করে রাখুন।', 'পরের ধাপে সেটি জমা দিয়ে যাচাই করুন।'];
    return LANG === 'en'
      ? [`Open your ${m.name} app and tap "Send Money".`, 'Enter the demo number shown below.', 'Enter the exact amount, then your PIN to confirm.', 'Copy the Transaction ID from the success SMS/screen.', 'Submit it in the next step to verify.']
      : [`আপনার ${m.name} অ্যাপ খুলে "Send Money" চাপুন।`, 'নিচের ডেমো নম্বরটি বসান।', 'ঠিক পরিমাণ বসিয়ে PIN দিয়ে নিশ্চিত করুন।', 'সফল SMS/স্ক্রিন থেকে Transaction ID কপি করে রাখুন।', 'পরের ধাপে সেটি জমা দিয়ে যাচাই করুন।'];
  };
  const mkFallback = () => WALLET_DEFS.map(d => ({ key: d.key, name: d.name, logo: d.logo, kind: d.kind,
    number: d.kind === 'qr' ? '' : d.kind === 'crypto' ? 'DEMO-UID-123456' : '01700000000',
    network: d.kind === 'crypto' ? 'Demo Network' : '', mtype: d.kind === 'qr' ? 'Bangla QR' : 'Personal' }));
  let methods = mkFallback(), amount = 250, merchant = 'Demo Merchant', selected = 'bkash', stage = 1, sender = '', trx = '', ref = '';
  const banner = () => `<div class="demo-banner">${ic('alert', 18)}<span><b>DEMO</b> — ${t('এটি ডেমো চেকআউট, আসল টাকা পাঠানো বা কাটা হবে না। যেকোনো পরিমাণ বসিয়ে পুরো প্রক্রিয়াটি দেখুন।', 'This is a demo checkout — no real money is sent or charged. Enter any amount and see the full flow.')}</span></div>`;
  const heroDemo = () => `<div class="hero" style="margin-top:16px"><span class="lbl">${ic('lock', 14)}${SITE} Secure Checkout · DEMO</span><div class="ref" style="font-size:15px;opacity:.95">${esc(merchant)}</div><div class="amount" id="demo-amt-view">৳ ${fmt(amount)}</div><div class="ref">Ref: ${esc(ref || 'DEMO')}</div></div>`;
  const selMethod = () => methods.find(x => x.key === selected) || methods[0] || {};
  const paint = () => {
    if (stage === 1) {
      page(`<main class="wrap"><div class="card">${banner()}${heroDemo()}${stepper(['active', '', '', ''])}
<h2>${ic('wallet', 18)}${t('ডেমো পেমেন্ট করে দেখুন', 'Try a demo payment')}</h2>
<p class="muted">${t('নিজের ইচ্ছামতো পরিমাণ বসান (বা Random চাপুন), গেটওয়ে/মাধ্যম বাছুন, তারপর Submit করুন — আসল চেকআউটের সব ধাপ অনুকরণে দেখানো হবে।', 'Enter any amount you like (or press Random), choose a gateway/method, then Submit — every real-checkout step is simulated.')}</p>
<form id="demo-form"><label class="lb">${t('পরিমাণ (৳) — ইচ্ছামতো বসান', 'Amount (৳) — enter your own')}</label>
<div class="demo-amt-row">${field('wallet', `name="amount" type="number" step="0.01" min="1" max="500000" value="${esc(amount)}" placeholder="${t('যেমন ৭৫০', 'e.g. 750')}" required`)}<button type="button" class="small ghost" id="demo-random">${ic('refresh', 15)}${t('এলোমেলো', 'Random')}</button></div>
<div class="demo-chips">${[100, 250, 500, 1000, 5000].map(v => `<button type="button" class="demo-chip${Number(amount) === v ? ' sel' : ''}" data-amt="${v}" aria-pressed="${Number(amount) === v}">৳${fmt(v)}</button>`).join('')}</div>
<label class="lb">${t('পেমেন্ট গেটওয়ে / মাধ্যম বাছাই করুন', 'Choose a payment gateway / method')}</label>
<div style="display:flex;gap:8px;margin:10px 0"><button type="button" class="small" data-dtab="mfs">MFS / Bank / QR</button><button type="button" class="small ghost" data-dtab="crypto">Crypto</button></div>
<div class="grid" id="demo-grid">
${methods.map((m, i) => `<div class="m${selected === m.key ? ' sel' : ''}" style="--i:${i}" data-k="${esc(m.key)}" data-kind="${isCryptoMethod(m) ? 'crypto' : 'mfs'}" role="button" tabindex="0"><span class="tick">${ic('check', 14)}</span><div class="lg"><img src="${esc(logoOf(m))}" alt="${esc(m.name)}" onerror="logoFallback(this)"></div>${esc(m.name)}${isCryptoMethod(m) ? `<div class="muted" style="font-size:11px">Crypto</div>` : m.kind === 'bank' ? `<div class="muted" style="font-size:11px">Bank</div>` : m.kind === 'qr' ? `<div class="muted" style="font-size:11px">Bangla QR</div>` : ''}</div>`).join('')}</div>
<div id="demo-err"></div>
<button type="submit" class="green" id="demo-submit">${t('জমা দিন — পেমেন্ট ধাপে যান', 'Submit — go to payment step')} ${ic('arrow', 18)}</button></form>
<p class="muted center" style="margin-top:14px"><a href="index.html">${ic('back', 14)} ${t('হোমপেজে ফিরুন', 'Back to home')}</a> · <a href="/users/register">${t('ফ্রি অ্যাকাউন্ট খুলুন', 'Create a free account')}</a></p>${secure()}</div></main>`);
      const amtIn = document.querySelector('#demo-form [name=amount]');
      const syncAmt = () => { const v = Number(amtIn.value); if (isFinite(v) && v > 0) amount = v; const el = $('#demo-amt-view'); if (el) el.textContent = '৳ ' + fmt(isFinite(v) && v > 0 ? v : 0); $$('.demo-chip[data-amt]').forEach(c => { const on = Number(c.dataset.amt) === v; c.classList.toggle('sel', on); c.setAttribute('aria-pressed', String(on)); }); };
      amtIn.oninput = syncAmt; amtIn.onblur = () => { const v = Number(amtIn.value); if (isFinite(v) && v > 0) amtIn.value = String(Math.round(v * 100) / 100); syncAmt(); };
      $('#demo-random').onclick = () => { amtIn.value = [49, 99, 149, 199, 299, 499, 750, 999, 1250, 2500][Math.floor(Math.random() * 10)] + Math.floor(Math.random() * 90); syncAmt(); amtIn.focus(); };
      $$('.demo-chip').forEach(b => b.onclick = () => { amtIn.value = b.dataset.amt; syncAmt(); });
      const setTab = tab => { $$('[data-dtab]').forEach(b => b.className = 'small' + (b.dataset.dtab === tab ? '' : ' ghost'));
        $$('#demo-grid .m').forEach(el => el.style.display = el.dataset.kind === tab ? '' : 'none'); };
      $$('[data-dtab]').forEach(b => b.onclick = () => setTab(b.dataset.dtab));
      setTab(isCryptoMethod(selMethod()) ? 'crypto' : 'mfs');
      $$('#demo-grid .m').forEach(el => { const pick = () => { $$('#demo-grid .m').forEach(x => x.classList.remove('sel')); el.classList.add('sel'); selected = el.dataset.k; $('#demo-err').innerHTML = ''; clearTimeout(window.__demoAuto); window.__demoAuto = setTimeout(() => { const f = $('#demo-form'); if (f && selected === el.dataset.k) f.requestSubmit ? f.requestSubmit() : f.dispatchEvent(new Event('submit', { cancelable: true })); }, 1500); };
        el.onclick = pick; el.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } }; });
      $('#demo-form').onsubmit = ev => { ev.preventDefault(); const amt = Number(new FormData(ev.target).get('amount'));
        if (!isFinite(amt) || amt < 1 || amt > 500000) { $('#demo-err').innerHTML = err(t('পরিমাণ ৳১ থেকে ৳৫,০০,০০০-এর মধ্যে হতে হবে', 'Amount must be between ৳1 and ৳500,000')); return; }
        if (!selected) { $('#demo-err').innerHTML = err(t('একটি পেমেন্ট মাধ্যম বাছুন', 'Choose a payment method')); return; }
        amount = amt; ref = 'DEMO-' + Math.random().toString(36).slice(2, 8).toUpperCase(); stage = 2; paint(); window.scrollTo(0, 0); };
      return;
    }
    const m = selMethod(), crypto = isCryptoMethod(m), amt = fmt(amount);
    if (stage === 2) {
      const rate = 120, usdt = (amount / rate).toFixed(8).replace(/0+$/, '').replace(/\.$/, '');
      const stepsSrc = (LANG === 'en' && (m.stepsEn || '').trim() ? m.stepsEn : m.steps || '').trim();
      const lines = stepsSrc ? stepsSrc.replace(/\{name\}/g, m.name).replace(/\{amount\}/g, amt).replace(/\{number\}/g, m.number || '').replace(/\{network\}/g, m.network || 'Demo Network').replace(/\{qr\}/g, '').split('\n').map(s => s.trim()).filter(Boolean) : demoSteps(m);
      page(`<main class="wrap"><div class="card">${banner()}${heroDemo()}${stepper(['done', 'active', '', ''])}
<div class="mhead"><div class="lg"><img src="${esc(logoOf(m))}" alt=""></div><div><h2>${esc(m.name)}${t(' দিয়ে পেমেন্ট', ' payment')}</h2><div class="muted">${t('নিচের নির্দেশনা অনুসরণ করুন (ডেমো)', 'Follow the instructions below (demo)')}</div></div><button type="button" class="chg" id="demo-change" style="background:none;border:0;cursor:pointer;font:inherit">${ic('back', 14)}${t('বদলান', 'Change')}</button></div>
<ol class="howto">${lines.map((l, i) => `<li style="--i:${i}"><span class="n">${bn(i + 1)}</span><span class="t">${esc(l)}</span></li>`).join('')}</ol>
${crypto ? `<div class="box" style="text-align:center"><div class="muted">${t('ঠিক এই পরিমাণ পাঠান', 'Send exactly this amount')} USDT${m.network ? ' · ' + esc(m.network) : ''}</div><div style="font-size:30px;font-weight:800">${esc(usdt)} USDT</div><div class="muted">1 USDT = ৳${fmt(rate)} · ৳${amt} ÷ ${fmt(rate)}</div><button type="button" class="copy" data-copy="${esc(usdt)}" style="margin-top:8px">${ic('copy', 16)}${t('পরিমাণ কপি', 'Copy amount')}</button></div>` : ''}
${m.kind === 'qr' ? `<div class="qrbox"><div class="bq"><img src="assets/logos/banglaqr.png" alt="Bangla QR"></div><div class="qr"><i></i><i></i><i></i><i></i><img src="assets/logos/banglaqr.png" alt="QR"></div><div class="amt">৳ ${amt}</div><div class="muted">${t('ডেমো QR — স্ক্যান করলে আসল টাকা যাবে না', 'Demo QR — scanning sends no real money')}</div></div>` : ''}
${m.number ? `<div class="box"><div class="muted">${crypto ? t('ডেমো UID / ওয়ালেট ঠিকানা', 'Demo UID / wallet address') : t('ডেমো নম্বর — এখানে আসল টাকা পাঠাবেন না', 'Demo number — do not send real money here')} · ${esc(m.name)}</div><div class="row"><div class="num" style="${crypto ? 'font-size:16px;letter-spacing:0;overflow-wrap:anywhere' : ''}">${esc(m.number)}</div><button type="button" class="copy" data-copy="${esc(m.number)}">${ic('copy', 16)}${t('কপি', 'Copy')}</button></div></div>` : ''}
<p class="muted center" style="margin-top:12px">${ic('clock', 14)} ${t('ডেমো মেয়াদ বাকি', 'Demo expires in')}: <b id="demo-expiry">15:00</b></p>
<button type="button" class="green" id="demo-paid" style="margin-top:8px">${ic('check', 20)}${t('আমি পেমেন্ট করেছি', 'I have paid')}</button>
<button type="button" class="ghost" id="demo-back" style="margin-top:10px">${ic('back', 14)}${t('মাধ্যম / পরিমাণ বদলান', 'Change method / amount')}</button>${secure()}</div></main>`);
      let left = 900; const tick = () => { const el = $('#demo-expiry'); if (!el || stage !== 2) return; el.textContent = bn(Math.floor(left / 60)) + ':' + bn(String(left % 60).padStart(2, '0')); if (left > 0) { left--; timer = setTimeout(tick, 1000); } }; tick();
      const back = () => { stage = 1; paint(); window.scrollTo(0, 0); };
      $('#demo-change').onclick = back; $('#demo-back').onclick = back;
      $('#demo-paid').onclick = () => { stage = 3; paint(); window.scrollTo(0, 0); };
      return;
    }
    if (stage === 3) {
      page(`<main class="wrap"><div class="card">${banner()}${heroDemo()}${stepper(['done', 'done', 'active', ''], false, false)}
<div class="state" style="padding-top:0"><div class="sic" style="margin-top:0">${ic('shield', 32)}</div><h2 style="margin-top:6px">${t('পেমেন্ট যাচাই করুন', 'Verify your payment')}</h2>
<p class="muted">${crypto ? t('TxID দিন — ডেমোতে যেকোনো TxID দিলেই অনুকরণে যাচাই সফল হবে।', 'Enter a TxID — in the demo, any TxID verifies successfully (simulated).') : t('যে নম্বর থেকে পাঠিয়েছেন ও Transaction ID দিন — ডেমোতে যেকোনো তথ্য দিলেই অনুকরণে যাচাই সফল হবে।', 'Enter the sender number and Transaction ID — in the demo, any details verify successfully (simulated).')}</p></div>
<form id="demo-verify">${crypto ? '' : `<label class="lb">${t('যে নম্বর থেকে টাকা পাঠিয়েছেন', 'The number you sent the money from')} <span style="font-weight:400">${t('(অবশ্যই দিতে হবে)', '(required)')}</span></label>${field('phone', `name="sender" placeholder="01XXXXXXXXX" inputmode="numeric" autocomplete="off" value="${esc(sender)}"`)}`}
<label class="lb">${crypto ? 'TxID (transaction hash)' : 'Transaction ID'}</label>${field('key', `name="trx" placeholder="${crypto ? t('যেমন 0x… / TxID', 'e.g. 0x… / TxID') : t('যেমন 8N7A6D5EX', 'e.g. 8N7A6D5EX')}" autocapitalize="characters" autocomplete="off" value="${esc(trx)}"`)}
<div class="demo-chips"><button type="button" class="demo-chip" id="demo-fill">${t('ডেমো তথ্য অটো বসান', 'Auto-fill demo details')}</button></div>
<div id="demo-err"></div>
<button type="submit" class="green">${t('যাচাই করুন (ডেমো)', 'Verify (demo)')} ${ic('arrow', 18)}</button></form>
<button type="button" class="ghost" id="demo-back2" style="margin-top:10px">${ic('back', 14)}${t('নির্দেশনায় ফিরুন', 'Back to instructions')}</button>${secure()}</div></main>`);
      $('#demo-fill').onclick = () => { const f = $('#demo-verify'); if (f.sender) f.sender.value = '01712345678'; f.trx.value = crypto ? '0xDEMO' + Math.random().toString(16).slice(2, 10).toUpperCase() : 'DEMO' + Math.random().toString(36).slice(2, 7).toUpperCase(); };
      $('#demo-back2').onclick = () => { stage = 2; paint(); window.scrollTo(0, 0); };
      $('#demo-verify').onsubmit = ev => { ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target));
        sender = String(f.sender || '').trim(); trx = String(f.trx || '').trim();
        if (!crypto && sender && !/^01\d{9}$/.test(sender.replace(/[\s-]/g, ''))) { $('#demo-err').innerHTML = err(t('সঠিক ১১-সংখ্যার মোবাইল নম্বর দিন (01XXXXXXXXX), অথবা ফাঁকা রাখুন', 'Enter a valid 11-digit mobile number (01XXXXXXXXX), or leave it blank')); return; }
        if (!trx) trx = 'DEMO' + Math.random().toString(36).slice(2, 8).toUpperCase();
        stage = 4; paint(); window.scrollTo(0, 0);
        timer = setTimeout(() => { if (!/^#\/(demo|sandbox)/.test(KP_LOC.hash) || stage !== 4) return; stage = 5; paint(); confetti(); window.scrollTo(0, 0); }, 1600); };
      return;
    }
    if (stage === 4) {
      page(`<main class="wrap"><div class="card">${banner()}${heroDemo()}${stepper(['done', 'done', 'active', ''])}
<div class="state"><div class="verify-ring">${ic('shield', 34)}</div><h2>${t('পেমেন্ট যাচাই করা হচ্ছে', 'Verifying your payment')}</h2>
<p class="muted">${esc(m.name)} · ৳ ${amt} · TrxID: ${esc(trx)} <span class="dots"><span></span><span></span><span></span></span></p>
<p class="muted">${t('অনুগ্রহ করে পেজ বন্ধ করবেন না (ডেমো অনুকরণ চলছে)', 'Please do not close this page (demo simulation running)')}</p></div>${secure()}</div></main>`);
      return;
    }
    page(`<main class="wrap"><div class="card">${banner()}${heroDemo()}${stepper(['done', 'done', 'done', 'done'])}
<div class="state">${okIcon()}<h2>${t('ডেমো পেমেন্ট সফল', 'Demo payment successful')}</h2>
<p class="muted">${t('এটি অনুকরণ মাত্র — আসল টাকা পাঠানো হয়নি। আসল চেকআউটে গ্রাহক ঠিক এভাবেই পেমেন্ট করে নিশ্চিতকরণ দেখতে পাবেন।', 'This was a simulation only — no real money was sent. On a real checkout, your customer pays and sees confirmation just like this.')}</p></div>
<div style="margin-top:6px"><div class="kv"><span>Ref</span><b>${esc(ref)}</b></div>
<div class="kv"><span>${t('মাধ্যম', 'Method')}</span><b>${esc(m.name)}</b></div>
<div class="kv"><span>${t('পরিমাণ', 'Amount')}</span><b>৳ ${amt}</b></div>
${sender ? `<div class="kv"><span>${t('প্রেরক', 'Sender')}</span><b>${esc(sender)}</b></div>` : ''}
<div class="kv"><span>Transaction ID</span><b>${esc(trx)}</b></div>
<div class="kv"><span>${t('অবস্থা', 'Status')}</span><b>${badge('paid')}</b></div></div>
<button type="button" class="ghost" id="demo-again" style="margin-top:16px">${ic('refresh', 18)}${t('আবার ডেমো দেখুন', 'Try the demo again')}</button>
<a class="btn" href="/users/register">${t('ফ্রি অ্যাকাউন্ট খুলুন', 'Create a free account')} ${ic('arrow', 18)}</a>
<p class="muted center" style="margin-top:14px"><a href="index.html">${ic('back', 14)} ${t('হোমপেজে ফিরুন', 'Back to home')}</a></p>${secure()}</div></main>`);
    $('#demo-again').onclick = () => { stage = 1; sender = ''; trx = ''; ref = ''; paint(); window.scrollTo(0, 0); };
  };
  paint();
  try {
    const r = await api('/api/demo');
    const list = Array.isArray(r) ? r : (r.methods || r.demoMethods || r.items || []);
    const norm = (list || []).map(x => { if (typeof x === 'string') { const d = walletDef(x); return { key: x, name: d.name || x, logo: d.logo, kind: d.kind, number: d.kind === 'qr' ? '' : d.kind === 'crypto' ? 'DEMO-UID-123456' : '01700000000', network: d.kind === 'crypto' ? 'Demo Network' : '' }; }
      const d = walletDef(x.key || x.id); return { key: x.key || x.id, name: x.name || d.name || x.key || x.id, logo: x.logo || d.logo, kind: x.kind || d.kind || 'mfs',
        number: x.number || '', network: x.network || '', mtype: x.mtype || '', steps: x.steps || '', stepsEn: x.stepsEn || '' }; }).filter(x => x.key);
    if (norm.length && stage === 1 && /^#\/(demo|sandbox)/.test(KP_LOC.hash)) {
      methods = norm; if (!methods.some(x => x.key === selected)) selected = methods[0].key;
      const rMerch = r && (r.merchant || r.businessName || r.merchantName); if (rMerch) merchant = String(rMerch);
      const cur = document.querySelector('#demo-form [name=amount]'); if (cur && Number(cur.value) > 0) amount = Number(cur.value);
      paint();
    }
  } catch (e) { /* fallback list already shown */ }
}

// ---------- রাউটার ----------
function setTitle(bn, en) { document.title = t(bn, en) + ' — ' + SITE; }
/* ===== Liquid Glass + নতুন ফিচার (user + admin) ===== */
const segHtml = (id, items, active, pri) => `<div class="seg${pri ? ' pri' : ''}" id="${id}"><span class="thumb"></span>${items.map(([v, label]) => `<button type="button" data-v="${esc(v)}" class="${v === active ? 'on' : ''}">${label}</button>`).join('')}</div>`;
function segInit(root) {
  $$('.seg', root || document).forEach(seg => {
    const move = () => { const on = seg.querySelector('.on'), th = seg.querySelector('.thumb'); if (!on || !th) return;
      th.style.width = on.offsetWidth + 'px'; th.style.transform = `translateX(${on.offsetLeft - 4}px)`; };
    seg.querySelectorAll('button,a').forEach(b => b.addEventListener('click', () => {
      seg.querySelectorAll('button,a').forEach(x => x.classList.remove('on')); b.classList.add('on'); requestAnimationFrame(move);
      if (seg.dataset.onchange && window[seg.dataset.onchange]) window[seg.dataset.onchange](b.dataset.v);
    }));
    requestAnimationFrame(move); setTimeout(move, 350);
  });
}
const swHtml = (id, on) => `<label class="sw"><input type="checkbox" id="${id}" ${on ? 'checked' : ''}><i></i></label>`;
function initGlass(section) {
  segInit();
  if (section === 'notifications') drawNotifPrefs();
  // overview-তে quick actions + search বাটন
  if (section === 'overview') {
    const host = $('.sec-overview'); if (host && !$('#qa-card')) {
      const qa = document.createElement('div'); qa.className = 'card sec sec-overview'; qa.id = 'qa-card';
      qa.innerHTML = `<h2>${ic('zap', 18)}${t('দ্রুত অ্যাকশন', 'Quick actions')}</h2><div class="qa-grid">
        <a class="qa" href="/users/dashboard/new">${ic('plus', 22)}${t('নতুন পেমেন্ট', 'New payment')}</a>
        <a class="qa" href="/users/dashboard/links">${ic('link', 22)}${t('পেমেন্ট লিংক', 'Payment link')}</a>
        <a class="qa" href="/users/dashboard/invoices">${ic('file-text', 22)}${t('ইনভয়েস', 'Invoice')}</a>
        <a class="qa" href="/users/dashboard/wallet">${ic('wallet', 22)}${t('ওয়ালেট', 'Wallet')}</a>
        <a class="qa" href="/users/dashboard/exports">${ic('download', 22)}${t('এক্সপোর্ট', 'Export')}</a>
        <a class="qa" href="#" id="qa-search">${ic('search', 22)}${t('সার্চ (Ctrl+K)', 'Search (Ctrl+K)')}</a></div>`;
      host.after(qa);
      const sb = $('#qa-search'); if (sb) sb.onclick = e => { e.preventDefault(); openCmdk(); };
    }
  }
  // impersonate-view ব্যানার
  if (localStorage.getItem('impersonating') && !$('#imp-bar')) {
    const bar = document.createElement('div'); bar.id = 'imp-bar';
    bar.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:16px;z-index:150;display:flex;gap:12px;align-items:center;padding:10px 18px;border-radius:99px;background:rgba(15,23,42,.75);backdrop-filter:blur(20px);color:#fff;font-weight:650;font-size:14px;box-shadow:0 20px 50px -12px rgba(0,0,0,.5)';
    bar.innerHTML = `${ic('eye', 17)} ${t('অ্যাডমিন ভিউ (শুধু দেখা যাবে)', 'Admin view (read-only)')} <button type="button" class="small" id="imp-exit" style="margin:0">${t('অ্যাডমিনে ফিরুন', 'Back to admin')}</button>`;
    document.body.appendChild(bar);
    $('#imp-exit').onclick = () => { localStorage.removeItem('tok'); localStorage.removeItem('impersonating'); bar.remove(); KP_LOC.hash = '#/admin/users'; };
  }
}
/* command palette */
let cmdkSel = 0;
function cmdkItems(q) {
  const admin = KP_LOC.hash.startsWith('#/admin');
  const menu = admin ? ADMIN_MENU : USER_MENU;
  const base = admin ? '#/admin/' : '#/dashboard/';
  let items = menu.map(([k, icon, bnT, enT]) => ({ icon, label: t(bnT, enT), go: base + k }));
  if (!admin) items = items.concat([
    { icon: 'plus', label: t('নতুন পেমেন্ট তৈরি', 'Create new payment'), go: '#/dashboard/new' },
    { icon: 'download', label: t('পেমেন্ট CSV এক্সপোর্ট', 'Export payments CSV'), go: '#/dashboard/exports' },
    { icon: 'code', label: t('API টেস্ট (প্লেগ্রাউন্ড)', 'Test API (playground)'), go: '#/dashboard/playground' }]);
  q = (q || '').trim().toLowerCase();
  return q ? items.filter(x => x.label.toLowerCase().includes(q)) : items;
}
function openCmdk() {
  let box = $('#cmdk');
  if (!box) {
    box = document.createElement('div'); box.id = 'cmdk'; box.className = 'cmdk';
    box.innerHTML = `<div class="cmdk-box"><input id="cmdk-in" placeholder="${t('সার্চ করুন… (মেনু, অ্যাকশন)', 'Search… (menu, actions)')}" autocomplete="off"><div class="cmdk-list" id="cmdk-list"></div></div>`;
    document.body.appendChild(box);
    box.addEventListener('click', e => { if (e.target === box) closeCmdk(); });
    $('#cmdk-in').addEventListener('input', e => drawCmdk(e.target.value));
    $('#cmdk-in').addEventListener('keydown', e => {
      const items = $$('.cmdk-item', box);
      if (e.key === 'ArrowDown') { e.preventDefault(); cmdkSel = Math.min(items.length - 1, cmdkSel + 1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); cmdkSel = Math.max(0, cmdkSel - 1); }
      else if (e.key === 'Enter') { const it = items[cmdkSel]; if (it) { closeCmdk(); KP_LOC.hash = it.dataset.go; } return; }
      else if (e.key === 'Escape') { closeCmdk(); return; } else return;
      items.forEach((x, i) => x.classList.toggle('sel', i === cmdkSel));
    });
  }
  box.classList.add('open'); drawCmdk(''); const inp = $('#cmdk-in'); inp.value = ''; setTimeout(() => inp.focus(), 60);
}
function drawCmdk(q) {
  cmdkSel = 0; const list = $('#cmdk-list'); if (!list) return;
  const items = cmdkItems(q);
  list.innerHTML = items.length ? items.map((x, i) => `<div class="cmdk-item${i === 0 ? ' sel' : ''}" data-go="${x.go}">${ic(x.icon, 18)}${esc(x.label)}</div>`).join('')
    : `<p class="muted center" style="padding:16px">${t('কিছু পাওয়া যায়নি', 'Nothing found')}</p>`;
  $$('.cmdk-item', list).forEach(el => el.onclick = () => { closeCmdk(); KP_LOC.hash = el.dataset.go; });
}
function closeCmdk() { const b = $('#cmdk'); if (b) b.classList.remove('open'); }
document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openCmdk(); }
  if (e.key === 'Escape') closeCmdk();
});
/* user sections */
async function secActivity(el) {
  const d = await api('/api/activity');
  el.innerHTML = secHead('activity', 'অ্যাক্টিভিটি ফিড', 'Activity feed', 'পেমেন্ট ও নোটিফিকেশন এক জায়গায়', 'Payments and notifications in one place') +
    ((d.activity || []).length ? d.activity.map(x => x.kind === 'event'
      ? `<div class="feed-item"><div class="feed-dot">${ic('activity', 18)}</div><div style="flex:1"><b>${esc(actLabel(x.type))}</b> <span class="muted">${esc(x.detail || '')}</span><div class="muted" style="font-size:12.5px">${new Date(x.at).toLocaleString()}</div></div></div>`
      : x.kind === 'payment'
      ? `<div class="feed-item"><div class="feed-dot">${ic('wallet', 18)}</div><div style="flex:1"><b>৳${fmt(x.amount)}</b> ${badge(x.status)} <span class="muted">${esc(x.method || '')} · ${esc(x.ref)}</span><div class="muted" style="font-size:12.5px">${new Date(x.at).toLocaleString()}${x.note ? ' · ' + esc(x.note) : ''}</div></div></div>`
      : `<div class="feed-item"><div class="feed-dot">${ic('bell', 18)}</div><div style="flex:1"><b>${esc(LANG === 'bn' ? (x.titleBn || x.title) : x.title)}</b>${x.read ? '' : ' <span class="badge amber">' + t('নতুন', 'new') + '</span>'}<div class="muted" style="font-size:12.5px">${new Date(x.at).toLocaleString()}${x.body ? ' · ' + esc(x.body) : ''}</div></div></div>`).join('')
      : `<p class="muted center" style="padding:18px 0">${t('এখনো কোনো অ্যাক্টিভিটি নেই', 'No activity yet')}</p>`);
}
async function secExports(el) {
  const types = [['payments', 'wallet', 'সব পেমেন্ট', 'All payments'], ['invoices', 'file-text', 'ইনভয়েস', 'Invoices'], ['customers', 'users', 'গ্রাহক তালিকা', 'Customer list'], ['wallet', 'history', 'ওয়ালেট লেজার', 'Wallet ledger']];
  el.innerHTML = secHead('download', 'এক্সপোর্ট সেন্টার', 'Export center', 'CSV ডাউনলোড করুন — Excel/Sheets-এ খুলবে', 'Download CSV — opens in Excel/Sheets') +
    `<div class="qa-grid">${types.map(([k, icon, bnT, enT]) => `<a class="qa" href="#" data-exp="${k}">${ic(icon, 22)}${t(bnT, enT)}<span class="muted" style="font-weight:500;font-size:12.5px">CSV</span></a>`).join('')}</div>`;
  $$('[data-exp]', el).forEach(a => a.onclick = async e => {
    e.preventDefault();
    try {
      const r = await fetch(API + '/api/export-center?type=' + a.dataset.exp, { headers: { Authorization: 'Bearer ' + localStorage.getItem('tok') } });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const blob = await r.blob(); const u = URL.createObjectURL(blob);
      const link = document.createElement('a'); link.href = u; link.download = a.dataset.exp + '.csv'; link.click();
      setTimeout(() => URL.revokeObjectURL(u), 4000); toast(t('ডাউনলোড শুরু হয়েছে', 'Download started'));
    } catch (x) { toast(x.message); }
  });
}
async function secPlayground(el) {
  el.innerHTML = secHead('code', 'API প্লেগ্রাউন্ড', 'API playground', 'নিজের অ্যাকাউন্ট দিয়ে লাইভ টেস্ট করুন — API key লাগবে না', 'Live-test with your own account — no API key needed') +
    `<div style="margin:12px 0">${segHtml('pg-seg', [['create', t('পেমেন্ট তৈরি', 'Create payment')], ['verify', t('যাচাই / স্ট্যাটাস', 'Verify / status')]], 'create', true)}</div>
     <form id="pg-form">${field('wallet', `name="amount" type="number" min="1" value="100" placeholder="${t('পরিমাণ (৳)', 'Amount (BDT)')}"`)}
     ${field('link', `name="ref" placeholder="${t('পেমেন্ট রেফারেন্স (verify-এর জন্য)', 'Payment ref (for verify)')}"`)}
     <button type="submit">${ic('play', 17)}${t('চালান', 'Run')}</button></form>
     <pre id="pg-out" style="background:rgba(15,23,42,.85);color:#a5f3fc;border-radius:18px;padding:16px;overflow:auto;font-size:13px;display:none"></pre>`;
  segInit(el);
  let action = 'create';
  $$('#pg-seg button', el).forEach(b => b.onclick = () => { action = b.dataset.v; });
  $('#pg-form', el).onsubmit = async e => {
    e.preventDefault(); const f = new FormData(e.target); const out = $('#pg-out', el);
    out.style.display = 'block'; out.textContent = '…';
    try {
      const d = await api('/api/playground', { method: 'POST', body: { action, amount: Number(f.get('amount') || 100), ref: String(f.get('ref') || '').trim() } });
      out.textContent = JSON.stringify(d, null, 2);
      if (d.ref) { const rf = $('input[name=ref]', el); if (rf) rf.value = d.ref; }
    } catch (x) { out.textContent = 'Error: ' + x.message; }
  };
}
async function secThemes(el) {
  const d = await api('/api/themes');
  const designs = Array.from({ length: 10 }, (_, i) => 'd' + (i + 1));
  el.innerHTML = secHead('palette', 'সেভ করা চেকআউট থিম', 'Saved checkout themes', 'থিম সেভ করে প্রিভিউ দেখুন, পছন্দেরটা ডিজাইন পেজে সেট করুন', 'Save themes, preview them, then set your favourite in Design') +
    `<form id="th-form" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:14px">
      <input name="name" placeholder="${t('থিমের নাম', 'Theme name')}" style="flex:1;min-width:140px" maxlength="40">
      <select name="design">${designs.map(x => `<option value="${x}">${t('ডিজাইন', 'Design')} ${x.slice(1)}</option>`).join('')}</select>
      <input name="color" type="color" value="#4f46e5" style="width:56px;padding:4px">
      <label style="display:flex;gap:8px;align-items:center;font-weight:600">${swHtml('th-dark', false)}${t('ডার্ক', 'Dark')}</label>
      <button type="submit" class="small" style="margin:0">${ic('plus', 15)}${t('সেভ করুন', 'Save')}</button></form>
     <div id="th-list"></div>`;
  const draw = list => {
    $('#th-list', el).innerHTML = list.length ? `<div class="qa-grid">${list.map(x => `
      <div class="qa" style="cursor:default"><div style="border-radius:16px;padding:16px;color:#fff;background:${x.dark ? 'linear-gradient(135deg,#0f172a,#1e293b)' : `linear-gradient(135deg,${esc(x.color)},#7c3aed)`}">
        <div style="font-weight:800">${SITE}</div><div style="opacity:.85;font-size:13px">${t('চেকআউট প্রিভিউ', 'Checkout preview')} · ৳${bn(500)}</div>
        <div style="margin-top:10px;background:rgba(255,255,255,.9);color:#0f172a;border-radius:99px;padding:8px;text-align:center;font-weight:700;font-size:13px">${t('পেমেন্ট করুন', 'Pay now')}</div></div>
        <b>${esc(x.name)}</b><span class="muted" style="font-size:12.5px">${t('ডিজাইন', 'Design')} ${x.design.slice(1)} · ${esc(x.color)}${x.dark ? ' · ' + t('ডার্ক', 'Dark') : ''}</span>
        <span style="display:flex;gap:8px"><a class="small ghost" href="/users/dashboard/design">${t('ডিজাইনে যান', 'Open Design')}</a>
        <button type="button" class="small ghost" data-del="${esc(x.id)}" style="margin:0">${t('মুছুন', 'Delete')}</button></span></div>`).join('')}</div>`
      : `<p class="muted center" style="padding:14px 0">${t('এখনো থিম সেভ করা নেই', 'No saved themes yet')}</p>`;
    $$('[data-del]', el).forEach(b => b.onclick = async () => { const r = await api('/api/themes', { method: 'POST', body: { deleteId: b.dataset.del } }); draw(r.themes); });
  };
  draw(d.themes || []);
  $('#th-form', el).onsubmit = async e => {
    e.preventDefault(); const f = new FormData(e.target);
    const r = await api('/api/themes', { method: 'POST', body: { name: f.get('name'), design: f.get('design'), color: f.get('color'), dark: $('#th-dark', el).checked } });
    draw(r.themes); toast(t('থিম সেভ হয়েছে', 'Theme saved'));
  };
}
/* notification prefs (notifications section-এর নিচে) */
async function drawNotifPrefs() {
  const host = $('.sec-notifications'); if (!host || $('#notif-prefs')) return;
  try {
    const d = await api('/api/notif-prefs'); const prefs = d.prefs || {};
    const cats = [['payment', 'পেমেন্ট', 'Payments'], ['plan', 'প্ল্যান', 'Plan'], ['referral', 'রেফারেল', 'Referral'], ['wallet', 'ওয়ালেট', 'Wallet'], ['ticket', 'সাপোর্ট টিকিট', 'Support tickets'], ['refund', 'রিফান্ড', 'Refunds'], ['system', 'সিস্টেম নোটিশ', 'System notices']];
    const card = document.createElement('div'); card.className = 'card sec sec-notifications'; card.id = 'notif-prefs';
    card.innerHTML = `<h2>${ic('settings', 18)}${t('নোটিফিকেশন পছন্দ', 'Notification preferences')}</h2>
      <p class="muted">${t('যে ধরনের নোটিফিকেশন চান না, বন্ধ করে দিন।', 'Turn off the kinds you do not want.')}</p>` +
      cats.map(([k, bnT, enT]) => `<div style="display:flex;justify-content:space-between;align-items:center;padding:10px 2px;border-bottom:1px solid rgba(255,255,255,.5)"><b>${t(bnT, enT)}</b>${swHtml('np-' + k, prefs[k] !== false)}</div>`).join('');
    host.after(card);
    cats.forEach(([k]) => { const sw = $('#np-' + k); if (sw) sw.onchange = async () => {
      const out = {}; cats.forEach(([c]) => out[c] = $('#np-' + c).checked);
      await api('/api/notif-prefs', { method: 'POST', body: { prefs: out } }); toast(t('সেভ হয়েছে', 'Saved')); }; });
  } catch {}
}
/* admin sections */
async function secAdminLive(el) {
  const d = await api('/api/admin/live', { admin: true });
  const stat = (icon, bnT, enT, v) => `<div class="stat"><div class="muted" style="font-weight:650;font-size:13px">${ic(icon, 15)} ${t(bnT, enT)}</div><div style="font-size:26px;font-weight:850">${v}</div></div>`;
  el.innerHTML = secHead('zap', 'লাইভ স্ট্যাটস', 'Live stats', 'সর্বশেষ হালনাগাদ: ' + new Date(d.at).toLocaleTimeString(), 'Updated ' + new Date(d.at).toLocaleTimeString()) +
    `<div class="stats" style="display:grid">${stat('users', 'মোট ইউজার', 'Total users', bn(d.users))}${stat('phone', 'অনলাইন ডিভাইস', 'Online devices', bn(d.onlineDevices) + '/' + bn(d.devices))}${stat('clock', 'অপেক্ষমাণ পেমেন্ট', 'Pending payments', bn(d.pending))}${stat('wallet', 'আজকের পেইড', 'Paid today', '৳' + fmt(d.today.paidAmount))}${stat('activity', 'শেষ ১ ঘণ্টা', 'Last hour', bn(d.lastHour.payments) + ' · ৳' + fmt(d.lastHour.amount))}</div>
     <h3>${t('সাম্প্রতিক পেমেন্ট', 'Recent payments')}</h3>
     ${(d.recent || []).map(x => `<div class="feed-item"><div class="feed-dot">${ic('wallet', 18)}</div><div style="flex:1"><b>৳${fmt(x.amount)}</b> ${badge(x.status)} <span class="muted">${esc(x.userName || x.userEmail || '')} · ${esc(x.method || '')}</span><div class="muted" style="font-size:12.5px">${new Date(x.created).toLocaleString()} · ${esc(x.ref)}</div></div></div>`).join('') || `<p class="muted">${t('কোনো পেমেন্ট নেই', 'No payments')}</p>`}
     <h3>${t('শীর্ষ মার্চেন্ট', 'Top merchants')}</h3>
     ${(d.topMerchants || []).map(x => `<div class="feed-item"><div class="feed-dot">${ic('users', 18)}</div><div style="flex:1"><b>${esc(x.email)}</b><div class="muted" style="font-size:12.5px">৳${fmt(x.amount)}</div></div></div>`).join('') || `<p class="muted">—</p>`}
     <button type="button" class="small ghost" id="live-refresh">${ic('refresh', 15)}${t('রিফ্রেশ', 'Refresh')}</button>`;
  $('#live-refresh', el).onclick = () => secAdminLive(el);
}
async function secAdminControl(el) {
  const [fl, fr, cfg, users] = await Promise.all([
    api('/api/admin/flags', { admin: true }), api('/api/admin/fraud', { admin: true }),
    api('/api/config'), api('/api/admin/overview', { admin: true }).catch(() => ({ users: [] }))]);
  const flags = fl.flags || {}, rules = fr.rules || {};
  const flagLabels = { estore: ['ই-স্টোর', 'E-store'], crypto: ['ক্রিপ্টো', 'Crypto'], referral: ['রেফারেল', 'Referral'], coupons: ['কুপন', 'Coupons'], tickets: ['সাপোর্ট টিকিট', 'Support tickets'], tutorials: ['টিউটোরিয়াল', 'Tutorials'], demo: ['ডেমো চেকআউট', 'Demo checkout'], registration: ['নতুন রেজিস্ট্রেশন', 'New registration'] };
  const userList = users.users || users.list || [];
  el.innerHTML = secHead('settings', 'কন্ট্রোল সেন্টার', 'Control center') +
    `<div class="set-sec"><h3>${ic('zap', 16)}${t('ফিচার ফ্ল্যাগ', 'Feature flags')}</h3>
      ${Object.keys(flagLabels).map(k => `<div style="display:flex;justify-content:space-between;align-items:center;padding:9px 2px;border-bottom:1px solid rgba(255,255,255,.5)"><b>${t(flagLabels[k][0], flagLabels[k][1])}</b>${swHtml('flag-' + k, flags[k] !== false)}</div>`).join('')}</div>
     <div class="set-sec"><h3>${ic('shield', 16)}${t('ফ্রড রুল', 'Fraud rules')}</h3>
      <form id="fraud-form">
      <label class="muted" style="font-weight:650">${t('বড় পরিমাণ সতর্কতা (৳)', 'Large amount alert (BDT)')}</label>${field('wallet', `name="largeAmount" type="number" min="0" value="${rules.largeAmount || 50000}"`)}
      <label class="muted" style="font-weight:650">${t('সর্বোচ্চ পরিমাণ ব্লক (৳, ০ = বন্ধ)', 'Max amount block (BDT, 0 = off)')}</label>${field('wallet', `name="maxAmount" type="number" min="0" value="${rules.maxAmount || 0}"`)}
      <label class="muted" style="font-weight:650">${t('ভেলোসিটি: নির্দিষ্ট সময়ে সর্বোচ্চ পেমেন্ট (০ = বন্ধ)', 'Velocity: max payments in window (0 = off)')}</label>
      <div style="display:flex;gap:8px">${field('activity', `name="velocityCount" type="number" min="0" value="${rules.velocityCount || 0}"`)}${field('clock', `name="velocityWindowMin" type="number" min="1" value="${rules.velocityWindowMin || 60}" placeholder="min"`)}</div>
      <label class="muted" style="font-weight:650">${t('ব্লক করা প্রেরক নম্বর (প্রতি লাইনে একটি)', 'Blocked sender numbers (one per line)')}</label>
      <textarea name="blockedSenders" rows="3" style="width:100%">${esc(rules.blockedSenders || '')}</textarea>
      <button type="submit" class="small">${t('ফ্রড রুল সেভ করুন', 'Save fraud rules')}</button></form>
      ${(fr.suspicious || []).slice(0, 8).map(x => `<div class="feed-item"><div class="feed-dot">${ic('alert', 18)}</div><div style="flex:1"><b>${esc(x.type || '')}</b><div class="muted" style="font-size:12.5px">${esc(x.detail || '')} · ${x.at ? new Date(x.at).toLocaleString() : ''}</div></div></div>`).join('')}</div>
     <div class="set-sec"><h3>${ic('bell', 16)}${t('ঘোষণা ও মেইনটেন্যান্স শিডিউল', 'Announcement & maintenance schedule')}</h3>
      <form id="sched-form">
      <label class="muted" style="font-weight:650">${t('ঘোষণা শুরু / শেষ', 'Announcement start / end')}</label>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><input type="datetime-local" name="announcementStart" style="flex:1"><input type="datetime-local" name="announcementEnd" style="flex:1"></div>
      <label class="muted" style="font-weight:650">${t('মেইনটেন্যান্স শুরু / শেষ', 'Maintenance start / end')}</label>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><input type="datetime-local" name="maintenanceStart" style="flex:1"><input type="datetime-local" name="maintenanceEnd" style="flex:1"></div>
      <p class="muted" style="font-size:12.5px">${t('খালি রাখলে শিডিউল বন্ধ। ঘোষণার লেখা সাইট সেটিংসে দিন।', 'Leave empty to disable scheduling. Set announcement text in Site settings.')}</p>
      <button type="submit" class="small">${t('শিডিউল সেভ করুন', 'Save schedule')}</button></form></div>
     <div class="set-sec"><h3>${ic('users', 16)}${t('Bulk অ্যাকশন ও ইউজার ভিউ', 'Bulk actions & user view')}</h3>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px">
        <select id="bulk-action"><option value="notify">${t('নোটিফিকেশন পাঠান', 'Send notification')}</option><option value="trial">${t('ট্রায়াল বাড়ান', 'Extend trial')}</option><option value="plan">${t('প্ল্যান দিন', 'Assign plan')}</option><option value="suspend">${t('সাসপেন্ড', 'Suspend')}</option><option value="activate">${t('সক্রিয় করুন', 'Activate')}</option></select>
        <input id="bulk-days" type="number" value="3" min="1" style="width:90px" aria-label="days">
        <select id="bulk-plan"><option value="starter">Starter</option><option value="pro">Pro</option><option value="business">Business</option></select>
        <input id="bulk-msg" placeholder="${t('নোটিশের লেখা', 'Notice text')}" style="flex:1;min-width:160px">
        <button type="button" class="small" id="bulk-run" style="margin:0">${t('চালান', 'Run')}</button></div>
      <div id="bulk-users">${userList.length ? userList.map(u => `<div class="feed-item"><input type="checkbox" class="bulk-id" value="${esc(u.id)}" style="width:20px;height:20px"><div style="flex:1"><b>${esc(u.businessName || u.name || '')}</b><div class="muted" style="font-size:12.5px">${esc(u.email || '')}${u.suspended ? ' · ' + t('সাসপেন্ড', 'suspended') : ''}</div></div><button type="button" class="small ghost" data-imp="${esc(u.id)}" style="margin:0">${ic('eye', 15)}${t('ভিউ', 'View')}</button></div>`).join('') : `<p class="muted">${t('ইউজার তালিকা লোড হয়নি — ইউজার পেজ থেকে দেখুন।', 'User list not loaded — see Users page.')}</p>`}</div></div>`;
  Object.keys(flagLabels).forEach(k => { const sw = $('#flag-' + k, el); if (sw) sw.onchange = async () => {
    const out = {}; Object.keys(flagLabels).forEach(c => out[c] = $('#flag-' + c, el).checked);
    await api('/api/admin/flags', { admin: true, method: 'POST', body: { flags: out } }); toast(t('ফ্ল্যাগ সেভ হয়েছে', 'Flags saved')); }; });
  $('#fraud-form', el).onsubmit = async e => { e.preventDefault(); const f = new FormData(e.target);
    await api('/api/admin/fraud', { admin: true, method: 'POST', body: { rules: { largeAmount: Number(f.get('largeAmount')), maxAmount: Number(f.get('maxAmount')), velocityCount: Number(f.get('velocityCount')), velocityWindowMin: Number(f.get('velocityWindowMin')), blockedSenders: String(f.get('blockedSenders') || '') } } });
    toast(t('ফ্রড রুল সেভ হয়েছে', 'Fraud rules saved')); };
  $('#sched-form', el).onsubmit = async e => { e.preventDefault(); const f = new FormData(e.target);
    const ts = v => v ? new Date(v).getTime() : '';
    await api('/api/admin/settings', { admin: true, method: 'POST', body: { announcementStart: ts(f.get('announcementStart')), announcementEnd: ts(f.get('announcementEnd')), maintenanceStart: ts(f.get('maintenanceStart')), maintenanceEnd: ts(f.get('maintenanceEnd')) } });
    toast(t('শিডিউল সেভ হয়েছে', 'Schedule saved')); };
  $$('[data-imp]', el).forEach(b => b.onclick = async () => {
    const d = await api('/api/admin/impersonate', { admin: true, method: 'POST', body: { id: b.dataset.imp } });
    localStorage.setItem('tok', d.token); localStorage.setItem('impersonating', '1');
    toast(t('ইউজার ভিউ খুলছে (শুধু দেখা যাবে)', 'Opening user view (read-only)')); KP_LOC.hash = '#/dashboard/overview'; });
  $('#bulk-run', el).onclick = async () => {
    const ids = $$('.bulk-id', el).filter(x => x.checked).map(x => x.value);
    if (!ids.length) return toast(t('আগে ইউজার বাছুন', 'Select users first'));
    const d = await api('/api/admin/bulk', { admin: true, method: 'POST', body: { ids, action: $('#bulk-action', el).value, days: Number($('#bulk-days', el).value), plan: $('#bulk-plan', el).value, title: 'Notice', titleBn: 'নোটিশ', message: $('#bulk-msg', el).value } });
    toast(t('সম্পন্ন: ', 'Done: ') + bn(d.done) + '/' + bn(ids.length)); };
}
async function secAdminHealth(el) {
  const [h, bk] = await Promise.all([api('/api/admin/health-check', { admin: true }), api('/api/admin/backups', { admin: true })]);
  const row = (bnT, enT, v, good) => `<div style="display:flex;justify-content:space-between;align-items:center;padding:10px 2px;border-bottom:1px solid rgba(255,255,255,.5)"><b>${t(bnT, enT)}</b><span class="badge ${good ? 'green' : 'amber'}">${String(v).startsWith('<svg') ? v : esc(String(v))}</span></div>`;
  el.innerHTML = secHead('shield', 'সিস্টেম হেলথ', 'System health') +
    row('ডেটাবেস', 'Database', h.database.ok ? t('ঠিক আছে', 'OK') + (h.database.ms != null ? ' · ' + h.database.ms + 'ms' : '') : t('সমস্যা', 'Problem'), h.database.ok) +
    (h.database.ok ? '' : `<p class="muted" style="font-size:12.5px;margin:6px 2px">${esc(h.database.error || '')}<br>${t('সমাধান: Vercel Environment Variables-এ UPSTASH_REDIS_REST_URL ও UPSTASH_REDIS_REST_TOKEN (অথবা KV_REST_API_URL ও KV_REST_API_TOKEN) ঠিক আছে কিনা দেখে আবার deploy করুন।', 'Fix: check UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN (or KV_REST_API_URL + KV_REST_API_TOKEN) in Vercel Environment Variables, then redeploy.')}</p>`) +
    row('অ্যাডমিন পাসওয়ার্ড সেট', 'Admin password set', h.env.adminPasswordSet ? svgIcon('check',18) : svgIcon('x',18), h.env.adminPasswordSet) +
    row('সেশন সিক্রেট সেট', 'Session secret set', h.env.sessionSecretSet ? svgIcon('check',18) : svgIcon('x',18), h.env.sessionSecretSet) +
    row('ইমেইল প্রোভাইডার', 'Email provider', h.env.emailProviderSet ? svgIcon('check',18) : t('নেই (OTP বন্ধ)', 'None (OTP off)'), h.env.emailProviderSet) +
    (h.env.emailProviderSet ? '' : `<p class="muted" style="font-size:12.5px;margin:6px 2px">${t('সেটআপ: Brevo (ফ্রি ৩০০/দিন) হলে SMTP_HOST=smtp-relay.brevo.com, SMTP_USER, SMTP_PASS ও EMAIL_FROM বসান; অথবা Resend (ফ্রি ১০০/দিন) হলে RESEND_API_KEY ও EMAIL_FROM বসান — Vercel Environment Variables-এ দিয়ে redeploy করুন।', 'Setup: Brevo (free 300/day) — set SMTP_HOST=smtp-relay.brevo.com, SMTP_USER, SMTP_PASS and EMAIL_FROM; or Resend (free 100/day) — set RESEND_API_KEY and EMAIL_FROM in Vercel Environment Variables, then redeploy.')}</p>`) +
    row('মেইনটেন্যান্স', 'Maintenance', h.maintenance ? t('চালু', 'On') : t('বন্ধ', 'Off'), !h.maintenance) +
    row('ইউজার / ডিভাইস / অপেক্ষমাণ', 'Users / devices / pending', bn(h.counts.users) + ' / ' + bn(h.counts.devices) + ' / ' + bn(h.counts.pending), true) +
    row('ভার্সন', 'Version', 'Kryo Pay ' + (h.version || VERSION), true) +
    row('আপটাইম', 'Uptime', bn(Math.floor(h.uptimeSec / 60)) + ' min · Node ' + h.node, true) +
    `<div class="set-sec"><h3>${ic('download', 16)}${t('অটো ব্যাকআপ', 'Auto backup')}</h3>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
      <label style="font-weight:650">${t('প্রতি কত দিনে', 'Every (days)')}</label>
      <input id="bk-days" type="number" min="0" max="90" value="${bk.autoBackupDays || 0}" style="width:90px">
      <button type="button" class="small" id="bk-save" style="margin:0">${t('সেভ', 'Save')}</button>
      <button type="button" class="small ghost" id="bk-now" style="margin:0">${t('এখনই ব্যাকআপ নিন', 'Back up now')}</button></div>
      <p class="muted" style="font-size:12.5px">${t('০ = অটো বন্ধ। শেষ অটো ব্যাকআপ:', '0 = auto off. Last auto backup:')} ${bk.lastAutoBackup ? new Date(bk.lastAutoBackup).toLocaleString() : '—'}</p>
      ${(bk.backups || []).map(b => `<div class="feed-item"><div class="feed-dot">${ic('download', 18)}</div><div style="flex:1"><b>${new Date(b.at).toLocaleString()}</b><div class="muted" style="font-size:12.5px">${bn(b.counts.users)} ${t('ইউজার', 'users')} · ${bn(b.counts.payments)} ${t('পেমেন্ট', 'payments')}${b.auto ? ' · auto' : ''}</div></div></div>`).join('')}</div>`;
  $('#bk-save', el).onclick = async () => { await api('/api/admin/backup-auto', { admin: true, method: 'POST', body: { days: Number($('#bk-days', el).value) } }); toast(t('সেভ হয়েছে', 'Saved')); };
  $('#bk-now', el).onclick = async () => { const d = await api('/api/admin/backup-auto', { admin: true, method: 'POST', body: { force: true } }); toast(t('ব্যাকআপ হয়েছে: ', 'Backup done: ') + bn(d.counts.users) + ' users'); secAdminHealth(el); };
}

/* Sidebar tidy (module injectors live outside app.js): one "More tools",
   no duplicate hrefs, every injected link is a real .menu-item with an
   SVG icon (Insights/Growth arrived icon-less and unclassed, so they
   escaped the organizer collapse and the mobile drawer = clutter). */
function tidySidebar() {
  const nav = document.querySelector('.menubar .menu-items'); if (!nav) return;
  const ICONS_BY_ID = { insights: 'chart', 'admin-insights': 'chart', growth: 'trend', 'admin-growth': 'trend', features: 'layers', 'admin-features': 'layers', 'admin-digital': 'download', tools3: 'tools', diff: 'tools', sixth: 'tools', 'admin-sixth': 'wrench' };
  const seen = {}, labels = {}; let changed = false;
  [...nav.querySelectorAll('a[href]')].forEach(a => {
    const href = (a.getAttribute('href') || '').replace(/^app\.html/, '');
    if (!href || href === '#') return;
    if (seen[href]) { a.remove(); changed = true; return; }
    seen[href] = 1;
    if (!a.classList.contains('menu-item')) { a.classList.add('menu-item'); changed = true; }
    const id = href.replace(/^#\/(dashboard|admin)\/?/, '').replace(/^#\//, '').split(/[/?#]/)[0];
    let label = (a.textContent || '').replace(/\s+/g, ' ').trim();
    /* duplicate "More tools": #/diff keeps the name, #/tools3 gets its own */
    if (id === 'tools3' && /^(More tools|আরো টুলস|আরও টুল)$/.test(label)) {
      label = t('টুলস ৩', 'Tools 3');
      a.innerHTML = ic('tools', 17) + '<span>' + label + '</span>'; changed = true;
    } else if (labels[label] && label) {
      /* same visible label, different page: keep first, drop the repeat */
      a.remove(); changed = true; return;
    }
    if (label) labels[label] = 1;
    if (!a.querySelector('svg')) {
      a.innerHTML = ic(ICONS_BY_ID[id] || 'zap', 17) + '<span>' + esc(label) + '</span>'; changed = true;
    } else if (!a.querySelector('span')) {
      const svg = a.querySelector('svg').outerHTML;
      a.innerHTML = svg + '<span>' + esc(label) + '</span>'; changed = true;
    }
  });
  if (changed) nav.dataset.organized = ''; /* let menu-organize re-collapse */
}
setInterval(tidySidebar, 800);
async function route() {
  stopTimer(); window.scrollTo(0, 0);
  const rootEl = $('#root'); if (rootEl && !rootEl.innerHTML) rootEl.innerHTML = '<main class="wrap"><div class="card center"><p class="muted">' + t('লোড হচ্ছে…', 'Loading…') + '</p></div></main>';
  const h = KP_LOC.hash.replace(/^#\/?/, ''), s = h.split('/'), tok = localStorage.getItem('tok');
  const TITLES = { overview: ['ড্যাশবোর্ড', 'Dashboard'], paymethods: ['পেমেন্ট মেথড', 'Payment methods'], new: ['নতুন পেমেন্ট', 'New payment'], links: ['পেমেন্ট লিংক', 'Payment links'], design: ['ডিজাইন', 'Design'], device: ['SMS ডিভাইস', 'SMS device'], api: ['API', 'API'], invoices: ['ইনভয়েস', 'Invoices'], shop: ['পেমেন্ট পেজ', 'Payment page'], coupons: ['কুপন', 'Coupons'], refunds: ['রিফান্ড', 'Refunds'], customers: ['গ্রাহক', 'Customers'], team: ['টিম', 'Team'], reminders: ['রিমাইন্ডার', 'Reminders'], reports: ['রিপোর্ট', 'Reports'], stores: ['দোকান', 'Stores'], wallet: ['ওয়ালেট ব্যালেন্স', 'Wallet balance'], smsdata: ['SMS ডেটা', 'SMS data'], tickets: ['সাপোর্ট টিকিট', 'Support tickets'], settings: ['সেটিংস', 'Settings'], billing: ['বিলিং ও প্ল্যান', 'Billing & plan'], notifications: ['নোটিফিকেশন', 'Notifications'], account: ['অ্যাকাউন্ট ও নিরাপত্তা', 'Account & security'] };
  if (s[0] === 'dashboard') { const x = TITLES[s[1] || 'overview'] || TITLES.overview; setTitle(x[0], x[1]); }
  else if (s[0] === 'admin') setTitle('অ্যাডমিন', 'Admin');
  else if (s[0] === 'c') setTitle('চেকআউট', 'Checkout');
  else if (s[0] === 'invoice') setTitle('ইনভয়েস', 'Invoice');
  else if (s[0] === 'demo') setTitle('ডেমো চেকআউট', 'Demo checkout');
  try {
    if (!h) { KP_LOC.hash = tok ? '#/dashboard' : '#/login'; return; }
    if (s[0] === 'login' || s[0] === 'register') { if (tok) { KP_LOC.hash = '#/dashboard'; return; } return authPage(s[0]); }
    if (s[0] === 'verify') return verifyPage(); if (s[0] === 'forgot') return forgotPage();
    if (s[0] === 'reset') { const q = new URLSearchParams(h.split('?')[1] || ''); return resetPage(s[1] || '', q.get('email') || ''); }
    if (s[0] === 'dashboard') { if (!tok) { KP_LOC.hash = '#/login'; return; } return dashboard(s[1] || 'overview'); }
    if (s[0] === 'docs') { location.href = '/docs'; return; }
    if (s[0] === 'demo') return demoPage();
    if (s[0] === 'c' && s[1]) return checkout(s[1], s[2]);
    if (s[0] === 'invoice' && s[1]) return invoicePage(decodeURIComponent(s[1]));
    if (s[0] === 'shop' && s[1]) return shopPage(decodeURIComponent(s[1]));
    if (s[0] === 'receipt' && s[1]) return receiptPage(decodeURIComponent(s[1]));
    if (s[0] === 'team' && s[1]) return teamAcceptPage(decodeURIComponent(s[1]));
    if (s[0] === 'admin') { if (!localStorage.getItem('atok')) return adminLogin(); return admin(ADMIN_MENU.some(x => x[0] === s[1]) ? s[1] : 'p'); }
    if (s[0] === 'admin-tools') { KP_LOC.hash = '#/admin-tools3'; return; }
    if (s[0] === 'tools') { KP_LOC.hash = '#/tools3'; return; }
    const NEED_PARAM = ['promo', 'catalog', 'recurring', 'dshop', 'dproduct', 'delivery', 'track', 'thanks', 'course', 'event', 'donate', 'book', 'cod', 'emi', 'waorder', 'fbpay', 'pricealert', 'pay', 'trust', 'subscribe', 'manage-sub', 'sandbox-pay'];
    if (NEED_PARAM.includes(s[0]) && !s[1]) { setTitle('পেজ পাওয়া যায়নি', 'Page not found'); page(notFoundCard('পেজটি পাওয়া যায়নি', 'Page not found', t('এই লিংকে দরকারি তথ্য নেই। পুরো লিংকটি আবার কপি করে খুলুন।', 'This link is missing its required part. Copy the full link and open it again.'))); return; }
    const USER_MOD = ['features', 'tools3', 'growth', 'digital', 'insights', 'sixth', 'premium', 'premium2', 'page-builder', 'queues', 'subscriptions', 'diff', 'import', 'commerce-suite', 'commerce-os', 'limit-intelligence', 'webhooks', 'api-keys', 'security', 'disputes', 'splits', 'escrow', 'accounting', 'pos', 'dunning', 'trust-settings', 'priority-support', 'routing', 'sdk', 'risk', 'failover', 'repeat', 'dynamic-qr', 'credit-score', 'biometric', 'offline-pos', 'inventory', 'ai-support', 'protection', 'stores-report','v7','v7-telegram','v7-report','v7-fraud','v7-countdown','v7-leaderboard','v7-guide','status-v7','admin-map'];
    const ADMIN_MOD = ['admin-features', 'admin-tools3', 'admin-growth', 'admin-digital', 'admin-insights', 'admin-sixth'];
    if (USER_MOD.includes(s[0]) && !tok) { const ADM_EQ = { growth: 'admin-growth', features: 'admin-features', tools3: 'admin-tools3', digital: 'admin-digital', insights: 'admin-insights', sixth: 'admin-sixth' }; if (localStorage.getItem('atok') && ADM_EQ[s[0]]) { KP_LOC.hash = '#/' + ADM_EQ[s[0]]; return; } KP_LOC.hash = '#/login'; return; }
    if (ADMIN_MOD.includes(s[0]) && !localStorage.getItem('atok')) { KP_LOC.hash = '#/admin'; return; }
    if (['features', 'admin-features', 'tools3', 'admin-tools3', 'growth', 'admin-growth', 'promo', 'catalog', 'recurring', 'digital', 'admin-digital', 'dshop', 'dproduct', 'delivery', 'blog', 'status', 'insights', 'admin-insights', 'track', 'thanks', 'sixth', 'admin-sixth', 'course', 'event', 'donate', 'book', 'cod', 'emi', 'waorder', 'fbpay', 'pricealert', 'customer', 'stories', 'training', 'regions', 'premium', 'premium2', 'page-builder', 'queues', 'pay', 'subscriptions', 'subscribe', 'manage-sub', 'diff', 'import', 'fee-calculator', 'commerce-suite', 'commerce-os', 'limit-intelligence', 'setup-assistant', 'free-tools', 'design-studio', 'trust-center', 'webhooks', 'api-keys', 'security', 'disputes', 'splits', 'escrow', 'accounting', 'pos', 'dunning', 'trust-settings', 'trust', 'priority-support', 'routing', 'sdk', 'sandbox-pay', 'risk', 'failover', 'repeat', 'dynamic-qr', 'credit-score', 'biometric', 'offline-pos', 'inventory', 'ai-support', 'protection', 'stores-report','v7','v7-telegram','v7-report','v7-fraud','v7-countdown','v7-leaderboard','v7-guide','status-v7','admin-map'].includes(s[0])) { document.body.classList.toggle('dark', localStorage.getItem('theme') === 'dark'); return; } /* module routers handle */
    setTitle('পেজ পাওয়া যায়নি', 'Page not found'); page(notFoundCard('পেজটি পাওয়া যায়নি', 'Page not found', t('এই ঠিকানায় কোনো পেজ নেই: ', 'There is no page at this address: ') + (location.pathname && location.pathname !== '/' ? location.pathname : '/' + h)));
  } catch (x) { page(`<main class="wrap"><div class="card">${err(x.message)}</div></main>`); }
}
document.addEventListener('click', e => {
  const lm = e.target.closest('[data-lang-menu]');
  if (lm) { const p = lm.parentElement.querySelector('.lang-menu-panel'); const show = p.hidden;
    document.querySelectorAll('.lang-menu-panel').forEach(x => { x.hidden = true; });
    document.querySelectorAll('[data-lang-menu]').forEach(x => x.setAttribute('aria-expanded', 'false'));
    p.hidden = !show; lm.setAttribute('aria-expanded', show ? 'true' : 'false'); return; }
  if (!e.target.closest('.lang-menu')) document.querySelectorAll('.lang-menu-panel').forEach(x => { x.hidden = true; });
  const th = e.target.closest('[data-theme-toggle]'); if (th) { const dark = localStorage.getItem('theme') !== 'dark'; localStorage.setItem('theme', dark ? 'dark' : 'light'); document.body.classList.toggle('dark', dark); th.innerHTML = ic(dark ? 'sun' : 'moon', 17); return; }
  const l = e.target.closest('[data-lang]'); if (l) { LANG = l.dataset.lang; localStorage.setItem('lang', LANG); route(); return; }
  const cm = e.target.closest('[data-copy-masked]'); if (cm) { toast(t('Key নিরাপত্তার জন্য লুকানো — নতুন key তৈরি করলে একবার দেখাবে, তখন পাশের কপি বোতামে কপি করুন', 'Key is masked for safety — regenerate to see a new key once, then copy it with the copy button')); return; }
  const c = e.target.closest('[data-copy]'); if (c) { copyText(c.dataset.copy); return; }
  const a = e.target.closest('[data-act]'); if (a) { if (a.dataset.act === 'logout') { localStorage.removeItem('tok'); KP_LOC.hash = '#/login'; } if (a.dataset.act === 'alogout') { localStorage.removeItem('atok'); KP_LOC.hash = '#/admin'; route(); } }
});
const ACT_LABELS = { 'sms-received': ['SMS এসেছে', 'SMS received'], 'sms-matched': ['SMS মিলেছে', 'SMS matched'], 'sms-not-matched': ['SMS মেলেনি', 'SMS not matched'], 'sms-paused': ['SMS ফরওয়ার্ডিং বন্ধ (paused)', 'SMS forwarding paused'], 'sms-resumed': ['SMS ফরওয়ার্ডিং চালু', 'SMS forwarding resumed'], 'sms-paused-skip': ['Paused থাকায় SMS বাদ গেছে', 'SMS skipped while paused'], 'payment-paid': ['পেমেন্ট সফল', 'Payment paid'], 'payment-failed': ['পেমেন্ট ব্যর্থ/বাতিল', 'Payment failed/rejected'], 'payment-create': ['পেমেন্ট তৈরি', 'Payment created'], 'mobile-app': ['অ্যাপ থেকে পেমেন্ট লিংক', 'Payment link from app'] };
function actLabel(type) { const x = ACT_LABELS[type]; return x ? t(x[0], x[1]) : String(type || ''); }
/* v3 near-realtime sync: 7s poll, signature বদলালে তবেই refresh (tab hidden / লেখার সময় নয়) */
let rtSig = '', rtBusy = false;
function rtChip(at) { let el = document.getElementById('rt-sync');
  if (!el) { el = document.createElement('div'); el.id = 'rt-sync';
    el.style.cssText = 'position:fixed;right:12px;bottom:12px;z-index:60;background:rgba(15,23,42,.85);color:#e2e8f0;padding:6px 12px;border-radius:999px;font-size:12px;backdrop-filter:blur(8px)';
    document.body.appendChild(el); }
  el.textContent = t('সর্বশেষ sync: ', 'Last synced: ') + new Date(at).toLocaleTimeString(); }
async function rtPoll() {
  const h = KP_LOC.hash.replace(/^#\/?/, ''), sec = h.split('/')[1] || 'overview';
  if (document.hidden || rtBusy || !localStorage.getItem('tok') || !h.startsWith('dashboard')) return;
  if (!['overview', 'links', 'smsdata', 'activity', 'device', 'notifications'].includes(sec)) return;
  rtBusy = true;
  try { const r = await api('/api/realtime'); rtChip(r.syncedAt || Date.now());
    if (rtSig && r.signature !== rtSig) {
      const ae = document.activeElement;
      const typing = ae && /INPUT|TEXTAREA|SELECT/.test(ae.tagName) && String(ae.value || '').length;
      if (!typing) { const y = window.scrollY;
        const keep = {}; ['pay-q', 'pay-status', 'pay-method', 'pay-from', 'pay-to'].forEach(id => { const e = document.getElementById(id); if (e) keep[id] = e.value; });
        await dashboard(sec);
        Object.entries(keep).forEach(([id, v]) => { const e = document.getElementById(id); if (e && v) { e.value = v; e.dispatchEvent(new Event('input')); } });
        window.scrollTo(0, y); }
    }
    rtSig = r.signature;
  } catch (e) { /* পরের poll-এ আবার */ }
  rtBusy = false;
}
setInterval(rtPoll, 7000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) rtPoll(); });
window.addEventListener('hashchange', () => { rtSig = ''; setTimeout(rtPoll, 600); });
window.addEventListener('hashchange', route); window.addEventListener('resize', () => { if (window.CZ) CZ.fitThumbs(); }); route();
api('/api/config').then(cfg => { if (cfg && cfg.site && cfg.site !== SITE) { const old = SITE; SITE = String(cfg.site); document.title = document.title.split(old).join(SITE); document.querySelectorAll('header .brand').forEach(a => { if (a.lastChild && a.lastChild.nodeType === 3) a.lastChild.textContent = SITE; }); } }).catch(() => {});
})();
