/* Kryo Pay Subscriptions — recurring plans for merchants, public subscribe
   checkout and customer self-service manage page.
   Routes: #/subscriptions (merchant) · #/subscribe/<planId> (public) ·
   #/manage-sub/<id>?key= (customer)
   Self-contained module like premium.js: own api()/T()/esc()/ic(), only
   relies on window.PG_API (config.js), window.svgIcon (icons.js) and,
   when present, window.PGH.langSwitch (app.js). Subscriptions menu entry
   is injected into the dashboard .menu-items bar.
   Backend: GET/POST /api/subs/plans, POST /api/subs/plans/act,
   GET/POST /api/subs/subscriptions, POST /api/subs/subscriptions/cancel,
   GET /api/subs-public/plan/<id>, POST /api/subs-public/subscribe,
   GET /api/subs-public/manage/<id>?key=,
   POST /api/subs-public/manage/<id>/cancel|renew.
   Honest by design: bKash/Nagad/Rocket (MFS) have no auto-debit, so every
   page says renewal = reminder + one-click pay link, never auto-charge.
   Every page degrades gracefully (error card + retry) when its API is
   not deployed yet. */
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
    d.className = 'sb-toast' + (bad ? ' bad' : '');
    d.innerHTML = ic(bad ? 'alert' : 'check', 17) + '<span></span>';
    d.querySelector('span').textContent = msg;
    document.body.appendChild(d);
    setTimeout(function () { d.classList.add('show'); }, 10);
    setTimeout(function () { d.classList.remove('show'); setTimeout(function () { d.remove(); }, 300); }, 3600);
  }
  function copyText(v, btn) {
    var done = function () {
      toast(T('কপি হয়েছে', 'Copied'));
      if (btn) {
        var old = btn.innerHTML;
        btn.classList.add('copied');
        btn.innerHTML = ic('check', 15) + '<span>' + T('কপি হয়েছে', 'Copied') + '</span>';
        setTimeout(function () { btn.classList.remove('copied'); btn.innerHTML = old; }, 1600);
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
    var b = ev.target.closest && ev.target.closest('[data-sb-copy]');
    if (b) copyText(b.getAttribute('data-sb-copy'), b);
  });
  /* Copy button that always sits beside the value it copies. The copybtn
     class also stops copybtn.js auto-adding a second button next to it. */
  var copyBtn = function (value, label) {
    return '<button type="button" class="copybtn" data-sb-copy="' + esc(value) +
      '" title="' + esc(T('কপি করুন', 'Copy')) + '" aria-label="' + esc(T('কপি করুন', 'Copy')) + '">' +
      ic('copy', 15) + '<span>' + esc(label || T('কপি', 'Copy')) + '</span></button>';
  };
  var copyRow = function (label, value) {
    return '<div class="sb-copyrow"><label>' + esc(label) + '</label>' +
      '<code>' + esc(value) + '</code>' + copyBtn(value) + '</div>';
  };

  /* Public link always on the main frontend URL (same rule as app.js pubUrl). */
  var pubUrl = function (h) { var base=/vercel\.app$/i.test(location.hostname)?'https://kryopay.kesug.com':location.origin; var m=String(h||'').match(/^#\/(c|invoice|pay|shop|subscribe|receipt)\/(.+)$/); if(m){var map={c:'p',invoice:'i',pay:'pay',shop:'s',subscribe:'sub',receipt:'r'};return base+'/'+map[m[1]]+'/'+m[2];} if(/^\/(p|i|pay|s|sub|r)\//.test(String(h||''))) return base+h; return base+'/users/dashboard'+h; };
  var fmtWhen = function (v) {
    if (v == null || v === '') return '—';
    var d = new Date(v);
    return isNaN(d.getTime()) ? String(v) : d.toLocaleString(bn() ? 'bn-BD' : 'en-GB');
  };
  var fmtDay = function (v) {
    if (v == null || v === '') return '—';
    var d = new Date(v);
    return isNaN(d.getTime()) ? String(v)
      : d.toLocaleDateString(bn() ? 'bn-BD' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  };
  /* Tolerant readers: backend shapes may nest under a named key. */
  var arr = function (j, keys) {
    if (Array.isArray(j)) return j;
    if (!j || typeof j !== 'object') return [];
    var ks = keys || ['items', 'data', 'list', 'plans', 'subscriptions', 'subscribers', 'results'];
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
  var idOf = function (x) { return pick(x, ['id', '_id', 'ref', 'planId', 'subscriptionId']); };

  /* ---------- domain labels ---------- */
  var CYCLES = [
    ['weekly', 'সাপ্তাহিক (প্রতি সপ্তাহে)', 'Weekly'],
    ['monthly', 'মাসিক (প্রতি মাসে)', 'Monthly'],
    ['quarterly', 'ত্রৈমাসিক (প্রতি ৩ মাসে)', 'Quarterly (every 3 months)'],
    ['halfyearly', 'ষাণ্মাসিক (প্রতি ৬ মাসে)', 'Half-yearly (every 6 months)'],
    ['yearly', 'বার্ষিক (প্রতি বছরে)', 'Yearly']
  ];
  var cycleOf = function (p) {
    var c = String(pick(p, ['interval', 'cycle', 'billingCycle', 'period']) || 'monthly').toLowerCase();
    if (/week/.test(c)) return 'weekly';
    if (/quarter|3/.test(c)) return 'quarterly';
    if (/half|6/.test(c)) return 'halfyearly';
    if (/year|annual|12/.test(c)) return 'yearly';
    return 'monthly';
  };
  var cycleLabel = function (p) {
    var c = cycleOf(p);
    var n = Number(pick(p, ['intervalCount', 'every', 'count']) || 1);
    var per = {
      weekly: T('সপ্তাহ', 'week'), monthly: T('মাস', 'month'),
      quarterly: T('৩ মাস', '3 months'), halfyearly: T('৬ মাস', '6 months'),
      yearly: T('বছর', 'year')
    }[c];
    if (n > 1) return T('প্রতি ' + n + ' ' + per, 'every ' + n + ' ' + per + 's');
    return T('প্রতি ' + per, 'per ' + per);
  };
  var amountOf = function (x) { return pick(x, ['amount', 'price', 'planAmount', 'total']); };
  var planNameOf = function (x) {
    return pick(x, ['planName']) || pick(obj(x, 'plan'), ['name', 'title']) ||
      pick(x, ['name', 'title']) || T('সাবস্ক্রিপশন প্ল্যান', 'Subscription plan');
  };
  var nextBillingOf = function (x) {
    return pick(x, ['nextBillingAt', 'nextBilling', 'nextBillingDate', 'renewalAt',
      'renewsAt', 'currentPeriodEnd', 'periodEnd', 'dueAt', 'expiresAt']);
  };
  var statusOf = function (x) {
    var s = String(pick(x, ['status', 'state']) || '').toLowerCase().replace(/[\s-]/g, '_');
    if (s) return s;
    if (x && x.active === false) return 'inactive';
    if (x && x.active === true) return 'active';
    return '';
  };
  var statusLabel = function (s) {
    return {
      active: T('সক্রিয়', 'Active'),
      trialing: T('ট্রায়ালে আছে', 'Trialing'),
      trial: T('ট্রায়ালে আছে', 'Trialing'),
      past_due: T('বকেয়া (past due)', 'Past due'),
      overdue: T('বকেয়া (past due)', 'Past due'),
      cancelled: T('বাতিল করা', 'Cancelled'),
      canceled: T('বাতিল করা', 'Cancelled'),
      paused: T('বন্ধ রাখা', 'Paused'),
      inactive: T('বন্ধ রাখা', 'Paused'),
      pending: T('অপেক্ষমাণ', 'Pending'),
      expired: T('মেয়াদ শেষ', 'Expired')
    }[s] || (s ? s.replace(/_/g, ' ') : '');
  };
  var badge = function (status) {
    if (!status) return '';
    var cls = /cancel|expired|inactive|paused|fail/.test(status) ? ' bad'
      : /past_due|overdue|pending|trial/.test(status) ? ' warn'
      : /active/.test(status) ? ' ok' : '';
    return '<span class="sb-badge' + cls + '">' + esc(statusLabel(status)) + '</span>';
  };
  var isPastDue = function (s) { return /past_due|overdue/.test(s); };
  var isCancelled = function (s) { return /cancel|expired/.test(s); };
  var isLive = function (s) { return /active|trial|pending/.test(s); };
  var payUrlOf = function (j) {
    var u = pick(j, ['checkoutUrl', 'payUrl', 'paymentUrl', 'renewUrl', 'url', 'link']) ||
      pick(obj(j, 'subscription'), ['checkoutUrl', 'payUrl', 'paymentUrl', 'renewUrl', 'url']) ||
      pick(obj(j, 'payment'), ['checkoutUrl', 'payUrl', 'url']);
    u = String(u || '').trim();
    if (!u) return '';
    if (u.indexOf('#/') > -1) return pubUrl(u.slice(u.indexOf('#')));
    if (/^https?:\/\//i.test(u)) return u;
    return pubUrl('#/c/' + encodeURIComponent(u.replace(/^\/+/, '')));
  };
  var manageUrlOf = function (x) {
    var u = pick(x, ['manageUrl', 'manageLink']);
    if (u) return String(u).indexOf('#/') > -1 ? pubUrl(String(u).slice(String(u).indexOf('#'))) : u;
    var key = pick(x, ['manageKey', 'key', 'token']);
    var id = idOf(x);
    return (id && key) ? pubUrl('#/manage-sub/' + encodeURIComponent(id) + '?key=' + encodeURIComponent(key)) : '';
  };

  /* Honest banner: no MFS auto-debit exists, renewal is reminder + pay link. */
  var honestBanner = function () {
    return '<div class="sb-banner" role="note"><span class="sb-banner-ic">' + ic('bell', 20) + '</span>' +
      '<div><b>' + T('সৎ কথা: বিকাশ/নগদ/রকেটে অটো-ডেবিট নেই',
        'Honest note: bKash / Nagad / Rocket have no auto-debit') + '</b>' +
      '<p>' + T('বাংলাদেশের মোবাইল ব্যাংকিং (MFS) থেকে গ্রাহকের অনুমতি ছাড়া নিজে নিজে টাকা কাটা যায় না। তাই Kryo Pay রিনিউয়ালের সময় গ্রাহককে রিমাইন্ডার পাঠায়, আর এক-ক্লিক পে লিংকে গ্রাহক নিজে পেমেন্ট করে সাবস্ক্রিপশন চালু রাখেন। অটো-চার্জের মিথ্যা প্রতিশ্রুতি আমরা দিই না।',
        'Mobile banking (MFS) in Bangladesh cannot pull money from a customer automatically. So at renewal Kryo Pay sends the customer a reminder with a one-click pay link, and the customer pays to keep the subscription going. We do not promise auto-charge that does not exist.') +
      '</p></div></div>';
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
      ? '<nav class="sb-tabs" aria-label="Subscriptions">' +
        '<a href="/users/dashboard">' + ic('home', 16) + T('ড্যাশবোর্ড', 'Dashboard') + '</a>' +
        '<a class="on" aria-current="page">' + ic('refresh', 16) +
          T('সাবস্ক্রিপশন', 'Subscriptions') + '</a></nav>'
      : '';
    root().innerHTML =
      '<header class="topbar' + (opts.user ? ' wide' : '') + '">' +
      '<a class="brand" href="index.html" aria-label="Kryo Pay"><img class="logo-mark" src="assets/brand/logo-mark.png" alt="Kryo Pay" width="38" height="38"><span class="brand-name">Kryo Pay</span></a>' +
      '<div class="tr">' + lang +
      '<button type="button" class="theme-btn" data-theme-toggle aria-label="' + T('ডার্ক মোড', 'Dark mode') + '">' +
        ic(localStorage.getItem('theme') === 'dark' ? 'sun' : 'moon', 17) + '</button>' + out + '</div></header>' +
      '<main class="sb-wrap' + (opts.narrow ? ' narrow' : '') + '">' + tabs + inner + '</main>';
    window.scrollTo(0, 0);
  }
  var head = function (icon, title, desc) {
    return '<div class="sb-head"><h1>' + ic(icon, 25) + esc(title) + '</h1>' +
      (desc ? '<p class="sb-muted">' + esc(desc) + '</p>' : '') + '</div>';
  };
  var loading = function (opts) {
    shell('<div class="sb-card sb-center"><p class="sb-muted">' +
      T('লোড হচ্ছে…', 'Loading…') + '</p></div>', opts);
  };
  var errCard = function (e, opts, retryHash) {
    shell('<div class="sb-card sb-center"><div class="sb-err-ic">' + ic('alert', 26) + '</div>' +
      '<h1>' + T('কিছু একটা সমস্যা হয়েছে', 'Something went wrong') + '</h1>' +
      '<p class="sb-err">' + esc(e.message || e) + '</p>' +
      '<p class="sb-muted">' + T('এই সাবস্ক্রিপশন ফিচারটি এখনো চালু না থাকলে কিছুক্ষণ পরে আবার দেখুন।',
        'If this subscriptions feature is not live yet, please check back shortly.') + '</p>' +
      '<p class="sb-actions" style="justify-content:center">' +
      (retryHash ? '<a class="sb-btn" href="' + retryHash + '">' + ic('refresh', 16) + T('আবার চেষ্টা করুন', 'Try again') + '</a>' : '') +
      '<a class="sb-btn ghost" href="index.html">' + T('হোমে ফিরুন', 'Back home') + '</a></p></div>', opts);
  };
  function requireLogin() {
    if (localStorage.getItem('tok')) return true;
    KP_LOC.hash = '#/login';
    return false;
  }
  /* Visible label above every input — never placeholder-only. */
  var field = function (id, label, inputHtml, hint) {
    return '<label class="sb-field" for="' + id + '"><span>' + esc(label) + '</span>' + inputHtml +
      (hint ? '<small>' + esc(hint) + '</small>' : '') + '</label>';
  };
  var inp = function (id, attrs) { return '<input id="' + id + '" name="' + id + '" ' + (attrs || '') + '>'; };
  function busy(btn, label) {
    if (!btn) return function () {};
    var old = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = ic('loader', 16) + esc(label || T('অপেক্ষা করুন…', 'Please wait…'));
    return function () { btn.disabled = false; btn.innerHTML = old; };
  }

  /* ================= MERCHANT: #/subscriptions ================= */
  var editingPlan = null; /* plan object being edited, null = create mode */
  var subFilter = 'all';

  function embedSnippet(plan) {
    var link = pubUrl('#/subscribe/' + encodeURIComponent(idOf(plan)));
    return '<!-- Kryo Pay subscribe button: ' + (planNameOf(plan)) + ' -->\n' +
      '<a href="' + link + '" class="kryopay-sub-btn">\n' +
      '  ' + T('সাবস্ক্রাইব করুন', 'Subscribe') + ' — ' + tk(amountOf(plan)) + ' / ' + cycleLabel(plan) + '\n</a>\n' +
      '<style>.kryopay-sub-btn{display:inline-block;padding:13px 26px;border-radius:14px;' +
      'background:#0f766e;color:#fff;font-weight:700;text-decoration:none;font-family:sans-serif}</style>';
  }

  function planCard(plan) {
    var id = idOf(plan);
    var st = statusOf(plan) || (plan.active === false ? 'paused' : 'active');
    var paused = /paused|inactive/.test(st);
    var link = pubUrl('#/subscribe/' + encodeURIComponent(id));
    var trial = Number(pick(plan, ['trialDays', 'trial']) || 0);
    var grace = Number(pick(plan, ['graceDays', 'grace']) || 0);
    var subs = pick(plan, ['subscriberCount', 'subscribers', 'activeSubscribers']);
    var meta = [
      trial > 0 ? T(trial + ' দিনের ফ্রি ট্রায়াল', trial + '-day free trial') : '',
      grace > 0 ? T('গ্রেস পিরিয়ড ' + grace + ' দিন', grace + '-day grace period') : '',
      subs !== '' ? T(subs + ' জন সাবস্ক্রাইবার', subs + ' subscribers') : ''
    ].filter(Boolean).join(' · ');
    var embed = embedSnippet(plan);
    return '<article class="sb-plan">' +
      '<div class="sb-plan-top"><h3>' + esc(planNameOf(plan)) + '</h3>' + badge(st) +
      '<span class="sb-price">' + tk(amountOf(plan)) + ' <small>/ ' + esc(cycleLabel(plan)) + '</small></span></div>' +
      (pick(plan, ['description', 'desc', 'about'])
        ? '<p class="sb-muted">' + esc(pick(plan, ['description', 'desc', 'about'])) + '</p>' : '') +
      (meta ? '<p class="sb-muted">' + esc(meta) + '</p>' : '') +
      copyRow(T('সাবস্ক্রাইব লিংক', 'Subscribe link'), link) +
      '<details class="sb-details"><summary>' + ic('code', 16) +
        T('ওয়েবসাইটে বসানোর বাটন কোড (embed)', 'Embed button code for your website') + '</summary>' +
        '<div class="sb-code"><pre>' + esc(embed) + '</pre></div>' +
        '<p class="sb-actions">' + copyBtn(embed, T('বাটন কোড কপি করুন', 'Copy button code')) +
        '<span class="sb-muted">' + T('কোডটি আপনার ওয়েবসাইটের পেজে পেস্ট করলেই সাবস্ক্রাইব বাটন দেখাবে।',
          'Paste this into your website page and the subscribe button appears.') + '</span></p></details>' +
      '<p class="sb-actions">' +
      '<a class="sb-btn ghost small" href="/subscribe/' + esc(encodeURIComponent(id)) + '">' +
        ic('eye', 15) + T('গ্রাহক যা দেখবেন', 'Preview checkout') + '</a>' +
      '<button type="button" class="sb-btn ghost small" data-sb-act="edit" data-sb-id="' + esc(id) + '">' +
        ic('settings', 15) + T('এডিট', 'Edit') + '</button>' +
      '<button type="button" class="sb-btn ghost small" data-sb-act="' + (paused ? 'resume' : 'pause') +
        '" data-sb-id="' + esc(id) + '">' + ic(paused ? 'play' : 'ban', 15) +
        (paused ? T('আবার চালু করুন', 'Resume') : T('বন্ধ রাখুন', 'Pause')) + '</button>' +
      '<button type="button" class="sb-btn danger small" data-sb-act="delete" data-sb-id="' + esc(id) + '">' +
        ic('trash', 15) + T('মুছে ফেলুন', 'Delete') + '</button>' +
      '</p></article>';
  }

  function planForm() {
    var p = editingPlan || {};
    var cycle = cycleOf(p);
    var opts = CYCLES.map(function (c) {
      return '<option value="' + c[0] + '"' + (cycle === c[0] ? ' selected' : '') + '>' +
        esc(T(c[1], c[2])) + '</option>';
    }).join('');
    return '<section class="sb-card" id="sb-plan-form"><h2>' + ic(editingPlan ? 'settings' : 'plus', 18) +
      (editingPlan
        ? T('প্ল্যান এডিট করুন: ', 'Edit plan: ') + esc(planNameOf(p))
        : T('নতুন সাবস্ক্রিপশন প্ল্যান তৈরি করুন', 'Create a subscription plan')) + '</h2>' +
      field('sb-p-name', T('প্ল্যানের নাম', 'Plan name') + ' *',
        inp('sb-p-name', 'maxlength="80" value="' + esc(pick(p, ['name', 'title'])) + '" placeholder="' +
          T('যেমন: প্রিমিয়াম মাসিক', 'e.g. Premium Monthly') + '"')) +
      field('sb-p-desc', T('বিবরণ (গ্রাহক চেকআউটে দেখবেন)', 'Description (shown at checkout)'),
        '<textarea id="sb-p-desc" name="sb-p-desc" maxlength="400" placeholder="' +
          T('এই প্ল্যানে গ্রাহক কী কী পাবেন লিখুন', 'What the customer gets with this plan') + '">' +
          esc(pick(p, ['description', 'desc', 'about'])) + '</textarea>') +
      '<div class="sb-row2">' +
      field('sb-p-amount', T('পরিমাণ (৳)', 'Amount (৳)') + ' *',
        inp('sb-p-amount', 'type="number" min="1" step="any" inputmode="decimal" value="' +
          esc(amountOf(p)) + '" placeholder="500"')) +
      field('sb-p-interval', T('বিলিং সাইকেল', 'Billing cycle') + ' *',
        '<select id="sb-p-interval" name="sb-p-interval">' + opts + '</select>') +
      '</div>' +
      '<div class="sb-row2">' +
      field('sb-p-every', T('কত সাইকেল পরপর বিল হবে', 'Bill every (cycles)'),
        inp('sb-p-every', 'type="number" min="1" max="24" inputmode="numeric" value="' +
          esc(pick(p, ['intervalCount', 'every']) || 1) + '"'),
        T('সাধারণত ১ রাখুন। যেমন মাসিক + ২ = প্রতি ২ মাসে বিল।',
          'Usually 1. E.g. monthly + 2 bills every 2 months.')) +
      field('sb-p-trial', T('ফ্রি ট্রায়াল (দিন)', 'Free trial (days)'),
        inp('sb-p-trial', 'type="number" min="0" max="90" inputmode="numeric" value="' +
          esc(pick(p, ['trialDays', 'trial']) || 0) + '"'),
        T('০ রাখলে ট্রায়াল নেই, প্রথম পেমেন্ট এখনই।', '0 means no trial; first payment is due now.')) +
      '</div>' +
      '<div class="sb-row2">' +
      field('sb-p-grace', T('গ্রেস পিরিয়ড (দিন)', 'Grace period (days)'),
        inp('sb-p-grace', 'type="number" min="0" max="60" inputmode="numeric" value="' +
          esc(pick(p, ['graceDays', 'grace']) || 3) + '"'),
        T('রিনিউয়াল বকেয়া থাকলেও এই কয়দিন সাবস্ক্রিপশন বন্ধ হবে না।',
          'Subscription stays on this many days while a renewal is unpaid.')) +
      field('sb-p-reminder', T('রিমাইন্ডার কত দিন আগে যাবে', 'Reminder days before renewal'),
        inp('sb-p-reminder', 'type="number" min="0" max="30" inputmode="numeric" value="' +
          esc(pick(p, ['reminderDays', 'remindDaysBefore']) || 3) + '"'),
        T('রিনিউয়ালের এত দিন আগে গ্রাহক পে লিংকসহ রিমাইন্ডার পাবেন।',
          'Customer gets the reminder with pay link this many days before renewal.')) +
      '</div>' +
      '<label class="sb-switch"><input type="checkbox" id="sb-p-active"' +
        (p.active === false || /paused|inactive/.test(statusOf(p)) ? '' : ' checked') +
        '><s></s><span>' + T('প্ল্যানটি চালু আছে (গ্রাহক সাবস্ক্রাইব করতে পারবেন)',
          'Plan is active (customers can subscribe)') + '</span></label>' +
      '<button type="button" class="sb-btn big" id="sb-p-save">' + ic('check', 17) +
        (editingPlan ? T('পরিবর্তন সেভ করুন', 'Save changes') : T('প্ল্যান তৈরি করুন', 'Create plan')) + '</button>' +
      (editingPlan
        ? '<p class="sb-actions"><button type="button" class="sb-btn ghost" id="sb-p-cancel-edit">' +
          ic('x', 15) + T('এডিট বাতিল করুন', 'Cancel editing') + '</button></p>' : '') +
      '</section>';
  }

  function subsTable(subs, plans) {
    var list = subs.filter(function (s) {
      var st = statusOf(s);
      if (subFilter === 'active') return isLive(st);
      if (subFilter === 'past_due') return isPastDue(st);
      if (subFilter === 'cancelled') return isCancelled(st);
      return true;
    });
    if (!list.length) {
      return '<div class="sb-empty">' + (subs.length
        ? T('এই ফিল্টারে কোনো সাবস্ক্রাইবার নেই।', 'No subscribers in this filter.')
        : T('এখনো কোনো সাবস্ক্রাইবার নেই। প্ল্যানের সাবস্ক্রাইব লিংকটি গ্রাহকদের পাঠান, অথবা নিচে নিজে যোগ করুন।',
            'No subscribers yet. Share a plan subscribe link with customers, or add one manually below.')) +
        '</div>';
    }
    var planById = {};
    plans.forEach(function (p) { planById[idOf(p)] = p; });
    var rows = list.slice(0, 100).map(function (s) {
      var id = idOf(s);
      var st = statusOf(s);
      var plan = planById[pick(s, ['planId'])] || obj(s, 'plan');
      var name = pick(s, ['customerName', 'name']) || pick(obj(s, 'customer'), ['name']) || '—';
      var contact = pick(s, ['customerEmail', 'email']) || pick(obj(s, 'customer'), ['email']) ||
        pick(s, ['customerPhone', 'phone']) || pick(obj(s, 'customer'), ['phone']);
      var amt = amountOf(s) !== '' ? amountOf(s) : amountOf(plan);
      var manage = manageUrlOf(s);
      return '<tr>' +
        '<td data-label="' + esc(T('গ্রাহক', 'Customer')) + '"><span><b>' + esc(name) + '</b>' +
          (contact ? '<small>' + esc(contact) + '</small>' : '') + '</span></td>' +
        '<td data-label="' + esc(T('প্ল্যান', 'Plan')) + '"><span>' + esc(planNameOf(s) !== T('সাবস্ক্রিপশন প্ল্যান', 'Subscription plan') ? planNameOf(s) : planNameOf(plan)) +
          (amt !== '' ? '<small>' + tk(amt) + ' / ' + esc(cycleLabel(plan)) + '</small>' : '') + '</span></td>' +
        '<td data-label="' + esc(T('অবস্থা', 'Status')) + '">' + badge(st) + '</td>' +
        '<td data-label="' + esc(T('পরের বিলিং', 'Next billing')) + '"><span>' + esc(fmtDay(nextBillingOf(s))) +
          (isPastDue(st) ? '<small>' + T('রিমাইন্ডার পাঠানো হচ্ছে', 'Reminders are being sent') + '</small>' : '') +
          '</span></td>' +
        '<td class="sb-cell-act"><span class="sb-rowact">' +
          (manage ? copyBtn(manage, T('ম্যানেজ লিংক', 'Manage link')) : '') +
          (!isCancelled(st)
            ? '<button type="button" class="sb-btn danger small" data-sb-act="cancel-sub" data-sb-id="' + esc(id) + '">' +
              ic('x', 14) + T('বাতিল করুন', 'Cancel') + '</button>' : '') +
        '</span></td></tr>';
    }).join('');
    return '<div class="sb-tablewrap"><table class="sb-table"><thead><tr>' +
      '<th>' + T('গ্রাহক', 'Customer') + '</th><th>' + T('প্ল্যান', 'Plan') + '</th>' +
      '<th>' + T('অবস্থা', 'Status') + '</th><th>' + T('পরের বিলিং', 'Next billing') + '</th>' +
      '<th></th></tr></thead><tbody>' + rows + '</tbody></table></div>';
  }

  function docsSection(plans) {
    var base = API || 'https://paygate-phi.vercel.app';
    var examplePlanId = plans.length ? idOf(plans[0]) : 'PLAN_ID';
    var blocks = [
      [T('১. প্ল্যান তৈরি করুন (আপনার সার্ভার থেকে)', '1. Create a plan (from your server)'),
       'curl -X POST ' + base + '/api/subs/plans \\\n' +
       '  -H "Authorization: Bearer <redacted>" \\\n' +
       '  -H "Content-Type: application/json" \\\n' +
       '  -d \'{"name":"Premium Monthly","amount":500,"interval":"monthly",\n' +
       '       "trialDays":7,"graceDays":3,"reminderDays":3}\''],
      [T('২. গ্রাহককে সাবস্ক্রাইব পেজে পাঠান', '2. Send the customer to the subscribe page'),
       pubUrl('#/subscribe/' + examplePlanId) + '\n\n' +
       '// ' + T('অথবা API দিয়ে সাবস্ক্রিপশন শুরু করুন:', 'Or start a subscription via API:') + '\n' +
       'curl -X POST ' + base + '/api/subs-public/subscribe \\\n' +
       '  -H "Content-Type: application/json" \\\n' +
       '  -d \'{"planId":"' + examplePlanId + '","name":"Customer Name",\n' +
       '       "email":"customer@example.com","phone":"01XXXXXXXXX"}\'\n' +
       '// ' + T('জবাবে checkoutUrl আসবে — গ্রাহককে সেখানে পাঠান।',
          'The response contains checkoutUrl — redirect the customer there.')],
      [T('৩. সাবস্ক্রাইবারদের তালিকা ও অবস্থা দেখুন', '3. List subscribers and their status'),
       'curl ' + base + '/api/subs/subscriptions \\\n' +
       '  -H "Authorization: Bearer <redacted>"\n\n' +
       '// status: active | trialing | past_due | cancelled\n' +
       '// ' + T('nextBillingAt = পরের বিলিংয়ের তারিখ। past_due হলে রিমাইন্ডার যাচ্ছে।',
          'nextBillingAt is the next billing date. past_due means reminders are going out.')],
      [T('৪. সাবস্ক্রিপশন বাতিল করুন', '4. Cancel a subscription'),
       'curl -X POST ' + base + '/api/subs/subscriptions/cancel \\\n' +
       '  -H "Authorization: Bearer <redacted>" \\\n' +
       '  -H "Content-Type: application/json" \\\n' +
       '  -d \'{"id":"SUBSCRIPTION_ID"}\''],
      [T('৫. গ্রাহকের নিজের ম্যানেজ লিংক', '5. Customer self-service manage link'),
       pubUrl('#/manage-sub/SUBSCRIPTION_ID?key=MANAGE_KEY') + '\n\n' +
       '// ' + T('গ্রাহক এই লিংকে নিজেই রিনিউ (পে লিংক) বা বাতিল করতে পারবেন।',
          'The customer can renew (pay link) or cancel from this link themselves.')]
    ];
    return '<section class="sb-card"><h2>' + ic('book', 18) +
      T('ডেভেলপার ডকস — API উদাহরণ (কপি-পেস্ট)', 'Developer docs — API examples (copy-paste)') + '</h2>' +
      '<p class="sb-muted">' + T('YOUR_API_KEY-এর জায়গায় API কী পেজ থেকে তৈরি করা কী বসান। কী কখনো ব্রাউজারের কোডে রাখবেন না, শুধু নিজের সার্ভারে রাখুন।',
        'Replace YOUR_API_KEY with a key from the API keys page. Never put the key in browser code; keep it on your server only.') + '</p>' +
      blocks.map(function (b) {
        return '<h3>' + esc(b[0]) + '</h3><div class="sb-code"><pre>' + esc(b[1]) + '</pre></div>' +
          '<p class="sb-actions">' + copyBtn(b[1], T('কোড কপি করুন', 'Copy code')) + '</p>';
      }).join('') + '</section>';
  }

  function subscriptionsPage() {
    if (!requireLogin()) return;
    var seq = ++routeSeq;
    loading({ user: true });
    Promise.all([
      api('/api/subs/plans'),
      api('/api/subs/subscriptions').catch(function () { return {}; })
    ]).then(function (res) {
      if (seq !== routeSeq) return;
      var plans = arr(res[0], ['plans', 'items', 'data', 'list']);
      var subs = arr(res[1], ['subscriptions', 'subscribers', 'items', 'data', 'list']);
      var counts = { active: 0, past_due: 0, cancelled: 0 };
      subs.forEach(function (s) {
        var st = statusOf(s);
        if (isPastDue(st)) counts.past_due++;
        else if (isCancelled(st)) counts.cancelled++;
        else if (isLive(st)) counts.active++;
      });
      var chips = [['all', T('সবাই', 'All') + ' (' + subs.length + ')'],
        ['active', T('সক্রিয়', 'Active') + ' (' + counts.active + ')'],
        ['past_due', T('বকেয়া', 'Past due') + ' (' + counts.past_due + ')'],
        ['cancelled', T('বাতিল', 'Cancelled') + ' (' + counts.cancelled + ')']]
        .map(function (c) {
          return '<button type="button" class="sb-chip' + (subFilter === c[0] ? ' on' : '') +
            '" data-sb-filter="' + c[0] + '">' + esc(c[1]) + '</button>';
        }).join('');
      var planOpts = plans.map(function (p) {
        return '<option value="' + esc(idOf(p)) + '">' + esc(planNameOf(p)) + ' — ' +
          tk(amountOf(p)) + ' / ' + esc(cycleLabel(p)) + '</option>';
      }).join('');
      shell(head('refresh', T('সাবস্ক্রিপশন', 'Subscriptions'),
          T('রিকারিং প্ল্যান তৈরি করুন, সাবস্ক্রাইব লিংক শেয়ার করুন, আর রিনিউয়াল রিমাইন্ডার ও পে লিংক অটোমেটিক পাঠান।',
            'Create recurring plans, share subscribe links, and let renewal reminders with pay links go out automatically.')) +
        honestBanner() +
        '<div class="sb-stats">' +
          '<div class="sb-stat"><b>' + plans.length + '</b><span>' + T('প্ল্যান', 'Plans') + '</span></div>' +
          '<div class="sb-stat"><b>' + counts.active + '</b><span>' + T('সক্রিয় সাবস্ক্রাইবার', 'Active subscribers') + '</span></div>' +
          '<div class="sb-stat warn"><b>' + counts.past_due + '</b><span>' + T('বকেয়া (past due)', 'Past due') + '</span></div>' +
          '<div class="sb-stat bad"><b>' + counts.cancelled + '</b><span>' + T('বাতিল', 'Cancelled') + '</span></div>' +
        '</div>' +
        '<div class="sb-grid">' + planForm() +
          '<section class="sb-card"><h2>' + ic('layers', 18) + T('আপনার প্ল্যানসমূহ', 'Your plans') + '</h2>' +
          (plans.length
            ? '<div class="sb-plans">' + plans.map(planCard).join('') + '</div>'
            : '<p class="sb-muted">' + T('এখনো কোনো প্ল্যান নেই — বাম পাশের ফর্ম থেকে প্রথম প্ল্যানটি তৈরি করুন।',
                'No plans yet — create your first plan with the form.') + '</p>') +
          '</section></div>' +
        '<section class="sb-card"><h2>' + ic('users', 18) + T('সাবস্ক্রাইবারগণ', 'Subscribers') + '</h2>' +
          '<div class="sb-chips" role="group" aria-label="' + esc(T('অবস্থা অনুযায়ী ফিল্টার', 'Filter by status')) + '">' + chips + '</div>' +
          '<div id="sb-subs-table">' + subsTable(subs, plans) + '</div>' +
          (plans.length
            ? '<details class="sb-details"><summary>' + ic('plus', 16) +
              T('নিজে একজন সাবস্ক্রাইবার যোগ করুন', 'Add a subscriber manually') + '</summary>' +
              field('sb-m-plan', T('প্ল্যান বেছে নিন', 'Choose a plan') + ' *',
                '<select id="sb-m-plan" name="sb-m-plan">' + planOpts + '</select>') +
              '<div class="sb-row2">' +
              field('sb-m-name', T('গ্রাহকের নাম', 'Customer name') + ' *',
                inp('sb-m-name', 'maxlength="80" placeholder="' + T('গ্রাহকের পুরো নাম', 'Customer full name') + '"')) +
              field('sb-m-phone', T('গ্রাহকের মোবাইল নম্বর', 'Customer mobile number'),
                inp('sb-m-phone', 'type="tel" maxlength="20" inputmode="tel" placeholder="01XXXXXXXXX"')) +
              '</div>' +
              field('sb-m-email', T('গ্রাহকের ইমেইল', 'Customer email'),
                inp('sb-m-email', 'type="email" maxlength="120" placeholder="customer@example.com"'),
                T('রিনিউয়াল রিমাইন্ডার ও পে লিংক এই ইমেইল/নম্বরে যাবে।',
                  'Renewal reminders and the pay link go to this email / number.')) +
              '<button type="button" class="sb-btn" id="sb-m-add">' + ic('plus', 16) +
                T('সাবস্ক্রাইবার যোগ করুন', 'Add subscriber') + '</button></details>'
            : '') +
        '</section>' +
        docsSection(plans),
        { user: true });

      /* --- bind --- */
      var rerender = function () { subscriptionsPage(); };
      var saveBtn = $('sb-p-save');
      if (saveBtn) saveBtn.onclick = function () {
        var name = val('sb-p-name');
        var amount = Number(val('sb-p-amount'));
        if (!name) return toast(T('প্ল্যানের নাম দিন', 'Enter a plan name'), 1);
        if (!amount || amount <= 0) return toast(T('সঠিক পরিমাণ (৳) দিন', 'Enter a valid amount (৳)'), 1);
        var body = {
          name: name,
          description: val('sb-p-desc'),
          amount: amount,
          interval: val('sb-p-interval') || 'monthly',
          intervalCount: Math.max(1, Number(val('sb-p-every')) || 1),
          trialDays: Math.max(0, Number(val('sb-p-trial')) || 0),
          graceDays: Math.max(0, Number(val('sb-p-grace')) || 0),
          reminderDays: Math.max(0, Number(val('sb-p-reminder')) || 0),
          active: $('sb-p-active').checked
        };
        var done = busy(saveBtn);
        var req = editingPlan
          ? api('/api/subs/plans/act', { body: Object.assign(
              { id: idOf(editingPlan), planId: idOf(editingPlan), action: 'update' }, body) })
          : api('/api/subs/plans', { body: body });
        req.then(function () {
          toast(editingPlan ? T('প্ল্যান আপডেট হয়েছে', 'Plan updated')
            : T('প্ল্যান তৈরি হয়েছে — এখন সাবস্ক্রাইব লিংকটি শেয়ার করুন',
                'Plan created — now share its subscribe link'));
          editingPlan = null;
          rerender();
        }).catch(function (e) { toast(e.message, 1); done(); });
      };
      var cancelEdit = $('sb-p-cancel-edit');
      if (cancelEdit) cancelEdit.onclick = function () { editingPlan = null; rerender(); };

      root().querySelectorAll('[data-sb-act]').forEach(function (b) {
        b.onclick = function () {
          var act = b.getAttribute('data-sb-act');
          var id = b.getAttribute('data-sb-id');
          if (act === 'edit') {
            editingPlan = plans.filter(function (p) { return String(idOf(p)) === String(id); })[0] || null;
            rerender();
            setTimeout(function () {
              var f = $('sb-plan-form');
              if (f) f.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }, 60);
            return;
          }
          if (act === 'delete' && !window.confirm(T(
            'এই প্ল্যানটি মুছে ফেলবেন? নতুন গ্রাহক আর সাবস্ক্রাইব করতে পারবেন না।',
            'Delete this plan? New customers will no longer be able to subscribe.'))) return;
          if (act === 'cancel-sub' && !window.confirm(T(
            'এই সাবস্ক্রিপশনটি বাতিল করবেন? গ্রাহক আর রিনিউয়াল রিমাইন্ডার পাবেন না।',
            'Cancel this subscription? The customer will stop receiving renewal reminders.'))) return;
          var done = busy(b);
          var req = act === 'cancel-sub'
            ? api('/api/subs/subscriptions/cancel', { body: { id: id, subscriptionId: id } })
            : api('/api/subs/plans/act', { body: { id: id, planId: id, action: act } });
          req.then(function () {
            toast(act === 'cancel-sub' ? T('সাবস্ক্রিপশন বাতিল হয়েছে', 'Subscription cancelled')
              : act === 'delete' ? T('প্ল্যান মুছে ফেলা হয়েছে', 'Plan deleted')
              : act === 'pause' ? T('প্ল্যান বন্ধ রাখা হয়েছে', 'Plan paused')
              : T('প্ল্যান আবার চালু হয়েছে', 'Plan resumed'));
            if (act === 'delete' && editingPlan && String(idOf(editingPlan)) === String(id)) editingPlan = null;
            rerender();
          }).catch(function (e) { toast(e.message, 1); done(); });
        };
      });
      root().querySelectorAll('[data-sb-filter]').forEach(function (b) {
        b.onclick = function () {
          subFilter = b.getAttribute('data-sb-filter');
          root().querySelectorAll('[data-sb-filter]').forEach(function (x) {
            x.classList.toggle('on', x === b);
          });
          var t = $('sb-subs-table');
          if (t) t.innerHTML = subsTable(subs, plans);
          /* rebind cancel buttons inside the fresh table */
          t.querySelectorAll('[data-sb-act="cancel-sub"]').forEach(function (cb) {
            cb.onclick = function () {
              if (!window.confirm(T('এই সাবস্ক্রিপশনটি বাতিল করবেন?',
                'Cancel this subscription?'))) return;
              var done = busy(cb);
              api('/api/subs/subscriptions/cancel',
                { body: { id: cb.getAttribute('data-sb-id'), subscriptionId: cb.getAttribute('data-sb-id') } })
                .then(function () { toast(T('সাবস্ক্রিপশন বাতিল হয়েছে', 'Subscription cancelled')); rerender(); })
                .catch(function (e) { toast(e.message, 1); done(); });
            };
          });
        };
      });
      var addBtn = $('sb-m-add');
      if (addBtn) addBtn.onclick = function () {
        var name = val('sb-m-name');
        var email = val('sb-m-email');
        var phone = val('sb-m-phone');
        if (!val('sb-m-plan')) return toast(T('একটি প্ল্যান বেছে নিন', 'Choose a plan'), 1);
        if (!name) return toast(T('গ্রাহকের নাম দিন', 'Enter the customer name'), 1);
        if (!email && !phone) return toast(T(
          'রিমাইন্ডার পাঠাতে গ্রাহকের ইমেইল অথবা মোবাইল নম্বর দিন',
          'Enter the customer email or mobile number for reminders'), 1);
        var done = busy(addBtn);
        api('/api/subs/subscriptions', { body: {
          planId: val('sb-m-plan'), name: name, customerName: name,
          email: email, customerEmail: email, phone: phone, customerPhone: phone
        } }).then(function () {
          toast(T('সাবস্ক্রাইবার যোগ হয়েছে', 'Subscriber added'));
          rerender();
        }).catch(function (e) { toast(e.message, 1); done(); });
      };
    }).catch(function (e) {
      if (seq === routeSeq) errCard(e, { user: true }, '#/subscriptions');
    });
  }

  /* ================= PUBLIC: #/subscribe/<planId> ================= */
  function subscribePage(planId) {
    var seq = ++routeSeq;
    loading({ narrow: true });
    api('/api/subs-public/plan/' + encodeURIComponent(planId), { public: true }).then(function (j) {
      if (seq !== routeSeq) return;
      var plan = obj(j, 'plan');
      var merchant = pick(plan, ['merchantName', 'businessName', 'shopName', 'merchant']) ||
        pick(j, ['merchantName', 'businessName', 'shopName']);
      var st = statusOf(plan);
      if (plan.active === false || /paused|inactive|cancel/.test(st)) {
        return errCard(new Error(T(
          'এই প্ল্যানে এখন নতুন সাবস্ক্রিপশন নেওয়া হচ্ছে না। বিক্রেতার সাথে যোগাযোগ করুন।',
          'This plan is not accepting new subscriptions right now. Please contact the seller.')),
          { narrow: true });
      }
      var trial = Number(pick(plan, ['trialDays', 'trial']) || 0);
      shell(
        '<section class="sb-card sb-hero">' +
          '<div class="sb-hero-ic">' + ic('refresh', 32) + '</div>' +
          (merchant ? '<p class="sb-muted" style="margin:0">' + esc(merchant) + '</p>' : '') +
          '<h1>' + esc(planNameOf(plan)) + '</h1>' +
          (pick(plan, ['description', 'desc', 'about'])
            ? '<p class="sb-muted">' + esc(pick(plan, ['description', 'desc', 'about'])) + '</p>' : '') +
          '<p class="sb-price">' + tk(amountOf(plan)) + ' <small>/ ' + esc(cycleLabel(plan)) + '</small></p>' +
          (trial > 0
            ? '<p>' + badge('trialing') + ' <b>' + esc(T(
                'প্রথম ' + trial + ' দিন ফ্রি ট্রায়াল', 'First ' + trial + ' days free trial')) + '</b></p>'
            : '') +
        '</section>' +
        honestBanner() +
        '<section class="sb-card" id="sb-sub-box"><h2>' + ic('user', 18) +
          T('আপনার তথ্য দিন', 'Your details') + '</h2>' +
          field('sb-c-name', T('আপনার নাম', 'Your name') + ' *',
            inp('sb-c-name', 'maxlength="80" autocomplete="name" placeholder="' +
              T('পুরো নাম', 'Full name') + '"')) +
          field('sb-c-phone', T('মোবাইল নম্বর', 'Mobile number') + ' *',
            inp('sb-c-phone', 'type="tel" maxlength="20" inputmode="tel" autocomplete="tel" placeholder="01XXXXXXXXX"'),
            T('রিনিউয়াল রিমাইন্ডার এই নম্বরে যাবে।', 'Renewal reminders go to this number.')) +
          field('sb-c-email', T('ইমেইল', 'Email'),
            inp('sb-c-email', 'type="email" maxlength="120" autocomplete="email" placeholder="you@example.com"'),
            T('পে লিংক ও ম্যানেজ লিংক ইমেইলেও পাঠানো হবে।',
              'The pay link and manage link are also sent by email.')) +
          '<button type="button" class="sb-btn big" id="sb-c-go">' + ic('check', 17) +
            (trial > 0
              ? T('ফ্রি ট্রায়াল শুরু করুন', 'Start free trial')
              : T('সাবস্ক্রাইব করুন — ' + tk(amountOf(plan)) + ' পেমেন্টে যান',
                  'Subscribe — continue to pay ' + tk(amountOf(plan)))) + '</button>' +
          '<p class="sb-muted" style="font-size:13px">' + ic('shield', 14) + ' ' +
            T('পেমেন্ট Kryo Pay-এর নিরাপদ চেকআউটে হবে (বিকাশ / নগদ / রকেট / ব্যাংক)। যেকোনো সময় ম্যানেজ লিংক থেকে বাতিল করতে পারবেন।',
              'Payment happens on Kryo Pay secure checkout (bKash / Nagad / Rocket / bank). You can cancel anytime from your manage link.') + '</p>' +
        '</section>' +
        '<p class="sb-muted sb-center">' + ic('shield', 15) + ' ' +
          T('Kryo Pay দিয়ে নিরাপদ পেমেন্ট।', 'Secure payments by Kryo Pay.') + '</p>',
        { narrow: true });

      var go = $('sb-c-go');
      go.onclick = function () {
        var name = val('sb-c-name');
        var phone = val('sb-c-phone');
        var email = val('sb-c-email');
        if (!name) return toast(T('আপনার নাম দিন', 'Enter your name'), 1);
        if (!phone && !email) return toast(T(
          'রিমাইন্ডারের জন্য মোবাইল নম্বর অথবা ইমেইল দিন',
          'Enter a mobile number or email for reminders'), 1);
        if (phone && !/^(\+?880|0)?1[3-9]\d{8}$/.test(phone.replace(/[\s-]/g, ''))) {
          return toast(T('সঠিক মোবাইল নম্বর দিন (01XXXXXXXXX)',
            'Enter a valid mobile number (01XXXXXXXXX)'), 1);
        }
        var done = busy(go, T('সাবস্ক্রিপশন তৈরি হচ্ছে…', 'Creating your subscription…'));
        api('/api/subs-public/subscribe', { public: true, body: {
          planId: planId, name: name, customerName: name,
          phone: phone, customerPhone: phone, email: email, customerEmail: email
        } }).then(function (res) {
          if (seq !== routeSeq) return;
          var pay = payUrlOf(res);
          var sub = obj(res, 'subscription');
          var manage = manageUrlOf(sub) || manageUrlOf(res);
          var box = $('sb-sub-box');
          if (!box) return;
          box.innerHTML = '<div class="sb-center"><div class="sb-ok-ic">' + ic('check', 28) + '</div>' +
            '<h2 style="justify-content:center">' +
              T('সাবস্ক্রিপশন তৈরি হয়েছে', 'Subscription created') + '</h2>' +
            '<p class="sb-muted">' + (pay
              ? T('শেষ ধাপ: নিচের বাটনে প্রথম পেমেন্টটি সম্পন্ন করুন, তাহলেই সাবস্ক্রিপশন চালু হবে।',
                  'Last step: complete the first payment with the button below to activate your subscription.')
              : T('বিক্রেতা শীঘ্রই পেমেন্টের লিংক পাঠাবেন। রিনিউয়ালের আগে রিমাইন্ডার পাবেন।',
                  'The seller will send your payment link shortly. You will get a reminder before renewal.')) + '</p>' +
            (pay ? '<p><a class="sb-btn big" href="' + esc(pay) + '">' + ic('wallet', 17) +
              T('এখনই পেমেন্ট করুন — ' + tk(amountOf(plan)), 'Pay now — ' + tk(amountOf(plan))) + '</a></p>' : '') +
            (manage ? copyRow(T('আপনার ম্যানেজ লিংক (সংরক্ষণ করুন)', 'Your manage link (save it)'), manage) +
              '<p class="sb-muted" style="font-size:13px">' +
              T('এই লিংকে নিজেই রিনিউ বা বাতিল করতে পারবেন।',
                'Renew or cancel yourself from this link anytime.') + '</p>' : '') +
            '</div>';
          box.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }).catch(function (e) { toast(e.message, 1); done(); });
      };
    }).catch(function (e) {
      if (seq === routeSeq) errCard(e, { narrow: true }, '#/subscribe/' + encodeURIComponent(planId));
    });
  }

  /* ================= CUSTOMER: #/manage-sub/<id>?key= ================= */
  function managePage(id, key) {
    var seq = ++routeSeq;
    if (!key) {
      return errCard(new Error(T(
        'এই লিংকে ম্যানেজ কী নেই। পুরো লিংকটি আবার কপি করে খুলুন।',
        'This link is missing its manage key. Copy the full link and open it again.')),
        { narrow: true });
    }
    loading({ narrow: true });
    api('/api/subs-public/manage/' + encodeURIComponent(id) + '?key=' + encodeURIComponent(key),
      { public: true }).then(function (j) {
      if (seq !== routeSeq) return;
      var sub = obj(j, 'subscription');
      var plan = obj(sub, 'plan');
      if (!Object.keys(plan).length) plan = obj(j, 'plan');
      var st = statusOf(sub);
      var merchant = pick(plan, ['merchantName', 'businessName', 'shopName']) ||
        pick(j, ['merchantName', 'businessName', 'shopName']);
      var amt = amountOf(sub) !== '' ? amountOf(sub) : amountOf(plan);
      var pay = payUrlOf(j) || payUrlOf(sub);
      var cancelled = isCancelled(st);
      var kv = [
        [T('প্ল্যান', 'Plan'), planNameOf(sub) !== T('সাবস্ক্রিপশন প্ল্যান', 'Subscription plan')
          ? planNameOf(sub) : planNameOf(plan)],
        [T('পরিমাণ', 'Amount'), amt !== '' ? tk(amt) + ' / ' + cycleLabel(plan) : ''],
        [T('পরের বিলিং', 'Next billing'), nextBillingOf(sub) ? fmtDay(nextBillingOf(sub)) : ''],
        [T('শুরু হয়েছে', 'Started'), pick(sub, ['startedAt', 'createdAt', 'startDate'])
          ? fmtDay(pick(sub, ['startedAt', 'createdAt', 'startDate'])) : '']
      ].filter(function (r) { return r[1]; });
      shell(
        '<section class="sb-card sb-hero">' +
          '<div class="sb-hero-ic">' + ic('refresh', 32) + '</div>' +
          (merchant ? '<p class="sb-muted" style="margin:0">' + esc(merchant) + '</p>' : '') +
          '<h1>' + T('আপনার সাবস্ক্রিপশন', 'Your subscription') + '</h1>' +
          '<p>' + badge(st) + '</p>' +
          '<ul class="sb-kv">' + kv.map(function (r) {
            return '<li><span class="sb-k">' + esc(r[0]) + '</span>' +
              '<span class="sb-v">' + esc(r[1]) + '</span></li>';
          }).join('') + '</ul>' +
        '</section>' +
        honestBanner() +
        '<section class="sb-card" id="sb-mg-box"><h2>' + ic('settings', 18) +
          T('সাবস্ক্রিপশন পরিচালনা করুন', 'Manage your subscription') + '</h2>' +
          (cancelled
            ? '<p class="sb-muted">' + T(
                'এই সাবস্ক্রিপশনটি বাতিল করা আছে। আবার চালু করতে নিচের রিনিউ বাটনে পেমেন্ট করুন।',
                'This subscription is cancelled. Pay with the renew button below to start it again.') + '</p>'
            : isPastDue(st)
              ? '<p class="sb-muted">' + T(
                  'রিনিউয়াল পেমেন্ট বকেয়া আছে। এখনই পেমেন্ট করলে সাবস্ক্রিপশন চালু থাকবে।',
                  'Your renewal payment is past due. Pay now to keep the subscription active.') + '</p>'
              : '<p class="sb-muted">' + T(
                  'রিনিউয়ালের আগে রিমাইন্ডার ও এক-ক্লিক পে লিংক পাবেন। চাইলে আগেই রিনিউ করতে পারেন, অথবা যেকোনো সময় বাতিল করতে পারেন।',
                  'You will get a reminder with a one-click pay link before renewal. You can also renew early, or cancel anytime.') + '</p>') +
          (pay && !cancelled
            ? '<p><a class="sb-btn big" href="' + esc(pay) + '">' + ic('wallet', 17) +
              T('এখনই পেমেন্ট / রিনিউ করুন', 'Pay / renew now') + '</a></p>' : '') +
          '<p class="sb-actions">' +
            '<button type="button" class="sb-btn" id="sb-mg-renew">' + ic('refresh', 16) +
              T('রিনিউ করুন (পে লিংক নিন)', 'Renew (get pay link)') + '</button>' +
            (!cancelled
              ? '<button type="button" class="sb-btn danger" id="sb-mg-cancel">' + ic('x', 16) +
                T('সাবস্ক্রিপশন বাতিল করুন', 'Cancel subscription') + '</button>' : '') +
          '</p><div id="sb-mg-msg"></div></section>' +
        '<p class="sb-muted sb-center">' + ic('shield', 15) + ' ' +
          T('Kryo Pay দিয়ে নিরাপদ পেমেন্ট।', 'Secure payments by Kryo Pay.') + '</p>',
        { narrow: true });

      var msg = function (html) { var m = $('sb-mg-msg'); if (m) m.innerHTML = html; };
      var renewBtn = $('sb-mg-renew');
      if (renewBtn) renewBtn.onclick = function () {
        var done = busy(renewBtn, T('পে লিংক তৈরি হচ্ছে…', 'Creating your pay link…'));
        api('/api/subs-public/manage/' + encodeURIComponent(id) + '/renew?key=' + encodeURIComponent(key),
          { public: true, body: { key: key } }).then(function (res) {
          var url = payUrlOf(res);
          if (url) {
            msg('<p><a class="sb-btn big" href="' + esc(url) + '">' + ic('wallet', 17) +
              T('পেমেন্ট সম্পন্ন করুন', 'Complete payment') + '</a></p>' +
              copyRow(T('পে লিংক', 'Pay link'), url));
            toast(T('পে লিংক তৈরি হয়েছে', 'Pay link ready'));
          } else {
            toast(T('রিনিউয়াল অনুরোধ পাঠানো হয়েছে', 'Renewal request sent'));
            managePage(id, key);
          }
          done();
        }).catch(function (e) { toast(e.message, 1); done(); });
      };
      var cancelBtn = $('sb-mg-cancel');
      if (cancelBtn) cancelBtn.onclick = function () {
        if (!window.confirm(T(
          'সাবস্ক্রিপশন বাতিল করবেন? আর রিনিউয়াল রিমাইন্ডার আসবে না।',
          'Cancel your subscription? You will stop receiving renewal reminders.'))) return;
        var done = busy(cancelBtn, T('বাতিল হচ্ছে…', 'Cancelling…'));
        api('/api/subs-public/manage/' + encodeURIComponent(id) + '/cancel?key=' + encodeURIComponent(key),
          { public: true, body: { key: key } }).then(function () {
          toast(T('সাবস্ক্রিপশন বাতিল হয়েছে', 'Subscription cancelled'));
          managePage(id, key);
        }).catch(function (e) { toast(e.message, 1); done(); });
      };
    }).catch(function (e) {
      if (seq === routeSeq) {
        errCard(e, { narrow: true },
          '#/manage-sub/' + encodeURIComponent(id) + '?key=' + encodeURIComponent(key));
      }
    });
  }

  /* ================= MENU + ROUTER ================= */
  function injectMenu() {
    if (!/^#\/dashboard/.test(KP_LOC.hash) || !localStorage.getItem('tok')) return;
    var nav = document.querySelector('.menu-items');
    if (!nav || document.getElementById('sb-nav-subs')) return;
    var a = document.createElement('a');
    a.id = 'sb-nav-subs'; a.href = '#/subscriptions'; a.className = 'menu-item';
    a.innerHTML = ic('refresh', 17) + '<span>' + T('সাবস্ক্রিপশন', 'Subscriptions') + '</span>';
    nav.appendChild(a);
  }
  function route() {
    var h = KP_LOC.hash.replace(/^#\//, '');
    var parts = h.split('?');
    var s = parts[0].split('/');
    var query = {};
    (parts[1] || '').split('&').forEach(function (kv) {
      var i = kv.indexOf('=');
      if (i > 0) query[decodeURIComponent(kv.slice(0, i))] = decodeURIComponent(kv.slice(i + 1));
    });
    if (s[0] === 'subscriptions') return subscriptionsPage();
    if (s[0] === 'subscribe' && s[1]) return subscribePage(decodeURIComponent(s.slice(1).join('/')));
    if (s[0] === 'subscribe') {
      routeSeq++;
      return errCard(new Error(T(
        'এই লিংকে প্ল্যানের আইডি নেই। বিক্রেতার পাঠানো পুরো লিংকটি খুলুন।',
        'This link is missing the plan ID. Open the full link the seller sent you.')),
        { narrow: true });
    }
    if (s[0] === 'manage-sub' && s[1]) {
      return managePage(decodeURIComponent(s.slice(1).join('/')), query.key || '');
    }
    routeSeq++; /* leaving subscriptions: cancel pending renders */
    setTimeout(injectMenu, 350);
  }
  window.addEventListener('hashchange', route);
  /* app.js re-renders only its own routes on language switch; re-render ours. */
  document.addEventListener('click', function (ev) {
    if (ev.target.closest && ev.target.closest('[data-lang]') &&
        /^#\/(subscriptions|subscribe|manage-sub)(\/|$|\?)/.test(KP_LOC.hash)) {
      setTimeout(route, 0);
    }
  });
  setInterval(injectMenu, 1500);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', route);
  else route();
})();
