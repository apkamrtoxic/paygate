'use strict';
const crypto = require('crypto');
const R = require('./redis');
const { parseSms, last10 } = require('./sms');
const ENV = process.env;
const SECRET = () => ENV.SESSION_SECRET || 'dev-secret-change-me';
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
const pubPay = p => p && ({ ref: p.ref, amount: Number(p.amount), status: p.status, method: p.method || '', sender: p.sender || '', trx: p.trx || '', via: p.via || '', note: p.note || '', created: Number(p.created), paidAt: Number(p.paidAt) || 0, returnUrl: p.returnUrl || '' });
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
  amount = Number(amount); if (!(amount >= 1)) fail(422, 'Invalid amount', 'পরিমাণ সঠিক নয়');
  if (callback && !/^https?:\/\//i.test(callback)) callback = '';
  if (returnUrl && !/^https?:\/\//i.test(returnUrl)) returnUrl = '';
  const ref = 'P' + rand(6).toUpperCase();
  await R.hset('payment:' + ref, { ref, uid, amount, status: 'created', method: '', sender: '', trx: '', via: '', note: String(note || '').slice(0, 200), callback: callback || '', returnUrl: returnUrl || '', created: Date.now() });
  await R.zadd('user:' + uid + ':payments', Date.now(), ref); return ref;
}
async function loadPay(ref) { const p = await R.hgetall('payment:' + String(ref || '').replace(/[^A-Z0-9]/gi, '')); if (!p) fail(404, 'Payment not found', 'পেমেন্ট পাওয়া যায়নি'); return p; }

// ---------- ডিভাইস ----------
async function deviceByKey(key) {
  key = String(key || '').trim(); if (key.length < 20) return null;
  const id = await R.get('devkey:' + key); if (!id) return null;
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
  const u = new URL(req.url, 'http://x'); const seg = u.pathname.replace(/^\/api\/?/, '').replace(/\/$/, '').split('/').filter(Boolean).map(s => s.replace(/\.php$/, ''));
  const q = Object.fromEntries(u.searchParams); const m = req.method; const a0 = seg[0] || '', a1 = seg[1] || '';
  const B = (m === 'POST' || m === 'PUT') ? await body(req) : {};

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
    const uid = await R.get('apikey:' + (req.headers['x-api-key'] || '')); if (!uid) fail(401, 'Invalid API key', 'API key সঠিক নয়');
    const ref = await createPayment(uid, B.amount, B.note, B.callback_url, B.return_url);
    return { body: { ref, status: 'created', checkout_url: origin(req) + '/app.html#/c/' + ref } };
  }
  if (a0 === 'status') {
    const key = req.headers['x-api-key']; const p = await loadPay(q.ref);
    if (key) { const uid = await R.get('apikey:' + key); if (!uid) fail(401, 'Invalid API key', 'API key সঠিক নয়'); if (String(uid) !== String(p.uid)) fail(404, 'Payment not found', 'পেমেন্ট পাওয়া যায়নি'); return { body: pubPay(p) }; }
    return { body: { status: p.status } };
  }
  // --- গ্রাহকের চেকআউট (লগইন ছাড়া) ---
  if (a0 === 'methods' && m === 'GET') return { body: { methods: (await methodsAll()).filter(x => x.enabled === '1').map(pubMethod), site: SITE() } };
  if (a0 === 'payment' && m === 'GET') {
    const p = await loadPay(q.ref); const us = await R.hgetall('user:' + p.uid) || {};
    return { body: { ...pubPay(p), design: DESIGN_RE.test(p.design || '') ? p.design : userDesigns(us)[0], merchant: us.name || '' } };
  }
  if (a0 === 'payment' && a1 === 'method' && m === 'POST') {
    const p = await loadPay(B.ref); if (p.status !== 'created') fail(409, 'Payment already submitted', 'পেমেন্ট ইতিমধ্যে জমা হয়েছে');
    const me = (await methodsAll()).find(x => x.key === B.method && x.enabled === '1'); if (!me) fail(422, 'Choose a payment method', 'একটি পেমেন্ট মাধ্যম বাছাই করুন');
    await R.hset('payment:' + p.ref, { method: me.key }); return { body: { ok: true } };
  }
  if (a0 === 'payment' && a1 === 'submit' && m === 'POST') {
    const p = await loadPay(B.ref); if (p.status !== 'created' || !p.method) fail(409, 'Payment cannot be submitted', 'পেমেন্ট জমা দেওয়া যাবে না');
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
    const name = String(B.name || '').trim().slice(0, 100), email = String(B.email || '').trim().toLowerCase(), pass = String(B.pass || '');
    if (!name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || pass.length < 6) fail(422, 'Enter a valid name, email and a password of at least 6 characters', 'সঠিক নাম, ইমেইল ও কমপক্ষে ৬ অক্ষরের পাসওয়ার্ড দিন');
    const id = await R.incr('seq:user');
    if ((await R.set('email:' + email, id, 'NX')) === null) fail(409, 'This email already exists', 'এই ইমেইল আগে থেকেই আছে');
    const apiKey = 'ak_' + rand(20);
    await R.hset('user:' + id, { id, name, email, pass: hashPass(pass), apiKey, created: Date.now() }); await R.set('apikey:' + apiKey, id); await R.sadd('users:all', id);
    return { body: { token: sign({ u: String(id) }, 30 * 86400), user: { name, email } } };
  }
  if (a0 === 'login' && m === 'POST') {
    await throttle(req, 'login', 20);
    const id = await R.get('email:' + String(B.email || '').trim().toLowerCase()); const us = id ? await R.hgetall('user:' + id) : null;
    if (!us || !checkPass(String(B.pass || ''), us.pass)) fail(401, 'Incorrect email or password', 'ইমেইল বা পাসওয়ার্ড ভুল');
    return { body: { token: sign({ u: String(id) }, 30 * 86400), user: { name: us.name, email: us.email } } };
  }
  // --- লগইন করা ইউজার ---
  if (a0 === 'me' && m === 'GET') {
    const uid = needUser(req); const us = await R.hgetall('user:' + uid); if (!us) fail(401, 'Please log in', 'লগইন করুন');
    const refs = await R.zrevrange('user:' + uid + ':payments', 0, 29); const pays = (await R.hgetallMany(refs.map(r => 'payment:' + r))).filter(Boolean);
    const devIds = await R.smembers('user:' + uid + ':devices'); const devs = (await R.hgetallMany(devIds.map(i => 'device:' + i))).filter(Boolean).sort((a, b) => b.id - a.id);
    const st = { paid: 0, pending: 0, total: Number(await R.cmd('ZCARD', 'user:' + uid + ':payments')) };
    pays.forEach(p => { if (p.status === 'paid') st.paid += Number(p.amount); if (p.status === 'verifying') st.pending++; });
    const ms = await methodsAll(); await autoMatch();
    return { body: { user: { name: us.name, email: us.email, apiKey: us.apiKey, designs: userDesigns(us), design: userDesigns(us)[0], nextDesign: userDesigns(us)[Number((await R.get('rot:' + uid)) || 0) % userDesigns(us).length] }, stats: st, payments: pays.map(pubPay), methods: Object.fromEntries(ms.map(x => [x.key, x.name])),
      devices: devs.map(d => ({ id: d.id, name: d.name, apiKey: d.apiKey, online: !!online(d) })), site: SITE() } };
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
    const id = await R.incr('seq:device'); const key = 'dk_' + rand(20);
    await R.hset('device:' + id, { id, uid, name, apiKey: key, lastSeen: '', created: Date.now() }); await R.set('devkey:' + key, id); await R.sadd('user:' + uid + ':devices', id); await R.sadd('devices:all', id);
    return { body: { id, apiKey: key } };
  }
  if (a0 === 'devices' && a1 === 'delete' && m === 'POST') {
    const uid = needUser(req); const d = await R.hgetall('device:' + B.id); if (!d || String(d.uid) !== String(uid)) fail(404, 'Not found', 'পাওয়া যায়নি');
    await R.del('devkey:' + d.apiKey, 'device:' + d.id); await R.srem('user:' + uid + ':devices', d.id); await R.srem('devices:all', d.id); return { body: { ok: true } };
  }
  // --- অ্যাডমিন ---
  if (a0 === 'admin') {
    if (a1 === 'login' && m === 'POST') {
      await throttle(req, 'admin', 10);
      if (!ENV.ADMIN_PASSWORD || !same(B.password || '', ENV.ADMIN_PASSWORD)) fail(401, 'Wrong admin password', 'অ্যাডমিন পাসওয়ার্ড ভুল');
      return { body: { token: sign({ a: 1 }, 12 * 3600) } };
    }
    needAdmin(req);
    const ms = await methodsAll(); const names = Object.fromEntries(ms.map(x => [x.key, x.name]));
    if (a1 === 'overview' && m === 'GET') {
      await autoMatch();
      const pend = (await R.hgetallMany((await R.smembers('pending')).map(r => 'payment:' + r))).filter(Boolean).sort((a, b) => a.created - b.created);
      const res = (await R.hgetallMany((await R.lrange('results', 0, 14)).map(r => 'payment:' + r))).filter(Boolean);
      return { body: { names, pending: pend.map(pubPay), results: res.map(pubPay) } };
    }
    if (a1 === 'act' && m === 'POST') { const p = await loadPay(B.ref); await finalize(p.ref, B.act === 'paid' ? 'paid' : 'failed', 'manual'); return { body: { ok: true } }; }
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
      const users = (await R.hgetallMany((await R.smembers('users:all')).map(i => 'user:' + i))).filter(Boolean).map(({ pass, ...x }) => x);
      const payments = []; for (const us of users) { const refs = await R.zrange('user:' + us.id + ':payments', 0, -1); payments.push(...(await R.hgetallMany(refs.map(r => 'payment:' + r))).filter(Boolean)); }
      const devices = (await R.hgetallMany((await R.smembers('devices:all')).map(i => 'device:' + i))).filter(Boolean);
      return { body: { exportedAt: new Date().toISOString(), users, payments, devices, methods: ms } };
    }
  }
  fail(404, 'Not found', 'পাওয়া যায়নি');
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
    res.statusCode = code; res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(e.http ? { connected: false, error: e.message, error_bn: e.bn } : { error: 'Server error', error_bn: 'সার্ভারে সমস্যা হয়েছে' }));
  }
};
