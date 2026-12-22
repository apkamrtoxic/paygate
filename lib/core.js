'use strict';
const crypto = require('crypto');
const R = require('./redis');
const { parseSms, last10 } = require('./sms');
const ENV = process.env;
const SECRET = () => { if (ENV.SESSION_SECRET) return ENV.SESSION_SECRET; if (ENV.LOCAL_TEST === '1') return 'local-test-only-secret'; const e = new Error('SESSION_SECRET is not set on the server. Set it in Vercel Environment Variables, then redeploy.'); e.http = 503; e.code = 'SESSION_SECRET_MISSING'; e.bn = 'সার্ভারে SESSION_SECRET সেট করা হয়নি। Vercel Environment Variables-এ বসিয়ে আবার deploy করুন।'; throw e; };
const SITE = () => ENV.SITE_NAME || 'MyPay';

class HttpError extends Error { constructor(http, msg, bn) { super(msg); this.http = http; this.bn = bn || msg; } }
const fail = (c, en, bn) => { throw new HttpError(c, en, bn); };
const rand = n => crypto.randomBytes(n).toString('hex');
const b64u = b => Buffer.from(b).toString('base64url');
const hmac = s => crypto.createHmac('sha256', SECRET()).update(s).digest('base64url');
function sign(payload, ttlSec) { const p = b64u(JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + ttlSec })); return p + '.' + hmac(p); }
function verify(tok) {
  if (!tok || !tok.includes('.')) return null; const [p, s] = tok.split('.');
  const good = hmac(p); if (s.length !== good.length || !crypto.timingSafeEqual(Buffer.from(s), Buffer.from(good))) return null;
  try { const o = JSON.parse(Buffer.from(p, 'base64url').toString()); return o.exp > Date.now() / 1000 ? o : null; } catch { return null; }
}
function hashPass(p) { const salt = rand(8); return salt + ':' + crypto.scryptSync(p, salt, 32).toString('hex'); }
function checkPass(p, h) { const [salt, hex] = String(h).split(':'); if (!salt || !hex) return false; const a = crypto.scryptSync(p, salt, 32); const b = Buffer.from(hex, 'hex'); return a.length === b.length && crypto.timingSafeEqual(a, b); }
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const sha = v => crypto.createHash('sha256').update(String(v)).digest('hex');
const parseJ = (v, d) => { try { const x = JSON.parse(v || ''); return x == null ? d : x; } catch { return d; } };
const WALLET_KEYS = ['bkash', 'nagad', 'rocket', 'upay', 'tap', 'okwallet'];
const PLANS = { trial: { name: 'Free Trial', days: 3, links: 100000, devices: 2 }, starter: { name: 'Starter', price: 499, links: 100, devices: 1 }, pro: { name: 'Pro', price: 999, links: 100000, devices: 5 }, business: { name: 'Business', price: 1499, links: 100000, devices: 10 } };
function planState(us) {
  const now = Date.now();
  const trialEnds = Number(us.trialEnds || 0) || (Number(us.created || now) + 3 * 864e5);
  const plan = us.plan || ''; const planExpires = Number(us.planExpires || 0);
  if (plan && PLANS[plan] && planExpires > now) return { plan, label: PLANS[plan].name, active: true, trial: false, expires: planExpires, trialEnds, links: PLANS[plan].links, devices: PLANS[plan].devices };
  if (now < trialEnds) return { plan: 'trial', label: 'Free Trial', active: true, trial: true, expires: trialEnds, trialEnds, links: PLANS.trial.links, devices: PLANS.trial.devices };
  return { plan: plan || 'none', label: plan ? PLANS[plan].name : 'No plan', active: false, trial: false, expires: planExpires || trialEnds, trialEnds, links: 0, devices: 0 };
}
// ইমেইল provider (Resend অথবা SMTP) সেট থাকলেই OTP যাচাই চালু; না থাকলে বন্ধ।
// EMAIL_VERIFICATION=on দিলে জোর করে চালু, =off দিলে provider থাকলেও বন্ধ।
const emailProviderSet = () => !!((ENV.RESEND_API_KEY && ENV.EMAIL_FROM) || (ENV.SMTP_HOST && (ENV.SMTP_FROM || ENV.EMAIL_FROM)));
const emailVerificationOn = () => { const v = String(ENV.EMAIL_VERIFICATION || '').trim().toLowerCase(); if (['off', '0', 'false', 'no'].includes(v)) return false; if (['on', '1', 'true', 'yes'].includes(v)) return true; return emailProviderSet(); };
const isVerified = us => !emailVerificationOn() || us.verified === '1' || us.verified === 1 || (!('verified' in us) && !!us.apiKey); // যাচাই বন্ধ থাকলে সবাই verified; পুরনো ইউজার migration
async function audit(action, detail) { try { await R.lpush('admin:audit', JSON.stringify({ action, detail: String(detail || '').slice(0, 200), at: Date.now() })); await R.ltrim('admin:audit', 0, 99); } catch { /* ignore */ } }
const addrOf = v => { const m = /<([^>]+)>/.exec(String(v || '')); return (m ? m[1] : String(v || '')).trim(); };
function sendSmtp(to, subject, text) {
  // হালকা SMTP client (কোনো dependency ছাড়া): SMTP_HOST, SMTP_PORT (465=SSL, 587=STARTTLS), SMTP_USER, SMTP_PASS, SMTP_FROM/EMAIL_FROM
  return new Promise(resolve => {
    const net = require('net'), tls = require('tls');
    const host = ENV.SMTP_HOST, port = Number(ENV.SMTP_PORT || 587), from = ENV.SMTP_FROM || ENV.EMAIL_FROM;
    let sock, buf = '', step = 0, done = false;
    const finish = ok => { if (done) return; done = true; try { sock && sock.end(); } catch { /* ignore */ } resolve(ok); };
    const timer = setTimeout(() => finish(false), 9000);
    const send = line => sock.write(line + '\r\n');
    const cmds = [];
    if (ENV.SMTP_USER) cmds.push('AUTH LOGIN', Buffer.from(String(ENV.SMTP_USER)).toString('base64'), Buffer.from(String(ENV.SMTP_PASS || '')).toString('base64'));
    cmds.push('MAIL FROM:<' + addrOf(from) + '>', 'RCPT TO:<' + addrOf(to) + '>', 'DATA',
      'From: ' + from + '\r\nTo: ' + to + '\r\nSubject: ' + subject + '\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n' + String(text).replace(/\n\./g, '\n..') + '\r\n.');
    const onData = chunk => {
      buf += chunk.toString();
      let i; while ((i = buf.indexOf('\r\n')) > -1) {
        const line = buf.slice(0, i); buf = buf.slice(i + 2);
        if (/^\d{3}-/.test(line)) continue; // multiline reply-এর মাঝের লাইন
        const code = Number(line.slice(0, 3));
        if (code >= 400) { clearTimeout(timer); return finish(false); }
        if (step === 0) { step = 1; send('EHLO ' + SITE().replace(/[^A-Za-z0-9.-]/g, '')); }
        else if (step === 1 && port !== 465 && ENV.SMTP_SECURE !== '1' && ENV.SMTP_STARTTLS !== 'off') {
          step = 2; send('STARTTLS');
        } else if (step === 2) {
          step = 3;
          const plain = sock; plain.removeListener('data', onData);
          sock = tls.connect({ socket: plain, servername: host }, () => { sock.on('data', onData); send('EHLO ' + SITE().replace(/[^A-Za-z0-9.-]/g, '')); });
          sock.on('error', () => { clearTimeout(timer); finish(false); });
        } else if (cmds.length) send(cmds.shift());
        else { clearTimeout(timer); send('QUIT'); return finish(true); }
      }
    };
    sock = (port === 465 || ENV.SMTP_SECURE === '1')
      ? tls.connect({ host, port, servername: host })
      : net.connect({ host, port });
    sock.on('data', onData);
    sock.on('error', () => { clearTimeout(timer); finish(false); });
  });
}
async function sendEmail(to, subject, text) {
  if (ENV.RESEND_API_KEY && ENV.EMAIL_FROM) {
    try { const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: 'Bearer ' + ENV.RESEND_API_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ from: ENV.EMAIL_FROM, to: [to], subject, text }) }); if (r.ok) return true; } catch { /* SMTP চেষ্টা হবে */ }
  }
  if (ENV.SMTP_HOST && (ENV.SMTP_FROM || ENV.EMAIL_FROM)) return sendSmtp(to, subject, text);
  return false; // provider না থাকলে OTP যাচাই বন্ধ থাকে; reset token admin panel-এ দেখা যাবে (fallback)
}
function totpOk(secret, code) {
  code = String(code || '').replace(/\D/g, ''); if (!/^[0-9]{6}$/.test(code)) return false;
  const b32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = '';
  for (const ch of String(secret).toUpperCase().replace(/[^A-Z2-7]/g, '')) bits += b32.indexOf(ch).toString(2).padStart(5, '0');
  const key = Buffer.from((bits.match(/.{8}/g) || []).map(b => parseInt(b, 2)));
  for (const w of [-1, 0, 1]) {
    const ctr = Buffer.alloc(8); ctr.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000) + w));
    const h = crypto.createHmac('sha1', key).update(ctr).digest(); const o = h[h.length - 1] & 15;
    const val = String(((h.readUInt32BE(o) & 0x7fffffff) % 1000000)).padStart(6, '0');
    if (same(val, code)) return true;
  }
  return false;
}
let QRGEN = null; try { QRGEN = require('./qrcode-generator'); } catch { QRGEN = null; }
function qrSvg(payload) {
  if (!QRGEN || !payload) return '';
  try {
    const qr = QRGEN(0, 'M'); qr.addData(String(payload)); qr.make();
    const n = qr.getModuleCount(), cell = 8, quiet = 2, size = (n + quiet * 2) * cell; let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += 'M' + (c + quiet) * cell + ' ' + (r + quiet) * cell + 'h' + cell + 'v' + cell + 'h-' + cell + 'z';
    return 'data:image/svg+xml;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="' + size + '" height="' + size + '" viewBox="0 0 ' + size + ' ' + size + '"><rect width="100%" height="100%" fill="#fff"/><path d="' + d + '" fill="#111"/></svg>').toString('base64');
  } catch { return ''; }
}
async function merchantMethods(uid) {
  const us = await R.hgetall('user:' + uid) || {};
  const wallets = parseJ(us.wallets, {});
  const ms = await methodsAll();
  return ms.filter(m => m.enabled === '1').map(m => {
    const w = wallets[m.key] || {};
    const number = String(w.number || m.number || '').trim();
    const configured = !!(number || m.qr);
    return { ...pubMethod(m), number, mtype: w.type || m.mtype, configured, merchantQr: !!m.qr };
  });
}
async function apiKeyUid(key) {
  key = String(key || '').trim(); if (key.length < 10) return null;
  let uid = await R.get('apikeyhash:' + sha(key));
  if (uid) return uid;
  uid = await R.get('apikey:' + key); // legacy plaintext key — migrate to hashed
  if (uid) {
    const us = await R.hgetall('user:' + uid);
    if (us && isVerified(us)) { await R.set('apikeyhash:' + sha(key), uid); await R.hset('user:' + uid, { apiKeyHash: sha(key), apiKeyLast4: key.slice(-4), apiKey: '' }); await R.del('apikey:' + key); }
    return uid;
  }
  return null;
}
async function issueApiKey(uid) {
  const us = await R.hgetall('user:' + uid) || {};
  if (us.apiKeyHash) await R.del('apikeyhash:' + us.apiKeyHash);
  if (us.apiKey) await R.del('apikey:' + us.apiKey);
  const key = 'ak_' + rand(20);
  await R.set('apikeyhash:' + sha(key), uid);
  await R.hset('user:' + uid, { apiKeyHash: sha(key), apiKeyLast4: key.slice(-4), apiKey: '', apiKeyRevoked: '' });
  return key;
}

