/* Kryo Pay growth features (second list, no KYC): smart routing badge,
   success sound/confetti, blacklist, invoice reminders, sales goal, staff
   roles, checkout A/B, WhatsApp catalog, tax/VAT, backup schedule; admin:
   risk score, promo campaign, cost/profit, churn, method ranking, broadcast,
   IP whitelist, webhook queue, landing A/B headline. Routes: #/growth,
   #/admin-growth, #/promo/:id, #/catalog/:uid */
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
    var d = document.createElement('div'); d.className = 'gx-toast' + (bad ? ' bad' : '');
    d.textContent = msg; document.body.appendChild(d);
    setTimeout(function () { d.classList.add('show'); }, 10);
    setTimeout(function () { d.remove(); }, 3600);
  }
  function root(html) {
    var el = document.getElementById('root'); if (!el) return;
    el.innerHTML = '<main class="wrap wide gx-wrap">' + html + '</main>';
    window.scrollTo(0, 0);
  }
  var card = function (title, inner) {
    return '<section class="card gx-card"><h2>' + title + '</h2>' + inner + '</section>'; };
  var field = function (label, inner) {
    return '<label class="gx-field"><span>' + label + '</span>' + inner + '</label>'; };
  var check = function (id, label, on) {
    return '<label class="gx-check"><input type="checkbox" id="' + id + '"' + (on ? ' checked' : '') + '> ' + label + '</label>'; };

  /* ---------- landing A/B headline ---------- */
  function landing() {
    var h1 = document.querySelector('h1');
    if (!h1 || location.hash) return;
    api('/api/gx-public/headline').then(function (r) {
      if (!r.enabled) return;
      var bnSpan = h1.querySelector('[data-l="bn"]'), enSpan = h1.querySelector('[data-l="en"]');
      if (bnSpan && r.headlineBn) bnSpan.textContent = r.headlineBn;
      if (enSpan && r.headlineEn) enSpan.textContent = r.headlineEn;
      document.querySelectorAll('a[href*="register"],a[href*="app.html"]').forEach(function (a) {
        a.addEventListener('click', function () {
          fetch(API + '/api/gx-public/headline-click', { method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ variant: r.variant }) }).catch(function () {});
        });
      });
    }).catch(function () {});
  }

  /* ---------- success sound + confetti ---------- */
  var celebrated = {};
  function celebrate() {
    var h = location.hash || '';
    if (!/#\/c\//.test(h)) return;
    var text = document.body.innerText || '';
    if (!/(সফল|Successful|Payment successful)/.test(text)) return;
    if (celebrated[h]) return; celebrated[h] = 1;
    var prefs = {};
    try { prefs = JSON.parse(localStorage.getItem('gx_prefs') || '{}'); } catch (e) {}
    if (prefs.sound !== false) {
      try {
        var ctx = new (window.AudioContext || window.webkitAudioContext)();
        [660, 880, 1320].forEach(function (f, i) {
          var o = ctx.createOscillator(), g = ctx.createGain();
          o.frequency.value = f; o.type = 'sine';
          g.gain.setValueAtTime(0.12, ctx.currentTime + i * 0.12);
          g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.12 + 0.35);
          o.connect(g); g.connect(ctx.destination);
          o.start(ctx.currentTime + i * 0.12); o.stop(ctx.currentTime + i * 0.12 + 0.4);
        });
      } catch (e) {}
    }
    if (prefs.confetti !== false) {
      var colors = ['#22c55e', '#4f46e5', '#f59e0b', '#ec4899', '#06b6d4'];
      for (var i = 0; i < 40; i++) {
        var d = document.createElement('i'); d.className = 'gx-cf';
        d.style.background = colors[i % 5];
        d.style.left = (20 + Math.random() * 60) + 'vw';
        d.style.animationDelay = (Math.random() * 0.3) + 's';
        d.style.setProperty('--x', (Math.random() * 240 - 120) + 'px');
        document.body.appendChild(d);
        (function (el) { setTimeout(function () { el.remove(); }, 2800); })(d);
      }
    }
  }
  setInterval(celebrate, 1200);

  /* ---------- menu injection ---------- */
  function injectMenu() {
    if (!/^#\/(dashboard|admin)/.test(location.hash)) return; var bar = document.querySelector('.menu-items'); if (!bar) return;
    var admin = (location.hash || '').indexOf('#/admin') === 0;
    var ex = bar.querySelector('.gx-menu'); if (ex) { ex.href = admin ? '#/admin-growth' : '#/growth'; ex.innerHTML = '<span>' + (admin ? T('গ্রোথ অ্যাডমিন', 'Growth admin') : T('গ্রোথ ফিচার', 'Growth features')) + '</span>'; return; }
    if (admin ? !localStorage.getItem('atok') : !localStorage.getItem('tok')) return;
    var a = document.createElement('a');
    a.className = 'menu-item gx-menu';
    a.href = admin ? '#/admin-growth' : '#/growth';
    a.innerHTML = '<span>' + (admin ? T('গ্রোথ অ্যাডমিন', 'Growth admin') : T('গ্রোথ ফিচার', 'Growth features')) + '</span>';
    bar.appendChild(a);
  }
  setInterval(injectMenu, 800);

  /* ---------- user panel ---------- */
  function userPanel() {
    root('<p class="muted center">' + T('লোড হচ্ছে…', 'Loading…') + '</p>');
    api('/api/gx/overview').then(function (d) {
      var s = d.settings || {}, g = d.goal || {}, ab = d.ab || {};
      try { localStorage.setItem('gx_prefs', JSON.stringify({ sound: s.sound, confetti: s.confetti })); } catch (e) {}
      var designs = ['d1','d2','d3','d4','d5','d6','d7','d8','d9','d10'].map(function (x) {
        return '<option' + (x === s.abDesignA ? ' selected' : '') + '>' + x + '</option>'; }).join('');
      var designsB = ['d1','d2','d3','d4','d5','d6','d7','d8','d9','d10'].map(function (x) {
        return '<option' + (x === s.abDesignB ? ' selected' : '') + '>' + x + '</option>'; }).join('');
      root(
        '<h1 class="gx-h1">' + T('গ্রোথ ফিচার', 'Growth features') + '</h1>' +
        card(T('বিক্রির লক্ষ্য (এই মাস)', 'Sales goal (this month)'),
          '<div class="gx-meter"><i style="width:' + (g.percent || 0) + '%"></i></div>' +
          '<p>' + tk(g.achieved) + ' / ' + tk(g.monthly) + ' (' + (g.percent || 0) + '%) · ' +
          (g.orders || 0) + ' ' + T('অর্ডার', 'orders') + '</p>' +
          field(T('মাসিক লক্ষ্য ৳', 'Monthly goal ৳'),
            '<input id="gx-goal" type="number" min="0" value="' + (s.goalMonthly || 0) + '">')) +
        card(T('চেকআউট অভিজ্ঞতা', 'Checkout experience'),
          check('gx-routing', T('স্মার্ট রাউটিং — কম লিমিট-ব্যবহৃত ও বেশি সফল মাধ্যম আগে', 'Smart routing — least limit-used, most successful method first'), s.smartRouting) +
          check('gx-sound', T('পেমেন্ট সফল হলে সাউন্ড', 'Success sound'), s.sound) +
          check('gx-confetti', T('পেমেন্ট সফল হলে কনফেটি', 'Success confetti'), s.confetti) +
          check('gx-ab', T('চেকআউট A/B টেস্ট চালু', 'Checkout A/B test on'), s.abEnabled) +
          '<div class="gx-row">' +
          field(T('ডিজাইন A', 'Design A'), '<select id="gx-aba">' + designs + '</select>') +
          field(T('ডিজাইন B', 'Design B'), '<select id="gx-abb">' + designsB + '</select>') +
          field(T('A-তে % ট্রাফিক', '% traffic to A'), '<input id="gx-absplit" type="number" min="0" max="100" value="' + (s.abSplit == null ? 50 : s.abSplit) + '">') +
          '</div><p class="muted">A: ' + (ab.A ? ab.A.shown : 0) + ' ' + T('দেখানো', 'shown') + ', ' +
          (ab.A ? ab.A.paid : 0) + ' ' + T('পেইড', 'paid') + ' (' + (ab.rateA || 0) + '%) · B: ' +
          (ab.B ? ab.B.shown : 0) + ' / ' + (ab.B ? ab.B.paid : 0) + ' (' + (ab.rateB || 0) + '%)</p>') +
        card(T('গ্রাহক ব্ল্যাকলিস্ট', 'Customer blacklist'),
          '<div class="gx-row"><input id="gx-bl-value" placeholder="' + T('ফোন বা ইমেইল', 'Phone or email') + '">' +
          '<input id="gx-bl-reason" placeholder="' + T('কারণ (ঐচ্ছিক)', 'Reason (optional)') + '">' +
          '<button class="btn" id="gx-bl-add">' + T('ব্লক করুন', 'Block') + '</button></div>' +
          '<ul class="gx-list">' + (d.blacklist || []).map(function (x) {
            return '<li>' + esc(x.value) + (x.reason ? ' — ' + esc(x.reason) : '') +
              ' <button class="small ghost gx-bl-del" data-key="' + esc(x.key) + '">' + T('মুছুন', 'Remove') + '</button></li>';
          }).join('') + '</ul>') +
        card(T('ইনভয়েস অটো-রিমাইন্ডার', 'Invoice auto-reminders'),
          check('gx-rem-auto', T('অটো রিমাইন্ডার চালু (ড্যাশবোর্ড খুললেই যাচাই)', 'Auto reminders on (checked on dashboard open)'), s.reminderAuto) +
          field(T('কত দিন আগে (কমা দিয়ে, যেমন 3,1,0)', 'Days before due (comma, e.g. 3,1,0)'),
            '<input id="gx-rem-days" value="' + esc(s.reminderDays || '3,1,0') + '">') +
          '<button class="btn ghost" id="gx-rem-run">' + T('এখনই রিমাইন্ডার যাচাই', 'Run reminders now') + '</button>') +
        card(T('স্টাফ রোল', 'Staff roles'),
          '<p class="muted">' + T('টিম অংশ থেকে আমন্ত্রণের সময় রোল বাছুন: view (শুধু দেখা), cashier (পেমেন্ট/ইনভয়েস/লিংক তৈরি), manager (সব, সেটিংস/বিলিং/টিম ছাড়া)। নিচে বিদ্যমান সদস্যের রোল বদলান — নতুন রোল পেতে তাকে আবার আমন্ত্রণে লগইন করতে হবে।',
            'Pick a role when inviting from Team: view (read-only), cashier (create payments/invoices/links), manager (everything except settings/billing/team). Change an existing member below — they must log in again via a new invite for the new role.') + '</p>' +
          '<div class="gx-row"><input id="gx-staff-email" placeholder="staff@email.com">' +
          '<select id="gx-staff-role"><option>view</option><option>cashier</option><option>manager</option></select>' +
          '<button class="btn" id="gx-staff-save">' + T('রোল সেট', 'Set role') + '</button></div>') +
        card('WhatsApp ' + T('ক্যাটালগ', 'catalog'),
          field(T('ক্যাটালগের শিরোনাম', 'Catalog title'), '<input id="gx-cat-title" value="' + esc(s.catalogTitle || '') + '">') +
          '<pre class="gx-pre">' + esc((d.catalog || {}).text || '') + '</pre>' +
          '<div class="gx-row"><a class="btn" target="_blank" rel="noopener" href="' + esc((d.catalog || {}).whatsappShare || '#') + '">' +
          T('WhatsApp-এ শেয়ার', 'Share on WhatsApp') + '</a>' +
          '<a class="btn ghost" href="#/catalog/' + esc(String((d.catalog || {}).catalogUrl || '').split('/').pop()) + '">' +
          T('ক্যাটালগ পেজ', 'Catalog page') + '</a></div>' +
          '<p class="muted">' + T('পণ্য আসে ই-স্টোর থেকে।', 'Products come from your e-store.') + '</p>') +
        card(T('ট্যাক্স / VAT রিপোর্ট', 'Tax / VAT report'),
          field('VAT %', '<input id="gx-vat" type="number" min="0" max="100" step="0.1" value="' + (s.vatRate || 0) + '">') +
          '<div class="gx-row"><button class="btn" id="gx-tax">' + T('রিপোর্ট দেখুন', 'View report') + '</button>' +
          '<button class="btn ghost" id="gx-tax-csv">CSV</button></div><div id="gx-tax-out"></div>') +
        card(T('ব্যাকআপ শিডিউল', 'Backup schedule'),
          field(T('শিডিউল', 'Schedule'), '<select id="gx-backup">' +
            ['off', 'daily', 'weekly'].map(function (x) {
              return '<option value="' + x + '"' + (s.backupSchedule === x ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select>') +
          field(T('ব্যাকআপ ইমেইল (নোটের জন্য)', 'Backup email (for reference)'),
            '<input id="gx-backup-email" value="' + esc(s.backupEmail || '') + '">') +
          '<button class="btn ghost" id="gx-backup-now">' + T('এখনই ব্যাকআপ', 'Backup now') + '</button>' +
          '<ul class="gx-list">' + (d.backups || []).map(function (b) {
            return '<li>' + new Date(b.created).toLocaleString() +
              ' <button class="small ghost gx-backup-dl" data-id="' + esc(b.id) + '">' + T('ডাউনলোড', 'Download') + '</button></li>';
          }).join('') + '</ul>' +
          '<p class="muted">' + T('শিডিউল করা ব্যাকআপ সার্ভারে তৈরি হয়ে ডাউনলোডের জন্য থাকে; ইমেইল পাঠাতে SMTP/Resend লাগে।',
            'Scheduled backups are created on the server for download; emailing them needs SMTP/Resend.') + '</p>') +
        card('API IP whitelist',
          '<p class="muted">' + T('শুধু এই IP থেকে API কল চলবে (খালি = সব)। প্রতি লাইনে একটি IP / CIDR / 103.1.* ।',
            'Only these IPs may call the API (empty = all). One IP / CIDR / 103.1.* per line.') + '</p>' +
          '<textarea id="gx-ip" rows="4"></textarea><div id="gx-ip-cur" class="muted"></div>' +
          '<button class="btn" id="gx-ip-save">' + T('সেভ', 'Save') + '</button>') +
        '<button class="btn gx-save" id="gx-save">' + T('সব সেটিংস সেভ করুন', 'Save all settings') + '</button>');

      api('/api/gx/ip-whitelist').then(function (r) {
        var el = document.getElementById('gx-ip'); if (el) el.value = (r.list || []).join('\n');
        var cur = document.getElementById('gx-ip-cur');
        if (cur) cur.textContent = T('আপনার বর্তমান IP: ', 'Your current IP: ') + (r.currentIp || '-');
      }).catch(function () {});

      document.getElementById('gx-save').onclick = function () {
        api('/api/gx/settings', { body: {
          goalMonthly: Number(document.getElementById('gx-goal').value || 0),
          smartRouting: document.getElementById('gx-routing').checked,
          sound: document.getElementById('gx-sound').checked,
          confetti: document.getElementById('gx-confetti').checked,
          abEnabled: document.getElementById('gx-ab').checked,
          abDesignA: document.getElementById('gx-aba').value,
          abDesignB: document.getElementById('gx-abb').value,
          abSplit: Number(document.getElementById('gx-absplit').value || 50),
          reminderAuto: document.getElementById('gx-rem-auto').checked,
          reminderDays: document.getElementById('gx-rem-days').value,
          catalogTitle: document.getElementById('gx-cat-title').value,
          vatRate: Number(document.getElementById('gx-vat').value || 0),
          backupSchedule: document.getElementById('gx-backup').value,
          backupEmail: document.getElementById('gx-backup-email').value,
        } }).then(function () { toast(T('সেভ হয়েছে', 'Saved')); userPanel(); })
          .catch(function (e) { toast(e.message, 1); });
      };
      document.getElementById('gx-bl-add').onclick = function () {
        api('/api/gx/blacklist', { body: { value: document.getElementById('gx-bl-value').value,
          reason: document.getElementById('gx-bl-reason').value } })
          .then(function () { toast(T('ব্লক হয়েছে', 'Blocked')); userPanel(); })
          .catch(function (e) { toast(e.message, 1); });
      };
      document.querySelectorAll('.gx-bl-del').forEach(function (b) {
        b.onclick = function () { api('/api/gx/blacklist-delete', { body: { key: b.dataset.key } })
          .then(userPanel).catch(function (e) { toast(e.message, 1); }); };
      });
      document.getElementById('gx-rem-run').onclick = function () {
        api('/api/gx/reminders-run', { body: {} }).then(function (r) {
          toast(T('রিমাইন্ডার পাঠানো: ', 'Reminders sent: ') + (r.reminders || 0));
        }).catch(function (e) { toast(e.message, 1); });
      };
      document.getElementById('gx-staff-save').onclick = function () {
        api('/api/gx/staff-role', { body: { email: document.getElementById('gx-staff-email').value,
          role: document.getElementById('gx-staff-role').value } })
          .then(function () { toast(T('রোল সেট হয়েছে', 'Role set')); })
          .catch(function (e) { toast(e.message, 1); });
      };
      document.getElementById('gx-tax').onclick = function () {
        api('/api/gx/tax-report?rate=' + encodeURIComponent(document.getElementById('gx-vat').value || 0))
          .then(function (r) {
            document.getElementById('gx-tax-out').innerHTML =
              '<p>' + T('মোট বিক্রি', 'Gross') + ': <b>' + tk(r.gross) + '</b> · VAT (' + r.rate + '%): <b>' +
              tk(r.vatIncluded) + '</b> · ' + T('VAT ছাড়া', 'Net ex-VAT') + ': <b>' + tk(r.netExVat) +
              '</b> · ' + T('ফি', 'Fees') + ': ' + tk(r.fees) + ' · ' + r.count + ' ' + T('পেমেন্ট', 'payments') +
              '</p><p class="muted">' + esc(bn() ? r.noteBn : r.note) + '</p>';
          }).catch(function (e) { toast(e.message, 1); });
      };
      document.getElementById('gx-tax-csv').onclick = function () {
        var tok = localStorage.getItem('tok') || '';
        fetch(API + '/api/gx/tax-report?format=csv&rate=' +
          encodeURIComponent(document.getElementById('gx-vat').value || 0),
          { headers: { Authorization: 'Bearer ' + tok } })
          .then(function (r) { return r.blob(); }).then(function (b) {
            var a = document.createElement('a'); a.href = URL.createObjectURL(b);
            a.download = 'tax-vat-report.csv'; a.click(); });
      };
      document.getElementById('gx-backup-now').onclick = function () {
        api('/api/gx/backup-now', { body: {} }).then(function () {
          toast(T('ব্যাকআপ তৈরি', 'Backup ready')); userPanel();
        }).catch(function (e) { toast(e.message, 1); });
      };
      document.querySelectorAll('.gx-backup-dl').forEach(function (b) {
        b.onclick = function () {
          fetch(API + '/api/gx/backup-download?id=' + encodeURIComponent(b.dataset.id),
            { headers: { Authorization: 'Bearer ' + (localStorage.getItem('tok') || '') } })
            .then(function (r) { return r.blob(); }).then(function (blob) {
              var a = document.createElement('a'); a.href = URL.createObjectURL(blob);
              a.download = 'kryopay-backup.json'; a.click(); });
        };
      });
      document.getElementById('gx-ip-save').onclick = function () {
        api('/api/gx/ip-whitelist', { body: { list: document.getElementById('gx-ip').value } })
          .then(function () { toast(T('সেভ হয়েছে', 'Saved')); })
          .catch(function (e) { toast(e.message, 1); });
      };
    }).catch(function (e) { root('<div class="card"><p>' + esc(e.message) + '</p></div>'); });
  }

  /* ---------- admin panel ---------- */
  function adminPanel() {
    if (!localStorage.getItem('atok')) { location.hash = '#/admin'; return; }
    root('<p class="muted center">' + T('লোড হচ্ছে…', 'Loading…') + '</p>');
    api('/api/gx-admin/overview', {}, true).then(function (d) {
      var p = d.profit || {}, la = d.landingAb || {}, ls = d.landingStats || {};
      var tbl = function (heads, rows) {
        return '<div class="tw"><table><thead><tr>' + heads.map(function (h) {
          return '<th>' + h + '</th>'; }).join('') + '</tr></thead><tbody>' + rows + '</tbody></table></div>'; };
      root('<h1 class="gx-h1">' + T('গ্রোথ অ্যাডমিন', 'Growth admin') + '</h1>' +
        card(T('মার্চেন্ট রিস্ক স্কোর', 'Merchant risk score'),
          tbl([T('মার্চেন্ট', 'Merchant'), T('স্কোর', 'Score'), T('কারণ', 'Reasons'), T('পেইড', 'Paid')],
            (d.risk || []).slice(0, 30).map(function (x) {
              return '<tr><td>' + esc(x.name) + '<br><small>' + esc(x.email) + '</small></td>' +
                '<td><b class="gx-risk-' + x.level + '">' + x.score + ' (' + x.level + ')</b></td>' +
                '<td>' + esc((x.reasons || []).join(', ') || '-') + '</td><td>' + tk(x.paidTotal) + '</td></tr>';
            }).join(''))) +
        card(T('মাধ্যম সফলতার র‍্যাংকিং', 'Method success-rate ranking'),
          tbl([T('মাধ্যম', 'Method'), T('সফল %', 'Success %'), T('পেইড/মোট', 'Paid/total'), T('পরিমাণ', 'Amount')],
            (d.ranking || []).map(function (x) {
              return '<tr><td>' + esc(x.method) + '</td><td><b>' + x.successRate + '%</b></td><td>' +
                x.paid + '/' + x.total + '</td><td>' + tk(x.amount) + '</td></tr>'; }).join(''))) +
        card(T('চার্ন অ্যালার্ট (১৪+ দিন নিষ্ক্রিয়)', 'Churn alert (14+ days idle)'),
          tbl([T('মার্চেন্ট', 'Merchant'), T('নিষ্ক্রিয় দিন', 'Idle days'), ''],
            (d.churn || []).map(function (x) {
              return '<tr><td>' + esc(x.name) + '<br><small>' + esc(x.email) + '</small></td><td>' +
                x.idleDays + '</td><td><button class="small ghost gx-churn" data-uid="' + esc(x.id) + '">' +
                T('ফিরিয়ে আনুন বার্তা', 'Send win-back') + '</button></td></tr>'; }).join('') ||
            '<tr><td colspan="3">' + T('কেউ নেই', 'None') + '</td></tr>')) +
        card(T('প্রোমো ক্যাম্পেইন পেজ', 'Promo campaign page'),
          '<div class="gx-row"><input id="gx-promo-title" placeholder="' + T('শিরোনাম', 'Title') + '">' +
          '<input id="gx-promo-coupon" placeholder="Coupon code"></div>' +
          '<textarea id="gx-promo-body" rows="3" placeholder="' + T('বিবরণ', 'Body') + '"></textarea>' +
          '<button class="btn" id="gx-promo-save">' + T('ক্যাম্পেইন প্রকাশ', 'Publish campaign') + '</button>' +
          '<ul class="gx-list">' + (d.promos || []).map(function (x) {
            return '<li><a href="#/promo/' + esc(x.id) + '">' + esc(bn() ? x.titleBn : x.title) + '</a>' +
              (x.coupon ? ' · ' + esc(x.coupon) : '') +
              ' <button class="small ghost gx-promo-del" data-id="' + esc(x.id) + '">' + T('মুছুন', 'Delete') + '</button></li>';
          }).join('') + '</ul>') +
        card(T('সার্ভার খরচ / লাভ', 'Server cost / profit'),
          '<p>' + T('আয় (টপ-আপ/প্ল্যান)', 'Revenue (top-ups/plans)') + ': <b>' + tk(p.revenue) + '</b> · ' +
          T('অন্য আয়', 'Other income') + ': ' + tk(p.otherIncome) + ' · ' + T('খরচ', 'Cost') + ': ' +
          tk(p.totalCost) + ' · ' + T('লাভ', 'Profit') + ': <b>' + tk(p.profit) + '</b></p>' +
          '<div class="gx-row"><input id="gx-cost-label" placeholder="' + T('খরচের নাম (Vercel/Redis…)', 'Cost label (Vercel/Redis…)') + '">' +
          '<input id="gx-cost-amount" type="number" placeholder="৳">' +
          '<select id="gx-cost-kind"><option value="cost">' + T('খরচ', 'Cost') + '</option>' +
          '<option value="income">' + T('আয়', 'Income') + '</option></select>' +
          '<button class="btn" id="gx-cost-save">' + T('যোগ করুন', 'Add') + '</button></div>' +
          '<ul class="gx-list">' + (d.costs || []).map(function (x) {
            return '<li>' + esc(x.label) + ' — ' + tk(x.amount) + ' (' + x.kind + ')' +
              ' <button class="small ghost gx-cost-del" data-id="' + esc(x.id) + '">' + T('মুছুন', 'Delete') + '</button></li>';
          }).join('') + '</ul>') +
        card(T('সব মার্চেন্টকে ব্রডকাস্ট', 'Broadcast to merchants'),
          '<input id="gx-bc-title" placeholder="' + T('শিরোনাম', 'Title') + '">' +
          '<textarea id="gx-bc-body" rows="2" placeholder="' + T('বার্তা', 'Message') + '"></textarea>' +
          '<div class="gx-row"><select id="gx-bc-plan"><option value="">' + T('সব প্ল্যান', 'All plans') +
          '</option><option>trial</option><option>starter</option><option>pro</option><option>business</option></select>' +
          '<button class="btn" id="gx-bc-send">' + T('পাঠান', 'Send') + '</button></div>' +
          '<ul class="gx-list">' + (d.broadcasts || []).map(function (x) {
            return '<li>' + esc(x.title) + ' → ' + x.sent + ' · ' + new Date(x.at).toLocaleString() + '</li>';
          }).join('') + '</ul>') +
        card('Webhook ' + T('রিট্রাই কিউ', 'retry queue'),
          '<button class="btn ghost" id="gx-whq-run">' + T('এখনই রিট্রাই চালান', 'Run retries now') + '</button>' +
          tbl(['Ref', T('অবস্থা', 'Status'), T('চেষ্টা', 'Attempts'), 'URL', ''],
            (d.webhookQueue || []).map(function (x) {
              return '<tr><td>' + esc(x.ref || '-') + '</td><td>' + esc(x.status) + '</td><td>' +
                x.attempts + '</td><td><small>' + esc(x.url) + '</small></td>' +
                '<td><button class="small ghost gx-whq-retry" data-id="' + esc(x.id) + '">' +
                T('আবার চেষ্টা', 'Retry') + '</button></td></tr>'; }).join('') ||
            '<tr><td colspan="5">' + T('কিউ খালি', 'Queue empty') + '</td></tr>')) +
        card(T('ল্যান্ডিং A/B হেডলাইন', 'Landing A/B headline'),
          check('gx-la-enabled', T('চালু', 'Enabled'), la.enabled) +
          field(T('হেডলাইন A (বাংলা)', 'Headline A (Bangla)'), '<input id="gx-la-abn" value="' + esc(la.aBn || '') + '">') +
          field('Headline A (English)', '<input id="gx-la-aen" value="' + esc(la.aEn || '') + '">') +
          field(T('হেডলাইন B (বাংলা)', 'Headline B (Bangla)'), '<input id="gx-la-bbn" value="' + esc(la.bBn || '') + '">') +
          field('Headline B (English)', '<input id="gx-la-ben" value="' + esc(la.bEn || '') + '">') +
          field(T('A-তে % ট্রাফিক', '% traffic to A'), '<input id="gx-la-split" type="number" min="0" max="100" value="' + (la.split == null ? 50 : la.split) + '">') +
          '<p class="muted">A: ' + ((ls.A || {}).views || 0) + ' views, ' + ((ls.A || {}).clicks || 0) +
          ' clicks · B: ' + ((ls.B || {}).views || 0) + ' views, ' + ((ls.B || {}).clicks || 0) + ' clicks</p>' +
          '<button class="btn" id="gx-la-save">' + T('সেভ', 'Save') + '</button>') +
        card('API IP whitelist',
          '<div id="gx-admin-ip" class="muted">' + T('লোড হচ্ছে…', 'Loading…') + '</div>'));

      api('/api/gx-admin/ip-whitelist', {}, true).then(function (r) {
        var el = document.getElementById('gx-admin-ip'); if (!el) return;
        el.innerHTML = (r.merchants || []).length ? (r.merchants.map(function (x) {
          return '<div>' + esc(x.name) + ' (' + esc(x.email) + '): ' + esc(x.list.join(', ')) + '</div>';
        }).join('')) : T('কোনো মার্চেন্ট whitelist সেট করেনি।', 'No merchant has set a whitelist.');
      }).catch(function () {});

      document.querySelectorAll('.gx-churn').forEach(function (b) {
        b.onclick = function () { api('/api/gx-admin/churn-notify', { body: { uid: b.dataset.uid } }, true)
          .then(function () { toast(T('বার্তা পাঠানো হয়েছে', 'Sent')); })
          .catch(function (e) { toast(e.message, 1); }); };
      });
      document.getElementById('gx-promo-save').onclick = function () {
        api('/api/gx-admin/promo', { body: {
          title: document.getElementById('gx-promo-title').value,
          titleBn: document.getElementById('gx-promo-title').value,
          body: document.getElementById('gx-promo-body').value,
          bodyBn: document.getElementById('gx-promo-body').value,
          coupon: document.getElementById('gx-promo-coupon').value } }, true)
          .then(function (r) { toast(T('প্রকাশিত: ', 'Published: ') + r.url); adminPanel(); })
          .catch(function (e) { toast(e.message, 1); });
      };
      document.querySelectorAll('.gx-promo-del').forEach(function (b) {
        b.onclick = function () { api('/api/gx-admin/promo-delete', { body: { id: b.dataset.id } }, true)
          .then(adminPanel).catch(function (e) { toast(e.message, 1); }); };
      });
      document.getElementById('gx-cost-save').onclick = function () {
        api('/api/gx-admin/cost', { body: { label: document.getElementById('gx-cost-label').value,
          amount: Number(document.getElementById('gx-cost-amount').value || 0),
          kind: document.getElementById('gx-cost-kind').value } }, true)
          .then(adminPanel).catch(function (e) { toast(e.message, 1); });
      };
      document.querySelectorAll('.gx-cost-del').forEach(function (b) {
        b.onclick = function () { api('/api/gx-admin/cost-delete', { body: { id: b.dataset.id } }, true)
          .then(adminPanel).catch(function (e) { toast(e.message, 1); }); };
      });
      document.getElementById('gx-bc-send').onclick = function () {
        api('/api/gx-admin/broadcast', { body: { title: document.getElementById('gx-bc-title').value,
          titleBn: document.getElementById('gx-bc-title').value,
          body: document.getElementById('gx-bc-body').value,
          plan: document.getElementById('gx-bc-plan').value } }, true)
          .then(function (r) { toast(T('পাঠানো হয়েছে: ', 'Sent to: ') + r.sent); adminPanel(); })
          .catch(function (e) { toast(e.message, 1); });
      };
      document.getElementById('gx-whq-run').onclick = function () {
        api('/api/gx-admin/webhook-retry', { body: {} }, true)
          .then(function (r) { toast('Tried ' + r.tried + ', delivered ' + r.delivered); adminPanel(); })
          .catch(function (e) { toast(e.message, 1); });
      };
      document.querySelectorAll('.gx-whq-retry').forEach(function (b) {
        b.onclick = function () { api('/api/gx-admin/webhook-retry', { body: { id: b.dataset.id } }, true)
          .then(adminPanel).catch(function (e) { toast(e.message, 1); }); };
      });
      document.getElementById('gx-la-save').onclick = function () {
        api('/api/gx-admin/landing-ab', { body: {
          enabled: document.getElementById('gx-la-enabled').checked,
          aBn: document.getElementById('gx-la-abn').value, aEn: document.getElementById('gx-la-aen').value,
          bBn: document.getElementById('gx-la-bbn').value, bEn: document.getElementById('gx-la-ben').value,
          split: Number(document.getElementById('gx-la-split').value || 50) } }, true)
          .then(function () { toast(T('সেভ হয়েছে', 'Saved')); })
          .catch(function (e) { toast(e.message, 1); });
      };
    }).catch(function (e) { if (/অ্যাডমিন লগইন|Admin login/.test(e.message||'')) { localStorage.removeItem('atok'); location.hash = '#/admin'; return; } root('<div class="card"><p>' + esc(e.message) + '</p><p><a href="#/admin">Admin login</a></p></div>'); });
  }

  /* ---------- public promo / catalog pages ---------- */
  function promoPage(id) {
    root('<p class="muted center">' + T('লোড হচ্ছে…', 'Loading…') + '</p>');
    api('/api/gx-public/promo?id=' + encodeURIComponent(id || '')).then(function (r) {
      var c = r.campaign;
      root('<div class="card gx-promo"><h1>' + esc(bn() ? c.titleBn : c.title) + '</h1>' +
        '<p>' + esc(bn() ? c.bodyBn : c.body) + '</p>' +
        (c.coupon ? '<div class="gx-coupon">' + esc(c.coupon) + '</div>' : '') +
        '<a class="btn" href="' + esc(c.ctaUrl || '#/register') + '">' + esc(c.ctaText || 'Register') + '</a></div>');
    }).catch(function (e) { root('<div class="card"><p>' + esc(e.message) + '</p></div>'); });
  }
  function catalogPage(uid) {
    root('<p class="muted center">' + T('লোড হচ্ছে…', 'Loading…') + '</p>');
    api('/api/gx-public/catalog?uid=' + encodeURIComponent(uid || '')).then(function (d) {
      root('<div class="card"><h1>' + esc(d.title) + '</h1>' +
        '<div class="gx-grid">' + (d.products || []).map(function (p) {
          return '<div class="gx-product"><b>' + esc(p.name) + '</b><p>' + esc(p.desc) +
            '</p><b>' + tk(p.price) + '</b></div>'; }).join('') + '</div>' +
        (d.whatsappOrder ? '<a class="btn" target="_blank" rel="noopener" href="' +
          esc(d.whatsappOrder) + '">' + T('WhatsApp-এ অর্ডার', 'Order on WhatsApp') + '</a>' : '') +
        '</div>');
    }).catch(function (e) { root('<div class="card"><p>' + esc(e.message) + '</p></div>'); });
  }

  function route() {
    var h = location.hash || '';
    if (h === '#/growth') userPanel();
    else if (h === '#/admin-growth') adminPanel();
    else if (h.indexOf('#/promo/') === 0) promoPage(h.slice(8));
    else if (h.indexOf('#/catalog/') === 0) catalogPage(h.slice(10));
  }
  window.addEventListener('hashchange', route);
  if (document.readyState === 'loading')
    document.addEventListener('DOMContentLoaded', function () { landing(); route(); });
  else { landing(); route(); }
})();
