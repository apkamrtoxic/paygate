'use strict';
/* Kryo Pay — second feature list (NO KYC anywhere, by owner decision).
   User: smart routing, success sound/confetti settings, customer blacklist,
   invoice auto-reminder schedule, sales goal, staff roles (cashier/manager),
   checkout A/B test, WhatsApp catalog, tax/VAT report, backup schedule.
   Admin: merchant risk score, promo campaign page, server cost/profit tracker,
   churn alert, method success-rate ranking, broadcast, IP whitelist,
   webhook retry queue, landing A/B headline.
   Routes: /api/gx/* (user), /api/gx-admin/* (admin), /api/gx-public/*.
   Hooks for core: annotateMethods, checkBlacklist, assignAb, onPaid,
   webhookFailed, ipAllowed, processDue (reminders/backups/webhook retries). */
module.exports = function (C) {
  const { R, fail, parseJ, money, rand, getGlobal, needUser, needAdmin, audit,
    pushNotif, pushActivity, pubPay, sendWebhook, sendTelegram, origin } = C;

  const num = (v, d) => { const n = Number(v); return isFinite(n) ? n : (d || 0); };
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const phoneKey = v => String(v || '').replace(/\D/g, '').slice(-11);
  const emailKey = v => String(v || '').trim().toLowerCase();
  const monthStart = (ts) => { const d = new Date((ts || Date.now()) + 6 * 3600e3);
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) - 6 * 3600e3; };
  const dayKey = ts => { const d = new Date((ts || Date.now()) + 6 * 3600e3);
    return d.getUTCFullYear() + '-' + (d.getUTCMonth() + 1) + '-' + d.getUTCDate(); };

  const GX_DEF = { sound: true, confetti: true, smartRouting: true,
    abEnabled: false, abDesignA: 'd3', abDesignB: 'd1', abSplit: 50,
    goalMonthly: 0, vatRate: 0, backupSchedule: 'off', backupEmail: '',
    reminderDays: '3,1,0', reminderAuto: true, catalogTitle: '' };
  async function gxSettings(uid) {
    const us = await R.hgetall('user:' + uid) || {};
    return { ...GX_DEF, ...parseJ(us.gxSettings, {}) };
  }
  async function userPayments(uid, max) {
    const refs = await R.zrevrange('user:' + uid + ':payments', 0, (max || 999));
    return (await R.hgetallMany(refs.map(r => 'payment:' + r))).filter(Boolean);
  }
  async function allUsers() {
    const ids = await R.smembers('users:all');
    return (await R.hgetallMany(ids.map(i => 'user:' + i))).filter(Boolean);
  }

  /* ---------- customer blacklist ---------- */
  async function blacklistOf(uid) {
    const keys = await R.smembers('gxblack:' + uid + ':all');
    return (await R.hgetallMany(keys.map(k => 'gxblack:' + uid + ':' + k))).filter(Boolean)
      .map(x => ({ key: x.key, value: x.value, kind: x.kind, reason: x.reason || '', created: Number(x.created || 0) }));
  }
  async function checkBlacklist(uid, phone, email) {
    const pk = phoneKey(phone), ek = emailKey(email);
    for (const k of [pk && 'p:' + pk, ek && 'e:' + ek].filter(Boolean)) {
      const hit = await R.hgetall('gxblack:' + uid + ':' + k);
      if (hit) fail(403, 'This customer is blocked by the merchant. Please contact the merchant.',
        'এই গ্রাহককে মার্চেন্ট ব্লক করেছেন। মার্চেন্টের সঙ্গে যোগাযোগ করুন।');
    }
    return true;
  }

  /* ---------- smart routing: rank methods by remaining limit + success rate ---------- */
  async function annotateMethods(uid, methods) {
    try {
      const s = await gxSettings(uid);
      if (!s.smartRouting) return methods;
      const pays = await userPayments(uid, 499);
      const stat = {};
      for (const p of pays) { if (!p.method) continue;
        const x = stat[p.method] = stat[p.method] || { paid: 0, total: 0 };
        if (['paid', 'failed', 'expired'].includes(p.status)) { x.total++; if (p.status === 'paid') x.paid++; } }
      for (const m of methods) {
        const st = stat[m.key] || { paid: 0, total: 0 };
        m.successRate = st.total ? Math.round(st.paid / st.total * 100) : null;
        const limitRoom = m.limitWarning === 'full' ? 0 : m.limitWarning === 'near' ? 35 : 100;
        m.routeScore = m.configured ? Math.round(limitRoom * 0.6 + (m.successRate == null ? 70 : m.successRate) * 0.4) : 0;
      }
      const ranked = methods.filter(m => m.configured).sort((a, b) => b.routeScore - a.routeScore);
      if (ranked.length) ranked[0].recommended = true;
      methods.sort((a, b) => (b.configured - a.configured) || ((b.routeScore || 0) - (a.routeScore || 0)));
    } catch (e) { /* routing must never break checkout */ }
    return methods;
  }

  /* ---------- checkout A/B test ---------- */
  async function assignAb(uid, ref) {
    try {
      const s = await gxSettings(uid);
      if (!s.abEnabled) return null;
      const variant = (Math.random() * 100 < clamp(num(s.abSplit, 50), 0, 100)) ? 'A' : 'B';
      const design = variant === 'A' ? s.abDesignA : s.abDesignB;
      await R.hset('payment:' + ref, { abVariant: variant, design });
      const key = 'gxab:' + uid;
      const cur = parseJ(await R.get(key), { A: { shown: 0, paid: 0 }, B: { shown: 0, paid: 0 } });
      cur[variant].shown++; await R.set(key, JSON.stringify(cur));
      return { variant, design };
    } catch (e) { return null; }
  }
  async function onPaid(p) {
    try {
      if (p && p.abVariant) {
        const key = 'gxab:' + p.uid;
        const cur = parseJ(await R.get(key), { A: { shown: 0, paid: 0 }, B: { shown: 0, paid: 0 } });
        if (cur[p.abVariant]) { cur[p.abVariant].paid++; await R.set(key, JSON.stringify(cur)); }
      }
    } catch (e) {}
  }

  /* ---------- webhook retry queue ---------- */
  async function webhookFailed(uid, url, payload, log) {
    try {
      if (!uid || !url || (payload && payload._retry)) return;
      const id = rand(6);
      await R.hset('gxwhq:' + id, { id, uid: String(uid), url: String(url).slice(0, 300),
        payload: JSON.stringify(payload || {}).slice(0, 4000), ref: (payload && payload.ref) || '',
        attempts: 0, status: 'pending', lastStatus: (log && log.status) || 0,
        lastError: (log && log.err) || '', nextAt: Date.now() + 5 * 60000, created: Date.now() });
      await R.zadd('gxwhq:all', Date.now(), id);
    } catch (e) {}
  }
  async function processWebhookQueue(limit) {
    const ids = await R.zrange('gxwhq:all', 0, 99);
    let tried = 0, done = 0;
    for (const id of ids) {
      if (tried >= (limit || 10)) break;
      const q = await R.hgetall('gxwhq:' + id);
      if (!q || q.status !== 'pending' || Number(q.nextAt || 0) > Date.now()) continue;
      tried++;
      const log = await sendWebhook(q.uid, q.url, { ...parseJ(q.payload, {}), _retry: true });
      const attempts = Number(q.attempts || 0) + 1;
      if (log && log.ok) { await R.hset('gxwhq:' + id, { status: 'delivered', attempts, deliveredAt: Date.now() }); done++; }
      else if (attempts >= 5) await R.hset('gxwhq:' + id, { status: 'dead', attempts, lastStatus: (log && log.status) || 0, lastError: (log && log.err) || '' });
      else await R.hset('gxwhq:' + id, { attempts, lastStatus: (log && log.status) || 0,
        lastError: (log && log.err) || '', nextAt: Date.now() + attempts * attempts * 5 * 60000 });
    }
    return { tried, delivered: done };
  }

  /* ---------- IP whitelist (merchant API) ---------- */
  const ipOf = req => String((req.headers && (req.headers['x-forwarded-for'] || '')) ||
    (req.socket && req.socket.remoteAddress) || '').split(',')[0].trim().replace(/^::ffff:/, '');
  function ipMatch(ip, rule) {
    rule = String(rule || '').trim(); if (!rule) return false;
    if (rule === ip) return true;
    if (rule.includes('/')) { // IPv4 CIDR
      const [base, bitsS] = rule.split('/'); const bits = Number(bitsS);
      const toN = s => s.split('.').reduce((a, o) => (a << 8) + Number(o), 0) >>> 0;
      if (!/^\d+\.\d+\.\d+\.\d+$/.test(ip) || !/^\d+\.\d+\.\d+\.\d+$/.test(base) || !(bits >= 0 && bits <= 32)) return false;
      const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
      return (toN(ip) & mask) === (toN(base) & mask);
    }
    if (rule.endsWith('*')) return ip.startsWith(rule.slice(0, -1));
    return false;
  }
  async function ipAllowed(uid, req) {
    const us = await R.hgetall('user:' + uid) || {};
    const list = parseJ(us.ipWhitelist, []);
    if (!Array.isArray(list) || !list.length) return true;
    const ip = ipOf(req);
    if (list.some(r => ipMatch(ip, r))) return true;
    fail(403, 'This IP (' + ip + ') is not in the merchant API IP whitelist.',
      'এই IP (' + ip + ') মার্চেন্টের API IP whitelist-এ নেই।');
  }

  /* ---------- invoice auto-reminders + backup schedule (due processing) ---------- */
  async function processDue(uid) {
    const out = { reminders: 0, backup: false };
    try {
      const s = await gxSettings(uid);
      if (s.reminderAuto) {
        const days = String(s.reminderDays || '3,1,0').split(',').map(x => Number(x)).filter(x => isFinite(x));
        const refs = await R.zrevrange('user:' + uid + ':invoices', 0, 199);
        const invs = (await R.hgetallMany(refs.map(r => 'invoice:' + r))).filter(Boolean);
        for (const inv of invs) {
          if (inv.deleted === '1') continue;
          const due = money(Number(inv.total || 0) - Number(inv.paidAmount || 0));
          if (due <= 0 || !inv.dueDate) continue;
          const dueTs = Date.parse(inv.dueDate); if (!isFinite(dueTs)) continue;
          const daysLeft = Math.ceil((dueTs - Date.now()) / 864e5);
          if (!days.includes(daysLeft) && daysLeft >= 0) continue;
          const mark = 'gxrem:' + inv.ref + ':' + dayKey();
          if (await R.get(mark)) continue;
          await R.set(mark, '1', 'EX', 3 * 86400);
          const wa = inv.phone ? 'https://wa.me/88' + phoneKey(inv.phone) + '?text=' +
            encodeURIComponent('আসসালামু আলাইকুম, আপনার ইনভয়েস ' + inv.ref + '-এর বকেয়া ৳' + due + ' পরিশোধের অনুরোধ রইল। ধন্যবাদ।') : '';
          await pushNotif(uid, 'invoice-reminder',
            'Invoice ' + inv.ref + ' due ৳' + due + (daysLeft < 0 ? ' (overdue)' : ' in ' + daysLeft + ' day(s)'),
            'ইনভয়েস ' + inv.ref + ' বকেয়া ৳' + due, wa ? 'WhatsApp: ' + wa : '');
          if (sendTelegram) sendTelegram(uid, '🧾 Invoice reminder: ' + inv.ref + ' due ৳' + due +
            (inv.customer ? ' · ' + inv.customer : '') + (wa ? '\n' + wa : '')).catch(() => {});
          out.reminders++;
        }
      }
      if (s.backupSchedule && s.backupSchedule !== 'off') {
        const every = s.backupSchedule === 'daily' ? 864e5 : 7 * 864e5;
        const last = Number(await R.get('gxbackup:last:' + uid) || 0);
        if (Date.now() - last >= every) { await makeUserBackup(uid); out.backup = true; }
      }
    } catch (e) {}
    return out;
  }
  async function makeUserBackup(uid) {
    const us = await R.hgetall('user:' + uid) || {};
    const { pass, apiKey, apiKeyHash, verifyHash, resetHash, webhookSecret, telegramBotToken, ...safeUser } = us;
    const pays = await userPayments(uid, 999);
    const irefs = await R.zrange('user:' + uid + ':invoices', 0, -1);
    const invs = (await R.hgetallMany(irefs.map(r => 'invoice:' + r))).filter(Boolean);
    const id = rand(6);
    const data = { exportedAt: new Date().toISOString(), user: safeUser,
      payments: pays.map(p => pubPay(p)), invoices: invs };
    await R.hset('gxbackup:' + id, { id, uid: String(uid), created: Date.now(),
      data: JSON.stringify(data).slice(0, 900000) });
    await R.zadd('gxbackup:' + uid + ':all', Date.now(), id);
    await R.set('gxbackup:last:' + uid, String(Date.now()));
    const ids = await R.zrange('gxbackup:' + uid + ':all', 0, -1);
    if (ids.length > 8) for (const old of ids.slice(0, ids.length - 8)) {
      await R.del('gxbackup:' + old); await R.zrem('gxbackup:' + uid + ':all', old); }
    await pushNotif(uid, 'backup', 'Scheduled backup is ready to download',
      'শিডিউল করা ব্যাকআপ ডাউনলোডের জন্য তৈরি', 'Backup ' + id);
    return id;
  }

  /* ---------- admin computations ---------- */
  async function merchantRisk() {
    const users = await allUsers(); const out = [];
    const susp = (await R.lrange('admin:suspicious', 0, 99)).map(x => parseJ(x, null)).filter(Boolean);
    for (const us of users) {
      const pays = await userPayments(us.id, 299);
      const paid = pays.filter(p => p.status === 'paid');
      const failed = pays.filter(p => ['failed', 'expired'].includes(p.status));
      const suspN = susp.filter(x => String(x.uid) === String(us.id)).length;
      const dupSenders = {}; let repeat = 0;
      for (const p of pays) if (p.sender) { dupSenders[p.sender] = (dupSenders[p.sender] || 0) + 1;
        if (dupSenders[p.sender] === 6) repeat++; }
      let score = 0; const reasons = [];
      if (us.suspended === '1') { score += 40; reasons.push('suspended'); }
      if (suspN) { score += Math.min(30, suspN * 6); reasons.push(suspN + ' suspicious alert(s)'); }
      if (pays.length >= 10 && failed.length / pays.length > 0.5) { score += 20; reasons.push('high failure rate'); }
      if (repeat) { score += Math.min(20, repeat * 10); reasons.push('repeat sender pattern'); }
      const big = paid.filter(p => Number(p.amount) >= 50000).length;
      if (big >= 3) { score += 10; reasons.push(big + ' large payments'); }
      if (!us.supportWhatsapp) { score += 5; reasons.push('no support WhatsApp'); }
      out.push({ id: String(us.id), name: us.businessName || us.name || '', email: us.email || '',
        plan: us.plan || 'trial', score: clamp(score, 0, 100),
        level: score >= 60 ? 'high' : score >= 30 ? 'medium' : 'low', reasons,
        payments: pays.length, paid: paid.length,
        paidTotal: money(paid.reduce((a, p) => a + Number(p.amount || 0), 0)) });
    }
    return out.sort((a, b) => b.score - a.score);
  }
  async function methodRanking() {
    const users = await allUsers(); const stat = {};
    for (const us of users) for (const p of await userPayments(us.id, 499)) {
      if (!p.method) continue;
      const x = stat[p.method] = stat[p.method] || { method: p.method, total: 0, paid: 0, failed: 0, amount: 0 };
      if (['paid', 'failed', 'expired'].includes(p.status)) { x.total++;
        if (p.status === 'paid') { x.paid++; x.amount += Number(p.amount || 0); } else x.failed++; }
    }
    return Object.values(stat).map(x => ({ ...x, amount: money(x.amount),
      successRate: x.total ? Math.round(x.paid / x.total * 100) : 0 }))
      .sort((a, b) => b.successRate - a.successRate || b.total - a.total);
  }

  async function handle(seg, m, B, req, q) {
    const a0 = seg[0] || '', a1 = seg[1] || '';

    /* ----- public ----- */
    if (a0 === 'gx-public') {
      if (a1 === 'headline' && m === 'GET') {
        const g = await getGlobal();
        const cfg = parseJ(g.landingAb, { enabled: false, aBn: '', aEn: '', bBn: '', bEn: '', split: 50 });
        if (!cfg.enabled) return { body: { enabled: false } };
        let variant = String(q.variant || '');
        if (!['A', 'B'].includes(variant)) variant = Math.random() * 100 < clamp(num(cfg.split, 50), 0, 100) ? 'A' : 'B';
        const stats = parseJ(await R.get('gxlanding:stats'), { A: { views: 0, clicks: 0 }, B: { views: 0, clicks: 0 } });
        stats[variant].views++; await R.set('gxlanding:stats', JSON.stringify(stats));
        return { body: { enabled: true, variant,
          headlineBn: variant === 'A' ? cfg.aBn : cfg.bBn,
          headlineEn: variant === 'A' ? cfg.aEn : cfg.bEn } };
      }
      if (a1 === 'headline-click' && m === 'POST') {
        const variant = B.variant === 'B' ? 'B' : 'A';
        const stats = parseJ(await R.get('gxlanding:stats'), { A: { views: 0, clicks: 0 }, B: { views: 0, clicks: 0 } });
        stats[variant].clicks++; await R.set('gxlanding:stats', JSON.stringify(stats));
        return { body: { ok: true } };
      }
      if (a1 === 'promo' && m === 'GET') {
        const id = String(q.id || '').replace(/[^A-Za-z0-9]/g, '');
        const c = id ? await R.hgetall('gxpromo:' + id)
          : (await R.hgetallMany((await R.zrevrange('gxpromo:all', 0, 0)).map(x => 'gxpromo:' + x)))[0];
        if (!c || c.active === '0') fail(404, 'Campaign not found', 'ক্যাম্পেইন পাওয়া যায়নি');
        return { body: { campaign: pubPromo(c) } };
      }
      if (a1 === 'catalog' && m === 'GET') {
        const uid = String(q.uid || '').replace(/\D/g, '');
        const us = uid ? await R.hgetall('user:' + uid) : null;
        if (!us) fail(404, 'Shop not found', 'দোকান পাওয়া যায়নি');
        return { body: await catalogFor(uid, us, req) };
      }
      return null;
    }

    /* ----- user ----- */
    if (a0 === 'gx') {
      const uid = needUser(req);
      if (a1 === 'overview' && m === 'GET') {
        const due = await processDue(uid);
        const s = await gxSettings(uid);
        const pays = await userPayments(uid, 999);
        const m0 = monthStart();
        const monthPaid = pays.filter(p => p.status === 'paid' && Number(p.paidAt || p.created) >= m0);
        const monthTotal = money(monthPaid.reduce((a, p) => a + Number(p.amount || 0), 0));
        const ab = parseJ(await R.get('gxab:' + uid), { A: { shown: 0, paid: 0 }, B: { shown: 0, paid: 0 } });
        const backups = (await R.zrevrange('gxbackup:' + uid + ':all', 0, 7))
          .map(id => ({ id }));
        const backupRows = [];
        for (const b of backups) { const row = await R.hgetall('gxbackup:' + b.id);
          if (row) backupRows.push({ id: b.id, created: Number(row.created || 0) }); }
        return { body: { settings: s, due,
          goal: { monthly: s.goalMonthly, achieved: monthTotal, orders: monthPaid.length,
            percent: s.goalMonthly > 0 ? clamp(Math.round(monthTotal / s.goalMonthly * 100), 0, 100) : 0 },
          ab: { ...ab,
            rateA: ab.A.shown ? Math.round(ab.A.paid / ab.A.shown * 100) : 0,
            rateB: ab.B.shown ? Math.round(ab.B.paid / ab.B.shown * 100) : 0 },
          blacklist: await blacklistOf(uid), backups: backupRows,
          catalog: await catalogFor(uid, await R.hgetall('user:' + uid) || {}, req) } };
      }
      if (a1 === 'settings' && m === 'POST') {
        const cur = await gxSettings(uid); const next = { ...cur };
        for (const k of ['sound', 'confetti', 'smartRouting', 'abEnabled', 'reminderAuto'])
          if (B[k] !== undefined) next[k] = !!B[k];
        for (const k of ['abDesignA', 'abDesignB'])
          if (B[k] !== undefined) { if (!/^d([1-9]|10)$/.test(B[k])) fail(422, 'Design must be d1-d10', 'ডিজাইন d1-d10 হতে হবে'); next[k] = B[k]; }
        if (B.abSplit !== undefined) next.abSplit = clamp(num(B.abSplit, 50), 0, 100);
        if (B.goalMonthly !== undefined) next.goalMonthly = Math.max(0, num(B.goalMonthly));
        if (B.vatRate !== undefined) next.vatRate = clamp(num(B.vatRate), 0, 100);
        if (B.backupSchedule !== undefined) {
          if (!['off', 'daily', 'weekly'].includes(B.backupSchedule))
            fail(422, 'Backup schedule must be off, daily or weekly', 'ব্যাকআপ শিডিউল off, daily বা weekly হতে হবে');
          next.backupSchedule = B.backupSchedule; }
        if (B.backupEmail !== undefined) next.backupEmail = emailKey(B.backupEmail).slice(0, 100);
        if (B.reminderDays !== undefined)
          next.reminderDays = String(B.reminderDays).split(',').map(x => clamp(Math.floor(num(x)), -30, 60)).join(',');
        if (B.catalogTitle !== undefined) next.catalogTitle = String(B.catalogTitle).slice(0, 120);
        await R.hset('user:' + uid, { gxSettings: JSON.stringify(next) });
        return { body: { ok: true, settings: next } };
      }
      if (a1 === 'blacklist' && m === 'POST') {
        const raw = String(B.value || '').trim();
        const isEmail = raw.includes('@');
        const key = isEmail ? 'e:' + emailKey(raw) : 'p:' + phoneKey(raw);
        if ((isEmail && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(raw)) || (!isEmail && phoneKey(raw).length < 10))
          fail(422, 'Enter a valid customer phone or email', 'গ্রাহকের সঠিক ফোন বা ইমেইল দিন');
        await R.hset('gxblack:' + uid + ':' + key, { key, value: raw,
          kind: isEmail ? 'email' : 'phone', reason: String(B.reason || '').slice(0, 200), created: Date.now() });
        await R.sadd('gxblack:' + uid + ':all', key);
        return { body: { ok: true, blacklist: await blacklistOf(uid) } };
      }
      if (a1 === 'blacklist-delete' && m === 'POST') {
        const key = String(B.key || '');
        await R.del('gxblack:' + uid + ':' + key); await R.srem('gxblack:' + uid + ':all', key);
        return { body: { ok: true, blacklist: await blacklistOf(uid) } };
      }
      if (a1 === 'tax-report' && m === 'GET') {
        const s = await gxSettings(uid);
        const rate = q.rate !== undefined ? clamp(num(q.rate), 0, 100) : s.vatRate;
        const from = num(q.from, monthStart()), to = num(q.to, Date.now());
        const pays = (await userPayments(uid, 1999)).filter(p => p.status === 'paid' &&
          Number(p.paidAt || p.created) >= from && Number(p.paidAt || p.created) <= to);
        const gross = money(pays.reduce((a, p) => a + Number(p.amount || 0), 0));
        const fees = money(pays.reduce((a, p) => a + Number(p.feeAmount || 0), 0));
        const vat = money(gross * rate / (100 + rate)); // VAT-inclusive split
        const rows = pays.map(p => ({ ref: p.ref, at: Number(p.paidAt || p.created),
          amount: Number(p.amount || 0), fee: Number(p.feeAmount || 0),
          vat: money(Number(p.amount || 0) * rate / (100 + rate)), method: p.method || '' }));
        if (q.format === 'csv') {
          const csv = 'ref,date,method,amount,fee,vat\n' + rows.map(r =>
            [r.ref, new Date(r.at).toISOString(), r.method, r.amount, r.fee, r.vat].join(',')).join('\n');
          return { raw: Buffer.from(csv), type: 'text/csv; charset=utf-8', filename: 'tax-vat-report.csv' };
        }
        return { body: { rate, from, to, count: pays.length, gross, fees,
          vatIncluded: vat, netExVat: money(gross - vat), rows: rows.slice(0, 200),
          note: 'Estimate only — confirm VAT treatment with your accountant / NBR rules.',
          noteBn: 'শুধু হিসাবের ধারণা — VAT-এর নিয়ম হিসাবরক্ষক / NBR থেকে নিশ্চিত করুন।' } };
      }
      if (a1 === 'backup-now' && m === 'POST') {
        const id = await makeUserBackup(uid);
        return { body: { ok: true, id } };
      }
      if (a1 === 'backup-download' && m === 'GET') {
        const row = await R.hgetall('gxbackup:' + String(q.id || '').replace(/[^A-Za-z0-9]/g, ''));
        if (!row || String(row.uid) !== String(uid)) fail(404, 'Backup not found', 'ব্যাকআপ পাওয়া যায়নি');
        return { raw: Buffer.from(row.data || '{}'), type: 'application/json',
          filename: 'kryopay-backup-' + row.id + '.json' };
      }
      if (a1 === 'ip-whitelist' && m === 'GET') {
        const us = await R.hgetall('user:' + uid) || {};
        return { body: { list: parseJ(us.ipWhitelist, []), currentIp: ipOf(req) } };
      }
      if (a1 === 'ip-whitelist' && m === 'POST') {
        const list = (Array.isArray(B.list) ? B.list : String(B.list || '').split(/[\n,]+/))
          .map(x => String(x).trim()).filter(Boolean).slice(0, 30);
        for (const r of list) if (!/^[0-9a-fA-F:.*\/]{3,60}$/.test(r))
          fail(422, 'Invalid IP rule: ' + r, 'ভুল IP নিয়ম: ' + r);
        await R.hset('user:' + uid, { ipWhitelist: JSON.stringify(list) });
        return { body: { ok: true, list, currentIp: ipOf(req) } };
      }
      if (a1 === 'staff-role' && m === 'POST') {
        // owner-only: needUser already blocks team tokens on POST
        const email = emailKey(B.email);
        const role = ['view', 'cashier', 'manager'].includes(B.role) ? B.role : null;
        if (!role) fail(422, 'Role must be view, cashier or manager', 'রোল view, cashier বা manager হতে হবে');
        const member = await R.hgetall('teammember:' + uid + ':' + email);
        if (!member) fail(404, 'Team member not found — invite them first', 'টিম সদস্য পাওয়া যায়নি — আগে আমন্ত্রণ পাঠান');
        await R.hset('teammember:' + uid + ':' + email, { role });
        return { body: { ok: true, email, role,
          note: 'Member must log in again with a new invite to get the new role token.' } };
      }
      if (a1 === 'reminders-run' && m === 'POST') return { body: { ok: true, ...(await processDue(uid)) } };
      return null;
    }

    /* ----- admin ----- */
    if (a0 === 'gx-admin') {
      const adm = needAdmin(req);
      const supportOnly = adm.role === 'support';
      const writeGuard = () => { if (supportOnly && m === 'POST')
        fail(403, 'Support admin is view-only here', 'সাপোর্ট অ্যাডমিন এখানে শুধু দেখতে পারবেন'); };
      if (a1 === 'overview' && m === 'GET') {
        const g = await getGlobal();
        const promoIds = await R.zrevrange('gxpromo:all', 0, 49);
        const promos = (await R.hgetallMany(promoIds.map(x => 'gxpromo:' + x))).filter(Boolean).map(pubPromo);
        const costIds = await R.zrevrange('gxcost:all', 0, 99);
        const costs = (await R.hgetallMany(costIds.map(x => 'gxcost:' + x))).filter(Boolean)
          .map(x => ({ id: x.id, label: x.label, amount: Number(x.amount || 0),
            kind: x.kind, at: Number(x.at || 0), note: x.note || '' }));
        const whIds = await R.zrevrange('gxwhq:all', 0, 99);
        const whq = (await R.hgetallMany(whIds.map(x => 'gxwhq:' + x))).filter(Boolean)
          .map(x => ({ id: x.id, uid: x.uid, ref: x.ref, url: x.url, status: x.status,
            attempts: Number(x.attempts || 0), lastStatus: Number(x.lastStatus || 0),
            lastError: x.lastError || '', nextAt: Number(x.nextAt || 0), created: Number(x.created || 0) }));
        const users = await allUsers();
        const now = Date.now();
        const churn = [];
        for (const us of users) {
          const pays = await userPayments(us.id, 49);
          const last = pays.length ? Math.max(...pays.map(p => Number(p.created || 0))) : Number(us.created || 0);
          const idleDays = Math.floor((now - last) / 864e5);
          if (idleDays >= 14) churn.push({ id: String(us.id), name: us.businessName || us.name || '',
            email: us.email || '', plan: us.plan || 'trial', idleDays, lastActivity: last,
            payments: pays.length });
        }
        // revenue (plan buys / top-ups are wallet ledger entries; approximate with paid topups)
        let revenue = 0;
        for (const us of users) {
          const led = (await R.lrange('walletledger:' + us.id, 0, 99)).map(x => parseJ(x, null)).filter(Boolean);
          for (const e of led) if (e.type === 'topup' || e.type === 'plan') revenue += Math.abs(Number(e.amount || 0));
        }
        const totalCost = money(costs.filter(c => c.kind === 'cost').reduce((a, c) => a + c.amount, 0));
        const otherIncome = money(costs.filter(c => c.kind === 'income').reduce((a, c) => a + c.amount, 0));
        return { body: {
          risk: await merchantRisk(), ranking: await methodRanking(),
          churn: churn.sort((a, b) => b.idleDays - a.idleDays),
          promos, costs, webhookQueue: whq,
          profit: { revenue: money(revenue), otherIncome, totalCost,
            profit: money(revenue + otherIncome - totalCost) },
          landingAb: parseJ(g.landingAb, { enabled: false, aBn: '', aEn: '', bBn: '', bEn: '', split: 50 }),
          landingStats: parseJ(await R.get('gxlanding:stats'), { A: { views: 0, clicks: 0 }, B: { views: 0, clicks: 0 } }),
          broadcasts: (await R.lrange('gxbroadcast:all', 0, 19)).map(x => parseJ(x, null)).filter(Boolean),
        } };
      }
      if (a1 === 'promo' && m === 'POST') {
        writeGuard();
        const id = String(B.id || '').replace(/[^A-Za-z0-9]/g, '') || rand(5);
        const row = { id, title: String(B.title || '').slice(0, 160),
          titleBn: String(B.titleBn || B.title || '').slice(0, 160),
          body: String(B.body || '').slice(0, 2000), bodyBn: String(B.bodyBn || B.body || '').slice(0, 2000),
          coupon: String(B.coupon || '').trim().toUpperCase().slice(0, 40),
          ctaText: String(B.ctaText || 'Register').slice(0, 60),
          ctaUrl: /^https?:\/\//i.test(B.ctaUrl || '') ? String(B.ctaUrl).slice(0, 300) : '',
          active: B.active === false ? '0' : '1', created: Date.now() };
        if (row.title.length < 3) fail(422, 'Give the campaign a title', 'ক্যাম্পেইনের শিরোনাম দিন');
        await R.hset('gxpromo:' + id, row); await R.zadd('gxpromo:all', Date.now(), id);
        if (audit) audit('promo-save', id);
        return { body: { ok: true, campaign: pubPromo(row), url: origin(req) + '/app.html#/promo/' + id } };
      }
      if (a1 === 'promo-delete' && m === 'POST') {
        writeGuard();
        const id = String(B.id || '').replace(/[^A-Za-z0-9]/g, '');
        await R.del('gxpromo:' + id); await R.zrem('gxpromo:all', id);
        return { body: { ok: true } };
      }
      if (a1 === 'cost' && m === 'POST') {
        writeGuard();
        const amount = num(B.amount);
        if (!(amount > 0)) fail(422, 'Amount must be positive', 'পরিমাণ ধনাত্মক হতে হবে');
        const id = rand(5);
        const row = { id, label: String(B.label || 'Server cost').slice(0, 120), amount,
          kind: B.kind === 'income' ? 'income' : 'cost',
          at: num(B.at, Date.now()), note: String(B.note || '').slice(0, 300) };
        await R.hset('gxcost:' + id, row); await R.zadd('gxcost:all', row.at, id);
        return { body: { ok: true, entry: row } };
      }
      if (a1 === 'cost-delete' && m === 'POST') {
        writeGuard();
        const id = String(B.id || '').replace(/[^A-Za-z0-9]/g, '');
        await R.del('gxcost:' + id); await R.zrem('gxcost:all', id);
        return { body: { ok: true } };
      }
      if (a1 === 'broadcast' && m === 'POST') {
        writeGuard();
        const title = String(B.title || '').trim().slice(0, 160);
        const titleBn = String(B.titleBn || title).slice(0, 160);
        const bodyText = String(B.body || '').slice(0, 1000);
        if (title.length < 3) fail(422, 'Give the broadcast a title', 'ব্রডকাস্টের শিরোনাম দিন');
        const users = await allUsers();
        const targets = B.plan ? users.filter(u => (u.plan || 'trial') === B.plan) : users;
        for (const us of targets) await pushNotif(us.id, 'broadcast', title, titleBn, bodyText);
        const rec = { title, titleBn, body: bodyText, plan: B.plan || 'all',
          sent: targets.length, at: Date.now() };
        await R.lpush('gxbroadcast:all', JSON.stringify(rec)); await R.ltrim('gxbroadcast:all', 0, 49);
        if (pushActivity) pushActivity('broadcast', title + ' → ' + targets.length, '');
        return { body: { ok: true, sent: targets.length } };
      }
      if (a1 === 'churn-notify' && m === 'POST') {
        writeGuard();
        const us = await R.hgetall('user:' + String(B.uid || '').replace(/\D/g, ''));
        if (!us) fail(404, 'Merchant not found', 'মার্চেন্ট পাওয়া যায়নি');
        await pushNotif(us.id, 'winback', 'We miss you — come back to Kryo Pay',
          'আপনাকে মিস করছি — Kryo Pay-তে ফিরে আসুন',
          String(B.message || 'Your payment links are waiting. Log in and take payments today.').slice(0, 500));
        return { body: { ok: true } };
      }
      if (a1 === 'landing-ab' && m === 'POST') {
        writeGuard();
        const cfg = { enabled: !!B.enabled,
          aBn: String(B.aBn || '').slice(0, 200), aEn: String(B.aEn || '').slice(0, 200),
          bBn: String(B.bBn || '').slice(0, 200), bEn: String(B.bEn || '').slice(0, 200),
          split: clamp(num(B.split, 50), 0, 100) };
        await R.hset('global:settings', { landingAb: JSON.stringify(cfg) });
        if (B.resetStats) await R.set('gxlanding:stats',
          JSON.stringify({ A: { views: 0, clicks: 0 }, B: { views: 0, clicks: 0 } }));
        return { body: { ok: true, landingAb: cfg } };
      }
      if (a1 === 'webhook-retry' && m === 'POST') {
        writeGuard();
        if (B.id) await R.hset('gxwhq:' + String(B.id).replace(/[^A-Za-z0-9]/g, ''),
          { status: 'pending', nextAt: 0, attempts: 0 });
        return { body: { ok: true, ...(await processWebhookQueue(20)) } };
      }
      if (a1 === 'ip-whitelist' && m === 'GET') {
        const users = await allUsers();
        return { body: { merchants: users.map(us => ({ id: String(us.id),
          name: us.businessName || us.name || '', email: us.email || '',
          list: parseJ(us.ipWhitelist, []) })).filter(x => x.list.length) } };
      }
      return null;
    }
    return null;
  }

  function pubPromo(c) {
    return c && { id: c.id, title: c.title || '', titleBn: c.titleBn || '',
      body: c.body || '', bodyBn: c.bodyBn || '', coupon: c.coupon || '',
      ctaText: c.ctaText || '', ctaUrl: c.ctaUrl || '', active: c.active !== '0',
      created: Number(c.created || 0) };
  }
  async function catalogFor(uid, us, req) {
    const s = await gxSettings(uid);
    const ids = await R.smembers('user:' + uid + ':products');
    const products = (await R.hgetallMany(ids.map(i => 'product:' + i)))
      .filter(x => x && x.deleted !== '1' && x.enabled !== '0')
      .map(p => ({ id: p.id, name: p.name || '', desc: p.desc || '',
        price: Number(p.price || 0), stock: p.stock === '' || p.stock === undefined ? null : Number(p.stock) }));
    const title = s.catalogTitle || (us && (us.businessName || us.name)) || 'Catalog';
    const lines = ['🛍️ ' + title, ''];
    for (const p of products) lines.push('• ' + p.name + ' — ৳' + p.price + (p.desc ? ' (' + p.desc + ')' : ''));
    lines.push('', 'Order korte reply korun / Reply to order.');
    const text = lines.join('\n');
    const waNumber = phoneKey(us && (us.supportWhatsapp || us.phone));
    return { title, products, text,
      whatsappShare: 'https://wa.me/?text=' + encodeURIComponent(text),
      whatsappOrder: waNumber ? 'https://wa.me/88' + waNumber + '?text=' +
        encodeURIComponent('Assalamu alaikum, ami order korte chai.') : '',
      catalogUrl: origin(req) + '/app.html#/catalog/' + uid };
  }

  return { handle, annotateMethods, checkBlacklist, assignAb, onPaid,
    webhookFailed, ipAllowed, processDue, processWebhookQueue, gxSettings };
};
