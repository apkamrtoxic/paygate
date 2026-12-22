'use strict';
// Per-number receive limits + comma numbers + rotation.
// Run: LOCAL_TEST=1 ADMIN_PASSWORD=test-admin PORT=3491 node dev/server.js & PORT=3491 node dev/test-recvlimit.js
const B = 'http://localhost:' + (process.env.PORT || 3491); let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x ? JSON.stringify(x).slice(0, 400) : ''); } };
async function req(m, p, b, h) { const r = await fetch(B + p, { method: m, headers: { 'Content-Type': 'application/json', ...(h || {}) }, body: b ? JSON.stringify(b) : undefined }); let j = {}; try { j = await r.json(); } catch {} return { status: r.status, j }; }
(async () => {
  const rnd = Date.now().toString(36);
  let r = await req('POST', '/api/register', { name: 'Rotate Shop', email: 'rot' + rnd + '@test.bd', phone: '01711111111', pass: 'password123', pass2: 'password123', terms: true });
  const H = { Authorization: 'Bearer ' + r.j.token }; ok('register', !!r.j.token, r.j);
  r = await req('POST', '/api/admin/login', { password: process.env.ADMIN_PASSWORD || 'test-admin' });
  const AH = { Authorization: 'Bearer ' + r.j.token }; ok('admin login', !!r.j.token, r.j);

  // comma numbers in one field + small per-wallet limit override
  r = await req('POST', '/api/settings', { wallets: { bkash: { number: '01711111111, 01822222222', type: 'Personal', limitDay: 1000, limitMonth: 5000 },
    nagad: { numbers: ['01933333333', '01644444444'], type: 'Merchant' } } }, H);
  ok('comma numbers save', r.j.ok, r.j);
  r = await req('GET', '/api/me', null, H);
  const bk = r.j.settings.wallets.bkash;
  ok('numbers list stored, first is number', bk.number === '01711111111' && JSON.stringify(bk.numbers) === JSON.stringify(['01711111111', '01822222222']), bk);
  ok('recvLimits defaults personal/merchant/agent', r.j.recvLimits.Personal.day === 50000 && r.j.recvLimits.Personal.month === 300000 && r.j.recvLimits.Merchant.day === 500000 && r.j.recvLimits.Agent.day === 300000, r.j.recvLimits);
  const ru = (r.j.receiveUsage || []).find(x => x.key === 'bkash');
  ok('receiveUsage per number + override limit', ru && ru.numbers.length === 2 && ru.limitDay === 1000 && ru.numbers[0].dayUsed === 0, ru);
  const ruN = (r.j.receiveUsage || []).find(x => x.key === 'nagad');
  ok('merchant limit much higher', ruN && ruN.limitDay === 500000 && ruN.limitMonth === 5000000, ruN);

  // invalid number inside list rejected
  r = await req('POST', '/api/settings', { wallets: { rocket: { number: '01711111111, 123', type: 'Personal' } } }, H);
  ok('invalid in comma list 422', r.status === 422, r);

  // rotation: two 600 payments go to different numbers (limit 1000/day each)
  const pick = async amt => { let x = await req('POST', '/api/payments', { amount: amt }, H); const ref = x.j.ref;
    x = await req('POST', '/api/payment/method', { ref, method: 'bkash' }); return { ref, ...x }; };
  const p1 = await pick(600); ok('first picks a number', p1.status === 200 && ['01711111111', '01822222222'].includes(p1.j.receiverNumber), p1.j);
  const p2 = await pick(600); ok('second rotates to other number', p2.status === 200 && p2.j.receiverNumber && p2.j.receiverNumber !== p1.j.receiverNumber, { p1: p1.j.receiverNumber, p2: p2.j.receiverNumber });
  // checkout shows the selected number stably
  r = await req('GET', '/api/payment?ref=' + p1.ref);
  const m1 = (r.j.methods || []).find(x => x.key === 'bkash');
  ok('checkout shows selected number + numbers usage', m1 && m1.number === p1.j.receiverNumber && m1.numbers.length === 2 && m1.rotation === true, m1);
  ok('payment receiverNumber exposed', r.j.receiverNumber === p1.j.receiverNumber, r.j.receiverNumber);
  // both numbers now 600/1000 reserved -> another 600 exceeds both
  const p3 = await pick(600);
  ok('all numbers full -> 422 limit', p3.status === 422 && /limit/i.test(p3.j.error || ''), p3);
  // small amount still fits least-used
  const p4 = await pick(100);
  ok('small amount still accepted', p4.status === 200 && !!p4.j.receiverNumber, p4.j);
  // usage separate per number
  r = await req('GET', '/api/me', null, H);
  const ru2 = (r.j.receiveUsage || []).find(x => x.key === 'bkash');
  ok('per-number usage separate', ru2 && ru2.numbers.every(n => n.dayUsed >= 600) && ru2.numbers.reduce((a, n) => a + n.dayUsed, 0) === 1300, ru2);

  // changed number = fresh hisab
  r = await req('POST', '/api/settings', { wallets: { bkash: { number: '01555555555', type: 'Personal', limitDay: 1000, limitMonth: 5000 } } }, H);
  ok('change number save', r.j.ok, r.j);
  r = await req('GET', '/api/me', null, H);
  const ru3 = (r.j.receiveUsage || []).find(x => x.key === 'bkash');
  ok('new number starts at zero', ru3 && ru3.numbers.length === 1 && ru3.numbers[0].number === '01555555555' && ru3.numbers[0].dayUsed === 0, ru3);
  const p5 = await pick(900);
  ok('new number can receive again', p5.status === 200 && p5.j.receiverNumber === '01555555555', p5.j);

  // admin editable global limits
  r = await req('POST', '/api/admin/settings', { recvLimitAgentDay: 400000 }, AH);
  ok('admin recv limit save', r.j.ok && String(r.j.global.recvLimitAgentDay) === '400000', r.j.global && r.j.global.recvLimitAgentDay);
  r = await req('GET', '/api/config');
  ok('config exposes recvLimits', r.j.recvLimits && r.j.recvLimits.Agent.day === 400000, r.j.recvLimits);
  r = await req('POST', '/api/admin/settings', { recvLimitAgentDay: 300000 }, AH);

  console.log(`\n${pass} pass, ${fail} fail`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
