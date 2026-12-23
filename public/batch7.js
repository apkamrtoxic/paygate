/* Kryo Pay batch 7 — payment page builder, public pay page, queues/downloads.
   Routes: #/page-builder (seller) · #/pay/<slug> (public) · #/queues (seller)
   Self-contained module like sixth6.js: app.js keeps api()/toast()/page()
   inside its IIFE, so this file carries its own copies and only relies on
   window.PG_API (config.js), window.svgIcon/window.ICONS (icons.js) and,
   when present, window.PGH.langSwitch (app.js). Menu entries are injected
   into the dashboard .menu-items bar (mobilemenu.js picks them up too). */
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
    d.className = 'b7-toast' + (bad ? ' bad' : '');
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
    var b = ev.target.closest && ev.target.closest('[data-b7-copy]');
    if (b) copyText(b.getAttribute('data-b7-copy'));
  });

  /* Public link always on the main frontend URL (same rule as app.js pubUrl). */
  var pubUrl = function (h) { var base=/vercel\.app$/i.test(location.hostname)?'https://kryopay.kesug.com':location.origin; var m=String(h||'').match(/^#\/(c|invoice|pay|shop|subscribe|receipt)\/(.+)$/); if(m){var map={c:'p',invoice:'i',pay:'pay',shop:'s',subscribe:'sub',receipt:'r'};return base+'/'+map[m[1]]+'/'+m[2];} if(/^\/(p|i|pay|s|sub|r)\//.test(String(h||''))) return base+h; return base+'/users/dashboard'+h; };
  var safeColor = function (c) {
    c = String(c || '').trim();
    return /^#[0-9a-fA-F]{6}$/.test(c) ? c : '#0f766e';
  };
  var onColor = function (hex) { /* readable text on the brand colour */
    var n = parseInt(hex.slice(1), 16);
    var lum = (0.299 * (n >> 16 & 255) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255)) / 255;
    return lum > 0.72 ? '#111827' : '#ffffff';
  };
  var safeLogo = function (u) {
    u = String(u || '').trim();
    return /^(https?:\/\/|data:image\/(png|jpe?g|webp|svg\+xml);)/i.test(u) ? u : '';
  };
  var fmtWhen = function (v) {
    if (v == null || v === '') return '—';
    var d = new Date(v);
    return isNaN(d.getTime()) ? String(v) : d.toLocaleString(bn() ? 'bn-BD' : 'en-GB');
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
      ? '<nav class="b7-tabs" aria-label="' + T('ব্যাচ ৭', 'Batch 7') + '">' +
        '<a href="/users/dashboard">' + ic('home', 16) + T('ড্যাশবোর্ড', 'Dashboard') + '</a>' +
        '<a href="/users/page-builder"' + (opts.tab === 'builder' ? ' class="on" aria-current="page"' : '') + '>' +
          ic('shop', 16) + T('পেমেন্ট পেজ', 'Payment page') + '</a>' +
        '<a href="/users/queues"' + (opts.tab === 'queues' ? ' class="on" aria-current="page"' : '') + '>' +
          ic('activity', 16) + T('কিউ ও ডাউনলোড', 'Queues & downloads') + '</a></nav>'
      : '';
    root().innerHTML =
      '<header class="topbar' + (opts.user ? ' wide' : '') + '">' +
      '<a class="brand" href="index.html" aria-label="Kryo Pay"><img class="logo-mark" src="assets/brand/logo-mark.png" alt="Kryo Pay" width="38" height="38"><span class="brand-name">Kryo Pay</span></a>' +
      '<div class="tr">' + lang +
      '<button type="button" class="theme-btn" data-theme-toggle aria-label="' + T('ডার্ক মোড', 'Dark mode') + '">' +
        ic(localStorage.getItem('theme') === 'dark' ? 'sun' : 'moon', 17) + '</button>' + out + '</div></header>' +
      '<main class="b7-wrap' + (opts.narrow ? ' narrow' : '') + '">' + tabs + inner + '</main>';
    window.scrollTo(0, 0);
  }
  var loading = function (opts) {
    shell('<div class="b7-card b7-center"><p class="b7-muted">' +
      T('লোড হচ্ছে…', 'Loading…') + '</p></div>', opts);
  };
  var errCard = function (e, opts, retryHash) {
    shell('<div class="b7-card b7-center"><div class="b7-err-ic">' + ic('alert', 26) + '</div>' +
      '<h1>' + T('কিছু একটা সমস্যা হয়েছে', 'Something went wrong') + '</h1>' +
      '<p class="b7-err">' + esc(e.message || e) + '</p>' +
      '<p class="b7-actions">' +
      (retryHash ? '<a class="b7-btn" href="' + retryHash + '">' + ic('refresh', 16) + T('আবার চেষ্টা করুন', 'Try again') + '</a>' : '') +
      '<a class="b7-btn ghost" href="index.html">' + T('হোমে ফিরুন', 'Back home') + '</a></p></div>', opts);
  };
  function requireLogin() {
    if (localStorage.getItem('tok')) return true;
    KP_LOC.hash = '#/login';
    return false;
  }

  /* ================= PAGE BUILDER ================= */
  var PRESETS = ['#0f766e', '#16a34a', '#2563eb', '#7c3aed', '#db2777', '#ea580c', '#111827', '#b45309'];
  function parseAmounts(s) {
    var seen = {}, out = [];
    String(s || '').split(/[,\s]+/).forEach(function (x) {
      var n = Number(x);
      if (isFinite(n) && n > 0 && !seen[n] && out.length < 12) { seen[n] = 1; out.push(n); }
    });
    return out;
  }
  function brandHead(p) {
    var logo = safeLogo(p.logo);
    var initial = esc(String(p.title || 'K').trim().charAt(0).toUpperCase() || 'K');
    return '<div class="b7-brand">' +
      (logo ? '<img class="b7-logo" src="' + esc(logo) + '" alt="" onerror="this.remove()">'
            : '<span class="b7-logo b7-logo-fallback" aria-hidden="true">' + initial + '</span>') +
      '<div><h1>' + esc(p.title || T('পেমেন্ট করুন', 'Make a payment')) + '</h1>' +
      (p.subtitle ? '<p>' + esc(p.subtitle) + '</p>' : '') +
      (p.merchant ? '<p class="b7-merchant">' + ic('store', 14) + esc(p.merchant) + '</p>' : '') +
      '</div></div>';
  }
  function previewCard(p) {
    var color = safeColor(p.color);
    var chips = (p.amounts || []).map(function (a, i) {
      return '<span class="b7-chip' + (i === 0 ? ' on' : '') + '">' + tk(a) + '</span>';
    }).join('');
    return '<div class="b7-paycard" style="--b7-brand:' + color + ';--b7-on-brand:' + onColor(color) + '">' +
      brandHead(p) +
      (chips ? '<div class="b7-chips">' + chips + '</div>' : '') +
      (p.allowCustom ? '<div class="b7-fake-input">' + T('নিজের পরিমাণ লিখুন (৳)', 'Enter your amount (৳)') + '</div>' : '') +
      '<div class="b7-fake-input">' + T('আপনার নাম', 'Your name') + '</div>' +
      '<div class="b7-fake-input">' + T('মোবাইল নম্বর', 'Mobile number') + '</div>' +
      '<span class="b7-btn big b7-pay-btn">' + ic('lock', 17) + T('পেমেন্ট করুন', 'Pay now') +
        ((p.amounts || [])[0] ? ' · ' + tk(p.amounts[0]) : '') + '</span>' +
      '<p class="b7-secure">' + ic('shield', 14) + T('Kryo Pay দিয়ে নিরাপদ পেমেন্ট', 'Secure payment by Kryo Pay') + '</p></div>';
  }

  function builder() {
    if (!requireLogin()) return;
    var seq = ++routeSeq;
    loading({ user: true, tab: 'builder' });
    api('/api/b7/page').then(function (j) {
      if (seq !== routeSeq) return;
      var p = (j && j.page) || {};
      var state = {
        slug: p.slug || '', title: p.title || '', subtitle: p.subtitle || '',
        logo: p.logo || '', color: safeColor(p.color),
        amounts: Array.isArray(p.amounts) ? p.amounts : [],
        allowCustom: p.allowCustom !== false, enabled: p.enabled !== false,
        url: p.url || ''
      };
      var link = function () {
        return state.url || (state.slug ? pubUrl('#/pay/' + encodeURIComponent(state.slug)) : '');
      };
      shell(
        '<div class="b7-head"><h1>' + ic('shop', 24) + T('পেমেন্ট পেজ বিল্ডার', 'Payment page builder') + '</h1>' +
        '<p class="b7-muted">' + T('নিজের ব্র্যান্ডের একটা পেমেন্ট পেজ বানান — লিংকটা শেয়ার করলেই গ্রাহক পরিমাণ বেছে পেমেন্ট করতে পারবেন।',
          'Build your own branded payment page — share the link and customers pick an amount and pay.') + '</p></div>' +
        '<div class="b7-grid">' +
        '<form class="b7-card" id="b7-form" novalidate>' +
          '<label class="b7-field"><span>' + T('পেজের নাম (টাইটেল)', 'Page title') + ' *</span>' +
            '<input name="title" maxlength="80" required value="' + esc(state.title) + '" placeholder="' +
            T('যেমন: রহিম স্টোরে পেমেন্ট করুন', 'e.g. Pay Rahim Store') + '"></label>' +
          '<label class="b7-field"><span>' + T('ছোট বিবরণ (সাবটাইটেল)', 'Subtitle') + '</span>' +
            '<input name="subtitle" maxlength="140" value="' + esc(state.subtitle) + '" placeholder="' +
            T('যেমন: অর্ডার বা সার্ভিসের জন্য পেমেন্ট', 'e.g. Payment for orders or services') + '"></label>' +
          '<label class="b7-field"><span>' + T('লিংকের নাম (slug)', 'Link name (slug)') + ' *</span>' +
            '<input name="slug" maxlength="50" required value="' + esc(state.slug) + '" placeholder="rahim-store" ' +
            'pattern="[a-z0-9][a-z0-9-]*" autocapitalize="none" autocomplete="off">' +
            '<small>' + T('শুধু ছোট হাতের ইংরেজি অক্ষর, সংখ্যা আর হাইফেন (-)। লিংক হবে: ', 'Lowercase letters, numbers and hyphens only. Your link: ') +
            '<code id="b7-slug-preview"></code></small></label>' +
          '<label class="b7-field"><span>' + T('লোগো URL', 'Logo URL') + '</span>' +
            '<input name="logo" value="' + esc(/^data:/.test(state.logo) ? '' : state.logo) + '" placeholder="https://…/logo.png" inputmode="url">' +
            '<small>' + T('অথবা ছবি আপলোড করুন (PNG/JPG/WEBP, সর্বোচ্চ ২৫৬ KB):', 'Or upload an image (PNG/JPG/WEBP, max 256 KB):') + '</small>' +
            '<input type="file" id="b7-logo-file" accept="image/png,image/jpeg,image/webp"></label>' +
          '<div class="b7-field"><span>' + T('ব্র্যান্ড রঙ', 'Brand colour') + '</span>' +
            '<div class="b7-color-row"><input type="color" name="color" value="' + state.color + '" aria-label="' + T('রঙ বাছুন', 'Pick a colour') + '">' +
            '<input name="colorHex" value="' + state.color + '" maxlength="7" aria-label="Hex">' +
            PRESETS.map(function (c) {
              return '<button type="button" class="b7-swatch" data-color="' + c + '" style="background:' + c +
                '" aria-label="' + c + '"></button>';
            }).join('') + '</div></div>' +
          '<label class="b7-field"><span>' + T('নির্ধারিত পরিমাণ (কমা দিয়ে আলাদা করুন)', 'Preset amounts (comma separated)') + '</span>' +
            '<input name="amounts" value="' + esc(state.amounts.join(', ')) + '" placeholder="100, 250, 500, 1000" inputmode="decimal">' +
            '<small>' + T('সর্বোচ্চ ১২টি। খালি রাখলে শুধু নিজের পরিমাণ লেখার অপশন থাকবে (চালু থাকলে)।',
              'Up to 12. Leave empty for custom amount only (if enabled below).') + '</small></label>' +
          '<label class="b7-switch"><input type="checkbox" name="allowCustom"' + (state.allowCustom ? ' checked' : '') + '><s></s>' +
            '<span>' + T('গ্রাহক নিজের পরিমাণ লিখতে পারবেন', 'Allow customers to enter a custom amount') + '</span></label>' +
          '<label class="b7-switch"><input type="checkbox" name="enabled"' + (state.enabled ? ' checked' : '') + '><s></s>' +
            '<span>' + T('পেজ চালু আছে', 'Page is enabled') + '</span></label>' +
          '<p class="b7-err" id="b7-form-err" role="alert" hidden></p>' +
          '<button class="b7-btn big" type="submit" id="b7-save">' + ic('check', 17) + T('সেভ করুন', 'Save page') + '</button>' +
        '</form>' +
        '<div class="b7-side">' +
          '<div class="b7-card"><h2>' + ic('eye', 18) + T('লাইভ প্রিভিউ', 'Live preview') + '</h2>' +
            '<div id="b7-preview"></div></div>' +
          '<div class="b7-card"><h2>' + ic('link', 18) + T('পাবলিক লিংক', 'Public link') + '</h2>' +
            '<div id="b7-link-box"></div></div>' +
        '</div></div>', { user: true, tab: 'builder' });

      var form = document.getElementById('b7-form');
      var uploadedLogo = /^data:/.test(state.logo) ? state.logo : '';
      function read() {
        var fd = new FormData(form);
        var slug = String(fd.get('slug') || '').trim().toLowerCase()
          .replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');
        return {
          slug: slug,
          title: String(fd.get('title') || '').trim(),
          subtitle: String(fd.get('subtitle') || '').trim(),
          logo: String(fd.get('logo') || '').trim() || uploadedLogo,
          color: safeColor(fd.get('colorHex') || fd.get('color')),
          amounts: parseAmounts(fd.get('amounts')),
          allowCustom: !!form.allowCustom.checked,
          enabled: !!form.enabled.checked
        };
      }
      function paint() {
        var cur = read();
        document.getElementById('b7-preview').innerHTML = previewCard(cur);
        var sp = document.getElementById('b7-slug-preview');
        if (sp) sp.textContent = pubUrl('#/pay/' + (cur.slug || '…'));
        var url = state.url && cur.slug === state.slug ? state.url
          : (cur.slug ? pubUrl('#/pay/' + encodeURIComponent(cur.slug)) : '');
        document.getElementById('b7-link-box').innerHTML = url
          ? '<p class="b7-linkrow"><code>' + esc(url) + '</code></p>' +
            '<p class="b7-actions">' +
            '<button type="button" class="b7-btn ghost" data-b7-copy="' + esc(url) + '">' + ic('copy', 15) + T('লিংক কপি', 'Copy link') + '</button>' +
            '<a class="b7-btn ghost" href="' + esc(url) + '" target="_blank" rel="noopener">' + ic('eye', 15) + T('পেজ খুলুন', 'Open page') + '</a>' +
            '<a class="b7-btn ghost" href="https://wa.me/?text=' + encodeURIComponent(url) + '" target="_blank" rel="noopener">' + ic('share', 15) + 'WhatsApp</a></p>' +
            '<div id="b7-qr"></div>' +
            (cur.enabled ? '' : '<p class="b7-muted">' + ic('alert', 14) + ' ' +
              T('পেজ বন্ধ আছে — সেভ করার পর লিংক কাজ করবে না, যতক্ষণ না চালু করেন।',
                'The page is disabled — after saving, the link will not work until you enable it.') + '</p>')
          : '<p class="b7-muted">' + T('slug দিলেই লিংক তৈরি হবে। সেভ করার পর লিংকটা সক্রিয় হবে।',
              'Enter a slug to get your link. It goes live after you save.') + '</p>';
        paintQr(url);
      }
      function paintQr(url) { /* only if a QR library global exists; none ships today */
        var box = document.getElementById('b7-qr');
        if (!box || !url) return;
        try {
          if (window.QRCode && window.QRCode.toCanvas) {
            var cv = document.createElement('canvas');
            box.appendChild(cv);
            window.QRCode.toCanvas(cv, url, { width: 168, margin: 1 });
          } else if (typeof window.QRCode === 'function') {
            new window.QRCode(box, { text: url, width: 168, height: 168 });
          } else if (typeof window.makeQrSvg === 'function') {
            box.innerHTML = window.makeQrSvg(url);
          }
        } catch (e) { box.innerHTML = ''; }
      }
      form.addEventListener('input', function (ev) {
        if (ev.target.name === 'color') form.colorHex.value = ev.target.value;
        if (ev.target.name === 'colorHex' && /^#[0-9a-fA-F]{6}$/.test(ev.target.value)) form.color.value = ev.target.value;
        if (ev.target.name === 'logo' && ev.target.value.trim()) uploadedLogo = '';
        paint();
      });
      form.addEventListener('change', paint);
      form.querySelectorAll('.b7-swatch').forEach(function (b) {
        b.onclick = function () { form.color.value = b.dataset.color; form.colorHex.value = b.dataset.color; paint(); };
      });
      document.getElementById('b7-logo-file').addEventListener('change', function (ev) {
        var f = ev.target.files && ev.target.files[0];
        if (!f) return;
        if (f.size > 256 * 1024) { toast(T('ছবি ২৫৬ KB-এর বেশি — ছোট ছবি দিন বা URL ব্যবহার করুন', 'Image is over 256 KB — use a smaller image or a URL'), 1); ev.target.value = ''; return; }
        var r = new FileReader();
        r.onload = function () { uploadedLogo = String(r.result || ''); form.logo.value = ''; paint(); toast(T('লোগো যোগ হয়েছে — সেভ করলে চালু হবে', 'Logo added — save to apply it')); };
        r.onerror = function () { toast(T('ছবি পড়া যায়নি', 'Could not read that image'), 1); };
        r.readAsDataURL(f);
      });
      form.onsubmit = function (ev) {
        ev.preventDefault();
        var cur = read();
        var errEl = document.getElementById('b7-form-err');
        var fail = function (m) { errEl.textContent = m; errEl.hidden = false; toast(m, 1); };
        errEl.hidden = true;
        if (!cur.title) return fail(T('পেজের নাম দিন', 'Enter a page title'));
        if (!/^[a-z0-9][a-z0-9-]{1,48}$/.test(cur.slug)) {
          return fail(T('slug ঠিক করুন: ২–৪৯ অক্ষর, ছোট হাতের ইংরেজি/সংখ্যা/হাইফেন, অক্ষর বা সংখ্যা দিয়ে শুরু',
            'Fix the slug: 2–49 chars, lowercase letters/numbers/hyphens, starting with a letter or number'));
        }
        if (cur.logo && !safeLogo(cur.logo)) return fail(T('লোগো URL ঠিক নয় (https:// দিয়ে শুরু হতে হবে)', 'Logo URL looks invalid (must start with https://)'));
        if (!cur.amounts.length && !cur.allowCustom) {
          return fail(T('অন্তত একটা নির্ধারিত পরিমাণ দিন, অথবা নিজের পরিমাণের অপশন চালু করুন',
            'Add at least one preset amount, or allow custom amounts'));
        }
        var btn = document.getElementById('b7-save');
        btn.disabled = true;
        btn.innerHTML = ic('loader', 17) + T('সেভ হচ্ছে…', 'Saving…');
        api('/api/b7/page', { body: cur }).then(function (j) {
          var saved = (j && j.page) || cur;
          state = Object.assign({}, cur, saved, { color: safeColor(saved.color || cur.color) });
          form.slug.value = state.slug || cur.slug;
          toast(T('পেমেন্ট পেজ সেভ হয়েছে', 'Payment page saved'));
          paint();
        }).catch(function (e) { fail(e.message); }).then(function () {
          btn.disabled = false;
          btn.innerHTML = ic('check', 17) + T('সেভ করুন', 'Save page');
        });
      };
      paint();
    }).catch(function (e) {
      if (seq === routeSeq) errCard(e, { user: true, tab: 'builder' }, '#/page-builder');
    });
  }

  /* ================= PUBLIC PAY PAGE ================= */
  function payPage(slug) {
    var seq = ++routeSeq;
    loading({ narrow: true });
    api('/api/b7-public/page/' + encodeURIComponent(slug), { public: true }).then(function (j) {
      if (seq !== routeSeq) return;
      var p = (j && j.page) || {};
      if (p.enabled === false) {
        return errCard(new Error(T('এই পেমেন্ট পেজটি এখন বন্ধ আছে। মার্চেন্টের সাথে যোগাযোগ করুন।',
          'This payment page is currently disabled. Please contact the merchant.')), { narrow: true });
      }
      p.merchant = typeof p.merchant === 'string' ? p.merchant
        : (p.merchant && (p.merchant.name || p.merchant.shopName)) || '';
      p.amounts = (Array.isArray(p.amounts) ? p.amounts : [])
        .map(Number).filter(function (n) { return isFinite(n) && n > 0; });
      var color = safeColor(p.color);
      var selected = p.amounts.length ? p.amounts[0] : null;
      shell(
        '<form class="b7-paycard" id="b7-pay" style="--b7-brand:' + color + ';--b7-on-brand:' + onColor(color) + '" novalidate>' +
        brandHead(p) +
        (p.amounts.length
          ? '<div class="b7-field"><span>' + T('পরিমাণ বাছুন', 'Choose an amount') + '</span>' +
            '<div class="b7-chips" role="group" aria-label="' + T('পরিমাণ', 'Amount') + '">' +
            p.amounts.map(function (a) {
              return '<button type="button" class="b7-chip" data-amt="' + a + '" aria-pressed="false">' + tk(a) + '</button>';
            }).join('') + '</div></div>'
          : '') +
        (p.allowCustom
          ? '<label class="b7-field"><span>' + T('অথবা নিজের পরিমাণ লিখুন (৳)', 'Or enter your own amount (৳)') + '</span>' +
            '<input name="custom" type="number" min="1" step="any" inputmode="decimal" placeholder="500"></label>'
          : '') +
        '<label class="b7-field"><span>' + T('আপনার নাম', 'Your name') + ' *</span>' +
          '<input name="name" required maxlength="80" autocomplete="name"></label>' +
        '<label class="b7-field"><span>' + T('মোবাইল নম্বর', 'Mobile number') + ' *</span>' +
          '<input name="phone" required maxlength="20" inputmode="tel" autocomplete="tel" placeholder="01XXXXXXXXX"></label>' +
        '<label class="b7-field"><span>' + T('ইমেইল (ঐচ্ছিক)', 'Email (optional)') + '</span>' +
          '<input name="email" type="email" maxlength="120" autocomplete="email"></label>' +
        '<label class="b7-field"><span>' + T('নোট (ঐচ্ছিক)', 'Note (optional)') + '</span>' +
          '<textarea name="note" maxlength="300" rows="2" placeholder="' +
          T('যেমন: অর্ডার নম্বর / কীসের জন্য পেমেন্ট', 'e.g. order number / what this payment is for') + '"></textarea></label>' +
        '<p class="b7-err" id="b7-pay-err" role="alert" hidden></p>' +
        '<button class="b7-btn big b7-pay-btn" type="submit" id="b7-pay-btn"></button>' +
        '<p class="b7-secure">' + ic('shield', 14) +
          T('পরের ধাপে bKash/Nagad/Rocket/ব্যাংকসহ পছন্দের মাধ্যমে পেমেন্ট শেষ করবেন। Kryo Pay দিয়ে নিরাপদ পেমেন্ট।',
            'Next you will finish paying with bKash/Nagad/Rocket/bank or another method. Secure payment by Kryo Pay.') + '</p>' +
        '</form>', { narrow: true });

      var form = document.getElementById('b7-pay');
      var btn = document.getElementById('b7-pay-btn');
      var errEl = document.getElementById('b7-pay-err');
      function amount() {
        var custom = form.custom ? Number(form.custom.value) : NaN;
        if (isFinite(custom) && custom > 0) return custom;
        return selected;
      }
      function paintBtn() {
        var a = amount();
        form.querySelectorAll('.b7-chip').forEach(function (c) {
          var on = Number(c.dataset.amt) === selected && !(form.custom && Number(form.custom.value) > 0);
          c.classList.toggle('on', on);
          c.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        btn.innerHTML = ic('lock', 17) + T('পেমেন্ট করুন', 'Pay now') + (a ? ' · ' + tk(a) : '');
      }
      form.querySelectorAll('.b7-chip').forEach(function (c) {
        c.onclick = function () {
          selected = Number(c.dataset.amt);
          if (form.custom) form.custom.value = '';
          paintBtn();
        };
      });
      if (form.custom) form.custom.addEventListener('input', paintBtn);
      paintBtn();
      form.onsubmit = function (ev) {
        ev.preventDefault();
        var fd = new FormData(form);
        var a = amount();
        var fail = function (m) { errEl.textContent = m; errEl.hidden = false; toast(m, 1); };
        errEl.hidden = true;
        if (!a || !(a > 0)) return fail(T('পরিমাণ বাছুন বা লিখুন', 'Choose or enter an amount'));
        if (!String(fd.get('name') || '').trim()) return fail(T('আপনার নাম লিখুন', 'Enter your name'));
        if (!String(fd.get('phone') || '').trim()) return fail(T('মোবাইল নম্বর লিখুন', 'Enter your mobile number'));
        btn.disabled = true;
        btn.innerHTML = ic('loader', 17) + T('চেকআউট তৈরি হচ্ছে…', 'Preparing checkout…');
        api('/api/b7-public/page/' + encodeURIComponent(slug) + '/pay', {
          public: true,
          body: {
            amount: a,
            name: String(fd.get('name') || '').trim(),
            email: String(fd.get('email') || '').trim(),
            phone: String(fd.get('phone') || '').trim(),
            note: String(fd.get('note') || '').trim()
          }
        }).then(function (j) {
          var u = (j && (j.checkoutUrl || j.url)) || '';
          if (u && u.indexOf('#/') > -1) { KP_LOC.hash = u.slice(u.indexOf('#')); return; }
          if (/^https?:\/\//i.test(u)) { location.href = u; return; }
          if (j && j.ref) { KP_LOC.hash = '#/c/' + encodeURIComponent(j.ref); return; }
          throw new Error(T('চেকআউট লিংক পাওয়া যায়নি — মার্চেন্টের সাথে যোগাযোগ করুন',
            'No checkout link was returned — please contact the merchant'));
        }).catch(function (e) {
          fail(e.message);
          btn.disabled = false;
          paintBtn();
        });
      };
    }).catch(function (e) {
      if (seq === routeSeq) errCard(e, { narrow: true }, '#/pay/' + encodeURIComponent(slug));
    });
  }

  /* ================= QUEUES + DOWNLOADS ================= */
  function queueRows(items) {
    if (!Array.isArray(items) || !items.length) {
      return '<p class="b7-muted">' + T('সাম্প্রতিক কিছু নেই', 'Nothing recent') + '</p>';
    }
    return '<ul class="b7-rows">' + items.slice(0, 15).map(function (x) {
      x = x || {};
      var title = x.type || x.event || x.kind || x.name || x.to || x.url || x.id || '—';
      var status = String(x.status || (x.dead ? 'dead' : '') || '');
      var when = x.nextAt || x.runAt || x.createdAt || x.at || x.updatedAt;
      var meta = [];
      if (x.attempts != null) meta.push(T('চেষ্টা', 'attempts') + ': ' + x.attempts);
      if (when) meta.push(fmtWhen(when));
      if (x.error) meta.push(String(x.error).slice(0, 140));
      return '<li><div class="b7-row-main"><b>' + esc(title) + '</b>' +
        (meta.length ? '<small>' + esc(meta.join(' · ')) + '</small>' : '') + '</div>' +
        (status ? '<span class="b7-badge' + (/dead|fail|error/i.test(status) ? ' bad' : /done|sent|ok/i.test(status) ? ' ok' : '') + '">' +
          esc(status) + '</span>' : '') + '</li>';
    }).join('') + '</ul>';
  }
  function statCard(icon, title, q) {
    q = q || {};
    return '<section class="b7-card"><h2>' + ic(icon, 18) + esc(title) + '</h2>' +
      '<div class="b7-stats">' +
      '<div class="b7-stat"><b>' + esc(q.pending == null ? '—' : q.pending) + '</b><span>' + T('অপেক্ষমাণ', 'Pending') + '</span></div>' +
      '<div class="b7-stat' + (Number(q.dead) > 0 ? ' bad' : '') + '"><b>' + esc(q.dead == null ? '—' : q.dead) + '</b><span>' + T('ব্যর্থ (dead)', 'Dead') + '</span></div>' +
      '</div><h3>' + T('সাম্প্রতিক', 'Recent') + '</h3>' + queueRows(q.recent) + '</section>';
  }
  function resultText(label, v) {
    if (v == null) return '';
    if (typeof v === 'number' || typeof v === 'string') return label + ': ' + v;
    var parts = [];
    ['sent', 'processed', 'ok', 'done', 'failed', 'dead', 'pending', 'skipped'].forEach(function (k) {
      if (v[k] != null) parts.push(k + ' ' + v[k]);
    });
    return label + ': ' + (parts.length ? parts.join(', ') : T('সম্পন্ন', 'done'));
  }
  function queues() {
    if (!requireLogin()) return;
    var seq = ++routeSeq;
    loading({ user: true, tab: 'queues' });
    Promise.all([
      api('/api/b7/queues'),
      api('/api/b7/downloads').catch(function () { return { items: null }; })
    ]).then(function (rs) {
      if (seq !== routeSeq) return;
      var j = rs[0] || {}, cron = j.cron || {};
      var items = rs[1] && rs[1].items;
      var woo = Array.isArray(items) ? items.filter(function (x) { return /woo/i.test((x.name || '') + ' ' + (x.url || '')); })[0] : null;
      var wooUrl = (woo && woo.url) || 'downloads/kryopay-woocommerce.zip';
      var dlRows = Array.isArray(items) && items.length
        ? '<ul class="b7-rows">' + items.map(function (x) {
            return '<li><div class="b7-row-main"><b>' + esc(x.name || x.url || '—') + '</b>' +
              ((x.desc || x.size) ? '<small>' + esc([x.desc, x.size].filter(Boolean).join(' · ')) + '</small>' : '') + '</div>' +
              (x.url ? '<a class="b7-btn ghost small" href="' + esc(x.url) + '" download>' + ic('download', 15) + T('ডাউনলোড', 'Download') + '</a>' : '') + '</li>';
          }).join('') + '</ul>'
        : '<p class="b7-muted">' + T('ডাউনলোড তালিকা পাওয়া যায়নি — নিচের WooCommerce প্লাগইন লিংকটি ব্যবহার করুন।',
            'The downloads list could not be loaded — use the WooCommerce plugin link below.') + '</p>';
      shell(
        '<div class="b7-head"><h1>' + ic('activity', 24) + T('কিউ ও ডাউনলোড', 'Queues & downloads') + '</h1>' +
        '<p class="b7-muted">' + T('Webhook আর ইমেইল পাঠানোর অপেক্ষমাণ কাজগুলো দেখুন, দরকার হলে এখনই প্রসেস করুন।',
          'See pending webhook and email deliveries, and process them now if needed.') + '</p></div>' +
        '<section class="b7-card b7-cron"><div><h2>' + ic('clock', 18) + T('অটো প্রসেস (cron)', 'Auto processing (cron)') + '</h2>' +
        '<p class="b7-muted">' + T('শেষ চলেছে:', 'Last run:') + ' <b>' + esc(fmtWhen(cron.lastRun)) + '</b>' +
        (cron.nextHint ? ' · ' + esc(cron.nextHint) : '') + '</p></div>' +
        '<p class="b7-actions"><button type="button" class="b7-btn" id="b7-process">' + ic('zap', 16) + T('এখনই প্রসেস করুন', 'Process now') + '</button>' +
        '<button type="button" class="b7-btn ghost" id="b7-refresh">' + ic('refresh', 16) + T('রিফ্রেশ', 'Refresh') + '</button></p>' +
        '<p class="b7-err" id="b7-q-err" role="alert" hidden></p></section>' +
        '<section class="b7-card"><h2>' + ic('clock', 18) + T('cron-job.org সেটআপ (ফ্রি, প্রতি ১০ মিনিট)', 'cron-job.org setup (free, every 10 minutes)') + '</h2>' +
        '<p class="b7-muted">' + T('1) cron-job.org-এ ফ্রি অ্যাকাউন্ট খুলুন। 2) Create cronjob: Title Kryo Pay, URL https://paygate-phi.vercel.app/api/cron/process/<আপনার CRON_SECRET> , Schedule: Every 10 minutes, Request method: GET। 3) আগে Vercel-এ CRON_SECRET env বসান (শুধু ইংরেজি অক্ষর ও সংখ্যা ব্যবহার করুন), তারপর URL-এর শেষে সেটাই বসান — header লাগবে না। CRON_SECRET না বসালে URL হবে শুধু https://paygate-phi.vercel.app/api/cron/process । 4) Save করে Test run দিন — {ok:true} এলে ঠিক আছে।',
          '1) Create a free cron-job.org account. 2) Create cronjob: Title Kryo Pay, URL https://paygate-phi.vercel.app/api/cron/process/<your CRON_SECRET> , Schedule: Every 10 minutes, Request method: GET. 3) First set the CRON_SECRET env in Vercel (letters and numbers only), then put that same value at the end of the URL — no header needed. If CRON_SECRET is not set, use plain https://paygate-phi.vercel.app/api/cron/process . 4) Save and Test run — {ok:true} means it works.') + '</p></section>' +
        '<div class="b7-grid b7-grid-2">' +
          statCard('send', T('Webhook কিউ', 'Webhook queue'), j.webhook) +
          statCard('mail', T('ইমেইল কিউ', 'Email queue'), j.email) +
        '</div>' +
        '<section class="b7-card b7-woo"><div class="b7-woo-ic">' + ic('shop', 26) + '</div><div>' +
          '<h2>' + T('WooCommerce প্লাগইন', 'WooCommerce plugin') + '</h2>' +
          '<p class="b7-muted">' + T('WordPress/WooCommerce দোকানে Kryo Pay যোগ করুন — প্লাগইন ইনস্টল করে API key বসালেই চেকআউট চালু।',
            'Add Kryo Pay to your WordPress/WooCommerce store — install the plugin, paste your API key, and checkout is live.') + '</p>' +
          '<p class="b7-actions"><a class="b7-btn" href="' + esc(wooUrl) + '" download>' + ic('download', 16) +
            T('প্লাগইন ডাউনলোড (.zip)', 'Download plugin (.zip)') + '</a></p></div></section>' +
        '<section class="b7-card"><h2>' + ic('download', 18) + T('সব ডাউনলোড', 'All downloads') + '</h2>' + dlRows + '</section>',
        { user: true, tab: 'queues' });
      document.getElementById('b7-refresh').onclick = queues;
      document.getElementById('b7-process').onclick = function () {
        var btn = this, errEl = document.getElementById('b7-q-err');
        errEl.hidden = true;
        btn.disabled = true;
        btn.innerHTML = ic('loader', 16) + T('প্রসেস হচ্ছে…', 'Processing…');
        api('/api/b7/queues/process', { body: {} }).then(function (r) {
          var msg = [resultText('Webhook', r && r.webhook), resultText('Email', r && r.email)]
            .filter(Boolean).join(' · ');
          toast(T('প্রসেস সম্পন্ন', 'Processing done') + (msg ? ' — ' + msg : ''));
          queues();
        }).catch(function (e) {
          errEl.textContent = e.message; errEl.hidden = false; toast(e.message, 1);
          btn.disabled = false;
          btn.innerHTML = ic('zap', 16) + T('এখনই প্রসেস করুন', 'Process now');
        });
      };
    }).catch(function (e) {
      if (seq === routeSeq) errCard(e, { user: true, tab: 'queues' }, '#/queues');
    });
  }

  /* ================= MENU + ROUTER ================= */
  function injectMenu() {
    if (!/^#\/dashboard/.test(KP_LOC.hash) || !localStorage.getItem('tok')) return;
    var nav = document.querySelector('.menu-items');
    if (!nav) return;
    [['b7-nav-builder', '#/page-builder', 'shop', T('পেমেন্ট পেজ বিল্ডার', 'Payment page builder')],
     ['b7-nav-queues', '#/queues', 'activity', T('কিউ ও ডাউনলোড', 'Queues & downloads')]
    ].forEach(function (x) {
      if (document.getElementById(x[0])) return;
      var a = document.createElement('a');
      a.id = x[0]; a.href = x[1]; a.className = 'menu-item';
      a.innerHTML = ic(x[2], 17) + '<span>' + esc(x[3]) + '</span>';
      nav.appendChild(a);
    });
  }
  function route() {
    var h = KP_LOC.hash.replace(/^#\//, '');
    var s = h.split('?')[0].split('/');
    if (s[0] === 'page-builder') return builder();
    if (s[0] === 'queues') return queues();
    if (s[0] === 'pay' && s[1]) return payPage(decodeURIComponent(s.slice(1).join('/')));
    if (s[0] === 'pay') {
      routeSeq++;
      return errCard(new Error(T('এই লিংকে পেজের নাম (slug) নেই। পুরো লিংকটি আবার কপি করে খুলুন।',
        'This link is missing the page name (slug). Copy the full link and open it again.')), { narrow: true });
    }
    routeSeq++; /* leaving batch7: cancel pending renders */
    setTimeout(injectMenu, 350);
  }
  window.addEventListener('hashchange', route);
  /* app.js re-renders only its own routes on language switch; re-render ours. */
  document.addEventListener('click', function (ev) {
    if (ev.target.closest && ev.target.closest('[data-lang]') &&
        /^#\/(page-builder|queues|pay)(\/|$)/.test(KP_LOC.hash)) {
      setTimeout(route, 0);
    }
  });
  setInterval(injectMenu, 1500);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', route);
  else route();
})();
