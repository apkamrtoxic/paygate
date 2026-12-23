'use strict';
// Kryo Pay mobile app API: web data sync + halka manage.
// Auth: user Bearer token (login) OR X-Device-Key (paired SMS device).
// Device key dashboard theke pairing code diye ashe, tai trusted merchant credential.
module.exports = function (ctx) {
  const { R, fail, parseJ, money, needUser, deviceByKey, pubPay, pubInvoice, createPayment, finalize, origin, planState, getGlobal, online, autoMatch, smsStates, pushActivity, userActivity, VERSION } = ctx;
  const serverVersion = VERSION || 'v8';

  async function authMobile(req, write) {
    const dk = req.headers['x-device-key'] || '';
    if (dk) {
      const d = await deviceByKey(dk);
      if (!d) fail(401, 'Invalid device key', 'ডিভাইস key সঠিক নয়');
      return { uid: String(d.uid), device: d, via: 'device' };
    }
    // Bearer user token; needUser team-role niyom o enforce kore
    const uid = needUser(req);
    return { uid: String(uid), device: null, via: 'user' };
  }
  const dayStart = ts => { const d = new Date(ts); d.setHours(0, 0, 0, 0); return d.getTime(); };

  async function sync(req) {
    const a = await authMobile(req, false);
    try { if (autoMatch) await autoMatch(); } catch {} // app refresh মানেই match আবার চলবে — web/app একই status
    const uid = a.uid;
    const us = await R.hgetall('user:' + uid);
    if (!us) fail(401, 'Please log in', 'লগইন করুন');
    const refs = await R.zrevrange('user:' + uid + ':payments', 0, 499);
    const pays = (await R.hgetallMany(refs.map(r => 'payment:' + r))).filter(Boolean);
    const now = Date.now(), today = dayStart(now);
    const ms = new Date(now); ms.setDate(1); ms.setHours(0, 0, 0, 0);
    const paid = pays.filter(p => p.status === 'paid');
    const sum = list => money(list.reduce((s, p) => s + Number(p.amount || 0), 0));
    const invRefs = await R.zrevrange('user:' + uid + ':invoices', 0, 49);
    const invoices = (await R.hgetallMany(invRefs.map(r => 'invoice:' + r)))
      .filter(x => x && x.deleted !== '1').slice(0, 20)
      .map(x => ({ ...pubInvoice(x), link: origin(req) + '/app.html#/invoice/' + x.ref }));
    const shop = await R.hgetall('shop:' + uid);
    const links = [];
    if (shop && shop.slug) links.push({ type: 'shop', label: shop.name || shop.slug, link: origin(req) + '/app.html#/shop/' + shop.slug });
    pays.slice(0, 20).forEach(p => links.push({ type: 'payment', ref: p.ref, amount: Number(p.amount), status: p.status, link: origin(req) + '/app.html#/c/' + p.ref, created: Number(p.created || 0) }));
    const notifs = (await R.lrange('notif:' + uid, 0, 19)).map(x => parseJ(x, null)).filter(Boolean);
    const devIds = await R.smembers('user:' + uid + ':devices');
    const devices = [];
    for (const id of devIds) {
      const d = await R.hgetall('device:' + id); if (!d) continue;
      devices.push({ id: d.id, name: d.name || '', online: !!online(d), lastSeen: Number(d.lastSeen || 0) * 1000, smsPaused: d.smsPaused === '1', created: Number(d.created || 0) });
    }
    const smsIds = await R.lrange('user:' + uid + ':received', 0, 29);
    const smsRecs = (await R.hgetallMany(smsIds.map(i => 'received:' + i))).filter(Boolean);
    const smsSt = smsStates ? await smsStates(uid, smsRecs) : smsRecs.map(() => ({}));
    const smsLog = smsRecs.map((r, i) => ({
      id: r.id, amount: Number(r.amount || 0), sender: r.sender || '', trx: r.trx || '',
      gateway: r.gateway || '', matched: r.matched || '', matchedRef: r.matched || '',
      deviceId: r.deviceId || '', created: Number(r.created || 0),
      state: smsSt[i].state || (r.matched ? 'matched' : 'waiting'),
      reason: smsSt[i].reason || '', reasonBn: smsSt[i].reasonBn || '', reasonEn: smsSt[i].reasonEn || ''
    }));
    const ps = planState(us, await getGlobal());
    return { body: {
      ok: true, syncedAt: now, via: a.via,
      user: { name: us.name || '', email: us.email || '', businessName: us.businessName || us.name || '', phone: us.phone || '' },
      balance: money(Number(us.balance || 0)),
      plan: { name: ps.label, active: !!ps.active, expires: Number(ps.expires || 0) },
      stats: {
        todayPaid: sum(paid.filter(p => Number(p.paidAt || p.created) >= today)),
        todayCount: paid.filter(p => Number(p.paidAt || p.created) >= today).length,
        monthPaid: sum(paid.filter(p => Number(p.paidAt || p.created) >= ms.getTime())),
        monthCount: paid.filter(p => Number(p.paidAt || p.created) >= ms.getTime()).length,
        totalPaid: sum(paid), totalCount: paid.length,
        verifying: pays.filter(p => p.status === 'verifying').length,
        created: pays.filter(p => p.status === 'created').length
      },
      payments: pays.slice(0, 30).map(p => ({ ...pubPay(p), checkoutUrl: origin(req) + '/app.html#/c/' + p.ref })),
      invoices, links,
      notifications: notifs, unread: notifs.filter(n => !n.read).length,
      devices,
      smsSync:{ serverVersion, lastSmsAt: smsLog.length?Number(smsLog[0].created||0):0, paired: !!a.device, devices },
      device: a.device ? { id: a.device.id, name: a.device.name || '', online: true, smsPaused: a.device.smsPaused === '1' } : null,
      activity: userActivity ? await userActivity(uid, 30) : [],
      smsLog
    } };
  }

  async function handle(seg, m, B, req, q) {
    if (seg[0] !== 'mobile') return null;
    const a1 = seg[1] || '';
    if (a1 === 'sync' && m === 'GET') return sync(req);
    if (a1 === 'payment-act' && m === 'POST') {
      const a = await authMobile(req, true);
      const ref = String(B.ref || '').replace(/[^A-Z0-9]/gi, '');
      const p = await R.hgetall('payment:' + ref);
      if (!p || String(p.uid) !== a.uid) fail(404, 'Payment not found', 'পেমেন্ট পাওয়া যায়নি');
      const act = B.act === 'paid' ? 'paid' : B.act === 'failed' ? 'failed' : '';
      if (!act) fail(422, 'Choose approve or reject', 'অনুমোদন বা বাতিল বাছুন');
      if (!['verifying', 'created'].includes(p.status))
        fail(409, 'This payment is already ' + p.status, 'এই পেমেন্ট ইতিমধ্যে ' + p.status);
      const done = await finalize(p.ref, act, 'mobile-' + a.via, '', String(B.note || '').slice(0, 200));
      const p2 = await R.hgetall('payment:' + p.ref) || p;
      return { body: { ok: true, done, payment: { ...pubPay(p2), checkoutUrl: origin(req) + '/app.html#/c/' + p.ref } } };
    }
    if (a1 === 'link' && m === 'POST') {
      const a = await authMobile(req, true);
      const ref = await createPayment(a.uid, B.amount, String(B.note || 'Mobile payment link').slice(0, 200), '', '', { source: 'mobile-app' });
      return { body: { ok: true, ref, amount: money(Number(B.amount)), link: origin(req) + '/app.html#/c/' + ref, checkoutUrl: origin(req) + '/app.html#/c/' + ref } };
    }
    if (a1 === 'heartbeat' && m === 'POST') {
      const a = await authMobile(req, true);
      if (a.device) await R.hset('device:' + a.device.id, { lastSeen: Math.floor(Date.now()/1000), appVersion: String(B.appVersion||'').slice(0,20), queueSize: String(Math.max(0,Number(B.queueSize||0))), lastSmsAt: String(Number(B.lastSmsAt||0)||''), lastError: String(B.lastError||'').slice(0,200) });
      return { body: { ok:true, serverVersion, paired:!!a.device, at:Date.now() } };
    }
    if (a1 === 'sms-test' && m === 'POST') {
      const a = await authMobile(req, true);
      if (a.device) await R.hset('device:' + a.device.id, { lastSeen: Math.floor(Date.now()/1000), lastTestAt: Date.now(), appVersion: String(B.appVersion||'').slice(0,20) });
      if (pushActivity) await pushActivity('sms-test', a.device ? 'Test SMS ping OK from app' : 'Test ping OK but phone NOT paired — SMS will not forward until pairing', a.uid);
      return { body: { ok:true, paired:!!a.device, serverVersion, message: a.device ? 'Test OK: device paired, server reachable' : 'Server reachable but phone is NOT paired. Pair with pairing code or SMS will not forward.', messageBn: a.device ? 'টেস্ট ঠিক আছে: ডিভাইস pair করা, সার্ভার পৌঁছেছে' : 'সার্ভার পৌঁছেছে কিন্তু ফোন pair করা নেই। Pairing code দিয়ে pair করুন, নাহলে SMS যাবে না।' } };
    }
    if (a1 === 'sms-pause' && m === 'POST') {
      const a = await authMobile(req, true);
      let d = a.device;
      if (!d) {
        const id = String(B.deviceId || B.id || '').replace(/\D/g, '');
        d = id ? await R.hgetall('device:' + id) : null;
        if (!d || String(d.uid) !== a.uid) fail(404, 'Device not found', 'ডিভাইস পাওয়া যায়নি');
      }
      const paused = B.paused === true || B.paused === '1' || B.paused === 'true';
      const wasPaused = d.smsPaused === '1';
      await R.hset('device:' + d.id, { smsPaused: paused ? '1' : '' });
      if (pushActivity && wasPaused !== paused) await pushActivity(paused ? 'sms-paused' : 'sms-resumed', (d.name || 'device'), a.uid);
      return { body: { ok: true, deviceId: d.id, smsPaused: paused } };
    }
    if (a1 === 'notifications-read' && m === 'POST') {
      const a = await authMobile(req, true);
      const list = (await R.lrange('notif:' + a.uid, 0, 49)).map(x => parseJ(x, null)).filter(Boolean);
      await R.del('notif:' + a.uid);
      for (const n of list.reverse()) { n.read = '1'; await R.lpush('notif:' + a.uid, JSON.stringify(n)); }
      return { body: { ok: true } };
    }
    fail(404, 'Not found', 'পাওয়া যায়নি');
  }
  return { handle };
};
