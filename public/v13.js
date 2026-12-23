/* Kryo Pay v13 — features 5-10: QR standee maker, customer refund request,
   staff cashier (payment link only), sales goal, Bangla invoice print/PDF,
   merchant review/rating. Routes: #/v13 (merchant hub),
   #/v13-customer/<ref> (public refund + review), #/v13-invoice/<ref>. */
(function () {
  'use strict';
  var API = (window.PG_API || '').replace(/\/$/, '');
  var bn = function () { return (localStorage.getItem('lang') || 'bn') !== 'en'; };
  var T = function (b, e) { return bn() ? b : e; };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var ic = function (n, s) { return window.svgIcon ? window.svgIcon(n, s || 18) : ''; };
  var bnNum = function (v) { var s = String(v); return bn() ? s.replace(/[0-9]/g, function (d) { return '০১২৩৪৫৬৭৮৯'[+d]; }) : s; };
  var tk = function (n) { return '৳' + bnNum(Number(n || 0).toLocaleString('en-IN')); };
  var root = function () { return document.getElementById('root') || document.body; };
  var seq = 0;
  function toast(msg) { var d = document.createElement('div'); d.className = 'v13-toast'; d.textContent = msg;
    document.body.appendChild(d); setTimeout(function () { d.remove(); }, 4200); }
  function api(path, opts) {
    opts = opts || {};
    var tok = opts.public ? '' : localStorage.getItem('tok');
    return fetch(API + path, { method: opts.method || (opts.body ? 'POST' : 'GET'),
      headers: Object.assign({ 'Content-Type': 'application/json' }, tok ? { Authorization: 'Bearer ' + tok } : {}),
      body: opts.body ? JSON.stringify(opts.body) : undefined
    }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) {
      if (!r.ok) throw new Error((bn() ? (j.error_bn || j.error) : j.error) || T('অনুরোধ সফল হয়নি', 'Request failed'));
      return j; }); });
  }
  function shell(inner, narrow) {
    root().innerHTML = '<main class="v13-wrap' + (narrow ? ' narrow' : '') + '">' + inner + '</main>';
    window.scrollTo(0, 0);
  }
  function head(title, desc) {
    return '<div class="v13-head"><h1>' + ic('zap', 25) + esc(title) +
      ' <span class="v13-badge">v13</span></h1>' +
      (desc ? '<p class="v13-muted">' + esc(desc) + '</p>' : '') + '</div>';
  }
  var stars = function (r) { var s = ''; for (var i = 1; i <= 5; i++) s += i <= Math.round(r) ? '★' : '☆'; return s; };
  /* Bangla amount in words (lakh/crore system) */
  function bnWords(n) {
    n = Math.floor(Number(n) || 0); if (!n) return 'শূন্য';
    var ones = ['', 'এক', 'দুই', 'তিন', 'চার', 'পাঁচ', 'ছয়', 'সাত', 'আট', 'নয়', 'দশ', 'এগারো', 'বারো', 'তেরো', 'চৌদ্দ', 'পনেরো', 'ষোলো', 'সতেরো', 'আঠারো', 'ঊনিশ', 'বিশ', 'একুশ', 'বাইশ', 'তেইশ', 'চব্বিশ', 'পঁচিশ', 'ছাব্বিশ', 'সাতাশ', 'আঠাশ', 'ঊনত্রিশ', 'ত্রিশ', 'একত্রিশ', 'বত্রিশ', 'তেত্রিশ', 'চৌত্রিশ', 'পঁয়ত্রিশ', 'ছত্রিশ', 'সাঁইত্রিশ', 'আটত্রিশ', 'ঊনচল্লিশ', 'চল্লিশ', 'একচল্লিশ', 'বিয়াল্লিশ', 'তেতাল্লিশ', 'চুয়াল্লিশ', 'পঁয়তাল্লিশ', 'ছেচল্লিশ', 'সাতচল্লিশ', 'আটচল্লিশ', 'ঊনপঞ্চাশ', 'পঞ্চাশ', 'একান্ন', 'বাহান্ন', 'তিপ্পান্ন', 'চুয়ান্ন', 'পঞ্চান্ন', 'ছাপ্পান্ন', 'সাতান্ন', 'আটান্ন', 'ঊনষাট', 'ষাট', 'একষট্টি', 'বাষট্টি', 'তেষট্টি', 'চৌষট্টি', 'পঁয়ষট্টি', 'ছেষট্টি', 'সাতষট্টি', 'আটষট্টি', 'ঊনসত্তর', 'সত্তর', 'একাত্তর', 'বাহাত্তর', 'তিয়াত্তর', 'চুয়াত্তর', 'পঁচাত্তর', 'ছিয়াত্তর', 'সাতাত্তর', 'আটাত্তর', 'ঊনআশি', 'আশি', 'একাশি', 'বিরাশি', 'তিরাশি', 'চুরাশি', 'পঁচাশি', 'ছিয়াশি', 'সাতাশি', 'আটাশি', 'ঊননব্বই', 'নব্বই', 'একানব্বই', 'বিরানব্বই', 'তিরানব্বই', 'চুরানব্বই', 'পঁচানব্বই', 'ছিয়ানব্বই', 'সাতানব্বই', 'আটানব্বই', 'নিরানব্বই'];
    var parts = [];
    var crore = Math.floor(n / 10000000); n %= 10000000;
    var lakh = Math.floor(n / 100000); n %= 100000;
    var hajar = Math.floor(n / 1000); n %= 1000;
    var sho = Math.floor(n / 100); n %= 100;
    if (crore) parts.push(bnWords(crore) + ' কোটি');
    if (lakh) parts.push(ones[lakh] + ' লক্ষ');
    if (hajar) parts.push(ones[hajar] + ' হাজার');
    if (sho) parts.push(ones[sho] + ' শত');
    if (n) parts.push(ones[n]);
    return parts.join(' ');
  }

  function hubPage() {
    if (!localStorage.getItem('tok')) { KP_LOC.hash = '#/login'; return; }
    var my = ++seq;
    shell(head(T('v13 নতুন ফিচার', 'New in v13'), T('লোড হচ্ছে…', 'Loading…')));
    api('/api/v13/overview').then(function (d) {
      if (my !== seq) return;
      var st = d.standee || {}, goal = d.goal || {}, rev = d.reviews || {}, staff = d.staff || {};
      var standee = '<section class="v13-card"><h2>' + ic('qr', 19) + T('QR স্ট্যান্ডি মেকার', 'QR standee maker') + '</h2>' +
        (st.url
          ? '<div class="v13-standee v13-print" style="--v13c:' + esc(st.color) + '"><p class="v13-muted">Kryo Pay</p><h3>' + esc(st.title) + '</h3><p>' + esc(st.subtitle) + '</p><div class="qr">' + (st.qrSvg || '') + '</div><p class="url">' + esc(st.url) + '</p><p>' + T('bKash · Nagad · Rocket · ব্যাংক · Bangla QR', 'bKash · Nagad · Rocket · Bank · Bangla QR') + '</p></div>'
          : '<p class="v13-muted">' + T('আগে পেমেন্ট পেজ সেট করুন, তারপর স্ট্যান্ডির QR সেখানে যাবে।', 'Set up your payment page first; the standee QR will point to it.') + '</p><a class="v13-btn ghost" href="/users/dashboard/shop">' + T('পেমেন্ট পেজ', 'Payment page') + '</a>') +
        '<label class="v13-field"><span>' + T('দোকানের নাম', 'Shop name') + '</span><input id="v13-st-title" value="' + esc(st.title || '') + '"></label>' +
        '<label class="v13-field"><span>' + T('লেখা', 'Subtitle') + '</span><input id="v13-st-sub" value="' + esc(st.subtitle || '') + '"></label>' +
        '<label class="v13-field"><span>' + T('রঙ', 'Colour') + '</span><input id="v13-st-color" type="color" value="' + esc(st.color || '#0d9488') + '"></label>' +
        '<div class="v13-actions"><button class="v13-btn" id="v13-st-save">' + ic('check', 16) + T('সেভ করুন', 'Save') + '</button>' +
        (st.url ? '<button class="v13-btn ghost" onclick="window.print()">' + ic('printer', 16) + T('প্রিন্ট / PDF', 'Print / PDF') + '</button>' : '') + '</div></section>';
      var refunds = '<section class="v13-card"><h2>' + ic('refresh', 19) + T('গ্রাহকের রিফান্ড অনুরোধ', 'Customer refund requests') + '</h2>' +
        '<p class="v13-muted">' + T('গ্রাহক রিসিট থেকে রিফান্ড চাইতে পারবে। অনুমোদন করলে টাকা নিজের অ্যাকাউন্ট থেকে ফেরত পাঠাবেন — Kryo Pay টাকা ধরে রাখে না।', 'Customers request from their receipt. On approve, you send the money back from your own account — Kryo Pay never holds it.') + '</p>' +
        ((d.refunds || []).length ? d.refunds.map(function (r) {
          return '<div class="v13-row"><div><b>' + tk(r.amount) + '</b> · ' + esc(r.ref) + '<br><span class="v13-muted">' + esc(r.reason) + ' · ' + esc(r.phone) + '</span></div>' +
            '<div><span class="v13-badge">' + esc(r.status) + '</span>' +
            (r.status === 'pending' ? '<div class="v13-actions"><button class="v13-btn small green" data-rf="approve" data-id="' + esc(r.id) + '">' + T('অনুমোদন', 'Approve') + '</button><button class="v13-btn small red" data-rf="reject" data-id="' + esc(r.id) + '">' + T('প্রত্যাখ্যান', 'Reject') + '</button></div>' : '') +
            '</div></div>'; }).join('')
          : '<p class="v13-muted">' + T('কোনো রিফান্ড অনুরোধ নেই।', 'No refund requests yet.') + '</p>') + '</section>';
      var staffHtml = '<section class="v13-card"><h2>' + ic('users', 19) + T('স্টাফ রোল — ক্যাশিয়ার', 'Staff role — cashier') + '</h2>' +
        '<p class="v13-muted">' + T('ক্যাশিয়ার শুধু পেমেন্ট লিংক বানাতে পারবে। সেটিংস, মেথড, বিলিং, টিম বদলাতে পারবে না।', 'A cashier can only create payment links — no settings, methods, billing or team changes.') + '</p>' +
        ((staff.members || []).length ? staff.members.map(function (m) {
          return '<div class="v13-row"><span>' + esc(m.email) + '</span><span><select data-role="' + esc(m.email) + '">' +
            ['cashier', 'manager', 'view'].map(function (r) { return '<option value="' + r + '"' + (m.role === r ? ' selected' : '') + '>' + r + '</option>'; }).join('') +
            '</select></span></div>'; }).join('')
          : '<p class="v13-muted">' + T('টিম সদস্য নেই। টিম মেনু থেকে ক্যাশিয়ার রোলে আমন্ত্রণ পাঠান।', 'No team members yet. Invite with the cashier role from the Team menu.') + '</p>') +
        '<div class="v13-actions"><a class="v13-btn ghost" href="/users/dashboard/team">' + T('টিম মেনু', 'Team menu') + '</a></div></section>';
      var goalHtml = '<section class="v13-card"><h2>' + ic('target', 19) + T('বিক্রির লক্ষ্য (এই মাস)', 'Sales goal (this month)') + '</h2>' +
        '<p><b>' + tk(goal.achieved) + '</b> / ' + tk(goal.target) + ' · ' + bnNum(goal.percent || 0) + '% · ' + bnNum(goal.orders || 0) + ' ' + T('অর্ডার', 'orders') + '</p>' +
        '<div class="v13-bar"><i style="width:' + (goal.percent || 0) + '%"></i></div>' +
        (goal.target > 0 ? '<p class="v13-muted">' + T('বাকি', 'Remaining') + ' ' + tk(goal.remaining) + ' · ' + bnNum(goal.daysLeft || 0) + ' ' + T('দিন বাকি', 'days left') +
          (goal.perDayNeeded ? ' · ' + T('প্রতিদিন দরকার', 'per day needed') + ' ' + tk(goal.perDayNeeded) : '') + '</p>' : '') +
        '<label class="v13-field"><span>' + T('মাসিক লক্ষ্য ৳', 'Monthly target ৳') + '</span><input id="v13-goal" type="number" min="0" value="' + esc(goal.target || 0) + '"></label>' +
        '<button class="v13-btn" id="v13-goal-save">' + ic('check', 16) + T('লক্ষ্য সেভ করুন', 'Save goal') + '</button></section>';
      var invHtml = '<section class="v13-card"><h2>' + ic('receipt', 19) + T('বাংলা ইনভয়েস PDF', 'Bangla invoice PDF') + '</h2>' +
        '<p class="v13-muted">' + T('সুন্দর বাংলা ইনভয়েস — কথায় পরিমাণ, QR সহ। প্রিন্ট করে PDF সেভ করুন।', 'Nicer Bangla invoice with amount in words and QR. Print to save as PDF.') + '</p>' +
        ((d.invoices || []).length ? d.invoices.map(function (v) {
          return '<div class="v13-row"><span><b>' + esc(v.ref) + '</b> · ' + esc(v.customer) + '<br><span class="v13-muted">' + tk(v.total) + ' · ' + esc(v.status) + '</span></span>' +
            '<a class="v13-btn small ghost" href="/users/v13-invoice/' + encodeURIComponent(v.ref) + '">' + T('বাংলা PDF', 'Bangla PDF') + '</a></div>'; }).join('')
          : '<p class="v13-muted">' + T('ইনভয়েস নেই।', 'No invoices yet.') + '</p>') + '</section>';
      var revHtml = '<section class="v13-card"><h2>' + ic('star', 19) + T('মার্চেন্ট রিভিউ', 'Merchant reviews') + '</h2>' +
        '<p><span class="v13-stars">' + stars(rev.avg || 0) + '</span> <b>' + bnNum(rev.avg || 0) + '</b> · ' + bnNum(rev.count || 0) + ' ' + T('রিভিউ', 'reviews') + '</p>' +
        ((rev.list || []).length ? rev.list.slice(0, 10).map(function (r) {
          return '<div class="v13-row"><span><span class="v13-stars">' + stars(r.rating) + '</span><br>' + esc(r.text || '') + '<br><span class="v13-muted">— ' + esc(r.name) + '</span></span></div>'; }).join('')
          : '<p class="v13-muted">' + T('এখনো রিভিউ নেই। পেমেন্টের পর গ্রাহক রিসিট থেকে রেটিং দিতে পারবে।', 'No reviews yet. After paying, customers can rate from their receipt.') + '</p>') + '</section>';
      shell(head(T('v13 নতুন ফিচার', 'New in v13'),
        T('QR স্ট্যান্ডি · রিফান্ড অনুরোধ · ক্যাশিয়ার রোল · বিক্রির লক্ষ্য · বাংলা ইনভয়েস · রিভিউ',
          'QR standee · refund requests · cashier role · sales goal · Bangla invoice · reviews')) +
        '<div class="v13-grid">' + standee + goalHtml + refunds + staffHtml + invHtml + revHtml + '</div>');
      var val = function (id) { var e = document.getElementById(id); return e ? e.value.trim() : ''; };
      document.getElementById('v13-st-save').onclick = function () {
        api('/api/v13/standee', { body: { title: val('v13-st-title'), subtitle: val('v13-st-sub'), color: val('v13-st-color') } })
          .then(function () { toast(T('স্ট্যান্ডি সেভ হয়েছে', 'Standee saved')); hubPage(); })
          .catch(function (e) { toast(e.message); }); };
      document.getElementById('v13-goal-save').onclick = function () {
        api('/api/v13/goal', { body: { monthly: Number(val('v13-goal')) || 0 } })
          .then(function () { toast(T('লক্ষ্য সেভ হয়েছে', 'Goal saved')); hubPage(); })
          .catch(function (e) { toast(e.message); }); };
      root().querySelectorAll('[data-rf]').forEach(function (b) { b.onclick = function () {
        api('/api/v13/refund-act', { body: { id: b.dataset.id, act: b.dataset.rf } })
          .then(function (r) { toast(r.message || T('হয়ে গেছে', 'Done')); hubPage(); })
          .catch(function (e) { toast(e.message); }); }; });
      root().querySelectorAll('[data-role]').forEach(function (s) { s.onchange = function () {
        api('/api/v13/staff-role', { body: { email: s.dataset.role, role: s.value } })
          .then(function () { toast(T('রোল বদলানো হয়েছে', 'Role updated')); })
          .catch(function (e) { toast(e.message); hubPage(); }); }; });
    }).catch(function (e) {
      if (my !== seq) return;
      shell(head(T('v13 নতুন ফিচার', 'New in v13')) + '<div class="v13-card"><p class="v13-err">' + esc(e.message) + '</p></div>');
    });
  }

  function customerPage(ref) {
    var my = ++seq, rating = 5;
    shell(head(T('রিফান্ড / রিভিউ', 'Refund / review'), T('লোড হচ্ছে…', 'Loading…')), true);
    api('/api/v13-public/merchant/' + encodeURIComponent(ref), { public: true }).then(function (d) {
      if (my !== seq) return;
      shell(head(esc(d.merchant || 'Kryo Pay'),
        T('পেমেন্ট', 'Payment') + ' ' + ref + ' · ' + tk(d.amount) +
        (d.rating && d.rating.count ? ' · ★ ' + bnNum(d.rating.avg) + ' (' + bnNum(d.rating.count) + ')' : '')) +
        '<div class="v13-grid" style="grid-template-columns:1fr">' +
        '<section class="v13-card"><h2>' + ic('star', 19) + T('রেটিং দিন', 'Rate this merchant') + '</h2>' +
        '<div class="v13-starpick" id="v13-stars">' + [1, 2, 3, 4, 5].map(function (i) {
          return '<button type="button" data-star="' + i + '" class="on" aria-label="' + i + '">★</button>'; }).join('') + '</div>' +
        '<label class="v13-field"><span>' + T('আপনার নাম', 'Your name') + '</span><input id="v13-rv-name"></label>' +
        '<label class="v13-field"><span>' + T('মন্তব্য', 'Comment') + '</span><textarea id="v13-rv-text" rows="3"></textarea></label>' +
        '<button class="v13-btn" id="v13-rv-send">' + T('রিভিউ পাঠান', 'Send review') + '</button></section>' +
        '<section class="v13-card"><h2>' + ic('refresh', 19) + T('রিফান্ড চান', 'Request a refund') + '</h2>' +
        '<label class="v13-field"><span>' + T('যে নম্বর থেকে পেমেন্ট করেছেন', 'Number you paid from') + '</span><input id="v13-rf-phone" inputmode="tel"></label>' +
        '<label class="v13-field"><span>' + T('কারণ', 'Reason') + '</span><textarea id="v13-rf-reason" rows="3"></textarea></label>' +
        '<button class="v13-btn" id="v13-rf-send">' + T('রিফান্ড অনুরোধ পাঠান', 'Send refund request') + '</button>' +
        '<p class="v13-muted">' + T('মার্চেন্ট অনুমোদন করলে নিজের অ্যাকাউন্ট থেকে টাকা ফেরত পাঠাবেন।', 'If approved, the merchant sends the money back from their own account.') + '</p></section></div>', true);
      var paint = function () { root().querySelectorAll('[data-star]').forEach(function (b) {
        b.classList.toggle('on', Number(b.dataset.star) <= rating); }); };
      root().querySelectorAll('[data-star]').forEach(function (b) { b.onclick = function () { rating = Number(b.dataset.star); paint(); }; });
      var val = function (id) { var e = document.getElementById(id); return e ? e.value.trim() : ''; };
      document.getElementById('v13-rv-send').onclick = function () {
        api('/api/v13-public/review', { public: true, body: { ref: ref, rating: rating, name: val('v13-rv-name'), text: val('v13-rv-text') } })
          .then(function () { toast(T('ধন্যবাদ! রিভিউ পাঠানো হয়েছে।', 'Thank you! Review sent.')); })
          .catch(function (e) { toast(e.message); }); };
      document.getElementById('v13-rf-send').onclick = function () {
        api('/api/v13-public/refund', { public: true, body: { ref: ref, phone: val('v13-rf-phone'), reason: val('v13-rf-reason') } })
          .then(function () { toast(T('রিফান্ড অনুরোধ মার্চেন্টের কাছে পাঠানো হয়েছে।', 'Refund request sent to the merchant.')); })
          .catch(function (e) { toast(e.message); }); };
    }).catch(function (e) {
      if (my !== seq) return;
      shell(head(T('রিফান্ড / রিভিউ', 'Refund / review')) + '<div class="v13-card"><p class="v13-err">' + esc(e.message) + '</p></div>', true);
    });
  }

  function invoicePage(ref) {
    if (!localStorage.getItem('tok')) { KP_LOC.hash = '#/login'; return; }
    var my = ++seq;
    shell(head(T('বাংলা ইনভয়েস', 'Bangla invoice'), T('লোড হচ্ছে…', 'Loading…')), true);
    api('/api/v13/invoice/' + encodeURIComponent(ref)).then(function (d) {
      if (my !== seq) return;
      var v = d.invoice, m = d.merchant;
      var items = (v.items && v.items.length) ? v.items : [{ name: v.note || 'পেমেন্ট', qty: 1, price: v.total }];
      shell('<div class="v13-actions v13-noprint" style="margin-bottom:12px">' +
        '<a class="v13-btn ghost" href="/users/v13">' + T('ফিরুন', 'Back') + '</a>' +
        '<button class="v13-btn" onclick="window.print()">' + ic('printer', 16) + T('প্রিন্ট / PDF সেভ করুন', 'Print / save PDF') + '</button></div>' +
        '<div class="v13-inv v13-print">' +
        '<div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap">' +
        '<div><h2 style="margin:0;color:' + esc(m.color || '#0d9488') + '">' + esc(m.name) + '</h2>' +
        '<p class="v13-muted">' + esc(m.phone || '') + (m.whatsapp ? ' · WhatsApp ' + esc(m.whatsapp) : '') + '<br>' + esc(m.email || '') + '</p></div>' +
        '<div style="text-align:right"><h2 style="margin:0">ইনভয়েস</h2><p class="v13-muted">' + esc(v.ref) + '<br>' +
        esc(new Date(v.created).toLocaleDateString('bn-BD')) + (v.dueDate ? '<br>শেষ তারিখ: ' + esc(v.dueDate) : '') + '</p></div></div>' +
        '<p><b>গ্রাহক:</b> ' + esc(v.customer) + (v.phone ? ' · ' + esc(v.phone) : '') +
        (v.address ? '<br>' + esc(v.address) : '') + '</p>' +
        '<table><tr><th>বিবরণ</th><th>পরিমাণ</th><th>দর</th><th>মোট</th></tr>' +
        items.map(function (x) { return '<tr><td>' + esc(x.name) + '</td><td>' + bnNum(x.qty) + '</td><td>' + tk(x.price) + '</td><td>' + tk(Number(x.qty) * Number(x.price)) + '</td></tr>'; }).join('') +
        '<tr><td colspan="3"><b>সর্বমোট</b></td><td><b>' + tk(v.total) + '</b></td></tr>' +
        (v.paidAmount ? '<tr><td colspan="3">পরিশোধিত</td><td>' + tk(v.paidAmount) + '</td></tr>' +
          '<tr><td colspan="3"><b>বাকি</b></td><td><b>' + tk(v.due) + '</b></td></tr>' : '') +
        '</table>' +
        '<p><b>কথায়:</b> ' + esc(bnWords(v.total)) + ' টাকা মাত্র।</p>' +
        (v.note ? '<p class="v13-muted">' + esc(v.note) + '</p>' : '') +
        '<div style="display:flex;justify-content:space-between;align-items:end;gap:12px;flex-wrap:wrap">' +
        '<p class="v13-muted">অনলাইনে পেমেন্ট: ' + esc(v.link) + '<br>ধন্যবাদ — Kryo Pay</p>' +
        '<div style="width:110px">' + (v.qrSvg || '') + '</div></div></div>', true);
    }).catch(function (e) {
      if (my !== seq) return;
      shell(head(T('বাংলা ইনভয়েস', 'Bangla invoice')) + '<div class="v13-card"><p class="v13-err">' + esc(e.message) + '</p></div>', true);
    });
  }

  function injectMenu() {
    var nav = document.querySelector('.menu-items');
    if (!nav || document.getElementById('v13-nav')) return;
    if (/^#\/dashboard/.test(KP_LOC.hash) && localStorage.getItem('tok')) {
      var a = document.createElement('a');
      a.id = 'v13-nav'; a.href = '#/v13'; a.className = 'menu-item';
      a.innerHTML = ic('zap', 17) + '<span>' + T('v13 নতুন', 'New v13') + '</span>';
      nav.appendChild(a);
    }
  }
  function injectReceipt() {
    var m = /^#\/receipt\/([^/?#]+)/.exec(KP_LOC.hash || '');
    if (!m || document.getElementById('v13-receipt-link')) return;
    var card = document.querySelector('#root .card');
    if (!card) return;
    var d = document.createElement('div');
    d.id = 'v13-receipt-link'; d.className = 'v13-actions'; d.style.justifyContent = 'center';
    d.innerHTML = '<a class="v13-btn ghost" href="/v13-customer/' + encodeURIComponent(decodeURIComponent(m[1])) + '">' +
      ic('star', 16) + T('রেটিং দিন / রিফান্ড চান', 'Rate / request refund') + '</a>';
    card.appendChild(d);
  }
  function route() {
    var h = (KP_LOC.hash || '').replace(/^#\//, '');
    var s = h.split('?')[0].split('/');
    if (s[0] === 'v13') return hubPage();
    if (s[0] === 'v13-customer' && s[1]) return customerPage(decodeURIComponent(s[1]));
    if (s[0] === 'v13-invoice' && s[1]) return invoicePage(decodeURIComponent(s[1]));
    seq++;
    setTimeout(function () { injectMenu(); injectReceipt(); }, 350);
  }
  window.addEventListener('hashchange', route);
  if (window.MutationObserver) {
    var busy = false;
    new MutationObserver(function () {
      if (busy) return; busy = true;
      setTimeout(function () { busy = false; injectMenu(); injectReceipt(); }, 150);
    }).observe(document.documentElement, { childList: true, subtree: true });
  }
  setInterval(injectMenu, 1500);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', route);
  else route();
})();
