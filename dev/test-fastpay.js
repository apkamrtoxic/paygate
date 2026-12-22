'use strict';
// FastPay24-gap: UPI/GRM/BanglaQR TallyKhata, multi-coin crypto, support onboarding,
// e-store lite, affiliate withdraw, USD balance, encrypted webhook, tutorial videos
const fs = require('fs'), path = require('path'), crypto = require('crypto'), http = require('http');
const B = 'http://localhost:' + (process.env.PORT || 3474); let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x ? JSON.stringify(x).slice(0, 350) : ''); } };
async function req(m, p, b, h) { const r = await fetch(B + p, { method: m, headers: { 'Content-Type': 'application/json', ...(h || {}) }, body: b ? JSON.stringify(b) : undefined }); let j = {}; try { j = await r.json(); } catch {} return { status: r.status, j }; }
(async () => {
  const rnd = Date.now().toString(36);
  let r = await req('POST', '/api/admin/login', { password: process.env.ADMIN_PASSWORD || 'test-admin' });
  const AH = { Authorization: 'Bearer ' + r.j.token }; ok('admin login', !!r.j.token, r.j);
  // admin: usdRate, coinRates, tutorial videos
  r = await req('POST', '/api/admin/settings', { usdRate: 125, coinRates: '{"BTC":12000000,"ETH":400000}', tutorialVideos: 'Setup guide | https://youtube.com/watch?v=abc | Setup\nAdd Funds | https://youtube.com/watch?v=def | Wallet' }, AH);
  ok('admin settings usd/coin/tutorials', r.j.ok !== false && r.status === 200, r.j);
  r = await req('GET', '/api/config');
  const keys = (r.j.methods || []).map(m => m.key);
  ok('config new methods upi/grm/tallykhataqr/cryptocoin', ['upi','grm','tallykhataqr','cryptocoin'].every(k => keys.includes(k)), keys);
  ok('config usdRate 125 + coinRates', r.j.usdRate === 125 && r.j.coinRates.BTC === 12000000, { usd: r.j.usdRate, cr: r.j.coinRates });
  ok('config coins 14', Array.isArray(r.j.coins) && r.j.coins.length === 14 && r.j.coins.some(c => c.symbol === 'TON'), r.j.coins && r.j.coins.length);
  ok('config tutorialVideos 2', (r.j.tutorialVideos || []).length === 2, r.j.tutorialVideos);
  r = await req('GET', '/api/tutorials');
  ok('tutorials endpoint', (r.j.tutorialVideos || []).length === 2, r.j);

  // register defaults support contacts
  r = await req('POST', '/api/register', { name: 'Fast Shop', email: 'fast' + rnd + '@test.bd', phone: '01712345678', pass: 'password123', pass2: 'password123', terms: true });
  const H = { Authorization: 'Bearer ' + r.j.token }; ok('register', !!r.j.token, r.j);
  r = await req('GET', '/api/me', null, H);
  ok('support defaults from phone/email', r.j.settings.supportWhatsapp === '01712345678' && /@test\.bd/.test(r.j.settings.supportContact || ''), r.j.settings);
  ok('accountStrength present', typeof r.j.accountStrength === 'number' && r.j.onboarding, { s: r.j.accountStrength, o: r.j.onboarding });
  ok('me balanceUsd/usdRate', r.j.usdRate === 125 && typeof r.j.balanceUsd === 'number', { u: r.j.usdRate, b: r.j.balanceUsd });

  // settings: support + wallets upi/grm/tally + coins (BTC no merchant rate -> admin rate; USDT merchant rate)
  r = await req('POST', '/api/settings', { supportWhatsapp: '8801712345678', supportContact: 'support@fastshop.example', supportEmail: 'support@fastshop.example',
    wallets: { upi: { number: 'fastshop@okhdfc' }, grm: { number: 'GRM12345' }, tallykhataqr: { number: '', type: 'Bangla QR', enabled: true }, bkash: { number: '01712345678', type: 'Personal' } },
    cryptoCoins: { BTC: { address: 'bc1qfastpaytestaddress', network: 'BTC' }, USDT: { address: 'TFastPayTestAddress123', network: 'TRC20', rate: 120 }, ETH: { address: '0xFastPayTest', network: 'ERC20', rate: 300000 } } }, H);
  ok('settings save support/wallets/coins', r.j.ok !== false && r.status === 200, r.j);
  r = await req('POST', '/api/settings', { supportWhatsapp: '' }, H);
  ok('support whatsapp mandatory', r.status === 422, r.j);
  r = await req('GET', '/api/me', null, H);
  ok('coins persisted, strength up', r.j.settings.cryptoCoins.BTC.address === 'bc1qfastpaytestaddress' && r.j.accountStrength >= 50, { c: r.j.settings.cryptoCoins, s: r.j.accountStrength });

  // checkout: methods + support contacts + coin exact amount via admin BTC rate
  r = await req('POST', '/api/payments', { amount: 12000 }, H); const ref = r.j.ref; ok('create payment', !!ref, r.j);
  r = await req('GET', '/api/payment?ref=' + ref);
  const ms = r.j.methods || []; const byKey = Object.fromEntries(ms.map(m => [m.key, m]));
  ok('checkout support contacts shown', (r.j.payment || r.j).supportWhatsapp === '8801712345678' || r.j.supportWhatsapp === '8801712345678', { p: r.j.payment && r.j.payment.supportWhatsapp, top: r.j.supportWhatsapp });
  ok('upi/grm configured', byKey.upi && byKey.upi.configured && byKey.grm && byKey.grm.configured, { upi: byKey.upi, grm: byKey.grm });
  ok('tallykhataqr qr kind', byKey.tallykhataqr && byKey.tallykhataqr.kind === 'qr', byKey.tallykhataqr);
  ok('cryptocoin configured with coins', byKey.cryptocoin && byKey.cryptocoin.configured && (byKey.cryptocoin.coins || []).filter(c => c.configured).length === 3, byKey.cryptocoin && byKey.cryptocoin.coins);
  r = await req('POST', '/api/payment/method', { ref, method: 'cryptocoin', coin: 'BTC', network: 'Bitcoin' });
  ok('BTC exact amount via admin rate', r.j.cryptoCoin === 'BTC' && Math.abs(r.j.cryptoAmount - 0.001) < 1e-9 && r.j.cryptoAddress === 'bc1qfastpaytestaddress', r.j);
  r = await req('POST', '/api/payment/submit', { ref, trx: 'abc123txid456' });
  ok('TXID submit manual queue', r.j.status === 'verifying', r.j);
  // invalid coin/network rejected on fresh payment
  r = await req('POST', '/api/payments', { amount: 500 }, H); const ref2 = r.j.ref;
  r = await req('POST', '/api/payment/method', { ref: ref2, method: 'cryptocoin', coin: 'DOGE', network: 'DOGE' });
  ok('unconfigured coin rejected', r.status === 422, r.j);
  r = await req('POST', '/api/payment/method', { ref: ref2, method: 'cryptocoin', coin: 'USDT', network: 'BTC' });
  ok('invalid network rejected', r.status === 422, r.j);
  r = await req('POST', '/api/payment/method', { ref: ref2, method: 'cryptocoin', coin: 'USDT', network: 'TRC20' });
  ok('USDT exact amount merchant rate', Math.abs(r.j.cryptoAmount - 500 / 120) < 1e-6, r.j);

  // e-store
  r = await req('POST', '/api/shop', { slug: 'fast' + rnd, name: 'Fast Store', desc: 'Test', enabled: true }, H);
  ok('shop save', r.j.shop && r.j.shop.slug === 'fast' + rnd, r.j);
  r = await req('POST', '/api/estore/products', { name: 'Test Product', price: 250, stock: 5, desc: 'Nice' }, H);
  const pid = r.j.product && r.j.product.id; ok('product create', !!pid, r.j);
  r = await req('GET', '/api/shop/page?slug=fast' + rnd);
  ok('storefront products + retention + support', (r.j.products || []).length === 1 && /30 days/.test(r.j.retentionNote || '') && r.j.shop.supportWhatsapp === '8801712345678', { p: r.j.products, rn: r.j.retentionNote, s: r.j.shop });
  r = await req('POST', '/api/estore/order', { slug: 'fast' + rnd, productId: pid, qty: 2, customerName: 'Buyer', customerPhone: '01812345678' });
  ok('estore order via checkout', !!r.j.ref && r.j.amount === 500, r.j);
  const oref = r.j.ref;
  r = await req('GET', '/api/estore/orders', null, H);
  ok('merchant orders list + retention', (r.j.orders || []).length === 1 && r.j.orders[0].amount === 500 && r.j.retentionDays === 30, r.j);
  r = await req('GET', '/api/estore/products', null, H);
  ok('stock decremented', r.j.products[0].stock === 3, r.j.products);

  // USD topup conversion: $10 * 125 = 1250
  r = await req('GET', '/api/wallet', null, H);
  ok('wallet usd fields', r.j.usdRate === 125 && Array.isArray(r.j.quickAmountsUsd), { u: r.j.usdRate, q: r.j.quickAmountsUsd });
  r = await req('POST', '/api/wallet/topup', { currency: 'USD', amountUsd: 10 }, H);
  ok('Add Balance USD converts', !!r.j.ref && (r.j.amount === 1250 || r.j.topup?.amount === 1250 || r.j.amountBdt === 1250), r.j);

  // affiliate withdraw: give balance via admin adjust, withdraw, reject refunds, approve path
  r = await req('POST', '/api/admin/wallet-adjust', { email: 'fast' + rnd + '@test.bd', amount: 1000, note: 'test' }, AH);
  ok('admin balance adjust', r.status === 200, r.j);
  r = await req('POST', '/api/affiliate/withdraw', { amount: 300, method: 'bkash', account: '01712345678' }, H);
  const wid = r.j.withdrawal && r.j.withdrawal.id; ok('withdraw request hold', !!wid && r.j.withdrawal.status === 'pending', r.j);
  r = await req('GET', '/api/referral', null, H);
  ok('balance held + withdrawals listed', r.j.balance === 700 && (r.j.withdrawals || []).length === 1, { b: r.j.balance, w: r.j.withdrawals });
  r = await req('GET', '/api/admin/withdrawals', null, AH);
  ok('admin withdrawals list', (r.j.withdrawals || []).some(w => w.id === wid), r.j.withdrawals);
  r = await req('POST', '/api/admin/withdrawals/act', { id: wid, act: 'reject', note: 'test' }, AH);
  ok('admin reject', r.j.status === 'rejected', r.j);
  r = await req('GET', '/api/referral', null, H);
  ok('reject refunds hold', r.j.balance === 1000, r.j.balance);
  r = await req('POST', '/api/affiliate/withdraw', { amount: 200, method: 'binance', account: '123456789' }, H);
  const wid2 = r.j.withdrawal.id;
  r = await req('POST', '/api/admin/withdrawals/act', { id: wid2, act: 'approve' }, AH);
  ok('admin approve', r.j.status === 'approved', r.j);
  r = await req('GET', '/api/referral', null, H);
  ok('approve keeps deduction', r.j.balance === 800, r.j.balance);
  r = await req('POST', '/api/affiliate/withdraw', { amount: 99999, method: 'bkash', account: '01712345678' }, H);
  ok('over-balance withdraw rejected', r.status >= 400, r.j);

  // encrypted webhook: local receiver, set secret+encryption, trigger via webhook test if exists else payment approve
  let received = null;
  const srv = http.createServer((rq, rs) => { let d = ''; rq.on('data', c => d += c); rq.on('end', () => { received = { headers: rq.headers, body: d }; rs.end('ok'); }); });
  await new Promise(res => srv.listen(0, res));
  const hookUrl = 'http://127.0.0.1:' + srv.address().port + '/hook';
  r = await req('POST', '/api/settings', { webhookUrl: hookUrl, webhookEncryption: '1', webhookSecret: 'my-test-secret-123' }, H);
  ok('webhook encryption settings', r.status === 200, r.j);
  r = await req('GET', '/api/me', null, H);
  ok('webhook secret masked in me', !JSON.stringify(r.j).includes('my-test-secret-123') && r.j.settings.webhookEncryption === true, r.j.settings);
  // approve the BTC payment as admin to fire webhook
  r = await req('POST', '/api/admin/act', { ref, act: 'paid', note: 'test' }, AH);
  ok('admin approve payment', r.status === 200, r.j);
  await new Promise(res => setTimeout(res, 800));
  let dec = null, enc = null;
  try { enc = JSON.parse(received.body);
    const key = crypto.createHash('sha256').update('my-test-secret-123').digest();
    const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(enc.iv, 'base64'));
    d.setAuthTag(Buffer.from(enc.tag, 'base64'));
    dec = JSON.parse(Buffer.concat([d.update(Buffer.from(enc.data, 'base64')), d.final()]).toString());
  } catch (e) { dec = null; }
  ok('encrypted webhook decryptable', !!dec && enc.encrypted === true && enc.alg === 'AES-256-GCM' && received.headers['x-webhook-encrypted'] === 'AES-256-GCM', { enc, dec, h: received && received.headers });
  srv.close();

  // static checks
  const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  const docs = fs.readFileSync(path.join(__dirname, '..', 'public', 'docs.html'), 'utf8');
  ok('frontend coin picker + tutorials + withdraw + estore', app.includes('coin-sel') && app.includes('secTutorials') && app.includes('/api/affiliate/withdraw') && app.includes('/api/estore/order'));
  ok('docs encrypted samples php/python/node', docs.includes('openssl_decrypt') && docs.includes('AESGCM') && docs.includes('createDecipheriv'));
  for (const f of ['upi.svg','grm.svg','tallykhataqr.svg','cryptocoin.svg'])
    ok('logo ' + f, fs.existsSync(path.join(__dirname, '..', 'public', 'assets', 'logos', f)));
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
