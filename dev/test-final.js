'use strict';
// Final bd1b-gap additions: tickets, flat/percent fee, invoice due/address/overdue,
// SMS verify API + rate limit, affiliate terms, delete confirms (static), docs/plugin (static)
const fs = require('fs'), path = require('path');
const B = 'http://localhost:' + (process.env.PORT || 3473); let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x ? JSON.stringify(x).slice(0, 350) : ''); } };
async function req(m, p, b, h) { const r = await fetch(B + p, { method: m, headers: { 'Content-Type': 'application/json', ...(h || {}) }, body: b ? JSON.stringify(b) : undefined }); let j = {}; try { j = await r.json(); } catch {} return { status: r.status, j }; }
(async () => {
  const rnd = Date.now().toString(36);
  let r = await req('POST', '/api/register', { name: 'Final Shop', email: 'fin' + rnd + '@test.bd', phone: '01711111111', pass: 'password123', pass2: 'password123', terms: true });
  const H = { Authorization: 'Bearer ' + r.j.token }, apiKey = r.j.apiKey;
  ok('register + apiKey', !!r.j.token && !!apiKey, r.j);
  r = await req('POST', '/api/admin/login', { password: process.env.ADMIN_PASSWORD || 'test-admin' });
  const AH = { Authorization: 'Bearer ' + r.j.token }; ok('admin login', !!r.j.token, r.j);

  // 1) Support tickets user+admin
  r = await req('POST', '/api/tickets', { subject: 'Payment not matching', category: 'payment', priority: 'high', message: 'Customer paid but status is verifying.' }, H);
  const tid = r.j.ticket && r.j.ticket.id;
  ok('ticket create open/category/priority', !!tid && r.j.ticket.status === 'open' && r.j.ticket.category === 'payment' && r.j.ticket.priority === 'high' && r.j.ticket.messages.length === 1, r.j);
  r = await req('POST', '/api/tickets', { subject: 'x', message: 'hi' }, H);
  ok('ticket validation', r.status === 422, r);
  r = await req('GET', '/api/tickets', null, H);
  ok('user ticket list', r.j.tickets && r.j.tickets.some(x => x.id === tid), r.j);
  r = await req('GET', '/api/admin/tickets', null, AH);
  ok('admin ticket list', r.j.tickets && r.j.tickets.some(x => x.id === tid && x.userEmail.includes('@test.bd')), r.j);
  r = await req('POST', '/api/admin/tickets', { id: tid, message: 'We checked — please paste the SMS from SMS data.', status: 'replied' }, AH);
  ok('admin reply -> replied', r.j.ok && r.j.ticket.status === 'replied' && r.j.ticket.messages.length === 2 && r.j.ticket.messages[1].from === 'admin', r.j);
  r = await req('GET', '/api/tickets', null, H);
  const mine = (r.j.tickets || []).find(x => x.id === tid);
  ok('user sees admin reply', !!mine && mine.status === 'replied' && mine.messages[1].text.includes('paste the SMS'), mine);
  r = await req('POST', '/api/tickets/reply', { id: tid, message: 'Done, it matched now. Thanks!' }, H);
  ok('user reply reopens', r.j.ticket && r.j.ticket.status === 'open' && r.j.ticket.messages.length === 3, r.j);
  r = await req('POST', '/api/tickets/close', { id: tid }, H);
  ok('user close ticket', r.j.ok && r.j.ticket.status === 'closed', r.j);
  r = await req('GET', '/api/tickets', null, {});
  ok('tickets need login', r.status === 401, r);

  // 2) Fee flat vs percent per method
  r = await req('POST', '/api/settings', { wallets: {
    bkash: { number: '01711111111', type: 'Personal', feeType: 'flat', feeFlat: 15, feePercent: 2, feeBearer: 'customer' },
    nagad: { number: '01811111111', type: 'Personal', feeType: 'percent', feePercent: 2, feeFlat: 99, feeBearer: 'customer' } } }, H);
  ok('fee settings save', r.j.ok, r.j);
  r = await req('GET', '/api/me', null, H);
  ok('fee flat/type persisted', r.j.settings.wallets.bkash.feeType === 'flat' && r.j.settings.wallets.bkash.feeFlat === 15 && r.j.settings.wallets.nagad.feeType === 'percent', r.j.settings.wallets.bkash);
  r = await req('POST', '/api/payments', { amount: 200 }, H); const refFlat = r.j.ref;
  r = await req('POST', '/api/payment/method', { ref: refFlat, method: 'bkash' });
  ok('flat fee 200+15=215', r.j.payAmount === 215 && r.j.feeAmount === 15 && r.j.feeType === 'flat' && r.j.feeFlat === 15, r.j);
  r = await req('POST', '/api/payments', { amount: 200 }, H); const refPct = r.j.ref;
  r = await req('POST', '/api/payment/method', { ref: refPct, method: 'nagad' });
  ok('percent fee 200+2%=204', r.j.payAmount === 204 && r.j.feeAmount === 4 && r.j.feeType === 'percent', r.j);
  r = await req('POST', '/api/admin/method-save', { key: 'rocket', feeType: 'flat', feeFlat: 7, feePercent: 0, feeBearer: 'customer' }, AH);
  ok('admin method flat fee save', r.j.ok, r.j);
  r = await req('GET', '/api/admin/methods', null, AH);
  const rocket = (r.j.methods || []).find(x => x.key === 'rocket');
  ok('admin method flat fee exposed', rocket && rocket.feeType === 'flat' && rocket.feeFlat === 7, rocket);
  await req('POST', '/api/admin/method-save', { key: 'rocket', feeType: 'percent', feeFlat: 0, feePercent: 0 }, AH);

  // 3) Invoice due date + address + overdue + public link
  const past = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
  const future = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
  r = await req('POST', '/api/invoices', { customer: 'Rahim', phone: '01712345678', address: 'House 5, Road 2, Uttara, Dhaka', dueDate: past, items: [{ name: 'Service', qty: 1, price: 500 }] }, H);
  const invRef = r.j.invoice && r.j.invoice.ref;
  ok('invoice address/dueDate/overdue', !!invRef && r.j.invoice.address.includes('Uttara') && r.j.invoice.customerAddress.includes('Uttara') && r.j.invoice.dueDate === past && r.j.invoice.status === 'overdue' && r.j.invoice.overdue === true && !!r.j.invoice.link, r.j);
  r = await req('GET', '/api/invoice?ref=' + invRef);
  ok('public invoice link works (no login)', r.j.invoice && r.j.invoice.ref === invRef && r.j.invoice.status === 'overdue' && r.j.invoice.address.includes('Uttara') && !!r.j.merchant, r.j);
  r = await req('POST', '/api/invoices', { customer: 'Karim', address: 'Chattogram', dueDate: future, amount: 100 }, H);
  ok('future invoice not overdue', r.j.invoice && r.j.invoice.status === 'unpaid' && r.j.invoice.overdue === false, r.j);
  r = await req('POST', '/api/invoices', { customer: 'Bad', dueDate: '31-12-2026', amount: 100 }, H);
  ok('bad dueDate rejected', r.status === 422, r);
  r = await req('POST', '/api/invoices/pay', { ref: invRef, amount: 500 });
  ok('overdue invoice still payable', !!r.j.ref && !!r.j.checkoutUrl, r.j);

  // 4) SMS verify API + rate limit
  r = await req('POST', '/api/payments', { amount: 120 }, H); const refSms = r.j.ref;
  await req('POST', '/api/payment/method', { ref: refSms, method: 'nagad' }); // percent fee -> payAmount 122.4
  r = await req('POST', '/api/sms/verify', { payment_id: refSms, trx_id: 'SMSVER1234' }, { 'X-API-Key': 'wrong-key-123456' });
  ok('sms verify bad key 401', r.status === 401, r);
  r = await req('POST', '/api/sms/verify', { payment_id: refSms, trx_id: 'SMSVER1234' }, { 'X-API-Key': apiKey });
  ok('sms verify verifying before SMS', r.j.verified === false && r.j.status === 'verifying' && r.j.trx === 'SMSVER1234', r.j);
  r = await req('POST', '/api/sms/manual', { text: 'You have received Tk 122.40 from 01812345678. TrxID SMSVER1234', gateway: 'nagad' }, H);
  ok('manual SMS matches sms-verify payment', r.j.matchedRef === refSms && r.j.status === 'paid', r.j);
  r = await req('POST', '/api/sms/verify', { payment_id: refSms, trx_id: 'SMSVER1234' }, { 'X-API-Key': apiKey });
  ok('sms verify paid after match', r.j.verified === true && r.j.paid === true && r.j.matched === true, r.j);
  // rate limit: 60/min per API key (already used 2) -> hammer until 429 within 65 more
  let got429 = false, lastStatus = 0;
  for (let i = 0; i < 65; i++) { const x = await req('POST', '/api/sms/verify', { payment_id: refSms, trx_id: 'SMSVER1234' }, { 'X-API-Key': apiKey }); lastStatus = x.status; if (x.status === 429) { got429 = true; ok('rate limit 429 body', x.j.code === 'RATE_LIMITED' || /rate limit/i.test(x.j.error || ''), x.j); break; } }
  ok('rate limit 60/min enforced', got429, { lastStatus });

  // 7) Affiliate terms admin-editable on referral page
  r = await req('POST', '/api/admin/settings', { affiliateTerms: 'Earn 3 free days per referral. Commission paid as plan days.', affiliateTermsBn: 'প্রতি রেফারেলে ৩ দিন ফ্রি। কমিশন প্ল্যান দিন হিসেবে দেওয়া হয়।' }, AH);
  ok('admin affiliate terms save', r.j.ok && (r.j.global.affiliateTerms || '').includes('free days'), r.j.global);
  r = await req('GET', '/api/referral', null, H);
  ok('referral page terms', (r.j.affiliateTerms || '').includes('free days') && (r.j.affiliateTermsBn || '').includes('রেফারেলে'), r.j);
  r = await req('GET', '/api/config');
  ok('config affiliate terms', (r.j.affiliateTerms || '').includes('free days'), r.j.affiliateTerms);

  // 5+6) Static: docs sections, plugin zip, delete confirmations
  const pub = path.join(__dirname, '..', 'public');
  const docs = fs.readFileSync(path.join(pub, 'docs.html'), 'utf8');
  ok('docs WooCommerce/WHMCS/SMM + plugin link', docs.includes('id="integrations"') && docs.includes('WHMCS') && docs.includes('SMM') && docs.includes('downloads/mypay-woocommerce.zip'), null);
  ok('docs Android version/permissions/battery', docs.includes('id="android-app"') && /Unrestricted|Don't optimize/.test(docs) && docs.includes('pay-sms.apk'), null);
  ok('docs SMS verify + rate limit', docs.includes('/api/sms/verify') && docs.includes('429'), null);
  const zipPath = path.join(pub, 'downloads', 'mypay-woocommerce.zip');
  ok('woocommerce plugin zip exists', fs.existsSync(zipPath) && fs.statSync(zipPath).size > 1000, zipPath);
  const app = fs.readFileSync(path.join(pub, 'app.js'), 'utf8');
  ok('store delete confirm', /data-store-del[\s\S]{0,200}confirm\(/.test(app), null);
  ok('device delete confirm', /data-deldev[\s\S]{0,200}confirm\(/.test(app), null);
  ok('tickets UI user+admin', app.includes('secTickets') && app.includes('atickets') && app.includes('/api/admin/tickets'), null);
  ok('fee flat UI', app.includes('feeflat_') && app.includes('feetype_'), null);

  console.log(`\n${pass}/${pass + fail} PASS`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
