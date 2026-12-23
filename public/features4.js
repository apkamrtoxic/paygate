/* Kryo Pay fourth list: insight, recovery, bundles, segments, heatmap,
   thank-you, SEO, low stock, tracking, gift cards; admin onboarding, canned,
   revenue/method, geo, nudge, backup test, errors, usage, promo, social proof.
   Routes: #/insights, #/admin-insights, #/track/:ref, #/thanks/:ref */
(function () {
  'use strict';
  var API = (window.PG_API || '').replace(/\/$/, '');
  var bn = function () { return (localStorage.getItem('lang') || 'bn') !== 'en'; };
  var T = function (b, e) { return bn() ? b : e; };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var tk = function (n) { return '৳' + Number(n || 0).toLocaleString('en-IN'); };
  function api(path, opts, admin) {
    opts = opts || {};
    var tok = localStorage.getItem(admin ? 'atok' : 'tok') || '';
    return fetch(API + path, { method: opts.method || (opts.body ? 'POST' : 'GET'),
      headers: Object.assign({ 'Content-Type': 'application/json' },
        tok ? { Authorization: 'Bearer ' + tok } : {}),
      body: opts.body ? JSON.stringify(opts.body) : undefined })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) throw new Error((bn() ? (j.error_bn || j.error) : j.error) || ('HTTP ' + r.status)); return j; }); });
  }
  function toast(msg, bad) {
    var d = document.createElement('div'); d.className = 'f4-toast' + (bad ? ' bad' : '');
    d.textContent = msg; document.body.appendChild(d);
    setTimeout(function () { d.classList.add('show'); }, 10);
    setTimeout(function () { d.remove(); }, 3600);
  }
  function root(html) { var el = document.getElementById('root'); if (!el) return;
    el.innerHTML = '<main class="wrap wide f4-wrap">' + html + '</main>'; window.scrollTo(0, 0); }
  var card = function (t, inner) { return '<section class="card f4-card"><h2>' + t + '</h2>' + inner + '</section>'; };
  var field = function (label, inner) { return '<label class="f4-field"><span>' + label + '</span>' + inner + '</label>'; };
  var inp = function (id, val, ph) { return '<input id="' + id + '" value="' + esc(val || '') + '" placeholder="' + esc(ph || '') + '">'; };
  var val = function (id) { var e = document.getElementById(id); return e ? e.value.trim() : ''; };
  var table = function (heads, rows) { return '<div style="overflow:auto"><table class="f4-table"><tr>' +
    heads.map(function (h) { return '<th>' + h + '</th>'; }).join('') + '</tr>' + rows + '</table></div>'; };

  /* promo banner + social proof + client errors (all pages) */
  function promo() {
    if (/^#\/(c|admin|dashboard)/.test(location.hash)) return; /* never above checkout/admin/dashboard header */
    api('/api/f4-public/promo-banner').then(function (r) {
      if (!r.banner || !r.banner.enabled || document.getElementById('f4-promo')) return;
      var d = document.createElement('div'); d.id = 'f4-promo';
      d.style.background = r.banner.color || '#4f46e5';
      var text = bn() ? (r.banner.textBn || r.banner.text) : (r.banner.text || r.banner.textBn);
      d.innerHTML = r.banner.url ? '<a href="' + esc(r.banner.url) + '">' + esc(text) + '</a>' : esc(text);
      document.body.insertBefore(d, document.body.firstChild);
    }).catch(function () {});
  }
  function socialProof() {
    if (/^#\/(c|admin|dashboard)/.test(location.hash)) return; /* floating proof never over dashboard/save bars */
    api('/api/f4-public/social-proof').then(function (r) {
      if (!r.enabled || !r.items || !r.items.length) return;
      var i = 0, d = document.createElement('div'); d.id = 'f4-proof'; document.body.appendChild(d);
      function show() { var it = r.items[i % r.items.length]; i++;
        d.textContent = bn() ? (it.textBn || it.text) : it.text;
        d.classList.add('show');
        setTimeout(function () { d.classList.remove('show'); }, 5200); }
      setTimeout(show, 3500);
      setInterval(show, Math.max(8, r.intervalSec || 12) * 1000);
    }).catch(function () {});
  }
  window.addEventListener('error', function (e) {
    fetch(API + '/api/f4-public/client-error', { method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: String(e.message || 'error').slice(0, 300),
        path: location.pathname + location.hash }) }).catch(function () {});
  });

  /* ---------------- user page ---------------- */
  function userPage() {
    root('<p>' + T('লোড হচ্ছে…', 'Loading…') + '</p>');
    Promise.all([api('/api/f4/insight'), api('/api/f4/heatmap?days=90'),
      api('/api/f4/abandoned'), api('/api/f4/bundles'), api('/api/f4/segments'),
      api('/api/f4/thankyou'), api('/api/f4/seo'), api('/api/f4/low-stock'),
      api('/api/f4/giftcards')]).then(function (r) {
      var ins = r[0].insight, heat = r[1], ab = r[2].abandoned, bundles = r[3].bundles,
        seg = r[4], ty = r[5].thankyou || {}, seo = r[6], low = r[7], gifts = r[8].giftCards;
      var heatHtml = '<div class="f4-heat">' + heat.days.map(function (d) {
        var o = heat.max ? (0.12 + 0.88 * d.revenue / heat.max) : 0.12;
        return '<i title="' + d.date + ': ' + tk(d.revenue) + '" style="background:rgba(99,102,241,' + o.toFixed(2) + ')"></i>';
      }).join('') + '</div>';
      root(
        card(T('AI সেলস ইনসাইট', 'AI sales insight'),
          '<div class="f4-grid"><div>' + T('মোট আয়', 'Total revenue') + '<h3>' + tk(ins.totalRevenue) + '</h3></div>' +
          '<div>' + T('সেরা সময়', 'Best hour') + '<h3>' + ins.bestHour + ':00</h3></div>' +
          '<div>' + T('সেরা দিন', 'Best day') + '<h3>' + esc(bn() ? ins.bestDayBn : ins.bestDay) + '</h3></div>' +
          '<div>' + T('কনভার্সন', 'Conversion') + '<h3>' + ins.conversionPct + '%</h3></div>' +
          '<div>' + T('৭ দিনের পূর্বাভাস', 'Next 7 days forecast') + '<h3>' + tk(ins.forecastNext7Days) + '</h3></div></div>' +
          '<ul>' + ins.tips.map(function (t) { return '<li>' + esc(bn() ? t.bn : t.en) + '</li>'; }).join('') + '</ul>') +
        card(T('পেমেন্ট ক্যালেন্ডার হিটম্যাপ (৯০ দিন)', 'Payment calendar heatmap (90 days)'), heatHtml) +
        card(T('Abandoned checkout recovery (WhatsApp)', 'Abandoned checkout recovery (WhatsApp)'),
          ab.length ? table([T('রেফ', 'Ref'), T('পরিমাণ', 'Amount'), T('ক্রেতা', 'Customer'), ''],
            ab.map(function (p) { return '<tr><td>' + esc(p.ref) + '</td><td>' + tk(p.amount) + '</td><td>' +
              esc(p.customerName || p.customerPhone || p.customerEmail) + '</td>' +
              '<td><button class="btn" data-recover="' + esc(p.ref) + '">' + T('WhatsApp পাঠান', 'Send WhatsApp') + '</button></td></tr>'; }).join(''))
            : '<p>' + T('কোনো অসম্পূর্ণ চেকআউট নেই।', 'No abandoned checkouts.') + '</p>') +
        card(T('বান্ডল ডিসকাউন্ট', 'Bundle discount'),
          (bundles.length ? table([T('নাম', 'Name'), T('সাবটোটাল', 'Subtotal'), T('ছাড়', 'Discount'), T('মোট', 'Total'), ''],
            bundles.map(function (b) { return '<tr><td>' + esc(b.name) + '</td><td>' + tk(b.subtotal) + '</td><td>' +
              tk(b.discount) + '</td><td>' + tk(b.total) + '</td><td><button class="btn" data-bundle="' + esc(b.id) + '">' +
              T('চেকআউট লিংক', 'Checkout link') + '</button> <button class="btn" data-bundle-del="' + esc(b.id) + '">' +
              T('মুছুন', 'Delete') + '</button></td></tr>'; }).join('')) : '') +
          field(T('বান্ডলের নাম', 'Bundle name'), inp('f4-bname', '', 'Combo pack')) +
          field(T('আইটেম (নাম:দাম, কমা দিয়ে)', 'Items (name:price, comma separated)'), inp('f4-bitems', '', 'Shirt:500, Pant:700')) +
          field(T('ছাড় %', 'Discount %'), inp('f4-bpct', '10')) +
          '<button class="btn primary" id="f4-bsave">' + T('বান্ডল সেভ', 'Save bundle') + '</button>') +
        card(T('কাস্টমার সেগমেন্ট', 'Customer segments'),
          '<div class="f4-row">' + Object.keys(seg.counts).map(function (k) {
            return '<span class="f4-badge">' + esc(k) + ': ' + seg.counts[k] + '</span>'; }).join('') + '</div>' +
          table([T('ক্রেতা', 'Customer'), T('অর্ডার', 'Orders'), T('খরচ', 'Spent'), T('সেগমেন্ট', 'Segment')],
            seg.segments.slice(0, 50).map(function (c) { return '<tr><td>' + esc(c.name || c.phone || c.email) +
              '</td><td>' + c.orders + '</td><td>' + tk(c.spent) + '</td><td><span class="f4-badge">' + esc(c.segment) + '</span></td></tr>'; }).join('')) +
          field(T('VIP সীমা (৳)', 'VIP threshold (৳)'), inp('f4-vip', seg.config.vipAmount)) +
          '<button class="btn" id="f4-segsave">' + T('সেভ', 'Save') + '</button>') +
        card(T('কাস্টম থ্যাংক-ইউ পেজ', 'Custom thank-you page'),
          field(T('শিরোনাম (বাংলা)', 'Title (Bangla)'), inp('f4-tytb', ty.titleBn)) +
          field(T('শিরোনাম (English)', 'Title (English)'), inp('f4-tyt', ty.title)) +
          field(T('বার্তা (বাংলা)', 'Message (Bangla)'), inp('f4-tymb', ty.messageBn)) +
          field(T('বার্তা (English)', 'Message (English)'), inp('f4-tym', ty.message)) +
          field(T('বাটন লেখা', 'Button text'), inp('f4-tybtn', ty.buttonText)) +
          field(T('বাটন লিংক', 'Button URL'), inp('f4-tyurl', ty.buttonUrl)) +
          '<button class="btn primary" id="f4-tysave">' + T('সেভ', 'Save') + '</button> ' +
          '<span>' + T('পেমেন্টের পর: #/thanks/REF', 'After payment: #/thanks/REF') + '</span>') +
        card(T('স্টোর SEO এডিটর', 'Store SEO editor'),
          field('SEO title', inp('f4-seot', (seo.seo || {}).title)) +
          field('Meta description', inp('f4-seod', (seo.seo || {}).description)) +
          field('Keywords', inp('f4-seok', (seo.seo || {}).keywords)) +
          field('OG image URL', inp('f4-seoo', (seo.seo || {}).ogImage)) +
          field(T('জেলা (geo map-এর জন্য)', 'District (for geo map)'), inp('f4-district', seo.district, 'Dhaka')) +
          '<button class="btn primary" id="f4-seosave">' + T('সেভ', 'Save') + '</button>') +
        card(T('কম স্টক সতর্কতা', 'Low-stock alert'),
          field(T('সীমা', 'Threshold'), inp('f4-lowth', low.threshold)) +
          '<button class="btn" id="f4-lowsave">' + T('সেভ ও সতর্ক করুন', 'Save & alert') + '</button>' +
          (low.lowStock.length ? table([T('পণ্য', 'Product'), T('স্টক', 'Stock')],
            low.lowStock.map(function (x) { return '<tr><td>' + esc(x.name) + '</td><td>' + x.stock + '</td></tr>'; }).join(''))
            : '<p>' + T('কম স্টকের পণ্য নেই।', 'No low-stock products.') + '</p>')) +
        card(T('অর্ডার ট্র্যাকিং', 'Order tracking'),
          field(T('পেমেন্ট রেফ', 'Payment ref'), inp('f4-trref', '', 'PXXXXXX')) +
          field(T('ডেলিভারি অবস্থা', 'Delivery status'),
            '<select id="f4-trstatus"><option value="confirmed">Confirmed</option><option value="packed">Packed</option>' +
            '<option value="shipped">Shipped</option><option value="delivered">Delivered</option><option value="cancelled">Cancelled</option></select>') +
          field(T('নোট', 'Note'), inp('f4-trnote', '')) +
          '<button class="btn primary" id="f4-trsave">' + T('আপডেট', 'Update') + '</button>') +
        card(T('গিফট কার্ড', 'Gift cards'),
          (gifts.length ? table([T('কোড', 'Code'), T('ব্যালেন্স', 'Balance'), T('অবস্থা', 'Status'), ''],
            gifts.map(function (g) { return '<tr><td>' + esc(g.code) + '</td><td>' + tk(g.balance) + '</td><td>' +
              esc(g.status) + '</td><td><button class="btn" data-gift-off="' + esc(g.code) + '">' + T('বন্ধ', 'Disable') + '</button></td></tr>'; }).join('')) : '') +
          field(T('পরিমাণ (৳)', 'Amount (৳)'), inp('f4-gamt', '500')) +
          field(T('প্রাপকের নাম', 'Recipient name'), inp('f4-gname', '')) +
          field(T('প্রাপকের ফোন', 'Recipient phone'), inp('f4-gphone', '')) +
          '<button class="btn primary" id="f4-gsave">' + T('গিফট কার্ড তৈরি', 'Create gift card') + '</button>' +
          field(T('রিডিম কোড', 'Redeem code'), inp('f4-grcode', '')) +
          field(T('রিডিম পরিমাণ', 'Redeem amount'), inp('f4-gramt', '')) +
          '<button class="btn" id="f4-gredeem">' + T('রিডিম', 'Redeem') + '</button>')
      );
      document.querySelectorAll('[data-recover]').forEach(function (b) {
        b.onclick = function () { api('/api/f4/abandoned/recover', { body: { ref: b.getAttribute('data-recover') } })
          .then(function (x) { if (x.whatsappUrl) window.open(x.whatsappUrl, '_blank'); else toast(x.message); })
          .catch(function (e) { toast(e.message, 1); }); }; });
      document.querySelectorAll('[data-bundle]').forEach(function (b) {
        b.onclick = function () { api('/api/f4/bundles/checkout', { body: { id: b.getAttribute('data-bundle') } })
          .then(function (x) { var u = String(x.checkoutUrl || ''), i = u.indexOf('#/');
            if (i > -1) u = (/\.vercel\.app$/i.test(location.hostname) ? 'https://kryopay.kesug.com/app.html' : location.origin + location.pathname) + u.slice(i);
            var old = b.parentElement.querySelector('.f4-share'); if (old) old.remove();
            var d = document.createElement('div'); d.className = 'f4-share'; d.style.marginTop = '10px';
            d.innerHTML = '<p style="overflow-wrap:anywhere"><code>' + esc(u) + '</code></p>' +
              '<p style="display:flex;gap:8px;flex-wrap:wrap">' +
              '<button type="button" class="btn" data-f4-copy="' + esc(u) + '">' + esc(T('লিংক কপি করুন', 'Copy link')) + '</button>' +
              '<a class="btn" style="text-decoration:none;background:#22c55e;color:#fff" target="_blank" rel="noopener" href="https://wa.me/?text=' + encodeURIComponent(u) + '">WhatsApp</a>' +
              '<a class="btn" style="text-decoration:none;background:#229ed9;color:#fff" target="_blank" rel="noopener" href="https://t.me/share/url?url=' + encodeURIComponent(u) + '">Telegram</a>' +
              '<button type="button" class="btn" data-f4-share="' + esc(u) + '">' + esc(T('শেয়ার করুন', 'Share')) + '</button></p>' +
              '<p>' + esc(T('এই লিংকটি গ্রাহককে পাঠান — গ্রাহক পেমেন্ট করবে।', 'Send this link to your customer — the customer pays.')) + '</p>';
            b.parentElement.appendChild(d);
            d.querySelector('[data-f4-copy]').onclick = function (ev) { if (window.KryoCopy) KryoCopy.copy(u, ev.currentTarget); };
            d.querySelector('[data-f4-share]').onclick = function (ev) { if (navigator.share) navigator.share({ url: u }).catch(function () {}); else if (window.KryoCopy) KryoCopy.copy(u, ev.currentTarget); };
          })
          .catch(function (e) { toast(e.message, 1); }); }; });
      document.querySelectorAll('[data-bundle-del]').forEach(function (b) {
        b.onclick = function () { api('/api/f4/bundles/delete', { body: { id: b.getAttribute('data-bundle-del') } })
          .then(userPage).catch(function (e) { toast(e.message, 1); }); }; });
      document.querySelectorAll('[data-gift-off]').forEach(function (b) {
        b.onclick = function () { api('/api/f4/giftcards/disable', { body: { code: b.getAttribute('data-gift-off') } })
          .then(userPage).catch(function (e) { toast(e.message, 1); }); }; });
      var on = function (id, fn) { var e = document.getElementById(id); if (e) e.onclick = fn; };
      on('f4-bsave', function () {
        var items = val('f4-bitems').split(',').map(function (s) { var p = s.split(':');
          return { name: (p[0] || '').trim(), price: Number(p[1]) || 0, qty: 1 }; }).filter(function (i) { return i.price > 0; });
        api('/api/f4/bundles', { body: { name: val('f4-bname'), items: items,
          discountPercent: Number(val('f4-bpct')) || 0 } })
          .then(function () { toast(T('সেভ হয়েছে', 'Saved')); userPage(); })
          .catch(function (e) { toast(e.message, 1); }); });
      on('f4-segsave', function () { api('/api/f4/segments', { body: { vipAmount: Number(val('f4-vip')) || 10000 } })
        .then(userPage).catch(function (e) { toast(e.message, 1); }); });
      on('f4-tysave', function () { api('/api/f4/thankyou', { body: { titleBn: val('f4-tytb'), title: val('f4-tyt'),
        messageBn: val('f4-tymb'), message: val('f4-tym'), buttonText: val('f4-tybtn'), buttonUrl: val('f4-tyurl') } })
        .then(function () { toast(T('সেভ হয়েছে', 'Saved')); }).catch(function (e) { toast(e.message, 1); }); });
      on('f4-seosave', function () { api('/api/f4/seo', { body: { title: val('f4-seot'), description: val('f4-seod'),
        keywords: val('f4-seok'), ogImage: val('f4-seoo'), district: val('f4-district') } })
        .then(function () { toast(T('সেভ হয়েছে', 'Saved')); }).catch(function (e) { toast(e.message, 1); }); });
      on('f4-lowsave', function () { api('/api/f4/low-stock', { body: { threshold: Number(val('f4-lowth')) || 0, alert: true } })
        .then(userPage).catch(function (e) { toast(e.message, 1); }); });
      on('f4-trsave', function () { api('/api/f4/track/update', { body: { ref: val('f4-trref'),
        status: val('f4-trstatus'), note: val('f4-trnote') } })
        .then(function (x) { toast(x.trackUrl); }).catch(function (e) { toast(e.message, 1); }); });
      on('f4-gsave', function () { api('/api/f4/giftcards', { body: { amount: Number(val('f4-gamt')) || 0,
        recipientName: val('f4-gname'), recipientPhone: val('f4-gphone') } })
        .then(function (x) { toast(x.giftCard.code); userPage(); }).catch(function (e) { toast(e.message, 1); }); });
      on('f4-gredeem', function () { api('/api/f4/giftcards/redeem', { body: { code: val('f4-grcode'),
        amount: Number(val('f4-gramt')) || 0 } })
        .then(function (x) { toast(T('রিডিম হয়েছে ', 'Redeemed ') + tk(x.redeemed)); userPage(); })
        .catch(function (e) { toast(e.message, 1); }); });
    }).catch(function (e) { root(card(T('ইনসাইট', 'Insights'), '<p>' + esc(e.message) + '</p>')); });
  }

  /* ---------------- admin page ---------------- */
  function adminPage() {
    if (!localStorage.getItem('atok')) { location.hash = '#/admin'; return; }
    root('<p>' + T('লোড হচ্ছে…', 'Loading…') + '</p>');
    Promise.all([api('/api/f4-admin/onboarding', {}, 1), api('/api/f4-admin/canned', {}, 1),
      api('/api/f4-admin/revenue-method', {}, 1), api('/api/f4-admin/geo', {}, 1),
      api('/api/f4-admin/nudge', {}, 1), api('/api/f4-admin/errors', {}, 1),
      api('/api/f4-admin/usage', {}, 1), api('/api/f4-admin/promo-banner', {}, 1),
      api('/api/f4-admin/social-proof', {}, 1)]).then(function (r) {
      var onb = r[0], canned = r[1].canned, rev = r[2], geo = r[3].geo, nudge = r[4].candidates,
        errors = r[5].errors, usage = r[6].usage, banner = r[7].banner || {}, proof = r[8].socialProof || {};
      var maxGeo = Math.max(1, ...geo.map(function (g) { return g.merchants; }));
      root(
        card(T('মার্চেন্ট অনবোর্ডিং চেকলিস্ট', 'Merchant onboarding checklist') + ' (' + onb.averagePercent + '%)',
          table([T('মার্চেন্ট', 'Merchant'), T('অগ্রগতি', 'Progress'), '%'],
            onb.merchants.slice(0, 50).map(function (x) { return '<tr><td>' + esc(x.businessName || x.name || x.email) +
              '</td><td><div class="f4-bar"><i style="width:' + x.percent + '%"></i></div></td><td>' + x.percent + '%</td></tr>'; }).join(''))) +
        card(T('Canned reply টেমপ্লেট', 'Canned reply templates'),
          (canned.length ? table([T('শিরোনাম', 'Title'), T('উত্তর', 'Reply'), ''],
            canned.map(function (c) { return '<tr><td>' + esc(c.title) + '</td><td>' + esc(bn() ? (c.textBn || c.text) : c.text) +
              '</td><td><button class="btn" data-canned-copy="' + esc(bn() ? (c.textBn || c.text) : c.text) + '">' + T('কপি', 'Copy') +
              '</button> <button class="btn" data-canned-del="' + esc(c.id) + '">' + T('মুছুন', 'Delete') + '</button></td></tr>'; }).join('')) : '') +
          field(T('শিরোনাম', 'Title'), inp('f4-ctitle', '')) +
          field(T('উত্তর (বাংলা)', 'Reply (Bangla)'), inp('f4-ctextb', '')) +
          field(T('উত্তর (English)', 'Reply (English)'), inp('f4-ctext', '')) +
          '<button class="btn primary" id="f4-csave">' + T('সেভ', 'Save') + '</button>') +
        card(T('মাধ্যম অনুযায়ী আয়', 'Revenue by method') + ' — ' + tk(rev.total),
          table([T('মাধ্যম', 'Method'), T('আয়', 'Revenue'), T('সংখ্যা', 'Count')],
            rev.methods.map(function (x) { return '<tr><td>' + esc(x.method) + '</td><td>' + tk(x.revenue) +
              '</td><td>' + x.count + '</td></tr>'; }).join(''))) +
        card(T('Geo map (জেলা অনুযায়ী মার্চেন্ট)', 'Geo map (merchants by district)'),
          table([T('জেলা', 'District'), T('মার্চেন্ট', 'Merchants'), '', T('আয়', 'Revenue')],
            geo.map(function (g) { return '<tr><td>' + esc(g.district) + '</td><td>' + g.merchants +
              '</td><td><div class="f4-bar"><i style="width:' + Math.round(g.merchants / maxGeo * 100) + '%"></i></div></td><td>' +
              tk(g.revenue) + '</td></tr>'; }).join(''))) +
        card(T('প্ল্যান আপগ্রেড nudge', 'Plan upgrade nudge'),
          nudge.length ? table([T('মার্চেন্ট', 'Merchant'), T('প্ল্যান', 'Plan'), T('কারণ', 'Reason'), ''],
            nudge.map(function (x) { return '<tr><td>' + esc(x.name || x.email) + '</td><td>' + esc(x.plan) +
              '</td><td>' + esc(x.reason) + '</td><td><button class="btn" data-nudge="' + esc(x.id) + '">' +
              T('Nudge পাঠান', 'Send nudge') + '</button></td></tr>'; }).join(''))
            : '<p>' + T('কোনো প্রার্থী নেই।', 'No candidates.') + '</p>') +
        card(T('ব্যাকআপ restore টেস্ট', 'Backup restore test'),
          '<button class="btn primary" id="f4-backuptest">' + T('টেস্ট চালান', 'Run test') + '</button> <span id="f4-backupout"></span>') +
        card(T('Error log', 'Error log viewer'),
          '<button class="btn" id="f4-errclear">' + T('সব মুছুন', 'Clear all') + '</button>' +
          table([T('ধরন', 'Kind'), T('বার্তা', 'Message'), T('সময়', 'Time')],
            errors.slice(0, 50).map(function (e) { return '<tr><td>' + esc(e.kind) + '</td><td>' + esc(e.message) +
              '</td><td>' + new Date(e.at).toLocaleString() + '</td></tr>'; }).join(''))) +
        card(T('ফিচার ব্যবহার analytics', 'Feature usage analytics'),
          table([T('ফিচার', 'Feature'), T('ব্যবহার', 'Uses')],
            usage.map(function (x) { return '<tr><td>' + esc(x.feature) + '</td><td>' + x.count + '</td></tr>'; }).join(''))) +
        card(T('Promo banner ম্যানেজার', 'Promo banner manager'),
          field(T('লেখা (বাংলা)', 'Text (Bangla)'), inp('f4-ptextb', banner.textBn)) +
          field(T('লেখা (English)', 'Text (English)'), inp('f4-ptext', banner.text)) +
          field('URL', inp('f4-purl', banner.url)) +
          field(T('রঙ', 'Color'), inp('f4-pcolor', banner.color || '#4f46e5')) +
          '<label class="f4-row"><input type="checkbox" id="f4-pon"' + (banner.enabled ? ' checked' : '') + '> ' + T('চালু', 'Enabled') + '</label>' +
          '<button class="btn primary" id="f4-psave">' + T('সেভ', 'Save') + '</button>') +
        card(T('Social proof popup ম্যানেজার', 'Social proof popup manager'),
          field(T('ব্যবধান (সেকেন্ড)', 'Interval (seconds)'), inp('f4-spint', proof.intervalSec || 12)) +
          field(T('কাস্টম বার্তা (প্রতি লাইনে একটি)', 'Custom messages (one per line)'),
            '<textarea id="f4-spcustom" rows="3">' + esc((proof.custom || []).join('\n')) + '</textarea>') +
          '<label class="f4-row"><input type="checkbox" id="f4-spon"' + (proof.enabled ? ' checked' : '') + '> ' + T('চালু', 'Enabled') + '</label>' +
          '<button class="btn primary" id="f4-spsave">' + T('সেভ', 'Save') + '</button>')
      );
      var on = function (id, fn) { var e = document.getElementById(id); if (e) e.onclick = fn; };
      document.querySelectorAll('[data-canned-copy]').forEach(function (b) {
        b.onclick = function () { if (navigator.clipboard) navigator.clipboard.writeText(b.getAttribute('data-canned-copy'));
          toast(T('কপি হয়েছে', 'Copied')); }; });
      document.querySelectorAll('[data-canned-del]').forEach(function (b) {
        b.onclick = function () { api('/api/f4-admin/canned/delete', { body: { id: b.getAttribute('data-canned-del') } }, 1)
          .then(adminPage).catch(function (e) { toast(e.message, 1); }); }; });
      document.querySelectorAll('[data-nudge]').forEach(function (b) {
        b.onclick = function () { api('/api/f4-admin/nudge/send', { body: { id: b.getAttribute('data-nudge') } }, 1)
          .then(function () { toast(T('পাঠানো হয়েছে', 'Sent')); }).catch(function (e) { toast(e.message, 1); }); }; });
      on('f4-csave', function () { api('/api/f4-admin/canned', { body: { title: val('f4-ctitle'),
        textBn: val('f4-ctextb'), text: val('f4-ctext') } }, 1)
        .then(adminPage).catch(function (e) { toast(e.message, 1); }); });
      on('f4-backuptest', function () { api('/api/f4-admin/backup-test', { body: {} }, 1)
        .then(function (x) { document.getElementById('f4-backupout').textContent =
          (x.ok ? 'PASS' : 'FAIL') + ' · users ' + x.counts.users + ' · payments ' + x.counts.payments; })
        .catch(function (e) { toast(e.message, 1); }); });
      on('f4-errclear', function () { api('/api/f4-admin/errors/clear', { body: {} }, 1)
        .then(adminPage).catch(function (e) { toast(e.message, 1); }); });
      on('f4-psave', function () { api('/api/f4-admin/promo-banner', { body: { textBn: val('f4-ptextb'),
        text: val('f4-ptext'), url: val('f4-purl'), color: val('f4-pcolor'),
        enabled: document.getElementById('f4-pon').checked } }, 1)
        .then(function () { toast(T('সেভ হয়েছে', 'Saved')); }).catch(function (e) { toast(e.message, 1); }); });
      on('f4-spsave', function () { api('/api/f4-admin/social-proof', { body: {
        intervalSec: Number(val('f4-spint')) || 12, custom: val('f4-spcustom'),
        enabled: document.getElementById('f4-spon').checked } }, 1)
        .then(function () { toast(T('সেভ হয়েছে', 'Saved')); }).catch(function (e) { toast(e.message, 1); }); });
    }).catch(function (e) { if (/অ্যাডমিন লগইন|Admin login/.test(e.message||'')) { localStorage.removeItem('atok'); location.hash = '#/admin'; return; } root(card('Admin insights', '<p>' + esc(e.message) + '</p><p><a href="#/admin">Admin login</a></p>')); });
  }

  function trackPage(ref) {
    api('/api/f4-public/track/' + encodeURIComponent(ref)).then(function (x) {
      root(card(T('অর্ডার ট্র্যাকিং', 'Order tracking'),
        '<p><b>' + esc(x.merchant) + '</b> · ' + esc(x.ref) + ' · ' + tk(x.amount) + '</p>' +
        '<p>' + T('পেমেন্ট', 'Payment') + ': <span class="f4-badge">' + esc(x.status) + '</span> ' +
        T('ডেলিভারি', 'Delivery') + ': <span class="f4-badge">' + esc(x.deliveryStatus || '-') + '</span></p>' +
        (x.productName ? '<p>' + esc(x.productName) + ' × ' + x.qty + '</p>' : '') +
        '<ul>' + (x.events || []).map(function (e) { return '<li>' + esc(e.status) +
          (e.note ? ' — ' + esc(e.note) : '') + ' · ' + new Date(e.at).toLocaleString() + '</li>'; }).join('') + '</ul>'));
    }).catch(function (e) { root(card(T('অর্ডার ট্র্যাকিং', 'Order tracking'), '<p>' + esc(e.message) + '</p>')); });
  }
  function thanksPage(ref) {
    api('/api/f4-public/thankyou/' + encodeURIComponent(ref)).then(function (x) {
      var ty = x.thankyou || {};
      root(card(esc(bn() ? (ty.titleBn || ty.title || 'ধন্যবাদ!') : (ty.title || ty.titleBn || 'Thank you!')),
        '<p>' + esc(bn() ? (ty.messageBn || ty.message || 'আপনার পেমেন্ট সফল হয়েছে।')
          : (ty.message || ty.messageBn || 'Your payment was successful.')) + '</p>' +
        '<p><b>' + esc(x.merchant) + '</b> · ' + tk(x.amount) + ' · ' + esc(x.ref) + '</p>' +
        (ty.buttonUrl ? '<a class="btn primary" href="' + esc(ty.buttonUrl) + '">' +
          esc(ty.buttonText || T('আবার কেনাকাটা', 'Continue shopping')) + '</a>' : '')));
    }).catch(function (e) { root(card(T('ধন্যবাদ', 'Thank you'), '<p>' + esc(e.message) + '</p>')); });
  }

  function injectMenu() {
    if (!/^#\/(dashboard|admin)/.test(location.hash)) return;
    document.querySelectorAll('.menu-items').forEach(function (nav) {
      var ex = nav.querySelector('[data-f4-link]'); if (ex) { var adm = /#\/admin/.test(location.hash); ex.href = 'app.html' + (adm ? '#/admin-insights' : '#/insights'); ex.textContent = adm ? T('অ্যাডমিন ইনসাইট', 'Admin insights') : T('ইনসাইট', 'Insights'); return; }
      ((/#\/admin/.test(location.hash) && localStorage.getItem('atok')) ? [['#/admin-insights', T('অ্যাডমিন ইনসাইট', 'Admin insights')]]
        : (!/#\/admin/.test(location.hash) && localStorage.getItem('tok')) ? [['#/insights', T('ইনসাইট', 'Insights')]] : [])
        .forEach(function (x) { var a = document.createElement('a');
          a.href = 'app.html' + x[0]; a.textContent = x[1]; a.setAttribute('data-f4-link', '1');
          nav.appendChild(a); });
    });
  }
  function route() {
    var h = location.hash || '';
    injectMenu();
    if (h === '#/insights') userPage();
    else if (h === '#/admin-insights') adminPage();
    else if (h.indexOf('#/track/') === 0) trackPage(h.slice(8));
    else if (h.indexOf('#/thanks/') === 0) thanksPage(h.slice(9));
  }
  window.addEventListener('hashchange', route);
  document.addEventListener('DOMContentLoaded', function () { promo(); socialProof(); route(); });
  if (document.readyState !== 'loading') { promo(); socialProof(); route(); }
  setInterval(injectMenu, 3000);
})();
