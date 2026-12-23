/* Kryo Pay — One-click AI setup.
   A ready-made prompt the merchant copies and pastes into any AI assistant
   (ChatGPT / Claude / Gemini). The prompt tells the AI to ask for the needed
   details, find or create the right files, integrate checkout + webhook +
   verify, and test. Shown prominently on docs.html and in the dashboard
   API section. AI brand marks: official logos (Simple Icons library). */
(function () {
'use strict';
function lang() { try { return localStorage.getItem('lang') === 'en' ? 'en' : 'bn'; } catch (e) { return 'bn'; } }
function t(bn, en) { return lang() === 'en' ? en : bn; }
function base() { return ((window.PG_API || '').replace(/\/+$/, '')) || location.origin; }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

/* ---------- the copy-paste prompt (complete, self-contained) ---------- */
function promptText() {
  var B = base();
  return [
'You are my senior developer. Integrate the "Kryo Pay" payment gateway into my website/app for me, end to end. Reply in the same language I write in (Bangla or English), in simple words, one step at a time. Do not dump everything at once if I seem non-technical.',
'',
'== FIRST: ASK ME THESE THINGS (do not guess) ==',
'Before writing code, ask me and wait for my answers:',
'1. What is my website/app made with? (WordPress/WooCommerce, PHP, Laravel, Node.js, Next.js, plain HTML, Android app, WHMCS, SMM panel, or something else) and where is it hosted?',
'2. Where exactly should payment start? (which page/button — e.g. checkout page, "Buy now" button, recharge page) and where does the amount come from? (cart total, fixed price, user-typed amount)',
'3. My Kryo Pay API key — tell me where to find it: Kryo Pay dashboard > API section (a new key is shown only once; if I lost it, I regenerate it there). Ask me to give it to you OR tell me exactly which environment variable / settings field to paste it into myself. NEVER hard-code my API key in frontend/browser code, never commit it to git, never show it back to me in full.',
'4. My success URL (where the customer lands after paying), cancel URL (if they cancel), and return URL if different.',
'5. Can my server receive a webhook (a public HTTPS URL that accepts POST)? If yes, ask for / help me choose that URL. If no, use status polling from my server instead and tell me the trade-off.',
'6. How are orders stored (database/table/file), and what should happen when payment succeeds? (mark order paid, deliver product/download, add balance, activate plan...)',
'7. Do I need customer name/email/phone saved with the payment? Which fields do I already collect?',
'If I already gave you some answers above, do not ask those again.',
'',
'== THEN: FIND OR CREATE THE NEEDED FILES ==',
'- If you can access my project files, first explore the project: find the checkout/order code, routing, config/env files, and where order status is updated. Reuse my existing patterns; do not rewrite unrelated parts.',
'- If you cannot access my files, tell me exactly which file(s) to create or edit (full file name and folder), give me the complete code for each file, and tell me precisely where to paste it and what to replace. Ask me to paste back any file you need to see.',
'- Special case WordPress/WooCommerce: first check the ready-made plugin at ' + B + '/downloads/mypay-woocommerce.zip (Kryo Pay dashboard/docs > WooCommerce). Guide me to install + activate it and paste the API key in its settings; only write custom code if the plugin cannot do what I need.',
'- Put secrets in environment variables (e.g. KRYPAY_API_KEY, KRYPAY_WEBHOOK_SECRET) or my platform\'s secret settings, and add them to .env.example with empty values. Tell me where to set the real values on my host.',
'',
'== KRYO PAY API (use exactly this) ==',
'Base URL: ' + B,
'Full docs: ' + B + '/docs.html  (read the API + IPN/Webhook sections if you can browse; otherwise trust this prompt)',
'Auth: send my API key in the "X-API-Key" header on every server-side request. API calls must come from my server, never from browser JavaScript.',
'',
'1) Create payment:',
'   POST ' + B + '/api/create',
'   Headers: Content-Type: application/json, X-API-Key: <my key>, Idempotency-Key: <unique per order, e.g. order-1042-attempt-1>',
'   Body (JSON): { "amount": 1250, "note": "Order #1042", "callback_url": "https://my-site.example/webhook", "success_url": "https://my-site.example/thank-you", "cancel_url": "https://my-site.example/cart", "return_url": "https://my-site.example/thank-you", "customer_name": "...", "customer_email": "...", "metadata": { "order_id": "1042" } }',
'   - amount is in BDT (taka), required. note/callback_url/success_url/cancel_url/return_url/customer_name/customer_email/metadata are optional; callback_url falls back to the webhook URL saved in my Kryo Pay dashboard.',
'   - Response: { "ref": "...", "status": "created", "checkout_url": "' + B + '/app.html#/c/<ref>" }. Save ref + amount + my order id together in my database BEFORE redirecting, then redirect the customer to checkout_url. The checkout link expires in 15 minutes; if it expires, create a new payment.',
'   - Idempotency: retrying with the same Idempotency-Key returns the original payment instead of a duplicate. Use a different key for every order; never reuse a key for a different amount.',
'',
'2) Webhook (payment result): when the payment is final, Kryo Pay POSTs JSON to my callback_url:',
'   { "event": "payment.paid", "ref": "...", "amount": 1250, "method": "bkash", "status": "paid" }',
'   Header "X-Signature" = hex HMAC-SHA256 of the RAW request body, keyed with my webhook secret (Kryo Pay dashboard > API settings; ask me for it or tell me which env var to paste it into).',
'   My webhook handler must: read the raw body BEFORE JSON parsing, recompute the HMAC, compare in constant time, reject with 401 if it does not match, then find my order by ref, check the amount matches my order exactly, mark it paid only once (webhooks can arrive twice — make it idempotent), run my delivery logic, and answer HTTP 200 quickly.',
'   Events: payment.paid / payment.failed. A dashboard "test webhook" button sends event "webhook.test" — handle it as a no-op success.',
'',
'3) Verify from my server (always, before delivering):',
'   GET ' + B + '/api/verify?ref=<ref>   with X-API-Key header',
'   Response: { "ref": "...", "amount": 1250, "status": "paid", "paid": true }',
'   Never trust only the customer landing on success_url. On the success page, verify server-side and check paid === true AND amount matches my order before delivering anything.',
'',
'4) Status check:',
'   GET ' + B + '/api/status?ref=<ref>   with X-API-Key header for the full record (ref, amount, status, method, sender, trx, note, created, expiresAt, paidAt).',
'   Statuses: created (link made), verifying (customer submitted, waiting for SMS match), paid, failed, expired (15 minutes over — create a new payment), cancelled.',
'',
'== BUILD IT ==',
'- Create-payment endpoint/button flow wired into the place I told you, with the real amount from my order/cart (never trust an amount sent from the browser — recompute it on my server).',
'- Webhook endpoint as above (or server-side status polling if I have no public webhook URL).',
'- Success page that verifies with /api/verify before showing "paid" or delivering; cancel page that lets the customer retry with a fresh payment.',
'- Friendly error handling: if create fails or the link expires, show me/my customer a clear message and a retry button; log the API error response on my server for debugging (without logging my API key).',
'- Keep my existing design/style; only add what is needed.',
'',
'== TEST WITH ME, STEP BY STEP ==',
'1. Demo first: ' + B + '/app.html#/demo shows the customer checkout with no real money.',
'2. Then a small real test (e.g. 10 taka) from my site: create payment > open checkout_url > pay > confirm my order becomes paid via webhook, and /api/verify returns paid: true.',
'3. Test the webhook alone with the dashboard "test webhook" button; also test a wrong signature is rejected.',
'4. Test cancel + expired link (wait 15 minutes or use an old ref) and confirm retry creates a new payment.',
'5. If SMS auto-match is not set up yet, I can Approve the payment manually in the Kryo Pay dashboard — the webhook still fires, so we can test the full flow.',
'Give me a short checklist of what we tested and what is still left (e.g. setting env vars on the live host, saving the webhook URL in the Kryo Pay dashboard).',
'',
'Start now by asking me the questions in the FIRST section.'
  ].join('\n');
}

/* ---------- card UI ---------- */
var COPY_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8" y="8" width="14" height="14" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>';
var CHECK_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';
var SPARK_SVG = '<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2l1.9 6.1L20 10l-6.1 1.9L12 18l-1.9-6.1L4 10l6.1-1.9L12 2z"/><path d="M19 15l.9 2.6L22.5 18.5l-2.6.9L19 22l-.9-2.6-2.6-.9 2.6-.9L19 15z" opacity=".65"/></svg>';

function aiChips() {
  var ais = [
    { name: 'ChatGPT', sub: 'OpenAI', img: 'assets/ai/openai.svg', cls: 'ai-chatgpt', url: 'https://chatgpt.com' },
    { name: 'Claude', sub: 'Anthropic', img: 'assets/ai/claude.svg', cls: 'ai-claude', url: 'https://claude.ai' },
    { name: 'Gemini', sub: 'Google', img: 'assets/ai/googlegemini.svg', cls: 'ai-gemini', url: 'https://gemini.google.com' }
  ];
  return ais.map(function (a) {
    return '<a class="aisetup-chip ' + a.cls + '" href="' + a.url + '" target="_blank" rel="noopener" aria-label="' + a.name + ' (' + a.sub + ')">' +
      '<span class="aisetup-logo"><img src="' + a.img + '" alt="" aria-hidden="true" width="22" height="22" loading="lazy"></span>' +
      '<span class="aisetup-chip-t"><b>' + a.name + '</b><small>' + a.sub + '</small></span></a>';
  }).join('');
}

function cardHTML() {
  return '' +
  '<div class="aisetup-head">' +
    '<span class="aisetup-ic">' + SPARK_SVG + '</span>' +
    '<div class="aisetup-tt"><h2>' + t('এক ক্লিকে AI দিয়ে সেটআপ', 'One-click AI setup') + '</h2>' +
    '<p>' + t('নিচের তৈরি প্রম্পটটি কপি করে যেকোনো AI-কে (ChatGPT, Claude, Gemini) দিন। AI নিজে আপনার কাছে দরকারি তথ্য জিজ্ঞেস করবে — API key কোথায় পাবেন, আপনার ওয়েবসাইট কী ধরনের, success/cancel/webhook URL — তারপর দরকারি ফাইল খুঁজে বা বানিয়ে Kryo Pay চেকআউট, webhook ও verify সেটআপ করে টেস্ট পর্যন্ত করে দেবে।',
              'Copy the ready-made prompt below and paste it into any AI (ChatGPT, Claude, Gemini). The AI will ask you for the needed details — where to find your API key, what kind of website you have, your success/cancel/webhook URLs — then find or create the needed files, integrate Kryo Pay checkout, webhook and verify, and test it with you.') + '</p></div>' +
  '</div>' +
  '<div class="aisetup-ais">' + aiChips() + '</div>' +
  '<ol class="aisetup-steps">' +
    '<li><b>1</b><span>' + t('প্রম্পট কপি করুন', 'Copy the prompt') + '</span></li>' +
    '<li><b>2</b><span>' + t('পছন্দের AI-তে পেস্ট করুন', 'Paste it into your AI') + '</span></li>' +
    '<li><b>3</b><span>' + t('AI-এর প্রশ্নের উত্তর দিন — সেটআপ ও টেস্ট AI-ই করবে', 'Answer its questions — it builds and tests the setup') + '</span></li>' +
  '</ol>' +
  '<button type="button" class="aisetup-copy">' + COPY_SVG + '<span>' + t('AI সেটআপ প্রম্পট কপি করুন', 'Copy the AI setup prompt') + '</span></button>' +
  '<details class="aisetup-prev"><summary>' + t('প্রম্পটটি আগে দেখে নিন', 'Preview the prompt first') + '</summary>' +
  '<pre class="aisetup-pre"></pre></details>' +
  '<p class="aisetup-note">' + t('নিরাপত্তা: প্রম্পটে আপনার API key নেই। AI চাইলে key শুধু সার্ভারের environment variable-এ বসান — কখনও ওয়েবসাইটের frontend কোডে বা পাবলিক জায়গায় নয়।',
                                   'Safety: the prompt does not contain your API key. When the AI asks, put the key only in a server environment variable — never in frontend code or anywhere public.') + '</p>';
}

function writeClipboard(v) {
  if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(v);
  return new Promise(function (res, rej) {
    var a = document.createElement('textarea'); a.value = v; a.style.position = 'fixed'; a.style.opacity = '0';
    document.body.appendChild(a); a.select();
    try { document.execCommand('copy'); res(); } catch (e) { rej(e); }
    a.remove();
  });
}
function toast(msg) {
  var x = document.querySelector('#toast'), i = document.querySelector('#toast-i'), tx = document.querySelector('#toast-t');
  if (x && tx) { if (i) i.innerHTML = CHECK_SVG; tx.textContent = msg; x.classList.add('show'); setTimeout(function () { x.classList.remove('show'); }, 2000); }
}

function buildCard() {
  var card = document.createElement('section');
  card.className = 'aisetup-card';
  card.id = 'ai-setup';
  card.innerHTML = cardHTML();
  var pre = card.querySelector('.aisetup-pre');
  if (pre) pre.textContent = promptText();
  var btn = card.querySelector('.aisetup-copy');
  btn.addEventListener('click', function () {
    var old = btn.innerHTML;
    writeClipboard(promptText()).then(function () {
      btn.classList.add('done');
      btn.innerHTML = CHECK_SVG + '<span>' + t('কপি হয়েছে — এখন AI-তে পেস্ট করুন', 'Copied — now paste it into your AI') + '</span>';
      toast(t('AI সেটআপ প্রম্পট কপি হয়েছে', 'AI setup prompt copied'));
      setTimeout(function () { btn.classList.remove('done'); btn.innerHTML = old; }, 2200);
    }).catch(function () {
      toast(t('কপি হয়নি — নিচে প্রম্পট খুলে হাতে কপি করুন', 'Copy failed — open the preview below and copy manually'));
      var d = card.querySelector('.aisetup-prev'); if (d) d.open = true;
    });
  });
  return card;
}

/* ---------- placement: docs (after hero) + dashboard API section ONLY.
   Never on demo/sandbox/checkout pages: their checkout hero also matches
   'main .hero', which used to pull the card into the demo checkout. ---------- */
function isDocsPage() {
  return /\/docs\.html$/.test(location.pathname) || !!document.getElementById('sidenav');
}
function isDemoOrCheckout() {
  return /^#\/(demo|sandbox|c|pay|checkout|invoice|dproduct|delivery|track|thanks|recurring|catalog|promo|status|blog)(\/|$)/.test(location.hash || '') ||
    !!document.querySelector('.demo-banner');
}
function removeCard() {
  var c = document.getElementById('ai-setup');
  if (c) c.remove();
}
function placeDocs() {
  if (!isDocsPage() || isDemoOrCheckout()) return false;
  var hero = document.querySelector('main .hero');
  if (!hero || document.getElementById('ai-setup')) return false;
  hero.insertAdjacentElement('afterend', buildCard());
  var nav = document.getElementById('sidenav');
  if (nav && !nav.querySelector('a[href="#ai-setup"]')) {
    var a = document.createElement('a');
    a.href = '#ai-setup'; a.className = 'aisetup-nav';
    a.innerHTML = '<span class="num">AI</span><span>' + t('এক ক্লিকে AI সেটআপ', 'One-click AI setup') + '</span>';
    nav.insertBefore(a, nav.firstChild);
  }
  return true;
}
function placeDashboard() {
  if (isDocsPage() || isDemoOrCheckout()) return false;
  if (!/^#\/dashboard\/api(\/|$)/.test(location.hash || '')) { removeCard(); return false; }
  var sec = document.querySelector('.sec-api');
  if (!sec || document.getElementById('ai-setup')) return false;
  sec.insertAdjacentElement('afterend', buildCard());
  return true;
}
function place() { if (isDemoOrCheckout()) { removeCard(); return; } placeDocs(); placeDashboard(); }

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', place);
else place();
/* dashboard is an SPA: re-check when views change */
var pending = false;
new MutationObserver(function () {
  if (pending) return; pending = true;
  setTimeout(function () { pending = false; place(); }, 120);
}).observe(document.documentElement, { childList: true, subtree: true });
window.addEventListener('hashchange', function () { setTimeout(place, 60); });

window.KryoAISetup = { prompt: promptText, card: buildCard };
})();
