'use strict';
/* Kryo Pay v14 — unique features (Aparna 2026-12-23), all except 4/7/9:
   1 smart number rotation · 2 fake TrxID shield (duplicate block) ·
   3 payment screenshot OCR (client-side, in public/v14.js) ·
   5 COD -> prepaid discount · 6 abandoned checkout recovery ·
   8 one-click repeat payment · 10 profit calculator.
   Excluded: WhatsApp order bot, trust score, live sales popup.
   Honesty: no WhatsApp API auto-send — recovery gives wa.me links the
   merchant taps, plus email only if an email provider is configured.
   OCR runs in the customer's browser and only fills fields; payment is
   confirmed only by the normal SMS/merchant match, never by OCR. */
module.exports = function (C) {
  C = C || {};
  const R = C.R;
  if (!R || typeof R.cmd !== 'function') throw new Error('v14: C.R required');
  const fail = C.fail || ((c, en, bn) => { const e = new Error(en); e.http = c; e.bn = bn || en; throw e; });
  const parseJ = C.parseJ || ((v, d) => { try { const x = JSON.parse(v || ''); return x == null ? d : x; } catch { return d; } });
  const money = C.money || (v => Math.round(Number(v) * 100) / 100);
  const needUser = C.needUser || (() => fail(401, 'Please log in', 'লগইন করুন'));
  const audit = C.audit || (async () => {});
  const pushNotif = C.pushNotif || (async () => {});
  const createPayment = C.createPayment || (async () => fail(500, 'Payment creation unavailable', 'পেমেন্ট তৈরি করা যাচ্ছে না'));
  const merchantMethods = C.merchantMethods || (async () => []);
  const sendEmail = C.sendEmail || (async () => ({ ok: false }));
  const emailProviderSet = C.emailProviderSet || (() => false);
  const FRONTEND_BASE = C.FRONTEND_BASE || (() => 'https://kryopay.kesug.com');
  const num = (v, d) => { const n = Number(v); return isFinite(n) ? n : (d || 0); };
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, num(v)));
  const last10 = v => String(v || '').replace(/\D/g, '').slice(-10);

  /* ---------- 1. smart number rotation ----------
     Existing checkout already picks an eligible number; v14 makes the
     policy explicit + visible: strategy least-used (default) or
     round-robin among eligible, skip numbers at/over the soft threshold,
     and a per-method usage view so the merchant sees why a number was
     chosen. Settings live on the user hash (v14Rotation). */
  function rotationSettings(us) {
    const s = parseJ(us && us.v14Rotation, {});
    return { enabled: s.enabled !== false,
      strategy: s.strategy === 'round-robin' ? 'round-robin' : 'least-used',
      softPercent: clamp(s.softPercent == null ? 90 : s.softPercent, 50, 100) };
  }
  function pickRotated(numbers, settings, counter) {
    const list = (numbers || []).filter(n => n && n.number);
    if (!list.length) return null;
    const pct = n => Math.max(num(n.dayPercent), num(n.monthPercent));
    let pool = list.filter(n => n.eligible !== false && pct(n) < (settings ? settings.softPercent : 90));
    if (!pool.length) pool = list.filter(n => n.eligible !== false);
    if (!pool.length) pool = list.slice().sort((a, b) => pct(a) - pct(b)).slice(0, 1);
    if (settings && settings.strategy === 'round-robin' && pool.length > 1)
      return pool[Math.abs(num(counter)) % pool.length];
    return pool.slice().sort((a, b) => (pct(a) - pct(b)) ||
      (num(a.dayUsed) - num(b.dayUsed)) || (num(a.dayCount) - num(b.dayCount)))[0];
  }
  async function rotationView(uid, us) {
    const methods = await merchantMethods(uid, '', 0);
    return { settings: rotationSettings(us),
      methods: methods.filter(m => m.numbers && m.numbers.length).map(m => ({
        key: m.key, name: m.name, configured: !!m.configured,
        selectedNumber: m.selectedNumber || m.number || '',
        numbers: m.numbers.map(n => ({ number: n.number, dayUsed: num(n.dayUsed),
          monthUsed: num(n.monthUsed), dayPercent: num(n.dayPercent),
          monthPercent: num(n.monthPercent), eligible: n.eligible !== false,
          dayLeft: num(n.dayLeft), monthLeft: num(n.monthLeft) })) })) };
  }

  /* ---------- 2. fake TrxID shield ----------
     One TrxID = one payment. Claim is atomic (SET NX) per merchant;
     re-submitting the same TrxID on a different payment is blocked
     with 409 instead of only flagged suspicious. Same payment
     re-submit (retry/refresh) stays allowed. Crypto TxHash uses the
     same shield case-insensitively. */
  const normTrx = v => String(v || '').replace(/[^A-Za-z0-9-]/g, '').toUpperCase();
  async function claimTrx(uid, trx, ref) {
    const t = normTrx(trx);
    if (!t) return { ok: true, skipped: true };
    const key = 'v14trx:' + uid + ':' + t;
    const won = await R.set(key, String(ref), 'NX');
    if (won !== null && won !== false) return { ok: true, claimed: true };
    const prev = await R.get(key);
    if (String(prev) === String(ref)) return { ok: true, same: true };
    /* Legacy index from before v14: a paid payment already owns it. */
    return { ok: false, duplicate: true, prevRef: prev || '' };
  }
  async function shieldCheck(uid, trx, ref, dry) {
    const t = normTrx(trx);
    if (!t) return { ok: true, skipped: true };
    const prev = await R.get('v14trx:' + uid + ':' + t);
    if (prev && String(prev) !== String(ref)) {
      const p = await R.hgetall('payment:' + prev);
      if (p && ['paid', 'verifying'].includes(p.status))
        return { ok: false, duplicate: true, prevRef: prev, prevStatus: p.status };
      if (p) { /* previous attempt failed/expired/cancelled: release */
        await R.del('v14trx:' + uid + ':' + t);
      }
    }
    const legacy = await R.get('trxidx:' + t);
    if (legacy && String(legacy) !== String(ref)) {
      const p = await R.hgetall('payment:' + legacy);
      if (p && String(p.uid) === String(uid) && ['paid', 'verifying'].includes(p.status))
        return { ok: false, duplicate: true, prevRef: legacy, prevStatus: p.status };
    }
    return dry ? { ok: true, dry: true } : claimTrx(uid, t, ref);
  }
  async function assertTrxFree(uid, trx, ref) {
    const r = await shieldCheck(uid, trx, ref);
    if (!r.ok) {
      await pushNotif(uid, 'fraud', 'Duplicate TrxID blocked',
        'একই TrxID আবার ব্যবহার আটকানো হয়েছে',
        normTrx(trx) + ' already used on ' + (r.prevRef || 'another payment'));
      fail(409, 'This Transaction ID was already used for another payment. Each TrxID can be used only once — check the TrxID from your payment SMS.',
        'এই Transaction ID আগেই অন্য পেমেন্টে ব্যবহার হয়েছে। একটি TrxID একবারই ব্যবহার করা যায় — পেমেন্ট SMS থেকে সঠিক TrxID দেখে নিন।');
    }
    return r;
  }

  /* ---------- 5. COD -> prepaid discount ---------- */
  function codSettings(us) {
    const s = parseJ(us && us.v14Cod, {});
    return { enabled: !!s.enabled, percent: clamp(s.percent == null ? 5 : s.percent, 0, 50),
      freeDeliveryAbove: Math.max(0, money(num(s.freeDeliveryAbove))),
      deliveryCharge: Math.max(0, money(num(s.deliveryCharge))),
      note: String(s.note || '').slice(0, 160) };
  }
  function codQuote(settings, productAmount, deliveryCharge) {
    const product = Math.max(0, money(num(productAmount)));
    const delivery = deliveryCharge == null ? num(settings.deliveryCharge)
      : Math.max(0, money(num(deliveryCharge)));
    const codTotal = money(product + delivery);
    if (!settings.enabled || product <= 0)
      return { enabled: false, product, delivery, codTotal, prepaidTotal: codTotal,
        discount: 0, deliverySaved: 0, save: 0 };
    const discount = money(product * settings.percent / 100);
    const deliverySaved = settings.freeDeliveryAbove > 0 && product >= settings.freeDeliveryAbove
      ? delivery : 0;
    const prepaidTotal = Math.max(1, money(product - discount + delivery - deliverySaved));
    return { enabled: true, percent: settings.percent, product, delivery, codTotal,
      discount, deliverySaved, prepaidTotal, save: money(codTotal - prepaidTotal) };
  }

  /* ---------- 10. profit calculator ---------- */
  function profitCalc(b) {
    const sell = Math.max(0, money(num(b.sellPrice)));
    const cost = Math.max(0, money(num(b.productCost)));
    const delivery = Math.max(0, money(num(b.deliveryCost)));
    const packaging = Math.max(0, money(num(b.packagingCost)));
    const other = Math.max(0, money(num(b.otherCost)));
    const feePercent = clamp(b.feePercent, 0, 50);
    const returnPercent = clamp(b.returnPercent, 0, 100);
    const qty = Math.max(1, Math.floor(num(b.quantity, 1)));
    const fee = money(sell * feePercent / 100);
    const perOrderCost = money(cost + delivery + packaging + other + fee);
    const perOrderProfit = money(sell - perOrderCost);
    const delivered = qty * (1 - returnPercent / 100);
    const returned = qty - delivered;
    /* Returned orders still burn delivery + packaging. */
    const totalProfit = money(delivered * perOrderProfit - returned * (delivery + packaging));
    return { sellPrice: sell, productCost: cost, deliveryCost: delivery,
      packagingCost: packaging, otherCost: other, feePercent, fee, returnPercent,
      quantity: qty, perOrderCost, perOrderProfit,
      marginPercent: sell > 0 ? Math.round(perOrderProfit / sell * 1000) / 10 : 0,
      breakEvenPrice: perOrderCost,
      suggestedPrice20: perOrderCost > 0 ? money(perOrderCost / 0.8) : 0,
      suggestedPrice30: perOrderCost > 0 ? money(perOrderCost / 0.7) : 0,
      totalRevenue: money(delivered * sell), totalProfit,
      verdict: perOrderProfit > 0 ? 'profit' : perOrderProfit === 0 ? 'break-even' : 'loss' };
  }

  async function paymentsOf(uid, limit) {
    const refs = await R.zrevrange('user:' + uid + ':payments', 0, (limit || 200) - 1);
    return refs.length ? (await R.hgetallMany(refs.map(r => 'payment:' + r))).filter(Boolean) : [];
  }
  const payLink = ref => FRONTEND_BASE() + '/p/' + ref;

  /* ---------- 6. abandoned checkout recovery ---------- */
  function abandonedList(pays, now) {
    now = now || Date.now();
    return pays.filter(p => ['created', 'expired', 'failed'].includes(p.status) &&
        num(p.created) > now - 7 * 86400e3)
      .map(p => {
        const phone = last10(p.customerPhone || p.sender);
        const link = payLink(p.ref);
        const msg = 'আসসালামু আলাইকুম, আপনার পেমেন্টটি সম্পূর্ণ হয়নি। পরিমাণ ৳' +
          num(p.payAmount || p.amount) + '। এখানে পেমেন্ট করুন: ' + link;
        return { ref: p.ref, amount: num(p.payAmount || p.amount), status: p.status,
          note: p.note || '', customerName: p.customerName || '',
          customerPhone: p.customerPhone || '', customerEmail: p.customerEmail || '',
          created: num(p.created), remindedAt: num(p.v14RemindedAt),
          remindCount: num(p.v14RemindCount), link,
          waLink: phone.length === 10
            ? 'https://wa.me/880' + phone + '?text=' + encodeURIComponent(msg) : '',
          canEmail: !!p.customerEmail };
      }).sort((a, b) => b.created - a.created).slice(0, 50);
  }

  async function handle(seg, m, B, req, q) {
    if (seg[0] !== 'v14') return null;
    const a1 = seg[1] || '';
    const uid = needUser(req);
    const us = await R.hgetall('user:' + uid) || {};

    if (a1 === 'overview' && m === 'GET') {
      const pays = await paymentsOf(uid, 200);
      const paid = pays.filter(p => p.status === 'paid').slice(0, 20).map(p => ({
        ref: p.ref, amount: num(p.payAmount || p.amount), note: p.note || '',
        customerName: p.customerName || '', customerPhone: p.customerPhone || '',
        method: p.method || '', paidAt: num(p.paidAt || p.created) }));
      return { body: { version: 'v14',
        rotation: await rotationView(uid, us),
        cod: codSettings(us),
        abandoned: abandonedList(pays),
        repeatable: paid,
        profitPresets: parseJ(us.v14ProfitPresets, []),
        emailConfigured: !!emailProviderSet(),
        ocr: { engine: 'Tesseract.js (browser, CDN)', serverUpload: false,
          note: 'Screenshot stays on the customer device; OCR only fills TrxID/amount/sender fields. Confirmation still needs the normal SMS/merchant match.' } } };
    }
    if (a1 === 'rotation' && m === 'POST') {
      const s = { enabled: B.enabled !== false,
        strategy: B.strategy === 'round-robin' ? 'round-robin' : 'least-used',
        softPercent: clamp(B.softPercent == null ? 90 : B.softPercent, 50, 100) };
      await R.hset('user:' + uid, { v14Rotation: JSON.stringify(s) });
      await audit('v14-rotation', s.strategy + ' soft ' + s.softPercent + '%');
      return { body: { ok: true, rotation: await rotationView(uid, { ...us, v14Rotation: JSON.stringify(s) }) } };
    }
    if (a1 === 'cod' && m === 'POST') {
      const s = { enabled: !!B.enabled, percent: clamp(B.percent, 0, 50),
        freeDeliveryAbove: Math.max(0, money(num(B.freeDeliveryAbove))),
        deliveryCharge: Math.max(0, money(num(B.deliveryCharge))),
        note: String(B.note || '').slice(0, 160) };
      await R.hset('user:' + uid, { v14Cod: JSON.stringify(s) });
      return { body: { ok: true, cod: s } };
    }
    if (a1 === 'cod-quote' && m === 'POST')
      return { body: { quote: codQuote(codSettings(us), B.productAmount, B.deliveryCharge) } };
    if (a1 === 'cod-link' && m === 'POST') {
      const quote = codQuote(codSettings(us), B.productAmount, B.deliveryCharge);
      if (!quote.enabled) fail(422, 'Turn on COD to prepaid discount first, then create the link',
        'আগে COD থেকে prepaid ছাড় চালু করুন, তারপর লিংক বানান');
      if (quote.product <= 0) fail(422, 'Enter the product amount', 'পণ্যের পরিমাণ দিন');
      const note = (String(B.note || '').slice(0, 120) ||
        'Prepaid order (COD ৳' + quote.codTotal + ', save ৳' + quote.save + ')');
      const ref = await createPayment(uid, quote.prepaidTotal, note, '', '', {
        customerName: B.customerName, customerPhone: B.customerPhone,
        customerEmail: B.customerEmail, purpose: 'v14-cod-prepaid',
        discount: quote.save, source: 'v14-cod' });
      await R.hset('payment:' + ref, { v14CodQuote: JSON.stringify(quote) });
      return { body: { ok: true, ref, link: payLink(ref), quote } };
    }
    if (a1 === 'abandoned-remind' && m === 'POST') {
      const ref = String(B.ref || '').replace(/[^A-Za-z0-9]/g, '');
      const p = await R.hgetall('payment:' + ref);
      if (!p || String(p.uid) !== String(uid)) fail(404, 'Payment not found', 'পেমেন্ট পাওয়া যায়নি');
      if (p.status === 'paid') fail(409, 'This payment is already paid', 'এই পেমেন্ট ইতিমধ্যে পরিশোধিত');
      const item = abandonedList([p])[0];
      let emailSent = false, emailNote = '';
      if (B.channel === 'email') {
        if (!p.customerEmail) fail(422, 'No customer email on this payment', 'এই পেমেন্টে গ্রাহকের ইমেইল নেই');
        if (!emailProviderSet()) fail(422, 'Email provider is not configured yet — use the WhatsApp link instead',
          'ইমেইল প্রদানকারী এখনো সেট করা নেই — WhatsApp লিংক ব্যবহার করুন');
        const r = await sendEmail(p.customerEmail, 'Your payment is waiting — ' + (us.businessName || us.name || 'Kryo Pay'),
          'আপনার পেমেন্টটি সম্পূর্ণ হয়নি। পরিমাণ ৳' + num(p.payAmount || p.amount) +
          '। পেমেন্ট করুন: ' + payLink(ref));
        emailSent = !!(r && (r.ok || r.sent || r.id));
        emailNote = emailSent ? 'Email sent.' : 'Email provider did not confirm sending.';
      }
      await R.hset('payment:' + ref, { v14RemindedAt: Date.now(),
        v14RemindCount: num(p.v14RemindCount) + 1 });
      await audit('v14-abandoned-remind', ref + ' via ' + (B.channel || 'whatsapp-link'));
      return { body: { ok: true, ref, waLink: item ? item.waLink : '', emailSent, emailNote,
        note: 'WhatsApp opens as a wa.me link for you to tap send — Kryo Pay does not auto-send WhatsApp messages.' } };
    }
    if (a1 === 'repeat' && m === 'POST') {
      const srcRef = String(B.ref || '').replace(/[^A-Za-z0-9]/g, '');
      const p = await R.hgetall('payment:' + srcRef);
      if (!p || String(p.uid) !== String(uid)) fail(404, 'Payment not found', 'পেমেন্ট পাওয়া যায়নি');
      if (p.status !== 'paid') fail(409, 'Repeat is available from a paid payment', 'পরিশোধিত পেমেন্ট থেকেই আবার লিংক বানানো যাবে');
      const amount = B.amount != null && num(B.amount) > 0 ? money(num(B.amount))
        : num(p.baseAmount || p.amount);
      const ref = await createPayment(uid, amount,
        String(B.note || p.note || '').slice(0, 200), '', '', {
          customerName: p.customerName, customerPhone: p.customerPhone,
          customerEmail: p.customerEmail, purpose: 'v14-repeat',
          storeId: p.storeId || '', source: 'v14-repeat' });
      await R.hset('payment:' + ref, { v14RepeatOf: srcRef });
      const phone = last10(p.customerPhone || p.sender);
      const msg = 'আবার অর্ডারের জন্য পেমেন্ট লিংক: ' + payLink(ref) + ' (৳' + amount + ')';
      return { body: { ok: true, ref, link: payLink(ref), amount, repeatOf: srcRef,
        waLink: phone.length === 10 ? 'https://wa.me/880' + phone + '?text=' + encodeURIComponent(msg) : '' } };
    }
    if (a1 === 'profit' && m === 'POST')
      return { body: { result: profitCalc(B) } };
    if (a1 === 'profit-preset' && m === 'POST') {
      const presets = parseJ(us.v14ProfitPresets, []);
      const preset = { name: String(B.name || 'Preset').slice(0, 60),
        input: { sellPrice: num(B.sellPrice), productCost: num(B.productCost),
          deliveryCost: num(B.deliveryCost), packagingCost: num(B.packagingCost),
          otherCost: num(B.otherCost), feePercent: num(B.feePercent),
          returnPercent: num(B.returnPercent), quantity: Math.max(1, Math.floor(num(B.quantity, 1))) },
        result: profitCalc(B), savedAt: Date.now() };
      const next = [preset, ...presets.filter(x => x.name !== preset.name)].slice(0, 20);
      await R.hset('user:' + uid, { v14ProfitPresets: JSON.stringify(next) });
      return { body: { ok: true, presets: next } };
    }
    if (a1 === 'trx-check' && m === 'POST') {
      const r = await shieldCheck(uid, B.trx, B.ref || '__check__', true);
      return { body: { ok: r.ok, duplicate: !!r.duplicate } };
    }
    return null;
  }
  return { handle, rotationSettings, pickRotated, claimTrx, shieldCheck,
    assertTrxFree, codSettings, codQuote, profitCalc, abandonedList, normTrx };
};
