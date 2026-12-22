'use strict';
// 20 features + per-method receive limits test.
// Run: LOCAL_TEST=1 ADMIN_PASSWORD=test-admin PORT=3495 node dev/server.js & PORT=3495 node dev/test-features20.js
const fs = require('fs'), path = require('path');
const B = 'http://localhost:' + (process.env.PORT || 3495); let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x ? JSON.stringify(x).slice(0, 300) : ''); } };
async function req(m, p, b, h) { const r = await fetch(B + p, { method: m, headers: { 'Content-Type': 'application/json', ...(h || {}) }, body: b ? JSON.stringify(b) : undefined });
  const t = await r.text(); let j = {}; try { j = JSON.parse(t); } catch {} return { status: r.status, j, text: t }; }
(async () => {
  const rnd = Date.now().toString(36);
  let r = await req('POST', '/api/admin/login', { password: process.env.ADMIN_PASSWORD || 'test-admin' });
  const AH = { Authorization: 'Bearer ' + r.j.token }; ok('admin login', !!r.j.token, r.j);

  // researched defaults
  r = await req('GET', '/api/fx-admin/limits', null, AH);
  ok('limits defaults bkash personal 50k/50k/300k', r.j.limits.bkash.Personal.perTxn === 50000 && r.j.limits.bkash.Personal.perDay === 50000 && r.j.limits.bkash.Personal.perMonth === 300000, r.j.limits && r.j.limits.bkash);
  ok('limits defaults rocket perTxn 25k, upay 25k', r.j.limits.rocket.Personal.perTxn === 25000 && r.j.limits.upay.Personal.perTxn === 25000);
  ok('limits defaults cellfin 5L/10L/10L, merchant/bqr unlimited', r.j.limits.cellfin.Personal.perTxn === 500000 && r.j.limits.bkash.Merchant.perDay === 0 && r.j.limits.bkash['Bangla QR'].perDay === 0);
  ok('limits source note present', /Bangladesh Bank/.test(r.j.source || ''), r.j.source);

  // register + wallets
  r = await req('POST', '/api/register', { name: 'FX Shop', email: 'fx' + rnd + '@test.bd', phone: '01712345678', pass: 'password123', pass2: 'password123', terms: true });
  const H = { Authorization: 'Bearer ' + r.j.token }; ok('register', !!r.j.token, r.j);
  r = await req('POST', '/api/settings', { supportWhatsapp: '8801712345678', supportContact: 'fx@test.bd',
    wallets: { bkash: { number: '01712345678', type: 'Personal' }, rocket: { number: '01812345678', type: 'Personal' }, nagad: { number: '01912345678', type: 'Personal' } } }, H);
  ok('settings wallets', r.status === 200, r.j);

  // per-transaction block: Rocket personal max 25,000
  r = await req('POST', '/api/payments', { amount: 30000 }, H); const refBig = r.j.ref;
  r = await req('POST', '/api/payment/method', { ref: refBig, method: 'rocket' });
  ok('rocket 30k blocked by per-txn limit 25k', r.status === 422 && /limit/.test(r.j.error || ''), r.j);
  r = await req('POST', '/api/payment/method', { ref: refBig, method: 'bkash' });
  ok('bkash 30k allowed (50k limit)', r.status === 200 && r.j.ok, r.j);

  // auto-disable at limit: admin sets bkash personal day=100
  const lim = (await req('GET', '/api/fx-admin/limits', null, AH)).j.limits;
  lim.bkash.Personal.perDay = 100;
  r = await req('POST', '/api/fx-admin/limits', { limits: lim, warnAt: 80, enforce: true }, AH);
  ok('admin save limits', r.j.ok && r.j.limits.bkash.Personal.perDay === 100, r.j.limits && r.j.limits.bkash);
  r = await req('POST', '/api/payments', { amount: 500 }, H); const ref500 = r.j.ref;
  r = await req('GET', '/api/payment?ref=' + ref500);
  const bk = (r.j.methods || []).find(x => x.key === 'bkash');
  ok('bkash auto-disabled at limit in checkout', bk && bk.configured === false && bk.limitReached === true && !!bk.limitNote, bk);
  ok('receiveLimit annotated', bk && bk.receiveLimit && bk.receiveLimit.perDay === 100, bk && bk.receiveLimit);
  r = await req('POST', '/api/payment/method', { ref: ref500, method: 'bkash' });
  ok('bkash method selection blocked', r.status === 422, r.j);
  // reset defaults
  r = await req('POST', '/api/fx-admin/limits-reset', {}, AH);
  ok('limits reset to researched defaults', r.j.limits.bkash.Personal.perDay === 50000, r.j.limits.bkash);

  // dashboard usage bars data
  r = await req('GET', '/api/fx/limits', null, H);
  ok('user limit usage rows', Array.isArray(r.j.rows) && r.j.rows.some(x => x.key === 'bkash' && x.limits.perDay === 50000), r.j.rows);

  // flags per plan
  r = await req('GET', '/api/fx/flags', null, H);
  ok('flags default all on for trial', r.j.flags.loyalty === true && r.j.flags.recurring === true, r.j);
  const table = { trial: ['commandPalette'], starter: [], pro: [], business: [], none: [] };
  r = await req('POST', '/api/fx-admin/flags', { table }, AH);
  ok('admin save plan flags', r.j.ok, r.j);
  r = await req('POST', '/api/fx/recurring', { title: 'Rent', amount: 1000, everyDays: 30 }, H);
  ok('recurring blocked when flag off for plan', r.status === 403, r.j);
  const all = ['commandPalette','apiPlayground','themePreview','exportCenter','notifyPrefs','loyalty','recurring','qrPoster','analytics','autoLang'];
  await req('POST', '/api/fx-admin/flags', { table: { trial: all, starter: all, pro: all, business: all, none: [] } }, AH);

  // recurring CRUD + public pay
  r = await req('POST', '/api/fx/recurring', { title: 'Monthly rent', amount: 1500, everyDays: 30, customerName: 'Karim', customerPhone: '01799999999' }, H);
  const recId = r.j.recurring && r.j.recurring.id;
  ok('recurring create', !!recId && /recurring/.test(r.j.recurring.link), r.j);
  r = await req('GET', '/api/recurring-pay?id=' + recId);
  ok('recurring public page data', r.j.recurring && r.j.recurring.amount === 1500, r.j);
  r = await req('POST', '/api/recurring-pay', { id: recId });
  ok('recurring public pay creates checkout', !!r.j.ref && /#\/c\//.test(r.j.payUrl || ''), r.j);
  r = await req('GET', '/api/fx/recurring', null, H);
  ok('recurring list cycles=1', r.j.recurring[0] && r.j.recurring[0].cycles === 1, r.j.recurring);

  // loyalty: pay a payment with customerPhone, admin approve -> points
  r = await req('POST', '/api/payments', { amount: 2000, customerPhone: '01788888888' }, H); const refL = r.j.ref;
  await req('POST', '/api/payment/method', { ref: refL, method: 'nagad' });
  r = await req('POST', '/api/payment/submit', { ref: refL, sender: '01788888888', trx: 'FXLOYAL123' });
  ok('loyalty payment verifying', r.j.status === 'verifying', r.j);
  r = await req('POST', '/api/admin/act', { ref: refL, act: 'paid' }, AH);
  ok('admin approve loyalty payment', r.j.ok, r.j);
  r = await req('GET', '/api/fx/loyalty', null, H);
  const cust = (r.j.customers || []).find(c => c.phone === '01788888888');
  ok('loyalty points earned 20 (2000/100)', cust && cust.points === 20, r.j.customers);
  r = await req('POST', '/api/fx/loyalty-redeem', { phone: '01788888888', points: 10 }, H);
  ok('loyalty redeem coupon ৳10', r.j.ok && /^LOYAL/.test(r.j.code) && r.j.value === 10 && r.j.pointsLeft === 10, r.j);

  // fraud hold: duplicate TrxID
  r = await req('POST', '/api/payments', { amount: 300 }, H); const refF = r.j.ref;
  await req('POST', '/api/payment/method', { ref: refF, method: 'nagad' });
  r = await req('POST', '/api/payment/submit', { ref: refF, sender: '01777777777', trx: 'FXLOYAL123' });
  ok('fraud dup trx stays verifying (held)', r.j.status === 'verifying', r.j);
  r = await req('GET', '/api/fx-admin/fraud', null, AH);
  ok('fraud held list has dup payment', (r.j.held || []).some(p => p.ref === refF && /duplicate/.test(p.fraudReason)), r.j.held);
  r = await req('POST', '/api/fx-admin/fraud-release', { ref: refF }, AH);
  ok('fraud release', r.j.ok, r.j);

  // notify prefs + export + playground + analytics
  r = await req('POST', '/api/fx/notify-prefs', { telegram: false, whatsapp: true, email: true, inApp: true }, H);
  ok('notify prefs save', r.j.ok && r.j.prefs.telegram === false, r.j);
  r = await req('GET', '/api/fx/export?kind=payments&format=csv', null, H);
  ok('export csv payments', /"Ref","Amount"/.test(r.text) && r.text.includes(refL), r.text.slice(0, 120));
  r = await req('GET', '/api/fx/export?kind=loyalty&format=json', null, H);
  ok('export json loyalty', r.j.kind === 'loyalty' && Array.isArray(r.j.data), r.j);
  r = await req('POST', '/api/fx/playground', { action: 'create', amount: 111 }, H);
  ok('playground create', !!r.j.ref, r.j);
  const ov0 = (await req('GET', '/api/admin/overview', null, AH)).j;
  const me = { id: (ov0.users.find(u => /fx.*@test\.bd/.test(u.email)) || {}).id };
  r = await req('POST', '/api/track', { ref: refL, page: 'checkout', event: 'view' });
  ok('analytics beacon', r.j.ok, r.j);
  r = await req('GET', '/api/fx/analytics', null, H);
  ok('analytics funnel', r.j.funnel && r.j.funnel.created >= 4 && r.j.funnel.paid >= 1, r.j.funnel);

  // admin: bulk, health, announcement, backup, forecast, sla, method-health, heatmap
  r = await req('POST', '/api/fx-admin/bulk-users', { ids: [me.id], action: 'notify', message: 'Hello from admin' }, AH);
  ok('bulk notify', r.j.ok && r.j.done === 1, r.j);
  r = await req('GET', '/api/fx-admin/health', null, AH);
  ok('system health', r.j.ok && r.j.users >= 1, r.j);
  const future = new Date(Date.now() + 864e5).toISOString();
  r = await req('POST', '/api/fx-admin/announcement', { announcement: 'আগামীকালের ঘোষণা', announcementEn: 'Tomorrow', from: future, to: '' }, AH);
  ok('announcement schedule save', r.j.ok, r.j);
  r = await req('GET', '/api/config');
  ok('scheduled announcement hidden before start', !r.j.announcement, r.j.announcement);
  await req('POST', '/api/fx-admin/announcement', { announcement: '', announcementEn: '', from: '', to: '' }, AH);
  r = await req('POST', '/api/fx-admin/backup-now', {}, AH);
  const bkId = r.j.id; ok('backup now', r.j.ok && !!bkId, r.j);
  r = await req('GET', '/api/fx-admin/backup-download?id=' + bkId, null, AH);
  ok('backup download json', Array.isArray(r.j.users), Object.keys(r.j));
  r = await req('GET', '/api/fx-admin/forecast', null, AH);
  ok('revenue forecast', typeof r.j.forecast30 === 'number' && r.j.days.length === 30, r.j.forecast30);
  r = await req('POST', '/api/tickets', { subject: 'Help needed', message: 'Payment issue please help', priority: 'high' }, H);
  ok('ticket create for SLA', !!(r.j.ticket && r.j.ticket.id), r.j);
  r = await req('GET', '/api/fx-admin/ticket-sla', null, AH);
  ok('ticket SLA list', r.j.slaHours === 24 && r.j.tickets.length >= 1 && r.j.tickets[0].slaDue > 0, r.j.tickets && r.j.tickets[0]);
  r = await req('GET', '/api/fx-admin/method-health', null, AH);
  ok('method health', Array.isArray(r.j.methods) && r.j.methods.some(x => x.key === 'nagad'), (r.j.methods || []).length);
  r = await req('GET', '/api/fx-admin/heatmap', null, AH);
  ok('admin heatmap 7x24', Array.isArray(r.j.adminGrid) && r.j.adminGrid.length === 7 && r.j.adminGrid[0].length === 24, r.j.auditCount);

  // frontend static
  const fx = fs.readFileSync(path.join(__dirname, '..', 'public', 'features.js'), 'utf8');
  const appHtml = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.html'), 'utf8');
  ok('features.js palette/poster/theme/analytics/autolang', fx.includes('openPalette') && fx.includes('fxPosterBtn') && fx.includes('fxPhone') && fx.includes('/api/track') && fx.includes('Asia/Dhaka'));
  ok('app.html loads features', appHtml.includes('features.js') && appHtml.includes('features.css'));

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
