'use strict';
/* Kryo Pay differentiators backend.
   Routes: /api/diff/* (merchant, needUser) and /api/diff-public/* (public).
   Factory: module.exports = function (C) -> { handle(seg, m, B, req, q) }
   C = { R, fail, parseJ, money, rand, getGlobal, needUser, needAdmin, audit,
         pushNotif, pubPay, createPayment, origin, throttle, B7,
         merchantMethods, qrSvg, sha, FRONTEND_BASE, planPrices }
   Honesty rules: fee math states its assumptions, trust center reports only
   measured/stored data (no invented uptime %, merchant counts or reviews),
   setup assistant is rule-based (labelled, not AI) and never embeds a real key.
   Storage:
     diff:import:<uid>:<type>        list of imported records (JSON)
     diff:import:<uid>:summary       hash, per-type last import summary (JSON)
     product:<id> + user:<uid>:products   imported products (estore inventory;
                                          there is no premium2/prem2inv key yet)
     diff:fblink:<uid> / diff:cod:<uid>   lists of created commerce links
     diff:wacatalog:<uid>:<slug>     hash, WhatsApp catalog page data
     diff:wacatalog:slug:<slug>      string -> uid
     diff:commerce:<uid>             hash of commerce counters (JSON per tool) */
const crypto = require('crypto');

