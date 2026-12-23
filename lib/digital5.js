'use strict';
/* Kryo Pay — digital product selling + fifth feature list (no KYC, no voice).
   Seller uploads file (base64 <=2.5MB) or external download link; buyer
   enters name/email/phone FIRST, pays via normal checkout, and only after
   payment is verified gets a secure expiring download link (token hashed,
   download-count limit, revoke/resend, delivery log, buyer email if a mail
   provider is configured else link + WhatsApp share; seller notified).
   User: live visitors, flash sale, store credit, first-order discount,
   customer referral, QR standee, monthly statement, bank reconciliation,
   team notes, auto dark schedule. Admin: verified badge, plan comparison
   editor, blog, testimonials, partner logos, public status, cron monitor,
   cache clear, retention editor, admin 2FA force.
   Routes: /api/d5/*, /api/d5-admin/*, /api/d5-public/*. */
const crypto = require('crypto');
module.exports = function (C) {
  const { R, fail, parseJ, money, rand, getGlobal, needUser, needAdmin, audit,
    pushNotif, createPayment, sendEmail, emailProviderSet, sendTelegram,
    origin, throttle, B7 } = C;
  const sha = v => crypto.createHash('sha256').update(String(v)).digest('hex');
  const num = (v, d) => { const n = Number(v); return isFinite(n) ? n : (d || 0); };
  const str = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 200);
  const emailOk = e => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(e || ''));
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  async function userSettings(uid) {
    const us = await R.hgetall('user:' + uid) || {}; const s = parseJ(us.d5settings, {});
    return { firstOrderPct: Math.min(90, Math.max(0, num(s.firstOrderPct))),
      referralPct: Math.min(90, Math.max(0, num(s.referralPct, 5))),
      referralCredit: Math.max(0, num(s.referralCredit, 50)),
      darkStart: s.darkStart === undefined ? 19 : Math.min(23, Math.max(0, Math.floor(num(s.darkStart)))),
      darkEnd: s.darkEnd === undefined ? 7 : Math.min(23, Math.max(0, Math.floor(num(s.darkEnd)))),
      darkAuto: s.darkAuto !== false };
  }
  async function d5global() {
    const g = await getGlobal();
    return { planCompare: parseJ(g.d5planCompare, null),
      retention: Object.assign({ ordersDays: 365, deliveriesDays: 365, logsDays: 180 }, parseJ(g.d5retention, {})),
      force2fa: g.d5force2fa === '1', cacheVersion: num(g.d5cacheVersion, 1) };
  }
  async function cronTouch(name, note) {
    try { await R.hset('d5:cron', { [name]: JSON.stringify({ at: Date.now(), note: str(note, 120) }) }); } catch {}
  }
  const saleLive = p => num(p.salePrice) > 0 && num(p.salePrice) < num(p.price) &&
    (!num(p.saleEndsAt) || num(p.saleEndsAt) > Date.now());
  const effPrice = p => money(saleLive(p) ? num(p.salePrice) : num(p.price));
  const pubDProduct = (p, full) => p && Object.assign({ id: p.id, uid: p.uid, name: p.name || '',
    desc: p.desc || '', price: num(p.price), salePrice: num(p.salePrice) || 0,
    saleEndsAt: num(p.saleEndsAt) || 0, onSale: saleLive(p), effectivePrice: effPrice(p),
    image: p.image ? '/api/media/' + p.image : '', fileName: p.fileName || '',
    hasFile: !!p.fileData, hasLink: !!p.downloadUrl, downloadLimit: num(p.downloadLimit, 5),
    expiryDays: num(p.expiryDays, 30), enabled: p.enabled !== '0', sales: num(p.sales),
    created: num(p.created) }, full ? { downloadUrl: p.downloadUrl || '', licenseNote: p.licenseNote || '' } : {});
  async function loadDProduct(id) {
    const p = await R.hgetall('dproduct:' + String(id || '').replace(/\D/g, ''));
    if (!p || p.deleted === '1') fail(404, 'Digital product not found', 'ডিজিটাল পণ্য পাওয়া যায়নি');
    return p;
  }
  const pubDOrder = o => o && ({ id: o.id, uid: o.uid, productId: o.productId,
    productName: o.productName || '', amount: num(o.amount), baseAmount: num(o.baseAmount),
    discount: num(o.discount), creditUsed: num(o.creditUsed), status: o.status || 'pending',
    paymentRef: o.paymentRef || '', buyerName: o.buyerName || '', buyerEmail: o.buyerEmail || '',
    buyerPhone: o.buyerPhone || '', downloads: num(o.downloads),
    downloadLimit: num(o.downloadLimit, 5), tokenExp: num(o.tokenExp),
    deliveredAt: num(o.deliveredAt), emailSent: o.emailSent === '1',
    revoked: o.revoked === '1', created: num(o.created) });
  async function dlog(uid, entry) {
    try { await R.lpush('dlog:' + uid, JSON.stringify(Object.assign({ at: Date.now() }, entry)));
      await R.ltrim('dlog:' + uid, 0, 199); } catch {}
  }
  async function creditOf(uid, email) {
    return money(num(await R.hget('dcredit:' + uid, sha(String(email).toLowerCase()))));
  }
  async function creditAdd(uid, email, delta, why) {
    let bal;
    if (B7) bal = await B7.adjustHashNumber('dcredit:' + uid, sha(String(email).toLowerCase()), delta, { min: 0 });
    else { bal = money(Math.max(0, (await creditOf(uid, email)) + delta));
      await R.hset('dcredit:' + uid, { [sha(String(email).toLowerCase())]: String(bal) }); }
    await R.lpush('dcreditlog:' + uid, JSON.stringify({ email, delta: money(delta), balance: bal, why: why || '', at: Date.now() }));
    await R.ltrim('dcreditlog:' + uid, 0, 199); return bal;
  }
  async function referralCodeFor(uid, email) {
    const mapKey = 'drefby:' + uid + ':' + sha(String(email).toLowerCase());
    const existing = await R.get(mapKey); if (existing) return existing;
    for (let i = 0; i < 20; i++) {
      const code = 'R' + rand(4).toUpperCase();
      if ((await R.set('drefcode:' + code, JSON.stringify({ uid: String(uid), email: String(email).toLowerCase() }), 'NX')) !== null) {
        await R.set(mapKey, code); return code;
      }
    }
    const code = 'R' + rand(6).toUpperCase();
    await R.set('drefcode:' + code, JSON.stringify({ uid: String(uid), email: String(email).toLowerCase() }));
    await R.set(mapKey, code); return code;
  }
  async function deliver(order, via) {
    const prod = await R.hgetall('dproduct:' + order.productId);
    const token = order._token || rand(24);
    const exp = Date.now() + Math.max(1, num(order.expiryDays, 30)) * 864e5;
    await R.hset('dorder:' + order.id, { status: 'delivered', deliveredAt: Date.now(),
      tokenHash: sha(token), tokenExp: exp, revoked: '' });
    await R.set('dtoken:' + sha(token), String(order.id));
    const link = (order.baseUrl || '') + '/api/d5-public/download?token=' + token;
    let emailSent = false;
    if (emailProviderSet && emailProviderSet()) {
      emailSent = await sendEmail(order.buyerEmail,
        'Your download: ' + (order.productName || 'Digital product'),
        'Hello ' + (order.buyerName || '') + ',\n\nPayment verified. Download your product here:\n' + link +
        '\n\nLink expires: ' + new Date(exp).toISOString().slice(0, 10) +
        ' · Downloads allowed: ' + num(order.downloadLimit, 5) +
        ((prod && prod.licenseNote) ? '\n\n' + prod.licenseNote : '') + '\n\nThank you for your purchase.');
    }
    await R.hset('dorder:' + order.id, { emailSent: emailSent ? '1' : '' });
    await dlog(order.uid, { type: 'delivered', orderId: order.id, product: order.productName,
      buyer: order.buyerEmail, emailSent, via: via || 'paid' });
    await pushNotif(order.uid, 'digital', 'Digital product delivered', 'ডিজিটাল পণ্য ডেলিভারি হয়েছে',
      (order.productName || '') + ' → ' + order.buyerEmail + ' · ৳' + num(order.amount) +
      (emailSent ? ' · email sent' : ' · email not configured, buyer sees link on page'));
    if (sendTelegram) sendTelegram(order.uid, 'Digital sale delivered\n' + (order.productName || '') +
      '\nBuyer: ' + order.buyerName + ' (' + order.buyerEmail + ')\nAmount: ৳' + num(order.amount)).catch(() => {});
    return { token, link, emailSent, tokenExp: exp };
  }
  async function onPaid(p) {
    if (!p || !p.digitalOrderId) return;
    const order = await R.hgetall('dorder:' + p.digitalOrderId);
    if (!order || order.status === 'delivered') return;
    order._token = p.digitalToken || '';
    const prod = await R.hgetall('dproduct:' + order.productId) || {};
    await R.hset('dproduct:' + order.productId, { sales: String(num(prod.sales) + 1) });
    if (num(order.creditUsed) > 0) await creditAdd(order.uid, order.buyerEmail, -num(order.creditUsed), 'used order ' + order.id);
    if (order.referralCode) {
      const ref = parseJ(await R.get('drefcode:' + order.referralCode), null);
      if (ref && String(ref.uid) === String(order.uid) && ref.email !== order.buyerEmail) {
        const s = await userSettings(order.uid);
        if (s.referralCredit > 0) await creditAdd(order.uid, ref.email, s.referralCredit, 'referral reward order ' + order.id);
      }
    }
    await referralCodeFor(order.uid, order.buyerEmail);
    await deliver(order, 'paid');
  }
  async function sellerPayments(uid) {
    const refs = await R.zrange('user:' + uid + ':payments', 0, -1);
    return (await R.hgetallMany(refs.map(r => 'payment:' + r))).filter(Boolean);
  }
  async function visitorsOf(key) {
    const raw = await R.hgetall('d5:visitors:' + key) || {};
    const cut = Date.now() - 120000; let n = 0;
    for (const k of Object.keys(raw)) if (num(raw[k]) >= cut) n++;
    return n;
  }
  async function handle(seg, m, B, req, q) {
    const a0 = seg[0], a1 = seg[1] || '';
    if (a0 === 'd5-public') {
      if (a1 === 'store' && m === 'GET') {
        const slug = str(q.slug, 60).toLowerCase();
        const uid = await R.get('shopslug:' + slug);
        const shop = uid ? await R.hgetall('shop:' + uid) : null;
        if (!shop || shop.enabled === '0') fail(404, 'Shop not found', 'দোকান পাওয়া যায়নি');
        const us = await R.hgetall('user:' + uid) || {};
        const ids = await R.smembers('user:' + uid + ':dproducts');
        const products = (await R.hgetallMany(ids.map(i => 'dproduct:' + i)))
          .filter(x => x && x.deleted !== '1' && x.enabled !== '0').map(x => pubDProduct(x));
        return { body: { shop: { slug: shop.slug, name: shop.name || '', desc: shop.desc || '',
          merchant: us.businessName || us.name || '', verified: us.verifiedBadge === '1',
          supportWhatsapp: us.supportWhatsapp || '' }, products,
          visitors: await visitorsOf('shop:' + slug) } };
      }
      if (a1 === 'product' && m === 'GET') {
        const p = await loadDProduct(q.id);
        if (p.enabled === '0') fail(404, 'Digital product not found', 'ডিজিটাল পণ্য পাওয়া যায়নি');
        const us = await R.hgetall('user:' + p.uid) || {};
        return { body: { product: pubDProduct(p), merchant: us.businessName || us.name || '',
          verified: us.verifiedBadge === '1', supportWhatsapp: us.supportWhatsapp || '' } };
      }
      if (a1 === 'visit' && m === 'POST') {
        const key = str(B.key || ('shop:' + str(B.slug, 60).toLowerCase()), 80).replace(/[^A-Za-z0-9:_-]/g, '');
        const vid = str(B.visitorId, 40).replace(/[^A-Za-z0-9_-]/g, '') || rand(6);
        await R.hset('d5:visitors:' + key, { [vid]: String(Date.now()) });
        return { body: { ok: true, visitors: await visitorsOf(key) } };
      }
      if (a1 === 'credit-code' && m === 'POST') {
        if (throttle) await throttle(req, 'dcreditcode', 10);
        const prod2 = await loadDProduct(B.productId); const uid2 = String(prod2.uid);
        const em = str(B.buyerEmail || B.email, 100).toLowerCase();
        if (!emailOk(em)) fail(422, 'Enter a valid email', 'সঠিক ইমেইল দিন');
        if (!(emailProviderSet && emailProviderSet())) return { body: { ok: false, emailConfigured: false, message: 'Email is not configured on this site. Use the phone number or access key from your previous order at this shop as proof.', message_bn: 'এই সাইটে ইমেইল সেট নেই। প্রমাণ হিসেবে এই দোকানে আগের অর্ডারের ফোন নম্বর বা অ্যাক্সেস key দিন।' } };
        const code = String(crypto.randomInt(100000, 1000000));
        await R.set('dcreditcode:' + uid2 + ':' + sha(em), sha(code), 'EX', 600);
        const sent = await sendEmail(em, 'Your store credit code', 'Your store credit code is ' + code + ' (valid 10 minutes).');
        return { body: { ok: true, emailConfigured: true, emailSent: !!sent, message: 'Code sent to your email (valid 10 minutes).', message_bn: 'কোড আপনার ইমেইলে পাঠানো হয়েছে (মেয়াদ ১০ মিনিট)।' } };
      }
      if (a1 === 'order' && m === 'POST') {
        if (throttle) await throttle(req, 'dorder', 30);
        const prod = await loadDProduct(B.productId);
        if (prod.enabled === '0') fail(404, 'Digital product not found', 'ডিজিটাল পণ্য পাওয়া যায়নি');
        const buyerName = str(B.buyerName || B.name, 100);
        const buyerEmail = str(B.buyerEmail || B.email, 100).toLowerCase();
        const buyerPhone = str(B.buyerPhone || B.phone, 15).replace(/[^0-9+]/g, '');
        if (!buyerName) fail(422, 'Enter your name first', 'আগে আপনার নাম দিন');
        if (!emailOk(buyerEmail)) fail(422, 'Enter a valid email — the download link is sent there', 'সঠিক ইমেইল দিন — ডাউনলোড লিংক সেখানে যাবে');
        if (buyerPhone.replace(/\D/g, '').length < 11) fail(422, 'Enter your mobile number', 'আপনার মোবাইল নম্বর দিন');
        const uid = String(prod.uid); const s = await userSettings(uid);
        const base = effPrice(prod);
        const prevIds = await R.zrange('user:' + uid + ':dorders', 0, -1);
        const prev = (await R.hgetallMany(prevIds.map(i => 'dorder:' + i))).filter(Boolean);
        const isFirst = !prev.some(o => o.buyerEmail === buyerEmail && ['paid', 'delivered'].includes(o.status));
        const firstDiscount = isFirst && s.firstOrderPct > 0 ? money(base * s.firstOrderPct / 100) : 0;
        const refCode = str(B.referralCode, 20).toUpperCase(); let refDiscount = 0;
        if (refCode) {
          const ref = parseJ(await R.get('drefcode:' + refCode), null);
          if (!ref || String(ref.uid) !== uid) fail(422, 'Referral code is not valid for this shop', 'এই দোকানের জন্য রেফারেল কোড সঠিক নয়');
          if (ref.email === buyerEmail) fail(422, 'You cannot use your own referral code', 'নিজের রেফারেল কোড ব্যবহার করা যাবে না');
          refDiscount = money(base * s.referralPct / 100);
        }
        const discount = money(firstDiscount + refDiscount);
        let total = money(Math.max(1, base - discount)); let creditUsed = 0;
        if (B.useCredit) {
          // ownership proof: emailed 6-digit code, OR previous paid order access key,
          // OR phone matching a previous paid order for this email at this shop.
          let proven = false;
          const codeIn = String(B.creditCode || '').replace(/\D/g, '');
          if (codeIn) { const saved = await R.get('dcreditcode:' + uid + ':' + sha(buyerEmail));
            if (saved && saved === sha(codeIn)) { proven = true; await R.del('dcreditcode:' + uid + ':' + sha(buyerEmail)); } }
          if (!proven && B.creditProof) proven = prev.some(o => o.buyerEmail === buyerEmail && ['paid','delivered'].includes(o.status) && o.accessHash === sha(String(B.creditProof)));
          if (!proven) proven = prev.some(o => o.buyerEmail === buyerEmail && ['paid','delivered'].includes(o.status) && String(o.buyerPhone||'').replace(/\D/g,'').slice(-10) === buyerPhone.replace(/\D/g,'').slice(-10) && buyerPhone.replace(/\D/g,'').length >= 10);
          if (!proven) { const gp = await R.hget('dcreditphone:' + uid, sha(buyerEmail)); if (gp && buyerPhone.replace(/\D/g,'').slice(-10) === gp) proven = true; }
          if (!proven) fail(403, 'Store credit needs ownership proof: request the email code (credit-code) or use the phone/access key from your previous order at this shop.', 'স্টোর ক্রেডিট ব্যবহারে মালিকানার প্রমাণ লাগবে: ইমেইল কোড নিন অথবা এই দোকানে আগের অর্ডারের ফোন/অ্যাক্সেস key দিন।');
          const reserved = prev.filter(o => o.buyerEmail === buyerEmail && o.status === 'pending').reduce((a, o) => a + num(o.creditUsed), 0);
          creditUsed = money(Math.min(Math.max(0, await creditOf(uid, buyerEmail) - reserved), Math.max(0, total - 1)));
          total = money(total - creditUsed);
        }
        const oid = String(await R.incr('seq:dorder'));
        const token = rand(24), accessKey = rand(12);
        await R.hset('dorder:' + oid, { id: oid, uid, productId: String(prod.id),
          productName: prod.name, amount: total, baseAmount: base, discount, creditUsed,
          firstDiscount, refDiscount, referralCode: refCode, buyerName, buyerEmail, buyerPhone,
          status: 'pending', paymentRef: '', tokenHash: sha(token), accessHash: sha(accessKey),
          downloads: 0, downloadLimit: num(prod.downloadLimit, 5),
          expiryDays: num(prod.expiryDays, 30), tokenExp: 0, deliveredAt: 0, emailSent: '',
          revoked: '', baseUrl: origin(req), created: Date.now() });
        await R.zadd('user:' + uid + ':dorders', Date.now(), oid);
        await R.set('dtoken:' + sha(token), oid);
        const ref = await createPayment(uid, total, 'Digital: ' + prod.name, '', '',
          { purpose: 'digital', productId: String(prod.id), customerName: buyerName,
            customerPhone: buyerPhone, customerEmail: buyerEmail, source: 'digital-order',
            metadata: { digitalOrderId: oid } });
        await R.hset('payment:' + ref, { digitalOrderId: oid, digitalToken: token });
        await R.hset('dorder:' + oid, { paymentRef: ref });
        await dlog(uid, { type: 'order-created', orderId: oid, product: prod.name, buyer: buyerEmail, amount: total });
        return { body: { ok: true, orderId: oid, accessKey, ref, amount: total, baseAmount: base,
          discount, creditUsed, firstOrder: isFirst,
          checkoutUrl: origin(req) + '/app.html#/c/' + ref,
          deliveryUrl: origin(req) + '/app.html#/delivery/' + oid + '?key=' + accessKey } };
      }
      if (a1 === 'order-status' && m === 'GET') {
        const o = await R.hgetall('dorder:' + String(q.id || '').replace(/\D/g, ''));
        if (!o) fail(404, 'Order not found', 'অর্ডার পাওয়া যায়নি');
        if (!q.key || sha(q.key) !== o.accessHash) fail(403, 'Wrong access key', 'অ্যাক্সেস key সঠিক নয়');
        const pay = o.paymentRef ? await R.hgetall('payment:' + o.paymentRef) : null;
        if (pay && pay.status === 'paid' && o.status !== 'delivered' && o.revoked !== '1') await onPaid(pay);
        const o2 = await R.hgetall('dorder:' + o.id) || o;
        const pay2 = o2.paymentRef ? await R.hgetall('payment:' + o2.paymentRef) : null;
        const delivered = o2.status === 'delivered' && o2.revoked !== '1';
        const link = delivered && pay2 && pay2.digitalToken
          ? (o2.baseUrl || origin(req)) + '/api/d5-public/download?token=' + pay2.digitalToken : '';
        return { body: { order: pubDOrder(o2), paymentStatus: pay2 ? pay2.status : '',
          delivered, downloadUrl: link, emailSent: o2.emailSent === '1',
          emailConfigured: !!(emailProviderSet && emailProviderSet()),
          whatsappShare: link ? 'https://wa.me/' + String(o2.buyerPhone).replace(/\D/g, '') +
            '?text=' + encodeURIComponent('Your download: ' + o2.productName + '\n' + link) : '',
          referralCode: delivered ? await referralCodeFor(o2.uid, o2.buyerEmail) : '' } };
      }
      if (a1 === 'download' && m === 'GET') {
        const token = str(q.token, 80);
        const oid = token && await R.get('dtoken:' + sha(token));
        const o = oid && await R.hgetall('dorder:' + oid);
        if (!o || o.tokenHash !== sha(token)) fail(404, 'Download link not found', 'ডাউনলোড লিংক পাওয়া যায়নি');
        if (o.revoked === '1') fail(410, 'This download link was revoked by the seller', 'বিক্রেতা এই ডাউনলোড লিংক বাতিল করেছেন');
        if (o.status !== 'delivered') fail(403, 'Payment is not verified yet — download unlocks after verification', 'পেমেন্ট এখনো যাচাই হয়নি — যাচাইয়ের পর ডাউনলোড খুলবে');
        if (num(o.tokenExp) && num(o.tokenExp) < Date.now()) fail(410, 'Download link expired. Ask the seller to resend.', 'ডাউনলোড লিংকের মেয়াদ শেষ। বিক্রেতাকে আবার পাঠাতে বলুন।');
        if (num(o.downloads) >= num(o.downloadLimit, 5)) fail(410, 'Download limit reached. Ask the seller to resend.', 'ডাউনলোডের সীমা শেষ। বিক্রেতাকে আবার পাঠাতে বলুন।');
        const prod = await R.hgetall('dproduct:' + o.productId);
        if (!prod) fail(404, 'Product not found', 'পণ্য পাওয়া যায়নি');
        await R.hset('dorder:' + o.id, { downloads: String(num(o.downloads) + 1) });
        await dlog(o.uid, { type: 'download', orderId: o.id, product: o.productName, buyer: o.buyerEmail, count: num(o.downloads) + 1 });
        if (prod.fileData) return { raw: Buffer.from(prod.fileData, 'base64'),
          type: /^(application\/(pdf|zip|octet-stream)|image\/(png|jpeg|webp|gif)|audio\/|video\/|text\/plain)/.test(prod.fileType || '') ? prod.fileType : 'application/octet-stream',
          filename: (prod.fileName || 'download').replace(/[^\w.\- ]/g, '_') };
        if (prod.downloadUrl) return { raw: '<!doctype html><meta charset="utf-8"><title>Download</title>' +
          '<meta http-equiv="refresh" content="0;url=' + esc(prod.downloadUrl) + '">' +
          '<p>Your download is starting… <a href="' + esc(prod.downloadUrl) + '">Click here if it does not start</a></p>',
          type: 'text/html; charset=utf-8' };
        fail(404, 'No file attached to this product', 'এই পণ্যে কোনো ফাইল নেই');
      }
      if (a1 === 'content' && m === 'GET') {
        const g = await d5global();
        return { body: { planCompare: g.planCompare, cacheVersion: g.cacheVersion,
          blog: (await R.lrange('d5:blog', 0, 49)).map(x => parseJ(x, null)).filter(x => x && x.published !== false),
          testimonials: (await R.lrange('d5:testimonials', 0, 49)).map(x => parseJ(x, null)).filter(Boolean),
          partners: (await R.lrange('d5:partners', 0, 49)).map(x => parseJ(x, null)).filter(Boolean) } };
      }
      if (a1 === 'status' && m === 'GET') {
        const g = await getGlobal();
        let db = true; try { await R.get('d5:ping'); } catch { db = false; }
        return { body: { site: g.siteName || 'Kryo Pay', ok: db && g.maintenance !== '1',
          components: [{ name: 'Website', status: 'operational' },
            { name: 'Payment API', status: db ? 'operational' : 'down' },
            { name: 'Checkout', status: g.maintenance === '1' ? 'maintenance' : 'operational' },
            { name: 'Digital delivery', status: 'operational' }],
          incidents: (await R.lrange('d5:incidents', 0, 19)).map(x => parseJ(x, null)).filter(Boolean),
          at: Date.now() } };
      }
      if (a1 === 'qr' && m === 'GET') {
        let QRGEN = null; try { QRGEN = require('./qrcode-generator'); } catch {}
        if (!QRGEN) fail(500, 'QR not available', 'QR পাওয়া যাচ্ছে না');
        const qr = QRGEN(0, 'M'); qr.addData(str(q.text, 500)); qr.make();
        const n = qr.getModuleCount(), cell = 8, quiet = 2, size = (n + quiet * 2) * cell; let d = '';
        for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c))
          d += 'M' + (c + quiet) * cell + ' ' + (r + quiet) * cell + 'h' + cell + 'v' + cell + 'h-' + cell + 'z';
        return { raw: '<svg xmlns="http://www.w3.org/2000/svg" width="' + size + '" height="' + size +
          '" viewBox="0 0 ' + size + ' ' + size + '"><rect width="100%" height="100%" fill="#fff"/><path d="' + d + '" fill="#111"/></svg>',
          type: 'image/svg+xml' };
      }
    }
    if (a0 === 'd5') {
      const uid = String(needUser(req));
      if (a1 === 'products' && m === 'GET') {
        const ids = await R.smembers('user:' + uid + ':dproducts');
        const products = (await R.hgetallMany(ids.map(i => 'dproduct:' + i)))
          .filter(x => x && x.deleted !== '1').map(x => pubDProduct(x, true));
        const shop = await R.hgetall('shop:' + uid);
        return { body: { products, shopSlug: shop ? shop.slug : '',
          storeLink: shop && shop.slug ? origin(req) + '/app.html#/dshop/' + shop.slug : '',
          settings: await userSettings(uid),
          visitors: shop && shop.slug ? await visitorsOf('shop:' + shop.slug) : 0 } };
      }
      if (a1 === 'products' && m === 'POST') {
        const name = str(B.name, 120), price = money(num(B.price));
        if (!name) fail(422, 'Enter product name', 'পণ্যের নাম দিন');
        if (!isFinite(price) || price < 1 || price > 500000) fail(422, 'Price must be ৳1-500,000', 'দাম ৳১-৫,০০,০০০ হতে হবে');
        let id = String(B.id || '').replace(/\D/g, ''), cur = null;
        if (id) { cur = await R.hgetall('dproduct:' + id);
          if (!cur || String(cur.uid) !== uid) fail(404, 'Product not found', 'পণ্য পাওয়া যায়নি'); }
        else id = String(await R.incr('seq:dproduct'));
        let fileData = cur ? cur.fileData || '' : '', fileName = cur ? cur.fileName || '' : '',
            fileType = cur ? cur.fileType || '' : '';
        if (B.fileData) {
          const mm = /^data:([^;,]+);base64,([A-Za-z0-9+/=]+)$/.exec(String(B.fileData));
          if (!mm) fail(422, 'File upload format is not valid', 'ফাইল আপলোডের ফরম্যাট সঠিক নয়');
          if (mm[2].length > 3500000) fail(413, 'File too large (max ~2.5 MB). For bigger files, paste a Drive/download link instead.', 'ফাইল খুব বড় (সর্বোচ্চ ~২.৫ MB)। বড় ফাইলের জন্য Drive/ডাউনলোড লিংক দিন।');
          fileType = mm[1]; fileData = mm[2]; fileName = str(B.fileName, 120) || 'download';
        }
        if (B.delFile) { fileData = ''; fileName = ''; fileType = ''; }
        const downloadUrl = str(B.downloadUrl, 500);
        if (downloadUrl && !/^https?:\/\//i.test(downloadUrl)) fail(422, 'Download link must start with https://', 'ডাউনলোড লিংক https:// দিয়ে শুরু হতে হবে');
        if (!fileData && !downloadUrl) fail(422, 'Upload the product file or paste a download link', 'পণ্যের ফাইল আপলোড করুন অথবা ডাউনলোড লিংক দিন');
        let image = cur ? cur.image || '' : '';
        if (B.image) {
          const mm = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(B.image));
          if (!mm || mm[2].length > 2.6e6) fail(422, 'Cover image must be PNG/JPG/WEBP up to 1.8 MB', 'কভার ছবি PNG/JPG/WEBP, সর্বোচ্চ ১.৮ MB');
          image = rand(8); await R.hset('media:' + image, { type: mm[1], data: mm[2] });
        }
        const salePrice = money(num(B.salePrice));
        const prod = { id, uid, name, desc: str(B.desc, 1000), price,
          salePrice: salePrice > 0 && salePrice < price ? salePrice : '',
          saleEndsAt: num(B.saleEndsAt) || '', image, fileName, fileType, fileData,
          downloadUrl, licenseNote: str(B.licenseNote, 500),
          downloadLimit: Math.min(100, Math.max(1, Math.floor(num(B.downloadLimit, 5)))),
          expiryDays: Math.min(3650, Math.max(1, Math.floor(num(B.expiryDays, 30)))),
          enabled: (B.enabled === false || B.enabled === '0') ? '0' : '1', deleted: '',
          sales: cur ? cur.sales || 0 : 0, created: (cur && cur.created) || Date.now(), updated: Date.now() };
        await R.hset('dproduct:' + id, prod); await R.sadd('user:' + uid + ':dproducts', id);
        return { body: { ok: true, product: pubDProduct(prod, true),
          productLink: origin(req) + '/app.html#/dproduct/' + id } };
      }
      if (a1 === 'products' && seg[2] === 'delete' && m === 'POST') {
        const p = await loadDProduct(B.id);
        if (String(p.uid) !== uid) fail(404, 'Product not found', 'পণ্য পাওয়া যায়নি');
        await R.hset('dproduct:' + p.id, { deleted: '1', enabled: '0', fileData: '' });
        await R.srem('user:' + uid + ':dproducts', p.id);
        return { body: { ok: true } };
      }
      if (a1 === 'orders' && m === 'GET') {
        const ids = await R.zrevrange('user:' + uid + ':dorders', 0, 199);
        const orders = (await R.hgetallMany(ids.map(i => 'dorder:' + i))).filter(Boolean);
        return { body: { orders: orders.map(pubDOrder),
          deliveryLog: (await R.lrange('dlog:' + uid, 0, 49)).map(x => parseJ(x, null)).filter(Boolean) } };
      }
      if (a1 === 'orders' && seg[2] === 'resend' && m === 'POST') {
        const o = await R.hgetall('dorder:' + String(B.id || '').replace(/\D/g, ''));
        if (!o || String(o.uid) !== uid) fail(404, 'Order not found', 'অর্ডার পাওয়া যায়নি');
        const pay = o.paymentRef ? await R.hgetall('payment:' + o.paymentRef) : null;
        if (!pay || pay.status !== 'paid') fail(409, 'Payment is not verified yet', 'পেমেন্ট এখনো যাচাই হয়নি');
        o._token = B.rotate ? rand(24) : (pay.digitalToken || rand(24));
        if (B.rotate || !pay.digitalToken) await R.hset('payment:' + pay.ref, { digitalToken: o._token });
        await R.hset('dorder:' + o.id, { downloads: '0', revoked: '' });
        const r = await deliver(o, 'resend');
        return { body: { ok: true, downloadUrl: r.link, emailSent: r.emailSent,
          whatsappShare: 'https://wa.me/' + String(o.buyerPhone).replace(/\D/g, '') +
            '?text=' + encodeURIComponent('Your download: ' + o.productName + '\n' + r.link) } };
      }
      if (a1 === 'orders' && seg[2] === 'revoke' && m === 'POST') {
        const o = await R.hgetall('dorder:' + String(B.id || '').replace(/\D/g, ''));
        if (!o || String(o.uid) !== uid) fail(404, 'Order not found', 'অর্ডার পাওয়া যায়নি');
        await R.hset('dorder:' + o.id, { revoked: '1', status: 'revoked' });
        await dlog(uid, { type: 'revoked', orderId: o.id, buyer: o.buyerEmail });
        return { body: { ok: true } };
      }
      if (a1 === 'settings' && m === 'POST') {
        const cur = await userSettings(uid);
        const next = { firstOrderPct: B.firstOrderPct === undefined ? cur.firstOrderPct : Math.min(90, Math.max(0, num(B.firstOrderPct))),
          referralPct: B.referralPct === undefined ? cur.referralPct : Math.min(90, Math.max(0, num(B.referralPct))),
          referralCredit: B.referralCredit === undefined ? cur.referralCredit : Math.max(0, num(B.referralCredit)),
          darkStart: B.darkStart === undefined ? cur.darkStart : Math.min(23, Math.max(0, Math.floor(num(B.darkStart)))),
          darkEnd: B.darkEnd === undefined ? cur.darkEnd : Math.min(23, Math.max(0, Math.floor(num(B.darkEnd)))),
          darkAuto: B.darkAuto === undefined ? cur.darkAuto : !!B.darkAuto };
        await R.hset('user:' + uid, { d5settings: JSON.stringify(next) });
        return { body: { ok: true, settings: next } };
      }
      if (a1 === 'credit' && m === 'GET') {
        const all = await R.hgetall('dcredit:' + uid) || {};
        return { body: { customers: Object.keys(all).length,
          totalOutstanding: money(Object.values(all).reduce((a, v) => a + num(v), 0)),
          log: (await R.lrange('dcreditlog:' + uid, 0, 49)).map(x => parseJ(x, null)).filter(Boolean) } };
      }
      if (a1 === 'credit' && m === 'POST') {
        const email = str(B.email, 100).toLowerCase();
        if (!emailOk(email)) fail(422, 'Enter customer email', 'গ্রাহকের ইমেইল দিন');
        if (B.phone) await R.hset('dcreditphone:' + uid, { [sha(email)]: String(B.phone).replace(/\D/g,'').slice(-10) });
        return { body: { ok: true, email, balance: await creditAdd(uid, email, num(B.amount), str(B.why, 100) || 'seller grant') } };
      }
      if (a1 === 'statement' && m === 'GET') {
        const month = /^\d{4}-\d{2}$/.test(q.month || '') ? q.month : new Date().toISOString().slice(0, 7);
        const pays = (await sellerPayments(uid)).filter(p => new Date(num(p.created)).toISOString().slice(0, 7) === month);
        const paid = pays.filter(p => p.status === 'paid');
        const us = await R.hgetall('user:' + uid) || {};
        const rows = pays.sort((a, b) => num(a.created) - num(b.created)).map(p =>
          '<tr><td>' + new Date(num(p.created)).toISOString().slice(0, 10) + '</td><td>' + esc(p.ref) +
          '</td><td>' + esc(p.method || '-') + '</td><td>' + esc(p.status) +
          '</td><td style="text-align:right">৳' + num(p.amount).toLocaleString('en-IN') + '</td></tr>').join('');
        return { raw: '<!doctype html><meta charset="utf-8"><title>Statement ' + month + '</title>' +
          '<style>body{font-family:sans-serif;margin:40px}table{width:100%;border-collapse:collapse}td,th{border-bottom:1px solid #ddd;padding:8px;text-align:left}@media print{button{display:none}}</style>' +
          '<h1>Kryo Pay — Monthly Statement</h1><p>' + esc(us.businessName || us.name || '') + ' · ' + month + '</p>' +
          '<p>Paid: <b>' + paid.length + '</b> · Total received: <b>৳' +
          paid.reduce((a, p) => a + num(p.amount), 0).toLocaleString('en-IN') + '</b></p>' +
          '<button onclick="print()">Print / Save as PDF</button>' +
          '<table><tr><th>Date</th><th>Ref</th><th>Method</th><th>Status</th><th style="text-align:right">Amount</th></tr>' + rows + '</table>',
          type: 'text/html; charset=utf-8' };
      }
      if (a1 === 'reconcile' && m === 'POST') {
        const lines = String(B.csv || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean).slice(0, 500);
        const pays = await sellerPayments(uid); const byTrx = {};
        pays.forEach(p => { if (p.trx) byTrx[String(p.trx).toUpperCase()] = p; });
        const matched = [], unmatched = [];
        for (const line of lines) {
          const parts = line.split(/[,\t;]/).map(x => x.trim());
          const trx = (parts.find(x => /^[A-Za-z0-9]{6,20}$/.test(x)) || '').toUpperCase();
          const amount = num((parts.find(x => /^[\d.]+$/.test(x.replace(/,/g, ''))) || '').replace(/,/g, ''));
          const p = trx && byTrx[trx];
          if (p && (!amount || Math.abs(num(p.payAmount || p.amount) - amount) < 0.01))
            matched.push({ line, ref: p.ref, amount: num(p.amount), status: p.status });
          else unmatched.push({ line, trx, amount });
        }
        return { body: { ok: true, matched, unmatched, matchedCount: matched.length, unmatchedCount: unmatched.length } };
      }
      if (a1 === 'notes' && m === 'GET') {
        return { body: { notes: (await R.lrange('d5:notes:' + uid, 0, 99)).map(x => parseJ(x, null)).filter(Boolean) } };
      }
      if (a1 === 'notes' && m === 'POST') {
        const text = str(B.text, 500);
        if (!text) fail(422, 'Write a note', 'নোট লিখুন');
        const us = await R.hgetall('user:' + uid) || {};
        const note = { id: rand(4), ref: str(B.ref, 40), text, by: us.name || us.email || 'team', at: Date.now() };
        await R.lpush('d5:notes:' + uid, JSON.stringify(note)); await R.ltrim('d5:notes:' + uid, 0, 199);
        return { body: { ok: true, note } };
      }
      if (a1 === 'visitors' && m === 'GET') {
        const shop = await R.hgetall('shop:' + uid);
        return { body: { visitors: shop && shop.slug ? await visitorsOf('shop:' + shop.slug) : 0, slug: shop ? shop.slug : '' } };
      }
    }
    if (a0 === 'd5-admin') {
      const admin = needAdmin(req);
      const superOnly = () => { if (admin.role === 'support') fail(403, 'Super admin only', 'শুধু সুপার অ্যাডমিন'); };
      if (a1 === 'overview' && m === 'GET') {
        const g = await d5global(); const cron = await R.hgetall('d5:cron') || {};
        return { body: Object.assign({}, g, {
          cron: Object.fromEntries(Object.entries(cron).map(([k, v]) => [k, parseJ(v, {})])),
          blog: (await R.lrange('d5:blog', 0, 49)).map(x => parseJ(x, null)).filter(Boolean),
          testimonials: (await R.lrange('d5:testimonials', 0, 49)).map(x => parseJ(x, null)).filter(Boolean),
          partners: (await R.lrange('d5:partners', 0, 49)).map(x => parseJ(x, null)).filter(Boolean),
          incidents: (await R.lrange('d5:incidents', 0, 19)).map(x => parseJ(x, null)).filter(Boolean) }) };
      }
      if (a1 === 'verified' && m === 'POST') {
        superOnly();
        let targetId = String(B.uid || '').replace(/\D/g, '');
        if (!targetId && B.email) targetId = await R.get('email:' + str(B.email, 100).toLowerCase()) || '';
        const target = targetId && await R.hgetall('user:' + targetId);
        if (!target) fail(404, 'User not found', 'ইউজার পাওয়া যায়নি');
        const on = B.verified === true || B.verified === '1';
        await R.hset('user:' + target.id, { verifiedBadge: on ? '1' : '' });
        await audit('verified-badge', target.id + ' ' + (on ? 'on' : 'off'));
        return { body: { ok: true, uid: target.id, verified: on } };
      }
      if (a1 === 'plan-compare' && m === 'POST') {
        superOnly();
        const rows = Array.isArray(B.rows) ? B.rows.slice(0, 30).map(r => ({
          feature: str(r.feature, 80), trial: str(r.trial, 40), starter: str(r.starter, 40),
          pro: str(r.pro, 40), business: str(r.business, 40) })) : [];
        await R.hset('global:settings', { d5planCompare: JSON.stringify(rows) });
        await audit('plan-compare', rows.length + ' rows');
        return { body: { ok: true, planCompare: rows } };
      }
      const listCrud = async (key, make) => {
        const items = (await R.lrange(key, 0, 99)).map(x => parseJ(x, null)).filter(Boolean);
        if (B.deleteId) {
          const kept = items.filter(x => x.id !== B.deleteId);
          await R.del(key); for (const x of kept.reverse()) await R.lpush(key, JSON.stringify(x));
          return kept;
        }
        const item = make(); item.id = B.id || rand(4); item.at = Date.now();
        const kept = items.filter(x => x.id !== item.id);
        await R.del(key); for (const x of kept.reverse()) await R.lpush(key, JSON.stringify(x));
        await R.lpush(key, JSON.stringify(item)); await R.ltrim(key, 0, 99);
        return [item].concat(kept);
      };
      if (a1 === 'blog' && m === 'POST') { superOnly();
        return { body: { ok: true, blog: await listCrud('d5:blog', () => ({
          title: str(B.title, 160), body: str(B.body, 5000), published: B.published !== false })) } }; }
      if (a1 === 'testimonials' && m === 'POST') { superOnly();
        return { body: { ok: true, testimonials: await listCrud('d5:testimonials', () => ({
          name: str(B.name, 80), shop: str(B.shop, 80), text: str(B.text, 500),
          stars: Math.min(5, Math.max(1, Math.floor(num(B.stars, 5)))) })) } }; }
      if (a1 === 'partners' && m === 'POST') { superOnly();
        return { body: { ok: true, partners: await listCrud('d5:partners', () => ({
          name: str(B.name, 80),
          logoUrl: /^https?:\/\//i.test(B.logoUrl || '') ? str(B.logoUrl, 500) : '',
          url: /^https?:\/\//i.test(B.url || '') ? str(B.url, 500) : '' })) } }; }
      if (a1 === 'incidents' && m === 'POST') { superOnly();
        return { body: { ok: true, incidents: await listCrud('d5:incidents', () => ({
          title: str(B.title, 160), status: str(B.status, 40) || 'investigating', body: str(B.body, 1000) })) } }; }
      if (a1 === 'cron' && m === 'GET') {
        const cron = await R.hgetall('d5:cron') || {};
        return { body: { jobs: Object.entries(cron).map(([name, v]) => Object.assign({ name }, parseJ(v, {}))) } };
      }
      if (a1 === 'cron' && m === 'POST') { superOnly();
        await cronTouch(str(B.name, 60) || 'manual', 'admin ping'); return { body: { ok: true } }; }
      if (a1 === 'cache-clear' && m === 'POST') {
        superOnly();
        const v = await R.incr('d5:cacheVersionSeq');
        await R.hset('global:settings', { d5cacheVersion: String(v) });
        await audit('cache-clear', 'v' + v); await cronTouch('cache-clear', 'v' + v);
        return { body: { ok: true, cacheVersion: v,
          note: 'Frontends clear local caches when they see the new version.' } };
      }
      if (a1 === 'retention' && m === 'POST') {
        superOnly();
        const retention = { ordersDays: Math.min(3650, Math.max(7, Math.floor(num(B.ordersDays, 365)))),
          deliveriesDays: Math.min(3650, Math.max(7, Math.floor(num(B.deliveriesDays, 365)))),
          logsDays: Math.min(3650, Math.max(7, Math.floor(num(B.logsDays, 180)))) };
        await R.hset('global:settings', { d5retention: JSON.stringify(retention) });
        let cleaned = 0;
        if (B.run) {
          const cut = Date.now() - retention.ordersDays * 864e5;
          for (const uid of await R.smembers('users:all')) {
            for (const id of await R.zrange('user:' + uid + ':dorders', 0, -1)) {
              const o = await R.hgetall('dorder:' + id);
              if (o && num(o.created) < cut && o.status !== 'delivered') {
                await R.del('dorder:' + id); await R.zrem('user:' + uid + ':dorders', id); cleaned++; }
            }
          }
          await cronTouch('retention-cleanup', cleaned + ' orders');
        }
        await audit('retention', JSON.stringify(retention));
        return { body: { ok: true, retention, cleaned } };
      }
      if (a1 === 'force-2fa' && m === 'POST') {
        superOnly();
        const on = B.on === true || B.on === '1';
        await R.hset('global:settings', { d5force2fa: on ? '1' : '' });
        await audit('force-2fa', on ? 'on' : 'off');
        return { body: { ok: true, force2fa: on,
          note: on ? 'Admin login now requires ADMIN_TOTP_SECRET + 6-digit code.' : '2FA force off.' } };
      }
    }
    return null;
  }
  return { handle, onPaid, deliver, cronTouch };
};
