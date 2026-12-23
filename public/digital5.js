/* Kryo Pay digital products + fifth feature list UI.
   Routes: #/digital (seller), #/admin-digital, #/dshop/<slug>,
   #/dproduct/<id>, #/delivery/<orderId>?key=, #/blog, #/status */
(function () {
  'use strict';
  var API = (window.PG_API || '').replace(/\/$/, '');
  var bn = function () { return (localStorage.getItem('lang') || 'bn') !== 'en'; };
  var T = function (b, e) { return bn() ? b : e; };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var tk = function (n) { return '৳' + Number(n || 0).toLocaleString('en-IN'); };
  var token = function (admin) { return localStorage.getItem(admin ? 'atok' : 'tok') || ''; };
  function api(path, opts, admin) {
    opts = opts || {};
    return fetch(API + path, { method: opts.method || (opts.body ? 'POST' : 'GET'),
      headers: Object.assign({ 'Content-Type': 'application/json' },
        token(admin) ? { Authorization: 'Bearer ' + token(admin) } : {}),
      body: opts.body ? JSON.stringify(opts.body) : undefined })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) throw new Error((bn() ? j.error_bn : j.error) || j.error || ('HTTP ' + r.status)); return j; }); });
  }
  function toast(msg, bad) {
    var d = document.createElement('div'); d.textContent = msg;
    d.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:9999;padding:12px 18px;border-radius:99px;color:#fff;background:' + (bad ? '#e11d48' : '#16a34a');
    document.body.appendChild(d); setTimeout(function () { d.remove(); }, 3800);
  }
  var root = function () { return document.getElementById('root') || document.body; };
  var fileData = function (f) { return new Promise(function (res, rej) {
    var r = new FileReader(); r.onload = function () { res(r.result); }; r.onerror = rej; r.readAsDataURL(f); }); };
  var vid = localStorage.getItem('d5vid') || ('v' + Math.random().toString(36).slice(2));
  localStorage.setItem('d5vid', vid);

  /* cache-clear version + auto dark schedule */
  api('/api/d5-public/content').then(function (j) {
    var seen = Number(localStorage.getItem('d5cache') || 0);
    if (j.cacheVersion && seen && j.cacheVersion !== seen && window.caches)
      caches.keys().then(function (ks) { ks.forEach(function (k) { caches.delete(k); }); });
    if (j.cacheVersion) localStorage.setItem('d5cache', j.cacheVersion);
  }).catch(function () {});
  function applyDark(s) {
    if (!s || s.darkAuto === false) return;
    var h = new Date().getHours(), start = s.darkStart == null ? 19 : s.darkStart,
        end = s.darkEnd == null ? 7 : s.darkEnd;
    var dark = start > end ? (h >= start || h < end) : (h >= start && h < end);
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    document.body.classList.toggle('dark', dark);
  }
  if (token()) api('/api/d5/products').then(function (j) { applyDark(j.settings); }).catch(function () {});

  function countdown(el, ends) {
    function tick() {
      var left = ends - Date.now();
      if (left <= 0) { el.textContent = T('সেল শেষ', 'Sale ended'); return; }
      var h = Math.floor(left / 36e5), mi = Math.floor(left % 36e5 / 6e4), se = Math.floor(left % 6e4 / 1e3);
      el.innerHTML = svgIcon('clock',16) + ' ' + h + 'h ' + mi + 'm ' + se + 's';
      setTimeout(tick, 1000);
    } tick();
  }
  function productCard(p) {
    return '<div class="d5-card">' + (p.image ? '<img src="' + esc(API + p.image) + '" alt="">' : '') +
      '<h3>' + esc(p.name) + '</h3><p class="d5-muted">' + esc(p.desc || '') + '</p>' +
      (p.onSale ? '<span class="d5-badge sale">FLASH SALE</span> ' : '') +
      '<div class="d5-price">' + tk(p.effectivePrice) +
      (p.onSale ? ' <span class="d5-old">' + tk(p.price) + '</span>' : '') + '</div>' +
      (p.onSale && p.saleEndsAt ? '<div class="d5-count" data-ends="' + p.saleEndsAt + '"></div>' : '') +
      '<p><a class="d5-btn" href="#/dproduct/' + p.id + '">' + T('কিনুন', 'Buy now') + '</a></p></div>';
  }
  function wireCountdowns(scope) {
    scope.querySelectorAll('[data-ends]').forEach(function (el) { countdown(el, Number(el.dataset.ends)); });
  }

  /* ---------- public digital storefront ---------- */
  function dshop(slug) {
    root().innerHTML = '<div class="d5-wrap"><p>' + T('লোড হচ্ছে…', 'Loading…') + '</p></div>';
    api('/api/d5-public/store?slug=' + encodeURIComponent(slug)).then(function (j) {
      root().innerHTML = '<div class="d5-wrap"><h1>' + esc(j.shop.name) +
        (j.shop.verified ? ' <span class="d5-badge ok">' + svgIcon('check',18) + ' ' + T('ভেরিফাইড', 'Verified') + '</span>' : '') + '</h1>' +
        '<p class="d5-muted">' + esc(j.shop.desc || '') + '</p>' +
        '<p>' + svgIcon('eye',18) + ' <b id="d5-visitors">' + j.visitors + '</b> ' + T('জন এখন দেখছেন', 'people viewing now') + '</p>' +
        '<div class="d5-grid">' + (j.products.map(productCard).join('') ||
          '<p>' + T('কোনো ডিজিটাল পণ্য নেই', 'No digital products yet') + '</p>') + '</div></div>';
      wireCountdowns(root());
      var beat = function () { api('/api/d5-public/visit', { body: { slug: slug, visitorId: vid } })
        .then(function (v) { var el = document.getElementById('d5-visitors'); if (el) el.textContent = v.visitors; }).catch(function () {}); };
      beat(); var iv = setInterval(function () {
        if (!location.hash.includes('dshop')) return clearInterval(iv); beat(); }, 30000);
    }).catch(function (e) { root().innerHTML = '<div class="d5-wrap"><p>' + esc(e.message) + '</p></div>'; });
  }

  /* ---------- public product + buyer details first ---------- */
  function dproduct(id) {
    root().innerHTML = '<div class="d5-wrap"><p>' + T('লোড হচ্ছে…', 'Loading…') + '</p></div>';
    api('/api/d5-public/product?id=' + encodeURIComponent(id)).then(function (j) {
      var p = j.product;
      root().innerHTML = '<div class="d5-wrap"><div class="d5-card">' +
        (p.image ? '<img src="' + esc(API + p.image) + '" alt="">' : '') +
        '<h1>' + esc(p.name) + '</h1><p class="d5-muted">' + esc(j.merchant) +
        (j.verified ? ' <span class="d5-badge ok">' + svgIcon('check',18) + ' Verified</span>' : '') + '</p>' +
        '<p>' + esc(p.desc || '') + '</p>' +
        (p.onSale ? '<span class="d5-badge sale">FLASH SALE</span>' : '') +
        '<div class="d5-price">' + tk(p.effectivePrice) +
        (p.onSale ? ' <span class="d5-old">' + tk(p.price) + '</span>' : '') + '</div>' +
        (p.onSale && p.saleEndsAt ? '<div class="d5-count" data-ends="' + p.saleEndsAt + '"></div>' : '') +
        '<p class="d5-muted">' + svgIcon('download',18) + ' ' + T('পেমেন্ট যাচাইয়ের পর ডাউনলোড লিংক ইমেইলে ও এই পেজে পাবেন।', 'After payment verification, the download link arrives by email and on this page.') +
        ' (' + p.downloadLimit + ' ' + T('বার ডাউনলোড', 'downloads') + ', ' + p.expiryDays + ' ' + T('দিন মেয়াদ', 'days validity') + ')</p>' +
        '<form class="d5-form" id="d5-buy">' +
        '<input name="buyerName" required placeholder="' + T('আপনার নাম *', 'Your name *') + '">' +
        '<input name="buyerEmail" type="email" required placeholder="' + T('ইমেইল (ডাউনলোড লিংক যাবে) *', 'Email (download link goes here) *') + '">' +
        '<input name="buyerPhone" required placeholder="' + T('মোবাইল নম্বর *', 'Mobile number *') + '">' +
        '<input name="referralCode" placeholder="' + T('রেফারেল কোড (থাকলে)', 'Referral code (optional)') + '">' +
        '<label class="d5-row"><input type="checkbox" name="useCredit" style="width:auto"> ' +
        T('স্টোর ক্রেডিট ব্যবহার করুন', 'Use my store credit') + '</label>' +
        '<button class="d5-btn">' + T('পেমেন্ট করুন', 'Pay now') + ' · ' + tk(p.effectivePrice) + '</button></form></div></div>';
      wireCountdowns(root());
      document.getElementById('d5-buy').onsubmit = function (ev) {
        ev.preventDefault();
        var d = Object.fromEntries(new FormData(ev.target));
        api('/api/d5-public/order', { body: { productId: p.id, buyerName: d.buyerName,
          buyerEmail: d.buyerEmail, buyerPhone: d.buyerPhone, referralCode: d.referralCode,
          useCredit: !!d.useCredit } }).then(function (o) {
          localStorage.setItem('d5order:' + o.orderId, o.accessKey);
          toast(T('অর্ডার তৈরি হয়েছে — পেমেন্ট করুন', 'Order created — complete payment'));
          location.hash = '#/c/' + o.ref;
          /* after checkout, buyer returns via delivery link saved below */
          var oldA = document.getElementById('d5-delivery-fab'); if (oldA) oldA.remove();
          var a = document.createElement('a'); a.href = o.deliveryUrl; a.id = 'd5-delivery-fab';
          a.textContent = T('ডেলিভারি পেজ', 'Delivery page'); a.className = 'd5-btn ghost';
          a.style.cssText = 'position:fixed;right:16px;bottom:calc(150px + env(safe-area-inset-bottom,0px));z-index:9990;box-shadow:0 14px 34px -10px rgba(15,23,42,.5)';
          document.body.appendChild(a);
          a.onclick = function () { a.remove(); };
        }).catch(function (e) { toast(e.message, true); });
      };
    }).catch(function (e) { root().innerHTML = '<div class="d5-wrap"><p>' + esc(e.message) + '</p></div>'; });
  }

  /* ---------- delivery page (polls until verified) ---------- */
  function delivery(id, key) {
    key = key || localStorage.getItem('d5order:' + id) || '';
    root().innerHTML = '<div class="d5-wrap"><div class="d5-card"><h1>' + svgIcon('package',18) + ' ' +
      T('আপনার ডেলিভারি', 'Your delivery') + '</h1><div id="d5-del">' +
      T('পেমেন্ট যাচাই হচ্ছে…', 'Verifying payment…') + '</div></div></div>';
    function poll() {
      api('/api/d5-public/order-status?id=' + encodeURIComponent(id) + '&key=' + encodeURIComponent(key))
        .then(function (j) {
          var el = document.getElementById('d5-del'); if (!el) return;
          if (j.delivered) {
            el.innerHTML = '<p>' + svgIcon('check',18) + ' <b>' + esc(j.order.productName) + '</b></p>' +
              '<p><a class="d5-btn" href="' + esc(j.downloadUrl) + '">' + svgIcon('download',18) + ' ' + T('ডাউনলোড করুন', 'Download now') + '</a></p>' +
              '<p class="d5-muted">' + (j.emailSent ? T('লিংক আপনার ইমেইলেও পাঠানো হয়েছে।', 'The link was also sent to your email.') :
                T('ইমেইল সেট করা নেই — লিংকটি সেভ করে রাখুন।', 'Email is not configured — save this link.')) +
              ' ' + j.order.downloads + '/' + j.order.downloadLimit + ' ' + T('ডাউনলোড ব্যবহৃত', 'downloads used') + '</p>' +
              (j.whatsappShare ? '<p><a class="d5-btn ghost" target="_blank" rel="noopener" href="' + esc(j.whatsappShare) + '">WhatsApp</a></p>' : '') +
              (j.referralCode ? '<p>' + T('আপনার রেফারেল কোড', 'Your referral code') + ': <b>' + esc(j.referralCode) + '</b></p>' : '');
          } else {
            el.innerHTML = '<p>' + svgIcon('clock',18) + ' ' + T('পেমেন্ট যাচাই হলেই ডাউনলোড লিংক এখানে আসবে।', 'The download link appears here once payment is verified.') +
              ' (' + esc(j.paymentStatus || j.order.status) + ')</p>';
            if (location.hash.includes('delivery')) setTimeout(poll, 5000);
          }
        }).catch(function (e) {
          var el = document.getElementById('d5-del'); if (el) el.textContent = e.message;
        });
    } poll();
  }

  /* ---------- seller page ---------- */
  function seller() {
    if (!token()) { location.hash = '#/login'; return; }
    root().innerHTML = '<div class="d5-wrap"><p>' + T('লোড হচ্ছে…', 'Loading…') + '</p></div>';
    Promise.all([api('/api/d5/products'), api('/api/d5/orders'), api('/api/d5/credit'), api('/api/d5/notes')])
    .then(function (r) {
      var j = r[0], orders = r[1], credit = r[2], notes = r[3], s = j.settings;
      root().innerHTML = '<div class="d5-wrap"><div class="d5-head"><a class="d5-back" href="#/dashboard">' + (window.svgIcon ? svgIcon('back', 16) : '') + ' ' + T('ড্যাশবোর্ড', 'Dashboard') + '</a><img class="d5-logo" src="assets/brand/logo-mark.svg" alt="" width="34" height="34"><div><h1>' + T('ডিজিটাল পণ্য', 'Digital products') + '</h1><p class="d5-muted">' + T('ফাইল বা লিংক বিক্রি করুন — পেমেন্ট যাচাই হলেই ক্রেতা ডাউনলোড লিংক পাবেন।', 'Sell files or links — buyers get the download link once payment is verified.') + '</p></div></div>' +
        '<p><b>' + j.visitors + '</b> ' + T('জন এখন স্টোর দেখছেন', 'viewing your store now') +
        (j.storeLink ? ' · <a href="' + esc(j.storeLink) + '">' + T('ডিজিটাল স্টোর লিংক', 'Digital store link') + '</a>' : '') + '</p>' +
        '<div class="d5-card"><h3>' + T('নতুন / এডিট পণ্য', 'New / edit product') + '</h3>' +
        '<form class="d5-form" id="d5-prod"><input type="hidden" name="id">' +
        '<input name="name" required placeholder="' + T('পণ্যের নাম *', 'Product name *') + '">' +
        '<textarea name="desc" placeholder="' + T('বিবরণ', 'Description') + '"></textarea>' +
        '<div class="d5-row"><input name="price" type="number" min="1" required placeholder="' + T('দাম ৳ *', 'Price ৳ *') + '" style="flex:1">' +
        '<input name="salePrice" type="number" min="0" placeholder="' + T('ফ্ল্যাশ সেল দাম', 'Flash sale price') + '" style="flex:1">' +
        '<input name="saleEndsAt" type="datetime-local" style="flex:1"></div>' +
        '<label>' + T('প্রোডাক্ট ফাইল (সর্বোচ্চ ~২.৫ MB)', 'Product file (max ~2.5 MB)') + '<input name="file" type="file"></label>' +
        '<input name="downloadUrl" placeholder="' + T('অথবা ডাউনলোড লিংক (Drive ইত্যাদি)', 'Or download link (Drive etc.)') + '">' +
        '<label>' + T('কভার ছবি', 'Cover image') + '<input name="image" type="file" accept="image/*"></label>' +
        '<div class="d5-row"><label style="flex:1">' + T('ডাউনলোড সীমা (বার)', 'Download limit (times)') + '<input name="downloadLimit" type="number" value="5" min="1"></label>' +
        '<label style="flex:1">' + T('লিংকের মেয়াদ (দিন)', 'Link expiry (days)') + '<input name="expiryDays" type="number" value="30" min="1"></label></div>' +
        '<input name="licenseNote" placeholder="' + T('লাইসেন্স / ব্যবহারের নোট', 'License / usage note') + '">' +
        '<button class="d5-btn">' + T('সেভ করুন', 'Save product') + '</button></form></div>' +
        '<h3>' + T('আমার পণ্য', 'My products') + '</h3><div class="d5-grid">' +
        (j.products.map(function (p) { return '<div class="d5-prod">' + productCard(p) +
          '<div class="d5-row"><button class="d5-btn ghost" data-edit="' + p.id + '">' + T('এডিট','Edit') + '</button>' +
          '<button class="d5-btn danger" data-del="' + p.id + '">' + T('মুছুন','Delete') + '</button>' +
          '<button class="d5-btn ghost" data-standee="' + p.id + '">QR</button></div></div>'; }).join('') ||
          '<p class="d5-muted">' + T('এখনো পণ্য নেই', 'No products yet') + '</p>') + '</div>' +
        '<div class="d5-card"><h3>' + T('সেটিংস', 'Settings') + '</h3><form class="d5-form" id="d5-set">' +
        '<label>' + T('প্রথম অর্ডারে ছাড় %', 'First-order discount %') + '<input name="firstOrderPct" type="number" value="' + s.firstOrderPct + '"></label>' +
        '<label>' + T('রেফারেল ছাড় %', 'Referral discount %') + '<input name="referralPct" type="number" value="' + s.referralPct + '"></label>' +
        '<label>' + T('রেফারেল ক্রেডিট ৳', 'Referral credit ৳') + '<input name="referralCredit" type="number" value="' + s.referralCredit + '"></label>' +
        '<label class="d5-row"><input type="checkbox" name="darkAuto" ' + (s.darkAuto ? 'checked' : '') + ' style="width:auto"> ' +
        T('অটো ডার্ক মোড', 'Auto dark mode') + '</label>' +
        '<div class="d5-row"><label style="flex:1">' + T('ডার্ক মোড শুরু (ঘণ্টা, ০-২৩)', 'Dark mode from (hour, 0-23)') + '<input name="darkStart" type="number" min="0" max="23" value="' + s.darkStart + '"></label>' +
        '<label style="flex:1">' + T('ডার্ক মোড শেষ (ঘণ্টা, ০-২৩)', 'Dark mode until (hour, 0-23)') + '<input name="darkEnd" type="number" min="0" max="23" value="' + s.darkEnd + '"></label></div>' +
        '<button class="d5-btn">' + T('সেভ', 'Save') + '</button></form>' +
        '<p class="d5-row"><button type="button" class="d5-btn ghost" id="d5-statement">' +
        T('মাসিক স্টেটমেন্ট (PDF)', 'Monthly statement (PDF)') + '</button></p></div>' +
        '<div class="d5-card"><h3>' + T('স্টোর ক্রেডিট', 'Store credit') + '</h3>' +
        '<p class="d5-muted">' + credit.customers + ' ' + T('গ্রাহক', 'customers') + ' · ' + tk(credit.totalOutstanding) + ' ' + T('বাকি', 'outstanding') + '</p>' +
        '<form class="d5-form" id="d5-credit"><input name="email" type="email" required placeholder="customer@email.com">' +
        '<input name="amount" type="number" required placeholder="৳"><button class="d5-btn">' + T('ক্রেডিট দিন', 'Grant credit') + '</button></form></div>' +
        '<div class="d5-card"><h3>' + T('ব্যাংক রিকনসিলিয়েশন', 'Bank reconciliation') + '</h3>' +
        '<form class="d5-form" id="d5-recon"><textarea name="csv" rows="4" placeholder="2026-12-23,500,ABC123XYZ"></textarea>' +
        '<button class="d5-btn">' + T('মিলিয়ে দেখুন', 'Match') + '</button><div id="d5-recon-out"></div></form></div>' +
        '<div class="d5-card"><h3>' + T('টিম নোট', 'Team notes') + '</h3>' +
        notes.notes.map(function (n) { return '<p>' + svgIcon('file-text',18) + ' ' + esc(n.text) + ' <span class="d5-muted">' + esc(n.ref || '') + ' · ' + esc(n.by) + '</span></p>'; }).join('') +
        '<form class="d5-form" id="d5-note"><input name="ref" placeholder="Ref (optional)">' +
        '<input name="text" required placeholder="' + T('নোট লিখুন', 'Write a note') + '">' +
        '<button class="d5-btn">' + T('নোট যোগ করুন', 'Add note') + '</button></form></div>' +
        '<h3>' + T('ডিজিটাল অর্ডার', 'Digital orders') + '</h3><div style="overflow:auto"><table class="d5-table">' +
        '<tr><th>#</th><th>' + T('পণ্য', 'Product') + '</th><th>' + T('ক্রেতা', 'Buyer') + '</th><th>৳</th><th>Status</th><th></th></tr>' +
        orders.orders.map(function (o) { return '<tr><td>' + o.id + '</td><td>' + esc(o.productName) + '</td><td>' +
          esc(o.buyerName) + '<br><span class="d5-muted">' + esc(o.buyerEmail) + ' · ' + esc(o.buyerPhone) + '</span></td><td>' +
          tk(o.amount) + '</td><td>' + esc(o.status) + (o.emailSent ? ' ' + svgIcon('mail',18) : '') + '<br><span class="d5-muted">' + svgIcon('download',18) + ' ' +
          o.downloads + '/' + o.downloadLimit + '</span></td><td><button class="d5-btn ghost" data-resend="' + o.id + '">' +
          T('আবার পাঠান', 'Resend') + '</button> <button class="d5-btn danger" data-revoke="' + o.id + '">' +
          T('বাতিল', 'Revoke') + '</button></td></tr>'; }).join('') + '</table></div>' +
        '<h3>' + T('ডেলিভারি লগ', 'Delivery log') + '</h3>' +
        orders.deliveryLog.map(function (l) { return '<p class="d5-muted">' + new Date(l.at).toLocaleString() +
          ' · ' + esc(l.type) + ' · #' + esc(l.orderId) + ' · ' + esc(l.buyer || '') + '</p>'; }).join('') +
        '</div>';
      wireCountdowns(root());
      document.getElementById('d5-prod').onsubmit = function (ev) {
        ev.preventDefault(); var f = ev.target, d = Object.fromEntries(new FormData(f));
        var body = { id: d.id || undefined, name: d.name, desc: d.desc, price: Number(d.price),
          salePrice: Number(d.salePrice) || 0,
          saleEndsAt: d.saleEndsAt ? new Date(d.saleEndsAt).getTime() : 0,
          downloadUrl: d.downloadUrl, downloadLimit: Number(d.downloadLimit),
          expiryDays: Number(d.expiryDays), licenseNote: d.licenseNote };
        var jobs = [];
        if (f.file.files[0]) jobs.push(fileData(f.file.files[0]).then(function (x) {
          body.fileData = x; body.fileName = f.file.files[0].name; }));
        if (f.image.files[0]) jobs.push(fileData(f.image.files[0]).then(function (x) { body.image = x; }));
        Promise.all(jobs).then(function () { return api('/api/d5/products', { body: body }); })
          .then(function () { toast(T('সেভ হয়েছে', 'Saved')); seller(); })
          .catch(function (e) { toast(e.message, true); });
      };
      root().querySelectorAll('[data-del]').forEach(function (b) { b.onclick = function () {
        api('/api/d5/products/delete', { body: { id: b.dataset.del } }).then(seller).catch(function (e) { toast(e.message, true); }); }; });
      root().querySelectorAll('[data-edit]').forEach(function (b) { b.onclick = function () {
        var p = j.products.find(function (x) { return String(x.id) === b.dataset.edit; }); if (!p) return;
        var f = document.getElementById('d5-prod');
        f.id.value = p.id; f.name.value = p.name; f.desc.value = p.desc || ''; f.price.value = p.price;
        f.salePrice.value = p.salePrice || ''; f.downloadUrl.value = p.downloadUrl || '';
        f.downloadLimit.value = p.downloadLimit; f.expiryDays.value = p.expiryDays;
        f.licenseNote.value = p.licenseNote || ''; window.scrollTo(0, 0); }; });
      root().querySelectorAll('[data-standee]').forEach(function (b) { b.onclick = function () {
        var p = j.products.find(function (x) { return String(x.id) === b.dataset.standee; });
        var link = (/vercel\.app$/i.test(location.hostname) ? 'https://kryopay.kesug.com/app.html' : location.origin + location.pathname) + '#/dproduct/' + p.id;
        var w = window.open('', '_blank'); if (!w) { toast(T('পপআপ ব্লক হয়েছে — ব্রাউজারে পপআপ অনুমতি দিন', 'Popup blocked — allow popups for this site'), true); return; }
        w.document.write('<div style="text-align:center;font-family:sans-serif"><h1>' + esc(p.name) + '</h1>' +
          '<div style="font-size:34px;font-weight:800">' + tk(p.effectivePrice) + '</div>' +
          '<img alt="QR" style="width:320px;max-width:100%;height:auto" src="' + API + '/api/d5-public/qr?text=' + encodeURIComponent(link) + '">' +
          '<p>Scan to buy · Kryo Pay</p><p>' + esc(link) + '</p></div><script>print()<\/script>'); }; });
      root().querySelectorAll('[data-resend]').forEach(function (b) { b.onclick = function () {
        api('/api/d5/orders/resend', { body: { id: b.dataset.resend } }).then(function (x) {
          toast(x.emailSent ? T('ইমেইলে পাঠানো হয়েছে', 'Sent by email') : T('লিংক তৈরি — WhatsApp এ পাঠান', 'Link ready — send via WhatsApp'));
          if (x.whatsappShare) window.open(x.whatsappShare, '_blank'); seller();
        }).catch(function (e) { toast(e.message, true); }); }; });
      root().querySelectorAll('[data-revoke]').forEach(function (b) { b.onclick = function () {
        api('/api/d5/orders/revoke', { body: { id: b.dataset.revoke } }).then(seller).catch(function (e) { toast(e.message, true); }); }; });
      document.getElementById('d5-set').onsubmit = function (ev) {
        ev.preventDefault(); var d = Object.fromEntries(new FormData(ev.target));
        api('/api/d5/settings', { body: { firstOrderPct: Number(d.firstOrderPct),
          referralPct: Number(d.referralPct), referralCredit: Number(d.referralCredit),
          darkAuto: !!d.darkAuto, darkStart: Number(d.darkStart), darkEnd: Number(d.darkEnd) } })
          .then(function (x) { applyDark(x.settings); toast(T('সেভ হয়েছে', 'Saved')); })
          .catch(function (e) { toast(e.message, true); }); };
      document.getElementById('d5-credit').onsubmit = function (ev) {
        ev.preventDefault(); var d = Object.fromEntries(new FormData(ev.target));
        api('/api/d5/credit', { body: { email: d.email, amount: Number(d.amount) } })
          .then(function () { toast(T('ক্রেডিট দেওয়া হয়েছে', 'Credit granted')); seller(); })
          .catch(function (e) { toast(e.message, true); }); };
      document.getElementById('d5-recon').onsubmit = function (ev) {
        ev.preventDefault(); var d = Object.fromEntries(new FormData(ev.target));
        api('/api/d5/reconcile', { body: { csv: d.csv } }).then(function (x) {
          document.getElementById('d5-recon-out').innerHTML = '<p>' + svgIcon('check',18) + ' ' + x.matchedCount + ' ' +
            T('মিলেছে', 'matched') + ' · ' + svgIcon('x',18) + ' ' + x.unmatchedCount + ' ' + T('মেলেনি', 'unmatched') + '</p>' +
            x.unmatched.map(function (u) { return '<p class="d5-muted">' + esc(u.line) + '</p>'; }).join('');
        }).catch(function (e) { toast(e.message, true); }); };
      document.getElementById('d5-note').onsubmit = function (ev) {
        ev.preventDefault(); var d = Object.fromEntries(new FormData(ev.target));
        api('/api/d5/notes', { body: d }).then(seller).catch(function (e) { toast(e.message, true); }); };
    }).catch(function (e) { root().innerHTML = '<div class="d5-wrap"><p>' + esc(e.message) + '</p></div>'; });
  }

  /* ---------- admin page ---------- */
  function adminPage() {
    if (!token(true)) { location.hash = '#/admin'; return; }
    root().innerHTML = '<div class="d5-wrap"><p>' + T('লোড হচ্ছে…', 'Loading…') + '</p></div>';
    api('/api/d5-admin/overview', null, true).then(function (j) {
      var listForm = function (id, title, fields, items, label) {
        return '<div class="d5-card"><h3>' + title + '</h3>' +
          items.map(function (x) { return '<p>' + esc(label(x)) +
            ' <button class="d5-btn danger" data-del-list="' + id + '" data-id="' + x.id + '">' + svgIcon('trash',18) + '</button></p>'; }).join('') +
          '<form class="d5-form" data-list="' + id + '">' + fields +
          '<button class="d5-btn">' + T('যোগ করুন', 'Add') + '</button></form></div>';
      };
      root().innerHTML = '<div class="d5-wrap"><h1>' + svgIcon('wrench',18) + ' Kryo Pay Admin — Digital & Content</h1>' +
        '<div class="d5-card"><h3>' + T('ভেরিফাইড ব্যাজ', 'Verified badge') + '</h3>' +
        '<form class="d5-form" id="d5-verified"><input name="email" type="email" required placeholder="Merchant email">' +
        '<label class="d5-row"><input type="checkbox" name="verified" checked style="width:auto"> Verified</label>' +
        '<button class="d5-btn">' + T('সেভ', 'Save') + '</button></form></div>' +
        '<div class="d5-card"><h3>' + T('প্ল্যান তুলনা এডিটর', 'Plan comparison editor') + '</h3>' +
        '<form class="d5-form" id="d5-compare"><textarea name="rows" rows="6" placeholder="Feature | Trial | Starter | Pro | Business">' +
        esc((j.planCompare || []).map(function (r) { return [r.feature, r.trial, r.starter, r.pro, r.business].join(' | '); }).join('\n')) +
        '</textarea><button class="d5-btn">' + T('সেভ', 'Save') + '</button></form></div>' +
        listForm('blog', svgIcon('file-text',18) + ' Blog', '<input name="title" required placeholder="Title"><textarea name="body" placeholder="Body"></textarea>',
          j.blog, function (x) { return x.title; }) +
        listForm('testimonials', svgIcon('star',18) + ' Testimonials', '<input name="name" required placeholder="Name"><input name="shop" placeholder="Shop"><textarea name="text" placeholder="Text"></textarea><input name="stars" type="number" min="1" max="5" value="5">',
          j.testimonials, function (x) { return x.name + ' — ' + x.text; }) +
        listForm('partners', svgIcon('users',18) + ' Partner logos', '<input name="name" required placeholder="Name"><input name="logoUrl" placeholder="Logo URL https://"><input name="url" placeholder="Website https://">',
          j.partners, function (x) { return x.name; }) +
        listForm('incidents', svgIcon('alert',18) + ' Status incidents', '<input name="title" required placeholder="Title"><input name="status" placeholder="investigating / resolved"><textarea name="body" placeholder="Details"></textarea>',
          j.incidents, function (x) { return x.title + ' (' + x.status + ')'; }) +
        '<div class="d5-card"><h3>' + svgIcon('clock',18) + ' Cron monitor</h3>' +
        Object.keys(j.cron || {}).map(function (k) { return '<p>' + esc(k) + ' — ' +
          new Date(j.cron[k].at).toLocaleString() + ' <span class="d5-muted">' + esc(j.cron[k].note || '') + '</span></p>'; }).join('') +
        '<button class="d5-btn ghost" id="d5-cron-ping">Ping</button></div>' +
        '<div class="d5-card"><h3>' + T('ক্যাশ ও রিটেনশন', 'Cache & retention') + '</h3>' +
        '<p class="d5-muted">Cache version: ' + j.cacheVersion + '</p>' +
        '<button class="d5-btn" id="d5-cache">' + T('ক্যাশ ক্লিয়ার', 'Clear cache') + '</button>' +
        '<form class="d5-form" id="d5-retention" style="margin-top:12px">' +
        '<label>Orders days<input name="ordersDays" type="number" value="' + j.retention.ordersDays + '"></label>' +
        '<label>Deliveries days<input name="deliveriesDays" type="number" value="' + j.retention.deliveriesDays + '"></label>' +
        '<label>Logs days<input name="logsDays" type="number" value="' + j.retention.logsDays + '"></label>' +
        '<label class="d5-row"><input type="checkbox" name="run" style="width:auto"> ' + T('এখনই ক্লিনআপ চালান', 'Run cleanup now') + '</label>' +
        '<button class="d5-btn">' + T('সেভ', 'Save') + '</button></form></div>' +
        '<div class="d5-card"><h3>' + svgIcon('lock',18) + ' Admin 2FA force</h3>' +
        '<label class="d5-row"><input type="checkbox" id="d5-force2fa" ' + (j.force2fa ? 'checked' : '') +
        ' style="width:auto"> ' + T('অ্যাডমিন লগইনে 2FA বাধ্যতামূলক', 'Require 2FA for admin login') + '</label>' +
        '<p class="d5-muted">ADMIN_TOTP_SECRET env set থাকতে হবে।</p></div></div>';
      var post = function (path, body) { return api(path, { body: body }, true)
        .then(function () { toast(T('সেভ হয়েছে', 'Saved')); adminPage(); })
        .catch(function (e) { toast(e.message, true); }); };
      document.getElementById('d5-verified').onsubmit = function (ev) {
        ev.preventDefault(); var d = Object.fromEntries(new FormData(ev.target));
        post('/api/d5-admin/verified', { email: d.email, verified: !!d.verified }); };
      document.getElementById('d5-compare').onsubmit = function (ev) {
        ev.preventDefault(); var d = Object.fromEntries(new FormData(ev.target));
        var rows = String(d.rows || '').split('\n').filter(Boolean).map(function (line) {
          var p = line.split('|').map(function (x) { return x.trim(); });
          return { feature: p[0], trial: p[1], starter: p[2], pro: p[3], business: p[4] }; });
        post('/api/d5-admin/plan-compare', { rows: rows }); };
      root().querySelectorAll('[data-list]').forEach(function (f) { f.onsubmit = function (ev) {
        ev.preventDefault(); post('/api/d5-admin/' + f.dataset.list,
          Object.fromEntries(new FormData(f))); }; });
      root().querySelectorAll('[data-del-list]').forEach(function (b) { b.onclick = function () {
        post('/api/d5-admin/' + b.dataset.delList, { deleteId: b.dataset.id }); }; });
      document.getElementById('d5-cron-ping').onclick = function () {
        post('/api/d5-admin/cron', { name: 'manual-ping' }); };
      document.getElementById('d5-cache').onclick = function () { post('/api/d5-admin/cache-clear', {}); };
      document.getElementById('d5-retention').onsubmit = function (ev) {
        ev.preventDefault(); var d = Object.fromEntries(new FormData(ev.target));
        post('/api/d5-admin/retention', { ordersDays: Number(d.ordersDays),
          deliveriesDays: Number(d.deliveriesDays), logsDays: Number(d.logsDays), run: !!d.run }); };
      document.getElementById('d5-force2fa').onchange = function (ev) {
        post('/api/d5-admin/force-2fa', { on: ev.target.checked }); };
    }).catch(function (e) { if (/অ্যাডমিন লগইন|Admin login/.test(e.message||'')) { localStorage.removeItem('atok'); location.hash = '#/admin'; return; } root().innerHTML = '<div class="d5-wrap"><div class="d5-card"><h2>Kryo Pay</h2><p>' + esc(e.message) + '</p><p><a class="d5-btn" href="#/admin">' + T('অ্যাডমিন লগইন', 'Admin login') + '</a></p></div></div>'; });
  }

  function blogPage() {
    document.title = T('ব্লগ', 'Blog') + ' — Kryo Pay';
    root().innerHTML = '<div class="d5-wrap"><h1>' + svgIcon('file-text',18) + ' Blog</h1><p class="d5-muted">' + T('লোড হচ্ছে…', 'Loading…') + '</p></div>';
    api('/api/d5-public/content').then(function (j) {
      root().innerHTML = '<div class="d5-wrap"><h1>' + svgIcon('file-text',18) + ' Blog</h1>' +
        (j.blog.map(function (b) { return '<div class="d5-card"><h3>' + esc(b.title) + '</h3><p>' +
          esc(b.body) + '</p></div>'; }).join('') || '<p>' + T('কোনো পোস্ট নেই', 'No posts yet') + '</p>') +
        (j.testimonials.length ? '<h2>' + svgIcon('star',18) + ' ' + T('মার্চেন্টদের কথা', 'Merchant stories') + '</h2><div class="d5-grid">' +
          j.testimonials.map(function (x) { return '<div class="d5-card"><p>' + svgIcon('star',15).repeat(x.stars || 5) +
            '</p><p>' + esc(x.text) + '</p><p class="d5-muted">' + esc(x.name) + ' · ' + esc(x.shop || '') + '</p></div>'; }).join('') + '</div>' : '') +
        (j.partners.length ? '<h2>' + svgIcon('users',18) + ' Partners</h2><div class="d5-row">' + j.partners.map(function (x) {
          return '<a href="' + esc(x.url || '#') + '" target="_blank" rel="noopener">' +
            (x.logoUrl ? '<img src="' + esc(x.logoUrl) + '" alt="' + esc(x.name) + '" style="height:44px">' : esc(x.name)) + '</a>'; }).join('') + '</div>' : '') +
        (j.planCompare && j.planCompare.length ? '<h2>' + T('প্ল্যান তুলনা', 'Plan comparison') + '</h2>' +
          '<table class="d5-table"><tr><th>Feature</th><th>Trial</th><th>Starter</th><th>Pro</th><th>Business</th></tr>' +
          j.planCompare.map(function (r) { return '<tr><td>' + esc(r.feature) + '</td><td>' + esc(r.trial) +
            '</td><td>' + esc(r.starter) + '</td><td>' + esc(r.pro) + '</td><td>' + esc(r.business) + '</td></tr>'; }).join('') + '</table>' : '') +
        '</div>';
    }).catch(function (e) { root().innerHTML = '<div class="d5-wrap"><div class="d5-card"><h1>' + svgIcon('file-text',18) + ' Blog</h1><p>' + T('ব্লগ এখন লোড করা যাচ্ছে না। একটু পরে আবার চেষ্টা করুন।', 'The blog cannot be loaded right now. Please try again later.') + '</p><p><a class="d5-btn" href="index.html">' + T('হোমে ফিরুন', 'Back home') + '</a></p></div></div>'; });
  }
  function statusPage() {
    api('/api/d5-public/status').then(function (j) {
      root().innerHTML = '<div class="d5-wrap"><h1>' + (j.ok ? svgIcon('check',18) : svgIcon('alert',18)) + ' ' + esc(j.site) + ' Status</h1>' +
        j.components.map(function (c) { return '<div class="d5-card"><b>' + esc(c.name) + '</b> — ' +
          esc(c.status) + '</div>'; }).join('') +
        '<h2>Incidents</h2>' + (j.incidents.map(function (x) {
          return '<div class="d5-card"><b>' + esc(x.title) + '</b> (' + esc(x.status) + ')<p>' + esc(x.body || '') + '</p></div>';
        }).join('') || '<p>' + T('কোনো সমস্যা নেই', 'No incidents') + '</p>') + '</div>';
    }).catch(function (e) { root().innerHTML = '<div class="d5-wrap"><p>' + esc(e.message) + '</p></div>'; });
  }

  function route() {
    var h = location.hash.replace(/^#\/?/, ''), parts = h.split('?'), s = parts[0].split('/');
    var q = new URLSearchParams(parts[1] || '');
    if (s[0] === 'digital') return seller();
    if (s[0] === 'admin-digital') return adminPage();
    if (s[0] === 'dshop' && s[1]) return dshop(decodeURIComponent(s[1]));
    if (s[0] === 'dproduct' && s[1]) return dproduct(s[1]);
    if (s[0] === 'delivery' && s[1]) return delivery(s[1], q.get('key'));
    if (s[0] === 'blog') return blogPage();
  }
  document.addEventListener('click', function (e) {
    if (!e.target.closest || !e.target.closest('#d5-statement')) return;
    fetch(API + '/api/d5/statement', { headers: token() ? { Authorization: 'Bearer ' + token() } : {} })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.blob(); })
      .then(function (b) { var u = URL.createObjectURL(b); window.open(u, '_blank'); setTimeout(function () { URL.revokeObjectURL(u); }, 60000); })
      .catch(function (x) { toast(x.message, true); });
  });
  window.addEventListener('hashchange', route);
  if (/digital|admin-digital|dshop|dproduct|delivery|blog/.test(location.hash)) route();
  /* nav injection */
  setInterval(function () {
    if (!/^#\/(dashboard|admin)/.test(location.hash)) return; var nav = document.querySelector('.menu-items');
    if (!nav || nav.querySelector('a[href="#/admin-digital"]')) return;
    if (document.getElementById('d5-nav') && !/^#\/admin/.test(location.hash)) return;
    /* Digital products now lives in the main USER_MENU (app.js) — no duplicate injection.
       Only the admin shortcut is injected here. */
    var a = document.createElement('span'); a.id = 'd5-nav'; a.hidden = true; nav.appendChild(a);
    if (/^#\/admin/.test(location.hash) && token(true)) {
      var b = document.createElement('a'); b.href = '#/admin-digital';
      b.className = 'menu-item'; b.textContent = T('ডিজিটাল অ্যাডমিন', 'Digital admin');
      nav.appendChild(b);
    }
  }, 1500);
})();
