'use strict';
// UronToPay-gap: TallyPay/Payeer/NPSB/Bangla Multiple QR, 12 bank methods,
// NOWPayments/OxaPay/Cryptomus/CoinPayments processors, dynamic methods count,
// 4-level referral tree/earnings/commission, Add Fund tutorial + chips, docs IPN
const fs = require('fs'), path = require('path');
const B = 'http://localhost:' + (process.env.PORT || 3473); let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x ? JSON.stringify(x).slice(0, 350) : ''); } };
async function req(m, p, b, h) { const r = await fetch(B + p, { method: m, headers: { 'Content-Type': 'application/json', ...(h || {}) }, body: b ? JSON.stringify(b) : undefined }); let j = {}; try { j = await r.json(); } catch {} return { status: r.status, j }; }
const BANKS = ['bank_islami','bank_ab','bank_city','bank_sonali','bank_dbbl','bank_basic','bank_ebl','bank_brac','bank_asia','bank_agrani','bank_jamuna','bank_ific'];
const PROCS = ['nowpayments','oxapay','cryptomus','coinpayments'];
(async () => {
  const rnd = Date.now().toString(36);
  let r = await req('POST', '/api/register', { name: 'Uron Shop', email: 'uron' + rnd + '@test.bd', phone: '01711111111', pass: 'password123', pass2: 'password123', terms: true });
  const H = { Authorization: 'Bearer ' + r.j.token };
  ok('register', !!r.j.token, r.j);
  r = await req('POST', '/api/admin/login', { password: process.env.ADMIN_PASSWORD || 'test-admin' });
  const AH = { Authorization: 'Bearer ' + r.j.token }; ok('admin login', !!r.j.token, r.j);

  // config: dynamic methods + count
  r = await req('GET', '/api/config');
  const keys = (r.j.methods || []).map(m => m.key);
  ok('config methods include tallypay/payeer/npsb/banglamultiqr', ['tallypay','payeer','npsb','banglamultiqr'].every(k => keys.includes(k)), keys);
  ok('config methods include 12 banks', BANKS.every(k => keys.includes(k)), keys);
  ok('config methods include 4 processors', PROCS.every(k => keys.includes(k)), keys);
  ok('config methodsCount dynamic = enabled count', r.j.methodsCount === keys.length && keys.length >= 35, { count: r.j.methodsCount, len: keys.length });
  ok('config referralCommission 4 levels', Array.isArray(r.j.referralCommission) && r.j.referralCommission.length === 4, r.j.referralCommission);

  // settings: bank account/branch, tallypay, processors api key/address, payeer, multiqr
  const wallets = { tallypay: { number: '01712345678', type: 'Personal' },
    npsb: { number: '1234567890123', bankName: 'NPSB', branch: 'Dhaka Main', accountName: 'Uron Shop' },
    banglamultiqr: { number: '', type: 'Bangla QR', enabled: true },
    payeer: { number: 'P12345678', address: 'P12345678', apiKey: 'payeer-secret-key-9999' } };
  for (const k of BANKS) wallets[k] = { number: '1234567890', branch: 'Gulshan', accountName: 'Uron Shop' };
  for (const k of PROCS) wallets[k] = { number: k + '-merchant-uid', address: k + '-addr-123', apiKey: k + '-secret-7777' };
  r = await req('POST', '/api/settings', { wallets }, H);
  ok('settings save new methods', r.j.ok, r.j);
  r = await req('GET', '/api/me', null, H);
  const w = r.j.settings.wallets;
  ok('bank branch/account persisted', w.bank_islami.branch === 'Gulshan' && w.bank_islami.accountName === 'Uron Shop' && w.bank_islami.bankName === 'Islami Bank' && w.bank_ific.number === '1234567890', w.bank_islami);
  ok('npsb persisted as bank', w.npsb.branch === 'Dhaka Main' && w.npsb.number === '1234567890123', w.npsb);
  ok('processor api key hashed, not plain', !!w.nowpayments.apiKeyHash && !JSON.stringify(w).includes('secret-7777') && w.nowpayments.apiKeyLast4 === '7777', w.nowpayments);
  ok('payeer address persisted', (w.payeer.address || w.payeer.number) === 'P12345678', w.payeer);
  ok('banglamultiqr qr type', w.banglamultiqr.type === 'Bangla QR' && w.banglamultiqr.number === '', w.banglamultiqr);

  // checkout methods
  r = await req('POST', '/api/payments', { amount: 300 }, H); const ref = r.j.ref;
  r = await req('GET', '/api/payment?ref=' + ref);
  const ms = r.j.methods || r.j.payment?.methods || [];
  const byKey = Object.fromEntries(ms.map(m => [m.key, m]));
  ok('checkout has tallypay configured', byKey.tallypay && byKey.tallypay.configured && byKey.tallypay.kind === 'mfs', byKey.tallypay);
  ok('checkout bank method kind/bankName/branch', byKey.bank_city && byKey.bank_city.kind === 'bank' && byKey.bank_city.bankName === 'City Bank' && byKey.bank_city.branch === 'Gulshan' && byKey.bank_city.accountNumber === '1234567890' && byKey.bank_city.configured, byKey.bank_city);
  ok('checkout npsb bank kind', byKey.npsb && byKey.npsb.kind === 'bank' && byKey.npsb.configured, byKey.npsb);
  ok('checkout processor external + honest note', byKey.nowpayments && byKey.nowpayments.kind === 'crypto' && byKey.nowpayments.external === true && /manual/i.test(byKey.nowpayments.externalNote || '') && /no automatic/i.test(byKey.nowpayments.externalNote || ''), byKey.nowpayments);
  ok('checkout processor steps mention TxID/hash', /TxID/.test((byKey.cryptomus.stepsEn || '') + (byKey.cryptomus.steps || '')), byKey.cryptomus && byKey.cryptomus.stepsEn);
  ok('checkout payeer external', byKey.payeer && byKey.payeer.external === true && byKey.payeer.configured, byKey.payeer);
  ok('checkout banglamultiqr present qr kind', byKey.banglamultiqr && byKey.banglamultiqr.kind === 'qr', byKey.banglamultiqr);

  // select processor + manual TxID verify (no fake auto)
  r = await req('POST', '/api/payment/method', { ref, method: 'oxapay' });
  ok('select oxapay method', r.j.ok !== false && (r.j.method === 'oxapay' || r.j.payment?.method === 'oxapay' || r.status === 200), r.j);
  r = await req('POST', '/api/crypto/verify', { ref, txid: 'OXAHASH123456' });
  ok('crypto verify manual queue, not auto-paid', r.status === 200 && r.j.status !== 'paid' && /manual/i.test(JSON.stringify(r.j)), r.j);
  r = await req('GET', '/api/payment?ref=' + ref);
  ok('processor payment not auto paid', (r.j.payment?.status || r.j.status) !== 'paid', r.j.payment || r.j);

  // admin: tutorial URL + commission rates
  r = await req('POST', '/api/admin/settings', { addFundTutorialUrl: 'https://youtube.com/watch?v=test123', referralCommissionL1: 10, referralCommissionL2: 5, referralCommissionL3: 3, referralCommissionL4: 2 }, AH);
  ok('admin tutorial+commission save', r.j.ok && r.j.global.addFundTutorialUrl.includes('youtube') && String(r.j.global.referralCommissionL1) === '10', r.j.global);
  r = await req('POST', '/api/admin/settings', { addFundTutorialUrl: 'notaurl' }, AH);
  ok('bad tutorial URL rejected', r.status === 422, r);
  r = await req('GET', '/api/wallet', null, H);
  ok('wallet tutorialUrl + quickAmounts chips', (r.j.tutorialUrl || '').includes('youtube') && JSON.stringify(r.j.quickAmounts) === '[100,500,1000,5000]', r.j);
  r = await req('GET', '/api/me', null, H);
  ok('me addFundTutorialUrl', (r.j.addFundTutorialUrl || '').includes('youtube'), r.j.addFundTutorialUrl);

  // referral chain 4 levels: A <- B <- C <- D <- E ; E buys plan, A..D earn L4..L1
  const mk = async (name, refCode) => { const x = await req('POST', '/api/register', { name, email: name.toLowerCase() + rnd + '@test.bd', phone: '01711111111', pass: 'password123', pass2: 'password123', terms: true, refCode });
    const h = { Authorization: 'Bearer ' + x.j.token }; const ref2 = await req('GET', '/api/referral', null, h); return { h, code: ref2.j.code, token: x.j.token }; };
  const A = await mk('RefA'); const Buser = await mk('RefB', A.code); const C = await mk('RefC', Buser.code); const D = await mk('RefD', C.code); const E = await mk('RefE', D.code);
  ok('referral codes chain', !!(A.code && Buser.code && C.code && D.code && E.code), { A: A.code, E: E.code });
  r = await req('GET', '/api/referral', null, A.h);
  ok('referral tree 4 levels deep', r.j.tree?.[0]?.children?.[0]?.children?.[0]?.children?.[0]?.level === 4, r.j.tree);
  ok('referral levels counts 1 each', (r.j.levels || []).every(x => x.count === 1), r.j.levels);
  ok('referral commissionRates exposed', JSON.stringify(r.j.commissionRates) === '[10,5,3,2]', r.j.commissionRates);
  // give E balance via admin wallet-adjust then buy starter (499): D=49.9 L1, C=24.95, B=14.97, A=9.98
  r = await req('GET', '/api/me', null, E.h); const eEmail = r.j.user.email;
  r = await req('POST', '/api/admin/wallet-adjust', { email: eEmail, amount: 1000 }, AH);
  ok('admin wallet adjust E', r.j.ok, r.j);
  r = await req('POST', '/api/plan/buy-balance', { plan: 'starter' }, E.h);
  ok('E buys plan, commission distributed 4 levels', r.j.ok && (r.j.referralCommission || []).length === 4, r.j);
  const comm = Object.fromEntries((r.j.referralCommission || []).map(x => [x.level, x.commission]));
  ok('commission amounts L1-L4', comm[1] === 49.9 && comm[2] === 24.95 && comm[3] === 14.97 && comm[4] === 9.98, comm);
  r = await req('GET', '/api/referral', null, A.h);
  ok('A earnings stats L4', r.j.earnings === 9.98 && r.j.levels[3].earnings === 9.98, { e: r.j.earnings, levels: r.j.levels });
  r = await req('GET', '/api/wallet', null, D.h);
  ok('D balance credited commission', r.j.balance === 49.9 && (r.j.ledger || []).some(x => x.type === 'referral-commission'), { bal: r.j.balance });
  r = await req('GET', '/api/admin/referrals', null, AH);
  ok('admin referrals earnings + rates', (r.j.referrals || []).some(x => x.earnings > 0) && JSON.stringify(r.j.commissionRates) === '[10,5,3,2]', r.j.commissionRates);

  // static: homepage dynamic wall, docs IPN, logos, frontend defs
  const root = path.join(__dirname, '..');
  const idx = fs.readFileSync(path.join(root, 'public/index.html'), 'utf8');
  const site = fs.readFileSync(path.join(root, 'public/site.js'), 'utf8');
  const docs = fs.readFileSync(path.join(root, 'public/docs.html'), 'utf8');
  const app = fs.readFileSync(path.join(root, 'public/app.js'), 'utf8');
  ok('homepage dynamic wall ids', idx.includes('id="methods-wall"') && idx.includes('id="methods-count"') && site.includes('applyMethods'), '');
  ok('docs IPN section + nav', docs.includes('id="ipn"') && docs.includes('IPN') && docs.includes('/api/verify?ref='), '');
  ok('frontend wallet defs new methods', ['tallypay','payeer','npsb','banglamultiqr','bank_islami','nowpayments','coinpayments'].every(k => app.includes(k)), '');
  ok('frontend referral tree + chips + tutorial', app.includes('ref-tree') && app.includes('data-amt-chip') && app.includes('addFundTutorialUrl'), '');
  ok('logo files exist', ['tallypay','payeer','npsb','banglamultiqr','nowpayments','oxapay','cryptomus','coinpayments',...BANKS].every(k => fs.existsSync(path.join(root, 'public/assets/logos', k + '.svg'))), '');

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
