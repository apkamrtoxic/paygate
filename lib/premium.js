'use strict';
/* Kryo Pay premium backend module.
   Factory: module.exports = function (C) -> { handle, processDunning,
   routingScores, apiKeyAuth, auditUser, totpVerify }
   C = { R, fail, parseJ, money, rand, getGlobal, needUser, needAdmin, audit,
         pushNotif, createPayment, sendEmail, emailProviderSet, sendTelegram,
         origin, throttle, B7, sendWebhook, finalize, walletLedger,
         merchantMethods, pubPay, sha, signUser }
   Routes (handle(seg, m, B, req, q), seg = path after /api/):
     /api/prem/*         merchant (needUser), except sandbox create/pay which
                         authenticate with a sandbox test key (X-API-Key: tk_...)
     /api/prem-public/*  public (dispute, escrow confirm, trust, review)
     /api/prem-admin/*   admin (needAdmin): disputes + overview
   Honest-label rules baked in: sandbox payments are fake records only (never
   createPayment, never in user:<uid>:payments); split/escrow/dispute-refund
   are recording-only with manual payout unless a wallet debit is explicitly
   requested; dunning WhatsApp is a wa.me link for manual sending (no WhatsApp
   API); routing scores are advisory until core applies them at checkout;
   webhook replay needs a queued payload or an explicit url+payload because
   core whlog entries do not store payloads; user 2FA enrolment lives here but
   login-time enforcement must be wired by core (check user.totpSecret). */
const crypto = require('crypto');

