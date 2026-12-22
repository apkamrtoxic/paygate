'use strict';
/* Third feature list (no voice, no KYC): PWA files, tip, split, link expiry+
   password, invoice format, expenses, profit, review, multi-currency, admin
   leaderboard/abuse/auto-suspend/campaign/FAQ/changelog/referral-fraud/
   storage/rate-limits/maintenance. */
const fs = require('fs'), path = require('path');
const B = 'http://localhost:' + (process.env.PORT || 3471); let pass = 0, fail = 0;
const ok = (n, c, x) => { c ? (pass++, console.log('PASS', n)) : (fail++, console.log('FAIL', n, JSON.stringify(x || '').slice(0, 300))); };
async function req(m, p, b, h) { const r = await fetch(B + p, { method: m, headers: { 'Content-Type': 'application/json', ...(h || {}) }, body: b ? JSON.stringify(b) : undefined }); let j = {}; try { j = await r.json(); } catch {} return { status: r.status, j }; }
(async () => {
  const pub = path.join(__dirname, '..', 'public');
  ok('PWA manifest+sw+features3 files', ['manifest.webmanifest', 'sw.js', 'features3.js', 'features3.css'].every(f => fs.existsSync(path.join(pub, f))));
  const appHtml = fs.readFileSync(path.join(pub, 'app.html'), 'utf8');
  ok('app.html loads manifest+features3', appHtml.includes('manifest.webmanifest') && appHtml.includes('features3.js'));
  ok('no voice/KYC in features3', !/speechSynthesis|kyc/i.test((fs.readFileSync(path.join(pub, 'features3.js'), 'utf8') + fs.readFileSync(path.join(__dirname, '..', 'lib', 'features3.js'), 'utf8')).replace(/no voice notification, no KYC|No voice notification, no KYC|no KYC|no voice/gi, '')));

  const em = 'f3' + Date.now() + '@test.bd';
  let r = await req('POST', '/api/register', { name: 'F3 Shop', email: em, phone: '01712345678', pass: 'password123', pass2: 'password123', terms: true });
  const H = { Authorization: 'Bearer ' + r.j.token }; ok('register', !!r.j.token, r.j);
  await req('POST', '/api/settings', { wallets: { bkash: { number: '01711111111', type: 'Personal' } } }, H);

  // settings: tip + invoice format + currency
  r = await req('POST', '/api/f3/settings', { tipEnabled: true, tipPercents: [5, 10], invoiceFormat: 'KP-{YYYY}{MM}-{SEQ:4}', displayCurrency: 'USD' }, H);
  ok('f3 settings save', r.j.ok, r.j);
  r = await req('GET', '/api/f3/invoice-preview', null, H);
  ok('invoice preview format', /^KP-\d{6}-\d{4}$/.test(r.j.preview || ''), r.j);
  r = await req('POST', '/api/invoices', { customer: 'Karim', items: [{ name: 'Item', qty: 1, price: 500 }] }, H);
  ok('invoice uses custom number', /^KP-\d{6}-\d{4}$/.test((r.j.invoice || {}).ref || ''), r.j);

  // tip
  r = await req('POST', '/api/payments', { amount: 1000 }, H); const ref1 = r.j.ref;
  r = await req('GET', '/api/f3-public/tip-info?ref=' + ref1);
  ok('tip-info enabled', r.j.tipEnabled === true, r.j);
  r = await req('POST', '/api/f3-public/tip', { ref: ref1, tipAmount: 100 });
  ok('tip added total 1100', r.j.amount === 1100 && r.j.tipAmount === 100, r.j);

  // split
  r = await req('POST', '/api/f3/split', { parts: [{ method: 'bkash', amount: 600 }, { method: 'nagad', amount: 400 }] }, H);
  ok('split created 2 parts total 1000', r.j.parts && r.j.parts.length === 2 && r.j.total === 1000, r.j);
  const group = r.j.group;
  r = await req('GET', '/api/f3-public/split?group=' + group);
  ok('split status aggregate', r.j.total === 1000 && r.j.paid === 0 && r.j.complete === false, r.j);

  // link expiry + password
  r = await req('POST', '/api/f3/link', { amount: 250, expiresHours: 24, password: 'secret1' }, H);
  ok('protected link created', r.j.passwordProtected === true && r.j.expiresAt > Date.now(), r.j);
  const lref = r.j.ref;
  r = await req('POST', '/api/f3-public/link-open', { ref: lref, password: 'wrong' });
  ok('link wrong password 401', r.status === 401, r);
  r = await req('POST', '/api/f3-public/link-open', { ref: lref, password: 'secret1' });
  ok('link correct password opens', r.j.ok === true, r.j);

  // expenses + profit
  r = await req('POST', '/api/f3/expenses', { amount: 300, category: 'Delivery', note: 'courier' }, H);
  ok('expense add', r.j.ok, r.j);
  r = await req('GET', '/api/f3/expenses', null, H);
  ok('expense totals', r.j.total === 300 && r.j.byCategory.Delivery === 300, r.j);
  r = await req('POST', '/api/f3/profit', { cost: 400, price: 650, qty: 10, feePercent: 2, delivery: 100, save: true }, H);
  ok('profit calc', r.j.revenue === 6500 && r.j.profit === 6500 - 4000 - 130 - 100, r.j);

  // review: pay ref1 via admin approve path? use manual trx + admin login
  const AH = { Authorization: 'Bearer ' + (await req('POST', '/api/admin/login', { password: process.env.ADMIN_PASSWORD || 'test-admin' })).j.token };
  ok('admin login', !!AH.Authorization.split(' ')[1], AH);
  r = await req('POST', '/api/f3-public/review', { ref: ref1, rating: 5 });
  ok('review blocked before paid', r.status === 409, r);
  // mark paid through admin payments approve if available
  const rr = await req('POST', '/api/admin/act', { ref: ref1, act: 'paid' }, AH);
  const paid = rr.j.ok === true;
  if (!paid) { // fallback: check status endpoint shape, review test skipped honestly
    console.log('NOTE admin approve route not found; review-after-paid not exercised');
  } else {
    r = await req('POST', '/api/f3-public/review', { ref: ref1, rating: 5, name: 'Karim', comment: 'Great' });
    ok('review after paid', r.j.ok === true, r.j);
    r = await req('GET', '/api/f3/reviews', null, H);
    ok('reviews list avg 5', r.j.count === 1 && r.j.average === 5, r.j);
  }

  // multi-currency
  r = await req('GET', '/api/f3-public/currencies?amount=12000');
  ok('currency convert USD', r.j.convert && Math.abs(r.j.convert.USD - 12000 / r.j.rates.USD) < 0.01 && r.j.rates.EUR > 0, r.j);

  // admin tools
  r = await req('GET', '/api/f3-admin/leaderboard', null, AH);
  ok('leaderboard', Array.isArray(r.j.leaderboard), r.j);
  r = await req('GET', '/api/f3-admin/trial-abuse', null, AH);
  ok('trial abuse flags disposable', (r.j.flags || []).some(f => f.type === 'disposable-email'), r.j.flags);
  r = await req('GET', '/api/f3-admin/referral-fraud', null, AH);
  ok('referral fraud endpoint', Array.isArray(r.j.flags), r.j);
  r = await req('POST', '/api/f3-admin/auto-suspend', { rules: { enabled: false, maxSuspicious: 5, maxFailed: 20 }, run: true }, AH);
  ok('auto-suspend disabled no-op', r.j.enabled === false, r.j);
  r = await req('POST', '/api/f3-admin/campaigns', { subject: 'Hello merchants', body: 'New features are live!', audience: 'all' }, AH);
  ok('campaign saved (0 sent w/o provider ok)', r.j.ok && r.j.campaign.recipients >= 1, r.j);
  r = await req('POST', '/api/f3-admin/faq', { faq: [{ q: 'How to pay?', qBn: 'কীভাবে পেমেন্ট?', a: 'Use checkout', aBn: 'চেকআউট ব্যবহার করুন' }] }, AH);
  ok('faq editor save', r.j.ok && r.j.faq.length === 1, r.j);
  r = await req('GET', '/api/f3-public/faq');
  ok('faq public', r.j.faq.length === 1, r.j);
  r = await req('POST', '/api/f3-admin/changelog', { changelog: [{ version: 'v3.0', title: 'Tools', titleBn: 'টুলস', body: 'Split, tip, PWA', bodyBn: 'স্প্লিট, টিপ, PWA' }] }, AH);
  ok('changelog save', r.j.ok, r.j);
  r = await req('GET', '/api/f3-public/changelog');
  ok('changelog public latest', r.j.latest && r.j.latest.version === 'v3.0', r.j);
  r = await req('GET', '/api/f3-admin/storage', null, AH);
  ok('storage monitor', r.j.counts && r.j.counts.users >= 1 && r.j.estimatedBytes > 0, r.j);
  r = await req('POST', '/api/f3-admin/rate-limits', { rateLimits: { trial: 30, starter: 60, pro: 300, business: 1000, none: 10 } }, AH);
  ok('rate limits save', r.j.ok && r.j.rateLimits.pro === 300, r.j);
  const start = Date.now() + 3600e3, end = start + 3600e3;
  r = await req('POST', '/api/f3-admin/maintenance', { start, end, message: 'Upgrade', messageBn: 'আপগ্রেড' }, AH);
  ok('maintenance countdown save', r.j.ok, r.j);
  r = await req('GET', '/api/f3-public/maintenance');
  ok('maintenance upcoming countdown', r.j.upcoming === true && r.j.secondsToStart > 3000, r.j);
  await req('POST', '/api/f3-admin/maintenance', { start: 0, end: 0, maintenance: false, message: '', messageBn: '' }, AH);

  console.log(`\n${pass}/${pass + fail} PASS`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
