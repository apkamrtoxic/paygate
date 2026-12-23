/* Kryo Pay sixth feature list UI.
   Seller #/sixth · Admin #/admin-sixth · Public #/course/<id> #/event/<id>
   #/donate/<id> #/book/<id> #/cod/<id>?key= #/emi/<id>?key= #/waorder/<id>
   #/fbpay/<id> #/pricealert/<id> #/customer #/stories #/training #/regions
   + live chat widget. */
(function () {
  'use strict';
  var API = (window.PG_API || '').replace(/\/$/, '');
  var bn = function () { return (localStorage.getItem('lang') || 'bn') !== 'en'; };
  var T = function (b, e) { return bn() ? b : e; };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var tk = function (n) { return '৳' + Number(n || 0).toLocaleString('en-IN'); };
  var root = function () { return document.getElementById('root') || document.body; };
  function api(path, opts, who) {
    opts = opts || {};
    var tok = who === 'admin' ? localStorage.getItem('atok') :
      who === 'customer' ? localStorage.getItem('s6ctok') : localStorage.getItem('tok');
    return fetch(API + path, { method: opts.method || (opts.body ? 'POST' : 'GET'),
      headers: Object.assign({ 'Content-Type': 'application/json' },
        tok ? { Authorization: 'Bearer ' + tok } : {}),
      body: opts.body ? JSON.stringify(opts.body) : undefined })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) throw new Error((bn() ? j.error_bn : j.error) || j.error || ('HTTP ' + r.status)); return j; }); });
  }
  function toast(msg, bad) {
    var d = document.createElement('div'); d.textContent = msg;
    d.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:99999;padding:12px 18px;border-radius:99px;color:#fff;background:' + (bad ? '#e11d48' : '#16a34a');
    document.body.appendChild(d); setTimeout(function () { d.remove(); }, 4200);
  }
  var wrap = function (html) { root().innerHTML = '<div class="s6-wrap">' + html + '</div>'; window.scrollTo(0, 0); };
  var loading = function () { wrap('<p>' + T('লোড হচ্ছে…', 'Loading…') + '</p>'); };
  var errBox = function (e) { if (/^#\/admin/.test(location.hash) && /অ্যাডমিন লগইন|Admin login/.test((e&&e.message)||'')) { localStorage.removeItem('atok'); location.hash = '#/admin'; return; } wrap('<div class="s6-card"><h2>Kryo Pay</h2><p class="s6-err">' + esc(e.message || e) + '</p><p><a href="index.html">' + T('হোমে ফিরুন', 'Back home') + '</a></p></div>'); };
  var buyerFields = function () {
    return '<label>' + T('আপনার নাম', 'Your name') + '<input name="buyerName" required></label>' +
      '<label>' + T('ইমেইল', 'Email') + '<input name="buyerEmail" type="email" required></label>' +
      '<label>' + T('মোবাইল নম্বর', 'Mobile number') + '<input name="buyerPhone" required></label>';
  };
  var formData = function (f) { var o = {}; new FormData(f).forEach(function (v, k) { o[k] = v; }); return o; };
  function payRedirect(j) { location.href = j.checkoutUrl.replace(/^https?:\/\/[^/]+/, ''); }
  function copyBtn(text) {
    return '<button type="button" class="s6-btn ghost" data-copy="' + esc(text) + '">' + T('কপি', 'Copy') + '</button>';
  }
  function pubLink(u) { var s = String(u || ''), i = s.indexOf('#/');
    return i > -1 ? ((/\.vercel\.app$/i.test(location.hostname) ? 'https://kryopay.kesug.com/app.html' : location.origin + location.pathname) + s.slice(i)) : s; }
  function shareBtns(u) { u = pubLink(u);
    return ' <a class="s6-btn" style="text-decoration:none;background:#22c55e;color:#fff" target="_blank" rel="noopener" href="https://wa.me/?text=' + encodeURIComponent(u) + '">WhatsApp</a>' +
      ' <a class="s6-btn" style="text-decoration:none;background:#229ed9;color:#fff" target="_blank" rel="noopener" href="https://t.me/share/url?url=' + encodeURIComponent(u) + '">Telegram</a>'; }
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest && ev.target.closest('[data-copy]');
    if (b) { navigator.clipboard && navigator.clipboard.writeText(b.dataset.copy); toast(T('কপি হয়েছে', 'Copied')); }
  });

  /* ================= SELLER PANEL ================= */
  function seller() {
    if (!localStorage.getItem('tok')) { location.hash = '#/login'; return; }
    loading();
    api('/api/s6/overview').then(function (j) {
      var link = function (p) { return (/vercel\.app$/i.test(location.hostname) ? 'https://kryopay.kesug.com/app.html' : location.origin + location.pathname) + p; };
      var rows = function (items, fn) { return items.length ? items.map(fn).join('') :
        '<p class="s6-muted">' + T('এখনো কিছু নেই', 'Nothing yet') + '</p>'; };
      wrap('<h1>' + T('আরো বিক্রির টুলস', 'More selling tools') + '</h1>' +
      '<p class="s6-muted">' + T('কোর্স, টিকিট, ডোনেশন, বুকিং, COD, EMI, WhatsApp/Facebook অর্ডার, দাম কমার অ্যালার্ট — সব এক জায়গায়।', 'Courses, tickets, donations, booking, COD, EMI, WhatsApp/Facebook orders, price alerts — all in one place.') + '</p>' +

      '<div class="s6-card"><h2>' + svgIcon('graduation',18) + ' ' + T('কোর্স বিক্রি (ভিডিও আনলক)', 'Course selling (video unlock)') + '</h2>' +
      rows(j.courses, function (c) { return '<p><b>' + esc(c.title) + '</b> · ' + tk(c.price) + ' · ' + c.lessonCount + ' ' + T('লেসন', 'lessons') + ' · ' + c.students + ' ' + T('শিক্ষার্থী', 'students') + '<br><code>' + esc(link('#/course/' + c.id)) + '</code> ' + copyBtn(link('#/course/' + c.id)) + '</p>'; }) +
      '<form id="f-course"><label>' + T('কোর্সের নাম', 'Course title') + '<input name="title" required></label>' +
      '<label>' + T('দাম (৳)', 'Price (৳)') + '<input name="price" type="number" min="1" required></label>' +
      '<label>' + T('বিবরণ', 'Description') + '<textarea name="desc"></textarea></label>' +
      '<label>' + T('লেসন (প্রতি লাইনে: নাম | ভিডিও লিংক)', 'Lessons (one per line: title | video link)') + '<textarea name="lessons" required placeholder="Intro | https://youtube.com/..."></textarea></label>' +
      '<button class="s6-btn">' + T('কোর্স তৈরি করুন', 'Create course') + '</button></form></div>' +

      '<div class="s6-card"><h2>' + svgIcon('ticket',18) + ' ' + T('ইভেন্ট টিকিট (QR)', 'Event tickets (QR)') + '</h2>' +
      rows(j.events, function (e) { return '<p><b>' + esc(e.title) + '</b> · ' + tk(e.price) + ' · ' + e.sold + '/' + e.capacity + ' ' + T('বিক্রি', 'sold') + '<br><code>' + esc(link('#/event/' + e.id)) + '</code> ' + copyBtn(link('#/event/' + e.id)) + '</p>'; }) +
      '<form id="f-event"><label>' + T('ইভেন্টের নাম', 'Event title') + '<input name="title" required></label>' +
      '<label>' + T('জায়গা', 'Venue') + '<input name="venue"></label><label>' + T('তারিখ', 'Date') + '<input name="date" type="date"></label>' +
      '<label>' + T('টিকিটের দাম (৳)', 'Ticket price (৳)') + '<input name="price" type="number" min="1" required></label>' +
      '<label>' + T('মোট আসন', 'Capacity') + '<input name="capacity" type="number" min="1" required></label>' +
      '<button class="s6-btn">' + T('ইভেন্ট তৈরি করুন', 'Create event') + '</button></form>' +
      '<form id="f-ticketcheck"><label>' + T('টিকিট QR কোড যাচাই/চেক-ইন', 'Verify / check-in ticket QR code') + '<input name="code" required placeholder="TKT-XXXXX"></label>' +
      '<button class="s6-btn ghost">' + T('চেক-ইন করুন', 'Check in') + '</button></form></div>' +

      '<div class="s6-card"><h2>' + svgIcon('heart',18) + ' ' + T('ডোনেশন পেজ', 'Donation page') + '</h2>' +
      rows(j.donates, function (d) { return '<p><b>' + esc(d.title) + '</b> · ' + tk(d.raised) + (d.goal ? ' / ' + tk(d.goal) + ' (' + d.percent + '%)' : '') + ' · ' + d.donors + ' ' + T('দাতা', 'donors') + '<br><code>' + esc(link('#/donate/' + d.id)) + '</code> ' + copyBtn(link('#/donate/' + d.id)) + '</p>'; }) +
      '<form id="f-donate"><label>' + T('নাম (মসজিদ/চ্যারিটি/কারণ)', 'Title (mosque/charity/cause)') + '<input name="title" required></label>' +
      '<label>' + T('লক্ষ্য (৳, ঐচ্ছিক)', 'Goal (৳, optional)') + '<input name="goal" type="number" min="0"></label>' +
      '<label>' + T('বিবরণ', 'Description') + '<textarea name="desc"></textarea></label>' +
      '<button class="s6-btn">' + T('ডোনেশন পেজ তৈরি করুন', 'Create donation page') + '</button></form></div>' +

      '<div class="s6-card"><h2>' + svgIcon('calendar',18) + ' ' + T('বুকিং ক্যালেন্ডার', 'Booking calendar') + '</h2>' +
      rows(j.services, function (s) { return '<p><b>' + esc(s.name) + '</b> · ' + tk(s.price) + ' · ' + s.durationMin + ' min · ' + s.openHour + ':00–' + s.closeHour + ':00<br><code>' + esc(link('#/book/' + s.id)) + '</code> ' + copyBtn(link('#/book/' + s.id)) + '</p>'; }) +
      '<form id="f-service"><label>' + T('সার্ভিসের নাম (সেলুন/ডাক্তার…)', 'Service name (salon/doctor…)') + '<input name="name" required></label>' +
      '<label>' + T('দাম (৳)', 'Price (৳)') + '<input name="price" type="number" min="1" required></label>' +
      '<label>' + T('এক স্লট কত মিনিট', 'Minutes per slot') + '<input name="durationMin" type="number" value="60" min="10"></label>' +
      '<label>' + T('খোলার সময় (ঘণ্টা)', 'Open hour') + '<input name="openHour" type="number" value="9" min="0" max="23"></label>' +
      '<label>' + T('বন্ধের সময় (ঘণ্টা)', 'Close hour') + '<input name="closeHour" type="number" value="21" min="1" max="24"></label>' +
      '<label>' + T('প্রতি স্লটে কয়জন', 'Bookings per slot') + '<input name="slotsPerSlot" type="number" value="1" min="1"></label>' +
      '<button class="s6-btn">' + T('সার্ভিস তৈরি করুন', 'Create service') + '</button></form></div>' +

      '<div class="s6-card"><h2>' + svgIcon('truck',18) + ' ' + T('COD অগ্রিম পেমেন্ট', 'COD advance payment') + '</h2>' +
      '<form id="f-cod"><label>' + T('পণ্য', 'Product') + '<input name="title" required></label>' +
      '<label>' + T('মোট দাম (৳)', 'Total (৳)') + '<input name="total" type="number" min="1" required></label>' +
      '<label>' + T('অগ্রিম (ডেলিভারি চার্জ)', 'Advance (delivery charge)') + '<input name="advance" type="number" min="1" required></label>' +
      '<label>' + T('গ্রাহকের নাম', 'Customer name') + '<input name="buyerName"></label>' +
      '<label>' + T('গ্রাহকের মোবাইল', 'Customer mobile') + '<input name="buyerPhone"></label>' +
      '<label>' + T('গ্রাহকের ইমেইল', 'Customer email') + '<input name="buyerEmail" type="email"></label>' +
      '<label>' + T('ঠিকানা', 'Address') + '<textarea name="address"></textarea></label>' +
      '<button class="s6-btn">' + T('COD অর্ডার লিংক বানান', 'Create COD order link') + '</button></form><div id="cod-out"></div></div>' +

      '<div class="s6-card"><h2>' + svgIcon('card',18) + ' ' + T('EMI / কিস্তি', 'EMI / installments') + '</h2>' +
      rows(j.emis, function (e) { return '<p><b>' + esc(e.title) + '</b> · ' + tk(e.total) + ' · ' + e.paidCount + '/' + e.schedule.length + ' ' + T('পরিশোধ', 'paid') + ' · ' + T('বাকি', 'remaining') + ' ' + tk(e.remaining) + ' · ' + esc(e.status) + '</p>'; }) +
      '<form id="f-emi"><label>' + T('পণ্য', 'Product') + '<input name="title" required></label>' +
      '<label>' + T('মোট দাম (৳)', 'Total (৳)') + '<input name="total" type="number" min="2" required></label>' +
      '<label>' + T('কয় মাসের কিস্তি', 'Months') + '<input name="months" type="number" value="3" min="2" max="36"></label>' +
      '<label>' + T('ডাউন পেমেন্ট %', 'Down payment %') + '<input name="downPct" type="number" value="20" min="0" max="90"></label>' +
      '<label>' + T('গ্রাহকের নাম', 'Customer name') + '<input name="buyerName"></label>' +
      '<label>' + T('গ্রাহকের মোবাইল', 'Customer mobile') + '<input name="buyerPhone"></label>' +
      '<label>' + T('গ্রাহকের ইমেইল', 'Customer email') + '<input name="buyerEmail" type="email"></label>' +
      '<button class="s6-btn">' + T('EMI প্ল্যান বানান', 'Create EMI plan') + '</button></form><div id="emi-out"></div></div>' +

      '<div class="s6-card"><h2>' + svgIcon('message',18) + ' ' + T('WhatsApp অর্ডার লিংক', 'WhatsApp order link') + '</h2>' +
      rows(j.walinks, function (w) { return '<p><b>' + esc(w.title) + '</b> · ' + tk(w.amount) + ' · ' + w.clicks + ' clicks<br><code>' + esc(link('#/waorder/' + w.id)) + '</code> ' + copyBtn(link('#/waorder/' + w.id)) + '</p>'; }) +
      '<form id="f-wa"><label>' + T('পণ্যের নাম', 'Product') + '<input name="title" required></label>' +
      '<label>' + T('আপনার WhatsApp নম্বর', 'Your WhatsApp number') + '<input name="whatsapp" required placeholder="8801XXXXXXXXX"></label>' +
      '<label>' + T('দাম (৳)', 'Amount (৳)') + '<input name="amount" type="number" min="1" required></label>' +
      '<button class="s6-btn">' + T('লিংক বানান', 'Create link') + '</button></form><div id="wa-out"></div></div>' +

      '<div class="s6-card"><h2>' + svgIcon('book',18) + ' ' + T('Facebook কমেন্ট পেমেন্ট লিংক', 'Facebook comment payment link') + '</h2>' +
      '<p class="s6-muted">' + T('কেউ কমেন্টে কীওয়ার্ড লিখলে তৈরি reply টা paste করুন — পেমেন্ট লিংকসহ যাবে।', 'When someone comments the keyword, paste the ready reply — it carries the payment link.') + '</p>' +
      rows(j.fblinks, function (f) { return '<p><b>' + esc(f.keyword) + '</b> → ' + esc(f.title) + ' · ' + tk(f.amount) + '<br><code>' + esc(link('#/fbpay/' + f.id)) + '</code> ' + copyBtn(link('#/fbpay/' + f.id)) + '</p>'; }) +
      '<form id="f-fb"><label>' + T('কীওয়ার্ড (যেমন: order)', 'Keyword (e.g. order)') + '<input name="keyword" required></label>' +
      '<label>' + T('পণ্য', 'Product') + '<input name="title" required></label>' +
      '<label>' + T('দাম (৳)', 'Amount (৳)') + '<input name="amount" type="number" min="1" required></label>' +
      '<button class="s6-btn">' + T('বানান', 'Generate') + '</button></form><div id="fb-out"></div></div>' +

      '<div class="s6-card"><h2>' + svgIcon('bell',18) + ' ' + T('দাম কমার অ্যালার্ট', 'Price-drop alert') + '</h2>' +
      rows(j.watches, function (w) { return '<p><b>' + esc(w.title) + '</b> · ' + T('এখন', 'now') + ' ' + tk(w.currentPrice) + ' · ' + T('টার্গেট', 'target') + ' ' + tk(w.targetPrice) +
        '<br><code>' + esc(link('#/pricealert/' + w.id)) + '</code> ' + copyBtn(link('#/pricealert/' + w.id)) +
        '</p><form class="f-price" data-id="' + w.id + '"><label>' + T('নতুন দাম বসান', 'Set new price') + '<input name="currentPrice" type="number" min="1" required></label><button class="s6-btn ghost">' + T('আপডেট', 'Update') + '</button></form>'; }) +
      '<form id="f-watch"><label>' + T('পণ্য', 'Product') + '<input name="title" required></label>' +
      '<label>' + T('বর্তমান দাম (৳)', 'Current price (৳)') + '<input name="currentPrice" type="number" min="1" required></label>' +
      '<label>' + T('টার্গেট দাম (৳)', 'Target price (৳)') + '<input name="targetPrice" type="number" min="1" required></label>' +
      '<button class="s6-btn">' + T('অ্যালার্ট পেজ বানান', 'Create alert page') + '</button></form></div>' +

      '<div class="s6-card"><h2>' + svgIcon('wallet',18) + ' ' + T('গ্রাহক ওয়ালেট ক্রেডিট', 'Customer wallet credit') + '</h2>' +
      '<form id="f-credit"><label>' + T('গ্রাহকের ইমেইল', 'Customer email') + '<input name="email" type="email" required></label>' +
      '<label>' + T('পরিমাণ (৳)', 'Amount (৳)') + '<input name="amount" type="number" required></label>' +
      '<button class="s6-btn">' + T('ক্রেডিট দিন', 'Grant credit') + '</button></form>' +
      '<p class="s6-muted">' + T('গ্রাহক লগইন পেজ:', 'Customer login page:') + ' <code>' + esc(link('#/customer')) + '</code></p></div>' +

      '<div class="s6-card"><h2>' + svgIcon('gift',18) + ' ' + T('প্ল্যান গিফট কোড', 'Plan gift code') + '</h2>' +
      '<form id="f-gift"><label>' + T('কোড বসান', 'Enter code') + '<input name="code" required placeholder="GIFT-XXXXX"></label>' +
      '<button class="s6-btn">' + T('রিডিম করুন', 'Redeem') + '</button></form></div>' +

      '<div class="s6-card"><h2>' + svgIcon('package',18) + ' ' + T('সাম্প্রতিক অর্ডার', 'Recent orders') + '</h2>' +
      rows(j.orders.slice(0, 30), function (o) {
        return '<p><b>' + esc(o.title) + '</b> · ' + esc(o.kind) + ' · ' + tk(o.amount) + ' · <span class="s6-badge">' + esc(o.status) + '</span> · ' + esc(o.buyerName) + ' ' + esc(o.buyerPhone) +
          (o.slotDate ? ' · ' + esc(o.slotDate) + ' ' + esc(o.slotTime) : '') +
          (o.kind === 'cod' && o.status === 'advance_paid' ? ' <button class="s6-btn ghost" data-cod-done="' + o.id + '">' + T('ডেলিভারি সম্পন্ন', 'Mark delivered') + '</button>' : '') +
          (o.kind === 'booking' && o.status === 'confirmed' ? ' <button class="s6-btn ghost" data-book-cancel="' + o.id + '">' + T('বুকিং বাতিল', 'Cancel booking') + '</button>' : '') + '</p>';
      }) + '</div>' +
      '<p><a href="#/dashboard">' + (window.svgIcon ? svgIcon('back', 16) : '') + ' ' + T('ড্যাশবোর্ড', 'Dashboard') + '</a></p>');

      var on = function (id, fn) { var f = document.getElementById(id); if (f) f.onsubmit = function (ev) { ev.preventDefault(); fn(formData(f), f); }; };
      var reload = function (msg) { toast(msg); seller(); };
      on('f-course', function (d) {
        d.lessons = String(d.lessons || '').split('\n').map(function (line) {
          var parts = line.split('|'); return { title: (parts[0] || '').trim(), videoUrl: (parts[1] || '').trim() };
        }).filter(function (l) { return l.title && l.videoUrl; });
        api('/api/s6/courses', { body: d }).then(function () { reload(T('কোর্স তৈরি হয়েছে', 'Course created')); }).catch(function (e) { toast(e.message, 1); });
      });
      on('f-event', function (d) { api('/api/s6/events', { body: d }).then(function () { reload(T('ইভেন্ট তৈরি হয়েছে', 'Event created')); }).catch(function (e) { toast(e.message, 1); }); });
      on('f-ticketcheck', function (d) { api('/api/s6/ticket-check', { body: d }).then(function (r) {
        toast(r.ok ? T('চেক-ইন সম্পন্ন: ', 'Checked in: ') + (r.buyerName || '') : T('এই টিকিট আগেই ব্যবহার হয়েছে', 'Ticket already used'), !r.ok);
      }).catch(function (e) { toast(e.message, 1); }); });
      on('f-donate', function (d) { api('/api/s6/donates', { body: d }).then(function () { reload(T('ডোনেশন পেজ তৈরি হয়েছে', 'Donation page created')); }).catch(function (e) { toast(e.message, 1); }); });
      on('f-service', function (d) { api('/api/s6/services', { body: d }).then(function () { reload(T('সার্ভিস তৈরি হয়েছে', 'Service created')); }).catch(function (e) { toast(e.message, 1); }); });
      on('f-cod', function (d) { api('/api/s6/cod', { body: d }).then(function (r) {
        document.getElementById('cod-out').innerHTML = '<p>' + T('গ্রাহককে এই লিংক পাঠান:', 'Send this link to the customer:') + '<br><code>' + esc(pubLink(r.link)) + '</code> ' + copyBtn(pubLink(r.link)) + shareBtns(r.link) + '</p>';
        toast(T('COD লিংক তৈরি হয়েছে', 'COD link created'));
      }).catch(function (e) { toast(e.message, 1); }); });
      on('f-emi', function (d) { api('/api/s6/emi', { body: d }).then(function (r) {
        document.getElementById('emi-out').innerHTML = '<p>' + T('গ্রাহকের EMI লিংক:', 'Customer EMI link:') + '<br><code>' + esc(pubLink(r.link)) + '</code> ' + copyBtn(pubLink(r.link)) + shareBtns(r.link) + '</p>' +
          r.emi.schedule.map(function (s) { return '<p>' + esc(s.label) + ' · ' + tk(s.amount) + ' · ' + new Date(s.dueAt).toLocaleDateString() + '</p>'; }).join('');
      }).catch(function (e) { toast(e.message, 1); }); });
      on('f-wa', function (d) { api('/api/s6/walinks', { body: d }).then(function (r) {
        document.getElementById('wa-out').innerHTML = '<p>' + T('অর্ডার পেজ:', 'Order page:') + ' <code>' + esc(pubLink(r.link)) + '</code> ' + copyBtn(pubLink(r.link)) + shareBtns(r.link) +
          '<br>WhatsApp: <code>' + esc(r.whatsappLink) + '</code> ' + copyBtn(r.whatsappLink) + '</p>';
      }).catch(function (e) { toast(e.message, 1); }); });
      on('f-fb', function (d) { api('/api/s6/fblinks', { body: d }).then(function (r) {
        document.getElementById('fb-out').innerHTML = '<p>' + T('কমেন্ট reply (paste করুন):', 'Comment reply (paste this):') +
          '<br><code>' + esc(r.commentReply) + '</code> ' + copyBtn(r.commentReply) + '</p><p class="s6-muted">' + esc(r.instruction) + '</p>';
      }).catch(function (e) { toast(e.message, 1); }); });
      on('f-watch', function (d) { api('/api/s6/watches', { body: d }).then(function () { reload(T('অ্যালার্ট পেজ তৈরি হয়েছে', 'Alert page created')); }).catch(function (e) { toast(e.message, 1); }); });
      document.querySelectorAll('.f-price').forEach(function (f) {
        f.onsubmit = function (ev) { ev.preventDefault(); var d = formData(f); d.id = f.dataset.id;
          api('/api/s6/watches', { body: d }).then(function (r) {
            toast(T('দাম আপডেট হয়েছে', 'Price updated') + (r.alerted ? ' · ' + r.alerted + ' ' + T('জনকে অ্যালার্ট গেছে', 'alerted') : '')); seller();
          }).catch(function (e) { toast(e.message, 1); }); };
      });
      on('f-credit', function (d) { api('/api/s6/customer-credit', { body: d }).then(function (r) {
        toast(T('ক্রেডিট দেওয়া হয়েছে। ব্যালেন্স: ', 'Credit granted. Balance: ') + tk(r.balance));
      }).catch(function (e) { toast(e.message, 1); }); });
      on('f-gift', function (d) { api('/api/s6/gift-redeem', { body: d }).then(function (r) {
        toast(T('গিফট চালু হয়েছে: ', 'Gift activated: ') + r.plan + ' · ' + r.days + ' ' + T('দিন', 'days'));
      }).catch(function (e) { toast(e.message, 1); }); });
      document.querySelectorAll('[data-cod-done]').forEach(function (b) {
        b.onclick = function () { api('/api/s6/cod-delivered', { body: { id: b.dataset.codDone } })
          .then(function () { reload(T('ডেলিভারি সম্পন্ন', 'Delivered')); }).catch(function (e) { toast(e.message, 1); }); };
      });
      document.querySelectorAll('[data-book-cancel]').forEach(function (b) {
        b.onclick = function () { api('/api/s6/booking-cancel', { body: { id: b.dataset.bookCancel } })
          .then(function () { reload(T('বুকিং বাতিল', 'Booking cancelled')); }).catch(function (e) { toast(e.message, 1); }); };
      });
    }).catch(errBox);
  }

  /* ================= PUBLIC PAGES ================= */
  function orderForm(title, sub, amountHtml, onSubmit, extra) {
    wrap('<div class="s6-card"><h1>' + esc(title) + '</h1><p class="s6-muted">' + esc(sub || '') + '</p>' +
      amountHtml + '<form id="s6-order">' + buyerFields() + (extra || '') +
      '<button class="s6-btn big">' + T('পেমেন্ট করুন', 'Pay now') + '</button></form></div>');
    document.getElementById('s6-order').onsubmit = function (ev) {
      ev.preventDefault(); onSubmit(formData(ev.target));
    };
  }
  function coursePage(id) {
    loading();
    api('/api/s6-public/course?id=' + id).then(function (j) {
      var c = j.course;
      orderForm(c.title, c.desc, '<p class="s6-price">' + tk(c.price) + '</p>' +
        c.lessons.map(function (l, i) { return '<p>' + svgIcon('lock',18) + ' ' + (i + 1) + '. ' + esc(l.title) + (l.duration ? ' · ' + esc(l.duration) : '') + '</p>'; }).join('') +
        '<p class="s6-muted">' + T('পেমেন্ট যাচাই হলেই সব ভিডিও আনলক হবে।', 'All videos unlock after payment verification.') + '</p>',
        function (d) { d.id = id; api('/api/s6-public/course-enroll', { body: d }).then(function (r) {
          localStorage.setItem('s6course:' + r.orderId, r.accessKey); payRedirect(r);
        }).catch(function (e) { toast(e.message, 1); }); });
    }).catch(errBox);
  }
  function eventPage(id) {
    loading();
    api('/api/s6-public/event?id=' + id).then(function (j) {
      var e = j.event;
      orderForm(e.title, (e.venue || '') + (e.date ? ' · ' + e.date : '') + ' · ' + e.left + ' ' + T('টিকিট বাকি', 'tickets left'),
        '<p class="s6-price">' + tk(e.price) + ' / ' + T('টিকিট', 'ticket') + '</p>',
        function (d) { d.id = id; api('/api/s6-public/event-buy', { body: d }).then(function (r) {
          localStorage.setItem('s6ticket:' + r.orderId, r.accessKey); payRedirect(r);
        }).catch(function (x) { toast(x.message, 1); }); },
        '<label>' + T('কয়টি টিকিট', 'How many tickets') + '<input name="qty" type="number" value="1" min="1" max="20"></label>');
    }).catch(errBox);
  }
  function donatePage(id) {
    loading();
    api('/api/s6-public/donate?id=' + id).then(function (j) {
      var d = j.donate;
      wrap('<div class="s6-card"><h1>' + svgIcon('heart',18) + ' ' + esc(d.title) + '</h1><p class="s6-muted">' + esc(d.desc) + '</p>' +
        '<p class="s6-price">' + tk(d.raised) + (d.goal ? ' / ' + tk(d.goal) : '') + '</p>' +
        (d.goal ? '<div class="s6-bar"><i style="width:' + d.percent + '%"></i></div><p>' + d.percent + '% · ' + d.donors + ' ' + T('দাতা', 'donors') + '</p>' : '') +
        '<form id="s6-order"><label>' + T('ডোনেশনের পরিমাণ (৳)', 'Donation amount (৳)') + '<input name="amount" type="number" min="10" required></label>' +
        buyerFields() + '<label class="s6-check"><input type="checkbox" name="anonymous"> ' + T('নাম গোপন রাখুন', 'Donate anonymously') + '</label>' +
        '<button class="s6-btn big">' + T('ডোনেট করুন', 'Donate') + '</button></form>' +
        (j.donors.length ? '<h3>' + T('সাম্প্রতিক দাতা', 'Recent donors') + '</h3>' + j.donors.map(function (x) {
          return '<p>' + esc(x.name) + ' · ' + tk(x.amount) + '</p>'; }).join('') : '') + '</div>');
      document.getElementById('s6-order').onsubmit = function (ev) {
        ev.preventDefault(); var dta = formData(ev.target); dta.id = id; dta.anonymous = !!dta.anonymous;
        api('/api/s6-public/donate-pay', { body: dta }).then(payRedirect).catch(function (e) { toast(e.message, 1); });
      };
    }).catch(errBox);
  }
  function bookPage(id) {
    loading();
    var today = new Date().toISOString().slice(0, 10);
    function load(date) {
      api('/api/s6-public/service?id=' + id + '&date=' + date).then(function (j) {
        var s = j.service;
        wrap('<div class="s6-card"><h1>' + svgIcon('calendar',18) + ' ' + esc(s.name) + '</h1><p class="s6-muted">' + esc(s.desc) + '</p>' +
          '<p class="s6-price">' + tk(s.price) + ' · ' + s.durationMin + ' min</p>' +
          '<label>' + T('তারিখ', 'Date') + '<input type="date" id="bk-date" value="' + date + '" min="' + today + '"></label>' +
          '<div class="s6-slots">' + j.slots.map(function (sl) {
            return '<button type="button" class="s6-slot" data-time="' + sl.time + '"' + (sl.left < 1 ? ' disabled' : '') + '>' +
              sl.time + (sl.left < 1 ? ' · ' + T('পূর্ণ', 'full') : '') + '</button>';
          }).join('') + '</div><form id="s6-order">' + buyerFields() +
          '<input type="hidden" name="time" id="bk-time"><button class="s6-btn big">' + T('বুকিং পেমেন্ট করুন', 'Pay & book') + '</button></form></div>');
        document.getElementById('bk-date').onchange = function (ev) { load(ev.target.value); };
        document.querySelectorAll('.s6-slot').forEach(function (b) {
          b.onclick = function () {
            document.querySelectorAll('.s6-slot').forEach(function (x) { x.classList.remove('on'); });
            b.classList.add('on'); document.getElementById('bk-time').value = b.dataset.time;
          };
        });
        document.getElementById('s6-order').onsubmit = function (ev) {
          ev.preventDefault(); var d = formData(ev.target); d.id = id; d.date = date;
          if (!d.time) { toast(T('আগে সময় বাছুন', 'Choose a time slot first'), 1); return; }
          api('/api/s6-public/book', { body: d }).then(payRedirect).catch(function (e) { toast(e.message, 1); });
        };
      }).catch(errBox);
    }
    load(today);
  }
  function codPage(id, key) {
    loading();
    api('/api/s6-public/cod?id=' + id + '&key=' + encodeURIComponent(key || '')).then(function (j) {
      var o = j.order;
      wrap('<div class="s6-card"><h1>' + svgIcon('truck',18) + ' ' + esc(o.title) + '</h1>' +
        '<p>' + T('মোট', 'Total') + ': <b>' + tk(o.total) + '</b><br>' + T('অগ্রিম (এখন)', 'Advance (now)') + ': <b>' + tk(o.amount) + '</b><br>' +
        T('ডেলিভারিতে বাকি', 'Due on delivery') + ': <b>' + tk(o.due) + '</b></p>' +
        '<p>' + T('অবস্থা', 'Status') + ': <span class="s6-badge">' + esc(o.status) + '</span></p>' +
        (o.status === 'awaiting_advance'
          ? '<form id="s6-order">' + (o.buyerName ? '' : buyerFields()) + '<button class="s6-btn big">' + T('অগ্রিম পেমেন্ট করুন', 'Pay advance') + '</button></form>'
          : '<p>' + svgIcon('check',18) + ' ' + T('অগ্রিম পাওয়া গেছে। ডেলিভারির সময় বাকি ' + tk(o.due) + ' দেবেন।', 'Advance received. Pay ' + tk(o.due) + ' on delivery.') + '</p>') + '</div>');
      var f = document.getElementById('s6-order');
      if (f) f.onsubmit = function (ev) { ev.preventDefault(); var d = formData(ev.target); d.id = id; d.key = key;
        api('/api/s6-public/cod-pay', { body: d }).then(payRedirect).catch(function (e) { toast(e.message, 1); }); };
    }).catch(errBox);
  }
  function emiPage(id, key) {
    loading();
    api('/api/s6-public/emi?id=' + id + '&key=' + encodeURIComponent(key || '')).then(function (j) {
      var e = j.emi, next = e.schedule.filter(function (s) { return s.status !== 'paid'; })[0];
      wrap('<div class="s6-card"><h1>' + svgIcon('card',18) + ' ' + esc(e.title) + '</h1><p class="s6-price">' + tk(e.total) + '</p>' +
        e.schedule.map(function (s) { return '<p>' + (s.status === 'paid' ? svgIcon('check',18) : svgIcon('clock',18)) + ' ' + esc(s.label) + ' · ' + tk(s.amount) + ' · ' + new Date(s.dueAt).toLocaleDateString() + '</p>'; }).join('') +
        '<p>' + T('বাকি', 'Remaining') + ': <b>' + tk(e.remaining) + '</b></p>' +
        (next ? '<form id="s6-order">' + (e.buyerName ? '' : buyerFields()) +
          '<button class="s6-btn big">' + T('পরের কিস্তি দিন', 'Pay next installment') + ' · ' + tk(next.amount) + '</button></form>'
          : '<p>' + svgIcon('check',18) + ' ' + T('সব কিস্তি সম্পন্ন!', 'All installments completed!') + '</p>') + '</div>');
      var f = document.getElementById('s6-order');
      if (f) f.onsubmit = function (ev) { ev.preventDefault(); var d = formData(ev.target); d.id = id; d.key = key;
        api('/api/s6-public/emi-pay', { body: d }).then(payRedirect).catch(function (x) { toast(x.message, 1); }); };
    }).catch(errBox);
  }
  function waPage(id) {
    loading();
    api('/api/s6-public/walink?id=' + id).then(function (j) {
      var w = j.walink;
      orderForm(w.title, T('WhatsApp অর্ডার', 'WhatsApp order'), '<p class="s6-price">' + tk(w.amount) + '</p>',
        function (d) { d.id = id; api('/api/s6-public/wa-order', { body: d }).then(function (r) {
          localStorage.setItem('s6wa:' + r.ref, r.whatsappLink); payRedirect(r);
        }).catch(function (e) { toast(e.message, 1); }); },
        '<label>' + T('ঠিকানা', 'Address') + '<textarea name="address"></textarea></label>');
    }).catch(errBox);
  }
  function fbPage(id) {
    loading();
    api('/api/s6-public/fblink?id=' + id).then(function (j) {
      var f = j.fblink;
      orderForm(f.title, T('Facebook অর্ডার', 'Facebook order'), '<p class="s6-price">' + tk(f.amount) + '</p>',
        function (d) { d.id = id; api('/api/s6-public/fb-pay', { body: d }).then(payRedirect)
          .catch(function (e) { toast(e.message, 1); }); },
        '<label>' + T('ঠিকানা', 'Address') + '<textarea name="address"></textarea></label>');
    }).catch(errBox);
  }
  function priceAlertPage(id) {
    loading();
    api('/api/s6-public/pricealert?id=' + id).then(function (j) {
      var w = j.watch;
      wrap('<div class="s6-card"><h1>' + svgIcon('bell',18) + ' ' + esc(w.title) + '</h1>' +
        '<p class="s6-price">' + tk(w.currentPrice) + '</p>' +
        '<p class="s6-muted">' + T('দাম কমলে জানিয়ে দেবো।', 'We will tell you when the price drops.') + '</p>' +
        '<form id="s6-order"><label>' + T('আপনার টার্গেট দাম (৳)', 'Your target price (৳)') + '<input name="targetPrice" type="number" value="' + w.targetPrice + '" min="1"></label>' +
        '<label>' + T('ইমেইল', 'Email') + '<input name="email" type="email"></label>' +
        '<label>' + T('মোবাইল', 'Mobile') + '<input name="phone"></label>' +
        '<button class="s6-btn big">' + T('অ্যালার্ট চালু করুন', 'Set alert') + '</button></form></div>');
      document.getElementById('s6-order').onsubmit = function (ev) {
        ev.preventDefault(); var d = formData(ev.target); d.id = id;
        api('/api/s6-public/pricealert-subscribe', { body: d }).then(function () {
          toast(T('অ্যালার্ট চালু হয়েছে!', 'Alert set!'));
        }).catch(function (e) { toast(e.message, 1); });
      };
    }).catch(errBox);
  }
  function customerPage() {
    if (localStorage.getItem('s6ctok')) {
      loading();
      api('/api/s6-public/customer-history', {}, 'customer').then(function (j) {
        wrap('<div class="s6-card"><h1>' + svgIcon('wallet',18) + ' ' + T('আমার ওয়ালেট', 'My wallet') + '</h1>' +
          '<p>' + esc(j.name || j.email) + '</p><p class="s6-price">' + tk(j.balance) + '</p>' +
          '<p class="s6-muted">' + T('মোট পেমেন্ট', 'Total paid') + ': ' + tk(j.totalPaid) + '</p>' +
          '<h3>' + T('ইতিহাস', 'History') + '</h3>' +
          (j.history.length ? j.history.map(function (h) {
            return '<p>' + esc(h.title || h.type) + ' · ' + tk(h.amount) + ' · ' + esc(h.status || '') +
              ' · ' + new Date(h.at).toLocaleString() + '</p>'; }).join('')
            : '<p class="s6-muted">' + T('এখনো কোনো ইতিহাস নেই', 'No history yet') + '</p>') +
          '<button class="s6-btn ghost" id="c-out">' + T('লগআউট', 'Log out') + '</button></div>');
        document.getElementById('c-out').onclick = function () { localStorage.removeItem('s6ctok'); customerPage(); };
      }).catch(function () { localStorage.removeItem('s6ctok'); customerPage(); });
      return;
    }
    wrap('<div class="s6-card"><h1>' + svgIcon('wallet',18) + ' ' + T('গ্রাহক লগইন', 'Customer login') + '</h1>' +
      '<form id="c-login"><label>' + T('ইমেইল', 'Email') + '<input name="email" type="email" required></label>' +
      '<label>' + T('পাসওয়ার্ড', 'Password') + '<input name="password" type="password" required></label>' +
      '<button class="s6-btn big">' + T('লগইন', 'Log in') + '</button></form>' +
      '<h3>' + T('নতুন অ্যাকাউন্ট', 'New account') + '</h3>' +
      '<form id="c-reg"><label>' + T('নাম', 'Name') + '<input name="name"></label>' +
      '<label>' + T('ইমেইল', 'Email') + '<input name="email" type="email" required></label>' +
      '<label>' + T('মোবাইল', 'Mobile') + '<input name="phone"></label>' +
      '<label>' + T('পাসওয়ার্ড (৬+)', 'Password (6+)') + '<input name="password" type="password" required minlength="6"></label>' +
      '<button class="s6-btn">' + T('অ্যাকাউন্ট খুলুন', 'Create account') + '</button></form></div>');
    document.getElementById('c-login').onsubmit = function (ev) { ev.preventDefault();
      api('/api/s6-public/customer-login', { body: formData(ev.target) }).then(function (j) {
        localStorage.setItem('s6ctok', j.token); customerPage();
      }).catch(function (e) { toast(e.message, 1); }); };
    document.getElementById('c-reg').onsubmit = function (ev) { ev.preventDefault();
      api('/api/s6-public/customer-register', { body: formData(ev.target) }).then(function (j) {
        localStorage.setItem('s6ctok', j.token); customerPage();
      }).catch(function (e) { toast(e.message, 1); }); };
  }
  function storiesPage() {
    loading();
    Promise.all([api('/api/s6-public/stories'), api('/api/s6-public/flash'), api('/api/s6-public/contest')])
      .then(function (rs) {
        wrap('<h1>' + svgIcon('star',18) + ' ' + T('সফলতার গল্প', 'Success stories') + '</h1>' +
          rs[1].campaigns.map(function (f) { return '<div class="s6-card flash"><h2>' + svgIcon('zap',18) + ' ' + esc(f.title || 'Flash sale') +
            '</h2><p>' + f.pct + '% OFF · <code>' + esc(f.code) + '</code> ' + copyBtn(f.code) + '</p></div>'; }).join('') +
          (rs[0].stories.length ? rs[0].stories.map(function (s) {
            return '<div class="s6-card"><h2>' + esc(s.title) + '</h2><p class="s6-muted">' + esc(s.merchant) + '</p><p>' +
              esc(bn() && s.bodyBn ? s.bodyBn : s.body) + '</p>' + (s.result ? '<p><b>' + esc(s.result) + '</b></p>' : '') + '</div>';
          }).join('') : '<p class="s6-muted">' + T('শীঘ্রই আসছে', 'Coming soon') + '</p>') +
          '<div class="s6-card"><h2>' + svgIcon('trophy',18) + ' ' + esc(rs[2].contest.title || 'Affiliate Contest') + '</h2>' +
          (rs[2].contest.prize ? '<p>' + T('পুরস্কার', 'Prize') + ': ' + esc(rs[2].contest.prize) + '</p>' : '') +
          rs[2].leaderboard.map(function (x, i) { return '<p>' + (i + 1) + '. ' + esc(x.name) + ' · ' + x.referrals + ' referrals · ' + tk(x.earnings) + '</p>'; }).join('') + '</div>' +
          '<div class="s6-card"><h2>' + svgIcon('phone',18) + ' ' + T('ফ্রি ডেমো বুক করুন', 'Book a free demo') + '</h2>' +
          '<form id="demo-f">' + buyerFields() +
          '<label>' + T('ব্যবসার নাম', 'Business name') + '<input name="business"></label>' +
          '<label>' + T('তারিখ', 'Date') + '<input name="date" type="date" required></label>' +
          '<label>' + T('সময়', 'Time') + '<input name="time" type="time"></label>' +
          '<button class="s6-btn">' + T('ডেমো বুক করুন', 'Book demo') + '</button></form></div>' +
          '<div class="s6-card"><h2>' + svgIcon('lightbulb',18) + ' ' + T('নতুন পেমেন্ট মাধ্যম চাই?', 'Want a new payment method?') + '</h2>' +
          '<form id="method-f"><label>' + T('মাধ্যমের নাম', 'Method name') + '<input name="method" required></label>' +
          '<label>' + T('বিস্তারিত', 'Details') + '<textarea name="details"></textarea></label>' +
          '<label>' + T('আপনার ইমেইল', 'Your email') + '<input name="email" type="email"></label>' +
          '<button class="s6-btn">' + T('অনুরোধ পাঠান', 'Send request') + '</button></form></div>');
        document.getElementById('demo-f').onsubmit = function (ev) { ev.preventDefault();
          api('/api/s6-public/demo-book', { body: formData(ev.target) }).then(function () {
            toast(T('ডেমো বুক হয়েছে! আমরা যোগাযোগ করবো।', 'Demo booked! We will contact you.'));
          }).catch(function (e) { toast(e.message, 1); }); };
        document.getElementById('method-f').onsubmit = function (ev) { ev.preventDefault();
          api('/api/s6-public/method-request', { body: formData(ev.target) }).then(function () {
            toast(T('অনুরোধ পাঠানো হয়েছে', 'Request sent'));
          }).catch(function (e) { toast(e.message, 1); }); };
      }).catch(errBox);
  }
  function trainingPage() {
    loading();
    api('/api/s6-public/training').then(function (j) {
      wrap('<h1>' + svgIcon('graduation',18) + ' ' + T('মার্চেন্ট ট্রেনিং', 'Merchant training') + '</h1>' +
        (j.lessons.length ? j.lessons.map(function (l) {
          return '<div class="s6-card"><h2>' + esc(l.title) + '</h2><p class="s6-muted">' + esc(l.category) + '</p><p>' +
            esc(l.desc) + '</p><p><a class="s6-btn" target="_blank" rel="noopener" href="' + esc(l.videoUrl) + '">' + svgIcon('play',18) + ' ' +
            T('ভিডিও দেখুন', 'Watch video') + '</a></p></div>';
        }).join('') : '<p class="s6-muted">' + T('শীঘ্রই আসছে', 'Coming soon') + '</p>'));
    }).catch(errBox);
  }
  function regionsPage() {
    loading();
    api('/api/s6-public/regions').then(function (j) {
      wrap('<div class="s6-card"><h1>' + svgIcon('globe',18) + ' ' + T('সার্ভার অবস্থা', 'Server status') + '</h1>' +
        j.regions.map(function (r) {
          return '<p>' + (r.status === 'operational' ? statusDot('#16a34a') : r.status === 'degraded' ? statusDot('#d97706') : statusDot('#dc2626')) +
            ' <b>' + esc(r.name) + '</b> · ' + esc(r.status) + (r.note ? ' · ' + esc(r.note) : '') + '</p>';
        }).join('') +
        '<p class="s6-muted">Database: ' + (j.db.ok ? 'OK' : 'DOWN') + ' · ' + j.db.ms + 'ms · ' +
        new Date(j.at).toLocaleString() + '</p></div>');
    }).catch(errBox);
  }

  /* ================= ADMIN ================= */
  function adminPage() {
    if (!localStorage.getItem('atok')) { location.hash = '#/admin'; return; }
    loading();
    api('/api/s6-admin/overview', {}, 'admin').then(function (j) {
      var rows = function (items, fn) { return items.length ? items.map(fn).join('') : '<p class="s6-muted">—</p>'; };
      wrap('<h1>' + T('অ্যাডমিন টুলস ৬', 'Admin tools 6') + '</h1>' +
      '<div class="s6-card"><h2>' + svgIcon('star',18) + ' ' + T('সফলতার গল্প', 'Success stories') + '</h2>' +
      rows(j.stories, function (s) { return '<p><b>' + esc(s.title) + '</b> · ' + esc(s.merchant) + '</p>'; }) +
      '<form id="a-story"><label>' + T('শিরোনাম', 'Title') + '<input name="title" required></label>' +
      '<label>' + T('মার্চেন্ট', 'Merchant') + '<input name="merchant"></label>' +
      '<label>' + T('গল্প (EN)', 'Story (EN)') + '<textarea name="body"></textarea></label>' +
      '<label>' + T('গল্প (বাংলা)', 'Story (Bangla)') + '<textarea name="bodyBn"></textarea></label>' +
      '<label>' + T('ফলাফল', 'Result') + '<input name="result"></label>' +
      '<button class="s6-btn">' + T('প্রকাশ করুন', 'Publish') + '</button></form>' +
      '<p class="s6-muted">#/stories</p></div>' +

      '<div class="s6-card"><h2>' + svgIcon('phone',18) + ' ' + T('ডেমো বুকিং', 'Demo bookings') + '</h2>' +
      rows(j.demos, function (d) { return '<p><b>' + esc(d.name) + '</b> · ' + esc(d.business) + ' · ' + esc(d.date) + ' ' + esc(d.time) +
        ' · ' + esc(d.phone) + ' · <span class="s6-badge">' + esc(d.status) + '</span> ' +
        '<button class="s6-btn ghost" data-demo="' + d.id + '" data-st="confirmed">' + T('নিশ্চিত', 'Confirm') + '</button> ' +
        '<button class="s6-btn ghost" data-demo="' + d.id + '" data-st="done">' + T('সম্পন্ন', 'Done') + '</button></p>'; }) + '</div>' +

      '<div class="s6-card"><h2>' + svgIcon('trophy',18) + ' ' + T('অ্যাফিলিয়েট কনটেস্ট', 'Affiliate contest') + '</h2>' +
      '<form id="a-contest"><label>' + T('নাম', 'Title') + '<input name="title" value="' + esc(j.contest.contest.title || '') + '"></label>' +
      '<label>' + T('পুরস্কার', 'Prize') + '<input name="prize" value="' + esc(j.contest.contest.prize || '') + '"></label>' +
      '<button class="s6-btn">' + T('সেভ করুন', 'Save') + '</button></form>' +
      j.contest.leaderboard.map(function (x, i) { return '<p>' + (i + 1) + '. ' + esc(x.name) + ' · ' + x.referrals + ' · ' + tk(x.earnings) + '</p>'; }).join('') + '</div>' +

      '<div class="s6-card"><h2>' + svgIcon('zap',18) + ' ' + T('ফ্ল্যাশ কুপন ক্যাম্পেইন', 'Flash coupon campaign') + '</h2>' +
      rows(j.flashes, function (f) { return '<p><code>' + esc(f.code) + '</code> · ' + f.pct + '% · ' + (f.live ? 'LIVE' : T('শেষ/আসছে', 'ended/upcoming')) + '</p>'; }) +
      '<form id="a-flash"><label>' + T('কোড', 'Code') + '<input name="code" required placeholder="FLASH50"></label>' +
      '<label>' + T('ছাড় %', 'Discount %') + '<input name="pct" type="number" min="1" max="90" required></label>' +
      '<label>' + T('শিরোনাম', 'Title') + '<input name="title"></label>' +
      '<label>' + T('কত ঘণ্টা চলবে', 'Hours') + '<input name="hours" type="number" value="24" min="1"></label>' +
      '<button class="s6-btn">' + T('ক্যাম্পেইন চালু করুন', 'Launch campaign') + '</button></form></div>' +

      '<div class="s6-card"><h2>' + svgIcon('globe',18) + ' ' + T('সার্ভার রিজিয়ন', 'Server regions') + '</h2>' +
      j.regions.regions.map(function (r) { return '<p>' + (r.status === 'operational' ? statusDot('#16a34a') : r.status === 'degraded' ? statusDot('#d97706') : statusDot('#dc2626')) + ' ' + esc(r.name) + ' · ' + esc(r.status) + '</p>'; }).join('') +
      '<p class="s6-muted">DB ' + j.regions.db.ms + 'ms</p>' +
      '<form id="a-regions"><label>' + T('প্রতি লাইনে: নাম | operational/degraded/down', 'One per line: name | operational/degraded/down') +
      '<textarea name="regions">' + esc(j.regions.regions.map(function (r) { return r.name + ' | ' + r.status; }).join('\n')) + '</textarea></label>' +
      '<button class="s6-btn">' + T('আপডেট', 'Update') + '</button></form><p class="s6-muted">#/regions</p></div>' +

      '<div class="s6-card"><h2>' + svgIcon('graduation',18) + ' ' + T('ট্রেনিং কোর্স', 'Training course') + '</h2>' +
      rows(j.trainings, function (t) { return '<p><b>' + esc(t.title) + '</b> · ' + esc(t.category) + '</p>'; }) +
      '<form id="a-training"><label>' + T('লেসনের নাম', 'Lesson title') + '<input name="title" required></label>' +
      '<label>' + T('ভিডিও লিংক', 'Video link') + '<input name="videoUrl" required></label>' +
      '<label>' + T('ক্যাটাগরি', 'Category') + '<input name="category"></label>' +
      '<label>' + T('বিবরণ', 'Description') + '<textarea name="desc"></textarea></label>' +
      '<button class="s6-btn">' + T('যোগ করুন', 'Add lesson') + '</button></form><p class="s6-muted">#/training</p></div>' +

      '<div class="s6-card"><h2>' + svgIcon('message',18) + ' ' + T('লাইভ চ্যাট', 'Live chat') + '</h2>' +
      rows(j.chats, function (c) {
        return '<div class="s6-chat"><p><b>' + esc(c.name || 'Visitor') + '</b> ' + esc(c.email) +
          (c.unread ? ' <span class="s6-badge">new</span>' : '') + '</p>' +
          c.messages.map(function (mm) { return '<p class="' + (mm.from === 'support' ? 's6-me' : '') + '">' +
            '<b>' + (mm.from === 'support' ? 'Support' : esc(mm.name || 'Visitor')) + ':</b> ' + esc(mm.message) + '</p>'; }).join('') +
          '<form class="a-chat-reply" data-session="' + esc(c.session) + '"><input name="message" required placeholder="' +
          T('উত্তর লিখুন…', 'Reply…') + '"><button class="s6-btn ghost">' + T('পাঠান', 'Send') + '</button></form></div>';
      }) + '</div>' +

      '<div class="s6-card"><h2>' + svgIcon('lightbulb',18) + ' ' + T('মাধ্যমের অনুরোধ', 'Method requests') + '</h2>' +
      rows(j.methodRequests, function (r) { return '<p><b>' + esc(r.method) + '</b> · ' + esc(r.details) + ' · ' + esc(r.email) +
        ' · <span class="s6-badge">' + esc(r.status) + '</span> ' +
        '<button class="s6-btn ghost" data-method="' + r.id + '" data-st="approved">' + T('অনুমোদন', 'Approve') + '</button></p>'; }) + '</div>' +

      '<div class="s6-card"><h2>' + svgIcon('gift',18) + ' ' + T('প্ল্যান গিফট কোড', 'Plan gift codes') + '</h2>' +
      rows(j.gifts, function (g) { return '<p><code>' + esc(g.code) + '</code> · ' + esc(g.plan) + ' · ' + g.days + 'd · ' +
        (g.redeemedBy ? T('ব্যবহার হয়েছে', 'redeemed') : T('বাকি আছে', 'unused')) + '</p>'; }) +
      '<form id="a-gift"><label>' + T('প্ল্যান', 'Plan') + '<select name="plan"><option>starter</option><option selected>pro</option><option>business</option></select></label>' +
      '<label>' + T('দিন', 'Days') + '<input name="days" type="number" value="30" min="1"></label>' +
      '<label>' + T('কয়টি কোড', 'How many codes') + '<input name="count" type="number" value="1" min="1" max="100"></label>' +
      '<button class="s6-btn">' + T('কোড বানান', 'Generate codes') + '</button></form><div id="gift-out"></div></div>' +

      '<div class="s6-card"><h2>' + svgIcon('check',18) + ' ' + T('বছরের রিপোর্ট (Wrapped)', 'Yearly wrapped') + '</h2>' +
      '<form id="a-wrapped"><label>' + T('বছর', 'Year') + '<input name="year" type="number" value="' + new Date().getFullYear() + '"></label>' +
      '<button class="s6-btn">' + T('দেখুন', 'View') + '</button></form><div id="wrapped-out"></div></div>' +
      '<p><a href="#/admin">' + (window.svgIcon ? svgIcon('back', 16) : '') + ' Admin</a></p>');

      var on = function (id, fn) { var f = document.getElementById(id); if (f) f.onsubmit = function (ev) { ev.preventDefault(); fn(formData(f)); }; };
      var reload = function (msg) { toast(msg); adminPage(); };
      on('a-story', function (d) { api('/api/s6-admin/stories', { body: d }, 'admin').then(function () { reload(T('প্রকাশ হয়েছে', 'Published')); }).catch(function (e) { toast(e.message, 1); }); });
      on('a-contest', function (d) { api('/api/s6-admin/contest', { body: d }, 'admin').then(function () { reload(T('সেভ হয়েছে', 'Saved')); }).catch(function (e) { toast(e.message, 1); }); });
      on('a-flash', function (d) { d.startsAt = Date.now(); d.endsAt = Date.now() + Number(d.hours || 24) * 36e5;
        api('/api/s6-admin/flash', { body: d }, 'admin').then(function () { reload(T('ক্যাম্পেইন চালু হয়েছে', 'Campaign live')); }).catch(function (e) { toast(e.message, 1); }); });
      on('a-regions', function (d) {
        d.regions = String(d.regions || '').split('\n').map(function (line) {
          var p = line.split('|'); return { name: (p[0] || '').trim(), status: (p[1] || 'operational').trim() };
        }).filter(function (r) { return r.name; });
        api('/api/s6-admin/regions', { body: d }, 'admin').then(function () { reload(T('আপডেট হয়েছে', 'Updated')); }).catch(function (e) { toast(e.message, 1); }); });
      on('a-training', function (d) { api('/api/s6-admin/training', { body: d }, 'admin').then(function () { reload(T('যোগ হয়েছে', 'Added')); }).catch(function (e) { toast(e.message, 1); }); });
      on('a-gift', function (d) { api('/api/s6-admin/gift', { body: d }, 'admin').then(function (r) {
        document.getElementById('gift-out').innerHTML = r.codes.map(function (c) {
          return '<p><code>' + esc(c) + '</code> ' + copyBtn(c) + '</p>'; }).join('');
      }).catch(function (e) { toast(e.message, 1); }); });
      on('a-wrapped', function (d) { api('/api/s6-admin/wrapped?year=' + d.year, {}, 'admin').then(function (r) {
        document.getElementById('wrapped-out').innerHTML = r.merchants.map(function (mm) {
          return '<p><b>' + esc(mm.name) + '</b> · ' + tk(mm.totalPaid) + ' · ' + mm.payments + ' payments</p>'; }).join('') ||
          '<p class="s6-muted">—</p>';
      }).catch(function (e) { toast(e.message, 1); }); });
      document.querySelectorAll('[data-demo]').forEach(function (b) {
        b.onclick = function () { api('/api/s6-admin/demo-act', { body: { id: b.dataset.demo, status: b.dataset.st } }, 'admin')
          .then(function () { reload(T('আপডেট হয়েছে', 'Updated')); }).catch(function (e) { toast(e.message, 1); }); };
      });
      document.querySelectorAll('[data-method]').forEach(function (b) {
        b.onclick = function () { api('/api/s6-admin/method-act', { body: { id: b.dataset.method, status: b.dataset.st } }, 'admin')
          .then(function () { reload(T('আপডেট হয়েছে', 'Updated')); }).catch(function (e) { toast(e.message, 1); }); };
      });
      document.querySelectorAll('.a-chat-reply').forEach(function (f) {
        f.onsubmit = function (ev) { ev.preventDefault(); var d = formData(f); d.session = f.dataset.session;
          api('/api/s6-admin/chat-reply', { body: d }, 'admin').then(function () { reload(T('পাঠানো হয়েছে', 'Sent')); })
            .catch(function (e) { toast(e.message, 1); }); };
      });
    }).catch(errBox);
  }

  /* ================= LIVE CHAT WIDGET ================= */
  function chatWidget() {
    if (/^#\/(dashboard|admin|digital|page-builder|premium|subscriptions|settings)/.test(location.hash)) { var old=document.getElementById('s6-chat-btn'); if(old) old.remove(); var ob=document.getElementById('s6-chat-box'); if(ob) ob.remove(); return; }
    if (document.getElementById('s6-chat-btn')) return;
    if (/^#\/(dashboard|admin|digital|page-builder|premium|subscriptions|settings)/.test(location.hash)) return;
    var session = localStorage.getItem('s6chat') || '';
    var btn = document.createElement('button');
    btn.id = 's6-chat-btn'; btn.innerHTML = svgIcon('shield',20) + '<span>' + T('সাপোর্ট', 'Support') + '</span>';
    btn.title = T('লাইভ চ্যাট', 'Live chat');
    document.body.appendChild(btn);
    var box = null;
    function renderMsgs(msgs) {
      var el = document.getElementById('s6-chat-msgs'); if (!el) return;
      el.innerHTML = msgs.map(function (mm) {
        return '<p class="' + (mm.from === 'support' ? 's6-me' : '') + '"><b>' +
          (mm.from === 'support' ? 'Support' : T('আপনি', 'You')) + ':</b> ' + esc(mm.message) + '</p>';
      }).join('') || '<p class="s6-muted">' + T('হ্যালো! কী সাহায্য লাগবে?', 'Hello! How can we help?') + '</p>';
      el.scrollTop = el.scrollHeight;
    }
    function poll() {
      if (!box || !session) return;
      api('/api/s6-public/chat-messages?session=' + encodeURIComponent(session))
        .then(function (j) { renderMsgs(j.messages); }).catch(function () {});
    }
    btn.onclick = function () {
      if (box) { box.remove(); box = null; return; }
      box = document.createElement('div'); box.id = 's6-chat-box';
      box.innerHTML = '<div class="s6-chat-head">' + svgIcon('message',18) + ' ' + T('লাইভ সাপোর্ট', 'Live support') +
        '<button type="button" id="s6-chat-x">' + svgIcon('x',18) + '</button></div><div id="s6-chat-msgs"></div>' +
        '<form id="s6-chat-f"><input name="message" required placeholder="' + T('বার্তা লিখুন…', 'Type a message…') +
        '"><button class="s6-btn">' + T('পাঠান', 'Send') + '</button></form>';
      document.body.appendChild(box);
      document.getElementById('s6-chat-x').onclick = function () { box.remove(); box = null; };
      document.getElementById('s6-chat-f').onsubmit = function (ev) {
        ev.preventDefault(); var d = formData(ev.target); d.session = session;
        api('/api/s6-public/chat-send', { body: d }).then(function (j) {
          session = j.session; localStorage.setItem('s6chat', session);
          ev.target.reset(); poll();
        }).catch(function (e) { toast(e.message, 1); });
      };
      poll(); if (window.__s6ChatPoll) clearInterval(window.__s6ChatPoll); window.__s6ChatPoll = setInterval(function () { if (!document.getElementById('s6-chat-box') || document.getElementById('s6-chat-box').style.display === 'none') return; poll(); }, 8000);
    };
  }

  /* ================= ROUTER ================= */
  function route() {
    var h = location.hash.replace(/^#\//, '');
    var parts = h.split('?'); var s = parts[0].split('/');
    var q = new URLSearchParams(parts[1] || '');
    if (s[0] === 'sixth') return seller();
    if (s[0] === 'admin-sixth') return adminPage();
    if (s[0] === 'course' && s[1]) return coursePage(s[1]);
    if (s[0] === 'event' && s[1]) return eventPage(s[1]);
    if (s[0] === 'donate' && s[1]) return donatePage(s[1]);
    if (s[0] === 'book' && s[1]) return bookPage(s[1]);
    if (s[0] === 'cod' && s[1]) return codPage(s[1], q.get('key'));
    if (s[0] === 'emi' && s[1]) return emiPage(s[1], q.get('key'));
    if (s[0] === 'waorder' && s[1]) return waPage(s[1]);
    if (s[0] === 'fbpay' && s[1]) return fbPage(s[1]);
    if (s[0] === 'pricealert' && s[1]) return priceAlertPage(s[1]);
    if (s[0] === 'customer') return customerPage();
    if (s[0] === 'stories') return storiesPage();
    if (s[0] === 'training') return trainingPage();
    if (s[0] === 'regions') return regionsPage();
  }
  window.addEventListener('hashchange', route); window.addEventListener('hashchange', chatWidget);
  setInterval(function () {
    if (!/^#\/(dashboard|admin)/.test(location.hash)) return; var nav = document.querySelector('.menu-items');
    if (!nav) return;
    var isAdmin = /^#\/admin/.test(location.hash);
    var staleU = document.getElementById('s6-nav'), staleA = document.getElementById('s6-admin-nav'); if (isAdmin && staleU) staleU.remove(); if (!isAdmin && staleA) staleA.remove();
    if (!isAdmin && localStorage.getItem('tok') && !document.getElementById('s6-nav')) { var a = document.createElement('a'); a.id = 's6-nav'; a.href = '#/sixth';
    a.className = 'menu-item'; a.innerHTML = svgIcon('tools',17) + ' ' + T('টুলস ৬', 'Tools 6');
    nav.appendChild(a); }
    if (isAdmin && localStorage.getItem('atok')) {
      if (document.getElementById('s6-admin-nav')) return; var b = document.createElement('a'); b.id = 's6-admin-nav'; b.href = '#/admin-sixth';
      b.className = 'menu-item'; b.innerHTML = svgIcon('wrench',17) + ' Admin 6';
      nav.appendChild(b);
    }
  }, 1500);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { route(); chatWidget(); });
  else { route(); chatWidget(); }
})();
