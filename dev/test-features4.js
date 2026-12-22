'use strict';
// Fourth list: insight, recovery, bundles, segments, heatmap, thank-you, SEO,
// low stock, tracking, gift cards; admin onboarding, canned, revenue/method,
// geo, nudge, backup test, errors, usage, promo banner, social proof.
const B = 'http://localhost:' + (process.env.PORT || 3484); let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x ? JSON.stringify(x).slice(0, 300) : ''); } };
async function req(m, p, b, h) { const r = await fetch(B + p, { method: m, headers: { 'Content-Type': 'application/json', ...(h || {}) }, body: b ? JSON.stringify(b) : undefined }); const txt = await r.text(); let j = {}; try { j = JSON.parse(txt); } catch {} return { status: r.status, j, txt }; }
(async () => {
  const rnd = Date.now().toString(36);
  let r = await req('POST', '/api/admin/login', { password: process.env.ADMIN_PASSWORD || 'test-admin' });
  const AH = { Authorization: 'Bearer ' + r.j.token }; ok('admin login', !!r.j.token, r.j);
  r = await req('POST', '/api/register', { name: 'Insight Shop', email: 'f4' + rnd + '@test.bd', phone: '01712345678', pass: 'password123', pass2: 'password123', terms: true });
  const H = { Authorization: 'Bearer ' + r.j.token }; ok('register', !!r.j.token, r.j);

  // create a payment (abandoned candidate) via playground/dashboard route if present, else links
  r = await req('POST', '/api/payments', { amount: 800, customerName: 'Rahim', customerPhone: '01812345678', note: 'test' }, H);
  if (!r.j.ref) r = await req('POST', '/api/links', { amount: 800, customerName: 'Rahim', customerPhone: '01812345678' }, H);
  if (!r.j.ref) r = await req('POST', '/api/playground', { action: 'create', amount: 800 }, H);
  const ref = r.j.ref; ok('payment created', !!ref, r.j);

  r = await req('GET', '/api/f4/insight', null, H);
  ok('insight', r.j.insight && Array.isArray(r.j.insight.tips) && r.j.insight.byHour.length === 24, r.j);
  r = await req('GET', '/api/f4/heatmap?days=30', null, H);
  ok('heatmap 30d', r.j.days && r.j.days.length === 30, r.j);
  r = await req('GET', '/api/f4/abandoned', null, H);
  ok('abandoned list', Array.isArray(r.j.abandoned), r.j);
  if (ref) { r = await req('POST', '/api/f4/abandoned/recover', { ref }, H);
    ok('abandoned recover wa link or message', !!r.j.message && /wa\.me|checkout/.test((r.j.whatsappUrl || '') + r.j.message), r.j); }

  r = await req('POST', '/api/f4/bundles', { name: 'Combo', items: [{ name: 'Shirt', price: 500, qty: 1 }, { name: 'Pant', price: 700, qty: 1 }], discountPercent: 10 }, H);
  ok('bundle create 1200-10%=1080', r.j.bundle && r.j.bundle.total === 1080, r.j);
  const bid = r.j.bundle && r.j.bundle.id;
  r = await req('POST', '/api/f4/bundles/checkout', { id: bid, customerPhone: '01812345678' }, H);
  ok('bundle checkout', !!r.j.ref && r.j.total === 1080, r.j);
  r = await req('GET', '/api/f4/bundles', null, H);
  ok('bundle list', r.j.bundles.length >= 1, r.j);

  r = await req('GET', '/api/f4/segments', null, H);
  ok('segments', Array.isArray(r.j.segments) && !!r.j.config, r.j);
  r = await req('POST', '/api/f4/segments', { vipAmount: 5000, inactiveDays: 20 }, H);
  ok('segments config', r.j.config.vipAmount === 5000, r.j);

  r = await req('POST', '/api/f4/thankyou', { titleBn: 'ধন্যবাদ!', title: 'Thanks!', messageBn: 'আবার আসবেন', message: 'Come again', buttonText: 'Shop', buttonUrl: 'https://example.com' }, H);
  ok('thankyou save', r.j.thankyou.title === 'Thanks!', r.j);
  if (ref) { r = await req('GET', '/api/f4-public/thankyou/' + ref);
    ok('thankyou public', r.j.thankyou && r.j.thankyou.title === 'Thanks!', r.j); }

  r = await req('POST', '/api/f4/seo', { title: 'Insight Shop BD', description: 'Best shop', keywords: 'shop,bd', district: 'Dhaka' }, H);
  ok('seo+district save', r.j.seo.title === 'Insight Shop BD' && r.j.district === 'Dhaka', r.j);
  r = await req('GET', '/api/f4/seo', null, H);
  ok('seo read', r.j.seo.title === 'Insight Shop BD', r.j);

  r = await req('POST', '/api/f4/low-stock', { threshold: 5, alert: true }, H);
  ok('low-stock threshold', r.j.threshold === 5, r.j);
  r = await req('GET', '/api/f4/low-stock', null, H);
  ok('low-stock list', Array.isArray(r.j.lowStock), r.j);

  if (ref) { r = await req('POST', '/api/f4/track/update', { ref, status: 'shipped', note: 'Courier' }, H);
    ok('track update', r.j.status === 'shipped' && /track/.test(r.j.trackUrl), r.j);
    r = await req('GET', '/api/f4-public/track/' + ref);
    ok('track public', r.j.deliveryStatus === 'shipped' && r.j.events.length >= 1, r.j); }

  r = await req('POST', '/api/f4/giftcards', { amount: 500, recipientName: 'Karim', recipientPhone: '01912345678' }, H);
  ok('gift card create', r.j.giftCard && /^GIFT-/.test(r.j.giftCard.code) && r.j.giftCard.balance === 500, r.j);
  const code = r.j.giftCard && r.j.giftCard.code;
  r = await req('POST', '/api/f4-public/giftcards/check', { code });
  ok('gift card check', r.j.balance === 500, r.j);
  r = await req('POST', '/api/f4/giftcards/redeem', { code, amount: 200 }, H);
  ok('gift card redeem partial', r.j.redeemed === 200 && r.j.balance === 300, r.j);
  r = await req('GET', '/api/f4/giftcards', null, H);
  ok('gift card list', r.j.giftCards.length >= 1, r.j);

  // admin
  r = await req('GET', '/api/f4-admin/onboarding', null, AH);
  ok('admin onboarding', Array.isArray(r.j.merchants) && r.j.merchants.length >= 1, r.j);
  r = await req('POST', '/api/f4-admin/canned', { title: 'Refund', text: 'Refund in 3 days', textBn: '৩ দিনে রিফান্ড' }, AH);
  ok('canned save', !!r.j.id, r.j);
  r = await req('GET', '/api/f4-admin/canned', null, AH);
  ok('canned list', r.j.canned.some(c => c.title === 'Refund'), r.j);
  r = await req('GET', '/api/f4-admin/revenue-method', null, AH);
  ok('revenue by method', Array.isArray(r.j.methods), r.j);
  r = await req('GET', '/api/f4-admin/geo', null, AH);
  ok('geo dhaka', r.j.geo.some(g => g.district === 'Dhaka'), r.j);
  r = await req('GET', '/api/f4-admin/nudge', null, AH);
  ok('nudge candidates', Array.isArray(r.j.candidates), r.j);
  r = await req('POST', '/api/f4-admin/backup-test', {}, AH);
  ok('backup restore test PASS', r.j.ok === true && r.j.counts.users >= 1, r.j);
  r = await req('POST', '/api/f4-public/client-error', { message: 'test boom', path: '/app.html' });
  ok('client error log', r.j.ok === true, r.j);
  r = await req('GET', '/api/f4-admin/errors', null, AH);
  ok('error log viewer', r.j.errors.some(e => /test boom/.test(e.message)), r.j);
  r = await req('GET', '/api/f4-admin/usage', null, AH);
  ok('feature usage', r.j.usage.some(u => /insight/.test(u.feature)), r.j);
  r = await req('POST', '/api/f4-admin/promo-banner', { text: 'Eid offer', textBn: 'ঈদ অফার', url: 'https://example.com', enabled: true }, AH);
  ok('promo banner save', r.j.banner.enabled === true, r.j);
  r = await req('GET', '/api/f4-public/promo-banner');
  ok('promo banner public', r.j.banner.text === 'Eid offer', r.j);
  r = await req('POST', '/api/f4-admin/social-proof', { enabled: true, intervalSec: 10, custom: 'A merchant joined Kryo Pay' }, AH);
  ok('social proof save', r.j.socialProof.enabled === true, r.j);
  r = await req('GET', '/api/f4-public/social-proof');
  ok('social proof public', r.j.enabled === true && r.j.items.length >= 1, r.j);
  // no KYC / voice surfaces
  r = await req('GET', '/api/f4/kyc', null, H);
  ok('no kyc route', r.status === 404, r.j);

  console.log('\n' + pass + '/' + (pass + fail) + ' PASS');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
