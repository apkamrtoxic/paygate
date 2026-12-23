'use strict';
/* Kryo Pay premium2 backend module.
   Factory: module.exports = function (C) ->
     { handle, assessRisk, failoverFor, isProtected }
   C = { R, fail, parseJ, money, rand, getGlobal, needUser, needAdmin, audit,
         pushNotif, pubPay, createPayment, sendEmail, emailProviderSet,
         origin, throttle, B7, merchantMethods, qrSvg, sha, FRONTEND_BASE }
   Routes (handle(seg, m, B, req, q), seg = path after /api/):
     /api/prem2/*         merchant (needUser)
     /api/prem2-public/*  public (rule-based support chat, status)
   Honest-label rules baked in: risk hold flags a payment and makes core skip
   the immediate auto-match at submit time (merchant releases after a manual
   check); credit score / plan discount / advance limit are display-only
   estimates, not a loan offer and not applied automatically; biometric is a
   server-side credential-metadata record only (the actual WebAuthn check is a
   frontend/device gate, this record does not authenticate API requests);
   protection/escrow is record-only (premium.js prem:escrow:* records, the
   platform does not custody money); support chat is rule-based, not AI. */
const crypto = require('crypto');

module.exports = function (C) {
  C = C || {};
  const R = C.R;
  if (!R || typeof R.cmd !== 'function') throw new Error('premium2: C.R (redis wrapper) is required');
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
  const emailProviderSet = C.emailProviderSet || (() => false);
  const throttle = C.throttle || (async () => {});
  const B7 = C.B7 || null;
  const pubPay = C.pubPay || (p => p && ({ ref: p.ref, amount: Number(p.amount), status: p.status,
    method: p.method || '', note: p.note || '', created: Number(p.created || 0), paidAt: Number(p.paidAt || 0) }));

  const num = (v, d) => { const n = Number(v); return isFinite(n) ? n : (d || 0); };
  const str = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 200);
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const now = () => Date.now();
  const last10 = v => String(v || '').replace(/\D/g, '').slice(-10);
  const emailOk = e => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(e || ''));
  const boolOf = (v, dflt) => v === undefined || v === null || v === '' ? dflt
    : (v === true || v === 1 || v === '1' || v === 'true' || v === 'on');
  function baseUrl(req) {
    try { if (C.origin) { const o = C.origin(req || { headers: {} }); if (o) return String(o).replace(/\/$/, ''); } } catch {}
    try {
      const f = typeof C.FRONTEND_BASE === 'function' ? C.FRONTEND_BASE() : C.FRONTEND_BASE;
      if (f) return String(f).replace(/\/$/, '');
    } catch {}
    return String(process.env.FRONTEND_URL || 'https://kryopay.kesug.com').replace(/\/$/, '');
  }
  const checkoutUrl = (req, ref) => baseUrl(req) + '/app.html#/c/' + ref;
  const qrOf = url => { try { return typeof C.qrSvg === 'function' ? (C.qrSvg(url) || '') : ''; } catch { return ''; } };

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
  function validAmount(v) {
    const amount = money(num(v));
    if (!(amount >= 1)) fail(422, 'Amount must be at least 1', 'পরিমাণ কমপক্ষে ১ হতে হবে');
    if (amount > 500000) fail(422, 'Amount cannot be more than 500000', 'পরিমাণ ৫,০০,০০০-এর বেশি হতে পারবে না');
    return amount;
  }
  async function makePayment(uid, amount, note, opts) {
    if (typeof C.createPayment !== 'function') fail(503, 'createPayment is not wired in core', 'createPayment core-এ যুক্ত নেই');
    const out = await C.createPayment(uid, amount, str(note, 200), '', '', opts || {});
    const ref = typeof out === 'string' ? out : (out && out.ref);
    if (!ref) fail(502, 'Payment creation did not return a reference', 'পেমেন্ট তৈরি হয়নি');
    return ref;
  }
  async function withLock(key, fn) {
    if (B7 && typeof B7.withLock === 'function') return B7.withLock(key, 10, fn);
    return fn();
  }

  /* ================= 1. Risk scoring ================= */
  const CRYPTO_KEYS = ['binance', 'bybit', 'coinpayments', 'cryptocoin', 'crypto', 'usdt', 'btc', 'payeer'];
  function riskSettingsOf(us) {
    us = us || {};
    const t = num(us.riskThreshold, 80);
    return { threshold: clamp(Math.round(t || 80), 1, 100),
      autoHold: !(us.riskAutoHold === '0' || us.riskAutoHold === 'false') };
  }
  const identityOf = p => ({
    phone: last10(p.customerPhone), email: str(p.customerEmail, 100).toLowerCase(),
    sender: last10(p.sender) });
  function sameCustomer(a, b) {
    if (a.phone && b.phone && a.phone === b.phone) return true;
    if (a.email && b.email && a.email === b.email) return true;
    if (a.sender && b.sender && a.sender === b.sender) return true;
    // A sender number that matches the other payment's customer phone (or
    // the reverse) is the same person paying from their own number.
    if (a.sender && b.phone && a.sender === b.phone) return true;
    if (a.phone && b.sender && a.phone === b.sender) return true;
    return false;
  }
  async function assessRisk(pIn) {
    let p = pIn;
    if (typeof pIn === 'string') p = await loadPayment(pIn);
    if (!p || !p.uid) return { score: 0, riskScore: 0, level: 'low', riskLevel: 'low',
      reasons: [], riskReasons: [], hold: false, held: false, stored: false };
    const storedRec = p.ref ? await loadPayment(p.ref) : null;
    if (storedRec) p = { ...storedRec, ...p }; // caller fields (sender/trx) win
    const uid = String(p.uid);
    const amount = num(p.payAmount || p.amount);
    const us = await loadUser(uid) || {};
    const settings = riskSettingsOf(us);
    const history = (await userPayments(uid, 1000)).filter(x => x.ref !== p.ref);
    const reasons = [];
    let score = 0;
    const add = (points, code, detail) => {
      if (!points) return;
      score += points;
      reasons.push(code + ':' + (points > 0 ? '+' : '') + points + (detail ? ' (' + detail + ')' : ''));
    };
    // Amount vs merchant average (paid history preferred).
    const paidHist = history.filter(x => x.status === 'paid');
    const avgBase = paidHist.length ? paidHist : history;
    const avg = avgBase.length ? avgBase.reduce((a, x) => a + num(x.amount), 0) / avgBase.length : 0;
    if (avg > 0 && amount > 0) {
      const ratio = amount / avg;
      if (ratio >= 10) add(35, 'amount_vs_average', ratio.toFixed(1) + 'x merchant average');
      else if (ratio >= 5) add(28, 'amount_vs_average', ratio.toFixed(1) + 'x merchant average');
      else if (ratio >= 3) add(20, 'amount_vs_average', ratio.toFixed(1) + 'x merchant average');
      else if (ratio >= 2) add(12, 'amount_vs_average', ratio.toFixed(1) + 'x merchant average');
      else if (ratio >= 1.5) add(6, 'amount_vs_average', ratio.toFixed(1) + 'x merchant average');
    }
    if (amount >= 50000) add(10, 'large_amount', 'amount ' + amount);
    else if (amount >= 20000) add(5, 'large_amount', 'amount ' + amount);
    // Customer repeat / fail history.
    const me = identityOf(p);
    const hasIdentity = !!(me.phone || me.email || me.sender);
    const mine = hasIdentity ? history.filter(x => sameCustomer(me, identityOf(x))) : [];
    const myPaid = mine.filter(x => x.status === 'paid').length;
    const myFailed = mine.filter(x => x.status === 'failed' || x.status === 'expired').length;
    if (myPaid >= 3) add(-12, 'repeat_customer', myPaid + ' previous paid payments');
    else if (myPaid >= 1) add(-6, 'repeat_customer', myPaid + ' previous paid payment(s)');
    else if (hasIdentity && history.length >= 5) add(12, 'new_customer', 'no previous paid payment from this customer');
    else if (!hasIdentity) add(6, 'no_customer_identity', 'no phone/email/sender on the payment');
    if (myFailed > 0) add(Math.min(30, myFailed * 12), 'customer_fail_history', myFailed + ' previous failed/expired payment(s)');
    // Sender mismatch: paid from a different number than the customer phone.
    if (me.phone && me.sender && me.phone !== me.sender) {
      add(20, 'sender_mismatch', 'sender number differs from customer phone');
    } else if (p.method && !me.sender && !CRYPTO_KEYS.includes(String(p.method).toLowerCase())) {
      add(8, 'sender_missing', 'method chosen but no sender number recorded');
    }
    // Rapid payments from the same customer/sender (10-minute window).
    if (hasIdentity) {
      const t0 = num(p.created) || now();
      const rapid = mine.filter(x => Math.abs((num(x.created) || 0) - t0) <= 10 * 60000).length;
      if (rapid >= 5) add(25, 'rapid_payments', rapid + ' other payments within 10 minutes');
      else if (rapid >= 3) add(18, 'rapid_payments', rapid + ' other payments within 10 minutes');
      else if (rapid >= 2) add(10, 'rapid_payments', rapid + ' other payments within 10 minutes');
      else if (rapid === 1) add(5, 'rapid_payments', '1 other payment within 10 minutes');
    }
    // Duplicate TrxID already seen on another payment.
    if (p.trx && history.some(x => x.trx && String(x.trx).toUpperCase() === String(p.trx).toUpperCase())) {
      add(25, 'duplicate_trxid', 'TrxID already used on another payment');
    }
    // Method risk.
    const method = String(p.method || '').toLowerCase();
    if (method && CRYPTO_KEYS.includes(method)) add(12, 'method_risk', 'crypto/external method, manual TxID verification');
    else if (method === 'bank' || method.startsWith('bank_')) add(4, 'method_risk', 'bank transfer, slower to verify');
    else if (method && typeof C.merchantMethods === 'function') {
      try {
        const mms = await C.merchantMethods(uid, p.storeId || '', amount) || [];
        const found = mms.find(x => x.key === method);
        if (mms.length && (!found || !found.configured)) add(10, 'method_not_configured', 'method is not configured for this merchant');
      } catch {}
    }
    score = clamp(Math.round(score), 0, 100);
    const level = score >= 70 ? 'high' : score >= 40 ? 'medium' : 'low';
    const wasHeld = storedRec && storedRec.riskHold === '1';
    const wasReleased = !!(storedRec && storedRec.riskReleasedAt);
    let hold = !!wasHeld;
    let newlyHeld = false;
    if (!hold && !wasReleased && settings.autoHold && score >= settings.threshold) {
      hold = true; newlyHeld = true;
    }
    if (storedRec) {
      const upd = { riskScore: score, riskLevel: level, riskReasons: JSON.stringify(reasons),
        riskScoredAt: now() };
      if (newlyHeld) { upd.riskHold = '1'; upd.riskHeldAt = now(); }
      await R.hset('payment:' + p.ref, upd);
      if (newlyHeld) {
        await pushNotif(uid, 'risk', 'High-risk payment held: ' + p.ref,
          'High-risk পেমেন্ট hold করা হয়েছে: ' + p.ref,
          'Score ' + score + '/100. ' + reasons.join('; ').slice(0, 200));
        await auditUser(uid, 'risk.hold', p.ref + ' score=' + score);
      }
    }
    return { ref: p.ref || '', score, riskScore: score, level, riskLevel: level,
      reasons, riskReasons: reasons, threshold: settings.threshold, autoHold: settings.autoHold,
      hold, held: hold, newlyHeld, stored: !!storedRec };
  }
  const pubRisk = p => ({ ref: p.ref, amount: num(p.amount), status: p.status, method: p.method || '',
    customerName: p.customerName || '', customerPhone: p.customerPhone || '',
    customerEmail: p.customerEmail || '', sender: p.sender || '',
    riskScore: num(p.riskScore), riskLevel: p.riskLevel || '',
    riskReasons: parseJ(p.riskReasons, []), riskHold: p.riskHold === '1',
    riskHeldAt: num(p.riskHeldAt), riskReleasedAt: num(p.riskReleasedAt),
    riskScoredAt: num(p.riskScoredAt), created: num(p.created) });
  async function riskRoutes(a1, a2, m, B, req, q) {
    if (a1 !== 'risk') return null;
    const uid = needUser(req);
    const us = await loadUser(uid) || {};
    if (!a2 && m === 'GET') {
      const pays = await userPayments(uid, 1000);
      const scored = pays.filter(p => p.riskScore !== undefined && p.riskScore !== '')
        .map(pubRisk).sort((x, y) => y.riskScore - x.riskScore);
      return { body: { payments: scored, settings: riskSettingsOf(us),
        summary: { scored: scored.length, held: scored.filter(x => x.riskHold).length,
          high: scored.filter(x => x.riskLevel === 'high').length },
        note: 'Score 0-100 from amount vs your average, customer history, sender mismatch, rapid payments and method. A held payment skips the immediate auto-match at submit time; check it manually, then release it here.' } };
    }
    if (a2 === 'score' && m === 'POST') {
      const p = await ownPayment(uid, B.ref);
      const out = await assessRisk(p);
      return { body: { ok: true, ...out } };
    }
    if (a2 === 'settings' && m === 'POST') {
      const cur = riskSettingsOf(us);
      const threshold = B.threshold !== undefined ? B.threshold
        : (B.riskThreshold !== undefined ? B.riskThreshold : cur.threshold);
      const t = Math.round(num(threshold));
      if (!(t >= 1 && t <= 100)) fail(422, 'threshold must be 1 to 100', 'threshold ১ থেকে ১০০ হতে হবে');
      const autoHold = boolOf(B.autoHold !== undefined ? B.autoHold : B.riskAutoHold, cur.autoHold);
      await R.hset('user:' + uid, { riskThreshold: t, riskAutoHold: autoHold ? '1' : '0' });
      await auditUser(uid, 'risk.settings', 'threshold=' + t + ' autoHold=' + autoHold);
      return { body: { ok: true, settings: { threshold: t, autoHold } } };
    }
    if (a2 === 'release' && m === 'POST') {
      const p = await ownPayment(uid, B.ref);
      const wasHeld = p.riskHold === '1';
      await R.hset('payment:' + p.ref, { riskHold: '', riskReleasedAt: now(), riskReleasedBy: 'merchant' });
      await auditUser(uid, 'risk.release', p.ref + ' wasHeld=' + wasHeld);
      return { body: { ok: true, ref: p.ref, released: true, wasHeld,
        note: 'Hold released. The payment goes back to the normal verification flow; a released payment is not auto-held again.' } };
    }
    return null;
  }

  /* ================= 2. Method failover ================= */
  async function failoverFor(uid, storeId, amount, currentKey) {
    amount = num(amount);
    currentKey = str(currentKey, 60);
    let methods = [];
    if (typeof C.merchantMethods === 'function') {
      try { methods = await C.merchantMethods(uid, storeId || '', amount) || []; } catch { methods = []; }
    }
    const alternates = [];
    for (const mm of methods) {
      if (!mm || !mm.key || mm.key === currentKey) continue;
      if (!mm.configured || mm.limitReached) continue;
      const numbers = Array.isArray(mm.numbers) ? mm.numbers : [];
      let bestPct = num(mm.limitPercent);
      if (numbers.length) {
        const fits = numbers.filter(n => n.eligible !== false &&
          !(num(n.limitDay) > 0 && num(n.dayUsed) + amount > num(n.limitDay)) &&
          !(num(n.limitMonth) > 0 && num(n.monthUsed) + amount > num(n.limitMonth)));
        if (!fits.length) continue; // every number is limit-full for this amount
        bestPct = Math.min(...fits.map(n => num(n.limitPercent)));
      }
      alternates.push({ key: mm.key, name: mm.name || mm.key, mtype: mm.mtype || '',
        number: mm.selectedNumber || mm.number || '', limitPercent: bestPct,
        limitReached: false, feePercent: num(mm.feePercent), feeFlat: num(mm.feeFlat),
        headroomScore: clamp(Math.round(100 - bestPct), 0, 100) });
    }
    alternates.sort((x, y) => (x.limitPercent - y.limitPercent) || (x.feePercent - y.feePercent));
    alternates.forEach((x, i) => {
      x.rank = i + 1;
      x.reason = 'configured, receive-limit headroom ' + x.headroomScore + '%';
    });
    return { currentKey, amount, alternates,
      recommended: alternates.length ? alternates[0].key : null,
      note: 'Configured methods that are not receive-limit-full for this amount, ranked by limit headroom then fee. Advisory: checkout still lets the customer choose.' };
  }
  async function failoverRoutes(a1, a2, m, B, req, q) {
    if (a1 !== 'failover' || a2 || m !== 'GET') return null;
    const uid = needUser(req);
    if (q.ref) {
      const p = await ownPayment(uid, q.ref);
      const out = await failoverFor(uid, p.storeId || '', num(p.payAmount || p.amount), p.method || q.method || '');
      return { body: { ok: true, ref: p.ref, ...out } };
    }
    const out = await failoverFor(uid, q.storeId || '', num(q.amount), q.method || q.currentKey || '');
    return { body: { ok: true, ...out } };
  }

  /* ================= 3. Repeat customers ================= */
  function repeatGroups(pays) {
    const groups = new Map();
    for (const p of pays) {
      if (p.status !== 'paid') continue;
      const phone = last10(p.customerPhone) || last10(p.sender);
      const email = str(p.customerEmail, 100).toLowerCase();
      const key = phone ? 'phone:' + phone : (email ? 'email:' + email : '');
      if (!key) continue;
      let g = groups.get(key);
      if (!g) {
        g = { key, type: phone ? 'phone' : 'email',
          phone: p.customerPhone || p.sender || '', email,
          name: p.customerName || '', orders: 0, totalPaid: 0,
          lastAmount: 0, lastMethod: '', lastRef: '', lastAt: 0 };
        groups.set(key, g);
      }
      g.orders++; g.totalPaid = money(g.totalPaid + num(p.amount));
      if (!g.name && p.customerName) g.name = p.customerName;
      if (!g.email && email) g.email = email;
      const at = num(p.paidAt) || num(p.created);
      if (at >= g.lastAt) { g.lastAt = at; g.lastAmount = num(p.amount); g.lastMethod = p.method || ''; g.lastRef = p.ref; }
    }
    for (const g of groups.values()) g.avgAmount = money(g.totalPaid / g.orders);
    return [...groups.values()].sort((x, y) => (y.orders - x.orders) || (y.lastAt - x.lastAt));
  }
  async function repeatRoutes(a1, a2, m, B, req, q) {
    if (a1 !== 'repeat') return null;
    const uid = needUser(req);
    if (!a2 && m === 'GET') {
      const all = repeatGroups(await userPayments(uid, 2000));
      const customers = all.filter(g => g.orders >= 2);
      return { body: { customers, totalCustomers: all.length, repeatCustomers: customers.length,
        note: 'Repeat customers are grouped from paid payments by phone (customer phone or sender) or email, with 2 or more paid orders.' } };
    }
    if (a2 === 'link' && m === 'POST') {
      const phone = str(B.phone || B.customerPhone, 20).replace(/[^0-9+]/g, '');
      const email = str(B.email || B.customerEmail, 100).toLowerCase();
      if (!phone && !email) fail(422, 'Give the customer phone or email', 'Customer-এর phone বা email দিন');
      if (email && !emailOk(email)) fail(422, 'Email is not valid', 'Email সঠিক নয়');
      const amount = validAmount(B.amount);
      let name = str(B.customerName || B.name, 100);
      if (!name) {
        const all = repeatGroups(await userPayments(uid, 2000));
        const found = all.find(g => (phone && last10(g.phone) === last10(phone)) || (email && g.email === email));
        if (found) name = found.name || '';
      }
      const ref = await makePayment(uid, amount, str(B.note, 200) || 'Repeat order',
        { customerName: name, customerPhone: phone, customerEmail: email, source: 'repeat-link' });
      await R.hset('payment:' + ref, { source: 'repeat-link' });
      await auditUser(uid, 'repeat.link', ref + ' amount=' + amount);
      return { body: { ok: true, ref, amount, checkoutUrl: checkoutUrl(req, ref),
        customer: { name, phone, email } } };
    }
    return null;
  }

  /* ================= 4. Dynamic QR ================= */
  async function qrRoutes(a1, a2, m, B, req, q) {
    if (a1 !== 'qr' || a2) return null;
    const uid = needUser(req);
    if (m === 'POST') {
      const amount = validAmount(B.amount);
      const ref = await makePayment(uid, amount, str(B.note, 200) || 'QR payment',
        { storeId: str(B.storeId, 40), source: 'dynamic-qr',
          customerName: str(B.customerName, 100),
          customerPhone: str(B.customerPhone, 20).replace(/[^0-9+]/g, ''),
          customerEmail: str(B.customerEmail, 100).toLowerCase() });
      await R.hset('payment:' + ref, { source: 'dynamic-qr', amountLocked: '1', prem2Qr: '1' });
      const url = checkoutUrl(req, ref);
      await auditUser(uid, 'qr.create', ref + ' amount=' + amount);
      return { body: { ok: true, ref, amount, checkoutUrl: url, qrText: url, qrSvg: qrOf(url),
        amountLocked: true,
        note: 'The amount is fixed in this payment record; the customer scans the QR and pays that exact amount at checkout.' } };
    }
    if (m === 'GET') {
      const p = await ownPayment(uid, q.ref);
      const url = checkoutUrl(req, p.ref);
      return { body: { ok: true, ref: p.ref, amount: num(p.amount), status: p.status,
        checkoutUrl: url, qrText: url, qrSvg: qrOf(url), amountLocked: true } };
    }
    return null;
  }

  /* ================= 5. Merchant credit score (display only) ================= */
  async function creditScore(uid) {
    const us = await loadUser(uid) || {};
    const pays = await userPayments(uid, 2000);
    const paid = pays.filter(p => p.status === 'paid');
    const failed = pays.filter(p => p.status === 'failed' || p.status === 'expired');
    const volume = money(paid.reduce((a, p) => a + num(p.amount), 0));
    const ageDays = us.created ? Math.max(0, Math.floor((now() - num(us.created)) / 86400000)) : 0;
    const decided = paid.length + failed.length;
    const successRate = decided ? paid.length / decided : null;
    let refunds = [], disputes = [];
    try {
      const rids = await R.zrevrange('prem:user:' + uid + ':refunds', 0, 199);
      if (rids.length) refunds = (await R.hgetallMany(rids.map(i => 'prem:refund:' + i))).filter(Boolean);
      const dids = await R.zrevrange('prem:user:' + uid + ':disputes', 0, 199);
      if (dids.length) disputes = (await R.hgetallMany(dids.map(i => 'prem:dispute:' + i))).filter(Boolean);
    } catch {}
    const openDisputes = disputes.filter(d => d.status === 'open' || d.status === 'reviewing').length;
    const factors = {
      volume: Math.round(clamp(Math.log10(volume + 1) * 40, 0, 200)),
      count: Math.round(clamp(paid.length * 2, 0, 120)),
      age: Math.round(clamp(ageDays / 365 * 80, 0, 80)),
      success: successRate === null ? 40 : Math.round(successRate * 100),
      refunds: -Math.min(75, refunds.length * 15),
      disputes: -Math.min(80, openDisputes * 20 + (disputes.length - openDisputes) * 8),
    };
    const score = clamp(Math.round(300 + factors.volume + factors.count + factors.age +
      factors.success + factors.refunds + factors.disputes), 300, 850);
    const grade = score >= 750 ? 'A' : score >= 680 ? 'B' : score >= 600 ? 'C' : score >= 500 ? 'D' : 'E';
    const planDiscountPct = { A: 20, B: 15, C: 10, D: 5, E: 0 }[grade];
    const since90 = now() - 90 * 86400000;
    const recentVolume = money(paid.filter(p => (num(p.paidAt) || num(p.created)) >= since90)
      .reduce((a, p) => a + num(p.amount), 0));
    const monthlyAvg = money(recentVolume / 3);
    const advanceEligible = score >= 680 && paid.length >= 20 && volume >= 50000;
    const advanceLimitEstimate = advanceEligible
      ? Math.min(500000, Math.round(monthlyAvg * 0.5)) : 0;
    return { score, grade, planDiscountPct, advanceEligible, advanceLimitEstimate,
      factors, paidCount: paid.length, paidVolume: volume, accountAgeDays: ageDays,
      successRate: successRate === null ? null : Math.round(successRate * 1000) / 10,
      refundCount: refunds.length, disputeCount: disputes.length, openDisputes,
      monthlyAvgVolume90d: monthlyAvg, currency: 'BDT',
      note: 'Display-only estimate from your paid volume/count, account age, success rate, refunds and disputes on this gateway. planDiscountPct is shown for information and is not applied automatically. advanceLimitEstimate is an eligibility estimate only, not a loan offer; no advance is disbursed by this feature.' };
  }
  async function creditRoutes(a1, a2, m, B, req, q) {
    if (a1 !== 'credit-score' || a2 || m !== 'GET') return null;
    const uid = needUser(req);
    return { body: { ok: true, ...(await creditScore(uid)) } };
  }

  /* ================= 6. Biometric credential metadata ================= */
  const BIO_NOTE = 'Server record only: this stores credential metadata (id + label). The actual WebAuthn/biometric verification is a frontend/device gate; this record by itself does not authenticate API requests and no biometric data is stored on the server.';
  const bioIdOf = credentialId => 'BIO' + sha(credentialId).slice(0, 16).toUpperCase();
  const pubBio = r => r && ({ id: r.id, credentialId: r.credentialId, label: r.label || '',
    transports: parseJ(r.transports, []), created: num(r.created), lastUsed: num(r.lastUsed) });
  async function biometricRoutes(a1, a2, m, B, req, q) {
    if (a1 !== 'biometric' || a2) return null;
    const uid = needUser(req);
    if (m === 'GET') {
      const ids = await R.smembers('prem2:user:' + uid + ':biometrics');
      const list = ids.length
        ? (await R.hgetallMany(ids.map(i => 'prem2:biometric:' + uid + ':' + i))).filter(Boolean) : [];
      return { body: { credentials: list.map(pubBio), note: BIO_NOTE } };
    }
    if (m === 'POST') {
      const credentialId = str(B.credentialId, 512);
      if (credentialId.length < 8) fail(422, 'credentialId is required', 'credentialId লাগবে');
      const id = bioIdOf(credentialId);
      const existing = await R.hgetall('prem2:biometric:' + uid + ':' + id);
      const rec = { id, uid: String(uid), credentialId,
        label: str(B.label, 80) || 'This device',
        transports: JSON.stringify(Array.isArray(B.transports) ? B.transports.map(x => str(x, 30)).slice(0, 8) : []),
        created: existing ? num(existing.created) : now(), lastUsed: now() };
      await R.hset('prem2:biometric:' + uid + ':' + id, rec);
      await R.sadd('prem2:user:' + uid + ':biometrics', id);
      await auditUser(uid, 'biometric.register', id + ' label=' + rec.label);
      return { body: { ok: true, credential: pubBio(rec), note: BIO_NOTE } };
    }
    if (m === 'DELETE') {
      const credentialId = str(B.credentialId || q.credentialId, 512);
      const id = str(B.id || q.id, 40) || (credentialId ? bioIdOf(credentialId) : '');
      if (!id) fail(422, 'Give credentialId or id to remove', 'মুছতে credentialId বা id দিন');
      const rec = await R.hgetall('prem2:biometric:' + uid + ':' + id);
      if (!rec) fail(404, 'Credential not found', 'Credential পাওয়া যায়নি');
      await R.del('prem2:biometric:' + uid + ':' + id);
      await R.srem('prem2:user:' + uid + ':biometrics', id);
      await auditUser(uid, 'biometric.remove', id);
      return { body: { ok: true, removed: id, note: BIO_NOTE } };
    }
    return null;
  }

  /* ================= 7. Offline POS sync ================= */
  const pubPosSale = r => r && ({ clientId: r.clientId, ref: r.ref, amount: num(r.amount),
    note: r.note || '', at: num(r.at), syncedAt: num(r.syncedAt), source: 'pos-offline' });
  async function posSyncOne(uid, sale) {
    const clientId = str(sale && sale.clientId, 120);
    if (!clientId) fail(422, 'clientId is required for each sale', 'প্রতিটি sale-এর clientId লাগবে');
    const amount = validAmount(sale.amount);
    const keyHash = sha(uid + ':' + clientId).slice(0, 32);
    return withLock('prem2-pos:' + keyHash, async () => {
      const existingRef = await R.get('prem2:posclient:' + keyHash);
      if (existingRef) {
        const rec = await R.hgetall('prem2:possale:' + keyHash);
        return { clientId, ref: existingRef, amount: rec ? num(rec.amount) : amount, duplicate: true };
      }
      const ref = await makePayment(uid, amount, str(sale.note, 200) || 'POS offline sale',
        { source: 'pos-offline', customerName: str(sale.customerName, 100),
          customerPhone: str(sale.customerPhone || sale.phone, 20).replace(/[^0-9+]/g, ''),
          customerEmail: str(sale.customerEmail, 100).toLowerCase() });
      const rec = { clientId, ref, uid: String(uid), amount, note: str(sale.note, 200),
        at: num(sale.at) || now(), syncedAt: now() };
      await R.hset('payment:' + ref, { source: 'pos-offline', posClientId: clientId, posAt: rec.at });
      await R.hset('prem2:possale:' + keyHash, rec);
      await R.set('prem2:posclient:' + keyHash, ref);
      await R.zadd('prem2:user:' + uid + ':pos', rec.syncedAt, keyHash);
      return { clientId, ref, amount, duplicate: false };
    });
  }
  async function posRoutes(a1, a2, m, B, req, q) {
    if (a1 !== 'pos') return null;
    const uid = needUser(req);
    if (a2 === 'sync' && m === 'POST') {
      const sales = Array.isArray(B.sales) ? B.sales : null;
      if (!sales || !sales.length) fail(422, 'sales array is required', 'sales array লাগবে');
      if (sales.length > 100) fail(422, 'Sync at most 100 sales at a time', 'একবারে সর্বোচ্চ ১০০টি sale sync করুন');
      const synced = [], errors = [];
      for (const sale of sales) {
        try { synced.push(await posSyncOne(uid, sale || {})); }
        catch (e) { errors.push({ clientId: str(sale && sale.clientId, 120),
          error: e.message || 'sync failed', http: e.http || 500 }); }
      }
      await auditUser(uid, 'pos.sync', 'synced=' + synced.length + ' errors=' + errors.length);
      return { body: { ok: errors.length === 0, synced, errors, count: synced.length,
        duplicates: synced.filter(x => x.duplicate).length,
        note: 'Idempotent by clientId: re-syncing the same offline sale returns the same payment ref and never creates a second payment. Each sale becomes a normal payment (source pos-offline) that the customer still pays at checkout; syncing does not mark it paid.' } };
    }
    if (!a2 && m === 'GET') {
      const ids = await R.zrevrange('prem2:user:' + uid + ':pos', 0, 199);
      const list = ids.length
        ? (await R.hgetallMany(ids.map(i => 'prem2:possale:' + i))).filter(Boolean) : [];
      const sales = list.map(pubPosSale);
      return { body: { sales, count: sales.length,
        total: money(sales.reduce((a, x) => a + x.amount, 0)) } };
    }
    return null;
  }

  /* ================= 8. Inventory + orders ================= */
  const pubProduct = r => r && ({ id: r.id, name: r.name || '', sku: r.sku || '',
    price: num(r.price), stock: Math.floor(num(r.stock)),
    created: num(r.created), updated: num(r.updated) });
  async function loadProduct(uid, id) {
    const clean = str(id, 60).replace(/[^A-Za-z0-9]/g, '');
    const rec = clean ? await R.hgetall('prem2:product:' + clean) : null;
    if (!rec || String(rec.uid) !== String(uid) || rec.deleted === '1') {
      fail(404, 'Product not found', 'পণ্য পাওয়া যায়নি');
    }
    return rec;
  }
  async function inventoryRoutes(a1, a2, m, B, req, q) {
    if (a1 !== 'inventory' || a2) return null;
    const uid = needUser(req);
    if (m === 'GET') {
      const ids = await R.zrevrange('prem2:user:' + uid + ':products', 0, 499);
      const list = ids.length
        ? (await R.hgetallMany(ids.map(i => 'prem2:product:' + i))).filter(x => x && x.deleted !== '1') : [];
      return { body: { products: list.map(pubProduct) } };
    }
    if (m === 'POST') {
      const act = str(B.act, 20).toLowerCase() || (B.id ? 'update' : 'create');
      if (act === 'delete') {
        const rec = await loadProduct(uid, B.id || B.productId);
        await R.hset('prem2:product:' + rec.id, { deleted: '1', updated: now() });
        await R.zrem('prem2:user:' + uid + ':products', rec.id);
        await auditUser(uid, 'inventory.delete', rec.id);
        return { body: { ok: true, deleted: rec.id } };
      }
      if (act === 'update') {
        const rec = await loadProduct(uid, B.id || B.productId);
        const upd = { updated: now() };
        if (B.name !== undefined) {
          upd.name = str(B.name, 120);
          if (!upd.name) fail(422, 'Product name is required', 'পণ্যের নাম লাগবে');
        }
        if (B.sku !== undefined) upd.sku = str(B.sku, 60);
        if (B.price !== undefined) {
          upd.price = money(num(B.price));
          if (!(upd.price >= 0)) fail(422, 'price cannot be negative', 'price ঋণাত্মক হতে পারে না');
        }
        if (B.stock !== undefined) {
          upd.stock = Math.floor(num(B.stock));
          if (!(upd.stock >= 0)) fail(422, 'stock cannot be negative', 'stock ঋণাত্মক হতে পারে না');
        }
        await R.hset('prem2:product:' + rec.id, upd);
        await auditUser(uid, 'inventory.update', rec.id);
        return { body: { ok: true, product: pubProduct({ ...rec, ...upd }) } };
      }
      if (act !== 'create') fail(422, 'act must be create, update or delete', 'act হতে হবে create, update বা delete');
      const name = str(B.name, 120);
      if (!name) fail(422, 'Product name is required', 'পণ্যের নাম লাগবে');
      const price = money(num(B.price));
      if (!(price >= 0)) fail(422, 'price cannot be negative', 'price ঋণাত্মক হতে পারে না');
      const stock = Math.floor(num(B.stock));
      if (!(stock >= 0)) fail(422, 'stock cannot be negative', 'stock ঋণাত্মক হতে পারে না');
      const id = 'PRD' + rand(6).toUpperCase();
      const rec = { id, uid: String(uid), name, sku: str(B.sku, 60), price, stock,
        deleted: '', created: now(), updated: now() };
      await R.hset('prem2:product:' + id, rec);
      await R.zadd('prem2:user:' + uid + ':products', rec.created, id);
      await auditUser(uid, 'inventory.create', id + ' ' + name);
      return { body: { ok: true, product: pubProduct(rec) } };
    }
    return null;
  }
  const pubOrder = r => r && ({ id: r.id, productId: r.productId, productName: r.productName || '',
    qty: Math.floor(num(r.qty)), unitPrice: num(r.unitPrice), total: num(r.total),
    customerName: r.customerName || '', phone: r.phone || '', email: r.email || '',
    ref: r.ref || '', status: r.status || '', created: num(r.created) });
  async function orderRoutes(a1, a2, m, B, req, q) {
    if (a1 !== 'orders' || a2) return null;
    const uid = needUser(req);
    if (m === 'GET') {
      const ids = await R.zrevrange('prem2:user:' + uid + ':orders', 0, 199);
      const list = ids.length
        ? (await R.hgetallMany(ids.map(i => 'prem2:order:' + i))).filter(Boolean) : [];
      const pays = await userPayments(uid, 200);
      const paid = pays.filter(p => p.status === 'paid');
      const pending = pays.filter(p => p.status === 'created' || p.status === 'verifying');
      return { body: { orders: list.map(pubOrder),
        paymentsSummary: { recentCount: pays.length, paidCount: paid.length,
          paidTotal: money(paid.reduce((a, p) => a + num(p.amount), 0)),
          pendingCount: pending.length,
          pendingTotal: money(pending.reduce((a, p) => a + num(p.amount), 0)),
          recent: pays.slice(0, 20).map(p => pubPay(p)) },
        note: 'orders are inventory orders created here; paymentsSummary covers your most recent 200 payments of every kind.' } };
    }
    if (m === 'POST') {
      const qty = Math.floor(num(B.qty, 1));
      if (!(qty >= 1 && qty <= 10000)) fail(422, 'qty must be 1 to 10000', 'qty ১ থেকে ১০০০০ হতে হবে');
      const productId = str(B.productId || B.id, 60).replace(/[^A-Za-z0-9]/g, '');
      if (!productId) fail(422, 'productId is required', 'productId লাগবে');
      const customerName = str(B.customerName || B.name, 100);
      const phone = str(B.phone || B.customerPhone, 20).replace(/[^0-9+]/g, '');
      const email = str(B.email || B.customerEmail, 100).toLowerCase();
      if (email && !emailOk(email)) fail(422, 'Email is not valid', 'Email সঠিক নয়');
      const out = await withLock('prem2-inventory:' + productId, async () => {
        const prod = await loadProduct(uid, productId);
        const stock = Math.floor(num(prod.stock));
        if (stock < qty) {
          fail(422, 'Insufficient stock: ' + stock + ' left, ' + qty + ' requested',
            'Stock যথেষ্ট নয়: ' + stock + 'টি আছে, ' + qty + 'টি চাওয়া হয়েছে');
        }
        const total = validAmount(money(num(prod.price) * qty));
        const orderId = 'ORD' + rand(6).toUpperCase();
        // Decrement first under the lock; restore if payment creation fails.
        await R.hset('prem2:product:' + prod.id, { stock: stock - qty, updated: now() });
        let ref;
        try {
          ref = await makePayment(uid, total,
            'Order ' + orderId + ': ' + prod.name + ' x' + qty,
            { source: 'inventory-order', productId: prod.id,
              customerName, customerPhone: phone, customerEmail: email });
        } catch (e) {
          await R.hset('prem2:product:' + prod.id, { stock, updated: now() });
          throw e;
        }
        const rec = { id: orderId, uid: String(uid), productId: prod.id,
          productName: prod.name, qty, unitPrice: num(prod.price), total,
          customerName, phone, email, ref, status: 'payment_created', created: now() };
        await R.hset('prem2:order:' + orderId, rec);
        await R.zadd('prem2:user:' + uid + ':orders', rec.created, orderId);
        await R.hset('payment:' + ref, { source: 'inventory-order', prem2OrderId: orderId });
        return { order: pubOrder(rec), ref, total, stockAfter: stock - qty };
      });
      await auditUser(uid, 'orders.create', out.order.id + ' ref=' + out.ref + ' total=' + out.total);
      return { body: { ok: true, ...out, checkoutUrl: checkoutUrl(req, out.ref),
        note: 'Stock was decremented and a payment link created; the order is paid only when that payment is verified paid.' } };
    }
    return null;
  }

  /* ================= 9. Rule-based support assistant (public) ================= */
  const SUPPORT_RULES = [
    { intent: 'trxid', keys: ['trxid', 'trx id', 'transaction id', 'ট্রানজেকশন', 'লেনদেন আইডি'],
      en: 'Your TrxID is in the bKash/Nagad confirmation SMS and in the app under your transaction history, right after a successful send-money/payment. Enter that exact TrxID plus the number you paid from at checkout. Never share your PIN or OTP with anyone; the merchant never needs them.',
      bn: 'আপনার TrxID পাবেন bKash/Nagad-এর confirmation SMS-এ এবং app-এর transaction history-তে, সফলভাবে টাকা পাঠানোর পরপরই। Checkout-এ সেই TrxID আর যে নম্বর থেকে টাকা পাঠিয়েছেন সেটি দিন। PIN বা OTP কাউকে দেবেন না; merchant-এর এগুলো কখনোই লাগে না।' },
    { intent: 'pending', keys: ['pending', 'not confirmed', 'not verified', 'waiting', 'পেন্ডিং', 'আসে নাই', 'আসেনি', 'ashe nai', 'ase nai', 'confirm hocche na', 'verify hocche na'],
      en: 'A pending payment is waiting for verification: the amount, sender number and TrxID you entered must match the money the merchant received. Check those three, wait a few minutes, and if it stays pending contact the merchant with your payment reference and TrxID so they can verify it manually.',
      bn: 'Pending পেমেন্ট যাচাইয়ের অপেক্ষায় আছে: আপনি যে পরিমাণ, sender নম্বর ও TrxID দিয়েছেন তা merchant-এর পাওয়া টাকার সঙ্গে মিলতে হবে। এই তিনটি মিলিয়ে দেখুন, কয়েক মিনিট অপেক্ষা করুন, তারপরও pending থাকলে payment reference ও TrxID দিয়ে merchant-এর সঙ্গে যোগাযোগ করুন, তিনি হাতে যাচাই করতে পারবেন।' },
    { intent: 'refund', keys: ['refund', 'money back', 'ফেরত', 'টাকা ফেরত', 'ferot'],
      en: 'Refunds are sent by the merchant manually, because your money went directly to the merchant number/account, not to this platform. Contact the merchant with your payment reference and TrxID and ask for the refund; if they do not respond, open a support ticket with the same details.',
      bn: 'Refund merchant নিজে হাতে পাঠান, কারণ আপনার টাকা সরাসরি merchant-এর নম্বর/account-এ গেছে, এই platform-এর কাছে নয়। Payment reference ও TrxID দিয়ে merchant-এর কাছে refund চান; সাড়া না পেলে একই তথ্য দিয়ে support ticket খুলুন।' },
    { intent: 'sandbox', keys: ['sandbox', 'test key', 'test payment', 'টেস্ট'],
      en: 'Sandbox mode uses test keys (tk_...) from the dashboard: sandbox payments are fake records for testing your integration, no real money moves and they never appear in your real payment list. Switch to your live API key when you go live.',
      bn: 'Sandbox mode-এ dashboard থেকে নেওয়া test key (tk_...) ব্যবহার হয়: sandbox পেমেন্ট শুধু integration টেস্টের জন্য ভুয়া record, আসল টাকা নড়ে না এবং এগুলো আসল payment list-এ আসে না। Live যাওয়ার সময় live API key ব্যবহার করুন।' },
    { intent: 'api', keys: ['api', 'webhook', 'integration', 'developer'],
      en: 'Create an API key from your dashboard, create payments with the API, and listen for the payment.paid webhook to confirm orders on your server. Always verify the webhook on your server before delivering; keep your API key secret and rotate it if it leaks.',
      bn: 'Dashboard থেকে API key তৈরি করুন, API দিয়ে payment তৈরি করুন, আর আপনার server-এ order confirm করতে payment.paid webhook শুনুন। Delivery দেওয়ার আগে server-এ webhook যাচাই করুন; API key গোপন রাখুন, ফাঁস হলে rotate করুন।' },
    { intent: 'fees', keys: ['fee', 'charge', 'cost', 'commission', 'ফি', 'চার্জ', 'খরচ'],
      en: 'Fees depend on the payment method and the merchant plan/settings, and the exact fee and total are shown at checkout before you pay. If a fee looks wrong, note the payment reference and contact the merchant or open a support ticket.',
      bn: 'Fee নির্ভর করে payment method ও merchant-এর plan/settings-এর উপর, আর সঠিক fee ও মোট পরিমাণ checkout-এ টাকা দেওয়ার আগেই দেখানো হয়। Fee ভুল মনে হলে payment reference লিখে merchant-এর সঙ্গে যোগাযোগ করুন বা support ticket খুলুন।' },
    { intent: 'methods', keys: ['method', 'bkash', 'nagad', 'rocket', 'upay', 'bank', 'card', 'মাধ্যম', 'বিকাশ', 'নগদ'],
      en: 'Available methods (for example bKash, Nagad, Rocket, bank or crypto) depend on what the merchant has configured; the checkout page lists only the methods that merchant accepts. If your method is missing, ask the merchant to enable it.',
      bn: 'কোন মাধ্যম (যেমন bKash, Nagad, Rocket, bank বা crypto) পাওয়া যাবে তা নির্ভর করে merchant কী configure করেছেন তার উপর; checkout page-এ শুধু সেই merchant-এর গ্রহণ করা মাধ্যমগুলোই দেখায়। আপনার মাধ্যম না থাকলে merchant-কে চালু করতে বলুন।' },
    { intent: 'greeting', keys: ['hello', 'hi', 'hey', 'assalamu', 'আসসালামু', 'হ্যালো'],
      en: 'Hello. Ask me about a pending payment, TrxID, refund, payment methods, fees, API or sandbox testing.',
      bn: 'আসসালামু আলাইকুম। Pending পেমেন্ট, TrxID, refund, payment মাধ্যম, fee, API বা sandbox টেস্ট নিয়ে জিজ্ঞেস করুন।' },
  ];
  function supportAnswer(message, langIn) {
    const msg = str(message, 1000);
    const lower = msg.toLowerCase();
    let lang = str(langIn, 5).toLowerCase();
    if (lang !== 'bn' && lang !== 'en') {
      lang = /[\u0980-\u09FF]/.test(msg) ? 'bn'
        : /\b(kivabe|kemon|taka|ashe|ase|hocche|korbo|chai|lagbe|dibo|nibo)\b/.test(lower) ? 'bn' : 'en';
    }
    let best = null;
    for (const rule of SUPPORT_RULES) {
      const hits = rule.keys.filter(k => lower.includes(k)).length;
      if (hits && (!best || hits > best.hits)) best = { rule, hits };
    }
    if (!best) {
      return { lang, intent: 'unknown', confidence: 0.3, suggestTicket: true,
        answer: lang === 'bn'
          ? 'দুঃখিত, এই প্রশ্নের উত্তর আমার জানা নিয়মের মধ্যে নেই। Pending পেমেন্ট, TrxID, refund, মাধ্যম, fee, API বা sandbox নিয়ে জিজ্ঞেস করুন, অথবা বিস্তারিত লিখে support ticket খুলুন।'
          : 'Sorry, that question is outside my known topics. Ask about a pending payment, TrxID, refund, methods, fees, API or sandbox, or open a support ticket with the details.' };
    }
    const confidence = clamp(0.6 + best.hits * 0.12, 0.6, 0.95);
    return { lang, intent: best.rule.intent, confidence: Math.round(confidence * 100) / 100,
      suggestTicket: confidence < 0.7, answer: best.rule[lang] };
  }
  async function supportRoutes(a1, a2, m, B, req, q) {
    if (a1 !== 'support' || a2 !== 'chat' || m !== 'POST') return null;
    await throttle(req, 'prem2-support-chat', 30);
    const message = str(B.message, 1000);
    if (message.length < 2) fail(422, 'Write your question', 'আপনার প্রশ্নটি লিখুন');
    const out = supportAnswer(message, B.lang);
    return { body: { ok: true, ...out, assistantType: 'rule-based',
      note: 'Rule-based assistant with fixed answers for common topics; it is not an AI model and cannot look up your payment. For account-specific help, open a support ticket.' } };
  }

  /* ================= 10. Buyer protection settings ================= */
  function protectionOf(us) {
    us = us || {};
    return { badgeEnabled: !(us.prem2BadgeEnabled === '0' || us.prem2BadgeEnabled === 'false'),
      escrowDefaultDays: clamp(Math.floor(num(us.prem2EscrowDefaultDays, 7)), 0, 365) };
  }
  // premium.js stores escrow as prem:escrow:<id> (fields: uid, ref, status
  // held/released/refunded), indexed per merchant at prem:user:<uid>:escrows.
  async function heldEscrowFor(ref) {
    const p = await loadPayment(ref);
    if (!p || !p.uid) return null;
    const ids = await R.zrevrange('prem:user:' + p.uid + ':escrows', 0, 199);
    if (!ids.length) return null;
    const list = (await R.hgetallMany(ids.map(i => 'prem:escrow:' + i))).filter(Boolean);
    return list.find(e => e.ref === p.ref && e.status === 'held') || null;
  }
  async function isProtected(ref) {
    try {
      const escrow = await heldEscrowFor(ref);
      if (!escrow) return false;
      // Core uses this for the checkout protection badge too, so a merchant
      // who turned the badge off does not show it even with a held escrow.
      const us = await loadUser(escrow.uid) || {};
      return protectionOf(us).badgeEnabled;
    } catch { return false; }
  }
  async function protectionRoutes(a1, a2, m, B, req, q) {
    if (a1 !== 'protection' || a2) return null;
    const uid = needUser(req);
    const us = await loadUser(uid) || {};
    if (m === 'GET') {
      const ids = await R.zrevrange('prem:user:' + uid + ':escrows', 0, 199);
      const list = ids.length
        ? (await R.hgetallMany(ids.map(i => 'prem:escrow:' + i))).filter(Boolean) : [];
      return { body: { settings: protectionOf(us),
        escrows: { total: list.length, held: list.filter(e => e.status === 'held').length },
        note: 'Protection is a record-only escrow hold (premium escrow records): the buyer confirms delivery with a code, but the money already went to your own number/account and the platform does not custody it. badgeEnabled controls the protected badge shown at checkout for payments with a held escrow.' } };
    }
    if (m === 'POST') {
      const cur = protectionOf(us);
      const badgeEnabled = boolOf(B.badgeEnabled, cur.badgeEnabled);
      const daysIn = B.escrowDefaultDays !== undefined ? B.escrowDefaultDays : cur.escrowDefaultDays;
      const days = Math.floor(num(daysIn));
      if (!(days >= 0 && days <= 365)) fail(422, 'escrowDefaultDays must be 0 to 365', 'escrowDefaultDays ০ থেকে ৩৬৫ হতে হবে');
      await R.hset('user:' + uid, { prem2BadgeEnabled: badgeEnabled ? '1' : '0',
        prem2EscrowDefaultDays: days });
      await auditUser(uid, 'protection.settings', 'badge=' + badgeEnabled + ' days=' + days);
      return { body: { ok: true, settings: { badgeEnabled, escrowDefaultDays: days } } };
    }
    return null;
  }

  /* ================= 11. Multi-store report ================= */
  async function storesRoutes(a1, a2, m, B, req, q) {
    if (a1 !== 'stores' || a2 !== 'report' || m !== 'GET') return null;
    const uid = needUser(req);
    const ids = await R.smembers('user:' + uid + ':stores');
    const storeRecs = ids.length
      ? (await R.hgetallMany(ids.map(i => 'store:' + i))).filter(x => x && x.deleted !== '1') : [];
    const blank = (id, name) => ({ storeId: id, name, paidCount: 0, paidTotal: 0,
      pendingCount: 0, pendingTotal: 0, failedCount: 0, totalCount: 0 });
    const byStore = new Map();
    byStore.set('', blank('', 'Main store'));
    for (const st of storeRecs) byStore.set(String(st.id), blank(String(st.id), st.businessName || st.name || 'Store'));
    const pays = await userPayments(uid, 2000);
    for (const p of pays) {
      const key = String(p.storeId || '');
      if (!byStore.has(key)) byStore.set(key, blank(key, 'Store ' + key));
      const s = byStore.get(key);
      s.totalCount++;
      if (p.status === 'paid') { s.paidCount++; s.paidTotal = money(s.paidTotal + num(p.amount)); }
      else if (p.status === 'created' || p.status === 'verifying') {
        s.pendingCount++; s.pendingTotal = money(s.pendingTotal + num(p.amount));
      } else if (p.status === 'failed' || p.status === 'expired') s.failedCount++;
    }
    const stores = [...byStore.values()];
    const total = blank('', 'All stores');
    for (const s of stores) {
      total.paidCount += s.paidCount; total.paidTotal = money(total.paidTotal + s.paidTotal);
      total.pendingCount += s.pendingCount; total.pendingTotal = money(total.pendingTotal + s.pendingTotal);
      total.failedCount += s.failedCount; total.totalCount += s.totalCount;
    }
    delete total.storeId;
    return { body: { stores, total, currency: 'BDT', basedOnPayments: pays.length,
      note: 'Grouped by payment storeId over your most recent 2000 payments; payments without a store count under Main store.' } };
  }

  /* ================= 12. Public status ================= */
  const CHANGELOG = [
    { date: '2026-12-23', title: 'Premium 2',
      items: ['Risk scoring with auto-hold and merchant release',
        'Method failover ranking by receive-limit headroom',
        'Repeat-customer list and one-tap repeat payment links',
        'Dynamic amount-locked QR payments',
        'Merchant credit score (display-only estimate)',
        'Biometric credential registration (device gate, metadata record)',
        'Offline POS sale sync, idempotent by clientId',
        'Inventory and stock-linked orders',
        'Rule-based support assistant in Bangla and English',
        'Buyer-protection badge settings over escrow records',
        'Multi-store consolidated report'] },
    { date: '2026-12-23', title: 'Premium',
      items: ['Sandbox test keys and fake sandbox payments',
        'Scoped API keys with rotation and grace period',
        'TOTP two-factor authentication',
        'Webhook delivery log and replay',
        'Payment splits (recording-only, manual payout)',
        'Escrow hold records with buyer delivery confirmation',
        'Accounting summary with CSV and Tally export',
        'Smart method routing scores',
        'Disputes, refunds, trust page and paid-payment reviews',
        'POS sale links, dunning reminders and priority support'] },
    { date: '2026-12-23', title: 'Batch 7 reliability',
      items: ['Distributed locks and atomic hash updates',
        'SSRF-guarded outbound requests',
        'Redis-backed retry queues for webhooks and jobs',
        'Crypto transaction verification helpers'] },
  ];
  async function statusRoutes(a1, a2, m, B, req, q) {
    if (a1 !== 'status' || a2 || m !== 'GET') return null;
    let database = false;
    try { await R.get('prem2:status:probe'); database = true; } catch { database = false; }
    let emailConfigured = false;
    try { emailConfigured = !!emailProviderSet(); } catch {}
    const g = await getGlobal().catch(() => ({}));
    return { body: { ok: database, version: '2.0',
      siteName: (g && g.siteName) || 'Kryo Pay',
      components: { api: true, database, emailConfigured },
      changelog: CHANGELOG, at: now() } };
  }

  /* ================= Dispatcher ================= */
  async function handle(seg, m, B, req, q) {
    seg = Array.isArray(seg) ? seg.map(s => String(s || '')) : [];
    m = String(m || 'GET').toUpperCase();
    B = B || {}; q = q || {}; req = req || { headers: {} };
    const a0 = seg[0] || '', a1 = seg[1] || '', a2 = seg[2] || '';
    if (a0 === 'prem2-public') {
      let r = await supportRoutes(a1, a2, m, B, req, q); if (r) return r;
      r = await statusRoutes(a1, a2, m, B, req, q); if (r) return r;
      return null;
    }
    if (a0 !== 'prem2') return null;
    void needAdmin; void audit; // reserved in C; no admin routes in premium2
    let r = await riskRoutes(a1, a2, m, B, req, q); if (r) return r;
    r = await failoverRoutes(a1, a2, m, B, req, q); if (r) return r;
    r = await repeatRoutes(a1, a2, m, B, req, q); if (r) return r;
    r = await qrRoutes(a1, a2, m, B, req, q); if (r) return r;
    r = await creditRoutes(a1, a2, m, B, req, q); if (r) return r;
    r = await biometricRoutes(a1, a2, m, B, req, q); if (r) return r;
    r = await posRoutes(a1, a2, m, B, req, q); if (r) return r;
    r = await inventoryRoutes(a1, a2, m, B, req, q); if (r) return r;
    r = await orderRoutes(a1, a2, m, B, req, q); if (r) return r;
    r = await protectionRoutes(a1, a2, m, B, req, q); if (r) return r;
    r = await storesRoutes(a1, a2, m, B, req, q); if (r) return r;
    return null;
  }

  return { handle, assessRisk, failoverFor, isProtected };
};
