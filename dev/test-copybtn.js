'use strict';
// Copy icon button beside every copyable thing (API key, webhook, links, numbers, refs, TrxID, addresses, UID, codes).
const fs = require('fs'), path = require('path'), vm = require('vm');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x ? String(x).slice(0, 200) : ''); } };
for (const [label, dir] of [['vercel', '../public'], ['ui', '../../ui-infinityfree']]) {
  const read = f => fs.readFileSync(path.join(__dirname, dir, f), 'utf8');
  const app = read('app.js'), html = read('app.html'), docs = read('docs.html'), js = read('copybtn.js'), css = read('copybtn.css');
  ok(label + ' copybtn assets linked in app+docs', html.includes('copybtn.css') && html.includes('copybtn.js') && docs.includes('copybtn.css') && docs.includes('copybtn.js'));
  ok(label + ' api key row has copy icon', /id="apikey-view"[\s\S]{0,200}data-copy-masked/.test(app));
  ok(label + ' masked copy explains honestly', app.includes('data-copy-masked') && /masked for safety/.test(app));
  ok(label + ' pairing code + webhook copy buttons', (app.match(/data-copy="\$\{esc\(r\.(pairingCode|webhook)\)\}"/g) || []).length >= 2);
  ok(label + ' device key in-page copy (no alert)', app.includes('newdevkey') && !/alert\(t\('ডিভাইস key/.test(app));
  ok(label + ' enhancer covers code/num/inputs/td/links', ['querySelectorAll(\'code, .num, .mono', "querySelectorAll('td')", "querySelectorAll('input')", "querySelectorAll('a[href]')", 'MutationObserver'].every(x => js.includes(x)));
  ok(label + ' copied feedback check+toast', js.includes('copied') && js.includes('CHECK_SVG') && css.includes('.copybtn.copied'));
  ok(label + ' existing data-copy buttons get feedback', js.includes("[data-copy]") && css.includes('[data-copy].copied'));
  // run enhancer logic with a minimal DOM stub
  const sandbox = { window: {}, document: { readyState: 'complete', querySelector: () => null, querySelectorAll: () => [], addEventListener: () => {}, documentElement: {} }, navigator: {}, localStorage: { getItem: () => 'en' }, MutationObserver: class { observe() {} }, requestAnimationFrame: f => f(), setTimeout, console };
  sandbox.window = sandbox; vm.createContext(sandbox); vm.runInContext(js, sandbox);
  const L = sandbox.KryoCopy.looksCopyable, C = sandbox.KryoCopy.cleanValue;
  ok(label + ' detects url/key/ref/phone/address/code/email', ['https://kryopay.kesug.com/app.html#/c/P123', 'ak_abc123XYZ789', 'INV0B94766AB0', '01712345678', 'TXYZabc1234567890ABCDEFGHIJ', 'SAVE50', 'a@b.com'].every(v => L(v)));
  ok(label + ' ignores masked/plain/header text', !L('ak_••••••••1ee1') && !L('Business name') && !L('X-API-Key') && !L('৳ 500.00'));
  ok(label + ' cleans POST url + phone', C('POST https://x.com/api/create') === 'https://x.com/api/create' && C('01712-345678') === '01712345678');
}
console.log(`\n${pass}/${pass + fail} PASS`);
process.exit(fail ? 1 : 0);
