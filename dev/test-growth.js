'use strict';
/* Second feature list (no KYC): growth user+admin endpoints and hooks. */
const B = 'http://localhost:' + (process.env.PORT || 3462);
let pass = 0, fail = 0;
const ok = (n, c, x) => { c ? (pass++, console.log('PASS', n)) : (fail++, console.log('FAIL', n, JSON.stringify(x || '').slice(0, 300))); };
async function req(m, p, b, h) {
  const r = await fetch(B + p, { method: m, headers: { 'Content-Type': 'application/json', ...(h || {}) },
    body: b ? JSON.stringify(b) : undefined });
  let j = {}; try { j = await r.json(); } catch {}
  return { status: r.status, j };
}
(async () => {
  const em = 'gx' + Date.now() + '@test.bd';
  let r = await req('POST', '/api/register', { name: 'Growth Shop', email: em, phone: '01700000001',
    pass: 'password123', pass2: 'password123', terms: true });
  const H = { Authorization: 'Bearer ' + r.j.token };
  ok('register', !!r.j.token, r.j);
  const apiKey = r.j.apiKey;

  r = await req('POST', '/api/gx/settings', { goalMonthly: 100000, vatRate: 15, abEnabled: true,
    abDesignA: 'd3', abDesignB: 'd1', abSplit: 100, smartRouting: true, sound: true, confetti: true,
    backupSchedule: 'daily', reminderDays: '3,1,0' }, H);
  ok('gx settings save', r.j.ok && r.j.settings.goalMonthly === 100000, r.j);

  r = await req('GET', '/api/gx/overview', null, H);
  ok('overview goal+ab+catalog', r.j.goal && r.j.ab && r.j.catalog && /WhatsApp|wa\.me/.test(r.j.catalog.whatsappShare), r.j.goal);

  // blacklist blocks payment creation for that customer
  r = await req('POST', '/api/gx/blacklist', { value: '01999999999', reason: 'fraud' }, H);
  ok('blacklist add', r.j.ok && r.j.blacklist.length === 1, r.j);
  r = await req('POST', '/api/payments', { amount: 100, customerPhone: '01999999999' }, H);
  ok('blacklisted customer blocked', r.status === 403, r);
  r = await req('POST', '/api/payments', { amount: 100, customerPhone: '01888888888' }, H);
  ok('normal customer ok + AB variant A (100% split)', !!r.j.ref, r.j);
  const ref = r.j.ref;
  r = await req('GET', '/api/payment?ref=' + ref);
  ok('checkout abVariant + smart routing fields', r.j.abVariant === 'A' &&
    (r.j.methods || []).some(m => m.routeScore !== undefined), { ab: r.j.abVariant });

  // tax report
  r = await req('GET', '/api/gx/tax-report?rate=15', null, H);
  ok('tax report shape', r.j.rate === 15 && r.j.gross !== undefined, r.j);

  // backup schedule: backup-now + download
  r = await req('POST', '/api/gx/backup-now', {}, H);
  ok('backup now', r.j.ok && !!r.j.id, r.j);
  const dl = await fetch(B + '/api/gx/backup-download?id=' + r.j.id, { headers: H });
  ok('backup download', dl.ok, dl.status);

  // invoice reminder run (no crash)
  r = await req('POST', '/api/invoices', { customer: 'Cust', phone: '01711111111',
    items: [{ name: 'Item', qty: 1, price: 500 }],
    dueDate: new Date(Date.now() + 864e5).toISOString().slice(0, 10) }, H);
  ok('invoice create', !!(r.j.invoice && r.j.invoice.ref), r.j);
  r = await req('POST', '/api/gx/reminders-run', {}, H);
  ok('invoice auto-reminder sent', r.j.ok && r.j.reminders >= 1, r.j);

  // staff roles: invite cashier, accept, cashier can create payment but not settings
  r = await req('POST', '/api/team/invite', { email: 'cashier@test.bd', role: 'cashier' }, H);
  ok('invite cashier role', r.j.role === 'cashier' && !!r.j.code, r.j);
  const code = r.j.code;
  r = await req('POST', '/api/team/accept', { code, email: 'cashier@test.bd' });
  ok('cashier accept role token', r.j.role === 'cashier' && !!r.j.token, r.j);
  const CH = { Authorization: 'Bearer ' + r.j.token };
  r = await req('POST', '/api/payments', { amount: 50 }, CH);
  ok('cashier can create payment', !!r.j.ref, r.j);
  r = await req('POST', '/api/settings', { businessName: 'Hacked' }, CH);
  ok('cashier cannot change settings', r.status === 403, r);

  // IP whitelist blocks API key from other IP
  r = await req('POST', '/api/gx/ip-whitelist', { list: '203.0.113.9' }, H);
  ok('ip whitelist save', r.j.ok, r.j);
  if (apiKey) {
    r = await req('POST', '/api/create', { amount: 10 }, { 'x-api-key': apiKey });
    ok('api blocked from non-whitelisted IP', r.status === 403, r);
    await req('POST', '/api/gx/ip-whitelist', { list: '' }, H);
    r = await req('POST', '/api/create', { amount: 10 }, { 'x-api-key': apiKey });
    ok('api ok after whitelist cleared', !!r.j.ref, r.j);
  } else ok('api key present for IP test', false, {});

  // admin
  r = await req('POST', '/api/admin/login', { password: process.env.ADMIN_PASSWORD || 'test-admin' });
  const AH = { Authorization: 'Bearer ' + r.j.token };
  ok('admin login', !!r.j.token, r.j);
  r = await req('GET', '/api/gx-admin/overview', null, AH);
  ok('admin overview risk/ranking/churn/profit/queue',
    Array.isArray(r.j.risk) && Array.isArray(r.j.ranking) && Array.isArray(r.j.churn) &&
    r.j.profit && Array.isArray(r.j.webhookQueue), Object.keys(r.j));
  r = await req('POST', '/api/gx-admin/promo', { title: 'Eid Offer', body: '50% off plan', coupon: 'EID50' }, AH);
  ok('promo campaign publish', r.j.ok && !!r.j.campaign.id, r.j);
  const promoId = r.j.campaign.id;
  r = await req('GET', '/api/gx-public/promo?id=' + promoId);
  ok('public promo page data', r.j.campaign && r.j.campaign.coupon === 'EID50', r.j);
  r = await req('POST', '/api/gx-admin/cost', { label: 'Vercel', amount: 2000, kind: 'cost' }, AH);
  ok('cost entry', r.j.ok, r.j);
  r = await req('POST', '/api/gx-admin/broadcast', { title: 'Hello merchants', body: 'New features' }, AH);
  ok('broadcast sent', r.j.ok && r.j.sent >= 1, r.j);
  r = await req('POST', '/api/gx-admin/landing-ab', { enabled: true, aBn: 'হেডলাইন A', aEn: 'Headline A',
    bBn: 'হেডলাইন B', bEn: 'Headline B', split: 100, resetStats: true }, AH);
  ok('landing AB save', r.j.ok, r.j);
  r = await req('GET', '/api/gx-public/headline');
  ok('landing headline A served', r.j.enabled && r.j.variant === 'A' && r.j.headlineEn === 'Headline A', r.j);
  r = await req('POST', '/api/gx-admin/webhook-retry', {}, AH);
  ok('webhook retry run', r.j.ok, r.j);

  console.log(`\n${pass}/${pass + fail} PASS`);
  process.exit(fail ? 1 : 0);
})();
