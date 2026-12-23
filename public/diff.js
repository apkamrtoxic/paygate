/* Kryo Pay Differentiators — CSV import, fee calculator, commerce suite,
   commerce OS, limit intelligence, setup assistant, free tools, design
   studio, growth, trust center.
   Routes: #/diff (hub) · #/import · #/fee-calculator (public) ·
   #/commerce-suite · #/commerce-os · #/limit-intelligence ·
   #/setup-assistant (public) · #/free-tools (public) ·
   #/design-studio (public) · #/growth · #/trust-center (public)
   Self-contained like premium.js: own api()/T()/esc()/ic(), only relies on
   window.PG_API (config.js), window.svgIcon (icons.js) and, when present,
   window.PGH.langSwitch (app.js). "More tools" menu entry is injected into
   the dashboard .menu-items bar; a fee-calculator teaser is injected on
   the homepage (#/ ) only when a known anchor/main exists. Backend:
   /api/diff/* (seller) and /api/diff-public/* (public). Every page
   degrades gracefully when its API is not deployed yet; public tools keep
   working locally where the maths is client-side. No invented numbers:
   missing data shows honest empty states. */
(function () {
  'use strict';
  var API = (window.PG_API || '').replace(/\/$/, '');
  var bn = function () { return (localStorage.getItem('lang') || 'bn') !== 'en'; };
  var T = function (b, e) { return bn() ? b : e; };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var ic = function (n, s) {
    if (window.svgIcon) return window.svgIcon(n, s || 18);
    if (window.PGH && window.PGH.ic) return window.PGH.ic(n, s || 18);
    return '';
  };
  var tk = function (n) {
    var v = Number(n || 0);
    return '৳' + v.toLocaleString('en-IN', { maximumFractionDigits: v % 1 ? 2 : 0 });
  };
  var root = function () { return document.getElementById('root') || document.body; };
  var routeSeq = 0; /* stale async renders must not overwrite a newer route */
  var $ = function (id) { return document.getElementById(id); };
  var val = function (id) { var e = $(id); return e ? String(e.value || '').trim() : ''; };
  var num = function (id) { return Number(val(id).replace(/,/g, '')) || 0; };

  function api(path, opts) {
    opts = opts || {};
    var tok = localStorage.getItem('tok');
    return fetch(API + path, {
      method: opts.method || (opts.body ? 'POST' : 'GET'),
      headers: Object.assign({ 'Content-Type': 'application/json' },
        tok && !opts.public ? { Authorization: 'Bearer ' + tok } : {}),
      body: opts.body ? JSON.stringify(opts.body) : undefined
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) {
          var e = new Error((bn() ? (j.error_bn || j.error) : j.error) ||
            T('অনুরোধটি সফল হয়নি (' + r.status + '), আবার চেষ্টা করুন',
              'Request failed (' + r.status + '), please try again'));
          e.status = r.status;
          throw e;
        }
        return j;
      });
    }, function () {
      throw new Error(T('সার্ভারে পৌঁছানো যায়নি। ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।',
        'Could not reach the server. Check your connection and try again.'));
    });
  }
  function toast(msg, bad) {
    var d = document.createElement('div');
    d.className = 'df-toast' + (bad ? ' bad' : '');
    d.innerHTML = ic(bad ? 'alert' : 'check', 17) + '<span></span>';
    d.querySelector('span').textContent = msg;
    document.body.appendChild(d);
    setTimeout(function () { d.classList.add('show'); }, 10);
    setTimeout(function () { d.classList.remove('show'); setTimeout(function () { d.remove(); }, 300); }, 3600);
  }
  function copyText(v) {
    var done = function () { toast(T('কপি হয়েছে', 'Copied')); };
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(v).then(done, function () { fallbackCopy(v); done(); });
    } else { fallbackCopy(v); done(); }
  }
  function fallbackCopy(v) {
    var a = document.createElement('textarea');
    a.value = v; a.style.position = 'fixed'; a.style.opacity = '0';
    document.body.appendChild(a); a.select();
    try { document.execCommand('copy'); } catch (e) {}
    a.remove();
  }
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest && ev.target.closest('[data-df-copy]');
    if (b) copyText(b.getAttribute('data-df-copy'));
  });

  /* Public link always on the main frontend URL (same rule as app.js pubUrl). */
  var pubUrl = function (h) { var base=/vercel\.app$/i.test(location.hostname)?'https://kryopay.kesug.com':location.origin; var m=String(h||'').match(/^#\/(c|invoice|pay|shop|subscribe|receipt)\/(.+)$/); if(m){var map={c:'p',invoice:'i',pay:'pay',shop:'s',subscribe:'sub',receipt:'r'};return base+'/'+map[m[1]]+'/'+m[2];} if(/^\/(p|i|pay|s|sub|r)\//.test(String(h||''))) return base+h; return base+'/users/dashboard'+h; };
  var fmtWhen = function (v) {
    if (v == null || v === '') return '—';
    var d = new Date(v);
    return isNaN(d.getTime()) ? String(v) : d.toLocaleString(bn() ? 'bn-BD' : 'en-GB');
  };
  var fmtDate = function (v) {
    if (v == null || v === '') return '—';
    var d = new Date(v);
    return isNaN(d.getTime()) ? String(v) : d.toLocaleDateString(bn() ? 'bn-BD' : 'en-GB');
  };
  /* Tolerant readers: backend shapes may nest under a named key. */
  var arr = function (j, keys) {
    if (Array.isArray(j)) return j;
    if (!j || typeof j !== 'object') return [];
    var ks = keys || ['items', 'data', 'list', 'records', 'results', 'imports',
      'links', 'orders', 'customers', 'methods', 'reviews', 'designs', 'tips',
      'forecast', 'activity', 'numbers', 'limits'];
    for (var i = 0; i < ks.length; i++) if (Array.isArray(j[ks[i]])) return j[ks[i]];
    return [];
  };
  var obj = function (j, key) {
    if (j && key && j[key] && typeof j[key] === 'object' && !Array.isArray(j[key])) return j[key];
    return (j && typeof j === 'object' && !Array.isArray(j)) ? j : {};
  };
  var pick = function (x, names) {
    x = x || {};
    for (var i = 0; i < names.length; i++) {
      var v = x[names[i]];
      if (v != null && v !== '') return v;
    }
    return '';
  };
  /* BN/EN aware text from {bn,en} / *_bn / *_en / plain string. */
  var bi = function (x, base) {
    if (x == null) return '';
    if (typeof x === 'string') return x;
    if (base) return String(pick(x, [base + (bn() ? '_bn' : '_en'), base + '_bn', base + '_en', base]) || '');
    return String(pick(x, [bn() ? 'bn' : 'en', 'bn', 'en', 'text', 'title', 'name', 'label']) || '');
  };
  var badge = function (status) {
    if (!status) return '';
    var s = String(status);
    var cls = /fail|dead|error|rejected|closed|disabled|cancel|full/i.test(s) ? ' bad'
      : /pend|wait|open|process|hold|review|partial|warn/i.test(s) ? ' warn'
      : /ok|done|sent|success|paid|active|enabled|approved|verified|complete|imported/i.test(s) ? ' ok' : '';
    return '<span class="df-badge' + cls + '">' + esc(s.replace(/_/g, ' ')) + '</span>';
  };
  var row = function (title, meta, status, actions) {
    var m = (meta || []).filter(function (x) { return x != null && x !== ''; });
    return '<li><div class="df-row-main"><b>' + esc(title || '—') + '</b>' +
      (m.length ? '<small>' + esc(m.join(' · ')) + '</small>' : '') + '</div>' +
      badge(status) +
      (actions ? '<span class="df-row-act">' + actions + '</span>' : '') + '</li>';
  };
  var rowsOrEmpty = function (items, render, emptyMsg) {
    if (!items.length) return '<p class="df-muted">' +
      esc(emptyMsg || T('এখনো কিছু নেই', 'Nothing here yet')) + '</p>';
    return '<ul class="df-rows">' + items.slice(0, 50).map(render).join('') + '</ul>';
  };
  var copyBtn = function (v, label) {
    return '<button type="button" class="df-btn small ghost" data-df-copy="' + esc(v) + '">' +
      ic('copy', 15) + esc(label || T('কপি করুন', 'Copy')) + '</button>';
  };
  var linkBox = function (url, label) {
    if (!url) return '';
    return '<div class="df-linkbox"><code>' + esc(url) + '</code>' + copyBtn(url, label) +
      '<a class="df-btn small" href="' + esc(url) + '" target="_blank" rel="noopener">' +
      ic('arrow', 15) + T('খুলুন', 'Open') + '</a></div>';
  };
  var fullUrl = function (u) {
    u = String(u || '').trim();
    if (!u) return '';
    if (u.indexOf('#/') > -1) return pubUrl(u.slice(u.indexOf('#')));
    if (/^https?:\/\//i.test(u)) return u;
    return pubUrl('#/c/' + encodeURIComponent(u.replace(/^\/+/, '')));
  };
  var resultUrl = function (j) {
    return fullUrl(pick(j, ['url', 'link', 'checkoutUrl', 'paymentUrl', 'shareUrl']) ||
      pick(obj(j, 'item'), ['url', 'link', 'checkoutUrl']) ||
      pick(obj(j, 'data'), ['url', 'link', 'checkoutUrl']));
  };
  function busy(btn, label) {
    if (!btn) return function () {};
    var old = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = ic('loader', 16) + esc(label || T('অপেক্ষা করুন…', 'Please wait…'));
    return function () { btn.disabled = false; btn.innerHTML = old; };
  }
  function postAct(path, body, okMsg, rerender, btn) {
    var done = busy(btn);
    return api(path, { body: body || {} }).then(function (j) {
      toast(okMsg);
      if (rerender) rerender(j);
      return j;
    }).catch(function (e) { toast(e.message, 1); }).then(done);
  }
  var barRow = function (label, valueText, pct, cls) {
    var p = Math.max(0, Math.min(100, Number(pct) || 0));
    return '<div class="df-bar-row"><div class="df-bar-top"><span>' + esc(label) +
      '</span><span>' + esc(valueText) + '</span></div>' +
      '<div class="df-bar" role="progressbar" aria-valuenow="' + Math.round(p) +
      '" aria-valuemin="0" aria-valuemax="100"><i class="' + (cls || '') +
      '" style="width:' + p + '%"></i></div></div>';
  };
  var stat = function (value, label, cls) {
    return '<div class="df-stat ' + (cls || '') + '"><b>' + esc(value) +
      '</b><span>' + esc(label) + '</span></div>';
  };

  /* ---------- shell (mirrors app.js page(): brand, language, theme) ---------- */
  function shell(inner, opts) {
    opts = opts || {};
    document.body.classList.toggle('dark', localStorage.getItem('theme') === 'dark');
    document.documentElement.lang = bn() ? 'bn' : 'en';
    var lang = (window.PGH && window.PGH.langSwitch) ? window.PGH.langSwitch() : '';
    var logged = !!localStorage.getItem('tok');
    var out = logged
      ? '<button type="button" class="top-link" data-act="logout">' + ic('logout', 18) +
        '<span>' + T('লগআউট', 'Log out') + '</span></button>' : '';
    var tabs = '<nav class="df-tabs" aria-label="' + T('আরও টুল', 'More tools') + '">' +
      (logged ? '<a href="/users/dashboard">' + ic('home', 16) + T('ড্যাশবোর্ড', 'Dashboard') + '</a>' : '') +
      '<a href="/users/diff"' + (opts.tab === 'hub' ? ' class="on" aria-current="page"' : '') + '>' +
        ic('tools', 16) + T('আরও টুল', 'More tools') + '</a>' +
      (opts.tab && opts.tab !== 'hub'
        ? '<a class="on" aria-current="page">' + ic(opts.tabIcon || 'tools', 16) + esc(opts.tab) + '</a>' : '') +
      '</nav>';
    root().innerHTML =
      '<header class="topbar' + (logged ? ' wide' : '') + '">' +
      '<a class="brand" href="index.html" aria-label="Kryo Pay"><img class="logo-mark" src="assets/brand/logo-mark.png" alt="Kryo Pay" width="38" height="38"><span class="brand-name">Kryo Pay</span></a>' +
      '<div class="tr">' + lang +
      '<button type="button" class="theme-btn" data-theme-toggle aria-label="' + T('ডার্ক মোড', 'Dark mode') + '">' +
        ic(localStorage.getItem('theme') === 'dark' ? 'sun' : 'moon', 17) + '</button>' + out + '</div></header>' +
      '<main class="df-wrap' + (opts.narrow ? ' narrow' : '') + '">' + tabs + inner + '</main>';
    window.scrollTo(0, 0);
  }
  var head = function (icon, title, desc) {
    return '<div class="df-head"><h1>' + ic(icon, 25) + esc(title) + '</h1>' +
      (desc ? '<p class="df-muted">' + esc(desc) + '</p>' : '') + '</div>';
  };
  var loading = function (opts) {
    shell('<div class="df-card df-center"><p class="df-muted">' +
      T('লোড হচ্ছে…', 'Loading…') + '</p></div>', opts);
  };
  var errCard = function (e, opts, retryHash) {
    shell('<div class="df-card df-center"><div class="df-err-ic">' + ic('alert', 26) + '</div>' +
      '<h1>' + T('কিছু একটা সমস্যা হয়েছে', 'Something went wrong') + '</h1>' +
      '<p class="df-err">' + esc(e.message || e) + '</p>' +
      '<p class="df-muted">' + T('এই ফিচারটি এখনো চালু না থাকলে কিছুক্ষণ পরে আবার দেখুন।',
        'If this feature is not live yet, please check back shortly.') + '</p>' +
      '<p class="df-actions" style="justify-content:center">' +
      (retryHash ? '<a class="df-btn" href="' + retryHash + '">' + ic('refresh', 16) +
        T('আবার চেষ্টা করুন', 'Try again') + '</a>' : '') +
      '<a class="df-btn ghost" href="/users/diff">' + ic('tools', 16) + T('আরও টুল', 'More tools') + '</a>' +
      '<a class="df-btn ghost" href="index.html">' + T('হোমে ফিরুন', 'Back home') + '</a></p></div>', opts);
  };
  function requireLogin() {
    if (localStorage.getItem('tok')) return true;
    KP_LOC.hash = '#/login';
    return false;
  }
  /* Standard seller page: login, loading, fetch, render, graceful error. */
  function page(opts, fetcher, render) {
    if (!requireLogin()) return;
    var seq = ++routeSeq;
    var shellOpts = { tab: opts.tab, tabIcon: opts.icon };
    loading(shellOpts);
    Promise.resolve().then(fetcher).then(function (data) {
      if (seq !== routeSeq) return;
      shell(head(opts.icon, opts.title, opts.desc) + render(data), shellOpts);
      if (opts.bind) opts.bind(data, seq);
    }).catch(function (e) {
      if (seq === routeSeq) errCard(e, shellOpts, opts.hash);
    });
  }
  /* Public page: no login; render immediately, fetch fills in. */
  function publicPage(opts, inner, bind) {
    routeSeq++;
    shell(head(opts.icon, opts.title, opts.desc) + inner,
      { tab: opts.tab, tabIcon: opts.icon, narrow: opts.narrow });
    if (bind) bind(routeSeq);
  }
  var field = function (id, label, inputHtml, hint) {
    return '<label class="df-field"><span>' + esc(label) + '</span>' + inputHtml +
      (hint ? '<small>' + esc(hint) + '</small>' : '') + '</label>';
  };
  var inp = function (id, attrs) { return '<input id="' + id + '" ' + (attrs || '') + '>'; };

  /* ================= HUB ================= */
  var FEATURES = [
    ['#/import', 'upload', 'CSV ইমপোর্ট', 'CSV import', 0,
      'অন্য জায়গা থেকে গ্রাহক, প্রোডাক্ট বা পেমেন্টের তালিকা একবারে আনুন',
      'Bring customers, products or payments in from elsewhere in one go'],
    ['#/fee-calculator', 'percent', 'ফি ক্যালকুলেটর', 'Fee calculator', 1,
      'শতকরা ফির সাথে Kryo Pay-এর নির্দিষ্ট প্ল্যানের খরচ তুলনা করুন',
      'Compare percentage fees with Kryo Pay flat plan pricing'],
    ['#/commerce-suite', 'shop', 'কমার্স স্যুট', 'Commerce suite', 0,
      'Facebook কমেন্ট লিংক, WhatsApp ক্যাটালগ আর COD অগ্রিম পেমেন্ট',
      'Facebook comment links, WhatsApp catalog and COD advance payments'],
    ['#/commerce-os', 'layers', 'কমার্স OS', 'Commerce OS', 0,
      'দোকানের সবকিছু — অর্ডার, পেমেন্ট, স্টক — এক নজরে',
      'Your whole shop — orders, payments, stock — at a glance'],
    ['#/limit-intelligence', 'activity', 'লিমিট ইন্টেলিজেন্স', 'Limit intelligence', 0,
      'কোন নম্বরে কত লিমিট বাকি, কবে পূর্ণ হতে পারে — আগেই জানুন',
      'See remaining limit per number and when it may fill up'],
    ['#/setup-assistant', 'wrench', 'সেটআপ সহকারী', 'Setup assistant', 1,
      'আপনার প্ল্যাটফর্ম বেছে নিন, ধাপে ধাপে বাংলায় গাইড পান',
      'Pick your platform and get a step-by-step guided setup'],
    ['#/free-tools', 'tools', 'ফ্রি টুলস', 'Free tools', 1,
      'QR জেনারেটর, ফি ক্যালকুলেটর আর ইনভয়েস মেকার — অ্যাকাউন্ট ছাড়াই',
      'QR generator, fee calculator and invoice maker — no account needed'],
    ['#/design-studio', 'palette', 'ডিজাইন স্টুডিও', 'Design studio', 1,
      '১০টি চেকআউট, ১০টি ড্যাশবোর্ড থিম আর ১০টি ইনভয়েস ডিজাইন দেখুন',
      'Browse 10 checkout, 10 dashboard and 10 invoice designs'],
    ['#/growth', 'trend', 'গ্রোথ', 'Growth', 0,
      'বিক্রির পূর্বাভাস, সেরা গ্রাহক আর মাধ্যম অনুযায়ী বিক্রি',
      'Sales forecast, best customers and sales by method'],
    ['#/trust-center', 'shield', 'ট্রাস্ট সেন্টার', 'Trust center', 1,
      'আপটাইম, নিরাপত্তা, যাচাইকৃত মার্চেন্ট আর রিভিউ — স্বচ্ছভাবে',
      'Uptime, security, verified merchants and reviews — in the open']
  ];
  function hub() {
    document.title = T('আরও টুল', 'More tools') + ' — Kryo Pay';
    routeSeq++;
    shell(head('tools', T('আরও টুল', 'More tools'),
      T('Kryo Pay-এর বাড়তি সুবিধাগুলো এক জায়গায়। যেগুলোতে “সবার জন্য” লেখা, সেগুলো অ্যাকাউন্ট ছাড়াই ব্যবহার করা যায়।',
        'Every extra Kryo Pay tool in one place. Ones marked “For everyone” work without an account.')) +
      '<div class="df-hub">' + FEATURES.map(function (f) {
        return '<a class="df-card df-tile" href="' + f[0] + '">' +
          '<span class="df-tile-ic">' + ic(f[1], 23) + '</span>' +
          '<b>' + esc(T(f[2], f[3])) + ' ' + ic('arrow', 15) + '</b>' +
          '<p>' + esc(T(f[5], f[6])) + '</p>' +
          (f[4] ? '<span class="df-pub">' + T('সবার জন্য', 'For everyone') + '</span>' : '') +
          '</a>';
      }).join('') + '</div>', { tab: 'hub' });
  }

  /* ================= CSV IMPORT ================= */
  var IMPORT_TYPES = [
    ['customers', 'গ্রাহক', 'Customers', 'name,phone,email'],
    ['products', 'প্রোডাক্ট', 'Products', 'name,price,stock'],
    ['payments', 'পেমেন্ট', 'Payments', 'phone,amount,method,trxid'],
    ['orders', 'অর্ডার', 'Orders', 'customer,phone,amount,status']
  ];
  function importPage() {
    var render = function (data) {
      var history = arr(data.history, ['imports', 'items', 'data', 'list']);
      return '<div class="df-grid"><section class="df-card">' +
        '<h2>' + ic('upload', 18) + T('CSV ইমপোর্ট করুন', 'Import a CSV') + '</h2>' +
        '<p class="df-muted">' + T('ফাইল বাছুন অথবা CSV লেখা সরাসরি পেস্ট করুন। প্রথম সারিতে কলামের নাম থাকতে হবে।',
          'Choose a file or paste CSV text directly. The first row must be the column headers.') + '</p>' +
        field('df-im-type', T('কী ইমপোর্ট করবেন?', 'What are you importing?'),
          '<select id="df-im-type">' + IMPORT_TYPES.map(function (x) {
            return '<option value="' + x[0] + '">' + esc(T(x[1], x[2])) + '</option>';
          }).join('') + '</select>',
          T('প্রত্যাশিত হেডার', 'Expected header') + ': <span id="df-im-hint">name,phone,email</span>') +
        field('df-im-file', T('CSV ফাইল', 'CSV file'),
          inp('df-im-file', 'type="file" accept=".csv,text/csv,text/plain"')) +
        field('df-im-csv', T('অথবা CSV পেস্ট করুন', 'Or paste the CSV'),
          '<textarea id="df-im-csv" rows="8" spellcheck="false" placeholder="name,phone,email"></textarea>',
          '<span id="df-im-count"></span>') +
        '<button type="button" class="df-btn big" id="df-im-go">' + ic('upload', 17) +
          T('ইমপোর্ট শুরু করুন', 'Start import') + '</button>' +
        '<div id="df-im-result"></div>' +
        '</section>' +
        '<section class="df-card"><h2>' + ic('history', 18) +
          T('আগের ইমপোর্ট', 'Previous imports') + '</h2>' +
          (data.historyErr ? '<p class="df-muted">' + esc(data.historyErr) + '</p>' :
            rowsOrEmpty(history, function (h) {
              var ok = pick(h, ['imported', 'success', 'ok', 'count']);
              var bad = pick(h, ['skipped', 'failed', 'errors']);
              return row(bi(h, 'type') || pick(h, ['type', 'kind']) || T('ইমপোর্ট', 'Import'),
                [pick(h, ['createdAt', 'at', 'date']) ? fmtWhen(pick(h, ['createdAt', 'at', 'date'])) : '',
                 ok !== '' ? T('সফল', 'Imported') + ' ' + ok : '',
                 bad !== '' && Number(bad) ? T('বাদ', 'Skipped') + ' ' + bad : ''],
                pick(h, ['status', 'state']));
            }, T('এখনো কোনো ইমপোর্ট হয়নি', 'No imports yet'))) +
        '</section></div>';
    };
    page({
      icon: 'upload', tab: T('ইমপোর্ট', 'Import'), hash: '#/import',
      title: T('CSV ইমপোর্ট', 'CSV import'),
      desc: T('অন্য সিস্টেম থেকে গ্রাহক, প্রোডাক্ট, পেমেন্ট বা অর্ডারের তালিকা একবারে Kryo Pay-তে আনুন।',
        'Bring customer, product, payment or order lists into Kryo Pay from another system.'),
      bind: function () {
        var typeSel = $('df-im-type'), csvBox = $('df-im-csv');
        var syncHint = function () {
          var x = IMPORT_TYPES.filter(function (i) { return i[0] === typeSel.value; })[0];
          if (x) { $('df-im-hint').textContent = x[3]; csvBox.placeholder = x[3]; }
        };
        var syncCount = function () {
          var lines = csvBox.value.split(/\r?\n/).filter(function (l) { return l.trim(); });
          $('df-im-count').textContent = lines.length
            ? T('মোট সারি (হেডারসহ)', 'Rows including header') + ': ' + lines.length : '';
        };
        typeSel.onchange = syncHint; syncHint();
        csvBox.oninput = syncCount;
        $('df-im-file').onchange = function () {
          var f = this.files && this.files[0];
          if (!f) return;
          if (f.size > 2 * 1024 * 1024) {
            toast(T('ফাইলটি ২ MB-এর বড় — ছোট করে আবার চেষ্টা করুন',
              'That file is over 2 MB — please split it and try again'), 1);
            return;
          }
          var r = new FileReader();
          r.onload = function () { csvBox.value = String(r.result || ''); syncCount(); };
          r.onerror = function () {
            toast(T('ফাইলটি পড়া যায়নি', 'Could not read that file'), 1);
          };
          r.readAsText(f);
        };
        $('df-im-go').onclick = function () {
          var csv = csvBox.value.trim();
          if (!csv) return toast(T('আগে ফাইল বাছুন বা CSV পেস্ট করুন',
            'Choose a file or paste CSV first'), 1);
          var btn = this, done = busy(btn, T('ইমপোর্ট হচ্ছে…', 'Importing…'));
          api('/api/diff/import', { body: { type: typeSel.value, csv: csv } })
            .then(function (j) {
              var ok = pick(j, ['imported', 'success', 'ok', 'count', 'created']);
              var skipped = pick(j, ['skipped', 'failed', 'errorCount']);
              var errors = arr(j, ['errors', 'errorRows', 'problems']);
              $('df-im-result').innerHTML =
                '<div class="df-note good"><b>' + ic('check', 16) + ' ' +
                esc(T('ইমপোর্ট শেষ', 'Import finished')) + '</b><br>' +
                (ok !== '' ? esc(T('সফলভাবে যোগ হয়েছে', 'Imported')) + ': <b>' + esc(ok) + '</b> ' : '') +
                (skipped !== '' && Number(skipped)
                  ? '· ' + esc(T('বাদ গেছে', 'Skipped')) + ': <b>' + esc(skipped) + '</b>' : '') +
                (bi(j, 'message') ? '<br>' + esc(bi(j, 'message')) : '') + '</div>' +
                (errors.length ? '<h3>' + T('যেসব সারিতে সমস্যা', 'Rows with problems') + '</h3>' +
                  '<ul class="df-rows">' + errors.slice(0, 20).map(function (e) {
                    return row(typeof e === 'string' ? e
                      : (T('সারি', 'Row') + ' ' + (pick(e, ['row', 'line']) || '?')),
                      [typeof e === 'string' ? '' : bi(e, 'message') || pick(e, ['error', 'reason'])],
                      'error');
                  }).join('') + '</ul>' : '');
              toast(T('ইমপোর্ট শেষ হয়েছে', 'Import finished'));
            })
            .catch(function (e) {
              $('df-im-result').innerHTML = '<div class="df-note"><b>' +
                esc(T('ইমপোর্ট হয়নি', 'Import did not go through')) + '</b><br>' +
                esc(e.message) + '</div>';
            }).then(done);
        };
      }
    }, function () {
      return api('/api/diff/imports').then(function (j) { return { history: j }; },
        function (e) { return { historyErr: e.message }; });
    }, render);
  }

  /* ================= FEE CALCULATOR (public) ================= */
  function feeCalcLocal(sales, compPct, compFlat, kryoFee, kryoPct) {
    var comp = sales * compPct / 100 + compFlat;
    var kryo = kryoFee + sales * kryoPct / 100;
    return { comp: comp, kryo: kryo, save: comp - kryo };
  }
  function feeCalculator() {
    var inner = '<div class="df-grid"><section class="df-card">' +
      '<h2>' + ic('percent', 18) + T('আপনার হিসাব বসান', 'Enter your numbers') + '</h2>' +
      field('df-fc-sales', T('মাসিক বিক্রি (৳)', 'Monthly sales (৳)'),
        '<input type="range" id="df-fc-sales-range" min="10000" max="2000000" step="5000" value="300000">' +
        inp('df-fc-sales', 'type="number" min="0" step="any" inputmode="decimal" value="300000"')) +
      '<div class="df-row2">' +
        field('df-fc-comp-pct', T('অন্য গেটওয়ের ফি (%)', 'Other gateway fee (%)'),
          inp('df-fc-comp-pct', 'type="number" min="0" max="30" step="0.1" inputmode="decimal" value="2.5"'),
          T('এটি আপনার ধারণা — নিজে যাচাই করে বদলে নিন।',
            'This is your assumption — verify it and change it.')) +
        field('df-fc-comp-flat', T('অন্য গেটওয়ের মাসিক ফি (৳)', 'Other gateway monthly fee (৳)'),
          inp('df-fc-comp-flat', 'type="number" min="0" step="any" inputmode="decimal" value="0"')) +
      '</div>' +
      '<div class="df-row2">' +
        field('df-fc-plan', T('Kryo Pay প্ল্যান', 'Kryo Pay plan'),
          '<select id="df-fc-plan">' +
          '<option value="499">' + T('স্টার্টার — ৳৪৯৯/মাস', 'Starter — ৳499/month') + '</option>' +
          '<option value="999" selected>' + T('প্রো — ৳৯৯৯/মাস', 'Pro — ৳999/month') + '</option>' +
          '<option value="1499">' + T('বিজনেস — ৳১,৪৯৯/মাস', 'Business — ৳1,499/month') + '</option>' +
          '</select>') +
        field('df-fc-kryo-pct', T('Kryo Pay লেনদেন ফি (%)', 'Kryo Pay transaction fee (%)'),
          inp('df-fc-kryo-pct', 'type="number" min="0" max="30" step="0.1" inputmode="decimal" value="0"'),
          T('Kryo Pay লেনদেন থেকে কাটে না — শুধু প্ল্যানের মূল্য।',
            'Kryo Pay deducts nothing per transaction — plan price only.')) +
      '</div>' +
      '<div class="df-note">' + ic('alert', 15) + ' <b>' +
        T('সৎ নোট:', 'Honest note:') + '</b> ' +
        T('অন্য গেটওয়ের শতকরা হারটি এখানে শুধু একটি ধারণা, কোনো নির্দিষ্ট কোম্পানির প্রকাশিত মূল্য নয়। সিদ্ধান্তের আগে তাদের আসল হার যাচাই করুন। আপনার ওয়ালেট প্রদানকারী (bKash/Nagad ইত্যাদি) নিজে কোনো চার্জ নিলে তা দুই ক্ষেত্রেই প্রযোজ্য হবে।',
          'The other gateway percentage here is only an assumption, not any specific company’s published price. Verify their real rate before deciding. If your wallet provider (bKash/Nagad etc.) charges its own fee, that applies either way.') +
      '</div></section>' +
      '<section class="df-card"><h2>' + ic('chart', 18) +
        T('মাসিক খরচের তুলনা', 'Monthly cost comparison') + '</h2>' +
        '<div id="df-fc-out"></div>' +
        '<p class="df-actions"><a class="df-btn" href="/users/register">' + ic('arrow', 16) +
          T('৩ দিনের ফ্রি ট্রায়াল শুরু করুন', 'Start the 3-day free trial') + '</a>' +
          '<a class="df-btn ghost" href="/pricing">' + T('প্ল্যানের মূল্য দেখুন', 'See plan pricing') + '</a></p>' +
      '</section></div>';
    publicPage({
      icon: 'percent', tab: T('ফি ক্যালকুলেটর', 'Fee calculator'),
      title: T('ফি ক্যালকুলেটর', 'Fee calculator'),
      desc: T('শতকরা ফি দিলে মাসে কত যায়, আর Kryo Pay-এর নির্দিষ্ট প্ল্যানে কত — নিজের সংখ্যা বসিয়ে দেখুন।',
        'See what percentage fees cost you monthly versus a flat Kryo Pay plan — with your own numbers.')
    }, inner, function (seq) {
      var timer = null;
      var paint = function (r, fromServer) {
        var max = Math.max(r.comp, r.kryo, 1);
        var save = r.save;
        $('df-fc-out').innerHTML =
          barRow(T('অন্য গেটওয়ে (আপনার ধারণা অনুযায়ী)', 'Other gateway (your assumption)'),
            tk(r.comp) + T('/মাস', '/month'), r.comp / max * 100, 'alt') +
          barRow('Kryo Pay', tk(r.kryo) + T('/মাস', '/month'), r.kryo / max * 100, '') +
          '<div class="df-stats">' +
            stat(tk(Math.abs(save)), save >= 0
              ? T('মাসে সাশ্রয়', 'Saved per month')
              : T('মাসে বেশি খরচ', 'Extra per month'), save >= 0 ? 'good' : 'bad') +
            stat(tk(Math.abs(save * 12)), save >= 0
              ? T('বছরে সাশ্রয়', 'Saved per year')
              : T('বছরে বেশি খরচ', 'Extra per year'), save >= 0 ? 'good' : 'bad') +
          '</div>' +
          (save < 0 ? '<p class="df-muted">' +
            T('এই বিক্রির পরিমাণে শতকরা ফি-ই সস্তা হতে পারে — বিক্রি বাড়লে হিসাব বদলে যাবে। স্লাইডার বাড়িয়ে দেখুন।',
              'At this sales level a percentage fee may genuinely be cheaper — the maths flips as sales grow. Try moving the slider up.') + '</p>' : '') +
          '<p class="df-muted" style="font-size:12.5px">' + (fromServer
            ? T('হিসাব সার্ভার থেকে যাচাই করা হয়েছে।', 'Figures verified by the server.')
            : T('হিসাব আপনার ব্রাউজারেই করা হয়েছে।', 'Calculated right here in your browser.')) + '</p>';
      };
      var calc = function () {
        var sales = num('df-fc-sales'), compPct = num('df-fc-comp-pct'),
          compFlat = num('df-fc-comp-flat'), kryoFee = num('df-fc-plan'),
          kryoPct = num('df-fc-kryo-pct');
        paint(feeCalcLocal(sales, compPct, compFlat, kryoFee, kryoPct), false);
        clearTimeout(timer);
        timer = setTimeout(function () {
          api('/api/diff-public/fee-calc', {
            public: true,
            body: { monthlySales: sales, competitorPercent: compPct,
              competitorFlat: compFlat, kryoMonthlyFee: kryoFee, kryoPercent: kryoPct }
          }).then(function (j) {
            if (seq !== routeSeq || !$('df-fc-out')) return;
            var comp = pick(j, ['competitorCost', 'competitor', 'otherCost', 'compCost']);
            var kryo = pick(j, ['kryoCost', 'kryo', 'ourCost']);
            if (comp === '' || kryo === '') return; /* keep local figures */
            paint({ comp: Number(comp), kryo: Number(kryo),
              save: Number(pick(j, ['savings', 'save', 'difference']) || (Number(comp) - Number(kryo))) }, true);
          }).catch(function () { /* local figures already shown */ });
        }, 600);
      };
      ['df-fc-sales', 'df-fc-comp-pct', 'df-fc-comp-flat', 'df-fc-plan', 'df-fc-kryo-pct']
        .forEach(function (id) { $(id).addEventListener('input', calc); $(id).addEventListener('change', calc); });
      $('df-fc-sales-range').addEventListener('input', function () {
        $('df-fc-sales').value = this.value; calc();
      });
      $('df-fc-sales').addEventListener('input', function () {
        $('df-fc-sales-range').value = Math.min(2000000, Math.max(10000, num('df-fc-sales') || 10000));
      });
      calc();
    });
  }

  /* ================= COMMERCE SUITE ================= */
  function commerceSuite() {
    var tab = 'fb';
    var render = function (data) {
      var j = data.commerce || {};
      var fbLinks = arr(j, ['fbLinks', 'facebookLinks', 'commentLinks']);
      var catalogs = arr(j, ['catalogs', 'waCatalogs', 'whatsappCatalogs']);
      var cods = arr(j, ['codOrders', 'cod', 'codLinks']);
      var tabs = [['fb', 'message', T('Facebook কমেন্ট লিংক', 'Facebook comment link')],
        ['wa', 'send', T('WhatsApp ক্যাটালগ', 'WhatsApp catalog')],
        ['cod', 'truck', T('COD অগ্রিম', 'COD advance')]];
      var pane = '';
      if (tab === 'fb') {
        pane = '<p class="df-muted">' + T('পোস্টের কমেন্টে এই লিংকটি পিন করে রাখুন — গ্রাহক ক্লিক করলেই সরাসরি চেকআউটে যাবে। চাইলে অটো-রিপ্লাই লেখাটাও কপি করে রাখুন।',
          'Pin this link in your post comments — customers land straight on checkout. Copy the ready reply text too.') + '</p>' +
          '<div class="df-row2">' +
            field('df-cs-fb-name', T('প্রোডাক্টের নাম', 'Product name'),
              inp('df-cs-fb-name', 'maxlength="120" placeholder="' + T('যেমন: সুতি পাঞ্জাবি', 'e.g. Cotton panjabi') + '"')) +
            field('df-cs-fb-price', T('দাম (৳)', 'Price (৳)'),
              inp('df-cs-fb-price', 'type="number" min="0" step="any" inputmode="decimal" placeholder="850"')) +
          '</div>' +
          '<div class="df-row2">' +
            field('df-cs-fb-keyword', T('কমেন্ট কীওয়ার্ড (ঐচ্ছিক)', 'Comment keyword (optional)'),
              inp('df-cs-fb-keyword', 'maxlength="40" placeholder="' + T('যেমন: দাম', 'e.g. price') + '"')) +
            field('df-cs-fb-post', T('Facebook পোস্টের লিংক (ঐচ্ছিক)', 'Facebook post link (optional)'),
              inp('df-cs-fb-post', 'type="url" maxlength="300" placeholder="https://facebook.com/..."')) +
          '</div>' +
          '<button type="button" class="df-btn big" id="df-cs-fb-go">' + ic('link', 17) +
            T('কমেন্ট লিংক তৈরি করুন', 'Create comment link') + '</button>' +
          '<div id="df-cs-fb-out"></div>' +
          '<h3>' + T('আগে তৈরি লিংক', 'Previously created') + '</h3>' +
          rowsOrEmpty(fbLinks, function (x) {
            var u = fullUrl(pick(x, ['url', 'link', 'checkoutUrl']));
            return row(pick(x, ['name', 'product', 'title']) || T('Facebook লিংক', 'Facebook link'),
              [pick(x, ['price', 'amount']) !== '' ? tk(pick(x, ['price', 'amount'])) : '',
               pick(x, ['keyword']) ? T('কীওয়ার্ড', 'Keyword') + ': ' + pick(x, ['keyword']) : '',
               pick(x, ['createdAt', 'at']) ? fmtWhen(pick(x, ['createdAt', 'at'])) : ''],
              pick(x, ['status']), u ? copyBtn(u) : '');
          }, T('এখনো কোনো Facebook লিংক তৈরি হয়নি', 'No Facebook links created yet'));
      } else if (tab === 'wa') {
        pane = '<p class="df-muted">' + T('প্রোডাক্টের তালিকা থেকে WhatsApp-এ শেয়ার করার মতো ক্যাটালগ লিংক ও মেসেজ তৈরি করুন।',
          'Turn a product list into a catalog link and message ready to share on WhatsApp.') + '</p>' +
          field('df-cs-wa-name', T('ক্যাটালগের নাম', 'Catalog name'),
            inp('df-cs-wa-name', 'maxlength="120" placeholder="' + T('যেমন: ঈদ কালেকশন', 'e.g. Eid collection') + '"')) +
          field('df-cs-wa-items', T('প্রোডাক্ট (প্রতি লাইনে: নাম | দাম)', 'Products (one per line: name | price)'),
            '<textarea id="df-cs-wa-items" rows="6" spellcheck="false" placeholder="' +
            T('সুতি পাঞ্জাবি | 850', 'Cotton panjabi | 850') + '&#10;' +
            T('লিনেন শার্ট | 650', 'Linen shirt | 650') + '"></textarea>') +
          '<button type="button" class="df-btn big" id="df-cs-wa-go">' + ic('send', 17) +
            T('ক্যাটালগ তৈরি করুন', 'Create catalog') + '</button>' +
          '<div id="df-cs-wa-out"></div>' +
          '<h3>' + T('আগে তৈরি ক্যাটালগ', 'Previously created') + '</h3>' +
          rowsOrEmpty(catalogs, function (x) {
            var u = fullUrl(pick(x, ['url', 'link', 'catalogUrl']));
            var n = pick(x, ['itemCount', 'count']) ||
              (Array.isArray(x.items) ? x.items.length : '');
            return row(pick(x, ['name', 'title']) || T('WhatsApp ক্যাটালগ', 'WhatsApp catalog'),
              [n !== '' ? n + ' ' + T('টি প্রোডাক্ট', 'products') : '',
               pick(x, ['createdAt', 'at']) ? fmtWhen(pick(x, ['createdAt', 'at'])) : ''],
              pick(x, ['status']), u ? copyBtn(u) : '');
          }, T('এখনো কোনো ক্যাটালগ তৈরি হয়নি', 'No catalogs created yet'));
      } else {
        pane = '<p class="df-muted">' + T('ক্যাশ অন ডেলিভারির আগে ছোট অগ্রিম (যেমন ডেলিভারি চার্জ) নিলে ভুয়া অর্ডার অনেক কমে। গ্রাহককে এই লিংক পাঠান।',
          'Taking a small advance (like the delivery charge) before cash-on-delivery cuts fake orders sharply. Send the customer this link.') + '</p>' +
          '<div class="df-row2">' +
            field('df-cs-cod-amount', T('অর্ডারের মোট (৳)', 'Order total (৳)'),
              inp('df-cs-cod-amount', 'type="number" min="0" step="any" inputmode="decimal" placeholder="1250"')) +
            field('df-cs-cod-advance', T('অগ্রিম (৳)', 'Advance (৳)'),
              inp('df-cs-cod-advance', 'type="number" min="0" step="any" inputmode="decimal" placeholder="120"'),
              T('সাধারণত ডেলিভারি চার্জের সমান রাখা হয়।', 'Usually set to the delivery charge.')) +
          '</div>' +
          '<div class="df-row2">' +
            field('df-cs-cod-name', T('গ্রাহকের নাম (ঐচ্ছিক)', 'Customer name (optional)'),
              inp('df-cs-cod-name', 'maxlength="80"')) +
            field('df-cs-cod-phone', T('গ্রাহকের মোবাইল (ঐচ্ছিক)', 'Customer mobile (optional)'),
              inp('df-cs-cod-phone', 'type="tel" maxlength="20" placeholder="01XXXXXXXXX"')) +
          '</div>' +
          '<button type="button" class="df-btn big" id="df-cs-cod-go">' + ic('truck', 17) +
            T('অগ্রিম পেমেন্ট লিংক তৈরি করুন', 'Create advance payment link') + '</button>' +
          '<div id="df-cs-cod-out"></div>' +
          '<h3>' + T('আগের COD অগ্রিম', 'Previous COD advances') + '</h3>' +
          rowsOrEmpty(cods, function (x) {
            var u = fullUrl(pick(x, ['url', 'link', 'checkoutUrl']));
            return row(pick(x, ['customer', 'name', 'phone']) || T('COD অর্ডার', 'COD order'),
              [pick(x, ['amount', 'total']) !== '' ? T('মোট', 'Total') + ' ' + tk(pick(x, ['amount', 'total'])) : '',
               pick(x, ['advance', 'advanceAmount']) !== '' ? T('অগ্রিম', 'Advance') + ' ' + tk(pick(x, ['advance', 'advanceAmount'])) : '',
               pick(x, ['createdAt', 'at']) ? fmtWhen(pick(x, ['createdAt', 'at'])) : ''],
              pick(x, ['status', 'state']), u ? copyBtn(u) : '');
          }, T('এখনো কোনো COD অগ্রিম তৈরি হয়নি', 'No COD advances created yet'));
      }
      return '<section class="df-card">' +
        '<nav class="df-tabs" role="tablist">' + tabs.map(function (x) {
          return '<button type="button" role="tab" data-df-cs-tab="' + x[0] + '"' +
            (tab === x[0] ? ' class="on" aria-selected="true"' : ' aria-selected="false"') +
            '>' + ic(x[1], 16) + esc(x[2]) + '</button>';
        }).join('') + '</nav>' + pane + '</section>';
    };
    var bind = function (data) {
      document.querySelectorAll('[data-df-cs-tab]').forEach(function (b) {
        b.onclick = function () {
          tab = b.getAttribute('data-df-cs-tab');
          shell(head('shop', T('কমার্স স্যুট', 'Commerce suite'),
            T('Facebook, WhatsApp আর COD — যেখানে বিক্রি করেন, সেখান থেকেই পেমেন্ট নিন।',
              'Facebook, WhatsApp and COD — take payment wherever you sell.')) +
            render(data), { tab: T('কমার্স স্যুট', 'Commerce suite'), tabIcon: 'shop' });
          bind(data);
        };
      });
      var resultInto = function (id, j, extra) {
        var u = resultUrl(j);
        $(id).innerHTML = '<div class="df-note good"><b>' + ic('check', 16) + ' ' +
          esc(T('তৈরি হয়েছে', 'Created')) + '</b>' +
          (bi(j, 'message') ? '<br>' + esc(bi(j, 'message')) : '') + '</div>' +
          linkBox(u) + (extra || '');
      };
      if ($('df-cs-fb-go')) $('df-cs-fb-go').onclick = function () {
        var name = val('df-cs-fb-name'), price = num('df-cs-fb-price');
        if (!name || !price) return toast(T('প্রোডাক্টের নাম ও দাম দিন',
          'Enter the product name and price'), 1);
        var btn = this, done = busy(btn);
        api('/api/diff/commerce/fb-link', { body: {
          name: name, price: price, amount: price,
          keyword: val('df-cs-fb-keyword'), postUrl: val('df-cs-fb-post')
        } }).then(function (j) {
          var u = resultUrl(j);
          var reply = bi(j, 'reply') || pick(j, ['replyText', 'commentText']) ||
            (T('ধন্যবাদ! অর্ডার করতে এই লিংকে পেমেন্ট করুন: ', 'Thanks! Pay here to order: ') + u);
          resultInto('df-cs-fb-out', j,
            '<h3>' + T('কমেন্টে দেওয়ার মতো রিপ্লাই', 'Ready comment reply') + '</h3>' +
            '<div class="df-code"><pre>' + esc(reply) + '</pre></div>' +
            '<p class="df-actions">' + copyBtn(reply, T('রিপ্লাই কপি করুন', 'Copy reply')) + '</p>');
          toast(T('Facebook লিংক তৈরি হয়েছে', 'Facebook link created'));
        }).catch(function (e) { toast(e.message, 1); }).then(done);
      };
      if ($('df-cs-wa-go')) $('df-cs-wa-go').onclick = function () {
        var items = val('df-cs-wa-items').split(/\r?\n/).map(function (l) {
          var p = l.split('|');
          return { name: (p[0] || '').trim(), price: Number((p[1] || '').replace(/[^0-9.]/g, '')) || 0 };
        }).filter(function (x) { return x.name; });
        if (!items.length) return toast(T('অন্তত একটি প্রোডাক্ট লিখুন',
          'Add at least one product'), 1);
        var btn = this, done = busy(btn);
        api('/api/diff/commerce/wa-catalog', { body: {
          name: val('df-cs-wa-name'), items: items
        } }).then(function (j) {
          var u = resultUrl(j);
          var msg = bi(j, 'message') || pick(j, ['whatsappText', 'shareText']) ||
            (T('আমাদের ক্যাটালগ দেখুন ও অর্ডার করুন: ', 'Browse our catalog and order: ') + u);
          resultInto('df-cs-wa-out', j,
            '<h3>' + T('WhatsApp মেসেজ', 'WhatsApp message') + '</h3>' +
            '<div class="df-code"><pre>' + esc(msg) + '</pre></div>' +
            '<p class="df-actions">' + copyBtn(msg, T('মেসেজ কপি করুন', 'Copy message')) +
            '<a class="df-btn small" target="_blank" rel="noopener" href="https://wa.me/?text=' +
            encodeURIComponent(msg) + '">' + ic('send', 15) +
            T('WhatsApp-এ শেয়ার করুন', 'Share on WhatsApp') + '</a></p>');
          toast(T('ক্যাটালগ তৈরি হয়েছে', 'Catalog created'));
        }).catch(function (e) { toast(e.message, 1); }).then(done);
      };
      if ($('df-cs-cod-go')) $('df-cs-cod-go').onclick = function () {
        var amount = num('df-cs-cod-amount'), advance = num('df-cs-cod-advance');
        if (!amount || !advance) return toast(T('অর্ডারের মোট ও অগ্রিমের পরিমাণ দিন',
          'Enter the order total and advance amount'), 1);
        if (advance > amount) return toast(T('অগ্রিম অর্ডারের মোটের চেয়ে বেশি হতে পারে না',
          'The advance cannot be more than the order total'), 1);
        var btn = this, done = busy(btn);
        api('/api/diff/commerce/cod', { body: {
          amount: amount, advance: advance, advanceAmount: advance,
          customer: val('df-cs-cod-name'), name: val('df-cs-cod-name'),
          phone: val('df-cs-cod-phone')
        } }).then(function (j) {
          var due = pick(j, ['due', 'remaining', 'balance']);
          resultInto('df-cs-cod-out', j,
            '<div class="df-stats">' + stat(tk(advance), T('এখন অগ্রিম', 'Advance now')) +
            stat(tk(due !== '' ? due : amount - advance),
              T('ডেলিভারিতে বাকি', 'Due on delivery')) + '</div>');
          toast(T('COD অগ্রিম লিংক তৈরি হয়েছে', 'COD advance link created'));
        }).catch(function (e) { toast(e.message, 1); }).then(done);
      };
    };
    page({
      icon: 'shop', tab: T('কমার্স স্যুট', 'Commerce suite'), hash: '#/commerce-suite',
      title: T('কমার্স স্যুট', 'Commerce suite'),
      desc: T('Facebook, WhatsApp আর COD — যেখানে বিক্রি করেন, সেখান থেকেই পেমেন্ট নিন।',
        'Facebook, WhatsApp and COD — take payment wherever you sell.'),
      bind: bind
    }, function () {
      return api('/api/diff/commerce').then(function (j) { return { commerce: j }; },
        function () { return { commerce: {} }; });
    }, render);
  }

  /* ================= COMMERCE OS ================= */
  function commerceOs() {
    var render = function (j) {
      var s = obj(j, 'stats'); if (!Object.keys(s).length) s = obj(j, 'summary');
      if (!Object.keys(s).length) s = j;
      var get = function (names) { return pick(s, names); };
      var cards = [
        ['chart', T('আজকের বিক্রি', 'Sales today'), get(['salesToday', 'todaySales', 'today'])],
        ['trend', T('এই মাসের বিক্রি', 'Sales this month'), get(['salesMonth', 'monthSales', 'monthlySales', 'month'])],
        ['package', T('মোট অর্ডার', 'Total orders'), get(['orders', 'orderCount', 'totalOrders'])],
        ['clock', T('অপেক্ষমাণ পেমেন্ট', 'Pending payments'), get(['pending', 'pendingPayments', 'pendingCount'])],
        ['users', T('গ্রাহক', 'Customers'), get(['customers', 'customerCount', 'totalCustomers'])],
        ['store', T('প্রোডাক্ট', 'Products'), get(['products', 'productCount', 'totalProducts'])],
        ['link', T('সক্রিয় পেমেন্ট লিংক', 'Active payment links'), get(['activeLinks', 'links', 'linkCount'])],
        ['wallet', T('বকেয়া', 'Outstanding due'), get(['due', 'outstanding', 'dues', 'receivable'])]
      ];
      var money = /sales|due/i;
      var shown = cards.filter(function (c) { return c[2] !== ''; });
      var activity = arr(j, ['activity', 'recent', 'events', 'recentActivity']);
      var low = arr(j, ['lowStock', 'alerts', 'warnings']);
      return (shown.length
        ? '<div class="df-stats" style="grid-template-columns:repeat(auto-fit,minmax(160px,1fr))">' +
          shown.map(function (c) {
            return stat(money.test(c[1]) || /বিক্রি|বকেয়া/.test(c[1]) ? tk(c[2]) : c[2], c[1]);
          }).join('') + '</div>'
        : '<section class="df-card df-center"><p class="df-muted">' +
          T('এখনো দেখানোর মতো তথ্য নেই — প্রথম পেমেন্ট এলেই এখানে সারসংক্ষেপ দেখা যাবে।',
            'Nothing to show yet — your summary will appear here after your first payments.') +
          '</p><p class="df-actions" style="justify-content:center">' +
          '<a class="df-btn" href="/users/dashboard">' + ic('home', 16) +
          T('ড্যাশবোর্ডে যান', 'Go to dashboard') + '</a></p></section>') +
        '<div class="df-hub">' +
          [['#/commerce-suite', 'shop', T('কমার্স স্যুট', 'Commerce suite'),
            T('Facebook, WhatsApp, COD টুল', 'Facebook, WhatsApp and COD tools')],
           ['#/limit-intelligence', 'activity', T('লিমিট ইন্টেলিজেন্স', 'Limit intelligence'),
            T('নম্বর অনুযায়ী বাকি লিমিট', 'Remaining limit per number')],
           ['#/growth', 'trend', T('গ্রোথ', 'Growth'),
            T('পূর্বাভাস ও সেরা গ্রাহক', 'Forecast and best customers')],
           ['#/import', 'upload', T('CSV ইমপোর্ট', 'CSV import'),
            T('তালিকা একবারে আনুন', 'Bring lists in at once')],
           ['#/dashboard', 'home', T('ড্যাশবোর্ড', 'Dashboard'),
            T('পেমেন্ট লিংক ও সেটিংস', 'Payment links and settings')],
           ['#/design-studio', 'palette', T('ডিজাইন স্টুডিও', 'Design studio'),
            T('চেকআউট ও থিম ডিজাইন', 'Checkout and theme designs')]
          ].map(function (x) {
            return '<a class="df-card df-tile" href="' + x[0] + '">' +
              '<span class="df-tile-ic">' + ic(x[1], 23) + '</span><b>' + esc(x[2]) +
              ' ' + ic('arrow', 15) + '</b><p>' + esc(x[3]) + '</p></a>';
          }).join('') + '</div>' +
        (low.length ? '<section class="df-card"><h2>' + ic('alert', 18) +
          T('মনোযোগ দিন', 'Needs attention') + '</h2>' +
          rowsOrEmpty(low, function (x) {
            return row(bi(x, 'title') || pick(x, ['name', 'product']) || T('সতর্কতা', 'Alert'),
              [pick(x, ['stock']) !== '' ? T('স্টক', 'Stock') + ': ' + pick(x, ['stock'])
                : bi(x, 'message')],
              pick(x, ['status']) || 'warn');
          }) + '</section>' : '') +
        '<section class="df-card"><h2>' + ic('history', 18) +
          T('সাম্প্রতিক কার্যক্রম', 'Recent activity') + '</h2>' +
          rowsOrEmpty(activity, function (x) {
            return row(bi(x, 'title') || pick(x, ['label', 'type', 'event']) || T('কার্যক্রম', 'Activity'),
              [bi(x, 'message'),
               pick(x, ['amount']) !== '' ? tk(pick(x, ['amount'])) : '',
               pick(x, ['createdAt', 'at', 'date']) ? fmtWhen(pick(x, ['createdAt', 'at', 'date'])) : ''],
              pick(x, ['status', 'state']));
          }, T('এখনো কোনো কার্যক্রম নেই', 'No activity yet')) + '</section>';
    };
    page({
      icon: 'layers', tab: T('কমার্স OS', 'Commerce OS'), hash: '#/commerce-os',
      title: T('কমার্স OS', 'Commerce OS'),
      desc: T('আপনার দোকানের পুরো ছবি এক পেজে — বিক্রি, অর্ডার, গ্রাহক আর যা মনোযোগ চায়।',
        'Your whole shop on one page — sales, orders, customers and what needs attention.')
    }, function () { return api('/api/diff/os'); }, render);
  }

  /* ================= LIMIT INTELLIGENCE ================= */
  function limitIntelligence() {
    var render = function (j) {
      var items = arr(j, ['numbers', 'limits', 'items', 'data', 'accounts']);
      if (!items.length) {
        return '<section class="df-card df-center"><div class="df-err-ic" style="background:rgba(13,148,136,.14);color:#0d9488">' +
          ic('activity', 26) + '</div><h2 style="justify-content:center">' +
          T('এখনো কোনো নম্বরের লিমিট তথ্য নেই', 'No limit data for any number yet') + '</h2>' +
          '<p class="df-muted">' + T('ড্যাশবোর্ডে পেমেন্ট মাধ্যম ও নম্বর যোগ করে লিমিট বসালে এখানে প্রতিটি নম্বরের বাকি লিমিট ও পূর্ণ হওয়ার সম্ভাব্য তারিখ দেখা যাবে।',
            'Add payment methods and numbers with limits in your dashboard, and each number’s remaining limit and predicted full date will show here.') +
          '</p><p class="df-actions" style="justify-content:center">' +
          '<a class="df-btn" href="/users/dashboard">' + ic('settings', 16) +
          T('ড্যাশবোর্ডে মাধ্যম যোগ করুন', 'Add methods in the dashboard') + '</a></p></section>';
      }
      var norm = items.map(function (x) {
        var limit = Number(pick(x, ['limit', 'dailyLimit', 'max', 'cap'])) || 0;
        var used = Number(pick(x, ['used', 'usedToday', 'todayTotal', 'received'])) || 0;
        var remaining = pick(x, ['remaining', 'left', 'available']);
        remaining = remaining !== '' ? Number(remaining) : Math.max(0, limit - used);
        var pct = pick(x, ['percent', 'usedPercent', 'usagePercent']);
        pct = pct !== '' ? Number(pct) : (limit ? used / limit * 100 : 0);
        return { x: x, limit: limit, used: used, remaining: remaining, pct: pct,
          eta: pick(x, ['predictedFullDate', 'fullAt', 'eta', 'predictedDate', 'fillsOn']) };
      });
      var totalLeft = norm.reduce(function (a, n) { return a + n.remaining; }, 0);
      var risky = norm.filter(function (n) { return n.pct >= 80; }).length;
      return '<div class="df-stats">' +
        stat(norm.length, T('নম্বর', 'Numbers')) +
        stat(tk(totalLeft), T('মোট বাকি লিমিট', 'Total limit remaining'), 'good') +
        stat(risky, T('ঝুঁকিতে (৮০%+)', 'At risk (80%+)'), risky ? 'bad' : '') +
        '</div>' +
        '<section class="df-card"><h2>' + ic('activity', 18) +
          T('নম্বর অনুযায়ী লিমিট', 'Limit by number') + '</h2>' +
          norm.map(function (n) {
            var x = n.x;
            var title = [pick(x, ['method', 'provider', 'name']), pick(x, ['number', 'account', 'to'])]
              .filter(Boolean).join(' · ') || T('নম্বর', 'Number');
            var cls = n.pct >= 100 ? 'full' : n.pct >= 80 ? 'warn' : '';
            return barRow(title,
              T('বাকি', 'Left') + ' ' + tk(n.remaining) +
              (n.limit ? ' / ' + tk(n.limit) : '') +
              ' · ' + Math.round(n.pct) + '% ' + T('ব্যবহৃত', 'used'),
              n.pct, cls) +
              '<p class="df-muted" style="margin:-6px 0 14px;font-size:13.5px">' +
              (n.pct >= 100
                ? T('এই নম্বরের লিমিট পূর্ণ — পেমেন্ট পরের নম্বরে যাবে।',
                    'This number is full — payments will move to the next number.')
                : n.eta
                  ? T('এই গতিতে লিমিট পূর্ণ হতে পারে আনুমানিক', 'At this pace it may fill around') +
                    ' <b>' + esc(fmtDate(n.eta)) + '</b>'
                  : T('পূর্ণ হওয়ার তারিখ অনুমান করতে আরও কিছু লেনদেন দরকার।',
                      'A few more transactions are needed to predict a full date.')) +
              (pick(x, ['status']) ? ' ' + badge(pick(x, ['status'])) : '') + '</p>';
          }).join('') +
          '<div class="df-note good">' + T('টিপস: কোনো নম্বর ৮০% পেরোলেই আরেকটি নম্বর যোগ করে রাখুন — লিমিট অনুযায়ী রোটেশন নিজে থেকেই কম ব্যবহৃত নম্বরটি গ্রাহককে দেখাবে।',
            'Tip: once a number passes 80%, add another number — limit-aware rotation will show customers the least-used one automatically.') +
          '</div></section>';
    };
    page({
      icon: 'activity', tab: T('লিমিট', 'Limits'), hash: '#/limit-intelligence',
      title: T('লিমিট ইন্টেলিজেন্স', 'Limit intelligence'),
      desc: T('কোন নম্বরে কত লিমিট বাকি আছে আর কবে পূর্ণ হতে পারে — আগেই জেনে ব্যবস্থা নিন।',
        'How much limit each number has left, and when it may fill up — know before it happens.')
    }, function () { return api('/api/diff/limits'); }, render);
  }

  /* ================= SETUP ASSISTANT (public) ================= */
  var PLATFORMS = [
    ['woocommerce', 'WooCommerce (WordPress দোকান)', 'WooCommerce (WordPress store)'],
    ['wordpress', 'WordPress ওয়েবসাইট', 'WordPress website'],
    ['shopify', 'Shopify', 'Shopify'],
    ['facebook', 'শুধু Facebook পেজ / কোনো ওয়েবসাইট নেই', 'Facebook page only / no website'],
    ['html', 'সাধারণ HTML ওয়েবসাইট', 'Plain HTML website'],
    ['php', 'নিজের PHP / Laravel সাইট', 'Custom PHP / Laravel site'],
    ['other', 'অন্য কিছু', 'Something else']
  ];
  function localSetupSteps(platform) {
    var common = [
      [T('Kryo Pay অ্যাকাউন্ট খুলুন', 'Create your Kryo Pay account'),
       T('রেজিস্টার করে ৩ দিনের ফ্রি ট্রায়াল শুরু করুন — কার্ড লাগবে না, ট্রেড লাইসেন্সও না।',
         'Register and start the 3-day free trial — no card, no trade licence needed.')],
      [T('আপনার ওয়ালেট নম্বর যোগ করুন', 'Add your wallet numbers'),
       T('ড্যাশবোর্ডে bKash/Nagad/Rocket বা ব্যাংক অ্যাকাউন্ট যোগ করুন। টাকা সরাসরি আপনার ওয়ালেটেই যাবে।',
         'Add your bKash/Nagad/Rocket or bank account in the dashboard. Money goes straight to your wallet.')],
      [T('SMS ডিভাইস যোগ করুন', 'Connect the SMS device'),
       T('যে Android ফোনে টাকার SMS আসে, তাতে Kryo Pay অ্যাপ বসিয়ে ডিভাইসটি যোগ করুন — পেমেন্ট অটোমেটিক যাচাই হবে।',
         'Install the Kryo Pay app on the Android phone that receives money SMS and connect it — payments then verify automatically.')]
    ];
    var tail = {
      woocommerce: [
        [T('WooCommerce প্লাগইন বসান', 'Install the WooCommerce plugin'),
         T('ড্যাশবোর্ডের SDK পেজ থেকে Kryo Pay WooCommerce প্লাগইন ডাউনলোড করে WordPress-এ আপলোড করুন, তারপর API কী বসান।',
           'Download the Kryo Pay WooCommerce plugin from the SDK page, upload it to WordPress, then paste your API key.')],
        [T('টেস্ট অর্ডার করুন', 'Place a test order'),
         T('নিজে একটি ছোট অর্ডার করে দেখুন চেকআউট ও অটো নিশ্চিতকরণ ঠিকমতো কাজ করছে কিনা।',
           'Place a small order yourself and confirm checkout and auto-confirmation work.')]
      ],
      facebook: [
        [T('পেমেন্ট লিংক তৈরি করুন', 'Create a payment link'),
         T('ড্যাশবোর্ড থেকে প্রোডাক্টের দাম দিয়ে লিংক বানান, তারপর কমেন্টে পিন করুন বা ইনবক্সে পাঠান। কমার্স স্যুটের Facebook টুল এটা আরও সহজ করে।',
           'Create a link for your product price in the dashboard, then pin it in comments or send it in inbox. The Commerce suite Facebook tool makes this easier.')],
        [T('প্রথম পেমেন্ট দেখুন', 'Watch the first payment'),
         T('গ্রাহক পেমেন্ট করলেই ড্যাশবোর্ডে নিশ্চিত দেখাবে — স্ক্রিনশট যাচাইয়ের ঝামেলা নেই।',
           'When a customer pays it shows as confirmed in your dashboard — no screenshot checking.')]
      ],
      html: [
        [T('এমবেড বাটন বসান', 'Add the embed button'),
         T('SDK পেজ থেকে এমবেড বাটনের কোড কপি করে আপনার পেজে পেস্ট করুন, লিংকের জায়গায় নিজের পেমেন্ট লিংক বসান।',
           'Copy the embed button code from the SDK page into your page, replacing the link with your payment link.')],
        [T('টেস্ট করুন', 'Test it'),
         T('বাটনে ক্লিক করে চেকআউট খুলছে কিনা এবং ছোট পেমেন্ট নিশ্চিত হচ্ছে কিনা দেখুন।',
           'Click the button and check checkout opens and a small payment confirms.')]
      ]
    };
    var generic = [
      [T('API কী তৈরি করুন', 'Create an API key'),
       T('Premium পেজের API কী অংশ থেকে কী তৈরি করুন। কী কখনো ব্রাউজারের কোডে রাখবেন না, সার্ভারেই রাখুন।',
         'Create a key from the API keys page. Never put the key in browser code — keep it on your server.')],
      [T('চেকআউট তৈরি ও webhook বসান', 'Create checkouts and set the webhook'),
       T('সার্ভার থেকে চেকআউট তৈরি করে গ্রাহককে পাঠান, আর পেমেন্ট নিশ্চিত হলে webhook দিয়ে অর্ডার আপডেট করুন। বিস্তারিত SDK পেজে আছে।',
         'Create checkouts from your server and update orders via webhook when payment confirms. Details are on the SDK page.')]
    ];
    return common.concat(tail[platform] || generic);
  }
  function setupAssistant() {
    var inner = '<section class="df-card">' +
      '<h2>' + ic('wrench', 18) + T('আপনি কোথায় বিক্রি করেন?', 'Where do you sell?') + '</h2>' +
      field('df-sa-platform', T('প্ল্যাটফর্ম বাছুন', 'Choose your platform'),
        '<select id="df-sa-platform">' + PLATFORMS.map(function (p) {
          return '<option value="' + p[0] + '">' + esc(T(p[1], p[2])) + '</option>';
        }).join('') + '</select>') +
      '<div class="df-row2">' +
        field('df-sa-level', T('আপনার অভিজ্ঞতা', 'Your experience'),
          '<select id="df-sa-level">' +
          '<option value="beginner">' + T('একদম নতুন', 'Complete beginner') + '</option>' +
          '<option value="some">' + T('কিছুটা জানি', 'I know a little') + '</option>' +
          '<option value="developer">' + T('ডেভেলপার', 'Developer') + '</option></select>') +
        field('df-sa-site', T('ওয়েবসাইটের ঠিকানা (ঐচ্ছিক)', 'Website address (optional)'),
          inp('df-sa-site', 'type="url" maxlength="200" placeholder="https://yourshop.com"')) +
      '</div>' +
      '<button type="button" class="df-btn big" id="df-sa-go">' + ic('arrow', 17) +
        T('আমার সেটআপ গাইড দেখান', 'Show my setup guide') + '</button>' +
      '<div id="df-sa-out"></div></section>';
    publicPage({
      icon: 'wrench', tab: T('সেটআপ সহকারী', 'Setup assistant'), narrow: true,
      title: T('সেটআপ সহকারী', 'Setup assistant'),
      desc: T('প্ল্যাটফর্ম বেছে নিন — আপনার জন্য ধাপে ধাপে সহজ গাইড তৈরি করে দিচ্ছি।',
        'Pick your platform — we will build a simple step-by-step guide for you.')
    }, inner, function () {
      $('df-sa-go').onclick = function () {
        var platform = val('df-sa-platform');
        var btn = this, done = busy(btn, T('গাইড তৈরি হচ্ছে…', 'Building your guide…'));
        var paintSteps = function (steps, code, note) {
          $('df-sa-out').innerHTML =
            (note ? '<div class="df-note">' + esc(note) + '</div>' : '') +
            '<h3>' + T('ধাপে ধাপে করুন', 'Follow these steps') + '</h3>' +
            '<ol class="df-steps">' + steps.map(function (s) {
              return '<li><div><b>' + esc(s[0]) + '</b><p>' + esc(s[1]) + '</p></div></li>';
            }).join('') + '</ol>' +
            (code ? '<h3>' + T('ব্যবহারের কোড', 'Code to use') + '</h3>' +
              '<div class="df-code"><pre>' + esc(code) + '</pre></div>' +
              '<p class="df-actions">' + copyBtn(code, T('কোড কপি করুন', 'Copy code')) + '</p>' : '') +
            '<p class="df-actions"><a class="df-btn" href="/users/register">' + ic('arrow', 16) +
              T('অ্যাকাউন্ট খুলে শুরু করুন', 'Create an account and start') + '</a>' +
              '<a class="df-btn ghost" href="/users/sdk">' + ic('download', 16) + 'SDK</a></p>';
        };
        api('/api/diff-public/setup-assistant', {
          public: true,
          body: { platform: platform, level: val('df-sa-level'),
            website: val('df-sa-site'), lang: bn() ? 'bn' : 'en' }
        }).then(function (j) {
          var raw = arr(j, ['steps', 'guide', 'items']);
          var steps = raw.map(function (s) {
            return typeof s === 'string' ? [s, '']
              : [bi(s, 'title') || bi(s, 'step') || T('ধাপ', 'Step'),
                 bi(s, 'desc') || bi(s, 'description') || bi(s, 'body') || bi(s, 'text')];
          }).filter(function (s) { return s[0]; });
          var code = pick(j, ['code', 'snippet', 'embed']);
          if (!steps.length) steps = localSetupSteps(platform);
          paintSteps(steps, code, bi(j, 'note'));
        }).catch(function () {
          paintSteps(localSetupSteps(platform), '',
            T('সার্ভার থেকে গাইড আনা যায়নি, তাই সাধারণ গাইড দেখানো হচ্ছে — ধাপগুলো একইভাবে কাজ করবে।',
              'The server guide could not be loaded, so here is the standard guide — the steps work the same way.'));
        }).then(done);
      };
    });
  }

  /* ================= FREE TOOLS (public) ================= */
  function paintQrInto(box, j, text) {
    if (!box) return;
    var img = pick(j || {}, ['qrImage', 'image', 'dataUrl', 'png']);
    var svg = pick(j || {}, ['qrSvg', 'svg']);
    if (svg && svg.indexOf('<svg') > -1) { box.innerHTML = svg; return; }
    if (img) {
      box.innerHTML = '<img alt="QR" src="' +
        esc(/^data:|^https?:/.test(img) ? img : 'data:image/png;base64,' + img) + '">';
      return;
    }
    box.innerHTML = '';
    try {
      if (window.QRCode && window.QRCode.toCanvas) {
        var cv = document.createElement('canvas');
        box.appendChild(cv);
        window.QRCode.toCanvas(cv, text, { width: 220, margin: 1 });
        return;
      }
      if (typeof window.QRCode === 'function') {
        new window.QRCode(box, { text: text, width: 220, height: 220 });
        return;
      }
      if (typeof window.makeQrSvg === 'function') { box.innerHTML = window.makeQrSvg(text); return; }
    } catch (e) { box.innerHTML = ''; }
    box.innerHTML = '<p class="df-muted">' +
      T('QR ছবি তৈরি করা যায়নি — নিচের লেখাটি কপি করে ব্যবহার করুন।',
        'The QR image could not be drawn — copy the text below instead.') + '</p>';
  }
  function freeTools() {
    var inner = '<div class="df-hub" style="grid-template-columns:repeat(auto-fill,minmax(215px,1fr))">' +
      '<a class="df-card df-tile" href="/users/fee-calculator"><span class="df-tile-ic">' + ic('percent', 23) +
      '</span><b>' + T('ফি ক্যালকুলেটর', 'Fee calculator') + ' ' + ic('arrow', 15) + '</b><p>' +
      T('শতকরা ফির সাথে নির্দিষ্ট প্ল্যানের তুলনা করুন।',
        'Compare percentage fees with a flat plan.') + '</p></a>' +
      '<a class="df-card df-tile" href="/users/setup-assistant"><span class="df-tile-ic">' + ic('wrench', 23) +
      '</span><b>' + T('সেটআপ সহকারী', 'Setup assistant') + ' ' + ic('arrow', 15) + '</b><p>' +
      T('আপনার প্ল্যাটফর্মের জন্য ধাপে ধাপে গাইড।',
        'A step-by-step guide for your platform.') + '</p></a>' +
      '<a class="df-card df-tile" href="/users/design-studio"><span class="df-tile-ic">' + ic('palette', 23) +
      '</span><b>' + T('ডিজাইন স্টুডিও', 'Design studio') + ' ' + ic('arrow', 15) + '</b><p>' +
      T('৩০টি ডিজাইন একসাথে দেখুন।', 'Browse all 30 designs.') + '</p></a></div>' +

      '<div class="df-grid df-grid-2">' +
      '<section class="df-card"><h2>' + ic('qr', 18) + T('QR জেনারেটর', 'QR generator') + '</h2>' +
      '<p class="df-muted">' + T('লিংক, নম্বর বা যেকোনো লেখা দিয়ে QR বানান — দোকানের কাউন্টারে ছাপিয়ে রাখুন।',
        'Make a QR from a link, number or any text — print it for your counter.') + '</p>' +
      field('df-ft-qr-text', T('লিংক / নম্বর / লেখা', 'Link / number / text'),
        inp('df-ft-qr-text', 'maxlength="500" placeholder="https://... / 01XXXXXXXXX"')) +
      '<div class="df-row2">' +
        field('df-ft-qr-amount', T('পরিমাণ (৳, ঐচ্ছিক)', 'Amount (৳, optional)'),
          inp('df-ft-qr-amount', 'type="number" min="0" step="any" inputmode="decimal"')) +
        field('df-ft-qr-label', T('লেবেল (ঐচ্ছিক)', 'Label (optional)'),
          inp('df-ft-qr-label', 'maxlength="60" placeholder="' + T('দোকানের নাম', 'Shop name') + '"')) +
      '</div>' +
      '<button type="button" class="df-btn big" id="df-ft-qr-go">' + ic('qr', 17) +
        T('QR তৈরি করুন', 'Generate QR') + '</button>' +
      '<div id="df-ft-qr-out"></div></section>' +

      '<section class="df-card"><h2>' + ic('receipt', 18) + T('ইনভয়েস মেকার', 'Invoice maker') + '</h2>' +
      '<p class="df-muted">' + T('আইটেম বসালেই মোট হিসাব হয়ে যাবে — প্রিন্ট করুন বা PDF হিসেবে সেভ করুন।',
        'Add items and the total adds up — print it or save as PDF.') + '</p>' +
      '<div class="df-row2">' +
        field('df-ft-inv-from', T('আপনার দোকান / নাম', 'Your shop / name'),
          inp('df-ft-inv-from', 'maxlength="100"')) +
        field('df-ft-inv-to', T('গ্রাহকের নাম', 'Customer name'),
          inp('df-ft-inv-to', 'maxlength="100"')) +
      '</div>' +
      '<div class="df-inv-items" id="df-ft-inv-items"></div>' +
      '<p class="df-actions"><button type="button" class="df-btn ghost small" id="df-ft-inv-add">' +
        ic('plus', 15) + T('আইটেম যোগ করুন', 'Add item') + '</button></p>' +
      '<div id="df-ft-inv-preview"></div>' +
      '<p class="df-actions"><button type="button" class="df-btn" id="df-ft-inv-print">' +
        ic('printer', 16) + T('প্রিন্ট / PDF', 'Print / PDF') + '</button>' +
        '<button type="button" class="df-btn ghost" id="df-ft-inv-save">' +
        ic('check', 16) + T('ইনভয়েস তৈরি করুন', 'Create invoice') + '</button></p>' +
      '<div id="df-ft-inv-out"></div></section></div>';
    publicPage({
      icon: 'tools', tab: T('ফ্রি টুলস', 'Free tools'),
      title: T('ফ্রি টুলস', 'Free tools'),
      desc: T('অ্যাকাউন্ট ছাড়াই ব্যবহার করুন — QR জেনারেটর, ইনভয়েস মেকার আর ফি ক্যালকুলেটর।',
        'Use them without an account — QR generator, invoice maker and fee calculator.')
    }, inner, function () {
      $('df-ft-qr-go').onclick = function () {
        var text = val('df-ft-qr-text');
        if (!text) return toast(T('আগে লিংক, নম্বর বা লেখা দিন',
          'Enter a link, number or text first'), 1);
        var amount = num('df-ft-qr-amount'), label = val('df-ft-qr-label');
        var payload = text + (amount ? (/\?/.test(text) ? '&' : '?') + 'amount=' + amount : '');
        var btn = this, done = busy(btn, T('QR তৈরি হচ্ছে…', 'Generating QR…'));
        var show = function (j, note) {
          $('df-ft-qr-out').innerHTML =
            (label ? '<p class="df-center" style="font-weight:800;margin:14px 0 0">' + esc(label) + '</p>' : '') +
            (amount ? '<p class="df-center df-muted" style="margin:2px 0 0">' + tk(amount) + '</p>' : '') +
            '<div class="df-qr" id="df-ft-qr-box"></div>' +
            '<div class="df-linkbox"><code>' + esc(payload) + '</code>' + copyBtn(payload) + '</div>' +
            (note ? '<p class="df-muted" style="font-size:12.5px">' + esc(note) + '</p>' : '');
          paintQrInto($('df-ft-qr-box'), j, pick(j || {}, ['payload', 'text', 'content']) || payload);
        };
        api('/api/diff-public/tools/qr', {
          public: true, body: { text: text, amount: amount || undefined, label: label }
        }).then(function (j) { show(j, ''); })
          .catch(function () {
            show({}, T('সার্ভারে পৌঁছানো যায়নি, তাই QR আপনার ব্রাউজারেই তৈরি করা হয়েছে।',
              'The server could not be reached, so the QR was generated in your browser.'));
          }).then(done);
      };

      /* invoice maker */
      var itemsBox = $('df-ft-inv-items');
      var addRow = function (name, qty, price) {
        var d = document.createElement('div');
        d.className = 'df-inv-row';
        d.innerHTML =
          '<input type="text" class="df-inv-name" maxlength="100" placeholder="' +
            T('আইটেমের নাম', 'Item name') + '" value="' + esc(name || '') + '">' +
          '<input type="number" class="df-inv-qty" min="0" step="any" inputmode="decimal" value="' +
            esc(qty == null ? 1 : qty) + '" aria-label="' + T('পরিমাণ', 'Quantity') + '">' +
          '<input type="number" class="df-inv-price" min="0" step="any" inputmode="decimal" placeholder="৳" value="' +
            esc(price == null ? '' : price) + '" aria-label="' + T('দাম', 'Price') + '">' +
          '<button type="button" class="df-btn ghost small df-inv-del" aria-label="' +
            T('বাদ দিন', 'Remove') + '">' + ic('trash', 15) + '</button>';
        itemsBox.appendChild(d);
        d.querySelectorAll('input').forEach(function (i) { i.addEventListener('input', preview); });
        d.querySelector('.df-inv-del').onclick = function () { d.remove(); preview(); };
      };
      var readItems = function () {
        return Array.prototype.map.call(itemsBox.querySelectorAll('.df-inv-row'), function (r) {
          return { name: r.querySelector('.df-inv-name').value.trim(),
            qty: Number(r.querySelector('.df-inv-qty').value) || 0,
            price: Number(r.querySelector('.df-inv-price').value) || 0 };
        }).filter(function (x) { return x.name || x.price; });
      };
      var preview = function () {
        var items = readItems();
        var total = items.reduce(function (a, x) { return a + x.qty * x.price; }, 0);
        $('df-ft-inv-preview').innerHTML = '<div class="df-print-area" id="df-ft-inv-print-area">' +
          '<h2>' + esc(val('df-ft-inv-from') || T('আপনার দোকান', 'Your shop')) + '</h2>' +
          '<div>' + T('ইনভয়েস', 'Invoice') + ' · ' + esc(fmtDate(new Date())) + '</div>' +
          (val('df-ft-inv-to') ? '<div>' + T('গ্রাহক', 'Customer') + ': <b>' +
            esc(val('df-ft-inv-to')) + '</b></div>' : '') +
          '<table><thead><tr><th>' + T('আইটেম', 'Item') + '</th><th>' + T('পরিমাণ', 'Qty') +
          '</th><th>' + T('দাম', 'Price') + '</th><th>' + T('মোট', 'Total') + '</th></tr></thead><tbody>' +
          (items.length ? items.map(function (x) {
            return '<tr><td>' + esc(x.name || '—') + '</td><td>' + esc(x.qty) + '</td><td>' +
              tk(x.price) + '</td><td>' + tk(x.qty * x.price) + '</td></tr>';
          }).join('') : '<tr><td colspan="4">' + T('এখনো কোনো আইটেম নেই', 'No items yet') + '</td></tr>') +
          '</tbody></table>' +
          '<div style="text-align:right;font-size:18px"><b>' + T('সর্বমোট', 'Grand total') +
          ': ' + tk(total) + '</b></div>' +
          '<div style="opacity:.65;font-size:12.5px;margin-top:10px">' +
          T('Kryo Pay ফ্রি টুল দিয়ে তৈরি', 'Made with the Kryo Pay free tools') + '</div></div>';
      };
      ['df-ft-inv-from', 'df-ft-inv-to'].forEach(function (id) {
        $(id).addEventListener('input', preview);
      });
      $('df-ft-inv-add').onclick = function () { addRow('', 1, ''); preview(); };
      addRow('', 1, ''); preview();
      $('df-ft-inv-print').onclick = function () { preview(); window.print(); };
      $('df-ft-inv-save').onclick = function () {
        var items = readItems();
        if (!items.length) return toast(T('অন্তত একটি আইটেম যোগ করুন',
          'Add at least one item'), 1);
        var total = items.reduce(function (a, x) { return a + x.qty * x.price; }, 0);
        var btn = this, done = busy(btn);
        api('/api/diff-public/tools/invoice', {
          public: true,
          body: { from: val('df-ft-inv-from'), to: val('df-ft-inv-to'),
            customer: val('df-ft-inv-to'), items: items, total: total }
        }).then(function (j) {
          var no = pick(j, ['invoiceNo', 'number', 'ref', 'id']);
          var u = resultUrl(j);
          $('df-ft-inv-out').innerHTML = '<div class="df-note good"><b>' + ic('check', 16) + ' ' +
            esc(T('ইনভয়েস তৈরি হয়েছে', 'Invoice created')) + '</b>' +
            (no ? '<br>' + T('নম্বর', 'Number') + ': <b>' + esc(no) + '</b>' : '') +
            '<br>' + T('সর্বমোট', 'Grand total') + ': <b>' + tk(pick(j, ['total']) || total) + '</b></div>' +
            linkBox(u);
          toast(T('ইনভয়েস তৈরি হয়েছে', 'Invoice created'));
        }).catch(function (e) {
          $('df-ft-inv-out').innerHTML = '<div class="df-note">' +
            esc(T('সার্ভারে সেভ করা যায়নি (' + e.message + ') — উপরের প্রিভিউ থেকে প্রিন্ট/PDF করে নিতে পারবেন।',
              'Could not save on the server (' + e.message + ') — you can still print/PDF the preview above.')) +
            '</div>';
        }).then(done);
      };
    });
  }

  /* ================= DESIGN STUDIO (public) ================= */
  var DESIGN_HUES = [174, 222, 262, 16, 330, 142, 199, 38, 288, 96];
  function localDesigns(kind, bnName, enName) {
    return DESIGN_HUES.map(function (h, i) {
      return { name: T(bnName, enName) + ' ' + (i + 1), hue: h, kind: kind };
    });
  }
  function designStudio() {
    var inner = '<div id="df-ds-out"><div class="df-card df-center"><p class="df-muted">' +
      T('ডিজাইন লোড হচ্ছে…', 'Loading designs…') + '</p></div></div>';
    publicPage({
      icon: 'palette', tab: T('ডিজাইন স্টুডিও', 'Design studio'),
      title: T('ডিজাইন স্টুডিও', 'Design studio'),
      desc: T('১০টি চেকআউট ডিজাইন, ১০টি ড্যাশবোর্ড থিম আর ১০টি ইনভয়েস টেমপ্লেট — আপনার ব্র্যান্ড অনুযায়ী বাছুন।',
        '10 checkout designs, 10 dashboard themes and 10 invoice templates — pick for your brand.')
    }, inner, function (seq) {
      var logged = !!localStorage.getItem('tok');
      var target = logged ? '#/dashboard/design' : '#/register';
      var card = function (d, i, kindLabel) {
        var hue = Number(pick(d, ['hue'])) || DESIGN_HUES[i % DESIGN_HUES.length];
        var name = bi(d, 'name') || pick(d, ['title', 'id']) || (kindLabel + ' ' + (i + 1));
        var desc = bi(d, 'desc') || bi(d, 'description');
        var img = pick(d, ['preview', 'image', 'thumbnail']);
        return '<a class="df-design" href="' + target + '">' +
          (img ? '<div class="df-prev" style="padding:0"><img src="' + esc(img) +
              '" alt="' + esc(name) + '" loading="lazy" style="width:100%;height:104px;object-fit:cover;display:block"></div>'
            : '<div class="df-prev" style="background:linear-gradient(140deg,hsl(' + hue +
              ',72%,42%),hsl(' + ((hue + 46) % 360) + ',78%,58%))"><i></i><i></i><i></i></div>') +
          '<b>' + esc(name) + '</b><small>' +
          esc(desc || (logged ? T('ডিজাইন সেটিংসে গিয়ে বাছুন', 'Choose it in design settings')
                              : T('ব্যবহার করতে ফ্রি অ্যাকাউন্ট খুলুন', 'Create a free account to use it'))) +
          '</small></a>';
      };
      var section = function (icon, title, list, kindLabel) {
        return '<section class="df-card"><h2>' + ic(icon, 18) + esc(title) +
          ' <span class="df-badge ok">' + list.length + '</span></h2>' +
          '<div class="df-designs">' + list.slice(0, 10).map(function (d, i) {
            return card(d, i, kindLabel);
          }).join('') + '</div></section>';
      };
      var paint = function (checkout, dash, invoice, note) {
        if (seq !== routeSeq || !$('df-ds-out')) return;
        $('df-ds-out').innerHTML =
          (note ? '<div class="df-note">' + esc(note) + '</div>' : '') +
          section('card', T('চেকআউট ডিজাইন', 'Checkout designs'), checkout, T('চেকআউট', 'Checkout')) +
          section('home', T('ড্যাশবোর্ড থিম', 'Dashboard themes'), dash, T('থিম', 'Theme')) +
          section('receipt', T('ইনভয়েস টেমপ্লেট', 'Invoice templates'), invoice, T('ইনভয়েস', 'Invoice')) +
          '<p class="df-actions"><a class="df-btn" href="' + target + '">' + ic('palette', 16) +
            (logged ? T('ডিজাইন সেটিংসে যান', 'Open design settings')
                    : T('ফ্রি অ্যাকাউন্ট খুলে ডিজাইন বাছুন', 'Create a free account to pick designs')) +
            '</a></p>';
      };
      api('/api/diff-public/designs', { public: true }).then(function (j) {
        var checkout = arr(j, ['checkout', 'checkoutDesigns', 'checkouts']);
        var dash = arr(j, ['dashboard', 'dashboardThemes', 'themes']);
        var invoice = arr(j, ['invoice', 'invoiceTemplates', 'invoices']);
        if (!checkout.length && !dash.length && !invoice.length) {
          var all = arr(j, ['designs', 'items', 'data']);
          checkout = all.filter(function (d) { return /checkout/i.test(pick(d, ['kind', 'type', 'category'])); });
          dash = all.filter(function (d) { return /dash|theme/i.test(pick(d, ['kind', 'type', 'category'])); });
          invoice = all.filter(function (d) { return /invoice/i.test(pick(d, ['kind', 'type', 'category'])); });
        }
        paint(
          checkout.length ? checkout : localDesigns('checkout', 'চেকআউট ডিজাইন', 'Checkout design'),
          dash.length ? dash : localDesigns('dashboard', 'ড্যাশবোর্ড থিম', 'Dashboard theme'),
          invoice.length ? invoice : localDesigns('invoice', 'ইনভয়েস টেমপ্লেট', 'Invoice template'), '');
      }).catch(function () {
        paint(localDesigns('checkout', 'চেকআউট ডিজাইন', 'Checkout design'),
          localDesigns('dashboard', 'ড্যাশবোর্ড থিম', 'Dashboard theme'),
          localDesigns('invoice', 'ইনভয়েস টেমপ্লেট', 'Invoice template'),
          T('লাইভ তালিকা আনা যায়নি — ডিজাইনগুলোর সাধারণ প্রিভিউ দেখানো হচ্ছে। আসল রূপ ডিজাইন সেটিংসে দেখতে পাবেন।',
            'The live list could not be loaded — showing standard previews. See the real look in design settings.'));
      });
    });
  }

  /* ================= GROWTH ================= */
  function growth() {
    var localTips = [
      T('পেমেন্ট লিংক Facebook পোস্টের কমেন্টে পিন করে রাখুন — ইনবক্সে দাম জিজ্ঞেস করার ধাপটাই বাদ যাবে।',
        'Pin your payment link in Facebook post comments — it removes the “price please” inbox step.'),
      T('COD অর্ডারে ডেলিভারি চার্জ অগ্রিম নিন, ভুয়া অর্ডার অনেক কমে যাবে।',
        'Take the delivery charge in advance on COD orders to cut fake orders.'),
      T('যে নম্বরের লিমিট ৮০% পেরিয়েছে, তার পাশে আরেকটি নম্বর যোগ করে রাখুন।',
        'Add a second number beside any number past 80% of its limit.'),
      T('সেরা গ্রাহকদের জন্য ছোট কুপন বা অগ্রাধিকার ডেলিভারি রাখুন — তারা বারবার ফিরে আসে।',
        'Give best customers a small coupon or priority delivery — they come back.'),
      T('চেকআউট ডিজাইন নিজের ব্র্যান্ডের রঙে সাজান, গ্রাহকের আস্থা বাড়ে।',
        'Match your checkout design to your brand colours to build trust.')
    ];
    var render = function (j) {
      var forecast = arr(j, ['forecast', 'projection', 'predicted']);
      var best = arr(j, ['bestCustomers', 'topCustomers', 'customers']);
      var methods = arr(j, ['methodSales', 'methods', 'byMethod']);
      var tips = arr(j, ['tips', 'advice', 'suggestions']).map(function (x) {
        return bi(x, 'text') || bi(x, 'tip') || bi(x);
      }).filter(Boolean);
      if (!tips.length) tips = localTips;
      var s = obj(j, 'stats'); if (!Object.keys(s).length) s = obj(j, 'summary');
      var growthPct = pick(s, ['growthPercent', 'growth', 'changePercent']) ||
        pick(j, ['growthPercent', 'growth']);
      var fMax = Math.max.apply(null, forecast.map(function (f) {
        return Number(pick(f, ['amount', 'sales', 'value', 'total'])) || 0;
      }).concat([1]));
      var mMax = Math.max.apply(null, methods.map(function (m) {
        return Number(pick(m, ['amount', 'sales', 'total', 'value'])) || 0;
      }).concat([1]));
      return (growthPct !== '' ? '<div class="df-stats">' +
          stat((Number(growthPct) >= 0 ? '+' : '') + growthPct + '%',
            T('বৃদ্ধি (আগের সময়ের তুলনায়)', 'Growth vs previous period'),
            Number(growthPct) >= 0 ? 'good' : 'bad') + '</div>' : '') +
        '<div class="df-grid df-grid-2">' +
        '<section class="df-card"><h2>' + ic('trend', 18) +
          T('বিক্রির পূর্বাভাস', 'Sales forecast') + '</h2>' +
          (forecast.length ? forecast.slice(0, 12).map(function (f) {
            var amt = Number(pick(f, ['amount', 'sales', 'value', 'total'])) || 0;
            return barRow(bi(f, 'label') || pick(f, ['month', 'date', 'period']) || '—',
              tk(amt), amt / fMax * 100, '');
          }).join('') + '<p class="df-muted" style="font-size:12.5px">' +
            T('পূর্বাভাস আগের বিক্রির ধারা থেকে অনুমান — নিশ্চিত অঙ্ক নয়।',
              'Forecast is an estimate from your past sales pattern, not a guarantee.') + '</p>'
          : '<p class="df-muted">' +
            T('পূর্বাভাস তৈরি করতে আরও কিছুদিনের বিক্রির তথ্য দরকার। বিক্রি শুরু হলেই এখানে ধারা দেখা যাবে।',
              'A forecast needs a few more days of sales data. Once sales come in, the trend will show here.') + '</p>') +
        '</section>' +
        '<section class="df-card"><h2>' + ic('wallet', 18) +
          T('মাধ্যম অনুযায়ী বিক্রি', 'Sales by method') + '</h2>' +
          (methods.length ? methods.slice(0, 12).map(function (m) {
            var amt = Number(pick(m, ['amount', 'sales', 'total', 'value'])) || 0;
            return barRow(pick(m, ['method', 'name', 'provider']) || '—',
              tk(amt) + (pick(m, ['count']) !== '' ? ' · ' + pick(m, ['count']) + ' ' +
                T('টি', 'payments') : ''), amt / mMax * 100, '');
          }).join('')
          : '<p class="df-muted">' + T('এখনো কোনো মাধ্যম দিয়ে বিক্রি হয়নি।',
              'No sales through any method yet.') + '</p>') +
        '</section></div>' +
        '<div class="df-grid df-grid-2" style="margin-top:18px">' +
        '<section class="df-card"><h2>' + ic('trophy', 18) +
          T('সেরা গ্রাহক', 'Best customers') + '</h2>' +
          rowsOrEmpty(best, function (c) {
            return row(pick(c, ['name', 'customer', 'phone']) || T('গ্রাহক', 'Customer'),
              [pick(c, ['phone']) && pick(c, ['name']) ? pick(c, ['phone']) : '',
               pick(c, ['orders', 'count']) !== '' ? pick(c, ['orders', 'count']) + ' ' +
                 T('টি অর্ডার', 'orders') : '',
               pick(c, ['total', 'amount', 'spent']) !== '' ? tk(pick(c, ['total', 'amount', 'spent'])) : ''],
              pick(c, ['status']));
          }, T('এখনো গ্রাহকের তথ্য জমা হয়নি — বিক্রি হলেই সেরা গ্রাহক এখানে দেখা যাবে।',
               'No customer data yet — best customers will appear here once you sell.')) +
        '</section>' +
        '<section class="df-card"><h2>' + ic('lightbulb', 18) +
          T('বৃদ্ধির টিপস', 'Growth tips') + '</h2>' +
          '<ul class="df-rows">' + tips.slice(0, 6).map(function (t) {
            return '<li><span class="df-tile-ic" style="width:36px;height:36px;margin:0">' +
              ic('check', 17) + '</span><div class="df-row-main"><small style="opacity:.9;font-size:14px">' +
              esc(t) + '</small></div></li>';
          }).join('') + '</ul></section></div>';
    };
    page({
      icon: 'trend', tab: T('গ্রোথ', 'Growth'), hash: '#/growth',
      title: T('গ্রোথ', 'Growth'),
      desc: T('আগামী দিনের বিক্রির ধারণা, সেরা গ্রাহক, মাধ্যম অনুযায়ী বিক্রি আর কাজের টিপস।',
        'Where sales are heading, your best customers, sales by method and practical tips.')
    }, function () { return api('/api/diff/growth'); }, render);
  }

  /* ================= TRUST CENTER (public) ================= */
  function trustCenter() {
    var inner = '<div id="df-tc-out"><div class="df-card df-center"><p class="df-muted">' +
      T('তথ্য লোড হচ্ছে…', 'Loading…') + '</p></div></div>';
    publicPage({
      icon: 'shield', tab: T('ট্রাস্ট সেন্টার', 'Trust center'),
      title: T('ট্রাস্ট সেন্টার', 'Trust center'),
      desc: T('আপটাইম, নিরাপত্তা, যাচাইকৃত মার্চেন্ট আর রিভিউ — যা আছে তাই, বাড়িয়ে বলা নয়।',
        'Uptime, security, verified merchants and reviews — as they are, nothing inflated.')
    }, inner, function (seq) {
      var securityDefaults = [
        [T('টাকা আপনার ওয়ালেটেই', 'Money stays in your wallet'),
         T('Kryo Pay মাঝখানে টাকা ধরে রাখে না — গ্রাহকের টাকা সরাসরি আপনার নিজের ওয়ালেটে যায়, আমরা শুধু পেমেন্ট যাচাই করি।',
           'Kryo Pay never holds money in the middle — customer money goes straight to your own wallet; we only verify the payment.')],
        [T('ভুয়া স্ক্রিনশটে প্রতারণা নয়', 'No fake-screenshot fraud'),
         T('মিল না হলে কোনো পেমেন্ট “নিশ্চিত” দেখায় না, তাই ভুয়া স্ক্রিনশট দিয়ে ঠকানো যায় না।',
           'No payment shows “confirmed” without a match, so fake screenshots cannot fool it.')],
        [T('PIN / OTP কখনো চাই না', 'We never ask for PIN or OTP'),
         T('আমরা কখনো আপনার PIN, OTP বা পাসওয়ার্ড চাই না — কেউ চাইলে দেবেন না।',
           'We never ask for your PIN, OTP or password — never share them with anyone who does.')],
        [T('আলাদা কী, যেকোনো সময় বাতিল', 'Separate keys, revocable anytime'),
         T('প্রতিটি ডিভাইস ও API-এর আলাদা key থাকে, যা যেকোনো সময় বাতিল করা যায়।',
           'Each device and API has its own key that you can revoke at any time.')]
      ];
      var paint = function (j, failed) {
        if (seq !== routeSeq || !$('df-tc-out')) return;
        j = j || {};
        var uptime = pick(j, ['uptime', 'uptimePercent', 'availability']);
        var merchants = pick(j, ['verifiedMerchants', 'merchantCount', 'merchants']);
        var processed = pick(j, ['processed', 'totalProcessed', 'volume']);
        var reviews = arr(j, ['reviews', 'testimonials']);
        var verified = arr(j, ['verified', 'verifiedList', 'featuredMerchants']);
        var security = arr(j, ['security', 'securityPoints']).map(function (x) {
          return [bi(x, 'title') || T('নিরাপত্তা', 'Security'),
                  bi(x, 'desc') || bi(x, 'description') || bi(x, 'text')];
        }).filter(function (x) { return x[1]; });
        if (!security.length) security = securityDefaults;
        $('df-tc-out').innerHTML =
          (failed ? '<div class="df-note">' +
            T('লাইভ তথ্য এই মুহূর্তে আনা যায়নি — তাই কোনো সংখ্যা দেখানো হচ্ছে না। নিচের নিরাপত্তা তথ্য সবসময় প্রযোজ্য।',
              'Live figures could not be loaded right now — so no numbers are shown. The security information below always applies.') +
            '</div>' : '') +
          '<div class="df-stats">' +
            stat(uptime !== '' ? uptime + (/%$/.test(String(uptime)) ? '' : '%') : '—',
              T('আপটাইম', 'Uptime'), uptime !== '' ? 'good' : '') +
            stat(merchants !== '' ? merchants : '—',
              T('যাচাইকৃত মার্চেন্ট', 'Verified merchants')) +
            stat(processed !== '' ? tk(processed) : '—',
              T('মোট প্রসেস হয়েছে', 'Total processed')) +
            stat(reviews.length || '—', T('প্রকাশিত রিভিউ', 'Published reviews')) +
          '</div>' +
          '<section class="df-card"><h2>' + ic('shield', 18) +
            T('নিরাপত্তা যেভাবে কাজ করে', 'How security works') + '</h2>' +
            '<div class="df-hub" style="margin:0">' + security.map(function (s) {
              return '<div class="df-card df-tile" style="margin:0">' +
                '<span class="df-tile-ic">' + ic('shield', 23) + '</span><b>' + esc(s[0]) +
                '</b><p>' + esc(s[1]) + '</p></div>';
            }).join('') + '</div></section>' +
          '<div class="df-grid df-grid-2">' +
          '<section class="df-card"><h2>' + ic('check', 18) +
            T('যাচাইকৃত মার্চেন্ট', 'Verified merchants') + '</h2>' +
            rowsOrEmpty(verified, function (m) {
              return row(pick(m, ['name', 'shop', 'business']) || T('মার্চেন্ট', 'Merchant'),
                [pick(m, ['category', 'type']), pick(m, ['since', 'joinedAt'])
                  ? T('যোগ দিয়েছেন', 'Joined') + ' ' + fmtDate(pick(m, ['since', 'joinedAt'])) : ''],
                'verified');
            }, T('এখনো কোনো মার্চেন্টের নাম প্রকাশ করা হয়নি। সংখ্যা বা নাম বানিয়ে দেখানো হয় না।',
                 'No merchant names have been published yet. We do not invent names or numbers.')) +
          '</section>' +
          '<section class="df-card"><h2>' + ic('star', 18) +
            T('মার্চেন্টদের রিভিউ', 'Merchant reviews') + '</h2>' +
            rowsOrEmpty(reviews, function (r) {
              var stars = Math.max(0, Math.min(5, Number(pick(r, ['stars', 'rating'])) || 0));
              return row(pick(r, ['name', 'author']) || T('মার্চেন্ট', 'Merchant'),
                [bi(r, 'text') || pick(r, ['review', 'comment']),
                 stars ? T('রেটিং','Rating') + ' ' + stars + '/5' : '',
                 pick(r, ['shop', 'business'])],
                pick(r, ['status']));
            }, T('এখনো কোনো রিভিউ প্রকাশ হয়নি। আসল রিভিউ এলে এখানেই দেখা যাবে।',
                 'No reviews have been published yet. Real reviews will appear here when they arrive.')) +
          '</section></div>' +
          '<p class="df-actions"><a class="df-btn" href="/users/register">' + ic('arrow', 16) +
            T('৩ দিনের ফ্রি ট্রায়ালে যাচাই করুন', 'Verify it yourself on the 3-day free trial') +
            '</a><a class="df-btn ghost" href="/users/fee-calculator">' + ic('percent', 16) +
            T('ফি ক্যালকুলেটর', 'Fee calculator') + '</a></p>';
      };
      api('/api/diff-public/trust-center', { public: true })
        .then(function (j) { paint(j, false); })
        .catch(function () { paint({}, true); });
    });
  }

  /* ================= MENU + HOMEPAGE TEASER + ROUTER ================= */
  function injectMenu() {
    if (!/^#\/dashboard/.test(KP_LOC.hash) || !localStorage.getItem('tok')) return;
    var nav = document.querySelector('.menu-items');
    if (!nav || document.getElementById('df-nav-more')) return;
    var a = document.createElement('a');
    a.id = 'df-nav-more'; a.href = '#/diff'; a.className = 'menu-item';
    a.innerHTML = ic('tools', 17) + '<span>' + T('আরও টুল', 'More tools') + '</span>';
    nav.appendChild(a);
  }
  /* Fee-calculator teaser on the homepage only, and only into a known
     anchor (or the home main) — light and non-breaking otherwise. */
  function injectTeaser() {
    var h = KP_LOC.hash;
    if (!(h === '' || h === '#/' || h === '#/home')) return;
    if (document.getElementById('df-home-teaser')) return;
    var anchor = document.getElementById('home-pricing') ||
      document.getElementById('pricing') ||
      document.getElementById('more-features') ||
      document.getElementById('features');
    var main = anchor ? null : document.querySelector('#root main.wrap, #root main');
    if (!anchor && !main) return;
    /* Never inject into auth/checkout style narrow cards. */
    if (main && main.querySelector('input[type=password], .hero .amount')) return;
    var sec = document.createElement('section');
    sec.id = 'df-home-teaser';
    sec.className = 'df-teaser';
    sec.innerHTML = '<h2>' + ic('percent', 24) +
      T('শতকরা ফিতে মাসে কত যাচ্ছে?', 'How much are percentage fees costing you?') + '</h2>' +
      '<p>' + T('আপনার মাসিক বিক্রি বসিয়ে দেখুন — Kryo Pay-এর নির্দিষ্ট প্ল্যানে কত সাশ্রয় হতে পারে। কোনো অ্যাকাউন্ট লাগবে না।',
        'Enter your monthly sales and see what a flat Kryo Pay plan could save you. No account needed.') + '</p>' +
      '<a class="df-btn" href="/users/fee-calculator">' + ic('percent', 16) +
      T('ফি ক্যালকুলেটর খুলুন', 'Open the fee calculator') + '</a> ' +
      '<a class="df-btn ghost" href="/users/free-tools">' + ic('tools', 16) +
      T('ফ্রি টুলস', 'Free tools') + '</a>';
    if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(sec, anchor);
    else main.appendChild(sec);
  }
  var ROUTES = {
    'diff': hub,
    'import': importPage,
    'fee-calculator': feeCalculator,
    'commerce-suite': commerceSuite,
    'commerce-os': commerceOs,
    'limit-intelligence': limitIntelligence,
    'setup-assistant': setupAssistant,
    'free-tools': freeTools,
    'design-studio': designStudio,
    'growth': growth,
    'trust-center': trustCenter
  };
  var OWN = /^#\/(diff|import|fee-calculator|commerce-suite|commerce-os|limit-intelligence|setup-assistant|free-tools|design-studio|growth|trust-center)(\/|$)/;
  function route() {
    var h = KP_LOC.hash.replace(/^#\//, '');
    var s = h.split('?')[0].split('/');
    if (ROUTES[s[0]]) return ROUTES[s[0]]();
    routeSeq++; /* leaving diff pages: cancel pending renders */
    setTimeout(function () { injectMenu(); injectTeaser(); }, 350);
  }
  window.addEventListener('hashchange', route);
  /* app.js re-renders only its own routes on language switch; re-render ours. */
  document.addEventListener('click', function (ev) {
    if (ev.target.closest && ev.target.closest('[data-lang]') && OWN.test(KP_LOC.hash)) {
      setTimeout(route, 0);
    }
  });
  setInterval(function () { injectMenu(); injectTeaser(); }, 1500);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', route);
  else route();
})();
