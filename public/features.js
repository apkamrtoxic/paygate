/* Kryo Pay features20 — command palette, theme preview, QR poster, export center,
   notify prefs, loyalty, recurring, analytics, auto-language, limit bars, admin tools.
   Loaded after app.js; own hash routes #/features and #/admin-features. */
(function () {
  'use strict';
  var API = (window.PG_API || '').replace(/\/$/, '');
  var bn = function () { return (localStorage.getItem('lang') || 'bn') !== 'en'; };
  var T = function (b, e) { return bn() ? b : e; };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var tk = function (n) { return '৳' + Number(n || 0).toLocaleString('en-IN'); };
  var token = function (admin) { return localStorage.getItem(admin ? 'atok' : 'tok') || ''; };
  function api(path, opts, admin) {
    opts = opts || {};
    return fetch(API + path, { method: opts.method || 'GET',
      headers: Object.assign({ 'Content-Type': 'application/json' },
        token(admin) ? { Authorization: 'Bearer ' + token(admin) } : {}),
      body: opts.body ? JSON.stringify(opts.body) : undefined })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) throw new Error((bn() ? j.error_bn : j.error) || j.error || ('HTTP ' + r.status)); return j; }); });
  }
  function toast(msg, bad) {
    var d = document.createElement('div'); d.className = 'fx-toast' + (bad ? ' bad' : ''); d.textContent = msg;
    document.body.appendChild(d); setTimeout(function () { d.classList.add('show'); }, 10);
    setTimeout(function () { d.remove(); }, 3600);
  }

  /* ---------- auto language checkout ---------- */
  try {
    if (!localStorage.getItem('lang')) {
      var tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
      var lang = (navigator.language || '').toLowerCase();
      localStorage.setItem('lang', (tz === 'Asia/Dhaka' || lang.indexOf('bn') === 0) ? 'bn' : 'en');
    }
  } catch (e) {}

  /* ---------- analytics beacon on pay/shop/invoice pages ---------- */
  function beacon() {
    var h = location.hash || '';
    var page = /#\/c\//.test(h) ? 'checkout' : /#\/shop/.test(h) ? 'shop' : /#\/invoice/.test(h) ? 'invoice' : /#\/recurring\//.test(h) ? 'recurring' : '';
    if (!page) return;
    var ref = (h.split('/')[2] || '').split('?')[0];
    if (!ref) return;
    fetch(API + '/api/track', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ref: decodeURIComponent(ref), page: page, event: 'view' }) }).catch(function () {});
  }

  /* ---------- command palette (Ctrl+K) ---------- */
  var COMMANDS = [
    ['ড্যাশবোর্ড', 'Dashboard', '#/dashboard'], ['নতুন পেমেন্ট', 'New payment', '#/dashboard/new'],
    ['পেমেন্ট লিংক', 'Payment links', '#/dashboard/links'], ['ইনভয়েস', 'Invoices', '#/dashboard/invoices'],
    ['সেটিংস / ওয়ালেট নম্বর', 'Settings / wallet numbers', '#/dashboard/settings'],
    ['বিলিং / প্ল্যান', 'Billing / plan', '#/dashboard/billing'], ['API ও ওয়েবহুক', 'API & webhook', '#/dashboard/api'],
    ['SMS ডিভাইস', 'SMS devices', '#/dashboard/device'], ['কুপন', 'Coupons', '#/dashboard/coupons'],
    ['কাস্টমার', 'Customers', '#/dashboard/customers'], ['স্টোর', 'Stores', '#/dashboard/stores'],
    ['ই-স্টোর', 'E-store', '#/dashboard/shop'], ['রেফারেল', 'Referral', '#/dashboard/billing'],
    ['সাপোর্ট টিকিট', 'Support tickets', '#/dashboard/tickets'], ['টিউটোরিয়াল', 'Tutorials', '#/dashboard/tutorials'],
    ['ফিচার সেন্টার (লিমিট, লয়্যালটি, রিকারিং…)', 'Feature center (limits, loyalty, recurring…)', '#/features'],
    ['ডকস', 'Docs', 'docs.html'], ['হোম', 'Home', 'index.html'],
  ];
  function openPalette() {
    if (document.querySelector('.fx-palette')) return;
    var wrap = document.createElement('div'); wrap.className = 'fx-palette';
    wrap.innerHTML = '<div class="fx-palette-box"><input type="text" placeholder="' +
      T('খুঁজুন… (Esc বন্ধ)', 'Search… (Esc to close)') + '"><div class="fx-palette-list"></div></div>';
    document.body.appendChild(wrap);
    var input = wrap.querySelector('input'), list = wrap.querySelector('.fx-palette-list'), sel = 0, items = [];
    function render() {
      var q = input.value.trim().toLowerCase();
      items = COMMANDS.filter(function (c) { return !q || c[0].toLowerCase().indexOf(q) > -1 || c[1].toLowerCase().indexOf(q) > -1; });
      sel = Math.min(sel, Math.max(0, items.length - 1));
      list.innerHTML = items.map(function (c, i) {
        return '<button class="fx-palette-item' + (i === sel ? ' sel' : '') + '" data-i="' + i + '">' + esc(T(c[0], c[1])) + '</button>';
      }).join('') || '<div class="fx-empty">' + T('কিছু পাওয়া যায়নি', 'Nothing found') + '</div>';
      list.querySelectorAll('.fx-palette-item').forEach(function (b) {
        b.onclick = function () { go(items[Number(b.dataset.i)]); };
      });
    }
    function go(c) { if (!c) return; close(); if (/\.html$/.test(c[2])) location.href = c[2]; else location.hash = c[2]; }
    function close() { wrap.remove(); document.removeEventListener('keydown', key); }
    function key(e) {
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowDown') { e.preventDefault(); sel++; render(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); render(); }
      else if (e.key === 'Enter') go(items[sel]);
    }
    input.oninput = function () { sel = 0; render(); };
    wrap.onclick = function (e) { if (e.target === wrap) close(); };
    document.addEventListener('keydown', key);
    render(); input.focus();
  }
  /* Ctrl+K palette already provided by app.js; this palette opens from Feature Center button */

  /* ---------- shared page shell ---------- */
  function shell(titleBn, titleEn, inner) {
    return '<div class="fx-page"><div class="fx-head"><a class="fx-back" href="#/dashboard">' + (window.svgIcon ? svgIcon('back', 16) : '') + ' ' + T('ড্যাশবোর্ড', 'Dashboard') +
      '</a><h1>' + T(titleBn, titleEn) + '</h1><button class="fx-btn ghost" id="fxPaletteBtn">Ctrl+K ' + T('কমান্ড', 'Command') + '</button></div>' + inner + '</div>';
  }
  function bar(pct, label) {
    var p = Math.min(100, Math.max(0, pct || 0));
    var cls = p >= 100 ? 'full' : p >= 80 ? 'warn' : '';
    return '<div class="fx-bar-wrap"><div class="fx-bar ' + cls + '" style="width:' + p + '%"></div></div><small>' + esc(label) + ' · ' + p + '%</small>';
  }
  function card(titleBn, titleEn, body, id) {
    return '<section class="fx-card" ' + (id ? 'id="' + id + '"' : '') + '><h2>' + T(titleBn, titleEn) + '</h2>' + body + '</section>';
  }

  /* ================= user feature center ================= */
  function renderFeatures(root) {
    root.innerHTML = shell('ফিচার সেন্টার', 'Feature Center', '<div class="fx-grid" id="fxGrid"><p class="fx-empty">' + T('লোড হচ্ছে…', 'Loading…') + '</p></div>');
    document.getElementById('fxPaletteBtn').onclick = openPalette;
    var grid = document.getElementById('fxGrid');
    Promise.all([
      api('/api/fx/limits').catch(function () { return { rows: [] }; }),
      api('/api/fx/notify-prefs').catch(function () { return { prefs: {} }; }),
      api('/api/fx/loyalty').catch(function () { return { customers: [] }; }),
      api('/api/fx/recurring').catch(function () { return { recurring: [] }; }),
      api('/api/fx/analytics').catch(function () { return null; }),
      api('/api/me').catch(function () { return {}; }),
    ]).then(function (res) {
      var lim = res[0], prefs = res[1].prefs || {}, loy = res[2], rec = res[3].recurring || [], ana = res[4], me = res[5];
      var shopUrl = (me.shop && me.shop.slug) ? (/vercel\.app$/i.test(location.hostname) ? 'https://kryopay.kesug.com/app.html' : location.origin + location.pathname) + '#/shop/' + me.shop.slug : ((me.settings && me.settings.paymentLink) || (/vercel\.app$/i.test(location.hostname) ? 'https://kryopay.kesug.com/app.html' : location.origin + location.pathname));
      var html = '';

      /* limits */
      html += card('ওয়ালেট গ্রহণ সীমা', 'Wallet receive limits',
        (lim.rows.length ? lim.rows.map(function (r) {
          return '<div class="fx-limit"><div class="fx-limit-head"><b>' + esc(r.name) + '</b><span class="fx-chip">' + esc(r.type) + '</span>' +
            (r.atLimit ? '<span class="fx-chip danger">' + T('সীমা পূর্ণ — বন্ধ', 'Limit full — disabled') + '</span>' :
             r.warn ? '<span class="fx-chip warn">' + T('সীমার কাছাকাছি', 'Near limit') + '</span>' : '') + '</div>' +
            '<div>' + T('আজ', 'Today') + ': ' + tk(r.receivedToday) + (r.limits.perDay ? ' / ' + tk(r.limits.perDay) : ' (' + T('সীমাহীন', 'unlimited') + ')') + bar(r.pctDay, T('দৈনিক', 'Daily')) + '</div>' +
            '<div>' + T('এই মাস', 'This month') + ': ' + tk(r.receivedMonth) + (r.limits.perMonth ? ' / ' + tk(r.limits.perMonth) : ' (' + T('সীমাহীন', 'unlimited') + ')') + bar(r.pctMonth, T('মাসিক', 'Monthly')) + '</div>' +
            (r.limits.perTxn ? '<small>' + T('প্রতি লেনদেন সর্বোচ্চ', 'Per transaction max') + ' ' + tk(r.limits.perTxn) + '</small>' : '') + '</div>';
        }).join('') : '<p class="fx-empty">' + T('সেটিংসে ওয়ালেট নম্বর বসালে এখানে সীমা দেখাবে।', 'Add wallet numbers in Settings to see limits here.') + '</p>') +
        '<p class="fx-note">' + esc(lim.source || '') + '</p>');

      /* checkout theme live preview */
      html += card('চেকআউট থিম লাইভ প্রিভিউ', 'Checkout theme live preview',
        '<div class="fx-row"><label>' + T('ব্র্যান্ড রঙ', 'Brand colour') + ' <input type="color" id="fxColor" value="' + esc((me.settings && me.settings.brandColor) || '#4f46e5') + '"></label>' +
        '<label>' + T('ডার্ক মোড', 'Dark mode') + ' <input type="checkbox" id="fxDark"></label>' +
        '<button class="fx-btn" id="fxSaveColor">' + T('রঙ সেভ করুন', 'Save colour') + '</button></div>' +
        '<div class="fx-phone" id="fxPhone"><div class="fx-phone-head">' + esc((me.settings && me.settings.businessName) || 'Kryo Pay') + '</div>' +
        '<div class="fx-phone-amt">৳500</div><div class="fx-phone-methods"><span>bKash</span><span>Nagad</span><span>Rocket</span><span>Bangla QR</span></div>' +
        '<button class="fx-phone-pay" disabled aria-hidden="true" tabindex="-1">' + T('পেমেন্ট করুন', 'Pay now') + '</button></div>');

      /* QR poster */
      html += card('QR পোস্টার (প্রিন্ট)', 'QR poster (print)',
        '<p>' + T('দোকানের কাউন্টারে লাগানোর জন্য আপনার পেমেন্ট পেজের QR পোস্টার প্রিন্ট করুন।', 'Print a QR poster of your payment page for your shop counter.') + '</p>' +
        '<div class="fx-row"><input id="fxPosterTitle" value="' + esc((me.settings && me.settings.businessName) || '') + '" placeholder="' + T('দোকানের নাম', 'Shop name') + '">' +
        '<button class="fx-btn" id="fxPosterBtn">' + T('পোস্টার প্রিন্ট', 'Print poster') + '</button></div><div id="fxPoster"></div>');

      /* export center */
      html += card('এক্সপোর্ট সেন্টার', 'Export center',
        ['payments', 'invoices', 'customers', 'loyalty', 'recurring'].map(function (k) {
          return '<div class="fx-row"><span class="fx-grow">' + k + '</span>' +
            '<button class="fx-btn ghost" data-export="' + k + ':csv">CSV</button>' +
            '<button class="fx-btn ghost" data-export="' + k + ':json">JSON</button></div>';
        }).join(''));

      /* notify prefs */
      html += card('নোটিফিকেশন পছন্দ', 'Notification preferences',
        ['telegram', 'whatsapp', 'email', 'inApp'].map(function (k) {
          return '<label class="fx-row"><span class="fx-grow">' + k + '</span><input type="checkbox" data-pref="' + k + '"' + (prefs[k] !== false ? ' checked' : '') + '></label>';
        }).join('') + '<button class="fx-btn" id="fxSavePrefs">' + T('সেভ করুন', 'Save') + '</button>');

      /* loyalty */
      html += card('লয়্যালটি পয়েন্ট', 'Loyalty points',
        '<p>' + T('প্রতি ৳১০০ পেমেন্টে', 'Per ৳100 payment') + ' <b>' + (loy.per100 != null ? loy.per100 : 1) + '</b> ' + T('পয়েন্ট; ১ পয়েন্ট =', 'points; 1 point =') + ' ' + tk(loy.pointValue || 1) + ' ' + T('কুপন ছাড়।', 'coupon discount.') + '</p>' +
        ((loy.customers || []).length ? '<table class="fx-table"><tr><th>' + T('ফোন', 'Phone') + '</th><th>' + T('পয়েন্ট', 'Points') + '</th><th></th></tr>' +
          loy.customers.map(function (c) { return '<tr><td>' + esc(c.phone) + '</td><td>' + c.points + '</td><td><button class="fx-btn ghost" data-redeem="' + esc(c.phone) + '">' + T('কুপন বানান', 'Make coupon') + '</button></td></tr>'; }).join('') + '</table>'
          : '<p class="fx-empty">' + T('এখনো কোনো কাস্টমার পয়েন্ট পায়নি।', 'No customer points yet.') + '</p>'));

      /* recurring */
      html += card('রিকারিং পেমেন্ট লিংক', 'Recurring payment links',
        '<div class="fx-form"><input id="fxRecTitle" placeholder="' + T('শিরোনাম (যেমন: মাসিক ভাড়া)', 'Title (e.g. Monthly rent)') + '">' +
        '<input id="fxRecAmt" type="number" min="1" placeholder="' + T('পরিমাণ ৳', 'Amount ৳') + '">' +
        '<input id="fxRecDays" type="number" min="1" value="30" placeholder="' + T('কত দিন পরপর', 'Every days') + '">' +
        '<input id="fxRecName" placeholder="' + T('কাস্টমারের নাম', 'Customer name') + '">' +
        '<input id="fxRecPhone" placeholder="' + T('কাস্টমারের ফোন', 'Customer phone') + '">' +
        '<button class="fx-btn" id="fxRecAdd">' + T('লিংক বানান', 'Create link') + '</button></div>' +
        (rec.length ? rec.map(function (r) {
          var url = (/vercel\.app$/i.test(location.hostname) ? 'https://kryopay.kesug.com/app.html' : location.origin + location.pathname) + r.link;
          return '<div class="fx-row"><div class="fx-grow"><b>' + esc(r.title) + '</b> · ' + tk(r.amount) + ' / ' + r.everyDays + ' ' + T('দিন', 'days') +
            '<br><small>' + esc(url) + ' · ' + T('পরের তারিখ', 'Next due') + ' ' + (r.nextDue ? new Date(r.nextDue).toLocaleDateString() : '-') + ' · ' + r.cycles + ' ' + T('বার', 'cycles') + '</small></div>' +
            '<button class="fx-btn ghost" data-copy="' + esc(url) + '">' + T('কপি', 'Copy') + '</button>' +
            '<button class="fx-btn ghost danger" data-recdel="' + r.id + '">' + T('মুছুন', 'Delete') + '</button></div>';
        }).join('') : '<p class="fx-empty">' + T('কোনো রিকারিং লিংক নেই।', 'No recurring links yet.') + '</p>'));

      /* analytics */
      if (ana && ana.funnel) {
        var f = ana.funnel;
        html += card('পেমেন্ট পেজ অ্যানালিটিক্স (১৪ দিন)', 'Payment page analytics (14 days)',
          '<div class="fx-stats">' +
          [['তৈরি', 'Created', f.created], ['মাধ্যম বেছেছে', 'Method chosen', f.methodChosen],
           ['জমা দিয়েছে', 'Submitted', f.submitted], ['সফল', 'Paid', f.paid],
           ['কনভার্সন', 'Conversion', f.conversion + '%'], ['সফল পরিমাণ', 'Paid amount', tk(f.paidAmount)]]
            .map(function (s) { return '<div class="fx-stat"><b>' + s[2] + '</b><span>' + T(s[0], s[1]) + '</span></div>'; }).join('') + '</div>' +
          (ana.byMethod.length ? '<table class="fx-table"><tr><th>' + T('মাধ্যম', 'Method') + '</th><th>' + T('চেষ্টা', 'Attempts') + '</th><th>' + T('সফল', 'Paid') + '</th><th>৳</th></tr>' +
            ana.byMethod.map(function (x) { return '<tr><td>' + esc(x.method) + '</td><td>' + x.count + '</td><td>' + x.paid + '</td><td>' + tk(x.amount) + '</td></tr>'; }).join('') + '</table>' : ''));
      }

      /* API playground */
      html += card('API প্লেগ্রাউন্ড', 'API playground',
        '<div class="fx-form"><input id="fxPgAmt" type="number" value="100" min="1"><input id="fxPgNote" placeholder="' + T('নোট', 'Note') + '">' +
        '<button class="fx-btn" id="fxPgCreate">POST /api/payments</button></div>' +
        '<div class="fx-form"><input id="fxPgRef" placeholder="Ref (Pxxxxxx)"><button class="fx-btn ghost" id="fxPgStatus">GET status</button></div>' +
        '<pre class="fx-code" id="fxPgOut">// ' + T('ফলাফল এখানে দেখাবে', 'Result appears here') + '</pre>');

      grid.innerHTML = html;

      /* wire */
      var phone = document.getElementById('fxPhone'), color = document.getElementById('fxColor');
      function paint() { phone.style.setProperty('--fx-brand', color.value); phone.classList.toggle('dark', document.getElementById('fxDark').checked); }
      color.oninput = paint; document.getElementById('fxDark').onchange = paint; paint();
      document.getElementById('fxSaveColor').onclick = function () {
        api('/api/settings', { method: 'POST', body: { brandColor: color.value } })
          .then(function () { toast(T('রঙ সেভ হয়েছে', 'Colour saved')); }).catch(function (e) { toast(e.message, 1); });
      };
      document.getElementById('fxPosterBtn').onclick = function () {
        var title = document.getElementById('fxPosterTitle').value || 'Kryo Pay';
        var qr = API + '/api/d5-public/qr?text=' + encodeURIComponent(shopUrl);
        var w = window.open('', '_blank');
        w.document.write('<html><head><title>' + esc(title) + '</title><style>body{font-family:sans-serif;text-align:center;padding:40px}h1{font-size:42px}p{font-size:20px}img{width:420px;max-width:100%;height:auto}</style></head><body><h1>' + esc(title) + '</h1><p>' + T('স্ক্যান করে পেমেন্ট করুন', 'Scan to pay') + '</p><img src="' + qr + '"><p>' + esc(shopUrl) + '</p><p>Powered by Kryo Pay</p><script>window.onload=function(){window.print()}<\/script></body></html>');
        w.document.close();
      };
      grid.querySelectorAll('[data-export]').forEach(function (b) {
        b.onclick = function () {
          var parts = b.dataset.export.split(':');
          fetch(API + '/api/fx/export?kind=' + parts[0] + '&format=' + parts[1],
            { headers: { Authorization: 'Bearer ' + token() } })
            .then(function (r) { return r.blob(); }).then(function (blob) {
              var a = document.createElement('a'); a.href = URL.createObjectURL(blob);
              a.download = 'kryopay-' + parts[0] + '.' + parts[1]; a.click(); URL.revokeObjectURL(a.href);
            }).catch(function (e) { toast(e.message, 1); });
        };
      });
      document.getElementById('fxSavePrefs').onclick = function () {
        var body = {}; grid.querySelectorAll('[data-pref]').forEach(function (c) { body[c.dataset.pref] = c.checked; });
        api('/api/fx/notify-prefs', { method: 'POST', body: body })
          .then(function () { toast(T('পছন্দ সেভ হয়েছে', 'Preferences saved')); }).catch(function (e) { toast(e.message, 1); });
      };
      grid.querySelectorAll('[data-redeem]').forEach(function (b) {
        b.onclick = function () {
          var pts = prompt(T('কত পয়েন্ট কুপনে বদলাবেন?', 'How many points to convert?'));
          if (!pts) return;
          api('/api/fx/loyalty-redeem', { method: 'POST', body: { phone: b.dataset.redeem, points: Number(pts) } })
            .then(function (r) { toast(T('কুপন', 'Coupon') + ' ' + r.code + ' = ' + tk(r.value)); renderFeatures(root); })
            .catch(function (e) { toast(e.message, 1); });
        };
      });
      document.getElementById('fxRecAdd').onclick = function () {
        api('/api/fx/recurring', { method: 'POST', body: {
          title: document.getElementById('fxRecTitle').value, amount: Number(document.getElementById('fxRecAmt').value),
          everyDays: Number(document.getElementById('fxRecDays').value),
          customerName: document.getElementById('fxRecName').value, customerPhone: document.getElementById('fxRecPhone').value } })
          .then(function () { toast(T('রিকারিং লিংক তৈরি হয়েছে', 'Recurring link created')); renderFeatures(root); })
          .catch(function (e) { toast(e.message, 1); });
      };
      grid.querySelectorAll('[data-recdel]').forEach(function (b) {
        b.onclick = function () { api('/api/fx/recurring-delete', { method: 'POST', body: { id: b.dataset.recdel } })
          .then(function () { renderFeatures(root); }).catch(function (e) { toast(e.message, 1); }); };
      });
      grid.querySelectorAll('[data-copy]').forEach(function (b) {
        b.onclick = function () { navigator.clipboard.writeText(b.dataset.copy); toast(T('কপি হয়েছে', 'Copied')); };
      });
      var out = document.getElementById('fxPgOut');
      document.getElementById('fxPgCreate').onclick = function () {
        api('/api/fx/playground', { method: 'POST', body: { action: 'create',
          amount: Number(document.getElementById('fxPgAmt').value), note: document.getElementById('fxPgNote').value } })
          .then(function (r) { out.textContent = JSON.stringify(r, null, 2); document.getElementById('fxPgRef').value = r.ref; })
          .catch(function (e) { out.textContent = e.message; });
      };
      document.getElementById('fxPgStatus').onclick = function () {
        api('/api/fx/playground', { method: 'POST', body: { action: 'status', ref: document.getElementById('fxPgRef').value } })
          .then(function (r) { out.textContent = JSON.stringify(r, null, 2); })
          .catch(function (e) { out.textContent = e.message; });
      };
    }).catch(function (e) { grid.innerHTML = '<p class="fx-empty">' + esc(e.message) + '</p>'; });
  }

  /* ================= recurring public page ================= */
  function renderRecurring(root, id) {
    root.innerHTML = '<div class="fx-page"><div class="fx-card fx-center"><p>' + T('লোড হচ্ছে…', 'Loading…') + '</p></div></div>';
    api('/api/recurring-pay?id=' + encodeURIComponent(id)).then(function (r) {
      var rec = r.recurring;
      root.innerHTML = '<div class="fx-page"><div class="fx-card fx-center"><h1>' + esc(rec.title) + '</h1>' +
        '<p>' + esc(r.merchant) + '</p><div class="fx-big">' + tk(rec.amount) + '</div>' +
        '<p>' + T('প্রতি', 'Every') + ' ' + rec.everyDays + ' ' + T('দিন পরপর', 'days') + '</p>' +
        '<button class="fx-btn big" id="fxRecPay">' + T('এখন পেমেন্ট করুন', 'Pay now') + '</button></div></div>';
      document.getElementById('fxRecPay').onclick = function () {
        api('/api/recurring-pay', { method: 'POST', body: { id: id } })
          .then(function (x) { location.hash = '#/c/' + x.ref; }).catch(function (e) { toast(e.message, 1); });
      };
    }).catch(function (e) { root.innerHTML = '<div class="fx-page"><div class="fx-card fx-center"><p>' + esc(e.message) + '</p></div></div>'; });
  }

  /* ================= admin feature center ================= */
  function renderAdminFeatures(root) {
    root.innerHTML = '<div class="fx-page"><div class="fx-head"><a class="fx-back" href="#/admin">' + (window.svgIcon ? svgIcon('back', 16) : '') + ' Admin</a><h1>' +
      T('অ্যাডমিন ফিচার সেন্টার', 'Admin Feature Center') + '</h1></div><div class="fx-grid" id="fxAGrid"><p class="fx-empty">' + T('লোড হচ্ছে…', 'Loading…') + '</p></div></div>';
    var grid = document.getElementById('fxAGrid');
    var A = function (p, o) { return api(p, o, true); };
    Promise.all([
      A('/api/fx-admin/limits').catch(function () { return null; }),
      A('/api/fx-admin/health').catch(function () { return null; }),
      A('/api/fx-admin/fraud').catch(function () { return null; }),
      A('/api/fx-admin/flags').catch(function () { return null; }),
      A('/api/fx-admin/forecast').catch(function () { return null; }),
      A('/api/fx-admin/ticket-sla').catch(function () { return null; }),
      A('/api/fx-admin/method-health').catch(function () { return null; }),
      A('/api/fx-admin/heatmap').catch(function () { return null; }),
      A('/api/fx-admin/backups').catch(function () { return null; }),
      A('/api/admin/overview').catch(function () { return null; }),
    ]).then(function (res) {
      var lim = res[0], health = res[1], fraud = res[2], flags = res[3], fc = res[4], sla = res[5],
        mh = res[6], heat = res[7], backups = res[8], ov = res[9];
      if (!lim && !health) { grid.innerHTML = '<p class="fx-empty">' + T('অ্যাডমিন লগইন করুন আগে।', 'Log in as admin first.') + ' <a href="#/admin">Admin</a></p>'; return; }
      var html = '';

      if (health) html += card('সিস্টেম হেলথ', 'System health',
        '<div class="fx-stats">' +
        [['ডাটাবেস', 'Database', health.ok ? 'OK (' + health.dbMs + 'ms)' : 'DOWN'], ['ইউজার', 'Users', health.users],
         ['পেমেন্ট', 'Payments', health.payments], ['অপেক্ষমাণ', 'Pending', health.pending],
         ['আজ সফল', 'Paid today', tk(health.paidToday)], ['খোলা টিকিট', 'Open tickets', health.openTickets],
         ['আটকানো পেমেন্ট', 'Held payments', health.heldPayments],
         ['শেষ ব্যাকআপ', 'Last backup', health.lastAutoBackup ? new Date(health.lastAutoBackup).toLocaleString() : '-']]
          .map(function (s) { return '<div class="fx-stat"><b>' + esc(s[2]) + '</b><span>' + T(s[0], s[1]) + '</span></div>'; }).join('') + '</div>');

      if (lim) {
        var types = ['Personal', 'Merchant', 'Agent', 'Bangla QR'];
        html += card('গ্রহণ সীমা (প্রতি মাধ্যম × ধরন)', 'Receive limits (method × type)',
          '<p class="fx-note">' + esc(lim.source) + '</p>' +
          '<div class="fx-row"><label>' + T('সতর্কতা %', 'Warn at %') + ' <input id="fxWarnAt" type="number" value="' + lim.warnAt + '" min="1" max="100"></label>' +
          '<label>' + T('সীমা প্রয়োগ (ব্লক)', 'Enforce (block)') + ' <input id="fxEnforce" type="checkbox"' + (lim.enforce ? ' checked' : '') + '></label>' +
          '<button class="fx-btn" id="fxSaveLimits">' + T('সীমা সেভ করুন', 'Save limits') + '</button>' +
          '<button class="fx-btn ghost" id="fxResetLimits">' + T('ডিফল্টে ফেরত', 'Reset defaults') + '</button></div>' +
          '<div class="fx-scroll"><table class="fx-table"><tr><th>' + T('মাধ্যম', 'Method') + '</th>' +
          types.map(function (t) { return '<th colspan="3">' + t + '<br><small>txn / day / month</small></th>'; }).join('') + '</tr>' +
          lim.methods.map(function (mm) {
            return '<tr><td><b>' + esc(mm.name) + '</b><br><small>' + esc(mm.key) + '</small></td>' +
              types.map(function (t) {
                var v = ((lim.limits[mm.key] || {})[t]) || { perTxn: 0, perDay: 0, perMonth: 0 };
                return ['perTxn', 'perDay', 'perMonth'].map(function (f) {
                  return '<td><input class="fx-lim" data-k="' + mm.key + '" data-t="' + t + '" data-f="' + f + '" type="number" min="0" value="' + v[f] + '"></td>';
                }).join('');
              }).join('') + '</tr>';
          }).join('') + '</table></div><small>0 = ' + T('সীমাহীন', 'unlimited') + '</small>');
      }

      if (fraud) html += card('ফ্রড রুল ও আটকানো পেমেন্ট', 'Fraud rules & held payments',
        '<div class="fx-form"><label>' + T('চালু', 'Enabled') + ' <input type="checkbox" id="fxFrOn"' + (fraud.rules.enabled ? ' checked' : '') + '></label>' +
        '<input id="fxFrMax" type="number" value="' + fraud.rules.maxAmount + '" placeholder="' + T('বড় পরিমাণ সীমা ৳', 'Large amount ৳') + '">' +
        '<input id="fxFrSender" type="number" value="' + fraud.rules.maxPerSenderDay + '" placeholder="' + T('এক সেন্ডার/দিন সর্বোচ্চ', 'Max per sender/day') + '">' +
        '<input id="fxFrNew" type="number" value="' + fraud.rules.newSenderLarge + '" placeholder="' + T('নতুন সেন্ডার বড় পরিমাণ ৳', 'New sender large ৳') + '">' +
        '<label>' + T('ডুপ্লিকেট TrxID আটকান', 'Hold duplicate TrxID') + ' <input type="checkbox" id="fxFrDup"' + (fraud.rules.dupTrxHold ? ' checked' : '') + '></label>' +
        '<button class="fx-btn" id="fxFrSave">' + T('রুল সেভ করুন', 'Save rules') + '</button></div>' +
        (fraud.held.length ? fraud.held.map(function (p) {
          return '<div class="fx-row"><div class="fx-grow"><b>' + esc(p.ref) + '</b> · ' + tk(p.amount) + ' · ' + esc(p.method || '') +
            '<br><small>' + esc(p.fraudReason) + ' · ' + esc(p.userEmail || '') + '</small></div>' +
            '<button class="fx-btn ghost" data-release="' + esc(p.ref) + '">' + T('ছেড়ে দিন', 'Release') + '</button></div>';
        }).join('') : '<p class="fx-empty">' + T('আটকানো পেমেন্ট নেই।', 'No held payments.') + '</p>'));

      if (flags) html += card('প্ল্যান অনুযায়ী ফিচার ফ্ল্যাগ', 'Feature flags per plan',
        '<div class="fx-scroll"><table class="fx-table"><tr><th>' + T('ফিচার', 'Feature') + '</th>' +
        ['trial', 'starter', 'pro', 'business'].map(function (p) { return '<th>' + p + '</th>'; }).join('') + '</tr>' +
        flags.all.map(function (f) {
          return '<tr><td>' + f + '</td>' + ['trial', 'starter', 'pro', 'business'].map(function (p) {
            return '<td><input type="checkbox" data-flag="' + p + ':' + f + '"' + ((flags.table[p] || []).indexOf(f) > -1 ? ' checked' : '') + '></td>';
          }).join('') + '</tr>';
        }).join('') + '</table></div><button class="fx-btn" id="fxSaveFlags">' + T('ফ্ল্যাগ সেভ করুন', 'Save flags') + '</button>');

      if (ov && ov.users) html += card('বাল্ক ইউজার অ্যাকশন', 'Bulk user actions',
        '<div class="fx-row"><select id="fxBulkAction"><option value="suspend">' + T('স্থগিত করুন', 'Suspend') + '</option>' +
        '<option value="activate">' + T('চালু করুন', 'Activate') + '</option>' +
        '<option value="extend-trial">' + T('ট্রায়াল বাড়ান', 'Extend trial') + '</option>' +
        '<option value="notify">' + T('নোটিফিকেশন পাঠান', 'Send notification') + '</option></select>' +
        '<input id="fxBulkDays" type="number" value="7" min="1" placeholder="' + T('দিন', 'Days') + '">' +
        '<input id="fxBulkMsg" placeholder="' + T('বার্তা (নোটিফিকেশনের জন্য)', 'Message (for notify)') + '">' +
        '<button class="fx-btn" id="fxBulkGo">' + T('প্রয়োগ করুন', 'Apply') + '</button></div>' +
        '<div class="fx-scroll"><table class="fx-table"><tr><th></th><th>' + T('নাম', 'Name') + '</th><th>Email</th><th>' + T('প্ল্যান', 'Plan') + '</th><th>' + T('অবস্থা', 'Status') + '</th></tr>' +
        ov.users.slice(0, 100).map(function (u) {
          return '<tr><td><input type="checkbox" data-bulk="' + u.id + '"></td><td>' + esc(u.businessName || u.name) + '</td><td>' + esc(u.email) + '</td><td>' + esc(u.planLabel || u.plan) + '</td><td>' + (u.suspended ? svgIcon('ban',18) : svgIcon('check',18)) + '</td></tr>';
        }).join('') + '</table></div>');

      html += card('ঘোষণা শিডিউল', 'Announcement scheduling',
        '<div class="fx-form"><input id="fxAnnBn" placeholder="' + T('ঘোষণা (বাংলা)', 'Announcement (Bangla)') + '">' +
        '<input id="fxAnnEn" placeholder="Announcement (English)">' +
        '<label>' + T('শুরু', 'From') + ' <input id="fxAnnFrom" type="datetime-local"></label>' +
        '<label>' + T('শেষ', 'To') + ' <input id="fxAnnTo" type="datetime-local"></label>' +
        '<button class="fx-btn" id="fxAnnSave">' + T('শিডিউল সেভ করুন', 'Save schedule') + '</button></div>');

      if (backups) html += card('অটো দৈনিক ব্যাকআপ', 'Auto daily backup',
        '<div class="fx-row"><label>' + T('অটো ব্যাকআপ চালু', 'Auto backup on') + ' <input type="checkbox" id="fxBkOn"' + (backups.autoBackup ? ' checked' : '') + '></label>' +
        '<button class="fx-btn" id="fxBkNow">' + T('এখন ব্যাকআপ নিন', 'Backup now') + '</button>' +
        '<span>' + T('শেষ', 'Last') + ': ' + (backups.lastAutoBackup ? new Date(backups.lastAutoBackup).toLocaleString() : '-') + '</span></div>' +
        (backups.backups.length ? backups.backups.map(function (b) {
          return '<div class="fx-row"><span class="fx-grow">' + esc(b.id) + '</span><button class="fx-btn ghost" data-bkdl="' + esc(b.id) + '">' + T('ডাউনলোড', 'Download') + '</button></div>';
        }).join('') : '<p class="fx-empty">' + T('ব্যাকআপ নেই।', 'No backups yet.') + '</p>'));

      if (fc) html += card('রেভিনিউ ফোরকাস্ট', 'Revenue forecast',
        '<div class="fx-stats">' +
        [['দৈনিক গড় (৭ দিন)', 'Daily avg (7d)', tk(fc.dailyAvg)], ['বৃদ্ধি', 'Growth', fc.growthPct + '%'],
         ['পরের ৭ দিন', 'Next 7 days', tk(fc.forecast7)], ['পরের ৩০ দিন', 'Next 30 days', tk(fc.forecast30)],
         ['পেইড ইউজার', 'Paid users', fc.activePaidUsers], ['৭ দিনে মেয়াদ শেষ', 'Expiring in 7d', fc.expiringIn7Days]]
          .map(function (s) { return '<div class="fx-stat"><b>' + esc(s[2]) + '</b><span>' + T(s[0], s[1]) + '</span></div>'; }).join('') + '</div>');

      if (sla) html += card('টিকিট SLA টাইমার', 'Ticket SLA timer',
        '<div class="fx-row"><label>SLA ' + T('ঘণ্টা', 'hours') + ' <input id="fxSlaH" type="number" value="' + sla.slaHours + '" min="1"></label>' +
        '<button class="fx-btn" id="fxSlaSave">' + T('সেভ করুন', 'Save') + '</button>' +
        '<span class="fx-chip ' + (sla.breached ? 'danger' : '') + '">' + sla.breached + ' ' + T('SLA ভেঙেছে', 'breached') + '</span></div>' +
        (sla.tickets.length ? '<table class="fx-table"><tr><th>ID</th><th>' + T('বিষয়', 'Subject') + '</th><th>' + T('অগ্রাধিকার', 'Priority') + '</th><th>SLA</th></tr>' +
          sla.tickets.slice(0, 30).map(function (t) {
            return '<tr><td>' + esc(t.id) + '</td><td>' + esc(t.subject) + '</td><td>' + esc(t.priority) + '</td><td>' +
              (t.status === 'closed' ? T('বন্ধ', 'Closed') : t.breached ? svgIcon('ban',18) + ' ' + T('ভেঙেছে', 'Breached') : t.hoursLeft + 'h ' + T('বাকি', 'left')) + '</td></tr>';
          }).join('') + '</table>' : '<p class="fx-empty">' + T('টিকিট নেই।', 'No tickets.') + '</p>'));

      if (mh) html += card('মাধ্যম ডাউনটাইম অ্যালার্ট (৭ দিন)', 'Method downtime alerts (7 days)',
        (mh.alerts.length ? mh.alerts.map(function (a) {
          return '<div class="fx-row"><span class="fx-chip danger">' + svgIcon('alert',18) + '</span><b>' + esc(a.name) + '</b> ' +
            T('ব্যর্থ হার', 'fail rate') + ' ' + a.failRate + '% · ' + a.stuck + ' ' + T('আটকে আছে', 'stuck') + '</div>';
        }).join('') : '<p class="fx-empty">' + svgIcon('check',18) + ' ' + T('সব মাধ্যম ঠিক আছে।', 'All methods healthy.') + '</p>') +
        '<div class="fx-scroll"><table class="fx-table"><tr><th>' + T('মাধ্যম', 'Method') + '</th><th>' + T('চেষ্টা', 'Attempts') + '</th><th>' + T('সফল', 'Paid') + '</th><th>' + T('ব্যর্থ', 'Failed') + '</th><th>%</th></tr>' +
        mh.methods.filter(function (x) { return x.attempts > 0; }).map(function (x) {
          return '<tr><td>' + esc(x.name) + '</td><td>' + x.attempts + '</td><td>' + x.paid + '</td><td>' + x.failed + '</td><td>' + x.failRate + '%</td></tr>';
        }).join('') + '</table></div>');

      if (heat) {
        var max = 1; heat.adminGrid.forEach(function (r) { r.forEach(function (v) { if (v > max) max = v; }); });
        var days = bn() ? ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহঃ', 'শুক্র', 'শনি'] : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
        html += card('অ্যাডমিন অ্যাক্টিভিটি হিটম্যাপ', 'Admin activity heatmap',
          '<div class="fx-scroll"><table class="fx-heat"><tr><th></th>' +
          Array.from({ length: 24 }, function (_, h) { return '<th>' + h + '</th>'; }).join('') + '</tr>' +
          heat.adminGrid.map(function (row, d) {
            return '<tr><th>' + days[d] + '</th>' + row.map(function (v) {
              return '<td title="' + v + '" style="background:rgba(99,102,241,' + (v ? (0.15 + 0.85 * v / max) : 0.04) + ')">' + (v || '') + '</td>';
            }).join('') + '</tr>';
          }).join('') + '</table></div><small>' + T('অডিট ইভেন্ট', 'Audit events') + ': ' + heat.auditCount + ' · ' +
          Object.keys(heat.byAction).map(function (k) { return k + '×' + heat.byAction[k]; }).join(', ') + '</small>');
      }

      html += card('লয়্যালটি সেটিংস', 'Loyalty settings',
        '<div class="fx-form"><input id="fxLoyPer" type="number" step="0.1" placeholder="' + T('প্রতি ৳১০০-এ পয়েন্ট', 'Points per ৳100') + '">' +
        '<input id="fxLoyVal" type="number" step="0.1" placeholder="' + T('১ পয়েন্ট = ৳', '1 point = ৳') + '">' +
        '<button class="fx-btn" id="fxLoySave">' + T('সেভ করুন', 'Save') + '</button></div>');

      grid.innerHTML = html;

      var on = function (id, fn) { var el = document.getElementById(id); if (el) el.onclick = fn; };
      on('fxSaveLimits', function () {
        var limits = {};
        grid.querySelectorAll('.fx-lim').forEach(function (i) {
          limits[i.dataset.k] = limits[i.dataset.k] || {};
          limits[i.dataset.k][i.dataset.t] = limits[i.dataset.k][i.dataset.t] || {};
          limits[i.dataset.k][i.dataset.t][i.dataset.f] = Number(i.value || 0);
        });
        A('/api/fx-admin/limits', { method: 'POST', body: { limits: limits,
          warnAt: Number(document.getElementById('fxWarnAt').value),
          enforce: document.getElementById('fxEnforce').checked } })
          .then(function () { toast(T('সীমা সেভ হয়েছে', 'Limits saved')); }).catch(function (e) { toast(e.message, 1); });
      });
      on('fxResetLimits', function () {
        A('/api/fx-admin/limits-reset', { method: 'POST', body: {} })
          .then(function () { toast(T('ডিফল্ট সীমা ফিরেছে', 'Defaults restored')); renderAdminFeatures(root); })
          .catch(function (e) { toast(e.message, 1); });
      });
      on('fxFrSave', function () {
        A('/api/fx-admin/fraud', { method: 'POST', body: { enabled: document.getElementById('fxFrOn').checked,
          maxAmount: Number(document.getElementById('fxFrMax').value),
          maxPerSenderDay: Number(document.getElementById('fxFrSender').value),
          newSenderLarge: Number(document.getElementById('fxFrNew').value),
          dupTrxHold: document.getElementById('fxFrDup').checked } })
          .then(function () { toast(T('ফ্রড রুল সেভ হয়েছে', 'Fraud rules saved')); }).catch(function (e) { toast(e.message, 1); });
      });
      grid.querySelectorAll('[data-release]').forEach(function (b) {
        b.onclick = function () { A('/api/fx-admin/fraud-release', { method: 'POST', body: { ref: b.dataset.release } })
          .then(function () { renderAdminFeatures(root); }).catch(function (e) { toast(e.message, 1); }); };
      });
      on('fxSaveFlags', function () {
        var table = { trial: [], starter: [], pro: [], business: [], none: [] };
        grid.querySelectorAll('[data-flag]').forEach(function (c) {
          if (c.checked) { var p = c.dataset.flag.split(':'); table[p[0]].push(p[1]); }
        });
        A('/api/fx-admin/flags', { method: 'POST', body: { table: table } })
          .then(function () { toast(T('ফ্ল্যাগ সেভ হয়েছে', 'Flags saved')); }).catch(function (e) { toast(e.message, 1); });
      });
      on('fxBulkGo', function () {
        var ids = []; grid.querySelectorAll('[data-bulk]').forEach(function (c) { if (c.checked) ids.push(c.dataset.bulk); });
        A('/api/fx-admin/bulk-users', { method: 'POST', body: { ids: ids,
          action: document.getElementById('fxBulkAction').value,
          days: Number(document.getElementById('fxBulkDays').value),
          message: document.getElementById('fxBulkMsg').value } })
          .then(function (r) { toast(r.done + ' ' + T('জন ইউজারে প্রয়োগ হয়েছে', 'users updated')); renderAdminFeatures(root); })
          .catch(function (e) { toast(e.message, 1); });
      });
      on('fxAnnSave', function () {
        A('/api/fx-admin/announcement', { method: 'POST', body: {
          announcement: document.getElementById('fxAnnBn').value,
          announcementEn: document.getElementById('fxAnnEn').value,
          from: document.getElementById('fxAnnFrom').value, to: document.getElementById('fxAnnTo').value } })
          .then(function () { toast(T('ঘোষণা শিডিউল সেভ হয়েছে', 'Announcement scheduled')); }).catch(function (e) { toast(e.message, 1); });
      });
      on('fxBkNow', function () {
        A('/api/fx-admin/backup-now', { method: 'POST', body: {} })
          .then(function (r) { toast(T('ব্যাকআপ হয়েছে', 'Backup done') + ' ' + r.id); renderAdminFeatures(root); })
          .catch(function (e) { toast(e.message, 1); });
      });
      var bkOn = document.getElementById('fxBkOn');
      if (bkOn) bkOn.onchange = function () {
        A('/api/fx-admin/backup-toggle', { method: 'POST', body: { enabled: bkOn.checked } })
          .then(function () { toast(T('অটো ব্যাকআপ', 'Auto backup') + ' ' + (bkOn.checked ? 'ON' : 'OFF')); })
          .catch(function (e) { toast(e.message, 1); });
      };
      grid.querySelectorAll('[data-bkdl]').forEach(function (b) {
        b.onclick = function () {
          fetch(API + '/api/fx-admin/backup-download?id=' + b.dataset.bkdl,
            { headers: { Authorization: 'Bearer ' + token(true) } })
            .then(function (r) { return r.blob(); }).then(function (blob) {
              var a = document.createElement('a'); a.href = URL.createObjectURL(blob);
              a.download = 'kryopay-backup-' + b.dataset.bkdl + '.json'; a.click(); URL.revokeObjectURL(a.href);
            }).catch(function (e) { toast(e.message, 1); });
        };
      });
      on('fxSlaSave', function () {
        A('/api/fx-admin/ticket-sla', { method: 'POST', body: { slaHours: Number(document.getElementById('fxSlaH').value) } })
          .then(function () { toast('SLA ' + T('সেভ হয়েছে', 'saved')); renderAdminFeatures(root); })
          .catch(function (e) { toast(e.message, 1); });
      });
      on('fxLoySave', function () {
        A('/api/fx-admin/loyalty-settings', { method: 'POST', body: {
          per100: Number(document.getElementById('fxLoyPer').value || 1),
          pointValue: Number(document.getElementById('fxLoyVal').value || 1) } })
          .then(function () { toast(T('লয়্যালটি সেটিংস সেভ হয়েছে', 'Loyalty settings saved')); })
          .catch(function (e) { toast(e.message, 1); });
      });
    }).catch(function (e) { grid.innerHTML = '<p class="fx-empty">' + esc(e.message) + '</p>'; });
  }

  /* ---------- menu injection + routing ---------- */
  function injectMenu() {
    if (!/^#\/(dashboard|admin)/.test(location.hash)) return;
    document.querySelectorAll('.menu-items').forEach(function (nav) {
      var isAdmin = /#\/admin/.test(location.hash);
      var ex = nav.querySelector('[data-fx-link]'); if (ex) { ex.href = isAdmin ? '#/admin-features' : '#/features'; return; }
      if (isAdmin ? !localStorage.getItem('atok') : !localStorage.getItem('tok')) return;
      var a = document.createElement('a');
      a.href = isAdmin ? '#/admin-features' : '#/features';
      a.setAttribute('data-fx-link', '1'); a.className = 'fx-menu-link';
      a.innerHTML = svgIcon('layers',17) + ' ' + T('ফিচার সেন্টার', 'Feature Center');
      nav.appendChild(a);
    });
  }
  function route() {
    var h = location.hash || '';
    var root = document.getElementById('root') || document.getElementById('app') || document.body;
    if (h === '#/features') { setTimeout(function () { renderFeatures(root); }, 0); }
    else if (h === '#/admin-features') { if (!token(true)) { location.hash = '#/admin'; return; } setTimeout(function () { renderAdminFeatures(root); }, 0); }
    else if (/^#\/recurring\//.test(h)) { var id = h.split('/')[2]; setTimeout(function () { renderRecurring(root, id); }, 0); }
    beacon();
    setTimeout(injectMenu, 300);
  }
  window.addEventListener('hashchange', route);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', route); else route();
  new MutationObserver(function () { injectMenu(); }).observe(document.body, { childList: true, subtree: false });
})();
