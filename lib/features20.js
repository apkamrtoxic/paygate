'use strict';
/* Kryo Pay — 20 extra features + per-method receive limits.
   Self-contained module: core.js passes helpers in, routes are handled here
   under /api/fx/* (user), /api/fx-admin/* (admin), /api/track, /api/recurring-pay.
   Hooks exported for core: limitCheck, annotateMethods, onPaid, fraudCheck,
   announcementNow, maybeAutoBackup, notifyAllowed. */
module.exports = function (C) {
  const { R, fail, parseJ, money, rand, getGlobal, planState, needUser, needAdmin,
    audit, pushNotif, pushActivity, pubPay, createPayment, methodsAll, toCsv } = C;

  /* ---------- receive-limit defaults (researched 2026-12-23) ----------
     0 = unlimited / admin-set. Per wallet type: Personal / Merchant / Agent / Bangla QR.
     Sources: Bangladesh Bank PSD Circular 05 (27 Mar 2025) personal MFS ceilings
     (Send Money 50k/day, 300k/month, balance 500k; cash-in 50k/300k; cash-out 30k/200k);
     bKash limits page (Personal Retail receive 30k/day, 500k/month; Payment no limit);
     Nagad limits page (10-50k/txn, 50k/day, 300k/month); DBBL Rocket page
     (P2P 25k/txn/day); Upay limits page (Send Money 10-25k/txn, 50k/day, 300k/month);
     Trust Bank Tap (cash-out 30k/day, 200k/month); Islami Bank CellFin page
     (Add Money/Send Money 5 lakh/txn, 10 lakh/day, 10 lakh/month, balance 10 lakh);
     bank/NPSB receive is bank-set (no MFS cap) -> unlimited default.
     Providers may set lower limits; admin can edit every number. */
  const P = (perTxn, perDay, perMonth) => ({ perTxn, perDay, perMonth });
  const BB = P(50000, 50000, 300000);          // BB personal ceiling
  const AGENT = P(50000, 50000, 300000);       // cash-in ceiling
  const MERCH = P(0, 0, 0);                    // merchant agreement based
  const BQR = P(0, 0, 0);                      // Bangla QR merchant payment
  const std = (personal) => ({ Personal: personal || BB, Merchant: MERCH, Agent: AGENT, 'Bangla QR': BQR });
  const LIMIT_DEFAULTS = {
    bkash: std(), nagad: std(), rocket: std(P(25000, 50000, 300000)),
    upay: std(P(25000, 50000, 300000)), tap: std(), okwallet: std(), mcash: std(),
    surecash: std(), ucash: std(), mycash: std(), ipay: std(), tallypay: std(),
    cellfin: { Personal: P(500000, 1000000, 1000000), Merchant: MERCH, Agent: P(500000, 1000000, 1000000), 'Bangla QR': BQR },
    bank: std(P(0, 0, 0)), npsb: std(P(0, 0, 0)), banglaqr: std(BB), banglamultiqr: std(BB),
    tallykhataqr: std(BB), binance: std(P(0, 0, 0)), bybit: std(P(0, 0, 0)),
    payeer: std(P(0, 0, 0)), nowpayments: std(P(0, 0, 0)), oxapay: std(P(0, 0, 0)),
    cryptomus: std(P(0, 0, 0)), coinpayments: std(P(0, 0, 0)), upi: std(P(0, 0, 0)),
    grm: std(P(0, 0, 0)), cryptocoin: std(P(0, 0, 0)),
  };
  const BANK_KEYS = ['bank','npsb','islami','dutchbangla','brac','city','eastern','pubali','sonali','janata','agrani','rupali','uttara','prime'];
  for (const k of BANK_KEYS) if (!LIMIT_DEFAULTS[k]) LIMIT_DEFAULTS[k] = std(P(0, 0, 0));
  const LIMIT_SOURCE = 'Defaults researched 2026-12-23: Bangladesh Bank PSD Circular 05 (27 Mar 2025) personal MFS ceilings — Send Money ৳50,000/day, ৳3,00,000/month; agent cash-in ৳50,000/day, ৳3,00,000/month; balance cap ৳5,00,000. bKash/Nagad limits pages match; Rocket P2P ৳25,000/txn (DBBL), Upay Send Money ৳25,000/txn; CellFin ৳5 lakh/txn, ৳10 lakh/day+month (Islami Bank). Merchant/Bangla QR/bank/crypto limits are agreement/bank-set, so unlimited by default. Providers may set lower limits — edit any number here. / ডিফল্ট সীমা বাংলাদেশ ব্যাংক PSD সার্কুলার ০৫ (২৭ মার্চ ২০২৫) ও প্রোভাইডারদের অফিসিয়াল লিমিট পেজ থেকে নেওয়া; মার্চেন্ট/Bangla QR/ব্যাংক/ক্রিপ্টো চুক্তি-ভিত্তিক বলে ডিফল্ট সীমাহীন। প্রোভাইডার কম সীমা দিতে পারে — যেকোনো সংখ্যা এখানে বদলানো যাবে।';

  const FEATURES = ['commandPalette','apiPlayground','themePreview','exportCenter','notifyPrefs','loyalty','recurring','qrPoster','analytics','autoLang'];
  const FLAG_DEFAULTS = { trial: FEATURES.slice(), starter: FEATURES.slice(), pro: FEATURES.slice(), business: FEATURES.slice(), none: [] };

  const dhakaParts = (ts) => { const d = new Date(ts + 6 * 3600e3); return { y: d.getUTCFullYear(), mo: d.getUTCMonth(), da: d.getUTCDate(), h: d.getUTCHours() }; };
  const dayStart = (ts) => { const p = dhakaParts(ts || Date.now()); return Date.UTC(p.y, p.mo, p.da) - 6 * 3600e3; };
  const monthStart = (ts) => { const p = dhakaParts(ts || Date.now()); return Date.UTC(p.y, p.mo, 1) - 6 * 3600e3; };
  const num = (v, d) => { const n = Number(v); return isFinite(n) && n >= 0 ? n : (d || 0); };
  const cleanType = t => ['Personal','Merchant','Agent','Bangla QR'].includes(t) ? t : 'Personal';

  async function limitConfig() {
    const g = await getGlobal();
    const saved = parseJ(g.receiveLimits, {});
    const out = {};
    for (const k of Object.keys(LIMIT_DEFAULTS)) {
      out[k] = {};
      for (const t of ['Personal','Merchant','Agent','Bangla QR']) {
        const d = LIMIT_DEFAULTS[k][t], s = (saved[k] || {})[t] || {};
        out[k][t] = { perTxn: s.perTxn !== undefined ? num(s.perTxn) : d.perTxn,
          perDay: s.perDay !== undefined ? num(s.perDay) : d.perDay,
          perMonth: s.perMonth !== undefined ? num(s.perMonth) : d.perMonth };
      }
    }
    for (const k of Object.keys(saved)) if (!out[k]) out[k] = saved[k];
    return { limits: out, source: LIMIT_SOURCE, warnAt: Math.min(100, Math.max(1, Number(g.limitWarnPercent) || 80)),
      enforce: g.limitEnforce === '1' };
  }
  async function userPayments(uid, max) {
    const refs = await R.zrevrange('user:' + uid + ':payments', 0, (max || 999));
    return (await R.hgetallMany(refs.map(r => 'payment:' + r))).filter(Boolean);
  }
  /* received = paid (+ verifying, so two checkouts can't both sneak past) */
  function receivedTotals(pays, method, walletNumber) {
    const now = Date.now(), d0 = dayStart(now), m0 = monthStart(now);
    let day = 0, month = 0, dayCount = 0, monthCount = 0;
    for (const p of pays) {
      if (p.method !== method) continue;
      const reserved = p.status === 'created' && Date.now() <= Number(p.expiresAt || (Number(p.created) + 15 * 60000));
      if (!['paid', 'verifying'].includes(p.status) && !reserved) continue;
      const recv = p.receiverNumber || p.walletNumber || '';
      if (walletNumber && recv && String(recv) !== String(walletNumber)) continue;
      const at = Number(p.paidAt || p.created || 0), amt = Number(p.payAmount || p.amount || 0);
      if (at >= m0) { month += amt; monthCount++; }
      if (at >= d0) { day += amt; dayCount++; }
    }
    return { day: money(day), month: money(month), dayCount, monthCount };
  }
  function evalLimit(lim, totals, amount) {
    const amt = Number(amount || 0);
    const checks = [
      ['perTxn', lim.perTxn, amt], ['perDay', lim.perDay, totals.day + amt], ['perMonth', lim.perMonth, totals.month + amt],
    ];
    let blocked = null, warn = false, maxPct = 0;
    for (const [kind, cap, used] of checks) {
      if (!(cap > 0)) continue;
      const pct = used / cap * 100; if (pct > maxPct) maxPct = pct;
      if (used > cap && !blocked) blocked = { kind, cap, used: money(used), remaining: Math.max(0, money(cap - (used - amt))) };
    }
    return { blocked, warn: !blocked && maxPct >= 80, pct: Math.round(maxPct) };
  }
  const limitMsg = (name, b) => {
    const kindEn = b.kind === 'perTxn' ? 'per-transaction' : b.kind === 'perDay' ? 'daily' : 'monthly';
    const kindBn = b.kind === 'perTxn' ? 'প্রতি লেনদেনের' : b.kind === 'perDay' ? 'দৈনিক' : 'মাসিক';
    return { en: name + ' ' + kindEn + ' receive limit (৳' + b.cap.toLocaleString('en-IN') + ') would be exceeded. ' +
        (b.remaining > 0 ? 'Only ৳' + b.remaining.toLocaleString('en-IN') + ' can still be received now. ' : 'No more can be received now. ') +
        'Please choose another payment method.',
      bn: name + '-এর ' + kindBn + ' গ্রহণ সীমা (৳' + b.cap.toLocaleString('en-IN') + ') পার হয়ে যাবে। ' +
        (b.remaining > 0 ? 'এখন আর মাত্র ৳' + b.remaining.toLocaleString('en-IN') + ' নেওয়া যাবে। ' : 'এখন আর নেওয়া যাবে না। ') +
        'অন্য পেমেন্ট মাধ্যম বাছুন।' };
  };
  /* core hook: checkout method selection */
  async function limitCheck(uid, methodKey, methodName, mtype, walletNumber, amount, walletCaps) {
    const cfg = await limitConfig();
    const lim = { ...(((cfg.limits[methodKey] || {})[cleanType(mtype)]) || P(0, 0, 0)) };
    // merchant's own per-wallet override (Settings limitDay/limitMonth) can only tighten
    if (walletCaps) {
      if (Number(walletCaps.day) > 0) lim.perDay = lim.perDay ? Math.min(lim.perDay, Number(walletCaps.day)) : Number(walletCaps.day);
      if (Number(walletCaps.month) > 0) lim.perMonth = lim.perMonth ? Math.min(lim.perMonth, Number(walletCaps.month)) : Number(walletCaps.month);
    }
    if (!lim.perTxn && !lim.perDay && !lim.perMonth) return { ok: true, unlimited: true };
    const totals = receivedTotals(await userPayments(uid), methodKey, walletNumber);
    const ev = evalLimit(lim, totals, amount);
    if (ev.blocked && (cfg.enforce || ev.blocked.kind === 'perTxn')) { const m = limitMsg(methodName || methodKey, ev.blocked); fail(422, m.en, m.bn); }
    return { ok: true, warn: ev.warn || !!ev.blocked, pct: ev.pct, limits: lim, received: totals,
      warning: ev.blocked ? limitMsg(methodName || methodKey, ev.blocked) : (ev.warn ? { en: 'This wallet is near its receive limit (' + ev.pct + '% used).', bn: 'এই ওয়ালেট গ্রহণ সীমার কাছাকাছি (' + ev.pct + '% ব্যবহৃত)।' } : null) };
  }
  /* core hook: annotate checkout methods with limit usage; auto-disable at limit */
  async function annotateMethods(uid, mms, amount) {
    try {
      const cfg = await limitConfig();
      const pays = await userPayments(uid);
      for (const me of mms) {
        const lim = { ...(((cfg.limits[me.key] || {})[cleanType(me.mtype)]) || P(0, 0, 0)) };
        if (Number(me.limitDay) > 0) lim.perDay = lim.perDay ? Math.min(lim.perDay, Number(me.limitDay)) : Number(me.limitDay);
        if (Number(me.limitMonth) > 0) lim.perMonth = lim.perMonth ? Math.min(lim.perMonth, Number(me.limitMonth)) : Number(me.limitMonth);
        const nums = (me.numbers && me.numbers.length) ? me.numbers.map(n => n.number) : [me.number || ''];
        const evals = nums.map(n => evalLimit(lim, receivedTotals(pays, me.key, n), Number(amount || 0)));
        const best = evals.slice().sort((a, b) => a.pct - b.pct)[0] || { pct: 0, warn: false, blocked: null };
        const totals = receivedTotals(pays, me.key, me.number);
        me.receiveLimit = { ...lim, receivedToday: totals.day, receivedMonth: totals.month, pct: best.pct, warn: best.warn };
        if (evals.length && evals.every(e => e.blocked) && cfg.enforce && me.configured) {
          me.configured = false; me.limitReached = true;
          me.limitNote = limitMsg(me.name, evals[0].blocked);
        } else if (best.warn) {
          me.limitWarning = me.limitWarning || 'near';
        }
      }
    } catch { /* never break checkout */ }
    return mms;
  }
  async function usageFor(uid) {
    const cfg = await limitConfig();
    const us = await R.hgetall('user:' + uid) || {};
    const wallets = parseJ(us.wallets, {});
    const ms = await methodsAll(); const names = Object.fromEntries(ms.map(x => [x.key, x.name]));
    const pays = await userPayments(uid);
    const rows = [];
    for (const key of Object.keys(wallets)) {
      const w = wallets[key] || {}; if (!w.number && cleanType(w.type) !== 'Bangla QR') continue;
      const type = cleanType(w.type);
      const lim = ((cfg.limits[key] || {})[type]) || P(0, 0, 0);
      const totals = receivedTotals(pays, key, w.number);
      const ev = evalLimit(lim, totals, 0);
      rows.push({ key, name: names[key] || key, type, number: w.number || '', limits: lim,
        receivedToday: totals.day, receivedMonth: totals.month, todayCount: totals.dayCount,
        monthCount: totals.monthCount, pctDay: lim.perDay ? Math.round(totals.day / lim.perDay * 100) : 0,
        pctMonth: lim.perMonth ? Math.round(totals.month / lim.perMonth * 100) : 0,
        warn: ev.warn, atLimit: !!ev.blocked });
    }
    return { rows, source: cfg.source, warnAt: cfg.warnAt, enforce: cfg.enforce };
  }

  /* ---------- feature flags ---------- */
  async function flagsFor(uid) {
    const g = await getGlobal();
    const saved = parseJ(g.planFeatureFlags, null);
    const table = saved && typeof saved === 'object' ? { ...FLAG_DEFAULTS, ...saved } : FLAG_DEFAULTS;
    const us = uid ? (await R.hgetall('user:' + uid) || {}) : {};
    const ps = planState(us, g);
    const list = table[ps.plan] || table.none || [];
    return { plan: ps.plan, flags: Object.fromEntries(FEATURES.map(f => [f, list.includes(f)])), table, all: FEATURES };
  }
  async function needFlag(uid, f) {
    const { flags, plan } = await flagsFor(uid);
    if (!flags[f]) fail(403, 'This feature is not included in your ' + plan + ' plan. Upgrade from Billing.', 'এই ফিচার আপনার ' + plan + ' প্ল্যানে নেই। Billing থেকে আপগ্রেড করুন।');
  }

  /* ---------- notification prefs / announcement window / fraud / loyalty hooks ---------- */
  async function notifyAllowed(uid, channel) {
    try { const us = await R.hgetall('user:' + uid) || {};
      const prefs = parseJ(us.notifyPrefs, {});
      if (prefs[channel] === false) return false;
      if (channel === 'telegram' && us.telegramNotify === '0') return false;
      return true; } catch { return true; }
  }
  function announcementNow(g) {
    const now = Date.now();
    const from = Number(g.announcementStart || 0), to = Number(g.announcementEnd || 0);
    if (from && now < from) return { announcement: '', announcementEn: '' };
    if (to && now > to) return { announcement: '', announcementEn: '' };
    return { announcement: g.announcement || '', announcementEn: g.announcementEn || '' };
  }
  async function fraudRules() {
    const g = await getGlobal();
    const r = parseJ(g.fraudHoldRules, {});
    return { enabled: r.enabled !== false, maxAmount: num(r.maxAmount, 100000),
      maxPerSenderDay: num(r.maxPerSenderDay, 10), dupTrxHold: r.dupTrxHold !== false,
      newSenderLarge: num(r.newSenderLarge, 20000) };
  }
  /* core hook: after submit — auto-hold suspicious payments for admin review */
  async function fraudCheck(p) {
    try {
      const rules = await fraudRules(); if (!rules.enabled) return null;
      const pays = await userPayments(p.uid);
      const amt = Number(p.payAmount || p.amount || 0); const reasons = [];
      if (rules.maxAmount > 0 && amt >= rules.maxAmount) reasons.push('large-amount ৳' + amt);
      if (p.trx && rules.dupTrxHold && pays.some(x => x.ref !== p.ref && x.trx && x.trx === p.trx && ['paid','verifying'].includes(x.status)))
        reasons.push('duplicate TrxID ' + p.trx);
      if (p.sender) {
        const d0 = dayStart();
        const same = pays.filter(x => x.ref !== p.ref && x.sender === p.sender && Number(x.created) >= d0);
        if (rules.maxPerSenderDay > 0 && same.length >= rules.maxPerSenderDay) reasons.push('sender sent ' + (same.length + 1) + ' times today');
        const known = pays.some(x => x.ref !== p.ref && x.sender === p.sender && x.status === 'paid');
        if (!known && rules.newSenderLarge > 0 && amt >= rules.newSenderLarge) reasons.push('new sender, large amount ৳' + amt);
      }
      if (!reasons.length) return null;
      await R.hset('payment:' + p.ref, { fraudHold: '1', fraudReason: reasons.join('; ').slice(0, 300), fraudAt: Date.now() });
      await R.srem('pending', p.ref); // auto-match must not finalize a held payment
      await pushNotif(p.uid, 'fraud-hold', 'Payment held for review', 'পেমেন্ট যাচাইয়ের জন্য আটকানো হয়েছে', p.ref + ' · ' + reasons.join('; '));
      await pushActivity('fraud-hold', p.ref + ' · ' + reasons.join('; '), p.uid);
      return reasons;
    } catch { return null; }
  }
  /* core hook: after finalize paid — loyalty points to customer phone */
  async function onPaid(p) {
    try {
      const g = await getGlobal();
      const rate = Number(g.loyaltyPer100); const per = isFinite(rate) && rate >= 0 ? rate : 1; // points per ৳100
      const phone = String(p.customerPhone || p.sender || '').replace(/\D/g, '');
      if (!phone || per <= 0) return;
      const pts = Math.floor(Number(p.amount || 0) / 100) * per;
      if (pts <= 0) return;
      const key = 'loyalty:' + p.uid + ':' + phone;
      const cur = await R.hgetall(key) || {};
      await R.hset(key, { uid: p.uid, phone, points: Number(cur.points || 0) + pts,
        earned: Number(cur.earned || 0) + pts, updated: Date.now() });
      await R.sadd('loyalty:' + p.uid + ':phones', phone);
    } catch { /* ignore */ }
  }

  /* ---------- auto daily backup (lazy, cron-less) ---------- */
  async function makeBackup(reason) {
    const userIds = await R.smembers('users:all');
    const users = (await R.hgetallMany(userIds.map(i => 'user:' + i))).filter(Boolean)
      .map(u => { const { pass, apiKey, apiKeyHash, verifyHash, resetHash, webhookSecret, telegramBotToken, ...rest } = u; return rest; });
    const g = await getGlobal();
    const ms = await methodsAll();
    const snap = { at: Date.now(), reason: reason || 'auto', users, global: g, methods: ms };
    const id = 'B' + Date.now().toString(36).toUpperCase();
    await R.set('backup:' + id, JSON.stringify(snap));
    await R.zadd('backups:all', Date.now(), id);
    const ids = await R.zrange('backups:all', 0, -1);
    if (ids.length > 14) for (const old of ids.slice(0, ids.length - 14)) { await R.del('backup:' + old); await R.zrem('backups:all', old); }
    await R.hset('global:settings', { lastAutoBackup: String(Date.now()) });
    try { await R.lpush('admin:backups', JSON.stringify({ id, at: snap.at, auto: reason !== 'manual',
      counts: { users: users.length, methods: ms.length }, data: snap })); await R.ltrim('admin:backups', 0, 9); } catch {}
    return { id, at: snap.at, users: users.length };
  }
  async function maybeAutoBackup() {
    try {
      const g = await getGlobal();
      const days = g.autoBackupDays === undefined || g.autoBackupDays === '' ? 1 : Number(g.autoBackupDays);
      if (!(days > 0)) return null;
      const last = Number(g.lastAutoBackup || 0);
      if (Date.now() - last < days * 24 * 3600e3) return null;
      return await makeBackup('auto-daily');
    } catch { return null; }
  }

  /* ---------- helpers for routes ---------- */
  const pubRecurring = r => ({ id: r.id, title: r.title, amount: Number(r.amount), everyDays: Number(r.everyDays),
    customerName: r.customerName || '', customerPhone: r.customerPhone || '', note: r.note || '',
    active: r.active !== '0', nextDue: Number(r.nextDue || 0), lastPaidAt: Number(r.lastPaidAt || 0),
    cycles: Number(r.cycles || 0), created: Number(r.created || 0), link: '/app.html#/recurring/' + r.id });
  async function allUsers() {
    const ids = await R.smembers('users:all');
    return (await R.hgetallMany(ids.map(i => 'user:' + i))).filter(Boolean);
  }
  async function allPayments(maxPerUser) {
    const users = await allUsers(); const out = [];
    for (const us of users) {
      const pays = await userPayments(us.id, maxPerUser || 499);
      for (const p of pays) out.push({ ...p, userEmail: us.email, userName: us.businessName || us.name });
    }
    return out.sort((a, b) => Number(b.created) - Number(a.created));
  }

  /* ================= routes ================= */
  async function handle(seg, m, B, req, q) {
    const a0 = seg[0] || '', a1 = seg[1] || '';

    /* public: analytics beacon */
    if (a0 === 'track' && m === 'POST') {
      let uid = String(B.uid || '').replace(/\D/g, '');
      if (!uid && B.ref) { const ref = String(B.ref).replace(/[^A-Za-z0-9]/g, '');
        const p0 = await R.hgetall('payment:' + ref) || await R.hgetall('invoice:' + ref);
        if (p0) uid = String(p0.uid || ''); }
      if (!uid) return { body: { ok: false } };
      const page = ['checkout','shop','invoice','recurring','home'].includes(B.page) ? B.page : 'checkout';
      const ev = ['view','method','submit','paid'].includes(B.event) ? B.event : 'view';
      const day = new Date(dayStart()).toISOString().slice(0, 10);
      const key = 'analytics:' + uid + ':' + day;
      const cur = await R.hgetall(key) || {};
      const field = page + '_' + ev;
      await R.hset(key, { [field]: Number(cur[field] || 0) + 1, uid, day });
      await R.sadd('analytics:' + uid + ':days', day);
      return { body: { ok: true } };
    }
    /* public: recurring link page + pay */
    if (a0 === 'recurring-pay' && m === 'GET') {
      const r = await R.hgetall('recurring:' + String(q.id || '').replace(/[^A-Za-z0-9]/g, ''));
      if (!r || r.active === '0') fail(404, 'Recurring link not found or paused', 'রিকারিং লিংক পাওয়া যায়নি বা বন্ধ আছে');
      const us = await R.hgetall('user:' + r.uid) || {};
      return { body: { recurring: pubRecurring(r), merchant: us.businessName || us.name || '' } };
    }
    if (a0 === 'recurring-pay' && m === 'POST') {
      const r = await R.hgetall('recurring:' + String(B.id || '').replace(/[^A-Za-z0-9]/g, ''));
      if (!r || r.active === '0') fail(404, 'Recurring link not found or paused', 'রিকারিং লিংক পাওয়া যায়নি বা বন্ধ আছে');
      const ref = await createPayment(r.uid, Number(r.amount), (r.title || 'Recurring') + (r.note ? ' · ' + r.note : ''), '', '',
        { customerName: r.customerName || '', customerPhone: r.customerPhone || '', purpose: 'recurring' });
      await R.hset('payment:' + ref, { recurringId: r.id });
      await R.hset('recurring:' + r.id, { cycles: Number(r.cycles || 0) + 1, lastPaidAt: Date.now(),
        nextDue: Date.now() + Number(r.everyDays || 30) * 864e5 });
      return { body: { ok: true, ref, payUrl: '/app.html#/c/' + ref } };
    }

    if (a0 === 'fx') {
      const uid = needUser(req);
      if (a1 === 'flags' && m === 'GET') return { body: await flagsFor(uid) };
      if (a1 === 'limits' && m === 'GET') return { body: await usageFor(uid) };
      if (a1 === 'notify-prefs' && m === 'GET') {
        const us = await R.hgetall('user:' + uid) || {};
        return { body: { prefs: { telegram: true, whatsapp: true, email: true, inApp: true, ...parseJ(us.notifyPrefs, {}) } } };
      }
      if (a1 === 'notify-prefs' && m === 'POST') {
        await needFlag(uid, 'notifyPrefs');
        const prefs = {};
        for (const k of ['telegram','whatsapp','email','inApp']) prefs[k] = B[k] !== false && B[k] !== '0';
        await R.hset('user:' + uid, { notifyPrefs: JSON.stringify(prefs), telegramNotify: prefs.telegram ? '1' : '0' });
        return { body: { ok: true, prefs } };
      }
      if (a1 === 'export' && m === 'GET') {
        await needFlag(uid, 'exportCenter');
        const kind = String(q.kind || 'payments'); const fmt = q.format === 'json' ? 'json' : 'csv';
        let rows = [], data = [];
        if (kind === 'payments') {
          data = (await userPayments(uid)).map(p => ({ ref: p.ref, amount: Number(p.amount), payAmount: Number(p.payAmount || p.amount),
            status: p.status, method: p.method || '', sender: p.sender || '', trx: p.trx || '', note: p.note || '',
            created: new Date(Number(p.created)).toISOString(), paidAt: p.paidAt ? new Date(Number(p.paidAt)).toISOString() : '' }));
          rows = [['Ref','Amount','PayAmount','Status','Method','Sender','TrxID','Note','Created','PaidAt'],
            ...data.map(d => [d.ref, d.amount, d.payAmount, d.status, d.method, d.sender, d.trx, d.note, d.created, d.paidAt])];
        } else if (kind === 'invoices') {
          const ids = await R.zrevrange('user:' + uid + ':invoices', 0, 999);
          data = (await R.hgetallMany(ids.map(i => 'invoice:' + i))).filter(Boolean)
            .map(i => ({ ref: i.ref, customer: i.customerName || '', total: Number(i.total || 0), paid: Number(i.paidAmount || 0), status: i.status || '', created: i.created ? new Date(Number(i.created)).toISOString() : '' }));
          rows = [['Ref','Customer','Total','Paid','Status','Created'], ...data.map(d => [d.ref, d.customer, d.total, d.paid, d.status, d.created])];
        } else if (kind === 'customers' || kind === 'loyalty') {
          const phones = await R.smembers('loyalty:' + uid + ':phones');
          const loy = (await R.hgetallMany(phones.map(ph => 'loyalty:' + uid + ':' + ph))).filter(Boolean);
          const pays = await userPayments(uid);
          const byPhone = {};
          for (const p of pays) { const ph = String(p.customerPhone || p.sender || '').replace(/\D/g, ''); if (!ph) continue;
            byPhone[ph] = byPhone[ph] || { phone: ph, payments: 0, paidTotal: 0, points: 0 };
            byPhone[ph].payments++; if (p.status === 'paid') byPhone[ph].paidTotal += Number(p.amount || 0); }
          for (const l of loy) { byPhone[l.phone] = byPhone[l.phone] || { phone: l.phone, payments: 0, paidTotal: 0, points: 0 }; byPhone[l.phone].points = Number(l.points || 0); }
          data = Object.values(byPhone);
          rows = [['Phone','Payments','PaidTotal','LoyaltyPoints'], ...data.map(d => [d.phone, d.payments, d.paidTotal, d.points])];
        } else if (kind === 'recurring') {
          const ids = await R.smembers('user:' + uid + ':recurring');
          data = (await R.hgetallMany(ids.map(i => 'recurring:' + i))).filter(Boolean).map(pubRecurring);
          rows = [['ID','Title','Amount','EveryDays','Customer','Phone','Cycles','NextDue'],
            ...data.map(d => [d.id, d.title, d.amount, d.everyDays, d.customerName, d.customerPhone, d.cycles, d.nextDue ? new Date(d.nextDue).toISOString() : ''])];
        } else fail(422, 'Unknown export kind', 'অজানা এক্সপোর্ট ধরন');
        if (fmt === 'json') return { raw: Buffer.from(JSON.stringify({ kind, exportedAt: new Date().toISOString(), data }, null, 2)),
          type: 'application/json; charset=utf-8', filename: 'kryopay-' + kind + '.json' };
        return { raw: Buffer.from(toCsv(rows)), type: 'text/csv; charset=utf-8', filename: 'kryopay-' + kind + '.csv' };
      }
      if (a1 === 'loyalty' && m === 'GET') {
        const phones = await R.smembers('loyalty:' + uid + ':phones');
        const list = (await R.hgetallMany(phones.map(ph => 'loyalty:' + uid + ':' + ph))).filter(Boolean)
          .map(l => ({ phone: l.phone, points: Number(l.points || 0), earned: Number(l.earned || 0) }))
          .sort((a, b) => b.points - a.points);
        const g = await getGlobal();
        return { body: { customers: list, per100: Number(g.loyaltyPer100) >= 0 ? Number(g.loyaltyPer100) : 1,
          pointValue: Number(g.loyaltyPointValue) > 0 ? Number(g.loyaltyPointValue) : 1 } };
      }
      if (a1 === 'loyalty-redeem' && m === 'POST') {
        await needFlag(uid, 'loyalty');
        const phone = String(B.phone || '').replace(/\D/g, '');
        const pts = Math.floor(Number(B.points || 0));
        if (!phone || pts < 1) fail(422, 'Phone and points are required', 'ফোন ও পয়েন্ট দিতে হবে');
        const key = 'loyalty:' + uid + ':' + phone;
        const cur = await R.hgetall(key); if (!cur || Number(cur.points || 0) < pts)
          fail(422, 'Not enough loyalty points', 'পর্যাপ্ত লয়্যালটি পয়েন্ট নেই');
        const g = await getGlobal();
        const value = money(pts * (Number(g.loyaltyPointValue) > 0 ? Number(g.loyaltyPointValue) : 1));
        const code = 'LOYAL' + rand(3).toUpperCase();
        await R.hset('coupon:' + uid + ':' + code, { code, uid: String(uid), type: 'fixed', value: String(value),
          maxUses: '1', used: '0', expires: String(Date.now() + 30 * 864e5), created: Date.now(), loyaltyPhone: phone });
        await R.sadd('user:' + uid + ':coupons', code);
        await R.hset(key, { points: Number(cur.points) - pts, updated: Date.now() });
        return { body: { ok: true, code, value, pointsLeft: Number(cur.points) - pts } };
      }
      if (a1 === 'recurring' && m === 'GET') {
        const ids = await R.smembers('user:' + uid + ':recurring');
        const list = (await R.hgetallMany(ids.map(i => 'recurring:' + i))).filter(Boolean).map(pubRecurring)
          .sort((a, b) => b.created - a.created);
        return { body: { recurring: list } };
      }
      if (a1 === 'recurring' && m === 'POST') {
        await needFlag(uid, 'recurring');
        const title = String(B.title || '').trim().slice(0, 100);
        const amount = Number(B.amount); const everyDays = Math.min(365, Math.max(1, Math.floor(Number(B.everyDays) || 30)));
        if (title.length < 2) fail(422, 'Give the recurring link a title', 'রিকারিং লিংকের শিরোনাম দিন');
        if (!isFinite(amount) || amount < 1 || amount > 500000) fail(422, 'Amount must be ৳1-৳500,000', 'পরিমাণ ৳১-৳৫,০০,০০০ হতে হবে');
        const id = B.id ? String(B.id).replace(/[^A-Za-z0-9]/g, '') : 'R' + rand(4).toUpperCase();
        if (B.id) { const old = await R.hgetall('recurring:' + id);
          if (!old || String(old.uid) !== String(uid)) fail(404, 'Recurring link not found', 'রিকারিং লিংক পাওয়া যায়নি'); }
        const rec = { id, uid: String(uid), title, amount: money(amount), everyDays,
          customerName: String(B.customerName || '').slice(0, 100),
          customerPhone: String(B.customerPhone || '').replace(/[^0-9+]/g, '').slice(0, 15),
          note: String(B.note || '').slice(0, 200), active: B.active === false ? '0' : '1',
          nextDue: Date.now() + everyDays * 864e5, created: Date.now() };
        if (B.id) { const old = await R.hgetall('recurring:' + id); rec.created = Number(old.created || Date.now());
          rec.cycles = old.cycles || 0; rec.lastPaidAt = old.lastPaidAt || ''; rec.nextDue = old.nextDue || rec.nextDue; }
        await R.hset('recurring:' + id, rec); await R.sadd('user:' + uid + ':recurring', id);
        return { body: { ok: true, recurring: pubRecurring(rec) } };
      }
      if (a1 === 'recurring-delete' && m === 'POST') {
        const id = String(B.id || '').replace(/[^A-Za-z0-9]/g, '');
        const old = await R.hgetall('recurring:' + id);
        if (!old || String(old.uid) !== String(uid)) fail(404, 'Recurring link not found', 'রিকারিং লিংক পাওয়া যায়নি');
        await R.del('recurring:' + id); await R.srem('user:' + uid + ':recurring', id);
        return { body: { ok: true } };
      }
      if (a1 === 'analytics' && m === 'GET') {
        await needFlag(uid, 'analytics');
        const days = [];
        for (let i = 13; i >= 0; i--) {
          const day = new Date(dayStart() - i * 864e5).toISOString().slice(0, 10);
          const h = await R.hgetall('analytics:' + uid + ':' + day) || {};
          const row = { day };
          for (const pg of ['checkout','shop','invoice','recurring']) for (const ev of ['view','method','submit','paid'])
            row[pg + '_' + ev] = Number(h[pg + '_' + ev] || 0);
          days.push(row);
        }
        const pays = await userPayments(uid);
        const d14 = dayStart() - 13 * 864e5;
        const recent = pays.filter(p => Number(p.created) >= d14);
        const funnel = { created: recent.length,
          methodChosen: recent.filter(p => p.method).length,
          submitted: recent.filter(p => ['verifying','paid','failed'].includes(p.status)).length,
          paid: recent.filter(p => p.status === 'paid').length,
          paidAmount: money(recent.filter(p => p.status === 'paid').reduce((a, p) => a + Number(p.amount || 0), 0)) };
        funnel.conversion = funnel.created ? Math.round(funnel.paid / funnel.created * 100) : 0;
        const byMethod = {};
        for (const p of recent) if (p.method) { byMethod[p.method] = byMethod[p.method] || { method: p.method, count: 0, paid: 0, amount: 0 };
          byMethod[p.method].count++; if (p.status === 'paid') { byMethod[p.method].paid++; byMethod[p.method].amount += Number(p.amount || 0); } }
        return { body: { days, funnel, byMethod: Object.values(byMethod).sort((a, b) => b.count - a.count) } };
      }
      if (a1 === 'playground' && m === 'POST') {
        await needFlag(uid, 'apiPlayground');
        const action = String(B.action || 'create');
        if (action === 'create') {
          const ref = await createPayment(uid, Number(B.amount || 100), String(B.note || 'API playground test').slice(0, 200), '', '',
            { customerName: String(B.customerName || '').slice(0, 100), purpose: 'playground' });
          return { body: { ok: true, ref, payUrl: '/app.html#/c/' + ref,
            request: { method: 'POST', path: '/api/payments', body: { amount: Number(B.amount || 100) } } } };
        }
        if (action === 'status') {
          const p = await R.hgetall('payment:' + String(B.ref || '').replace(/[^A-Za-z0-9]/g, ''));
          if (!p || String(p.uid) !== String(uid)) fail(404, 'Payment not found', 'পেমেন্ট পাওয়া যায়নি');
          return { body: { ok: true, payment: pubPay(p) } };
        }
        fail(422, 'Unknown playground action', 'অজানা প্লেগ্রাউন্ড অ্যাকশন');
      }
      return null;
    }

    if (a0 === 'fx-admin') {
      const adminAuth = needAdmin(req);
      const supportOnly = adminAuth.role === 'support';
      const writeGuard = () => { if (supportOnly && m === 'POST')
        fail(403, 'Support admins cannot change these settings.', 'সাপোর্ট অ্যাডমিন এই সেটিং বদলাতে পারবেন না।'); };
      if (a1 === 'limits' && m === 'GET') {
        const cfg = await limitConfig();
        const ms = await methodsAll();
        return { body: { ...cfg, methods: ms.map(x => ({ key: x.key, name: x.name, enabled: x.enabled === '1' })) } };
      }
      if (a1 === 'limits' && m === 'POST') {
        writeGuard();
        const src = (B.limits && typeof B.limits === 'object') ? B.limits : parseJ(B.limits, null);
        if (!src) fail(422, 'Limits must be an object', 'সীমা object হতে হবে');
        const out = {};
        for (const k of Object.keys(src)) {
          if (!/^[a-z0-9_-]{2,40}$/i.test(k)) continue;
          out[k] = {};
          for (const t of ['Personal','Merchant','Agent','Bangla QR']) {
            const s = (src[k] || {})[t] || {};
            const v = { perTxn: num(s.perTxn), perDay: num(s.perDay), perMonth: num(s.perMonth) };
            if (v.perTxn > 1e8 || v.perDay > 1e8 || v.perMonth > 1e8) fail(422, 'Limit too large', 'সীমা খুব বড়');
            out[k][t] = v;
          }
        }
        const upd = { receiveLimits: JSON.stringify(out) };
        if (B.warnAt !== undefined) upd.limitWarnPercent = String(Math.min(100, Math.max(1, Number(B.warnAt) || 80)));
        if (B.enforce !== undefined) upd.limitEnforce = B.enforce ? '1' : '0';
        await R.hset('global:settings', upd); await audit('receive-limits', Object.keys(out).length + ' methods');
        return { body: { ok: true, ...(await limitConfig()) } };
      }
      if (a1 === 'limits-reset' && m === 'POST') {
        writeGuard();
        await R.hset('global:settings', { receiveLimits: '' });
        await audit('receive-limits-reset', '');
        return { body: { ok: true, ...(await limitConfig()) } };
      }
      if (a1 === 'flags' && m === 'GET') {
        const g = await getGlobal();
        const saved = parseJ(g.planFeatureFlags, null);
        return { body: { table: saved && typeof saved === 'object' ? { ...FLAG_DEFAULTS, ...saved } : FLAG_DEFAULTS, all: FEATURES } };
      }
      if (a1 === 'flags' && m === 'POST') {
        writeGuard();
        const src = (B.table && typeof B.table === 'object') ? B.table : parseJ(B.table, null);
        if (!src) fail(422, 'Flag table must be an object', 'ফ্ল্যাগ টেবিল object হতে হবে');
        const out = {};
        for (const plan of ['trial','starter','pro','business','none'])
          out[plan] = (Array.isArray(src[plan]) ? src[plan] : []).filter(f => FEATURES.includes(f));
        await R.hset('global:settings', { planFeatureFlags: JSON.stringify(out) });
        await audit('feature-flags', JSON.stringify(out).slice(0, 180));
        return { body: { ok: true, table: out, all: FEATURES } };
      }
      if (a1 === 'fraud' && m === 'GET') {
        const pays = await allPayments(199);
        const held = pays.filter(p => p.fraudHold === '1' && p.status === 'verifying')
          .map(p => ({ ...pubPay(p), uid: p.uid, userEmail: p.userEmail, fraudReason: p.fraudReason || '', fraudAt: Number(p.fraudAt || 0) }));
        return { body: { rules: await fraudRules(), held } };
      }
      if (a1 === 'fraud' && m === 'POST') {
        writeGuard();
        const rules = { enabled: B.enabled !== false, maxAmount: num(B.maxAmount, 100000),
          maxPerSenderDay: Math.min(1000, num(B.maxPerSenderDay, 10)), dupTrxHold: B.dupTrxHold !== false,
          newSenderLarge: num(B.newSenderLarge, 20000) };
        await R.hset('global:settings', { fraudHoldRules: JSON.stringify(rules) });
        await audit('fraud-rules', JSON.stringify(rules));
        return { body: { ok: true, rules } };
      }
      if (a1 === 'fraud-release' && m === 'POST') {
        const p = await R.hgetall('payment:' + String(B.ref || '').replace(/[^A-Za-z0-9]/g, ''));
        if (!p) fail(404, 'Payment not found', 'পেমেন্ট পাওয়া যায়নি');
        await R.hset('payment:' + p.ref, { fraudHold: '', fraudReason: '' });
        if (p.status === 'verifying') await R.sadd('pending', p.ref);
        await audit('fraud-release', p.ref);
        return { body: { ok: true, ref: p.ref, status: p.status } };
      }
      if (a1 === 'bulk-users' && m === 'POST') {
        writeGuard();
        const ids = (Array.isArray(B.ids) ? B.ids : []).map(x => String(x).replace(/\D/g, '')).filter(Boolean).slice(0, 200);
        const action = String(B.action || '');
        if (!ids.length) fail(422, 'Select at least one user', 'কমপক্ষে একজন ইউজার বাছুন');
        let done = 0;
        for (const id of ids) {
          const us = await R.hgetall('user:' + id); if (!us) continue;
          if (action === 'suspend') await R.hset('user:' + id, { suspended: '1' });
          else if (action === 'activate') await R.hset('user:' + id, { suspended: '' });
          else if (action === 'extend-trial') {
            const days = Math.min(365, Math.max(1, Number(B.days) || 7));
            const base = Math.max(Date.now(), Number(us.trialEnds || 0));
            await R.hset('user:' + id, { trialEnds: String(base + days * 864e5) });
          } else if (action === 'notify') {
            await pushNotif(id, 'admin', 'Message from admin', 'অ্যাডমিনের বার্তা', String(B.message || '').slice(0, 300));
          } else fail(422, 'Unknown bulk action', 'অজানা বাল্ক অ্যাকশন');
          done++;
        }
        await audit('bulk-users', action + ' × ' + done);
        return { body: { ok: true, done, action } };
      }
      if (a1 === 'health' && m === 'GET') {
        const t0 = Date.now();
        let dbOk = false; try { await R.get('global:settings'); dbOk = true; } catch {}
        const users = await allUsers();
        const pays = await allPayments(199);
        const pend = await R.smembers('pending');
        const g = await getGlobal();
        const tickets = (await R.hgetallMany((await R.zrevrange('tickets:all', 0, 199)).map(i => 'ticket:' + i))).filter(Boolean);
        return { body: { ok: dbOk, dbMs: Date.now() - t0, users: users.length,
          payments: pays.length, pending: pend.length,
          paidToday: money(pays.filter(p => p.status === 'paid' && Number(p.paidAt || p.created) >= dayStart())
            .reduce((a, p) => a + Number(p.amount || 0), 0)),
          openTickets: tickets.filter(t => t.status !== 'closed').length,
          heldPayments: pays.filter(p => p.fraudHold === '1' && p.status === 'verifying').length,
          maintenance: g.maintenance === '1', lastAutoBackup: Number(g.lastAutoBackup || 0),
          autoBackup: Number(g.autoBackupDays || 0) > 0, serverTime: Date.now() } };
      }
      if (a1 === 'announcement' && m === 'POST') {
        writeGuard();
        const upd = { announcement: String(B.announcement || '').slice(0, 300),
          announcementEn: String(B.announcementEn || '').slice(0, 300),
          announcementStart: B.from ? String(new Date(B.from).getTime() || '') : '',
          announcementEnd: B.to ? String(new Date(B.to).getTime() || '') : '' };
        if (upd.announcementStart && upd.announcementEnd && Number(upd.announcementEnd) <= Number(upd.announcementStart))
          fail(422, 'End time must be after start time', 'শেষের সময় শুরুর পরে হতে হবে');
        await R.hset('global:settings', upd); await audit('announcement-schedule', upd.announcement.slice(0, 80));
        return { body: { ok: true, ...upd } };
      }
      if (a1 === 'backups' && m === 'GET') {
        const ids = await R.zrevrange('backups:all', 0, 29);
        const g = await getGlobal();
        return { body: { backups: ids.map(id => ({ id })), lastAutoBackup: Number(g.lastAutoBackup || 0),
          autoBackup: Number(g.autoBackupDays || 0) > 0 } };
      }
      if (a1 === 'backup-now' && m === 'POST') {
        writeGuard();
        const b = await makeBackup('manual');
        await audit('backup-now', b.id);
        return { body: { ok: true, ...b } };
      }
      if (a1 === 'backup-toggle' && m === 'POST') {
        writeGuard();
        await R.hset('global:settings', { autoBackupDays: B.enabled ? '1' : '0' });
        return { body: { ok: true, autoBackup: !!B.enabled } };
      }
      if (a1 === 'backup-download' && m === 'GET') { if (supportOnly) fail(403, 'Backup download needs a super admin.', 'ব্যাকআপ ডাউনলোডে সুপার অ্যাডমিন লাগবে।');
        const raw = await R.get('backup:' + String(q.id || '').replace(/[^A-Za-z0-9]/g, ''));
        if (!raw) fail(404, 'Backup not found', 'ব্যাকআপ পাওয়া যায়নি');
        return { raw: Buffer.from(raw), type: 'application/json; charset=utf-8', filename: 'kryopay-backup-' + q.id + '.json' };
      }
      if (a1 === 'forecast' && m === 'GET') {
        const pays = await allPayments(499);
        const paid = pays.filter(p => p.status === 'paid');
        const days = [];
        for (let i = 29; i >= 0; i--) {
          const d0 = dayStart() - i * 864e5;
          const amt = paid.filter(p => { const at = Number(p.paidAt || p.created); return at >= d0 && at < d0 + 864e5; })
            .reduce((a, p) => a + Number(p.amount || 0), 0);
          days.push({ day: new Date(d0).toISOString().slice(0, 10), amount: money(amt) });
        }
        const last7 = days.slice(-7).reduce((a, d) => a + d.amount, 0);
        const prev7 = days.slice(-14, -7).reduce((a, d) => a + d.amount, 0);
        const dailyAvg = last7 / 7;
        const growth = prev7 > 0 ? (last7 - prev7) / prev7 : 0;
        const users = await allUsers(); const g = await getGlobal();
        const activePaid = users.filter(u => { const ps = planState(u, g); return ps.active && ps.plan !== 'trial'; }).length;
        const expiring7 = users.filter(u => { const ps = planState(u, g);
          return ps.active && ps.expires > Date.now() && ps.expires < Date.now() + 7 * 864e5; }).length;
        return { body: { days, dailyAvg: money(dailyAvg), growthPct: Math.round(growth * 100),
          forecast7: money(dailyAvg * 7 * (1 + Math.max(-0.5, Math.min(1, growth)))),
          forecast30: money(dailyAvg * 30 * (1 + Math.max(-0.5, Math.min(1, growth)))),
          activePaidUsers: activePaid, expiringIn7Days: expiring7 } };
      }
      if (a1 === 'ticket-sla' && m === 'GET') {
        const g = await getGlobal();
        const slaHours = Number(g.ticketSlaHours) > 0 ? Number(g.ticketSlaHours) : 24;
        const ids = await R.zrevrange('tickets:all', 0, 199);
        const list = (await R.hgetallMany(ids.map(i => 'ticket:' + i))).filter(Boolean).map(t => {
          const msgs = parseJ(t.messages, []);
          const lastUser = [...msgs].reverse().find(x => x.from === 'user');
          const waitingSince = t.status === 'closed' ? 0 : Number((lastUser && lastUser.at) || t.created || 0);
          const due = waitingSince ? waitingSince + slaHours * 3600e3 : 0;
          return { id: t.id, subject: t.subject, status: t.status, priority: t.priority || 'normal',
            userEmail: t.userEmail || '', created: Number(t.created || 0), waitingSince,
            slaDue: due, breached: !!(due && Date.now() > due),
            hoursLeft: due ? Math.round((due - Date.now()) / 3600e3 * 10) / 10 : null };
        }).sort((a, b) => (b.breached - a.breached) || (a.slaDue || 9e15) - (b.slaDue || 9e15));
        return { body: { slaHours, tickets: list, breached: list.filter(t => t.breached).length } };
      }
      if (a1 === 'ticket-sla' && m === 'POST') {
        writeGuard();
        const h = Math.min(720, Math.max(1, Number(B.slaHours) || 24));
        await R.hset('global:settings', { ticketSlaHours: String(h) });
        return { body: { ok: true, slaHours: h } };
      }
      if (a1 === 'method-health' && m === 'GET') {
        const pays = await allPayments(299);
        const d0 = dayStart() - 6 * 864e5;
        const recent = pays.filter(p => Number(p.created) >= d0 && p.method);
        const ms = await methodsAll();
        const rows = ms.filter(x => x.enabled === '1').map(x => {
          const mine = recent.filter(p => p.method === x.key);
          const failed = mine.filter(p => p.status === 'failed').length;
          const paid = mine.filter(p => p.status === 'paid').length;
          const stuck = mine.filter(p => p.status === 'verifying' && Date.now() - Number(p.created) > 3600e3).length;
          const failRate = mine.length ? Math.round(failed / mine.length * 100) : 0;
          return { key: x.key, name: x.name, attempts: mine.length, paid, failed, stuck, failRate,
            alert: (mine.length >= 5 && failRate >= 50) || stuck >= 3 };
        }).sort((a, b) => b.failRate - a.failRate || b.attempts - a.attempts);
        return { body: { methods: rows, alerts: rows.filter(r => r.alert) } };
      }
      if (a1 === 'heatmap' && m === 'GET') {
        const auditLog = (await R.lrange('admin:audit', 0, 999)).map(x => parseJ(x, null)).filter(Boolean);
        const activity = (await R.lrange('admin:activity', 0, 999)).map(x => parseJ(x, null)).filter(Boolean);
        const grid = Array.from({ length: 7 }, () => Array(24).fill(0));
        const byAction = {};
        for (const e of auditLog) {
          const p = dhakaParts(Number(e.at || 0));
          const dow = new Date(Date.UTC(p.y, p.mo, p.da)).getUTCDay();
          grid[dow][p.h]++; byAction[e.action] = (byAction[e.action] || 0) + 1;
        }
        const actGrid = Array.from({ length: 7 }, () => Array(24).fill(0));
        for (const e of activity) {
          const p = dhakaParts(Number(e.at || e.created || 0));
          const dow = new Date(Date.UTC(p.y, p.mo, p.da)).getUTCDay();
          actGrid[dow][p.h]++;
        }
        return { body: { adminGrid: grid, activityGrid: actGrid, byAction,
          auditCount: auditLog.length, activityCount: activity.length } };
      }
      if (a1 === 'loyalty-settings' && m === 'POST') {
        writeGuard();
        const per = Number(B.per100), val = Number(B.pointValue);
        if (!isFinite(per) || per < 0 || per > 100) fail(422, 'Points per ৳100 must be 0-100', 'প্রতি ৳১০০-এ পয়েন্ট ০-১০০ হতে হবে');
        if (!isFinite(val) || val < 0 || val > 1000) fail(422, 'Point value must be ৳0-৳1000', 'পয়েন্টের মূল্য ৳০-৳১০০০ হতে হবে');
        await R.hset('global:settings', { loyaltyPer100: String(per), loyaltyPointValue: String(val) });
        return { body: { ok: true, per100: per, pointValue: val } };
      }
      return null;
    }
    return null;
  }

  return { handle, limitCheck, annotateMethods, fraudCheck, onPaid, announcementNow,
    maybeAutoBackup, notifyAllowed, limitConfig, usageFor, LIMIT_DEFAULTS, LIMIT_SOURCE, FEATURES };
};
