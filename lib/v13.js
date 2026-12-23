'use strict';
/* Kryo Pay v13 — features 5-10 only (Aparna 2026-12-23):
   5 QR standee maker (printable) · 6 customer refund request ·
   7 staff role: cashier = payment link only · 8 sales goal monthly target ·
   9 nicer Bangla invoice (print / save PDF) · 10 merchant review / rating.
   No KYC, no voice notification, no custom domain / white-label.
   Money honesty: a refund "approved" here means the merchant agreed and
   sends the money back themselves from their own bKash/Nagad/bank — Kryo Pay
   never holds customer money, so nothing is auto-refunded.
   Reviews only from a paid payment ref, one per payment (prem: storage,
   shared with the existing trust page so ratings stay consistent). */
module.exports = function (C) {
  C = C || {};
  const R = C.R;
  if (!R || typeof R.cmd !== 'function') throw new Error('v13: C.R required');
  const fail = C.fail || ((c, en, bn) => { const e = new Error(en); e.http = c; e.bn = bn || en; throw e; });
  const parseJ = C.parseJ || ((v, d) => { try { const x = JSON.parse(v || ''); return x == null ? d : x; } catch { return d; } });
  const money = C.money || (v => Math.round(Number(v) * 100) / 100);
  const rand = C.rand || (n => require('crypto').randomBytes(n).toString('hex'));
  const needUser = C.needUser || (() => fail(401, 'Please log in', 'লগইন করুন'));
  const pushNotif = C.pushNotif || (async () => {});
  const audit = C.audit || (async () => {});
  const qrSvg = C.qrSvg || (() => '');
  const FRONTEND_BASE = C.FRONTEND_BASE || (() => 'https://kryopay.kesug.com');
  const throttle = C.throttle || (async () => {});
  const num = (v, d) => { const n = Number(v); return isFinite(n) ? n : (d || 0); };
  const last10 = v => String(v || '').replace(/\D/g, '').slice(-10);
  const monthStart = () => { const d = new Date(Date.now() + 6 * 3600e3);
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) - 6 * 3600e3; };

  async function reviewsOf(uid) {
    const ids = await R.zrevrange('prem:user:' + uid + ':reviews', 0, 99);
    const rows = ids.length ? (await R.hgetallMany(ids.map(i => 'prem:review:' + i))).filter(Boolean) : [];
    const list = rows.map(r => ({ id: r.id, rating: num(r.rating), text: r.text || '',
      name: r.name || 'Customer', ref: r.ref || '', at: num(r.created) }))
      .sort((a, b) => b.at - a.at);
    const avg = list.length ? Math.round(list.reduce((a, r) => a + r.rating, 0) / list.length * 10) / 10 : 0;
    const dist = [0, 0, 0, 0, 0];
    list.forEach(r => { if (r.rating >= 1 && r.rating <= 5) dist[r.rating - 1]++; });
    return { avg, count: list.length, dist, list: list.slice(0, 30) };
  }
  async function refundsOf(uid) {
    const ids = await R.zrevrange('v13refunds:' + uid, 0, 99);
    const rows = ids.length ? (await R.hgetallMany(ids.map(i => 'v13refund:' + i))).filter(Boolean) : [];
    return rows.map(r => ({ id: r.id, ref: r.ref, amount: num(r.amount), reason: r.reason || '',
      phone: r.phone || '', name: r.name || '', status: r.status || 'pending',
      note: r.note || '', created: num(r.created), decidedAt: num(r.decidedAt) }))
      .sort((a, b) => b.created - a.created);
  }
  async function goalOf(uid, us) {
    const gx = parseJ(us && us.gxSettings, {});
    const target = Math.max(0, num(gx.goalMonthly));
    const refs = await R.zrevrange('user:' + uid + ':payments', 0, 999);
    const pays = refs.length ? (await R.hgetallMany(refs.map(r => 'payment:' + r))).filter(Boolean) : [];
    const m0 = monthStart();
    const monthPaid = pays.filter(p => p.status === 'paid' && num(p.paidAt || p.created) >= m0);
    const achieved = money(monthPaid.reduce((a, p) => a + num(p.amount), 0));
    const now = new Date(Date.now() + 6 * 3600e3);
    const daysInMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0)).getUTCDate();
    const day = now.getUTCDate();
    return { target, achieved, orders: monthPaid.length,
      percent: target > 0 ? Math.min(100, Math.round(achieved / target * 100)) : 0,
      remaining: Math.max(0, money(target - achieved)),
      daysLeft: Math.max(0, daysInMonth - day),
      perDayNeeded: target > achieved && daysInMonth > day
        ? money((target - achieved) / (daysInMonth - day)) : 0,
      month: now.getUTCFullYear() + '-' + String(now.getUTCMonth() + 1).padStart(2, '0') };
  }
  async function standeeOf(uid, us) {
    const saved = parseJ(us && us.v13Standee, {});
    const pg = await R.hgetall('b7page:' + uid);
    const slug = pg && pg.enabled !== '0' ? pg.slug : '';
    const url = slug ? FRONTEND_BASE() + '/pay/' + slug : '';
    return { title: saved.title || us.businessName || us.name || 'Kryo Pay',
      subtitle: saved.subtitle || 'Scan to pay / স্ক্যান করে পেমেন্ট করুন',
      color: /^#[0-9a-f]{6}$/i.test(saved.color || '') ? saved.color : '#0d9488',
      size: ['a4', 'a5', 'counter'].includes(saved.size) ? saved.size : 'a5',
      slug, url, qrSvg: url ? qrSvg(url) : '',
      note: url ? '' : 'Set up your payment page first (Payment page menu), then the standee QR points to it.' };
  }
  async function staffOf(uid, req) {
    const emails = await R.smembers('user:' + uid + ':team');
    const members = (await R.hgetallMany(emails.map(e => 'teammember:' + uid + ':' + e)))
      .filter(Boolean).map(x => ({ email: x.email, role: x.role || 'view', added: num(x.added) }));
    const codes = await R.smembers('user:' + uid + ':invites');
    const invites = (await R.hgetallMany(codes.map(c => 'invite:' + c)))
      .filter(x => x && num(x.expires) > Date.now())
      .map(x => ({ email: x.email, role: x.role || 'view', expires: num(x.expires) }));
    return { members, invites,
      roles: { cashier: 'Payment link only — can create payment links, cannot change settings, methods, billing or team',
        manager: 'Day-to-day work, no settings/billing/team', view: 'View only' } };
  }

  async function handle(seg, m, B, req, q) {
    const a0 = seg[0], a1 = seg[1] || '';
    /* ---------- public: customer refund + review ---------- */
    if (a0 === 'v13-public') {
      if (a1 === 'refund' && m === 'POST') {
        await throttle(req, 'v13refund', 20);
        const ref = String(B.ref || '').trim();
        const p = ref && await R.hgetall('payment:' + ref);
        if (!p) fail(404, 'Payment not found. Check the payment reference.', 'পেমেন্ট পাওয়া যায়নি। রেফারেন্সটি মিলিয়ে নিন।');
        if (p.status !== 'paid') fail(409, 'Refund can be requested only after a successful payment', 'সফল পেমেন্টের পরই রিফান্ড চাওয়া যাবে');
        const phone = String(B.phone || '').replace(/[^0-9+]/g, '').slice(0, 15);
        if (last10(phone).length < 10) fail(422, 'Enter the mobile number you paid from', 'যে নম্বর থেকে পেমেন্ট করেছেন সেটি দিন');
        const known = [last10(p.sender), last10(p.customerPhone)].filter(x => x.length === 10);
        if (known.length && !known.includes(last10(phone)))
          fail(403, 'This number does not match the payment. Use the number you paid from.', 'নম্বরটি পেমেন্টের সঙ্গে মিলছে না। যে নম্বর থেকে পেমেন্ট করেছেন সেটি দিন।');
        const reason = String(B.reason || '').trim().slice(0, 300);
        if (reason.length < 3) fail(422, 'Write the refund reason', 'রিফান্ডের কারণ লিখুন');
        const existing = await refundsOf(p.uid);
        if (existing.some(r => r.ref === ref && r.status === 'pending'))
          fail(409, 'A refund request for this payment is already pending with the merchant', 'এই পেমেন্টের রিফান্ড অনুরোধ ইতিমধ্যে মার্চেন্টের কাছে pending আছে');
        const id = 'RF' + rand(4).toUpperCase();
        const rec = { id, uid: String(p.uid), ref, amount: num(p.amount), reason, phone,
          name: String(B.name || p.customerName || '').slice(0, 80),
          status: 'pending', note: '', created: Date.now(), decidedAt: '' };
        await R.hset('v13refund:' + id, rec);
        await R.zadd('v13refunds:' + p.uid, rec.created, id);
        await pushNotif(p.uid, 'refund', 'Customer refund request', 'গ্রাহকের রিফান্ড অনুরোধ',
          ref + ' · ৳' + rec.amount + ' · ' + reason.slice(0, 80));
        return { body: { ok: true, id, status: 'pending',
          message: 'Request sent to the merchant. The merchant sends the refund from their own account after approving.' } };
      }
      if (a1 === 'review' && m === 'POST') {
        await throttle(req, 'v13review', 20);
        const ref = String(B.ref || '').trim();
        const p = ref && await R.hgetall('payment:' + ref);
        if (!p) fail(404, 'Payment not found', 'পেমেন্ট পাওয়া যায়নি');
        if (p.status !== 'paid') fail(409, 'Review is available after successful payment', 'সফল পেমেন্টের পর রিভিউ দেওয়া যাবে');
        const rating = Math.round(num(B.rating));
        if (rating < 1 || rating > 5) fail(422, 'Choose a rating from 1 to 5 stars', '১ থেকে ৫ তারার মধ্যে রেটিং বাছুন');
        const claim = await R.set('prem:reviewbyref:' + ref, '1', 'NX');
        if (claim === null) fail(409, 'This payment was already reviewed', 'এই পেমেন্টে ইতিমধ্যে রিভিউ দেওয়া হয়েছে');
        const id = 'RV' + rand(4).toUpperCase();
        const rec = { id, uid: String(p.uid), ref, rating,
          text: String(B.text || '').trim().slice(0, 500),
          name: String(B.name || p.customerName || 'Customer').slice(0, 60),
          created: Date.now() };
        await R.hset('prem:review:' + id, rec);
        await R.zadd('prem:user:' + p.uid + ':reviews', rec.created, id);
        await pushNotif(p.uid, 'review', 'New ' + rating + '-star review', 'নতুন ' + rating + '-তারার রিভিউ',
          rec.text.slice(0, 120) || ref);
        const sum = await reviewsOf(p.uid);
        return { body: { ok: true, review: { rating, text: rec.text, name: rec.name },
          merchantRating: { avg: sum.avg, count: sum.count } } };
      }
      if (a1 === 'merchant' && m === 'GET') { /* summary by payment ref, no uid exposed */
        const ref = String(seg[2] || q.ref || '').trim();
        const p = ref && await R.hgetall('payment:' + ref);
        if (!p) fail(404, 'Payment not found', 'পেমেন্ট পাওয়া যায়নি');
        const us = await R.hgetall('user:' + p.uid) || {};
        const sum = await reviewsOf(p.uid);
        return { body: { merchant: us.businessName || us.name || '', paid: p.status === 'paid',
          amount: num(p.amount), rating: { avg: sum.avg, count: sum.count } } };
      }
      return null;
    }
    if (a0 !== 'v13') return null;
    const uid = needUser(req);
    const us = await R.hgetall('user:' + uid) || {};
    if (a1 === 'overview' && m === 'GET') {
      const invRefs = await R.zrevrange('user:' + uid + ':invoices', 0, 19);
      const invoices = invRefs.length
        ? (await R.hgetallMany(invRefs.map(r => 'invoice:' + r))).filter(x => x && x.deleted !== '1')
            .map(x => ({ ref: x.ref, customer: x.customer || '', total: num(x.total),
              paidAmount: num(x.paidAmount), status: x.status || 'unpaid', created: num(x.created),
              link: FRONTEND_BASE() + '/i/' + x.ref }))
        : [];
      return { body: { version: 'v13', standee: await standeeOf(uid, us),
        refunds: await refundsOf(uid), staff: await staffOf(uid, req),
        goal: await goalOf(uid, us), invoices, reviews: await reviewsOf(uid) } };
    }
    if (a1 === 'standee' && m === 'POST') {
      const saved = { title: String(B.title || '').trim().slice(0, 80),
        subtitle: String(B.subtitle || '').trim().slice(0, 120),
        color: /^#[0-9a-f]{6}$/i.test(B.color || '') ? B.color : '#0d9488',
        size: ['a4', 'a5', 'counter'].includes(B.size) ? B.size : 'a5' };
      await R.hset('user:' + uid, { v13Standee: JSON.stringify(saved) });
      return { body: { ok: true, standee: await standeeOf(uid, { ...us, v13Standee: JSON.stringify(saved) }) } };
    }
    if (a1 === 'goal' && m === 'POST') {
      const monthly = Math.max(0, money(num(B.monthly)));
      const gx = { ...parseJ(us.gxSettings, {}), goalMonthly: monthly };
      await R.hset('user:' + uid, { gxSettings: JSON.stringify(gx) });
      return { body: { ok: true, goal: await goalOf(uid, { ...us, gxSettings: JSON.stringify(gx) }) } };
    }
    if (a1 === 'refund-act' && m === 'POST') {
      const r = await R.hgetall('v13refund:' + String(B.id || '').replace(/[^A-Za-z0-9]/g, ''));
      if (!r || String(r.uid) !== String(uid)) fail(404, 'Refund request not found', 'রিফান্ড অনুরোধ পাওয়া যায়নি');
      if (r.status !== 'pending') fail(409, 'This request was already decided', 'এই অনুরোধের সিদ্ধান্ত আগেই হয়েছে');
      const approve = B.act === 'approve';
      const note = String(B.note || '').slice(0, 300);
      await R.hset('v13refund:' + r.id, { status: approve ? 'approved' : 'rejected', note, decidedAt: Date.now() });
      if (approve) await R.hset('payment:' + r.ref, { refunded: '1',
        refundNote: ('Customer refund approved ৳' + num(r.amount) + (note ? ' · ' + note : '')).slice(0, 300) });
      await audit('v13-refund-' + (approve ? 'approve' : 'reject'), r.ref + ' ৳' + num(r.amount));
      return { body: { ok: true, status: approve ? 'approved' : 'rejected',
        message: approve ? 'Approved. Send ৳' + num(r.amount) + ' back to ' + (r.phone || 'the customer') + ' from your own account.' : 'Rejected.' } };
    }
    if (a1 === 'staff-role' && m === 'POST') {
      const email = String(B.email || '').trim().toLowerCase();
      const role = ['view', 'cashier', 'manager'].includes(B.role) ? B.role : null;
      if (!role) fail(422, 'Role must be cashier, manager or view', 'রোল cashier, manager বা view হতে হবে');
      const tm = await R.hgetall('teammember:' + uid + ':' + email);
      if (!tm) fail(404, 'Team member not found', 'টিম সদস্য পাওয়া যায়নি');
      await R.hset('teammember:' + uid + ':' + email, { role });
      await audit('v13-staff-role', email + ' -> ' + role);
      return { body: { ok: true, staff: await staffOf(uid, req) } };
    }
    if (a1 === 'invoice' && m === 'GET') {
      const ref = String(seg[2] || q.ref || '').replace(/[^A-Za-z0-9-]/g, '');
      const inv = await R.hgetall('invoice:' + ref);
      if (!inv || inv.deleted === '1' || String(inv.uid) !== String(uid))
        fail(404, 'Invoice not found', 'ইনভয়েস পাওয়া যায়নি');
      return { body: { invoice: { ref: inv.ref, customer: inv.customer || '', phone: inv.phone || '',
          email: inv.email || '', address: inv.address || '', items: parseJ(inv.items, []),
          total: num(inv.total), paidAmount: num(inv.paidAmount),
          due: Math.max(0, money(num(inv.total) - num(inv.paidAmount))),
          status: inv.status || 'unpaid', note: inv.note || '', dueDate: inv.dueDate || '',
          created: num(inv.created), link: FRONTEND_BASE() + '/i/' + inv.ref,
          qrSvg: qrSvg(FRONTEND_BASE() + '/i/' + inv.ref) },
        merchant: { name: us.businessName || us.name || '', phone: us.phone || '',
          whatsapp: us.supportWhatsapp || '', email: us.supportEmail || us.supportContact || '',
          logo: us.logo ? '/api/media/' + us.logo : '', color: us.brandColor || '#0d9488' } } };
    }
    return null;
  }
  return { handle, reviewsOf, refundsOf, goalOf };
};
