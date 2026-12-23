'use strict';
/* Kryo Pay — third feature list (no voice notification, no KYC).
   User: PWA, tip/donation, split payment, link expiry+password, custom invoice
   number format, expense tracker, profit calculator, customer review,
   multi-currency display. Admin: merchant leaderboard, trial-abuse detection,
   auto-suspend suspicious, email campaign builder, FAQ editor, changelog popup,
   referral-fraud detection, DB storage monitor, API rate limit per plan,
   maintenance countdown. Routes: /api/f3/* (user), /api/f3-admin/* (admin),
   /api/f3-public/* (no login). */
const crypto = require('crypto');
module.exports = function (C) {
  const { R, fail, parseJ, money, rand, getGlobal, planState, needUser, needAdmin,
    audit, pushNotif, pushActivity, pubPay, createPayment, sendEmail, origin } = C;
  const sha = v => crypto.createHash('sha256').update(String(v)).digest('hex');
  const num = (v, d) => { const n = Number(v); return isFinite(n) ? n : (d || 0); };
  const str = (v, n) => String(v == null ? '' : v).slice(0, n || 200);
  const now = () => Date.now();
  const DISPOSABLE = ['mailinator.com','yopmail.com','guerrillamail.com','sharklasers.com','tempmail.com','10minutemail.com','throwaway.email','getnada.com','maildrop.cc','example.com','test.bd'];

  /* ---------- multi-currency ---------- */
  const CUR_DEF = { USD: 120, EUR: 130, GBP: 152, INR: 1.42, AED: 32.7, SAR: 32, SGD: 89, MYR: 25.5 };
  async function currencyRates() {
    const g = await getGlobal();
    const saved = parseJ(g.currencyRates, {});
    const out = { BDT: 1 };
    for (const k of Object.keys(CUR_DEF)) out[k] = num(saved[k]) > 0 ? num(saved[k]) : (k === 'USD' ? (num(g.usdRate) || CUR_DEF.USD) : CUR_DEF[k]);
    return out;
  }
  const convert = (bdt, rates) => Object.fromEntries(Object.entries(rates).map(([k, r]) => [k, Math.round((Number(bdt) || 0) / r * 100) / 100]));

  /* ---------- invoice number format ---------- */
  function formatInvoiceNo(fmt, seq, d) {
    d = d || new Date();
    const pad = (n, w) => String(n).padStart(w, '0');
    return String(fmt || 'INV-{YYYY}{MM}-{SEQ:4}')
      .replace(/\{YYYY\}/g, d.getFullYear()).replace(/\{YY\}/g, pad(d.getFullYear() % 100, 2))
      .replace(/\{MM\}/g, pad(d.getMonth() + 1, 2)).replace(/\{DD\}/g, pad(d.getDate(), 2))
      .replace(/\{SEQ:(\d)\}/g, (m, w) => pad(seq, Number(w))).replace(/\{SEQ\}/g, seq)
      .replace(/[^A-Za-z0-9\-_]/g, '').slice(0, 40);
  }
  async function nextInvoiceRef(uid) {
    const us = await R.hgetall('user:' + uid) || {};
    if (!us.invoiceFormat) return '';
    const seq = await R.incr('invseq:' + uid);
    let ref = formatInvoiceNo(us.invoiceFormat, seq);
    let guard = 0;
    while (ref && await R.hgetall('invoice:' + ref) && guard++ < 20) ref = formatInvoiceNo(us.invoiceFormat, await R.incr('invseq:' + uid));
    return ref;
  }

  /* ---------- API rate limit per plan ---------- */
  const RATE_DEF = { trial: 30, starter: 60, pro: 300, business: 1000, none: 10 };
  async function rateLimits() {
    const g = await getGlobal(); const saved = parseJ(g.apiRateLimits, {});
    const out = {}; for (const k of Object.keys(RATE_DEF)) out[k] = saved[k] === undefined ? RATE_DEF[k] : Math.max(0, Math.floor(num(saved[k])));
    return out;
  }
  async function rateLimitFor(uid) {
    const us = await R.hgetall('user:' + uid) || {};
    const ps = planState(us, await getGlobal());
    const lims = await rateLimits();
    return { plan: ps.plan, perMinute: lims[ps.plan] !== undefined ? lims[ps.plan] : 60 };
  }

  /* ---------- helpers ---------- */
  async function allUsers() {
    const ids = await R.smembers('users:all');
    return (await R.hgetallMany(ids.map(i => 'user:' + i))).filter(Boolean);
  }
  async function userPayments(uid) {
    const refs = await R.zrange('user:' + uid + ':payments', 0, -1);
    return (await R.hgetallMany(refs.map(r => 'payment:' + r))).filter(Boolean);
  }
  async function loadPayRaw(ref) {
    const p = await R.hgetall('payment:' + String(ref || '').replace(/[^A-Z0-9]/gi, ''));
    if (!p) fail(404, 'Payment not found', 'পেমেন্ট পাওয়া যায়নি');
    return p;
  }

  /* ---------- admin analytics ---------- */
  async function leaderboard(limit) {
    const users = await allUsers(); const rows = [];
    for (const u of users) {
      const pays = await userPayments(u.id);
      const paid = pays.filter(p => p.status === 'paid');
      rows.push({ uid: u.id, name: u.name || '', businessName: u.businessName || '', email: u.email || '',
        plan: planState(u, await getGlobal()).plan, paidCount: paid.length,
        paidAmount: money(paid.reduce((a, p) => a + num(p.amount), 0)),
        totalCount: pays.length, lastPaidAt: paid.reduce((a, p) => Math.max(a, num(p.paidAt)), 0) });
    }
    return rows.sort((a, b) => b.paidAmount - a.paidAmount).slice(0, limit || 20);
  }
  function trialAbuse(users) {
    const flags = [];
    const byPhone = {}, byDomain = {};
    for (const u of users) {
      const phone = String(u.phone || '').replace(/\D/g, '').slice(-11);
      if (phone) (byPhone[phone] = byPhone[phone] || []).push(u);
      const dom = String(u.email || '').split('@')[1] || '';
      if (DISPOSABLE.includes(dom)) flags.push({ uid: u.id, email: u.email, type: 'disposable-email', detail: 'Disposable/test email domain: ' + dom });
      if (dom) (byDomain[dom] = byDomain[dom] || []).push(u);
    }
    for (const [phone, list] of Object.entries(byPhone)) if (list.length > 1)
      for (const u of list) flags.push({ uid: u.id, email: u.email, type: 'same-phone', detail: list.length + ' accounts share phone …' + phone.slice(-4) });
    const dayAgo = now() - 864e5;
    const fresh = users.filter(u => num(u.created) > dayAgo && !u.plan);
    if (fresh.length >= 10) flags.push({ uid: '', email: '', type: 'trial-spike', detail: fresh.length + ' new trial accounts in 24h' });
    return flags;
  }
  function referralFraud(users) {
    const byId = Object.fromEntries(users.map(u => [String(u.id), u]));
    const flags = [];
    for (const u of users) {
      if (!u.referredBy) continue;
      const ref = byId[String(u.referredBy)];
      if (String(u.referredBy) === String(u.id)) flags.push({ uid: u.id, email: u.email, type: 'self-referral', detail: 'Referred by own account' });
      if (ref && u.phone && ref.phone && String(u.phone).replace(/\D/g, '').slice(-11) === String(ref.phone).replace(/\D/g, '').slice(-11))
        flags.push({ uid: u.id, email: u.email, type: 'same-phone-referral', detail: 'Same phone as referrer ' + (ref.email || '') });
      if (ref && ref.referredBy && String(ref.referredBy) === String(u.id))
        flags.push({ uid: u.id, email: u.email, type: 'referral-loop', detail: 'Circular referral with ' + (ref.email || '') });
    }
    const byRef = {};
    for (const u of users) if (u.referredBy) (byRef[u.referredBy] = byRef[u.referredBy] || []).push(u);
    for (const [rid, list] of Object.entries(byRef)) {
      const day = list.filter(u => num(u.created) > now() - 864e5);
      if (day.length >= 5) flags.push({ uid: rid, email: (byId[rid] || {}).email || '', type: 'referral-burst', detail: day.length + ' referrals in 24h' });
      const neverPaid = list.filter(u => !u.plan && num(u.created) < now() - 7 * 864e5);
      if (list.length >= 5 && neverPaid.length === list.length)
        flags.push({ uid: rid, email: (byId[rid] || {}).email || '', type: 'dead-referrals', detail: list.length + ' referrals, none ever bought a plan' });
    }
    return flags;
  }
  async function suspiciousUsers() {
    const users = await allUsers(); const g = await getGlobal();
    const rules = parseJ(g.autoSuspendRules, {});
    const maxSusp = num(rules.maxSuspicious, 5), maxFailed = num(rules.maxFailed, 20);
    const susp = (await R.lrange('admin:suspicious', 0, 99)).map(x => parseJ(x, null)).filter(Boolean);
    const rows = [];
    for (const u of users) {
      const pays = await userPayments(u.id);
      const failed = pays.filter(p => ['failed', 'expired'].includes(p.status)).length;
      const suspCount = susp.filter(s => String(s.uid) === String(u.id)).length;
      const abuse = trialAbuse([u]).length;
      const score = suspCount * 2 + Math.floor(failed / 5) + abuse * 3;
      if (suspCount >= maxSusp || failed >= maxFailed || score >= 10)
        rows.push({ uid: u.id, email: u.email, name: u.name || '', suspended: u.suspended === '1',
          suspiciousCount: suspCount, failedCount: failed, score,
          reason: suspCount >= maxSusp ? suspCount + ' suspicious alerts' : failed >= maxFailed ? failed + ' failed/expired payments' : 'risk score ' + score });
    }
    return { rows, rules: { enabled: rules.enabled === true, maxSuspicious: maxSusp, maxFailed } };
  }
  async function runAutoSuspend() {
    const { rows, rules } = await suspiciousUsers();
    if (!rules.enabled) return { enabled: false, suspended: [] };
    const done = [];
    for (const r of rows) {
      if (r.suspended) continue;
      await R.hset('user:' + r.uid, { suspended: '1', suspendReason: 'Auto-suspend: ' + r.reason });
      await audit('auto-suspend', r.email + ' · ' + r.reason);
      await pushNotif(r.uid, 'account', 'Account suspended', 'অ্যাকাউন্ট স্থগিত', r.reason + '. Contact support.');
      done.push(r);
    }
    return { enabled: true, suspended: done };
  }
  async function storageMonitor() {
    const users = await allUsers();
    let payCount = 0, payBytes = 0, userBytes = 0;
    for (const u of users) {
      userBytes += JSON.stringify(u).length;
      const pays = await userPayments(u.id);
      payCount += pays.length;
      payBytes += pays.reduce((a, p) => a + JSON.stringify(p).length, 0);
    }
    const counts = {
      users: users.length, payments: payCount,
      contacts: (await R.lrange('contacts:all', 0, 199)).length,
      suspicious: (await R.lrange('admin:suspicious', 0, 99)).length,
      activity: (await R.lrange('admin:activity', 0, 99)).length,
      audit: (await R.lrange('admin:audit', 0, 99)).length,
      campaigns: (await R.lrange('f3:campaigns', 0, 99)).length,
      reviews: (await R.lrange('f3:reviews:all', 0, 499)).length,
    };
    const estBytes = userBytes + payBytes;
    return { counts, estimatedBytes: estBytes, estimatedMB: Math.round(estBytes / 1048576 * 100) / 100,
      note: 'Estimate from user+payment records; media (QR/logo images) stored separately in Redis.' };
  }

  /* ---------- route handler ---------- */
  async function handle(req, seg, B, q) {
    const m = req.method, a1 = seg[1] || '', a2 = seg[2] || '';

    /* ===== public ===== */
    if (seg[0] === 'f3-public') {
      if (a1 === 'currencies' && m === 'GET') {
        const rates = await currencyRates();
        return { body: { base: 'BDT', rates, convert: q.amount ? convert(num(q.amount), rates) : undefined } };
      }
      if (a1 === 'faq' && m === 'GET') {
        const g = await getGlobal();
        return { body: { faq: parseJ(g.faqItems, []) } };
      }
      if (a1 === 'changelog' && m === 'GET') {
        const g = await getGlobal();
        const items = parseJ(g.changelogItems, []);
        return { body: { changelog: items, latest: items[0] || null } };
      }
      if (a1 === 'maintenance' && m === 'GET') {
        const g = await getGlobal();
        const start = num(g.maintenanceStart), end = num(g.maintenanceEnd);
        return { body: { maintenance: g.maintenance === '1', start, end,
          message: g.maintenanceMessage || '', messageBn: g.maintenanceMessageBn || '',
          upcoming: start > now(), active: g.maintenance === '1' || (start && end && now() >= start && now() <= end),
          secondsToStart: start > now() ? Math.floor((start - now()) / 1000) : 0,
          secondsToEnd: end > now() ? Math.floor((end - now()) / 1000) : 0 } };
      }
      if (a1 === 'tip' && m === 'POST') {
        const p = await loadPayRaw(B.ref);
        if (p.status !== 'created') fail(409, 'Tip can only be added before payment starts', 'পেমেন্ট শুরুর আগেই টিপ যোগ করা যাবে');
        const us = await R.hgetall('user:' + p.uid) || {};
        if (us.tipEnabled !== '1') fail(403, 'Tips are not enabled by this merchant', 'এই মার্চেন্ট টিপ চালু করেননি');
        const base = num(p.baseAmount || p.amount) - num(p.tipAmount);
        const tip = money(Math.max(0, Math.min(num(B.tipAmount), base)));
        const total = money(base + tip);
        await R.hset('payment:' + p.ref, { tipAmount: tip, amount: total, baseAmount: total, payAmount: total });
        return { body: { ok: true, ref: p.ref, tipAmount: tip, amount: total } };
      }
      if (a1 === 'tip-info' && m === 'GET') {
        const p = await loadPayRaw(q.ref);
        const us = await R.hgetall('user:' + p.uid) || {};
        return { body: { tipEnabled: us.tipEnabled === '1', tipPercents: parseJ(us.tipPercents, [5, 10, 15]),
          tipLabel: us.tipLabel || '', amount: num(p.amount), tipAmount: num(p.tipAmount) } };
      }
      if (a1 === 'link-info' && m === 'GET') {
        const p = await loadPayRaw(q.ref);
        return { body: { ref: p.ref, passwordProtected: !!p.linkPasswordHash,
          expiresAt: num(p.linkExpiresAt), expired: !!num(p.linkExpiresAt) && now() > num(p.linkExpiresAt),
          status: p.status } };
      }
      if (a1 === 'link-open' && m === 'POST') {
        const p = await loadPayRaw(B.ref);
        if (num(p.linkExpiresAt) && now() > num(p.linkExpiresAt))
          fail(410, 'This payment link has expired', 'এই পেমেন্ট লিংকের মেয়াদ শেষ');
        if (p.linkPasswordHash && sha(str(B.password, 100)) !== p.linkPasswordHash)
          fail(401, 'Wrong link password', 'লিংকের পাসওয়ার্ড ভুল');
        return { body: { ok: true, ref: p.ref } };
      }
      if (a1 === 'review' && m === 'POST') {
        const p = await loadPayRaw(B.ref);
        if (p.status !== 'paid') fail(409, 'Review is available after successful payment', 'সফল পেমেন্টের পর রিভিউ দেওয়া যাবে');
        if (await R.hgetall('f3:review:' + p.ref)) fail(409, 'Review already submitted for this payment', 'এই পেমেন্টে ইতিমধ্যে রিভিউ দেওয়া হয়েছে');
        const rating = Math.max(1, Math.min(5, Math.floor(num(B.rating, 5))));
        const rev = { ref: p.ref, uid: p.uid, rating, name: str(B.name, 60), comment: str(B.comment, 500), at: now() };
        await R.hset('f3:review:' + p.ref, rev);
        await R.lpush('f3:reviews:' + p.uid, JSON.stringify(rev)); await R.ltrim('f3:reviews:' + p.uid, 0, 199);
        await R.lpush('f3:reviews:all', JSON.stringify(rev)); await R.ltrim('f3:reviews:all', 0, 499);
        await pushNotif(p.uid, 'review', 'New customer review', 'নতুন কাস্টমার রিভিউ', rating + '· ' + p.ref);
        return { body: { ok: true, review: rev } };
      }
      if (a1 === 'split' && m === 'GET') {
        const refs = parseJ(await R.get('f3:split:' + str(q.group, 40)), []);
        const pays = (await R.hgetallMany(refs.map(r => 'payment:' + r))).filter(Boolean);
        const total = money(pays.reduce((a, p) => a + num(p.amount), 0));
        const paid = money(pays.filter(p => p.status === 'paid').reduce((a, p) => a + num(p.amount), 0));
        return { body: { group: q.group, total, paid, remaining: money(total - paid),
          complete: pays.length > 0 && paid >= total - 0.01,
          parts: pays.map(p => ({ ...pubPay(p), checkoutUrl: origin(req) + '/app.html#/c/' + p.ref })) } };
      }
      fail(404, 'Not found', 'পাওয়া যায়নি');
    }

    /* ===== user ===== */
    if (seg[0] === 'f3') {
      const uid = needUser(req);
      const us = await R.hgetall('user:' + uid) || {};
      if (a1 === 'settings' && m === 'GET') return { body: {
        tipEnabled: us.tipEnabled === '1', tipPercents: parseJ(us.tipPercents, [5, 10, 15]), tipLabel: us.tipLabel || '',
        invoiceFormat: us.invoiceFormat || '', displayCurrency: us.displayCurrency || 'BDT',
        rates: await currencyRates() } };
      if (a1 === 'settings' && m === 'POST') {
        const upd = {};
        if (B.tipEnabled !== undefined) upd.tipEnabled = B.tipEnabled ? '1' : '';
        if (B.tipPercents !== undefined) upd.tipPercents = JSON.stringify((Array.isArray(B.tipPercents) ? B.tipPercents : []).map(x => Math.max(0, Math.min(100, num(x)))).slice(0, 6));
        if (B.tipLabel !== undefined) upd.tipLabel = str(B.tipLabel, 60);
        if (B.invoiceFormat !== undefined) {
          const f = str(B.invoiceFormat, 40);
          if (f && !/\{SEQ/.test(f)) fail(422, 'Invoice format must include {SEQ} or {SEQ:4}', 'ইনভয়েস ফরম্যাটে {SEQ} বা {SEQ:4} থাকতে হবে');
          upd.invoiceFormat = f;
        }
        if (B.displayCurrency !== undefined) upd.displayCurrency = str(B.displayCurrency, 5).toUpperCase();
        await R.hset('user:' + uid, upd);
        return { body: { ok: true } };
      }
      if (a1 === 'invoice-preview' && m === 'GET') {
        const seq = num(await R.get('invseq:' + uid)) + 1;
        return { body: { format: us.invoiceFormat || 'INV-{YYYY}{MM}-{SEQ:4}',
          preview: formatInvoiceNo(us.invoiceFormat || 'INV-{YYYY}{MM}-{SEQ:4}', seq), nextSeq: seq } };
      }
      if (a1 === 'split' && m === 'POST') {
        const parts = Array.isArray(B.parts) ? B.parts.filter(p => num(p.amount) >= 1).slice(0, 5) : [];
        if (parts.length < 2) fail(422, 'Split needs at least 2 parts of ৳1+', 'স্প্লিটে কমপক্ষে ২টি অংশ (৳১+) লাগবে');
        const group = 'SPL' + rand(5).toUpperCase();
        const refs = [];
        for (const part of parts) {
          const ref = await createPayment(uid, money(num(part.amount)),
            (str(B.note, 120) || 'Split payment') + ' · ' + group + (part.method ? ' · ' + str(part.method, 30) : ''),
            '', '', { customerName: B.customerName || '', customerPhone: B.customerPhone || '' });
          await R.hset('payment:' + ref, { splitGroup: group, splitMethod: str(part.method, 30) });
          refs.push(ref);
        }
        await R.set('f3:split:' + group, JSON.stringify(refs));
        return { body: { ok: true, group, total: money(parts.reduce((a, p) => a + num(p.amount), 0)),
          parts: refs.map((r, i) => ({ ref: r, amount: money(num(parts[i].amount)), method: str(parts[i].method, 30),
            checkoutUrl: origin(req) + '/app.html#/c/' + r })) } };
      }
      if (a1 === 'link' && m === 'POST') {
        const ref = await createPayment(uid, B.amount, B.note || '', '', '',
          { customerName: B.customerName || '', customerPhone: B.customerPhone || '' });
        const hours = Math.max(0, Math.min(24 * 30, num(B.expiresHours)));
        const upd = {};
        if (hours > 0) upd.linkExpiresAt = now() + hours * 3600e3;
        if (B.password) upd.linkPasswordHash = sha(str(B.password, 100));
        if (Object.keys(upd).length) await R.hset('payment:' + ref, upd);
        return { body: { ok: true, ref, checkoutUrl: origin(req) + '/app.html#/c/' + ref,
          expiresAt: upd.linkExpiresAt || 0, passwordProtected: !!upd.linkPasswordHash } };
      }
      if (a1 === 'expenses') {
        const key = 'f3:expenses:' + uid;
        if (m === 'GET') {
          const list = (await R.lrange(key, 0, 499)).map(x => parseJ(x, null)).filter(Boolean);
          const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
          const byCat = {};
          for (const e of list) byCat[e.category] = money((byCat[e.category] || 0) + num(e.amount));
          return { body: { expenses: list, total: money(list.reduce((a, e) => a + num(e.amount), 0)),
            monthTotal: money(list.filter(e => num(e.at) >= monthStart.getTime()).reduce((a, e) => a + num(e.amount), 0)), byCategory: byCat } };
        }
        if (m === 'POST' && a2 === 'delete') {
          const list = (await R.lrange(key, 0, 499)).map(x => parseJ(x, null)).filter(Boolean)
            .filter(e => e.id !== str(B.id, 40));
          await R.del(key);
          for (const e of list.reverse()) await R.lpush(key, JSON.stringify(e));
          return { body: { ok: true } };
        }
        if (m === 'POST') {
          const amount = money(num(B.amount));
          if (amount <= 0) fail(422, 'Expense amount must be above 0', 'খরচের পরিমাণ ০-এর বেশি হতে হবে');
          const e = { id: rand(5), amount, category: str(B.category, 40) || 'Other',
            note: str(B.note, 200), at: num(B.at) || now() };
          await R.lpush(key, JSON.stringify(e)); await R.ltrim(key, 0, 499);
          return { body: { ok: true, expense: e } };
        }
      }
      if (a1 === 'profit' && m === 'POST') {
        const cost = num(B.cost), price = num(B.price), qty = Math.max(1, Math.floor(num(B.qty, 1)));
        const feePct = Math.max(0, Math.min(100, num(B.feePercent)));
        const delivery = num(B.delivery), other = num(B.other);
        const revenue = money(price * qty);
        const fees = money(revenue * feePct / 100);
        const totalCost = money(cost * qty + delivery + other + fees);
        const profit = money(revenue - totalCost);
        const result = { revenue, fees, totalCost, profit,
          marginPercent: revenue ? Math.round(profit / revenue * 10000) / 100 : 0,
          perUnitProfit: money(profit / qty),
          breakEvenQty: price * (1 - feePct / 100) > cost ? Math.ceil((delivery + other) / (price * (1 - feePct / 100) - cost)) : null };
        if (B.save) {
          await R.lpush('f3:profit:' + uid, JSON.stringify({ id: rand(5), name: str(B.name, 60), cost, price, qty, feePercent: feePct, delivery, other, ...result, at: now() }));
          await R.ltrim('f3:profit:' + uid, 0, 99);
        }
        return { body: { ok: true, ...result } };
      }
      if (a1 === 'profit' && m === 'GET')
        return { body: { scenarios: (await R.lrange('f3:profit:' + uid, 0, 99)).map(x => parseJ(x, null)).filter(Boolean) } };
      if (a1 === 'reviews' && m === 'GET') {
        const list = (await R.lrange('f3:reviews:' + uid, 0, 199)).map(x => parseJ(x, null)).filter(Boolean);
        return { body: { reviews: list, count: list.length,
          average: list.length ? Math.round(list.reduce((a, r) => a + num(r.rating), 0) / list.length * 100) / 100 : 0 } };
      }
      if (a1 === 'currencies' && m === 'GET') {
        const rates = await currencyRates();
        return { body: { base: 'BDT', rates, displayCurrency: us.displayCurrency || 'BDT',
          convert: q.amount ? convert(num(q.amount), rates) : undefined } };
      }
      fail(404, 'Not found', 'পাওয়া যায়নি');
    }

    /* ===== admin ===== */
    if (seg[0] === 'f3-admin') {
const _aa = needAdmin(req); if (_aa && _aa.role === 'support' && m === 'POST') fail(403, 'Support admins cannot change admin settings. A super admin is required.', 'সাপোর্ট অ্যাডমিন অ্যাডমিন সেটিংস বদলাতে পারবেন না। সুপার অ্যাডমিন লাগবে।');
      const g = await getGlobal();
      if (a1 === 'leaderboard' && m === 'GET') return { body: { leaderboard: await leaderboard(Math.min(100, num(q.limit, 20))) } };
      if (a1 === 'trial-abuse' && m === 'GET') return { body: { flags: trialAbuse(await allUsers()) } };
      if (a1 === 'referral-fraud' && m === 'GET') return { body: { flags: referralFraud(await allUsers()) } };
      if (a1 === 'suspicious' && m === 'GET') return { body: await suspiciousUsers() };
      if (a1 === 'auto-suspend' && m === 'POST') {
        if (B.rules) await R.hset('global:settings', { autoSuspendRules: JSON.stringify({
          enabled: B.rules.enabled === true,
          maxSuspicious: Math.max(1, Math.floor(num(B.rules.maxSuspicious, 5))),
          maxFailed: Math.max(1, Math.floor(num(B.rules.maxFailed, 20))) }) });
        if (B.run) return { body: { ok: true, ...(await runAutoSuspend()) } };
        return { body: { ok: true, ...(await suspiciousUsers()) } };
      }
      if (a1 === 'campaigns') {
        if (m === 'GET') return { body: { campaigns: (await R.lrange('f3:campaigns', 0, 99)).map(x => parseJ(x, null)).filter(Boolean) } };
        if (m === 'POST') {
          const subject = str(B.subject, 150), body = str(B.body, 5000);
          if (!subject || body.length < 5) fail(422, 'Campaign subject and body are required', 'ক্যাম্পেইনের বিষয় ও বার্তা লাগবে');
          const audience = ['all', 'active', 'trial', 'starter', 'pro', 'business'].includes(B.audience) ? B.audience : 'all';
          const users = await allUsers();
          const targets = users.filter(u => {
            if (!u.email || u.suspended === '1') return false;
            if (audience === 'all') return true;
            const ps = planState(u, g);
            return audience === 'active' ? ps.active : ps.plan === audience;
          });
          let sent = 0, failed = 0;
          if (B.testEmail) { (await sendEmail(str(B.testEmail, 100), subject, body)) ? sent++ : failed++; }
          else for (const u of targets.slice(0, 500)) { (await sendEmail(u.email, subject, body)) ? sent++ : failed++; }
          const camp = { id: rand(5), subject, audience, recipients: B.testEmail ? 1 : targets.length,
            sent, failed, providerConfigured: sent > 0, at: now() };
          await R.lpush('f3:campaigns', JSON.stringify(camp)); await R.ltrim('f3:campaigns', 0, 99);
          await audit('email-campaign', subject + ' · ' + audience + ' · sent ' + sent + '/' + camp.recipients);
          return { body: { ok: true, campaign: camp,
            note: sent === 0 ? 'No email provider configured (Resend/SMTP) — campaign saved, 0 sent.' : '' } };
        }
      }
      if (a1 === 'faq') {
        if (m === 'GET') return { body: { faq: parseJ(g.faqItems, []) } };
        if (m === 'POST') {
          const items = (Array.isArray(B.faq) ? B.faq : []).slice(0, 100)
            .map(x => ({ q: str(x.q, 300), qBn: str(x.qBn, 300), a: str(x.a, 2000), aBn: str(x.aBn, 2000) }))
            .filter(x => x.q || x.qBn);
          await R.hset('global:settings', { faqItems: JSON.stringify(items) });
          await audit('faq-edit', items.length + ' items');
          return { body: { ok: true, faq: items } };
        }
      }
      if (a1 === 'changelog') {
        if (m === 'GET') return { body: { changelog: parseJ(g.changelogItems, []) } };
        if (m === 'POST') {
          const items = (Array.isArray(B.changelog) ? B.changelog : []).slice(0, 50)
            .map(x => ({ version: str(x.version, 30), title: str(x.title, 150), titleBn: str(x.titleBn, 150),
              body: str(x.body, 2000), bodyBn: str(x.bodyBn, 2000), at: num(x.at) || now() }))
            .filter(x => x.version && (x.title || x.titleBn));
          await R.hset('global:settings', { changelogItems: JSON.stringify(items) });
          await audit('changelog-edit', items.length + ' entries');
          return { body: { ok: true, changelog: items } };
        }
      }
      if (a1 === 'storage' && m === 'GET') return { body: await storageMonitor() };
      if (a1 === 'rate-limits') {
        if (m === 'GET') return { body: { rateLimits: await rateLimits(), defaults: RATE_DEF } };
        if (m === 'POST') {
          const out = {};
          for (const k of Object.keys(RATE_DEF)) out[k] = Math.max(0, Math.floor(num((B.rateLimits || {})[k], RATE_DEF[k])));
          await R.hset('global:settings', { apiRateLimits: JSON.stringify(out) });
          await audit('api-rate-limits', JSON.stringify(out));
          return { body: { ok: true, rateLimits: out } };
        }
      }
      if (a1 === 'currency-rates' && m === 'POST') {
        const out = {};
        for (const k of Object.keys(CUR_DEF)) { const v = num((B.rates || {})[k]); if (v > 0) out[k] = v; }
        await R.hset('global:settings', { currencyRates: JSON.stringify(out) });
        return { body: { ok: true, rates: await currencyRates() } };
      }
      if (a1 === 'maintenance' && m === 'POST') {
        const upd = { maintenanceMessage: str(B.message, 300), maintenanceMessageBn: str(B.messageBn, 300) };
        if (B.start !== undefined) upd.maintenanceStart = num(B.start) || '';
        if (B.end !== undefined) upd.maintenanceEnd = num(B.end) || '';
        if (B.maintenance !== undefined) upd.maintenance = B.maintenance ? '1' : '';
        await R.hset('global:settings', upd);
        await audit('maintenance-countdown', JSON.stringify(upd).slice(0, 150));
        return { body: { ok: true, ...upd } };
      }
      if (a1 === 'reviews' && m === 'GET')
        return { body: { reviews: (await R.lrange('f3:reviews:all', 0, 499)).map(x => parseJ(x, null)).filter(Boolean) } };
      fail(404, 'Not found', 'পাওয়া যায়নি');
    }
    return null;
  }

  return { handle, nextInvoiceRef, formatInvoiceNo, rateLimitFor, rateLimits, currencyRates, runAutoSuspend };
};
