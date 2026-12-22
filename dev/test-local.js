'use strict';
// Local smoke test: LOCAL_TEST=1 ADMIN_PASSWORD=... SESSION_SECRET=... node dev/server.js & node dev/test-local.js
const B = 'http://localhost:' + (process.env.PORT || 3456);
let pass = 0, fail = 0;
function ok(name, cond, extra) { if (cond) { pass++; console.log('PASS', name); } else { fail++; console.log('FAIL', name, extra ? JSON.stringify(extra).slice(0, 300) : ''); } }
async function req(method, path, body, headers) {
  const r = await fetch(B + path, { method, headers: { 'Content-Type': 'application/json', ...(headers || {}) }, body: body ? JSON.stringify(body) : undefined });
  let j = {}; try { j = await r.json(); } catch (e) { /* ignore */ }
  return { status: r.status, j };
}
(async () => {
  let r = await req('GET', '/api/health'); ok('health + emailVerification off (no provider)', r.j.ok && r.j.adminPasswordSet && r.j.emailVerification === false && r.j.emailProviderSet === false, r);
  // register validation
  r = await req('POST', '/api/register', { name: 'Test', email: 'a@test.com', phone: '01700000000', pass: 'short', pass2: 'short', terms: true });
  ok('register weak pass rejected', r.status === 422, r);
  r = await req('POST', '/api/register', { name: 'Test Shop', email: 'a@test.com', phone: '01700000000', pass: 'password123', pass2: 'password123', terms: true });
  ok('register no OTP: direct token + apiKey once', r.j.needsVerification === false && r.j.emailVerification === false && !!r.j.token && !!r.j.apiKey && !r.j.devCode, r);
  const tok = r.j.token, apiKey = r.j.apiKey, H = { Authorization: 'Bearer ' + tok };
  r = await req('POST', '/api/login', { email: 'a@test.com', pass: 'password123' });
  ok('login works immediately (no verify step)', !!r.j.token, r);
  r = await req('POST', '/api/resend-code', { email: 'a@test.com' });
  ok('resend-code says verification off', r.j.ok && r.j.needsVerification === false, r);
  r = await req('GET', '/api/me', null, H);
  ok('me verified + masked key + trial plan', r.j.user.verified === true && r.j.user.apiKeyMasked.includes('••••') && !JSON.stringify(r.j).includes(apiKey) && r.j.plan.trial && r.j.plan.active, r.j.user);
  // amount validation
  r = await req('POST', '/api/payments', { amount: '' }, H); ok('empty amount error', r.status === 422, r);
  r = await req('POST', '/api/payments', { amount: 999999999 }, H); ok('huge amount error', r.status === 422, r);
  // checkout before wallet setup -> clear not-configured
  r = await req('POST', '/api/payments', { amount: 250, note: 'Order 1' }, H); const ref1 = r.j.ref; ok('create payment', !!ref1, r);
  r = await req('GET', '/api/payment?ref=' + ref1);
  ok('payment merchant/note/expiry/methods', r.j.merchant === 'Test Shop' && r.j.note === 'Order 1' && r.j.expiresAt > Date.now() && r.j.methods.every(m => m.configured === false), r.j);
  r = await req('POST', '/api/payment/method', { ref: ref1, method: 'bkash' });
  ok('wallet not configured clear msg', r.status === 422 && /not set up|সেট করেননি/.test(r.j.error + r.j.error_bn), r);
  // wallet setup
  r = await req('POST', '/api/settings', { businessName: 'Test Shop BD', wallets: { bkash: { number: '01712345678', type: 'Personal' }, nagad: { number: '01812345678', type: 'Merchant' } }, smsNumbers: ['01712345678'], paymentLink: 'https://example.com/pay' }, H);
  ok('settings wallet save', r.j.ok, r);
  r = await req('POST', '/api/payment/method', { ref: ref1, method: 'bkash' }); ok('method select after wallet', r.j.ok, r);
  r = await req('GET', '/api/payment?ref=' + ref1);
  ok('checkout QR svg + number', r.j.qrSvg.startsWith('data:image/svg+xml') && r.j.methods.find(m => m.key === 'bkash').number === '01712345678' && r.j.merchant === 'Test Shop BD', { qr: (r.j.qrSvg || '').slice(0, 30) });
  // device + SMS match
  r = await req('POST', '/api/devices', { name: 'My Phone' }, H); const devKey = r.j.apiKey, devId = r.j.id; ok('device key once', !!devKey, r);
  r = await req('GET', '/api/me', null, H); ok('device key masked in me', !JSON.stringify(r.j).includes(devKey), r.j.devices);
  r = await req('POST', '/api/devices/pair-code', { id: devId }, H); ok('pairing code', !!r.j.pairingCode, r);
  r = await req('POST', '/api/payment/submit', { ref: ref1, sender: '01999999999', trx: 'ABC123XYZ' }); ok('submit verifying', r.j.status === 'verifying', r);
  r = await req('POST', '/api/sms/webhook', { message: 'You have received Tk 250.00 from 01999999999. TrxID ABC123XYZ. Balance Tk 1000' }, { 'X-Device-Key': devKey });
  ok('sms webhook stored+matched', r.j.stored && r.j.matched >= 1, r);
  r = await req('GET', '/api/status?ref=' + ref1); ok('payment paid via SMS', r.j.status === 'paid', r);
  r = await req('GET', '/api/me', null, H); ok('stats paid/pending consistent', r.j.stats.paid === 250 && r.j.stats.pending === 0, r.j.stats);
  // API key create + regen + revoke
  r = await req('POST', '/api/create', { amount: 100 }, { 'X-Api-Key': apiKey }); ok('merchant API create', !!r.j.ref && !!r.j.checkout_url, r);
  const ref2 = r.j.ref;
  r = await req('POST', '/api/payment/cancel', { ref: ref2 }); ok('cancel payment', r.j.status === 'cancelled', r);
  r = await req('POST', '/api/apikey/regenerate', { pass: 'wrong' }, H); ok('regen wrong pass', r.status === 401, r);
  r = await req('POST', '/api/apikey/regenerate', { pass: 'password123' }, H); const key2 = r.j.apiKey; ok('regen new key', !!key2 && key2 !== apiKey, r);
  r = await req('POST', '/api/create', { amount: 100 }, { 'X-Api-Key': apiKey }); ok('old key dead', r.status === 401, r);
  r = await req('POST', '/api/apikey/revoke', { pass: 'password123' }, H); ok('revoke key', r.j.ok, r);
  r = await req('POST', '/api/create', { amount: 100 }, { 'X-Api-Key': key2 }); ok('revoked key dead', r.status === 401, r);
  // admin
  r = await req('POST', '/api/admin/login', { password: 'wrong' }); ok('admin wrong pass clear', r.status === 401 && /Wrong admin/.test(r.j.error), r);
  r = await req('POST', '/api/admin/login', { password: process.env.ADMIN_PASSWORD || 'test-admin-pass' }); ok('admin login ok', !!r.j.token, r);
  const AH = { Authorization: 'Bearer ' + r.j.token };
  r = await req('GET', '/api/admin/overview', null, AH); ok('admin overview users', Array.isArray(r.j.users) && r.j.users.length >= 1, r.j.users);
  const uid = r.j.users[0].id;
  r = await req('POST', '/api/plan/request', { plan: 'pro' }, H); ok('plan request', r.j.ok && r.j.price === 999, r);
  r = await req('POST', '/api/admin/plan', { id: uid, plan: 'pro', days: 30 }, AH); ok('admin activate plan', r.j.ok, r);
  r = await req('GET', '/api/me', null, H); ok('plan pro active', r.j.plan.plan === 'pro' && r.j.plan.active, r.j.plan);
  // forgot/reset
  r = await req('POST', '/api/forgot', { email: 'a@test.com' }); ok('forgot admin fallback wording + devToken', !!r.j.devToken && /অ্যাডমিন/.test(r.j.message_bn || ''), r);
  r = await req('POST', '/api/reset', { email: 'a@test.com', token: r.j.devToken, pass: 'newpassword123', pass2: 'newpassword123' }); ok('reset ok', r.j.ok, r);
  r = await req('POST', '/api/login', { email: 'a@test.com', pass: 'newpassword123' }); ok('login new pass', !!r.j.token, r);
  // contact
  r = await req('POST', '/api/contact', { name: 'X', email: 'x@test.com', message: 'Hello there' }); ok('contact stored', r.j.ok, r);
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
