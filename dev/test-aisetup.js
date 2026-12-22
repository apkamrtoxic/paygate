/* One-click AI setup: docs + dashboard card, prompt content, real AI logos. */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
let pass = 0, fail = 0;
function ok(cond, name) { if (cond) { pass++; } else { fail++; console.log('FAIL:', name); } }
const root = path.join(__dirname, '..', '..');
const builds = ['vercel/public', 'ui-infinityfree'];

for (const b of builds) {
  const dir = path.join(root, b);
  for (const f of ['aisetup.js', 'aisetup.css', 'assets/ai/openai.svg', 'assets/ai/claude.svg', 'assets/ai/googlegemini.svg', 'assets/ai/SOURCES.txt'])
    ok(fs.existsSync(path.join(dir, f)), b + ' has ' + f);
  const docs = fs.readFileSync(path.join(dir, 'docs.html'), 'utf8');
  ok(docs.includes('aisetup.css') && docs.includes('aisetup.js'), b + ' docs loads aisetup');
  ok(docs.includes('href="#ai-setup"'), b + ' docs hero links AI setup');
  const app = fs.readFileSync(path.join(dir, 'app.html'), 'utf8');
  ok(app.includes('aisetup.css') && app.includes('aisetup.js'), b + ' app loads aisetup');
  const js = fs.readFileSync(path.join(dir, 'aisetup.js'), 'utf8');
  ok(js.includes("querySelector('main .hero')"), b + ' docs card after hero');
  ok(js.includes("querySelector('.sec-api')"), b + ' dashboard card in API section');
  ok(js.includes('chatgpt.com') && js.includes('claude.ai') && js.includes('gemini.google.com'), b + ' AI links');
  ok(js.includes('এক ক্লিকে AI দিয়ে সেটআপ') && js.includes('One-click AI setup'), b + ' BN/EN title');
  const gem = fs.readFileSync(path.join(dir, 'assets/ai/googlegemini.svg'), 'utf8');
  ok(gem.includes('linearGradient') && gem.includes('#9168c0'), b + ' gemini gradient mark');
  const cl = fs.readFileSync(path.join(dir, 'assets/ai/claude.svg'), 'utf8');
  ok(cl.includes('Claude') && cl.length > 1000, b + ' claude official mark');
  const oa = fs.readFileSync(path.join(dir, 'assets/ai/openai.svg'), 'utf8');
  ok(oa.includes('OpenAI') && oa.length > 1000, b + ' openai official mark');
}

/* run prompt builder in a sandbox */
const src = fs.readFileSync(path.join(root, 'vercel/public/aisetup.js'), 'utf8');
const sandbox = {
  console, setTimeout,
  localStorage: { getItem: () => 'bn' },
  location: { origin: 'https://paygate-phi.vercel.app' },
  navigator: {},
  MutationObserver: class { observe() {} },
  document: {
    readyState: 'complete', documentElement: {},
    querySelector: () => null, getElementById: () => null,
    addEventListener: () => {}, createElement: () => ({ style: {}, classList: { add() {} }, querySelector: () => null, addEventListener: () => {} }),
    body: { appendChild() {} }
  }
};
sandbox.window = sandbox;
sandbox.window.PG_API = '';
sandbox.window.addEventListener = () => {};
vm.createContext(sandbox);
vm.runInContext(src, sandbox);
ok(!!sandbox.window.KryoAISetup, 'KryoAISetup exposed');
const p = sandbox.window.KryoAISetup.prompt();
const need = [
  'ASK ME THESE THINGS', 'API key', 'dashboard > API', 'success URL', 'cancel URL', 'webhook',
  'website/app made with', 'WordPress/WooCommerce', 'mypay-woocommerce.zip',
  'FIND OR CREATE THE NEEDED FILES', 'environment variable',
  'POST https://paygate-phi.vercel.app/api/create', 'X-API-Key', 'Idempotency-Key',
  'checkout_url', '15 minutes', 'X-Signature', 'HMAC-SHA256', 'RAW request body',
  'GET https://paygate-phi.vercel.app/api/verify?ref=', 'paid === true',
  'GET https://paygate-phi.vercel.app/api/status?ref=', 'created', 'verifying', 'expired', 'cancelled',
  'TEST WITH ME', 'app.html#/demo', 'webhook.test', 'Approve',
  'never trust an amount sent from the browser', 'docs.html'
];
for (const n of need) ok(p.includes(n), 'prompt has: ' + n);
ok(!/ak_[A-Za-z0-9]{8,}/.test(p), 'prompt contains no real API key');
ok(p.length > 4000, 'prompt is complete (' + p.length + ' chars)');

/* InfinityFree base comes from PG_API preset */
sandbox.window.PG_API = 'https://paygate-phi.vercel.app/';
const p2 = sandbox.window.KryoAISetup.prompt();
ok(p2.includes('POST https://paygate-phi.vercel.app/api/create') && !p2.includes('vercel.app//api'), 'PG_API base normalized');

console.log(`test-aisetup: ${pass}/${pass + fail} PASS`);
process.exit(fail ? 1 : 0);