// ---------- ডিফল্ট মাধ্যম ----------
const DEFAULTS = [
  ['bkash', 'bKash', '#E2136E', 1, 'png'], ['nagad', 'Nagad', '#F6921E', 1, 'png'], ['rocket', 'Rocket', '#8C3494', 1, 'png'],
  ['upay', 'Upay', '#FDB913', 1, 'png'], ['tap', 'Tap', '#00A859', 1, 'png'], ['okwallet', 'OK Wallet', '#E31E24', 1, 'png'],
  ['mcash', 'mCash', '#00843D', 0, 'svg'], ['surecash', 'SureCash', '#E4002B', 0, 'svg'], ['ucash', 'UCash', '#0057A8', 0, 'svg'],
  ['mycash', 'MyCash', '#6A1B9A', 0, 'svg'], ['ipay', 'iPay', '#00A3E0', 0, 'svg'], ['bank', 'Bank Transfer', '#334155', 0, 'svg']
];
function defSteps(key, l) {
  const man = ['mcash', 'surecash', 'ucash', 'mycash', 'ipay', 'bank'].includes(key);
  if (l === 'en') return (man ? ['In your {name} app choose "Send Money".', '{number} Send ৳{amount} to this number.']
    : ['Open your {name} app.', '{qr} Download the QR image below. If you are on another phone, you can also scan it directly.', 'In the app, go to "Bangla QR" and upload the downloaded QR image from your gallery.', 'Check that the amount is ৳{amount} and complete the payment.']).join('\n');
  return (man ? ['আপনার {name} অ্যাপে "Send Money" বাছাই করুন।', '{number} এই নম্বরে ৳{amount} পাঠান।']
    : ['আপনার {name} অ্যাপটি খুলুন।', '{qr} নিচের QR ছবিটি ডাউনলোড করুন। অন্য ফোনে থাকলে সরাসরি স্ক্যানও করতে পারেন।', 'অ্যাপে "Bangla QR" অপশনে গিয়ে, গ্যালারি থেকে ডাউনলোড করা QR ছবিটি আপলোড করুন।', 'পরিমাণ ৳{amount} আছে কিনা দেখে পেমেন্ট সম্পন্ন করুন।']).join('\n');
}
async function methodsAll() {
  let keys = await R.smembers('methods');
  if (!keys.length) {
    const cmds = []; DEFAULTS.forEach((d, i) => {
      cmds.push(['HSET', 'method:' + d[0], 'key', d[0], 'name', d[1], 'color', d[2], 'number', '', 'mtype', 'Send Money', 'steps', defSteps(d[0], 'bn'), 'stepsEn', defSteps(d[0], 'en'), 'qr', '', 'logo', 'assets/logos/' + d[0] + '.' + d[4], 'enabled', d[3], 'sort', i]);
      cmds.push(['SADD', 'methods', d[0]]);
    }); await R.pipe(cmds); keys = DEFAULTS.map(d => d[0]);
  }
  return (await R.hgetallMany(keys.map(k => 'method:' + k))).filter(Boolean).sort((a, b) => a.sort - b.sort);
}
const pubMethod = m => ({ key: m.key, name: m.name, color: m.color, number: m.number, mtype: m.mtype, steps: m.steps, stepsEn: m.stepsEn, logo: m.logo, qr: m.qr ? '/api/media/' + m.qr : '', enabled: m.enabled === '1' });

