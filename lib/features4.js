'use strict';
/* Kryo Pay — fourth feature list (no KYC, no voice).
   User: AI sales insight, abandoned-checkout WhatsApp recovery, bundle
   discount, customer segments, payment calendar heatmap, custom thank-you
   page, store SEO editor, low-stock alert, order tracking page, gift cards.
   Admin: onboarding checklist progress, canned replies, revenue by method,
   geo map, plan upgrade nudge, backup restore test, error log viewer,
   feature usage analytics, promo banner manager, social proof popup manager.
   Routes: /api/f4/* (user), /api/f4-admin/* (admin), /api/f4-public/*. */
module.exports = function (C) {
  const { R, fail, parseJ, money, rand, getGlobal, planState, needUser, needAdmin,
    audit, pushNotif, pushActivity, pubPay, createPayment, origin, B7 } = C;
  const now = () => Date.now();
  const dhaka = ts => { const d = new Date(ts + 6 * 3600e3);
    return { y: d.getUTCFullYear(), mo: d.getUTCMonth(), da: d.getUTCDate(), h: d.getUTCHours(), dow: d.getUTCDay() }; };
  const dayKey = ts => { const p = dhaka(ts); return p.y + '-' + String(p.mo + 1).padStart(2, '0') + '-' + String(p.da).padStart(2, '0'); };
  const num = (v, d) => { const n = Number(v); return isFinite(n) && n >= 0 ? n : (d || 0); };
  const str = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 200);
  const okUrl = v => { const s = str(v, 500); return !s || /^https?:\/\//i.test(s) ? s : ''; };

  async function userPayments(uid, max) {
    const refs = await R.zrevrange('user:' + uid + ':payments', 0, (max || 999));
    return (await R.hgetallMany(refs.map(r => 'payment:' + r))).filter(Boolean);
  }
  async function allUsers() {
    const ids = await R.smembers('users:all');
    return (await R.hgetallMany(ids.map(i => 'user:' + i))).filter(Boolean);
  }
  async function allPayments(users) {
    const out = [];
    for (const u of users) out.push(...await userPayments(u.id, 499));
    return out;
  }
  const paid = p => p.status === 'paid';
  const amt = p => Number(p.payAmount || p.amount || 0);
  const at = p => Number(p.paidAt || p.created || 0);
  async function usage(name) {
    try { const cur = parseJ(await R.get('f4:usage'), {}); cur[name] = (cur[name] || 0) + 1;
      cur._last = now(); await R.set('f4:usage', JSON.stringify(cur)); } catch {}
  }
  async function logError(kind, message, path) {
    try { await R.lpush('f4:errors', JSON.stringify({ id: rand(4), kind: str(kind, 40) || 'server',
      message: str(message, 300), path: str(path, 200), at: now() }));
      await R.ltrim('f4:errors', 0, 199); } catch {}
  }

  /* ---------------- user features ---------------- */
  function insight(pays) {
    const ps = pays.filter(paid), all = pays.length;
    const byHour = Array(24).fill(0), byDow = Array(7).fill(0), byMethod = {}, byDay = {};
    let total = 0;
    for (const p of ps) { const t = at(p), a = amt(p); total += a;
      const d = dhaka(t); byHour[d.h] += a; byDow[d.dow] += a;
      byMethod[p.method || 'unknown'] = (byMethod[p.method || 'unknown'] || 0) + a;
      byDay[dayKey(t)] = (byDay[dayKey(t)] || 0) + a; }
    const bestHour = byHour.indexOf(Math.max(...byHour));
    const bestDow = byDow.indexOf(Math.max(...byDow));
    const methods = Object.entries(byMethod).sort((a, b) => b[1] - a[1])
      .map(([method, revenue]) => ({ method, revenue: money(revenue) }));
    const days = Object.keys(byDay).sort();
    const last7 = days.slice(-7).reduce((s, d) => s + byDay[d], 0);
    const prev7 = days.slice(-14, -7).reduce((s, d) => s + byDay[d], 0);
    const trendPct = prev7 > 0 ? Math.round((last7 - prev7) / prev7 * 100) : (last7 > 0 ? 100 : 0);
    const avgDay = days.length ? total / Math.max(1, (now() - at(ps[ps.length - 1] || { created: now() })) / 864e5) : 0;
    const conv = all ? Math.round(ps.length / all * 100) : 0;
    const dowEn = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
    const dowBn = ['রবিবার','সোমবার','মঙ্গলবার','বুধবার','বৃহস্পতিবার','শুক্রবার','শনিবার'];
    const tips = [];
    if (ps.length) {
      tips.push({ en: 'Your best sales hour is ' + bestHour + ':00–' + (bestHour + 1) + ':00 (Dhaka). Post offers just before it.',
        bn: 'আপনার সেরা বিক্রির সময় ' + bestHour + ':০০–' + (bestHour + 1) + ':০০ (ঢাকা)। এর ঠিক আগে অফার পোস্ট করুন।' });
      tips.push({ en: dowEn[bestDow] + ' is your strongest day — plan stock and ads for it.',
        bn: dowBn[bestDow] + ' আপনার সবচেয়ে শক্তিশালী দিন — স্টক ও বিজ্ঞাপন সেভাবে সাজান।' });
      if (methods[0]) tips.push({ en: (methods[0].method || 'Top method') + ' brings most revenue; keep its number under the receive limit.',
        bn: (methods[0].method || 'সেরা মাধ্যম') + ' থেকে সবচেয়ে বেশি আয়; এর নম্বর গ্রহণ সীমার নিচে রাখুন।' });
      if (conv < 50 && all >= 5) tips.push({ en: 'Checkout conversion is ' + conv + '%. Use abandoned-checkout WhatsApp recovery to win buyers back.',
        bn: 'চেকআউট কনভার্সন ' + conv + '%। ক্রেতা ফেরাতে abandoned-checkout WhatsApp recovery ব্যবহার করুন।' });
      tips.push({ en: trendPct >= 0 ? 'Sales are up ' + trendPct + '% vs the previous week. Keep the momentum.'
          : 'Sales are down ' + Math.abs(trendPct) + '% vs the previous week. Try a bundle discount or coupon.',
        bn: trendPct >= 0 ? 'আগের সপ্তাহের তুলনায় বিক্রি ' + trendPct + '% বেড়েছে। ধারাবাহিকতা রাখুন।'
          : 'আগের সপ্তাহের তুলনায় বিক্রি ' + Math.abs(trendPct) + '% কমেছে। বান্ডল ডিসকাউন্ট বা কুপন চেষ্টা করুন।' });
    } else tips.push({ en: 'No paid sales yet. Share your payment page and the insight will appear here.',
      bn: 'এখনো কোনো সফল বিক্রি নেই। পেমেন্ট পেজ শেয়ার করুন, এখানে ইনসাইট আসবে।' });
    return { totalRevenue: money(total), paidCount: ps.length, totalCount: all, conversionPct: conv,
      bestHour, bestDay: dowEn[bestDow], bestDayBn: dowBn[bestDow], byHour: byHour.map(money),
      byDayOfWeek: byDow.map(money), methods, trendPct, forecastNext7Days: money(avgDay * 7), tips };
  }

  async function bundlesOf(uid) {
    const ids = await R.smembers('user:' + uid + ':bundles');
    return (await R.hgetallMany(ids.map(i => 'bundle:' + i))).filter(x => x && x.deleted !== '1')
      .map(b => ({ ...b, items: parseJ(b.items, []), discountPercent: num(b.discountPercent),
        discountFlat: num(b.discountFlat), price: num(b.price), enabled: b.enabled !== '0' }));
  }
  async function bundlePrice(uid, b) {
    const prods = (await R.hgetallMany((b.items || []).map(i => 'product:' + i.productId))).filter(Boolean);
    let subtotal = 0; const lines = [];
    for (const it of (b.items || [])) { const pr = prods.find(x => String(x.id) === String(it.productId));
      const price = pr ? num(pr.price) : num(it.price); const qty = Math.max(1, Math.floor(num(it.qty, 1)));
      subtotal += price * qty; lines.push({ productId: it.productId, name: pr ? pr.name : (it.name || ''), price, qty }); }
    let discount = money(subtotal * num(b.discountPercent) / 100 + num(b.discountFlat));
    if (num(b.price) > 0) discount = Math.max(0, money(subtotal - num(b.price)));
    return { subtotal: money(subtotal), discount, total: Math.max(1, money(subtotal - discount)), lines };
  }
  async function giftCardsOf(uid) {
    const codes = await R.smembers('user:' + uid + ':giftcards');
    return (await R.hgetallMany(codes.map(c => 'giftcard:' + c))).filter(Boolean).map(pubGift);
  }
  const pubGift = g => g && ({ code: g.code, amount: num(g.amount), balance: num(g.balance),
    buyerName: g.buyerName || '', recipientName: g.recipientName || '', recipientPhone: g.recipientPhone || '',
    message: g.message || '', status: g.status || 'active', expiresAt: Number(g.expiresAt || 0),
    created: Number(g.created || 0) });

  async function handleUser(seg, m, B, req, q) {
    const uid = needUser(req); const a1 = seg[1] || '';
    usage('f4:' + a1);
    if (a1 === 'insight' && m === 'GET')
      return { body: { insight: insight(await userPayments(uid)) } };
    if (a1 === 'heatmap' && m === 'GET') {
      const days = Math.min(366, Math.max(7, Math.floor(num(q.days, 90))));
      const map = {};
      for (const p of (await userPayments(uid)).filter(paid))
        map[dayKey(at(p))] = money((map[dayKey(at(p))] || 0) + amt(p));
      const out = [];
      for (let i = days - 1; i >= 0; i--) { const d = dayKey(now() - i * 864e5);
        out.push({ date: d, revenue: map[d] || 0 }); }
      return { body: { days: out, max: Math.max(0, ...out.map(x => x.revenue)) } };
    }
    if (a1 === 'abandoned' && m === 'GET') {
      const list = (await userPayments(uid)).filter(p =>
        ['created', 'expired', 'failed'].includes(p.status) && (p.customerPhone || p.customerEmail))
        .slice(0, 100).map(p => ({ ...pubPay(p), remindedAt: Number(p.recoveryRemindedAt || 0) }));
      return { body: { abandoned: list } };
    }
    if (a1 === 'abandoned' && seg[2] === 'recover' && m === 'POST') {
      const ref = str(B.ref, 30).replace(/[^A-Z0-9]/gi, '');
      const p = await R.hgetall('payment:' + ref);
      if (!p || String(p.uid) !== String(uid)) fail(404, 'Payment not found', 'পেমেন্ট পাওয়া যায়নি');
      if (p.status === 'paid') fail(409, 'This payment is already paid', 'এই পেমেন্ট ইতিমধ্যে সফল');
      const us = await R.hgetall('user:' + uid) || {};
      const shop = us.businessName || us.name || 'Kryo Pay';
      const link = origin(req) + '/app.html#/c/' + ref;
      const text = 'আসসালামু আলাইকুম! ' + shop + ' থেকে আপনার ৳' + Number(p.amount) +
        ' পেমেন্টটি অসম্পূর্ণ রয়ে গেছে। এখান থেকে শেষ করুন: ' + link;
      const phone = String(p.customerPhone || '').replace(/\D/g, '');
      const wa = phone ? 'https://wa.me/' + (phone.startsWith('880') ? phone : '88' + phone) +
        '?text=' + encodeURIComponent(text) : '';
      await R.hset('payment:' + ref, { recoveryRemindedAt: now() });
      return { body: { ok: true, whatsappUrl: wa, message: text, checkoutUrl: link } };
    }
    if (a1 === 'bundles' && m === 'GET') {
      const list = [];
      for (const b of await bundlesOf(uid)) list.push({ ...b, ...(await bundlePrice(uid, b)) });
      return { body: { bundles: list } };
    }
    if (a1 === 'bundles' && m === 'POST' && !seg[2]) {
      const name = str(B.name, 100);
      const items = (Array.isArray(B.items) ? B.items : []).slice(0, 20)
        .map(i => ({ productId: str(i.productId, 40), qty: Math.max(1, Math.floor(num(i.qty, 1))),
          price: num(i.price), name: str(i.name, 100) })).filter(i => i.productId || i.price > 0);
      if (!name || !items.length) fail(422, 'Bundle name and at least one item are required',
        'বান্ডলের নাম ও অন্তত একটি আইটেম লাগবে');
      const id = B.id && /^[A-Za-z0-9_-]{4,40}$/.test(B.id) ? B.id : rand(5);
      const old = await R.hgetall('bundle:' + id);
      if (old && String(old.uid) !== String(uid)) fail(403, 'Not your bundle', 'এটি আপনার বান্ডল নয়');
      const b = { id, uid, name, items: JSON.stringify(items),
        discountPercent: Math.min(90, num(B.discountPercent)), discountFlat: num(B.discountFlat),
        price: num(B.price), enabled: B.enabled === false ? '0' : '1', deleted: '', created: old ? old.created : now() };
      await R.hset('bundle:' + id, b); await R.sadd('user:' + uid + ':bundles', id);
      const saved = (await bundlesOf(uid)).find(x => x.id === id);
      return { body: { bundle: { ...saved, ...(await bundlePrice(uid, saved)) } } };
    }
    if (a1 === 'bundles' && seg[2] === 'delete' && m === 'POST') {
      const b = await R.hgetall('bundle:' + str(B.id, 40));
      if (!b || String(b.uid) !== String(uid)) fail(404, 'Bundle not found', 'বান্ডল পাওয়া যায়নি');
      await R.hset('bundle:' + b.id, { deleted: '1' }); await R.srem('user:' + uid + ':bundles', b.id);
      return { body: { ok: true } };
    }
    if (a1 === 'bundles' && seg[2] === 'checkout' && m === 'POST') {
      const b = (await bundlesOf(uid)).find(x => x.id === str(B.id, 40) && x.enabled);
      if (!b) fail(404, 'Bundle not found', 'বান্ডল পাওয়া যায়নি');
      const pr = await bundlePrice(uid, b);
      const ref = await createPayment(uid, pr.total, 'Bundle: ' + b.name, '', '',
        { discount: pr.discount, customerName: B.customerName || '', customerPhone: B.customerPhone || '',
          source: 'bundle' });
      return { body: { ref, ...pr, checkoutUrl: origin(req) + '/app.html#/c/' + ref } };
    }
    if (a1 === 'segments' && m === 'GET') {
      const us = await R.hgetall('user:' + uid) || {};
      const cfg = { vipAmount: num(parseJ(us.segmentCfg, {}).vipAmount, 10000),
        inactiveDays: num(parseJ(us.segmentCfg, {}).inactiveDays, 30) };
      const map = {};
      for (const p of (await userPayments(uid)).filter(paid)) {
        const key = p.customerPhone || p.customerEmail || p.customerName || 'unknown';
        const c = map[key] || (map[key] = { key, name: p.customerName || '', phone: p.customerPhone || '',
          email: p.customerEmail || '', orders: 0, spent: 0, lastAt: 0 });
        c.orders++; c.spent = money(c.spent + amt(p)); c.lastAt = Math.max(c.lastAt, at(p));
        if (p.customerName) c.name = p.customerName;
      }
      const list = Object.values(map).map(c => ({ ...c, segment:
        c.spent >= cfg.vipAmount ? 'VIP' : (now() - c.lastAt > cfg.inactiveDays * 864e5 ? 'inactive'
          : c.orders > 1 ? 'repeat' : 'new') })).sort((a, b) => b.spent - a.spent);
      const counts = {}; for (const c of list) counts[c.segment] = (counts[c.segment] || 0) + 1;
      return { body: { segments: list, counts, config: cfg } };
    }
    if (a1 === 'segments' && m === 'POST') {
      const cfg = { vipAmount: Math.max(1, num(B.vipAmount, 10000)),
        inactiveDays: Math.min(365, Math.max(1, Math.floor(num(B.inactiveDays, 30)))) };
      await R.hset('user:' + uid, { segmentCfg: JSON.stringify(cfg) });
      return { body: { ok: true, config: cfg } };
    }
    if (a1 === 'thankyou' && m === 'GET') {
      const us = await R.hgetall('user:' + uid) || {};
      return { body: { thankyou: parseJ(us.thankyouCfg, {}) } };
    }
    if (a1 === 'thankyou' && m === 'POST') {
      const cfg = { enabled: B.enabled !== false, title: str(B.title, 120), titleBn: str(B.titleBn, 120),
        message: str(B.message, 500), messageBn: str(B.messageBn, 500),
        buttonText: str(B.buttonText, 60), buttonUrl: okUrl(B.buttonUrl) };
      await R.hset('user:' + uid, { thankyouCfg: JSON.stringify(cfg) });
      return { body: { ok: true, thankyou: cfg } };
    }
    if (a1 === 'seo' && m === 'GET') {
      const us = await R.hgetall('user:' + uid) || {};
      return { body: { seo: parseJ(us.seoCfg, {}), district: us.district || '' } };
    }
    if (a1 === 'seo' && m === 'POST') {
      const cfg = { title: str(B.title, 120), description: str(B.description, 300),
        keywords: str(B.keywords, 300), ogImage: okUrl(B.ogImage) };
      const upd = { seoCfg: JSON.stringify(cfg) };
      if (B.district !== undefined) upd.district = str(B.district, 60);
      await R.hset('user:' + uid, upd);
      return { body: { ok: true, seo: cfg, district: upd.district || '' } };
    }
    if (a1 === 'low-stock' && m === 'GET') {
      const us = await R.hgetall('user:' + uid) || {};
      const threshold = Math.max(0, Math.floor(num(q.threshold, num(us.lowStockThreshold, 5))));
      const ids = await R.smembers('user:' + uid + ':products');
      const prods = (await R.hgetallMany(ids.map(i => 'product:' + i)))
        .filter(x => x && x.deleted !== '1' && x.enabled !== '0' && x.stock !== '' && x.stock !== undefined)
        .map(x => ({ id: x.id, name: x.name || '', stock: num(x.stock), price: num(x.price) }))
        .filter(x => x.stock <= threshold).sort((a, b) => a.stock - b.stock);
      return { body: { threshold, lowStock: prods } };
    }
    if (a1 === 'low-stock' && m === 'POST') {
      const threshold = Math.min(10000, Math.max(0, Math.floor(num(B.threshold, 5))));
      await R.hset('user:' + uid, { lowStockThreshold: threshold });
      if (B.alert) { const r = await handleUser(['f4', 'low-stock'], 'GET', {}, req, { threshold });
        if (r.body.lowStock.length) await pushNotif(uid, 'stock', 'Low stock alert', 'স্টক কম সতর্কতা',
          r.body.lowStock.map(x => x.name + ' (' + x.stock + ')').join(', ')); }
      return { body: { ok: true, threshold } };
    }
    if (a1 === 'track' && seg[2] === 'update' && m === 'POST') {
      const ref = str(B.ref, 30).replace(/[^A-Z0-9]/gi, '');
      const p = await R.hgetall('payment:' + ref);
      if (!p || String(p.uid) !== String(uid)) fail(404, 'Payment not found', 'পেমেন্ট পাওয়া যায়নি');
      const status = ['confirmed', 'packed', 'shipped', 'delivered', 'cancelled'].includes(B.status)
        ? B.status : 'confirmed';
      const cur = await R.hgetall('track:' + ref) || {};
      const events = parseJ(cur.events, []);
      events.push({ status, note: str(B.note, 200), at: now() });
      await R.hset('track:' + ref, { ref, uid, status, events: JSON.stringify(events.slice(-30)), updated: now() });
      return { body: { ok: true, ref, status, trackUrl: origin(req) + '/app.html#/track/' + ref } };
    }
    if (a1 === 'giftcards' && m === 'GET') return { body: { giftCards: await giftCardsOf(uid) } };
    if (a1 === 'giftcards' && m === 'POST' && !seg[2]) {
      const amount = money(num(B.amount));
      if (amount < 10 || amount > 100000) fail(422, 'Gift card amount must be ৳10–৳100,000',
        'গিফট কার্ডের পরিমাণ ৳১০–৳১,০০,০০০ হতে হবে');
      let code = '';
      for (let i = 0; i < 20 && !code; i++) { const c = 'GIFT-' + rand(4).toUpperCase() + '-' + rand(4).toUpperCase();
        if (!(await R.hgetall('giftcard:' + c))) code = c; }
      const g = { code, uid, amount, balance: amount, buyerName: str(B.buyerName, 100),
        recipientName: str(B.recipientName, 100),
        recipientPhone: str(B.recipientPhone, 20).replace(/[^0-9+]/g, ''),
        message: str(B.message, 300), status: 'active',
        expiresAt: B.days ? now() + Math.min(730, Math.max(1, Math.floor(num(B.days, 365)))) * 864e5 : 0,
        created: now() };
      await R.hset('giftcard:' + code, g); await R.sadd('user:' + uid + ':giftcards', code);
      return { body: { giftCard: pubGift(g) } };
    }
    if (a1 === 'giftcards' && seg[2] === 'redeem' && m === 'POST') {
      const code = str(B.code, 40).toUpperCase();
      const g = await R.hgetall('giftcard:' + code);
      if (!g || String(g.uid) !== String(uid)) fail(404, 'Gift card not found', 'গিফট কার্ড পাওয়া যায়নি');
      if (g.status !== 'active' || num(g.balance) <= 0) fail(409, 'Gift card has no balance', 'গিফট কার্ডে ব্যালেন্স নেই');
      if (Number(g.expiresAt) > 0 && now() > Number(g.expiresAt)) fail(410, 'Gift card expired', 'গিফট কার্ডের মেয়াদ শেষ');
      const want = money(num(B.amount, num(g.balance)));
      if (want <= 0) fail(422, 'Enter a redeem amount', 'রিডিমের পরিমাণ দিন');
      let use, balance;
      if (B7) { balance = await B7.withLock('giftcard:' + code, 10, async () => {
          const g2 = await R.hgetall('giftcard:' + code);
          if (!g2 || g2.status !== 'active' || num(g2.balance) <= 0) fail(409, 'Gift card has no balance', 'গিফট কার্ডে ব্যালেন্স নেই');
          use = Math.min(num(g2.balance), want);
          const bal = money(num(g2.balance) - use);
          await R.hset('giftcard:' + code, { balance: bal, status: bal > 0 ? 'active' : 'used' });
          return bal; }); }
      else { use = Math.min(num(g.balance), want); balance = money(num(g.balance) - use);
        await R.hset('giftcard:' + code, { balance, status: balance > 0 ? 'active' : 'used' }); }
      return { body: { ok: true, code, redeemed: use, balance } };
    }
    if (a1 === 'giftcards' && seg[2] === 'disable' && m === 'POST') {
      const code = str(B.code, 40).toUpperCase();
      const g = await R.hgetall('giftcard:' + code);
      if (!g || String(g.uid) !== String(uid)) fail(404, 'Gift card not found', 'গিফট কার্ড পাওয়া যায়নি');
      await R.hset('giftcard:' + code, { status: 'disabled' });
      return { body: { ok: true } };
    }
    return null;
  }

  /* ---------------- admin features ---------------- */
  async function onboarding(users) {
    const out = [];
    for (const u of users) {
      const wallets = parseJ(u.wallets, {});
      const pays = await userPayments(u.id, 49);
      const checks = {
        businessName: !!u.businessName, phone: !!u.phone,
        support: !!(u.supportWhatsapp && (u.supportContact || u.supportEmail)),
        wallet: Object.values(wallets).some(w => w && (w.number || w.uid || w.address)),
        logo: !!u.logo, webhookOrTelegram: !!(u.webhookUrl || u.telegramChatId),
        firstPayment: pays.some(paid), district: !!u.district };
      const done = Object.values(checks).filter(Boolean).length;
      out.push({ id: u.id, name: u.name || '', businessName: u.businessName || '', email: u.email || '',
        checks, percent: Math.round(done / Object.keys(checks).length * 100),
        created: Number(u.created || 0) });
    }
    return out.sort((a, b) => a.percent - b.percent);
  }
  async function handleAdmin(seg, m, B, req, q) {
const _aa = needAdmin(req); if (_aa && _aa.role === 'support' && m === 'POST') fail(403, 'Support admins cannot change admin settings. A super admin is required.', 'সাপোর্ট অ্যাডমিন অ্যাডমিন সেটিংস বদলাতে পারবেন না। সুপার অ্যাডমিন লাগবে।'); const a1 = seg[1] || '';
    usage('f4-admin:' + a1);
    if (a1 === 'onboarding' && m === 'GET') {
      const list = await onboarding(await allUsers());
      return { body: { merchants: list,
        averagePercent: list.length ? Math.round(list.reduce((s, x) => s + x.percent, 0) / list.length) : 0 } };
    }
    if (a1 === 'canned' && m === 'GET') {
      const ids = await R.smembers('admin:canned');
      const list = (await R.hgetallMany(ids.map(i => 'canned:' + i))).filter(x => x && x.deleted !== '1');
      return { body: { canned: list } };
    }
    if (a1 === 'canned' && m === 'POST' && !seg[2]) {
      const title = str(B.title, 100), text = str(B.text, 1000), textBn = str(B.textBn, 1000);
      if (!title || (!text && !textBn)) fail(422, 'Title and reply text are required', 'শিরোনাম ও উত্তর লাগবে');
      const id = B.id && /^[A-Za-z0-9_-]{4,40}$/.test(B.id) ? B.id : rand(5);
      await R.hset('canned:' + id, { id, title, text, textBn, deleted: '', created: now() });
      await R.sadd('admin:canned', id); await audit('canned-save', title);
      return { body: { ok: true, id } };
    }
    if (a1 === 'canned' && seg[2] === 'delete' && m === 'POST') {
      await R.hset('canned:' + str(B.id, 40), { deleted: '1' });
      await R.srem('admin:canned', str(B.id, 40));
      return { body: { ok: true } };
    }
    if (a1 === 'revenue-method' && m === 'GET') {
      const pays = (await allPayments(await allUsers())).filter(paid);
      const map = {};
      for (const p of pays) { const k = p.method || 'unknown';
        map[k] = map[k] || { method: k, revenue: 0, count: 0 };
        map[k].revenue = money(map[k].revenue + amt(p)); map[k].count++; }
      const list = Object.values(map).sort((a, b) => b.revenue - a.revenue);
      return { body: { methods: list, total: money(list.reduce((s, x) => s + x.revenue, 0)) } };
    }
    if (a1 === 'geo' && m === 'GET') {
      const users = await allUsers(); const map = {};
      for (const u of users) { const d = str(u.district, 60) || 'Unknown / অজানা';
        map[d] = map[d] || { district: d, merchants: 0, revenue: 0 };
        map[d].merchants++;
        map[d].revenue = money(map[d].revenue +
          (await userPayments(u.id, 199)).filter(paid).reduce((s, p) => s + amt(p), 0)); }
      return { body: { geo: Object.values(map).sort((a, b) => b.merchants - a.merchants) } };
    }
    if (a1 === 'nudge' && m === 'GET') {
      const g = await getGlobal(); const out = [];
      for (const u of await allUsers()) {
        const ps = planState(u, g); if (!ps.active) continue;
        const pays = await userPayments(u.id, 199);
        const monthStart = now() - 30 * 864e5;
        const used = pays.filter(p => Number(p.created) >= monthStart).length;
        const daysLeft = Math.ceil((Number(ps.expires || 0) - now()) / 864e5);
        const nearTx = ps.tx > 0 && used >= ps.tx * 0.8;
        if (nearTx || (ps.trial && daysLeft <= 2))
          out.push({ id: u.id, name: u.businessName || u.name || '', email: u.email || '',
            plan: ps.label, used, txLimit: ps.tx, daysLeft,
            reason: nearTx ? 'near-transaction-limit' : 'trial-ending' });
      }
      return { body: { candidates: out } };
    }
    if (a1 === 'nudge' && seg[2] === 'send' && m === 'POST') {
      const ids = (Array.isArray(B.ids) ? B.ids : [B.id]).filter(Boolean).slice(0, 100);
      let sent = 0;
      for (const id of ids) { const u = await R.hgetall('user:' + id); if (!u) continue;
        await pushNotif(id, 'plan', 'Upgrade your Kryo Pay plan', 'Kryo Pay প্ল্যান আপগ্রেড করুন',
          str(B.message, 300) || 'You are near your plan limit. Upgrade from Billing to keep receiving payments.');
        sent++; }
      await audit('upgrade-nudge', sent + ' merchants');
      return { body: { ok: true, sent } };
    }
    if (a1 === 'backup-test' && m === 'POST') {
      const users = await allUsers();
      const pays = await allPayments(users);
      const snap = { at: now(), users: users.map(u => ({ id: u.id, email: u.email || '' })),
        payments: pays.map(p => ({ ref: p.ref, uid: p.uid, amount: amt(p), status: p.status })) };
      const key = 'f4:backup-test:' + rand(5);
      await R.set(key, JSON.stringify(snap), 'EX', 600);
      const back = parseJ(await R.get(key), null);
      const okRestore = !!back && back.users.length === snap.users.length &&
        back.payments.length === snap.payments.length &&
        back.payments.every(p => p.ref && p.uid);
      await R.del(key);
      await audit('backup-restore-test', okRestore ? 'PASS' : 'FAIL');
      return { body: { ok: okRestore, testedAt: snap.at,
        counts: { users: snap.users.length, payments: snap.payments.length },
        note: 'Snapshot written to a temporary key, read back and validated, then deleted. Live data was not touched.' } };
    }
    if (a1 === 'errors' && m === 'GET') {
      const list = (await R.lrange('f4:errors', 0, 99)).map(x => parseJ(x, null)).filter(Boolean);
      return { body: { errors: list } };
    }
    if (a1 === 'errors' && seg[2] === 'clear' && m === 'POST') {
      await R.del('f4:errors'); await audit('error-log-clear', '');
      return { body: { ok: true } };
    }
    if (a1 === 'usage' && m === 'GET') {
      const cur = parseJ(await R.get('f4:usage'), {});
      const list = Object.entries(cur).filter(([k]) => k !== '_last')
        .map(([feature, count]) => ({ feature, count })).sort((a, b) => b.count - a.count);
      return { body: { usage: list, lastAt: cur._last || 0 } };
    }
    if (a1 === 'promo-banner' && m === 'GET')
      return { body: { banner: parseJ((await getGlobal()).promoBanner, {}) } };
    if (a1 === 'promo-banner' && m === 'POST') {
      const banner = { enabled: B.enabled !== false, text: str(B.text, 200), textBn: str(B.textBn, 200),
        url: okUrl(B.url), color: /^#[0-9a-f]{6}$/i.test(B.color || '') ? B.color : '#4f46e5',
        start: num(B.start), end: num(B.end) };
      await R.hset('global:settings', { promoBanner: JSON.stringify(banner) });
      await audit('promo-banner', banner.text || banner.textBn);
      return { body: { ok: true, banner } };
    }
    if (a1 === 'social-proof' && m === 'GET')
      return { body: { socialProof: parseJ((await getGlobal()).socialProof, {}) } };
    if (a1 === 'social-proof' && m === 'POST') {
      const cfg = { enabled: B.enabled !== false,
        intervalSec: Math.min(120, Math.max(5, Math.floor(num(B.intervalSec, 12)))),
        custom: (Array.isArray(B.custom) ? B.custom : String(B.custom || '').split('\n'))
          .map(x => str(x, 160)).filter(Boolean).slice(0, 20) };
      await R.hset('global:settings', { socialProof: JSON.stringify(cfg) });
      await audit('social-proof', cfg.enabled ? 'on' : 'off');
      return { body: { ok: true, socialProof: cfg } };
    }
    return null;
  }

  /* ---------------- public ---------------- */
  async function handlePublic(seg, m, B, req, q) {
    const a1 = seg[1] || '';
    if (a1 === 'promo-banner' && m === 'GET') {
      const b = parseJ((await getGlobal()).promoBanner, {});
      const live = b.enabled && (!b.start || now() >= b.start) && (!b.end || now() <= b.end);
      return { body: { banner: live ? b : { enabled: false } } };
    }
    if (a1 === 'social-proof' && m === 'GET') {
      const cfg = parseJ((await getGlobal()).socialProof, {});
      if (!cfg.enabled) return { body: { enabled: false, items: [] } };
      const users = await allUsers();
      const pays = (await allPayments(users)).filter(paid).sort((a, b) => at(b) - at(a)).slice(0, 10);
      const items = pays.map(p => { const u = users.find(x => String(x.id) === String(p.uid)) || {};
        return { text: 'Someone in ' + (u.district || 'Bangladesh') + ' received ৳' +
          amt(p).toLocaleString('en-IN') + ' via ' + (p.method || 'Kryo Pay'),
          textBn: (u.district || 'বাংলাদেশ') + ' থেকে কেউ ' + (p.method || 'Kryo Pay') +
            ' দিয়ে ৳' + amt(p).toLocaleString('en-IN') + ' পেয়েছেন', at: at(p) }; });
      for (const c of (cfg.custom || [])) items.push({ text: c, textBn: c, at: 0 });
      return { body: { enabled: true, intervalSec: cfg.intervalSec || 12, items } };
    }
    if (a1 === 'track' && m === 'GET') {
      const ref = str(seg[2], 30).replace(/[^A-Z0-9]/gi, '');
      const p = await R.hgetall('payment:' + ref);
      if (!p) fail(404, 'Order not found', 'অর্ডার পাওয়া যায়নি');
      const us = await R.hgetall('user:' + p.uid) || {};
      const tr = await R.hgetall('track:' + ref) || {};
      let order = null;
      if (p.estoreOrderId) order = await R.hgetall('estoreorder:' + p.estoreOrderId);
      return { body: { ref, status: p.status, amount: amt(p), method: p.method || '',
        merchant: us.businessName || us.name || 'Kryo Pay', created: Number(p.created || 0),
        paidAt: Number(p.paidAt || 0), deliveryStatus: tr.status || (p.status === 'paid' ? 'confirmed' : ''),
        events: parseJ(tr.events, []),
        productName: order ? (order.productName || '') : '', qty: order ? num(order.qty, 1) : 0 } };
    }
    if (a1 === 'thankyou' && m === 'GET') {
      const ref = str(seg[2], 30).replace(/[^A-Z0-9]/gi, '');
      const p = await R.hgetall('payment:' + ref);
      if (!p) fail(404, 'Payment not found', 'পেমেন্ট পাওয়া যায়নি');
      const us = await R.hgetall('user:' + p.uid) || {};
      return { body: { ref, status: p.status, amount: amt(p),
        merchant: us.businessName || us.name || 'Kryo Pay',
        thankyou: parseJ(us.thankyouCfg, {}) } };
    }
    if (a1 === 'seo' && m === 'GET') {
      const us = await R.hgetall('user:' + str(seg[2], 40));
      if (!us) fail(404, 'Store not found', 'স্টোর পাওয়া যায়নি');
      return { body: { store: us.businessName || us.name || '', seo: parseJ(us.seoCfg, {}) } };
    }
    if (a1 === 'giftcards' && seg[2] === 'check' && m === 'POST') {
      const g = await R.hgetall('giftcard:' + str(B.code, 40).toUpperCase());
      if (!g) fail(404, 'Gift card not found', 'গিফট কার্ড পাওয়া যায়নি');
      return { body: { code: g.code, balance: num(g.balance), status: g.status,
        expiresAt: Number(g.expiresAt || 0) } };
    }
    if (a1 === 'client-error' && m === 'POST') {
      await logError('client', B.message, B.path);
      return { body: { ok: true } };
    }
    if (a1 === 'usage' && m === 'POST') {
      await usage('page:' + str(B.feature, 60).replace(/[^a-z0-9:_-]/gi, ''));
      return { body: { ok: true } };
    }
    return null;
  }

  async function handle(seg, m, B, req, q) {
    if (seg[0] === 'f4') return handleUser(seg, m, B, req, q);
    if (seg[0] === 'f4-admin') return handleAdmin(seg, m, B, req, q);
    if (seg[0] === 'f4-public') return handlePublic(seg, m, B, req, q);
    return null;
  }
  return { handle, logError };
};
