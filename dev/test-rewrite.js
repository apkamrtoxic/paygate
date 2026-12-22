'use strict';
// Simulates Vercel rewrite: /api/:path* -> /api/index?__path=:path*
const B = 'http://localhost:' + (process.env.PORT || 3456);
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x ? JSON.stringify(x).slice(0, 300) : ''); } };
async function req(method, path, body, headers) {
  const r = await fetch(B + path, { method, headers: { 'Content-Type': 'application/json', ...(headers || {}) }, body: body ? JSON.stringify(body) : undefined });
  let j = {}; try { j = await r.json(); } catch (e) { /* ignore */ }
  return { status: r.status, j };
}
(async () => {
  let r = await req('GET', '/api/index?__path=health');
  ok('rewrite health shape + emailVerification flag', r.j.ok && 'databaseConfigured' in r.j && 'adminPasswordSet' in r.j && r.j.emailVerification === false, r);
  r = await req('POST', '/api/index?__path=admin/login', { password: 'wrong' });
  ok('rewrite admin login wrong = clear 401', r.status === 401 && /Wrong admin/.test(r.j.error) && !!r.j.error_bn, r);
  r = await req('POST', '/api/index?__path=admin/login', { password: process.env.ADMIN_PASSWORD || 'test-admin-pass' });
  ok('rewrite admin login right = token', !!r.j.token, r);
  const AH = { Authorization: 'Bearer ' + r.j.token };
  r = await req('GET', '/api/index?__path=admin/overview', null, AH);
  ok('rewrite admin overview nested', Array.isArray(r.j.users), r.j);
  r = await req('GET', '/api/index?__path=admin/auto', null, AH);
  ok('rewrite admin auto nested', Array.isArray(r.j.devices), r.j);
  r = await req('GET', '/api/index?__path=admin/methods', null, AH);
  ok('rewrite admin methods nested', Array.isArray(r.j.methods) && r.j.methods.length > 0, r.j);
  r = await req('POST', '/api/index?__path=payment/method', { ref: 'nope', method: 'bkash' });
  ok('rewrite payment/method reaches app (not 404 route)', r.status !== 404 || r.j.code !== 'ROUTE_NOT_FOUND', r);
  r = await req('POST', '/api/index?__path=sms/webhook', { message: 'x' });
  ok('rewrite sms/webhook reaches app', r.status === 401, r);
  r = await req('POST', '/api/index?__path=apikey/regenerate', { pass: 'x' });
  ok('rewrite apikey/regenerate reaches app', r.status === 401, r);
  r = await req('GET', '/api/index?__path=admin/nope', null, AH);
  ok('unknown admin route JSON 404 code', r.status === 404 && r.j.code === 'ROUTE_NOT_FOUND' && !!r.j.error_bn, r);
  r = await req('GET', '/api/index?__path=totally/unknown');
  ok('unknown route JSON 404 code', r.status === 404 && r.j.code === 'ROUTE_NOT_FOUND' && /totally\/unknown/.test(r.j.error), r);
  r = await req('GET', '/api/index?__path=admin/login');
  ok('admin login GET = 405 clear', r.status === 405 && r.j.code === 'METHOD_NOT_ALLOWED', r);
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
