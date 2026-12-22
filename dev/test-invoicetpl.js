'use strict';
// 10 professional invoice templates: gallery/preview/rotate, plan gating (trial 2 / starter 5 / pro+business 10, admin-editable), applied to invoice page/print/PDF
// Run: LOCAL_TEST=1 ADMIN_PASSWORD=test-admin PORT=3499 node dev/server.js & PORT=3499 node dev/test-invoicetpl.js
const fs = require('fs'), path = require('path');
const B = 'http://localhost:' + (process.env.PORT || 3499); let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x ? JSON.stringify(x).slice(0, 300) : ''); } };
async function req(m, p, b, h) { const r = await fetch(B + p, { method: m, headers: { 'Content-Type': 'application/json', ...(h || {}) }, body: b ? JSON.stringify(b) : undefined }); const j = await r.json().catch(() => ({})); return { status: r.status, j }; }
(async () => {
  const rnd = Date.now().toString(36);
  let r = await req('POST', '/api/register', { name: 'Inv Shop', email: 'inv' + rnd + '@test.bd', phone: '01712345678', pass: 'password123', pass2: 'password123', terms: true });
  const H = { Authorization: 'Bearer ' + r.j.token }; ok('register', !!r.j.token, r.j);
  r = await req('GET', '/api/me', null, H);
  ok('trial defaults i1, allowance 2', JSON.stringify(r.j.user.invoiceTemplates) === '["i1"]' && r.j.user.invoiceTplAllowance === 2 && r.j.user.nextInvoiceTemplate === 'i1', r.j.user);
  ok('counts trial2/starter5/pro10/business10', JSON.stringify(r.j.user.invoiceTemplateCounts) === '{"trial":2,"starter":5,"pro":10,"business":10}', r.j.user.invoiceTemplateCounts);
  r = await req('POST', '/api/design', { invoiceTemplates: ['i1', 'i2'] }, H);
  ok('save unlocked templates', r.j.ok && JSON.stringify(r.j.invoiceTemplates) === '["i1","i2"]', r.j);
  r = await req('POST', '/api/design', { invoiceTemplates: ['i3'] }, H);
  ok('locked template 402 on trial', r.status === 402 && /locked|লক/.test((r.j.error || '') + (r.j.error_bn || '')), r);
  r = await req('POST', '/api/design', { invoiceTemplates: ['i99'] }, H);
  ok('invalid template 422', r.status === 422, r);
  r = await req('POST', '/api/design', { invoiceTemplates: [] }, H);
  ok('empty templates 422', r.status === 422, r);
  // rotation on real invoices
  const seen = [];
  for (let i = 0; i < 3; i++) {
    r = await req('POST', '/api/invoices', { customer: 'Cust ' + i, items: [{ name: 'Service', qty: 1, price: 500 }] }, H);
    ok('invoice ' + (i + 1) + ' created', !!(r.j.invoice && r.j.invoice.ref), r.j);
    seen.push(r.j.invoice.template);
    const pub = await req('GET', '/api/invoice?ref=' + r.j.invoice.ref);
    ok('public invoice template ' + (i + 1), pub.j.invoice.template === seen[i], pub.j.invoice);
  }
  ok('invoice rotation i1,i2,i1', JSON.stringify(seen) === '["i1","i2","i1"]', seen);
  r = await req('POST', '/api/invoices', { customer: 'Locked', template: 'i10', items: [{ name: 'X', qty: 1, price: 100 }] }, H);
  ok('explicit locked template 402', r.status === 402, r);
  r = await req('POST', '/api/invoices', { customer: 'Explicit', template: 'i2', items: [{ name: 'X', qty: 1, price: 100 }] }, H);
  ok('explicit unlocked template applied', r.j.invoice && r.j.invoice.template === 'i2', r.j);
  // admin editable counts: trial -> 3 unlocks i3, then restore 2
  const AH = { Authorization: 'Bearer ' + (await req('POST', '/api/admin/login', { password: process.env.ADMIN_PASSWORD || 'test-admin' })).j.token };
  r = await req('POST', '/api/admin/settings', { invTplTrial: 3 }, AH);
  ok('admin sets trial templates 3', r.j.ok && (r.j.global.invoiceTemplateCounts||{}).trial === 3, r.j.global && r.j.global.invoiceTemplateCounts);
  r = await req('POST', '/api/design', { invoiceTemplates: ['i3'] }, H);
  ok('i3 unlocked after admin edit', r.j.ok && JSON.stringify(r.j.invoiceTemplates) === '["i3"]', r.j);
  r = await req('POST', '/api/admin/settings', { invTplTrial: 99 }, AH);
  ok('admin count >10 rejected 422', r.status === 422, r);
  await req('POST', '/api/admin/settings', { invTplTrial: 2 }, AH);
  r = await req('GET', '/api/me', null, H);
  ok('selection clamps back after restore', JSON.stringify(r.j.user.invoiceTemplates) === '["i1"]' && r.j.user.invoiceTplAllowance === 2, r.j.user);
  r = await req('GET', '/api/config');
  ok('config exposes counts', r.j.invoiceTemplateCounts && r.j.invoiceTemplateCounts.starter === 5, r.j.invoiceTemplateCounts);
  // frontend markers both builds
  for (const [label, dir] of [['vercel', '../public'], ['ui', '../../ui-infinityfree']]) {
    const js = fs.readFileSync(path.join(__dirname, dir, 'invoicetpl.js'), 'utf8');
    const css = fs.readFileSync(path.join(__dirname, dir, 'invoicetpl.css'), 'utf8');
    const html = fs.readFileSync(path.join(__dirname, dir, 'app.html'), 'utf8');
    const app = fs.readFileSync(path.join(__dirname, dir, 'app.js'), 'utf8');
    ok(label + ' 10 invoice names', ['i10', 'Bank Formal', 'Gold Royal', 'Aurora Glass'].every(x => js.includes(x)));
    ok(label + ' gallery+preview+lock+rotate', js.includes('inv-gal') && js.includes('preview(') && js.includes('invlock') && js.includes('invoiceTemplates'));
    ok(label + ' apply invoice+print', js.includes('syncInvoice') && js.includes('window.print') && css.includes('body.inv-i10') && css.includes('@media print'));
    ok(label + ' app.html includes', html.includes('invoicetpl.css') && html.includes('invoicetpl.js'));
    ok(label + ' admin plan field', app.includes('invTplTrial') && app.includes('Invoice templates (1-10)'));
  }
  console.log(`\n${pass}/${pass + fail} PASS`);
  process.exit(fail ? 1 : 0);
})();
