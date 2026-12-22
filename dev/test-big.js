'use strict';
// Big update test: method types + steps, one Bangla QR for all MFS, user/admin features, CORS normalize.
// Run: LOCAL_TEST=1 ADMIN_PASSWORD=test-admin-pass ALLOWED_ORIGIN=https://kryopay.kesug.com/ PORT=3457 node dev/server.js & PORT=3457 node dev/test-big.js
const B = 'http://localhost:' + (process.env.PORT || 3457);
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x ? JSON.stringify(x).slice(0, 400) : ''); } };
async function req(method, path, body, headers) {
  const r = await fetch(B + path, { method, headers: { 'Content-Type': 'application/json', ...(headers || {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text(); let j = {}; try { j = JSON.parse(text); } catch (e) { /* csv */ }
  return { status: r.status, j, text, headers: r.headers };
}
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=';
(async () => {
  // CORS: ALLOWED_ORIGIN env has trailing slash; response must echo origin WITHOUT slash
  let r = await fetch(B + '/api/admin/login', { method: 'OPTIONS', headers: { Origin: 'https://kryopay.kesug.com', 'Access-Control-Request-Method': 'POST' } });
  ok('CORS trailing-slash env normalized', r.headers.get('access-control-allow-origin') === 'https://kryopay.kesug.com', r.headers.get('access-control-allow-origin'));
  ok('CORS Vary Origin', /Origin/.test(r.headers.get('vary') || ''));
  const core = require('../lib/core.js');
  ok('normalizeType variants', core.normalizeType('Send Money') === 'Personal' && core.normalizeType('Payment') === 'Merchant' && core.normalizeType('Cash In') === 'Agent' && core.normalizeType('bangla qr') === 'Bangla QR');
  ok('steps differ per type', /Send Money/.test(core.defSteps('bkash', 'bn', 'Personal')) && /Payment/.test(core.defSteps('bkash', 'bn', 'Merchant')) && /Cash In/.test(core.defSteps('bkash', 'bn', 'Agent')) && /Bangla QR/.test(core.defSteps('bkash', 'bn', 'Bangla QR')));

  // admin login + global Bangla QR upload
  r = await req('POST', '/api/admin/login', { password: process.env.ADMIN_PASSWORD || 'test-admin-pass' });
  const AH = { Authorization: 'Bearer ' + r.j.token }; ok('admin login', !!r.j.token, r);
  r = await req('POST', '/api/admin/settings', { banglaQr: PNG, announcement: 'টেস্ট ঘোষণা', pricePro: 1099, trialDays: 5 }, AH);
  ok('admin global settings + Bangla QR upload', r.j.ok && !!r.j.global.banglaQr && r.j.global.prices.pro === 1099, r.j);
  const globalQr = r.j.global.banglaQr;
  r = await req('GET', '/api/config'); ok('public config prices/announcement', r.j.prices.pro === 1099 && r.j.announcement === 'টেস্ট ঘোষণা' && r.j.trialDays === 5, r.j);
  // set bkash + nagad type Bangla QR, rocket Merchant (regen steps)
  r = await req('POST', '/api/admin/method-save', { key: 'bkash', mtype: 'Bangla QR', regenSteps: true, enabled: true }, AH); ok('bkash type Bangla QR', r.j.ok, r);
  r = await req('POST', '/api/admin/method-save', { key: 'nagad', mtype: 'Bangla QR', regenSteps: true, enabled: true }, AH); ok('nagad type Bangla QR', r.j.ok, r);
  r = await req('POST', '/api/admin/method-save', { key: 'rocket', mtype: 'Merchant', number: '01712345678', regenSteps: true, enabled: true }, AH); ok('rocket type Merchant', r.j.ok, r);
  r = await req('GET', '/api/admin/methods', null, AH);
  const bk = r.j.methods.find(m => m.key === 'bkash'), rk = r.j.methods.find(m => m.key === 'rocket');
  ok('admin methods types + steps per type', bk.mtype === 'Bangla QR' && /Bangla QR/.test(bk.steps) && rk.mtype === 'Merchant' && /Payment/.test(rk.steps), { bk: bk.mtype, rk: rk.mtype });
  ok('admin methods global QR exposed', r.j.globalBanglaQr === globalQr, r.j.globalBanglaQr);

  // user register (trial days from global = 5), wallet types
  r = await req('POST', '/api/register', { name: 'Big Shop', email: 'big@test.com', phone: '01700000001', pass: 'password123', pass2: 'password123', terms: true });
  const H = { Authorization: 'Bearer ' + r.j.token }; ok('register', !!r.j.token, r);
  r = await req('POST', '/api/settings', { businessName: 'Big Shop BD', brandColor: '#123abc', wallets: { bkash: { type: 'Bangla QR' }, nagad: { type: 'Bangla QR' }, rocket: { number: '01812345678', type: 'Agent' } } }, H);
  ok('user wallet types incl Bangla QR (no number)', r.j.ok, r);
  r = await req('POST', '/api/payments', { amount: 300, note: 'Big order' }, H); const ref = r.j.ref; ok('create payment', !!ref, r);
  r = await req('GET', '/api/payment?ref=' + ref);
  const mb = r.j.methods.find(m => m.key === 'bkash'), mn = r.j.methods.find(m => m.key === 'nagad'), mr = r.j.methods.find(m => m.key === 'rocket');
  ok('one global QR for all MFS + configured + number hidden', mb.qr === globalQr && mn.qr === globalQr && mb.configured && mn.configured && mb.number === '' && mb.qrSource === 'global', { mb, mn });
  ok('agent steps for rocket wallet', mr.mtype === 'Agent' && /Cash In/.test(mr.steps), mr);
  ok('checkout branding', r.j.brandColor === '#123abc' && r.j.merchant === 'Big Shop BD', r.j);
  r = await req('POST', '/api/payment/method', { ref, method: 'bkash' }); ok('select Bangla QR method', r.j.ok, r);
  // user own QR overrides global
  r = await req('POST', '/api/settings', { banglaQr: PNG }, H); ok('user own Bangla QR upload', r.j.ok, r);
  r = await req('GET', '/api/payment?ref=' + ref);
  ok('user QR overrides global', r.j.methods.find(m => m.key === 'bkash').qrSource === 'user', r.j.methods.find(m => m.key === 'bkash'));
  r = await req('POST', '/api/settings', { banglaQr: 'data:text/plain;base64,AAAA' }, H);
  ok('bad QR image rejected', r.status === 422, r);

  // admin manual approve with note -> notification + webhook log endpoint
  r = await req('POST', '/api/admin/act', { ref, act: 'paid', note: 'Verified by admin' }, AH); ok('admin approve with note', r.j.ok && r.j.done, r);
  r = await req('GET', '/api/me', null, H);
  ok('me chart/usage/notifications/announcement', Array.isArray(r.j.chart.days) && r.j.chart.days.length === 30 && r.j.plan.usage && r.j.notifications.length >= 1 && r.j.announcement === 'টেস্ট ঘোষণা', { chart: r.j.chart && r.j.chart.days.length, notif: r.j.notifications.length });
  ok('me plan price from global', r.j.plan.plans.pro.price === 1099, r.j.plan.plans);
  r = await req('GET', '/api/payments/list?status=paid&q=Big', null, H);
  ok('payments filter status+search', r.j.payments.length === 1 && r.j.payments[0].ref === ref, r.j);
  r = await req('GET', '/api/payments/export', null, H);
  ok('payments CSV export', /"Ref","Amount"/.test(r.text) && r.text.includes(ref) && /text\/csv/.test(r.headers.get('content-type') || ''), r.text.slice(0, 120));
  r = await req('GET', '/api/payments/detail?ref=' + ref, null, H);
  ok('payment detail + admin note', r.j.payment.adminNote === 'Verified by admin', r.j);
  r = await req('POST', '/api/notifications/read', {}, H); ok('notifications mark read', r.j.ok, r);
  const whSrv = require('http').createServer((q, w) => { w.statusCode = 200; w.end('{}'); });
  await new Promise(res => whSrv.listen(0, res));
  r = await req('POST', '/api/webhook/test', { url: 'http://localhost:' + whSrv.address().port + '/hook' }, H);
  whSrv.close();
  ok('webhook test + log', r.j.ok && r.j.status === 200, r);
  r = await req('GET', '/api/webhook/log', null, H);
  ok('webhook delivery log', r.j.log.length >= 1 && r.j.log[0].event === 'webhook.test', r.j);

  // admin overview stats/payments/global, user detail/suspend/trial/apikey
  r = await req('GET', '/api/admin/overview', null, AH);
  ok('admin overview stats/chart/payments/global', r.j.stats.users >= 1 && r.j.stats.paidAmount >= 300 && Array.isArray(r.j.chart) && r.j.payments.length >= 1 && !!r.j.global.banglaQr, r.j.stats);
  const uid = r.j.users.find(u => u.email === 'big@test.com').id;
  r = await req('GET', '/api/admin/user-detail?id=' + uid, null, AH);
  ok('admin user detail', r.j.user.email === 'big@test.com' && r.j.payments.length >= 1, r.j.user);
  r = await req('POST', '/api/admin/user-trial', { id: uid, days: 2 }, AH); ok('admin extend trial', r.j.ok && r.j.trialEnds > Date.now(), r);
  r = await req('POST', '/api/admin/user-apikey-reset', { id: uid }, AH); ok('admin reset user API key', !!r.j.apiKey, r);
  r = await req('POST', '/api/admin/user-suspend', { id: uid, suspend: true }, AH); ok('admin suspend user', r.j.suspended === true, r);
  r = await req('POST', '/api/login', { email: 'big@test.com', pass: 'password123' });
  ok('suspended login blocked', r.status === 403, r);
  r = await req('POST', '/api/payments', { amount: 50 }, H);
  ok('suspended payment creation blocked', r.status === 403, r);
  r = await req('POST', '/api/admin/user-suspend', { id: uid, suspend: false }, AH); ok('admin activate user', r.j.suspended === false, r);
  r = await req('POST', '/api/login', { email: 'big@test.com', pass: 'password123' }); ok('login after activate', !!r.j.token, r);
  r = await req('GET', '/api/admin/payments?status=paid', null, AH);
  ok('admin payments search/filter', r.j.payments.length >= 1 && r.j.payments.every(x => x.status === 'paid'), r.j.payments.length);
  r = await req('GET', '/api/admin/export-csv?type=users', null, AH);
  ok('admin users CSV', /Email/.test(r.text) && r.text.includes('big@test.com'), r.text.slice(0, 100));
  r = await req('GET', '/api/admin/export-csv?type=payments', null, AH);
  ok('admin payments CSV', r.text.includes(ref), r.text.slice(0, 100));
  r = await req('GET', '/api/admin/audit?q=user-suspend', null, AH);
  ok('audit filter', r.j.audit.length >= 1 && r.j.audit.every(x => x.action.includes('suspend')), r.j.audit);
  // contact status
  r = await req('POST', '/api/contact', { name: 'C', email: 'c@test.com', message: 'Hello admin' }); ok('contact create', r.j.ok, r);
  r = await req('GET', '/api/admin/overview', null, AH);
  const cid = r.j.contacts[0].id;
  r = await req('POST', '/api/admin/contact-status', { id: cid, status: 'replied' }, AH);
  ok('contact replied status', r.j.status === 'replied', r);
  // registration off / maintenance toggles
  r = await req('POST', '/api/admin/settings', { registrationOpen: false }, AH); ok('registration off save', r.j.ok, r);
  r = await req('POST', '/api/register', { name: 'X', email: 'x2@test.com', phone: '01700000002', pass: 'password123', pass2: 'password123', terms: true });
  ok('registration closed blocked', r.status === 403, r);
  r = await req('POST', '/api/admin/settings', { registrationOpen: true, maintenance: false }, AH); ok('registration reopened', r.j.ok, r);
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
