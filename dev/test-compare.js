'use strict';
const core = require('../lib/core.js');
const B = 'http://localhost:' + (process.env.PORT || 3471); let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x ? JSON.stringify(x).slice(0, 300) : ''); } };
async function req(m, p, b, h) { const r = await fetch(B + p, { method: m, headers: { 'Content-Type': 'application/json', ...(h || {}) }, body: b ? JSON.stringify(b) : undefined }); let j = {}; try { j = await r.json(); } catch {} return { status: r.status, j }; }
(async () => {
  const rnd = Date.now().toString(36);
  // sender aliases (unit)
  ok('sender aliases new MFS', core.normSenderName('iPay') === 'ipay' && core.normSenderName('SureCash') === 'surecash' && core.normSenderName('mCash') === 'mcash' && core.normSenderName('MyCash') === 'mycash' && core.normSenderName('CellFin') === 'cellfin');
  ok('planLimits defaults', core.planLimits({}).trial.tx === 25 && core.planLimits({}).starter.tx === 100 && core.planLimits({}).pro.tx === 0 && core.planLimits({}).business.stores === 0);

  // config: planLimits + stats + methods
  let r = await req('GET', '/api/config');
  ok('config planLimits', r.j.planLimits && r.j.planLimits.trial.stores === 1 && r.j.planLimits.trial.devices === 1 && r.j.planLimits.trial.tx === 25 && r.j.planLimits.starter.tx === 100 && r.j.planLimits.pro.stores === 5 && r.j.planLimits.pro.tx === 0 && r.j.planLimits.business.devices === 0, r.j.planLimits);
  ok('config stats shape', r.j.stats && 'merchants' in r.j.stats && 'processed' in r.j.stats, r.j.stats);
  const cfgKeys = (r.j.methods || []).map(x => x.key);
  ok('config methods new enabled', ['ipay', 'surecash', 'mcash', 'mycash', 'binance', 'bybit'].every(k => cfgKeys.includes(k)), cfgKeys);
  ok('config binance kind crypto', (r.j.methods || []).find(x => x.key === 'binance')?.kind === 'crypto', r.j.methods);

  // demo endpoint (no DB writes)
  r = await req('GET', '/api/demo');
  const dm = r.j.methods || []; const dget = k => dm.find(x => x.key === k);
  ok('demo shape', r.j.demo === true && r.j.amount === 250 && dm.length > 5, r.j);
  ok('demo methods numbers', dget('bkash') && dget('bkash').number === '01700000000' && dget('ipay') && dget('binance') && dget('binance').kind === 'crypto' && !!dget('binance').number && dget('binance').logo === 'assets/logos/binance.svg' && dget('bybit').logo === 'assets/logos/bybit.svg', dm.map(x => x.key));

  // register + wallets incl. new MFS + crypto
  r = await req('POST', '/api/register', { name: 'Compare Shop', email: 'cmp' + rnd + '@test.bd', phone: '01711111111', pass: 'password123', pass2: 'password123', terms: true });
  const UH = { Authorization: 'Bearer ' + r.j.token }; const apiKey = r.j.apiKey;
  ok('register + apiKey', !!r.j.token && !!apiKey, r.j);
  r = await req('POST', '/api/settings', { businessName: 'Compare Shop', wallets: {
    bkash: { number: '01711111111', type: 'Personal' },
    ipay: { number: '01811111111', type: 'Personal' }, surecash: { number: '01911111111', type: 'Personal' },
    mcash: { number: '01611111111', type: 'Personal' }, mycash: { number: '01511111111', type: 'Personal' },
    binance: { number: '123456789', network: 'Binance Pay', asset: 'USDT' },
    bybit: { number: 'BybitUID-987', network: 'Bybit', asset: 'USDT' } } }, UH);
  ok('settings wallets save', r.j.ok, r.j);
  r = await req('GET', '/api/me', null, UH);
  ok('me crypto wallet persisted', r.j.settings.wallets.binance.number === '123456789' && r.j.settings.wallets.binance.network === 'Binance Pay' && r.j.settings.wallets.bybit.number === 'BybitUID-987', r.j.settings.wallets);
  ok('me plan usage limits', r.j.plan.usage.txLimit === 25 && r.j.plan.usage.linksLimit === 25 && r.j.plan.usage.storesLimit === 1 && r.j.plan.usage.devicesLimit === 1 && r.j.plan.plans.trial.limits.tx === 25 && r.j.plan.plans.pro.limits.stores === 5, r.j.plan);

  // checkout methods: configured / kind / network / steps / risk
  r = await req('POST', '/api/payments', { amount: 250 }, UH); const ref = r.j.ref; ok('payment create', !!ref, r.j);
  r = await req('GET', '/api/payment?ref=' + ref);
  const ms = r.j.methods || []; const get = k => ms.find(x => x.key === k);
  ok('new MFS configured', ['ipay', 'surecash', 'mcash', 'mycash'].every(k => get(k) && get(k).configured && get(k).kind === 'mfs'), ms.map(x => [x.key, x.configured, x.kind]));
  ok('binance configured crypto', get('binance') && get('binance').configured && get('binance').kind === 'crypto' && get('binance').number === '123456789' && get('binance').network === 'Binance Pay' && get('binance').asset === 'USDT', get('binance'));
  ok('bybit configured crypto', get('bybit') && get('bybit').configured && get('bybit').kind === 'crypto' && get('bybit').number === 'BybitUID-987', get('bybit'));
  ok('crypto steps + risk BN/EN', /UID/.test(get('binance').steps) && get('binance').steps.includes('Binance Pay') && /TxID/.test(get('binance').stepsEn) && !!get('binance').cryptoRisk && !!get('binance').cryptoRiskBn, get('binance'));

  // crypto submit: no sender, TxID required, case preserved -> verifying (manual queue)
  let m = await req('POST', '/api/payment/method', { ref, method: 'binance' }); ok('binance method accept', m.j.ok, m.j);
  let bad = await req('POST', '/api/payment/submit', { ref, trx: 'x1' });
  ok('crypto short txid rejected', bad.status === 422, bad);
  r = await req('POST', '/api/payment/submit', { ref, trx: 'AbC123-xYz789' });
  ok('crypto submit no sender verifying', r.j.status === 'verifying', r.j);
  r = await req('GET', '/api/payment?ref=' + ref);
  ok('crypto txid case preserved', r.j.trx === 'AbC123-xYz789' && !r.j.sender && r.j.status === 'verifying', r.j);

  // crypto via payment/trx endpoint
  r = await req('POST', '/api/payments', { amount: 120 }, UH); const ref2 = r.j.ref;
  m = await req('POST', '/api/payment/method', { ref: ref2, method: 'bybit' }); ok('bybit method accept', m.j.ok, m.j);
  r = await req('POST', '/api/payment/trx', { ref: ref2, txid: 'TxHash-ABC123def' });
  ok('crypto trx endpoint verifying', r.j.status === 'verifying', r.j);

  // store limit (trial = 1)
  r = await req('POST', '/api/stores', { name: 'Store One' }, UH); ok('first store ok', !!(r.j.store && r.j.store.id), r.j);
  r = await req('POST', '/api/stores', { name: 'Store Two' }, UH); ok('second store 402', r.status === 402 && !!r.j.error_bn, r);
  r = await req('POST', '/api/stores/save', { name: 'Store Three' }, UH); ok('stores/save new 402', r.status === 402, r);

  // device limit (trial = 1)
  r = await req('POST', '/api/devices', { name: 'Phone One' }, UH); ok('first device ok', !!r.j.apiKey, r.j);
  r = await req('POST', '/api/devices', { name: 'Phone Two' }, UH); ok('second device 402', r.status === 402 && !!r.j.error_bn, r);

  // API create: success/cancel/metadata/customer + idempotency replay
  const KH = { 'X-API-Key': apiKey, 'Idempotency-Key': 'idem-' + rnd };
  r = await req('POST', '/api/create', { amount: 300, success_url: 'https://shop.example/ok', cancel_url: 'https://shop.example/cancel', metadata: { order: 'A1', qty: 2 }, customer_email: 'buyer@test.bd', customer_name: 'Buyer', customer_phone: '01722222222' }, KH);
  const apiRef = r.j.ref;
  ok('api create fields', !!apiRef && r.j.successUrl === 'https://shop.example/ok' && r.j.cancelUrl === 'https://shop.example/cancel' && r.j.customerEmail === 'buyer@test.bd' && r.j.metadata && r.j.metadata.order === 'A1', r.j);
  const replay = await req('POST', '/api/create', { amount: 999 }, KH);
  ok('api idempotency replay same ref', replay.j.ref === apiRef && replay.j.idempotent === true && !!replay.j.checkout_url, replay.j);
  // dashboard idempotency via body key
  r = await req('POST', '/api/payments', { amount: 80, idempotencyKey: 'dash-' + rnd, successUrl: 'https://shop.example/done', metadata: 'plain-note' }, UH);
  const dashRef = r.j.ref; ok('dashboard create fields', !!dashRef && r.j.successUrl === 'https://shop.example/done', r.j);
  const dashReplay = await req('POST', '/api/payments', { amount: 81, idempotency_key: 'dash-' + rnd }, UH);
  ok('dashboard idempotency replay', dashReplay.j.ref === dashRef && dashReplay.j.idempotent === true, dashReplay.j);

  // verify endpoint (API key required) + status endpoint kept
  r = await req('GET', '/api/verify?ref=' + apiRef, null, { 'X-API-Key': apiKey });
  ok('verify endpoint', r.j.ref === apiRef && r.j.verified === false && r.j.successUrl === 'https://shop.example/ok' && r.j.metadata.order === 'A1' && r.j.customerEmail === 'buyer@test.bd', r.j);
  r = await req('GET', '/api/verify?ref=' + apiRef);
  ok('verify without key 401', r.status === 401, r);
  r = await req('GET', '/api/status?ref=' + apiRef, null, { 'X-API-Key': apiKey });
  ok('status endpoint kept', r.j.ref === apiRef && !!r.j.status, r.j);

  // admin: stats + trial tx limit = 2
  r = await req('POST', '/api/admin/login', { password: process.env.ADMIN_PASSWORD || 'test-admin' });
  const ATH = { Authorization: 'Bearer ' + r.j.token }; ok('admin login', !!r.j.token, r.j);
  r = await req('POST', '/api/admin/settings', { limitTrialTx: -1 }, ATH);
  ok('admin limit validation 422', r.status === 422, r);
  r = await req('POST', '/api/admin/settings', { limitTrialTx: 2, statsMerchants: '500+', statsProcessed: '100000+' }, ATH);
  ok('admin limits+stats save', r.j.ok && r.j.global.planLimits.trial.tx === 2, r.j.global && r.j.global.planLimits);
  r = await req('GET', '/api/config');
  ok('config stats + limit updated', r.j.stats.merchants === '500+' && r.j.stats.processed === '100000+' && r.j.planLimits.trial.tx === 2, r.j.stats);

  // fresh user: 2 payments ok, 3rd 402
  r = await req('POST', '/api/register', { name: 'Limit Shop', email: 'lim' + rnd + '@test.bd', phone: '01733333333', pass: 'password123', pass2: 'password123', terms: true });
  const LH = { Authorization: 'Bearer ' + r.j.token }; ok('limit user register', !!r.j.token, r.j);
  const p1 = await req('POST', '/api/payments', { amount: 10 }, LH);
  const p2 = await req('POST', '/api/payments', { amount: 10 }, LH);
  const p3 = await req('POST', '/api/payments', { amount: 10 }, LH);
  ok('tx limit: 1st+2nd ok', !!p1.j.ref && !!p2.j.ref, [p1.j, p2.j]);
  ok('tx limit: 3rd 402 BN', p3.status === 402 && /সীমা/.test(p3.j.error_bn || ''), p3);

  // restore global settings for other tests on a shared server
  r = await req('POST', '/api/admin/settings', { limitTrialTx: 25, statsMerchants: '', statsProcessed: '' }, ATH);
  ok('admin settings restored', r.j.ok && r.j.global.planLimits.trial.tx === 25, r.j.global && r.j.global.planLimits);

  console.log(`\n${pass}/${pass + fail} PASS`); process.exit(fail ? 1 : 0);
})();
