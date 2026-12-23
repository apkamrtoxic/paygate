'use strict';
/* Kryo Pay — sixth feature list (no KYC, no voice).
   User: course sell + video unlock, event ticket QR, donation page,
   booking calendar slot payment, COD advance, EMI installments,
   WhatsApp order link, Facebook comment payment-link generator,
   customer wallet/history login, price-drop alert.
   Admin: success stories, demo booking, affiliate contest, flash coupon
   campaign, server region status, training course, live chat widget,
   method request form, plan gift code, yearly wrapped.
   Routes: /api/s6/*, /api/s6-admin/*, /api/s6-public/*. */
const crypto = require('crypto');
module.exports = function (C) {
  const { R, fail, parseJ, money, rand, getGlobal, needUser, needAdmin, audit,
    pushNotif, createPayment, sendEmail, emailProviderSet, sendTelegram, origin, throttle, B7 } = C;
  const sha = v => crypto.createHash('sha256').update(String(v)).digest('hex');
  const num = (v, d) => { const n = Number(v); return isFinite(n) ? n : (d || 0); };
  const str = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 200);
  const emailOk = e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(e || ''));
  const phoneOk = p => String(p || '').replace(/\D/g, '').length >= 10;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let QRGEN = null; try { QRGEN = require('./qrcode-generator'); } catch {}
  function qrSvg(payload) {
    if (!QRGEN) return '';
    try { const qr = QRGEN(0, 'M'); qr.addData(String(payload)); qr.make();
      const n = qr.getModuleCount(), cell = 6, size = n * cell; let rects = '';
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) rects += `<rect x="${c * cell}" y="${r * cell}" width="${cell}" height="${cell}"/>`;
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="180" height="180"><rect width="${size}" height="${size}" fill="#fff"/><g fill="#111">${rects}</g></svg>`;
    } catch { return ''; }
  }
  async function seqId(kind) { return String(await R.incr('seq:s6' + kind)); }
  async function put(kind, uid, fields) {
    const id = await seqId(kind);
    const rec = Object.assign({ id, uid: String(uid || ''), created: Date.now() }, fields);
    await R.hset('s6' + kind + ':' + id, rec);
    if (uid) await R.sadd('s6' + kind + ':user:' + uid, id);
    await R.sadd('s6' + kind + ':all', id);
    return rec;
  }
  async function get(kind, id, uid) {
    const rec = await R.hgetall('s6' + kind + ':' + String(id || '').replace(/\D/g, ''));
    if (!rec || rec.deleted === '1') fail(404, 'Not found', 'পাওয়া যায়নি');
    if (uid !== undefined && String(rec.uid) !== String(uid)) fail(404, 'Not found', 'পাওয়া যায়নি');
    return rec;
  }
  async function list(kind, uid) {
    const ids = uid ? await R.smembers('s6' + kind + ':user:' + uid) : await R.smembers('s6' + kind + ':all');
    return (await R.hgetallMany(ids.map(i => 's6' + kind + ':' + i))).filter(x => x && x.deleted !== '1')
      .sort((a, b) => num(b.created) - num(a.created));
  }
  async function upd(kind, id, fields) { await R.hset('s6' + kind + ':' + id, fields); return get(kind, id); }
  function buyer(B) {
    const name = str(B.buyerName || B.name, 100), email = str(B.buyerEmail || B.email, 120).toLowerCase(),
      phone = str(B.buyerPhone || B.phone, 20);
    if (!name || !emailOk(email) || !phoneOk(phone))
      fail(422, 'Enter your name, valid email and mobile number first', 'আগে নাম, সঠিক ইমেইল ও মোবাইল নম্বর দিন');
    return { name, email, phone };
  }
  async function payFor(req, uid, amount, note, b, tag) {
    amount = money(amount);
    if (!(amount >= 1)) fail(422, 'Amount must be at least ৳1', 'পরিমাণ কমপক্ষে ৳১ হতে হবে');
    const ref = await createPayment(uid, amount, note, '', '', {
      customerName: b.name, customerEmail: b.email, customerPhone: b.phone,
      source: 's6-' + tag, metadata: { s6: tag } });
    await R.hset('payment:' + ref, { s6tag: tag });
    return { ref, checkoutUrl: origin(req) + '/app.html#/c/' + ref };
  }
  async function histAdd(email, entry) {
    if (!emailOk(email)) return;
    const k = 's6hist:' + sha(email.toLowerCase());
    await R.lpush(k, JSON.stringify(Object.assign({ at: Date.now() }, entry)));
    await R.ltrim(k, 0, 199);
  }
  async function notifySeller(uid, title, titleBn, body) {
    await pushNotif(uid, 's6', title, titleBn, body);
    if (sendTelegram) sendTelegram(uid, title + '\n' + body).catch(() => {});
  }
  /* ---------- public views ---------- */
  const pubCourse = (c, full) => ({ id: c.id, uid: c.uid, title: c.title, desc: c.desc || '',
    price: num(c.price), lessons: parseJ(c.lessons, []).map(l => full
      ? { title: l.title, videoUrl: l.videoUrl, duration: l.duration || '' }
      : { title: l.title, duration: l.duration || '', locked: true }),
    lessonCount: parseJ(c.lessons, []).length, students: num(c.students), enabled: c.enabled !== '0' });
  const pubEvent = e => ({ id: e.id, uid: e.uid, title: e.title, desc: e.desc || '', venue: e.venue || '',
    date: e.date || '', price: num(e.price), capacity: num(e.capacity), sold: num(e.sold),
    left: Math.max(0, num(e.capacity) - num(e.sold)), enabled: e.enabled !== '0' });
  const pubDonate = d => ({ id: d.id, uid: d.uid, title: d.title, desc: d.desc || '', goal: num(d.goal),
    raised: money(num(d.raised)), donors: num(d.donors),
    percent: num(d.goal) > 0 ? Math.min(100, Math.round(num(d.raised) / num(d.goal) * 100)) : 0,
    enabled: d.enabled !== '0' });
  const pubService = s => ({ id: s.id, uid: s.uid, name: s.name, desc: s.desc || '', price: num(s.price),
    durationMin: num(s.durationMin, 60), openHour: num(s.openHour, 9), closeHour: num(s.closeHour, 21),
    slotsPerSlot: num(s.slotsPerSlot, 1), enabled: s.enabled !== '0' });
  const pubOrder = o => ({ id: o.id, uid: o.uid, kind: o.kind, itemId: o.itemId || '', title: o.title || '',
    amount: num(o.amount), total: num(o.total), due: num(o.due), qty: num(o.qty, 1),
    status: o.status || 'pending', paymentRef: o.paymentRef || '', buyerName: o.buyerName || '',
    buyerEmail: o.buyerEmail || '', buyerPhone: o.buyerPhone || '', slotDate: o.slotDate || '',
    slotTime: o.slotTime || '', address: o.address || '', created: num(o.created) });

  async function makeOrder(req, uid, kind, itemId, title, amount, b, extra) {
    const accessKey = rand(12);
    const o = await put('order', uid, Object.assign({ kind, itemId: String(itemId || ''), title,
      amount: money(amount), total: money(amount), due: 0, status: 'pending',
      buyerName: b.name, buyerEmail: b.email, buyerPhone: b.phone,
      accessHash: sha(accessKey) }, extra || {}));
    const p = await payFor(req, uid, amount, title, b, kind);
    await R.hset('s6order:' + o.id, { paymentRef: p.ref });
    await R.hset('payment:' + p.ref, { s6orderId: o.id });
    return { orderId: o.id, accessKey, ref: p.ref, checkoutUrl: p.checkoutUrl, amount: money(amount) };
  }
  async function orderByKey(id, key) {
    const o = await get('order', id);
    if (!key || sha(key) !== o.accessHash) fail(403, 'Invalid access key', 'অ্যাক্সেস key সঠিক নয়');
    return o;
  }

  /* ---------- onPaid: unlock / issue / confirm ---------- */
  async function onPaid(p) {
    if (!p) return;
    if (p.customerEmail) await histAdd(p.customerEmail, { type: 'payment', ref: p.ref,
      amount: num(p.amount), title: p.note || 'Payment', status: 'paid', uid: p.uid });
    if (!p.s6orderId) return;
    const o = await R.hgetall('s6order:' + p.s6orderId);
    if (!o || o.status === 'paid' || o.status === 'confirmed') return;
    await R.hset('s6order:' + o.id, { status: o.kind === 'booking' ? 'confirmed' : 'paid', paidAt: Date.now() });
    if (o.kind === 'course') {
      const c = await R.hgetall('s6course:' + o.itemId);
      if (c) await R.hset('s6course:' + o.itemId, { students: String(num(c.students) + 1) });
    } else if (o.kind === 'ticket') {
      const codes = [];
      for (let i = 0; i < Math.max(1, num(o.qty, 1)); i++) {
        const code = 'TKT-' + rand(5).toUpperCase();
        codes.push(code);
        await R.set('s6ticket:' + code, JSON.stringify({ orderId: o.id, eventId: o.itemId, uid: o.uid, used: '' }));
      }
      await R.hset('s6order:' + o.id, { ticketCodes: JSON.stringify(codes) });
      const e = await R.hgetall('s6event:' + o.itemId);
      if (e) await R.hset('s6event:' + o.itemId, { sold: String(num(e.sold) + Math.max(1, num(o.qty, 1))) });
    } else if (o.kind === 'donation') {
      const d = await R.hgetall('s6donate:' + o.itemId);
      if (d) await R.hset('s6donate:' + o.itemId, { raised: String(money(num(d.raised) + num(o.amount))),
        donors: String(num(d.donors) + 1) });
      await R.lpush('s6donors:' + o.itemId, JSON.stringify({ name: o.anonymous === '1' ? 'Anonymous' : o.buyerName,
        amount: num(o.amount), at: Date.now() }));
      await R.ltrim('s6donors:' + o.itemId, 0, 99);
    } else if (o.kind === 'cod') {
      await R.hset('s6order:' + o.id, { status: 'advance_paid' });
    } else if (o.kind === 'emi') {
      const plan = await R.hgetall('s6emi:' + o.itemId);
      if (plan) {
        const sched = parseJ(plan.schedule, []);
        const idx = sched.findIndex(s => s.status !== 'paid');
        if (idx >= 0) { sched[idx].status = 'paid'; sched[idx].paidAt = Date.now(); sched[idx].ref = p.ref; }
        const paidCount = sched.filter(s => s.status === 'paid').length;
        await R.hset('s6emi:' + o.itemId, { schedule: JSON.stringify(sched),
          status: paidCount >= sched.length ? 'completed' : 'active', paidCount: String(paidCount) });
      }
    }
    await notifySeller(o.uid, 'New ' + o.kind + ' payment verified', 'নতুন পেমেন্ট যাচাই হয়েছে',
      (o.title || o.kind) + ' · ৳' + num(o.amount) + ' · ' + o.buyerName + ' (' + o.buyerEmail + ')');
    if (emailProviderSet && emailProviderSet()) {
      sendEmail(o.buyerEmail, 'Payment confirmed: ' + (o.title || o.kind),
        'Hello ' + o.buyerName + ',\n\nYour payment of ৳' + num(o.amount) + ' for "' +
        (o.title || o.kind) + '" is verified.\nRef: ' + p.ref + '\n\nThank you.').catch(() => {});
    }
  }

  async function handle(seg, m, B, req, q) {
    const a0 = seg[0], a1 = seg[1] || '', a2 = seg[2] || '';
    /* ================= USER ================= */
    if (a0 === 's6') {
      const uid = needUser(req);
      /* overview: all my s6 collections */
      if (a1 === 'overview' && m === 'GET') {
        const [courses, events, donates, services, orders, emis, walinks, fblinks, watches] =
          await Promise.all(['course', 'event', 'donate', 'service', 'order', 'emi', 'walink', 'fblink', 'watch']
            .map(k => list(k, uid)));
        return { body: { courses: courses.map(c => pubCourse(c, true)), events: events.map(pubEvent),
          donates: donates.map(pubDonate), services: services.map(pubService),
          orders: orders.map(pubOrder), emis: emis.map(e => pubEmi(e)),
          walinks: walinks.map(pubWa), fblinks: fblinks.map(pubFb), watches: watches.map(pubWatch) } };
      }
      if (a1 === 'courses' && m === 'POST') {
        const lessons = (Array.isArray(B.lessons) ? B.lessons : []).slice(0, 100)
          .map(l => ({ title: str(l.title, 150), videoUrl: str(l.videoUrl, 500), duration: str(l.duration, 30) }))
          .filter(l => l.title && /^https?:\/\//i.test(l.videoUrl));
        if (!str(B.title) || !(num(B.price) >= 1) || !lessons.length)
          fail(422, 'Course title, price and at least one lesson video link are required', 'কোর্সের নাম, দাম ও অন্তত একটি লেসন ভিডিও লিংক লাগবে');
        const c = await put('course', uid, { title: str(B.title, 150), desc: str(B.desc, 1000),
          price: money(B.price), lessons: JSON.stringify(lessons), students: '0', enabled: '1' });
        return { body: { course: pubCourse(c, true), link: origin(req) + '/app.html#/course/' + c.id } };
      }
      if (a1 === 'events' && m === 'POST') {
        if (!str(B.title) || !(num(B.price) >= 1) || !(num(B.capacity) >= 1))
          fail(422, 'Event title, ticket price and capacity are required', 'ইভেন্টের নাম, টিকিটের দাম ও আসন সংখ্যা লাগবে');
        const e = await put('event', uid, { title: str(B.title, 150), desc: str(B.desc, 1000),
          venue: str(B.venue, 200), date: str(B.date, 40), price: money(B.price),
          capacity: String(Math.floor(num(B.capacity))), sold: '0', enabled: '1' });
        return { body: { event: pubEvent(e), link: origin(req) + '/app.html#/event/' + e.id } };
      }
      if (a1 === 'ticket-check' && m === 'POST') { /* seller scans/enters QR code */
        const code = str(B.code, 40).toUpperCase();
        const raw = await R.get('s6ticket:' + code);
        if (!raw) fail(404, 'Ticket not found', 'টিকিট পাওয়া যায়নি');
        const t = parseJ(raw, {});
        if (String(t.uid) !== String(uid)) fail(404, 'Ticket not found', 'টিকিট পাওয়া যায়নি');
        if (t.used) return { body: { ok: false, alreadyUsed: true, usedAt: num(t.used), code } };
        if (B.checkin !== false) await R.set('s6ticket:' + code, JSON.stringify(Object.assign(t, { used: Date.now() })));
        const o = await R.hgetall('s6order:' + t.orderId) || {};
        return { body: { ok: true, checkedIn: B.checkin !== false, code, buyerName: o.buyerName || '', title: o.title || '' } };
      }
      if (a1 === 'donates' && m === 'POST') {
        if (!str(B.title)) fail(422, 'Donation page title is required', 'ডোনেশন পেজের নাম লাগবে');
        const d = await put('donate', uid, { title: str(B.title, 150), desc: str(B.desc, 1000),
          goal: money(Math.max(0, num(B.goal))), raised: '0', donors: '0', enabled: '1' });
        return { body: { donate: pubDonate(d), link: origin(req) + '/app.html#/donate/' + d.id } };
      }
      if (a1 === 'services' && m === 'POST') {
        if (!str(B.name) || !(num(B.price) >= 1)) fail(422, 'Service name and price are required', 'সার্ভিসের নাম ও দাম লাগবে');
        const s = await put('service', uid, { name: str(B.name, 150), desc: str(B.desc, 1000),
          price: money(B.price), durationMin: String(Math.min(480, Math.max(10, Math.floor(num(B.durationMin, 60))))),
          openHour: String(Math.min(23, Math.max(0, Math.floor(num(B.openHour, 9))))),
          closeHour: String(Math.min(24, Math.max(1, Math.floor(num(B.closeHour, 21))))),
          slotsPerSlot: String(Math.min(50, Math.max(1, Math.floor(num(B.slotsPerSlot, 1))))), enabled: '1' });
        return { body: { service: pubService(s), link: origin(req) + '/app.html#/book/' + s.id } };
      }
      if (a1 === 'booking-cancel' && m === 'POST') {
        const o = await get('order', B.id, uid);
        await R.hset('s6order:' + o.id, { status: 'cancelled' });
        return { body: { ok: true, order: pubOrder(await get('order', o.id)) } };
      }
      if (a1 === 'cod' && m === 'POST') { /* seller creates COD advance order link */
        const total = money(B.total), advance = money(B.advance);
        if (!str(B.title) || !(total >= 1) || !(advance >= 1) || advance > total)
          fail(422, 'Product, total and advance (not more than total) are required', 'পণ্য, মোট দাম ও অগ্রিম (মোটের বেশি নয়) লাগবে');
        const accessKey = rand(12);
        const o = await put('order', uid, { kind: 'cod', itemId: '', title: str(B.title, 200),
          amount: advance, total, due: money(total - advance), status: 'awaiting_advance',
          buyerName: str(B.buyerName, 100), buyerEmail: str(B.buyerEmail, 120).toLowerCase(),
          buyerPhone: str(B.buyerPhone, 20), address: str(B.address, 300), accessHash: sha(accessKey) });
        return { body: { order: pubOrder(o), accessKey, link: origin(req) + '/app.html#/cod/' + o.id + '?key=' + accessKey } };
      }
      if (a1 === 'cod-delivered' && m === 'POST') {
        const o = await get('order', B.id, uid);
        if (o.kind !== 'cod') fail(422, 'Not a COD order', 'এটি COD অর্ডার নয়');
        await R.hset('s6order:' + o.id, { status: 'delivered', deliveredAt: Date.now(),
          collected: money(num(B.collected, num(o.due))) });
        return { body: { ok: true, order: pubOrder(await get('order', o.id)) } };
      }
      if (a1 === 'emi' && m === 'POST') {
        const total = money(B.total), months = Math.min(36, Math.max(2, Math.floor(num(B.months, 3))));
        const downPct = Math.min(90, Math.max(0, num(B.downPct, 20)));
        if (!str(B.title) || !(total >= months)) fail(422, 'Product and total amount are required', 'পণ্য ও মোট পরিমাণ লাগবে');
        const down = money(total * downPct / 100);
        const rest = money(total - down), per = money(rest / months);
        const sched = [];
        if (down >= 1) sched.push({ label: 'Down payment', amount: down, dueAt: Date.now(), status: 'due' });
        for (let i = 1; i <= months; i++)
          sched.push({ label: 'Installment ' + i + '/' + months,
            amount: i === months ? money(rest - per * (months - 1)) : per,
            dueAt: Date.now() + i * 30 * 864e5, status: 'due' });
        const accessKey = rand(12);
        const e = await put('emi', uid, { title: str(B.title, 200), total, months: String(months),
          downPct: String(downPct), schedule: JSON.stringify(sched), status: 'active', paidCount: '0',
          buyerName: str(B.buyerName, 100), buyerEmail: str(B.buyerEmail, 120).toLowerCase(),
          buyerPhone: str(B.buyerPhone, 20), accessHash: sha(accessKey) });
        return { body: { emi: pubEmi(e), accessKey, link: origin(req) + '/app.html#/emi/' + e.id + '?key=' + accessKey } };
      }
      if (a1 === 'walinks' && m === 'POST') {
        const wa = str(B.whatsapp, 20).replace(/\D/g, '');
        if (!str(B.title) || wa.length < 10 || !(num(B.amount) >= 1))
          fail(422, 'Title, WhatsApp number and amount are required', 'নাম, WhatsApp নম্বর ও পরিমাণ লাগবে');
        const w = await put('walink', uid, { title: str(B.title, 150), whatsapp: wa,
          amount: money(B.amount), message: str(B.message, 500), clicks: '0', enabled: '1' });
        const page = origin(req) + '/app.html#/waorder/' + w.id;
        const text = encodeURIComponent((w.message || ('I want to order: ' + w.title)) + '\n' + page);
        return { body: { walink: pubWa(w), link: page, whatsappLink: 'https://wa.me/' + wa + '?text=' + text } };
      }
      if (a1 === 'fblinks' && m === 'POST') {
        if (!str(B.keyword) || !str(B.title) || !(num(B.amount) >= 1))
          fail(422, 'Keyword, product and amount are required', 'কীওয়ার্ড, পণ্য ও পরিমাণ লাগবে');
        const f = await put('fblink', uid, { keyword: str(B.keyword, 60), title: str(B.title, 150),
          amount: money(B.amount), replyTemplate: str(B.replyTemplate, 500), clicks: '0', enabled: '1' });
        const page = origin(req) + '/app.html#/fbpay/' + f.id;
        const reply = (f.replyTemplate || 'ধন্যবাদ! অর্ডার করতে এই লিংকে পেমেন্ট করুন: {link}')
          .replace(/\{link\}/g, page).replace(/\{keyword\}/g, f.keyword)
          .replace(/\{title\}/g, f.title).replace(/\{amount\}/g, String(num(f.amount)));
        return { body: { fblink: pubFb(f), link: page, commentReply: reply,
          instruction: 'Facebook post/page-e keu "' + f.keyword + '" comment korle ei reply ta paste korun — payment link shoho jabe.' } };
      }
      if (a1 === 'customer-credit' && m === 'POST') { /* merchant grants customer wallet credit */
        const email = str(B.email, 120).toLowerCase();
        if (!emailOk(email) || !(num(B.amount) !== 0)) fail(422, 'Customer email and amount are required', 'গ্রাহকের ইমেইল ও পরিমাণ লাগবে');
        const bal = await walletAdd(email, money(B.amount), 'merchant:' + uid + ' ' + str(B.note, 100));
        await histAdd(email, { type: 'wallet', amount: money(B.amount), title: 'Wallet credit', status: 'credited', uid });
        return { body: { ok: true, email, balance: bal } };
      }
      if (a1 === 'watches' && m === 'POST') { /* merchant product watch + price update */
        if (B.id) {
          const w = await get('watch', B.id, uid);
          const price = money(B.currentPrice);
          if (!(price >= 1)) fail(422, 'Current price is required', 'বর্তমান দাম লাগবে');
          await R.hset('s6watch:' + w.id, { currentPrice: price });
          let alerted = 0;
          if (price <= num(w.targetPrice)) alerted = await firePriceAlerts(await get('watch', w.id));
          return { body: { watch: pubWatch(await get('watch', w.id)), alerted } };
        }
        if (!str(B.title) || !(num(B.currentPrice) >= 1) || !(num(B.targetPrice) >= 1))
          fail(422, 'Product, current price and target price are required', 'পণ্য, বর্তমান দাম ও টার্গেট দাম লাগবে');
        const w = await put('watch', uid, { title: str(B.title, 200), url: str(B.url, 500),
          currentPrice: money(B.currentPrice), targetPrice: money(B.targetPrice), enabled: '1' });
        return { body: { watch: pubWatch(w), link: origin(req) + '/app.html#/pricealert/' + w.id } };
      }
      if (a1 === 'gift-redeem' && m === 'POST') {
        const code = str(B.code, 40).toUpperCase();
        const g = await R.hgetall('s6gift:' + code);
        if (!g || g.deleted === '1') fail(404, 'Gift code not found', 'গিফট কোড পাওয়া যায়নি');
        if (g.redeemedBy) fail(409, 'Gift code already redeemed', 'গিফট কোড আগেই ব্যবহার হয়েছে');
        if (num(g.expiresAt) && num(g.expiresAt) < Date.now()) fail(410, 'Gift code expired', 'গিফট কোডের মেয়াদ শেষ');
        const us = await R.hgetall('user:' + uid) || {};
        const base = Math.max(Date.now(), num(us.planExpires));
        const expires = base + num(g.days, 30) * 864e5;
        if (B7) { const won = await B7.casHashField('s6gift:' + code, 'redeemedBy', [''], { redeemedBy: String(uid), redeemedAt: Date.now() });
          if (!won) fail(409, 'Gift code already redeemed', 'গিফট কোড আগেই ব্যবহার হয়েছে'); }
        else await R.hset('s6gift:' + code, { redeemedBy: String(uid), redeemedAt: Date.now() });
        await R.hset('user:' + uid, { plan: g.plan, planExpires: String(expires) });
        await audit('gift-redeem', code + ' -> user ' + uid + ' ' + g.plan + ' ' + g.days + 'd');
        return { body: { ok: true, plan: g.plan, days: num(g.days), planExpires: expires } };
      }
      if (a1 === 'wrapped' && m === 'GET') return { body: await wrapped(uid, num(q.year, new Date().getFullYear())) };
      if (a1 === 'delete' && m === 'POST') {
        const kind = str(B.kind, 20);
        if (!['course', 'event', 'donate', 'service', 'walink', 'fblink', 'watch'].includes(kind))
          fail(422, 'Invalid kind', 'ভুল ধরন');
        await get(kind, B.id, uid);
        await R.hset('s6' + kind + ':' + String(B.id).replace(/\D/g, ''), { deleted: '1' });
        return { body: { ok: true } };
      }
      return null;
    }
    /* ================= PUBLIC ================= */
    if (a0 === 's6-public') {
      if (a1 === 'course' && m === 'GET') {
        const c = await get('course', q.id);
        if (c.enabled === '0') fail(404, 'Course not found', 'কোর্স পাওয়া যায়নি');
        return { body: { course: pubCourse(c, false) } };
      }
      if (a1 === 'course-enroll' && m === 'POST') {
        await throttle(req, 's6enroll', 30);
        const c = await get('course', B.id); const b = buyer(B);
        return { body: await makeOrder(req, c.uid, 'course', c.id, 'Course: ' + c.title, c.price, b) };
      }
      if (a1 === 'course-access' && m === 'GET') {
        const o = await orderByKey(q.orderId, q.key);
        if (o.kind !== 'course') fail(422, 'Not a course order', 'কোর্স অর্ডার নয়');
        if (o.status !== 'paid') return { body: { unlocked: false, status: o.status } };
        const c = await get('course', o.itemId);
        return { body: { unlocked: true, course: pubCourse(c, true) } };
      }
      if (a1 === 'event' && m === 'GET') {
        const e = await get('event', q.id);
        return { body: { event: pubEvent(e) } };
      }
      if (a1 === 'event-buy' && m === 'POST') {
        await throttle(req, 's6ticket', 30);
        const e = await get('event', B.id); const b = buyer(B);
        const qty = Math.min(20, Math.max(1, Math.floor(num(B.qty, 1))));
        if (num(e.sold) + qty > num(e.capacity)) fail(409, 'Not enough tickets left', 'যথেষ্ট টিকিট বাকি নেই');
        return { body: await makeOrder(req, e.uid, 'ticket', e.id, 'Ticket: ' + e.title,
          money(num(e.price) * qty), b, { qty: String(qty) }) };
      }
      if (a1 === 'ticket' && m === 'GET') {
        const o = await orderByKey(q.orderId, q.key);
        if (o.status !== 'paid') return { body: { issued: false, status: o.status } };
        const codes = parseJ(o.ticketCodes, []);
        return { body: { issued: true, title: o.title, tickets: codes.map(code =>
          ({ code, qrSvg: qrSvg(code) })) } };
      }
      if (a1 === 'donate' && m === 'GET') {
        const d = await get('donate', q.id);
        const donors = (await R.lrange('s6donors:' + d.id, 0, 19)).map(x => parseJ(x, {}));
        return { body: { donate: pubDonate(d), donors } };
      }
      if (a1 === 'donate-pay' && m === 'POST') {
        await throttle(req, 's6donate', 30);
        const d = await get('donate', B.id);
        const amount = money(B.amount);
        if (!(amount >= 10)) fail(422, 'Minimum donation is ৳10', 'সর্বনিম্ন ডোনেশন ৳১০');
        const b = B.anonymous ? { name: 'Anonymous', email: str(B.email, 120).toLowerCase() || 'anon@donor.local',
          phone: str(B.phone, 20) || '01000000000' } : buyer(B);
        return { body: await makeOrder(req, d.uid, 'donation', d.id, 'Donation: ' + d.title, amount, b,
          { anonymous: B.anonymous ? '1' : '' }) };
      }
      if (a1 === 'service' && m === 'GET') {
        const s = await get('service', q.id);
        const date = str(q.date, 20) || new Date().toISOString().slice(0, 10);
        return { body: { service: pubService(s), date, slots: await slotsFor(s, date) } };
      }
      if (a1 === 'book' && m === 'POST') {
        await throttle(req, 's6book', 30);
        const s = await get('service', B.id); const b = buyer(B);
        const date = str(B.date, 20), time = str(B.time, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time))
          fail(422, 'Choose a date and time slot', 'তারিখ ও সময় বাছুন');
        const slots = await slotsFor(s, date);
        const slot = slots.find(x => x.time === time);
        if (!slot || slot.left < 1) fail(409, 'This slot is full, choose another', 'এই স্লট পূর্ণ, অন্য সময় বাছুন');
        return { body: await makeOrder(req, s.uid, 'booking', s.id, 'Booking: ' + s.name, s.price, b,
          { slotDate: date, slotTime: time }) };
      }
      if (a1 === 'cod' && m === 'GET') {
        const o = await orderByKey(q.id, q.key);
        return { body: { order: pubOrder(o) } };
      }
      if (a1 === 'cod-pay' && m === 'POST') {
        const o = await orderByKey(B.id, B.key);
        if (o.status === 'advance_paid' || o.status === 'delivered')
          return { body: { alreadyPaid: true, order: pubOrder(o) } };
        const b = { name: o.buyerName || str(B.name, 100), email: o.buyerEmail || str(B.email, 120).toLowerCase(),
          phone: o.buyerPhone || str(B.phone, 20) };
        if (!b.name || !emailOk(b.email) || !phoneOk(b.phone)) { const bb = buyer(B); Object.assign(b, bb); }
        const p = await payFor(req, o.uid, o.amount, 'COD advance: ' + o.title, b, 'cod');
        await R.hset('s6order:' + o.id, { paymentRef: p.ref, buyerName: b.name, buyerEmail: b.email, buyerPhone: b.phone });
        await R.hset('payment:' + p.ref, { s6orderId: o.id });
        return { body: { ref: p.ref, checkoutUrl: p.checkoutUrl, advance: num(o.amount), due: num(o.due) } };
      }
      if (a1 === 'emi' && m === 'GET') {
        const e = await get('emi', q.id);
        if (sha(q.key || '') !== e.accessHash) fail(403, 'Invalid access key', 'অ্যাক্সেস key সঠিক নয়');
        return { body: { emi: pubEmi(e) } };
      }
      if (a1 === 'emi-pay' && m === 'POST') {
        const e = await get('emi', B.id);
        if (sha(B.key || '') !== e.accessHash) fail(403, 'Invalid access key', 'অ্যাক্সেস key সঠিক নয়');
        const sched = parseJ(e.schedule, []);
        const next = sched.find(s => s.status !== 'paid');
        if (!next) return { body: { completed: true, emi: pubEmi(e) } };
        const b = { name: e.buyerName || str(B.name, 100), email: e.buyerEmail || str(B.email, 120).toLowerCase(),
          phone: e.buyerPhone || str(B.phone, 20) };
        if (!b.name || !emailOk(b.email) || !phoneOk(b.phone)) { const bb = buyer(B); Object.assign(b, bb); }
        const made = await makeOrder(req, e.uid, 'emi', e.id, 'EMI ' + next.label + ': ' + e.title, next.amount, b);
        return { body: Object.assign(made, { installment: next.label }) };
      }
      if (a1 === 'walink' && m === 'GET') {
        const w = await get('walink', q.id);
        await R.hset('s6walink:' + w.id, { clicks: String(num(w.clicks) + 1) });
        return { body: { walink: pubWa(w) } };
      }
      if (a1 === 'wa-order' && m === 'POST') {
        await throttle(req, 's6wa', 30);
        const w = await get('walink', B.id); const b = buyer(B);
        const made = await makeOrder(req, w.uid, 'waorder', w.id, 'WhatsApp order: ' + w.title, w.amount, b,
          { address: str(B.address, 300) });
        const text = encodeURIComponent('Order: ' + w.title + ' · ৳' + num(w.amount) + '\nName: ' + b.name +
          '\nPhone: ' + b.phone + (B.address ? '\nAddress: ' + str(B.address, 200) : '') + '\nRef: ' + made.ref);
        return { body: Object.assign(made, { whatsappLink: 'https://wa.me/' + w.whatsapp + '?text=' + text }) };
      }
      if (a1 === 'fblink' && m === 'GET') {
        const f = await get('fblink', q.id);
        await R.hset('s6fblink:' + f.id, { clicks: String(num(f.clicks) + 1) });
        return { body: { fblink: pubFb(f) } };
      }
      if (a1 === 'fb-pay' && m === 'POST') {
        await throttle(req, 's6fb', 30);
        const f = await get('fblink', B.id); const b = buyer(B);
        return { body: await makeOrder(req, f.uid, 'fbpay', f.id, 'Facebook order: ' + f.title, f.amount, b,
          { address: str(B.address, 300) }) };
      }
      if (a1 === 'order-status' && m === 'GET') {
        const o = await orderByKey(q.id, q.key);
        return { body: { order: pubOrder(o), paid: ['paid', 'confirmed', 'advance_paid', 'delivered'].includes(o.status) } };
      }
      /* customer wallet/history login */
      if (a1 === 'customer-register' && m === 'POST') {
        await throttle(req, 's6cust', 20);
        const email = str(B.email, 120).toLowerCase(), pass = String(B.password || '');
        if (!emailOk(email) || pass.length < 6) fail(422, 'Valid email and 6+ character password required', 'সঠিক ইমেইল ও ৬+ অক্ষরের পাসওয়ার্ড লাগবে');
        const existing = await R.hgetall('s6cust:' + sha(email));
        if (existing) fail(409, 'Account already exists, log in', 'অ্যাকাউন্ট আছে, লগইন করুন');
        const salt = rand(8);
        await R.hset('s6cust:' + sha(email), { email, name: str(B.name, 100), phone: str(B.phone, 20),
          salt, passHash: sha(salt + ':' + pass), created: Date.now() });
        return { body: { ok: true, token: await custToken(email), email } };
      }
      if (a1 === 'customer-login' && m === 'POST') {
        await throttle(req, 's6cust', 20);
        const email = str(B.email, 120).toLowerCase();
        const c = await R.hgetall('s6cust:' + sha(email));
        if (!c || sha(c.salt + ':' + String(B.password || '')) !== c.passHash)
          fail(401, 'Wrong email or password', 'ইমেইল বা পাসওয়ার্ড ভুল');
        return { body: { ok: true, token: await custToken(email), email, name: c.name || '' } };
      }
      if (a1 === 'customer-history' && m === 'GET') {
        const email = await custAuth(req);
        const hist = (await R.lrange('s6hist:' + sha(email), 0, 99)).map(x => parseJ(x, {}));
        const c = await R.hgetall('s6cust:' + sha(email)) || {};
        return { body: { email, name: c.name || '', phone: c.phone || '',
          balance: await walletOf(email), history: hist,
          totalPaid: money(hist.filter(h => h.type === 'payment').reduce((s, h) => s + num(h.amount), 0)) } };
      }
      if (a1 === 'pricealert' && m === 'GET') {
        const w = await get('watch', q.id);
        return { body: { watch: pubWatch(w) } };
      }
      if (a1 === 'pricealert-subscribe' && m === 'POST') {
        await throttle(req, 's6alert', 30);
        const w = await get('watch', B.id);
        const email = str(B.email, 120).toLowerCase(), phone = str(B.phone, 20);
        if (!emailOk(email) && !phoneOk(phone)) fail(422, 'Enter email or mobile for the alert', 'অ্যালার্টের জন্য ইমেইল বা মোবাইল দিন');
        const target = num(B.targetPrice) >= 1 ? money(B.targetPrice) : num(w.targetPrice);
        await R.lpush('s6alerts:' + w.id, JSON.stringify({ email, phone, target, at: Date.now(), notified: '' }));
        await R.ltrim('s6alerts:' + w.id, 0, 499);
        return { body: { ok: true, target, currentPrice: num(w.currentPrice) } };
      }
      /* admin public content */
      if (a1 === 'stories' && m === 'GET') {
        const rows = await list('story');
        return { body: { stories: rows.filter(s => s.enabled !== '0').map(pubStory) } };
      }
      if (a1 === 'demo-book' && m === 'POST') {
        await throttle(req, 's6demo', 20);
        const b = buyer(B);
        if (!str(B.date, 20)) fail(422, 'Choose a demo date', 'ডেমোর তারিখ বাছুন');
        const d = await put('demo', '', { name: b.name, email: b.email, phone: b.phone,
          business: str(B.business, 150), date: str(B.date, 20), time: str(B.time, 10),
          note: str(B.note, 500), status: 'pending' });
        return { body: { ok: true, id: d.id, message: 'Demo request received. We will contact you.' } };
      }
      if (a1 === 'contest' && m === 'GET') return { body: await contestBoard() };
      if (a1 === 'flash' && m === 'GET') {
        const rows = await list('flash');
        const now = Date.now();
        return { body: { campaigns: rows.filter(f => f.enabled !== '0' && num(f.startsAt) <= now && num(f.endsAt) >= now)
          .map(pubFlash) } };
      }
      if (a1 === 'regions' && m === 'GET') return { body: await regionStatus() };
      if (a1 === 'training' && m === 'GET') {
        const rows = await list('training');
        return { body: { lessons: rows.filter(t => t.enabled !== '0').map(t =>
          ({ id: t.id, title: t.title, desc: t.desc || '', videoUrl: t.videoUrl, category: t.category || '' })) } };
      }
      if (a1 === 'chat-send' && m === 'POST') {
        await throttle(req, 's6chat', 60);
        const session = str(B.session, 60).replace(/[^A-Za-z0-9_-]/g, '') || rand(10);
        const msg = str(B.message, 1000);
        if (!msg) fail(422, 'Message is required', 'বার্তা লাগবে');
        await R.lpush('s6chat:' + session, JSON.stringify({ from: 'visitor', name: str(B.name, 80),
          message: msg, at: Date.now() }));
        await R.ltrim('s6chat:' + session, 0, 99);
        await R.sadd('s6chats:all', session);
        await R.hset('s6chatmeta:' + session, { session, name: str(B.name, 80), email: str(B.email, 120),
          lastAt: Date.now(), unread: '1' });
        return { body: { ok: true, session } };
      }
      if (a1 === 'chat-messages' && m === 'GET') {
        const session = str(q.session, 60).replace(/[^A-Za-z0-9_-]/g, '');
        const msgs = (await R.lrange('s6chat:' + session, 0, 99)).map(x => parseJ(x, {})).reverse();
        return { body: { session, messages: msgs } };
      }
      if (a1 === 'method-request' && m === 'POST') {
        await throttle(req, 's6method', 20);
        if (!str(B.method)) fail(422, 'Method name is required', 'মাধ্যমের নাম লাগবে');
        const r = await put('methodreq', '', { method: str(B.method, 100), details: str(B.details, 1000),
          name: str(B.name, 100), email: str(B.email, 120).toLowerCase(), status: 'pending' });
        return { body: { ok: true, id: r.id } };
      }
      return null;
    }
    /* ================= ADMIN ================= */
    if (a0 === 's6-admin') {
const _aa = needAdmin(req); if (_aa && _aa.role === 'support' && m === 'POST') fail(403, 'Support admins cannot change admin settings. A super admin is required.', 'সাপোর্ট অ্যাডমিন অ্যাডমিন সেটিংস বদলাতে পারবেন না। সুপার অ্যাডমিন লাগবে।');
      if (a1 === 'overview' && m === 'GET') {
        const [stories, demos, flashes, trainings, methodreqs, gifts] = await Promise.all(
          ['story', 'demo', 'flash', 'training', 'methodreq'].map(k => list(k)));
        const giftCodes = await R.smembers('s6gifts:all');
        const giftRows = (await R.hgetallMany(giftCodes.map(c => 's6gift:' + c))).filter(Boolean);
        return { body: { stories: stories.map(pubStory), demos: demos.map(pubDemo),
          flashes: flashes.map(pubFlash), trainings: trainings.map(pubTraining),
          methodRequests: methodreqs.map(pubMethodReq),
          gifts: giftRows.map(g => ({ code: g.code, plan: g.plan, days: num(g.days),
            redeemedBy: g.redeemedBy || '', expiresAt: num(g.expiresAt), created: num(g.created) })),
          contest: await contestBoard(), regions: await regionStatus(),
          chats: await chatList() } };
      }
      if (a1 === 'stories' && m === 'POST') {
        if (!str(B.title)) fail(422, 'Story title is required', 'গল্পের শিরোনাম লাগবে');
        const s = await put('story', '', { title: str(B.title, 200), merchant: str(B.merchant, 150),
          body: str(B.body, 3000), bodyBn: str(B.bodyBn, 3000), result: str(B.result, 300), enabled: '1' });
        return { body: { story: pubStory(s) } };
      }
      if (a1 === 'demo-act' && m === 'POST') {
        await get('demo', B.id);
        const status = ['confirmed', 'cancelled', 'done', 'pending'].includes(B.status) ? B.status : 'pending';
        const d = await upd('demo', String(B.id).replace(/\D/g, ''), { status });
        return { body: { demo: pubDemo(d) } };
      }
      if (a1 === 'contest' && m === 'POST') {
        const g = await getGlobal();
        const contest = { title: str(B.title, 150) || 'Affiliate Contest', prize: str(B.prize, 200),
          startsAt: num(B.startsAt, Date.now()), endsAt: num(B.endsAt, Date.now() + 30 * 864e5),
          enabled: B.enabled === false ? '0' : '1' };
        await R.hset('global:settings', { s6contest: JSON.stringify(contest) });
        await audit('s6-contest', contest.title);
        return { body: { contest: await contestBoard() } };
      }
      if (a1 === 'flash' && m === 'POST') {
        const code = str(B.code, 30).toUpperCase().replace(/[^A-Z0-9_-]/g, '');
        if (!code || !(num(B.pct) > 0)) fail(422, 'Coupon code and percent are required', 'কুপন কোড ও শতকরা হার লাগবে');
        const f = await put('flash', '', { code, pct: String(Math.min(90, num(B.pct))),
          title: str(B.title, 150), startsAt: String(num(B.startsAt, Date.now())),
          endsAt: String(num(B.endsAt, Date.now() + 864e5)), enabled: '1' });
        /* also create a real admin coupon so checkout/billing can use it */
        await R.hset('admincoupon:' + code, { code, type: 'discount', value: String(Math.min(90, num(B.pct))),
          pct: String(Math.min(90, num(B.pct))), used: '0', deleted: '', created: Date.now() });
        await R.sadd('admincoupons', code);
        return { body: { flash: pubFlash(f) } };
      }
      if (a1 === 'regions' && m === 'POST') {
        const regions = (Array.isArray(B.regions) ? B.regions : []).slice(0, 20)
          .map(r => ({ name: str(r.name, 80), status: ['operational', 'degraded', 'down'].includes(r.status) ? r.status : 'operational',
            note: str(r.note, 200) })).filter(r => r.name);
        await R.hset('global:settings', { s6regions: JSON.stringify(regions) });
        return { body: await regionStatus() };
      }
      if (a1 === 'training' && m === 'POST') {
        if (!str(B.title) || !/^https?:\/\//i.test(str(B.videoUrl, 500)))
          fail(422, 'Lesson title and video link are required', 'লেসনের নাম ও ভিডিও লিংক লাগবে');
        const t = await put('training', '', { title: str(B.title, 200), desc: str(B.desc, 1000),
          videoUrl: str(B.videoUrl, 500), category: str(B.category, 80), enabled: '1' });
        return { body: { training: pubTraining(t) } };
      }
      if (a1 === 'chat-reply' && m === 'POST') {
        const session = str(B.session, 60).replace(/[^A-Za-z0-9_-]/g, '');
        if (!session || !str(B.message)) fail(422, 'Session and message are required', 'সেশন ও বার্তা লাগবে');
        await R.lpush('s6chat:' + session, JSON.stringify({ from: 'support', message: str(B.message, 1000), at: Date.now() }));
        await R.hset('s6chatmeta:' + session, { lastAt: Date.now(), unread: '' });
        return { body: { ok: true } };
      }
      if (a1 === 'chats' && m === 'GET') return { body: { chats: await chatList() } };
      if (a1 === 'method-act' && m === 'POST') {
        await get('methodreq', B.id);
        const status = ['approved', 'rejected', 'pending'].includes(B.status) ? B.status : 'pending';
        const r = await upd('methodreq', String(B.id).replace(/\D/g, ''), { status });
        return { body: { methodRequest: pubMethodReq(r) } };
      }
      if (a1 === 'gift' && m === 'POST') {
        const plan = ['starter', 'pro', 'business'].includes(B.plan) ? B.plan : 'pro';
        const days = Math.min(3650, Math.max(1, Math.floor(num(B.days, 30))));
        const count = Math.min(100, Math.max(1, Math.floor(num(B.count, 1))));
        const codes = [];
        for (let i = 0; i < count; i++) {
          const code = 'GIFT-' + rand(5).toUpperCase();
          await R.hset('s6gift:' + code, { code, plan, days: String(days), redeemedBy: '',
            expiresAt: String(num(B.expiresAt, Date.now() + 365 * 864e5)), created: Date.now() });
          await R.sadd('s6gifts:all', code);
          codes.push(code);
        }
        await audit('s6-gift', count + ' x ' + plan + ' ' + days + 'd');
        return { body: { codes, plan, days } };
      }
      if (a1 === 'wrapped' && m === 'GET') {
        if (q.uid) return { body: await wrapped(q.uid, num(q.year, new Date().getFullYear())) };
        const ids = await R.smembers('users:all');
        const users = (await R.hgetallMany(ids.map(i => 'user:' + i))).filter(Boolean);
        const year = num(q.year, new Date().getFullYear());
        const rows = [];
        for (const u of users.slice(0, 200)) {
          const w = await wrapped(u.id, year);
          rows.push({ uid: String(u.id), name: u.businessName || u.name || '', email: u.email || '',
            totalPaid: w.totalPaid, payments: w.payments, bestMonth: w.bestMonth });
        }
        rows.sort((a, b) => b.totalPaid - a.totalPaid);
        return { body: { year, merchants: rows } };
      }
      if (a1 === 'delete' && m === 'POST') {
        const kind = str(B.kind, 20);
        if (!['story', 'flash', 'training'].includes(kind)) fail(422, 'Invalid kind', 'ভুল ধরন');
        await get(kind, B.id);
        await R.hset('s6' + kind + ':' + String(B.id).replace(/\D/g, ''), { deleted: '1' });
        return { body: { ok: true } };
      }
      return null;
    }
    return null;
  }
  const pubEmi = e => ({ id: e.id, uid: e.uid, title: e.title, total: num(e.total),
    months: num(e.months), downPct: num(e.downPct), status: e.status || 'active',
    paidCount: num(e.paidCount), buyerName: e.buyerName || '', buyerEmail: e.buyerEmail || '',
    schedule: parseJ(e.schedule, []),
    paidAmount: money(parseJ(e.schedule, []).filter(s => s.status === 'paid').reduce((s, x) => s + num(x.amount), 0)),
    remaining: money(parseJ(e.schedule, []).filter(s => s.status !== 'paid').reduce((s, x) => s + num(x.amount), 0)) });
  const pubWa = w => ({ id: w.id, uid: w.uid, title: w.title, whatsapp: w.whatsapp,
    amount: num(w.amount), message: w.message || '', clicks: num(w.clicks) });
  const pubFb = f => ({ id: f.id, uid: f.uid, keyword: f.keyword, title: f.title,
    amount: num(f.amount), clicks: num(f.clicks) });
  const pubWatch = w => ({ id: w.id, uid: w.uid, title: w.title, url: w.url || '',
    currentPrice: num(w.currentPrice), targetPrice: num(w.targetPrice) });
  const pubStory = s => ({ id: s.id, title: s.title, merchant: s.merchant || '', body: s.body || '',
    bodyBn: s.bodyBn || '', result: s.result || '', created: num(s.created) });
  const pubDemo = d => ({ id: d.id, name: d.name, email: d.email, phone: d.phone,
    business: d.business || '', date: d.date, time: d.time || '', note: d.note || '',
    status: d.status || 'pending', created: num(d.created) });
  const pubFlash = f => ({ id: f.id, code: f.code, pct: num(f.pct), title: f.title || '',
    startsAt: num(f.startsAt), endsAt: num(f.endsAt),
    live: num(f.startsAt) <= Date.now() && num(f.endsAt) >= Date.now() });
  const pubTraining = t => ({ id: t.id, title: t.title, desc: t.desc || '', videoUrl: t.videoUrl, category: t.category || '' });
  const pubMethodReq = r => ({ id: r.id, method: r.method, details: r.details || '', name: r.name || '',
    email: r.email || '', status: r.status || 'pending', created: num(r.created) });
  async function slotsFor(s, date) {
    const orders = (await list('order', s.uid)).filter(o => o.kind === 'booking' &&
      String(o.itemId) === String(s.id) && o.slotDate === date &&
      ['pending', 'confirmed', 'paid'].includes(o.status));
    const slots = [];
    const dur = Math.max(10, num(s.durationMin, 60));
    for (let mins = num(s.openHour, 9) * 60; mins + dur <= num(s.closeHour, 21) * 60; mins += dur) {
      const time = String(Math.floor(mins / 60)).padStart(2, '0') + ':' + String(mins % 60).padStart(2, '0');
      const booked = orders.filter(o => o.slotTime === time).length;
      slots.push({ time, booked, left: Math.max(0, num(s.slotsPerSlot, 1) - booked) });
    }
    return slots;
  }
  async function walletOf(email) { return money(num(await R.get('s6wallet:' + sha(email.toLowerCase())))); }
  async function walletAdd(email, delta, why) {
    if (B7) return B7.withLock('s6wallet:' + sha(email.toLowerCase()), 10, async () => {
      const bal = money(Math.max(0, (await walletOf(email)) + delta));
      await R.set('s6wallet:' + sha(email.toLowerCase()), String(bal));
      return bal;
    });
    const bal = money(Math.max(0, (await walletOf(email)) + delta));
    await R.set('s6wallet:' + sha(email.toLowerCase()), String(bal));
    return bal;
  }
  async function custToken(email) {
    const token = rand(24);
    await R.set('s6custtok:' + sha(token), email.toLowerCase());
    return token;
  }
  async function custAuth(req) {
    const h = req.headers.authorization || '';
    const token = h.startsWith('Bearer ') ? h.slice(7) : '';
    const email = token ? await R.get('s6custtok:' + sha(token)) : null;
    if (!email) fail(401, 'Customer login required', 'গ্রাহক লগইন লাগবে');
    return email;
  }
  async function firePriceAlerts(w) {
    const subs = (await R.lrange('s6alerts:' + w.id, 0, 499)).map(x => parseJ(x, {}));
    let sent = 0; const kept = [];
    for (const s of subs) {
      if (!s.notified && num(w.currentPrice) <= num(s.target)) {
        s.notified = String(Date.now()); sent++;
        if (s.email && emailProviderSet && emailProviderSet())
          sendEmail(s.email, 'Price drop: ' + w.title,
            '"' + w.title + '" is now ৳' + num(w.currentPrice) + ' (your target ৳' + num(s.target) + ').' +
            (w.url ? '\n' + w.url : '')).catch(() => {});
        await histAdd(s.email, { type: 'price-alert', title: w.title, amount: num(w.currentPrice), status: 'alerted' });
      }
      kept.push(JSON.stringify(s));
    }
    if (sent) {
      await R.del('s6alerts:' + w.id);
      for (const k of kept.reverse()) await R.lpush('s6alerts:' + w.id, k);
      await notifySeller(w.uid, 'Price-drop alerts sent', 'দাম কমার অ্যালার্ট পাঠানো হয়েছে',
        w.title + ' · ৳' + num(w.currentPrice) + ' · ' + sent + ' customer(s)');
    }
    return sent;
  }
  async function contestBoard() {
    const g = await getGlobal();
    const contest = parseJ(g.s6contest, null) || { title: 'Affiliate Contest', prize: '', enabled: '0' };
    const ids = await R.smembers('users:all');
    const users = (await R.hgetallMany(ids.map(i => 'user:' + i))).filter(Boolean);
    const board = users.map(u => ({ name: u.businessName || u.name || '', referrals: num(u.referralCount),
      earnings: money(num(u.referralEarnings)) }))
      .filter(x => x.referrals > 0 || x.earnings > 0)
      .sort((a, b) => b.earnings - a.earnings || b.referrals - a.referrals).slice(0, 20);
    return { contest, leaderboard: board };
  }
  async function regionStatus() {
    const g = await getGlobal();
    let regions = parseJ(g.s6regions, null);
    if (!Array.isArray(regions) || !regions.length)
      regions = [{ name: 'Bangladesh (Dhaka)', status: 'operational', note: '' },
        { name: 'Asia Pacific', status: 'operational', note: '' },
        { name: 'Global / API', status: 'operational', note: '' }];
    const t0 = Date.now();
    let dbOk = true;
    try { await R.get('s6:ping'); } catch { dbOk = false; }
    return { regions, db: { ok: dbOk, ms: Date.now() - t0 }, at: Date.now() };
  }
  async function chatList() {
    const sessions = await R.smembers('s6chats:all');
    const metas = (await R.hgetallMany(sessions.map(s => 's6chatmeta:' + s))).filter(Boolean);
    const out = [];
    for (const mt of metas.sort((a, b) => num(b.lastAt) - num(a.lastAt)).slice(0, 50)) {
      const msgs = (await R.lrange('s6chat:' + mt.session, 0, 49)).map(x => parseJ(x, {})).reverse();
      out.push({ session: mt.session, name: mt.name || '', email: mt.email || '',
        unread: mt.unread === '1', lastAt: num(mt.lastAt), messages: msgs });
    }
    return out;
  }
  async function wrapped(uid, year) {
    const refs = await R.zrange('user:' + uid + ':payments', 0, -1);
    const pays = (await R.hgetallMany(refs.map(r => 'payment:' + r))).filter(Boolean)
      .filter(p => p.status === 'paid');
    const inYear = pays.filter(p => new Date(num(p.paidAt || p.created)).getFullYear() === year);
    const prev = pays.filter(p => new Date(num(p.paidAt || p.created)).getFullYear() === year - 1);
    const sum = arr => money(arr.reduce((s, p) => s + num(p.amount), 0));
    const byMonth = Array(12).fill(0), byMethod = {}, byCustomer = {};
    for (const p of inYear) {
      byMonth[new Date(num(p.paidAt || p.created)).getMonth()] += num(p.amount);
      byMethod[p.method || 'other'] = (byMethod[p.method || 'other'] || 0) + num(p.amount);
      const c = p.customerEmail || p.customerPhone || p.customerName;
      if (c) byCustomer[c] = (byCustomer[c] || 0) + num(p.amount);
    }
    const bestIdx = byMonth.indexOf(Math.max(...byMonth, 0));
    const top = obj => Object.entries(obj).sort((a, b) => b[1] - a[1])[0] || ['', 0];
    const totalPaid = sum(inYear), prevTotal = sum(prev);
    return { uid: String(uid), year, totalPaid, payments: inYear.length,
      avgPayment: inYear.length ? money(totalPaid / inYear.length) : 0,
      byMonth: byMonth.map(money), bestMonth: totalPaid ? bestIdx + 1 : 0,
      bestMonthAmount: money(byMonth[bestIdx] || 0),
      topMethod: top(byMethod)[0], topMethodAmount: money(top(byMethod)[1]),
      topCustomer: top(byCustomer)[0], topCustomerAmount: money(top(byCustomer)[1]),
      prevYearTotal: prevTotal,
      growthPct: prevTotal > 0 ? Math.round((totalPaid - prevTotal) / prevTotal * 100) : null };
  }
  return { handle, onPaid };
};