// ---------- পেমেন্ট ----------
const pubPay = p => p && ({ ref: p.ref, amount: Number(p.amount), status: p.status, method: p.method || '', sender: p.sender || '', trx: p.trx || '', via: p.via || '', note: p.note || '', created: Number(p.created), expiresAt: Number(p.expiresAt || (Number(p.created) + 15 * 60000)), paidAt: Number(p.paidAt) || 0, returnUrl: p.returnUrl || '' });
async function webhook(p) {
  if (!p.callback) return;
  const body = JSON.stringify({ event: 'payment.' + p.status, ref: p.ref, amount: Number(p.amount), method: p.method, status: p.status });
  const sig = crypto.createHmac('sha256', ENV.WEBHOOK_SECRET || 'change-me').update(body).digest('hex');
  const ac = new AbortController(); const t = setTimeout(() => ac.abort(), 6000);
  try { await fetch(p.callback, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Signature': sig }, body, signal: ac.signal }); } catch { /* ignore */ } finally { clearTimeout(t); }
}
async function finalize(ref, status, via, trx) {
  const p = await R.hgetall('payment:' + ref); if (!p || p.status !== 'verifying') return false;
  const upd = { status, via, paidAt: Date.now() }; if (trx) upd.trx = trx;
  if (status === 'paid') {   // প্রতিটি সফল পেমেন্টে পরের ডিজাইন (ঘুরে ঘুরে)
    const us = await R.hgetall('user:' + p.uid) || {}; const list = userDesigns(us); const n = await R.incr('rot:' + p.uid);
    upd.design = list[(n - 1) % list.length];
  }
  await R.hset('payment:' + ref, upd); await R.srem('pending', ref); await R.lpush('results', ref); await R.ltrim('results', 0, 49);
  await webhook({ ...p, ...upd }); return true;
}
async function autoMatch() {
  const refs = await R.smembers('pending'); let n = 0;
  for (const ref of refs) {
    const p = await R.hgetall('payment:' + ref); if (!p || p.status !== 'verifying') { await R.srem('pending', ref); continue; }
    const ids = await R.smembers('unmatched:' + p.uid); if (!ids.length) continue;
    const recs = await R.hgetallMany(ids.map(i => 'received:' + i));
    const hit = recs.filter(Boolean).find(r => Math.abs(Number(r.amount) - Number(p.amount)) < 0.01 && (p.trx ? r.trx === p.trx : r.s10 === last10(p.sender)));
    if (!hit) continue;
    if (await finalize(ref, 'paid', 'auto', hit.trx)) { await R.hset('received:' + hit.id, { matched: ref }); await R.srem('unmatched:' + p.uid, hit.id); n++; }
  }
  return n;
}
async function createPayment(uid, amount, note, callback, returnUrl) {
  if (amount === '' || amount === null || amount === undefined) fail(422, 'Amount is required', 'পরিমাণ দেওয়া বাধ্যতামূলক');
  amount = Number(amount);
  if (!isFinite(amount) || amount < 1) fail(422, 'Amount must be at least ৳1', 'পরিমাণ কমপক্ষে ৳১ হতে হবে');
  if (amount > 500000) fail(422, 'Amount cannot be more than ৳500,000', 'পরিমাণ ৳৫,০০,০০০-এর বেশি হতে পারবে না');
  amount = Math.round(amount * 100) / 100;
  const owner = await R.hgetall('user:' + uid) || {};
  if (!isVerified(owner)) fail(403, 'Verify your email first to create payments', 'পেমেন্ট তৈরি করতে আগে ইমেইল যাচাই করুন');
  const ps = planState(owner);
  if (!ps.active) fail(402, 'Your free trial has ended. Choose a plan (Starter/Pro) from Billing to continue creating payment links.', 'আপনার ফ্রি ট্রায়াল শেষ। পেমেন্ট লিংক তৈরি চালিয়ে যেতে Billing থেকে প্ল্যান (Starter/Pro) বাছুন।');
  if (ps.plan === 'starter') {
    const refs = await R.zrange('user:' + uid + ':payments', 0, -1); const pays = (await R.hgetallMany(refs.map(r => 'payment:' + r))).filter(Boolean);
    const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
    if (pays.filter(x => Number(x.created) >= monthStart.getTime()).length >= PLANS.starter.links) fail(402, 'Starter plan limit reached (100 payment links this month). Upgrade to Pro.', 'Starter প্ল্যানের সীমা শেষ (এই মাসে ১০০টি লিংক)। Pro-তে আপগ্রেড করুন।');
  }
  if (callback && !/^https?:\/\//i.test(callback)) callback = '';
  if (returnUrl && !/^https?:\/\//i.test(returnUrl)) returnUrl = '';
  const ref = 'P' + rand(6).toUpperCase();
  await R.hset('payment:' + ref, { ref, uid, amount, status: 'created', method: '', sender: '', trx: '', via: '', note: String(note || '').slice(0, 200), callback: callback || '', returnUrl: returnUrl || '', created: Date.now(), expiresAt: Date.now() + 15 * 60000 });
  await R.zadd('user:' + uid + ':payments', Date.now(), ref); return ref;
}
async function loadPay(ref) {
  const p = await R.hgetall('payment:' + String(ref || '').replace(/[^A-Z0-9]/gi, ''));
  if (!p) fail(404, 'Payment not found', 'পেমেন্ট পাওয়া যায়নি');
  const exp = Number(p.expiresAt || (Number(p.created) + 15 * 60000));
  if (p.status === 'created' && Date.now() > exp) { p.status = 'expired'; p.expiresAt = exp; await R.hset('payment:' + p.ref, { status: 'expired', expiresAt: exp }); }
  return p;
}

// ---------- ডিভাইস ----------
async function deviceByKey(key) {
  key = String(key || '').trim(); if (key.length < 10) return null;
  let id = await R.get('devkeyhash:' + sha(key));
  if (!id) { id = await R.get('devkey:' + key); if (id) { await R.set('devkeyhash:' + sha(key), id); await R.del('devkey:' + key); await R.hset('device:' + id, { apiKeyHash: sha(key), apiKeyLast4: key.slice(-4), apiKey: '' }); } }
  if (!id) return null;
  const d = await R.hgetall('device:' + id); if (!d) return null;
  await R.hset('device:' + id, { lastSeen: Math.floor(Date.now() / 1000) });
  const u = await R.hgetall('user:' + d.uid); d.uname = u ? u.name : ''; return d;
}
const online = d => d.lastSeen && (Date.now() / 1000 - Number(d.lastSeen)) < 600;
async function storeSms(d, message) {
  const r = parseSms(message); if (!r.ok) return { connected: true, ignored: true };
  if (r.trx && (await R.set('rtrx:' + d.uid + ':' + r.trx, '1', 'NX')) === null) return { connected: true, duplicate: true };
  const id = await R.incr('seq:received');
  await R.hset('received:' + id, { id, uid: d.uid, deviceId: d.id, amount: r.amount, sender: r.sender, s10: last10(r.sender), trx: r.trx, matched: '', raw: String(message).slice(0, 600), created: Date.now() });
  await R.sadd('unmatched:' + d.uid, id); await R.lpush('received:all', id); await R.ltrim('received:all', 0, 99);
  return { connected: true, stored: true, matched: await autoMatch() };
}

// ---------- ছবি (QR/লোগো) Redis এ base64 হিসেবে ----------
async function saveImage(dataUrl) {
  const m = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m) fail(422, 'Image must be PNG, JPG or WEBP', 'ছবি PNG/JPG/WEBP হতে হবে');
  if (m[2].length > 2.6e6) fail(413, 'Image is too large (max 1.8 MB)', 'ছবি খুব বড় (সর্বোচ্চ ১.৮ MB)');
  const id = rand(8); await R.hset('media:' + id, { type: m[1], data: m[2] }); return id;
}

// ---------- হ্যান্ডলার ----------
const body = async req => {
  if (req.body !== undefined && req.body !== null) { if (typeof req.body === 'string') { try { return JSON.parse(req.body); } catch { return Object.fromEntries(new URLSearchParams(req.body)); } } return req.body; }
  const chunks = []; for await (const c of req) chunks.push(c); const raw = Buffer.concat(chunks).toString(); if (!raw) return {};
  if ((req.headers['content-type'] || '').includes('json')) { try { return JSON.parse(raw); } catch { return {}; } }
  return Object.fromEntries(new URLSearchParams(raw));
};
const auth = req => { const h = req.headers.authorization || ''; return h.startsWith('Bearer ') ? verify(h.slice(7)) : null; };
const needUser = req => { const a = auth(req); if (!a || !a.u) fail(401, 'Please log in', 'লগইন করুন'); return a.u; };
const needAdmin = req => { const a = auth(req); if (!a || !a.a) fail(401, 'Admin login required', 'অ্যাডমিন লগইন লাগবে'); };
async function throttle(req, name, max) {
  const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim();
  const k = 'rl:' + name + ':' + ip; const n = await R.incr(k); if (n === 1) await R.expire(k, 600);
  if (n > max) fail(429, 'Too many attempts. Try again later.', 'অনেকবার চেষ্টা হয়েছে, একটু পরে আবার চেষ্টা করুন');
}
const DESIGN_RE = /^d([1-9]|10)$/;
const DESIGN_ORDER = ['d1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7', 'd8', 'd9', 'd10'];
// মার্চেন্টের বাছাই করা ডিজাইনের তালিকা (ক্রমানুসারে)। কিছু না থাকলে d3।
function userDesigns(us) {
  const raw = String((us && us.designs) || '').split(',').filter(x => DESIGN_RE.test(x));
  const list = DESIGN_ORDER.filter(d => raw.includes(d));
  if (list.length) return list;
  return [us && DESIGN_RE.test(us.design || '') ? us.design : 'd3'];
}
const origin = req => ENV.FRONTEND_URL ? ENV.FRONTEND_URL.replace(/\/$/, '') : 'https://' + req.headers.host;

async function route(req) {
  const u = new URL(req.url, 'http://x');
  const q = Object.fromEntries(u.searchParams);
  // Vercel rewrite (/api/:path* -> /api/index?__path=:path*) পথ query-তে পাঠায়;
  // সরাসরি /api/... অনুরোধে পথ pathname-এ থাকে। দুটোই চলবে (local dev সহ)।
  const rawPath = q.__path !== undefined ? String(q.__path) : u.pathname.replace(/^\/api\/?/, '');
  delete q.__path;
  const seg = rawPath.replace(/^\/+|\/+$/g, '').split('/').filter(Boolean).map(s => { try { return decodeURIComponent(s); } catch { return s; } }).map(s => s.replace(/\.php$/, ''));
  const m = req.method; const a0 = seg[0] || '', a1 = seg[1] || '';
  const B = (m === 'POST' || m === 'PUT') ? await body(req) : {};

  if (a0 === 'health' && m === 'GET') return { body: { ok: true, site: SITE(), databaseConfigured: R.configured() || ENV.LOCAL_TEST === '1', adminPasswordSet: !!ENV.ADMIN_PASSWORD, emailProviderSet: emailProviderSet(), emailVerification: emailVerificationOn(), totpSet: !!ENV.ADMIN_TOTP_SECRET } };
  if (a0 === 'contact' && m === 'POST') {
    await throttle(req, 'contact', 10);
    const name = String(B.name || '').trim().slice(0, 100), email = String(B.email || '').trim().toLowerCase(), msg = String(B.message || '').trim().slice(0, 2000);
    if (!name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || msg.length < 5) fail(422, 'Enter your name, a valid email and a message', 'নাম, সঠিক ইমেইল ও বার্তা দিন');
    const id = await R.incr('seq:contact');
    await R.hset('contact:' + id, { id, name, email, subject: String(B.subject || '').slice(0, 150), message: msg, created: Date.now() });
    await R.lpush('contacts:all', id); await R.ltrim('contacts:all', 0, 199);
    return { body: { ok: true } };
  }
  // --- SMS webhook (pairing code / device key দিয়ে) ---
  if (a0 === 'sms' && a1 === 'webhook' && m === 'POST') {
    let d = await deviceByKey(req.headers['x-device-key'] || B.key || '');
    if (!d && B.pairingCode) { const did = await R.get('pair:' + String(B.pairingCode).replace(/\D/g, '')); if (did) { d = await R.hgetall('device:' + did); if (d) { const u = await R.hgetall('user:' + d.uid); d.uname = u ? u.name : ''; } } }
    if (!d) fail(401, 'Invalid device key or pairing code', 'ডিভাইস key বা pairing code সঠিক নয়');
    const owner = await R.hgetall('user:' + d.uid) || {};
    const allowed = parseJ(owner.smsNumbers, []).map(x => String(x).replace(/\D/g, '').slice(-10)).filter(Boolean);
    const from = String(B.from || B.senderNumber || '').replace(/\D/g, '').slice(-10);
    if (allowed.length && from && !allowed.includes(from)) return { body: { connected: true, ignored: true, reason: 'sender number not in merchant SMS list' } };
    return { body: await storeSms(d, B.message || B.text || B.body || '') };
  }
  // --- ডিভাইস (SMS অ্যাপ) ---
  if (a0 === 'device_connect') {
    const d = await deviceByKey(req.headers['x-device-key'] || B.key || q.key);
    if (!d) fail(401, 'Invalid API key', 'API key সঠিক নয়');
    return { body: { connected: true, device: d.name, account: d.uname, site: SITE() } };
  }
  if (a0 === 'device_sms') {
    const d = await deviceByKey(req.headers['x-device-key'] || B.key || q.key);
    if (!d) fail(401, 'Invalid API key', 'API key সঠিক নয়');
    return { body: await storeSms(d, B.message || B.text || B.body || '') };
  }
  // --- মার্চেন্ট API (X-API-Key) ---
  if (a0 === 'create' && m === 'POST') {
    const uid = await apiKeyUid(req.headers['x-api-key'] || ''); if (!uid) fail(401, 'Invalid API key', 'API key সঠিক নয়');
    const ref = await createPayment(uid, B.amount, B.note, B.callback_url, B.return_url);
    return { body: { ref, status: 'created', checkout_url: origin(req) + '/app.html#/c/' + ref } };
  }
  if (a0 === 'status') {
    const key = req.headers['x-api-key']; const p = await loadPay(q.ref);
    if (key) { const uid = await apiKeyUid(key); if (!uid) fail(401, 'Invalid API key', 'API key সঠিক নয়'); if (String(uid) !== String(p.uid)) fail(404, 'Payment not found', 'পেমেন্ট পাওয়া যায়নি'); return { body: pubPay(p) }; }
    return { body: { status: p.status } };
  }
  // --- গ্রাহকের চেকআউট (লগইন ছাড়া) ---
  if (a0 === 'methods' && m === 'GET') {
    if (q.ref) { const p0 = await loadPay(q.ref); return { body: { methods: await merchantMethods(p0.uid), site: SITE() } }; }
    return { body: { methods: (await methodsAll()).filter(x => x.enabled === '1').map(x => ({ ...pubMethod(x), configured: !!(x.number || x.qr) })), site: SITE() } };
  }
  if (a0 === 'payment' && m === 'GET') {
    const p = await loadPay(q.ref); const us = await R.hgetall('user:' + p.uid) || {};
    const mms = await merchantMethods(p.uid);
    const sel = mms.find(x => x.key === p.method);
    const payload = sel && sel.number ? (sel.name + ' ' + sel.number.replace(/\D/g, '') + ' Amount ' + Number(p.amount).toFixed(2) + ' BDT Ref ' + p.ref) : '';
    return { body: { ...pubPay(p), design: DESIGN_RE.test(p.design || '') ? p.design : userDesigns(us)[0], merchant: us.businessName || us.name || '', methods: mms, qrPayload: payload, qrSvg: sel && !sel.qr ? qrSvg(payload) : '' } };
  }
  if (a0 === 'payment' && a1 === 'cancel' && m === 'POST') {
    const p = await loadPay(B.ref); if (p.status !== 'created') fail(409, 'This payment cannot be cancelled now', 'এই পেমেন্ট এখন বাতিল করা যাবে না');
    await R.hset('payment:' + p.ref, { status: 'cancelled' }); return { body: { ok: true, status: 'cancelled' } };
  }
  if (a0 === 'payment' && a1 === 'method' && m === 'POST') {
    const p = await loadPay(B.ref); if (p.status !== 'created') fail(409, 'Payment already submitted', 'পেমেন্ট ইতিমধ্যে জমা হয়েছে');
    if (p.status === 'expired') fail(410, 'This payment link has expired (15 minutes). Ask the merchant for a new link.', 'এই পেমেন্ট লিংকের মেয়াদ শেষ (১৫ মিনিট)। মার্চেন্টের কাছে নতুন লিংক চান।');
    const me = (await merchantMethods(p.uid)).find(x => x.key === B.method); if (!me) fail(422, 'Choose a payment method', 'একটি পেমেন্ট মাধ্যম বাছাই করুন');
    if (!me.configured) fail(422, me.name + ' is not set up by this merchant yet. Please choose another method or contact the merchant. (Merchant: add your ' + me.name + ' number in Dashboard > Settings > Wallet numbers.)', 'এই মার্চেন্ট এখনো ' + me.name + ' সেট করেননি। অন্য মাধ্যম বাছুন অথবা মার্চেন্টের সাথে যোগাযোগ করুন। (মার্চেন্ট: ড্যাশবোর্ড > সেটিংস > ওয়ালেট নম্বরে আপনার ' + me.name + ' নম্বর বসান।)');
    await R.hset('payment:' + p.ref, { method: me.key }); return { body: { ok: true } };
  }
  if (a0 === 'payment' && a1 === 'submit' && m === 'POST') {
    const p = await loadPay(B.ref); if (p.status === 'expired') fail(410, 'This payment link has expired. Ask the merchant for a new link.', 'এই পেমেন্ট লিংকের মেয়াদ শেষ। মার্চেন্টের কাছে নতুন লিংক চান।'); if (p.status !== 'created' || !p.method) fail(409, 'Payment cannot be submitted. Choose a method first.', 'পেমেন্ট জমা দেওয়া যাবে না। আগে মাধ্যম বাছাই করুন।');
    const snd = String(B.sender || '').replace(/\D/g, ''); const trx = String(B.trx || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    if (snd.length < 10) fail(422, 'Enter the number you sent the money from correctly', 'যে নম্বর থেকে টাকা পাঠিয়েছেন সেটি সঠিকভাবে দিন');
    if (trx && !/^[A-Z0-9]{6,20}$/.test(trx)) fail(422, 'Transaction ID is not valid (leave it blank if you do not know it)', 'Transaction ID সঠিক নয় (না জানলে ঘরটি ফাঁকা রাখুন)');
    await R.hset('payment:' + p.ref, { sender: snd, trx, status: 'verifying' }); await R.sadd('pending', p.ref); await autoMatch();
    return { body: { status: (await R.hget('payment:' + p.ref, 'status')) } };
  }
  if (a0 === 'payment' && a1 === 'retry' && m === 'POST') {
    const p = await loadPay(B.ref); if (p.status !== 'failed') fail(409, 'Not failed', 'ব্যর্থ নয়');
    await R.hset('payment:' + p.ref, { status: 'created', method: '', sender: '', trx: '', via: '' }); return { body: { ok: true } };
  }
  if (a0 === 'media' && m === 'GET') {
    const md = await R.hgetall('media:' + a1.replace(/[^a-f0-9]/g, '')); if (!md) fail(404, 'Not found', 'পাওয়া যায়নি');
    return { raw: Buffer.from(md.data, 'base64'), type: md.type };
  }
  // --- রেজিস্টার/লগইন ---
  if (a0 === 'register' && m === 'POST') {
    await throttle(req, 'reg', 15);
    const name = String(B.name || '').trim().slice(0, 100), email = String(B.email || '').trim().toLowerCase(), pass = String(B.pass || ''), phone = String(B.phone || '').replace(/[^0-9+]/g, '').slice(0, 15);
    if (!name) fail(422, 'Enter your name', 'আপনার নাম দিন');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fail(422, 'Enter a valid email', 'সঠিক ইমেইল দিন');
    if (phone.replace(/\D/g, '').length < 10) fail(422, 'Enter your mobile number (01XXXXXXXXX)', 'আপনার মোবাইল নম্বর দিন (01XXXXXXXXX)');
    if (pass.length < 8) fail(422, 'Password must be at least 8 characters', 'পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে');
    if (B.pass2 !== undefined && String(B.pass2) !== pass) fail(422, 'Passwords do not match', 'দুটি পাসওয়ার্ড মিলছে না');
    if (!(B.terms === true || B.terms === 'on' || B.terms === 'true' || B.terms === '1')) fail(422, 'Please accept the Terms and Privacy Policy', 'শর্তাবলি ও গোপনীয়তা নীতি মেনে নিন');
    const id = await R.incr('seq:user');
    if ((await R.set('email:' + email, id, 'NX')) === null) fail(409, 'This email already exists. Log in instead.', 'এই ইমেইল আগে থেকেই আছে। লগইন করুন।');
    const base = { id, name, email, phone, pass: hashPass(pass), created: Date.now(), trialEnds: Date.now() + 3 * 864e5, plan: '', planExpires: '', wallets: '{}', smsNumbers: '[]', businessName: '', paymentLink: '' };
    if (!emailVerificationOn()) {
      // SMTP/Resend সেট নেই: OTP ছাড়াই অ্যাকাউন্ট চালু, সরাসরি dashboard + API key
      await R.hset('user:' + id, { ...base, verified: '1', verifyHash: '', verifyExp: '' });
      await R.sadd('users:all', id);
      const apiKey = await issueApiKey(id);
      return { body: { ok: true, needsVerification: false, emailVerification: false, email, token: sign({ u: String(id) }, 30 * 86400), user: { name, email }, apiKey, apiKeyNote: 'Save this API key now. It is shown only once.' } };
    }
    const code = String(crypto.randomInt(100000, 1000000));
    await R.hset('user:' + id, { ...base, verified: '', verifyHash: sha(code), verifyExp: Date.now() + 10 * 60000 });
    await R.sadd('users:all', id);
    const sent = await sendEmail(email, SITE() + ' verification code', 'Your ' + SITE() + ' verification code is ' + code + ' (valid 10 minutes).');
    if (!sent) { await R.set('admincode:' + email, code, 'EX', 600); }
    return { body: { ok: true, needsVerification: true, emailVerification: true, email, emailSent: sent, message: sent ? 'Verification code sent to your email' : 'The verification code could not be emailed. Ask the site admin for your code (the Admin panel shows it).', ...(ENV.LOCAL_TEST === '1' ? { devCode: code } : {}) } };
  }
  if (a0 === 'verify' && m === 'POST') {
    await throttle(req, 'verify', 20);
    const email = String(B.email || '').trim().toLowerCase(), code = String(B.code || '').replace(/\D/g, '');
    const id = await R.get('email:' + email); const us = id ? await R.hgetall('user:' + id) : null;
    if (!us) fail(404, 'Account not found. Register first.', 'অ্যাকাউন্ট পাওয়া যায়নি। আগে রেজিস্টার করুন।');
    if (isVerified(us)) {
      let apiKey = '';
      if (!us.apiKeyHash && !us.apiKey && us.apiKeyRevoked !== '1') { await R.hset('user:' + id, { verified: '1', verifyHash: '', verifyExp: '' }); await R.del('admincode:' + email); apiKey = await issueApiKey(id); }
      return { body: { token: sign({ u: String(id) }, 30 * 86400), user: { name: us.name, email: us.email }, ...(apiKey ? { apiKey, apiKeyNote: 'Save this API key now. It is shown only once.' } : {}) } };
    }
    if (!us.verifyHash || Date.now() > Number(us.verifyExp || 0)) fail(410, 'Verification code expired. Request a new code.', 'যাচাই কোডের মেয়াদ শেষ। নতুন কোড নিন।');
    if (!same(sha(code), us.verifyHash)) fail(401, 'Wrong verification code', 'যাচাই কোড ভুল');
    await R.hset('user:' + id, { verified: '1', verifyHash: '', verifyExp: '' }); await R.del('admincode:' + email);
    const apiKey = await issueApiKey(id);
    return { body: { token: sign({ u: String(id) }, 30 * 86400), user: { name: us.name, email: us.email }, apiKey, apiKeyNote: 'Save this API key now. It is shown only once.' } };
  }
  if (a0 === 'resend-code' && m === 'POST') {
    await throttle(req, 'resend', 6);
    const email = String(B.email || '').trim().toLowerCase();
    const id = await R.get('email:' + email); const us = id ? await R.hgetall('user:' + id) : null;
    if (!us) fail(404, 'Account not found', 'অ্যাকাউন্ট পাওয়া যায়নি');
    if (!emailVerificationOn()) return { body: { ok: true, needsVerification: false, emailVerification: false, message: 'Email verification is off. Log in directly.', message_bn: 'ইমেইল যাচাই বন্ধ আছে। সরাসরি লগইন করুন।' } };
    if (isVerified(us)) fail(409, 'Email already verified. Log in.', 'ইমেইল আগেই যাচাই হয়েছে। লগইন করুন।');
    const code = String(crypto.randomInt(100000, 1000000));
    await R.hset('user:' + id, { verifyHash: sha(code), verifyExp: Date.now() + 10 * 60000 });
    const sent = await sendEmail(email, SITE() + ' verification code', 'Your ' + SITE() + ' verification code is ' + code + ' (valid 10 minutes).');
    if (!sent) await R.set('admincode:' + email, code, 'EX', 600);
    return { body: { ok: true, emailSent: sent, ...(ENV.LOCAL_TEST === '1' ? { devCode: code } : {}) } };
  }
  if (a0 === 'forgot' && m === 'POST') {
    await throttle(req, 'forgot', 8);
    const email = String(B.email || '').trim().toLowerCase();
    const id = await R.get('email:' + email); const us = id ? await R.hgetall('user:' + id) : null;
    let devToken = '';
    if (us) {
      const tok = rand(24); devToken = tok;
      await R.hset('user:' + id, { resetHash: sha(tok), resetExp: Date.now() + 3600000 });
      const link = origin(req) + '/app.html#/reset/' + tok + '?email=' + encodeURIComponent(email);
      const sent = await sendEmail(email, SITE() + ' password reset', 'Reset your ' + SITE() + ' password (valid 1 hour): ' + link);
      if (!sent) await R.set('adminreset:' + email, tok, 'EX', 3600);
    }
    return { body: emailProviderSet()
      ? { ok: true, message: 'If this email has an account, a password reset link has been sent to it. Check your inbox and spam folder.', message_bn: 'এই ইমেইলে অ্যাকাউন্ট থাকলে পাসওয়ার্ড রিসেট লিংক পাঠানো হয়েছে। ইনবক্স ও স্প্যাম ফোল্ডার দেখুন।', ...(ENV.LOCAL_TEST === '1' && devToken ? { devToken } : {}) }
      : { ok: true, message: 'Email sending is not set up on this site yet. If this email has an account, ask the site admin for your password reset link (the Admin panel shows it, valid for 1 hour).', message_bn: 'এই সাইটে এখনো ইমেইল পাঠানোর ব্যবস্থা নেই। এই ইমেইলে অ্যাকাউন্ট থাকলে সাইট অ্যাডমিনের কাছে পাসওয়ার্ড রিসেট লিংক চান (অ্যাডমিন প্যানেলে দেখা যাবে, মেয়াদ ১ ঘণ্টা)।', ...(ENV.LOCAL_TEST === '1' && devToken ? { devToken } : {}) } };
  }
  if (a0 === 'reset' && m === 'POST') {
    await throttle(req, 'reset', 10);
    const email = String(B.email || '').trim().toLowerCase(), tok = String(B.token || ''), pass = String(B.pass || '');
    if (pass.length < 8) fail(422, 'Password must be at least 8 characters', 'পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে');
    if (B.pass2 !== undefined && String(B.pass2) !== pass) fail(422, 'Passwords do not match', 'দুটি পাসওয়ার্ড মিলছে না');
    const id = await R.get('email:' + email); const us = id ? await R.hgetall('user:' + id) : null;
    if (!us || !us.resetHash || Date.now() > Number(us.resetExp || 0) || !same(sha(tok), us.resetHash)) fail(401, 'Reset link is invalid or expired. Request a new one.', 'রিসেট লিংক ভুল বা মেয়াদ শেষ। নতুন করে নিন।');
    await R.hset('user:' + id, { pass: hashPass(pass), resetHash: '', resetExp: '' }); await R.del('adminreset:' + email);
    return { body: { ok: true } };
  }
  if (a0 === 'login' && m === 'POST') {
    await throttle(req, 'login', 20);
    const email = String(B.email || '').trim().toLowerCase();
    const id = await R.get('email:' + email); const us = id ? await R.hgetall('user:' + id) : null;
    if (!us || !checkPass(String(B.pass || ''), us.pass)) fail(401, 'Incorrect email or password', 'ইমেইল বা পাসওয়ার্ড ভুল');
    if (!isVerified(us)) { const e = new HttpError(403, 'Verify your email first. Enter the 6-digit code sent to ' + email + '.', 'আগে ইমেইল যাচাই করুন। ' + email + '-এ পাঠানো ৬ সংখ্যার কোড দিন।'); e.code = 'EMAIL_NOT_VERIFIED'; throw e; }
    if (us.apiKey && !us.apiKeyHash) await apiKeyUid(us.apiKey); // legacy key hash migration
    let apiKey = '';
    if (!emailVerificationOn() && us.verified !== '1') await R.hset('user:' + id, { verified: '1', verifyHash: '', verifyExp: '' }); // আগে আটকে থাকা unverified ইউজার চালু হয়ে যাবে
    if (!us.apiKeyHash && !us.apiKey && us.apiKeyRevoked !== '1') apiKey = await issueApiKey(id);
    return { body: { token: sign({ u: String(id) }, 30 * 86400), user: { name: us.name, email: us.email }, ...(apiKey ? { apiKey, apiKeyNote: 'Save this API key now. It is shown only once.' } : {}) } };
  }
  // --- লগইন করা ইউজার ---
  if (a0 === 'me' && m === 'GET') {
    const uid = needUser(req); const us = await R.hgetall('user:' + uid); if (!us) fail(401, 'Please log in', 'লগইন করুন');
    if (us.apiKey && !us.apiKeyHash) { await apiKeyUid(us.apiKey); Object.assign(us, await R.hgetall('user:' + uid)); }
    const refs = await R.zrevrange('user:' + uid + ':payments', 0, 49); const pays = (await R.hgetallMany(refs.map(r => 'payment:' + r))).filter(Boolean);
    for (const p of pays) { const exp = Number(p.expiresAt || (Number(p.created) + 15 * 60000)); if (p.status === 'created' && Date.now() > exp) { p.status = 'expired'; await R.hset('payment:' + p.ref, { status: 'expired' }); } }
    const devIds = await R.smembers('user:' + uid + ':devices'); const devs = (await R.hgetallMany(devIds.map(i => 'device:' + i))).filter(Boolean).sort((a, b) => b.id - a.id);
    const st = { paid: 0, pending: 0, waiting: 0, total: Number(await R.cmd('ZCARD', 'user:' + uid + ':payments')) };
    pays.forEach(p => { if (p.status === 'paid') st.paid += Number(p.amount); if (p.status === 'verifying') st.pending++; if (p.status === 'created') st.waiting++; });
    const ms = await methodsAll(); await autoMatch();
    const ps = planState(us);
    return { body: { user: { name: us.name, email: us.email, phone: us.phone || '', businessName: us.businessName || '', verified: isVerified(us), apiKeyMasked: us.apiKeyLast4 ? ('ak_••••••••' + us.apiKeyLast4) : '', apiKeyLast4: us.apiKeyLast4 || '', hasApiKey: !!(us.apiKeyHash || us.apiKey), designs: userDesigns(us), design: userDesigns(us)[0], nextDesign: userDesigns(us)[Number((await R.get('rot:' + uid)) || 0) % userDesigns(us).length] },
      settings: { businessName: us.businessName || '', phone: us.phone || '', wallets: parseJ(us.wallets, {}), paymentLink: us.paymentLink || '', smsNumbers: parseJ(us.smsNumbers, []) },
      plan: { ...ps, planRequest: us.planRequest || '', plans: PLANS },
      stats: st, payments: pays.map(p => ({ ...pubPay(p), checkoutUrl: origin(req) + '/app.html#/c/' + p.ref })), methods: Object.fromEntries(ms.map(x => [x.key, x.name])),
      devices: devs.map(d => ({ id: d.id, name: d.name, apiKeyMasked: d.apiKeyLast4 ? ('dk_••••••••' + d.apiKeyLast4) : (d.apiKey ? ('dk_••••••••' + String(d.apiKey).slice(-4)) : ''), online: !!online(d) })), site: SITE() } };
  }
  if (a0 === 'settings' && m === 'POST') {
    const uid = needUser(req); const upd = {};
    if (B.businessName !== undefined) upd.businessName = String(B.businessName).trim().slice(0, 100);
    if (B.name !== undefined && String(B.name).trim()) upd.name = String(B.name).trim().slice(0, 100);
    if (B.phone !== undefined) upd.phone = String(B.phone).replace(/[^0-9+]/g, '').slice(0, 15);
    if (B.paymentLink !== undefined) { const v = String(B.paymentLink).trim().slice(0, 300); if (v && !/^https?:\/\//i.test(v)) fail(422, 'Payment link must start with https://', 'পেমেন্ট লিংক https:// দিয়ে শুরু হতে হবে'); upd.paymentLink = v; }
    if (B.wallets !== undefined) {
      const w = {}; const src = (B.wallets && typeof B.wallets === 'object') ? B.wallets : {};
      for (const k of WALLET_KEYS) { const x = src[k] || {}; const num = String(x.number || '').replace(/[^0-9+\- ]/g, '').trim().slice(0, 25); if (num && num.replace(/\D/g, '').length < 10) fail(422, k + ' number looks too short', k + ' নম্বরটি ছোট মনে হচ্ছে'); w[k] = { number: num, type: ['Personal', 'Merchant', 'Agent', 'Send Money', 'Payment'].includes(x.type) ? x.type : 'Personal', enabled: x.enabled === false ? false : true }; }
      upd.wallets = JSON.stringify(w);
    }
    if (B.smsNumbers !== undefined) {
      const arr = (Array.isArray(B.smsNumbers) ? B.smsNumbers : String(B.smsNumbers).split(/[\n,]/)).map(x => String(x).replace(/\D/g, '')).filter(x => x.length >= 10).slice(0, 10);
      upd.smsNumbers = JSON.stringify(arr);
    }
    await R.hset('user:' + uid, upd); return { body: { ok: true } };
  }
  if (a0 === 'apikey' && a1 === 'regenerate' && m === 'POST') {
    const uid = needUser(req); const us = await R.hgetall('user:' + uid);
    if (!us || !checkPass(String(B.pass || ''), us.pass)) fail(401, 'Enter your password to regenerate the API key', 'API key নতুন করতে পাসওয়ার্ড দিন');
    if (!isVerified(us)) fail(403, 'Verify your email first', 'আগে ইমেইল যাচাই করুন');
    const key = await issueApiKey(uid); return { body: { ok: true, apiKey: key, note: 'Save this API key now. It is shown only once. The old key no longer works.' } };
  }
  if (a0 === 'apikey' && a1 === 'revoke' && m === 'POST') {
    const uid = needUser(req); const us = await R.hgetall('user:' + uid);
    if (!us || !checkPass(String(B.pass || ''), us.pass)) fail(401, 'Enter your password to revoke the API key', 'API key বাতিল করতে পাসওয়ার্ড দিন');
    if (us.apiKeyHash) await R.del('apikeyhash:' + us.apiKeyHash);
    if (us.apiKey) await R.del('apikey:' + us.apiKey);
    await R.hset('user:' + uid, { apiKeyHash: '', apiKeyLast4: '', apiKey: '', apiKeyRevoked: '1' });
    return { body: { ok: true } };
  }
  if (a0 === 'password' && m === 'POST') {
    const uid = needUser(req); const us = await R.hgetall('user:' + uid);
    if (!us || !checkPass(String(B.current || ''), us.pass)) fail(401, 'Current password is wrong', 'বর্তমান পাসওয়ার্ড ভুল');
    const pass = String(B.pass || ''); if (pass.length < 8) fail(422, 'New password must be at least 8 characters', 'নতুন পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে');
    if (B.pass2 !== undefined && String(B.pass2) !== pass) fail(422, 'Passwords do not match', 'দুটি পাসওয়ার্ড মিলছে না');
    await R.hset('user:' + uid, { pass: hashPass(pass) }); return { body: { ok: true } };
  }
  if (a0 === 'plan' && a1 === 'request' && m === 'POST') {
    const uid = needUser(req); const plan = String(B.plan || '');
    if (!['starter', 'pro', 'business'].includes(plan)) fail(422, 'Choose Starter, Pro or Business', 'Starter, Pro বা Business বাছুন');
    await R.hset('user:' + uid, { planRequest: plan + '|' + Date.now() });
    return { body: { ok: true, plan, price: PLANS[plan].price, message: 'Pay ৳' + PLANS[plan].price + ' by bKash to the site admin and share your account email. Admin will activate your plan.' } };
  }
  if (a0 === 'account' && a1 === 'delete' && m === 'POST') {
    const uid = needUser(req); const us = await R.hgetall('user:' + uid);
    if (!us || !checkPass(String(B.pass || ''), us.pass)) fail(401, 'Enter your password to delete the account', 'অ্যাকাউন্ট মুছতে পাসওয়ার্ড দিন');
    if (us.apiKeyHash) await R.del('apikeyhash:' + us.apiKeyHash);
    if (us.apiKey) await R.del('apikey:' + us.apiKey);
    const devIds = await R.smembers('user:' + uid + ':devices');
    for (const did of devIds) { const d = await R.hgetall('device:' + did); if (d) { if (d.apiKeyHash) await R.del('devkeyhash:' + d.apiKeyHash); if (d.apiKey) await R.del('devkey:' + d.apiKey); await R.del('device:' + did); await R.srem('devices:all', did); } }
    await R.del('email:' + us.email, 'user:' + uid, 'user:' + uid + ':devices', 'user:' + uid + ':payments', 'unmatched:' + uid, 'rot:' + uid);
    await R.srem('users:all', uid);
    return { body: { ok: true } };
  }
  if (a0 === 'payments' && a1 === 'list' && m === 'GET') {
    const uid = needUser(req); const refs = await R.zrevrange('user:' + uid + ':payments', 0, 99);
    const pays = (await R.hgetallMany(refs.map(r => 'payment:' + r))).filter(Boolean);
    return { body: { payments: pays.map(p => ({ ...pubPay(p), checkoutUrl: origin(req) + '/app.html#/c/' + p.ref })) } };
  }
  if (a0 === 'design' && m === 'POST') {
    const uid = needUser(req); const want = Array.isArray(B.designs) ? B.designs : (B.design ? [B.design] : []);
    const list = DESIGN_ORDER.filter(d => want.includes(d));
    if (!list.length || want.some(d => !DESIGN_RE.test(String(d)))) fail(422, 'Choose at least one valid design', 'কমপক্ষে একটি সঠিক ডিজাইন বাছুন');
    await R.hset('user:' + uid, { designs: list.join(','), design: list[0] }); return { body: { ok: true, designs: list } };
  }
  if (a0 === 'payments' && m === 'POST' && !a1) { const uid = needUser(req); const ref = await createPayment(uid, B.amount, B.note, ''); return { body: { ref } }; }
  if (a0 === 'payments' && a1 === 'act' && m === 'POST') {
    const uid = needUser(req); const p = await loadPay(B.ref); if (String(p.uid) !== String(uid)) fail(404, 'Payment not found', 'পেমেন্ট পাওয়া যায়নি');
    await finalize(p.ref, B.act === 'paid' ? 'paid' : 'failed', 'manual'); return { body: { ok: true } };
  }
  if (a0 === 'devices' && m === 'POST' && !a1) {
    const uid = needUser(req); const name = String(B.name || '').trim().slice(0, 60); if (!name) fail(422, 'Enter a device name', 'ডিভাইসের নাম দিন');
    const owner = await R.hgetall('user:' + uid) || {}; const ps = planState(owner);
    const existing = await R.smembers('user:' + uid + ':devices');
    if (ps.active && existing.length >= ps.devices) fail(402, 'Your plan allows ' + ps.devices + ' SMS device(s). Upgrade for more.', 'আপনার প্ল্যানে ' + ps.devices + 'টি SMS ডিভাইস চলবে। বেশি চাইলে আপগ্রেড করুন।');
    const id = await R.incr('seq:device'); const key = 'dk_' + rand(20);
    await R.hset('device:' + id, { id, uid, name, apiKeyHash: sha(key), apiKeyLast4: key.slice(-4), apiKey: '', lastSeen: '', created: Date.now() }); await R.set('devkeyhash:' + sha(key), id); await R.sadd('user:' + uid + ':devices', id); await R.sadd('devices:all', id);
    return { body: { id, apiKey: key, note: 'Save this device key now. It is shown only once.' } };
  }
  if (a0 === 'devices' && a1 === 'delete' && m === 'POST') {
    const uid = needUser(req); const d = await R.hgetall('device:' + B.id); if (!d || String(d.uid) !== String(uid)) fail(404, 'Not found', 'পাওয়া যায়নি');
    if (d.apiKeyHash) await R.del('devkeyhash:' + d.apiKeyHash); if (d.apiKey) await R.del('devkey:' + d.apiKey); await R.del('device:' + d.id); await R.srem('user:' + uid + ':devices', d.id); await R.srem('devices:all', d.id); return { body: { ok: true } };
  }
  if (a0 === 'devices' && a1 === 'pair-code' && m === 'POST') {
    const uid = needUser(req); const d = await R.hgetall('device:' + B.id);
    if (!d || String(d.uid) !== String(uid)) fail(404, 'Device not found', 'ডিভাইস পাওয়া যায়নি');
    const code = String(crypto.randomInt(100000, 1000000));
    await R.set('pair:' + code, d.id, 'EX', 600);
    return { body: { ok: true, pairingCode: code, expiresInMinutes: 10, webhook: origin(req) + '/api/sms/webhook' } };
  }
  // --- অ্যাডমিন ---
  if (a0 === 'admin') {
    if (a1 === 'login' && m !== 'POST') { const e = new HttpError(405, 'Use POST for admin login', 'অ্যাডমিন লগইনের জন্য POST ব্যবহার করুন'); e.code = 'METHOD_NOT_ALLOWED'; throw e; }
    if (a1 === 'login' && m === 'POST') {
      await throttle(req, 'admin', 5);
      if (!ENV.ADMIN_PASSWORD) fail(503, 'Admin password is not set on the server. Set ADMIN_PASSWORD in Vercel Environment Variables, then redeploy.', 'সার্ভারে অ্যাডমিন পাসওয়ার্ড সেট করা হয়নি। Vercel Environment Variables-এ ADMIN_PASSWORD বসিয়ে আবার deploy করুন।');
      if (!ENV.SESSION_SECRET && ENV.LOCAL_TEST !== '1') fail(503, 'SESSION_SECRET is not set on the server. Set it in Vercel Environment Variables, then redeploy.', 'সার্ভারে SESSION_SECRET সেট করা হয়নি। Vercel Environment Variables-এ বসিয়ে আবার deploy করুন।');
      if (!R.configured() && ENV.LOCAL_TEST !== '1') fail(503, 'Database is not configured: set UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN (or KV_REST_API_URL + KV_REST_API_TOKEN) in Vercel, then redeploy.', 'ডাটাবেস সেট করা হয়নি: Vercel-এ UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN (অথবা KV_REST_API_URL + KV_REST_API_TOKEN) বসিয়ে আবার deploy করুন।');
      if (!same(B.password || '', ENV.ADMIN_PASSWORD)) { await audit('admin-login-failed', ''); fail(401, 'Wrong admin password', 'অ্যাডমিন পাসওয়ার্ড ভুল'); }
      if (ENV.ADMIN_TOTP_SECRET && !totpOk(ENV.ADMIN_TOTP_SECRET, B.totp)) fail(401, 'Wrong or missing 2FA code (6 digits from your authenticator app)', '2FA কোড ভুল বা দেওয়া হয়নি (authenticator app-এর ৬ সংখ্যা দিন)');
      await audit('admin-login', '');
      return { body: { token: sign({ a: 1 }, 4 * 3600), expiresInHours: 4 } };
    }
    if (!['overview', 'act', 'plan', 'user-delete', 'auto', 'test', 'methods', 'method-save', 'method-add', 'method-delete', 'export'].includes(a1)) { const e = new HttpError(404, 'Admin option not found: /api/admin/' + a1, 'অ্যাডমিন অপশন পাওয়া যায়নি: /api/admin/' + a1); e.code = 'ROUTE_NOT_FOUND'; throw e; }
    needAdmin(req);
    const ms = await methodsAll(); const names = Object.fromEntries(ms.map(x => [x.key, x.name]));
    if (a1 === 'overview' && m === 'GET') {
      await autoMatch();
      const pend = (await R.hgetallMany((await R.smembers('pending')).map(r => 'payment:' + r))).filter(Boolean).sort((a, b) => a.created - b.created);
      const res = (await R.hgetallMany((await R.lrange('results', 0, 14)).map(r => 'payment:' + r))).filter(Boolean);
      const userIds = await R.smembers('users:all');
      const users = (await R.hgetallMany(userIds.map(i => 'user:' + i))).filter(Boolean).map(us => { const ps = planState(us); return { id: us.id, name: us.name, email: us.email, phone: us.phone || '', businessName: us.businessName || '', verified: isVerified(us), plan: ps.plan, planLabel: ps.label, planActive: ps.active, planExpires: ps.expires, planRequest: us.planRequest || '', created: Number(us.created || 0) }; }).sort((a, b) => b.created - a.created);
      const codes = [];
      for (const us of users) { if (emailVerificationOn() && !us.verified) { const c = await R.get('admincode:' + us.email); if (c) codes.push({ email: us.email, code: c, type: 'verify' }); } const rt = await R.get('adminreset:' + us.email); if (rt) codes.push({ email: us.email, code: rt, type: 'reset' }); }
      const contacts = (await R.hgetallMany((await R.lrange('contacts:all', 0, 19)).map(i => 'contact:' + i))).filter(Boolean);
      const auditLog = (await R.lrange('admin:audit', 0, 19)).map(x => parseJ(x, null)).filter(Boolean);
      return { body: { names, pending: pend.map(pubPay), results: res.map(pubPay), users, codes, contacts, audit: auditLog } };
    }
    if (a1 === 'act' && m === 'POST') { const p = await loadPay(B.ref); await finalize(p.ref, B.act === 'paid' ? 'paid' : 'failed', 'manual'); return { body: { ok: true } }; }
    if (a1 === 'plan' && m === 'POST') {
      const plan = String(B.plan || ''); if (!['starter', 'pro', 'business'].includes(plan)) fail(422, 'Choose Starter, Pro or Business', 'Starter, Pro বা Business বাছুন');
      const days = Math.min(366, Math.max(1, Number(B.days || 30) || 30));
      let uid = B.id ? String(B.id) : await R.get('email:' + String(B.email || '').trim().toLowerCase());
      const us = uid ? await R.hgetall('user:' + uid) : null; if (!us) fail(404, 'User not found', 'ইউজার পাওয়া যায়নি');
      const base = Math.max(Date.now(), Number(us.planExpires || 0) > Date.now() && us.plan === plan ? Number(us.planExpires) : Date.now());
      await R.hset('user:' + uid, { plan, planExpires: base + days * 864e5, planRequest: '' });
      await audit('plan-activate', us.email + ' ' + plan + ' ' + days + 'd');
      return { body: { ok: true, email: us.email, plan, planExpires: base + days * 864e5 } };
    }
    if (a1 === 'user-delete' && m === 'POST') {
      let uid = B.id ? String(B.id) : await R.get('email:' + String(B.email || '').trim().toLowerCase());
      const us = uid ? await R.hgetall('user:' + uid) : null; if (!us) fail(404, 'User not found', 'ইউজার পাওয়া যায়নি');
      if (us.apiKeyHash) await R.del('apikeyhash:' + us.apiKeyHash);
      if (us.apiKey) await R.del('apikey:' + us.apiKey);
      const devIds = await R.smembers('user:' + uid + ':devices');
      for (const did of devIds) { const d = await R.hgetall('device:' + did); if (d) { if (d.apiKeyHash) await R.del('devkeyhash:' + d.apiKeyHash); if (d.apiKey) await R.del('devkey:' + d.apiKey); await R.del('device:' + did); await R.srem('devices:all', did); } }
      await R.del('email:' + us.email, 'user:' + uid, 'user:' + uid + ':devices', 'user:' + uid + ':payments', 'unmatched:' + uid, 'rot:' + uid, 'admincode:' + us.email, 'adminreset:' + us.email);
      await R.srem('users:all', uid);
      await audit('user-delete', us.email);
      return { body: { ok: true, email: us.email } };
    }
    if (a1 === 'auto' && m === 'GET') {
      const dev = (await R.hgetallMany((await R.smembers('devices:all')).map(i => 'device:' + i))).filter(Boolean);
      for (const d of dev) { const us = await R.hgetall('user:' + d.uid); d.uname = us ? us.name : ''; d.uemail = us ? us.email : ''; }
      const rec = (await R.hgetallMany((await R.lrange('received:all', 0, 19)).map(i => 'received:' + i))).filter(Boolean);
      return { body: { devices: dev.map(d => ({ id: d.id, name: d.name, user: d.uname, email: d.uemail, online: !!online(d) })), received: rec.map(r => ({ id: r.id, amount: Number(r.amount), sender: r.sender, trx: r.trx, matched: r.matched })) } };
    }
    if (a1 === 'test' && m === 'POST') return { body: parseSms(B.sms) };
    if (a1 === 'methods' && m === 'GET') return { body: { methods: ms.map(pubMethod).map(x => ({ ...x, qrId: (ms.find(y => y.key === x.key) || {}).qr })) } };
    if (a1 === 'method-save' && m === 'POST') {
      const cur = ms.find(x => x.key === B.key); if (!cur) fail(404, 'Not found', 'পাওয়া যায়নি'); const upd = {};
      for (const [f, n] of [['name', 60], ['number', 80], ['mtype', 80], ['steps', 3000], ['stepsEn', 3000]]) if (B[f] !== undefined) upd[f] = String(B[f]).slice(0, n);
      if (B.enabled !== undefined) upd.enabled = B.enabled ? '1' : '0';
      if (B.delQr && cur.qr) { await R.del('media:' + cur.qr); upd.qr = ''; }
      if (B.qr) { const id = await saveImage(B.qr); if (cur.qr) await R.del('media:' + cur.qr); upd.qr = id; }
      if (B.logo) { const id = await saveImage(B.logo); upd.logo = '/api/media/' + id; }
      await R.hset('method:' + cur.key, upd); return { body: { ok: true } };
    }
    if (a1 === 'method-add' && m === 'POST') {
      const name = String(B.name || '').trim(); const key = String(B.key || name).toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 30);
      if (!name || !key || ms.find(x => x.key === key)) fail(409, 'Enter a name; the key must not already exist', 'নাম দিন; কী আগে থেকে থাকা চলবে না');
      const logo = B.logo ? '/api/media/' + await saveImage(B.logo) : '';
      await R.hset('method:' + key, { key, name, color: '#4f46e5', number: '', mtype: 'Send Money', steps: defSteps(key, 'bn'), stepsEn: defSteps(key, 'en'), qr: '', logo, enabled: 0, sort: ms.length + 1 });
      await R.sadd('methods', key); return { body: { ok: true } };
    }
    if (a1 === 'method-delete' && m === 'POST') {
      const cur = ms.find(x => x.key === B.key); if (cur) { if (cur.qr) await R.del('media:' + cur.qr); await R.del('method:' + cur.key); await R.srem('methods', cur.key); } return { body: { ok: true } };
    }
    if (a1 === 'export' && m === 'GET') {   // ব্যাকআপ: সব ডাটা JSON আকারে
      const users = (await R.hgetallMany((await R.smembers('users:all')).map(i => 'user:' + i))).filter(Boolean).map(({ pass, apiKey, apiKeyHash, verifyHash, resetHash, ...x }) => x);
      const payments = []; for (const us of users) { const refs = await R.zrange('user:' + us.id + ':payments', 0, -1); payments.push(...(await R.hgetallMany(refs.map(r => 'payment:' + r))).filter(Boolean)); }
      const devices = (await R.hgetallMany((await R.smembers('devices:all')).map(i => 'device:' + i))).filter(Boolean).map(({ apiKey, apiKeyHash, ...x }) => x);
      return { body: { exportedAt: new Date().toISOString(), users, payments, devices, methods: ms } };
    }
  }
  const e = new HttpError(404, 'API route not found: ' + m + ' /api/' + seg.join('/') + '. Check the address, or redeploy the latest package.', 'API রুট পাওয়া যায়নি: ' + m + ' /api/' + seg.join('/') + '। ঠিকানা দেখুন, অথবা সর্বশেষ প্যাকেজ আবার deploy করুন।');
  e.code = 'ROUTE_NOT_FOUND'; throw e;
}

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', ENV.ALLOWED_ORIGIN || '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-API-Key, X-Device-Key');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end(); }
  try {
    const r = await route(req);
    if (r.raw) { res.statusCode = 200; res.setHeader('Content-Type', r.type); res.setHeader('Cache-Control', 'public, max-age=86400'); return res.end(r.raw); }
    res.statusCode = r.code || 200; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(r.body));
  } catch (e) {
    const code = e.http || 500; if (!e.http) console.error(e);
    res.statusCode = code; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify(e.http ? { connected: false, error: e.message, error_bn: e.bn || e.message, code: e.code || '' } : { connected: false, error: 'Server error. Please try again; if it keeps happening, check Vercel logs and Environment Variables (Redis, ADMIN_PASSWORD, SESSION_SECRET).', error_bn: 'সার্ভারে সমস্যা হয়েছে। আবার চেষ্টা করুন; বারবার হলে Vercel logs ও Environment Variables (Redis, ADMIN_PASSWORD, SESSION_SECRET) দেখুন।', code: 'SERVER_ERROR' }));
  }
};
