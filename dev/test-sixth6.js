'use strict';
// Sixth list: course/ticket/donation/booking/COD/EMI/WhatsApp/Facebook/
// customer wallet/price alert + admin story/demo/contest/flash/regions/
// training/chat/method-request/gift/wrapped. No KYC, no voice.
const fs = require('fs');
const B = 'http://localhost:' + (process.env.PORT || 3476); let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x ? JSON.stringify(x).slice(0, 300) : ''); } };
async function req(m, p, b, h) { const r = await fetch(B + p, { method: m, headers: { 'Content-Type': 'application/json', ...(h || {}) }, body: b ? JSON.stringify(b) : undefined }); const txt = await r.text(); let j = {}; try { j = JSON.parse(txt); } catch {} return { status: r.status, j, txt }; }
const sleep = ms => new Promise(s => setTimeout(s, ms));
(async () => {
  const rnd = Date.now().toString(36);
  let r = await req('POST', '/api/admin/login', { password: process.env.ADMIN_PASSWORD || 'test-admin' });
  const AH = { Authorization: 'Bearer ' + r.j.token }; ok('admin login', !!r.j.token, r.j);
  r = await req('POST', '/api/register', { name: 'Sixth Shop', email: 'sixth' + rnd + '@test.bd', phone: '01712345678', pass: 'password123', pass2: 'password123', terms: true });
  const H = { Authorization: 'Bearer ' + r.j.token }; ok('register', !!r.j.token, r.j);
  const buyer = { buyerName: 'Buyer One', buyerEmail: 'cust' + rnd + '@test.bd', buyerPhone: '01812345678' };

  /* course */
  r = await req('POST', '/api/s6/courses', { title: 'FB Marketing', price: 1000, desc: 'full',
    lessons: [{ title: 'Intro', videoUrl: 'https://youtube.com/watch?v=1' }, { title: 'Ads', videoUrl: 'https://youtube.com/watch?v=2' }] }, H);
  ok('course create', r.j.course && r.j.course.lessonCount === 2, r.j);
  const courseId = r.j.course.id;
  r = await req('GET', '/api/s6-public/course?id=' + courseId);
  ok('course lessons locked public', r.j.course.lessons[0].locked && !r.j.course.lessons[0].videoUrl, r.j);
  r = await req('POST', '/api/s6-public/course-enroll', { id: courseId, ...buyer });
  ok('course enroll payment', !!r.j.ref && !!r.j.checkoutUrl, r.j);
  const cOrder = r.j.orderId, cKey = r.j.accessKey, cRef = r.j.ref;
  r = await req('GET', '/api/s6-public/course-access?orderId=' + cOrder + '&key=' + cKey);
  ok('course locked before pay', r.j.unlocked === false, r.j);
  await req('POST', '/api/payments/act', { ref: cRef, act: 'paid' }, H); await sleep(300);
  r = await req('GET', '/api/s6-public/course-access?orderId=' + cOrder + '&key=' + cKey);
  ok('course unlocked after pay', r.j.unlocked && r.j.course.lessons[1].videoUrl.includes('youtube'), r.j);

  /* event ticket QR */
  r = await req('POST', '/api/s6/events', { title: 'Concert', venue: 'Dhaka', date: '2026-12-31', price: 500, capacity: 2 }, H);
  const eventId = r.j.event.id; ok('event create', !!eventId, r.j);
  r = await req('POST', '/api/s6-public/event-buy', { id: eventId, qty: 3, ...buyer });
  ok('ticket capacity enforced', r.status === 409, r.j);
  r = await req('POST', '/api/s6-public/event-buy', { id: eventId, qty: 2, ...buyer });
  const tOrder = r.j.orderId, tKey = r.j.accessKey, tRef = r.j.ref;
  ok('ticket buy amount', r.j.amount === 1000, r.j);
  await req('POST', '/api/payments/act', { ref: tRef, act: 'paid' }, H); await sleep(300);
  r = await req('GET', '/api/s6-public/ticket?orderId=' + tOrder + '&key=' + tKey);
  ok('QR tickets issued', r.j.issued && r.j.tickets.length === 2 && r.j.tickets[0].qrSvg.includes('<svg'), r.j);
  const code = r.j.tickets[0].code;
  r = await req('POST', '/api/s6/ticket-check', { code }, H);
  ok('ticket check-in', r.j.ok && r.j.checkedIn, r.j);
  r = await req('POST', '/api/s6/ticket-check', { code }, H);
  ok('ticket reuse blocked', r.j.alreadyUsed === true, r.j);

  /* donation */
  r = await req('POST', '/api/s6/donates', { title: 'Mosque Fund', goal: 10000 }, H);
  const donateId = r.j.donate.id; ok('donation page', !!donateId, r.j);
  r = await req('POST', '/api/s6-public/donate-pay', { id: donateId, amount: 250, ...buyer });
  await req('POST', '/api/payments/act', { ref: r.j.ref, act: 'paid' }, H); await sleep(300);
  r = await req('GET', '/api/s6-public/donate?id=' + donateId);
  ok('donation raised+donor', r.j.donate.raised === 250 && r.j.donors.length === 1, r.j);

  /* booking */
  r = await req('POST', '/api/s6/services', { name: 'Haircut', price: 300, durationMin: 60, openHour: 9, closeHour: 12, slotsPerSlot: 1 }, H);
  const svcId = r.j.service.id; ok('service create', !!svcId, r.j);
  r = await req('GET', '/api/s6-public/service?id=' + svcId + '&date=2026-12-28');
  ok('booking slots listed', r.j.slots.length === 3 && r.j.slots[0].time === '09:00', r.j);
  r = await req('POST', '/api/s6-public/book', { id: svcId, date: '2026-12-28', time: '09:00', ...buyer });
  const bRef = r.j.ref; ok('booking payment', !!bRef, r.j);
  r = await req('POST', '/api/s6-public/book', { id: svcId, date: '2026-12-28', time: '09:00', ...buyer, buyerEmail: 'x2@test.bd' });
  ok('full slot rejected', r.status === 409, r.j);
  await req('POST', '/api/payments/act', { ref: bRef, act: 'paid' }, H); await sleep(300);
  r = await req('GET', '/api/s6/overview', null, H);
  ok('booking confirmed in overview', r.j.orders.some(o => o.kind === 'booking' && o.status === 'confirmed'), r.j.orders);

  /* COD advance */
  r = await req('POST', '/api/s6/cod', { title: 'Shoes', total: 2000, advance: 150, ...buyer, address: 'Dhaka' }, H);
  ok('cod order due', r.j.order.due === 1850 && !!r.j.link, r.j);
  const codId = r.j.order.id, codKey = r.j.accessKey;
  r = await req('POST', '/api/s6-public/cod-pay', { id: codId, key: codKey });
  await req('POST', '/api/payments/act', { ref: r.j.ref, act: 'paid' }, H); await sleep(300);
  r = await req('GET', '/api/s6-public/cod?id=' + codId + '&key=' + codKey);
  ok('cod advance paid', r.j.order.status === 'advance_paid', r.j);
  r = await req('POST', '/api/s6/cod-delivered', { id: codId }, H);
  ok('cod delivered', r.j.order.status === 'delivered', r.j);

  /* EMI */
  r = await req('POST', '/api/s6/emi', { title: 'Phone', total: 12000, months: 3, downPct: 25, ...buyer }, H);
  ok('emi schedule', r.j.emi.schedule.length === 4 && r.j.emi.schedule[0].amount === 3000 && r.j.emi.schedule[1].amount === 3000, r.j);
  const emiId = r.j.emi.id, emiKey = r.j.accessKey;
  r = await req('POST', '/api/s6-public/emi-pay', { id: emiId, key: emiKey });
  ok('emi down payment', r.j.amount === 3000, r.j);
  await req('POST', '/api/payments/act', { ref: r.j.ref, act: 'paid' }, H); await sleep(300);
  r = await req('GET', '/api/s6-public/emi?id=' + emiId + '&key=' + emiKey);
  ok('emi paid count+remaining', r.j.emi.paidCount === 1 && r.j.emi.remaining === 9000, r.j);

  /* WhatsApp + Facebook links */
  r = await req('POST', '/api/s6/walinks', { title: 'T-shirt', whatsapp: '8801812345678', amount: 650 }, H);
  ok('wa link generated', r.j.whatsappLink.startsWith('https://wa.me/8801812345678'), r.j);
  const waId = r.j.walink.id;
  r = await req('POST', '/api/s6-public/wa-order', { id: waId, ...buyer, address: 'Uttara' });
  ok('wa order payment+link', !!r.j.ref && r.j.whatsappLink.includes('wa.me'), r.j);
  r = await req('POST', '/api/s6/fblinks', { keyword: 'order', title: 'Saree', amount: 1800 }, H);
  ok('fb comment reply generated', r.j.commentReply.includes('#/fbpay/'), r.j);
  const fbId = r.j.fblink.id;
  r = await req('POST', '/api/s6-public/fb-pay', { id: fbId, ...buyer });
  ok('fb order payment', r.j.amount === 1800 && !!r.j.ref, r.j);

  /* customer wallet/history */
  r = await req('POST', '/api/s6-public/customer-register', { name: 'Buyer One', email: buyer.buyerEmail, phone: buyer.buyerPhone, password: 'secret123' });
  ok('customer register', !!r.j.token, r.j);
  const CH = { Authorization: 'Bearer ' + r.j.token };
  await req('POST', '/api/s6/customer-credit', { email: buyer.buyerEmail, amount: 200 }, H);
  r = await req('GET', '/api/s6-public/customer-history', null, CH);
  ok('customer wallet+history', r.j.balance === 200 && r.j.history.length >= 3 && r.j.totalPaid >= 1000, r.j);
  r = await req('POST', '/api/s6-public/customer-login', { email: buyer.buyerEmail, password: 'wrong-pass' });
  ok('customer wrong password rejected', r.status === 401, r.j);
  r = await req('POST', '/api/s6-public/customer-login', { email: buyer.buyerEmail, password: 'secret123' });
  ok('customer login', !!r.j.token, r.j);

  /* price drop alert */
  r = await req('POST', '/api/s6/watches', { title: 'Headphone', currentPrice: 3000, targetPrice: 2500 }, H);
  const watchId = r.j.watch.id; ok('watch create', !!watchId, r.j);
  r = await req('POST', '/api/s6-public/pricealert-subscribe', { id: watchId, email: buyer.buyerEmail, targetPrice: 2500 });
  ok('alert subscribed', r.j.ok, r.j);
  r = await req('POST', '/api/s6/watches', { id: watchId, currentPrice: 2400 }, H);
  ok('price drop alerts fired', r.j.alerted === 1, r.j);

  /* admin: story/demo/contest/flash/regions/training/chat/method/gift/wrapped */
  r = await req('POST', '/api/s6-admin/stories', { title: 'Rahim grew 3x', merchant: 'Rahim Store', body: 'Story', bodyBn: 'গল্প', result: '+300%' }, AH);
  ok('admin story publish', !!r.j.story.id, r.j);
  r = await req('GET', '/api/s6-public/stories');
  ok('public stories', r.j.stories.some(s => s.title === 'Rahim grew 3x'), r.j);
  r = await req('POST', '/api/s6-public/demo-book', { ...buyer, business: 'Demo Shop', date: '2026-12-29', time: '11:00' });
  const demoId = r.j.id; ok('demo booked', !!demoId, r.j);
  r = await req('POST', '/api/s6-admin/demo-act', { id: demoId, status: 'confirmed' }, AH);
  ok('demo confirmed', r.j.demo.status === 'confirmed', r.j);
  r = await req('POST', '/api/s6-admin/contest', { title: 'December Contest', prize: '৳10,000' }, AH);
  ok('contest set', r.j.contest.contest.title === 'December Contest', r.j);
  r = await req('POST', '/api/s6-admin/flash', { code: 'FLASH' + rnd.toUpperCase().slice(0, 4), pct: 50, title: 'Flash', startsAt: Date.now() - 1000, endsAt: Date.now() + 36e5 }, AH);
  ok('flash campaign live', r.j.flash.live === true, r.j);
  r = await req('GET', '/api/s6-public/flash');
  ok('public flash listed', r.j.campaigns.length >= 1, r.j);
  r = await req('POST', '/api/s6-admin/regions', { regions: [{ name: 'Dhaka', status: 'operational' }, { name: 'Singapore', status: 'degraded' }] }, AH);
  ok('regions updated', r.j.regions.length === 2 && r.j.db.ok, r.j);
  r = await req('POST', '/api/s6-admin/training', { title: 'Setup guide', videoUrl: 'https://youtube.com/watch?v=9', category: 'Start' }, AH);
  ok('training lesson added', !!r.j.training.id, r.j);
  r = await req('GET', '/api/s6-public/training');
  ok('public training', r.j.lessons.length >= 1, r.j);
  r = await req('POST', '/api/s6-public/chat-send', { name: 'Visitor', message: 'Price koto?' });
  const session = r.j.session; ok('chat visitor send', !!session, r.j);
  r = await req('POST', '/api/s6-admin/chat-reply', { session, message: 'Starter 499 taka' }, AH);
  ok('chat admin reply', r.j.ok, r.j);
  r = await req('GET', '/api/s6-public/chat-messages?session=' + session);
  ok('chat thread', r.j.messages.length === 2 && r.j.messages[1].from === 'support', r.j);
  r = await req('POST', '/api/s6-public/method-request', { method: 'NewPay', details: 'please add', email: buyer.buyerEmail });
  const mrId = r.j.id; ok('method request', !!mrId, r.j);
  r = await req('POST', '/api/s6-admin/method-act', { id: mrId, status: 'approved' }, AH);
  ok('method request approved', r.j.methodRequest.status === 'approved', r.j);
  r = await req('POST', '/api/s6-admin/gift', { plan: 'pro', days: 30, count: 2 }, AH);
  ok('gift codes generated', r.j.codes.length === 2, r.j);
  const gift = r.j.codes[0];
  r = await req('POST', '/api/s6/gift-redeem', { code: gift }, H);
  ok('gift redeemed plan', r.j.ok && r.j.plan === 'pro' && r.j.planExpires > Date.now(), r.j);
  r = await req('POST', '/api/s6/gift-redeem', { code: gift }, H);
  ok('gift reuse blocked', r.status === 409, r.j);
  r = await req('GET', '/api/s6/wrapped?year=' + new Date().getFullYear(), null, H);
  ok('user wrapped', r.j.totalPaid >= 1000 && r.j.payments >= 4 && r.j.topMethod !== undefined, r.j);
  r = await req('GET', '/api/s6-admin/wrapped?year=' + new Date().getFullYear(), null, AH);
  ok('admin wrapped list', Array.isArray(r.j.merchants) && r.j.merchants.length >= 1, r.j);
  r = await req('GET', '/api/s6-admin/overview', null, AH);
  ok('admin overview', r.j.stories.length >= 1 && r.j.chats.length >= 1 && r.j.gifts.length >= 2, Object.keys(r.j));

  const src = fs.readFileSync(__dirname + '/../lib/sixth6.js', 'utf8') +
    fs.readFileSync(__dirname + '/../public/sixth6.js', 'utf8');
  ok('no KYC / no voice', !/kyc|voice notification|speechSynthesis/i.test(src.replace(/no KYC, no voice/gi, '')));

  console.log('\n' + pass + '/' + (pass + fail) + ' PASS');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
