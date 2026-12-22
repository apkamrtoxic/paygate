'use strict';
// All-22 features + docs test. Run: LOCAL_TEST=1 ADMIN_PASSWORD=test-admin-pass PORT=3461 node dev/server.js & PORT=3461 node dev/test-all22.js
const B = 'http://localhost:' + (process.env.PORT || 3461);
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x ? JSON.stringify(x).slice(0, 300) : ''); } };
async function req(method, path, body, headers) {
  const r = await fetch(B + path, { method, headers: { 'Content-Type': 'application/json', ...(headers || {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text(); let j = {}; try { j = JSON.parse(text); } catch (e) {}
  return { status: r.status, j, text };
}
(async () => {
  const rnd = Date.now().toString(36);
  let r = await req('POST', '/api/register', { name: 'Owner', email: 'owner' + rnd + '@test.bd', phone: '01711111111', pass: 'password123', pass2: 'password123', terms: true });
  const UH = { Authorization: 'Bearer ' + r.j.token }; ok('register owner', !!r.j.token, r.j);
  r = await req('POST', '/api/settings', { businessName: 'Test Shop', wallets: { bkash: { number: '01711111111', type: 'Personal' }, bank: { number: '1234567890', bankName: 'Test Bank', branch: 'Dhaka', accountName: 'Owner' } } }, UH);
  ok('settings incl bank wallet (22)', r.j.ok, r.j);
  // 1 invoice + 4 partial
  r = await req('POST', '/api/invoices', { customer: 'Karim', phone: '01822222222', items: [{ name: 'Item', qty: 2, price: 500 }] }, UH);
  const inv = r.j.invoice; ok('1 invoice create total 1000', inv && inv.total === 1000 && inv.status === 'unpaid', r.j);
  r = await req('POST', '/api/invoices/pay', { ref: inv.ref, amount: 400 });
  const pay1 = r.j.ref; ok('4 partial pay link', !!pay1, r.j);
  await req('POST', '/api/payment/method', { ref: pay1, method: 'bkash' });
  r = await req('POST', '/api/payment/submit', { ref: pay1, sender: '01822222222', trx: 'TRX' + rnd.toUpperCase() });
  ok('submit verifying', r.j.status === 'verifying', r.j);
  r = await req('POST', '/api/payments/act', { ref: pay1, act: 'paid' }, UH); ok('manual approve', r.j.ok, r.j);
  r = await req('GET', '/api/invoice?ref=' + inv.ref);
  ok('invoice partial due 600', r.j.invoice.status === 'partial' && r.j.invoice.due === 600, r.j.invoice);
  // 20 receipt, 19 trx manual
  r = await req('GET', '/api/payment/receipt?ref=' + pay1); ok('20 receipt', !!r.j.receiptNo, r.j);
  r = await req('POST', '/api/invoices/pay', { ref: inv.ref, amount: 600 }); const pay2 = r.j.ref;
  await req('POST', '/api/payment/method', { ref: pay2, method: 'bkash' });
  r = await req('POST', '/api/payment/trx', { ref: pay2, trx: 'MANUAL123', sender: '01822222222' });
  ok('19 TrxID manual queue', r.j.status === 'verifying' || r.j.ok, r.j);
  await req('POST', '/api/payments/act', { ref: pay2, act: 'paid' }, UH);
  r = await req('GET', '/api/invoice?ref=' + inv.ref); ok('invoice paid full', r.j.invoice.status === 'paid' && r.j.invoice.due === 0, r.j.invoice);
  // 2 shop + 3 coupon
  r = await req('POST', '/api/shop', { slug: 'shop-' + rnd, name: 'My Shop', desc: 'desc', enabled: true }, UH); ok('2 shop save', r.j.ok || r.j.shop, r.j);
  r = await req('GET', '/api/shop/page?slug=shop-' + rnd); ok('2 shop public page', !!(r.j.shop && r.j.shop.name), r.j);
  r = await req('POST', '/api/coupons', { code: 'SAVE10', type: 'percent', value: 10, minAmount: 100, maxUses: 5 }, UH); ok('3 coupon create', r.j.ok || r.j.coupon, r.j);
  r = await req('POST', '/api/shop/pay', { slug: 'shop-' + rnd, amount: 1000, customerName: 'Rahim', customerPhone: '01933333333', coupon: 'SAVE10' });
  ok('3 coupon applied shop pay', !!r.j.ref, r.j);
  const shopPay = r.j.ref;
  r = await req('GET', '/api/payment?ref=' + shopPay); ok('coupon discount 100 amount 900', r.j.amount === 900 && Number(r.j.discount) === 100, r.j);
  ok('22 bank method in checkout', (r.j.methods || []).some(x => x.key === 'bank' && x.configured), (r.j.methods || []).map(x => x.key));
  // 5 refund
  r = await req('POST', '/api/refunds', { ref: pay1, amount: 100, reason: 'test' }, UH); ok('5 refund request', r.j.ok || r.j.refund, r.j);
  // 6 customers, 9 reports
  r = await req('GET', '/api/customers', null, UH); ok('6 customers list', (r.j.customers || []).length >= 1, r.j);
  r = await req('GET', '/api/reports?days=7', null, UH); ok('9 reports', Array.isArray(r.j.days) && r.j.totals, r.j.totals);
  // 7 team
  r = await req('POST', '/api/team/invite', { email: 'staff@test.bd' }, UH); const code = r.j.code; ok('7 team invite', !!code, r.j);
  r = await req('POST', '/api/team/accept', { code, email: 'staff@test.bd' }); const TH = { Authorization: 'Bearer ' + r.j.token };
  ok('7 team accept view token', !!r.j.token, r.j);
  r = await req('GET', '/api/me', null, TH); ok('7 team can view', r.status === 200, r.status);
  r = await req('POST', '/api/payments', { amount: 10 }, TH); ok('7 team cannot mutate (403)', r.status === 403, r.status);
  // 8 reminders
  r = await req('POST', '/api/reminders', { ref: shopPay, at: Date.now() - 1000, phone: '01933333333', note: 'pay' }, UH); ok('8 reminder create', r.j.ok || r.j.reminder, r.j);
  r = await req('GET', '/api/reminders', null, UH); ok('8 reminder due list', (r.j.reminders || []).some(x => x.due), r.j.reminders);
  r = await req('POST', '/api/reminders/resend', { ref: shopPay, phone: '01933333333' }, UH); ok('8 resend whatsapp', /wa\.me/.test(r.j.whatsappUrl || ''), r.j);
  // 10 stores
  r = await req('POST', '/api/stores', { name: 'Branch 2' }, UH); const store = r.j.store || (r.j.stores || [])[0]; ok('10 store create', !!store, r.j);
  if (store) { r = await req('POST', '/api/stores/save', { id: store.id, name: 'Branch 2', wallets: { nagad: { number: '01644444444', type: 'Merchant' } } }, UH); ok('10 store save wallets', r.j.ok || r.j.store, r.j); }
  // 12 referral
  r = await req('GET', '/api/referral', null, UH); const refCode = r.j.code; ok('12 referral code', !!refCode, r.j);
  r = await req('POST', '/api/register', { name: 'Friend', email: 'friend' + rnd + '@test.bd', phone: '01555555555', pass: 'password123', pass2: 'password123', terms: true, refCode });
  ok('12 referral register', !!r.j.token, r.j);
  r = await req('GET', '/api/referral', null, UH); ok('12 referral counted', r.j.referrals >= 1, r.j);
  // admin
  r = await req('POST', '/api/admin/login', { password: process.env.ADMIN_PASSWORD || 'test-admin-pass' });
  const AH = { Authorization: 'Bearer ' + r.j.token }; ok('admin login', !!r.j.token, r.j);
  r = await req('POST', '/api/admin/coupons', { code: 'TRIAL7', type: 'trial', value: 7, maxUses: 10 }, AH); ok('11 admin coupon', r.j.ok || r.j.coupon, r.j);
  r = await req('POST', '/api/coupon/redeem', { code: 'TRIAL7' }, UH); ok('11 coupon redeem', r.j.ok, r.j);
  r = await req('GET', '/api/admin/refunds', null, AH); const refunds = r.j.refunds || r.j.items || [];
  ok('5 admin refunds list', refunds.length >= 1, refunds.length);
  if (refunds[0]) { r = await req('POST', '/api/admin/refunds/act', { id: refunds[0].id, act: 'approve', note: 'manual bKash refund' }, AH); ok('5 refund approve', r.j.ok, r.j); }
  r = await req('POST', '/api/payments', { amount: 60000 }, UH); ok('13 big payment create', !!r.j.ref, r.j);
  r = await req('GET', '/api/admin/suspicious', null, AH); ok('13 suspicious alert', (r.j.items || r.j.suspicious || []).length >= 1, r.j);
  r = await req('GET', '/api/admin/activity', null, AH); ok('16 live activity', (r.j.items || r.j.activity || []).length >= 1, r.j);
  r = await req('GET', '/api/admin/expiring?days=30', null, AH); ok('17 expiring list', Array.isArray(r.j.users), r.j);
  r = await req('GET', '/api/admin/referrals', null, AH); ok('12 admin referrals', Array.isArray(r.j.items || r.j.referrals), r.j);
  // 15 support admin
  r = await req('POST', '/api/admin/admins', { email: 'support@test.bd', pass: 'supportpass1', role: 'support', name: 'Support' }, AH); ok('15 support admin create', r.j.ok || r.j.admin, r.j);
  r = await req('POST', '/api/admin/login', { email: 'support@test.bd', password: 'supportpass1' });
  const SH = { Authorization: 'Bearer ' + r.j.token }; ok('15 support login', !!r.j.token, r.j);
  r = await req('POST', '/api/admin/settings', { announcement: 'hack' }, SH); ok('15 support blocked settings', r.status === 403, r.status);
  r = await req('GET', '/api/admin/overview', null, SH); ok('15 support can view', r.status === 200, r.status);
  // 18 content
  r = await req('POST', '/api/admin/settings', { contentHomeTitle: 'Pay easily', contentHomeTitleBn: 'সহজে পেমেন্ট', contentFaq: JSON.stringify([{ q: 'Q?', qBn: 'প্রশ্ন?', a: 'A', aBn: 'উত্তর' }]) }, AH);
  ok('18 content save', r.j.ok, r.j);
  r = await req('GET', '/api/config'); ok('18 config content', r.j.content && r.j.content.homeTitle === 'Pay easily', r.j.content);
  // 14 backup + restore
  r = await req('GET', '/api/admin/export', null, AH); const backup = r.j;
  ok('14 backup export', Array.isArray(backup.users) && backup.global, Object.keys(backup));
  r = await req('POST', '/api/admin/backup-restore', { confirm: true, data: backup }, AH); ok('14 restore merge', r.j.ok, r.j);
  r = await req('POST', '/api/admin/backup-restore', { data: backup }, AH); ok('14 restore needs confirm', r.status >= 400, r.status);
  // docs page served by dev server? static check via file
  const fs = require('fs'); const docs = fs.readFileSync(__dirname + '/../public/docs.html', 'utf8');
  ok('docs page sections+api', /Bangla QR/.test(docs) && /\/api\/create/.test(docs) && /X-Signature/.test(docs) && /#/ .test(docs));
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
