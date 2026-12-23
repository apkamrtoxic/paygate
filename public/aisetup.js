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

var AI_LOGOS = {
  chatgpt: '<svg width="23" height="23" viewBox="0 0 24 24" aria-hidden="true"><path fill="#ffffff" d="M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z"/></svg>',
  claude: '<svg width="23" height="23" viewBox="0 0 24 24" aria-hidden="true"><path fill="#ffffff" d="m4.7144 15.9555 4.7174-2.6471.079-.2307-.079-.1275h-.2307l-.7893-.0486-2.6956-.0729-2.3375-.0971-2.2646-.1214-.5707-.1215-.5343-.7042.0546-.3522.4797-.3218.686.0608 1.5179.1032 2.2767.1578 1.6514.0972 2.4468.255h.3886l.0546-.1579-.1336-.0971-.1032-.0972L6.973 9.8356l-2.55-1.6879-1.3356-.9714-.7225-.4918-.3643-.4614-.1578-1.0078.6557-.7225.8803.0607.2246.0607.8925.686 1.9064 1.4754 2.4893 1.8336.3643.3035.1457-.1032.0182-.0728-.164-.2733-1.3539-2.4467-1.445-2.4893-.6435-1.032-.17-.6194c-.0607-.255-.1032-.4674-.1032-.7285L6.287.1335 6.6997 0l.9957.1336.419.3642.6192 1.4147 1.0018 2.2282 1.5543 3.0296.4553.8985.2429.8318.091.255h.1579v-.1457l.1275-1.706.2368-2.0947.2307-2.6957.0789-.7589.3764-.9107.7468-.4918.5828.2793.4797.686-.0668.4433-.2853 1.8517-.5586 2.9021-.3643 1.9429h.2125l.2429-.2429.9835-1.3053 1.6514-2.0643.7286-.8196.85-.9046.5464-.4311h1.0321l.759 1.1293-.34 1.1657-1.0625 1.3478-.8804 1.1414-1.2628 1.7-.7893 1.36.0729.1093.1882-.0183 2.8535-.607 1.5421-.2794 1.8396-.3157.8318.3886.091.3946-.3278.8075-1.967.4857-2.3072.4614-3.4364.8136-.0425.0304.0486.0607 1.5482.1457.6618.0364h1.621l3.0175.2247.7892.522.4736.6376-.079.4857-1.2142.6193-1.6393-.3886-3.825-.9107-1.3113-.3279h-.1822v.1093l1.0929 1.0686 2.0035 1.8092 2.5075 2.3314.1275.5768-.3218.4554-.34-.0486-2.2039-1.6575-.85-.7468-1.9246-1.621h-.1275v.17l.4432.6496 2.3436 3.5214.1214 1.0807-.17.3521-.6071.2125-.6679-.1214-1.3721-1.9246L14.38 17.959l-1.1414-1.9428-.1397.079-.674 7.2552-.3156.3703-.7286.2793-.6071-.4614-.3218-.7468.3218-1.4753.3886-1.9246.3157-1.53.2853-1.9004.17-.6314-.0121-.0425-.1397.0182-1.4328 1.9672-2.1796 2.9446-1.7243 1.8456-.4128.164-.7164-.3704.0667-.6618.4008-.5889 2.386-3.0357 1.4389-1.882.929-1.0868-.0062-.1579h-.0546l-6.3385 4.1164-1.1293.1457-.4857-.4554.0608-.7467.2307-.2429 1.9064-1.3114Z"/></svg>',
  gemini: '<svg width="23" height="23" viewBox="0 0 24 24" aria-hidden="true"><defs><linearGradient id="aisetup-gemini-g" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#1ba0e2"/><stop offset=".55" stop-color="#548dff"/><stop offset=".8" stop-color="#9168c0"/><stop offset="1" stop-color="#d96570"/></linearGradient></defs><path fill="url(#aisetup-gemini-g)" d="M11.04 19.32Q12 21.51 12 24q0-2.49.93-4.68.96-2.19 2.58-3.81t3.81-2.55Q21.51 12 24 12q-2.49 0-4.68-.93a12.3 12.3 0 0 1-3.81-2.58 12.3 12.3 0 0 1-2.58-3.81Q12 2.49 12 0q0 2.49-.96 4.68-.93 2.19-2.55 3.81a12.3 12.3 0 0 1-3.81 2.58Q2.49 12 0 12q2.49 0 4.68.96 2.19.93 3.81 2.55t2.55 3.81"/></svg>'
};
function aiChips() {
  var ais = [
    { name: 'ChatGPT', sub: 'OpenAI', svg: AI_LOGOS.chatgpt, cls: 'ai-chatgpt', url: 'https://chatgpt.com' },
    { name: 'Claude', sub: 'Anthropic', svg: AI_LOGOS.claude, cls: 'ai-claude', url: 'https://claude.ai' },
    { name: 'Gemini', sub: 'Google', svg: AI_LOGOS.gemini, cls: 'ai-gemini', url: 'https://gemini.google.com' }
  ];
  return ais.map(function (a) {
    return '<a class="aisetup-chip ' + a.cls + '" href="' + a.url + '" target="_blank" rel="noopener" aria-label="' + a.name + ' (' + a.sub + ')">' +
      '<span class="aisetup-logo" aria-hidden="true">' + a.svg + '</span>' +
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
