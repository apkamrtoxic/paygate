'use strict';
// 10 checkout designs (select/rotate, applied to real checkout) + 10 dashboard themes (apply+persist)
const fs = require('fs'), path = require('path');
const B = 'http://localhost:' + (process.env.PORT || 3481); let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x ? JSON.stringify(x).slice(0, 300) : ''); } };
async function req(m, p, b, h) { const r = await fetch(B + p, { method: m, headers: { 'Content-Type': 'application/json', ...(h || {}) }, body: b ? JSON.stringify(b) : undefined }); const j = await r.json().catch(() => ({})); return { status: r.status, j }; }
(async () => {
  const rnd = Date.now().toString(36);
  let r = await req('POST', '/api/register', { name: 'Theme Shop', email: 'theme' + rnd + '@test.bd', phone: '01712345678', pass: 'password123', pass2: 'password123', terms: true });
  const H = { Authorization: 'Bearer ' + r.j.token }; ok('register', !!r.j.token, r.j);
  r = await req('GET', '/api/me', null, H);
  ok('me defaults c1/t1', JSON.stringify(r.j.user.checkoutDesigns) === '["c1"]' && r.j.user.dashTheme === 't1' && r.j.user.nextCheckoutDesign === 'c1', r.j.user);
  // select multiple checkout designs -> rotate
  r = await req('POST', '/api/design', { checkoutDesigns: ['c2', 'c5', 'c9'] }, H);
  ok('save checkout designs', r.j.ok && JSON.stringify(r.j.checkoutDesigns) === '["c2","c5","c9"]', r.j);
  r = await req('POST', '/api/design', { checkoutDesigns: ['c99'] }, H);
  ok('invalid checkout design 422', r.status === 422, r);
  r = await req('POST', '/api/design', { checkoutDesigns: [] }, H);
  ok('empty checkout designs 422', r.status === 422, r);
  // dashboard theme persist
  r = await req('POST', '/api/design', { dashTheme: 't7' }, H);
  ok('save dash theme', r.j.ok && r.j.dashTheme === 't7', r.j);
  r = await req('POST', '/api/design', { dashTheme: 't99' }, H);
  ok('invalid dash theme 422', r.status === 422, r);
  r = await req('GET', '/api/me', null, H);
  ok('me persists ck+dash', JSON.stringify(r.j.user.checkoutDesigns) === '["c2","c5","c9"]' && r.j.user.dashTheme === 't7', r.j.user);
  // old confirmation design API still works
  r = await req('POST', '/api/design', { designs: ['d1', 'd4'] }, H);
  ok('confirmation designs still work', r.j.ok && JSON.stringify(r.j.designs) === '["d1","d4"]', r.j);
  // rotation applied to real payments
  const seen = [];
  for (let i = 0; i < 4; i++) {
    r = await req('POST', '/api/payments', { amount: 100 + i }, H);
    const ref = r.j.ref; ok('payment ' + (i + 1) + ' created', !!ref, r.j);
    const p = await req('GET', '/api/payment?ref=' + ref);
    seen.push(p.j.checkoutDesign);
  }
  ok('checkout rotation c2,c5,c9,c2', JSON.stringify(seen) === '["c2","c5","c9","c2"]', seen);
  // single design always
  await req('POST', '/api/design', { checkoutDesigns: ['c4'] }, H);
  r = await req('POST', '/api/payments', { amount: 200 }, H);
  const p2 = await req('GET', '/api/payment?ref=' + r.j.ref);
  ok('single checkout design applied', p2.j.checkoutDesign === 'c4', p2.j.checkoutDesign);
  // frontend markers both builds
  for (const [label, dir] of [['vercel', '../public'], ['ui', '../../ui-infinityfree']]) {
    const js = fs.readFileSync(path.join(__dirname, dir, 'themes10.js'), 'utf8');
    const css = fs.readFileSync(path.join(__dirname, dir, 'themes10.css'), 'utf8');
    const html = fs.readFileSync(path.join(__dirname, dir, 'app.html'), 'utf8');
    ok(label + ' 10 ck + 10 dash names', ['c10', 't10', 'Aurora Glass', 'Midnight Dark'].every(x => js.includes(x)));
    ok(label + ' gallery+preview+rotate', js.includes('t10-ckgal') && js.includes('t10-dgal') && js.includes('preview(') && js.includes('checkoutDesigns') && js.includes('dashTheme'));
    ok(label + ' apply checkout+dash', js.includes("applyCk") && js.includes("dataset.dash") && css.includes('body.ck-c10') && css.includes('body[data-dash="t10"]') && css.includes('body.ck-on .hero'));
    ok(label + ' app.html includes', html.includes('themes10.css') && html.includes('themes10.js'));
  }
  console.log(`\n${pass}/${pass + fail} PASS`);
  process.exit(fail ? 1 : 0);
})();
