'use strict';
// Demo checkout: proper checkout flow (amount own/random + gateway grid + steps + verify + success), no real payment / no DB writes.
const fs = require('fs'), path = require('path');
const B = 'http://localhost:' + (process.env.PORT || 3471); let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x ? JSON.stringify(x).slice(0, 300) : ''); } };
(async () => {
  const r = await fetch(B + '/api/demo'); const j = await r.json().catch(() => ({}));
  const dm = j.methods || []; const get = k => dm.find(x => x.key === k);
  ok('demo endpoint shape', j.demo === true && dm.length > 10, { n: dm.length });
  ok('demo mfs+banks+crypto+qr', ['bkash', 'nagad', 'rocket', 'upay', 'binance', 'bybit'].every(k => get(k)) && dm.some(x => x.kind === 'bank') && dm.some(x => x.kind === 'qr'), dm.map(x => x.key));
  ok('demo numbers+steps for pay step', get('bkash').number === '01700000000' && /Send Money|সেন্ড/.test(get('bkash').steps + get('bkash').stepsEn) && !!get('binance').number, get('bkash'));
  for (const [label, file] of [['vercel', '../public/app.js'], ['ui', '../../ui-infinityfree/app.js']]) {
    const src = fs.readFileSync(path.join(__dirname, file), 'utf8');
    const seg = src.slice(src.indexOf('ডেমো চেকআউট (লগইন ছাড়া'), src.indexOf('// ---------- রাউটার ----------'));
    ok(label + ' demo amount own+random+chips', seg.includes('name="amount"') && seg.includes('demo-random') && seg.includes('demo-chip') && seg.includes('500000'));
    ok(label + ' demo gateway grid+tabs', seg.includes('demo-grid') && seg.includes('data-dtab="crypto"') && seg.includes('logoOf(m)'));
    ok(label + ' demo submit->pay steps', seg.includes('demo-submit') && seg.includes('howto') && seg.includes('demo-paid') && seg.includes('demo-expiry'));
    ok(label + ' demo verify->success', seg.includes('demo-verify') && seg.includes('demo-fill') && seg.includes('verify-ring') && seg.includes("badge('paid')") && seg.includes('confetti()'));
    ok(label + ' demo banner+no real payment api', seg.includes('demo-banner') && seg.includes('DEMO') && !/\/api\/payment|\/api\/payments|\/api\/crypto\/verify/.test(seg));
  }
  console.log(`\n${pass}/${pass + fail} PASS`);
  process.exit(fail ? 1 : 0);
})();