module.exports = function (C) {
  C = C || {};
  const R = C.R;
  if (!R || typeof R.cmd !== 'function') throw new Error('premium: C.R (redis wrapper) is required');
  const fail = C.fail || ((c, en, bn) => { const e = new Error(en); e.http = c; e.bn = bn || en; throw e; });
  const parseJ = C.parseJ || ((v, d) => { try { const x = JSON.parse(v || ''); return x == null ? d : x; } catch { return d; } });
  const money = C.money || (v => Math.round(Number(v) * 100) / 100);
  const rand = C.rand || (n => crypto.randomBytes(n).toString('hex'));
  const sha = C.sha || (v => crypto.createHash('sha256').update(String(v)).digest('hex'));
  const getGlobal = C.getGlobal || (async () => ({}));
  const needUser = C.needUser || (() => fail(401, 'Please log in', 'লগইন করুন'));
  const needAdmin = C.needAdmin || (() => fail(401, 'Admin login required', 'অ্যাডমিন লগইন লাগবে'));
  const audit = C.audit || (async () => {});
  const pushNotif = C.pushNotif || (async () => {});
  const sendEmail = C.sendEmail || (async () => false);
  const emailProviderSet = C.emailProviderSet || (() => false);
  const sendTelegram = C.sendTelegram || (async () => ({ ok: false, skipped: true }));
  const throttle = C.throttle || (async () => {});
  const B7 = C.B7 || null;
  const pubPay = C.pubPay || (p => p && ({ ref: p.ref, amount: Number(p.amount), status: p.status, method: p.method || '', note: p.note || '', created: Number(p.created || 0), paidAt: Number(p.paidAt || 0) }));

  const num = (v, d) => { const n = Number(v); return isFinite(n) ? n : (d || 0); };
  const str = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 200);
  const emailOk = e => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(e || ''));
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const now = () => Date.now();
  const headersOf = req => (req && req.headers) || {};
  const apiKeyOf = req => str(headersOf(req)['x-api-key'] || headersOf(req)['X-API-Key'] || '', 200);
  function originOf(req) {
    try { if (C.origin) { const o = C.origin(req || { headers: {} }); if (o) return String(o).replace(/\/$/, ''); } } catch {}
    return String(process.env.FRONTEND_URL || 'https://kryopay.kesug.com').replace(/\/$/, '');
  }
  const checkoutUrl = (req, ref) => originOf(req) + '/app.html#/c/' + ref;

  async function auditUser(uid, action, detail) {
    try {
      await R.lpush('useraudit:' + uid, JSON.stringify({ id: rand(4), action: str(action, 60), detail: str(detail, 250), at: now() }));
      await R.ltrim('useraudit:' + uid, 0, 199);
    } catch {}
  }
  async function loadUser(uid) { return (await R.hgetall('user:' + uid)) || null; }
  async function userPayments(uid, limit) {
    const refs = await R.zrevrange('user:' + uid + ':payments', 0, (limit || 1000) - 1);
    if (!refs.length) return [];
    return (await R.hgetallMany(refs.map(r => 'payment:' + r))).filter(Boolean);
  }
  async function loadPayment(ref) {
    const clean = String(ref || '').replace(/[^A-Za-z0-9]/g, '');
    if (!clean) return null;
    return (await R.hgetall('payment:' + clean)) || null;
  }
  async function ownPayment(uid, ref) {
    const p = await loadPayment(ref);
    if (!p || String(p.uid) !== String(uid)) fail(404, 'Payment not found', 'পেমেন্ট পাওয়া যায়নি');
    return p;
  }
  function planOf(us) {
    us = us || {};
    const t = now();
    if (us.plan && num(us.planExpires) > t) return String(us.plan);
    if (num(us.trialEnds) > t) return 'trial';
    return String(us.plan || 'none');
  }
  const slaOf = plan => plan === 'business' ? 2 : plan === 'pro' ? 4 : 24;
  const priorityOf = plan => plan === 'business' ? 'urgent' : plan === 'pro' ? 'high' : 'normal';
  function validHttpUrl(u) {
    u = str(u, 500);
    if (!/^https?:\/\//i.test(u)) return '';
    if (B7 && typeof B7.assertPublicUrl === 'function') { try { if (!B7.assertPublicUrl(u).ok) return ''; } catch {} }
    return u;
  }
  async function sendHook(uid, url, payload) {
    if (typeof C.sendWebhook === 'function') return C.sendWebhook(uid, url, payload);
    return { id: rand(4), ref: payload.ref || '', event: payload.event || '', url: str(url, 200), status: 0, ok: false, err: 'sendWebhook not wired in core', at: now() };
  }
  const csvCell = v => {
    let s = String(v == null ? '' : v);
    if (/^\s*[=+@\t\r-]/.test(s)) s = "'" + s; // formula-injection guard
    return '"' + s.replace(/"/g, '""') + '"';
  };
  const toCsv = rows => rows.map(r => r.map(csvCell).join(',')).join('\r\n');
  // Asia/Dhaka is UTC+6 year-round (no DST): fixed offset is exact.
  const dhakaDate = ts => new Date(num(ts) + 6 * 3600000).toISOString().slice(0, 10);
  function monthBounds(month) {
    const m = /^(\d{4})-(\d{2})$/.exec(String(month || ''));
    let y, mo;
    if (m) { y = Number(m[1]); mo = Number(m[2]); }
    else { const d = new Date(now() + 6 * 3600000); y = d.getUTCFullYear(); mo = d.getUTCMonth() + 1; }
    if (mo < 1 || mo > 12) fail(422, 'month must be YYYY-MM', 'month হতে হবে YYYY-MM');
    const start = Date.UTC(y, mo - 1, 1) - 6 * 3600000;
    const end = Date.UTC(y, mo, 1) - 6 * 3600000;
    return { start, end, label: y + '-' + String(mo).padStart(2, '0') };
  }

  /* ================= 1. Sandbox ================= */
  const pubSandboxKey = k => k && ({ id: k.id, name: k.name || '', masked: 'tk_...' + (k.last4 || ''), last4: k.last4 || '',
    revoked: k.revoked === '1', created: num(k.created), lastUsed: num(k.lastUsed) });
  async function sandboxKeyAuth(key) {
    key = str(key, 200);
    if (!key.startsWith('tk_') || key.length < 12) return null;
    const id = await R.get('prem:sandboxkeyhash:' + sha(key));
    if (!id) return null;
    const rec = await R.hgetall('prem:sandboxkey:' + id);
    if (!rec || rec.revoked === '1' || rec.hash !== sha(key)) return null;
    try { await R.hset('prem:sandboxkey:' + id, { lastUsed: now() }); } catch {}
    return rec;
  }
  const pubSandboxPay = (p, req) => p && ({ ref: p.ref, sandbox: true, amount: num(p.amount), status: p.status,
    note: p.note || '', customerName: p.customerName || '', customerEmail: p.customerEmail || '',
    customerPhone: p.customerPhone || '', created: num(p.created), paidAt: num(p.paidAt),
    checkoutUrl: originOf(req) + '/app.html#/sandbox-pay/' + p.ref });

  async function sandboxRoutes(a1, a2, a3, m, B, req, q) {
    // POST /prem/sandbox/create — test-key auth, fake record only.
    if (a1 === 'sandbox' && a2 === 'create' && m === 'POST') {
      const keyRec = await sandboxKeyAuth(apiKeyOf(req) || B.apiKey || B.api_key);
      if (!keyRec) fail(401, 'Invalid sandbox test key. Send header X-API-Key: tk_...', 'Sandbox test key সঠিক নয়। Header-এ X-API-Key: tk_... পাঠান');
      const amount = money(num(B.amount));
      if (!(amount >= 1) || amount > 500000) fail(422, 'Amount must be between 1 and 500000', 'পরিমাণ ১ থেকে ৫,০০,০০০-এর মধ্যে হতে হবে');
      const ref = 'TEST' + rand(6).toUpperCase();
      const callback = validHttpUrl(B.callback_url || B.callbackUrl || B.callback || '');
      const rec = { ref, uid: String(keyRec.uid), keyId: keyRec.id, amount, status: 'created', sandbox: '1',
        note: str(B.note, 200), callback, returnUrl: validHttpUrl(B.return_url || B.returnUrl || ''),
        customerName: str(B.customerName || B.customer_name, 100),
        customerEmail: str(B.customerEmail || B.customer_email, 100).toLowerCase(),
        customerPhone: str(B.customerPhone || B.customer_phone, 20).replace(/[^0-9+]/g, ''),
        metadata: typeof B.metadata === 'string' ? B.metadata.slice(0, 1000) : JSON.stringify(B.metadata || {}).slice(0, 1000),
        created: now(), paidAt: '' };
      await R.hset('prem:sandboxpay:' + ref, rec);
      await R.zadd('prem:user:' + keyRec.uid + ':sandboxpayments', rec.created, ref);
      return { body: { ...pubSandboxPay(rec, req), ok: true, note: 'Sandbox payment: no real money moves and it never appears in real payment lists.' } };
    }
    // GET /prem/sandbox/payment?ref= — public by unguessable ref (checkout page);
    // if a test key is sent it must belong to the owner.
    if (a1 === 'sandbox' && a2 === 'payment' && m === 'GET') {
      const ref = String(q.ref || '').replace(/[^A-Za-z0-9]/g, '');
      const p = ref ? await R.hgetall('prem:sandboxpay:' + ref) : null;
      if (!p) fail(404, 'Sandbox payment not found', 'Sandbox পেমেন্ট পাওয়া যায়নি');
      const sentKey = apiKeyOf(req);
      if (sentKey) {
        const keyRec = await sandboxKeyAuth(sentKey);
        if (!keyRec || String(keyRec.uid) !== String(p.uid)) fail(401, 'Invalid sandbox test key for this payment', 'এই পেমেন্টের জন্য test key সঠিক নয়');
      }
      return { body: { payment: pubSandboxPay(p, req), sandbox: true } };
    }
    // POST /prem/sandbox/pay {ref,result} — test key of owner, or public ref.
    if (a1 === 'sandbox' && a2 === 'pay' && m === 'POST') {
      await throttle(req, 'prem-sandbox-pay', 60);
      const ref = String(B.ref || '').replace(/[^A-Za-z0-9]/g, '');
      const p = ref ? await R.hgetall('prem:sandboxpay:' + ref) : null;
      if (!p) fail(404, 'Sandbox payment not found', 'Sandbox পেমেন্ট পাওয়া যায়নি');
      const sentKey = apiKeyOf(req) || B.apiKey || '';
      if (sentKey) {
        const keyRec = await sandboxKeyAuth(sentKey);
        if (!keyRec || String(keyRec.uid) !== String(p.uid)) fail(401, 'Invalid sandbox test key for this payment', 'এই পেমেন্টের জন্য test key সঠিক নয়');
      }
      const result = B.result === 'failed' ? 'failed' : B.result === 'paid' ? 'paid' : '';
      if (!result) fail(422, "result must be 'paid' or 'failed'", "result হতে হবে 'paid' অথবা 'failed'");
      if (p.status !== 'created') {
        if (p.status === result) return { body: { ok: true, idempotent: true, payment: pubSandboxPay(p, req), sandbox: true } };
        fail(409, 'Sandbox payment is already ' + p.status, 'Sandbox পেমেন্ট ইতিমধ্যে ' + p.status);
      }
      const upd = { status: result, paidAt: result === 'paid' ? now() : '' };
      await R.hset('prem:sandboxpay:' + ref, upd);
      let webhook = null;
      if (p.callback) {
        webhook = await sendHook(p.uid, p.callback, { event: 'payment.' + result, eventId: rand(8),
          timestamp: now(), ref, amount: num(p.amount), payAmount: num(p.amount), method: 'sandbox',
          status: result, trx: result === 'paid' ? 'TESTTRX' + rand(4).toUpperCase() : '', sender: '', sandbox: true });
      }
      return { body: { ok: true, payment: pubSandboxPay({ ...p, ...upd }, req), sandbox: true,
        webhook: webhook ? { ok: !!webhook.ok, status: webhook.status || 0, err: webhook.err || '' } : null,
        webhookNote: p.callback ? 'Webhook sent to the callback given at sandbox create, payload marked sandbox:true.' : 'No callback was given at sandbox create, so no webhook was sent.' } };
    }
    // Everything below needs a logged-in merchant.
    if (a1 !== 'sandbox') return null;
    const uid = needUser(req);
    if (a2 === 'keys' && m === 'POST' && B.action !== 'revoke' && a3 !== 'revoke') {
      const key = 'tk_' + rand(18);
      const id = 'sbk' + rand(6);
      const rec = { id, uid: String(uid), name: str(B.name || 'Sandbox key', 60), hash: sha(key),
        last4: key.slice(-4), revoked: '', created: now(), lastUsed: '' };
      await R.hset('prem:sandboxkey:' + id, rec);
      await R.set('prem:sandboxkeyhash:' + rec.hash, id);
      await R.sadd('prem:user:' + uid + ':sandboxkeys', id);
      await auditUser(uid, 'sandbox.key.create', rec.name + ' (...' + rec.last4 + ')');
      return { body: { ok: true, key, sandboxKey: pubSandboxKey(rec), note: 'Save this test key now. It is shown only once and only its hash is stored.' } };
    }
    if (a2 === 'keys' && m === 'GET') {
      const ids = await R.smembers('prem:user:' + uid + ':sandboxkeys');
      const list = ids.length ? (await R.hgetallMany(ids.map(i => 'prem:sandboxkey:' + i))).filter(Boolean) : [];
      return { body: { keys: list.map(pubSandboxKey).sort((x, y) => y.created - x.created) } };
    }
    if (m === 'POST' && ((a2 === 'keys' && (B.action === 'revoke' || a3 === 'revoke')) || a2 === 'keys-revoke')) {
      const rec = await R.hgetall('prem:sandboxkey:' + str(B.id, 40));
      if (!rec || String(rec.uid) !== String(uid)) fail(404, 'Sandbox key not found', 'Sandbox key পাওয়া যায়নি');
      await R.hset('prem:sandboxkey:' + rec.id, { revoked: '1', revokedAt: now() });
      await R.del('prem:sandboxkeyhash:' + rec.hash);
      await auditUser(uid, 'sandbox.key.revoke', rec.id);
      return { body: { ok: true, sandboxKey: pubSandboxKey({ ...rec, revoked: '1' }) } };
    }
    if (a2 === 'payments' && m === 'GET') {
      const refs = await R.zrevrange('prem:user:' + uid + ':sandboxpayments', 0, 199);
      const list = refs.length ? (await R.hgetallMany(refs.map(r => 'prem:sandboxpay:' + r))).filter(Boolean) : [];
      return { body: { payments: list.map(p => pubSandboxPay(p, req)), sandbox: true } };
    }
    return null;
  }

  /* ================= 2. Webhook logs + replay ================= */
  async function webhookQueueItems(uid) {
    const ids = await R.zrange('b7q:webhook:all', 0, 199);
    if (!ids.length) return [];
    const items = (await R.hgetallMany(ids.map(i => 'b7q:webhook:' + i))).filter(Boolean);
    const out = [];
    for (const it of items) {
      const payload = parseJ(it.payload, {});
      const owner = String(it.uid || payload.uid || '');
      // Queue payloads from core carry uid inside the JSON payload object
      // ({uid,url,payload:JSON,ref} is the enqueue item; payload field is the
      // webhook body). Accept either location, but only ever show own items.
      const itemUid = owner || String(parseJ(it.payload, {}).uid || '');
      const bodyObj = parseJ(payload.payload, null) || payload;
      const uidInBody = String(bodyObj.uid || '');
      if (String(uid) !== itemUid && String(uid) !== uidInBody && String(payload.uid || '') !== String(uid)) continue;
      out.push({ id: it.id, url: payload.url || it.url || '', ref: payload.ref || bodyObj.ref || '',
        status: it.status || '', attempts: num(it.attempts), nextAt: num(it.nextAt),
        lastError: it.lastError || '', payload: bodyObj, replayable: true, source: 'queue' });
    }
    return out;
  }
  async function webhookRoutes(a1, a2, m, B, req, q) {
    if (a1 !== 'webhooks') return null;
    const uid = needUser(req);
    if (!a2 && m === 'GET') {
      const log = (await R.lrange('whlog:' + uid, 0, 49)).map(x => parseJ(x, null)).filter(Boolean)
        .map(x => ({ ...x, payloadStored: false, replayable: false, source: 'whlog' }));
      const queue = await webhookQueueItems(uid);
      return { body: { log, queue,
        note: 'Core whlog entries do not store the payload, so they cannot be replayed as-is. Queue items keep their payload and can be replayed by id; otherwise POST /api/prem/webhooks/replay with your own url + payload.' } };
    }
    if (a2 === 'replay' && m === 'POST') {
      let url = '', payload = null, replayedFrom = '';
      if (B.id) {
        const queue = await webhookQueueItems(uid);
        const item = queue.find(x => String(x.id) === String(B.id));
        if (item) { url = item.url; payload = item.payload; replayedFrom = 'queue'; }
        else {
          const log = (await R.lrange('whlog:' + uid, 0, 49)).map(x => parseJ(x, null)).filter(Boolean);
          if (log.some(x => String(x.id) === String(B.id))) {
            fail(422, 'This log entry has no stored payload (core whlog keeps only status), so it cannot be replayed. Send url + payload explicitly, or replay a queued item by its queue id.',
              'এই log entry-তে payload সংরক্ষিত নেই, তাই replay করা যাবে না। url + payload নিজে পাঠান, অথবা queue item-এর id দিয়ে replay করুন।');
          }
          fail(404, 'Webhook queue item not found', 'Webhook queue item পাওয়া যায়নি');
        }
      } else if (B.url && B.payload && typeof B.payload === 'object') {
        url = validHttpUrl(B.url);
        if (!url) fail(422, 'url must be a public http(s) URL', 'url হতে হবে public http(s) URL');
        payload = B.payload; replayedFrom = 'explicit';
      } else {
        fail(422, 'Send {id} of a queued webhook, or {url, payload} to replay explicitly', '{id} অথবা {url, payload} পাঠান');
      }
      const log = await sendHook(uid, url, { ...payload, _replay: true, replayedAt: now() });
      await auditUser(uid, 'webhook.replay', replayedFrom + ' ' + str(url, 120) + ' ok=' + !!log.ok);
      return { body: { ok: !!log.ok, replayedFrom, url, log,
        note: 'Replay sends the payload again via core sendWebhook (signed, SSRF-checked, logged to whlog). A failed replay is queued for retry by core like a normal webhook.' } };
    }
    return null;
  }

  /* ================= 3. Scoped API keys + rotation + idempotency ================= */
  const SCOPES = ['payments:create', 'payments:read', 'refunds', 'links'];
  const pubApiKey = k => {
    if (!k) return null;
    const t = now();
    const status = k.revoked === '1' ? 'revoked'
      : num(k.graceUntil) && num(k.graceUntil) <= t ? 'revoked'
      : num(k.expiresAt) && num(k.expiresAt) <= t ? 'expired'
      : num(k.graceUntil) > t ? 'grace' : 'active';
    return { id: k.id, name: k.name || '', masked: 'ak_...' + (k.last4 || ''), last4: k.last4 || '',
      scopes: parseJ(k.scopes, []), status, created: num(k.created), expiresAt: num(k.expiresAt),
      graceUntil: num(k.graceUntil), lastUsed: num(k.lastUsed), rotatedFrom: k.rotatedFrom || '' };
  };
  async function createScopedKey(uid, name, scopes, expiresAt, rotatedFrom) {
    const key = 'ak_' + rand(20);
    const id = 'akey' + rand(6);
    const rec = { id, uid: String(uid), name: str(name || 'API key', 60), hash: sha(key), last4: key.slice(-4),
      scopes: JSON.stringify(scopes), created: now(), expiresAt: expiresAt || '', graceUntil: '',
      revoked: '', lastUsed: '', rotatedFrom: rotatedFrom || '' };
    await R.hset('prem:apikey:' + id, rec);
    await R.set('prem:apikeyhash:' + rec.hash, id);
    await R.sadd('prem:user:' + uid + ':apikeys', id);
    return { key, rec };
  }
  // Parent/core may call this to authenticate ak_ keys and enforce scopes.
  async function apiKeyAuth(key) {
    key = str(key, 200);
    if (!key.startsWith('ak_') || key.length < 12) return null;
    const id = await R.get('prem:apikeyhash:' + sha(key));
    if (!id) return null;
    const rec = await R.hgetall('prem:apikey:' + id);
    if (!rec || rec.hash !== sha(key) || rec.revoked === '1') return null;
    const t = now();
    if (num(rec.expiresAt) && num(rec.expiresAt) <= t) return null;
    if (num(rec.graceUntil) && num(rec.graceUntil) <= t) return null;
    const owner = await loadUser(rec.uid);
    if (!owner || owner.deleted === '1' || owner.suspended === '1') return null;
    try { await R.hset('prem:apikey:' + id, { lastUsed: t }); } catch {}
    return { uid: String(rec.uid), scopes: parseJ(rec.scopes, []), keyId: rec.id,
      grace: !!(num(rec.graceUntil) > t), expiresAt: num(rec.expiresAt) };
  }
  async function apiKeyRoutes(a1, a2, a3, m, B, req, q) {
    if (a1 === 'idempotency' && m === 'GET') {
      const uid = needUser(req);
      const key = str(q.key, 200);
      if (!key) fail(422, 'key query parameter is required', 'key query parameter লাগবে');
      const ref = await R.get('idem:' + uid + ':' + sha(key));
      if (!ref) return { body: { found: false, key, note: 'No payment was stored for this idempotency key (keys are kept 7 days by core).' } };
      const p = await loadPayment(ref);
      if (!p || String(p.uid) !== String(uid)) return { body: { found: false, key, ref, note: 'Idempotency record exists but the payment is gone or not yours.' } };
      return { body: { found: true, key, ref: p.ref, status: p.status, payment: pubPay(p) } };
    }
    if (a1 !== 'api-keys') return null;
    const uid = needUser(req);
    if (!a2 && m === 'POST') {
      let scopes = Array.isArray(B.scopes) ? B.scopes.map(s => str(s, 40)) : SCOPES.slice();
      const bad = scopes.filter(s => !SCOPES.includes(s));
      if (bad.length) fail(422, 'Unknown scope(s): ' + bad.join(', ') + '. Allowed: ' + SCOPES.join(', '), 'অজানা scope: ' + bad.join(', '));
      scopes = [...new Set(scopes)];
      if (!scopes.length) fail(422, 'Choose at least one scope', 'কমপক্ষে একটি scope বাছুন');
      let expiresAt = num(B.expiresAt);
      if (!expiresAt && num(B.expiresInDays) > 0) expiresAt = now() + Math.min(3650, num(B.expiresInDays)) * 86400000;
      const { key, rec } = await createScopedKey(uid, B.name, scopes, expiresAt, '');
      await auditUser(uid, 'apikey.create', rec.name + ' scopes=' + scopes.join(','));
      return { body: { ok: true, key, apiKey: pubApiKey(rec),
        note: 'Save this key now; shown once, only its hash is stored. Core must call premium.apiKeyAuth(key) and check scopes for these keys to work on API routes.' } };
    }
    if (!a2 && m === 'GET') {
      const ids = await R.smembers('prem:user:' + uid + ':apikeys');
      const list = ids.length ? (await R.hgetallMany(ids.map(i => 'prem:apikey:' + i))).filter(Boolean) : [];
      return { body: { keys: list.map(pubApiKey).sort((x, y) => y.created - x.created), allowedScopes: SCOPES } };
    }
    if (a2 === 'rotate' && m === 'POST') {
      const old = await R.hgetall('prem:apikey:' + str(B.id, 40));
      if (!old || String(old.uid) !== String(uid) || old.revoked === '1') fail(404, 'API key not found', 'API key পাওয়া যায়নি');
      const graceMinutes = clamp(num(B.graceMinutes, 60), 0, 60 * 24 * 30);
      const graceUntil = now() + graceMinutes * 60000;
      const { key, rec } = await createScopedKey(uid, old.name, parseJ(old.scopes, []), num(old.expiresAt), old.id);
      await R.hset('prem:apikey:' + old.id, { graceUntil, rotatedTo: rec.id });
      await auditUser(uid, 'apikey.rotate', old.id + ' -> ' + rec.id + ' graceMinutes=' + graceMinutes);
      return { body: { ok: true, key, apiKey: pubApiKey(rec), oldKeyId: old.id, graceUntil, graceMinutes,
        note: 'New key shown once. The old key keeps working until graceUntil, then apiKeyAuth rejects it.' } };
    }
    if (a2 === 'revoke' && m === 'POST') {
      const rec = await R.hgetall('prem:apikey:' + str(B.id, 40));
      if (!rec || String(rec.uid) !== String(uid)) fail(404, 'API key not found', 'API key পাওয়া যায়নি');
      await R.hset('prem:apikey:' + rec.id, { revoked: '1', revokedAt: now(), graceUntil: '' });
      await R.del('prem:apikeyhash:' + rec.hash);
      await auditUser(uid, 'apikey.revoke', rec.id);
      return { body: { ok: true, apiKey: pubApiKey({ ...rec, revoked: '1', graceUntil: '' }) } };
    }
    return null;
  }

  /* ================= 4. User 2FA (TOTP) + audit ================= */
  const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  function base32Encode(buf) {
    let bits = 0, val = 0, out = '';
    for (const b of buf) { val = (val << 8) | b; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } }
    if (bits > 0) out += B32[(val << (5 - bits)) & 31];
    return out;
  }
  function base32Decode(s) {
    let bits = 0, val = 0; const out = [];
    for (const ch of String(s || '').toUpperCase().replace(/[^A-Z2-7]/g, '')) {
      val = (val << 5) | B32.indexOf(ch); bits += 5;
      if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; }
    }
    return Buffer.from(out);
  }
  function totpCode(secret, atMs) {
    const ctr = Buffer.alloc(8);
    ctr.writeBigUInt64BE(BigInt(Math.floor((atMs || now()) / 30000)));
    const h = crypto.createHmac('sha1', base32Decode(secret)).update(ctr).digest();
    const o = h[h.length - 1] & 15;
    const code = ((h[o] & 127) << 24) | ((h[o + 1] & 255) << 16) | ((h[o + 2] & 255) << 8) | (h[o + 3] & 255);
    return String(code % 1000000).padStart(6, '0');
  }
  function totpVerify(secret, code, atMs) {
    code = String(code || '').replace(/\D/g, '');
    if (!secret || !/^[0-9]{6}$/.test(code)) return false;
    const t = atMs || now();
    return [-30000, 0, 30000].some(off => {
      const expect = totpCode(secret, t + off);
      return expect.length === code.length && crypto.timingSafeEqual(Buffer.from(expect), Buffer.from(code));
    });
  }
  async function twoFaRoutes(a1, a2, m, B, req, q) {
    if (a1 === 'audit' && m === 'GET') {
      const uid = needUser(req);
      const list = (await R.lrange('useraudit:' + uid, 0, 99)).map(x => parseJ(x, null)).filter(Boolean);
      return { body: { audit: list, note: 'Your own premium-module activity log (latest 100). Core actions are logged separately by core.' } };
    }
    if (a1 !== '2fa') return null;
    const uid = needUser(req);
    const us = await loadUser(uid) || {};
    if (!a2 && m === 'GET') {
      return { body: { enabled: !!(us.totpSecret && us.totpEnabled === '1'),
        pendingSetup: !!(us.totpPendingSecret && num(us.totpPendingAt) > now() - 10 * 60000),
        note: 'Enrolment is stored on your user record (totpSecret). Login-time code checking must be enforced by core.' } };
    }
    if (a2 === 'setup' && m === 'POST') {
      if (us.totpSecret && us.totpEnabled === '1') fail(409, '2FA is already enabled. Disable it first to set up again.', '2FA ইতিমধ্যে চালু আছে। আবার setup করতে আগে বন্ধ করুন।');
      const secret = base32Encode(crypto.randomBytes(20));
      await R.hset('user:' + uid, { totpPendingSecret: secret, totpPendingAt: now() });
      const g = await getGlobal().catch(() => ({}));
      const issuer = str((g && g.siteName) || 'Kryo Pay', 40);
      const label = encodeURIComponent(issuer + ':' + (us.email || us.businessName || uid));
      const otpauthUrl = 'otpauth://totp/' + label + '?secret=' + secret + '&issuer=' + encodeURIComponent(issuer) + '&digits=6&period=30';
      await auditUser(uid, '2fa.setup', 'pending secret issued');
      return { body: { ok: true, secret, otpauthUrl, expiresInMinutes: 10,
        note: 'Shown once. Add it to your authenticator app, then POST /api/prem/2fa/enable with a 6-digit code within 10 minutes.' } };
    }
    if (a2 === 'enable' && m === 'POST') {
      const pending = us.totpPendingSecret || '';
      if (!pending || num(us.totpPendingAt) <= now() - 10 * 60000) fail(422, 'No pending 2FA setup, or it expired. Run setup again.', 'Pending 2FA setup নেই বা মেয়াদ শেষ। আবার setup করুন।');
      if (!totpVerify(pending, B.code)) fail(422, 'Wrong authenticator code', 'Authenticator code সঠিক নয়');
      await R.hset('user:' + uid, { totpSecret: pending, totpEnabled: '1', totpPendingSecret: '', totpPendingAt: '' });
      await auditUser(uid, '2fa.enable', '');
      return { body: { ok: true, enabled: true, note: '2FA enabled on your account record. Core login must ask for the code (totpVerify exported for that).' } };
    }
    if (a2 === 'disable' && m === 'POST') {
      if (!us.totpSecret || us.totpEnabled !== '1') fail(409, '2FA is not enabled', '2FA চালু নেই');
      if (!totpVerify(us.totpSecret, B.code)) fail(422, 'Wrong authenticator code', 'Authenticator code সঠিক নয়');
      await R.hset('user:' + uid, { totpSecret: '', totpEnabled: '', totpPendingSecret: '', totpPendingAt: '' });
      await auditUser(uid, '2fa.disable', '');
      return { body: { ok: true, enabled: false } };
    }
    return null;
  }

  /* ================= 7. Dispute / refund center ================= */
  const pubDispute = d => d && ({ id: d.id, uid: d.uid, ref: d.ref, amount: num(d.amount), reason: d.reason || '',
    evidence: d.evidence || '', status: d.status || 'open', note: d.note || '', source: d.source || 'merchant',
    customerEmail: d.customerEmail || '', refundAmount: num(d.refundAmount), refundId: d.refundId || '',
    created: num(d.created), updated: num(d.updated || d.created) });
  const pubRefund = r => r && ({ id: r.id, uid: r.uid, disputeId: r.disputeId || '', ref: r.ref, amount: num(r.amount),
    status: r.status, walletDebited: r.walletDebited === '1', note: r.note || '', created: num(r.created), updated: num(r.updated || r.created) });
  async function createDispute(fields) {
    const id = 'DSP' + rand(6).toUpperCase();
    const rec = { id, status: 'open', refundAmount: '', refundId: '', note: '', created: now(), updated: now(), ...fields };
    await R.hset('prem:dispute:' + id, rec);
    await R.zadd('prem:user:' + rec.uid + ':disputes', rec.created, id);
    await R.zadd('prem:disputes:all', rec.created, id);
    return rec;
  }
  async function disputeAct(actorUid, isAdmin, B) {
    const d = await R.hgetall('prem:dispute:' + str(B.id, 40));
    if (!d || (!isAdmin && String(d.uid) !== String(actorUid))) fail(404, 'Dispute not found', 'Dispute পাওয়া যায়নি');
    const status = ['open', 'reviewing', 'resolved', 'rejected'].includes(B.status) ? B.status : d.status;
    const upd = { status, note: B.note !== undefined ? str(B.note, 500) : (d.note || ''), updated: now() };
    let refund = null;
    const refundAmount = money(num(B.refundAmount));
    if (refundAmount > 0) {
      if (refundAmount > num(d.amount)) fail(422, 'Refund cannot be more than the payment amount', 'Refund পেমেন্টের পরিমাণের বেশি হতে পারে না');
      const rid = 'RFD' + rand(6).toUpperCase();
      refund = { id: rid, uid: String(d.uid), disputeId: d.id, ref: d.ref, amount: refundAmount,
        status: 'pending_manual_payout', walletDebited: '', note: str(B.note, 300), created: now(), updated: now() };
      if (B.refundFromWallet === true) {
        if (typeof C.walletLedger !== 'function') fail(503, 'Wallet is not wired in core, so refundFromWallet cannot run', 'Wallet core-এ যুক্ত নেই');
        const owner = await loadUser(d.uid) || {};
        if (num(owner.balance) < refundAmount) fail(402, 'Wallet balance is not enough for this refund debit', 'এই refund-এর জন্য wallet balance যথেষ্ট নয়');
        await C.walletLedger(d.uid, 'dispute-refund', -refundAmount, 'Dispute ' + d.id + ' refund (manual payout to customer still required)', d.ref);
        refund.walletDebited = '1';
        refund.status = 'wallet_debited_manual_payout_pending';
      }
      await R.hset('prem:refund:' + rid, refund);
      await R.zadd('prem:user:' + d.uid + ':refunds', refund.created, rid);
      upd.refundAmount = refundAmount; upd.refundId = rid;
      try { await R.hset('payment:' + d.ref, { premRefundStatus: refund.status, premRefundAmount: refundAmount }); } catch {}
    }
    await R.hset('prem:dispute:' + d.id, upd);
    await auditUser(d.uid, 'dispute.act', d.id + ' status=' + status + (refund ? ' refund=' + refundAmount + ' ' + refund.status : ''));
    if (isAdmin) await audit('prem-dispute-act', d.id + ' status=' + status);
    return { dispute: pubDispute({ ...d, ...upd }), refund: refund ? pubRefund(refund) : null,
      note: refund
        ? (refund.walletDebited === '1'
          ? 'Merchant wallet was debited. Paying the customer back (bKash/Nagad/bank) is still a manual step by the merchant/admin; this module does not move money to the customer.'
          : 'Refund recorded as pending manual payout. No money was moved automatically.')
        : 'Dispute updated. No money was moved.' };
  }
  async function disputeRoutes(a1, a2, m, B, req, q) {
    if (a1 !== 'disputes') return null;
    const uid = needUser(req);
    if (!a2 && m === 'POST') {
      const p = await ownPayment(uid, B.ref);
      const reason = str(B.reason, 500);
      if (reason.length < 3) fail(422, 'Enter a dispute reason', 'Dispute-এর কারণ লিখুন');
      const rec = await createDispute({ uid: String(uid), ref: p.ref, amount: num(p.amount), reason,
        evidence: str(B.evidence, 1000), source: 'merchant', customerEmail: p.customerEmail || '' });
      await auditUser(uid, 'dispute.create', rec.id + ' ref=' + p.ref);
      return { body: { ok: true, dispute: pubDispute(rec) } };
    }
    if (!a2 && m === 'GET') {
      const ids = await R.zrevrange('prem:user:' + uid + ':disputes', 0, 199);
      const list = ids.length ? (await R.hgetallMany(ids.map(i => 'prem:dispute:' + i))).filter(Boolean) : [];
      const rids = await R.zrevrange('prem:user:' + uid + ':refunds', 0, 199);
      const refunds = rids.length ? (await R.hgetallMany(rids.map(i => 'prem:refund:' + i))).filter(Boolean) : [];
      return { body: { disputes: list.map(pubDispute), refunds: refunds.map(pubRefund),
        note: 'Refunds here are tracking records. Customer payout is manual unless walletDebited is true, and even then the merchant must send the money to the customer.' } };
    }
    if (a2 === 'act' && m === 'POST') {
      const out = await disputeAct(uid, false, B);
      return { body: { ok: true, ...out } };
    }
    return null;
  }

  /* ================= 8. Split payout (recording only) ================= */
  function splitConfigOf(us) {
    const s = parseJ(us && us.premSplits, {});
    return { enabled: s.enabled === true, parts: Array.isArray(s.parts) ? s.parts : [] };
  }
  function validateSplits(B) {
    const partsIn = Array.isArray(B.parts) ? B.parts : [];
    if (partsIn.length > 20) fail(422, 'At most 20 split parts', 'সর্বোচ্চ ২০টি split part');
    const parts = partsIn.map(x => ({ name: str(x && x.name, 60), percent: money(num(x && x.percent)),
      phone: str(x && x.phone, 20).replace(/[^0-9+]/g, '') }));
    for (const p of parts) {
      if (!p.name) fail(422, 'Each split part needs a name', 'প্রতিটি split part-এর নাম লাগবে');
      if (!(p.percent > 0) || p.percent > 100) fail(422, 'Each split percent must be above 0 and at most 100', 'প্রতিটি split percent ০-এর বেশি ও সর্বোচ্চ ১০০ হতে হবে');
    }
    const totalPercent = money(parts.reduce((a, p) => a + p.percent, 0));
    if (totalPercent > 100) fail(422, 'Split percents add up to ' + totalPercent + '%, more than 100%', 'Split percent যোগফল ' + totalPercent + '%, ১০০%-এর বেশি');
    return { enabled: B.enabled === true || B.enabled === '1', parts, totalPercent };
  }
  function splitBreakdown(amount, parts) {
    const total = money(amount);
    const rows = parts.map(p => ({ name: p.name, phone: p.phone || '', percent: p.percent,
      amount: money(total * p.percent / 100), payoutStatus: 'manual_pending' }));
    const allocated = money(rows.reduce((a, r) => a + r.amount, 0));
    return { total, parts: rows, allocated, merchantRemainder: money(total - allocated),
      merchantPercent: money(100 - parts.reduce((a, p) => a + p.percent, 0)) };
  }
  async function splitRoutes(a1, a2, m, B, req, q) {
    if (a1 !== 'splits') return null;
    const uid = needUser(req);
    if (!a2 && m === 'GET') {
      const us = await loadUser(uid) || {};
      const cfg = splitConfigOf(us);
      const log = (await R.lrange('prem:splitlog:' + uid, 0, 49)).map(x => parseJ(x, null)).filter(Boolean);
      return { body: { ...cfg, totalPercent: money(cfg.parts.reduce((a, p) => a + num(p.percent), 0)), log,
        note: 'Splits are recorded only. Paying each part is manual by the merchant; nothing is sent automatically.' } };
    }
    if (!a2 && m === 'POST') {
      const cfg = validateSplits(B);
      await R.hset('user:' + uid, { premSplits: JSON.stringify({ enabled: cfg.enabled, parts: cfg.parts }) });
      await auditUser(uid, 'splits.config', 'enabled=' + cfg.enabled + ' parts=' + cfg.parts.length + ' totalPercent=' + cfg.totalPercent);
      return { body: { ok: true, ...cfg } };
    }
    if (a2 === 'apply' && m === 'POST') {
      const p = await ownPayment(uid, B.ref);
      if (p.status !== 'paid') fail(422, 'Split can be applied only to a paid payment', 'শুধু paid পেমেন্টে split apply করা যাবে');
      const existing = await R.hgetall('prem:splitlog:' + p.ref);
      if (existing && String(existing.uid) === String(uid)) {
        return { body: { ok: true, alreadyApplied: true, ref: p.ref, breakdown: parseJ(existing.breakdown, {}),
          payoutStatus: 'manual_pending', note: 'This payment was already split; the stored breakdown is returned so it is not recorded twice.' } };
      }
      const us = await loadUser(uid) || {};
      const cfg = splitConfigOf(us);
      if (!cfg.enabled || !cfg.parts.length) fail(422, 'Split payout is not enabled or has no parts. Save a split config first.', 'Split payout চালু নেই বা part নেই। আগে split config সেভ করুন।');
      const breakdown = splitBreakdown(num(p.amount), cfg.parts);
      const rec = { ref: p.ref, uid: String(uid), total: breakdown.total, breakdown: JSON.stringify(breakdown),
        payoutStatus: 'manual_pending', created: now() };
      await R.hset('prem:splitlog:' + p.ref, rec);
      for (const row of breakdown.parts) {
        await R.lpush('prem:splitlog:' + uid, JSON.stringify({ ref: p.ref, ...row, at: rec.created }));
      }
      await R.ltrim('prem:splitlog:' + uid, 0, 199);
      await auditUser(uid, 'splits.apply', p.ref + ' total=' + breakdown.total);
      return { body: { ok: true, ref: p.ref, breakdown, payoutStatus: 'manual_pending',
        note: 'Recording only: pay each part manually (for example by bKash/Nagad to the listed phone), then mark it done in your own records.' } };
    }
    return null;
  }

  /* ================= 9. Escrow (record-only hold) ================= */
  const pubEscrow = e => e && ({ id: e.id, uid: e.uid, ref: e.ref, amount: num(e.amount), status: e.status,
    releaseAfterDays: num(e.releaseAfterDays), releaseAt: num(e.releaseAt),
    releasable: e.status === 'held' && num(e.releaseAt) > 0 && num(e.releaseAt) <= now(),
    created: num(e.created), releasedAt: num(e.releasedAt), releaseVia: e.releaseVia || '',
    custody: 'none_record_only' });
  async function escrowRoutes(a1, a2, m, B, req, q) {
    if (a1 !== 'escrow') return null;
    const uid = needUser(req);
    if (!a2 && m === 'POST') {
      const p = await ownPayment(uid, B.ref);
      if (p.status !== 'paid') fail(422, 'Escrow hold needs a paid payment', 'Escrow hold-এর জন্য paid পেমেন্ট লাগবে');
      const ids = await R.zrevrange('prem:user:' + uid + ':escrows', 0, 199);
      const mine = ids.length ? (await R.hgetallMany(ids.map(i => 'prem:escrow:' + i))).filter(Boolean) : [];
      if (mine.some(e => e.ref === p.ref && e.status === 'held')) fail(409, 'This payment already has a held escrow record', 'এই পেমেন্টে ইতিমধ্যে held escrow record আছে');
      const days = clamp(Math.floor(num(B.releaseAfterDays, 7)), 0, 365);
      const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
      const id = 'ESC' + rand(6).toUpperCase();
      const rec = { id, uid: String(uid), ref: p.ref, amount: num(p.amount), status: 'held',
        releaseAfterDays: days, releaseAt: now() + days * 86400000, codeHash: sha(code),
        created: now(), releasedAt: '', releaseVia: '' };
      await R.hset('prem:escrow:' + id, rec);
      await R.zadd('prem:user:' + uid + ':escrows', rec.created, id);
      await auditUser(uid, 'escrow.hold', id + ' ref=' + p.ref + ' days=' + days);
      return { body: { ok: true, escrow: pubEscrow(rec), confirmCode: code,
        note: 'Confirm code shown once: share it with the buyer; the buyer confirms delivery at POST /api/prem-public/escrow/confirm. This is a record-only hold: the platform does not custody the money, which already went to your own number/account.' } };
    }
    if (!a2 && m === 'GET') {
      const ids = await R.zrevrange('prem:user:' + uid + ':escrows', 0, 199);
      const list = ids.length ? (await R.hgetallMany(ids.map(i => 'prem:escrow:' + i))).filter(Boolean) : [];
      return { body: { escrows: list.map(pubEscrow),
        note: 'Record-only holds. Release/refund here changes the record; moving money back to a buyer is manual.' } };
    }
    if (a2 === 'release' && m === 'POST') {
      const e = await R.hgetall('prem:escrow:' + str(B.id, 40));
      if (!e || String(e.uid) !== String(uid)) fail(404, 'Escrow record not found', 'Escrow record পাওয়া যায়নি');
      if (e.status !== 'held') fail(409, 'Escrow is already ' + e.status, 'Escrow ইতিমধ্যে ' + e.status);
      const refund = B.action === 'refund';
      const upd = { status: refund ? 'refunded' : 'released', releasedAt: now(), releaseVia: 'merchant' };
      await R.hset('prem:escrow:' + e.id, upd);
      await auditUser(uid, refund ? 'escrow.refund' : 'escrow.release', e.id);
      return { body: { ok: true, escrow: pubEscrow({ ...e, ...upd }),
        note: refund ? 'Marked refunded in records. Sending the money back to the buyer is manual.' : 'Marked released in records.' } };
    }
    return null;
  }

  /* ================= 10. Accounting ================= */
  function accountingSummary(pays, bounds, vatRate) {
    const paid = pays.filter(p => p.status === 'paid');
    const inMonth = paid.filter(p => { const t = num(p.paidAt) || num(p.created); return t >= bounds.start && t < bounds.end; });
    const before = paid.filter(p => (num(p.paidAt) || num(p.created)) < bounds.start);
    const sum = (list, f) => money(list.reduce((a, p) => a + f(p), 0));
    const gross = sum(inMonth, p => num(p.amount));
    const fees = sum(inMonth, p => num(p.feeAmount));
    const net = money(gross - fees);
    const opening = money(sum(before, p => num(p.amount)) - sum(before, p => num(p.feeAmount)));
    const byMethod = {};
    for (const p of inMonth) {
      const k = p.method || 'unknown';
      byMethod[k] = byMethod[k] || { count: 0, gross: 0, fees: 0, net: 0 };
      byMethod[k].count++; byMethod[k].gross = money(byMethod[k].gross + num(p.amount));
      byMethod[k].fees = money(byMethod[k].fees + num(p.feeAmount));
      byMethod[k].net = money(byMethod[k].gross - byMethod[k].fees);
    }
    return { month: bounds.label, gross, fees, net, vatRate, vatEstimate: money(fees * vatRate / 100),
      count: inMonth.length, byMethod, closing: { opening, closing: money(opening + net) },
      rows: inMonth.slice().sort((a, b) => (num(a.paidAt) || num(a.created)) - (num(b.paidAt) || num(b.created))) };
  }
  async function accountingRoutes(a1, a2, m, B, req, q) {
    if (a1 !== 'accounting') return null;
    const uid = needUser(req);
    const us = await loadUser(uid) || {};
    const bounds = monthBounds(q.month || B.month);
    const vatRate = clamp(num(q.vatRate !== undefined ? q.vatRate : (us.premVatRate !== undefined && us.premVatRate !== '' ? us.premVatRate : 15), 15), 0, 100);
    const pays = await userPayments(uid, 2000);
    const s = accountingSummary(pays, bounds, vatRate);
    if (!a2 && m === 'GET') {
      const { rows, ...summary } = s;
      return { body: { ...summary, currency: 'BDT',
        note: 'Paid payments only, month by Asia/Dhaka date. vatEstimate is vatRate% of recorded fees, an estimate for your accountant, not a tax filing.' } };
    }
    if (a2 === 'export' && m === 'GET') {
      const format = q.format === 'tally' ? 'tally' : 'csv';
      let rows;
      if (format === 'tally') {
        rows = [['Date', 'Voucher', 'Party', 'Method', 'Debit', 'Credit', 'Narration']];
        for (const p of s.rows) {
          const date = dhakaDate(num(p.paidAt) || num(p.created));
          const party = p.customerName || p.customerEmail || p.customerPhone || 'Customer';
          const fee = money(num(p.feeAmount)), gross = money(num(p.amount)), net = money(gross - fee);
          rows.push([date, p.ref, party, p.method || '', net, '', 'Payment received ' + p.ref + (p.note ? ' - ' + p.note : '')]);
          if (fee > 0) rows.push([date, p.ref, 'Gateway fee', p.method || '', fee, '', 'Fee on ' + p.ref + ' (VAT estimate ' + money(fee * vatRate / 100) + ' at ' + vatRate + '%)']);
          rows.push([date, p.ref, party, p.method || '', '', gross, 'Sales ' + p.ref]);
        }
      } else {
        rows = [['Date', 'Ref', 'Method', 'Customer', 'Amount', 'Fee', 'Net', 'Status', 'Note']];
        for (const p of s.rows) {
          rows.push([dhakaDate(num(p.paidAt) || num(p.created)), p.ref, p.method || '',
            p.customerName || p.customerEmail || p.customerPhone || '', money(num(p.amount)),
            money(num(p.feeAmount)), money(num(p.amount) - num(p.feeAmount)), p.status, p.note || '']);
        }
      }
      await auditUser(uid, 'accounting.export', bounds.label + ' format=' + format + ' rows=' + (rows.length - 1));
      return { body: { ok: true, format, month: bounds.label, filename: 'kryopay-' + format + '-' + bounds.label + '.csv',
        csv: toCsv(rows), rowCount: rows.length - 1,
        note: format === 'tally'
          ? 'Tally-ready columns Date,Voucher,Party,Method,Debit,Credit,Narration. Map Party/fee ledgers in Tally before import; VAT line is an estimate.'
          : 'CSV is formula-injection safe (leading = + @ - cells are quoted).' } };
    }
    return null;
  }

  /* ================= 11. POS ================= */
  async function posRoutes(a1, a2, m, B, req, q) {
    if (a1 !== 'pos') return null;
    const uid = needUser(req);
    if (a2 === 'sale' && m === 'POST') {
      if (typeof C.createPayment !== 'function') fail(503, 'createPayment is not wired in core', 'createPayment core-এ যুক্ত নেই');
      const amount = money(num(B.amount));
      if (!(amount >= 1)) fail(422, 'Amount must be at least 1', 'পরিমাণ কমপক্ষে ১ হতে হবে');
      const out = await C.createPayment(uid, amount, str(B.note || 'POS sale', 200), '', '',
        { source: 'pos', purpose: 'pos', customerName: str(B.customerName, 100),
          customerPhone: str(B.customerPhone, 20), customerEmail: str(B.customerEmail, 100).toLowerCase() });
      const ref = typeof out === 'string' ? out : (out && out.ref);
      if (!ref) fail(502, 'Payment creation did not return a reference', 'পেমেন্ট তৈরি হয়নি');
      const url = checkoutUrl(req, ref);
      await auditUser(uid, 'pos.sale', ref + ' amount=' + amount);
      return { body: { ok: true, ref, amount, checkoutUrl: url, qrText: url,
        note: 'Show qrText as a QR code at the counter; the customer pays on the normal checkout page.' } };
    }
    if (a2 === 'receipt' && m === 'GET') {
      const p = await ownPayment(uid, q.ref);
      const us = await loadUser(uid) || {};
      return { body: { receipt: { ref: p.ref, merchant: us.businessName || us.name || '', amount: num(p.amount),
        payAmount: num(p.payAmount || p.amount), feeAmount: num(p.feeAmount), status: p.status,
        method: p.method || '', note: p.note || '', customerName: p.customerName || '',
        created: num(p.created), paidAt: num(p.paidAt), checkoutUrl: checkoutUrl(req, p.ref), sandbox: false } } };
    }
    return null;
  }

  /* ================= 12. Dunning (payment reminders) ================= */
  function dunningConfigOf(us) {
    const s = parseJ(us && us.premDunning, {});
    return { enabled: s.enabled === true, maxRetries: clamp(Math.floor(num(s.maxRetries, 3)), 1, 20),
      intervalDays: clamp(num(s.intervalDays, 3), 0, 90) };
  }
  const pubDunningJob = j => j && ({ id: j.id, uid: j.uid, customerEmail: j.customerEmail || '',
    customerPhone: j.customerPhone || '', amount: num(j.amount), note: j.note || '', status: j.status,
    attempts: num(j.attempts), dueAt: num(j.dueAt), nextAt: num(j.nextAt), lastRef: j.lastRef || '',
    lastCheckoutUrl: j.lastCheckoutUrl || '', lastEmailSent: j.lastEmailSent === '1',
    whatsappUrl: j.whatsappUrl || '', lastError: j.lastError || '', created: num(j.created) });
  function waLink(phone, text) {
    let d = String(phone || '').replace(/\D/g, '');
    if (!d) return '';
    if (d.startsWith('0')) d = '88' + d;
    if (d.length < 10) return '';
    return 'https://wa.me/' + d + '?text=' + encodeURIComponent(text);
  }
  async function processDunning(opts) {
    opts = opts || {};
    const limit = clamp(Math.floor(num(opts.limit, 50)), 1, 200);
    const ids = await R.zrange('prem:dunning:due', 0, 199);
    const results = [];
    let processed = 0;
    for (const id of ids) {
      if (processed >= limit) break;
      const job = await R.hgetall('prem:dunningjob:' + id);
      if (!job || ['done', 'cancelled', 'exhausted'].includes(job.status)) { await R.zrem('prem:dunning:due', id); continue; }
      if (opts.uid && String(job.uid) !== String(opts.uid)) continue;
      if (num(job.nextAt) > now()) continue;
      const owner = await loadUser(job.uid) || {};
      const cfg = dunningConfigOf(owner);
      if (!cfg.enabled) { results.push({ jobId: id, skipped: true, reason: 'dunning disabled for merchant' }); continue; }
      processed++;
      const attempts = num(job.attempts) + 1;
      let ref = '', url = '', emailSent = false, err = '';
      try {
        if (typeof C.createPayment !== 'function') throw new Error('createPayment not wired in core');
        const out = await C.createPayment(job.uid, num(job.amount), str(job.note || 'Payment reminder', 200), '', '',
          { source: 'dunning', purpose: 'dunning', customerEmail: job.customerEmail || '', customerPhone: job.customerPhone || '' });
        ref = typeof out === 'string' ? out : (out && out.ref) || '';
        if (!ref) throw new Error('payment creation returned no reference');
        url = checkoutUrl(null, ref);
      } catch (e) { err = str(e && e.message, 160); }
      const merchant = owner.businessName || owner.name || 'the merchant';
      const text = 'Payment reminder from ' + merchant + ': BDT ' + num(job.amount) +
        (job.note ? ' (' + job.note + ')' : '') + (url ? '. Pay here: ' + url : '.');
      if (!err && job.customerEmail && emailProviderSet()) {
        try { emailSent = !!(await sendEmail(job.customerEmail, 'Payment reminder - ' + merchant, text)); } catch { emailSent = false; }
      }
      const whatsappUrl = waLink(job.customerPhone, text);
      const exhausted = attempts >= cfg.maxRetries;
      const nextAt = exhausted ? 0 : now() + Math.max(0, cfg.intervalDays) * attempts * 86400000;
      const upd = { attempts, status: err ? (exhausted ? 'exhausted' : 'scheduled') : (exhausted ? 'exhausted' : 'reminded'),
        lastRef: ref || job.lastRef || '', lastCheckoutUrl: url || job.lastCheckoutUrl || '',
        lastEmailSent: emailSent ? '1' : '', whatsappUrl, lastError: err, nextAt, lastAttemptAt: now() };
      await R.hset('prem:dunningjob:' + id, upd);
      if (exhausted) await R.zrem('prem:dunning:due', id);
      else await R.zadd('prem:dunning:due', nextAt, id);
      await auditUser(job.uid, 'dunning.remind', id + ' attempt=' + attempts + ' ref=' + ref + (err ? ' error=' + err : ''));
      if (url && job.customerPhone) { try { await sendTelegram(job.uid, 'Dunning reminder created for ' + job.customerPhone + ': ' + url); } catch {} }
      results.push({ jobId: id, uid: String(job.uid), ref, checkoutUrl: url, emailSent,
        emailNote: job.customerEmail ? (emailProviderSet() ? (emailSent ? 'Email sent via configured provider.' : 'Email provider configured but send failed.') : 'No email provider configured, so no email was sent.') : 'No customer email on the job.',
        whatsappUrl, whatsappNote: whatsappUrl ? 'Open this wa.me link to send the reminder yourself; there is no WhatsApp API sending here.' : 'No usable customer phone, so no WhatsApp link.',
        attempts, status: upd.status, nextAt, error: err });
    }
    return { processed, results,
      note: 'Each due job creates a fresh payment link and retries with backoff (intervalDays x attempt) until maxRetries. A job stops early only if you cancel it; paying an old link does not auto-cancel the job.' };
  }
  async function dunningRoutes(a1, a2, m, B, req, q) {
    if (a1 !== 'dunning') return null;
    const uid = needUser(req);
    const us = await loadUser(uid) || {};
    if (!a2 && m === 'GET') {
      const ids = await R.zrevrange('prem:user:' + uid + ':dunningjobs', 0, 199);
      const jobs = ids.length ? (await R.hgetallMany(ids.map(i => 'prem:dunningjob:' + i))).filter(Boolean) : [];
      return { body: { config: dunningConfigOf(us), jobs: jobs.map(pubDunningJob),
        emailProviderSet: !!emailProviderSet(),
        note: 'Reminders create payment links and send email only if a provider is configured. WhatsApp is a manual wa.me link, not API sending.' } };
    }
    if (!a2 && m === 'POST') {
      const cfg = { enabled: B.enabled === true || B.enabled === '1',
        maxRetries: clamp(Math.floor(num(B.maxRetries, 3)), 1, 20),
        intervalDays: clamp(num(B.intervalDays, 3), 0, 90) };
      await R.hset('user:' + uid, { premDunning: JSON.stringify(cfg) });
      await auditUser(uid, 'dunning.config', JSON.stringify(cfg));
      return { body: { ok: true, config: cfg } };
    }
    if (a2 === 'job' && m === 'POST') {
      const amount = money(num(B.amount));
      if (!(amount >= 1)) fail(422, 'Amount must be at least 1', 'পরিমাণ কমপক্ষে ১ হতে হবে');
      const email = str(B.customerEmail, 100).toLowerCase();
      const phone = str(B.customerPhone, 20).replace(/[^0-9+]/g, '');
      if (email && !emailOk(email)) fail(422, 'Customer email is not valid', 'Customer email সঠিক নয়');
      if (!email && !phone) fail(422, 'Give customerEmail or customerPhone for the reminder', 'Reminder-এর জন্য customerEmail বা customerPhone দিন');
      const dueAt = num(B.dueAt) || now();
      const id = 'DUN' + rand(6).toUpperCase();
      const rec = { id, uid: String(uid), customerEmail: email, customerPhone: phone, amount,
        note: str(B.note, 200), status: 'scheduled', attempts: 0, dueAt, nextAt: dueAt,
        lastRef: '', lastCheckoutUrl: '', lastEmailSent: '', whatsappUrl: '', lastError: '', created: now() };
      await R.hset('prem:dunningjob:' + id, rec);
      await R.zadd('prem:dunning:due', dueAt, id);
      await R.zadd('prem:user:' + uid + ':dunningjobs', rec.created, id);
      await auditUser(uid, 'dunning.job.create', id + ' amount=' + amount);
      return { body: { ok: true, job: pubDunningJob(rec),
        note: dunningConfigOf(us).enabled ? 'Job scheduled. It runs when core cron calls processDunning(), or POST /api/prem/dunning/process.' : 'Job saved, but dunning is disabled in your config, so it will be skipped until you enable it.' } };
    }
    if (a2 === 'job-cancel' && m === 'POST') {
      const job = await R.hgetall('prem:dunningjob:' + str(B.id, 40));
      if (!job || String(job.uid) !== String(uid)) fail(404, 'Dunning job not found', 'Dunning job পাওয়া যায়নি');
      await R.hset('prem:dunningjob:' + job.id, { status: 'cancelled', nextAt: 0 });
      await R.zrem('prem:dunning:due', job.id);
      await auditUser(uid, 'dunning.job.cancel', job.id);
      return { body: { ok: true, job: pubDunningJob({ ...job, status: 'cancelled', nextAt: 0 }) } };
    }
    if (a2 === 'process' && m === 'POST') {
      const out = await processDunning({ uid, limit: num(B.limit, 50) });
      return { body: { ok: true, ...out } };
    }
    return null;
  }

  /* ================= 13. Trust page + reviews ================= */
  async function resolveMerchant(slugOrUid) {
    const raw = str(slugOrUid, 80);
    if (!raw) return null;
    const direct = await loadUser(raw);
    if (direct && direct.deleted !== '1') return { uid: raw, us: direct };
    const slug = raw.toLowerCase().replace(/[^a-z0-9-]/g, '');
    for (const key of ['shopslug:' + slug, 'b7page:slug:' + slug]) {
      const uid = await R.get(key);
      if (uid) { const us = await loadUser(uid); if (us && us.deleted !== '1') return { uid: String(uid), us }; }
    }
    return null;
  }
  async function trustData(uid, us) {
    const pays = await userPayments(uid, 2000);
    const paid = pays.filter(p => p.status === 'paid').length;
    const failed = pays.filter(p => p.status === 'failed').length;
    const decided = paid + failed;
    const rids = await R.zrevrange('prem:user:' + uid + ':reviews', 0, 49);
    const reviews = rids.length ? (await R.hgetallMany(rids.map(i => 'prem:review:' + i))).filter(Boolean) : [];
    const avg = reviews.length ? Math.round(reviews.reduce((a, r) => a + num(r.rating), 0) / reviews.length * 10) / 10 : 0;
    return { uid: String(uid), merchant: us.businessName || us.name || '',
      verifiedBadge: us.verifiedBadge === '1', memberSince: num(us.created),
      successRate: decided ? Math.round(paid / decided * 1000) / 10 : null,
      successSample: decided, totalPaid: paid, totalFailed: failed,
      avgRating: avg, reviewCount: reviews.length,
      reviews: reviews.slice(0, 20).map(r => ({ rating: num(r.rating), text: r.text || '', name: r.name || 'Customer', at: num(r.created) })) };
  }
  async function trustRoutes(a1, a2, m, B, req, q) {
    if (a1 !== 'trust') return null;
    const uid = needUser(req);
    const us = await loadUser(uid) || {};
    if (!a2 && m === 'GET') {
      const data = await trustData(uid, us);
      return { body: { public: us.premTrustPublic !== '0', trust: data,
        trustUrl: originOf(req) + '/app.html#/trust/' + uid,
        note: 'Trust page is public unless you turn it off. It shows aggregate counts and reviews only, never customer emails or amounts per payment.' } };
    }
    if (!a2 && m === 'POST') {
      const pub = B.public === undefined ? (B.enabled === true || B.enabled === '1') : (B.public === true || B.public === '1');
      await R.hset('user:' + uid, { premTrustPublic: pub ? '1' : '0' });
      await auditUser(uid, 'trust.toggle', 'public=' + pub);
      return { body: { ok: true, public: pub } };
    }
    return null;
  }

  /* ================= 14. Priority support ================= */
  function onboardingOf(us, hasPayment) {
    const wallets = parseJ(us.wallets, {});
    const hasWallet = Object.values(wallets).some(w => w && (w.number || w.uid || w.address || w.trc20 || w.bep20));
    const items = [
      { key: 'businessName', label: 'Business name set', done: !!us.businessName },
      { key: 'phone', label: 'Phone number set', done: !!us.phone },
      { key: 'wallet', label: 'At least one payment method number saved', done: hasWallet },
      { key: 'supportWhatsapp', label: 'Support WhatsApp set', done: !!us.supportWhatsapp },
      { key: 'supportContact', label: 'Support contact set', done: !!(us.supportContact || us.supportEmail) },
      { key: 'webhookOrTelegram', label: 'Webhook or Telegram notifications set', done: !!(us.webhookUrl || us.telegramChatId) },
      { key: 'logo', label: 'Logo uploaded', done: !!us.logo },
      { key: 'firstPayment', label: 'First payment link created', done: !!hasPayment },
      { key: 'twoFactor', label: '2FA enabled', done: !!(us.totpSecret && us.totpEnabled === '1') },
    ];
    const done = items.filter(i => i.done).length;
    return { items, done, total: items.length, percent: Math.round(done / items.length * 100) };
  }
  async function supportRoutes(a1, a2, m, B, req, q) {
    if (a1 !== 'support') return null;
    const uid = needUser(req);
    const us = await loadUser(uid) || {};
    const plan = planOf(us);
    if (!a2 && m === 'GET') {
      const refs = await R.zrevrange('user:' + uid + ':payments', 0, 0);
      const cids = await R.zrevrange('prem:user:' + uid + ':concierge', 0, 19);
      const concierge = cids.length ? (await R.hgetallMany(cids.map(i => 'prem:concierge:' + i))).filter(Boolean) : [];
      return { body: { plan, slaHours: slaOf(plan), priority: priorityOf(plan),
        onboarding: onboardingOf(us, refs.length > 0),
        concierge: concierge.map(c => ({ id: c.id, topic: c.topic || '', preferredTime: c.preferredTime || '', status: c.status, created: num(c.created) })),
        note: 'SLA is a response-time target by plan (business 2h, pro 4h, others 24h), not a guaranteed resolution time.' } };
    }
    if (a2 === 'ticket' && m === 'POST') {
      const subject = str(B.subject, 150);
      const message = str(B.message, 3000);
      if (subject.length < 3) fail(422, 'Enter a ticket subject', 'টিকিটের বিষয় দিন');
      if (message.length < 5) fail(422, 'Write your message (at least 5 characters)', 'আপনার বার্তা লিখুন (কমপক্ষে ৫ অক্ষর)');
      const category = ['general', 'payment', 'technical', 'billing', 'account', 'other'].includes(str(B.category, 20).toLowerCase())
        ? str(B.category, 20).toLowerCase() : 'general';
      const seq = await R.incr('seq:ticket');
      const id = 'T' + seq;
      const priority = priorityOf(plan);
      const tk = { id, uid: String(uid), userName: us.businessName || us.name || '', userEmail: us.email || '',
        subject, category, priority, status: 'open',
        messages: JSON.stringify([{ from: 'user', name: us.businessName || us.name || '', text: message, at: now() }]),
        created: now(), updated: now() };
      await R.hset('ticket:' + id, tk);
      await R.zadd('tickets:all', tk.created, id);
      await R.zadd('user:' + uid + ':tickets', tk.created, id);
      await auditUser(uid, 'support.ticket', id + ' priority=' + priority);
      return { body: { ok: true, ticket: { id, subject, category, priority, status: 'open', created: tk.created },
        plan, slaHours: slaOf(plan),
        note: 'Ticket saved in the normal ticket system (visible in your tickets and admin). Priority was set from your plan.' } };
    }
    if (a2 === 'concierge' && m === 'POST') {
      const topic = str(B.topic, 200);
      if (topic.length < 3) fail(422, 'Enter a concierge topic', 'Concierge topic লিখুন');
      const id = 'CON' + rand(6).toUpperCase();
      const rec = { id, uid: String(uid), topic, preferredTime: str(B.preferredTime, 100),
        plan, status: 'requested', created: now() };
      await R.hset('prem:concierge:' + id, rec);
      await R.zadd('prem:concierge:all', rec.created, id);
      await R.zadd('prem:user:' + uid + ':concierge', rec.created, id);
      await pushNotif(uid, 'support', 'Concierge request received', 'Concierge অনুরোধ পাওয়া গেছে', topic);
      await audit('prem-concierge', id + ' uid=' + uid + ' topic=' + topic);
      await auditUser(uid, 'support.concierge', id + ' ' + topic);
      return { body: { ok: true, concierge: { id, topic, preferredTime: rec.preferredTime, status: 'requested', created: rec.created },
        note: 'Booking request stored for the support team; this does not book a calendar slot by itself. Support confirms the time.' } };
    }
    return null;
  }

  /* ================= 15. Routing v2 (advisory scores) ================= */
  async function routingScores(uid) {
    const pays = await userPayments(uid, 2000);
    const stats = {};
    for (const p of pays) {
      const k = p.method || '';
      if (!k) continue;
      stats[k] = stats[k] || { paid: 0, failed: 0, verifying: 0, other: 0 };
      if (p.status === 'paid') stats[k].paid++;
      else if (p.status === 'failed') stats[k].failed++;
      else if (p.status === 'verifying') stats[k].verifying++;
      else stats[k].other++;
    }
    let methods = [];
    if (typeof C.merchantMethods === 'function') {
      try { methods = await C.merchantMethods(uid, '', 0) || []; } catch { methods = []; }
    }
    const byKey = {};
    for (const mm of methods) {
      const numbers = Array.isArray(mm.numbers) ? mm.numbers : [];
      const bestPct = numbers.length ? Math.min(...numbers.map(n => num(n.limitPercent))) : num(mm.limitPercent);
      const hasLimit = numbers.some(n => num(n.limitDay) > 0 || num(n.limitMonth) > 0) || num(mm.limitDay) > 0;
      byKey[mm.key] = { key: mm.key, name: mm.name || mm.key, configured: !!mm.configured,
        limitPercent: bestPct, limitHeadroom: hasLimit ? clamp(1 - bestPct / 100, 0, 1) : 1,
        limitReached: !!mm.limitReached,
        numbers: numbers.map(n => ({ number: n.number || '', dayUsed: num(n.dayUsed), limitDay: num(n.limitDay),
          monthUsed: num(n.monthUsed), limitMonth: num(n.limitMonth), limitPercent: num(n.limitPercent),
          eligible: n.eligible !== false })) };
    }
    for (const k of Object.keys(stats)) {
      if (!byKey[k]) byKey[k] = { key: k, name: k, configured: false, limitPercent: 0, limitHeadroom: 1, limitReached: false, numbers: [] };
    }
    const list = Object.values(byKey).map(mm => {
      const s = stats[mm.key] || { paid: 0, failed: 0, verifying: 0, other: 0 };
      const decided = s.paid + s.failed + s.verifying;
      const successRate = decided ? s.paid / decided : null;
      // No history yet: neutral 0.5 success component so new methods are not buried.
      const score = Math.round(70 * (successRate === null ? 0.5 : successRate) + 30 * mm.limitHeadroom);
      return { ...mm, ...s, decided, successRate: successRate === null ? null : Math.round(successRate * 1000) / 10,
        score: mm.limitReached ? Math.min(score, 5) : score };
    }).sort((a, b) => (b.configured - a.configured) || (b.score - a.score));
    return { methods: list, recommendedOrder: list.filter(x => x.configured).map(x => x.key),
      formula: 'score = 100 x (0.7 x paid/(paid+failed+verifying) + 0.3 x receive-limit headroom); no-history methods use 0.5 success; limit-reached methods are capped at 5.' };
  }
  async function routingRoutes(a1, a2, m, B, req, q) {
    if (a1 !== 'routing') return null;
    const uid = needUser(req);
    const us = await loadUser(uid) || {};
    if (!a2 && m === 'GET') {
      const out = await routingScores(uid);
      return { body: { enabled: us.routingV2 === '1', ...out,
        note: 'Advisory scores from your own payment history and receive limits. Checkout order changes only if core applies routingScores() when building the method list.' } };
    }
    if (!a2 && m === 'POST') {
      const enabled = B.enabled === true || B.enabled === '1';
      await R.hset('user:' + uid, { routingV2: enabled ? '1' : '' });
      await auditUser(uid, 'routing.toggle', 'enabled=' + enabled);
      const out = await routingScores(uid);
      return { body: { ok: true, enabled, ...out } };
    }
    return null;
  }

  /* ================= Public routes ================= */
  async function publicRoutes(seg, m, B, req, q) {
    const a1 = seg[1] || '', a2 = seg[2] || '';
    if (a1 === 'dispute' && m === 'POST' && !a2) {
      await throttle(req, 'prem-public-dispute', 20);
      const p = await loadPayment(B.ref);
      const email = str(B.email, 100).toLowerCase();
      const reason = str(B.reason, 500);
      if (!p) fail(404, 'Payment not found. Check the reference.', 'পেমেন্ট পাওয়া যায়নি। Reference মিলিয়ে দেখুন।');
      if (!emailOk(email)) fail(422, 'Enter your email', 'আপনার email দিন');
      if (reason.length < 3) fail(422, 'Write the problem briefly', 'সমস্যাটি সংক্ষেপে লিখুন');
      if (p.customerEmail && String(p.customerEmail).toLowerCase() !== email) {
        fail(403, 'This email does not match the payment. Use the email given at checkout, or contact the merchant.',
          'এই email পেমেন্টের email-এর সঙ্গে মেলে না। Checkout-এ দেওয়া email ব্যবহার করুন।');
      }
      const rec = await createDispute({ uid: String(p.uid), ref: p.ref, amount: num(p.amount), reason,
        evidence: str(B.evidence, 1000), source: 'customer', customerEmail: email });
      await pushNotif(p.uid, 'dispute', 'Customer dispute on ' + p.ref, 'Customer dispute: ' + p.ref, reason.slice(0, 150));
      await auditUser(p.uid, 'dispute.customer.create', rec.id + ' ref=' + p.ref);
      return { body: { ok: true, dispute: { id: rec.id, ref: rec.ref, status: rec.status, created: rec.created },
        note: 'Complaint recorded and the merchant was notified. Keep the dispute id; check status with id + your email. Refund, if approved, is sent manually by the merchant.' } };
    }
    if (a1 === 'dispute' && m === 'GET') {
      const d = await R.hgetall('prem:dispute:' + str(q.id, 40));
      const email = str(q.email, 100).toLowerCase();
      if (!d || !email || String(d.customerEmail || '').toLowerCase() !== email) fail(404, 'Dispute not found for that id and email', 'ওই id ও email-এ dispute পাওয়া যায়নি');
      return { body: { dispute: { id: d.id, ref: d.ref, status: d.status, note: d.note || '',
        refundAmount: num(d.refundAmount), created: num(d.created), updated: num(d.updated || d.created) } } };
    }
    if (a1 === 'escrow' && a2 === 'confirm' && m === 'POST') {
      await throttle(req, 'prem-escrow-confirm', 30);
      const e = await R.hgetall('prem:escrow:' + str(B.id, 40));
      if (!e) fail(404, 'Escrow record not found', 'Escrow record পাওয়া যায়নি');
      if (e.status !== 'held') fail(409, 'Escrow is already ' + e.status, 'Escrow ইতিমধ্যে ' + e.status);
      if (!B.code || sha(str(B.code, 20)) !== e.codeHash) fail(403, 'Wrong confirm code', 'Confirm code সঠিক নয়');
      const upd = { status: 'released', releasedAt: now(), releaseVia: 'buyer' };
      await R.hset('prem:escrow:' + e.id, upd);
      await pushNotif(e.uid, 'escrow', 'Buyer confirmed delivery', 'Buyer delivery confirm করেছেন', e.ref);
      await auditUser(e.uid, 'escrow.buyer-confirm', e.id);
      return { body: { ok: true, escrow: { id: e.id, ref: e.ref, status: 'released' },
        note: 'Delivery confirmed and the escrow record is released. The money was already with the merchant (record-only hold).' } };
    }
    if (a1 === 'trust' && m === 'GET') {
      const found = await resolveMerchant(a2 || q.slug || q.uid);
      if (!found) fail(404, 'Merchant not found', 'Merchant পাওয়া যায়নি');
      if (found.us.premTrustPublic === '0') fail(404, 'This merchant has turned their trust page off', 'এই merchant trust page বন্ধ রেখেছেন');
      const data = await trustData(found.uid, found.us);
      return { body: { trust: data,
        note: 'Success rate counts paid vs failed payments recorded on this gateway. Reviews come only from paid payment references.' } };
    }
    if (a1 === 'review' && m === 'POST') {
      await throttle(req, 'prem-review', 20);
      const p = await loadPayment(B.ref);
      if (!p) fail(404, 'Payment not found', 'পেমেন্ট পাওয়া যায়নি');
      if (B.uid && String(B.uid) !== String(p.uid)) fail(422, 'This payment does not belong to that merchant', 'এই পেমেন্ট ওই merchant-এর নয়');
      if (p.status !== 'paid') fail(422, 'Only a paid payment can be reviewed', 'শুধু paid পেমেন্টে review দেওয়া যাবে');
      const rating = clamp(Math.round(num(B.rating)), 1, 5);
      if (!num(B.rating)) fail(422, 'Rating must be 1 to 5', 'Rating ১ থেকে ৫ হতে হবে');
      const claim = await R.set('prem:reviewbyref:' + p.ref, '1', 'NX');
      if (claim === null) fail(409, 'This payment was already reviewed', 'এই পেমেন্টে ইতিমধ্যে review দেওয়া হয়েছে');
      const id = 'REV' + rand(6).toUpperCase();
      const rec = { id, uid: String(p.uid), ref: p.ref, rating, text: str(B.text, 500),
        name: str(B.name || 'Customer', 60), created: now() };
      await R.hset('prem:review:' + id, rec);
      await R.zadd('prem:user:' + p.uid + ':reviews', rec.created, id);
      await pushNotif(p.uid, 'review', 'New ' + rating + '-star review', 'নতুন ' + rating + '-star review', rec.text.slice(0, 120));
      return { body: { ok: true, review: { id, rating, text: rec.text, name: rec.name, at: rec.created } } };
    }
    return null;
  }

  /* ================= Admin routes ================= */
  async function adminRoutes(seg, m, B, req, q) {
    const a1 = seg[1] || '', a2 = seg[2] || '';
    needAdmin(req);
    if (a1 === 'disputes' && m === 'GET' && !a2) {
      const ids = await R.zrevrange('prem:disputes:all', 0, 199);
      const list = ids.length ? (await R.hgetallMany(ids.map(i => 'prem:dispute:' + i))).filter(Boolean) : [];
      return { body: { disputes: list.map(pubDispute) } };
    }
    if (a1 === 'disputes' && a2 === 'act' && m === 'POST') {
      const out = await disputeAct('', true, B);
      return { body: { ok: true, ...out } };
    }
    if (a1 === 'overview' && m === 'GET') {
      const dids = await R.zrevrange('prem:disputes:all', 0, 499);
      const disputes = dids.length ? (await R.hgetallMany(dids.map(i => 'prem:dispute:' + i))).filter(Boolean) : [];
      const cids = await R.zrevrange('prem:concierge:all', 0, 99);
      const concierge = cids.length ? (await R.hgetallMany(cids.map(i => 'prem:concierge:' + i))).filter(Boolean) : [];
      const dueIds = await R.zrange('prem:dunning:due', 0, 199);
      return { body: { disputes: { total: disputes.length,
          open: disputes.filter(d => d.status === 'open').length,
          reviewing: disputes.filter(d => d.status === 'reviewing').length },
        conciergeRequests: concierge.map(c => ({ id: c.id, uid: c.uid, topic: c.topic || '',
          preferredTime: c.preferredTime || '', plan: c.plan || '', status: c.status, created: num(c.created) })),
        dunningDueJobs: dueIds.length } };
    }
    if (a1 === 'dunning' && a2 === 'process' && m === 'POST') {
      const out = await processDunning({ limit: num(B.limit, 50) });
      await audit('prem-dunning-process', 'processed=' + out.processed);
      return { body: { ok: true, ...out } };
    }
    return null;
  }

  /* ================= Dispatcher ================= */
  async function handle(seg, m, B, req, q) {
    seg = Array.isArray(seg) ? seg.map(s => String(s || '')) : [];
    m = String(m || 'GET').toUpperCase();
    B = B || {}; q = q || {}; req = req || { headers: {} };
    const a0 = seg[0] || '', a1 = seg[1] || '', a2 = seg[2] || '', a3 = seg[3] || '';
    if (a0 === 'prem-public') return publicRoutes(seg, m, B, req, q);
    if (a0 === 'prem-admin') return adminRoutes(seg, m, B, req, q);
    if (a0 !== 'prem') return null;
    // Sandbox create/pay/payment authenticate by test key / public ref, so
    // they run before any needUser route.
    let r = await sandboxRoutes(a1, a2, a3, m, B, req, q); if (r) return r;
    r = await webhookRoutes(a1, a2, m, B, req, q); if (r) return r;
    r = await apiKeyRoutes(a1, a2, a3, m, B, req, q); if (r) return r;
    r = await twoFaRoutes(a1, a2, m, B, req, q); if (r) return r;
    r = await disputeRoutes(a1, a2, m, B, req, q); if (r) return r;
    r = await splitRoutes(a1, a2, m, B, req, q); if (r) return r;
    r = await escrowRoutes(a1, a2, m, B, req, q); if (r) return r;
    r = await accountingRoutes(a1, a2, m, B, req, q); if (r) return r;
    r = await posRoutes(a1, a2, m, B, req, q); if (r) return r;
    r = await dunningRoutes(a1, a2, m, B, req, q); if (r) return r;
    r = await trustRoutes(a1, a2, m, B, req, q); if (r) return r;
    r = await supportRoutes(a1, a2, m, B, req, q); if (r) return r;
    r = await routingRoutes(a1, a2, m, B, req, q); if (r) return r;
    return null;
  }

  return { handle, processDunning, routingScores, apiKeyAuth, auditUser, totpVerify, totpCode };
};
