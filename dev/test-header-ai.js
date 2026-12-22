/* Header name nowrap (desktop+mobile) + AI setup card only on docs/API, never demo checkout. */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
let pass = 0, fail = 0;
function ok(cond, name) { if (cond) { pass++; } else { fail++; console.log('FAIL:', name); } }
const root = path.join(__dirname, '..', '..');
const builds = ['vercel/public', 'ui-infinityfree'];

for (const b of builds) {
  const dir = path.join(root, b);
  const site = fs.readFileSync(path.join(dir, 'site.css'), 'utf8');
  ok(site.includes('.brand{white-space:nowrap;flex:none'), b + ' marketing brand nowrap');
  ok(site.includes('.nav nav a{white-space:nowrap'), b + ' nav links nowrap');
  ok(site.includes('@media(max-width:1020px)') && site.includes('.burger{display:grid'), b + ' burger before squeeze');
  ok(site.includes('@media(max-width:640px)') && site.includes('.brand{font-size:17px'), b + ' mobile brand sizing');
  ok(site.includes('@media(max-width:480px){.nr .btn.pri{display:none}}'), b + ' tiny mobile register in drawer');
  const style = fs.readFileSync(path.join(dir, 'style.css'), 'utf8');
  ok(style.includes('.brand{white-space:nowrap;flex:none'), b + ' app brand nowrap');
  ok(style.includes('.topbar .tr{flex:none'), b + ' app topbar right flex none');
  const home = fs.readFileSync(path.join(dir, 'home.css'), 'utf8');
  ok(home.includes('.hero-brand{white-space:nowrap'), b + ' hero brand nowrap');
  const docs = fs.readFileSync(path.join(dir, 'docs.html'), 'utf8');
  ok(docs.includes('white-space:nowrap;flex:none;flex-shrink:0}'), b + ' docs brand nowrap');
  ok(docs.includes('.top .ttl{display:none}'), b + ' docs mobile ttl hidden');
  const js = fs.readFileSync(path.join(dir, 'aisetup.js'), 'utf8');
  ok(js.includes('function isDocsPage()'), b + ' docs gate');
  ok(js.includes('function isDemoOrCheckout()'), b + ' demo gate');
  ok(js.includes("demo|sandbox|c|pay|checkout"), b + ' demo/sandbox/checkout routes blocked');
  ok(js.includes("if (isDemoOrCheckout()) { removeCard(); return; }"), b + ' card removed on demo');
  ok(js.includes("#\\/dashboard"), b + ' dashboard-only API card');
}

/* functional placement with a tiny fake DOM */
function fakeEl() {
  return {
    children: [], style: {}, classList: { add() {}, remove() {} },
    querySelector: () => null, addEventListener: () => {},
    insertAdjacentElement(pos, el) { this.inserted = el; },
    remove() { this.removed = true; }
  };
}
function runScenario(pathname, hash, opts) {
  const hero = fakeEl(), sec = fakeEl(), sidenav = fakeEl();
  sidenav.querySelector = () => ({}); sidenav.insertBefore = () => {}; sidenav.firstChild = null;
  let card = null;
  const document = {
    readyState: 'complete', documentElement: {},
    querySelector: (q) => q === 'main .hero' ? hero : q === '.sec-api' ? sec : q === '.demo-banner' ? (opts.demoBanner ? fakeEl() : null) : null,
    getElementById: (id) => id === 'sidenav' ? (opts.sidenav ? sidenav : null) : id === 'ai-setup' ? card : null,
    addEventListener: () => {},
    createElement: () => { card = fakeEl(); card.querySelector = () => fakeEl(); return card; },
    body: { appendChild() {} }
  };
  const sandbox = {
    console, setTimeout, document,
    localStorage: { getItem: () => 'bn' },
    location: { origin: 'https://example.test', pathname, hash },
    navigator: {}, MutationObserver: class { observe() {} }
  };
  sandbox.window = sandbox; sandbox.window.PG_API = ''; sandbox.window.addEventListener = () => {};
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(root, 'vercel/public/aisetup.js'), 'utf8'), sandbox);
  return { hero, sec, card: () => card };
}
let r = runScenario('/app.html', '#/demo', { demoBanner: true });
ok(!r.hero.inserted && !r.sec.inserted, 'demo checkout: no AI card inserted');
r = runScenario('/app.html', '#/sandbox', { demoBanner: true });
ok(!r.hero.inserted && !r.sec.inserted, 'sandbox: no AI card inserted');
r = runScenario('/app.html', '#/c/REF123', {});
ok(!r.hero.inserted && !r.sec.inserted, 'real checkout: no AI card inserted');
r = runScenario('/docs.html', '', { sidenav: true });
ok(!!r.hero.inserted, 'docs: AI card inserted after hero');
r = runScenario('/app.html', '#/dashboard/api', {});
ok(!!r.sec.inserted && !r.hero.inserted, 'dashboard API: AI card inserted, not after hero');
r = runScenario('/index.html', '', {});
ok(!r.hero.inserted && !r.sec.inserted, 'homepage: no AI card inserted');

console.log(`test-header-ai: ${pass}/${pass + fail} PASS`);
process.exit(fail ? 1 : 0);
