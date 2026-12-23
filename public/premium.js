/* Kryo Pay Premium — sandbox, webhooks, API keys, 2FA/audit, disputes,
   splits, escrow, accounting, POS, dunning, trust badge, priority support,
   smart routing, SDK downloads.
   Routes: #/premium (hub) · #/sandbox · #/webhooks · #/api-keys ·
   #/security · #/disputes · #/splits · #/escrow · #/accounting · #/pos ·
   #/dunning · #/trust-settings · #/trust/<id> (public) ·
   #/priority-support · #/routing · #/sdk
   Self-contained module like batch7.js: own api()/T()/esc()/ic(), only
   relies on window.PG_API (config.js), window.svgIcon (icons.js) and,
   when present, window.PGH.langSwitch (app.js). Premium menu entry is
   injected into the dashboard .menu-items bar. Backend: /api/prem/* and
   public /api/prem-public/trust/<id>. Every page degrades gracefully
   (error card + retry) when its API is not deployed yet. */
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
  var routeSeq = 0;
  var pendingSecret = ''; /* one-time secret shown by the next render */ /* stale async renders must not overwrite a newer route */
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
    var b = ev.target.closest && ev.target.closest('[data-pm-copy]');
    if (b) copyText(b.getAttribute('data-pm-copy'));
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
    var ks = keys || ['items', 'data', 'list', 'keys', 'payments', 'logs', 'queue',
      'tickets', 'disputes', 'splits', 'escrows', 'entries', 'rules', 'jobs',
      'audit', 'events', 'records', 'results'];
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
  var idOf = function (x) { return pick(x, ['id', '_id', 'ref', 'keyId', 'ticketId']); };
  var badge = function (status) {
    if (!status) return '';
    var s = String(status);
    var cls = /fail|dead|error|revoked|rejected|closed|disabled|cancel/i.test(s) ? ' bad'
      : /pend|wait|open|process|hold|review|queue|retry|partial/i.test(s) ? ' warn'
      : /ok|done|sent|success|paid|active|enabled|approved|released|resolved|verified|complete/i.test(s) ? ' ok' : '';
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
    return '<ul class="pm-rows">' + items.slice(0, 50).map(render).join('') + '</ul>';
  };
  var actBtn = function (act, id, icon, label, cls) {
    return '<button type="button" class="pm-btn small ' + (cls || 'ghost') +
      '" data-pm-act="' + esc(act) + '" data-pm-id="' + esc(id) + '">' +
      ic(icon, 15) + esc(label) + '</button>';
  };
  /* Wire [data-pm-act] buttons inside the current page to a handler map. */
  function bindActs(map) {
    root().querySelectorAll('[data-pm-act]').forEach(function (b) {
      b.onclick = function () {
        var fn = map[b.getAttribute('data-pm-act')];
        if (fn) fn(b.getAttribute('data-pm-id'), b);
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
  /* POST then toast + re-render; errors toast and leave the page intact. */
  function postAct(path, body, okMsg, rerender, btn) {
    var done = busy(btn);
    return api(path, { body: body || {} }).then(function (j) {
      toast(okMsg);
      if (rerender) rerender(j);
      return j;
    }).catch(function (e) { toast(e.message, 1); }).then(done);
  }
  function confirmAct(msg) { return window.confirm(msg); }
  /* One-time secret reveal (API key / sandbox key / TOTP secret). */
  function secretBox(secret, label) {
    if (!secret) return '';
    return '<div class="pm-secret" role="alert"><b>' + ic('key', 16) + ' ' +
      esc(label || T('আপনার নতুন কী — এখনই কপি করে রাখুন, আর দেখানো হবে না',
        'Your new key — copy it now, it will not be shown again')) + '</b>' +
      '<code>' + esc(secret) + '</code>' +
      '<button type="button" class="pm-btn small" data-pm-copy="' + esc(secret) + '">' +
      ic('copy', 15) + T('কপি করুন', 'Copy') + '</button></div>';
  }
  var secretOf = function (j) {
    return pick(j, ['key', 'apiKey', 'secret', 'token', 'plainKey', 'value']) ||
      pick(obj(j, 'key'), ['key', 'secret', 'value']) ||
      pick(obj(j, 'item'), ['key', 'secret', 'apiKey']);
  };
  function paintQr(boxId, url) { /* only if a QR library global exists */
    var box = $(boxId);
    if (!box || !url) return;
    try {
      if (window.QRCode && window.QRCode.toCanvas) {
        var cv = document.createElement('canvas');
        box.appendChild(cv);
        window.QRCode.toCanvas(cv, url, { width: 176, margin: 1 });
      } else if (typeof window.QRCode === 'function') {
        new window.QRCode(box, { text: url, width: 176, height: 176 });
      } else if (typeof window.makeQrSvg === 'function') {
        box.innerHTML = window.makeQrSvg(url);
      }
    } catch (e) { box.innerHTML = ''; }
  }
  var fullUrl = function (u) {
    u = String(u || '').trim();
    if (!u) return '';
    if (u.indexOf('#/') > -1) return pubUrl(u.slice(u.indexOf('#')));
    if (/^https?:\/\//i.test(u)) return u;
    return pubUrl('#/c/' + encodeURIComponent(u.replace(/^\/+/, '')));
  };

  /* ---------- shell (mirrors app.js page(): brand, language, theme) ---------- */
  function shell(inner, opts) {
    opts = opts || {};
    document.body.classList.toggle('dark', localStorage.getItem('theme') === 'dark');
    document.documentElement.lang = bn() ? 'bn' : 'en';
    var lang = (window.PGH && window.PGH.langSwitch) ? window.PGH.langSwitch() : '';
    var out = opts.user
      ? '<button type="button" class="top-link" data-act="logout">' + ic('logout', 18) +
        '<span>' + T('লগআউট', 'Log out') + '</span></button>' : '';
    var tabs = opts.user
      ? '<nav class="pm-tabs" aria-label="Premium">' +
        '<a href="/users/dashboard">' + ic('home', 16) + T('ড্যাশবোর্ড', 'Dashboard') + '</a>' +
        '<a href="/users/premium"' + (opts.tab === 'hub' ? ' class="on" aria-current="page"' : '') + '>' +
          ic('star', 16) + 'Premium</a>' +
        (opts.tab && opts.tab !== 'hub'
          ? '<a class="on" aria-current="page">' + ic(opts.tabIcon || 'star', 16) + esc(opts.tab) + '</a>' : '') +
        '</nav>'
      : '';
    root().innerHTML =
      '<header class="topbar' + (opts.user ? ' wide' : '') + '">' +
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
      '<p class="pm-muted">' + T('এই Premium ফিচারটি এখনো চালু না থাকলে কিছুক্ষণ পরে আবার দেখুন।',
        'If this Premium feature is not live yet, please check back shortly.') + '</p>' +
      '<p class="pm-actions" style="justify-content:center">' +
      (retryHash ? '<a class="pm-btn" href="' + retryHash + '">' + ic('refresh', 16) + T('আবার চেষ্টা করুন', 'Try again') + '</a>' : '') +
      '<a class="pm-btn ghost" href="/users/premium">' + ic('star', 16) + 'Premium</a>' +
      '<a class="pm-btn ghost" href="index.html">' + T('হোমে ফিরুন', 'Back home') + '</a></p></div>', opts);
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
    var shellOpts = { user: true, tab: opts.tab, tabIcon: opts.icon };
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

  /* ================= HUB ================= */
  var FEATURES = [
    ['#/sandbox', 'code', 'Sandbox', 'Sandbox',
      'টেস্ট কী দিয়ে আসল টাকা ছাড়াই পেমেন্ট টেস্ট করুন',
      'Test payments with test keys, no real money involved'],
    ['#/webhooks', 'send', 'Webhook লগ', 'Webhook logs',
      'পাঠানো webhook দেখুন, ব্যর্থ হলে আবার পাঠান',
      'Inspect webhook deliveries and replay failures'],
    ['#/api-keys', 'key', 'API কী', 'API keys',
      'স্কোপসহ কী তৈরি, রোটেট ও বাতিল করুন',
      'Create scoped keys, rotate and revoke them'],
    ['#/security', 'shield', 'নিরাপত্তা', 'Security',
      'দুই-ধাপ যাচাই (2FA) আর অডিট লগ',
      'Two-factor authentication (2FA) and audit log'],
    ['#/disputes', 'alert', 'বিরোধ (Disputes)', 'Disputes',
      'গ্রাহকের বিরোধ দেখুন ও জবাব দিন',
      'Review and respond to customer disputes'],
    ['#/splits', 'percent', 'পেমেন্ট স্প্লিট', 'Payment splits',
      'পার্টনারের সাথে শতকরা ভাগে পেমেন্ট ভাগ করুন',
      'Split payments with partners by percentage'],
    ['#/escrow', 'lock', 'এসক্রো', 'Escrow',
      'টাকা আটকে রেখে কাজ শেষে ছাড়ুন',
      'Hold funds safely and release when work is done'],
    ['#/accounting', 'chart', 'হিসাব-নিকাশ', 'Accounting',
      'মাসিক হিসাব, CSV ও Tally এক্সপোর্ট',
      'Monthly accounts with CSV and Tally export'],
    ['#/pos', 'qr', 'POS ক্যাশিয়ার', 'POS terminal',
      'দোকানের কাউন্টারে পরিমাণ বসিয়ে QR/লিংকে পেমেন্ট নিন',
      'Take counter payments by QR or checkout link'],
    ['#/dunning', 'bell', 'ডানিং (রিমাইন্ডার)', 'Dunning',
      'বকেয়া পেমেন্টের অটো রিমাইন্ডার পাঠান',
      'Automatic reminders for unpaid invoices'],
    ['#/trust-settings', 'star', 'ট্রাস্ট ব্যাজ', 'Trust badge',
      'পাবলিক ট্রাস্ট পেজ দিয়ে গ্রাহকের আস্থা বাড়ান',
      'A public trust page that reassures your customers'],
    ['#/priority-support', 'message', 'প্রায়োরিটি সাপোর্ট', 'Priority support',
      'অগ্রাধিকার টিকিট আর কনসিয়ার্জ সাহায্য',
      'Priority tickets and concierge help'],
    ['#/routing', 'layers', 'স্মার্ট রাউটিং', 'Smart routing',
      'লিমিট অনুযায়ী নম্বরে পেমেন্ট ভাগ করে পাঠান',
      'Route payments across numbers by limit and priority'],
    ['#/sdk', 'download', 'SDK ও প্লাগইন', 'SDK & plugins',
      'SDK, WooCommerce প্লাগইন আর এমবেড কোড',
      'SDK, WooCommerce plugin and embed snippet']
  ];
  function hub() {
    if (!requireLogin()) return;
    routeSeq++;
    shell(head('star', 'Premium',
      T('আপনার Kryo Pay অ্যাকাউন্টের সব Premium টুল এক জায়গায়।',
        'Every Premium tool for your Kryo Pay account, in one place.')) +
      '<div class="pm-hub">' + FEATURES.map(function (f) {
        return '<a class="pm-card pm-tile" href="' + f[0] + '">' +
          '<span class="pm-tile-ic">' + ic(f[1], 23) + '</span>' +
          '<b>' + esc(T(f[2], f[3])) + ' ' + ic('arrow', 15) + '</b>' +
          '<p>' + esc(T(f[4], f[5])) + '</p></a>';
      }).join('') + '</div>', { user: true, tab: 'hub' });
  }

  /* ================= SANDBOX ================= */
  function sandbox() {
    var render = function (data) {
      var keys = arr(data.keys, ['keys', 'items', 'data']);
      var pays = arr(data.pays, ['payments', 'items', 'data']);
      return '<div id="pm-reveal">' + secretBox(pendingSecret) + '</div>' +
        '<div class="pm-grid"><section class="pm-card"><h2>' + ic('key', 18) +
          T('টেস্ট কী', 'Test keys') + '</h2>' +
          '<p class="pm-muted">' + T('Sandbox কী দিয়ে টেস্ট পেমেন্ট করলে আসল টাকা কাটবে না। লাইভ কী থেকে এগুলো আলাদা রাখুন।',
            'Sandbox keys never move real money. Keep them separate from your live keys.') + '</p>' +
          field('pm-sb-name', T('কীর নাম', 'Key name'),
            inp('pm-sb-name', 'maxlength="60" placeholder="' + T('যেমন: ওয়েবসাইট টেস্ট', 'e.g. Website test') + '"')) +
          '<p class="pm-actions"><button type="button" class="pm-btn" id="pm-sb-create">' +
            ic('plus', 16) + T('টেস্ট কী তৈরি করুন', 'Create test key') + '</button></p>' +
          '<h3>' + T('আপনার টেস্ট কীসমূহ', 'Your test keys') + '</h3>' +
          (data.keysErr ? '<p class="pm-err">' + esc(data.keysErr) + '</p>' :
            rowsOrEmpty(keys, function (k) {
              var masked = pick(k, ['masked', 'prefix', 'keyPrefix', 'last4']);
              return row(pick(k, ['name', 'label']) || T('টেস্ট কী', 'Test key'),
                [masked ? '••••' + String(masked).slice(-8) : '',
                 pick(k, ['createdAt', 'created']) ? fmtWhen(pick(k, ['createdAt', 'created'])) : ''],
                pick(k, ['status']) || (k.revoked ? 'revoked' : 'active'),
                k.revoked ? '' : actBtn('revoke', idOf(k), 'ban', T('বাতিল', 'Revoke'), 'danger'));
            }, T('এখনো কোনো টেস্ট কী নেই', 'No test keys yet'))) +
        '</section>' +
        '<section class="pm-card"><h2>' + ic('card', 18) + T('টেস্ট পেমেন্ট', 'Test payments') + '</h2>' +
          (data.paysErr ? '<p class="pm-err">' + esc(data.paysErr) + '</p>' :
            rowsOrEmpty(pays, function (p) {
              return row(pick(p, ['ref', 'id', 'reference']) || T('টেস্ট পেমেন্ট', 'Test payment'),
                [p.amount != null ? tk(p.amount) : '', pick(p, ['method', 'provider']),
                 pick(p, ['createdAt', 'at', 'date']) ? fmtWhen(pick(p, ['createdAt', 'at', 'date'])) : ''],
                pick(p, ['status', 'state']));
            }, T('এখনো কোনো টেস্ট পেমেন্ট হয়নি', 'No test payments yet'))) +
        '</section></div>';
    };
    page({
      icon: 'code', tab: 'Sandbox', hash: '#/sandbox',
      title: 'Sandbox',
      desc: T('আসল টাকা ছাড়াই পুরো পেমেন্ট ফ্লো টেস্ট করুন।',
        'Test the full payment flow without real money.'),
      bind: function () {
        pendingSecret = '';
        $('pm-sb-create').onclick = function () {
          var btn = this, done = busy(btn, T('তৈরি হচ্ছে…', 'Creating…'));
          api('/api/prem/sandbox/keys', { body: { name: val('pm-sb-name') } })
            .then(function (j) {
              pendingSecret = secretOf(j);
              toast(T('টেস্ট কী তৈরি হয়েছে', 'Test key created'));
              sandbox();
            }).catch(function (e) { toast(e.message, 1); }).then(done);
        };
        bindActs({
          revoke: function (id, btn) {
            if (!confirmAct(T('এই টেস্ট কী বাতিল করবেন?', 'Revoke this test key?'))) return;
            postAct('/api/prem/sandbox/keys/revoke', { id: id },
              T('টেস্ট কী বাতিল হয়েছে', 'Test key revoked'), function () { sandbox(); }, btn);
          }
        });
      }
    }, function () {
      return Promise.all([
        api('/api/prem/sandbox/keys').then(function (j) { return { keys: j }; },
          function (e) { return { keysErr: e.message }; }),
        api('/api/prem/sandbox/payments').then(function (j) { return { pays: j }; },
          function (e) { return { paysErr: e.message }; })
      ]).then(function (rs) { return Object.assign({}, rs[0], rs[1]); });
    }, render);
  }

  /* ================= WEBHOOKS ================= */
  function webhooks() {
    var render = function (j) {
      var logs = arr(j, ['logs']);
      var queue = arr(j, ['queue']);
      var renderItem = function (x) {
        var status = pick(x, ['status', 'state']) || (x.dead ? 'dead' : '');
        return row(pick(x, ['event', 'type', 'name']) || 'webhook',
          [pick(x, ['url', 'endpoint']),
           x.attempts != null ? T('চেষ্টা', 'attempts') + ': ' + x.attempts : '',
           x.statusCode ? 'HTTP ' + x.statusCode : '',
           pick(x, ['error', 'lastError']) ? String(pick(x, ['error', 'lastError'])).slice(0, 140) : '',
           pick(x, ['createdAt', 'at', 'nextAt', 'updatedAt']) ?
             fmtWhen(pick(x, ['createdAt', 'at', 'nextAt', 'updatedAt'])) : ''],
          status,
          actBtn('replay', idOf(x), 'refresh', T('আবার পাঠান', 'Replay')));
      };
      return '<p class="pm-actions"><button type="button" class="pm-btn ghost" id="pm-wh-refresh">' +
          ic('refresh', 16) + T('রিফ্রেশ', 'Refresh') + '</button></p>' +
        '<div class="pm-grid pm-grid-2">' +
        '<section class="pm-card"><h2>' + ic('send', 18) + T('ডেলিভারি লগ', 'Delivery logs') + '</h2>' +
          rowsOrEmpty(logs, renderItem, T('এখনো কোনো webhook পাঠানো হয়নি', 'No webhooks sent yet')) + '</section>' +
        '<section class="pm-card"><h2>' + ic('clock', 18) + T('অপেক্ষমাণ কিউ', 'Pending queue') + '</h2>' +
          rowsOrEmpty(queue, renderItem, T('কিউ খালি — সব পাঠানো হয়ে গেছে', 'Queue is empty — everything delivered')) + '</section>' +
        '</div>';
    };
    page({
      icon: 'send', tab: 'Webhooks', hash: '#/webhooks',
      title: T('Webhook লগ', 'Webhook logs'),
      desc: T('প্রতিটি webhook ডেলিভারি দেখুন; ব্যর্থ হলে এক ক্লিকে আবার পাঠান।',
        'See every webhook delivery; replay failures with one click.'),
      bind: function () {
        $('pm-wh-refresh').onclick = webhooks;
        bindActs({
          replay: function (id, btn) {
            postAct('/api/prem/webhooks/replay', { id: id },
              T('Webhook আবার পাঠানো হয়েছে', 'Webhook replayed'),
              function () { webhooks(); }, btn);
          }
        });
      }
    }, function () { return api('/api/prem/webhooks'); }, render);
  }

  /* ================= API KEYS ================= */
  var SCOPES = [
    ['payments:read', 'পেমেন্ট দেখা', 'Read payments'],
    ['payments:write', 'পেমেন্ট তৈরি', 'Create payments'],
    ['refunds', 'রিফান্ড', 'Refunds'],
    ['webhooks', 'Webhook', 'Webhooks'],
    ['reports', 'রিপোর্ট', 'Reports']
  ];
  function apiKeys() {
    var render = function (j) {
      var keys = arr(j, ['keys', 'items', 'data']);
      return '<div id="pm-reveal">' + secretBox(pendingSecret) + '</div><div class="pm-grid">' +
        '<section class="pm-card"><h2>' + ic('plus', 18) + T('নতুন API কী', 'New API key') + '</h2>' +
          field('pm-ak-name', T('কীর নাম', 'Key name') + ' *',
            inp('pm-ak-name', 'maxlength="60" placeholder="' + T('যেমন: মূল ওয়েবসাইট', 'e.g. Main website') + '"')) +
          '<div class="pm-field"><span>' + T('অনুমতি (scopes)', 'Permissions (scopes)') + '</span>' +
            '<div class="pm-checks">' + SCOPES.map(function (s) {
              return '<label><input type="checkbox" class="pm-scope" value="' + s[0] + '"' +
                (/read|write/.test(s[0]) ? ' checked' : '') + '>' + esc(T(s[1], s[2])) +
                ' <code>' + s[0] + '</code></label>';
            }).join('') + '</div>' +
            '<small>' + T('শুধু দরকারি অনুমতিই দিন — কম অনুমতি মানেই বেশি নিরাপত্তা।',
              'Grant only what is needed — fewer scopes means more safety.') + '</small></div>' +
          '<button type="button" class="pm-btn big" id="pm-ak-create">' + ic('key', 17) +
            T('API কী তৈরি করুন', 'Create API key') + '</button>' +
          '<p class="pm-muted">' + ic('alert', 14) + ' ' +
            T('কী তৈরি হলে একবারই পুরোটা দেখানো হবে। কখনো কারো সাথে শেয়ার করবেন না।',
              'The full key is shown only once at creation. Never share it with anyone.') + '</p>' +
        '</section>' +
        '<section class="pm-card"><h2>' + ic('key', 18) + T('আপনার API কীসমূহ', 'Your API keys') + '</h2>' +
          rowsOrEmpty(keys, function (k) {
            var scopes = Array.isArray(k.scopes) ? k.scopes.join(', ') : pick(k, ['scopes', 'scope']);
            var masked = pick(k, ['masked', 'prefix', 'keyPrefix', 'last4']);
            var dead = k.revoked || /revoked/i.test(String(k.status || ''));
            return row(pick(k, ['name', 'label']) || 'API key',
              [masked ? '••••' + String(masked).slice(-8) : '', scopes,
               pick(k, ['lastUsedAt', 'lastUsed']) ?
                 T('শেষ ব্যবহার', 'Last used') + ': ' + fmtWhen(pick(k, ['lastUsedAt', 'lastUsed'])) : '',
               pick(k, ['createdAt', 'created']) ? fmtWhen(pick(k, ['createdAt', 'created'])) : ''],
              pick(k, ['status']) || (dead ? 'revoked' : 'active'),
              dead ? '' :
                actBtn('rotate', idOf(k), 'refresh', T('রোটেট', 'Rotate')) +
                actBtn('revoke', idOf(k), 'ban', T('বাতিল', 'Revoke'), 'danger'));
          }, T('এখনো কোনো API কী নেই', 'No API keys yet')) +
        '</section></div>';
    };
    page({
      icon: 'key', tab: 'API keys', hash: '#/api-keys',
      title: T('API কী', 'API keys'),
      desc: T('স্কোপসহ কী বানান, সন্দেহ হলে রোটেট করুন, দরকার শেষে বাতিল করুন।',
        'Create scoped keys, rotate on suspicion, revoke when done.'),
      bind: function () {
        pendingSecret = '';
        $('pm-ak-create').onclick = function () {
          var name = val('pm-ak-name');
          if (!name) return toast(T('কীর নাম দিন', 'Enter a key name'), 1);
          var scopes = [];
          root().querySelectorAll('.pm-scope:checked').forEach(function (c) { scopes.push(c.value); });
          if (!scopes.length) return toast(T('অন্তত একটা অনুমতি বাছুন', 'Pick at least one scope'), 1);
          var btn = this, done = busy(btn, T('তৈরি হচ্ছে…', 'Creating…'));
          api('/api/prem/api-keys', { body: { name: name, scopes: scopes } })
            .then(function (j) {
              toast(T('API কী তৈরি হয়েছে', 'API key created'));
              pendingSecret = secretOf(j);
              apiKeys();
            }).catch(function (e) { toast(e.message, 1); }).then(done);
        };
        bindActs({
          rotate: function (id, btn) {
            if (!confirmAct(T('রোটেট করলে পুরনো কী সঙ্গে সঙ্গে বন্ধ হয়ে যাবে। চালিয়ে যাবেন?',
              'Rotating disables the old key immediately. Continue?'))) return;
            var done = busy(btn);
            api('/api/prem/api-keys/rotate', { body: { id: id } }).then(function (j) {
              toast(T('কী রোটেট হয়েছে', 'Key rotated'));
              pendingSecret = secretOf(j);
              apiKeys();
            }).catch(function (e) { toast(e.message, 1); }).then(done);
          },
          revoke: function (id, btn) {
            if (!confirmAct(T('এই API কী বাতিল করবেন? এটি আর কাজ করবে না।',
              'Revoke this API key? It will stop working immediately.'))) return;
            postAct('/api/prem/api-keys/revoke', { id: id },
              T('API কী বাতিল হয়েছে', 'API key revoked'), function () { apiKeys(); }, btn);
          }
        });
      }
    }, function () { return api('/api/prem/api-keys'); }, render);
  }

  /* ================= SECURITY (2FA + AUDIT) ================= */
  function security() {
    var render = function (data) {
      var st = obj(data.twofa, 'twofa');
      var enabled = !!(st.enabled || st.twoFactorEnabled || st.active);
      var audit = arr(data.audit, ['audit', 'logs', 'items', 'events', 'data']);
      return '<div class="pm-grid">' +
        '<section class="pm-card"><h2>' + ic('shield', 18) +
          T('দুই-ধাপ যাচাই (2FA)', 'Two-factor authentication (2FA)') + ' ' +
          badge(enabled ? 'enabled' : 'disabled') + '</h2>' +
          (data.twofaErr ? '<p class="pm-err">' + esc(data.twofaErr) + '</p>' :
            enabled
              ? '<p class="pm-muted">' + T('2FA চালু আছে। লগইনের সময় authenticator অ্যাপের ৬-সংখ্যার কোড লাগবে।',
                  '2FA is on. Signing in requires the 6-digit code from your authenticator app.') + '</p>' +
                field('pm-2fa-off-code', T('বন্ধ করতে বর্তমান কোড দিন', 'Enter a current code to disable'),
                  inp('pm-2fa-off-code', 'inputmode="numeric" autocomplete="one-time-code" maxlength="8" placeholder="123456"')) +
                '<p class="pm-actions"><button type="button" class="pm-btn danger" id="pm-2fa-disable">' +
                  ic('ban', 16) + T('2FA বন্ধ করুন', 'Disable 2FA') + '</button></p>'
              : '<p class="pm-muted">' + T('Google Authenticator জাতীয় অ্যাপ দিয়ে অ্যাকাউন্টে বাড়তি নিরাপত্তা যোগ করুন।',
                  'Add an extra layer of security with an app like Google Authenticator.') + '</p>' +
                '<p class="pm-actions"><button type="button" class="pm-btn" id="pm-2fa-setup">' +
                  ic('plus', 16) + T('2FA সেটআপ শুরু করুন', 'Start 2FA setup') + '</button></p>' +
                '<div id="pm-2fa-setup-box"></div>') +
        '</section>' +
        '<section class="pm-card"><h2>' + ic('history', 18) + T('অডিট লগ', 'Audit log') + '</h2>' +
          (data.auditErr ? '<p class="pm-err">' + esc(data.auditErr) + '</p>' :
            rowsOrEmpty(audit, function (a) {
              return row(pick(a, ['action', 'event', 'type', 'message']) || '—',
                [pick(a, ['ip', 'ipAddress']), pick(a, ['device', 'userAgent']) ?
                   String(pick(a, ['device', 'userAgent'])).slice(0, 60) : '',
                 pick(a, ['detail', 'details', 'note']) ?
                   String(pick(a, ['detail', 'details', 'note'])).slice(0, 120) : '',
                 pick(a, ['createdAt', 'at', 'time']) ? fmtWhen(pick(a, ['createdAt', 'at', 'time'])) : ''],
                pick(a, ['status', 'result']));
            }, T('এখনো কোনো অডিট রেকর্ড নেই', 'No audit records yet'))) +
        '</section></div>';
    };
    page({
      icon: 'shield', tab: T('নিরাপত্তা', 'Security'), hash: '#/security',
      title: T('নিরাপত্তা', 'Security'),
      desc: T('2FA চালু করুন আর অ্যাকাউন্টে কী কী হয়েছে অডিট লগে দেখুন।',
        'Enable 2FA and review account activity in the audit log.'),
      bind: function () {
        var setupBtn = $('pm-2fa-setup');
        if (setupBtn) setupBtn.onclick = function () {
          var done = busy(setupBtn, T('তৈরি হচ্ছে…', 'Preparing…'));
          api('/api/prem/2fa/setup', { body: {} }).then(function (j) {
            var secret = pick(j, ['secret', 'key', 'totpSecret']) || secretOf(j);
            var uri = pick(j, ['otpauth', 'otpauthUrl', 'uri', 'qr', 'qrUrl']);
            $('pm-2fa-setup-box').innerHTML =
              '<p class="pm-muted">' + T('Authenticator অ্যাপে এই সিক্রেটটি যোগ করুন, তারপর অ্যাপের ৬-সংখ্যার কোড দিয়ে নিশ্চিত করুন।',
                'Add this secret to your authenticator app, then confirm with its 6-digit code.') + '</p>' +
              secretBox(secret, T('2FA সিক্রেট — অ্যাপে যোগ করুন', '2FA secret — add it to your app')) +
              (uri ? '<p class="pm-linkrow"><code>' + esc(uri) + '</code></p>' +
                '<p class="pm-actions"><button type="button" class="pm-btn ghost small" data-pm-copy="' +
                esc(uri) + '">' + ic('copy', 15) + T('otpauth লিংক কপি', 'Copy otpauth link') + '</button></p>' +
                '<div class="pm-qr" id="pm-2fa-qr"></div>' : '') +
              field('pm-2fa-code', T('৬-সংখ্যার কোড', '6-digit code'),
                inp('pm-2fa-code', 'inputmode="numeric" autocomplete="one-time-code" maxlength="8" placeholder="123456"')) +
              '<button type="button" class="pm-btn big" id="pm-2fa-enable">' + ic('check', 17) +
                T('যাচাই করে 2FA চালু করুন', 'Verify & enable 2FA') + '</button>';
            if (uri) paintQr('pm-2fa-qr', uri);
            $('pm-2fa-enable').onclick = function () {
              var code = val('pm-2fa-code');
              if (!code) return toast(T('কোডটি লিখুন', 'Enter the code'), 1);
              postAct('/api/prem/2fa/enable', { code: code },
                T('2FA চালু হয়েছে', '2FA enabled'), function () { security(); }, this);
            };
          }).catch(function (e) { toast(e.message, 1); }).then(done);
        };
        var offBtn = $('pm-2fa-disable');
        if (offBtn) offBtn.onclick = function () {
          var code = val('pm-2fa-off-code');
          if (!code) return toast(T('বর্তমান কোডটি লিখুন', 'Enter a current code'), 1);
          if (!confirmAct(T('2FA বন্ধ করবেন? অ্যাকাউন্টের নিরাপত্তা কমে যাবে।',
            'Disable 2FA? Your account will be less secure.'))) return;
          postAct('/api/prem/2fa/disable', { code: code },
            T('2FA বন্ধ হয়েছে', '2FA disabled'), function () { security(); }, offBtn);
        };
      }
    }, function () {
      return Promise.all([
        api('/api/prem/2fa').then(function (j) { return { twofa: j }; },
          function (e) { return { twofaErr: e.message }; }),
        api('/api/prem/audit').then(function (j) { return { audit: j }; },
          function (e) { return { auditErr: e.message }; })
      ]).then(function (rs) { return Object.assign({}, rs[0], rs[1]); });
    }, render);
  }

  /* ================= DISPUTES ================= */
  function disputes() {
    var render = function (j) {
      var items = arr(j, ['disputes', 'items', 'data']);
      return '<div class="pm-grid">' +
        '<section class="pm-card"><h2>' + ic('plus', 18) + T('বিরোধ খুলুন', 'Open a dispute') + '</h2>' +
          field('pm-dp-ref', T('পেমেন্ট রেফারেন্স (ref)', 'Payment reference (ref)') + ' *',
            inp('pm-dp-ref', 'maxlength="80" placeholder="KP-XXXXXX"')) +
          '<div class="pm-row2">' +
            field('pm-dp-amount', T('পরিমাণ (৳)', 'Amount (৳)'),
              inp('pm-dp-amount', 'type="number" min="0" step="any" inputmode="decimal" placeholder="500"')) +
            field('pm-dp-reason', T('কারণ', 'Reason'),
              '<select id="pm-dp-reason">' +
              [['not_received', T('পণ্য/সেবা পাইনি', 'Product/service not received')],
               ['wrong_amount', T('ভুল পরিমাণ', 'Wrong amount')],
               ['duplicate', T('ডুপ্লিকেট পেমেন্ট', 'Duplicate payment')],
               ['fraud', T('অনুমতি ছাড়া পেমেন্ট', 'Unauthorized payment')],
               ['other', T('অন্যান্য', 'Other')]].map(function (o) {
                return '<option value="' + o[0] + '">' + esc(o[1]) + '</option>';
              }).join('') + '</select>') +
          '</div>' +
          field('pm-dp-note', T('বিস্তারিত', 'Details'),
            '<textarea id="pm-dp-note" maxlength="600" placeholder="' +
            T('কী হয়েছে সংক্ষেপে লিখুন', 'Briefly describe what happened') + '"></textarea>') +
          '<button type="button" class="pm-btn big" id="pm-dp-create">' + ic('alert', 17) +
            T('বিরোধ জমা দিন', 'Submit dispute') + '</button>' +
        '</section>' +
        '<section class="pm-card"><h2>' + ic('alert', 18) + T('আপনার বিরোধসমূহ', 'Your disputes') + '</h2>' +
          rowsOrEmpty(items, function (d) {
            var status = pick(d, ['status', 'state']);
            var open = !/closed|resolved|rejected|accepted/i.test(String(status || 'open'));
            return row(pick(d, ['ref', 'paymentRef', 'reference']) || idOf(d) || T('বিরোধ', 'Dispute'),
              [d.amount != null ? tk(d.amount) : '', pick(d, ['reason']),
               pick(d, ['note', 'description', 'details']) ?
                 String(pick(d, ['note', 'description', 'details'])).slice(0, 120) : '',
               pick(d, ['createdAt', 'at']) ? fmtWhen(pick(d, ['createdAt', 'at'])) : ''],
              status,
              open ? actBtn('respond', idOf(d), 'message', T('জবাব দিন', 'Respond')) +
                     actBtn('accept', idOf(d), 'check', T('মেনে নিন', 'Accept')) : '');
          }, T('এখনো কোনো বিরোধ নেই — ভালো খবর', 'No disputes yet — good news')) +
        '</section></div>';
    };
    page({
      icon: 'alert', tab: 'Disputes', hash: '#/disputes',
      title: T('বিরোধ (Disputes)', 'Disputes'),
      desc: T('পেমেন্ট নিয়ে বিরোধ খুলুন, জবাব দিন বা মেনে নিয়ে শেষ করুন।',
        'Open a payment dispute, respond to one, or accept and close it.'),
      bind: function () {
        $('pm-dp-create').onclick = function () {
          var ref = val('pm-dp-ref');
          if (!ref) return toast(T('পেমেন্ট রেফারেন্স দিন', 'Enter the payment reference'), 1);
          postAct('/api/prem/disputes', {
            ref: ref,
            amount: Number(val('pm-dp-amount')) || undefined,
            reason: val('pm-dp-reason'),
            note: val('pm-dp-note')
          }, T('বিরোধ জমা হয়েছে', 'Dispute submitted'), function () { disputes(); }, this);
        };
        bindActs({
          respond: function (id, btn) {
            var note = window.prompt(T('আপনার জবাব লিখুন:', 'Write your response:'));
            if (note == null || !String(note).trim()) return;
            postAct('/api/prem/disputes/act', { id: id, action: 'respond', note: String(note).trim() },
              T('জবাব পাঠানো হয়েছে', 'Response sent'), function () { disputes(); }, btn);
          },
          accept: function (id, btn) {
            if (!confirmAct(T('বিরোধটি মেনে নেবেন? গ্রাহককে ফেরত দেওয়া হতে পারে।',
              'Accept this dispute? The customer may be refunded.'))) return;
            postAct('/api/prem/disputes/act', { id: id, action: 'accept' },
              T('বিরোধ মেনে নেওয়া হয়েছে', 'Dispute accepted'), function () { disputes(); }, btn);
          }
        });
      }
    }, function () { return api('/api/prem/disputes'); }, render);
  }

  /* ================= SPLITS ================= */
  function splits() {
    var render = function (j) {
      var items = arr(j, ['splits', 'rules', 'items', 'data']);
      return '<div class="pm-grid">' +
        '<section class="pm-card"><h2>' + ic('plus', 18) + T('নতুন স্প্লিট নিয়ম', 'New split rule') + '</h2>' +
          field('pm-sp-name', T('নিয়মের নাম', 'Rule name') + ' *',
            inp('pm-sp-name', 'maxlength="60" placeholder="' + T('যেমন: পার্টনার কমিশন', 'e.g. Partner commission') + '"')) +
          '<div class="pm-row2">' +
            field('pm-sp-partner', T('পার্টনারের নম্বর / অ্যাকাউন্ট', 'Partner number / account') + ' *',
              inp('pm-sp-partner', 'maxlength="40" placeholder="01XXXXXXXXX"')) +
            field('pm-sp-percent', T('পার্টনারের ভাগ (%)', 'Partner share (%)') + ' *',
              inp('pm-sp-percent', 'type="number" min="0.1" max="100" step="any" inputmode="decimal" placeholder="20"')) +
          '</div>' +
          '<button type="button" class="pm-btn big" id="pm-sp-create">' + ic('percent', 17) +
            T('স্প্লিট নিয়ম সেভ করুন', 'Save split rule') + '</button>' +
          '<h3>' + T('কোনো পেমেন্টে স্প্লিট প্রয়োগ করুন', 'Apply splits to a payment') + '</h3>' +
          field('pm-sp-ref', T('পেমেন্ট রেফারেন্স (ref)', 'Payment reference (ref)'),
            inp('pm-sp-ref', 'maxlength="80" placeholder="KP-XXXXXX"')) +
          '<p class="pm-actions"><button type="button" class="pm-btn ghost" id="pm-sp-apply">' +
            ic('zap', 16) + T('স্প্লিট প্রয়োগ করুন', 'Apply split') + '</button></p>' +
          '<div id="pm-sp-result"></div>' +
        '</section>' +
        '<section class="pm-card"><h2>' + ic('percent', 18) + T('আপনার স্প্লিট নিয়ম', 'Your split rules') + '</h2>' +
          rowsOrEmpty(items, function (s) {
            var pct = pick(s, ['percent', 'percentage', 'share']);
            return row(pick(s, ['name', 'label']) || T('স্প্লিট', 'Split'),
              [pick(s, ['partner', 'account', 'number', 'recipient', 'to']),
               pct !== '' ? pct + '%' : '',
               pick(s, ['createdAt', 'at']) ? fmtWhen(pick(s, ['createdAt', 'at'])) : ''],
              pick(s, ['status']) || (s.enabled === false ? 'disabled' : 'active'));
          }, T('এখনো কোনো স্প্লিট নিয়ম নেই', 'No split rules yet')) +
        '</section></div>';
    };
    page({
      icon: 'percent', tab: 'Splits', hash: '#/splits',
      title: T('পেমেন্ট স্প্লিট', 'Payment splits'),
      desc: T('প্রতিটি পেমেন্টের নির্দিষ্ট শতাংশ পার্টনারের কাছে পাঠানোর নিয়ম বানান।',
        'Create rules that send a set percentage of each payment to a partner.'),
      bind: function () {
        $('pm-sp-create').onclick = function () {
          var name = val('pm-sp-name'), partner = val('pm-sp-partner');
          var percent = Number(val('pm-sp-percent'));
          if (!name || !partner) return toast(T('নাম ও পার্টনারের নম্বর দিন', 'Enter a name and partner number'), 1);
          if (!(percent > 0 && percent <= 100)) return toast(T('ভাগ ০-এর বেশি ও ১০০-এর মধ্যে হতে হবে', 'Share must be between 0 and 100'), 1);
          postAct('/api/prem/splits', { name: name, partner: partner, percent: percent },
            T('স্প্লিট নিয়ম সেভ হয়েছে', 'Split rule saved'), function () { splits(); }, this);
        };
        $('pm-sp-apply').onclick = function () {
          var ref = val('pm-sp-ref');
          if (!ref) return toast(T('পেমেন্ট রেফারেন্স দিন', 'Enter the payment reference'), 1);
          var btn = this, done = busy(btn);
          api('/api/prem/splits/apply', { body: { ref: ref } }).then(function (j) {
            toast(T('স্প্লিট প্রয়োগ হয়েছে', 'Split applied'));
            var parts = arr(j, ['parts', 'splits', 'items', 'data']);
            $('pm-sp-result').innerHTML = parts.length
              ? '<h3>' + T('ভাগের বিবরণ', 'Split breakdown') + '</h3>' +
                rowsOrEmpty(parts, function (p) {
                  return row(pick(p, ['partner', 'name', 'account', 'to']) || '—',
                    [p.percent != null ? p.percent + '%' : ''],
                    pick(p, ['status']),
                    p.amount != null ? '<b>' + tk(p.amount) + '</b>' : '');
                })
              : '<p class="pm-muted">' + ic('check', 15) + ' ' +
                T('স্প্লিট প্রয়োগ সম্পন্ন হয়েছে।', 'Split applied successfully.') + '</p>';
          }).catch(function (e) { toast(e.message, 1); }).then(done);
        };
      }
    }, function () { return api('/api/prem/splits'); }, render);
  }

  /* ================= ESCROW ================= */
  function escrow() {
    var render = function (j) {
      var items = arr(j, ['escrows', 'items', 'data']);
      return '<div class="pm-grid">' +
        '<section class="pm-card"><h2>' + ic('plus', 18) + T('নতুন এসক্রো', 'New escrow') + '</h2>' +
          '<div class="pm-row2">' +
            field('pm-es-amount', T('পরিমাণ (৳)', 'Amount (৳)') + ' *',
              inp('pm-es-amount', 'type="number" min="1" step="any" inputmode="decimal" placeholder="5000"')) +
            field('pm-es-party', T('অপর পক্ষ (নাম / নম্বর)', 'Counterparty (name / number)') + ' *',
              inp('pm-es-party', 'maxlength="80" placeholder="' + T('যেমন: রহিম, 01XXXXXXXXX', 'e.g. Rahim, 01XXXXXXXXX') + '"')) +
          '</div>' +
          field('pm-es-desc', T('কীসের জন্য', 'What is it for'),
            '<textarea id="pm-es-desc" maxlength="400" placeholder="' +
            T('যেমন: ওয়েবসাইট ডিজাইন শেষ হলে টাকা ছাড়া হবে', 'e.g. Released when the website design is delivered') + '"></textarea>') +
          field('pm-es-date', T('ছাড়ার সম্ভাব্য তারিখ (ঐচ্ছিক)', 'Expected release date (optional)'),
            inp('pm-es-date', 'type="date"')) +
          '<button type="button" class="pm-btn big" id="pm-es-create">' + ic('lock', 17) +
            T('এসক্রো তৈরি করুন', 'Create escrow') + '</button>' +
        '</section>' +
        '<section class="pm-card"><h2>' + ic('lock', 18) + T('আপনার এসক্রো', 'Your escrows') + '</h2>' +
          rowsOrEmpty(items, function (x) {
            var status = pick(x, ['status', 'state']);
            var held = !/released|cancel|refund|complete/i.test(String(status || 'held'));
            return row(pick(x, ['counterparty', 'party', 'buyer', 'seller', 'name']) ||
                pick(x, ['ref', 'id']) || T('এসক্রো', 'Escrow'),
              [x.amount != null ? tk(x.amount) : '',
               pick(x, ['description', 'desc', 'note']) ?
                 String(pick(x, ['description', 'desc', 'note'])).slice(0, 120) : '',
               pick(x, ['releaseAt', 'releaseDate']) ?
                 T('ছাড়ার তারিখ', 'Release') + ': ' + fmtWhen(pick(x, ['releaseAt', 'releaseDate'])) : '',
               pick(x, ['createdAt', 'at']) ? fmtWhen(pick(x, ['createdAt', 'at'])) : ''],
              status || 'held',
              held ? actBtn('release', idOf(x), 'check', T('টাকা ছাড়ুন', 'Release funds')) : '');
          }, T('এখনো কোনো এসক্রো নেই', 'No escrows yet')) +
        '</section></div>';
    };
    page({
      icon: 'lock', tab: 'Escrow', hash: '#/escrow',
      title: T('এসক্রো', 'Escrow'),
      desc: T('কাজ শেষ না হওয়া পর্যন্ত টাকা নিরাপদে আটকে রাখুন, তারপর ছাড়ুন।',
        'Hold funds safely until the work is done, then release them.'),
      bind: function () {
        $('pm-es-create').onclick = function () {
          var amount = Number(val('pm-es-amount')), party = val('pm-es-party');
          if (!(amount > 0)) return toast(T('সঠিক পরিমাণ দিন', 'Enter a valid amount'), 1);
          if (!party) return toast(T('অপর পক্ষের নাম/নম্বর দিন', 'Enter the counterparty'), 1);
          postAct('/api/prem/escrow', {
            amount: amount, counterparty: party,
            description: val('pm-es-desc'),
            releaseAt: val('pm-es-date') || undefined
          }, T('এসক্রো তৈরি হয়েছে', 'Escrow created'), function () { escrow(); }, this);
        };
        bindActs({
          release: function (id, btn) {
            if (!confirmAct(T('এসক্রোর টাকা ছেড়ে দেবেন? এটি ফেরানো যাবে না।',
              'Release the escrow funds? This cannot be undone.'))) return;
            postAct('/api/prem/escrow/release', { id: id },
              T('টাকা ছাড়া হয়েছে', 'Funds released'), function () { escrow(); }, btn);
          }
        });
      }
    }, function () { return api('/api/prem/escrow'); }, render);
  }

  /* ================= ACCOUNTING ================= */
  function accounting(month) {
    month = month || new Date().toISOString().slice(0, 7);
    var render = function (j) {
      var summary = obj(j, 'summary');
      var entries = arr(j, ['entries', 'transactions', 'items', 'data']);
      var stats = Object.keys(summary).filter(function (k) {
        return typeof summary[k] === 'number' && !/entries|count.*id/i.test(k);
      }).slice(0, 8);
      var label = function (k) {
        return k.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ')
          .replace(/^./, function (c) { return c.toUpperCase(); });
      };
      return '<section class="pm-card"><div class="pm-row2"><div>' +
          field('pm-ac-month', T('মাস বাছুন', 'Choose month'),
            inp('pm-ac-month', 'type="month" value="' + esc(month) + '"')) +
          '<p class="pm-actions"><button type="button" class="pm-btn" id="pm-ac-load">' +
            ic('chart', 16) + T('হিসাব দেখুন', 'View accounts') + '</button></p></div>' +
          '<div><h2>' + ic('download', 18) + T('এক্সপোর্ট', 'Export') + '</h2>' +
          '<p class="pm-muted">' + T('এই মাসের হিসাব CSV বা Tally ফরম্যাটে ডাউনলোড করুন।',
            'Download this month\'s accounts as CSV or Tally format.') + '</p>' +
          '<p class="pm-actions">' +
            '<button type="button" class="pm-btn ghost" id="pm-ac-csv">' + ic('file-text', 16) + 'CSV</button>' +
            '<button type="button" class="pm-btn ghost" id="pm-ac-tally">' + ic('book', 16) + 'Tally</button>' +
          '</p></div></div></section>' +
        (stats.length
          ? '<section class="pm-card"><h2>' + ic('chart', 18) + T('মাসিক সারাংশ', 'Monthly summary') +
            ' · ' + esc(month) + '</h2><div class="pm-stats">' +
            stats.map(function (k) {
              var money = /amount|total|revenue|income|expense|fee|balance|paid|sales/i.test(k);
              return '<div class="pm-stat"><b>' +
                esc(money ? tk(summary[k]) : Number(summary[k]).toLocaleString('en-IN')) +
                '</b><span>' + esc(label(k)) + '</span></div>';
            }).join('') + '</div></section>'
          : '') +
        '<section class="pm-card"><h2>' + ic('list', 18) + T('লেনদেনের তালিকা', 'Transactions') + '</h2>' +
          rowsOrEmpty(entries, function (x) {
            return row(pick(x, ['ref', 'description', 'note', 'name', 'id']) || '—',
              [pick(x, ['method', 'type', 'category']),
               pick(x, ['date', 'createdAt', 'at']) ? fmtWhen(pick(x, ['date', 'createdAt', 'at'])) : ''],
              pick(x, ['status', 'state']),
              x.amount != null ? '<b>' + tk(x.amount) + '</b>' : '');
          }, T('এই মাসে কোনো লেনদেন নেই', 'No transactions this month')) +
        '</section>';
    };
    page({
      icon: 'chart', tab: T('হিসাব', 'Accounting'), hash: '#/accounting',
      title: T('হিসাব-নিকাশ', 'Accounting'),
      desc: T('মাস অনুযায়ী আয়-ব্যয় দেখুন, হিসাবরক্ষকের জন্য এক্সপোর্ট করুন।',
        'Review income and fees by month, export for your accountant.'),
      bind: function () {
        $('pm-ac-load').onclick = function () {
          var m = val('pm-ac-month');
          if (!/^\d{4}-\d{2}$/.test(m)) return toast(T('মাস বাছুন', 'Choose a month'), 1);
          accounting(m);
        };
        var download = function (format, btn) {
          var done = busy(btn, T('তৈরি হচ্ছে…', 'Preparing…'));
          api('/api/prem/accounting/export?format=' + format)
            .then(function (j) {
              var csv = (j && (j.csv || j.data || j.content)) || '';
              if (!csv) throw new Error(T('এক্সপোর্ট ফাইল পাওয়া যায়নি', 'No export file was returned'));
              var blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
              var a = document.createElement('a');
              a.href = URL.createObjectURL(blob);
              a.download = 'kryopay-accounting-' + month + (format === 'tally' ? '-tally' : '') + '.csv';
              document.body.appendChild(a);
              a.click();
              setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 400);
              toast(T('ডাউনলোড শুরু হয়েছে', 'Download started'));
            }).catch(function (e) { toast(e.message, 1); }).then(done);
        };
        $('pm-ac-csv').onclick = function () { download('csv', this); };
        $('pm-ac-tally').onclick = function () { download('tally', this); };
      }
    }, function () {
      return api('/api/prem/accounting?month=' + encodeURIComponent(month));
    }, render);
  }

  /* ================= POS ================= */
  function pos() {
    if (!requireLogin()) return;
    routeSeq++;
    var amount = '';
    var lastSale = null;
    shell(head('qr', T('POS ক্যাশিয়ার', 'POS terminal'),
      T('পরিমাণ বসান, চার্জ করুন — গ্রাহক QR বা লিংকে পেমেন্ট করবেন, রসিদ প্রিন্ট করা যাবে।',
        'Enter an amount and charge — the customer pays by QR or link, and you can print a receipt.')) +
      '<div class="pm-grid"><section class="pm-card">' +
        '<div class="pm-pos-amt" aria-live="polite"><small>৳</small> <span id="pm-pos-display">0</span></div>' +
        '<div class="pm-chips" style="justify-content:center">' +
          [100, 200, 500, 1000, 2000].map(function (a) {
            return '<button type="button" class="pm-chip" data-pm-quick="' + a + '">' + tk(a) + '</button>';
          }).join('') + '</div>' +
        '<div class="pm-keypad" role="group" aria-label="' + T('পরিমাণের কিপ্যাড', 'Amount keypad') + '">' +
          ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', '00'].map(function (k) {
            return '<button type="button" class="pm-key" data-pm-key="' + k + '">' + k + '</button>';
          }).join('') +
          '<button type="button" class="pm-key util" data-pm-key="clear">' + T('মুছুন', 'Clear') + '</button>' +
          '<button type="button" class="pm-key util" data-pm-key="back" aria-label="' +
            T('শেষ সংখ্যা মুছুন', 'Delete last digit') + '">' + ic('back', 24) + '</button>' +
          '<button type="button" class="pm-key util" data-pm-key="000">000</button>' +
        '</div>' +
        field('pm-pos-note', T('নোট (ঐচ্ছিক)', 'Note (optional)'),
          inp('pm-pos-note', 'maxlength="120" placeholder="' +
            T('যেমন: টেবিল ৫ / অর্ডার নম্বর', 'e.g. Table 5 / order number') + '"')) +
        '<button type="button" class="pm-btn big" id="pm-pos-charge">' + ic('qr', 18) +
          T('চার্জ করুন', 'Charge') + '</button>' +
      '</section>' +
      '<section class="pm-card" id="pm-pos-result"><h2>' + ic('receipt', 18) +
        T('পেমেন্ট ও রসিদ', 'Payment & receipt') + '</h2>' +
        '<p class="pm-muted">' + T('চার্জ করলে এখানে QR, চেকআউট লিংক আর প্রিন্ট করার মতো রসিদ আসবে।',
          'After charging, the QR, checkout link and a printable receipt appear here.') + '</p>' +
      '</section></div>', { user: true, tab: 'POS', tabIcon: 'qr' });

    var display = $('pm-pos-display');
    var paint = function () {
      var n = Number(amount);
      display.textContent = amount === '' ? '0'
        : (isFinite(n) ? n.toLocaleString('en-IN', { maximumFractionDigits: 2 }) : amount) +
          (/\.$/.test(amount) ? '.' : '');
    };
    var press = function (k) {
      if (k === 'clear') amount = '';
      else if (k === 'back') amount = amount.slice(0, -1);
      else if (k === '.') { if (amount.indexOf('.') === -1) amount = (amount || '0') + '.'; }
      else {
        var next = (amount === '0' ? '' : amount) + k;
        if (next.replace('.', '').length <= 9) amount = next;
      }
      paint();
    };
    root().querySelectorAll('[data-pm-key]').forEach(function (b) {
      b.onclick = function () { press(b.getAttribute('data-pm-key')); };
    });
    root().querySelectorAll('[data-pm-quick]').forEach(function (b) {
      b.onclick = function () { amount = b.getAttribute('data-pm-quick'); paint(); };
    });
    var onKey = function (ev) {
      if (!/^#\/pos/.test(KP_LOC.hash) || !$('pm-pos-display')) {
        document.removeEventListener('keydown', onKey);
        return;
      }
      if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
      if (/^[0-9.]$/.test(ev.key)) press(ev.key);
      else if (ev.key === 'Backspace') press('back');
      else if (ev.key === 'Enter') $('pm-pos-charge').click();
    };
    document.addEventListener('keydown', onKey);
    paint();

    $('pm-pos-charge').onclick = function () {
      var amt = Number(amount);
      if (!(amt > 0)) return toast(T('আগে পরিমাণ বসান', 'Enter an amount first'), 1);
      var note = val('pm-pos-note');
      var btn = this, done = busy(btn, T('চেকআউট তৈরি হচ্ছে…', 'Preparing checkout…'));
      api('/api/prem/pos/sale', { body: { amount: amt, note: note } }).then(function (j) {
        var ref = pick(j, ['ref', 'id', 'reference']);
        var url = fullUrl(pick(j, ['checkoutUrl', 'url', 'link']) || (ref ? '#/c/' + ref : ''));
        lastSale = { amount: amt, note: note, ref: ref, url: url, at: new Date() };
        toast(T('চেকআউট তৈরি — গ্রাহককে QR দেখান', 'Checkout ready — show the QR to your customer'));
        $('pm-pos-result').innerHTML =
          '<h2>' + ic('qr', 18) + T('গ্রাহক স্ক্যান করে পেমেন্ট করুন', 'Customer scans to pay') + '</h2>' +
          '<div class="pm-pos-amt" style="font-size:36px">' + tk(amt) + '</div>' +
          (ref ? '<p class="pm-muted pm-center">' + T('রেফারেন্স', 'Reference') + ': <b>' + esc(ref) + '</b></p>' : '') +
          '<div class="pm-qr" id="pm-pos-qr"></div>' +
          (url ? '<p class="pm-linkrow"><code>' + esc(url) + '</code></p>' +
            '<p class="pm-actions">' +
            '<button type="button" class="pm-btn ghost small" data-pm-copy="' + esc(url) + '">' +
              ic('copy', 15) + T('লিংক কপি', 'Copy link') + '</button>' +
            '<a class="pm-btn ghost small" href="' + esc(url) + '" target="_blank" rel="noopener">' +
              ic('eye' in (window.ICONS || {}) ? 'eye' : 'arrow', 15) + T('চেকআউট খুলুন', 'Open checkout') + '</a>' +
            '<a class="pm-btn ghost small" href="https://wa.me/?text=' + encodeURIComponent(url) +
              '" target="_blank" rel="noopener">' + ic('share', 15) + 'WhatsApp</a></p>' : '') +
          '<h3>' + T('রসিদ', 'Receipt') + '</h3>' +
          '<div class="pm-receipt"><h3>Kryo Pay</h3><p class="c">' +
            T('পেমেন্ট রসিদ', 'Payment receipt') + '</p><hr>' +
            '<div class="r"><span>' + T('তারিখ', 'Date') + '</span><b>' + esc(fmtWhen(lastSale.at)) + '</b></div>' +
            (ref ? '<div class="r"><span>' + T('রেফারেন্স', 'Reference') + '</span><b>' + esc(ref) + '</b></div>' : '') +
            (note ? '<div class="r"><span>' + T('নোট', 'Note') + '</span><b>' + esc(note) + '</b></div>' : '') +
            '<hr><div class="r"><span>' + T('মোট', 'Total') + '</span><b>' + tk(amt) + '</b></div>' +
            '<hr><p class="c">' + T('ধন্যবাদ! Kryo Pay দিয়ে নিরাপদ পেমেন্ট।',
              'Thank you! Secure payment by Kryo Pay.') + '</p></div>' +
          '<p class="pm-actions" style="justify-content:center">' +
            '<button type="button" class="pm-btn" id="pm-pos-print">' + ic('printer', 16) +
              T('রসিদ প্রিন্ট করুন', 'Print receipt') + '</button>' +
            '<button type="button" class="pm-btn ghost" id="pm-pos-new">' + ic('plus', 16) +
              T('নতুন বিক্রি', 'New sale') + '</button></p>';
        if (url) paintQr('pm-pos-qr', url);
        $('pm-pos-new').onclick = pos;
        $('pm-pos-print').onclick = function () { printReceipt(lastSale); };
      }).catch(function (e) { toast(e.message, 1); }).then(done);
    };
    function printReceipt(s) {
      if (!s) return;
      var w = window.open('', '_blank', 'width=420,height=640');
      if (!w) return toast(T('প্রিন্ট উইন্ডো খোলা যায়নি — পপআপ অনুমতি দিন',
        'Could not open the print window — allow popups'), 1);
      w.document.write('<!DOCTYPE html><html lang="' + (bn() ? 'bn' : 'en') + '"><head><meta charset="utf-8">' +
        '<title>Kryo Pay — ' + esc(T('রসিদ', 'Receipt')) + '</title><style>' +
        'body{font-family:ui-monospace,Menlo,Consolas,monospace;margin:0;padding:24px;color:#111}' +
        '.r{max-width:320px;margin:0 auto;font-size:14px;line-height:1.7}h1{text-align:center;font-size:20px;margin:0}' +
        '.c{text-align:center}hr{border:none;border-top:1px dashed #888;margin:12px 0}' +
        '.row{display:flex;justify-content:space-between;gap:16px}.row b{text-align:right;overflow-wrap:anywhere}' +
        '@media print{button{display:none}}button{margin:18px auto;display:block;padding:10px 22px;font-size:15px}' +
        '</style></head><body><div class="r"><h1>Kryo Pay</h1><p class="c">' +
        esc(T('পেমেন্ট রসিদ', 'Payment receipt')) + '</p><hr>' +
        '<div class="row"><span>' + esc(T('তারিখ', 'Date')) + '</span><b>' + esc(fmtWhen(s.at)) + '</b></div>' +
        (s.ref ? '<div class="row"><span>' + esc(T('রেফারেন্স', 'Reference')) + '</span><b>' + esc(s.ref) + '</b></div>' : '') +
        (s.note ? '<div class="row"><span>' + esc(T('নোট', 'Note')) + '</span><b>' + esc(s.note) + '</b></div>' : '') +
        '<hr><div class="row"><span>' + esc(T('মোট', 'Total')) + '</span><b>' + tk(s.amount) + '</b></div>' +
        (s.url ? '<hr><p class="c" style="overflow-wrap:anywhere">' + esc(s.url) + '</p>' : '') +
        '<hr><p class="c">' + esc(T('ধন্যবাদ! Kryo Pay দিয়ে নিরাপদ পেমেন্ট।',
          'Thank you! Secure payment by Kryo Pay.')) + '</p>' +
        '<button onclick="window.print()">' + esc(T('প্রিন্ট করুন', 'Print')) + '</button>' +
        '</div><script>window.onload=function(){setTimeout(function(){window.print()},250)}<\/script></body></html>');
      w.document.close();
    }
  }

  /* ================= DUNNING ================= */
  function dunning() {
    var render = function (j) {
      var items = arr(j, ['rules', 'jobs', 'items', 'data']);
      var cfg = obj(j, 'config');
      return '<div class="pm-grid">' +
        '<section class="pm-card"><h2>' + ic('plus', 18) + T('রিমাইন্ডার নিয়ম', 'Reminder rule') + '</h2>' +
          field('pm-du-name', T('নিয়মের নাম', 'Rule name') + ' *',
            inp('pm-du-name', 'maxlength="60" placeholder="' + T('যেমন: বকেয়া রিমাইন্ডার', 'e.g. Overdue reminder') + '"')) +
          '<div class="pm-row2">' +
            field('pm-du-days', T('কত দিন পর পাঠাবেন', 'Send after (days)'),
              inp('pm-du-days', 'type="number" min="0" max="90" inputmode="numeric" placeholder="3"')) +
            field('pm-du-max', T('সর্বোচ্চ কতবার', 'Max attempts'),
              inp('pm-du-max', 'type="number" min="1" max="10" inputmode="numeric" placeholder="3"')) +
          '</div>' +
          field('pm-du-channel', T('মাধ্যম', 'Channel'),
            '<select id="pm-du-channel">' +
            [['email', 'Email'], ['sms', 'SMS'], ['both', T('ইমেইল + SMS', 'Email + SMS')]]
              .map(function (o) { return '<option value="' + o[0] + '">' + esc(o[1]) + '</option>'; }).join('') +
            '</select>') +
          field('pm-du-msg', T('বার্তা (ঐচ্ছিক)', 'Message (optional)'),
            '<textarea id="pm-du-msg" maxlength="400" placeholder="' +
            T('যেমন: আপনার বকেয়া পেমেন্টটি সম্পন্ন করুন, ধন্যবাদ।',
              'e.g. Please complete your pending payment, thank you.') + '"></textarea>') +
          '<label class="pm-switch"><input type="checkbox" id="pm-du-enabled" checked><s></s><span>' +
            T('নিয়ম চালু আছে', 'Rule is enabled') + '</span></label>' +
          '<button type="button" class="pm-btn big" id="pm-du-create">' + ic('bell', 17) +
            T('নিয়ম সেভ করুন', 'Save rule') + '</button>' +
        '</section>' +
        '<section class="pm-card"><h2>' + ic('bell', 18) + T('আপনার রিমাইন্ডার', 'Your reminders') + '</h2>' +
          (cfg.lastRun || cfg.lastRunAt
            ? '<p class="pm-muted">' + T('শেষ চলেছে:', 'Last run:') + ' <b>' +
              esc(fmtWhen(cfg.lastRun || cfg.lastRunAt)) + '</b></p>' : '') +
          '<p class="pm-actions"><button type="button" class="pm-btn" id="pm-du-run">' +
            ic('zap', 16) + T('এখনই রিমাইন্ডার পাঠান', 'Run reminders now') + '</button>' +
            '<button type="button" class="pm-btn ghost" id="pm-du-refresh">' +
            ic('refresh', 16) + T('রিফ্রেশ', 'Refresh') + '</button></p>' +
          rowsOrEmpty(items, function (x) {
            var days = pick(x, ['daysAfter', 'afterDays', 'intervalDays', 'days']);
            return row(pick(x, ['name', 'label']) || T('রিমাইন্ডার', 'Reminder'),
              [days !== '' ? days + ' ' + T('দিন পর', 'days after') : '',
               x.maxAttempts != null ? T('সর্বোচ্চ', 'max') + ' ' + x.maxAttempts + '×' : '',
               pick(x, ['channel']),
               pick(x, ['lastRun', 'lastRunAt', 'nextRun', 'nextAt']) ?
                 fmtWhen(pick(x, ['lastRun', 'lastRunAt', 'nextRun', 'nextAt'])) : ''],
              pick(x, ['status']) || (x.enabled === false ? 'disabled' : 'active'),
              actBtn('job', idOf(x), 'send', T('এখন পাঠান', 'Send now')));
          }, T('এখনো কোনো রিমাইন্ডার নিয়ম নেই', 'No reminder rules yet')) +
        '</section></div>';
    };
    page({
      icon: 'bell', tab: 'Dunning', hash: '#/dunning',
      title: T('ডানিং (বকেয়া রিমাইন্ডার)', 'Dunning (payment reminders)'),
      desc: T('বকেয়া ইনভয়েসের জন্য অটো রিমাইন্ডার বানান, দরকার হলে এখনই পাঠান।',
        'Automate reminders for unpaid invoices, or send them right now.'),
      bind: function () {
        $('pm-du-refresh').onclick = dunning;
        $('pm-du-create').onclick = function () {
          var name = val('pm-du-name');
          if (!name) return toast(T('নিয়মের নাম দিন', 'Enter a rule name'), 1);
          postAct('/api/prem/dunning', {
            name: name,
            daysAfter: Number(val('pm-du-days')) || 0,
            maxAttempts: Number(val('pm-du-max')) || 3,
            channel: val('pm-du-channel'),
            message: val('pm-du-msg'),
            enabled: $('pm-du-enabled').checked
          }, T('রিমাইন্ডার নিয়ম সেভ হয়েছে', 'Reminder rule saved'),
            function () { dunning(); }, this);
        };
        $('pm-du-run').onclick = function () {
          postAct('/api/prem/dunning/job', {},
            T('রিমাইন্ডার পাঠানো শুরু হয়েছে', 'Reminder job started'),
            function () { dunning(); }, this);
        };
        bindActs({
          job: function (id, btn) {
            postAct('/api/prem/dunning/job', { id: id },
              T('রিমাইন্ডার পাঠানো হয়েছে', 'Reminder sent'),
              function () { dunning(); }, btn);
          }
        });
      }
    }, function () { return api('/api/prem/dunning'); }, render);
  }

  /* ================= TRUST SETTINGS + PUBLIC TRUST ================= */
  function trustSettings() {
    var render = function (j) {
      var t = obj(j, 'trust');
      var id = pick(t, ['id', 'merchantId', 'userId', 'slug']) || pick(j, ['id', 'merchantId']);
      var link = id ? pubUrl('#/trust/' + encodeURIComponent(id)) : '';
      return '<div class="pm-grid">' +
        '<section class="pm-card"><h2>' + ic('star', 18) + T('ট্রাস্ট পেজ সেটিংস', 'Trust page settings') + '</h2>' +
          field('pm-tr-name', T('ব্যবসার নাম', 'Business name') + ' *',
            inp('pm-tr-name', 'maxlength="80" value="' + esc(pick(t, ['businessName', 'name', 'shopName'])) + '"')) +
          field('pm-tr-tag', T('এক লাইনের পরিচিতি', 'One-line introduction'),
            inp('pm-tr-tag', 'maxlength="140" value="' + esc(pick(t, ['tagline', 'description', 'about'])) + '" placeholder="' +
              T('যেমন: ২০২০ সাল থেকে ঢাকায় বিশ্বস্ত অনলাইন দোকান', 'e.g. Trusted online store in Dhaka since 2020') + '"')) +
          '<div class="pm-row2">' +
            field('pm-tr-email', T('সাপোর্ট ইমেইল', 'Support email'),
              inp('pm-tr-email', 'type="email" maxlength="120" value="' + esc(pick(t, ['supportEmail', 'email'])) + '"')) +
            field('pm-tr-phone', T('সাপোর্ট ফোন', 'Support phone'),
              inp('pm-tr-phone', 'type="tel" maxlength="20" value="' + esc(pick(t, ['supportPhone', 'phone'])) + '" placeholder="01XXXXXXXXX"')) +
          '</div>' +
          field('pm-tr-refund', T('রিফান্ড নীতি', 'Refund policy'),
            '<textarea id="pm-tr-refund" maxlength="800" placeholder="' +
            T('যেমন: পণ্য না পেলে ৭ দিনের মধ্যে পুরো টাকা ফেরত।',
              'e.g. Full refund within 7 days if your product does not arrive.') + '">' +
            esc(pick(t, ['refundPolicy', 'refund'])) + '</textarea>') +
          '<label class="pm-switch"><input type="checkbox" id="pm-tr-enabled"' +
            (t.enabled === false ? '' : ' checked') + '><s></s><span>' +
            T('ট্রাস্ট পেজ পাবলিক আছে', 'Trust page is public') + '</span></label>' +
          '<button type="button" class="pm-btn big" id="pm-tr-save">' + ic('check', 17) +
            T('সেভ করুন', 'Save') + '</button>' +
        '</section>' +
        '<section class="pm-card"><h2>' + ic('link', 18) + T('পাবলিক ট্রাস্ট লিংক', 'Public trust link') + '</h2>' +
          (link
            ? '<p class="pm-linkrow"><code>' + esc(link) + '</code></p>' +
              '<p class="pm-actions">' +
              '<button type="button" class="pm-btn ghost small" data-pm-copy="' + esc(link) + '">' +
                ic('copy', 15) + T('লিংক কপি', 'Copy link') + '</button>' +
              '<a class="pm-btn ghost small" href="' + esc(link) + '" target="_blank" rel="noopener">' +
                ic('arrow', 15) + T('পেজ খুলুন', 'Open page') + '</a></p>' +
              '<div class="pm-qr" id="pm-tr-qr"></div>' +
              '<p class="pm-muted">' + T('এই লিংক ওয়েবসাইট, ফেসবুক পেজ আর ইনভয়েসে দিন — গ্রাহক পেমেন্টের আগে যাচাই করে নিতে পারবেন।',
                'Put this link on your website, Facebook page and invoices — customers can verify you before paying.') + '</p>'
            : '<p class="pm-muted">' + T('সেভ করলেই আপনার পাবলিক ট্রাস্ট লিংক তৈরি হবে।',
                'Save once and your public trust link will be created.') + '</p>') +
        '</section></div>';
    };
    page({
      icon: 'star', tab: T('ট্রাস্ট ব্যাজ', 'Trust badge'), hash: '#/trust-settings',
      title: T('ট্রাস্ট ব্যাজ', 'Trust badge'),
      desc: T('যাচাই করা ব্যবসা হিসেবে পাবলিক পেজ বানান, গ্রাহকের আস্থা বাড়ান।',
        'Create a public verified-business page and earn customer trust.'),
      bind: function (j) {
        var t = obj(j, 'trust');
        var id = pick(t, ['id', 'merchantId', 'userId', 'slug']) || pick(j, ['id', 'merchantId']);
        if (id) paintQr('pm-tr-qr', pubUrl('#/trust/' + encodeURIComponent(id)));
        $('pm-tr-save').onclick = function () {
          var name = val('pm-tr-name');
          if (!name) return toast(T('ব্যবসার নাম দিন', 'Enter your business name'), 1);
          postAct('/api/prem/trust', {
            businessName: name,
            tagline: val('pm-tr-tag'),
            supportEmail: val('pm-tr-email'),
            supportPhone: val('pm-tr-phone'),
            refundPolicy: val('pm-tr-refund'),
            enabled: $('pm-tr-enabled').checked
          }, T('ট্রাস্ট পেজ সেভ হয়েছে', 'Trust page saved'),
            function () { trustSettings(); }, this);
        };
      }
    }, function () { return api('/api/prem/trust'); }, render);
  }

  function sandboxPay(ref) {
    var seq = ++routeSeq;
    root().innerHTML = shell('<section class="pm-card pm-narrow"><h2>' + ic('flask', 20) + ' ' +
      T('Sandbox পেমেন্ট (টেস্ট)', 'Sandbox payment (test)') + '</h2><p>' +
      T('এটি fake টেস্ট পেমেন্ট — আসল টাকা যাবে না।', 'This is a fake test payment — no real money moves.') +
      '</p><p><b>' + esc(ref) + '</b></p><div id="pm-sb-amt"></div>' +
      '<div class="pm-actions"><button class="pm-btn pm-pri" id="pm-sb-ok">' + T('টেস্ট পেমেন্ট সফল করুন', 'Mark test payment paid') + '</button>' +
      '<button class="pm-btn" id="pm-sb-fail">' + T('টেস্ট পেমেন্ট ব্যর্থ করুন', 'Mark test payment failed') + '</button></div>' +
      '<div id="pm-sb-msg"></div></section>', { narrow: true });
    api('/api/prem/sandbox/payment?ref=' + encodeURIComponent(ref), { public: true }).then(function (j) {
      if (seq !== routeSeq) return;
      var a = $('pm-sb-amt'); if (a) a.innerHTML = '<p>' + tk(j.amount || (j.payment && j.payment.amount) || 0) + ' · ' + esc(j.status || (j.payment && j.payment.status) || '') + '</p>';
    }).catch(function () {});
    var act = function (result) {
      api('/api/prem/sandbox/pay', { method: 'POST', public: true, body: { ref: ref, result: result } }).then(function () {
        var m = $('pm-sb-msg'); if (m) m.innerHTML = '<p>' + T('হয়ে গেছে: ', 'Done: ') + esc(result) + '</p>';
      }).catch(function (e) { var m = $('pm-sb-msg'); if (m) m.innerHTML = '<p>' + esc(e.message) + '</p>'; });
    };
    var ok = $('pm-sb-ok'), fl = $('pm-sb-fail');
    if (ok) ok.onclick = function () { act('paid'); };
    if (fl) fl.onclick = function () { act('failed'); };
  }

  function trustPublic(id) {
    var seq = ++routeSeq;
    loading({ narrow: true });
    api('/api/prem-public/trust/' + encodeURIComponent(id), { public: true }).then(function (j) {
      if (seq !== routeSeq) return;
      var t = obj(j, 'trust');
      if (t.enabled === false) {
        return errCard(new Error(T('এই ট্রাস্ট পেজটি এখন পাবলিক নয়।',
          'This trust page is not public right now.')), { narrow: true });
      }
      var name = pick(t, ['businessName', 'name', 'shopName', 'merchant']) ||
        T('যাচাই করা ব্যবসা', 'Verified business');
      var stats = [
        [pick(t, ['totalPayments', 'payments', 'orders']), T('সফল পেমেন্ট', 'Successful payments')],
        [pick(t, ['successRate']) !== '' ? pick(t, ['successRate']) + '%' : '',
          T('সফলতার হার', 'Success rate')],
        [pick(t, ['rating']) !== '' ? pick(t, ['rating']) + ' / 5' : '', T('রেটিং', 'Rating')],
        [pick(t, ['since', 'memberSince', 'joinedAt']) ?
          fmtWhen(pick(t, ['since', 'memberSince', 'joinedAt'])).split(',')[0] : '',
          T('সদস্য থেকে', 'Member since')]
      ].filter(function (s) { return s[0] !== '' && s[0] != null; });
      var email = pick(t, ['supportEmail', 'email']);
      var phone = pick(t, ['supportPhone', 'phone']);
      shell(
        '<section class="pm-card pm-trust-hero">' +
          '<div class="pm-trust-badge">' + ic('shield', 32) + '</div>' +
          badge(pick(t, ['status']) || 'verified') +
          '<h1>' + esc(name) + '</h1>' +
          (pick(t, ['tagline', 'description', 'about'])
            ? '<p class="pm-muted">' + esc(pick(t, ['tagline', 'description', 'about'])) + '</p>' : '') +
          (stats.length ? '<div class="pm-stats">' + stats.map(function (s) {
            return '<div class="pm-stat"><b>' + esc(s[0]) + '</b><span>' + esc(s[1]) + '</span></div>';
          }).join('') + '</div>' : '') +
        '</section>' +
        ((email || phone)
          ? '<section class="pm-card"><h2>' + ic('message', 18) + T('যোগাযোগ', 'Contact') + '</h2>' +
            '<ul class="pm-rows">' +
            (email ? row(email, [T('সাপোর্ট ইমেইল', 'Support email')], '',
              '<a class="pm-btn ghost small" href="mailto:' + esc(email) + '">' + ic('mail', 15) + 'Email</a>') : '') +
            (phone ? row(phone, [T('সাপোর্ট ফোন', 'Support phone')], '',
              '<a class="pm-btn ghost small" href="tel:' + esc(phone) + '">' + ic('phone', 15) + T('কল', 'Call') + '</a>') : '') +
            '</ul></section>' : '') +
        (pick(t, ['refundPolicy', 'refund'])
          ? '<section class="pm-card"><h2>' + ic('file-text', 18) + T('রিফান্ড নীতি', 'Refund policy') + '</h2>' +
            '<p class="pm-muted">' + esc(pick(t, ['refundPolicy', 'refund'])) + '</p></section>' : '') +
        '<p class="pm-muted pm-center">' + ic('shield', 15) + ' ' +
          T('Kryo Pay দিয়ে যাচাই করা ব্যবসা — নিরাপদ পেমেন্ট।',
            'Verified by Kryo Pay — secure payments.') + '</p>',
        { narrow: true });
    }).catch(function (e) {
      if (seq === routeSeq) errCard(e, { narrow: true }, '#/trust/' + encodeURIComponent(id));
    });
  }

  /* ================= PRIORITY SUPPORT ================= */
  function support() {
    var render = function (j) {
      var tickets = arr(j, ['tickets', 'items', 'data']);
      var plan = obj(j, 'plan');
      var sla = pick(plan, ['sla', 'responseTime']) || pick(j, ['sla', 'responseTime']);
      return (sla ? '<section class="pm-card"><p class="pm-muted" style="margin:0">' +
          ic('zap', 16) + ' <b>' + T('প্রায়োরিটি SLA:', 'Priority SLA:') + '</b> ' + esc(sla) + '</p></section>' : '') +
        '<div class="pm-grid">' +
        '<section class="pm-card"><h2>' + ic('message', 18) + T('নতুন প্রায়োরিটি টিকিট', 'New priority ticket') + '</h2>' +
          field('pm-su-subject', T('বিষয়', 'Subject') + ' *',
            inp('pm-su-subject', 'maxlength="120" placeholder="' +
              T('যেমন: পেমেন্ট আটকে আছে', 'e.g. A payment is stuck') + '"')) +
          field('pm-su-priority', T('অগ্রাধিকার', 'Priority'),
            '<select id="pm-su-priority">' +
            [['urgent', T('জরুরি', 'Urgent')], ['high', T('বেশি', 'High')],
             ['normal', T('সাধারণ', 'Normal')]].map(function (o) {
              return '<option value="' + o[0] + '">' + esc(o[1]) + '</option>';
            }).join('') + '</select>') +
          field('pm-su-message', T('বিস্তারিত', 'Details') + ' *',
            '<textarea id="pm-su-message" maxlength="1200" placeholder="' +
            T('সমস্যাটি বিস্তারিত লিখুন, পেমেন্ট ref থাকলে দিন।',
              'Describe the problem in detail; include a payment ref if you have one.') + '"></textarea>') +
          '<button type="button" class="pm-btn big" id="pm-su-ticket">' + ic('send', 17) +
            T('টিকিট পাঠান', 'Send ticket') + '</button>' +
          '<h3>' + ic('users', 16) + ' ' + T('কনসিয়ার্জ সাহায্য', 'Concierge help') + '</h3>' +
          '<p class="pm-muted">' + T('সেটআপ, মাইগ্রেশন বা হিসাব মেলাতে ব্যক্তিগত সাহায্য চান? আমরা যোগাযোগ করব।',
            'Want personal help with setup, migration or reconciliation? We will reach out.') + '</p>' +
          field('pm-su-topic', T('কী সাহায্য লাগবে', 'What do you need help with'),
            inp('pm-su-topic', 'maxlength="200" placeholder="' +
              T('যেমন: WooCommerce সেটআপ', 'e.g. WooCommerce setup') + '"')) +
          field('pm-su-when', T('সুবিধাজনক সময়', 'Preferred time'),
            inp('pm-su-when', 'maxlength="80" placeholder="' +
              T('যেমন: আজ সন্ধ্যা ৭টার পর', 'e.g. Today after 7 pm') + '"')) +
          '<p class="pm-actions"><button type="button" class="pm-btn ghost" id="pm-su-concierge">' +
            ic('users', 16) + T('কনসিয়ার্জ অনুরোধ পাঠান', 'Request concierge') + '</button></p>' +
        '</section>' +
        '<section class="pm-card"><h2>' + ic('ticket', 18) + T('আপনার টিকিটসমূহ', 'Your tickets') + '</h2>' +
          rowsOrEmpty(tickets, function (t) {
            return row(pick(t, ['subject', 'title']) || T('টিকিট', 'Ticket'),
              [pick(t, ['priority']) ? T('অগ্রাধিকার', 'Priority') + ': ' + pick(t, ['priority']) : '',
               pick(t, ['message', 'details']) ?
                 String(pick(t, ['message', 'details'])).slice(0, 120) : '',
               pick(t, ['createdAt', 'at']) ? fmtWhen(pick(t, ['createdAt', 'at'])) : ''],
              pick(t, ['status', 'state']) || 'open');
          }, T('এখনো কোনো টিকিট নেই', 'No tickets yet')) +
        '</section></div>';
    };
    page({
      icon: 'message', tab: T('সাপোর্ট', 'Support'), hash: '#/priority-support',
      title: T('প্রায়োরিটি সাপোর্ট', 'Priority support'),
      desc: T('Premium গ্রাহকদের জন্য অগ্রাধিকার টিকিট আর কনসিয়ার্জ সাহায্য।',
        'Priority tickets and concierge help for Premium customers.'),
      bind: function () {
        $('pm-su-ticket').onclick = function () {
          var subject = val('pm-su-subject'), message = val('pm-su-message');
          if (!subject || !message) return toast(T('বিষয় ও বিস্তারিত লিখুন', 'Enter a subject and details'), 1);
          postAct('/api/prem/support/ticket', {
            subject: subject, priority: val('pm-su-priority'), message: message
          }, T('টিকিট পাঠানো হয়েছে — আমরা দ্রুত জবাব দেব', 'Ticket sent — we will reply quickly'),
            function () { support(); }, this);
        };
        $('pm-su-concierge').onclick = function () {
          var topic = val('pm-su-topic');
          if (!topic) return toast(T('কী সাহায্য লাগবে লিখুন', 'Tell us what you need help with'), 1);
          postAct('/api/prem/support/concierge', {
            topic: topic, message: topic, preferredTime: val('pm-su-when')
          }, T('কনসিয়ার্জ অনুরোধ পাঠানো হয়েছে', 'Concierge request sent'),
            function () { support(); }, this);
        };
      }
    }, function () { return api('/api/prem/support'); }, render);
  }

  /* ================= SMART ROUTING ================= */
  function routing() {
    var current = { rules: [] };
    var render = function (j) {
      var cfg = obj(j, 'routing');
      if (!Object.keys(cfg).length) cfg = obj(j, 'config');
      var rules = arr(j, ['rules', 'routes', 'items', 'data']);
      if (!rules.length && Array.isArray(cfg.rules)) rules = cfg.rules;
      current = { rules: rules.slice(), cfg: cfg };
      var strategy = pick(cfg, ['strategy', 'mode']) || 'round-robin';
      var opt = function (v, b, e) {
        return '<option value="' + v + '"' + (strategy === v ? ' selected' : '') + '>' +
          esc(T(b, e)) + '</option>';
      };
      return '<div class="pm-grid">' +
        '<section class="pm-card"><h2>' + ic('settings', 18) + T('রাউটিং সেটিংস', 'Routing settings') + '</h2>' +
          field('pm-rt-strategy', T('কৌশল', 'Strategy'),
            '<select id="pm-rt-strategy">' +
            opt('round-robin', 'পালাক্রমে (round-robin)', 'Round-robin') +
            opt('least-used', 'সবচেয়ে কম ব্যবহৃত নম্বর আগে', 'Least-used number first') +
            opt('priority', 'অগ্রাধিকার অনুযায়ী', 'By priority') +
            opt('failover', 'ফেইলওভার (একটা বন্ধ হলে পরেরটা)', 'Failover (next if one is down)') +
            '</select>') +
          field('pm-rt-limit', T('প্রতি নম্বরে দৈনিক সীমা (৳, ঐচ্ছিক)', 'Daily limit per number (৳, optional)'),
            inp('pm-rt-limit', 'type="number" min="0" step="any" inputmode="decimal" value="' +
              esc(pick(cfg, ['maxPerNumber', 'dailyLimit', 'limit'])) + '" placeholder="50000"'),
            T('সীমা পূর্ণ হলে পেমেন্ট অটোমেটিক পরের নম্বরে যাবে।',
              'When a number hits its limit, payments move to the next one automatically.')) +
          '<label class="pm-switch"><input type="checkbox" id="pm-rt-enabled"' +
            (cfg.enabled === false ? '' : ' checked') + '><s></s><span>' +
            T('স্মার্ট রাউটিং চালু আছে', 'Smart routing is enabled') + '</span></label>' +
          '<button type="button" class="pm-btn big" id="pm-rt-save">' + ic('check', 17) +
            T('সেটিংস সেভ করুন', 'Save settings') + '</button>' +
          '<h3>' + T('নতুন রাউট যোগ করুন', 'Add a route') + '</h3>' +
          '<div class="pm-row2">' +
            field('pm-rt-method', T('মাধ্যম', 'Method'),
              '<select id="pm-rt-method">' +
              ['bKash', 'Nagad', 'Rocket', 'Bank'].map(function (m) {
                return '<option value="' + m.toLowerCase() + '">' + m + '</option>';
              }).join('') + '</select>') +
            field('pm-rt-number', T('নম্বর / অ্যাকাউন্ট', 'Number / account'),
              inp('pm-rt-number', 'maxlength="40" placeholder="01XXXXXXXXX"')) +
          '</div>' +
          '<div class="pm-row2">' +
            field('pm-rt-priority', T('অগ্রাধিকার (ছোট = আগে)', 'Priority (lower = first)'),
              inp('pm-rt-priority', 'type="number" min="1" max="99" inputmode="numeric" placeholder="1"')) +
            field('pm-rt-rule-limit', T('এই নম্বরের সীমা (৳)', 'Limit for this number (৳)'),
              inp('pm-rt-rule-limit', 'type="number" min="0" step="any" inputmode="decimal" placeholder="50000"')) +
          '</div>' +
          '<p class="pm-actions"><button type="button" class="pm-btn ghost" id="pm-rt-add">' +
            ic('plus', 16) + T('রাউট যোগ করুন', 'Add route') + '</button></p>' +
        '</section>' +
        '<section class="pm-card"><h2>' + ic('layers', 18) + T('বর্তমান রাউটসমূহ', 'Current routes') + '</h2>' +
          rowsOrEmpty(rules, function (r) {
            var limit = pick(r, ['limit', 'dailyLimit', 'maxPerNumber']);
            var used = pick(r, ['usedToday', 'used', 'todayTotal']);
            return row(pick(r, ['number', 'account', 'to']) || pick(r, ['method', 'provider']) || '—',
              [pick(r, ['method', 'provider']),
               r.priority != null ? T('অগ্রাধিকার', 'Priority') + ' ' + r.priority : '',
               limit !== '' ? T('সীমা', 'Limit') + ' ' + tk(limit) : '',
               used !== '' ? T('আজ ব্যবহৃত', 'Used today') + ' ' + tk(used) : ''],
              pick(r, ['status']) || (r.enabled === false ? 'disabled' : 'active'));
          }, T('এখনো কোনো রাউট নেই — বাম থেকে যোগ করুন', 'No routes yet — add one on the left')) +
        '</section></div>';
    };
    var payload = function (rules) {
      return {
        strategy: val('pm-rt-strategy'),
        enabled: $('pm-rt-enabled').checked,
        maxPerNumber: Number(val('pm-rt-limit')) || undefined,
        rules: rules
      };
    };
    page({
      icon: 'layers', tab: T('রাউটিং', 'Routing'), hash: '#/routing',
      title: T('স্মার্ট রাউটিং', 'Smart routing'),
      desc: T('লিমিট আর অগ্রাধিকার অনুযায়ী পেমেন্ট বিভিন্ন নম্বরে ভাগ করে পাঠান।',
        'Spread payments across numbers by limit and priority.'),
      bind: function () {
        $('pm-rt-save').onclick = function () {
          postAct('/api/prem/routing', payload(current.rules),
            T('রাউটিং সেটিংস সেভ হয়েছে', 'Routing settings saved'),
            function () { routing(); }, this);
        };
        $('pm-rt-add').onclick = function () {
          var number = val('pm-rt-number');
          if (!number) return toast(T('নম্বর / অ্যাকাউন্ট দিন', 'Enter a number / account'), 1);
          var rules = current.rules.concat([{
            method: val('pm-rt-method'),
            number: number,
            priority: Number(val('pm-rt-priority')) || current.rules.length + 1,
            limit: Number(val('pm-rt-rule-limit')) || undefined,
            enabled: true
          }]);
          postAct('/api/prem/routing', payload(rules),
            T('রাউট যোগ হয়েছে', 'Route added'), function () { routing(); }, this);
        };
      }
    }, function () { return api('/api/prem/routing'); }, render);
  }

  /* ================= SDK / DOWNLOADS ================= */
  function sdk() {
    if (!requireLogin()) return;
    routeSeq++;
    var embed = '<!-- Kryo Pay checkout button -->\n' +
      '<a href="YOUR_CHECKOUT_LINK" class="kryopay-btn">\n' +
      '  ' + T('Kryo Pay দিয়ে পেমেন্ট করুন', 'Pay with Kryo Pay') + '\n</a>\n' +
      '<style>.kryopay-btn{display:inline-block;padding:13px 26px;border-radius:14px;' +
      'background:#0f766e;color:#fff;font-weight:700;text-decoration:none;font-family:sans-serif}</style>';
    var jsSnippet = '// Create a checkout from your server (keep the API key secret)\n' +
      'const res = await fetch("' + (API || 'https://paygate-phi.vercel.app') + '/api/checkout", {\n' +
      '  method: "POST",\n' +
      '  headers: {\n' +
      '    "Content-Type": "application/json",\n' +
      '    "Authorization": "Bearer YOUR_API_KEY"\n' +
      '  },\n' +
      '  body: JSON.stringify({ amount: 500, note: "Order #123" })\n' +
      '});\n' +
      'const { checkoutUrl } = await res.json();\n' +
      '// Redirect your customer to checkoutUrl';
    var codeBox = function (id, title, icon, code, hint) {
      return '<section class="pm-card"><h2>' + ic(icon, 18) + esc(title) + '</h2>' +
        (hint ? '<p class="pm-muted">' + esc(hint) + '</p>' : '') +
        '<div class="pm-code"><pre id="' + id + '">' + esc(code) + '</pre></div>' +
        '<p class="pm-actions"><button type="button" class="pm-btn ghost small" data-pm-copy="' +
          esc(code) + '">' + ic('copy', 15) + T('কোড কপি করুন', 'Copy code') + '</button></p></section>';
    };
    shell(head('download', T('SDK ও প্লাগইন', 'SDK & plugins'),
      T('আপনার ওয়েবসাইট বা দোকানে Kryo Pay যোগ করার সব উপায়।',
        'Every way to add Kryo Pay to your website or store.')) +
      '<div class="pm-grid pm-grid-2">' +
        '<section class="pm-card"><div class="pm-tile-ic">' + ic('code', 23) + '</div>' +
          '<h2>Kryo Pay SDK</h2>' +
          '<p class="pm-muted">' + T('নিজের সার্ভার থেকে চেকআউট তৈরি ও webhook যাচাইয়ের জন্য SDK প্যাকেজ।',
            'SDK package to create checkouts and verify webhooks from your own server.') + '</p>' +
          '<p class="pm-actions"><a class="pm-btn" href="downloads/kryopay-sdk.zip" download>' +
            ic('download', 16) + T('SDK ডাউনলোড (.zip)', 'Download SDK (.zip)') + '</a></p></section>' +
        '<section class="pm-card"><div class="pm-tile-ic">' + ic('shop', 23) + '</div>' +
          '<h2>' + T('WooCommerce প্লাগইন', 'WooCommerce plugin') + '</h2>' +
          '<p class="pm-muted">' + T('WordPress/WooCommerce দোকানে প্লাগইন ইনস্টল করে API কী বসালেই চেকআউট চালু।',
            'Install the plugin in your WordPress/WooCommerce store, paste your API key, and checkout is live.') + '</p>' +
          '<p class="pm-actions"><a class="pm-btn" href="downloads/kryopay-woocommerce.zip" download>' +
            ic('download', 16) + T('প্লাগইন ডাউনলোড (.zip)', 'Download plugin (.zip)') + '</a>' +
            '<a class="pm-btn ghost" href="/users/api-keys">' + ic('key', 16) +
            T('API কী নিন', 'Get an API key') + '</a></p></section>' +
      '</div>' +
      codeBox('pm-sdk-embed', T('ওয়েবসাইটে এমবেড বাটন', 'Embed button for your website'), 'link', embed,
        T('YOUR_CHECKOUT_LINK-এর জায়গায় ড্যাশবোর্ড থেকে তৈরি করা পেমেন্ট লিংক বসান, তারপর কোডটি পেজে পেস্ট করুন।',
          'Replace YOUR_CHECKOUT_LINK with a payment link from your dashboard, then paste the code into your page.')) +
      codeBox('pm-sdk-js', T('সার্ভার থেকে চেকআউট (JavaScript)', 'Server-side checkout (JavaScript)'), 'code', jsSnippet,
        T('YOUR_API_KEY-এর জায়গায় API কী পেজ থেকে তৈরি করা কী বসান। কী কখনো ব্রাউজারের কোডে রাখবেন না।',
          'Replace YOUR_API_KEY with a key from the API keys page. Never put the key in browser code.')),
      { user: true, tab: 'SDK', tabIcon: 'download' });
  }

  /* ================= MENU + ROUTER ================= */
  function injectMenu() {
    if (!/^#\/dashboard/.test(KP_LOC.hash) || !localStorage.getItem('tok')) return;
    var nav = document.querySelector('.menu-items');
    if (!nav || document.getElementById('pm-nav-premium')) return;
    var a = document.createElement('a');
    a.id = 'pm-nav-premium'; a.href = '#/premium'; a.className = 'menu-item';
    a.innerHTML = ic('star', 17) + '<span>Premium</span>';
    nav.appendChild(a);
  }
  var ROUTES = {
    'premium': hub,
    'sandbox': sandbox,
    'webhooks': webhooks,
    'api-keys': apiKeys,
    'security': security,
    'disputes': disputes,
    'splits': splits,
    'escrow': escrow,
    'accounting': function () { accounting(); },
    'pos': pos,
    'dunning': dunning,
    'trust-settings': trustSettings,
    'priority-support': support,
    'routing': routing,
    'sdk': sdk
  };
  function route() {
    var h = KP_LOC.hash.replace(/^#\//, '');
    var s = h.split('?')[0].split('/');
    if (s[0] === 'sandbox-pay' && s[1]) return sandboxPay(decodeURIComponent(s.slice(1).join('/')));
    if (s[0] === 'trust' && s[1]) return trustPublic(decodeURIComponent(s.slice(1).join('/')));
    if (s[0] === 'trust') {
      routeSeq++;
      return errCard(new Error(T('এই লিংকে ট্রাস্ট পেজের আইডি নেই। পুরো লিংকটি আবার কপি করে খুলুন।',
        'This link is missing the trust page ID. Copy the full link and open it again.')), { narrow: true });
    }
    if (ROUTES[s[0]]) return ROUTES[s[0]]();
    routeSeq++; /* leaving premium: cancel pending renders */
    setTimeout(injectMenu, 350);
  }
  window.addEventListener('hashchange', route);
  /* app.js re-renders only its own routes on language switch; re-render ours. */
  document.addEventListener('click', function (ev) {
    if (ev.target.closest && ev.target.closest('[data-lang]') &&
        /^#\/(premium|sandbox|webhooks|api-keys|security|disputes|splits|escrow|accounting|pos|dunning|trust-settings|trust|priority-support|routing|sdk)(\/|$)/.test(KP_LOC.hash)) {
      setTimeout(route, 0);
    }
  });
  setInterval(injectMenu, 1500);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', route);
  else route();
})();