module.exports = function (C) {
  C = C || {};
  const R = C.R;
  if (!R || typeof R.cmd !== 'function') throw new Error('diff: C.R with cmd() is required');
  const fail = C.fail || ((c, en, bn) => { const e = new Error(en); e.http = c; e.bn = bn || en; throw e; });
  const parseJ = C.parseJ || ((v, d) => { try { const x = JSON.parse(v || ''); return x == null ? d : x; } catch { return d; } });
  const money = C.money || (v => Math.round(Number(v) * 100) / 100);
  const rand = C.rand || (n => crypto.randomBytes(n).toString('hex'));
  const getGlobal = C.getGlobal || (async () => ({}));
  const needUser = C.needUser || (() => fail(401, 'Please log in', 'লগইন করুন'));
  const audit = C.audit || (async () => {});
  const pushNotif = C.pushNotif || (async () => {});
  const origin = C.origin || (() => frontBase());
  const throttle = C.throttle || (async () => {});
  const sha = C.sha || (v => crypto.createHash('sha256').update(String(v)).digest('hex'));
  function frontBase() {
    try { const v = typeof C.FRONTEND_BASE === 'function' ? C.FRONTEND_BASE() : C.FRONTEND_BASE; if (v) return String(v).replace(/\/$/, ''); } catch {}
    return 'https://kryopay.kesug.com';
  }
  const baseOf = req => { try { return String(origin(req) || frontBase()).replace(/\/$/, ''); } catch { return frontBase(); } };
  const num = (v, d) => { const n = Number(String(v == null ? '' : v).replace(/[, ]/g, '')); return isFinite(n) ? n : (d || 0); };
  const str = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 200);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const emailOk = e => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(e || ''));
  const phoneDigits = v => String(v || '').replace(/\D/g, '');
  const bdPhone = v => { let d = phoneDigits(v); if (d.startsWith('880')) return d; if (d.startsWith('0')) return '88' + d; if (d.length === 10 && d.startsWith('1')) return '880' + d; return d; };
  const isoDay = t => new Date(t).toISOString().slice(0, 10);
  async function safe(fn, dflt) { try { const v = await fn(); return v == null ? dflt : v; } catch { return dflt; } }

  /* ================= CSV parse / export ================= */
  function parseCsv(text) {
    const s = String(text || '').replace(/^\uFEFF/, '');
    // delimiter sniff from first line (outside quotes)
    const firstLine = s.split(/\r?\n/, 1)[0] || '';
    let delim = ',', best = -1;
    for (const d of [',', ';', '\t']) {
      let n = 0, inQ = false;
      for (const ch of firstLine) { if (ch === '"') inQ = !inQ; else if (ch === d && !inQ) n++; }
      if (n > best) { best = n; delim = d; }
    }
    const rows = []; let row = [], field = '', inQ = false;
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (inQ) {
        if (ch === '"') { if (s[i + 1] === '"') { field += '"'; i++; } else inQ = false; }
        else field += ch;
      } else if (ch === '"') inQ = true;
      else if (ch === delim) { row.push(field); field = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && s[i + 1] === '\n') i++;
        row.push(field); field = '';
        if (row.some(c => String(c).trim() !== '')) rows.push(row);
        row = [];
      } else field += ch;
    }
    row.push(field);
    if (row.some(c => String(c).trim() !== '')) rows.push(row);
    return rows;
  }
  // Formula-injection safe cell: neutralise leading = + - @ tab CR | %
  const csvCell = v => {
    let s = String(v == null ? '' : v);
    if (/^[=+\-@\t\r|%]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  };
  const toCsv = rows => rows.map(r => r.map(csvCell).join(',')).join('\r\n');

  const HEADER_MAP = {
    products: {
      name: ['name', 'title', 'product', 'productname', 'item', 'itemname', 'producttitle'],
      price: ['price', 'amount', 'cost', 'rate', 'sellingprice', 'saleprice', 'unitprice', 'mrp'],
      stock: ['stock', 'qty', 'quantity', 'inventory', 'available', 'stockqty'],
      desc: ['desc', 'description', 'details', 'note'],
      sku: ['sku', 'code', 'productcode', 'barcode'],
    },
    customers: {
      name: ['name', 'customer', 'customername', 'fullname', 'client', 'buyer'],
      email: ['email', 'mail', 'emailaddress', 'customeremail'],
      phone: ['phone', 'mobile', 'contact', 'number', 'whatsapp', 'phonenumber', 'mobilenumber', 'customerphone'],
    },
    payments: {
      amount: ['amount', 'total', 'price', 'value', 'paid', 'paidamount'],
      date: ['date', 'created', 'paidat', 'time', 'datetime', 'transactiondate', 'createdat'],
      method: ['method', 'paymentmethod', 'gateway', 'channel', 'paymenttype', 'via'],
      status: ['status', 'state', 'paymentstatus'],
      ref: ['ref', 'reference', 'transactionid', 'trxid', 'trx', 'id', 'orderid', 'paymentid', 'invoice'],
      customer: ['customer', 'name', 'customername', 'buyer'],
      email: ['email', 'customeremail'],
      phone: ['phone', 'mobile', 'customerphone'],
      note: ['note', 'description', 'remark', 'details'],
    },
  };
  const normHeader = h => String(h || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  function mapHeaders(type, headerRow) {
    const map = HEADER_MAP[type]; const idx = {};
    headerRow.forEach((h, i) => {
      const nh = normHeader(h);
      for (const [field, aliases] of Object.entries(map)) {
        if (idx[field] === undefined && aliases.includes(nh)) idx[field] = i;
      }
    });
    return idx;
  }
  function parseDate(v) {
    const s = str(v, 40); if (!s) return 0;
    if (/^\d{10,13}$/.test(s)) { const n = Number(s); return s.length === 10 ? n * 1000 : n; }
    const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
    if (dmy) { const t = Date.UTC(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1])); return isFinite(t) ? t : 0; }
    const t = Date.parse(s); return isFinite(t) ? t : 0;
  }
  const normStatus = v => {
    const s = String(v || '').toLowerCase().trim();
    if (['paid', 'complete', 'completed', 'success', 'successful', 'done', 'settled'].includes(s)) return 'paid';
    if (['pending', 'created', 'processing', 'unpaid', 'due'].includes(s)) return 'pending';
    if (['failed', 'fail', 'cancelled', 'canceled', 'expired', 'refunded'].includes(s)) return s === 'refunded' ? 'refunded' : 'failed';
    return s ? s.slice(0, 30) : 'paid';
  };

  async function importList(uid, type) {
    const raw = await safe(() => R.lrange('diff:import:' + uid + ':' + type, 0, 4999), []);
    return (raw || []).map(x => parseJ(x, null)).filter(Boolean);
  }

  async function doImport(uid, B) {
    const type = str(B.type, 20).toLowerCase();
    if (!HEADER_MAP[type]) fail(422, 'type must be products, customers or payments', 'type হতে হবে products, customers বা payments');
    const csv = String(B.csv || '');
    if (!csv.trim()) fail(422, 'Paste or upload CSV content first', 'আগে CSV লিখুন বা আপলোড করুন');
    if (csv.length > 2000000) fail(413, 'CSV is too large (max about 2 MB)', 'CSV অনেক বড় (সর্বোচ্চ প্রায় ২ MB)');
    const rows = parseCsv(csv);
    if (rows.length < 2) fail(422, 'CSV needs a header row and at least one data row', 'CSV-তে header row ও অন্তত একটি data row লাগবে');
    const idx = mapHeaders(type, rows[0]);
    const required = { products: ['name', 'price'], customers: [], payments: ['amount'] }[type];
    for (const f of required) {
      if (idx[f] === undefined) fail(422, 'Missing required column: ' + f + ' (headers found: ' + rows[0].join(', ') + ')',
        'প্রয়োজনীয় কলাম নেই: ' + f);
    }
    if (type === 'customers' && idx.name === undefined && idx.email === undefined && idx.phone === undefined) {
      fail(422, 'Customers CSV needs a name, email or phone column', 'Customers CSV-তে name, email বা phone কলাম লাগবে');
    }
    const MAX_ROWS = 1000;
    const dataRows = rows.slice(1);
    const errors = [];
    let skipped = 0;
    if (dataRows.length > MAX_ROWS) {
      skipped += dataRows.length - MAX_ROWS;
      errors.push('Only the first ' + MAX_ROWS + ' rows were imported; ' + (dataRows.length - MAX_ROWS) + ' extra rows were skipped (cap).');
    }
    const get = (row, field) => idx[field] === undefined ? '' : str(row[idx[field]], 500);
    // dedupe against what is already imported + within this file
    const existing = await importList(uid, type);
    const seen = new Set(existing.map(r => r.dedupeKey).filter(Boolean));
    const records = [];
    const now = Date.now();
    dataRows.slice(0, MAX_ROWS).forEach((row, i) => {
      const line = i + 2;
      let rec = null;
      if (type === 'products') {
        const name = get(row, 'name').slice(0, 120);
        const price = money(num(get(row, 'price'), NaN));
        const stockRaw = get(row, 'stock');
        const stock = stockRaw === '' ? null : Math.max(0, Math.floor(num(stockRaw)));
        if (!name) { errors.push('Line ' + line + ': product name is empty'); skipped++; return; }
        if (!isFinite(price) || price < 1 || price > 500000) { errors.push('Line ' + line + ': price must be 1-500000'); skipped++; return; }
        rec = { name, price, stock, desc: get(row, 'desc').slice(0, 1000), sku: get(row, 'sku').slice(0, 60) };
        rec.dedupeKey = 'p:' + (rec.sku ? rec.sku.toLowerCase() : name.toLowerCase() + '|' + price);
      } else if (type === 'customers') {
        const name = get(row, 'name').slice(0, 100);
        const email = get(row, 'email').toLowerCase().slice(0, 120);
        const phone = get(row, 'phone').replace(/[^0-9+]/g, '').slice(0, 15);
        if (!name && !email && !phone) { errors.push('Line ' + line + ': customer has no name, email or phone'); skipped++; return; }
        if (email && !emailOk(email)) { errors.push('Line ' + line + ': invalid email ' + email); skipped++; return; }
        rec = { name, email, phone };
        rec.dedupeKey = 'c:' + (email || phoneDigits(phone) || name.toLowerCase());
      } else {
        const amount = money(num(get(row, 'amount'), NaN));
        if (!isFinite(amount) || amount <= 0) { errors.push('Line ' + line + ': amount must be above 0'); skipped++; return; }
        const at = parseDate(get(row, 'date')) || now;
        rec = {
          amount, at, date: isoDay(at), method: get(row, 'method').slice(0, 40).toLowerCase(),
          status: normStatus(get(row, 'status')), ref: get(row, 'ref').slice(0, 60),
          customer: get(row, 'customer').slice(0, 100), email: get(row, 'email').toLowerCase().slice(0, 120),
          phone: get(row, 'phone').replace(/[^0-9+]/g, '').slice(0, 15), note: get(row, 'note').slice(0, 200),
          source: 'imported-history',
        };
        rec.dedupeKey = rec.ref ? 'pay:' + rec.ref.toLowerCase()
          : 'pay:' + amount + '|' + at + '|' + (rec.email || phoneDigits(rec.phone) || rec.customer.toLowerCase());
      }
      if (seen.has(rec.dedupeKey)) { skipped++; errors.push('Line ' + line + ': duplicate, skipped'); return; }
      seen.add(rec.dedupeKey);
      rec.id = 'imp_' + rand(5);
      rec.importedAt = now;
      records.push(rec);
    });

    // products also become real estore inventory records (product:<id>)
    let inventoryCreated = 0;
    if (type === 'products') {
      for (const rec of records) {
        try {
          const id = String(await R.incr('seq:product'));
          await R.hset('product:' + id, {
            id, uid: String(uid), name: rec.name, desc: rec.desc || '', price: rec.price,
            stock: rec.stock === null ? '' : String(rec.stock), image: '', enabled: '1',
            deleted: '', created: now, updated: now, sku: rec.sku || '', imported: '1',
          });
          await R.sadd('user:' + uid + ':products', id);
          rec.productId = id;
          inventoryCreated++;
        } catch { errors.push('Inventory record failed for ' + rec.name); }
      }
    }
    for (const rec of records) await R.lpush('diff:import:' + uid + ':' + type, JSON.stringify(rec));
    await safe(() => R.ltrim('diff:import:' + uid + ':' + type, 0, 4999));
    const summary = {
      type, imported: records.length, skipped, errors: errors.slice(0, 50),
      errorCount: errors.length, inventoryCreated, at: now,
      totalStored: existing.length + records.length,
    };
    await safe(() => R.hset('diff:import:' + uid + ':summary', { [type]: JSON.stringify(summary) }));
    await safe(() => audit('diff-import', uid + ' ' + type + ' imported=' + records.length + ' skipped=' + skipped));
    return { ok: true, ...summary, records: records.slice(0, 20) };
  }

  async function importsSummary(uid) {
    const sumHash = await safe(() => R.hgetall('diff:import:' + uid + ':summary'), {}) || {};
    const out = {};
    for (const type of ['products', 'customers', 'payments']) {
      const list = await importList(uid, type);
      out[type] = {
        count: list.length,
        last: parseJ(sumHash[type], null),
        recent: list.slice(0, 20),
        revenue: type === 'payments' ? money(list.filter(r => r.status === 'paid').reduce((a, r) => a + num(r.amount), 0)) : undefined,
      };
    }
    return { ok: true, imports: out, cap: 1000 };
  }

  async function importExport(uid, type) {
    if (!HEADER_MAP[type]) fail(422, 'type must be products, customers or payments', 'type হতে হবে products, customers বা payments');
    const list = await importList(uid, type);
    const cols = {
      products: [['name', r => r.name], ['price', r => r.price], ['stock', r => r.stock == null ? '' : r.stock], ['desc', r => r.desc], ['sku', r => r.sku]],
      customers: [['name', r => r.name], ['email', r => r.email], ['phone', r => r.phone]],
      payments: [['amount', r => r.amount], ['date', r => r.date || (r.at ? isoDay(r.at) : '')], ['method', r => r.method], ['status', r => r.status], ['ref', r => r.ref], ['customer', r => r.customer], ['email', r => r.email], ['phone', r => r.phone], ['note', r => r.note]],
    }[type];
    return toCsv([cols.map(c => c[0]), ...list.map(r => cols.map(c => c[1](r)))]);
  }

  /* ================= fee calculator ================= */
  async function feeCalc(B) {
    const g = await safe(() => getGlobal(), {}) || {};
    let planDefault = 499;
    try { if (C.planPrices) planDefault = num(C.planPrices(g).starter, 499) || 499; } catch {}
    const pick = (v, dflt) => (v === undefined || v === null || v === '' ? dflt : num(v, NaN));
    const monthlySales = pick(B.monthlySales, 100000);
    const avgTicket = pick(B.avgTicket, 500);
    const competitorPct = pick(B.competitorPct, 2);
    const competitorFlatMonthly = pick(B.competitorFlatMonthly, 0);
    const competitorFlatPerTxn = pick(B.competitorFlatPerTxn, 0);
    const kryoPlanMonthly = pick(B.kryoPlanMonthly, planDefault);
    const bad = (v, min, max) => !isFinite(v) || v < min || v > max;
    if (bad(monthlySales, 0, 1000000000) || bad(avgTicket, 0, 10000000) || bad(competitorPct, 0, 100) ||
        bad(competitorFlatMonthly, 0, 10000000) || bad(competitorFlatPerTxn, 0, 100000) || bad(kryoPlanMonthly, 0, 10000000)) {
      fail(422, 'Fee calculator inputs are out of range', 'Fee calculator-এর ইনপুট সীমার বাইরে');
    }
    const transactions = avgTicket > 0 ? Math.round(monthlySales / avgTicket) : 0;
    const competitorCommission = money(monthlySales * competitorPct / 100);
    const competitorTxnFees = money(transactions * competitorFlatPerTxn);
    const competitorCost = money(competitorCommission + competitorTxnFees + competitorFlatMonthly);
    const kryoCommission = 0;
    const kryoCost = money(kryoPlanMonthly);
    const saving = money(competitorCost - kryoCost);
    const breakEvenSales = competitorPct > 0
      ? money(Math.max(0, (kryoPlanMonthly - competitorFlatMonthly) / (competitorPct / 100))) : null;
    return {
      ok: true, currency: 'BDT',
      inputs: { monthlySales, avgTicket, transactions, competitorPct, competitorFlatMonthly, competitorFlatPerTxn, kryoPlanMonthly },
      kryo: { planMonthly: kryoCost, commissionPct: 0, commission: kryoCommission, totalMonthly: kryoCost, totalYearly: money(kryoCost * 12) },
      competitor: { commission: competitorCommission, txnFees: competitorTxnFees, flatMonthly: competitorFlatMonthly, totalMonthly: competitorCost, totalYearly: money(competitorCost * 12) },
      savingMonthly: saving, savingYearly: money(saving * 12),
      savingPct: competitorCost > 0 ? Math.round(saving / competitorCost * 1000) / 10 : 0,
      breakEvenSales,
      cheaper: saving > 0 ? 'kryo' : saving < 0 ? 'competitor' : 'equal',
      assumptions: [
        'Kryo Pay model: flat monthly plan only, 0% gateway commission on direct MFS payments to your own bKash/Nagad/Rocket number.',
        'Competitor numbers are the values you entered (defaults are editable examples, not a claim about any named company).',
        'Not included: MFS provider cash-out or merchant charges, bank charges, taxes, SMS or other third-party costs.',
      ],
      assumptionsBn: [
        'Kryo Pay মডেল: শুধু মাসিক প্ল্যান, নিজের bKash/Nagad/Rocket নম্বরে সরাসরি পেমেন্টে গেটওয়ে কমিশন ০%।',
        'প্রতিযোগীর সংখ্যা আপনার দেওয়া মান (ডিফল্টগুলো বদলানো যায় এমন উদাহরণ, কোনো নির্দিষ্ট কোম্পানি সম্পর্কে দাবি নয়)।',
        'এর মধ্যে নেই: MFS প্রোভাইডারের cash-out বা merchant চার্জ, ব্যাংক চার্জ, ট্যাক্স, SMS বা অন্য তৃতীয় পক্ষের খরচ।',
      ],
    };
  }

  /* ================= commerce suite ================= */
  async function commerceBump(uid, tool, rec) {
    await safe(async () => {
      const h = await R.hgetall('diff:commerce:' + uid) || {};
      const cur = parseJ(h[tool], { count: 0 });
      cur.count = num(cur.count) + 1; cur.lastAt = Date.now(); if (rec) cur.last = rec;
      await R.hset('diff:commerce:' + uid, { [tool]: JSON.stringify(cur) });
    });
  }
  async function commerceStatus(uid, req) {
    const h = await safe(() => R.hgetall('diff:commerce:' + uid), {}) || {};
    const catalogs = await safe(() => R.lrange('diff:wacatalogs:' + uid, 0, 49), []) || [];
    const tool = (key, name, nameBn, endpoint, desc) => ({
      key, name, nameBn, endpoint, desc, status: 'ready',
      created: num(parseJ(h[key], {}).count), lastAt: num(parseJ(h[key], {}).lastAt) || null,
    });
    return {
      ok: true,
      tools: [
        tool('fb-link', 'Facebook comment payment link', 'Facebook কমেন্ট পেমেন্ট লিংক', 'POST /api/diff/commerce/fb-link',
          'Create a payment link plus ready-to-paste Bangla/English comment text with your keyword.'),
        tool('wa-catalog', 'WhatsApp catalog', 'WhatsApp ক্যাটালগ', 'POST /api/diff/commerce/wa-catalog',
          'Build a catalog page and a wa.me share text with item prices.'),
        tool('cod', 'COD advance payment', 'COD অগ্রিম পেমেন্ট', 'POST /api/diff/commerce/cod',
          'Take an advance percentage now, collect the rest on delivery.'),
      ],
      catalogs: catalogs.map(x => parseJ(x, null)).filter(Boolean),
      base: baseOf(req),
    };
  }
  function needCreatePayment() {
    if (typeof C.createPayment !== 'function') fail(503, 'Payment creation is not available', 'পেমেন্ট তৈরি এখন পাওয়া যাচ্ছে না');
    return C.createPayment;
  }
  async function fbLink(uid, B, req) {
    const amount = money(num(B.amount, NaN));
    if (!isFinite(amount) || amount < 1 || amount > 500000) fail(422, 'Amount must be 1-500000', 'পরিমাণ ১-৫০০০০০ হতে হবে');
    const note = str(B.note, 200) || 'Facebook order';
    const keyword = str(B.keyword, 40).replace(/[^\p{L}\p{N} _-]/gu, '') || 'ORDER';
    const ref = await needCreatePayment()(uid, amount, note, '', '', {
      source: 'diff-fb-link', metadata: { diff: 'fb-link', keyword },
      customerPhone: str(B.customerPhone, 15), customerName: str(B.customerName, 100),
    });
    const checkoutUrl = baseOf(req) + '/app.html#/c/' + ref;
    const commentText = keyword + ' - ' + note + ' - BDT ' + amount + '. Pay here: ' + checkoutUrl;
    const commentTextBn = keyword + ' - ' + note + ' - ' + amount + ' টাকা। পেমেন্ট করুন এখানে: ' + checkoutUrl;
    const rec = { ref, amount, note, keyword, checkoutUrl, at: Date.now() };
    await safe(() => R.lpush('diff:fblink:' + uid, JSON.stringify(rec)));
    await safe(() => R.ltrim('diff:fblink:' + uid, 0, 199));
    await commerceBump(uid, 'fb-link', { ref, amount });
    return { ok: true, ...rec, commentText, commentTextBn };
  }
  async function waCatalog(uid, B, req) {
    const itemsIn = Array.isArray(B.items) ? B.items : [];
    if (!itemsIn.length || itemsIn.length > 50) fail(422, 'Add 1-50 catalog items', '১-৫০টি ক্যাটালগ আইটেম দিন');
    const items = itemsIn.map((it, i) => {
      const name = str(it && it.name, 120);
      const price = money(num(it && it.price, NaN));
      if (!name || !isFinite(price) || price < 0) fail(422, 'Item ' + (i + 1) + ' needs a name and a valid price', 'আইটেম ' + (i + 1) + '-এ নাম ও সঠিক দাম লাগবে');
      return { name, price, desc: str(it.desc, 300) };
    });
    const us = await safe(() => R.hgetall('user:' + uid), {}) || {};
    const title = str(B.title, 100) || us.businessName || us.name || 'Catalog';
    const phone = bdPhone(B.phone || us.supportWhatsapp || us.phone || '');
    let slug = str(B.slug, 40).toLowerCase().replace(/[^a-z0-9-]/g, '').replace(/^-+|-+$/g, '');
    if (slug.length < 3) slug = 'cat-' + rand(4).toLowerCase();
    const owner = await safe(() => R.get('diff:wacatalog:slug:' + slug), null);
    if (owner && String(owner) !== String(uid)) fail(409, 'This catalog slug is taken. Choose another.', 'এই catalog slug অন্য কেউ নিয়েছে। অন্য slug বাছুন।');
    const page = { slug, uid: String(uid), title, phone, items, created: Date.now() };
    await R.hset('diff:wacatalog:' + uid + ':' + slug, {
      slug, uid: String(uid), title, phone, items: JSON.stringify(items), created: page.created,
    });
    await R.set('diff:wacatalog:slug:' + slug, String(uid));
    await safe(() => R.lpush('diff:wacatalogs:' + uid, JSON.stringify({ slug, title, itemCount: items.length, at: page.created })));
    await safe(() => R.ltrim('diff:wacatalogs:' + uid, 0, 49));
    const catalogUrl = baseOf(req) + '/app.html#/catalog/' + slug;
    const lines = [title, ...items.map(it => '- ' + it.name + ': BDT ' + it.price), 'Order / pay: ' + catalogUrl];
    const shareText = lines.join('\n');
    const waUrl = 'https://wa.me/' + (phone || '') + '?text=' + encodeURIComponent(shareText);
    await commerceBump(uid, 'wa-catalog', { slug, itemCount: items.length });
    return { ok: true, slug, catalogUrl, apiUrl: baseOf(req) + '/api/diff-public/catalog/' + slug, waUrl, shareText, page };
  }
  async function codAdvance(uid, B, req) {
    const amount = money(num(B.amount, NaN));
    if (!isFinite(amount) || amount < 1 || amount > 500000) fail(422, 'Amount must be 1-500000', 'পরিমাণ ১-৫০০০০০ হতে হবে');
    let advancePct = B.advancePct === undefined || B.advancePct === '' ? 20 : num(B.advancePct, NaN);
    if (!isFinite(advancePct) || advancePct <= 0 || advancePct > 100) fail(422, 'advancePct must be 1-100', 'advancePct ১-১০০ হতে হবে');
    advancePct = Math.round(advancePct * 10) / 10;
    const advance = Math.max(1, money(amount * advancePct / 100));
    const due = money(amount - advance);
    const customerPhone = str(B.customerPhone, 15).replace(/[^0-9+]/g, '');
    const note = str(B.note, 200) || 'COD advance';
    const ref = await needCreatePayment()(uid, advance, note + ' (advance ' + advancePct + '% of BDT ' + amount + ')', '', '', {
      source: 'diff-cod', customerPhone, customerName: str(B.customerName, 100),
      metadata: { diff: 'cod', total: amount, advancePct, due },
    });
    const checkoutUrl = baseOf(req) + '/app.html#/c/' + ref;
    const rec = { ref, total: amount, advance, advancePct, due, customerPhone, checkoutUrl, at: Date.now() };
    await safe(() => R.lpush('diff:cod:' + uid, JSON.stringify(rec)));
    await safe(() => R.ltrim('diff:cod:' + uid, 0, 199));
    await commerceBump(uid, 'cod', { ref, advance });
    return { ok: true, ...rec };
  }

  /* ================= shared payment loading ================= */
  async function loadPayments(uid, cap) {
    const refs = await safe(() => R.zrevrange('user:' + uid + ':payments', 0, (cap || 2000) - 1), []) || [];
    if (!refs.length) return [];
    const pays = await safe(() => R.hgetallMany(refs.map(r => 'payment:' + r)), []) || [];
    return pays.filter(Boolean);
  }
  const payAmt = p => num(p.payAmount || p.amount);
  const payAt = p => num(p.paidAt || p.created);

  /* ================= commerce OS ================= */
  async function commerceOs(uid) {
    const section = async fn => { try { return await fn(); } catch { return { count: 0, revenue: 0, available: false }; } };
    const pays = await loadPayments(uid, 2000);
    const paid = pays.filter(p => p.status === 'paid');
    const payments = {
      count: pays.length, paidCount: paid.length,
      revenue: money(paid.reduce((a, p) => a + payAmt(p), 0)),
      pendingCount: pays.filter(p => ['created', 'verifying'].includes(p.status)).length,
    };
    const digitalOrders = await section(async () => {
      const ids = await R.zrevrange('user:' + uid + ':dorders', 0, 999);
      const orders = ids.length ? (await R.hgetallMany(ids.map(i => 'dorder:' + i))).filter(Boolean) : [];
      const done = orders.filter(o => ['paid', 'delivered', 'completed'].includes(o.status));
      return { count: orders.length, paidCount: done.length, revenue: money(done.reduce((a, o) => a + num(o.amount), 0)), available: true };
    });
    // sixth6: s6course/s6event/s6service items + s6order orders grouped by kind
    const s6Orders = await section(async () => {
      const ids = await R.smembers('s6order:user:' + uid);
      const orders = ids.length ? (await R.hgetallMany(ids.map(i => 's6order:' + i))).filter(x => x && x.deleted !== '1') : [];
      return { orders, available: true };
    });
    const s6Group = (kinds, itemKind) => section(async () => {
      const orders = (s6Orders.orders || []).filter(o => kinds.includes(o.kind));
      const done = orders.filter(o => ['paid', 'confirmed', 'advance_paid', 'delivered'].includes(o.status));
      const itemIds = itemKind ? await R.smembers('s6' + itemKind + ':user:' + uid) : [];
      return {
        items: itemIds.length, count: orders.length, paidCount: done.length,
        revenue: money(done.reduce((a, o) => a + num(o.amount), 0)), available: true,
      };
    });
    const courses = await s6Group(['course'], 'course');
    const tickets = await s6Group(['ticket'], 'event');
    const bookings = await s6Group(['booking'], 'service');
    const inventory = await section(async () => {
      const ids = await R.smembers('user:' + uid + ':products');
      const prods = ids.length ? (await R.hgetallMany(ids.map(i => 'product:' + i))).filter(x => x && x.deleted !== '1') : [];
      const imported = await importList(uid, 'products');
      return {
        count: prods.length, importedCount: imported.length,
        stockUnits: prods.reduce((a, p) => a + (p.stock === '' || p.stock === undefined ? 0 : num(p.stock)), 0),
        lowStock: prods.filter(p => p.stock !== '' && p.stock !== undefined && num(p.stock) <= 5).length,
        available: true,
      };
    });
    const stores = await section(async () => {
      const ids = await R.smembers('user:' + uid + ':stores');
      const sts = ids.length ? (await R.hgetallMany(ids.map(i => 'store:' + i))).filter(x => x && x.deleted !== '1') : [];
      return { count: sts.length, available: true };
    });
    const customers = await section(async () => {
      const imported = await importList(uid, 'customers');
      const buyers = new Set(paid.map(p => (p.customerEmail || p.customerPhone || '').toLowerCase()).filter(Boolean));
      return { importedCount: imported.length, payingCustomers: buyers.size, available: true };
    });
    return {
      ok: true, at: Date.now(),
      payments, digitalOrders, courses, tickets, bookings, inventory, stores, customers,
      // Payments revenue is the single money total; section revenues are subsets
      // of it (course/ticket/digital payments are also payment records).
      totalRevenue: payments.revenue,
      note: 'totalRevenue counts paid payments once. Digital/course/ticket/booking revenue is a breakdown of the same money, not extra.',
      noteBn: 'totalRevenue-তে paid পেমেন্ট একবারই গণনা হয়। Digital/course/ticket/booking revenue একই টাকার ভাগ, অতিরিক্ত নয়।',
    };
  }

  /* ================= limit intelligence ================= */
  async function limitIntel(uid) {
    if (typeof C.merchantMethods !== 'function') fail(503, 'Method limits are not available', 'মেথড লিমিট এখন পাওয়া যাচ্ছে না');
    const methods = await C.merchantMethods(uid, '', 0) || [];
    const pays = await loadPayments(uid, 2000);
    const now = Date.now();
    const dayStart = new Date(); dayStart.setHours(0, 0, 0, 0);
    const weekAgo = now - 7 * 86400000;
    // last-7-day paid volume per method|number (for the daily rate)
    const weekVol = {};
    for (const p of pays) {
      if (p.status !== 'paid' || !p.method || !p.receiverNumber) continue;
      const at = payAt(p); if (at < weekAgo || at > now) continue;
      const k = p.method + '|' + p.receiverNumber;
      weekVol[k] = (weekVol[k] || 0) + payAmt(p);
    }
    const entries = [];
    for (const m of methods) {
      const numbers = Array.isArray(m.numbers) && m.numbers.length ? m.numbers
        : (m.configured ? [{ number: m.selectedNumber || m.number || '', dayUsed: 0, monthUsed: 0, limitDay: m.limitDay, limitMonth: m.limitMonth }] : []);
      for (const n of numbers) {
        const limitDay = num(n.limitDay != null ? n.limitDay : m.limitDay);
        const limitMonth = num(n.limitMonth != null ? n.limitMonth : m.limitMonth);
        const dayUsed = money(num(n.dayUsed));
        const monthUsed = money(num(n.monthUsed));
        const dayLeft = limitDay > 0 ? money(Math.max(0, limitDay - dayUsed)) : null;
        const monthLeft = limitMonth > 0 ? money(Math.max(0, limitMonth - monthUsed)) : null;
        const dayPct = limitDay > 0 ? Math.min(100, Math.round(dayUsed / limitDay * 1000) / 10) : 0;
        const monthPct = limitMonth > 0 ? Math.min(100, Math.round(monthUsed / limitMonth * 1000) / 10) : 0;
        const pct = Math.max(dayPct, monthPct);
        const avgDaily7 = money((weekVol[m.key + '|' + n.number] || 0) / 7);
        // rate = faster of today's pace and the 7-day average (linear estimate)
        const dailyRate = money(Math.max(dayUsed, avgDaily7));
        let predictedFullDate = null, predictedFullInDays = null;
        if (monthLeft !== null && dailyRate > 0) {
          predictedFullInDays = Math.round(monthLeft / dailyRate * 10) / 10;
          predictedFullDate = isoDay(now + (monthLeft / dailyRate) * 86400000);
        }
        let predictedDayFullAt = null;
        const elapsedH = Math.max(0.25, (now - dayStart.getTime()) / 3600000);
        if (dayLeft !== null && dayUsed > 0 && dayLeft > 0) {
          const perHour = dayUsed / elapsedH;
          const atMs = now + (dayLeft / perHour) * 3600000;
          if (atMs < dayStart.getTime() + 86400000) predictedDayFullAt = new Date(atMs).toISOString();
        }
        const warningLevel = pct >= 100 ? 'full' : pct >= 90 ? 'critical' : pct >= 75 ? 'warning' : pct >= 50 ? 'watch' : 'ok';
        entries.push({
          method: m.key, methodName: m.name || m.key, number: n.number || '',
          dayUsed, monthUsed, limitDay, limitMonth, dayLeft, monthLeft,
          dayPercent: dayPct, monthPercent: monthPct,
          usageRatePerDay: dailyRate, avgDaily7, todayUsed: dayUsed,
          predictedFullDate, predictedFullInDays, predictedDayFullAt,
          warningLevel, eligible: n.eligible !== false && warningLevel !== 'full',
        });
      }
    }
    entries.sort((a, b) => Math.max(b.dayPercent, b.monthPercent) - Math.max(a.dayPercent, a.monthPercent));
    return {
      ok: true, at: now, entries,
      summary: {
        numbers: entries.length,
        full: entries.filter(e => e.warningLevel === 'full').length,
        critical: entries.filter(e => e.warningLevel === 'critical').length,
        warning: entries.filter(e => e.warningLevel === 'warning').length,
      },
      note: 'Prediction is a linear estimate from today usage and the last 7 days average. Limit 0 means unlimited (remaining shown as null).',
      noteBn: 'পূর্বাভাস আজকের ব্যবহার ও শেষ ৭ দিনের গড় থেকে সরলরৈখিক অনুমান। লিমিট ০ মানে সীমাহীন।',
    };
  }

  /* ================= Bangla setup assistant (rule-based) ================= */
  function setupAssistant(B, req) {
    const platform = ['php', 'js', 'wordpress', 'custom'].includes(str(B.platform, 20).toLowerCase())
      ? str(B.platform, 20).toLowerCase() : 'custom';
    const lang = str(B.lang, 5).toLowerCase() === 'en' ? 'en' : 'bn';
    const amount = money(num(B.amount)) >= 1 ? money(num(B.amount)) : 500;
    const base = baseOf(req);
    const KEY = 'YOUR_API_KEY';
    const snippets = {
      php: [
        '<?php',
        '// Kryo Pay - create a payment (PHP, cURL)',
        '$apiKey = "' + KEY + '"; // Dashboard > API Keys theke nin, code-e public korben na',
        '$ch = curl_init("' + base + '/api/create");',
        'curl_setopt_array($ch, [',
        '  CURLOPT_POST => true, CURLOPT_RETURNTRANSFER => true,',
        '  CURLOPT_HTTPHEADER => ["Content-Type: application/json", "X-API-Key: $apiKey"],',
        '  CURLOPT_POSTFIELDS => json_encode([',
        '    "amount" => ' + amount + ', "note" => "Order #123",',
        '    "callback_url" => "https://your-site.com/payment-callback",',
        '    "customer_name" => "Customer Name", "customer_phone" => "01XXXXXXXXX",',
        '  ]),',
        ']);',
        '$res = json_decode(curl_exec($ch), true);',
        '// Customer-ke checkout page-e pathan:',
        'header("Location: " . $res["checkout_url"]);',
        '// Verify later: GET ' + base + '/api/verify?ref=REF  (header X-API-Key)',
      ].join('\n'),
      js: [
        '// Kryo Pay - create a payment (Node.js / server-side JS)',
        'const API_KEY = "' + KEY + '"; // server env-e rakhun, browser-e noy',
        'const res = await fetch("' + base + '/api/create", {',
        '  method: "POST",',
        '  headers: { "Content-Type": "application/json", "X-API-Key": API_KEY },',
        '  body: JSON.stringify({',
        '    amount: ' + amount + ', note: "Order #123",',
        '    callback_url: "https://your-site.com/payment-callback",',
        '    customer_name: "Customer Name", customer_phone: "01XXXXXXXXX",',
        '  }),',
        '});',
        'const data = await res.json();',
        '// Customer-ke checkout page-e pathan: data.checkout_url',
        '// Verify later: GET ' + base + '/api/verify?ref=REF  (header X-API-Key)',
      ].join('\n'),
      wordpress: [
        'WordPress / WooCommerce setup:',
        '1. Plugin zip download korun: ' + base + '/downloads/kryopay-woocommerce.zip',
        '2. WordPress Admin > Plugins > Add New > Upload Plugin > zip-ti upload kore Activate korun.',
        '3. WooCommerce > Settings > Payments > Kryo Pay > Enable korun.',
        '4. API Key field-e "' + KEY + '" er jaygay Dashboard theke neya apnar asol API key bosan.',
        '5. Test order diye checkout-e bKash/Nagad number dekhacche kina check korun.',
      ].join('\n'),
      custom: [
        '# Kryo Pay REST API (any platform)',
        '# 1) Create payment:',
        'curl -X POST ' + base + '/api/create \\',
        '  -H "Content-Type: application/json" -H "X-API-Key: ' + KEY + '" \\',
        '  -d \'{"amount":' + amount + ',"note":"Order #123","callback_url":"https://your-site.com/payment-callback"}\'',
        '# Response: { "ref": "...", "checkout_url": "..." } - customer-ke checkout_url-e pathan.',
        '# 2) Verify payment:',
        'curl "' + base + '/api/verify?ref=REF" -H "X-API-Key: ' + KEY + '"',
        '# 3) callback_url-e paid hole server theke notification asbe; tarpor verify diye nischit hon.',
      ].join('\n'),
    };
    const stepsBn = {
      php: ['Dashboard > API Keys থেকে API key নিন (key কখনো public code-এ রাখবেন না)।',
        'নিচের PHP snippet আপনার server-এ বসান, YOUR_API_KEY বদলে আসল key দিন।',
        'amount ও note আপনার order অনুযায়ী বদলান।',
        'Response-এর checkout_url-এ customer-কে redirect করুন।',
        'Payment শেষে callback আসবে; /api/verify দিয়ে যাচাই করে order confirm করুন।'],
      js: ['Dashboard > API Keys থেকে API key নিন, server environment variable-এ রাখুন।',
        'নিচের JS snippet server-side (Node.js) code-এ বসান, YOUR_API_KEY বদলান।',
        'amount ও note আপনার order অনুযায়ী বদলান।',
        'Response-এর checkout_url-এ customer-কে পাঠান।',
        'Callback পেলে /api/verify দিয়ে যাচাই করে order confirm করুন।'],
      wordpress: ['Plugin zip download করুন (নিচের snippet-এ link আছে)।',
        'WordPress Admin > Plugins > Add New > Upload করে Activate করুন।',
        'WooCommerce > Settings > Payments > Kryo Pay enable করুন।',
        'Dashboard থেকে API key নিয়ে plugin settings-এ বসান।',
        'একটি test order দিয়ে checkout ঠিকমতো আসছে কিনা দেখুন।'],
      custom: ['Dashboard > API Keys থেকে API key নিন।',
        'POST /api/create-এ amount, note, callback_url পাঠান (X-API-Key header সহ)।',
        'Response-এর checkout_url-এ customer-কে পাঠান।',
        'Paid হলে callback_url-এ notification যাবে।',
        'GET /api/verify?ref=REF দিয়ে যাচাই করে order confirm করুন।'],
    };
    const stepsEn = {
      php: ['Get your API key from Dashboard > API Keys (never put it in public code).',
        'Put the PHP snippet on your server and replace YOUR_API_KEY with your real key.',
        'Change amount and note to match your order.',
        'Redirect the customer to the checkout_url from the response.',
        'After payment a callback arrives; confirm the order only after /api/verify says paid.'],
      js: ['Get your API key from Dashboard > API Keys and keep it in a server env variable.',
        'Put the JS snippet in server-side (Node.js) code and replace YOUR_API_KEY.',
        'Change amount and note to match your order.',
        'Send the customer to the checkout_url from the response.',
        'On callback, confirm the order only after /api/verify says paid.'],
      wordpress: ['Download the plugin zip (link in the snippet below).',
        'WordPress Admin > Plugins > Add New > Upload, then Activate.',
        'Enable Kryo Pay under WooCommerce > Settings > Payments.',
        'Paste the API key from your Dashboard into the plugin settings.',
        'Place a test order and check the checkout page.'],
      custom: ['Get your API key from Dashboard > API Keys.',
        'POST /api/create with amount, note, callback_url and the X-API-Key header.',
        'Send the customer to the checkout_url from the response.',
        'A notification is sent to callback_url when paid.',
        'Verify with GET /api/verify?ref=REF before confirming the order.'],
    };
    return {
      ok: true, platform, lang, amount,
      assistantType: 'rule-based', ai: false,
      label: 'Rule-based setup guide (not AI)',
      labelBn: 'নিয়ম-ভিত্তিক সেটআপ গাইড (AI নয়)',
      steps: lang === 'en' ? stepsEn[platform] : stepsBn[platform],
      stepsBn: stepsBn[platform], stepsEn: stepsEn[platform],
      code: snippets[platform],
      placeholders: ['YOUR_API_KEY'],
      note: 'The snippet contains placeholders only. Replace YOUR_API_KEY with your own key from the dashboard; never share that key publicly.',
      noteBn: 'Snippet-এ শুধু placeholder আছে। YOUR_API_KEY বদলে dashboard থেকে নেওয়া নিজের key বসান; key কখনো public করবেন না।',
    };
  }

  /* ================= free tools ================= */
  function toolQr(B) {
    const text = str(B.text, 1000);
    if (!text) fail(422, 'Enter text or a link for the QR code', 'QR code-এর জন্য লেখা বা লিংক দিন');
    if (typeof C.qrSvg !== 'function') fail(503, 'QR generator is not available', 'QR generator এখন পাওয়া যাচ্ছে না');
    const svg = C.qrSvg(text);
    if (!svg) fail(422, 'Could not build a QR code for this text (try shorter text)', 'এই লেখা দিয়ে QR code বানানো গেল না (ছোট লেখা চেষ্টা করুন)');
    return { ok: true, text, qrSvg: svg };
  }
  function toolInvoice(B) {
    const party = v => typeof v === 'string'
      ? { name: str(v, 120), address: '', email: '', phone: '' }
      : { name: str(v && v.name, 120), address: str(v && v.address, 300), email: str(v && v.email, 120), phone: str(v && v.phone, 20) };
    const from = party(B.from), to = party(B.to);
    const itemsIn = Array.isArray(B.items) ? B.items : [];
    if (!itemsIn.length || itemsIn.length > 100) fail(422, 'Add 1-100 invoice items', '১-১০০টি ইনভয়েস আইটেম দিন');
    const items = itemsIn.map((it, i) => {
      const name = str(it && (it.name || it.title), 150);
      const qty = num(it && it.qty, NaN);
      const price = money(num(it && it.price, NaN));
      if (!name || !isFinite(qty) || qty <= 0 || !isFinite(price) || price < 0) {
        fail(422, 'Item ' + (i + 1) + ' needs a name, qty above 0 and a valid price', 'আইটেম ' + (i + 1) + '-এ নাম, qty ও সঠিক দাম লাগবে');
      }
      return { name, qty, price, lineTotal: money(qty * price) };
    });
    const subtotal = money(items.reduce((a, it) => a + it.lineTotal, 0));
    const discountPct = Math.min(100, Math.max(0, num(B.discountPct)));
    const vatPct = Math.min(100, Math.max(0, num(B.vatPct)));
    const discount = money(subtotal * discountPct / 100);
    const vat = money((subtotal - discount) * vatPct / 100);
    const total = money(subtotal - discount + vat);
    const invoiceNo = str(B.invoiceNo, 40) || 'INV-' + rand(4).toUpperCase();
    const date = str(B.date, 20) || isoDay(Date.now());
    const rowsHtml = items.map(it =>
      '<tr><td>' + esc(it.name) + '</td><td style="text-align:right">' + it.qty + '</td>' +
      '<td style="text-align:right">' + it.price.toFixed(2) + '</td>' +
      '<td style="text-align:right">' + it.lineTotal.toFixed(2) + '</td></tr>').join('');
    const partyHtml = (label, p) => '<div><strong>' + label + '</strong><br>' + esc(p.name || '-') +
      (p.address ? '<br>' + esc(p.address) : '') + (p.email ? '<br>' + esc(p.email) : '') +
      (p.phone ? '<br>' + esc(p.phone) : '') + '</div>';
    const html = '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Invoice ' + esc(invoiceNo) + '</title>' +
      '<style>body{font-family:Arial,sans-serif;color:#111;margin:32px}table{width:100%;border-collapse:collapse;margin-top:16px}' +
      'th,td{border:1px solid #ddd;padding:8px;text-align:left}th{background:#f3f4f6}.tot{text-align:right;margin-top:12px}' +
      '.head{display:flex;justify-content:space-between;gap:24px}@media print{body{margin:12px}}</style></head><body>' +
      '<h1>Invoice ' + esc(invoiceNo) + '</h1><p>Date: ' + esc(date) + '</p>' +
      '<div class="head">' + partyHtml('From', from) + partyHtml('Bill to', to) + '</div>' +
      '<table><thead><tr><th>Item</th><th style="text-align:right">Qty</th><th style="text-align:right">Price (BDT)</th>' +
      '<th style="text-align:right">Total (BDT)</th></tr></thead><tbody>' + rowsHtml + '</tbody></table>' +
      '<div class="tot">Subtotal: ' + subtotal.toFixed(2) + ' BDT<br>' +
      (discount ? 'Discount (' + discountPct + '%): -' + discount.toFixed(2) + ' BDT<br>' : '') +
      (vat ? 'VAT (' + vatPct + '%): ' + vat.toFixed(2) + ' BDT<br>' : '') +
      '<strong>Total: ' + total.toFixed(2) + ' BDT</strong></div>' +
      (B.note ? '<p>' + esc(str(B.note, 500)) + '</p>' : '') +
      '</body></html>';
    return {
      ok: true, invoiceNo, date, from, to, items,
      subtotal, discountPct, discount, vatPct, vat, total, currency: 'BDT', html,
    };
  }

  /* ================= design studio catalog ================= */
  function designs() {
    // Names verified from public/themes10.js, public/designs.js, public/invoicetpl.js
    const mk = (prefix, names, namesBn) => names.map((name, i) => ({ id: prefix + (i + 1), name, nameBn: namesBn[i] }));
    const checkout = mk('c',
      ['Classic Indigo', 'Emerald Green', 'Minimal White', 'Dark Premium', 'Aurora Glass', 'Sunset', 'Ocean Blue', 'Rose Pink', 'Gold Royal', 'Bank App'],
      ['ক্লাসিক ইনডিগো', 'সবুজ এমারল্ড', 'মিনিমাল সাদা', 'ডার্ক প্রিমিয়াম', 'অরোরা গ্লাস', 'সানসেট', 'ওশান নীল', 'রোজ পিংক', 'গোল্ড রয়্যাল', 'ব্যাংক অ্যাপ']);
    const dashboard = mk('t',
      ['Indigo Glass', 'Emerald', 'Ocean', 'Sunset', 'Rose', 'Gold', 'Midnight Dark', 'Mint Light', 'Violet', 'Mono Minimal'],
      ['ইনডিগো গ্লাস', 'এমারল্ড', 'ওশান', 'সানসেট', 'রোজ', 'গোল্ড', 'মিডনাইট ডার্ক', 'মিন্ট লাইট', 'ভায়োলেট', 'মনো মিনিমাল']);
    const invoice = mk('i',
      ['Classic Indigo', 'Emerald Ledger', 'Minimal White', 'Dark Premium', 'Aurora Glass', 'Sunset Coral', 'Ocean Corporate', 'Rose Elegant', 'Gold Royal', 'Bank Formal'],
      ['ক্লাসিক ইনডিগো', 'এমারল্ড লেজার', 'মিনিমাল সাদা', 'ডার্ক প্রিমিয়াম', 'অরোরা গ্লাস', 'সানসেট কোরাল', 'ওশান কর্পোরেট', 'রোজ এলিগ্যান্ট', 'গোল্ড রয়্যাল', 'ব্যাংক ফরমাল']);
    const receipt = mk('d',
      ['Receipt', 'Green hero', 'Minimal', 'Dark premium', 'Timeline', 'Ticket', 'Aurora glass', 'Bold poster', 'Pastel party', 'Bank app'],
      ['রসিদ', 'সবুজ হিরো', 'মিনিমাল', 'ডার্ক প্রিমিয়াম', 'টাইমলাইন', 'টিকিট', 'অরোরা গ্লাস', 'বোল্ড পোস্টার', 'পেস্টেল পার্টি', 'ব্যাংক অ্যাপ']);
    return {
      ok: true,
      counts: { checkout: checkout.length, dashboard: dashboard.length, invoice: invoice.length, receipt: receipt.length },
      checkout, dashboard, invoice, receipt,
      note: 'Catalog names match the frontend design files (themes10.js, designs.js, invoicetpl.js). Plan access can limit how many a merchant can enable.',
      noteBn: 'ক্যাটালগের নাম frontend design ফাইলের সঙ্গে মিলিয়ে দেওয়া। প্ল্যান অনুযায়ী কয়টি চালু করা যাবে তা সীমিত থাকতে পারে।',
    };
  }

  /* ================= growth ================= */
  async function growth(uid) {
    const pays = (await loadPayments(uid, 2000)).filter(p => p.status === 'paid');
    const now = Date.now();
    const dayMs = 86400000;
    const startToday = new Date(); startToday.setHours(0, 0, 0, 0);
    const daily = new Array(30).fill(0);
    let prev30 = 0;
    for (const p of pays) {
      const at = payAt(p); if (!at) continue;
      const ageDays = Math.floor((startToday.getTime() - new Date(at).setHours(0, 0, 0, 0)) / dayMs);
      if (ageDays >= 0 && ageDays < 30) daily[29 - ageDays] += payAmt(p);
      else if (ageDays >= 30 && ageDays < 60) prev30 += payAmt(p);
    }
    const last30 = money(daily.reduce((a, b) => a + b, 0));
    // linear regression on daily revenue
    const n = 30, xs = daily.map((_, i) => i);
    const mx = xs.reduce((a, b) => a + b, 0) / n, my = last30 / n;
    let sxy = 0, sxx = 0;
    daily.forEach((y, i) => { sxy += (i - mx) * (y - my); sxx += (i - mx) * (i - mx); });
    const slope = sxx ? sxy / sxx : 0;
    const intercept = my - slope * mx;
    let forecast30 = 0;
    const forecastDaily = [];
    for (let i = 30; i < 60; i++) {
      const v = Math.max(0, intercept + slope * i);
      forecastDaily.push({ date: isoDay(startToday.getTime() + (i - 29) * dayMs), amount: money(v) });
      forecast30 += v;
    }
    forecast30 = money(forecast30);
    const custMap = {};
    const methodMap = {};
    for (const p of pays) {
      const key = (p.customerEmail || p.customerPhone || p.customerName || '').toLowerCase();
      if (key) {
        const c = custMap[key] = custMap[key] || { customer: p.customerName || p.customerEmail || p.customerPhone, email: p.customerEmail || '', phone: p.customerPhone || '', orders: 0, total: 0, lastAt: 0 };
        c.orders++; c.total = money(c.total + payAmt(p)); c.lastAt = Math.max(c.lastAt, payAt(p));
      }
      const mk2 = p.method || 'unknown';
      const mm = methodMap[mk2] = methodMap[mk2] || { method: mk2, count: 0, total: 0 };
      mm.count++; mm.total = money(mm.total + payAmt(p));
    }
    const bestCustomers = Object.values(custMap).sort((a, b) => b.total - a.total).slice(0, 5);
    const methodSales = Object.values(methodMap).sort((a, b) => b.total - a.total);
    const totalPaid = money(pays.reduce((a, p) => a + payAmt(p), 0));
    const tipsBn = [], tips = [];
    const addTip = (bn, en) => { tipsBn.push(bn); tips.push(en); };
    if (!pays.length) addTip('এখনো paid পেমেন্ট নেই। প্রথমে একটি payment link বানিয়ে পরিচিত customer-কে পাঠান, তারপর এখানে forecast দেখা যাবে।',
      'No paid payments yet. Create your first payment link and send it to a known customer; the forecast will appear here.');
    if (methodSales.length === 1 && pays.length >= 5) addTip('সব বিক্রি একটিমাত্র মাধ্যমে (' + methodSales[0].method + ') আসছে। আরেকটি নম্বর/মাধ্যম যোগ করলে limit ভরলেও বিক্রি থামবে না।',
      'All sales come through one method (' + methodSales[0].method + '). Add another number/method so a full limit does not stop sales.');
    if (methodSales.length && totalPaid > 0 && methodSales[0].total / totalPaid > 0.8 && methodSales.length > 1) {
      addTip('একটি মাধ্যমেই ৮০%-এর বেশি বিক্রি। Limit intelligence দেখে দ্বিতীয় নম্বরে rotation চালু রাখুন।',
        'Over 80% of sales use one method. Check limit intelligence and keep rotation on a second number.');
    }
    const repeat = Object.values(custMap).filter(c => c.orders > 1).length;
    if (pays.length >= 10 && repeat === 0) addTip('Repeat customer এখনো নেই। Paid customer-দের ধন্যবাদ message ও পরের order-এ ছোট discount দিলে ফিরে আসার সম্ভাবনা বাড়ে।',
      'No repeat customers yet. A thank-you message and a small next-order discount can bring buyers back.');
    if (prev30 > 0 && last30 < prev30 * 0.8) addTip('শেষ ৩০ দিনের বিক্রি আগের ৩০ দিনের চেয়ে কম। Facebook/WhatsApp-এ payment link সহ নতুন post দিন এবং পুরনো customer-দের মনে করিয়ে দিন।',
      'Last 30 days are below the previous 30. Post again with your payment link and remind past customers.');
    if (slope > 0 && pays.length >= 5) addTip('বিক্রির ধারা উপরের দিকে। Stock ও receive limit আগে থেকে বাড়িয়ে রাখুন যাতে order আটকে না যায়।',
      'Sales are trending up. Prepare stock and receive limits so orders are not blocked.');
    if (!tipsBn.length) addTip('বিক্রি স্থির আছে। নতুন product বা bundle offer দিয়ে average order বাড়ানোর চেষ্টা করুন।',
      'Sales are steady. Try a new product or bundle offer to raise the average order.');
    return {
      ok: true, at: now,
      last30Revenue: last30, prev30Revenue: money(prev30),
      growthPct: prev30 > 0 ? Math.round((last30 - prev30) / prev30 * 1000) / 10 : null,
      avgDaily: money(last30 / 30), daily: daily.map((v, i) => ({ date: isoDay(startToday.getTime() - (29 - i) * dayMs), amount: money(v) })),
      forecast: { next30Revenue: forecast30, daily: forecastDaily, method: 'linear regression on last 30 days daily paid revenue', slopePerDay: money(slope) },
      bestCustomers, methodSales, paidCount: pays.length, totalPaid,
      tipsBn, tips,
      note: 'Forecast is a linear estimate from your own paid payments, not a guarantee.',
      noteBn: 'Forecast আপনার নিজের paid পেমেন্ট থেকে সরলরৈখিক অনুমান, গ্যারান্টি নয়।',
    };
  }

  /* ================= trust center (real data only) ================= */
  async function trustCenter() {
    const cron = await safe(() => R.hgetall('b7:cron'), {}) || {};
    const lastRun = num(cron.lastRun);
    const ageMin = lastRun ? Math.round((Date.now() - lastRun) / 60000) : null;
    const cronStatus = !lastRun ? 'unknown' : ageMin <= 30 ? 'operational' : ageMin <= 1440 ? 'delayed' : 'stale';
    let dbConfigured = null;
    try { if (typeof R.configured === 'function') dbConfigured = !!R.configured() || process.env.LOCAL_TEST === '1'; } catch {}
    const userIds = await safe(() => R.smembers('users:all'), []) || [];
    const scanCap = 5000;
    const scanned = userIds.slice(0, scanCap);
    const users = scanned.length ? (await safe(() => R.hgetallMany(scanned.map(i => 'user:' + i)), []) || []).filter(Boolean) : [];
    const verifiedMerchants = users.filter(u => u.verifiedBadge === '1' && u.deleted !== '1').length;
    // real reviews only: prem:review:* via prem:user:<uid>:reviews (premium.js)
    let reviewCount = 0, ratingSum = 0;
    const reviews = [];
    for (const u of users.slice(0, 1000)) {
      const cnt = await safe(() => R.cmd('ZCARD', 'prem:user:' + u.id + ':reviews'), 0);
      reviewCount += num(cnt);
      if (num(cnt) > 0 && reviews.length < 60) {
        const rids = await safe(() => R.zrevrange('prem:user:' + u.id + ':reviews', 0, 4), []) || [];
        const recs = rids.length ? (await safe(() => R.hgetallMany(rids.map(i => 'prem:review:' + i)), []) || []).filter(Boolean) : [];
        for (const r of recs) {
          reviews.push({ rating: num(r.rating), text: str(r.text, 300), name: str(r.name, 60) || 'Customer', merchant: u.businessName || u.name || '', at: num(r.created) });
        }
      }
    }
    reviews.sort((a, b) => b.at - a.at);
    // average from the sampled real reviews only; labelled as sampled when capped
    const sampled = reviews.slice(0, 20);
    for (const r of sampled) ratingSum += r.rating;
    return {
      ok: true, at: Date.now(),
      uptime: {
        percent: null,
        note: 'No uptime percentage is published because it is not independently measured here. The last background-job run below is the real signal.',
        noteBn: 'Uptime শতাংশ প্রকাশ করা হয় না, কারণ এখানে তা স্বাধীনভাবে মাপা হয় না। নিচের শেষ background-job run-ই আসল সংকেত।',
        cronLastRun: lastRun || null, cronAgeMinutes: ageMin, cronStatus,
      },
      health: [
        { key: 'api', name: 'API', status: 'operational' },
        { key: 'database', name: 'Database', status: dbConfigured === null ? 'unknown' : dbConfigured ? 'operational' : 'not-configured' },
        { key: 'background-jobs', name: 'Background jobs (webhooks, reminders, matching)', status: cronStatus, lastRun: lastRun || null },
      ],
      security: [
        'Payments go directly to the merchant own MFS/bank/crypto account; Kryo Pay does not hold customer money.',
        'API keys are stored hashed, not in plain text.',
        'Sessions can be revoked server-side (suspended/deleted accounts and token version changes end old sessions).',
        'Callback URLs are checked against private/internal addresses (SSRF guard) before the server calls them.',
        'Public endpoints are rate limited (throttle) and admin actions are audit logged.',
        'Crypto payments are verified manually by TxID/hash unless an on-chain check matches; no automatic claim is made for external processors.',
        'No card numbers are collected or stored by Kryo Pay checkout.',
      ],
      securityBn: [
        'পেমেন্ট সরাসরি মার্চেন্টের নিজের MFS/bank/crypto অ্যাকাউন্টে যায়; Kryo Pay customer-এর টাকা ধরে রাখে না।',
        'API key plain text-এ নয়, hash করে রাখা হয়।',
        'Session server-side থেকে বাতিল করা যায় (suspended/deleted অ্যাকাউন্ট ও token version বদলালে পুরনো session শেষ হয়)।',
        'Callback URL server থেকে ডাকার আগে private/internal ঠিকানা কিনা যাচাই হয় (SSRF guard)।',
        'Public endpoint-এ rate limit (throttle) আছে এবং admin কাজ audit log-এ থাকে।',
        'Crypto পেমেন্ট TxID/hash দিয়ে হাতে যাচাই হয়, on-chain check মিললে তবেই অটো; বাইরের processor-এর ক্ষেত্রে অটো দাবি করা হয় না।',
        'Kryo Pay checkout-এ কার্ড নম্বর নেওয়া বা রাখা হয় না।',
      ],
      verifiedMerchants,
      merchantsScanned: users.length,
      merchantsTruncated: userIds.length > scanCap,
      reviews: sampled,
      reviewCount,
      avgRating: sampled.length ? Math.round(ratingSum / sampled.length * 10) / 10 : null,
      avgRatingSample: sampled.length,
      note: 'Counts and reviews come from stored records only. Empty means none recorded yet, not hidden.',
      noteBn: 'সংখ্যা ও review শুধু সংরক্ষিত record থেকে আসে। খালি মানে এখনো কিছু record হয়নি, লুকানো নয়।',
    };
  }

  /* ================= router ================= */
  async function handle(seg, m, B, req, q) {
    B = B || {}; q = q || {};
    const a0 = seg[0], a1 = seg[1] || '', a2 = seg[2] || '';
    if (a0 === 'diff-public') {
      if (a1 === 'fee-calc' && m === 'POST') { await throttle(req, 'diff-fee', 60); return { body: await feeCalc(B) }; }
      if (a1 === 'setup-assistant' && m === 'POST') { await throttle(req, 'diff-setup', 60); return { body: setupAssistant(B, req) }; }
      if (a1 === 'designs' && m === 'GET') return { body: designs() };
      if (a1 === 'trust-center' && m === 'GET') { await throttle(req, 'diff-trust', 60); return { body: await trustCenter() }; }
      if (a1 === 'catalog' && m === 'GET') {
        const slug = str(a2 || q.slug, 40).toLowerCase().replace(/[^a-z0-9-]/g, '');
        const uid = slug ? await safe(() => R.get('diff:wacatalog:slug:' + slug), null) : null;
        if (!uid) fail(404, 'Catalog not found', 'ক্যাটালগ পাওয়া যায়নি');
        const cat = await safe(() => R.hgetall('diff:wacatalog:' + uid + ':' + slug), null);
        if (!cat) fail(404, 'Catalog not found', 'ক্যাটালগ পাওয়া যায়নি');
        const us = await safe(() => R.hgetall('user:' + uid), {}) || {};
        return { body: { ok: true, catalog: { slug, title: cat.title || '', phone: cat.phone || '', items: parseJ(cat.items, []), merchant: us.businessName || us.name || '', verified: us.verifiedBadge === '1', created: num(cat.created) } } };
      }
      if (a1 === 'tools') {
        if (a2 === 'qr' && m === 'POST') { await throttle(req, 'diff-qr', 60); return { body: toolQr(B) }; }
        if (a2 === 'invoice' && m === 'POST') { await throttle(req, 'diff-invoice', 60); return { body: toolInvoice(B) }; }
        if (a2 === 'fee-calc' && m === 'POST') { await throttle(req, 'diff-fee', 60); return { body: await feeCalc(B) }; }
        if (!a2 && m === 'GET') return { body: { ok: true, tools: [
          { key: 'qr', name: 'QR code generator', endpoint: 'POST /api/diff-public/tools/qr' },
          { key: 'invoice', name: 'Invoice generator', endpoint: 'POST /api/diff-public/tools/invoice' },
          { key: 'fee-calc', name: 'Fee calculator', endpoint: 'POST /api/diff-public/tools/fee-calc' },
        ] } };
      }
      return null;
    }
    if (a0 !== 'diff') return null;
    const uid = needUser(req);
    if (a1 === 'import' && m === 'POST') { await throttle(req, 'diff-import', 20); return { body: await doImport(uid, B) }; }
    if (a1 === 'imports' && m === 'GET') return { body: await importsSummary(uid) };
    if (a1 === 'import-export' && m === 'GET') {
      const csv = await importExport(uid, str(q.type, 20).toLowerCase());
      if (q.format === 'json') return { body: { ok: true, type: str(q.type, 20).toLowerCase(), csv } };
      return { raw: Buffer.from(csv), type: 'text/csv; charset=utf-8', filename: 'kryopay-import-' + str(q.type, 20).toLowerCase() + '.csv' };
    }
    if (a1 === 'commerce' && !a2 && m === 'GET') return { body: await commerceStatus(uid, req) };
    if (a1 === 'commerce' && a2 === 'fb-link' && m === 'POST') return { body: await fbLink(uid, B, req) };
    if (a1 === 'commerce' && a2 === 'wa-catalog' && m === 'POST') return { body: await waCatalog(uid, B, req) };
    if (a1 === 'commerce' && a2 === 'cod' && m === 'POST') return { body: await codAdvance(uid, B, req) };
    if (a1 === 'os' && m === 'GET') return { body: await commerceOs(uid) };
    if (a1 === 'limits' && m === 'GET') return { body: await limitIntel(uid) };
    if (a1 === 'growth' && m === 'GET') return { body: await growth(uid) };
    if (a1 === 'fee-calc' && m === 'POST') return { body: await feeCalc(B) };
    return null;
  }

  return { handle, _internals: { parseCsv, toCsv, csvCell, feeCalc, setupAssistant, toolInvoice, designs } };
};
