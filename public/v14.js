/* Kryo Pay v14 — smart rotation, TrxID shield, screenshot OCR,
   COD->prepaid discount, abandoned recovery, repeat payment, profit calc.
   Route: #/v14 merchant hub. OCR: Tesseract.js from CDN, runs fully in
   the browser; the screenshot is never uploaded. OCR only fills fields —
   confirmation still needs the normal SMS/merchant match. If the CDN or
   OCR fails, manual entry stays available (honest fallback). */
(function () {
  'use strict';
  var API = (window.PG_API || '').replace(/\/$/, '');
  var bn = function () { return (localStorage.getItem('lang') || 'bn') !== 'en'; };
  var T = function (b, e) { return bn() ? b : e; };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var ic = function (n, s) { return window.svgIcon ? window.svgIcon(n, s || 18) : ''; };
  var bnNum = function (v) { var s = String(v); return bn() ? s.replace(/[0-9]/g, function (d) { return '০১২৩৪৫৬৭৮৯'[+d]; }) : s; };
  var tk = function (n) { return '৳' + bnNum(Number(n || 0).toLocaleString('en-IN')); };
  var root = function () { return document.getElementById('root') || document.body; };
  var seq = 0;
  function toast(msg) { var d = document.createElement('div'); d.className = 'v14-toast'; d.textContent = msg;
    document.body.appendChild(d); setTimeout(function () { d.remove(); }, 4600); }
  function api(path, opts) {
    opts = opts || {};
    var tok = localStorage.getItem('tok');
    return fetch(API + path, { method: opts.method || (opts.body ? 'POST' : 'GET'),
      headers: Object.assign({ 'Content-Type': 'application/json' }, tok ? { Authorization: 'Bearer ' + tok } : {}),
      body: opts.body ? JSON.stringify(opts.body) : undefined
    }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) {
      if (!r.ok) throw new Error((bn() ? (j.error_bn || j.error) : j.error) || T('অনুরোধ সফল হয়নি', 'Request failed'));
      return j; }); });
  }
  function shell(inner) { root().innerHTML = '<main class="v14-wrap">' + inner + '</main>'; window.scrollTo(0, 0); }
  function head(title, desc) {
    return '<div class="v14-head"><h1>' + ic('zap', 25) + esc(title) +
      ' <span class="v14-badge">v14</span></h1>' +
      (desc ? '<p class="v14-muted">' + esc(desc) + '</p>' : '') + '</div>';
  }
  var val = function (id) { var e = document.getElementById(id); return e ? e.value.trim() : ''; };
  var numVal = function (id) { return Number(val(id)) || 0; };

  /* ---------- 3. screenshot OCR (client-side) ---------- */
  var tessLoading = null;
  function loadTesseract() {
    if (window.Tesseract) return Promise.resolve(window.Tesseract);
    if (tessLoading) return tessLoading;
    tessLoading = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
      s.onload = function () { window.Tesseract ? resolve(window.Tesseract) : reject(new Error('OCR engine unavailable')); };
      s.onerror = function () { tessLoading = null; reject(new Error('OCR engine could not load (network/CDN). Enter TrxID manually.')); };
      document.head.appendChild(s);
    });
    return tessLoading;
  }
  function parseOcrText(text) {
    var t = String(text || '');
    var trx = '';
    var m = t.match(/(?:Trx\s*ID|Txn\s*ID|Transaction\s*ID|TrxId)\s*[:\-]?\s*([A-Z0-9]{6,20})/i);
    if (m) trx = m[1].toUpperCase();
    if (!trx) { var m2 = t.match(/\b([A-Z]{2}[A-Z0-9]{8})\b/); if (m2) trx = m2[1].toUpperCase(); }
    var amount = 0;
    var am = t.match(/(?:Tk|BDT|৳|Amount|পরিমাণ)\s*[:\-]?\s*([0-9][0-9,]*\.?[0-9]{0,2})/i);
    if (am) amount = Number(am[1].replace(/,/g, '')) || 0;
    var sender = '';
    var sm = t.match(/(?:01[3-9]\d{8}|\+?8801[3-9]\d{8})/);
    if (sm) sender = sm[0].replace(/\D/g, '').slice(-11);
    return { trx: trx, amount: amount, sender: sender };
  }
  function runOcr(file, onProgress) {
    return loadTesseract().then(function (Tess) {
      return Tess.recognize(file, 'eng', { logger: function (x) {
        if (onProgress && x && x.status === 'recognizing text')
          onProgress(Math.round((x.progress || 0) * 100)); } });
    }).then(function (r) {
      var text = (r && r.data && r.data.text) || '';
      return { text: text, fields: parseOcrText(text),
        confidence: r && r.data ? Math.round(r.data.confidence || 0) : 0 };
    });
  }
  /* Inject an OCR button next to checkout TrxID inputs when present. */
  function injectCheckoutOcr() {
    if (!/^#\/(c|checkout|pay)\//.test(location.hash || '')) return;
    var inputs = root().querySelectorAll('input');
    var trxInput = null, senderInput = null;
    inputs.forEach(function (i) {
      var ph = (i.placeholder || '') + ' ' + (i.name || '') + ' ' + (i.id || '');
      if (/trx|transaction/i.test(ph)) trxInput = i;
      if (/sender|mobile|number you/i.test(ph) && !senderInput) senderInput = i;
    });
    if (!trxInput || document.getElementById('v14-ocr-btn')) return;
    var wrap = document.createElement('div');
    wrap.className = 'v14-actions';
    wrap.innerHTML = '<label class="v14-btn ghost small" style="cursor:pointer">' + ic('camera', 15) +
      T('স্ক্রিনশট থেকে TrxID পড়ুন', 'Read TrxID from screenshot') +
      '<input id="v14-ocr-file" type="file" accept="image/*" hidden></label>' +
      '<span class="v14-muted" id="v14-ocr-status" style="font-size:12px">' +
      T('ছবি আপনার ফোনেই থাকে, আপলোড হয় না। পড়া ভুল হতে পারে — মিলিয়ে নিন।',
        'Image stays on your device, never uploaded. OCR can misread — please check.') + '</span>';
    wrap.id = 'v14-ocr-btn';
    trxInput.parentNode.insertBefore(wrap, trxInput.nextSibling);
    document.getElementById('v14-ocr-file').onchange = function (ev) {
      var f = ev.target.files && ev.target.files[0]; if (!f) return;
      var st = document.getElementById('v14-ocr-status');
      st.textContent = T('পড়া হচ্ছে…', 'Reading…');
      runOcr(f, function (p) { st.textContent = T('পড়া হচ্ছে… ', 'Reading… ') + bnNum(p) + '%'; })
        .then(function (r) {
          if (r.fields.trx) { trxInput.value = r.fields.trx;
            trxInput.dispatchEvent(new Event('input', { bubbles: true })); }
          if (r.fields.sender && senderInput && !senderInput.value) {
            senderInput.value = r.fields.sender;
            senderInput.dispatchEvent(new Event('input', { bubbles: true })); }
          st.textContent = r.fields.trx
            ? T('TrxID বসানো হয়েছে — জমা দেওয়ার আগে মিলিয়ে নিন।', 'TrxID filled — check it before submitting.')
            : T('TrxID পাওয়া যায়নি — হাতে লিখুন।', 'No TrxID found — type it manually.');
        }).catch(function (e) { st.textContent = e.message; });
    };
  }

  function hubPage() {
    if (!localStorage.getItem('tok')) { location.hash = '#/login'; return; }
    var my = ++seq;
    shell(head(T('v14 নতুন ফিচার', 'New in v14'), T('লোড হচ্ছে…', 'Loading…')));
    api('/api/v14/overview').then(function (d) {
      if (my !== seq) return;
      var rot = d.rotation || {}, rs = rot.settings || {}, cod = d.cod || {};
      var rotHtml = '<section class="v14-card"><h2>' + ic('refresh', 19) + T('স্মার্ট নম্বর রোটেশন', 'Smart number rotation') + '</h2>' +
        '<p class="v14-muted">' + T('একটি মেথডে একাধিক নম্বর থাকলে লিমিট পূর্ণ হওয়ার আগেই কম-ব্যবহৃত নম্বরে পেমেন্ট যাবে — গ্রাহক বুঝবে না।', 'With multiple numbers per method, payments go to the least-used number before any limit fills — customers notice nothing.') + '</p>' +
        '<label class="v14-check"><input type="checkbox" id="v14-rot-on"' + (rs.enabled ? ' checked' : '') + '> ' + T('রোটেশন চালু', 'Rotation on') + '</label>' +
        '<label class="v14-field"><span>' + T('কৌশল', 'Strategy') + '</span><select id="v14-rot-strategy">' +
        '<option value="least-used"' + (rs.strategy !== 'round-robin' ? ' selected' : '') + '>' + T('কম ব্যবহৃত নম্বর আগে', 'Least-used first') + '</option>' +
        '<option value="round-robin"' + (rs.strategy === 'round-robin' ? ' selected' : '') + '>' + T('পালাক্রমে (round-robin)', 'Round-robin') + '</option></select></label>' +
        '<label class="v14-field"><span>' + T('লিমিটের কত % হলে নম্বর এড়াবেন', 'Skip number at limit %') + '</span><input id="v14-rot-soft" type="number" min="50" max="100" value="' + esc(rs.softPercent || 90) + '"></label>' +
        '<button class="v14-btn" id="v14-rot-save">' + ic('check', 16) + T('সেভ করুন', 'Save') + '</button>' +
        ((rot.methods || []).length ? rot.methods.map(function (m) {
          return '<div class="v14-row"><span><b>' + esc(m.name) + '</b>' +
            m.numbers.map(function (n) { return '<br><span class="v14-muted v14-num">' + esc(n.number) + ' · ' +
              T('আজ', 'today') + ' ' + bnNum(n.dayPercent) + '% · ' + T('মাস', 'month') + ' ' + bnNum(n.monthPercent) + '%' +
              (n.number === m.selectedNumber ? ' · <b>' + T('পরবর্তী', 'next') + '</b>' : '') + '</span>'; }).join('') +
            '</span></div>'; }).join('')
          : '<p class="v14-muted">' + T('মেথডে নম্বর সেট করুন (কমা দিয়ে একাধিক নম্বর দেওয়া যায়)।', 'Set numbers on a method (comma-separate multiple numbers).') + '</p>') + '</section>';
      var shieldHtml = '<section class="v14-card"><h2>' + ic('shield', 19) + T('ভুয়া TrxID শিল্ড', 'Fake TrxID shield') + '</h2>' +
        '<p class="v14-muted">' + T('একটি TrxID একবারই ব্যবহার করা যাবে। একই TrxID দিয়ে দ্বিতীয় পেমেন্ট জমা দিলে সার্ভার আটকে দেবে।', 'One TrxID, one payment. Submitting the same TrxID on a second payment is blocked by the server.') + '</p>' +
        '<label class="v14-field"><span>TrxID</span><input id="v14-shield-trx" placeholder="e.g. 9HX7K2ABCD"></label>' +
        '<button class="v14-btn ghost" id="v14-shield-check">' + T('আগে ব্যবহার হয়েছে কিনা দেখুন', 'Check if already used') + '</button>' +
        '<p class="v14-muted" id="v14-shield-out"></p></section>';
      var ocrHtml = '<section class="v14-card"><h2>' + ic('camera', 19) + T('স্ক্রিনশট থেকে TrxID (OCR)', 'TrxID from screenshot (OCR)') + '</h2>' +
        '<p class="v14-muted">' + T('গ্রাহক চেকআউটে পেমেন্ট স্ক্রিনশট দিলে TrxID/নম্বর অটো বসবে। ছবি ব্রাউজারেই পড়া হয়, সার্ভারে আপলোড হয় না। OCR ভুল পড়তে পারে, তাই নিশ্চিতকরণ আগের মতোই SMS মিলেই হবে।', 'Customers can drop a payment screenshot at checkout to auto-fill TrxID/number. The image is read in the browser, never uploaded. OCR can misread, so confirmation still needs the normal SMS match.') + '</p>' +
        '<label class="v14-btn ghost" style="cursor:pointer">' + ic('camera', 15) + T('এখানে টেস্ট করুন', 'Test it here') +
        '<input id="v14-ocr-test" type="file" accept="image/*" hidden></label>' +
        '<div class="v14-ocr-out" id="v14-ocr-out" style="margin-top:10px">' + T('স্ক্রিনশট বাছুন…', 'Choose a screenshot…') + '</div></section>';
      var codHtml = '<section class="v14-card"><h2>' + ic('tag', 19) + T('COD থেকে prepaid ছাড়', 'COD to prepaid discount') + '</h2>' +
        '<p class="v14-muted">' + T('আগে পেমেন্ট করলে ছাড় — COD অর্ডার prepaid-এ বদলান।', 'Discount for paying in advance — turn COD orders into prepaid.') + '</p>' +
        '<label class="v14-check"><input type="checkbox" id="v14-cod-on"' + (cod.enabled ? ' checked' : '') + '> ' + T('চালু', 'Enabled') + '</label>' +
        '<label class="v14-field"><span>' + T('ছাড় %', 'Discount %') + '</span><input id="v14-cod-pct" type="number" min="0" max="50" value="' + esc(cod.percent || 0) + '"></label>' +
        '<label class="v14-field"><span>' + T('ডেলিভারি চার্জ ৳', 'Delivery charge ৳') + '</span><input id="v14-cod-del" type="number" min="0" value="' + esc(cod.deliveryCharge || 0) + '"></label>' +
        '<label class="v14-field"><span>' + T('কত টাকার উপরে ডেলিভারি ফ্রি (0 = নেই)', 'Free delivery above ৳ (0 = off)') + '</span><input id="v14-cod-free" type="number" min="0" value="' + esc(cod.freeDeliveryAbove || 0) + '"></label>' +
        '<button class="v14-btn" id="v14-cod-save">' + ic('check', 16) + T('সেভ করুন', 'Save') + '</button>' +
        '<label class="v14-field"><span>' + T('পণ্যের দাম ৳', 'Product amount ৳') + '</span><input id="v14-cod-amt" type="number" min="0"></label>' +
        '<label class="v14-field"><span>' + T('গ্রাহকের মোবাইল (ঐচ্ছিক)', 'Customer mobile (optional)') + '</span><input id="v14-cod-phone" inputmode="tel"></label>' +
        '<div class="v14-actions"><button class="v14-btn ghost" id="v14-cod-quote">' + T('হিসাব দেখুন', 'See quote') + '</button>' +
        '<button class="v14-btn" id="v14-cod-link">' + T('ছাড়ের লিংক বানান', 'Create discount link') + '</button></div>' +
        '<div id="v14-cod-out"></div></section>';
      var abHtml = '<section class="v14-card"><h2>' + ic('bell', 19) + T('অসম্পূর্ণ চেকআউট রিমাইন্ডার', 'Abandoned checkout recovery') + '</h2>' +
        '<p class="v14-muted">' + T('পেমেন্ট না করে চলে যাওয়া গ্রাহককে WhatsApp লিংকে (আপনি ট্যাপ করে পাঠাবেন) বা ইমেইলে রিমাইন্ডার পাঠান। WhatsApp অটো-সেন্ড হয় না।', 'Remind customers who left without paying via a WhatsApp link (you tap send) or email. No WhatsApp auto-send.') +
        (d.emailConfigured ? '' : ' ' + T('ইমেইল প্রদানকারী এখনো সেট নেই।', 'Email provider is not configured yet.')) + '</p>' +
        ((d.abandoned || []).length ? d.abandoned.slice(0, 15).map(function (a) {
          return '<div class="v14-row"><span><b>' + tk(a.amount) + '</b> · ' + esc(a.ref) + ' · ' + esc(a.status) +
            '<br><span class="v14-muted">' + esc(a.customerName || '') + ' ' + esc(a.customerPhone || a.customerEmail || '') +
            (a.remindCount ? ' · ' + T('রিমাইন্ডার', 'reminded') + ' ' + bnNum(a.remindCount) + 'x' : '') + '</span></span>' +
            '<span class="v14-actions" style="margin:0">' +
            (a.waLink ? '<a class="v14-btn small green" target="_blank" rel="noopener" href="' + esc(a.waLink) + '" data-remind="' + esc(a.ref) + '">WhatsApp</a>' : '') +
            (a.canEmail ? '<button class="v14-btn small ghost" data-remind-email="' + esc(a.ref) + '">' + T('ইমেইল', 'Email') + '</button>' : '') +
            '</span></div>'; }).join('')
          : '<p class="v14-muted">' + T('অসম্পূর্ণ চেকআউট নেই।', 'No abandoned checkouts.') + '</p>') + '</section>';
      var repHtml = '<section class="v14-card"><h2>' + ic('repeat', 19) + T('এক ক্লিকে আবার পেমেন্ট', 'One-click repeat payment') + '</h2>' +
        '<p class="v14-muted">' + T('পুরনো গ্রাহকের পরিশোধিত পেমেন্ট থেকে একই পরিমাণের নতুন লিংক।', 'New link with the same amount from a returning customer\u2019s paid payment.') + '</p>' +
        ((d.repeatable || []).length ? d.repeatable.slice(0, 15).map(function (p) {
          return '<div class="v14-row"><span><b>' + tk(p.amount) + '</b> · ' + esc(p.customerName || p.ref) +
            '<br><span class="v14-muted">' + esc(p.note || '') + ' ' + esc(p.customerPhone || '') + '</span></span>' +
            '<button class="v14-btn small" data-repeat="' + esc(p.ref) + '">' + T('আবার লিংক', 'Repeat link') + '</button></div>'; }).join('')
          : '<p class="v14-muted">' + T('পরিশোধিত পেমেন্ট নেই।', 'No paid payments yet.') + '</p>') +
        '<div id="v14-repeat-out"></div></section>';
      var pf = (d.profitPresets && d.profitPresets[0] && d.profitPresets[0].input) || {};
      var profitHtml = '<section class="v14-card"><h2>' + ic('calculator', 19) + T('লাভের হিসাব', 'Profit calculator') + '</h2>' +
        '<label class="v14-field"><span>' + T('বিক্রির দাম ৳', 'Sell price ৳') + '</span><input id="v14-pf-sell" type="number" min="0" value="' + esc(pf.sellPrice || '') + '"></label>' +
        '<label class="v14-field"><span>' + T('পণ্যের খরচ ৳', 'Product cost ৳') + '</span><input id="v14-pf-cost" type="number" min="0" value="' + esc(pf.productCost || '') + '"></label>' +
        '<label class="v14-field"><span>' + T('ডেলিভারি খরচ ৳', 'Delivery cost ৳') + '</span><input id="v14-pf-del" type="number" min="0" value="' + esc(pf.deliveryCost || '') + '"></label>' +
        '<label class="v14-field"><span>' + T('প্যাকেজিং ৳', 'Packaging ৳') + '</span><input id="v14-pf-pack" type="number" min="0" value="' + esc(pf.packagingCost || '') + '"></label>' +
        '<label class="v14-field"><span>' + T('অন্য খরচ ৳', 'Other cost ৳') + '</span><input id="v14-pf-other" type="number" min="0" value="' + esc(pf.otherCost || '') + '"></label>' +
        '<label class="v14-field"><span>' + T('পেমেন্ট ফি %', 'Payment fee %') + '</span><input id="v14-pf-fee" type="number" min="0" max="50" value="' + esc(pf.feePercent || 0) + '"></label>' +
        '<label class="v14-field"><span>' + T('রিটার্ন %', 'Return %') + '</span><input id="v14-pf-ret" type="number" min="0" max="100" value="' + esc(pf.returnPercent || 0) + '"></label>' +
        '<label class="v14-field"><span>' + T('অর্ডার সংখ্যা', 'Orders') + '</span><input id="v14-pf-qty" type="number" min="1" value="' + esc(pf.quantity || 1) + '"></label>' +
        '<div class="v14-actions"><button class="v14-btn" id="v14-pf-calc">' + T('হিসাব করুন', 'Calculate') + '</button>' +
        '<button class="v14-btn ghost" id="v14-pf-save">' + T('প্রিসেট সেভ', 'Save preset') + '</button></div>' +
        '<div id="v14-pf-out"></div></section>';
      shell(head(T('v14 নতুন ফিচার', 'New in v14'),
        T('স্মার্ট রোটেশন · TrxID শিল্ড · স্ক্রিনশট OCR · COD ছাড় · রিমাইন্ডার · রিপিট পেমেন্ট · লাভের হিসাব',
          'Smart rotation · TrxID shield · screenshot OCR · COD discount · recovery · repeat · profit')) +
        '<div class="v14-grid">' + rotHtml + shieldHtml + ocrHtml + codHtml + abHtml + repHtml + profitHtml + '</div>');

      document.getElementById('v14-rot-save').onclick = function () {
        api('/api/v14/rotation', { body: { enabled: document.getElementById('v14-rot-on').checked,
          strategy: val('v14-rot-strategy'), softPercent: numVal('v14-rot-soft') } })
          .then(function () { toast(T('রোটেশন সেভ হয়েছে', 'Rotation saved')); hubPage(); })
          .catch(function (e) { toast(e.message); }); };
      document.getElementById('v14-shield-check').onclick = function () {
        api('/api/v14/trx-check', { body: { trx: val('v14-shield-trx') } }).then(function (r) {
          document.getElementById('v14-shield-out').textContent = r.duplicate
            ? T('এই TrxID আগে ব্যবহার হয়েছে — নতুন পেমেন্টে চলবে না।', 'Already used — it will be blocked on a new payment.')
            : T('এই TrxID এখনো ব্যবহার হয়নি।', 'Not used yet.');
        }).catch(function (e) { toast(e.message); }); };
      document.getElementById('v14-ocr-test').onchange = function (ev) {
        var f = ev.target.files && ev.target.files[0]; if (!f) return;
        var out = document.getElementById('v14-ocr-out');
        out.textContent = T('পড়া হচ্ছে…', 'Reading…');
        runOcr(f, function (p) { out.textContent = T('পড়া হচ্ছে… ', 'Reading… ') + bnNum(p) + '%'; })
          .then(function (r) {
            out.textContent = 'TrxID: ' + (r.fields.trx || T('পাওয়া যায়নি', 'not found')) +
              '\n' + T('পরিমাণ', 'Amount') + ': ' + (r.fields.amount ? tk(r.fields.amount) : '-') +
              '\n' + T('নম্বর', 'Sender') + ': ' + (r.fields.sender || '-') +
              '\n' + T('আস্থা', 'Confidence') + ': ' + bnNum(r.confidence) + '%\n---\n' + r.text.slice(0, 600);
          }).catch(function (e) { out.textContent = e.message; }); };
      var codBody = function () { return { enabled: document.getElementById('v14-cod-on').checked,
        percent: numVal('v14-cod-pct'), deliveryCharge: numVal('v14-cod-del'),
        freeDeliveryAbove: numVal('v14-cod-free') }; };
      document.getElementById('v14-cod-save').onclick = function () {
        api('/api/v14/cod', { body: codBody() })
          .then(function () { toast(T('COD ছাড় সেভ হয়েছে', 'COD discount saved')); })
          .catch(function (e) { toast(e.message); }); };
      var showQuote = function (q, link) {
        document.getElementById('v14-cod-out').innerHTML = '<div class="v14-result">' +
          T('COD মোট', 'COD total') + ' ' + tk(q.codTotal) + ' → ' + T('prepaid', 'prepaid') + ' <b>' + tk(q.prepaidTotal) + '</b>' +
          ' (' + T('সাশ্রয়', 'save') + ' ' + tk(q.save) + ')' +
          (link ? '<br><a href="' + esc(link) + '" target="_blank" rel="noopener">' + esc(link) + '</a>' : '') + '</div>'; };
      document.getElementById('v14-cod-quote').onclick = function () {
        api('/api/v14/cod', { body: codBody() }).then(function () {
          return api('/api/v14/cod-quote', { body: { productAmount: numVal('v14-cod-amt') } });
        }).then(function (r) { showQuote(r.quote); }).catch(function (e) { toast(e.message); }); };
      document.getElementById('v14-cod-link').onclick = function () {
        api('/api/v14/cod', { body: codBody() }).then(function () {
          return api('/api/v14/cod-link', { body: { productAmount: numVal('v14-cod-amt'),
            customerPhone: val('v14-cod-phone') } });
        }).then(function (r) { showQuote(r.quote, r.link); toast(T('লিংক তৈরি হয়েছে', 'Link created')); })
          .catch(function (e) { toast(e.message); }); };
      root().querySelectorAll('[data-remind]').forEach(function (a) { a.onclick = function () {
        api('/api/v14/abandoned-remind', { body: { ref: a.dataset.remind, channel: 'whatsapp' } })
          .catch(function () {}); }; });
      root().querySelectorAll('[data-remind-email]').forEach(function (b) { b.onclick = function () {
        api('/api/v14/abandoned-remind', { body: { ref: b.dataset.remindEmail, channel: 'email' } })
          .then(function (r) { toast(r.emailNote || T('হয়ে গেছে', 'Done')); hubPage(); })
          .catch(function (e) { toast(e.message); }); }; });
      root().querySelectorAll('[data-repeat]').forEach(function (b) { b.onclick = function () {
        api('/api/v14/repeat', { body: { ref: b.dataset.repeat } }).then(function (r) {
          document.getElementById('v14-repeat-out').innerHTML = '<div class="v14-result">' +
            tk(r.amount) + ' · <a href="' + esc(r.link) + '" target="_blank" rel="noopener">' + esc(r.link) + '</a>' +
            (r.waLink ? '<br><a class="v14-btn small green" target="_blank" rel="noopener" href="' + esc(r.waLink) + '">WhatsApp</a>' : '') + '</div>';
        }).catch(function (e) { toast(e.message); }); }; });
      var pfBody = function () { return { sellPrice: numVal('v14-pf-sell'), productCost: numVal('v14-pf-cost'),
        deliveryCost: numVal('v14-pf-del'), packagingCost: numVal('v14-pf-pack'),
        otherCost: numVal('v14-pf-other'), feePercent: numVal('v14-pf-fee'),
        returnPercent: numVal('v14-pf-ret'), quantity: numVal('v14-pf-qty') || 1 }; };
      var showProfit = function (r) {
        document.getElementById('v14-pf-out').innerHTML = '<div class="v14-result">' +
          T('প্রতি অর্ডারে লাভ', 'Profit per order') + ': <b>' + tk(r.perOrderProfit) + '</b> (' + bnNum(r.marginPercent) + '%)<br>' +
          T('মোট লাভ', 'Total profit') + ' (' + bnNum(r.quantity) + ' ' + T('অর্ডার', 'orders') + '): <b>' + tk(r.totalProfit) + '</b><br>' +
          T('ব্রেক-ইভেন দাম', 'Break-even price') + ': ' + tk(r.breakEvenPrice) + ' · ' +
          T('২০% মার্জিনে দাম', 'Price for 20% margin') + ': ' + tk(r.suggestedPrice20) + ' · ' +
          T('৩০% মার্জিনে', '30% margin') + ': ' + tk(r.suggestedPrice30) + '</div>'; };
      document.getElementById('v14-pf-calc').onclick = function () {
        api('/api/v14/profit', { body: pfBody() }).then(function (r) { showProfit(r.result); })
          .catch(function (e) { toast(e.message); }); };
      document.getElementById('v14-pf-save').onclick = function () {
        var b = pfBody(); b.name = T('আমার হিসাব', 'My preset');
        api('/api/v14/profit-preset', { body: b }).then(function (r) {
          showProfit(r.presets[0].result); toast(T('প্রিসেট সেভ হয়েছে', 'Preset saved')); })
          .catch(function (e) { toast(e.message); }); };
    }).catch(function (e) {
      if (my !== seq) return;
      shell(head(T('v14 নতুন ফিচার', 'New in v14')) + '<div class="v14-card"><p class="v14-err">' + esc(e.message) + '</p></div>');
    });
  }

  function injectMenu() {
    var nav = document.querySelector('.menu-items');
    if (!nav || document.getElementById('v14-nav')) return;
    if (/^#\/dashboard/.test(location.hash) && localStorage.getItem('tok')) {
      var a = document.createElement('a');
      a.id = 'v14-nav'; a.href = '#/v14'; a.className = 'menu-item';
      a.innerHTML = ic('zap', 17) + '<span>' + T('v14 নতুন', 'New v14') + '</span>';
      nav.appendChild(a);
    }
  }
  function route() {
    var h = (location.hash || '').replace(/^#\//, '');
    if (h.split('?')[0].split('/')[0] === 'v14') return hubPage();
    seq++;
    setTimeout(function () { injectMenu(); injectCheckoutOcr(); }, 350);
  }
  window.addEventListener('hashchange', route);
  if (window.MutationObserver) {
    var busy = false;
    new MutationObserver(function () {
      if (busy) return; busy = true;
      setTimeout(function () { busy = false; injectMenu(); injectCheckoutOcr(); }, 200);
    }).observe(document.documentElement, { childList: true, subtree: true });
  }
  setInterval(injectMenu, 1500);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', route);
  else route();
})();
