/* Kryo Pay features3 — PWA install, tip/donation, split, link expiry+password,
   invoice format, expense tracker, profit calculator, review, multi-currency,
   admin leaderboard/abuse/auto-suspend/campaign/FAQ/changelog/referral-fraud/
   storage/rate-limits/maintenance countdown. Routes: #/tools3, #/admin-tools3.
   No voice notification, no KYC. */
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
    var d = document.createElement('div'); d.className = 'f3-toast' + (bad ? ' bad' : ''); d.textContent = msg;
    document.body.appendChild(d); setTimeout(function () { d.classList.add('show'); }, 10);
    setTimeout(function () { d.remove(); }, 3600);
  }
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var pubLink = function (u) { var s = String(u || ''), i = s.indexOf('#/');
    return i > -1 ? ((/\.vercel\.app$/i.test(location.hostname) ? 'https://kryopay.kesug.com/app.html' : location.origin + location.pathname) + s.slice(i)) : s; };
  var sharePanel = function (url) { url = pubLink(url); if (!url) return '';
    return '<div style="margin-top:10px"><p style="overflow-wrap:anywhere"><code>' + esc(url) + '</code></p>' +
    '<p style="display:flex;gap:8px;flex-wrap:wrap">' +
    '<button type="button" class="f3-btn" data-f3-copy="' + esc(url) + '">' + esc(T('লিংক কপি করুন', 'Copy link')) + '</button>' +
    '<a class="f3-btn" style="text-decoration:none;background:#22c55e;color:#fff" target="_blank" rel="noopener" href="https://wa.me/?text=' + encodeURIComponent(url) + '">WhatsApp</a>' +
    '<a class="f3-btn" style="text-decoration:none;background:#229ed9;color:#fff" target="_blank" rel="noopener" href="https://t.me/share/url?url=' + encodeURIComponent(url) + '">Telegram</a>' +
    '<button type="button" class="f3-btn" data-f3-share="' + esc(url) + '">' + esc(T('শেয়ার করুন', 'Share')) + '</button></p>' +
    '<p class="f3-muted">' + esc(T('এই লিংকটি গ্রাহককে পাঠান — গ্রাহক পেমেন্ট করবে।', 'Send this link to your customer — the customer pays.')) + '</p></div>'; };
  document.addEventListener('click', function (e) {
    var c = e.target.closest && e.target.closest('[data-f3-copy]');
    if (c) { if (window.KryoCopy) KryoCopy.copy(c.dataset.f3Copy, c); else if (navigator.clipboard) navigator.clipboard.writeText(c.dataset.f3Copy); return; }
    var sh = e.target.closest && e.target.closest('[data-f3-share]');
    if (sh) { if (navigator.share) navigator.share({ url: sh.dataset.f3Share }).catch(function () {});
      else if (window.KryoCopy) KryoCopy.copy(sh.dataset.f3Share, sh); }
  });

  /* ---------- PWA ---------- */
  var installPrompt = null;
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); installPrompt = e; });
  if ('serviceWorker' in navigator) {
    try { navigator.serviceWorker.register('sw.js').then(function(reg){reg.update();reg.addEventListener('updatefound',function(){var w=reg.installing;if(w)w.addEventListener('statechange',function(){if(w.state==='installed'&&navigator.serviceWorker.controller){w.postMessage('SKIP_WAITING');}});});}).catch(function(){});var swReloaded=false;navigator.serviceWorker.addEventListener('controllerchange',function(){if(swReloaded)return;swReloaded=true;location.reload();}); } catch (e) {}
  }

  /* ---------- maintenance countdown banner ---------- */
  function maintenanceBanner() {
    api('/api/f3-public/maintenance').then(function (j) {
      if (!j.active && !j.upcoming) return;
      var bar = document.createElement('div'); bar.className = 'f3-maint'; document.body.prepend(bar);
      var tick = function () {
        var target = j.active ? j.end : j.start;
        var s = Math.max(0, Math.floor((target - Date.now()) / 1000));
        var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), sec = s % 60;
        var left = h + 'h ' + m + 'm ' + sec + 's';
        bar.textContent = (j.active
          ? T('রক্ষণাবেক্ষণ চলছে — শেষ হতে বাকি ', 'Maintenance in progress — ends in ')
          : T('রক্ষণাবেক্ষণ শুরু হবে ', 'Maintenance starts in ')) + left +
          ((bn() ? j.messageBn : j.message) ? ' · ' + (bn() ? j.messageBn : j.message) : '');
      };
      tick(); setInterval(tick, 1000);
    }).catch(function () {});
  }

  /* ---------- changelog popup (once per version) ---------- */
  function changelogPopup() {
    if (/^#\/c\//.test(location.hash)) return; /* never over a customer checkout */
    api('/api/f3-public/changelog').then(function (j) {
      var latest = j.latest; if (!latest) return;
      if (localStorage.getItem('f3-changelog-seen') === latest.version) return;
      var wrap = document.createElement('div'); wrap.className = 'f3-modal';
      wrap.innerHTML = '<div class="f3-modal-box"><h3 style="margin:0 0 6px">' +
        esc(T('নতুন কী এসেছে', "What's new")) + ' · ' + esc(latest.version) + '</h3>' +
        '<p style="margin:0 0 8px"><b>' + esc(bn() ? (latest.titleBn || latest.title) : latest.title) + '</b></p>' +
        '<p class="f3-muted" style="white-space:pre-wrap">' + esc(bn() ? (latest.bodyBn || latest.body) : latest.body) + '</p>' +
        '<button class="f3-btn" id="f3-cl-ok">' + esc(T('বুঝেছি', 'Got it')) + '</button></div>';
      document.body.appendChild(wrap);
      $('#f3-cl-ok', wrap).onclick = function () {
        localStorage.setItem('f3-changelog-seen', latest.version); wrap.remove();
      };
    }).catch(function () {});
  }

  /* ---------- checkout: link gate, tip, currency, review ---------- */
  function checkoutExtras() {
    var m = /#\/c\/([A-Za-z0-9]+)/.exec(location.hash || '');
    if (!m) return;
    var ref = m[1];
    api('/api/f3-public/link-info?ref=' + ref).then(function (info) {
      if (info.expired) { toast(T('এই পেমেন্ট লিংকের মেয়াদ শেষ', 'This payment link has expired'), true); return; }
      if (info.passwordProtected && sessionStorage.getItem('f3-link-' + ref) !== '1') {
        var wrap = document.createElement('div'); wrap.className = 'f3-modal';
        wrap.innerHTML = '<div class="f3-modal-box"><h3 style="margin:0 0 10px">' +
          esc(T('লিংকের পাসওয়ার্ড দিন', 'Enter link password')) + '</h3>' +
          '<label style="display:block;margin:0 0 6px;font-weight:650">' + esc(T('পাসওয়ার্ড', 'Password')) + '</label>' +
          '<input class="f3-in" type="password" id="f3-link-pass" autocomplete="current-password" style="width:100%;box-sizing:border-box">' +
          '<p><button class="f3-btn" id="f3-link-open">' + esc(T('খুলুন', 'Open')) + '</button></p></div>';
        document.body.appendChild(wrap);
        $('#f3-link-open', wrap).onclick = function () {
          api('/api/f3-public/link-open', { method: 'POST', body: { ref: ref, password: $('#f3-link-pass', wrap).value } })
            .then(function () { sessionStorage.setItem('f3-link-' + ref, '1'); wrap.remove(); })
            .catch(function (e) { toast(e.message, true); });
        };
      }
    }).catch(function () {});
    /* tip selector + currency approx, injected above checkout root content */
    Promise.all([api('/api/f3-public/tip-info?ref=' + ref), api('/api/f3-public/currencies')])
      .then(function (res) {
        var tip = res[0], cur = res[1];
        var root = $('#root'); if (!root) return; var oldBox = $('#f3-checkout-extra'); if (oldBox && oldBox.dataset.ref === ref) return; if (oldBox) oldBox.remove(); var oldFab = $('#f3-extra-fab'); if (oldFab) oldFab.remove(); if (!/#\/c\//.test(location.hash)) return;
        var box = document.createElement('div'); box.id = 'f3-checkout-extra'; box.dataset.ref = ref; box.className = 'f3-modal'; box.style.display = 'none';
        var fab = document.createElement('button'); fab.type = 'button'; fab.id = 'f3-extra-fab'; fab.className = 'f3-btn';
        fab.style.cssText = 'position:fixed;left:16px;bottom:96px;z-index:9990;border-radius:99px;box-shadow:0 14px 34px -10px rgba(15,23,42,.5)';
        fab.textContent = T('মূল্য ও টিপ', 'Price & tip');
        fab.onclick = function () { box.style.display = 'flex'; };
        document.body.appendChild(fab);
        var inner = document.createElement('div'); inner.className = 'f3-modal-box'; inner.style.maxWidth = '440px'; inner.style.width = '100%';
        box.appendChild(inner);
        box.onclick = function (e) { if (e.target === box) box.style.display = 'none'; };
        var approx = ['USD', 'EUR', 'INR'].map(function (c) {
          return c + ' ' + (tip.amount / cur.rates[c]).toFixed(2);
        }).join(' · ');
        inner.innerHTML = '<div style="display:flex;align-items:center;gap:10px"><h3 style="margin:0;flex:1">' + esc(T('মূল্যের তথ্য', 'Price info')) + '</h3>' +
          '<button type="button" class="f3-btn" id="f3-tip-close" aria-label="' + esc(T('বন্ধ করুন', 'Close')) + '">' + esc(T('বন্ধ করুন', 'Close')) + '</button></div>' +
          '<p style="font-size:22px;font-weight:800;margin:10px 0 2px">' + tk(tip.amount) + '</p>' +
          '<p class="f3-muted" style="margin:0 0 8px">≈ ' + esc(approx) + '</p>' +
          (tip.tipEnabled ? '<h3 style="margin-top:10px">' + esc(tip.tipLabel || T('টিপ / ডোনেশন যোগ করুন', 'Add a tip / donation')) + '</h3>' +
            '<div class="f3-tipbar">' + (tip.tipPercents || [5, 10, 15]).map(function (p) {
              return '<button data-tip="' + p + '">' + p + '%</button>';
            }).join('') + '<button data-tip="0">' + esc(T('টিপ নয়', 'No tip')) + '</button></div>' +
            '<div class="f3-row"><label>' + esc(T('নিজের পরিমাণ (৳)', 'Custom amount (৳)')) +
            '<input class="f3-in" id="f3-tip-custom" type="number" min="0"></label>' +
            '<button class="f3-btn" id="f3-tip-apply">' + esc(T('যোগ করুন', 'Apply')) + '</button></div>' : '');
        document.body.appendChild(box);
        var closeBtn = $('#f3-tip-close', box);
        if (closeBtn) closeBtn.onclick = function () { box.style.display = 'none'; };
        var applyTip = function (amount) {
          api('/api/f3-public/tip', { method: 'POST', body: { ref: ref, tipAmount: amount } })
            .then(function (j) { toast(T('মোট এখন ', 'Total now ') + tk(j.amount)); setTimeout(function () { location.reload(); }, 700); })
            .catch(function (e) { toast(e.message, true); });
        };
        box.querySelectorAll('[data-tip]').forEach(function (b) {
          b.onclick = function () { applyTip(Math.round(tip.amount * Number(b.dataset.tip)) / 100); };
        });
        var applyBtn = $('#f3-tip-apply', box);
        if (applyBtn) applyBtn.onclick = function () { applyTip(Number($('#f3-tip-custom', box).value) || 0); };
      }).catch(function () {});
    /* review after paid: poll status a few times */
    var tries = 0;
    var poll = setInterval(function () {
      if (++tries > 20 || !/#\/c\//.test(location.hash)) { clearInterval(poll); return; }
      api('/api/status?ref=' + ref).then(function (j) {
        if (j.status !== 'paid') return;
        clearInterval(poll);
        if ($('#f3-review')) return;
        var root = $('#root'); if (!root) return;
        var box = document.createElement('div'); box.id = 'f3-review'; box.className = 'f3-card';
        box.style.maxWidth = '560px'; box.style.margin = '14px auto';
        var rating = 5;
        box.innerHTML = '<h3>' + esc(T('আপনার অভিজ্ঞতা কেমন ছিল?', 'How was your experience?')) + '</h3>' +
          '<div class="f3-stars">' + [1, 2, 3, 4, 5].map(function (n) {
            return '<button data-star="' + n + '" class="on">' + svgIcon('star',18) + '</button>'; }).join('') + '</div>' +
          '<div class="f3-row"><label>' + esc(T('নাম', 'Name')) + '<input class="f3-in" id="f3-rev-name"></label>' +
          '<label>' + esc(T('মন্তব্য', 'Comment')) + '<input class="f3-in" id="f3-rev-comment"></label>' +
          '<button class="f3-btn" id="f3-rev-send">' + esc(T('রিভিউ পাঠান', 'Send review')) + '</button></div>';
        root.appendChild(box);
        box.querySelectorAll('[data-star]').forEach(function (b) {
          b.onclick = function () {
            rating = Number(b.dataset.star);
            box.querySelectorAll('[data-star]').forEach(function (x) {
              x.classList.toggle('on', Number(x.dataset.star) <= rating);
            });
          };
        });
        $('#f3-rev-send', box).onclick = function () {
          api('/api/f3-public/review', { method: 'POST', body: { ref: ref, rating: rating,
            name: $('#f3-rev-name', box).value, comment: $('#f3-rev-comment', box).value } })
            .then(function () { box.innerHTML = '<h3>' + esc(T('ধন্যবাদ!', 'Thank you!')) + '</h3>'; })
            .catch(function (e) { toast(e.message, true); });
        };
      }).catch(function () {});
    }, 4000);
  }

  /* ---------- user tools page ---------- */
  function userPage(root) {
    var myHash = location.hash;
    root.innerHTML = '<div class="f3-wrap"><h2>' + esc(T('আরো টুলস', 'More tools')) + '</h2><div id="f3-body">' +
      esc(T('লোড হচ্ছে…', 'Loading…')) + '</div></div>';
    Promise.all([
      api('/api/f3/settings'), api('/api/f3/expenses'), api('/api/f3/reviews'), api('/api/f3/invoice-preview')
    ]).then(function (res) {
      if (location.hash !== myHash || !$('#f3-body')) return; /* stale route */
      var s = res[0], ex = res[1], rev = res[2], inv = res[3];
      $('#f3-body').innerHTML =
        '<div class="f3-card"><h3>' + esc(T('অ্যাপ ইনস্টল (PWA)', 'Install app (PWA)')) + '</h3>' +
        '<p class="f3-muted">' + esc(T('হোম স্ক্রিনে ইনস্টল করলে অফলাইনেও অ্যাপ খুলবে।', 'Install to home screen; the app shell opens offline.')) + '</p>' +
        '<button class="f3-btn" id="f3-install">' + esc(T('ইনস্টল করুন', 'Install')) + '</button></div>' +

        '<div class="f3-card"><h3>' + esc(T('টিপ / ডোনেশন', 'Tip / donation')) + '</h3><div class="f3-row">' +
        '<label>' + esc(T('চালু', 'Enabled')) + '<select class="f3-in" id="f3-tip-on"><option value="1"' + (s.tipEnabled ? ' selected' : '') + '>On</option><option value=""' + (!s.tipEnabled ? ' selected' : '') + '>Off</option></select></label>' +
        '<label>' + esc(T('শতাংশ (কমা দিয়ে)', 'Percents (comma)')) + '<input class="f3-in" id="f3-tip-pcts" value="' + esc((s.tipPercents || []).join(',')) + '"></label>' +
        '<label>' + esc(T('লেবেল', 'Label')) + '<input class="f3-in" id="f3-tip-label" value="' + esc(s.tipLabel) + '"></label>' +
        '<button class="f3-btn" id="f3-tip-save">' + esc(T('সেভ', 'Save')) + '</button></div></div>' +

        '<div class="f3-card"><h3>' + esc(T('স্প্লিট পেমেন্ট', 'Split payment')) + '</h3>' +
        '<p class="f3-muted">' + esc(T('প্রতি লাইনে: মাধ্যম,পরিমাণ — যেমন bkash,500', 'One per line: method,amount — e.g. bkash,500')) + '</p>' +
        '<textarea class="f3-in" id="f3-split-parts" rows="3" style="width:100%;box-sizing:border-box">bkash,500\nnagad,500</textarea>' +
        '<p><button class="f3-btn" id="f3-split-go">' + esc(T('স্প্লিট লিংক বানান', 'Create split links')) + '</button></p><div id="f3-split-out"></div></div>' +

        '<div class="f3-card"><h3>' + esc(T('মেয়াদ + পাসওয়ার্ডসহ পেমেন্ট লিংক', 'Payment link with expiry + password')) + '</h3><div class="f3-row">' +
        '<label>' + esc(T('পরিমাণ (৳)', 'Amount (৳)')) + '<input class="f3-in" id="f3-link-amt" type="number"></label>' +
        '<label>' + esc(T('মেয়াদ (ঘণ্টা, ০=নেই)', 'Expiry (hours, 0=none)')) + '<input class="f3-in" id="f3-link-hours" type="number" value="24"></label>' +
        '<label>' + esc(T('পাসওয়ার্ড (ঐচ্ছিক)', 'Password (optional)')) + '<input class="f3-in" id="f3-link-pass"></label>' +
        '<button class="f3-btn" id="f3-link-go">' + esc(T('লিংক বানান', 'Create link')) + '</button></div><div id="f3-link-out"></div></div>' +

        '<div class="f3-card"><h3>' + esc(T('ইনভয়েস নম্বর ফরম্যাট', 'Invoice number format')) + '</h3><div class="f3-row">' +
        '<label>Format {YYYY} {MM} {DD} {SEQ:4}<input class="f3-in" id="f3-inv-fmt" value="' + esc(s.invoiceFormat || 'INV-{YYYY}{MM}-{SEQ:4}') + '"></label>' +
        '<button class="f3-btn" id="f3-inv-save">' + esc(T('সেভ', 'Save')) + '</button></div>' +
        '<p class="f3-muted">' + esc(T('পরের নম্বর: ', 'Next number: ')) + '<b>' + esc(inv.preview) + '</b></p></div>' +

        '<div class="f3-card"><h3>' + esc(T('খরচ ট্র্যাকার', 'Expense tracker')) + '</h3>' +
        '<p class="f3-muted">' + esc(T('এই মাসে ', 'This month ')) + tk(ex.monthTotal) + ' · ' + esc(T('মোট ', 'Total ')) + tk(ex.total) + '</p>' +
        '<div class="f3-row"><label>' + esc(T('পরিমাণ', 'Amount')) + '<input class="f3-in" id="f3-exp-amt" type="number"></label>' +
        '<label>' + esc(T('ক্যাটাগরি', 'Category')) + '<input class="f3-in" id="f3-exp-cat" placeholder="Delivery"></label>' +
        '<label>' + esc(T('নোট', 'Note')) + '<input class="f3-in" id="f3-exp-note"></label>' +
        '<button class="f3-btn" id="f3-exp-add">' + esc(T('যোগ করুন', 'Add')) + '</button></div>' +
        '<table class="f3-table">' + ex.expenses.slice(0, 20).map(function (e) {
          return '<tr><td>' + esc(e.category) + '</td><td>' + tk(e.amount) + '</td><td>' + esc(e.note) +
            '</td><td><button class="f3-btn ghost" data-exp-del="' + esc(e.id) + '">×</button></td></tr>';
        }).join('') + '</table></div>' +

        '<div class="f3-card"><h3>' + esc(T('লাভ ক্যালকুলেটর', 'Profit calculator')) + '</h3><div class="f3-row">' +
        '<label>' + esc(T('কেনা দাম/পিস', 'Cost/unit')) + '<input class="f3-in" id="f3-pf-cost" type="number"></label>' +
        '<label>' + esc(T('বিক্রি দাম/পিস', 'Price/unit')) + '<input class="f3-in" id="f3-pf-price" type="number"></label>' +
        '<label>' + esc(T('পরিমাণ', 'Qty')) + '<input class="f3-in" id="f3-pf-qty" type="number" value="1"></label>' +
        '<label>' + esc(T('ফি %', 'Fee %')) + '<input class="f3-in" id="f3-pf-fee" type="number" value="0"></label>' +
        '<label>' + esc(T('ডেলিভারি/অন্যান্য', 'Delivery/other')) + '<input class="f3-in" id="f3-pf-del" type="number" value="0"></label>' +
        '<button class="f3-btn" id="f3-pf-go">' + esc(T('হিসাব করুন', 'Calculate')) + '</button></div><div id="f3-pf-out"></div></div>' +

        '<div class="f3-card"><h3>' + esc(T('কাস্টমার রিভিউ', 'Customer reviews')) + ' · ' + rev.average + svgIcon('star',18) + ' (' + rev.count + ')</h3>' +
        (rev.reviews.length ? '<table class="f3-table">' + rev.reviews.slice(0, 20).map(function (r) {
          return '<tr><td>' + r.rating + svgIcon('star',18) + '</td><td>' + esc(r.name) + '</td><td>' + esc(r.comment) + '</td><td>' + esc(r.ref) + '</td></tr>';
        }).join('') + '</table>' : '<p class="f3-muted">' + esc(T('এখনো রিভিউ নেই', 'No reviews yet')) + '</p>') + '</div>' +

        '<div class="f3-card"><h3>' + esc(T('মাল্টি-কারেন্সি', 'Multi-currency')) + '</h3><div class="f3-row">' +
        '<label>' + esc(T('পরিমাণ (৳)', 'Amount (৳)')) + '<input class="f3-in" id="f3-cur-amt" type="number" value="1000"></label>' +
        '<label>' + esc(T('দেখানোর কারেন্সি', 'Display currency')) + '<select class="f3-in" id="f3-cur-sel">' +
        Object.keys(s.rates).map(function (c) { return '<option' + (s.displayCurrency === c ? ' selected' : '') + '>' + c + '</option>'; }).join('') +
        '</select></label><button class="f3-btn" id="f3-cur-go">' + esc(T('রূপান্তর', 'Convert')) + '</button></div><div id="f3-cur-out"></div></div>';

      $('#f3-install').onclick = function () {
        if (installPrompt) { installPrompt.prompt(); }
        else toast(T('ব্রাউজার মেনু থেকে “Install app / Add to Home screen” চাপুন', 'Use browser menu: Install app / Add to Home screen'));
      };
      $('#f3-tip-save').onclick = function () {
        api('/api/f3/settings', { method: 'POST', body: { tipEnabled: $('#f3-tip-on').value === '1',
          tipPercents: $('#f3-tip-pcts').value.split(',').map(Number), tipLabel: $('#f3-tip-label').value } })
          .then(function () { toast(T('সেভ হয়েছে', 'Saved')); }).catch(function (e) { toast(e.message, true); });
      };
      $('#f3-split-go').onclick = function () {
        var parts = $('#f3-split-parts').value.split('\n').map(function (l) {
          var p = l.split(','); return { method: (p[0] || '').trim(), amount: Number(p[1]) };
        }).filter(function (p) { return p.amount >= 1; });
        api('/api/f3/split', { method: 'POST', body: { parts: parts } }).then(function (j) {
          $('#f3-split-out').innerHTML = '<p>' + esc(T('মোট ', 'Total ')) + tk(j.total) + ' · ' + esc(j.group) + '</p>' +
            j.parts.map(function (p) { return '<p><b>' + esc(p.method) + ' ' + tk(p.amount) + '</b></p>' + sharePanel(p.checkoutUrl); }).join('');
        }).catch(function (e) { toast(e.message, true); });
      };
      $('#f3-link-go').onclick = function () {
        api('/api/f3/link', { method: 'POST', body: { amount: Number($('#f3-link-amt').value),
          expiresHours: Number($('#f3-link-hours').value), password: $('#f3-link-pass').value } })
          .then(function (j) { $('#f3-link-out').innerHTML = sharePanel(j.checkoutUrl); })
          .catch(function (e) { toast(e.message, true); });
      };
      $('#f3-inv-save').onclick = function () {
        api('/api/f3/settings', { method: 'POST', body: { invoiceFormat: $('#f3-inv-fmt').value } })
          .then(function () { toast(T('সেভ হয়েছে', 'Saved')); userPage(root); }).catch(function (e) { toast(e.message, true); });
      };
      $('#f3-exp-add').onclick = function () {
        api('/api/f3/expenses', { method: 'POST', body: { amount: Number($('#f3-exp-amt').value),
          category: $('#f3-exp-cat').value, note: $('#f3-exp-note').value } })
          .then(function () { userPage(root); }).catch(function (e) { toast(e.message, true); });
      };
      document.querySelectorAll('[data-exp-del]').forEach(function (b) {
        b.onclick = function () {
          api('/api/f3/expenses/delete', { method: 'POST', body: { id: b.dataset.expDel } })
            .then(function () { userPage(root); }).catch(function (e) { toast(e.message, true); });
        };
      });
      $('#f3-pf-go').onclick = function () {
        api('/api/f3/profit', { method: 'POST', body: { cost: Number($('#f3-pf-cost').value),
          price: Number($('#f3-pf-price').value), qty: Number($('#f3-pf-qty').value),
          feePercent: Number($('#f3-pf-fee').value), delivery: Number($('#f3-pf-del').value), save: true } })
          .then(function (j) {
            $('#f3-pf-out').innerHTML = '<p>' + esc(T('আয় ', 'Revenue ')) + tk(j.revenue) + ' · ' +
              esc(T('খরচ ', 'Cost ')) + tk(j.totalCost) + ' · <b>' + esc(T('লাভ ', 'Profit ')) + tk(j.profit) +
              '</b> (' + j.marginPercent + '%)</p>';
          }).catch(function (e) { toast(e.message, true); });
      };
      $('#f3-cur-go').onclick = function () {
        var amt = Number($('#f3-cur-amt').value) || 0;
        api('/api/f3/settings', { method: 'POST', body: { displayCurrency: $('#f3-cur-sel').value } }).catch(function () {});
        $('#f3-cur-out').innerHTML = '<p>' + Object.keys(s.rates).map(function (c) {
          return c + ' ' + (amt / s.rates[c]).toFixed(2);
        }).join(' · ') + '</p>';
      };
    }).catch(function (e) { $('#f3-body').textContent = e.message; });
  }

  /* ---------- admin tools page ---------- */
  function adminPage(root) {
    if (!token(true)) { location.hash = '#/admin'; return; }
    var myHash = location.hash;
    root.innerHTML = '<div class="f3-wrap"><h2>' + esc(T('অ্যাডমিন টুলস ৩', 'Admin tools 3')) + '</h2><div id="f3-abody">' +
      esc(T('লোড হচ্ছে…', 'Loading…')) + '</div></div>';
    Promise.all([
      api('/api/f3-admin/leaderboard', {}, true), api('/api/f3-admin/trial-abuse', {}, true),
      api('/api/f3-admin/referral-fraud', {}, true), api('/api/f3-admin/suspicious', {}, true),
      api('/api/f3-admin/storage', {}, true), api('/api/f3-admin/rate-limits', {}, true),
      api('/api/f3-admin/faq', {}, true), api('/api/f3-admin/changelog', {}, true),
      api('/api/f3-admin/campaigns', {}, true)
    ]).then(function (res) {
      if (location.hash !== myHash || !$('#f3-abody')) return; /* stale route */
      var lb = res[0], abuse = res[1], fraud = res[2], susp = res[3], store = res[4],
        rl = res[5], faq = res[6], cl = res[7], camp = res[8];
      var flagTable = function (flags) {
        return flags.length ? '<table class="f3-table">' + flags.slice(0, 30).map(function (f) {
          return '<tr><td><span class="f3-badge">' + esc(f.type) + '</span></td><td>' + esc(f.email) + '</td><td>' + esc(f.detail) + '</td></tr>';
        }).join('') + '</table>' : '<p class="f3-muted">' + esc(T('কিছু পাওয়া যায়নি', 'Nothing found')) + '</p>';
      };
      $('#f3-abody').innerHTML =
        '<div class="f3-card"><h3>' + esc(T('মার্চেন্ট লিডারবোর্ড', 'Merchant leaderboard')) + '</h3><table class="f3-table">' +
        lb.leaderboard.map(function (r, i) {
          return '<tr><td>' + (i + 1) + '</td><td>' + esc(r.businessName || r.name) + '<br><span class="f3-muted">' + esc(r.email) +
            '</span></td><td>' + esc(r.plan) + '</td><td>' + r.paidCount + '</td><td><b>' + tk(r.paidAmount) + '</b></td></tr>';
        }).join('') + '</table></div>' +

        '<div class="f3-card"><h3>' + esc(T('ট্রায়াল অপব্যবহার', 'Trial abuse')) + '</h3>' + flagTable(abuse.flags) + '</div>' +
        '<div class="f3-card"><h3>' + esc(T('রেফারাল জালিয়াতি', 'Referral fraud')) + '</h3>' + flagTable(fraud.flags) + '</div>' +

        '<div class="f3-card"><h3>' + esc(T('সন্দেহজনক অ্যাকাউন্ট + অটো-সাসপেন্ড', 'Suspicious accounts + auto-suspend')) + '</h3>' +
        flagTable(susp.rows.map(function (r) { return { type: 'score ' + r.score, email: r.email, detail: r.reason + (r.suspended ? ' (suspended)' : '') }; })) +
        '<div class="f3-row"><label>' + esc(T('অটো-সাসপেন্ড চালু', 'Auto-suspend on')) +
        '<select class="f3-in" id="f3-as-on"><option value="1"' + (susp.rules.enabled ? ' selected' : '') + '>On</option><option value=""' + (!susp.rules.enabled ? ' selected' : '') + '>Off</option></select></label>' +
        '<label>' + esc(T('সর্বোচ্চ সন্দেহজনক অ্যালার্ট', 'Max suspicious alerts')) + '<input class="f3-in" id="f3-as-susp" type="number" value="' + susp.rules.maxSuspicious + '"></label>' +
        '<label>' + esc(T('সর্বোচ্চ ব্যর্থ পেমেন্ট', 'Max failed payments')) + '<input class="f3-in" id="f3-as-fail" type="number" value="' + susp.rules.maxFailed + '"></label>' +
        '<button class="f3-btn" id="f3-as-save">' + esc(T('সেভ + এখন চালান', 'Save + run now')) + '</button></div></div>' +

        '<div class="f3-card"><h3>' + esc(T('ইমেইল ক্যাম্পেইন', 'Email campaign')) + '</h3><div class="f3-row">' +
        '<label>' + esc(T('বিষয়', 'Subject')) + '<input class="f3-in" id="f3-camp-sub"></label>' +
        '<label>' + esc(T('কারা পাবে', 'Audience')) + '<select class="f3-in" id="f3-camp-aud">' +
        ['all', 'active', 'trial', 'starter', 'pro', 'business'].map(function (a) { return '<option>' + a + '</option>'; }).join('') + '</select></label></div>' +
        '<textarea class="f3-in" id="f3-camp-body" rows="4" style="width:100%;box-sizing:border-box;margin-top:10px"></textarea>' +
        '<p><button class="f3-btn" id="f3-camp-send">' + esc(T('পাঠান', 'Send')) + '</button></p>' +
        '<p class="f3-muted">' + camp.campaigns.slice(0, 5).map(function (c) {
          return esc(c.subject) + ' → ' + c.sent + '/' + c.recipients;
        }).join('<br>') + '</p></div>' +

        '<div class="f3-card"><h3>FAQ ' + esc(T('এডিটর', 'editor')) + '</h3>' +
        '<p class="f3-muted">' + esc(T('প্রতি ব্লক: প্রশ্ন | উত্তর (বাংলা প্রশ্ন | বাংলা উত্তর পরের লাইনে, ফাঁকা লাইন দিয়ে আলাদা)', 'Each block: question | answer (Bangla q | Bangla a next line, blank line between)')) + '</p>' +
        '<textarea class="f3-in" id="f3-faq" rows="8" style="width:100%;box-sizing:border-box">' +
        esc(faq.faq.map(function (f) { return f.q + ' | ' + f.a + '\n' + (f.qBn || '') + ' | ' + (f.aBn || ''); }).join('\n\n')) +
        '</textarea><p><button class="f3-btn" id="f3-faq-save">' + esc(T('সেভ', 'Save')) + '</button></p></div>' +

        '<div class="f3-card"><h3>' + esc(T('চেঞ্জলগ পপআপ', 'Changelog popup')) + '</h3>' +
        '<p class="f3-muted">' + esc(T('প্রতি ব্লক: version | title | body', 'Each block: version | title | body')) + '</p>' +
        '<textarea class="f3-in" id="f3-cl" rows="5" style="width:100%;box-sizing:border-box">' +
        esc(cl.changelog.map(function (c) { return c.version + ' | ' + c.title + ' | ' + c.body; }).join('\n\n')) +
        '</textarea><p><button class="f3-btn" id="f3-cl-save">' + esc(T('সেভ', 'Save')) + '</button></p></div>' +

        '<div class="f3-card"><h3>' + esc(T('ডাটাবেস স্টোরেজ', 'DB storage')) + '</h3><p>' +
        Object.keys(store.counts).map(function (k) { return esc(k) + ': <b>' + store.counts[k] + '</b>'; }).join(' · ') +
        '</p><p class="f3-muted">≈ ' + store.estimatedMB + ' MB · ' + esc(store.note) + '</p></div>' +

        '<div class="f3-card"><h3>' + esc(T('প্ল্যান অনুযায়ী API rate limit (প্রতি মিনিট)', 'API rate limit per plan (per minute)')) + '</h3><div class="f3-row">' +
        Object.keys(rl.rateLimits).map(function (k) {
          return '<label>' + esc(k) + '<input class="f3-in" id="f3-rl-' + k + '" type="number" value="' + rl.rateLimits[k] + '"></label>';
        }).join('') + '<button class="f3-btn" id="f3-rl-save">' + esc(T('সেভ', 'Save')) + '</button></div></div>' +

        '<div class="f3-card"><h3>' + esc(T('রক্ষণাবেক্ষণ কাউন্টডাউন', 'Maintenance countdown')) + '</h3><div class="f3-row">' +
        '<label>' + esc(T('শুরু', 'Start')) + '<input class="f3-in" id="f3-mt-start" type="datetime-local"></label>' +
        '<label>' + esc(T('শেষ', 'End')) + '<input class="f3-in" id="f3-mt-end" type="datetime-local"></label>' +
        '<label>' + esc(T('বার্তা', 'Message')) + '<input class="f3-in" id="f3-mt-msg"></label>' +
        '<label>' + esc(T('বাংলা বার্তা', 'Bangla message')) + '<input class="f3-in" id="f3-mt-msgbn"></label>' +
        '<button class="f3-btn" id="f3-mt-save">' + esc(T('সেভ', 'Save')) + '</button>' +
        '<button class="f3-btn ghost" id="f3-mt-clear">' + esc(T('বন্ধ করুন', 'Clear')) + '</button></div></div>';

      $('#f3-as-save').onclick = function () {
        api('/api/f3-admin/auto-suspend', { method: 'POST', body: { run: true, rules: {
          enabled: $('#f3-as-on').value === '1', maxSuspicious: Number($('#f3-as-susp').value),
          maxFailed: Number($('#f3-as-fail').value) } } }, true)
          .then(function (j) { toast(T('সাসপেন্ড হয়েছে: ', 'Suspended: ') + (j.suspended || []).length); adminPage(root); })
          .catch(function (e) { toast(e.message, true); });
      };
      $('#f3-camp-send').onclick = function () {
        api('/api/f3-admin/campaigns', { method: 'POST', body: { subject: $('#f3-camp-sub').value,
          body: $('#f3-camp-body').value, audience: $('#f3-camp-aud').value } }, true)
          .then(function (j) { toast(T('পাঠানো হয়েছে: ', 'Sent: ') + j.campaign.sent + '/' + j.campaign.recipients + (j.note ? ' · ' + j.note : '')); adminPage(root); })
          .catch(function (e) { toast(e.message, true); });
      };
      $('#f3-faq-save').onclick = function () {
        var items = $('#f3-faq').value.split(/\n\s*\n/).map(function (block) {
          var lines = block.split('\n');
          var a = (lines[0] || '').split('|'), b = (lines[1] || '').split('|');
          return { q: (a[0] || '').trim(), a: (a[1] || '').trim(), qBn: (b[0] || '').trim(), aBn: (b[1] || '').trim() };
        }).filter(function (x) { return x.q || x.qBn; });
        api('/api/f3-admin/faq', { method: 'POST', body: { faq: items } }, true)
          .then(function () { toast(T('সেভ হয়েছে', 'Saved')); }).catch(function (e) { toast(e.message, true); });
      };
      $('#f3-cl-save').onclick = function () {
        var items = $('#f3-cl').value.split(/\n\s*\n/).map(function (block) {
          var p = block.split('|');
          return { version: (p[0] || '').trim(), title: (p[1] || '').trim(), titleBn: (p[1] || '').trim(),
            body: (p[2] || '').trim(), bodyBn: (p[2] || '').trim() };
        }).filter(function (x) { return x.version; });
        api('/api/f3-admin/changelog', { method: 'POST', body: { changelog: items } }, true)
          .then(function () { toast(T('সেভ হয়েছে', 'Saved')); }).catch(function (e) { toast(e.message, true); });
      };
      $('#f3-rl-save').onclick = function () {
        var out = {};
        Object.keys(rl.rateLimits).forEach(function (k) { out[k] = Number($('#f3-rl-' + k).value); });
        api('/api/f3-admin/rate-limits', { method: 'POST', body: { rateLimits: out } }, true)
          .then(function () { toast(T('সেভ হয়েছে', 'Saved')); }).catch(function (e) { toast(e.message, true); });
      };
      $('#f3-mt-save').onclick = function () {
        api('/api/f3-admin/maintenance', { method: 'POST', body: {
          start: $('#f3-mt-start').value ? new Date($('#f3-mt-start').value).getTime() : 0,
          end: $('#f3-mt-end').value ? new Date($('#f3-mt-end').value).getTime() : 0,
          message: $('#f3-mt-msg').value, messageBn: $('#f3-mt-msgbn').value } }, true)
          .then(function () { toast(T('সেভ হয়েছে', 'Saved')); }).catch(function (e) { toast(e.message, true); });
      };
      $('#f3-mt-clear').onclick = function () {
        api('/api/f3-admin/maintenance', { method: 'POST', body: { start: 0, end: 0, maintenance: false, message: '', messageBn: '' } }, true)
          .then(function () { toast(T('বন্ধ হয়েছে', 'Cleared')); }).catch(function (e) { toast(e.message, true); });
      };
    }).catch(function (e) { if (/অ্যাডমিন লগইন|Admin login/.test(e.message||'')) { localStorage.removeItem('atok'); location.hash = '#/admin'; return; } var b=$('#f3-abody'); if(b) b.innerHTML='<div class="f3-card"><p>'+esc(e.message)+'</p><p><a href="#/admin">Admin login</a></p></div>'; });
  }

  /* ---------- routing ---------- */
  function route() {
    var h = location.hash || '';
    var root = $('#root'); if (!root) return;
    if (h.indexOf('#/tools3') === 0 || h === '#/tools') { userPage(root); return; }
    if (h.indexOf('#/admin-tools3') === 0 || h === '#/admin-tools') { adminPage(root); return; }
    checkoutExtras();
  }
  function menuLinks() {
    var old = document.getElementById('f3-menu-links'); if (old) old.remove();
    if (!/^#\/(dashboard|admin)/.test(location.hash)) return;
    if (!token() && !token(true)) return;
    var nav = document.querySelector('.menu-items'); if (!nav) return;
    var add = function (id, href, label) {
      if (document.getElementById(id) || nav.querySelector('a[href="' + href + '"]')) return;
      var a = document.createElement('a'); a.id = id; a.href = href; a.className = 'menu-item';
      a.innerHTML = (window.svgIcon ? svgIcon('tools', 17) : '') + ' ' + esc(label); nav.appendChild(a);
    };
    var isAdmin = /^#\/admin/.test(location.hash);
    if (!isAdmin) { var stale = document.getElementById('f3-admin-nav'); if (stale) stale.remove(); }
    if (!isAdmin && token()) add('f3-nav', '#/tools3', T('আরো টুলস', 'More tools'));
    if (isAdmin && token(true)) add('f3-admin-nav', '#/admin-tools3', T('অ্যাডমিন টুলস ৩', 'Admin tools 3'));
  }
  window.addEventListener('hashchange', function () { if (!/#\/c\//.test(location.hash)) { ['f3-extra-fab','f3-checkout-extra'].forEach(function (id) { var e = document.getElementById(id); if (e) e.remove(); }); } setTimeout(route, 60); setTimeout(menuLinks, 300); });
  setInterval(menuLinks, 3000);
  document.addEventListener('DOMContentLoaded', function () {
    maintenanceBanner(); changelogPopup(); setTimeout(route, 120);
  });
  if (document.readyState !== 'loading') { maintenanceBanner(); changelogPopup(); setTimeout(route, 120); }
})();
