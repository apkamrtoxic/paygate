'use strict';
// Digital products + fifth list: CRUD, buyer-details-first order, pay->verify->
// download, token limit/revoke/resend, discounts/credit/referral, admin tools.
const B = 'http://localhost:' + (process.env.PORT || 3475); let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x ? JSON.stringify(x).slice(0, 300) : ''); } };
async function req(m, p, b, h) { const r = await fetch(B + p, { method: m, headers: { 'Content-Type': 'application/json', ...(h || {}) }, body: b ? JSON.stringify(b) : undefined }); const txt = await r.text(); let j = {}; try { j = JSON.parse(txt); } catch {} return { status: r.status, j, txt }; }
(async () => {
  const rnd = Date.now().toString(36);
  let r = await req('POST', '/api/admin/login', { password: process.env.ADMIN_PASSWORD || 'test-admin' });
  const AH = { Authorization: 'Bearer ' + r.j.token }; ok('admin login', !!r.j.token, r.j);
  r = await req('POST', '/api/register', { name: 'Digital Shop', email: 'digi' + rnd + '@test.bd', phone: '01712345678', pass: 'password123', pass2: 'password123', terms: true });
  const H = { Authorization: 'Bearer ' + r.j.token }; ok('register', !!r.j.token, r.j);
  const sellerEmail = 'digi' + rnd + '@test.bd';
  const slug = 'digi' + rnd;
  r = await req('POST', '/api/shop', { slug, name: 'Digital Shop', desc: 'ebooks' }, H);
  ok('shop create', r.j.shop && r.j.shop.slug === slug, r.j);

  // settings: first-order 10%, referral 5% + ৳50 credit, dark schedule
  r = await req('POST', '/api/d5/settings', { firstOrderPct: 10, referralPct: 5, referralCredit: 50, darkAuto: true, darkStart: 19, darkEnd: 7 }, H);
  ok('settings save', r.j.settings.firstOrderPct === 10 && r.j.settings.darkStart === 19, r.j);

  // product with uploaded file + flash sale
  const fileData = 'data:text/plain;base64,' + Buffer.from('SECRET EBOOK CONTENT').toString('base64');
  r = await req('POST', '/api/d5/products', { name: 'Ebook Pro', desc: 'guide', price: 500, salePrice: 400,
    saleEndsAt: Date.now() + 36e5, fileData, fileName: 'ebook.txt', downloadLimit: 2, expiryDays: 30 }, H);
  ok('product create', r.j.product && r.j.product.onSale && r.j.product.effectivePrice === 400, r.j);
  const pid = r.j.product.id;
  r = await req('POST', '/api/d5/products', { name: 'NoFile', price: 100 }, H);
  ok('product without file/link rejected', r.status === 422, r.j);

  // public store + visitors
  r = await req('GET', '/api/d5-public/store?slug=' + slug);
  ok('public digital store', r.j.products.length === 1 && r.j.shop.name === 'Digital Shop', r.j);
  r = await req('POST', '/api/d5-public/visit', { slug, visitorId: 'vtest1' });
  ok('live visitor counter', r.j.visitors >= 1, r.j);

  // buyer details required first
  r = await req('POST', '/api/d5-public/order', { productId: pid });
  ok('buyer details required', r.status === 422, r.j);
  // grant store credit to buyer, then order: 400 -10% first = 360, credit 60 -> 300
  await req('POST', '/api/d5/credit', { email: 'buyer@test.bd', amount: 60 }, H);
  r = await req('POST', '/api/d5-public/order', { productId: pid, buyerName: 'Buyer One',
    buyerEmail: 'buyer@test.bd', buyerPhone: '01812345678', useCredit: true });
  ok('order with first-order+credit', r.j.amount === 300 && r.j.creditUsed === 60 && r.j.firstOrder, r.j);
  const oid = r.j.orderId, key = r.j.accessKey, ref = r.j.ref;
  // download locked before payment
  r = await req('GET', '/api/d5-public/order-status?id=' + oid + '&key=' + key);
  ok('not delivered before pay', r.j.delivered === false && !r.j.downloadUrl, r.j);
  // seller approves payment (manual verify) -> delivery
  r = await req('POST', '/api/payments/act', { ref, act: 'paid' }, H);
  ok('payment approved', r.j.ok, r.j);
  await new Promise(s => setTimeout(s, 300));
  r = await req('GET', '/api/d5-public/order-status?id=' + oid + '&key=' + key);
  ok('delivered after verify', r.j.delivered && /download\?token=/.test(r.j.downloadUrl), r.j);
  ok('referral code issued', /^R[0-9A-F]{8}$/.test(r.j.referralCode || ''), r.j);
  const dl = r.j.downloadUrl.replace(/^https?:\/\/[^/]+/, '');
  const refCode = r.j.referralCode;
  let d = await req('GET', dl);
  ok('download file content', d.txt.includes('SECRET EBOOK CONTENT'), d.txt.slice(0, 80));
  d = await req('GET', dl); ok('download 2nd ok', d.txt.includes('SECRET'), d.status);
  d = await req('GET', dl); ok('download limit enforced', d.status === 410, d.j);
  // resend resets count
  r = await req('POST', '/api/d5/orders/resend', { id: oid }, H);
  ok('resend link', !!r.j.downloadUrl && !!r.j.whatsappShare, r.j);
  d = await req('GET', r.j.downloadUrl.replace(/^https?:\/\/[^/]+/, ''));
  ok('download after resend', d.txt.includes('SECRET'), d.status);
  // seller orders + delivery log
  r = await req('GET', '/api/d5/orders', null, H);
  ok('seller orders+log', r.j.orders.length === 1 && r.j.deliveryLog.some(l => l.type === 'delivered'), r.j.orders);
  // referral order: second buyer uses code -> 5% off, referrer gets credit after pay
  r = await req('POST', '/api/d5-public/order', { productId: pid, buyerName: 'Buyer Two',
    buyerEmail: 'buyer2@test.bd', buyerPhone: '01912345678', referralCode: refCode });
  ok('referral discount order', r.j.discount === 60, r.j); // 10% first (40) + 5% referral (20)
  const ref2 = r.j.ref;
  await req('POST', '/api/payments/act', { ref: ref2, act: 'paid' }, H);
  await new Promise(s => setTimeout(s, 300));
  r = await req('GET', '/api/d5/credit', null, H);
  ok('referral credit granted', r.j.log.some(l => /referral reward/.test(l.why || '')), r.j.log);
  // revoke
  r = await req('POST', '/api/d5/orders/revoke', { id: oid }, H);
  ok('revoke', r.j.ok, r.j);
  d = await req('GET', dl); ok('revoked download blocked', d.status === 410, d.j);
  // statement + reconcile + notes
  r = await req('GET', '/api/d5/statement', null, H);
  ok('monthly statement', r.txt.includes('Monthly Statement'), r.txt.slice(0, 80));
  r = await req('POST', '/api/d5/reconcile', { csv: '2026-12-23,300,ZZZZZZ99' }, H);
  ok('reconcile unmatched', r.j.unmatchedCount === 1, r.j);
  r = await req('POST', '/api/d5/notes', { ref, text: 'VIP buyer' }, H);
  ok('team note', r.j.note.text === 'VIP buyer', r.j);
  // admin fifth list
  r = await req('POST', '/api/d5-admin/verified', { email: sellerEmail, verified: true }, AH);
  ok('verified badge', r.j.verified === true, r.j);
  r = await req('GET', '/api/d5-public/store?slug=' + slug);
  ok('verified shown on store', r.j.shop.verified === true, r.j.shop);
  r = await req('POST', '/api/d5-admin/plan-compare', { rows: [{ feature: 'Stores', trial: '1', starter: '1', pro: '5', business: '∞' }] }, AH);
  ok('plan compare editor', r.j.planCompare.length === 1, r.j);
  r = await req('POST', '/api/d5-admin/blog', { title: 'Hello', body: 'First post' }, AH);
  ok('blog manager', r.j.blog.some(b => b.title === 'Hello'), r.j);
  r = await req('POST', '/api/d5-admin/testimonials', { name: 'Rahim', shop: 'Rahim Store', text: 'Great', stars: 5 }, AH);
  ok('testimonials', r.j.testimonials.length >= 1, r.j);
  r = await req('POST', '/api/d5-admin/partners', { name: 'PartnerCo', logoUrl: 'https://example.com/logo.png' }, AH);
  ok('partner logos', r.j.partners.length >= 1, r.j);
  r = await req('POST', '/api/d5-admin/incidents', { title: 'Slow checkout', status: 'investigating' }, AH);
  ok('incidents', r.j.incidents.length >= 1, r.j);
  r = await req('GET', '/api/d5-public/status');
  ok('public status page api', Array.isArray(r.j.components) && r.j.incidents.length >= 1, r.j);
  r = await req('GET', '/api/d5-public/content');
  ok('public content', r.j.blog.length >= 1 && r.j.planCompare.length === 1, { b: r.j.blog.length });
  r = await req('POST', '/api/d5-admin/cache-clear', {}, AH);
  ok('cache clear', r.j.cacheVersion >= 1, r.j);
  r = await req('POST', '/api/d5-admin/retention', { ordersDays: 365, deliveriesDays: 365, logsDays: 180, run: true }, AH);
  ok('retention editor+cleanup', r.j.retention.ordersDays === 365, r.j);
  r = await req('GET', '/api/d5-admin/cron', null, AH);
  ok('cron monitor', r.j.jobs.some(j => j.name === 'cache-clear'), r.j);
  r = await req('POST', '/api/d5-admin/force-2fa', { on: false }, AH);
  ok('force 2fa toggle off', r.j.force2fa === false, r.j);
  // QR standee endpoint
  r = await req('GET', '/api/d5-public/qr?text=' + encodeURIComponent('https://example.com/#/dproduct/' + pid));
  ok('qr svg', r.txt.includes('<svg'), r.txt.slice(0, 60));
  console.log('\n' + pass + ' PASS, ' + fail + ' FAIL');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
