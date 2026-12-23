/* Kryo Pay Premium 2 — risk holds, failover routing, repeat payments,
   dynamic QR, credit score, biometric device unlock, offline POS,
   inventory/orders, AI support, payment protection, multi-store report,
   public status.
   Routes: #/premium2 (hub) · #/risk · #/failover · #/repeat ·
   #/dynamic-qr · #/credit-score · #/biometric · #/offline-pos ·
   #/inventory · #/ai-support · #/protection · #/stores-report ·
   #/status (public)
   Self-contained module like premium.js: own api()/T()/esc()/ic(), only
   relies on window.PG_API (config.js), window.svgIcon (icons.js) and,
   when present, window.PGH.langSwitch (app.js). Reuses premium.css pm-*
   glass classes; premium2.css adds p2-* pieces. Premium 2 menu entry is
   injected into the dashboard .menu-items bar. Backend: /api/prem2/*
   and public /api/prem2-public/*. Every page degrades gracefully
   (error card + retry, or a local-only fallback) when its API is not
   deployed yet. Also injects a payment-protection badge into the
   checkout page (#/c/<ref>) when the payment is protection-flagged. */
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
    d.className = 'pm-toast' + (bad ? ' bad' : '');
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
    var b = ev.target.closest && ev.target.closest('[data-p2-copy]');
    if (b) copyText(b.getAttribute('data-p2-copy'));
  });

  /* Public link always on the main frontend URL (same rule as app.js pubUrl). */
  var pubUrl = function (h) { var base=/vercel\.app$/i.test(location.hostname)?'https://kryopay.kesug.com':location.origin; var m=String(h||'').match(/^#\/(c|invoice|pay|shop|subscribe|receipt)\/(.+)$/); if(m){var map={c:'p',invoice:'i',pay:'pay',shop:'s',subscribe:'sub',receipt:'r'};return base+'/'+map[m[1]]+'/'+m[2];} if(/^\/(p|i|pay|s|sub|r)\//.test(String(h||''))) return base+h; return base+'/users/dashboard'+h; };
  var fmtWhen = function (v) {
    if (v == null || v === '') return '—';
    var d = new Date(v);
    return isNaN(d.getTime()) ? String(v) : d.toLocaleString(bn() ? 'bn-BD' : 'en-GB');
  };
  /* Tolerant readers: backend shapes may nest under a named key. */
  var arr = function (j, keys) {
    if (Array.isArray(j)) return j;
    if (!j || typeof j !== 'object') return [];
    var ks = keys || ['items', 'data', 'list', 'holds', 'customers', 'products',
      'orders', 'stores', 'services', 'components', 'changelog', 'updates',
      'factors', 'options', 'routes', 'numbers', 'devices', 'credentials',
      'records', 'results', 'events'];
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
  var idOf = function (x) { return pick(x, ['id', '_id', 'ref', 'sku', 'orderId']); };
  var badge = function (status) {
    if (!status) return '';
    var s = String(status);
    var cls = /fail|dead|error|revoked|rejected|closed|disabled|cancel|down|outage|high|blocked/i.test(s) ? ' bad'
      : /pend|wait|open|process|hold|review|queue|retry|partial|degraded|medium|low_stock|maintenance/i.test(s) ? ' warn'
      : /ok|done|sent|success|paid|active|enabled|approved|released|resolved|verified|complete|operational|available|in_stock/i.test(s) ? ' ok' : '';
    return '<span class="pm-badge' + cls + '">' + esc(s.replace(/_/g, ' ')) + '</span>';
  };
  var row = function (title, meta, status, actions) {
    var m = (meta || []).filter(function (x) { return x != null && x !== ''; });
    return '<li><div class="pm-row-main"><b>' + esc(title || '—') + '</b>' +
      (m.length ? '<small>' + esc(m.join(' · ')) + '</small>' : '') + '</div>' +
      badge(status) +
      (actions ? '<span class="pm-row-act">' + actions + '</span>' : '') + '</li>';
  };
  var rowsOrEmpty = function (items, render, emptyMsg) {
    if (!items.length) return '<p class="pm-muted">' +
      esc(emptyMsg || T('এখনো কিছু নেই', 'Nothing here yet')) + '</p>';
    return '<ul class="pm-rows">' + items.slice(0, 60).map(render).join('') + '</ul>';
  };
  var actBtn = function (act, id, icon, label, cls) {
    return '<button type="button" class="pm-btn small ' + (cls || 'ghost') +
      '" data-p2-act="' + esc(act) + '" data-p2-id="' + esc(id) + '">' +
      ic(icon, 15) + esc(label) + '</button>';
  };
  function bindActs(map) {
    root().querySelectorAll('[data-p2-act]').forEach(function (b) {
      b.onclick = function () {
        var fn = map[b.getAttribute('data-p2-act')];
        if (fn) fn(b.getAttribute('data-p2-id'), b);
      };
    });
  }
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
  function confirmAct(msg) { return window.confirm(msg); }
  var fullUrl = function (u) {
    u = String(u || '').trim();
    if (!u) return '';
    if (u.indexOf('#/') > -1) return pubUrl(u.slice(u.indexOf('#')));
    if (/^https?:\/\//i.test(u)) return u;
    return pubUrl('#/c/' + encodeURIComponent(u.replace(/^\/+/, '')));
  };
  var linkBox = function (url, label) {
    if (!url) return '';
    return '<p class="pm-linkrow"><code>' + esc(url) + '</code></p>' +
      '<p class="pm-actions">' +
      '<button type="button" class="pm-btn small" data-p2-copy="' + esc(url) + '">' +
        ic('copy', 15) + esc(label || T('লিংক কপি করুন', 'Copy link')) + '</button>' +
      '<a class="pm-btn ghost small" href="' + esc(url) + '" target="_blank" rel="noopener">' +
        ic('arrow', 15) + T('খুলুন', 'Open') + '</a></p>';
  };
  var statsRow = function (stats) {
    var s = stats.filter(function (x) { return x[0] !== '' && x[0] != null; });
    if (!s.length) return '';
    return '<div class="pm-stats">' + s.map(function (x) {
      return '<div class="pm-stat' + (x[2] ? ' bad' : '') + '"><b>' + esc(x[0]) +
        '</b><span>' + esc(x[1]) + '</span></div>';
    }).join('') + '</div>';
  };
  var METHODS = [
    ['bkash', 'bKash'], ['nagad', 'Nagad'], ['rocket', 'Rocket'],
    ['bank', T('ব্যাংক', 'Bank')], ['banglaqr', 'Bangla QR'], ['card', T('কার্ড', 'Card')]
  ];
  var methodSelect = function (id, selected, includeAny) {
    return '<select id="' + id + '">' +
      (includeAny ? '<option value="">' + T('যেকোনো মাধ্যম', 'Any method') + '</option>' : '') +
      METHODS.map(function (m) {
        return '<option value="' + m[0] + '"' + (selected === m[0] ? ' selected' : '') +
          '>' + esc(m[1]) + '</option>';
      }).join('') + '</select>';
  };
  var lsGet = function (key, fallback) {
    try {
      var v = JSON.parse(localStorage.getItem(key) || 'null');
      return v == null ? fallback : v;
    } catch (e) { return fallback; }
  };
  var lsSet = function (key, v) {
    try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) {}
  };

  /* ---------- shell (mirrors premium.js shell: brand, language, theme) ---------- */
  function shell(inner, opts) {
    opts = opts || {};
    document.body.classList.toggle('dark', localStorage.getItem('theme') === 'dark');
    document.documentElement.lang = bn() ? 'bn' : 'en';
    var lang = (window.PGH && window.PGH.langSwitch) ? window.PGH.langSwitch() : '';
    var user = opts.user && localStorage.getItem('tok');
    var out = user
      ? '<button type="button" class="top-link" data-act="logout">' + ic('logout', 18) +
        '<span>' + T('লগআউট', 'Log out') + '</span></button>' : '';
    var tabs = user
      ? '<nav class="pm-tabs" aria-label="Premium 2">' +
        '<a href="/users/dashboard">' + ic('home', 16) + T('ড্যাশবোর্ড', 'Dashboard') + '</a>' +
        '<a href="/users/premium2"' + (opts.tab === 'hub' ? ' class="on" aria-current="page"' : '') + '>' +
          ic('zap', 16) + 'Premium 2</a>' +
        (opts.tab && opts.tab !== 'hub'
          ? '<a class="on" aria-current="page">' + ic(opts.tabIcon || 'zap', 16) + esc(opts.tab) + '</a>' : '') +
        '</nav>'
      : '';
    root().innerHTML =
      '<header class="topbar' + (user ? ' wide' : '') + '">' +
      '<a class="brand" href="index.html" aria-label="Kryo Pay"><img class="logo-mark" src="assets/brand/logo-mark.png" alt="Kryo Pay" width="38" height="38"><span class="brand-name">Kryo Pay</span></a>' +
      '<div class="tr">' + lang +
      '<button type="button" class="theme-btn" data-theme-toggle aria-label="' + T('ডার্ক মোড', 'Dark mode') + '">' +
        ic(localStorage.getItem('theme') === 'dark' ? 'sun' : 'moon', 17) + '</button>' + out + '</div></header>' +
      '<main class="pm-wrap' + (opts.narrow ? ' narrow' : '') + '">' + tabs + inner + '</main>';
    window.scrollTo(0, 0);
  }
  var head = function (icon, title, desc) {
    return '<div class="pm-head"><h1>' + ic(icon, 25) + esc(title) + '</h1>' +
      (desc ? '<p class="pm-muted">' + esc(desc) + '</p>' : '') + '</div>';
  };
  var loading = function (opts) {
    shell('<div class="pm-card pm-center"><p class="pm-muted">' +
      T('লোড হচ্ছে…', 'Loading…') + '</p></div>', opts);
  };
  var errCard = function (e, opts, retryHash) {
    shell('<div class="pm-card pm-center"><div class="pm-err-ic">' + ic('alert', 26) + '</div>' +
      '<h1>' + T('কিছু একটা সমস্যা হয়েছে', 'Something went wrong') + '</h1>' +
      '<p class="pm-err">' + esc(e.message || e) + '</p>' +
      '<p class="pm-muted">' + T('এই Premium 2 ফিচারটি এখনো চালু না থাকলে কিছুক্ষণ পরে আবার দেখুন।',
        'If this Premium 2 feature is not live yet, please check back shortly.') + '</p>' +
      '<p class="pm-actions" style="justify-content:center">' +
      (retryHash ? '<a class="pm-btn" href="' + retryHash + '">' + ic('refresh', 16) + T('আবার চেষ্টা করুন', 'Try again') + '</a>' : '') +
      '<a class="pm-btn ghost" href="/users/premium2">' + ic('zap', 16) + 'Premium 2</a>' +
      '<a class="pm-btn ghost" href="index.html">' + T('হোমে ফিরুন', 'Back home') + '</a></p></div>', opts);
  };
  function requireLogin() {
    if (localStorage.getItem('tok')) return true;
    KP_LOC.hash = '#/login';
    return false;
  }
  /* Standard seller page: login, loading, fetch, render, graceful error. */
  function page(opts, fetcher, render) {
    if (!opts.public && !requireLogin()) return;
    var seq = ++routeSeq;
    var shellOpts = { user: !opts.public || !!localStorage.getItem('tok'),
      tab: opts.tab, tabIcon: opts.icon, narrow: opts.narrow };
    loading(shellOpts);
    Promise.resolve().then(fetcher).then(function (data) {
      if (seq !== routeSeq) return;
      shell(head(opts.icon, opts.title, opts.desc) + render(data), shellOpts);
      if (opts.bind) opts.bind(data, seq);
    }).catch(function (e) {
      if (seq === routeSeq) errCard(e, shellOpts, opts.hash);
    });
  }
  var field = function (id, label, inputHtml, hint) {
    return '<label class="pm-field"><span>' + esc(label) + '</span>' + inputHtml +
      (hint ? '<small>' + esc(hint) + '</small>' : '') + '</label>';
  };
  var inp = function (id, attrs) {
    return '<input id="' + id + '" ' + (attrs || '') + '>';
  };
  var switchRow = function (id, label, checked, hint) {
    return '<label class="pm-switch"><input type="checkbox" id="' + id + '"' +
      (checked ? ' checked' : '') + '><s></s><span>' + esc(label) +
      (hint ? '<small class="p2-switch-hint">' + esc(hint) + '</small>' : '') + '</span></label>';
  };

  /* ================= HUB ================= */
  var FEATURES = [
    ['#/risk', 'shield', 'রিস্ক হোল্ড', 'Risk holds',
      'সন্দেহজনক পেমেন্ট আটকে রেখে যাচাই করে ছাড়ুন',
      'Hold suspicious payments, review, then release'],
    ['#/failover', 'layers', 'ফেইলওভার রাউটিং', 'Failover routing',
      'এক নম্বর বন্ধ থাকলে অটোমেটিক পরের নম্বরে পেমেন্ট যাবে',
      'If one number is down, payments fall over to the next'],
    ['#/repeat', 'refresh', 'রিপিট পেমেন্ট', 'Repeat payments',
      'সেভ করা গ্রাহকের জন্য এক ক্লিকে আবার পেমেন্ট লিংক',
      'One-click repeat payment links for saved customers'],
    ['#/dynamic-qr', 'qr', 'ডাইনামিক QR', 'Dynamic QR',
      'পরিমাণ বসিয়ে QR বানান, প্রিন্ট করে দোকানে লাগান',
      'Set an amount, generate a QR, print it for your counter'],
    ['#/credit-score', 'chart', 'ক্রেডিট স্কোর', 'Credit score',
      'পেমেন্ট ইতিহাস থেকে আপনার ব্যবসার স্কোর দেখুন',
      'Your business score from your payment history'],
    ['#/biometric', 'lock', 'বায়োমেট্রিক আনলক', 'Biometric unlock',
      'ফিঙ্গারপ্রিন্ট / ফেস দিয়ে এই ডিভাইস আনলক করুন',
      'Unlock this device with fingerprint or face'],
    ['#/offline-pos', 'card', 'অফলাইন POS', 'Offline POS',
      'ইন্টারনেট না থাকলেও বিক্রি সেভ হবে, পরে অটো সিঙ্ক',
      'Sales queue offline and sync automatically later'],
    ['#/inventory', 'package', 'ইনভেন্টরি ও অর্ডার', 'Inventory & orders',
      'পণ্য, স্টক আর অর্ডার এক জায়গায় সামলান',
      'Products, stock and orders in one place'],
    ['#/ai-support', 'message', 'AI সাপোর্ট', 'AI support',
      'বাংলা / English-এ তাৎক্ষণিক সাহায্য, দরকারে টিকিট',
      'Instant help in Bangla / English, ticket if needed'],
    ['#/protection', 'shield', 'পেমেন্ট প্রোটেকশন', 'Payment protection',
      'চেকআউটে সুরক্ষা ব্যাজ দেখিয়ে গ্রাহকের আস্থা বাড়ান',
      'Show a protection badge at checkout to build trust'],
    ['#/stores-report', 'store', 'মাল্টি-স্টোর রিপোর্ট', 'Multi-store report',
      'সব দোকান / শাখার বিক্রি এক রিপোর্টে তুলনা করুন',
      'Compare every store or branch in one report'],
    ['#/status', 'activity', 'সিস্টেম স্ট্যাটাস', 'System status',
      'Kryo Pay API-র লাইভ অবস্থা আর পরিবর্তনের তালিকা',
      'Live Kryo Pay API status and changelog']
  ];
  function hub() {
    if (!requireLogin()) return;
    routeSeq++;
    shell(head('zap', 'Premium 2',
      T('আপনার Kryo Pay অ্যাকাউন্টের সব Premium 2 টুল এক জায়গায়।',
        'Every Premium 2 tool for your Kryo Pay account, in one place.')) +
      '<div class="pm-hub">' + FEATURES.map(function (f) {
        return '<a class="pm-card pm-tile" href="' + f[0] + '">' +
          '<span class="pm-tile-ic">' + ic(f[1], 23) + '</span>' +
          '<b>' + esc(T(f[2], f[3])) + ' ' + ic('arrow', 15) + '</b>' +
          '<p>' + esc(T(f[4], f[5])) + '</p></a>';
      }).join('') + '</div>', { user: true, tab: 'hub' });
  }

  /* ================= RISK HOLDS ================= */
  function risk() {
    var render = function (data) {
      var holds = arr(data.risk, ['holds', 'items', 'data', 'list']);
      var cfg = obj(data.settings, 'settings');
      if (!Object.keys(cfg).length) cfg = obj(data.risk, 'settings');
      var sum = obj(data.risk, 'summary');
      var heldTotal = pick(sum, ['heldTotal', 'totalHeld', 'heldAmount']);
      if (heldTotal === '' && holds.length) {
        heldTotal = holds.reduce(function (a, h) {
          return a + (/released|closed/i.test(String(h.status || '')) ? 0 : Number(h.amount || 0));
        }, 0);
      }
      return statsRow([
          [holds.length, T('মোট হোল্ড', 'Total holds')],
          [heldTotal !== '' ? tk(heldTotal) : '', T('আটকে থাকা টাকা', 'Amount held')],
          [pick(sum, ['released', 'releasedCount']), T('ছাড়া হয়েছে', 'Released')]
        ]) +
        '<div class="pm-grid">' +
        '<section class="pm-card"><h2>' + ic('shield', 18) + T('হোল্ডে থাকা পেমেন্ট', 'Payments on hold') + '</h2>' +
          (data.riskErr ? '<p class="pm-err">' + esc(data.riskErr) + '</p>' :
            rowsOrEmpty(holds, function (h) {
              var status = pick(h, ['status', 'state']) || 'held';
              var open = !/released|closed|rejected/i.test(String(status));
              var score = pick(h, ['score', 'riskScore']);
              return row(pick(h, ['ref', 'paymentRef', 'reference']) || idOf(h) || T('হোল্ড', 'Hold'),
                [h.amount != null ? tk(h.amount) : '',
                 pick(h, ['method', 'provider']),
                 pick(h, ['customer', 'phone', 'sender']),
                 score !== '' ? T('রিস্ক স্কোর', 'Risk score') + ': ' + score : '',
                 pick(h, ['reason', 'note']) ? String(pick(h, ['reason', 'note'])).slice(0, 110) : '',
                 pick(h, ['releaseAt', 'autoReleaseAt']) ?
                   T('অটো ছাড়বে', 'Auto-releases') + ': ' + fmtWhen(pick(h, ['releaseAt', 'autoReleaseAt'])) : '',
                 pick(h, ['createdAt', 'at']) ? fmtWhen(pick(h, ['createdAt', 'at'])) : ''],
                status,
                open ? actBtn('release', idOf(h), 'check', T('ছাড়ুন', 'Release')) : '');
            }, T('কোনো পেমেন্ট হোল্ডে নেই — সব পরিষ্কার', 'No payments on hold — all clear'))) +
          '<h3>' + T('ম্যানুয়াল হোল্ড বসান', 'Place a manual hold') + '</h3>' +
          '<div class="pm-row2">' +
            field('p2-rk-ref', T('পেমেন্ট রেফারেন্স (ref)', 'Payment reference (ref)') + ' *',
              inp('p2-rk-ref', 'maxlength="80" placeholder="KP-XXXXXX"')) +
            field('p2-rk-amount', T('পরিমাণ (৳)', 'Amount (৳)'),
              inp('p2-rk-amount', 'type="number" min="0" step="any" inputmode="decimal" placeholder="5000"')) +
          '</div>' +
          field('p2-rk-reason', T('কারণ', 'Reason'),
            inp('p2-rk-reason', 'maxlength="200" placeholder="' +
              T('যেমন: অচেনা নম্বর থেকে বড় পেমেন্ট', 'e.g. Large payment from an unknown number') + '"')) +
          '<p class="pm-actions"><button type="button" class="pm-btn ghost" id="p2-rk-hold">' +
            ic('lock', 16) + T('হোল্ড বসান', 'Place hold') + '</button></p>' +
        '</section>' +
        '<div>' +
        '<section class="pm-card"><h2>' + ic('search', 18) + T('রিস্ক স্কোর যাচাই', 'Check a risk score') + '</h2>' +
          '<div class="pm-row2">' +
            field('p2-rs-amount', T('পরিমাণ (৳)', 'Amount (৳)'),
              inp('p2-rs-amount', 'type="number" min="0" step="any" inputmode="decimal" placeholder="10000"')) +
            field('p2-rs-method', T('মাধ্যম', 'Method'), methodSelect('p2-rs-method', 'bkash', true)) +
          '</div>' +
          '<div class="pm-row2">' +
            field('p2-rs-phone', T('গ্রাহকের নম্বর', 'Customer number'),
              inp('p2-rs-phone', 'type="tel" maxlength="20" placeholder="01XXXXXXXXX"')) +
            field('p2-rs-ref', T('পেমেন্ট ref (ঐচ্ছিক)', 'Payment ref (optional)'),
              inp('p2-rs-ref', 'maxlength="80" placeholder="KP-XXXXXX"')) +
          '</div>' +
          '<button type="button" class="pm-btn big" id="p2-rs-check">' + ic('activity', 17) +
            T('স্কোর দেখুন', 'Check score') + '</button>' +
          '<div id="p2-rs-result"></div>' +
        '</section>' +
        '<section class="pm-card"><h2>' + ic('settings', 18) + T('হোল্ড সেটিংস', 'Hold settings') + '</h2>' +
          (data.settingsErr && !Object.keys(cfg).length
            ? '<p class="pm-muted">' + esc(data.settingsErr) + '</p>' : '') +
          switchRow('p2-rk-enabled', T('রিস্ক হোল্ড চালু আছে', 'Risk holds are enabled'),
            cfg.enabled !== false,
            T('বন্ধ থাকলে কোনো পেমেন্ট অটোমেটিক আটকাবে না।',
              'When off, no payment is held automatically.')) +
          '<div class="pm-row2">' +
            field('p2-rk-threshold', T('স্কোর সীমা (এর বেশি হলে হোল্ড)', 'Score threshold (hold above this)'),
              inp('p2-rk-threshold', 'type="number" min="0" max="100" inputmode="numeric" value="' +
                esc(pick(cfg, ['threshold', 'scoreThreshold', 'holdThreshold'])) + '" placeholder="70"')) +
            field('p2-rk-hours', T('হোল্ডের সময় (ঘণ্টা)', 'Hold duration (hours)'),
              inp('p2-rk-hours', 'type="number" min="1" max="720" inputmode="numeric" value="' +
                esc(pick(cfg, ['holdHours', 'hours', 'durationHours'])) + '" placeholder="24"')) +
          '</div>' +
          field('p2-rk-maxamount', T('এই পরিমাণের বেশি হলে সবসময় যাচাই (৳, ঐচ্ছিক)',
              'Always review above this amount (৳, optional)'),
            inp('p2-rk-maxamount', 'type="number" min="0" step="any" inputmode="decimal" value="' +
              esc(pick(cfg, ['maxAmount', 'reviewAbove', 'amountThreshold'])) + '" placeholder="50000"')) +
          '<button type="button" class="pm-btn big" id="p2-rk-save">' + ic('check', 17) +
            T('সেটিংস সেভ করুন', 'Save settings') + '</button>' +
        '</section></div></div>';
    };
    page({
      icon: 'shield', tab: T('রিস্ক', 'Risk'), hash: '#/risk',
      title: T('রিস্ক হোল্ড', 'Risk holds'),
      desc: T('সন্দেহজনক পেমেন্ট আটকে রাখুন, স্কোর যাচাই করুন, নিশ্চিত হয়ে ছাড়ুন।',
        'Hold suspicious payments, check risk scores, release when sure.'),
      bind: function () {
        bindActs({
          release: function (id, btn) {
            if (!confirmAct(T('এই হোল্ড ছেড়ে দেবেন? টাকা সঙ্গে সঙ্গে হিসেবে যোগ হবে।',
              'Release this hold? The money will count immediately.'))) return;
            postAct('/api/prem2/risk/release', { id: id, ref: id },
              T('হোল্ড ছাড়া হয়েছে', 'Hold released'), function () { risk(); }, btn);
          }
        });
        $('p2-rk-hold').onclick = function () {
          var ref = val('p2-rk-ref');
          if (!ref) return toast(T('পেমেন্ট রেফারেন্স দিন', 'Enter the payment reference'), 1);
          postAct('/api/prem2/risk', {
            ref: ref,
            amount: Number(val('p2-rk-amount')) || undefined,
            reason: val('p2-rk-reason')
          }, T('হোল্ড বসানো হয়েছে', 'Hold placed'), function () { risk(); }, this);
        };
        $('p2-rs-check').onclick = function () {
          var btn = this, done = busy(btn, T('যাচাই হচ্ছে…', 'Checking…'));
          api('/api/prem2/risk/score', { body: {
            amount: Number(val('p2-rs-amount')) || undefined,
            method: val('p2-rs-method') || undefined,
            phone: val('p2-rs-phone') || undefined,
            ref: val('p2-rs-ref') || undefined
          } }).then(function (j) {
            var s = obj(j, 'risk');
            var score = pick(s, ['score', 'riskScore', 'value']);
            var level = pick(s, ['level', 'band', 'decision']) ||
              (score !== '' ? (Number(score) >= 70 ? 'high' : Number(score) >= 40 ? 'medium' : 'low') : '');
            var reasons = arr(s, ['reasons', 'signals', 'factors']);
            $('p2-rs-result').innerHTML =
              '<div class="p2-scorebox">' +
              (score !== '' ? '<b class="p2-score-num">' + esc(score) + '</b>' : '') +
              badge(level) +
              (pick(s, ['message', 'advice', 'recommendation'])
                ? '<p class="pm-muted">' + esc(pick(s, ['message', 'advice', 'recommendation'])) + '</p>' : '') +
              (reasons.length ? '<ul class="p2-plain">' + reasons.map(function (r) {
                return '<li>' + ic('alert', 14) + ' ' +
                  esc(typeof r === 'string' ? r : pick(r, ['label', 'reason', 'detail', 'name'])) + '</li>';
              }).join('') + '</ul>' : '') +
              '</div>';
          }).catch(function (e) { toast(e.message, 1); }).then(done);
        };
        $('p2-rk-save').onclick = function () {
          postAct('/api/prem2/risk/settings', {
            enabled: $('p2-rk-enabled').checked,
            threshold: Number(val('p2-rk-threshold')) || undefined,
            holdHours: Number(val('p2-rk-hours')) || undefined,
            maxAmount: Number(val('p2-rk-maxamount')) || undefined
          }, T('হোল্ড সেটিংস সেভ হয়েছে', 'Hold settings saved'),
            function () { risk(); }, this);
        };
      }
    }, function () {
      return Promise.all([
        api('/api/prem2/risk').then(function (j) { return { risk: j }; },
          function (e) { return { riskErr: e.message }; }),
        api('/api/prem2/risk/settings').then(function (j) { return { settings: j }; },
          function (e) { return { settingsErr: e.message }; })
      ]).then(function (rs) { return Object.assign({}, rs[0], rs[1]); });
    }, render);
  }

  /* ================= FAILOVER ================= */
  function failoverResult(j) {
    var opts = arr(j, ['options', 'routes', 'numbers', 'items', 'data']);
    var rec = obj(j, 'recommended');
    if (!Object.keys(rec).length) rec = obj(j, 'route');
    var recKey = pick(rec, ['number', 'account', 'id']);
    if (!opts.length && recKey) opts = [rec];
    if (!opts.length) {
      return '<p class="pm-muted">' + esc(pick(j, ['message', 'note']) ||
        T('এই পরিমাণ ও মাধ্যমের জন্য কোনো রাউট পাওয়া যায়নি।',
          'No route found for this amount and method.')) + '</p>';
    }
    return rowsOrEmpty(opts, function (o, i) {
      var num = pick(o, ['number', 'account', 'to', 'id']);
      var avail = o.available !== false && o.enabled !== false &&
        !/down|disabled|blocked|full/i.test(String(o.status || ''));
      var isRec = (recKey && num === recKey) || o.recommended === true || (!recKey && i === 0 && avail);
      return row((isRec ? T('সুপারিশকৃত: ', 'Recommended: ') : '') + (num || pick(o, ['method', 'provider']) || '—'),
        [pick(o, ['method', 'provider']),
         o.priority != null ? T('অগ্রাধিকার', 'Priority') + ' ' + o.priority : '',
         pick(o, ['limit', 'dailyLimit']) !== '' ? T('সীমা', 'Limit') + ' ' + tk(pick(o, ['limit', 'dailyLimit'])) : '',
         pick(o, ['remaining', 'remainingToday']) !== '' ?
           T('আজ বাকি', 'Remaining today') + ' ' + tk(pick(o, ['remaining', 'remainingToday'])) : '',
         pick(o, ['reason', 'note']) ? String(pick(o, ['reason', 'note'])).slice(0, 110) : ''],
        pick(o, ['status']) || (avail ? 'available' : 'down'));
    });
  }
  function failover() {
    var render = function (data) {
      return '<div class="pm-grid">' +
        '<section class="pm-card"><h2>' + ic('search', 18) + T('রাউট যাচাই করুন', 'Check the route') + '</h2>' +
          '<div class="pm-row2">' +
            field('p2-fo-amount', T('পরিমাণ (৳)', 'Amount (৳)'),
              inp('p2-fo-amount', 'type="number" min="0" step="any" inputmode="decimal" value="500"')) +
            field('p2-fo-method', T('মাধ্যম', 'Method'), methodSelect('p2-fo-method', 'bkash', true)) +
          '</div>' +
          '<button type="button" class="pm-btn big" id="p2-fo-check">' + ic('layers', 17) +
            T('কোন নম্বরে যাবে দেখুন', 'See which number it routes to') + '</button>' +
          '<p class="pm-muted">' + ic('zap', 14) + ' ' +
            T('প্রথম নম্বর বন্ধ বা লিমিট শেষ থাকলে পেমেন্ট অটোমেটিক পরের সচল নম্বরে যাবে — গ্রাহককে কিছু করতে হবে না।',
              'If the first number is down or at its limit, the payment automatically falls over to the next working number — the customer does nothing.') + '</p>' +
        '</section>' +
        '<section class="pm-card"><h2>' + ic('layers', 18) + T('রাউটের ক্রম', 'Route order') + '</h2>' +
          '<div id="p2-fo-result">' +
          (data.err ? '<p class="pm-err">' + esc(data.err) + '</p>' : failoverResult(data.j || {})) +
          '</div></section></div>';
    };
    page({
      icon: 'layers', tab: T('ফেইলওভার', 'Failover'), hash: '#/failover',
      title: T('ফেইলওভার রাউটিং', 'Failover routing'),
      desc: T('পরিমাণ ও মাধ্যম অনুযায়ী পেমেন্ট কোন নম্বরে যাবে, আর সেটা বন্ধ থাকলে কোনটায় যাবে।',
        'Which number a payment routes to by amount and method — and where it falls over if that one is down.'),
      bind: function () {
        $('p2-fo-check').onclick = function () {
          var btn = this, done = busy(btn, T('যাচাই হচ্ছে…', 'Checking…'));
          var q = '?amount=' + encodeURIComponent(val('p2-fo-amount') || '0') +
            '&method=' + encodeURIComponent(val('p2-fo-method'));
          api('/api/prem2/failover' + q).then(function (j) {
            $('p2-fo-result').innerHTML = failoverResult(j);
          }).catch(function (e) {
            $('p2-fo-result').innerHTML = '<p class="pm-err">' + esc(e.message) + '</p>';
          }).then(done);
        };
      }
    }, function () {
      return api('/api/prem2/failover?amount=500&method=bkash')
        .then(function (j) { return { j: j }; }, function (e) { return { err: e.message }; });
    }, render);
  }

  /* ================= REPEAT PAYMENTS ================= */
  var REPEAT_KEY = 'kp_p2_repeat_profile';
  function repeat() {
    var profile = lsGet(REPEAT_KEY, {});
    var render = function (data) {
      var customers = arr(data.j, ['customers', 'templates', 'items', 'data', 'list']);
      return '<div class="pm-grid">' +
        '<section class="pm-card"><h2>' + ic('user', 18) + T('সেভ করা গ্রাহক প্রোফাইল', 'Saved customer profile') + '</h2>' +
          '<p class="pm-muted">' + T('এই তথ্য শুধু এই ডিভাইসের ব্রাউজারে সেভ থাকে। এক ক্লিকে একই গ্রাহকের জন্য নতুন পেমেন্ট লিংক বানাতে পারবেন।',
            'This profile is saved only in this device\'s browser. One click creates a fresh payment link for the same customer.') + '</p>' +
          '<div class="pm-row2">' +
            field('p2-rp-name', T('গ্রাহকের নাম', 'Customer name'),
              inp('p2-rp-name', 'maxlength="80" value="' + esc(profile.name || '') +
                '" placeholder="' + T('যেমন: রহিম উদ্দিন', 'e.g. Rahim Uddin') + '"')) +
            field('p2-rp-phone', T('মোবাইল নম্বর', 'Mobile number'),
              inp('p2-rp-phone', 'type="tel" maxlength="20" value="' + esc(profile.phone || '') +
                '" placeholder="01XXXXXXXXX"')) +
          '</div>' +
          '<div class="pm-row2">' +
            field('p2-rp-amount', T('পরিমাণ (৳)', 'Amount (৳)') + ' *',
              inp('p2-rp-amount', 'type="number" min="1" step="any" inputmode="decimal" value="' +
                esc(profile.amount || '') + '" placeholder="500"')) +
            field('p2-rp-method', T('পছন্দের মাধ্যম', 'Preferred method'),
              methodSelect('p2-rp-method', profile.method || 'bkash', true)) +
          '</div>' +
          field('p2-rp-note', T('নোট', 'Note'),
            inp('p2-rp-note', 'maxlength="200" value="' + esc(profile.note || '') +
              '" placeholder="' + T('যেমন: মাসিক সাবস্ক্রিপশন', 'e.g. Monthly subscription') + '"')) +
          '<p class="pm-actions">' +
            '<button type="button" class="pm-btn" id="p2-rp-link">' + ic('zap', 16) +
              T('এক ক্লিকে রিপিট লিংক বানান', 'Create repeat link in one click') + '</button>' +
            '<button type="button" class="pm-btn ghost" id="p2-rp-save">' + ic('check', 16) +
              T('প্রোফাইল সেভ করুন', 'Save profile') + '</button>' +
            (profile.name || profile.phone
              ? '<button type="button" class="pm-btn danger" id="p2-rp-clear">' + ic('trash', 15) +
                T('মুছে ফেলুন', 'Clear') + '</button>' : '') +
          '</p><div id="p2-rp-result"></div>' +
        '</section>' +
        '<section class="pm-card"><h2>' + ic('users', 18) + T('আগের গ্রাহকগণ', 'Previous customers') + '</h2>' +
          (data.err ? '<p class="pm-muted">' + esc(data.err) + '</p>' :
            rowsOrEmpty(customers, function (c, i) {
              return row(pick(c, ['name', 'customer', 'customerName']) || pick(c, ['phone', 'number']) ||
                  T('গ্রাহক', 'Customer'),
                [pick(c, ['phone', 'number']),
                 c.amount != null ? tk(c.amount) : (c.lastAmount != null ? tk(c.lastAmount) : ''),
                 pick(c, ['method', 'provider']),
                 c.count != null ? T('পেমেন্ট', 'Payments') + ': ' + c.count : '',
                 pick(c, ['note']) ? String(pick(c, ['note'])).slice(0, 80) : '',
                 pick(c, ['lastPaidAt', 'lastAt', 'updatedAt']) ?
                   T('শেষ পেমেন্ট', 'Last paid') + ': ' + fmtWhen(pick(c, ['lastPaidAt', 'lastAt', 'updatedAt'])) : ''],
                pick(c, ['status']),
                actBtn('repeat', i, 'refresh', T('আবার লিংক', 'Repeat link')) +
                actBtn('use', i, 'user', T('প্রোফাইলে বসান', 'Use profile')));
            }, T('এখনো কোনো আগের গ্রাহক নেই — প্রথম পেমেন্টের পর এখানে দেখা যাবে',
              'No previous customers yet — they will appear after the first payment'))) +
        '</section></div>';
    };
    var makeLink = function (payload, btn) {
      var done = busy(btn, T('লিংক তৈরি হচ্ছে…', 'Creating link…'));
      api('/api/prem2/repeat/link', { body: payload }).then(function (j) {
        var url = fullUrl(pick(j, ['checkoutUrl', 'url', 'link']) || pick(j, ['ref', 'reference']));
        toast(T('রিপিট লিংক তৈরি হয়েছে', 'Repeat link created'));
        var box = $('p2-rp-result');
        if (box) {
          box.innerHTML = '<h3>' + ic('link', 15) + ' ' +
            T('গ্রাহককে এই লিংকটি পাঠান', 'Send this link to your customer') + '</h3>' +
            (url ? linkBox(url) : '<p class="pm-muted">' +
              T('লিংক তৈরি হয়েছে, কিন্তু ঠিকানা ফেরত আসেনি। ড্যাশবোর্ডে দেখুন।',
                'The link was created but no URL came back. Check your dashboard.') + '</p>');
          box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      }).catch(function (e) { toast(e.message, 1); }).then(done);
    };
    page({
      icon: 'refresh', tab: T('রিপিট', 'Repeat'), hash: '#/repeat',
      title: T('রিপিট পেমেন্ট', 'Repeat payments'),
      desc: T('নিয়মিত গ্রাহকের তথ্য সেভ রাখুন — পরের বার এক ক্লিকেই নতুন পেমেন্ট লিংক।',
        'Save a regular customer once — next time, a new payment link in one click.'),
      bind: function (data) {
        var customers = arr(data.j, ['customers', 'templates', 'items', 'data', 'list']);
        var readProfile = function () {
          return {
            name: val('p2-rp-name'), phone: val('p2-rp-phone'),
            amount: Number(val('p2-rp-amount')) || '',
            method: val('p2-rp-method'), note: val('p2-rp-note')
          };
        };
        $('p2-rp-save').onclick = function () {
          var p = readProfile();
          if (!p.name && !p.phone) return toast(T('নাম বা নম্বর দিন', 'Enter a name or number'), 1);
          lsSet(REPEAT_KEY, p);
          toast(T('প্রোফাইল এই ডিভাইসে সেভ হয়েছে', 'Profile saved on this device'));
          repeat();
        };
        var clearBtn = $('p2-rp-clear');
        if (clearBtn) clearBtn.onclick = function () {
          try { localStorage.removeItem(REPEAT_KEY); } catch (e) {}
          toast(T('সেভ করা প্রোফাইল মুছে ফেলা হয়েছে', 'Saved profile cleared'));
          repeat();
        };
        $('p2-rp-link').onclick = function () {
          var p = readProfile();
          if (!(Number(p.amount) > 0)) return toast(T('পরিমাণ দিন', 'Enter an amount'), 1);
          lsSet(REPEAT_KEY, p); /* one-click also refreshes the saved profile */
          makeLink({
            name: p.name || undefined, phone: p.phone || undefined,
            amount: Number(p.amount), method: p.method || undefined,
            note: p.note || undefined
          }, this);
        };
        bindActs({
          repeat: function (i, btn) {
            var c = customers[Number(i)] || {};
            var amount = Number(pick(c, ['amount', 'lastAmount'])) || Number(val('p2-rp-amount'));
            if (!(amount > 0)) return toast(T('আগে বামে পরিমাণ বসান', 'Enter an amount on the left first'), 1);
            makeLink({
              name: pick(c, ['name', 'customer', 'customerName']) || undefined,
              phone: pick(c, ['phone', 'number']) || undefined,
              amount: amount,
              method: pick(c, ['method', 'provider']) || undefined,
              note: pick(c, ['note']) || undefined,
              customerId: idOf(c) || undefined
            }, btn);
          },
          use: function (i) {
            var c = customers[Number(i)] || {};
            lsSet(REPEAT_KEY, {
              name: pick(c, ['name', 'customer', 'customerName']),
              phone: pick(c, ['phone', 'number']),
              amount: pick(c, ['amount', 'lastAmount']),
              method: pick(c, ['method', 'provider']),
              note: pick(c, ['note'])
            });
            toast(T('প্রোফাইলে বসানো হয়েছে', 'Loaded into the profile'));
            repeat();
          }
        });
      }
    }, function () {
      return api('/api/prem2/repeat')
        .then(function (j) { return { j: j }; }, function (e) { return { err: e.message }; });
    }, render);
  }

  /* ================= DYNAMIC QR ================= */
  var sanitizeSvg = function (svg) {
    svg = String(svg || '').trim();
    if (!/^<svg[\s>]/i.test(svg)) return '';
    return svg
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
      .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/(href|xlink:href)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '');
  };
  function dynamicQr() {
    if (!requireLogin()) return;
    routeSeq++;
    var last = null; /* {ref, url, svg, amount, note} */
    shell(head('qr', T('ডাইনামিক QR', 'Dynamic QR'),
      T('পরিমাণ বসিয়ে QR বানান — গ্রাহক স্ক্যান করলেই ঠিক ওই পরিমাণের চেকআউট খুলবে।',
        'Set an amount and generate a QR — scanning it opens checkout for exactly that amount.')) +
      '<div class="pm-grid">' +
      '<section class="pm-card"><h2>' + ic('qr', 18) + T('QR তৈরি করুন', 'Create a QR') + '</h2>' +
        field('p2-qr-amount', T('পরিমাণ (৳)', 'Amount (৳)') + ' *',
          inp('p2-qr-amount', 'type="number" min="1" step="any" inputmode="decimal" placeholder="500"')) +
        '<div class="pm-chips">' + [100, 200, 500, 1000, 2000].map(function (a) {
          return '<button type="button" class="pm-chip" data-p2-amt="' + a + '">' + tk(a) + '</button>';
        }).join('') + '</div>' +
        field('p2-qr-note', T('নোট (ঐচ্ছিক)', 'Note (optional)'),
          inp('p2-qr-note', 'maxlength="200" placeholder="' +
            T('যেমন: টেবিল ৫ / অর্ডার ১২৩', 'e.g. Table 5 / Order 123') + '"')) +
        '<button type="button" class="pm-btn big" id="p2-qr-make">' + ic('qr', 17) +
          T('QR বানান', 'Generate QR') + '</button>' +
      '</section>' +
      '<section class="pm-card pm-center"><h2 style="justify-content:center">' + ic('qr', 18) +
        T('আপনার QR', 'Your QR') + '</h2>' +
        '<div id="p2-qr-result"><p class="pm-muted">' +
          T('বামে পরিমাণ বসিয়ে QR বানান — এখানে দেখা যাবে।',
            'Enter an amount on the left and generate — the QR will appear here.') + '</p></div>' +
      '</section></div>', { user: true, tab: 'Dynamic QR', tabIcon: 'qr' });

    root().querySelectorAll('[data-p2-amt]').forEach(function (b) {
      b.onclick = function () {
        $('p2-qr-amount').value = b.getAttribute('data-p2-amt');
        root().querySelectorAll('[data-p2-amt]').forEach(function (x) { x.classList.remove('on'); });
        b.classList.add('on');
      };
    });
    $('p2-qr-make').onclick = function () {
      var amount = Number(val('p2-qr-amount'));
      if (!(amount > 0)) return toast(T('সঠিক পরিমাণ দিন', 'Enter a valid amount'), 1);
      var note = val('p2-qr-note');
      var btn = this, done = busy(btn, T('QR তৈরি হচ্ছে…', 'Generating QR…'));
      api('/api/prem2/qr', { body: { amount: amount, note: note || undefined } }).then(function (j) {
        var url = fullUrl(pick(j, ['checkoutUrl', 'url', 'link']) || pick(j, ['ref', 'reference']));
        var svg = sanitizeSvg(pick(j, ['qrSvg', 'svg', 'qr']));
        last = { ref: pick(j, ['ref', 'reference']), url: url, svg: svg, amount: amount, note: note };
        toast(T('QR তৈরি হয়েছে', 'QR generated'));
        $('p2-qr-result').innerHTML =
          '<div class="p2-qr-amt">' + tk(amount) + '</div>' +
          (note ? '<p class="pm-muted">' + esc(note) + '</p>' : '') +
          (svg ? '<div class="pm-qr p2-qr-big">' + svg + '</div>'
               : '<p class="pm-muted">' + T('QR ছবি আসেনি — নিচের লিংকটি ব্যবহার করুন।',
                   'No QR image came back — use the link below.') + '</p>') +
          (last.ref ? '<p class="pm-muted">' + T('রেফারেন্স', 'Reference') + ': <b>' + esc(last.ref) + '</b></p>' : '') +
          (url ? linkBox(url) : '') +
          '<p class="pm-actions" style="justify-content:center">' +
          '<button type="button" class="pm-btn ghost" id="p2-qr-print">' + ic('printer', 16) +
            T('প্রিন্ট করুন', 'Print') + '</button></p>';
        $('p2-qr-print').onclick = function () {
          if (!last) return;
          var w = window.open('', '_blank', 'width=420,height=640');
          if (!w) return toast(T('পপআপ বন্ধ আছে — ব্রাউজারে পপআপ অনুমতি দিন',
            'Popups are blocked — allow popups for this site'), 1);
          w.document.write('<!DOCTYPE html><html lang="' + (bn() ? 'bn' : 'en') +
            '"><head><meta charset="utf-8"><title>Kryo Pay QR</title>' +
            '<style>body{font-family:system-ui,sans-serif;text-align:center;padding:32px;color:#111827}' +
            'h1{margin:0 0 4px;font-size:22px}.amt{font-size:40px;font-weight:900;margin:10px 0}' +
            '.qr svg{width:260px;height:260px}.note{color:#475569}.url{word-break:break-all;font-size:13px;color:#475569}' +
            '</style></head><body><h1>Kryo Pay</h1>' +
            '<p class="note">' + esc(T('স্ক্যান করে পেমেন্ট করুন', 'Scan to pay')) + '</p>' +
            '<div class="amt">' + esc(tk(last.amount)) + '</div>' +
            (last.note ? '<p class="note">' + esc(last.note) + '</p>' : '') +
            '<div class="qr">' + last.svg + '</div>' +
            (last.ref ? '<p class="note">' + esc(T('রেফারেন্স', 'Reference')) + ': ' + esc(last.ref) + '</p>' : '') +
            (last.url ? '<p class="url">' + esc(last.url) + '</p>' : '') +
            '<script>window.onload=function(){window.print();};<\/script></body></html>');
          w.document.close();
        };
      }).catch(function (e) { toast(e.message, 1); }).then(done);
    };
  }

  /* ================= CREDIT SCORE ================= */
  function creditScore() {
    var render = function (j) {
      var s = obj(j, 'creditScore');
      if (!Object.keys(s).length) s = obj(j, 'score');
      if (typeof j.score === 'number' || typeof j.score === 'string') s = j;
      var score = Number(pick(s, ['score', 'value', 'points']));
      var max = Number(pick(s, ['maxScore', 'max', 'scale'])) || (score > 100 ? 850 : 100);
      var frac = isFinite(score) ? Math.max(0, Math.min(1, score / max)) : 0;
      var grade = pick(s, ['grade', 'band', 'label', 'level']) ||
        (frac >= 0.8 ? T('চমৎকার', 'Excellent') : frac >= 0.65 ? T('ভালো', 'Good')
          : frac >= 0.45 ? T('মোটামুটি', 'Fair') : T('উন্নতি দরকার', 'Needs improvement'));
      var arcLen = Math.PI * 80; /* semicircle r=80 */
      var factors = arr(s, ['factors', 'reasons', 'signals']);
      if (!factors.length) factors = arr(j, ['factors', 'reasons', 'signals']);
      var tips = arr(s, ['tips', 'advice', 'improvements']);
      return '<div class="pm-grid">' +
        '<section class="pm-card pm-center"><h2 style="justify-content:center">' + ic('chart', 18) +
          T('আপনার ক্রেডিট স্কোর', 'Your credit score') + '</h2>' +
          '<div class="p2-gauge" role="img" aria-label="' +
            esc(T('ক্রেডিট স্কোর', 'Credit score') + ' ' + (isFinite(score) ? score : '—') + ' / ' + max) + '">' +
            '<svg viewBox="0 0 200 118" width="260" height="153" aria-hidden="true">' +
            '<path d="M20 105 A80 80 0 0 1 180 105" fill="none" stroke="rgba(100,116,139,.25)" stroke-width="16" stroke-linecap="round"/>' +
            '<path d="M20 105 A80 80 0 0 1 180 105" fill="none" stroke="#0d9488" stroke-width="16" stroke-linecap="round" ' +
              'stroke-dasharray="' + arcLen.toFixed(1) + '" stroke-dashoffset="' + (arcLen * (1 - frac)).toFixed(1) + '"/>' +
            '</svg>' +
            '<div class="p2-gauge-num"><b>' + esc(isFinite(score) ? score : '—') + '</b>' +
            '<span>/ ' + esc(max) + '</span></div>' +
          '</div>' +
          '<p>' + badge(grade) + '</p>' +
          (pick(s, ['updatedAt', 'asOf']) ? '<p class="pm-muted">' +
            T('হালনাগাদ', 'Updated') + ': ' + fmtWhen(pick(s, ['updatedAt', 'asOf'])) + '</p>' : '') +
          statsRow([
            [pick(s, ['totalPayments', 'payments']), T('মোট পেমেন্ট', 'Total payments')],
            [pick(s, ['successRate']) !== '' ? pick(s, ['successRate']) + '%' : '', T('সফলতার হার', 'Success rate')],
            [pick(s, ['disputes', 'disputeCount']), T('বিরোধ', 'Disputes')],
            [pick(s, ['memberMonths', 'monthsActive']), T('সক্রিয় মাস', 'Active months')]
          ]) +
          '<p class="pm-muted">' + T('এই স্কোর আপনার Kryo Pay পেমেন্ট ইতিহাস থেকে তৈরি — ব্যাংকের ক্রেডিট স্কোর নয়।',
            'This score comes from your Kryo Pay payment history — it is not a bank credit score.') + '</p>' +
        '</section>' +
        '<section class="pm-card"><h2>' + ic('list', 18) + T('স্কোরে যা প্রভাব ফেলছে', 'What affects your score') + '</h2>' +
          rowsOrEmpty(factors, function (f) {
            var impact = pick(f, ['impact', 'effect', 'points', 'weight']);
            var positive = f.positive === true || /^\+/.test(String(impact)) ||
              /positive|good|up/i.test(String(pick(f, ['direction', 'type'])));
            return row(pick(f, ['label', 'name', 'title']) || '—',
              [pick(f, ['detail', 'description', 'note']) ?
                String(pick(f, ['detail', 'description', 'note'])).slice(0, 140) : ''],
              impact !== '' ? (positive && !/^\+/.test(String(impact)) ? '+' + impact : impact) : '',
              '');
          }, T('বিস্তারিত ফ্যাক্টর এখনো পাওয়া যায়নি', 'No factor breakdown available yet')) +
          (tips.length ? '<h3>' + ic('lightbulb', 15) + ' ' + T('স্কোর বাড়ানোর উপায়', 'Ways to raise your score') + '</h3>' +
            '<ul class="p2-plain">' + tips.map(function (t) {
              return '<li>' + ic('check', 14) + ' ' +
                esc(typeof t === 'string' ? t : pick(t, ['label', 'tip', 'detail', 'title'])) + '</li>';
            }).join('') + '</ul>' : '') +
        '</section></div>';
    };
    page({
      icon: 'chart', tab: T('ক্রেডিট স্কোর', 'Credit score'), hash: '#/credit-score',
      title: T('ক্রেডিট স্কোর', 'Credit score'),
      desc: T('নিয়মিত সফল পেমেন্ট আর কম বিরোধ মানেই বেশি স্কোর — ভবিষ্যতে ভালো শর্ত পেতে সাহায্য করবে।',
        'Steady successful payments and few disputes mean a higher score — it helps you qualify for better terms.'),
      bind: function () {}
    }, function () { return api('/api/prem2/credit-score'); }, render);
  }

  /* ================= BIOMETRIC DEVICE UNLOCK ================= */
  var BIO_KEY = 'kp_p2_bio_cred';
  var b64url = function (buf) {
    var bytes = new Uint8Array(buf), bin = '';
    bytes.forEach(function (b) { bin += String.fromCharCode(b); });
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  };
  var unb64url = function (s) {
    s = String(s || '').replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    var bin = atob(s), bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.buffer;
  };
  var randBytes = function (n) {
    var a = new Uint8Array(n);
    (window.crypto || {}).getRandomValues ? crypto.getRandomValues(a)
      : a.forEach(function (_, i) { a[i] = Math.floor(Math.random() * 256); });
    return a;
  };
  function biometric() {
    var render = function (data) {
      var st = obj(data.j, 'biometric');
      var serverEnabled = !!(st.enabled || (data.j && data.j.enabled));
      var devices = arr(data.j, ['devices', 'credentials', 'items', 'data']);
      var localCred = '';
      try { localCred = localStorage.getItem(BIO_KEY) || ''; } catch (e) {}
      var supported = !!(window.PublicKeyCredential && navigator.credentials &&
        navigator.credentials.create && navigator.credentials.get);
      return '<div class="pm-grid">' +
        '<section class="pm-card"><h2>' + ic('lock', 18) +
          T('ডিভাইস আনলক গেট', 'Device unlock gate') + ' ' +
          badge(localCred || serverEnabled ? 'enabled' : 'disabled') + '</h2>' +
          '<p class="pm-muted">' + T('এটি এই ডিভাইসের ফিঙ্গারপ্রিন্ট / ফেস আনলক (WebAuthn platform authenticator) দিয়ে বাড়তি একটি গেট মাত্র। পাসওয়ার্ড লগইন এখনো লাগবেই — বায়োমেট্রিক পাসওয়ার্ডের বিকল্প নয়, আর সার্ভার এই আনলক যাচাই করে না।',
            'This is only an extra gate using this device\'s fingerprint / face unlock (WebAuthn platform authenticator). Password login is still required — biometrics do not replace your password, and the server does not verify this unlock.') + '</p>' +
          (data.err ? '<p class="pm-muted">' + esc(data.err) + '</p>' : '') +
          (!supported
            ? '<div class="p2-note bad">' + ic('alert', 17) + '<span>' +
              T('এই ব্রাউজার / ডিভাইসে WebAuthn সাপোর্ট নেই, তাই বায়োমেট্রিক আনলক এখানে চালু করা যাবে না। ফিঙ্গারপ্রিন্ট বা ফেস আনলক আছে এমন ফোনের আধুনিক ব্রাউজারে (HTTPS) চেষ্টা করুন। পাসওয়ার্ড লগইন আগের মতোই কাজ করবে।',
                'This browser / device does not support WebAuthn, so biometric unlock cannot be enabled here. Try a modern browser (over HTTPS) on a phone with fingerprint or face unlock. Password login keeps working as before.') +
              '</span></div>'
            : '<div id="p2-bio-avail"></div>' +
              field('p2-bio-label', T('ডিভাইসের নাম', 'Device name'),
                inp('p2-bio-label', 'maxlength="60" placeholder="' +
                  T('যেমন: আমার ফোন', 'e.g. My phone') + '"')) +
              '<p class="pm-actions">' +
              '<button type="button" class="pm-btn" id="p2-bio-register">' + ic('plus', 16) +
                T('এই ডিভাইসে বায়োমেট্রিক চালু করুন', 'Enable biometrics on this device') + '</button>' +
              (localCred
                ? '<button type="button" class="pm-btn ghost" id="p2-bio-test">' + ic('lock', 16) +
                    T('আনলক টেস্ট করুন', 'Test unlock') + '</button>' +
                  '<button type="button" class="pm-btn danger" id="p2-bio-disable">' + ic('ban', 15) +
                    T('বন্ধ করুন', 'Disable') + '</button>'
                : '') +
              '</p><div id="p2-bio-result"></div>') +
        '</section>' +
        '<section class="pm-card"><h2>' + ic('phone', 18) + T('নিবন্ধিত ডিভাইস', 'Registered devices') + '</h2>' +
          rowsOrEmpty(devices, function (d) {
            return row(pick(d, ['label', 'name', 'device']) || T('ডিভাইস', 'Device'),
              [pick(d, ['createdAt', 'at']) ? fmtWhen(pick(d, ['createdAt', 'at'])) : '',
               pick(d, ['lastUsedAt', 'lastUsed']) ?
                 T('শেষ ব্যবহার', 'Last used') + ': ' + fmtWhen(pick(d, ['lastUsedAt', 'lastUsed'])) : ''],
              pick(d, ['status']) || 'active');
          }, localCred
            ? T('এই ডিভাইসে চালু আছে (স্থানীয়ভাবে সেভ করা)।', 'Enabled on this device (saved locally).')
            : T('এখনো কোনো ডিভাইস নিবন্ধিত নেই', 'No devices registered yet')) +
          '<p class="pm-muted">' + ic('shield', 14) + ' ' +
            T('বায়োমেট্রিক তথ্য কখনো আপনার ডিভাইস ছাড়ে না — Kryo Pay শুধু ডিভাইসের নাম ও একটি আইডি রাখে।',
              'Biometric data never leaves your device — Kryo Pay only stores a device name and an ID.') + '</p>' +
        '</section></div>';
    };
    page({
      icon: 'lock', tab: T('বায়োমেট্রিক', 'Biometric'), hash: '#/biometric',
      title: T('বায়োমেট্রিক আনলক', 'Biometric unlock'),
      desc: T('ফিঙ্গারপ্রিন্ট / ফেস দিয়ে এই ডিভাইসে বাড়তি আনলক গেট — পাসওয়ার্ড লগইন তবু লাগবে।',
        'An extra fingerprint / face unlock gate on this device — password login is still required.'),
      bind: function () {
        var avail = $('p2-bio-avail');
        if (avail && window.PublicKeyCredential &&
            PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable) {
          PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().then(function (ok) {
            if (!ok && $('p2-bio-avail')) {
              $('p2-bio-avail').innerHTML = '<div class="p2-note bad">' + ic('alert', 17) + '<span>' +
                T('এই ডিভাইসে ফিঙ্গারপ্রিন্ট / ফেস আনলক পাওয়া যাচ্ছে না। ডিভাইসের সেটিংসে স্ক্রিন লক ও বায়োমেট্রিক চালু করে আবার চেষ্টা করুন।',
                  'No fingerprint / face unlock is available on this device. Turn on screen lock and biometrics in device settings, then try again.') +
                '</span></div>';
            }
          }).catch(function () {});
        }
        var regBtn = $('p2-bio-register');
        if (regBtn) regBtn.onclick = function () {
          var label = val('p2-bio-label') || T('আমার ডিভাইস', 'My device');
          var done = busy(regBtn, T('ডিভাইসে নিশ্চিত করুন…', 'Confirm on your device…'));
          var userId = randBytes(16);
          navigator.credentials.create({
            publicKey: {
              challenge: randBytes(32),
              rp: { name: 'Kryo Pay', id: location.hostname },
              user: { id: userId, name: 'kryopay-user', displayName: label },
              pubKeyCredParams: [
                { type: 'public-key', alg: -7 },   /* ES256 */
                { type: 'public-key', alg: -257 }  /* RS256 */
              ],
              authenticatorSelection: {
                authenticatorAttachment: 'platform',
                userVerification: 'required',
                residentKey: 'preferred'
              },
              timeout: 60000,
              attestation: 'none'
            }
          }).then(function (cred) {
            var credId = b64url(cred.rawId);
            try { localStorage.setItem(BIO_KEY, credId); } catch (e) {}
            return api('/api/prem2/biometric', { body: {
              action: 'register', credentialId: credId, label: label, enabled: true
            } }).then(function () {
              toast(T('বায়োমেট্রিক আনলক চালু হয়েছে', 'Biometric unlock enabled'));
              biometric();
            }, function (e) {
              /* Local gate still works even if the server record failed. */
              toast(T('ডিভাইসে চালু হয়েছে, কিন্তু সার্ভারে সেভ হয়নি: ', 'Enabled on this device, but not saved on the server: ') + e.message, 1);
              biometric();
            });
          }).catch(function (e) {
            toast(T('বায়োমেট্রিক চালু করা যায়নি: ', 'Could not enable biometrics: ') +
              (e && e.message ? e.message : e), 1);
          }).then(done);
        };
        var testBtn = $('p2-bio-test');
        if (testBtn) testBtn.onclick = function () {
          var credId = '';
          try { credId = localStorage.getItem(BIO_KEY) || ''; } catch (e) {}
          var done = busy(testBtn, T('ডিভাইসে নিশ্চিত করুন…', 'Confirm on your device…'));
          navigator.credentials.get({
            publicKey: {
              challenge: randBytes(32),
              rpId: location.hostname,
              allowCredentials: credId
                ? [{ type: 'public-key', id: unb64url(credId), transports: ['internal'] }] : [],
              userVerification: 'required',
              timeout: 60000
            }
          }).then(function () {
            toast(T('ডিভাইস আনলক সফল — মনে রাখবেন, পাসওয়ার্ড লগইন এখনো লাগবে',
              'Device unlock succeeded — remember, password login is still required'));
            var box = $('p2-bio-result');
            if (box) box.innerHTML = '<div class="p2-note ok">' + ic('check', 17) + '<span>' +
              T('আনলক গেট কাজ করছে। এটি শুধু এই ডিভাইসের যাচাই — সার্ভার এটি যাচাই করেনি এবং পাসওয়ার্ড লগইনের বিকল্প নয়।',
                'The unlock gate works. This is a device-only check — the server did not verify it and it does not replace password login.') +
              '</span></div>';
            api('/api/prem2/biometric', { body: { action: 'verify', credentialId: credId } })
              .catch(function () {});
          }).catch(function (e) {
            toast(T('আনলক হয়নি: ', 'Unlock failed: ') + (e && e.message ? e.message : e), 1);
          }).then(done);
        };
        var offBtn = $('p2-bio-disable');
        if (offBtn) offBtn.onclick = function () {
          if (!confirmAct(T('এই ডিভাইসে বায়োমেট্রিক আনলক বন্ধ করবেন?',
            'Disable biometric unlock on this device?'))) return;
          var credId = '';
          try { credId = localStorage.getItem(BIO_KEY) || ''; localStorage.removeItem(BIO_KEY); } catch (e) {}
          postAct('/api/prem2/biometric', { action: 'disable', credentialId: credId, enabled: false },
            T('বায়োমেট্রিক আনলক বন্ধ হয়েছে', 'Biometric unlock disabled'),
            function () { biometric(); }, offBtn);
        };
      }
    }, function () {
      return api('/api/prem2/biometric')
        .then(function (j) { return { j: j }; }, function (e) { return { err: e.message }; });
    }, render);
  }

  /* ================= OFFLINE POS ================= */
  var POS_KEY = 'kp_p2_pos_queue';
  var posQueue = function () {
    var q = lsGet(POS_KEY, []);
    return Array.isArray(q) ? q : [];
  };
  var posSyncing = false;
  function syncPosQueue(manual) {
    var q = posQueue();
    if (!q.length) {
      if (manual) toast(T('কিউ খালি — সিঙ্ক করার কিছু নেই', 'Queue is empty — nothing to sync'));
      return Promise.resolve(false);
    }
    if (posSyncing) return Promise.resolve(false);
    if (!navigator.onLine) {
      if (manual) toast(T('এখনো অফলাইন — ইন্টারনেট এলে অটো সিঙ্ক হবে',
        'Still offline — it will sync automatically when you are back online'), 1);
      return Promise.resolve(false);
    }
    if (!localStorage.getItem('tok')) return Promise.resolve(false);
    posSyncing = true;
    return api('/api/prem2/pos/sync', { body: { sales: q } }).then(function (j) {
      var results = arr(j, ['results', 'sales', 'items']);
      var failedIds = {};
      results.forEach(function (r) {
        if (r && (r.ok === false || /fail|error|reject/i.test(String(r.status || '')))) {
          failedIds[String(pick(r, ['id', 'localId', 'ref']))] = 1;
        }
      });
      var remaining = Object.keys(failedIds).length
        ? q.filter(function (s) { return failedIds[String(s.id)]; }) : [];
      lsSet(POS_KEY, remaining);
      var synced = q.length - remaining.length;
      toast(remaining.length
        ? T(synced + 'টি বিক্রি সিঙ্ক হয়েছে, ' + remaining.length + 'টি বাকি আছে',
            synced + ' sales synced, ' + remaining.length + ' still queued')
        : T('সব বিক্রি সিঙ্ক হয়ে গেছে (' + synced + 'টি)',
            'All sales synced (' + synced + ')'), remaining.length > 0);
      if (/^#\/offline-pos/.test(KP_LOC.hash)) offlinePos();
      return true;
    }).catch(function (e) {
      if (manual) toast(e.message, 1);
      return false;
    }).then(function (r) { posSyncing = false; return r; });
  }
  /* Auto-sync the moment connectivity returns, wherever the user is. */
  window.addEventListener('online', function () { syncPosQueue(false); });

  function offlinePos() {
    if (!requireLogin()) return;
    routeSeq++;
    var amountStr = '';
    var queue = posQueue();
    var queueTotal = queue.reduce(function (a, s) { return a + Number(s.amount || 0); }, 0);
    var online = navigator.onLine;
    shell(head('card', T('অফলাইন POS', 'Offline POS'),
      T('ইন্টারনেট না থাকলেও বিক্রি সেভ করে রাখুন — অনলাইন হলেই অটোমেটিক সিঙ্ক হয়ে যাবে।',
        'Record sales with no internet — they sync automatically when you are back online.')) +
      '<div class="pm-grid">' +
      '<section class="pm-card"><h2>' + ic('card', 18) + T('নতুন বিক্রি', 'New sale') + ' ' +
        badge(online ? 'online' : 'offline') + '</h2>' +
        '<div class="pm-pos-amt"><small>৳</small><span id="p2-pos-display">0</span></div>' +
        '<div class="pm-keypad" id="p2-pos-pad">' +
          ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back'].map(function (k) {
            return k === 'back'
              ? '<button type="button" class="pm-key util" data-p2-key="back" aria-label="' +
                T('মুছুন', 'Delete') + '">' + ic('back', 22) + '</button>'
              : '<button type="button" class="pm-key" data-p2-key="' + k + '">' + k + '</button>';
          }).join('') +
        '</div>' +
        '<div class="pm-row2">' +
          field('p2-pos-note', T('নোট', 'Note'),
            inp('p2-pos-note', 'maxlength="200" placeholder="' +
              T('যেমন: ২টা শার্ট', 'e.g. 2 shirts') + '"')) +
          field('p2-pos-method', T('মাধ্যম', 'Method'), methodSelect('p2-pos-method', 'bkash', false)) +
        '</div>' +
        '<button type="button" class="pm-btn big" id="p2-pos-save">' + ic('check', 17) +
          (online ? T('বিক্রি সেভ ও সিঙ্ক করুন', 'Save sale & sync')
                  : T('অফলাইনে কিউতে সেভ করুন', 'Save to offline queue')) + '</button>' +
        '<p class="pm-actions"><button type="button" class="pm-btn ghost" id="p2-pos-queue">' +
          ic('clock', 16) + T('পরে সিঙ্কের জন্য কিউতে রাখুন', 'Queue for later sync') + '</button></p>' +
      '</section>' +
      '<section class="pm-card"><h2>' + ic('clock', 18) + T('সিঙ্কের অপেক্ষায়', 'Waiting to sync') + '</h2>' +
        statsRow([
          [queue.length, T('কিউতে বিক্রি', 'Queued sales')],
          [tk(queueTotal), T('মোট পরিমাণ', 'Total amount')]
        ]) +
        '<p class="pm-actions">' +
          '<button type="button" class="pm-btn" id="p2-pos-sync">' + ic('refresh', 16) +
            T('এখনই সিঙ্ক করুন', 'Sync now') + '</button>' +
          (queue.length ? '<button type="button" class="pm-btn danger" id="p2-pos-clear">' +
            ic('trash', 15) + T('কিউ খালি করুন', 'Clear queue') + '</button>' : '') +
        '</p>' +
        rowsOrEmpty(queue.slice().reverse(), function (s) {
          return row(tk(s.amount),
            [pick(s, ['note']), pick(s, ['method']),
             s.at ? fmtWhen(s.at) : ''],
            'queued',
            actBtn('del', s.id, 'trash', T('মুছুন', 'Delete'), 'danger'));
        }, T('কিউ খালি — সব বিক্রি সিঙ্ক হয়ে গেছে', 'Queue is empty — every sale is synced')) +
        '<p class="pm-muted">' + ic('zap', 14) + ' ' +
          T('কিউ এই ডিভাইসের ব্রাউজারে থাকে। ইন্টারনেট ফিরলেই অটোমেটিক সিঙ্ক হবে, চাইলে "এখনই সিঙ্ক করুন" চাপুন।',
            'The queue lives in this device\'s browser. It syncs automatically when internet returns, or tap "Sync now".') + '</p>' +
      '</section></div>', { user: true, tab: 'Offline POS', tabIcon: 'card' });

    var display = function () {
      $('p2-pos-display').textContent = amountStr || '0';
    };
    $('p2-pos-pad').querySelectorAll('[data-p2-key]').forEach(function (b) {
      b.onclick = function () {
        var k = b.getAttribute('data-p2-key');
        if (k === 'back') amountStr = amountStr.slice(0, -1);
        else if (k === '.') { if (amountStr.indexOf('.') < 0) amountStr = (amountStr || '0') + '.'; }
        else if (amountStr.replace('.', '').length < 10) {
          amountStr = (amountStr === '0' ? '' : amountStr) + k;
        }
        display();
      };
    });
    var enqueue = function () {
      var amount = Number(amountStr);
      if (!(amount > 0)) { toast(T('পরিমাণ বসান', 'Enter an amount'), 1); return null; }
      var sale = {
        id: 'pos-' + Date.now() + '-' + Math.floor(Math.random() * 1e6),
        amount: amount,
        note: val('p2-pos-note') || undefined,
        method: val('p2-pos-method'),
        at: new Date().toISOString()
      };
      var q = posQueue();
      q.push(sale);
      lsSet(POS_KEY, q);
      return sale;
    };
    $('p2-pos-queue').onclick = function () {
      if (!enqueue()) return;
      toast(T('কিউতে সেভ হয়েছে — পরে সিঙ্ক হবে', 'Queued — it will sync later'));
      offlinePos();
    };
    $('p2-pos-save').onclick = function () {
      if (!enqueue()) return;
      if (!navigator.onLine) {
        toast(T('অফলাইন — কিউতে সেভ হয়েছে, ইন্টারনেট এলে অটো সিঙ্ক হবে',
          'Offline — saved to the queue, will auto-sync when internet returns'));
        offlinePos();
        return;
      }
      var done = busy(this, T('সিঙ্ক হচ্ছে…', 'Syncing…'));
      syncPosQueue(true).then(function (ok) {
        done();
        if (!ok && /^#\/offline-pos/.test(KP_LOC.hash)) offlinePos();
      });
    };
    $('p2-pos-sync').onclick = function () {
      var done = busy(this, T('সিঙ্ক হচ্ছে…', 'Syncing…'));
      syncPosQueue(true).then(done);
    };
    var clearBtn = $('p2-pos-clear');
    if (clearBtn) clearBtn.onclick = function () {
      if (!confirmAct(T('কিউর সব বিক্রি মুছে ফেলবেন? এগুলো আর সিঙ্ক হবে না।',
        'Delete every queued sale? They will never sync.'))) return;
      lsSet(POS_KEY, []);
      toast(T('কিউ খালি করা হয়েছে', 'Queue cleared'));
      offlinePos();
    };
    bindActs({
      del: function (id) {
        lsSet(POS_KEY, posQueue().filter(function (s) { return String(s.id) !== String(id); }));
        toast(T('বিক্রিটি কিউ থেকে মুছে ফেলা হয়েছে', 'Sale removed from the queue'));
        offlinePos();
      }
    });
  }

  /* ================= INVENTORY & ORDERS ================= */
  function inventory() {
    var render = function (data) {
      var products = arr(data.inv, ['products', 'items', 'data', 'list']);
      var orders = arr(data.orders, ['orders', 'items', 'data', 'list']);
      var stockOf = function (p) { return Number(pick(p, ['stock', 'qty', 'quantity', 'inventory'])) || 0; };
      var low = products.filter(function (p) {
        var t = Number(pick(p, ['lowStockAt', 'reorderAt', 'minStock'])) || 5;
        return stockOf(p) <= t;
      }).length;
      var stockValue = products.reduce(function (a, p) {
        return a + stockOf(p) * (Number(pick(p, ['price', 'amount'])) || 0);
      }, 0);
      return statsRow([
          [products.length, T('পণ্য', 'Products')],
          [tk(stockValue), T('স্টকের মূল্য', 'Stock value')],
          [low, T('কম স্টক', 'Low stock'), low > 0],
          [orders.length, T('অর্ডার', 'Orders')]
        ]) +
        '<div class="pm-grid">' +
        '<section class="pm-card"><h2>' + ic('package', 18) + T('পণ্য ও স্টক', 'Products & stock') + '</h2>' +
          (data.invErr ? '<p class="pm-err">' + esc(data.invErr) + '</p>' :
            rowsOrEmpty(products, function (p) {
              var stock = stockOf(p);
              var t = Number(pick(p, ['lowStockAt', 'reorderAt', 'minStock'])) || 5;
              return row(pick(p, ['name', 'title']) || T('পণ্য', 'Product'),
                [pick(p, ['sku']) ? 'SKU: ' + pick(p, ['sku']) : '',
                 pick(p, ['price', 'amount']) !== '' ? tk(pick(p, ['price', 'amount'])) : '',
                 T('স্টক', 'Stock') + ': ' + stock],
                stock <= 0 ? 'out_of_stock' : stock <= t ? 'low_stock' : 'in_stock',
                actBtn('minus', idOf(p), 'back', '−1') +
                actBtn('plus', idOf(p), 'plus', '+1'));
            }, T('এখনো কোনো পণ্য নেই — নিচে যোগ করুন', 'No products yet — add one below'))) +
          '<h3>' + T('নতুন পণ্য যোগ করুন', 'Add a product') + '</h3>' +
          '<div class="pm-row2">' +
            field('p2-inv-name', T('পণ্যের নাম', 'Product name') + ' *',
              inp('p2-inv-name', 'maxlength="100" placeholder="' + T('যেমন: টি-শার্ট (L)', 'e.g. T-shirt (L)') + '"')) +
            field('p2-inv-sku', 'SKU',
              inp('p2-inv-sku', 'maxlength="40" placeholder="TS-L-001"')) +
          '</div>' +
          '<div class="pm-row2">' +
            field('p2-inv-price', T('দাম (৳)', 'Price (৳)'),
              inp('p2-inv-price', 'type="number" min="0" step="any" inputmode="decimal" placeholder="650"')) +
            field('p2-inv-stock', T('শুরুর স্টক', 'Opening stock'),
              inp('p2-inv-stock', 'type="number" min="0" inputmode="numeric" placeholder="20"')) +
          '</div>' +
          '<button type="button" class="pm-btn big" id="p2-inv-add">' + ic('plus', 17) +
            T('পণ্য যোগ করুন', 'Add product') + '</button>' +
        '</section>' +
        '<section class="pm-card"><h2>' + ic('receipt', 18) + T('অর্ডার', 'Orders') + '</h2>' +
          (data.ordersErr ? '<p class="pm-err">' + esc(data.ordersErr) + '</p>' :
            rowsOrEmpty(orders, function (o) {
              var items = arr(o, ['items', 'lines']);
              return row(pick(o, ['ref', 'orderRef', 'reference']) || idOf(o) ||
                  pick(o, ['customer', 'customerName']) || T('অর্ডার', 'Order'),
                [pick(o, ['customer', 'customerName']), pick(o, ['phone']),
                 items.length ? items.map(function (it) {
                   return (pick(it, ['name', 'product']) || '') +
                     (it.qty ? ' ×' + it.qty : '');
                 }).join(', ') : pick(o, ['product', 'productName']),
                 pick(o, ['total', 'amount']) !== '' ? tk(pick(o, ['total', 'amount'])) : '',
                 pick(o, ['createdAt', 'at']) ? fmtWhen(pick(o, ['createdAt', 'at'])) : ''],
                pick(o, ['status', 'state']));
            }, T('এখনো কোনো অর্ডার নেই', 'No orders yet'))) +
          '<h3>' + T('নতুন অর্ডার', 'New order') + '</h3>' +
          '<div class="pm-row2">' +
            field('p2-ord-customer', T('গ্রাহকের নাম', 'Customer name') + ' *',
              inp('p2-ord-customer', 'maxlength="80" placeholder="' + T('যেমন: করিম', 'e.g. Karim') + '"')) +
            field('p2-ord-phone', T('মোবাইল নম্বর', 'Mobile number'),
              inp('p2-ord-phone', 'type="tel" maxlength="20" placeholder="01XXXXXXXXX"')) +
          '</div>' +
          '<div class="pm-row2">' +
            field('p2-ord-product', T('পণ্য', 'Product'),
              '<select id="p2-ord-product"><option value="">' +
              T('পণ্য বাছুন (ঐচ্ছিক)', 'Choose a product (optional)') + '</option>' +
              products.map(function (p) {
                return '<option value="' + esc(idOf(p)) + '">' +
                  esc(pick(p, ['name', 'title']) || idOf(p)) +
                  (pick(p, ['price', 'amount']) !== '' ? ' — ' + tk(pick(p, ['price', 'amount'])) : '') +
                  '</option>';
              }).join('') + '</select>') +
            field('p2-ord-qty', T('পরিমাণ (qty)', 'Quantity'),
              inp('p2-ord-qty', 'type="number" min="1" inputmode="numeric" value="1"')) +
          '</div>' +
          field('p2-ord-amount', T('মোট পরিমাণ (৳, পণ্য বাছলে অটো হতে পারে)',
              'Total amount (৳, may auto-fill from product)'),
            inp('p2-ord-amount', 'type="number" min="0" step="any" inputmode="decimal" placeholder="650"')) +
          '<button type="button" class="pm-btn big" id="p2-ord-add">' + ic('receipt', 17) +
            T('অর্ডার তৈরি করুন', 'Create order') + '</button>' +
        '</section></div>';
    };
    page({
      icon: 'package', tab: T('ইনভেন্টরি', 'Inventory'), hash: '#/inventory',
      title: T('ইনভেন্টরি ও অর্ডার', 'Inventory & orders'),
      desc: T('পণ্য আর স্টক সামলান, কম স্টকের সতর্কতা দেখুন, অর্ডার তৈরি করুন।',
        'Manage products and stock, watch low-stock warnings, and create orders.'),
      bind: function (data) {
        var products = arr(data.inv, ['products', 'items', 'data', 'list']);
        var adjust = function (id, delta, btn) {
          var p = products.filter(function (x) { return String(idOf(x)) === String(id); })[0] || {};
          var cur = Number(pick(p, ['stock', 'qty', 'quantity'])) || 0;
          var next = Math.max(0, cur + delta);
          postAct('/api/prem2/inventory',
            { action: 'adjust', id: id, delta: delta, stock: next },
            T('স্টক হালনাগাদ হয়েছে: ' + next, 'Stock updated: ' + next),
            function () { inventory(); }, btn);
        };
        bindActs({
          plus: function (id, btn) { adjust(id, 1, btn); },
          minus: function (id, btn) { adjust(id, -1, btn); }
        });
        $('p2-inv-add').onclick = function () {
          var name = val('p2-inv-name');
          if (!name) return toast(T('পণ্যের নাম দিন', 'Enter a product name'), 1);
          postAct('/api/prem2/inventory', {
            name: name,
            sku: val('p2-inv-sku') || undefined,
            price: Number(val('p2-inv-price')) || undefined,
            stock: Number(val('p2-inv-stock')) || 0
          }, T('পণ্য যোগ হয়েছে', 'Product added'), function () { inventory(); }, this);
        };
        $('p2-ord-add').onclick = function () {
          var customer = val('p2-ord-customer');
          if (!customer) return toast(T('গ্রাহকের নাম দিন', 'Enter the customer name'), 1);
          var productId = val('p2-ord-product');
          var qty = Number(val('p2-ord-qty')) || 1;
          var p = products.filter(function (x) { return String(idOf(x)) === productId; })[0];
          var amount = Number(val('p2-ord-amount')) ||
            (p ? (Number(pick(p, ['price', 'amount'])) || 0) * qty : 0) || undefined;
          postAct('/api/prem2/orders', {
            customer: customer,
            phone: val('p2-ord-phone') || undefined,
            productId: productId || undefined,
            items: productId ? [{ productId: productId, qty: qty }] : undefined,
            qty: qty,
            amount: amount,
            total: amount
          }, T('অর্ডার তৈরি হয়েছে', 'Order created'), function () { inventory(); }, this);
        };
      }
    }, function () {
      return Promise.all([
        api('/api/prem2/inventory').then(function (j) { return { inv: j }; },
          function (e) { return { invErr: e.message }; }),
        api('/api/prem2/orders').then(function (j) { return { orders: j }; },
          function (e) { return { ordersErr: e.message }; })
      ]).then(function (rs) { return Object.assign({}, rs[0], rs[1]); });
    }, render);
  }

  /* ================= AI SUPPORT ================= */
  var chatLog = []; /* survives re-renders within the session */
  function aiSupport() {
    routeSeq++;
    var seq = routeSeq;
    var quick = bn()
      ? ['পেমেন্ট আটকে আছে, কী করব?', 'চেকআউট লিংক কীভাবে বানাব?', 'ফি কত?', 'রিফান্ড কীভাবে দেব?']
      : ['A payment is stuck, what do I do?', 'How do I create a checkout link?',
         'What are the fees?', 'How do I issue a refund?'];
    shell(head('message', T('AI সাপোর্ট', 'AI support'),
      T('বাংলা বা English-এ প্রশ্ন করুন — সঙ্গে সঙ্গে উত্তর পাবেন। সমাধান না হলে প্রায়োরিটি টিকিট খুলতে পারবেন।',
        'Ask in Bangla or English — get an instant answer. If it does not solve it, open a priority ticket.')) +
      '<section class="pm-card p2-chat-card">' +
        '<div class="p2-chat" id="p2-chat-log" aria-live="polite"></div>' +
        '<div class="pm-chips" id="p2-chat-quick">' + quick.map(function (q) {
          return '<button type="button" class="pm-chip" data-p2-q="' + esc(q) + '">' + esc(q) + '</button>';
        }).join('') + '</div>' +
        '<div class="p2-chat-bar">' +
          '<input id="p2-chat-input" maxlength="1000" autocomplete="off" placeholder="' +
            T('আপনার প্রশ্ন লিখুন…', 'Type your question…') + '">' +
          '<button type="button" class="pm-btn" id="p2-chat-send">' + ic('send', 16) +
            T('পাঠান', 'Send') + '</button>' +
        '</div>' +
        '<p class="pm-muted" style="margin:10px 0 0">' + ic('ticket', 14) + ' ' +
          T('মানুষের সাহায্য লাগলে', 'Need a human?') + ' ' +
          '<a href="/users/priority-support">' + T('প্রায়োরিটি সাপোর্ট টিকিট খুলুন', 'Open a priority support ticket') + '</a></p>' +
      '</section>',
      { user: !!localStorage.getItem('tok'), tab: T('AI সাপোর্ট', 'AI support'), tabIcon: 'message' });

    var paint = function () {
      var box = $('p2-chat-log');
      if (!box) return;
      if (!chatLog.length) {
        box.innerHTML = '<div class="p2-bubble bot">' + ic('message', 15) + '<span>' +
          esc(T('আসসালামু আলাইকুম! আমি Kryo Pay AI সাপোর্ট। পেমেন্ট, চেকআউট লিংক, ফি বা রিফান্ড নিয়ে প্রশ্ন করুন।',
            'Hello! I am Kryo Pay AI support. Ask me about payments, checkout links, fees or refunds.')) +
          '</span></div>';
        return;
      }
      box.innerHTML = chatLog.map(function (m) {
        if (m.role === 'ticket') {
          return '<div class="p2-note">' + ic('ticket', 17) + '<span>' +
            esc(T('এই বিষয়ে মানুষের সাহায্য ভালো হবে।', 'A human can help better with this one.')) +
            ' <a href="/users/priority-support"><b>' +
            esc(T('প্রায়োরিটি টিকিট খুলুন', 'Open a priority ticket')) + '</b></a></span></div>';
        }
        return '<div class="p2-bubble ' + m.role + '">' +
          (m.role === 'bot' ? ic('message', 15) : '') +
          '<span>' + esc(m.text) + '</span></div>';
      }).join('');
      box.scrollTop = box.scrollHeight;
    };
    paint();

    var sending = false;
    var send = function (text) {
      text = String(text || '').trim();
      if (!text || sending) return;
      sending = true;
      chatLog.push({ role: 'me', text: text });
      paint();
      var box = $('p2-chat-log');
      var typing = document.createElement('div');
      typing.className = 'p2-bubble bot p2-typing';
      typing.innerHTML = ic('loader', 15) + '<span>' +
        esc(T('উত্তর তৈরি হচ্ছে…', 'Thinking…')) + '</span>';
      if (box) { box.appendChild(typing); box.scrollTop = box.scrollHeight; }
      var done = busy($('p2-chat-send'), T('পাঠানো হচ্ছে…', 'Sending…'));
      api('/api/prem2-public/support/chat', {
        public: true,
        body: { message: text, lang: bn() ? 'bn' : 'en' }
      }).then(function (j) {
        if (seq !== routeSeq) return;
        var reply = pick(j, ['reply', 'answer', 'message', 'text']);
        chatLog.push({ role: 'bot', text: reply ||
          T('দুঃখিত, উত্তর তৈরি করা যায়নি। আবার চেষ্টা করুন বা টিকিট খুলুন।',
            'Sorry, I could not produce an answer. Try again or open a ticket.') });
        if (j.suggestTicket || j.suggest_ticket) chatLog.push({ role: 'ticket' });
        paint();
      }).catch(function (e) {
        if (seq !== routeSeq) return;
        chatLog.push({ role: 'bot', text: e.message });
        chatLog.push({ role: 'ticket' });
        paint();
      }).then(function () { sending = false; done(); });
    };
    $('p2-chat-send').onclick = function () {
      var v = val('p2-chat-input');
      $('p2-chat-input').value = '';
      send(v);
    };
    $('p2-chat-input').addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        var v = val('p2-chat-input');
        $('p2-chat-input').value = '';
        send(v);
      }
    });
    root().querySelectorAll('[data-p2-q]').forEach(function (b) {
      b.onclick = function () { send(b.getAttribute('data-p2-q')); };
    });
  }

  /* ================= PAYMENT PROTECTION ================= */
  var protectionBadgeHtml = function (text, sub) {
    return '<div class="p2-protect-badge">' +
      '<span class="p2-protect-ic">' + ic('shield', 22) + '</span>' +
      '<span class="p2-protect-txt"><b>' + esc(text) + '</b>' +
      (sub ? '<small>' + esc(sub) + '</small>' : '') + '</span></div>';
  };
  function protection() {
    var render = function (data) {
      var cfg = obj(data.j, 'protection');
      if (!Object.keys(cfg).length) cfg = obj(data.j, 'settings');
      var enabled = cfg.enabled !== false;
      var showBadge = cfg.showBadge !== false && cfg.badge !== false;
      var badgeText = pick(cfg, ['badgeText', 'text', 'label']) ||
        T('Kryo Pay পেমেন্ট প্রোটেকশন', 'Kryo Pay Payment Protection');
      var holdDays = pick(cfg, ['holdDays', 'escrowDays', 'protectionDays']);
      return '<div class="pm-grid">' +
        '<section class="pm-card"><h2>' + ic('shield', 18) + T('প্রোটেকশন সেটিংস', 'Protection settings') + '</h2>' +
          (data.err ? '<p class="pm-muted">' + esc(data.err) + '</p>' : '') +
          switchRow('p2-pr-enabled', T('পেমেন্ট প্রোটেকশন চালু আছে', 'Payment protection is enabled'),
            enabled,
            T('চালু থাকলে সুরক্ষিত পেমেন্টের টাকা নিশ্চিত না হওয়া পর্যন্ত আটকে থাকে।',
              'When on, protected payments are held until delivery is confirmed.')) +
          switchRow('p2-pr-badge', T('চেকআউটে প্রোটেকশন ব্যাজ দেখান', 'Show the protection badge at checkout'),
            showBadge,
            T('গ্রাহক পেমেন্টের আগেই ব্যাজটি দেখে আস্থা পাবেন।',
              'Customers see the badge before paying and feel safer.')) +
          switchRow('p2-pr-auto', T('সময় শেষে অটো ছাড়ুন', 'Auto-release when the period ends'),
            cfg.autoRelease !== false,
            T('বিরোধ না থাকলে নির্ধারিত দিন পরে টাকা অটোমেটিক ছাড়া হবে।',
              'With no dispute, funds release automatically after the set days.')) +
          field('p2-pr-text', T('ব্যাজের লেখা', 'Badge text'),
            inp('p2-pr-text', 'maxlength="80" value="' + esc(badgeText) + '"')) +
          field('p2-pr-days', T('প্রোটেকশনের মেয়াদ (দিন)', 'Protection period (days)'),
            inp('p2-pr-days', 'type="number" min="0" max="90" inputmode="numeric" value="' +
              esc(holdDays) + '" placeholder="3"'),
            T('এই সময়ের মধ্যে গ্রাহক বিরোধ তুলতে পারবেন।',
              'Customers can raise a dispute within this period.')) +
          '<button type="button" class="pm-btn big" id="p2-pr-save">' + ic('check', 17) +
            T('সেটিংস সেভ করুন', 'Save settings') + '</button>' +
        '</section>' +
        '<section class="pm-card"><h2>' + ic('eye', 18) + T('চেকআউটে যেমন দেখাবে', 'Checkout preview') + '</h2>' +
          '<div class="p2-preview" id="p2-pr-preview"></div>' +
          '<p class="pm-muted">' + T('সুরক্ষিত পেমেন্টের চেকআউট পেজে এই ব্যাজটি অটোমেটিক দেখা যাবে — গ্রাহককে আলাদা কিছু করতে হবে না।',
            'This badge appears automatically on protected checkouts — customers do not need to do anything.') + '</p>' +
          statsRow([
            [pick(cfg, ['protectedPayments', 'protectedCount']), T('সুরক্ষিত পেমেন্ট', 'Protected payments')],
            [pick(cfg, ['disputes', 'disputeCount']), T('বিরোধ', 'Disputes')],
            [pick(cfg, ['released', 'releasedCount']), T('ছাড়া হয়েছে', 'Released')]
          ]) +
        '</section></div>';
    };
    page({
      icon: 'shield', tab: T('প্রোটেকশন', 'Protection'), hash: '#/protection',
      title: T('পেমেন্ট প্রোটেকশন', 'Payment protection'),
      desc: T('টাকা সুরক্ষায় রেখে গ্রাহকের আস্থা বাড়ান — চেকআউটে ব্যাজ দেখান।',
        'Hold funds safely to build customer trust — with a badge at checkout.'),
      bind: function () {
        var paintPreview = function () {
          var box = $('p2-pr-preview');
          if (!box) return;
          if (!$('p2-pr-enabled').checked || !$('p2-pr-badge').checked) {
            box.innerHTML = '<p class="pm-muted">' +
              T('ব্যাজ এখন চেকআউটে দেখা যাবে না (প্রোটেকশন বা ব্যাজ বন্ধ আছে)।',
                'The badge will not show at checkout right now (protection or badge is off).') + '</p>';
            return;
          }
          var days = Number(val('p2-pr-days'));
          box.innerHTML = protectionBadgeHtml(
            val('p2-pr-text') || T('Kryo Pay পেমেন্ট প্রোটেকশন', 'Kryo Pay Payment Protection'),
            days > 0
              ? T('ডেলিভারি নিশ্চিত না হওয়া পর্যন্ত টাকা সুরক্ষায় থাকবে (' + days + ' দিন)',
                  'Funds stay protected until delivery is confirmed (' + days + ' days)')
              : T('ডেলিভারি নিশ্চিত না হওয়া পর্যন্ত টাকা সুরক্ষায় থাকবে',
                  'Funds stay protected until delivery is confirmed'));
        };
        ['p2-pr-enabled', 'p2-pr-badge', 'p2-pr-text', 'p2-pr-days'].forEach(function (id) {
          var e = $(id);
          if (e) { e.addEventListener('input', paintPreview); e.addEventListener('change', paintPreview); }
        });
        paintPreview();
        $('p2-pr-save').onclick = function () {
          postAct('/api/prem2/protection', {
            enabled: $('p2-pr-enabled').checked,
            showBadge: $('p2-pr-badge').checked,
            autoRelease: $('p2-pr-auto').checked,
            badgeText: val('p2-pr-text'),
            holdDays: Number(val('p2-pr-days')) || undefined
          }, T('প্রোটেকশন সেটিংস সেভ হয়েছে', 'Protection settings saved'),
            function () { protection(); }, this);
        };
      }
    }, function () {
      return api('/api/prem2/protection')
        .then(function (j) { return { j: j }; }, function (e) { return { err: e.message }; });
    }, render);
  }

  /* ================= MULTI-STORE REPORT ================= */
  function storesReport() {
    var render = function (j) {
      var stores = arr(j, ['stores', 'branches', 'items', 'data', 'list']);
      var sum = obj(j, 'summary');
      if (!Object.keys(sum).length) sum = obj(j, 'totals');
      var totalOf = function (s) {
        return Number(pick(s, ['total', 'revenue', 'amount', 'sales', 'totalAmount'])) || 0;
      };
      var grand = Number(pick(sum, ['total', 'revenue', 'amount', 'totalAmount'])) ||
        stores.reduce(function (a, s) { return a + totalOf(s); }, 0);
      var maxTotal = stores.reduce(function (a, s) { return Math.max(a, totalOf(s)); }, 0);
      var sorted = stores.slice().sort(function (a, b) { return totalOf(b) - totalOf(a); });
      return statsRow([
          [stores.length, T('দোকান / শাখা', 'Stores / branches')],
          [grand ? tk(grand) : '', T('মোট বিক্রি', 'Total sales')],
          [pick(sum, ['orders', 'totalOrders', 'payments']), T('মোট অর্ডার', 'Total orders')],
          [pick(j, ['period', 'range']) || pick(sum, ['period']), T('সময়কাল', 'Period')]
        ]) +
        '<section class="pm-card"><h2>' + ic('store', 18) + T('দোকান অনুযায়ী বিক্রি', 'Sales by store') + '</h2>' +
          rowsOrEmpty(sorted, function (s) {
            var total = totalOf(s);
            var pct = maxTotal > 0 ? Math.round(total / maxTotal * 100) : 0;
            var share = grand > 0 ? Math.round(total / grand * 100) : '';
            return '<li><div class="pm-row-main"><b>' +
              esc(pick(s, ['name', 'store', 'branch', 'label']) || T('দোকান', 'Store')) + '</b>' +
              '<small>' + esc([
                pick(s, ['orders', 'orderCount', 'payments']) !== '' ?
                  T('অর্ডার', 'Orders') + ': ' + pick(s, ['orders', 'orderCount', 'payments']) : '',
                pick(s, ['successRate']) !== '' ?
                  T('সফলতা', 'Success') + ': ' + pick(s, ['successRate']) + '%' : '',
                pick(s, ['topMethod', 'method']) ?
                  T('প্রধান মাধ্যম', 'Top method') + ': ' + pick(s, ['topMethod', 'method']) : '',
                share !== '' ? T('মোটের', 'Share') + ' ' + share + '%' : ''
              ].filter(Boolean).join(' · ')) + '</small>' +
              '<span class="p2-bar"><i style="width:' + pct + '%"></i></span></div>' +
              badge(pick(s, ['status'])) +
              '<span class="pm-row-act"><b>' + tk(total) + '</b></span></li>';
          }, T('এখনো কোনো দোকানের রিপোর্ট নেই — শাখা যোগ হলে এখানে তুলনা দেখা যাবে',
            'No store report yet — branches will be compared here once added')) +
        '</section>';
    };
    page({
      icon: 'store', tab: T('স্টোর রিপোর্ট', 'Stores report'), hash: '#/stores-report',
      title: T('মাল্টি-স্টোর রিপোর্ট', 'Multi-store report'),
      desc: T('সব দোকান / শাখার বিক্রি, অর্ডার আর সফলতার হার এক জায়গায় তুলনা করুন।',
        'Compare sales, orders and success rates across every store or branch.'),
      bind: function () {}
    }, function () { return api('/api/prem2/stores/report'); }, render);
  }

  /* ================= PUBLIC STATUS ================= */
  function statusPage() {
    document.title = T('সিস্টেম স্ট্যাটাস', 'System status') + ' — Kryo Pay';
    var render = function (j) {
      var services = arr(j, ['services', 'components', 'systems', 'items', 'data']);
      var changelog = arr(j, ['changelog', 'updates', 'releases', 'history']);
      var overall = pick(j, ['status', 'overall', 'state']) ||
        (services.some(function (s) { return /down|outage/i.test(String(s.status || '')); }) ? 'down'
          : services.some(function (s) { return /degraded|maintenance|partial/i.test(String(s.status || '')); })
            ? 'degraded' : 'operational');
      var dotCls = /down|outage|error/i.test(overall) ? 'bad'
        : /degraded|maintenance|partial|warn/i.test(overall) ? 'warn' : 'ok';
      var overallText = dotCls === 'ok'
        ? T('সব সিস্টেম স্বাভাবিকভাবে চলছে', 'All systems operational')
        : dotCls === 'warn'
          ? T('কিছু সার্ভিসে সমস্যা হতে পারে', 'Some services may be degraded')
          : T('সার্ভিসে বিঘ্ন ঘটছে', 'Service disruption');
      return '<section class="pm-card pm-center">' +
          '<div class="p2-status-dot ' + dotCls + '" aria-hidden="true"></div>' +
          '<h2 style="justify-content:center">' + esc(overallText) + '</h2>' +
          (pick(j, ['message', 'note']) ? '<p class="pm-muted">' + esc(pick(j, ['message', 'note'])) + '</p>' : '') +
          (pick(j, ['updatedAt', 'checkedAt', 'at']) ? '<p class="pm-muted">' +
            T('সর্বশেষ হালনাগাদ', 'Last updated') + ': ' +
            fmtWhen(pick(j, ['updatedAt', 'checkedAt', 'at'])) + '</p>' : '') +
          '<p class="pm-actions" style="justify-content:center">' +
            '<button type="button" class="pm-btn ghost" id="p2-status-refresh">' + ic('refresh', 16) +
              T('রিফ্রেশ', 'Refresh') + '</button></p>' +
        '</section>' +
        '<div class="pm-grid pm-grid-2">' +
        '<section class="pm-card"><h2>' + ic('activity', 18) + T('সার্ভিসসমূহ', 'Services') + '</h2>' +
          rowsOrEmpty(services, function (s) {
            var st = pick(s, ['status', 'state']) || 'operational';
            var cls = /down|outage|error/i.test(st) ? 'bad'
              : /degraded|maintenance|partial/i.test(st) ? 'warn' : 'ok';
            return '<li><span class="p2-status-dot small ' + cls + '" aria-hidden="true"></span>' +
              '<div class="pm-row-main"><b>' +
              esc(pick(s, ['name', 'service', 'label']) || '—') + '</b>' +
              '<small>' + esc([
                pick(s, ['uptime']) !== '' ? T('আপটাইম', 'Uptime') + ': ' + pick(s, ['uptime']) +
                  (/%/.test(String(pick(s, ['uptime']))) ? '' : '%') : '',
                pick(s, ['latency', 'responseMs']) !== '' ?
                  T('রেসপন্স', 'Response') + ': ' + pick(s, ['latency', 'responseMs']) + ' ms' : '',
                pick(s, ['note', 'message']) ? String(pick(s, ['note', 'message'])).slice(0, 110) : ''
              ].filter(Boolean).join(' · ')) + '</small></div>' +
              badge(st) + '</li>';
          }, T('সার্ভিসের তালিকা এখনো পাওয়া যায়নি', 'No service list available yet')) +
        '</section>' +
        '<section class="pm-card"><h2>' + ic('history', 18) + T('পরিবর্তনের তালিকা', 'Changelog') + '</h2>' +
          rowsOrEmpty(changelog, function (c) {
            var notes = arr(c, ['notes', 'changes', 'items']);
            return row(
              (pick(c, ['version']) ? 'v' + String(pick(c, ['version'])).replace(/^v/i, '') + ' — ' : '') +
                (pick(c, ['title', 'name', 'summary']) || T('হালনাগাদ', 'Update')),
              [pick(c, ['date', 'releasedAt', 'at']) ? fmtWhen(pick(c, ['date', 'releasedAt', 'at'])).split(',')[0] : '',
               pick(c, ['description', 'detail', 'note']) ?
                 String(pick(c, ['description', 'detail', 'note'])).slice(0, 160) : '',
               notes.length ? notes.map(function (n) {
                 return typeof n === 'string' ? n : pick(n, ['label', 'text', 'title']);
               }).filter(Boolean).join(' · ').slice(0, 200) : ''],
              pick(c, ['type', 'tag', 'status']));
          }, T('এখনো কোনো পরিবর্তনের রেকর্ড নেই', 'No changelog entries yet')) +
        '</section></div>' +
        '<p class="pm-muted pm-center">' + ic('shield', 15) + ' ' +
          T('Kryo Pay — বাংলাদেশের জন্য নিরাপদ পেমেন্ট কনফার্মেশন।',
            'Kryo Pay — secure payment confirmation for Bangladesh.') + '</p>';
    };
    page({
      icon: 'activity', tab: T('স্ট্যাটাস', 'Status'), hash: '#/status', public: true,
      title: T('সিস্টেম স্ট্যাটাস', 'System status'),
      desc: T('Kryo Pay API ও সার্ভিসগুলোর লাইভ অবস্থা — সবার জন্য উন্মুক্ত।',
        'Live status of the Kryo Pay API and services — open to everyone.'),
      bind: function () {
        $('p2-status-refresh').onclick = statusPage;
      }
    }, function () {
      return api('/api/prem2-public/status', { public: true });
    }, render);
  }

  /* ================= CHECKOUT PROTECTION BADGE =================
     On #/c/<ref>, ask the payment API once per ref; if the payment is
     protection-flagged, inject the badge into the checkout page and
     keep it there across checkout re-renders. Fully defensive: any
     failure leaves checkout untouched. */
  var checkoutChecked = {}; /* ref -> true (protected) / false */
  var checkoutFetching = {};
  function checkoutRef() {
    var m = /^#\/c\/([^/?#]+)/.exec(KP_LOC.hash);
    return m ? decodeURIComponent(m[1]) : '';
  }
  function injectCheckoutBadge() {
    try {
      var ref = checkoutRef();
      if (!ref || checkoutChecked[ref] !== true) return;
      if (document.getElementById('p2-protection-badge')) return;
      var host = root();
      if (!host || !host.children.length) return; /* checkout not painted yet */
      var wrap = document.createElement('div');
      wrap.id = 'p2-protection-badge';
      wrap.className = 'p2-checkout-badge';
      wrap.innerHTML = protectionBadgeHtml(
        T('Kryo Pay পেমেন্ট প্রোটেকশন', 'Kryo Pay Payment Protection'),
        T('এই পেমেন্টটি সুরক্ষিত — ডেলিভারি নিশ্চিত না হওয়া পর্যন্ত টাকা আটকে থাকবে।',
          'This payment is protected — funds are held until delivery is confirmed.'));
      var anchor = host.querySelector('main') || host;
      var firstCard = anchor.querySelector('.card, section, form');
      if (firstCard && firstCard.parentNode) {
        firstCard.parentNode.insertBefore(wrap, firstCard);
      } else {
        anchor.insertBefore(wrap, anchor.firstChild);
      }
    } catch (e) { /* never break checkout */ }
  }
  function checkCheckoutBadge() {
    try {
      var ref = checkoutRef();
      if (!ref) return;
      if (checkoutChecked[ref] === true) { injectCheckoutBadge(); return; }
      if (checkoutChecked[ref] === false || checkoutFetching[ref]) return;
      checkoutFetching[ref] = true;
      api('/api/payment?ref=' + encodeURIComponent(ref), { public: true }).then(function (j) {
        var p = obj(j, 'payment');
        checkoutChecked[ref] = !!(
          j.escrowProtected || j.protectionBadge ||
          p.escrowProtected || p.protectionBadge);
        injectCheckoutBadge();
      }).catch(function () {
        checkoutChecked[ref] = false; /* stay silent, checkout unaffected */
      }).then(function () { delete checkoutFetching[ref]; });
    } catch (e) { /* never break checkout */ }
  }
  /* Light poll: covers checkout painting after our hashchange handler
     and re-renders (method select etc.) that wipe the badge. The API
     itself is hit only once per ref. */
  setInterval(checkCheckoutBadge, 1500);

  /* ================= MENU + ROUTER ================= */
  function injectMenu() {
    if (!/^#\/dashboard/.test(KP_LOC.hash) || !localStorage.getItem('tok')) return;
    var nav = document.querySelector('.menu-items');
    if (!nav || document.getElementById('p2-nav-premium2')) return;
    var a = document.createElement('a');
    a.id = 'p2-nav-premium2'; a.href = '#/premium2'; a.className = 'menu-item';
    a.innerHTML = ic('zap', 17) + '<span>Premium 2</span>';
    var premium = document.getElementById('pm-nav-premium');
    if (premium && premium.parentNode === nav && premium.nextSibling) {
      nav.insertBefore(a, premium.nextSibling);
    } else {
      nav.appendChild(a);
    }
  }
  var ROUTES = {
    'premium2': hub,
    'risk': risk,
    'failover': failover,
    'repeat': repeat,
    'dynamic-qr': dynamicQr,
    'credit-score': creditScore,
    'biometric': biometric,
    'offline-pos': offlinePos,
    'inventory': inventory,
    'ai-support': aiSupport,
    'protection': protection,
    'stores-report': storesReport,
    'status': statusPage
  };
  function route() {
    var h = KP_LOC.hash.replace(/^#\//, '');
    var s = h.split('?')[0].split('/');
    if (ROUTES[s[0]]) return ROUTES[s[0]]();
    routeSeq++; /* leaving premium2: cancel pending renders */
    setTimeout(injectMenu, 350);
    setTimeout(checkCheckoutBadge, 350);
  }
  window.addEventListener('hashchange', route);
  /* app.js re-renders only its own routes on language switch; re-render ours. */
  document.addEventListener('click', function (ev) {
    if (ev.target.closest && ev.target.closest('[data-lang]') &&
        /^#\/(premium2|risk|failover|repeat|dynamic-qr|credit-score|biometric|offline-pos|inventory|ai-support|protection|stores-report|status)(\/|$)/.test(KP_LOC.hash)) {
      setTimeout(route, 0);
    }
  });
  setInterval(injectMenu, 1500);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', route);
  else route();
})();
