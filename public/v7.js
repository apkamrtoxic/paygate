/* Kryo Pay v7 — hub + 10 features + SMS Sync Doctor.
   Routes: #/v7 (hub) · #/v7-telegram · #/v7-report · #/v7-fraud ·
   #/v7-countdown · #/v7-leaderboard · #/v7-guide (Bangla onboarding) ·
   #/status-v7 (public status; #/status stays with premium2.js) ·
   #/admin-map (admin live map, 15s refresh).
   Checkout (#/c/<ref>) is enhanced in place, never hijacked: a Bangla
   voice-instruction button (speechSynthesis bn-BD) and a live countdown
   offer banner when the offer API returns one for that ref.
   Self-contained module like subs.js: own api()/T()/esc()/ic(), only
   relies on window.PG_API (config.js), window.svgIcon (icons.js) and,
   when present, window.PGH.langSwitch (app.js). Menu entries are
   injected into .menu-items (dashboard: v7; admin context: live map).
   Backend: GET /api/v7/overview, POST /api/v7/telegram/setup|test,
   POST /api/v7/report/settings|send-now, POST /api/v7/fraud/check,
   POST /api/v7/countdown, GET /api/v7/leaderboard,
   POST /api/v7/reward/claim, GET /api/v7-public/status,
   GET /api/v7-public/offer/<ref>, GET /api/v7-admin/map.
   When an API answers 404 (backend not deployed yet) every page falls
   back to clearly labelled demo data so the UI still renders; demo
   actions never claim a real send/save happened. */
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
  var bnNum = function (v) {
    var s = String(v);
    return bn() ? s.replace(/[0-9]/g, function (d) { return '০১২৩৪৫৬৭৮৯'[+d]; }) : s;
  };
  var root = function () { return document.getElementById('root') || document.body; };
  var routeSeq = 0; /* stale async renders must not overwrite a newer route */
  var timers = [];
  var every = function (fn, ms) { var id = setInterval(fn, ms); timers.push(id); return id; };
  var clearTimers = function () { timers.forEach(clearInterval); timers = []; };
  var $ = function (id) { return document.getElementById(id); };
  var val = function (id) { var e = $(id); return e ? String(e.value || '').trim() : ''; };
  var checked = function (id) { var e = $(id); return !!(e && e.checked); };

  function api(path, opts) {
    opts = opts || {};
    var tok = opts.public ? '' : localStorage.getItem(opts.admin ? 'atok' : 'tok');
    return fetch(API + path, {
      method: opts.method || (opts.body ? 'POST' : 'GET'),
      headers: Object.assign({ 'Content-Type': 'application/json' },
        tok ? { Authorization: 'Bearer ' + tok } : {}),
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
      var e = new Error(T('সার্ভারে পৌঁছানো যায়নি। ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।',
        'Could not reach the server. Check your connection and try again.'));
      e.status = 0;
      throw e;
    });
  }
  /* GET with labelled demo fallback when the backend route is not live yet. */
  function apiDemo(path, opts, demoFn) {
    return api(path, opts).then(function (j) { return { data: j, demo: false }; },
      function (e) {
        if (e.status === 404 || e.status === 0) return { data: demoFn(), demo: true };
        throw e;
      });
  }
  function toast(msg, bad) {
    var d = document.createElement('div');
    d.className = 'v7-toast' + (bad ? ' bad' : '');
    d.innerHTML = ic(bad ? 'alert' : 'check', 17) + '<span></span>';
    d.querySelector('span').textContent = msg;
    document.body.appendChild(d);
    setTimeout(function () { d.classList.add('show'); }, 10);
    setTimeout(function () { d.classList.remove('show'); setTimeout(function () { d.remove(); }, 300); }, 3800);
  }
  function copyText(v, btn) {
    var done = function () {
      toast(T('কপি হয়েছে', 'Copied'));
      if (btn) {
        var old = btn.innerHTML;
        btn.innerHTML = ic('check', 15) + '<span>' + T('কপি হয়েছে', 'Copied') + '</span>';
        setTimeout(function () { btn.innerHTML = old; }, 1600);
      }
    };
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
    var b = ev.target.closest && ev.target.closest('[data-v7-copy]');
    if (b) copyText(b.getAttribute('data-v7-copy'), b);
  });
  /* Copy button that always sits beside the value it copies. The copybtn
     class also stops copybtn.js auto-adding a second button next to it. */
  var copyBtn = function (value, label) {
    return '<button type="button" class="copybtn v7-copybtn" data-v7-copy="' + esc(value) +
      '" title="' + esc(T('কপি করুন', 'Copy')) + '" aria-label="' + esc(T('কপি করুন', 'Copy')) + '">' +
      ic('copy', 15) + '<span>' + esc(label || T('কপি', 'Copy')) + '</span></button>';
  };
  var copyRow = function (label, value) {
    return '<div class="v7-copyrow"><label>' + esc(label) + '</label>' +
      '<code>' + esc(value) + '</code>' + copyBtn(value) + '</div>';
  };
  /* Public link always on the main frontend URL (same rule as app.js pubUrl). */
  var pubUrl = function (h) { var base=/vercel\.app$/i.test(location.hostname)?'https://kryopay.kesug.com':location.origin; var m=String(h||'').match(/^#\/(c|invoice|pay|shop|subscribe|receipt)\/(.+)$/); if(m){var map={c:'p',invoice:'i',pay:'pay',shop:'s',subscribe:'sub',receipt:'r'};return base+'/'+map[m[1]]+'/'+m[2];} if(/^\/(p|i|pay|s|sub|r)\//.test(String(h||''))) return base+h; return base+'/users/dashboard'+h; };
  var fmtWhen = function (v) {
    if (v == null || v === '') return '—';
    var d = new Date(v);
    return isNaN(d.getTime()) ? String(v) : d.toLocaleString(bn() ? 'bn-BD' : 'en-GB');
  };
  var ago = function (v) {
    if (v == null || v === '') return '—';
    var t = new Date(v).getTime();
    if (isNaN(t)) return String(v);
    var s = Math.max(0, Math.floor((Date.now() - t) / 1000));
    if (s < 60) return T('এইমাত্র', 'just now');
    if (s < 3600) return T(bnNum(Math.floor(s / 60)) + ' মিনিট আগে', Math.floor(s / 60) + ' min ago');
    if (s < 86400) return T(bnNum(Math.floor(s / 3600)) + ' ঘণ্টা আগে', Math.floor(s / 3600) + ' hr ago');
    return T(bnNum(Math.floor(s / 86400)) + ' দিন আগে', Math.floor(s / 86400) + ' days ago');
  };
  /* Tolerant readers: backend shapes may nest under a named key. */
  var arr = function (j, keys) {
    if (Array.isArray(j)) return j;
    if (!j || typeof j !== 'object') return [];
    var ks = keys || ['items', 'data', 'list', 'results', 'rows'];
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
  var demoTag = function (demo) {
    return demo ? ' <span class="v7-demo">' + ic('alert', 12) +
      T('ডেমো ডেটা — আসল তথ্য নয়', 'Demo data — not real') + '</span>' : '';
  };
  var badge = function (text, cls) {
    return text ? '<span class="v7-badge' + (cls ? ' ' + cls : '') + '">' + esc(text) + '</span>' : '';
  };

  /* ---------- shell (mirrors app.js page(): brand, language, theme) ---------- */
  var ROUTE_TITLES = {
    'v7': ['v7 নতুন ফিচার', 'New in v7'], 'v7-telegram': ['টেলিগ্রাম অ্যালার্ট', 'Telegram alerts'],
    'v7-report': ['দৈনিক রিপোর্ট', 'Daily report'], 'v7-fraud': ['ফ্রড চেক', 'Fraud check'],
    'v7-countdown': ['কাউন্টডাউন অফার', 'Countdown offers'],
    'v7-leaderboard': ['মার্চেন্ট লিডারবোর্ড', 'Merchant leaderboard'],
    'v7-guide': ['বাংলা গাইড', 'Bangla guide'], 'status-v7': ['সিস্টেম স্ট্যাটাস', 'System status'],
    'admin-map': ['অ্যাডমিন লাইভ ম্যাপ', 'Admin live map']
  };
  function shell(inner, opts) {
    opts = opts || {};
    var seg = (KP_LOC.hash || '').replace(/^#\//, '').split(/[/?#]/)[0];
    if (ROUTE_TITLES[seg]) document.title = T(ROUTE_TITLES[seg][0], ROUTE_TITLES[seg][1]) + ' — Kryo Pay';
    document.body.classList.toggle('dark', localStorage.getItem('theme') === 'dark');
    document.documentElement.lang = bn() ? 'bn' : 'en';
    var lang = (window.PGH && window.PGH.langSwitch) ? window.PGH.langSwitch() : '';
    var out = opts.admin
      ? '<button type="button" class="top-link" data-act="alogout">' + ic('logout', 18) +
        '<span>' + T('লগআউট', 'Log out') + '</span></button>'
      : opts.user
        ? '<button type="button" class="top-link" data-act="logout">' + ic('logout', 18) +
          '<span>' + T('লগআউট', 'Log out') + '</span></button>' : '';
    var tabs = '';
    if (opts.user || opts.admin) {
      var cur = opts.tab || '';
      var tab = function (hash, icon, b, e, key) {
        return '<a href="' + hash + '"' + (cur === key ? ' class="on" aria-current="page"' : '') +
          '>' + ic(icon, 16) + T(b, e) + '</a>';
      };
      tabs = '<nav class="v7-tabs" aria-label="v7">' +
        tab(opts.admin ? '#/admin' : '#/dashboard', 'home',
          opts.admin ? 'অ্যাডমিন' : 'ড্যাশবোর্ড', opts.admin ? 'Admin' : 'Dashboard', 'dash') +
        (opts.admin ? '' : tab('#/v7', 'zap', 'v7 নতুন', 'New v7', 'hub')) +
        (opts.admin ? tab('#/admin-map', 'pin', 'লাইভ ম্যাপ', 'Live map', 'map') : '') +
        tab('#/status-v7', 'activity', 'স্ট্যাটাস', 'Status', 'status') + '</nav>';
    }
    root().innerHTML =
      '<header class="topbar' + (opts.user || opts.admin ? ' wide' : '') + '">' +
      '<a class="brand" href="' + (opts.admin ? '#/admin' : opts.user ? '#/dashboard' : 'index.html') +
      '" aria-label="Kryo Pay"><img class="logo-mark" src="assets/brand/logo-mark.png" alt="Kryo Pay" width="38" height="38"><span class="brand-name">Kryo Pay</span></a>' +
      '<div class="tr">' + lang +
      '<button type="button" class="theme-btn" data-theme-toggle aria-label="' + T('ডার্ক মোড', 'Dark mode') + '">' +
      ic(localStorage.getItem('theme') === 'dark' ? 'sun' : 'moon', 17) + '</button>' + out + '</div></header>' +
      '<main class="v7-wrap' + (opts.narrow ? ' narrow' : '') + '">' + tabs + inner + '</main>';
    if (!opts.noScroll) window.scrollTo(0, 0);
  }
  var head = function (icon, title, desc, demo) {
    return '<div class="v7-head"><h1>' + ic(icon, 25) + esc(title) + demoTag(demo) + '</h1>' +
      (desc ? '<p class="v7-muted">' + esc(desc) + '</p>' : '') +
      (demo ? '<div class="v7-demo-banner" role="note">' + ic('alert', 16) + '<span><b>' +
        T('ডেমো ডেটা দেখানো হচ্ছে — এগুলো আসল তথ্য নয়।', 'Showing demo data — none of this is real.') +
        '</b> ' + T('API এখনো চালু হয়নি; চালু হলে এখানে আপনার আসল তথ্য আসবে।',
          'The API is not live yet; your real data will appear here once it is.') + '</span></div>' : '') +
      '</div>';
  };
  var loading = function (opts) {
    shell('<div class="v7-card v7-center"><p class="v7-muted">' +
      T('লোড হচ্ছে…', 'Loading…') + '</p></div>', opts);
  };
  var errCard = function (e, opts, retryHash) {
    shell('<div class="v7-card v7-center"><h1>' + T('কিছু একটা সমস্যা হয়েছে', 'Something went wrong') + '</h1>' +
      '<p class="v7-err">' + esc(e.message || e) + '</p>' +
      '<p class="v7-actions" style="justify-content:center">' +
      (retryHash ? '<a class="v7-btn" href="' + retryHash + '">' + ic('refresh', 16) + T('আবার চেষ্টা করুন', 'Try again') + '</a>' : '') +
      '<a class="v7-btn ghost" href="/users/v7">' + T('v7 হাবে ফিরুন', 'Back to v7 hub') + '</a></p></div>', opts);
  };
  function requireLogin() {
    if (localStorage.getItem('tok')) return true;
    KP_LOC.hash = '#/login';
    return false;
  }
  /* Visible label above every input — never placeholder-only. */
  var field = function (id, label, inputHtml, hint) {
    return '<label class="v7-field" for="' + id + '"><span>' + esc(label) + '</span>' + inputHtml +
      (hint ? '<small>' + esc(hint) + '</small>' : '') + '</label>';
  };
  var inp = function (id, attrs) { return '<input id="' + id + '" name="' + id + '" ' + (attrs || '') + '>'; };
  var switchRow = function (id, label, on) {
    return '<label class="v7-switch"><input type="checkbox" id="' + id + '"' + (on ? ' checked' : '') +
      '><s></s><span>' + esc(label) + '</span></label>';
  };
  function busy(btn, label) {
    if (!btn) return function () {};
    var old = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = ic('loader', 16) + esc(label || T('অপেক্ষা করুন…', 'Please wait…'));
    return function () { btn.disabled = false; btn.innerHTML = old; };
  }
  /* POST action; on 404 run the labelled demo path instead of failing. */
  function act(path, body, btn, onOk, demoMsg) {
    var done = busy(btn);
    return api(path, { body: body }).then(function (j) { done(); onOk(j, false); },
      function (e) {
        done();
        if (e.status === 404 || e.status === 0) { onOk({}, true); if (demoMsg) toast(demoMsg); }
        else toast(e.message, 1);
      });
  }

  /* ================= demo data (labelled, API-not-live fallback) ================= */
  var nowIso = function (minAgo) { return new Date(Date.now() - minAgo * 60000).toISOString(); };
  function demoOverview() {
    return {
      serverVersion: 'v7', tutorialVideos: [],
      telegram: { enabled: true, chatId: '123456789', botUsername: 'kryopay_alerts_bot', lastSentAt: nowIso(42) },
      report: { enabled: true, email: true, telegram: true, time: '22:00', frequency: 'daily', lastSentAt: nowIso(600) },
      fraud: { checksToday: 17, flaggedToday: 2 },
      countdown: { activeOffers: 3 },
      offers: [
        { ref: 'DEMO1001', title: T('ঈদ অফার', 'Eid offer'), discountPercent: 10, expiresAt: new Date(Date.now() + 5 * 3600000).toISOString(), active: true },
        { ref: 'DEMO1002', title: T('সপ্তাহান্তের ছাড়', 'Weekend discount'), discountAmount: 50, expiresAt: new Date(Date.now() + 26 * 3600000).toISOString(), active: true }
      ],
      leaderboard: { myRank: 4, myVolume: 482500, reward: { id: 'demo-reward', title: T('মাসিক টপ মার্চেন্ট বোনাস', 'Monthly top merchant bonus'), amount: 500, claimable: true } },
      device: {
        online: true, paused: false, lastSeenAt: nowIso(2), lastSmsAt: nowIso(19),
        appVersion: 'v3.3', serverVersion: 'v7', deviceName: 'Samsung S22',
        senderDefaults: [
          { method: 'bKash', sender: '16247' }, { method: 'Nagad', sender: 'NAGAD' },
          { method: 'Rocket', sender: '16216' }, { method: 'Upay', sender: 'Upay' }
        ]
      },
      stats: { todayAmount: 128450, todayCount: 86, weekAmount: 742300 }
    };
  }
  function demoStatus() {
    return {
      overall: 'operational', version: 'v7', updatedAt: nowIso(1),
      services: [
        { name: 'API', status: 'operational', latencyMs: 142, uptime: 99.98 },
        { name: T('চেকআউট', 'Checkout'), status: 'operational', latencyMs: 210, uptime: 99.95 },
        { name: T('SMS সিঙ্ক', 'SMS sync'), status: 'operational', latencyMs: 96, uptime: 99.9 },
        { name: 'Webhook', status: 'operational', latencyMs: 240, uptime: 99.9 },
        { name: T('ড্যাশবোর্ড', 'Dashboard'), status: 'operational', latencyMs: 188, uptime: 99.97 }
      ],
      incidents: [] /* demo must never invent a degraded/incident state */
    };
  }
  function demoLeaderboard() {
    return {
      period: T('এই মাস', 'This month'), myRank: 4, myVolume: 482500,
      rows: [
        { rank: 1, name: 'Dhaka Fashion House', volume: 1240000, count: 842 },
        { rank: 2, name: 'Chattogram Gadgets', volume: 986500, count: 611 },
        { rank: 3, name: 'Sylhet Tea Store', volume: 743200, count: 402 },
        { rank: 4, name: T('আপনি', 'You'), volume: 482500, count: 318, me: true },
        { rank: 5, name: 'Khulna Book Corner', volume: 391800, count: 265 }
      ],
      reward: { id: 'demo-reward', title: T('মাসিক টপ মার্চেন্ট বোনাস', 'Monthly top merchant bonus'), amount: 500, claimable: true }
    };
  }
  function demoMap() {
    var div = function (key, b, e, amount, count) { return { key: key, name: T(b, e), amount: amount, count: count }; };
    return {
      updatedAt: nowIso(0), totalAmount: 2845600, totalCount: 1932,
      divisions: [
        div('dhaka', 'ঢাকা', 'Dhaka', 1120400, 764), div('chattogram', 'চট্টগ্রাম', 'Chattogram', 512300, 341),
        div('khulna', 'খুলনা', 'Khulna', 286900, 198), div('rajshahi', 'রাজশাহী', 'Rajshahi', 244100, 167),
        div('sylhet', 'সিলেট', 'Sylhet', 231700, 149), div('barishal', 'বরিশাল', 'Barishal', 168400, 112),
        div('rangpur', 'রংপুর', 'Rangpur', 159800, 118), div('mymensingh', 'ময়মনসিংহ', 'Mymensingh', 122000, 83)
      ],
      recent: [
        { ref: 'KP8X21', amount: 1450, method: 'bKash', division: T('ঢাকা', 'Dhaka'), merchant: 'Dhaka Fashion House', at: nowIso(1), status: 'paid' },
        { ref: 'KP8X19', amount: 3200, method: 'Nagad', division: T('চট্টগ্রাম', 'Chattogram'), merchant: 'Chattogram Gadgets', at: nowIso(3), status: 'paid' },
        { ref: 'KP8X17', amount: 850, method: 'Rocket', division: T('সিলেট', 'Sylhet'), merchant: 'Sylhet Tea Store', at: nowIso(6), status: 'paid' },
        { ref: 'KP8X15', amount: 5600, method: 'bKash', division: T('খুলনা', 'Khulna'), merchant: 'Khulna Book Corner', at: nowIso(9), status: 'verifying' },
        { ref: 'KP8X12', amount: 499, method: 'Upay', division: T('রাজশাহী', 'Rajshahi'), merchant: 'Rajshahi Agro', at: nowIso(12), status: 'paid' }
      ]
    };
  }

  /* ================= SMS Sync Doctor (hub section) ================= */
  function deviceOf(ov) {
    var d = obj(ov, 'device');
    if (!Object.keys(d).length) d = obj(ov, 'smsDoctor');
    if (!Object.keys(d).length) d = obj(ov, 'sms');
    return d;
  }
  function doctorHtml(ov, demo) {
    var d = deviceOf(ov);
    var online = d.online === true || String(d.status || '').toLowerCase() === 'online';
    var paused = d.paused === true || String(d.status || '').toLowerCase() === 'paused';
    var lastSeen = pick(d, ['lastSeenAt', 'lastSeen', 'seenAt']);
    var lastSms = pick(d, ['lastSmsAt', 'lastSms', 'smsAt']);
    var appV = String(pick(d, ['appVersion', 'version']) || '');
    var srvV = String(pick(d, ['serverVersion']) || pick(ov, ['serverVersion', 'version']) || '');
    var norm = function (v) { return v.replace(/^v/i, '').split('.').slice(0, 2).join('.'); };
    var mismatch = !!(appV && srvV && norm(appV) !== norm(srvV) &&
      !/^v?\d+$/.test(srvV)); /* server "v7" is a release name, not an APK version */
    var state = paused ? ['warn', T('বন্ধ রাখা (paused)', 'Paused')]
      : online ? ['ok', T('অনলাইন', 'Online')] : ['bad', T('অফলাইন', 'Offline')];
    var senders = arr(d, ['senderDefaults', 'senders', 'allowedSenders']);
    if (!senders.length) senders = demoOverview().device.senderDefaults;
    var apk = window.PG_APK || '';
    var html = '<section class="v7-card" id="v7-doctor"><h2>' + ic('phone', 19) +
      T('SMS Sync Doctor — ফোনের অবস্থা', 'SMS Sync Doctor — phone health') + demoTag(demo) +
      ' <span style="margin-left:auto">' + badge(state[1], state[0]) + '</span></h2>';
    if (paused) html += '<div class="v7-banner"><span class="v7-banner-ic">' + ic('alert', 19) + '</span><div>' +
      '<b>' + T('SMS ফরওয়ার্ডিং বন্ধ রাখা আছে', 'SMS forwarding is paused') + '</b><p>' +
      T('ফোনের Kryo Pay অ্যাপ খুলুন, Resume বোতামে চাপ দিন, তারপর ব্যাটারি সেটিং Unrestricted আছে কিনা দেখুন। Resume না করলে নতুন পেমেন্টের SMS সার্ভারে আসবে না, অটো যাচাই আটকে থাকবে।',
        'Open the Kryo Pay app on the phone, tap Resume, then check the battery setting is Unrestricted. Until you resume, new payment SMS will not reach the server and auto-verification will stall.') +
      '</p></div></div>';
    else if (!online) html += '<div class="v7-banner bad"><span class="v7-banner-ic">' + ic('alert', 19) + '</span><div>' +
      '<b>' + T('ফোন অফলাইন দেখাচ্ছে', 'Phone looks offline') + '</b><p>' +
      T('ফোনে ইন্টারনেট চালু আছে কিনা, অ্যাপটি খোলা/লগইন করা আছে কিনা, আর ব্যাটারি অপ্টিমাইজেশন অ্যাপটিকে বন্ধ করে দিচ্ছে কিনা দেখুন।',
        'Check the phone has internet, the app is open and logged in, and battery optimisation is not killing the app.') +
      '</p></div></div>';
    if (mismatch) html += '<div class="v7-banner"><span class="v7-banner-ic">' + ic('download', 19) + '</span><div>' +
      '<b>' + T('অ্যাপের সংস্করণ পুরোনো', 'App version is out of date') + '</b><p>' +
      T('ফোনে আছে ' + appV + ', সার্ভারে চলছে ' + srvV + '। নতুন APK ইনস্টল করুন, নাহলে নতুন SMS নিয়ম মিস হতে পারে।',
        'Phone has ' + appV + ', server runs ' + srvV + '. Install the new APK or new SMS rules may be missed.') +
      (apk ? '</p><p class="v7-actions"><a class="v7-btn small" href="' + esc(apk) + '">' + ic('download', 15) +
        T('নতুন APK নামান', 'Download new APK') + '</a>' : '') + '</p></div></div>';
    html += '<div class="v7-stats">' +
      '<div class="v7-stat ' + state[0] + '"><b><span class="v7-dot ' + state[0] + '"></span> ' + esc(state[1]) + '</b><span>' +
        T('ডিভাইসের অবস্থা', 'Device state') + (d.deviceName ? ' · ' + esc(d.deviceName) : '') + '</span></div>' +
      '<div class="v7-stat"><b>' + esc(ago(lastSeen)) + '</b><span>' + T('শেষ দেখা গেছে', 'Last seen') + '</span></div>' +
      '<div class="v7-stat"><b>' + esc(ago(lastSms)) + '</b><span>' + T('শেষ SMS এসেছে', 'Last SMS received') + '</span></div>' +
      '<div class="v7-stat' + (mismatch ? ' warn' : '') + '"><b>' + esc(appV || '—') + '</b><span>' +
        T('অ্যাপ সংস্করণ', 'App version') + (srvV ? ' · ' + T('সার্ভার', 'Server') + ' ' + esc(srvV) : '') + '</span></div></div>';
    html += '<div class="v7-kv"><span>' + T('শেষ দেখা গেছে (সময়)', 'Last seen (time)') + '</span><b>' + esc(fmtWhen(lastSeen)) + '</b></div>' +
      '<div class="v7-kv"><span>' + T('শেষ SMS (সময়)', 'Last SMS (time)') + '</span><b>' + esc(fmtWhen(lastSms)) + '</b></div>';
    html += '<h3>' + ic('send', 15) + ' ' + T('টেস্ট SMS পাঠিয়ে যাচাই করুন', 'Verify with a test SMS') + '</h3>' +
      '<ol class="v7-steps">' +
      '<li><div><b>' + T('অন্য নম্বর থেকে ছোট টাকা পাঠান', 'Send a small amount from another number') + '</b>' +
        T('আপনার সেট করা বিকাশ/নগদ/রকেট নম্বরে অন্য ফোন থেকে ১০ টাকা Send Money করুন।', 'Send Money 10 taka from another phone to your configured bKash/Nagad/Rocket number.') + '</div></li>' +
      '<li><div><b>' + T('১ মিনিট অপেক্ষা করুন', 'Wait one minute') + '</b>' +
        T('SMS এলে এই পেজ আবার লোড করুন — "শেষ SMS" সময় বদলে যাওয়ার কথা।', 'When the SMS arrives, reload this page — the "Last SMS" time should update.') + '</div></li>' +
      '<li><div><b>' + T('না বদলালে', 'If it does not update') + '</b>' +
        T('অ্যাপে Resume চাপুন, SMS পারমিশন চালু করুন, ব্যাটারি Unrestricted করুন, তারপর আবার টেস্ট করুন।', 'Tap Resume in the app, enable the SMS permission, set battery to Unrestricted, then test again.') + '</div></li></ol>';
    html += '<h3>' + ic('shield', 15) + ' ' + T('ডিফল্ট SMS প্রেরক (sender)', 'Default SMS senders') + '</h3>' +
      '<p class="v7-muted" style="font-size:13.5px;margin:0 0 4px">' +
      T('শুধু এই প্রেরকদের SMS অটো যাচাইয়ে ব্যবহার হয়। আপনার অপারেটর অন্য নামে SMS পাঠালে অ্যাপের সেটিংসে সেই নাম যোগ করুন।',
        'Only SMS from these senders is used for auto-verification. If your operator sends under another name, add that name in the app settings.') + '</p>' +
      senders.map(function (s) {
        var m = typeof s === 'string' ? '' : pick(s, ['method', 'name', 'provider']);
        var v = typeof s === 'string' ? s : pick(s, ['sender', 'from', 'id']);
        return v ? copyRow(m || T('প্রেরক', 'Sender'), v) : '';
      }).join('');
    html += '<h3>' + ic('help', 15) + ' ' + T('পেমেন্ট মিলছে না? সাধারণ কারণ', 'Payment not matching? Common reasons') + '</h3>' +
      '<ul class="v7-list">' +
      '<li><b>' + T('ফরওয়ার্ডিং paused:', 'Forwarding paused:') + '</b> ' + T('অ্যাপে Resume না চাপলে SMS সার্ভারে আসে না।', 'SMS never reaches the server until you tap Resume in the app.') + '</li>' +
      '<li><b>' + T('পরিমাণ মেলেনি:', 'Amount mismatch:') + '</b> ' + T('গ্রাহক ঠিক চেকআউটের পরিমাণ পাঠায়নি (ফি/সাফিক্সসহ)।', 'The customer did not send the exact checkout amount (including fee/suffix).') + '</li>' +
      '<li><b>' + T('প্রেরক তালিকায় নেই:', 'Sender not allowed:') + '</b> ' + T('SMS অন্য নাম/নম্বর থেকে এসেছে — উপরের তালিকায় যোগ করুন।', 'The SMS came from another name/number — add it to the list above.') + '</li>' +
      '<li><b>' + T('ব্যাটারি অপ্টিমাইজেশন:', 'Battery optimisation:') + '</b> ' + T('ফোন অ্যাপটি বন্ধ করে দিচ্ছে — Unrestricted করুন।', 'The phone is killing the app — set it to Unrestricted.') + '</li>' +
      '<li><b>' + T('একই TrxID আবার:', 'Duplicate TrxID:') + '</b> ' + T('একই SMS/TrxID দুইবার ব্যবহার করা যায় না।', 'The same SMS/TrxID cannot be used twice.') + '</li>' +
      '<li><b>' + T('পুরোনো অ্যাপ:', 'Old app version:') + '</b> ' + T('নতুন APK ইনস্টল করে আবার লগইন করুন।', 'Install the new APK and log in again.') + '</li></ul>';
    return html + '</section>';
  }

  /* ================= hub: #/v7 ================= */
  var FEATURES = [
    ['#/v7-telegram', 'send', 'টেলিগ্রাম অ্যালার্ট', 'Telegram alerts',
      'প্রতিটি পেমেন্টের খবর সরাসরি আপনার টেলিগ্রামে।', 'Every payment alert straight to your Telegram.'],
    ['#/v7-report', 'file-text', 'দৈনিক রিপোর্ট', 'Daily report',
      'দিনের বিক্রির সারাংশ ইমেইল/টেলিগ্রামে পান।', 'Get a daily sales summary by email/Telegram.'],
    ['#/v7-fraud', 'shield', 'ফ্রড চেক', 'Fraud check',
      'সন্দেহজনক নম্বর/TrxID যাচাই করে ঝুঁকি দেখুন।', 'Check a suspicious number/TrxID and see the risk.'],
    ['#/v7-countdown', 'clock', 'কাউন্টডাউন অফার', 'Countdown offer',
      'সময়-বাঁধা ছাড়ের অফার চেকআউটে লাইভ টাইমারসহ।', 'Time-boxed discount offers with a live checkout timer.'],
    ['#/v7-leaderboard', 'trend', 'লিডারবোর্ড', 'Leaderboard',
      'মার্চেন্টদের মধ্যে আপনার অবস্থান দেখুন।', 'See where you rank among merchants.'],
    ['#/v7-leaderboard', 'gift', 'রিওয়ার্ড দাবি', 'Reward claim',
      'অর্জিত বোনাস/রিওয়ার্ড এক ক্লিকে দাবি করুন।', 'Claim earned bonuses/rewards in one click.'],
    ['#/v7-guide', 'book', 'বাংলা গাইড', 'Bangla guide',
      'ধাপে ধাপে সেটআপ গাইড ও ভিডিও টিউটোরিয়াল।', 'Step-by-step setup guide and video tutorials.'],
    ['#/status-v7', 'activity', 'API স্ট্যাটাস', 'API status',
      'সব সার্ভিস চালু আছে কিনা সবার জন্য খোলা পেজে।', 'Public page showing whether every service is up.'],
    ['#/admin-map', 'pin', 'অ্যাডমিন লাইভ ম্যাপ', 'Admin live map',
      'বাংলাদেশের বিভাগ অনুযায়ী লাইভ পেমেন্ট (অ্যাডমিন)।', 'Live payments by Bangladesh division (admin).'],
    ['#/v7-guide', 'message', 'চেকআউটে বাংলা ভয়েস', 'Bangla voice checkout',
      'গ্রাহক চেকআউটে বোতাম চাপলেই বাংলা নির্দেশনা শুনবেন।', 'Customers hear Bangla instructions at checkout with one tap.']
  ];
  function hubPage() {
    if (!requireLogin()) return;
    var seq = ++routeSeq;
    loading({ user: true, tab: 'hub' });
    apiDemo('/api/v7/overview', {}, demoOverview).then(function (r) {
      if (seq !== routeSeq) return;
      var ov = r.data || {}, st = obj(ov, 'stats');
      var cards = FEATURES.map(function (f) {
        return '<a class="v7-feat" href="' + f[0] + '"><span class="v7-feat-ic">' + ic(f[1], 21) + '</span>' +
          '<b>' + esc(T(f[2], f[3])) + '</b><p>' + esc(T(f[4], f[5])) + '</p>' +
          '<span class="v7-feat-go">' + T('খুলুন', 'Open') + ic('arrow', 14) + '</span></a>';
      }).join('');
      var stats = (st.todayAmount != null || st.todayCount != null)
        ? '<div class="v7-card"><h2>' + ic('chart', 19) + T('আজকের ছবি', 'Today at a glance') + demoTag(r.demo) + '</h2>' +
          '<div class="v7-stats">' +
          '<div class="v7-stat"><b>' + tk(st.todayAmount) + '</b><span>' + T('আজকের পেমেন্ট', 'Paid today') + '</span></div>' +
          '<div class="v7-stat"><b>' + bnNum(st.todayCount || 0) + '</b><span>' + T('আজকের অর্ডার', 'Orders today') + '</span></div>' +
          (st.weekAmount != null ? '<div class="v7-stat"><b>' + tk(st.weekAmount) + '</b><span>' + T('এই সপ্তাহে', 'This week') + '</span></div>' : '') +
          '</div></div>' : '';
      shell(head('zap', T('v7 নতুন ফিচার', 'New in v7'),
          T('টেলিগ্রাম অ্যালার্ট, দৈনিক রিপোর্ট, ফ্রড চেক, কাউন্টডাউন অফার, লিডারবোর্ড, বাংলা গাইড — সব এক জায়গায়।',
            'Telegram alerts, daily reports, fraud check, countdown offers, leaderboard and the Bangla guide — all in one place.'), r.demo) +
        stats + '<div class="v7-feats">' + cards + '</div>' + doctorHtml(ov, r.demo),
        { user: true, tab: 'hub' });
    }).catch(function (e) { if (seq === routeSeq) errCard(e, { user: true, tab: 'hub' }, '#/v7'); });
  }

  /* ================= telegram: #/v7-telegram ================= */
  function telegramPage() {
    if (!requireLogin()) return;
    var seq = ++routeSeq;
    loading({ user: true, tab: 'hub' });
    apiDemo('/api/v7/overview', {}, demoOverview).then(function (r) {
      if (seq !== routeSeq) return;
      var tg = obj(r.data, 'telegram');
      var on = tg.enabled !== false && (tg.enabled === true || !!pick(tg, ['chatId', 'botUsername']));
      shell(head('send', T('টেলিগ্রাম অ্যালার্ট', 'Telegram alerts'),
          T('নতুন পেমেন্ট, যাচাই ও ব্যর্থ পেমেন্টের খবর সঙ্গে সঙ্গে টেলিগ্রামে পান।',
            'Get new, verified and failed payment alerts on Telegram instantly.'), r.demo) +
        '<div class="v7-card"><h2>' + ic('settings', 19) + T('বট সেটআপ', 'Bot setup') +
          ' <span style="margin-left:auto">' + badge(on ? T('চালু', 'On') : T('বন্ধ', 'Off'), on ? 'ok' : 'warn') + '</span></h2>' +
          (pick(tg, ['botUsername']) ? copyRow(T('বটের নাম', 'Bot username'), '@' + String(tg.botUsername).replace(/^@/, '')) : '') +
          (pick(tg, ['lastSentAt', 'lastAt']) ? '<div class="v7-kv"><span>' + T('শেষ অ্যালার্ট পাঠানো', 'Last alert sent') +
            '</span><b>' + esc(fmtWhen(pick(tg, ['lastSentAt', 'lastAt']))) + ' (' + esc(ago(pick(tg, ['lastSentAt', 'lastAt']))) + ')</b></div>' : '') +
          field('v7-tg-token', T('বট টোকেন (BotFather থেকে)', 'Bot token (from BotFather)'),
            inp('v7-tg-token', 'type="password" autocomplete="off" placeholder="123456789:AA…"'),
            T('টোকেন কারো সাথে শেয়ার করবেন না। আগে সেভ করা থাকলে ফাঁকা রাখলেই চলবে।',
              'Never share the token. Leave blank to keep the saved one.')) +
          field('v7-tg-chat', T('আপনার Chat ID', 'Your Chat ID'),
            inp('v7-tg-chat', 'type="text" inputmode="numeric" autocomplete="off" value="' + esc(pick(tg, ['chatId', 'chat_id'])) + '" placeholder="123456789"'),
            T('বটকে /start পাঠানোর পর @userinfobot থেকে নিজের ID জানতে পারবেন।',
              'After sending /start to your bot, get your ID from @userinfobot.')) +
          switchRow('v7-tg-on', T('টেলিগ্রাম অ্যালার্ট চালু রাখুন', 'Keep Telegram alerts on'), on) +
          '<div class="v7-actions"><button type="button" class="v7-btn" id="v7-tg-save">' + ic('check', 16) +
            T('সেভ করুন', 'Save') + '</button>' +
            '<button type="button" class="v7-btn ghost" id="v7-tg-test">' + ic('send', 16) +
            T('টেস্ট মেসেজ পাঠান', 'Send test message') + '</button></div>' +
          '<div id="v7-tg-msg"></div></div>' +
        '<div class="v7-card"><h2>' + ic('book', 19) + T('কীভাবে বট বানাবেন', 'How to create the bot') + '</h2>' +
          '<ol class="v7-steps">' +
          '<li><div><b>' + T('BotFather খুলুন', 'Open BotFather') + '</b>' +
            T('টেলিগ্রামে @BotFather সার্চ করে চ্যাট খুলুন।', 'Search @BotFather in Telegram and open the chat.') + '</div></li>' +
          '<li><div><b>' + T('নতুন বট বানান', 'Create a new bot') + '</b>' + copyRow(T('কমান্ড', 'Command'), '/newbot') +
            T('নাম ও username দিন (username শেষে bot থাকতে হবে)।', 'Give a name and a username ending in "bot".') + '</div></li>' +
          '<li><div><b>' + T('টোকেন কপি করুন', 'Copy the token') + '</b>' +
            T('BotFather যে টোকেন দেবে সেটা উপরের ঘরে বসান।', 'Paste the token BotFather gives you into the field above.') + '</div></li>' +
          '<li><div><b>' + T('বটকে /start পাঠান', 'Send /start to your bot') + '</b>' + copyRow(T('কমান্ড', 'Command'), '/start') +
            T('নিজের বটের চ্যাট খুলে /start পাঠান, নাহলে বট আপনাকে মেসেজ পাঠাতে পারবে না।',
              'Open your bot chat and send /start, otherwise the bot cannot message you.') + '</div></li>' +
          '<li><div><b>' + T('Chat ID বসিয়ে টেস্ট করুন', 'Add Chat ID and test') + '</b>' +
            T('সেভ করে "টেস্ট মেসেজ পাঠান" চাপুন — টেলিগ্রামে মেসেজ এলে সেটআপ ঠিক আছে।',
              'Save, then tap "Send test message" — if it arrives on Telegram, setup is correct.') + '</div></li></ol></div>',
        { user: true, tab: 'hub' });
      $('v7-tg-save').onclick = function (ev) {
        var body = { botToken: val('v7-tg-token'), chatId: val('v7-tg-chat'), enabled: checked('v7-tg-on') };
        if (!body.chatId) { toast(T('Chat ID দিন', 'Enter your Chat ID'), 1); return; }
        act('/api/v7/telegram/setup', body, ev.currentTarget, function (j, demo) {
          $('v7-tg-msg').innerHTML = '<div class="v7-banner ok"><span class="v7-banner-ic">' + ic('check', 19) +
            '</span><div><b>' + (demo ? T('ডেমো মোডে সেভ দেখানো হয়েছে', 'Shown as saved in demo mode')
              : T('টেলিগ্রাম সেটআপ সেভ হয়েছে', 'Telegram setup saved')) + '</b><p>' +
            (demo ? T('API চালু হলে আসল সেভ হবে।', 'The real save happens once the API is live.')
              : T('এবার টেস্ট মেসেজ পাঠিয়ে দেখুন।', 'Now send a test message to confirm.')) + '</p></div></div>';
          if (!demo) toast(T('সেভ হয়েছে', 'Saved'));
        }, T('ডেমো মোড — API এখনো চালু হয়নি', 'Demo mode — API not live yet'));
      };
      $('v7-tg-test').onclick = function (ev) {
        act('/api/v7/telegram/test', { chatId: val('v7-tg-chat') }, ev.currentTarget, function (j, demo) {
          toast(demo ? T('ডেমো মোড — আসল টেস্ট মেসেজ যায়নি', 'Demo mode — no real test message sent')
            : T('টেস্ট মেসেজ পাঠানো হয়েছে, টেলিগ্রাম দেখুন', 'Test message sent, check Telegram'));
        });
      };
    }).catch(function (e) { if (seq === routeSeq) errCard(e, { user: true, tab: 'hub' }, '#/v7-telegram'); });
  }

  /* ================= daily report: #/v7-report ================= */
  function reportPage() {
    if (!requireLogin()) return;
    var seq = ++routeSeq;
    loading({ user: true, tab: 'hub' });
    apiDemo('/api/v7/overview', {}, demoOverview).then(function (r) {
      if (seq !== routeSeq) return;
      var rp = obj(r.data, 'report');
      var freq = String(pick(rp, ['frequency', 'freq']) || 'daily').toLowerCase();
      var opt = function (v, b, e) {
        return '<option value="' + v + '"' + (freq === v ? ' selected' : '') + '>' + T(b, e) + '</option>';
      };
      shell(head('file-text', T('দৈনিক রিপোর্ট', 'Daily report'),
          T('দিনের মোট বিক্রি, সফল/ব্যর্থ পেমেন্ট আর সেরা মাধ্যমের সারাংশ নির্দিষ্ট সময়ে পান।',
            'Get total sales, successful/failed payments and top method at a set time.'), r.demo) +
        '<div class="v7-card"><h2>' + ic('settings', 19) + T('রিপোর্ট সেটিংস', 'Report settings') + '</h2>' +
          switchRow('v7-rp-on', T('রিপোর্ট চালু রাখুন', 'Keep reports on'), rp.enabled !== false) +
          '<div class="v7-row2">' +
          field('v7-rp-freq', T('কত ঘন ঘন', 'Frequency'),
            '<select id="v7-rp-freq">' + opt('daily', 'প্রতিদিন', 'Daily') +
            opt('weekly', 'প্রতি সপ্তাহে', 'Weekly') + opt('monthly', 'প্রতি মাসে', 'Monthly') + '</select>') +
          field('v7-rp-time', T('পাঠানোর সময় (ঢাকা)', 'Send time (Dhaka)'),
            inp('v7-rp-time', 'type="time" value="' + esc(pick(rp, ['time', 'sendTime']) || '22:00') + '"')) + '</div>' +
          switchRow('v7-rp-email', T('ইমেইলে পাঠান', 'Send by email'), rp.email !== false) +
          switchRow('v7-rp-tg', T('টেলিগ্রামে পাঠান', 'Send by Telegram'), rp.telegram !== false) +
          (pick(rp, ['lastSentAt', 'lastAt']) ? '<div class="v7-kv"><span>' + T('শেষ রিপোর্ট পাঠানো', 'Last report sent') +
            '</span><b>' + esc(fmtWhen(pick(rp, ['lastSentAt', 'lastAt']))) + '</b></div>' : '') +
          '<div class="v7-actions"><button type="button" class="v7-btn" id="v7-rp-save">' + ic('check', 16) +
            T('সেভ করুন', 'Save') + '</button>' +
            '<button type="button" class="v7-btn ghost" id="v7-rp-now">' + ic('send', 16) +
            T('এখনই রিপোর্ট পাঠান', 'Send report now') + '</button></div>' +
          '<div id="v7-rp-msg"></div></div>' +
        '<div class="v7-card"><h2>' + ic('chart', 19) + T('রিপোর্টে যা থাকবে', 'What the report contains') + '</h2>' +
          '<ul class="v7-list">' +
          '<li>' + T('মোট পাওয়া টাকা ও অর্ডারের সংখ্যা', 'Total received amount and order count') + '</li>' +
          '<li>' + T('সফল, অপেক্ষমাণ ও ব্যর্থ পেমেন্টের হিসাব', 'Successful, pending and failed payment counts') + '</li>' +
          '<li>' + T('মাধ্যম অনুযায়ী বিক্রি (বিকাশ/নগদ/রকেট/ব্যাংক)', 'Sales by method (bKash/Nagad/Rocket/bank)') + '</li>' +
          '<li>' + T('আগের দিনের তুলনায় বাড়া-কমা', 'Change versus the previous day') + '</li></ul></div>',
        { user: true, tab: 'hub' });
      var note = function (demo, realB, realE) {
        $('v7-rp-msg').innerHTML = '<div class="v7-banner ' + (demo ? '' : 'ok') + '"><span class="v7-banner-ic">' +
          ic(demo ? 'alert' : 'check', 19) + '</span><div><b>' +
          (demo ? T('ডেমো মোড — API এখনো চালু হয়নি', 'Demo mode — API not live yet') : T(realB, realE)) +
          '</b></div></div>';
      };
      $('v7-rp-save').onclick = function (ev) {
        act('/api/v7/report/settings', {
          enabled: checked('v7-rp-on'), frequency: val('v7-rp-freq'), time: val('v7-rp-time'),
          timezone: 'Asia/Dhaka', email: checked('v7-rp-email'), telegram: checked('v7-rp-tg')
        }, ev.currentTarget, function (j, demo) {
          note(demo, 'রিপোর্ট সেটিংস সেভ হয়েছে', 'Report settings saved');
          if (!demo) toast(T('সেভ হয়েছে', 'Saved'));
        });
      };
      $('v7-rp-now').onclick = function (ev) {
        act('/api/v7/report/send-now', {}, ev.currentTarget, function (j, demo) {
          note(demo, 'রিপোর্ট পাঠানো হয়েছে', 'Report sent');
          if (!demo) toast(T('রিপোর্ট পাঠানো হয়েছে', 'Report sent'));
        });
      };
    }).catch(function (e) { if (seq === routeSeq) errCard(e, { user: true, tab: 'hub' }, '#/v7-report'); });
  }

  /* ================= fraud check: #/v7-fraud ================= */
  function fraudResultHtml(j, demo) {
    var score = Number(pick(j, ['score', 'riskScore', 'risk']) || 0);
    if (score > 0 && score <= 1) score = Math.round(score * 100);
    score = Math.max(0, Math.min(100, Math.round(score)));
    var level = String(pick(j, ['level', 'verdict', 'riskLevel']) || '').toLowerCase();
    var cls = /high|block|danger/.test(level) || score >= 70 ? 'bad'
      : /med|warn|review/.test(level) || score >= 35 ? 'warn' : 'ok';
    var label = cls === 'bad' ? T('উচ্চ ঝুঁকি — সাবধান', 'High risk — be careful')
      : cls === 'warn' ? T('মাঝারি ঝুঁকি — যাচাই করুন', 'Medium risk — verify first')
      : T('কম ঝুঁকি', 'Low risk');
    var reasons = arr(j, ['reasons', 'flags', 'signals', 'notes']);
    var html = '<div class="v7-banner ' + (cls === 'ok' ? 'ok' : cls === 'bad' ? 'bad' : '') +
      '"><span class="v7-banner-ic">' + ic(cls === 'ok' ? 'shield' : 'alert', 19) + '</span><div>' +
      '<b>' + esc(label) + demoTag(demo) + '</b><p>' +
      T('ঝুঁকির স্কোর', 'Risk score') + ': ' + bnNum(score) + '/100' +
      (pick(j, ['summary_bn', 'summary']) ? ' — ' + esc(bn() ? pick(j, ['summary_bn', 'summary']) : pick(j, ['summary', 'summary_bn'])) : '') +
      '</p></div></div>' +
      '<div class="v7-meter" role="img" aria-label="' + esc(T('ঝুঁকির স্কোর', 'Risk score')) + ' ' + score + '/100">' +
      '<i class="' + (cls === 'ok' ? '' : cls) + '" style="width:' + score + '%"></i></div>';
    if (reasons.length) html += '<h3>' + T('যে কারণে এই স্কোর', 'Why this score') + '</h3><ul class="v7-list">' +
      reasons.map(function (x) {
        var t = typeof x === 'string' ? x : (bn() ? pick(x, ['text_bn', 'text', 'reason_bn', 'reason'])
          : pick(x, ['text', 'text_bn', 'reason', 'reason_bn']));
        return t ? '<li>' + esc(t) + '</li>' : '';
      }).join('') + '</ul>';
    if (pick(j, ['seenCount', 'previousPayments']) !== '') html += '<div class="v7-kv"><span>' +
      T('আগে এই নম্বর থেকে পেমেন্ট', 'Previous payments from this number') + '</span><b>' +
      bnNum(pick(j, ['seenCount', 'previousPayments'])) + '</b></div>';
    html += '<p class="v7-muted" style="font-size:13px">' +
      T('এটি একটি সহায়ক সংকেত মাত্র — বড় অর্ডারে নিজে যাচাই করে তারপর পণ্য/সেবা দিন।',
        'This is only a helpful signal — for large orders, verify yourself before delivering.') + '</p>';
    return html;
  }
  function fraudPage() {
    if (!requireLogin()) return;
    var seq = ++routeSeq;
    loading({ user: true, tab: 'hub' });
    apiDemo('/api/v7/overview', {}, demoOverview).then(function (r) {
      if (seq !== routeSeq) return;
      var fr = obj(r.data, 'fraud');
      shell(head('shield', T('ফ্রড চেক', 'Fraud check'),
          T('সন্দেহজনক গ্রাহকের নম্বর বা TrxID বসিয়ে ঝুঁকির স্কোর দেখুন, পণ্য দেওয়ার আগেই।',
            'Enter a suspicious customer number or TrxID and see the risk score before delivering.'), r.demo) +
        ((fr.checksToday != null) ? '<div class="v7-stats">' +
          '<div class="v7-stat"><b>' + bnNum(fr.checksToday) + '</b><span>' + T('আজকের চেক', 'Checks today') + '</span></div>' +
          '<div class="v7-stat warn"><b>' + bnNum(fr.flaggedToday || 0) + '</b><span>' + T('আজ সতর্ক করা', 'Flagged today') + '</span></div></div>' : '') +
        '<div class="v7-card"><h2>' + ic('search', 19) + T('যাচাই করুন', 'Run a check') + '</h2>' +
          '<div class="v7-row2">' +
          field('v7-fr-phone', T('গ্রাহকের মোবাইল নম্বর', 'Customer mobile number'),
            inp('v7-fr-phone', 'type="tel" inputmode="numeric" autocomplete="off" placeholder="01XXXXXXXXX"')) +
          field('v7-fr-trx', 'Transaction ID (TrxID)',
            inp('v7-fr-trx', 'type="text" autocapitalize="characters" autocomplete="off" placeholder="8N7A6D5EX"'),
            T('নম্বর বা TrxID — অন্তত একটি দিন।', 'Number or TrxID — give at least one.')) + '</div>' +
          '<div class="v7-row2">' +
          field('v7-fr-amount', T('পরিমাণ (টাকা, ঐচ্ছিক)', 'Amount (taka, optional)'),
            inp('v7-fr-amount', 'type="number" min="0" step="any" inputmode="decimal" placeholder="500"')) +
          field('v7-fr-method', T('মাধ্যম (ঐচ্ছিক)', 'Method (optional)'),
            '<select id="v7-fr-method"><option value="">' + T('সব মাধ্যম', 'Any method') + '</option>' +
            ['bKash', 'Nagad', 'Rocket', 'Upay', 'Bank'].map(function (m) {
              return '<option value="' + m.toLowerCase() + '">' + m + '</option>';
            }).join('') + '</select>') + '</div>' +
          '<button type="button" class="v7-btn big" id="v7-fr-go">' + ic('shield', 17) +
            T('ঝুঁকি যাচাই করুন', 'Check risk') + '</button>' +
          '<div id="v7-fr-out" style="margin-top:14px"></div></div>',
        { user: true, tab: 'hub' });
      $('v7-fr-go').onclick = function (ev) {
        var body = { phone: val('v7-fr-phone'), trx: val('v7-fr-trx'),
          amount: val('v7-fr-amount') ? Number(val('v7-fr-amount')) : undefined,
          method: val('v7-fr-method') || undefined };
        if (!body.phone && !body.trx) { toast(T('নম্বর বা TrxID দিন', 'Enter a number or TrxID'), 1); return; }
        var demoResult = function () {
          return { score: 18, level: 'low',
            summary_bn: 'ডেমো ফলাফল — আসল যাচাই API চালু হলে হবে।',
            summary: 'Demo result — real checks run once the API is live.',
            reasons: [T('ডেমো: এই নম্বরে আগে সফল পেমেন্ট দেখা গেছে', 'Demo: this number has paid successfully before'),
              T('ডেমো: একই TrxID আগে ব্যবহার হয়নি', 'Demo: this TrxID has not been used before')],
            seenCount: 3 };
        };
        var done = busy(ev.currentTarget, T('যাচাই হচ্ছে…', 'Checking…'));
        api('/api/v7/fraud/check', { body: body }).then(function (j) {
          done(); $('v7-fr-out').innerHTML = fraudResultHtml(obj(j, 'result'), false);
        }, function (e) {
          done();
          if (e.status === 404 || e.status === 0) $('v7-fr-out').innerHTML = fraudResultHtml(demoResult(), true);
          else toast(e.message, 1);
        });
      };
    }).catch(function (e) { if (seq === routeSeq) errCard(e, { user: true, tab: 'hub' }, '#/v7-fraud'); });
  }

  /* ================= countdown offers: #/v7-countdown ================= */
  function offerLine(o) {
    var disc = pick(o, ['discountPercent', 'percent']) !== ''
      ? bnNum(pick(o, ['discountPercent', 'percent'])) + '% ' + T('ছাড়', 'off')
      : pick(o, ['discountAmount', 'amount']) !== '' ? tk(pick(o, ['discountAmount', 'amount'])) + ' ' + T('ছাড়', 'off') : '';
    var exp = pick(o, ['expiresAt', 'expiry', 'endsAt']);
    var live = exp && new Date(exp).getTime() > Date.now() && o.active !== false;
    return '<div class="v7-pay"><span class="v7-dot ' + (live ? 'ok' : 'bad') + '"></span>' +
      '<span class="meta"><b>' + esc(pick(o, ['title', 'name']) || T('অফার', 'Offer')) + '</b> ' +
      badge(live ? T('চলমান', 'Live') : T('শেষ', 'Ended'), live ? 'ok' : 'bad') +
      '<small>Ref: ' + esc(pick(o, ['ref', 'paymentRef', 'id'])) +
      (disc ? ' · ' + esc(disc) : '') + (exp ? ' · ' + T('শেষ', 'Ends') + ' ' + esc(fmtWhen(exp)) : '') +
      '</small></span>' +
      (pick(o, ['ref', 'paymentRef']) ? copyBtn(pubUrl('#/c/' + encodeURIComponent(pick(o, ['ref', 'paymentRef']))),
        T('লিংক', 'Link')) : '') + '</div>';
  }
  function countdownPage() {
    if (!requireLogin()) return;
    var seq = ++routeSeq;
    loading({ user: true, tab: 'hub' });
    apiDemo('/api/v7/overview', {}, demoOverview).then(function (r) {
      if (seq !== routeSeq) return;
      var offers = arr(r.data, ['offers', 'countdownOffers']);
      if (!offers.length) offers = arr(obj(r.data, 'countdown'), ['offers', 'items']);
      shell(head('clock', T('কাউন্টডাউন অফার', 'Countdown offers'),
          T('একটি পেমেন্ট লিংকে সময়-বাঁধা ছাড় দিন — গ্রাহক চেকআউটে লাইভ টাইমার দেখবেন, সময় শেষ হলে অফার বন্ধ।',
            'Add a time-boxed discount to a payment link — customers see a live timer at checkout and the offer ends on time.'), r.demo) +
        '<div class="v7-card"><h2>' + ic('plus', 19) + T('নতুন অফার বানান', 'Create an offer') + '</h2>' +
          field('v7-cd-ref', T('পেমেন্ট লিংকের Ref', 'Payment link Ref'),
            inp('v7-cd-ref', 'type="text" autocomplete="off" placeholder="KP8X21"'),
            T('ড্যাশবোর্ডের পেমেন্ট তালিকা থেকে Ref কপি করে বসান।', 'Copy the Ref from your dashboard payment list.')) +
          field('v7-cd-title', T('অফারের নাম', 'Offer title'),
            inp('v7-cd-title', 'type="text" autocomplete="off" placeholder="' + esc(T('ঈদ অফার', 'Eid offer')) + '"')) +
          '<div class="v7-row2">' +
          field('v7-cd-percent', T('ছাড় (%)', 'Discount (%)'),
            inp('v7-cd-percent', 'type="number" min="0" max="100" step="any" inputmode="decimal" placeholder="10"'),
            T('শতাংশ অথবা টাকার পরিমাণ — একটি দিন।', 'Percent or taka amount — give one.')) +
          field('v7-cd-amount', T('ছাড় (টাকা)', 'Discount (taka)'),
            inp('v7-cd-amount', 'type="number" min="0" step="any" inputmode="decimal" placeholder="50"')) + '</div>' +
          '<div class="v7-row2">' +
          field('v7-cd-minutes', T('কত মিনিট চলবে', 'Duration (minutes)'),
            inp('v7-cd-minutes', 'type="number" min="1" step="1" inputmode="numeric" placeholder="120"')) +
          field('v7-cd-until', T('অথবা শেষ হওয়ার সময়', 'Or end date/time'),
            inp('v7-cd-until', 'type="datetime-local"')) + '</div>' +
          '<button type="button" class="v7-btn big" id="v7-cd-go">' + ic('clock', 17) +
            T('অফার চালু করুন', 'Start offer') + '</button>' +
          '<div id="v7-cd-out" style="margin-top:12px"></div></div>' +
        '<div class="v7-card"><h2>' + ic('list', 19) + T('আপনার অফার', 'Your offers') + demoTag(r.demo) + '</h2>' +
          (offers.length ? offers.map(offerLine).join('')
            : '<p class="v7-muted">' + T('এখনো কোনো অফার নেই। উপরে প্রথম অফারটি বানান।',
                'No offers yet. Create your first one above.') + '</p>') + '</div>',
        { user: true, tab: 'hub' });
      $('v7-cd-go').onclick = function (ev) {
        var ref = val('v7-cd-ref');
        if (!ref) { toast(T('পেমেন্ট Ref দিন', 'Enter the payment Ref'), 1); return; }
        var pct = val('v7-cd-percent'), amt = val('v7-cd-amount');
        if (!pct && !amt) { toast(T('ছাড়ের পরিমাণ দিন', 'Enter a discount'), 1); return; }
        var mins = val('v7-cd-minutes'), until = val('v7-cd-until');
        var expiresAt = until ? new Date(until).toISOString()
          : new Date(Date.now() + (Number(mins) || 120) * 60000).toISOString();
        var body = { ref: ref, title: val('v7-cd-title') || undefined,
          discountPercent: pct ? Number(pct) : undefined,
          discountAmount: amt ? Number(amt) : undefined,
          minutes: mins ? Number(mins) : undefined, expiresAt: expiresAt };
        act('/api/v7/countdown', body, ev.currentTarget, function (j, demo) {
          var link = pick(j, ['checkoutUrl', 'url', 'link']) || pubUrl('#/c/' + encodeURIComponent(ref));
          $('v7-cd-out').innerHTML = '<div class="v7-banner ok"><span class="v7-banner-ic">' + ic('check', 19) +
            '</span><div><b>' + (demo ? T('ডেমো মোডে অফার দেখানো হয়েছে', 'Offer shown in demo mode')
              : T('অফার চালু হয়েছে', 'Offer is live')) + '</b><p>' +
            T('শেষ হবে', 'Ends') + ' ' + esc(fmtWhen(pick(j, ['expiresAt']) || expiresAt)) +
            '. ' + T('লিংকটি গ্রাহককে পাঠান — চেকআউটে টাইমার দেখাবে।', 'Send the link to your customer — the timer shows at checkout.') +
            '</p></div></div>' + copyRow(T('চেকআউট লিংক', 'Checkout link'), link);
          if (!demo) toast(T('অফার চালু হয়েছে', 'Offer is live'));
        }, T('ডেমো মোড — API এখনো চালু হয়নি', 'Demo mode — API not live yet'));
      };
    }).catch(function (e) { if (seq === routeSeq) errCard(e, { user: true, tab: 'hub' }, '#/v7-countdown'); });
  }

  /* ================= leaderboard + reward: #/v7-leaderboard ================= */
  function leaderboardPage() {
    if (!requireLogin()) return;
    var seq = ++routeSeq;
    loading({ user: true, tab: 'hub' });
    apiDemo('/api/v7/leaderboard', {}, demoLeaderboard).then(function (r) {
      if (seq !== routeSeq) return;
      var d = r.data || {};
      var rows = arr(d, ['rows', 'leaderboard', 'merchants', 'items']);
      var reward = obj(d, 'reward');
      var claimable = reward.claimable === true || reward.canClaim === true;
      var claimed = reward.claimed === true || String(reward.status || '').toLowerCase() === 'claimed';
      shell(head('trend', T('মার্চেন্ট লিডারবোর্ড', 'Merchant leaderboard'),
          T('এই সময়ে সবচেয়ে বেশি পেমেন্ট পাওয়া মার্চেন্টরা — আপনার অবস্থানও এখানে।',
            'Merchants with the most payments this period — including your rank.'), r.demo) +
        '<div class="v7-stats">' +
        '<div class="v7-stat"><b>' + (pick(d, ['myRank', 'rank']) ? '#' + bnNum(pick(d, ['myRank', 'rank'])) : '—') +
          '</b><span>' + T('আপনার অবস্থান', 'Your rank') + '</span></div>' +
        '<div class="v7-stat"><b>' + tk(pick(d, ['myVolume', 'volume'])) + '</b><span>' +
          T('আপনার মোট পেমেন্ট', 'Your total volume') + '</span></div>' +
        (pick(d, ['period']) ? '<div class="v7-stat"><b>' + esc(pick(d, ['period'])) + '</b><span>' +
          T('সময়কাল', 'Period') + '</span></div>' : '') + '</div>' +
        '<div class="v7-card"><h2>' + ic('star', 19) + T('সেরা মার্চেন্ট', 'Top merchants') + demoTag(r.demo) + '</h2>' +
          (rows.length ? '<div class="v7-tablewrap"><table class="v7-table"><thead><tr>' +
            '<th>' + T('অবস্থান', 'Rank') + '</th><th>' + T('মার্চেন্ট', 'Merchant') + '</th>' +
            '<th>' + T('মোট পেমেন্ট', 'Volume') + '</th><th>' + T('অর্ডার', 'Orders') + '</th></tr></thead><tbody>' +
            rows.map(function (x, i) {
              var rank = Number(pick(x, ['rank', 'position']) || i + 1);
              var me = x.me === true || x.isMe === true;
              return '<tr' + (me ? ' class="me"' : '') + '><td><span class="v7-rank' +
                (rank <= 3 ? ' r' + rank : '') + '">' + bnNum(rank) + '</span></td>' +
                '<td>' + esc(pick(x, ['name', 'merchant', 'businessName']) || '—') +
                (me ? ' ' + badge(T('আপনি', 'You'), 'ok') : '') + '</td>' +
                '<td>' + tk(pick(x, ['volume', 'amount', 'total'])) + '</td>' +
                '<td>' + bnNum(pick(x, ['count', 'orders']) || 0) + '</td></tr>';
            }).join('') + '</tbody></table></div>'
            : '<p class="v7-muted">' + T('এখনো লিডারবোর্ডে কেউ নেই।', 'Nobody on the leaderboard yet.') + '</p>') + '</div>' +
        (Object.keys(reward).length ? '<div class="v7-card"><h2>' + ic('gift', 19) +
          T('আপনার রিওয়ার্ড', 'Your reward') + demoTag(r.demo) + '</h2>' +
          '<div class="v7-kv"><span>' + esc(pick(reward, ['title', 'name']) || T('রিওয়ার্ড', 'Reward')) + '</span><b>' +
            (pick(reward, ['amount']) !== '' ? tk(reward.amount) : esc(pick(reward, ['label', 'description']))) + '</b></div>' +
          (pick(reward, ['expiresAt']) ? '<div class="v7-kv"><span>' + T('দাবির শেষ সময়', 'Claim by') +
            '</span><b>' + esc(fmtWhen(reward.expiresAt)) + '</b></div>' : '') +
          '<div class="v7-actions">' +
          (claimed ? badge(T('দাবি করা হয়েছে', 'Claimed'), 'ok')
            : '<button type="button" class="v7-btn" id="v7-rw-claim"' + (claimable ? '' : ' disabled') + '>' +
              ic('gift', 16) + T('রিওয়ার্ড দাবি করুন', 'Claim reward') + '</button>' +
              (claimable ? '' : '<span class="v7-muted" style="font-size:13px">' +
                T('এখনো দাবি করার মতো রিওয়ার্ড নেই — আরও পেমেন্ট পেলে আনলক হবে।',
                  'No claimable reward yet — it unlocks as you receive more payments.') + '</span>')) +
          '</div><div id="v7-rw-msg"></div></div>' : ''),
        { user: true, tab: 'hub' });
      var btn = $('v7-rw-claim');
      if (btn) btn.onclick = function (ev) {
        act('/api/v7/reward/claim', { rewardId: pick(reward, ['id', 'rewardId']) || undefined },
          ev.currentTarget, function (j, demo) {
            $('v7-rw-msg').innerHTML = '<div class="v7-banner ok"><span class="v7-banner-ic">' + ic('gift', 19) +
              '</span><div><b>' + (demo ? T('ডেমো মোডে দাবি দেখানো হয়েছে', 'Claim shown in demo mode')
                : T('রিওয়ার্ড দাবি হয়েছে', 'Reward claimed')) + '</b><p>' +
              (demo ? T('API চালু হলে আসল দাবি হবে।', 'The real claim happens once the API is live.')
                : esc(pick(j, ['message_bn', 'message']) || T('ব্যালান্সে যোগ হলে জানিয়ে দেওয়া হবে।', 'You will be notified when it lands in your balance.'))) +
              '</p></div></div>';
            ev.currentTarget.disabled = true;
          }, T('ডেমো মোড — API এখনো চালু হয়নি', 'Demo mode — API not live yet'));
      };
    }).catch(function (e) { if (seq === routeSeq) errCard(e, { user: true, tab: 'hub' }, '#/v7-leaderboard'); });
  }

  /* ================= Bangla guide: #/v7-guide ================= */
  var GUIDE_STEPS = [
    ['অ্যাকাউন্ট খুলুন ও লগইন করুন', 'Create your account and log in',
     'রেজিস্টার করে ইমেইল/মোবাইল দিয়ে লগইন করুন। পাসওয়ার্ড কারো সাথে শেয়ার করবেন না।',
     'Register and log in with your email/mobile. Never share your password.'],
    ['পেমেন্ট মাধ্যম সেট করুন', 'Set up payment methods',
     'ড্যাশবোর্ডের Payment Method অংশে আপনার বিকাশ/নগদ/রকেট নম্বর যোগ করুন, কোনটি চালু থাকবে তা বাছুন। চেকআউটে শুধু চালু ও সেট করা মাধ্যমই দেখাবে।',
     'Add your bKash/Nagad/Rocket numbers under Payment Method and choose which are on. Checkout only shows enabled, configured methods.'],
    ['ফোনে SMS অ্যাপ বসান', 'Install the SMS app on your phone',
     'যে ফোনে পেমেন্টের SMS আসে সেই ফোনে Kryo Pay অ্যাপ ইনস্টল করে লগইন করুন, SMS পারমিশন দিন, ব্যাটারি Unrestricted করুন এবং Resume চাপুন।',
     'Install the Kryo Pay app on the phone that receives payment SMS, log in, allow SMS permission, set battery to Unrestricted and tap Resume.'],
    ['টেস্ট পেমেন্ট করে দেখুন', 'Make a test payment',
     'নিজে একটি ছোট পেমেন্ট লিংক বানিয়ে অন্য নম্বর থেকে টাকা পাঠান। SMS মিললে অটো যাচাই হয়ে "পেমেন্ট নিশ্চিত" দেখাবে।',
     'Create a small payment link and pay from another number. When the SMS matches, auto-verification shows "Payment confirmed".'],
    ['ওয়েবসাইটে যোগ করুন', 'Add it to your website',
     'পেমেন্ট লিংক কপি করে গ্রাহককে পাঠান, অথবা API/Webhook দিয়ে নিজের ওয়েবসাইটের চেকআউটে যোগ করুন (ডকুমেন্টেশন দেখুন)।',
     'Copy a payment link for customers, or integrate the API/Webhook into your website checkout (see the docs).'],
    ['অ্যালার্ট ও রিপোর্ট চালু করুন', 'Turn on alerts and reports',
     'v7 থেকে টেলিগ্রাম অ্যালার্ট ও দৈনিক রিপোর্ট চালু করুন, যাতে প্রতিটি পেমেন্টের খবর সঙ্গে সঙ্গে পান।',
     'Enable Telegram alerts and the daily report from v7 so every payment reaches you instantly.'],
    ['সমস্যা হলে SMS Sync Doctor দেখুন', 'If stuck, open SMS Sync Doctor',
     'পেমেন্ট না মিললে v7 হাবের SMS Sync Doctor অংশে ফোন অনলাইন/paused কিনা, শেষ SMS কখন এসেছে — সব দেখতে পাবেন।',
     'If a payment does not match, the SMS Sync Doctor on the v7 hub shows whether the phone is online/paused and when the last SMS arrived.']
  ];
  function guidePage() {
    var seq = ++routeSeq;
    var logged = !!localStorage.getItem('tok');
    loading(logged ? { user: true, tab: 'hub' } : {});
    var get = logged ? apiDemo('/api/v7/overview', {}, demoOverview)
      : Promise.resolve({ data: demoOverview(), demo: true });
    get.then(function (r) {
      if (seq !== routeSeq) return;
      var videos = arr(r.data, ['tutorialVideos', 'videos', 'tutorials']);
      var vidHtml = videos.length
        ? '<div class="v7-videos">' + videos.map(function (v) {
            var url = pick(v, ['url', 'link', 'href', 'youtubeUrl']);
            var thumb = pick(v, ['thumbnail', 'thumb', 'image', 'poster']);
            var title = bn() ? pick(v, ['title_bn', 'title']) : pick(v, ['title', 'title_bn']);
            var desc = bn() ? pick(v, ['description_bn', 'description']) : pick(v, ['description', 'description_bn']);
            var inner = '<span class="v7-video-thumb">' +
              (thumb ? '<img src="' + esc(thumb) + '" alt="" loading="lazy">' : '') +
              '<span class="v7-play">' + ic('arrow', 22) + '</span></span>' +
              '<span class="v7-video-body"><b>' + esc(title || T('ভিডিও টিউটোরিয়াল', 'Video tutorial')) + '</b>' +
              (desc ? '<span>' + esc(desc) + '</span>' : '') +
              (pick(v, ['duration']) ? '<span>' + ic('clock', 13) + ' ' + esc(v.duration) + '</span>' : '') + '</span>';
            return url ? '<a class="v7-video" href="' + esc(url) + '" target="_blank" rel="noopener">' + inner + '</a>'
              : '<div class="v7-video">' + inner + '</div>';
          }).join('') + '</div>'
        : '<div class="v7-videos">' + [
            [T('শুরু থেকে সেটআপ', 'Setup from scratch'), T('অ্যাকাউন্ট থেকে প্রথম পেমেন্ট পর্যন্ত পুরো পথ।', 'From account to first payment, end to end.')],
            [T('SMS অ্যাপ বসানো', 'Installing the SMS app'), T('পারমিশন, ব্যাটারি সেটিং ও Resume — ধাপে ধাপে।', 'Permissions, battery setting and Resume, step by step.')],
            [T('ওয়েবসাইটে যোগ করা', 'Adding to your website'), T('পেমেন্ট লিংক, API ও Webhook পরিচিতি।', 'Payment links, API and Webhook basics.')]]
            .map(function (v) {
              return '<div class="v7-video"><span class="v7-video-thumb"><span class="v7-play">' +
                ic('arrow', 22) + '</span></span><span class="v7-video-body"><b>' + esc(v[0]) + '</b>' +
                '<span>' + esc(v[1]) + '</span><span>' + badge(T('শীঘ্রই আসছে', 'Coming soon'), 'warn') +
                '</span></span></div>';
            }).join('') + '</div>';
      shell(head('book', T('বাংলা গাইড — শুরু করুন এখান থেকে', 'Bangla guide — start here'),
          T('সাতটি সহজ ধাপে Kryo Pay চালু করুন। কোথাও আটকালে SMS Sync Doctor আর সাপোর্ট আছে।',
            'Get Kryo Pay running in seven easy steps. If you get stuck, SMS Sync Doctor and support are there.'),
          logged ? r.demo : false) +
        '<div class="v7-card"><h2>' + ic('list', 19) + T('ধাপে ধাপে সেটআপ', 'Step-by-step setup') + '</h2>' +
          '<ol class="v7-steps">' + GUIDE_STEPS.map(function (s) {
            return '<li><div><b>' + esc(T(s[0], s[1])) + '</b>' + esc(T(s[2], s[3])) + '</div></li>';
          }).join('') + '</ol>' +
          '<div class="v7-actions">' +
          (logged ? '<a class="v7-btn" href="/users/dashboard">' + ic('home', 16) + T('ড্যাশবোর্ডে যান', 'Go to dashboard') + '</a>' +
                    '<a class="v7-btn ghost" href="/users/v7">' + ic('zap', 16) + T('v7 হাব', 'v7 hub') + '</a>'
                  : '<a class="v7-btn" href="/users/register">' + ic('user', 16) + T('রেজিস্টার করুন', 'Register') + '</a>' +
                    '<a class="v7-btn ghost" href="/users/login">' + ic('key', 16) + T('লগইন করুন', 'Log in') + '</a>') +
          '</div></div>' +
        '<div class="v7-card"><h2>' + ic('image', 19) + T('ভিডিও টিউটোরিয়াল', 'Video tutorials') + '</h2>' +
          vidHtml + '</div>' +
        '<div class="v7-card"><h2>' + ic('message', 19) + T('চেকআউটে বাংলা ভয়েস নির্দেশনা', 'Bangla voice instructions at checkout') + '</h2>' +
          '<p class="v7-muted" style="margin:0">' +
          T('গ্রাহক চেকআউট পেজে "বাংলায় শুনুন" বোতাম চাপলেই পরিমাণ, মাধ্যম ও ধাপগুলো বাংলায় শুনতে পাবেন — যারা পড়তে অসুবিধা বোধ করেন তাদের জন্য। আলাদা করে কিছু চালু করতে হবে না, সব চেকআউট লিংকেই এটি আছে।',
            'Customers tap "Listen in Bangla" at checkout to hear the amount, method and steps in Bangla — helpful for anyone who finds reading hard. Nothing to enable; it is on every checkout link.') +
          '</p></div>',
        logged ? { user: true, tab: 'hub' } : {});
    }).catch(function (e) {
      if (seq === routeSeq) errCard(e, logged ? { user: true, tab: 'hub' } : {}, '#/v7-guide');
    });
  }

  /* ================= public status: #/status-v7 ================= */
  function statusPage() {
    var seq = ++routeSeq;
    var logged = !!localStorage.getItem('tok');
    loading(logged ? { user: true, tab: 'status' } : {});
    apiDemo('/api/v7-public/status', { public: true }, demoStatus).then(function (r) {
      if (seq !== routeSeq) return;
      var d = r.data || {};
      var services = arr(d, ['services', 'components', 'checks']);
      var incidents = arr(d, ['incidents', 'updates']);
      var overall = String(pick(d, ['overall', 'status']) || '').toLowerCase();
      var bad = services.some(function (s) { return /down|outage|major/.test(String(s.status || '').toLowerCase()); }) ||
        /down|outage/.test(overall);
      var warn = !bad && (services.some(function (s) { return /degraded|slow|partial|maintenance|offline|unknown|down/.test(String(s.status || '').toLowerCase()); }) ||
        /degraded|partial|maintenance/.test(overall));
      var svcBadge = function (s) {
        var v = String(s || '').toLowerCase();
        if (/operational|up|ok|online/.test(v)) return badge(T('চালু আছে', 'Operational'), 'ok');
        if (/degraded|slow|partial/.test(v)) return badge(T('ধীর চলছে', 'Degraded'), 'warn');
        if (/maintenance/.test(v)) return badge(T('রক্ষণাবেক্ষণ', 'Maintenance'), 'warn');
        if (/down|outage|offline/.test(v)) return badge(T('বন্ধ আছে', 'Down'), 'bad');
        return badge(s || '—', '');
      };
      shell(head('activity', T('সিস্টেম স্ট্যাটাস', 'System status'),
          T('Kryo Pay-এর সব সার্ভিস এখন কেমন চলছে — সবার জন্য খোলা পেজ।',
            'How every Kryo Pay service is running right now — a public page.'), r.demo) +
        '<div class="v7-banner ' + (bad ? 'bad' : warn ? '' : 'ok') + '"><span class="v7-banner-ic">' +
          ic(bad || warn ? 'alert' : 'check', 19) + '</span><div><b>' +
          (r.demo ? T('ডেমো স্ট্যাটাস — আসল সার্ভিসের অবস্থা নয়', 'Demo status — not the real service state')
            : bad ? T('কিছু সার্ভিস বন্ধ আছে', 'Some services are down')
            : warn ? T('কিছু সার্ভিস ধীর চলছে', 'Some services are degraded')
            : T('মূল সার্ভিস চালু আছে', 'Core services operational')) + '</b><p>' +
          T('শেষ আপডেট', 'Last updated') + ': ' + esc(fmtWhen(pick(d, ['updatedAt', 'at']) || new Date().toISOString())) +
          (pick(d, ['version']) ? ' · ' + T('সংস্করণ', 'Version') + ' ' + esc(d.version) : '') +
          '</p></div></div>' +
        '<div class="v7-card"><h2>' + ic('layers', 19) + T('সার্ভিসসমূহ', 'Services') + demoTag(r.demo) +
          ' <span style="margin-left:auto"><button type="button" class="v7-btn ghost small" id="v7-st-refresh">' +
          ic('refresh', 14) + T('আবার দেখুন', 'Refresh') + '</button></span></h2>' +
          (services.length ? services.map(function (s) {
            var name = bn() ? pick(s, ['name_bn', 'name']) : pick(s, ['name', 'name_bn']);
            var meta = [];
            if (pick(s, ['latencyMs', 'latency']) !== '') meta.push(bnNum(pick(s, ['latencyMs', 'latency'])) + ' ms');
            if (pick(s, ['uptime']) !== '') meta.push(T('আপটাইম', 'Uptime') + ' ' + bnNum(s.uptime) + '%');
            var dotCls = /operational|up|ok|online/.test(String(s.status || '').toLowerCase()) ? 'ok'
              : /down|outage|offline/.test(String(s.status || '').toLowerCase()) ? 'bad' : 'warn';
            return '<div class="v7-pay"><span class="v7-dot ' + dotCls + '"></span>' +
              '<span class="meta"><b>' + esc(name || '—') + '</b>' +
              (meta.length ? '<small>' + esc(meta.join(' · ')) + '</small>' : '') + '</span>' +
              svcBadge(s.status) + '</div>';
          }).join('') : '<p class="v7-muted">' + T('সার্ভিসের তথ্য এখন পাওয়া যাচ্ছে না।', 'Service data is unavailable right now.') + '</p>') +
          '</div>' +
        '<div class="v7-card"><h2>' + ic('bell', 19) + T('ঘটনা ও আপডেট', 'Incidents and updates') + '</h2>' +
          (incidents.length ? incidents.map(function (x) {
            var title = bn() ? pick(x, ['title_bn', 'title']) : pick(x, ['title', 'title_bn']);
            var note = bn() ? pick(x, ['note_bn', 'note', 'message_bn', 'message'])
              : pick(x, ['note', 'note_bn', 'message', 'message_bn']);
            return '<div class="v7-pay"><span class="meta"><b>' + esc(title || '—') + '</b>' +
              (note ? '<small>' + esc(note) + '</small>' : '') +
              '<small>' + esc(fmtWhen(pick(x, ['at', 'createdAt', 'time']))) + '</small></span>' +
              badge(pick(x, ['status']) || '', /resolved|fixed/.test(String(x.status || '').toLowerCase()) ? 'ok' : 'warn') + '</div>';
          }).join('') : '<p class="v7-muted">' + T('সাম্প্রতিক কোনো ঘটনা নেই।', 'No recent incidents.') + '</p>') +
          '<p class="v7-muted" style="font-size:13px;margin:12px 0 0">' +
          T('পুরোনো স্ট্যাটাস পেজটিও আছে:', 'The previous status page is still here:') +
          ' <a href="/status">#/status</a></p></div>',
        logged ? { user: true, tab: 'status' } : {});
      var rb = $('v7-st-refresh');
      if (rb) rb.onclick = function () { statusPage(); };
    }).catch(function (e) {
      if (seq === routeSeq) errCard(e, logged ? { user: true, tab: 'status' } : {}, '#/status-v7');
    });
  }

  /* ================= admin live map: #/admin-map ================= */
  /* Stylised Bangladesh outline + division anchor points (viewBox 0 0 400 460). */
  var BD_PATH = 'M118 38 L168 22 L205 44 L238 30 L272 52 L300 44 L322 78 L348 92 L338 128 ' +
    'L356 158 L330 186 L344 222 L318 252 L330 292 L300 330 L286 372 L248 398 L214 382 ' +
    'L178 404 L146 378 L112 388 L88 352 L58 330 L66 292 L40 262 L58 224 L38 192 L64 158 ' +
    'L52 118 L84 92 L92 58 Z';
  var DIV_POS = {
    rangpur: [128, 84], rajshahi: [104, 196], mymensingh: [196, 128], sylhet: [302, 128],
    dhaka: [204, 222], khulna: [118, 322], barishal: [216, 330], chattogram: [312, 268]
  };
  var DIV_NAME = {
    rangpur: ['রংপুর', 'Rangpur'], rajshahi: ['রাজশাহী', 'Rajshahi'],
    mymensingh: ['ময়মনসিংহ', 'Mymensingh'], sylhet: ['সিলেট', 'Sylhet'],
    dhaka: ['ঢাকা', 'Dhaka'], khulna: ['খুলনা', 'Khulna'],
    barishal: ['বরিশাল', 'Barishal'], chattogram: ['চট্টগ্রাম', 'Chattogram']
  };
  function mapSvg(divisions) {
    var max = divisions.reduce(function (m, d) { return Math.max(m, Number(d.amount || 0)); }, 0) || 1;
    var dots = divisions.map(function (d) {
      var key = String(pick(d, ['key', 'id', 'division']) || '').toLowerCase();
      var pos = DIV_POS[key];
      if (!pos && d.x != null && d.y != null) pos = [Number(d.x), Number(d.y)];
      if (!pos) return '';
      var amt = Number(d.amount || 0);
      var rad = 7 + Math.sqrt(amt / max) * 26;
      var name = pick(d, ['name']) || (DIV_NAME[key] ? T(DIV_NAME[key][0], DIV_NAME[key][1]) : key);
      return '<g><title>' + esc(name) + ' — ' + tk(amt) + ' (' + bnNum(d.count || 0) + ')</title>' +
        '<circle class="div-dot" cx="' + pos[0] + '" cy="' + pos[1] + '" r="' + rad.toFixed(1) + '"/>' +
        '<circle class="div-core" cx="' + pos[0] + '" cy="' + pos[1] + '" r="3.2"/>' +
        '<text x="' + pos[0] + '" y="' + (pos[1] - rad - 5) + '" text-anchor="middle">' + esc(name) + '</text>' +
        '<text x="' + pos[0] + '" y="' + (pos[1] + rad + 14) + '" text-anchor="middle">' + tk(amt) + '</text></g>';
    }).join('');
    return '<svg class="v7-map" viewBox="0 0 400 460" role="img" aria-label="' +
      esc(T('বাংলাদেশের বিভাগ অনুযায়ী পেমেন্টের ম্যাপ', 'Map of payments by Bangladesh division')) + '">' +
      '<path class="land" d="' + BD_PATH + '"/>' + dots + '</svg>';
  }
  function adminMapPage() {
    if (!localStorage.getItem('atok')) { KP_LOC.hash = '#/admin'; return; }
    var seq = ++routeSeq;
    loading({ admin: true, tab: 'map' });
    var render = function (first) {
      apiDemo('/api/v7-admin/map', { admin: true }, demoMap).then(function (r) {
        if (seq !== routeSeq) return;
        var d = r.data || {};
        var divisions = arr(d, ['divisions', 'regions', 'byDivision']);
        var recent = arr(d, ['recent', 'payments', 'recentPayments']);
        var totalAmt = pick(d, ['totalAmount', 'total']) !== '' ? d.totalAmount
          : divisions.reduce(function (s, x) { return s + Number(x.amount || 0); }, 0);
        var totalCnt = pick(d, ['totalCount', 'count']) !== '' ? d.totalCount
          : divisions.reduce(function (s, x) { return s + Number(x.count || 0); }, 0);
        shell(head('pin', T('অ্যাডমিন লাইভ ম্যাপ', 'Admin live map'),
            T('বিভাগ অনুযায়ী পেমেন্ট — বৃত্ত যত বড়, টাকার পরিমাণ তত বেশি। প্রতি ১৫ সেকেন্ডে নিজে আপডেট হয়।',
              'Payments by division — bigger circle, bigger amount. Refreshes itself every 15 seconds.'), r.demo) +
          '<div class="v7-stats">' +
          '<div class="v7-stat"><b>' + tk(totalAmt) + '</b><span>' + T('মোট পেমেন্ট', 'Total volume') + '</span></div>' +
          '<div class="v7-stat"><b>' + bnNum(totalCnt || 0) + '</b><span>' + T('মোট অর্ডার', 'Total orders') + '</span></div>' +
          '<div class="v7-stat"><b>' + esc(ago(pick(d, ['updatedAt', 'at']) || new Date().toISOString())) + '</b><span>' +
            T('শেষ আপডেট', 'Last updated') + '</span></div></div>' +
          '<div class="v7-mapgrid">' +
          '<section class="v7-card"><h2>' + ic('pin', 19) + T('বাংলাদেশ — বিভাগ অনুযায়ী', 'Bangladesh by division') + demoTag(r.demo) + '</h2>' +
            mapSvg(divisions) +
            '<div class="v7-tablewrap"><table class="v7-table"><thead><tr><th>' + T('বিভাগ', 'Division') +
            '</th><th>' + T('পরিমাণ', 'Amount') + '</th><th>' + T('অর্ডার', 'Orders') + '</th></tr></thead><tbody>' +
            divisions.slice().sort(function (a, b) { return Number(b.amount || 0) - Number(a.amount || 0); })
              .map(function (x) {
                var key = String(pick(x, ['key', 'id', 'division']) || '').toLowerCase();
                var name = pick(x, ['name']) || (DIV_NAME[key] ? T(DIV_NAME[key][0], DIV_NAME[key][1]) : key || '—');
                return '<tr><td>' + esc(name) + '</td><td>' + tk(x.amount) + '</td><td>' + bnNum(x.count || 0) + '</td></tr>';
              }).join('') + '</tbody></table></div></section>' +
          '<section class="v7-card"><h2>' + ic('activity', 19) + T('সাম্প্রতিক পেমেন্ট', 'Recent payments') +
            ' <span style="margin-left:auto"><button type="button" class="v7-btn ghost small" id="v7-map-refresh">' +
            ic('refresh', 14) + T('এখনই আপডেট', 'Refresh now') + '</button></span></h2>' +
            (recent.length ? recent.map(function (p) {
              var st = String(pick(p, ['status']) || '').toLowerCase();
              return '<div class="v7-pay"><span class="amt">' + tk(pick(p, ['amount'])) + '</span>' +
                '<span class="meta"><b>' + esc(pick(p, ['merchant', 'merchantName', 'name']) || pick(p, ['ref']) || '—') + '</b>' +
                '<small>' + esc([pick(p, ['method']), pick(p, ['division', 'region']), pick(p, ['ref'])]
                  .filter(Boolean).join(' · ')) + ' · ' + esc(ago(pick(p, ['at', 'createdAt', 'time']))) + '</small></span>' +
                badge(st === 'paid' ? T('নিশ্চিত', 'Paid') : st === 'verifying' ? T('যাচাই চলছে', 'Verifying') : (st || '—'),
                  st === 'paid' ? 'ok' : st === 'verifying' ? 'warn' : '') + '</div>';
            }).join('') : '<p class="v7-muted">' + T('সাম্প্রতিক পেমেন্ট নেই।', 'No recent payments.') + '</p>') +
            '</section></div>',
          { admin: true, tab: 'map', noScroll: !first });
        var rb = $('v7-map-refresh');
        if (rb) rb.onclick = function () { render(false); };
        if (first) every(function () {
          if (seq === routeSeq && /^#\/admin-map/.test(KP_LOC.hash)) render(false);
        }, 15000);
      }).catch(function (e) {
        if (seq !== routeSeq) return;
        if (e.status === 401) { localStorage.removeItem('atok'); KP_LOC.hash = '#/admin'; return; }
        errCard(e, { admin: true, tab: 'map' }, '#/admin-map');
      });
    };
    render(true);
  }

  /* ================= checkout enhancement: #/c/<ref> =================
     Injects into the existing checkout card without touching app.js
     flow: (1) Bangla voice instructions, (2) countdown offer banner
     when GET /api/v7-public/offer/<ref> returns a live expiresAt.
     Guarded against duplicates; re-runs on DOM mutations (step change)
     and reads amount/method/steps from the live DOM at tap time. */
  var offerCache = {}; /* ref -> Promise<offer|null> */
  var offerTimer = null;
  function checkoutRef() {
    var m = /^#\/c\/([^/?#]+)/.exec(KP_LOC.hash || '');
    return m ? decodeURIComponent(m[1]) : '';
  }
  function fetchOffer(ref) {
    if (!offerCache[ref]) {
      offerCache[ref] = api('/api/v7-public/offer/' + encodeURIComponent(ref), { public: true })
        .then(function (j) {
          var o = obj(j, 'offer');
          return pick(o, ['expiresAt', 'expiry', 'endsAt']) ? o : null;
        }, function () { return null; }); /* no offer / API not live: stay silent */
    }
    return offerCache[ref];
  }
  function countdownText(ms) {
    var s = Math.max(0, Math.floor(ms / 1000));
    var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    var pad = function (n) { return (n < 10 ? '0' : '') + n; };
    return bnNum(h > 0 ? h + ':' + pad(m) + ':' + pad(sec) : pad(m) + ':' + pad(sec));
  }
  function injectOffer(card, ref) {
    fetchOffer(ref).then(function (o) {
      if (!o || checkoutRef() !== ref) return;
      var exp = new Date(pick(o, ['expiresAt', 'expiry', 'endsAt'])).getTime();
      if (isNaN(exp) || exp <= Date.now()) return;
      if (document.getElementById('v7-offer')) return;
      var hero = card.querySelector('.hero');
      if (!hero) return;
      var disc = pick(o, ['discountPercent', 'percent']) !== ''
        ? bnNum(pick(o, ['discountPercent', 'percent'])) + '% ' + T('ছাড়', 'off')
        : pick(o, ['discountAmount', 'amount']) !== ''
          ? tk(pick(o, ['discountAmount', 'amount'])) + ' ' + T('ছাড়', 'off') : '';
      var title = bn() ? pick(o, ['title_bn', 'title']) : pick(o, ['title', 'title_bn']);
      var el = document.createElement('div');
      el.id = 'v7-offer';
      el.className = 'v7-offer';
      el.innerHTML = '<span class="v7-offer-ic">' + ic('clock', 19) + '</span>' +
        '<p><b>' + esc(title || T('সীমিত সময়ের অফার', 'Limited-time offer')) +
        (disc ? ' — ' + esc(disc) : '') + '</b>' +
        esc(T('সময় শেষ হওয়ার আগেই পেমেন্ট শেষ করুন, নাহলে অফারটি আর থাকবে না।',
              'Finish paying before the timer ends or the offer is gone.')) + '</p>' +
        '<span class="v7-count" id="v7-offer-count" aria-live="off"></span>';
      hero.parentNode.insertBefore(el, hero);
      clearInterval(offerTimer);
      var tick = function () {
        var c = document.getElementById('v7-offer-count');
        if (!c || checkoutRef() !== ref) { clearInterval(offerTimer); return; }
        var left = exp - Date.now();
        if (left <= 0) {
          c.textContent = T('শেষ', 'Ended');
          clearInterval(offerTimer);
          setTimeout(function () { var n = document.getElementById('v7-offer'); if (n) n.remove(); }, 4000);
          return;
        }
        c.textContent = countdownText(left);
      };
      tick();
      offerTimer = setInterval(tick, 1000);
    });
  }
  function voiceText() {
    var amountEl = document.querySelector('.hero .amount');
    var amount = amountEl ? amountEl.textContent.replace(/\s+/g, ' ').trim() : '';
    var headEl = document.querySelector('.mhead h2');
    var selEl = document.querySelector('.m.sel');
    var method = headEl ? headEl.textContent.trim()
      : selEl ? selEl.textContent.replace(/\s+/g, ' ').trim() : '';
    var steps = Array.prototype.map.call(
      document.querySelectorAll('.howto li .t, .howto li'),
      function (li) { return li.textContent.replace(/\s+/g, ' ').trim(); }).filter(Boolean);
    var numEl = document.querySelector('.box .num, .num');
    var parts = ['আসসালামু আলাইকুম। এটি ক্রিয়োপে চেকআউট।'];
    if (amount) parts.push('আপনাকে পেমেন্ট করতে হবে ' + amount.replace('৳', '') + ' টাকা। ঠিক এই পরিমাণটাই পাঠাবেন।');
    if (method) parts.push('পেমেন্টের মাধ্যম: ' + method + '।');
    if (numEl && numEl.textContent.trim()) {
      parts.push('টাকা পাঠানোর নম্বরটি স্ক্রিনে বড় করে দেওয়া আছে। কপি বোতাম চাপলেই নম্বরটি কপি হয়ে যাবে।');
    }
    if (steps.length) {
      parts.push('এবার ধাপগুলো শুনুন।');
      steps.forEach(function (s, i) { parts.push('ধাপ ' + bnNum(i + 1) + ': ' + s); });
    } else if (!method) {
      parts.push('প্রথমে একটি পেমেন্ট মাধ্যম বাছুন, যেমন বিকাশ, নগদ বা রকেট। মাধ্যম বাছলেই পরের ধাপে যাবেন।');
    } else {
      parts.push('নির্দেশনা অনুযায়ী টাকা পাঠিয়ে "আমি পেমেন্ট করেছি" বোতামে চাপ দিন।');
    }
    parts.push('টাকা পাঠানোর পর যে নম্বর থেকে পাঠিয়েছেন সেটি বসিয়ে যাচাই করুন। ধন্যবাদ।');
    return parts.join(' ');
  }
  function injectVoice(card) {
    if (document.getElementById('v7-voice')) return;
    var hero = card.querySelector('.hero');
    if (!hero) return;
    var supported = 'speechSynthesis' in window;
    var el = document.createElement('div');
    el.id = 'v7-voice';
    el.className = 'v7-voice';
    el.innerHTML = '<p><b>' + T('বাংলায় নির্দেশনা শুনুন', 'Listen to instructions in Bangla') + '</b>' +
      esc(supported
        ? T('বোতাম চাপলেই পরিমাণ ও ধাপগুলো বাংলায় পড়ে শোনানো হবে।',
            'Tap the button to hear the amount and steps read aloud in Bangla.')
        : T('এই ব্রাউজারে ভয়েস সাপোর্ট নেই — স্ক্রিনের নির্দেশনা পড়ুন।',
            'This browser has no voice support — please read the on-screen instructions.')) + '</p>' +
      (supported
        ? '<button type="button" class="v7-btn" id="v7-voice-play">' + ic('message', 16) +
          T('বাংলায় শুনুন', 'Listen in Bangla') + '</button>' +
          '<button type="button" class="v7-btn ghost" id="v7-voice-stop" hidden>' + ic('x', 16) +
          T('থামান', 'Stop') + '</button>'
        : '');
    hero.parentNode.insertBefore(el, hero.nextSibling);
    if (!supported) return;
    var play = el.querySelector('#v7-voice-play');
    var stop = el.querySelector('#v7-voice-stop');
    var reset = function () { play.hidden = false; stop.hidden = true; };
    play.onclick = function () {
      try {
        window.speechSynthesis.cancel();
        var u = new SpeechSynthesisUtterance(voiceText());
        u.lang = 'bn-BD';
        u.rate = 0.92;
        var voices = window.speechSynthesis.getVoices() || [];
        var v = voices.filter(function (x) { return /^bn/i.test(x.lang || ''); })[0];
        if (v) u.voice = v;
        u.onend = reset;
        u.onerror = reset;
        play.hidden = true;
        stop.hidden = false;
        window.speechSynthesis.speak(u);
      } catch (e) { reset(); }
    };
    stop.onclick = function () {
      try { window.speechSynthesis.cancel(); } catch (e) {}
      reset();
    };
  }
  function enhanceCheckout() {
    var ref = checkoutRef();
    if (!ref) return;
    var card = document.querySelector('#root main .card, #root .card');
    if (!card || !card.querySelector('.hero')) return;
    injectVoice(card);
    injectOffer(card, ref);
  }

  /* ================= menu injection + router ================= */
  function injectMenu() {
    var nav = document.querySelector('.menu-items');
    if (!nav) return;
    if (/^#\/dashboard/.test(KP_LOC.hash) && localStorage.getItem('tok') &&
        !document.getElementById('v7-nav')) {
      var a = document.createElement('a');
      a.id = 'v7-nav'; a.href = '#/v7'; a.className = 'menu-item';
      a.innerHTML = ic('zap', 17) + '<span>' + T('v7 নতুন', 'New v7') +
        '<span class="v7-new-badge">v7</span></span>';
      nav.appendChild(a);
    }
    if (/^#\/admin(\/|$)/.test(KP_LOC.hash) && localStorage.getItem('atok') &&
        !document.getElementById('v7-nav-map')) {
      var b = document.createElement('a');
      b.id = 'v7-nav-map'; b.href = '#/admin-map'; b.className = 'menu-item';
      b.innerHTML = ic('pin', 17) + '<span>' + T('লাইভ ম্যাপ', 'Live map') +
        '</span>';
      nav.appendChild(b);
    }
  }
  var V7_ROUTES = {
    'v7': hubPage,
    'v7-telegram': telegramPage,
    'v7-report': reportPage,
    'v7-fraud': fraudPage,
    'v7-countdown': countdownPage,
    'v7-leaderboard': leaderboardPage,
    'v7-guide': guidePage,
    'status-v7': statusPage,
    'admin-map': adminMapPage
  };
  function route() {
    var h = KP_LOC.hash.replace(/^#\//, '');
    var s = h.split('?')[0].split('/');
    clearTimers();
    if (V7_ROUTES[s[0]]) return V7_ROUTES[s[0]]();
    routeSeq++; /* leaving v7: cancel pending renders + refresh timers */
    if (window.speechSynthesis && !checkoutRef()) {
      try { window.speechSynthesis.cancel(); } catch (e) {}
    }
    setTimeout(function () { injectMenu(); enhanceCheckout(); }, 350);
  }
  window.addEventListener('hashchange', route);
  /* app.js re-renders only its own routes on language switch; re-render ours. */
  document.addEventListener('click', function (ev) {
    if (ev.target.closest && ev.target.closest('[data-lang]') &&
        /^#\/(v7|v7-|status-v7|admin-map)/.test(KP_LOC.hash)) {
      setTimeout(route, 0);
    }
  });
  /* Checkout steps + dashboard menu render async in app.js: watch the DOM,
     enhance/inject when they appear. Guards make repeats no-ops. */
  var moBusy = false;
  if (window.MutationObserver) {
    new MutationObserver(function () {
      if (moBusy) return;
      moBusy = true;
      setTimeout(function () {
        moBusy = false;
        injectMenu();
        enhanceCheckout();
      }, 120);
    }).observe(document.documentElement, { childList: true, subtree: true });
  }
  setInterval(injectMenu, 1500);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', route);
  else route();
})();
