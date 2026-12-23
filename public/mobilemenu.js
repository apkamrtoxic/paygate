/* Kryo Pay mobile menu: bottom nav + glass drawer with search, groups, swipe-to-close.
   Builds from the existing .menubar items (incl. module-added ones) so every
   user/admin section appears automatically. Desktop (>820px) untouched. */
(function () {
  'use strict';
  var GROUPS = [
    ['main', 'প্রধান', 'Main', ['overview', 'paymethods', 'stats', 'new', 'p', 'links', 'payments', 'invoices', 'shop', 'digital', 'page-builder', 'premium', 'commerce-os']],
    ['money', 'টাকা ও দোকান', 'Money & store', ['wallet', 'coupons', 'refunds', 'arefunds', 'acoupons', 'atopups', 'awithdrawals', 'stores', 'customers', 'billing', 'referrals']],
    ['tools', 'টুলস', 'Tools', ['design', 'themes', 'device', 'smsdata', 'api', 'playground', 'exports', 'reports', 'activity', 'reminders', 'auto', 'methods', 'queues', 'premium2', 'diff', 'pos', 'sandbox', 'risk', 'inventory', 'growth', 'import']],
    ['support', 'সাপোর্ট ও সেটিংস', 'Support & settings', ['tickets', 'atickets', 'messages', 'tutorials', 'docs', 'notifications', 'settings', 'account', 'team', 'users', 'gsettings', 'admins', 'content', 'suspicious', 'expiring', 'alive', 'acontrol', 'ahealth', 'backup', 'audit']]
  ];
  var GROUP_META = {
    main: ['home', 'ড্যাশবোর্ড ও পেমেন্ট', 'Dashboard & payments'],
    money: ['wallet', 'ওয়ালেট, দোকান ও বিলিং', 'Wallet, store & billing'],
    tools: ['settings', 'ডিজাইন, API ও রিপোর্ট', 'Design, API & reports'],
    support: ['help', 'সাপোর্ট, টিম ও সেটিংস', 'Support, team & settings'],
    rest: ['zap', 'আরো সুবিধা ও টুলস', 'Extra features & tools']
  };
  var bottomEl = null, wrapEl = null, burgerEl = null, lastSig = '', builtFor = null;

  function lang() { return (localStorage.getItem('lang') || 'bn') === 'en' ? 'en' : 'bn'; }
  function t(b, e) { return lang() === 'en' ? e : b; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function icon(name, size) {
    var p = (window.ICONS || {})[name] || '';
    return '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>';
  }
  function items() {
    var bar = document.querySelector('.menubar .menu-items');
    if (!bar) return [];
    return [].slice.call(bar.querySelectorAll('a.menu-item')).map(function (a) {
      var href = a.getAttribute('href') || '#';
      var id = href.replace(/^#\/(dashboard|admin)\/?/, '').replace(/^#\//, '').split(/[/?#]/)[0] || (href.indexOf('admin') > -1 ? 'p' : 'overview');
      if (href === 'docs.html') id = 'docs';
      var svg = a.querySelector('svg');
      return { id: id, href: href, label: (a.textContent || '').trim(), on: a.classList.contains('on'),
               svg: svg ? svg.outerHTML : icon('menu', 20) };
    });
  }
  function pick(list, ids) { for (var i = 0; i < ids.length; i++) { var f = list.filter(function (x) { return x.id === ids[i]; })[0]; if (f) return f; } return null; }

  function hashActiveId() {
    var h = (location.hash || '').replace(/^#\//, '').split(/[/?#]/);
    if (h[0] === 'admin') return h[1] || 'p';
    if (h[0] === 'dashboard') return h[1] || 'overview';
    return h[0] || '';
  }
  function build() {
    var list = items();
    /* Active state comes from the URL, never from a stale menubar left by a
       previous route (that highlighted Checks on unrelated admin pages). */
    var activeId = hashActiveId();
    list.forEach(function (x) { x.on = x.id === activeId; });
    var bar = document.querySelector('.menubar');
    if (!bar || !list.length) { teardown(); return; }
    var sig = list.map(function (x) { return x.href + (x.on ? '*' : ''); }).join('|') + lang() + '|' + location.hash;
    if (sig === lastSig && bottomEl && document.querySelector('.mm-burger')) return;
    lastSig = sig; builtFor = bar;
    var isAdmin = !!pick(list, ['stats', 'gsettings', 'ahealth']) && !pick(list, ['overview']);
    document.body.classList.add('mm-on');

    /* ---- bottom nav: fewer items, less overload ----
       user: Home, Links, [+ New], Wallet, More (5) · admin: Home, Checks, Payments, More (4) */
    var slots = isAdmin
      ? [pick(list, ['stats']), pick(list, ['p']), pick(list, ['payments'])]
      : [pick(list, ['overview']), pick(list, ['links']), pick(list, ['wallet', 'shop'])];
    var centre = isAdmin ? null : pick(list, ['new']);
    var short = { 'ড্যাশবোর্ড': 'হোম', 'Dashboard': 'Home', 'পেমেন্ট লিংক': 'লিংক', 'Payment links': 'Links',
      'ওয়ালেট ব্যালেন্স': 'ওয়ালেট', 'Wallet balance': 'Wallet', 'সারসংক্ষেপ': 'হোম', 'Overview': 'Home',
      'পেমেন্ট যাচাই': 'যাচাই', 'Payment checks': 'Checks', 'সব পেমেন্ট': 'পেমেন্ট', 'All payments': 'Payments',
      'ইউজার ও প্ল্যান': 'ইউজার', 'Users & plans': 'Users', 'ডিজিটাল পণ্য': 'ডিজিটাল', 'Digital products': 'Digital' };
    function slot(x) {
      if (!x) return '';
      return '<a href="' + esc(x.href) + '"' + (x.on ? ' class="on" aria-current="page"' : '') + '>' + x.svg +
        '<span>' + esc(short[x.label] || x.label) + '</span></a>';
    }
    var moreOn = !slots.concat([centre]).some(function (x) { return x && x.on; }) && list.some(function (x) { return x.on; });
    /* 3-line hamburger in the topbar: opens the left slider drawer */
    var topbar = document.querySelector('.topbar');
    if (topbar && !topbar.querySelector('.mm-burger')) {
      burgerEl = document.createElement('button');
      burgerEl.type = 'button'; burgerEl.className = 'mm-burger ghost';
      burgerEl.setAttribute('aria-label', t('মেনু খুলুন', 'Open menu'));
      burgerEl.setAttribute('aria-haspopup', 'dialog');
      burgerEl.innerHTML = '<i></i><i></i><i></i>';
      burgerEl.onclick = open;
      topbar.insertBefore(burgerEl, topbar.firstChild);
    }
    if (!bottomEl) { bottomEl = document.createElement('nav'); bottomEl.className = 'mm-bottom'; document.body.appendChild(bottomEl); }
    bottomEl.setAttribute('aria-label', t('মোবাইল মেনু', 'Mobile menu'));
    bottomEl.innerHTML = slot(slots[0]) + slot(slots[1]) +
      (centre ? '<a class="mm-plus' + (centre.on ? ' on' : '') + '" href="' + esc(centre.href) + '" aria-label="' + esc(centre.label) + '">' + icon('plus', 24) + '<span>' + esc(centre.label) + '</span></a>' : '') +
      slot(slots[2]) +
      '<button type="button" class="mm-more small' + (moreOn ? ' on' : '') + '" aria-haspopup="dialog">' + icon('menu', 20) +
      '<span>' + t('আরো', 'More') + '</span></button>';

    /* ---- drawer: search + grouped grid ---- */
    var grouped = {}, used = {};
    GROUPS.forEach(function (g) {
      grouped[g[0]] = list.filter(function (x) { return g[3].indexOf(x.id) > -1; });
      grouped[g[0]].forEach(function (x) { used[x.href] = 1; });
    });
    var rest = list.filter(function (x) { return !used[x.href]; });
    var html = '<div class="mm-overlay"></div><div class="mm-drawer" role="dialog" aria-modal="true" aria-label="' + t('সব মেনু', 'All menu') + '">' +
      '<div class="mm-grab"></div><div class="mm-head"><div class="mm-brand"><img src="assets/brand/logo-mark.png" alt=""><div><b>Kryo Pay</b><small>' + (isAdmin ? t('অ্যাডমিন মেনু', 'Admin menu') : t('সব অপশন', 'All options')) + '</small></div></div>' +
      '<button type="button" class="mm-close ghost" aria-label="' + t('বন্ধ করুন', 'Close') + '">' + icon('x', 18) + '</button></div>' +
      '<label class="mm-search">' + icon('search', 18) +
      '<input type="search" class="mm-q" placeholder="' + t('মেনু খুঁজুন…', 'Search menu…') + '" autocomplete="off"></label>' +
      '<div class="mm-list">';
    var openG = null;
    GROUPS.forEach(function (g) { if (!openG && grouped[g[0]].some(function (x) { return x.on; })) openG = g[0]; });
    if (!openG && rest.some(function (x) { return x.on; })) openG = 'rest';
    if (!openG) openG = (GROUPS.filter(function (g) { return grouped[g[0]].length; })[0] || [])[0] || 'rest';
    function groupHtml(key, label, arr) {
      var open = key === openG;
      var meta = GROUP_META[key] || GROUP_META.rest;
      var count = lang() === 'en' ? arr.length + ' options' : arr.length + 'টি অপশন';
      return '<button type="button" class="mm-group ghost' + (open ? ' open' : '') + '" data-g="' + key + '" aria-expanded="' + open + '">' +
        '<span class="mm-gicon">' + icon(meta[0], 20) + '</span>' +
        '<span class="mm-gtext"><b>' + esc(label) + '</b><small>' + esc(t(meta[1], meta[2])) + '</small></span>' +
        '<em class="mm-gcount" aria-label="' + esc(count) + '">' + arr.length + '</em>' +
        '<span class="mm-gchev" aria-hidden="true">' + icon('chev', 16) + '</span></button>' +
        '<div class="mm-grid' + (open ? ' open' : '') + '" data-g="' + key + '">' + arr.map(itemHtml).join('') + '</div>';
    }
    GROUPS.forEach(function (g) {
      if (!grouped[g[0]].length) return;
      html += groupHtml(g[0], t(g[1], g[2]), grouped[g[0]]);
    });
    if (rest.length) html += groupHtml('rest', t('আরো ফিচার', 'More features'), rest);
    html += '<div class="mm-empty" hidden>' + t('কিছু পাওয়া যায়নি', 'Nothing found') + '</div></div>' +
      '<div class="mm-lang"><span>' + t('ভাষা', 'Language') + '</span><div class="lang" role="group" aria-label="Language">' +
      '<button type="button" data-lang="bn" aria-pressed="' + (lang() === 'bn') + '"' + (lang() === 'bn' ? ' class="on"' : '') + '>বাংলা</button>' +
      '<button type="button" data-lang="en" aria-pressed="' + (lang() === 'en') + '"' + (lang() === 'en' ? ' class="on"' : '') + '>English</button>' +
      '</div></div><div class="mm-foot">Made by Kryo · Designed by Axivora Labs</div></div>';
    function itemHtml(x) {
      return '<a class="mm-item' + (x.on ? ' on' : '') + '" href="' + esc(x.href) + '" data-label="' + esc(x.label.toLowerCase()) + '"' +
        (x.on ? ' aria-current="page"' : '') + '>' + x.svg + '<span>' + esc(x.label) + '</span></a>';
    }
    if (!wrapEl) { wrapEl = document.createElement('div'); wrapEl.className = 'mm-drawer-wrap'; document.body.appendChild(wrapEl); }
    var wasOpen = wrapEl.classList.contains('open');
    wrapEl.innerHTML = html;
    if (wasOpen) wrapEl.classList.add('open');
    wire();
  }

  function open() { if (wrapEl) { wrapEl.classList.add('open'); document.body.style.overflow = 'hidden'; var q = wrapEl.querySelector('.mm-q'); if (q) q.value = ''; filter(''); } }
  function close() { if (wrapEl) { wrapEl.classList.remove('open'); document.body.style.overflow = ''; } }
  function filter(q) {
    q = (q || '').trim().toLowerCase(); var any = false;
    wrapEl.querySelectorAll('.mm-grid').forEach(function (grid) {
      var shown = 0;
      grid.querySelectorAll('.mm-item').forEach(function (a) {
        var hit = !q || a.getAttribute('data-label').indexOf(q) > -1;
        a.style.display = hit ? '' : 'none'; if (hit) shown++;
      });
      var head = wrapEl.querySelector('.mm-group[data-g="' + grid.getAttribute('data-g') + '"]');
      if (q) { /* search: expand every group that has a match */
        grid.classList.toggle('open', shown > 0);
        if (head) { head.style.display = shown ? '' : 'none'; head.classList.toggle('open', shown > 0); }
      } else { /* cleared: back to one-open accordion */
        grid.style.display = ''; if (head) head.style.display = '';
      }
      if (shown) any = true;
    });
    var empty = wrapEl.querySelector('.mm-empty'); if (empty) empty.hidden = any;
  }
  function wire() {
    var more = bottomEl.querySelector('.mm-more');
    if (more) more.onclick = open;
    wrapEl.querySelector('.mm-overlay').onclick = close;
    wrapEl.querySelector('.mm-close').onclick = close;
    wrapEl.querySelectorAll('.mm-item').forEach(function (a) { a.addEventListener('click', close); });
    var q = wrapEl.querySelector('.mm-q');
    q.addEventListener('input', function () { filter(q.value); });
    wrapEl.querySelectorAll('.mm-group').forEach(function (head) {
      head.addEventListener('click', function () {
        var grid = wrapEl.querySelector('.mm-grid[data-g="' + head.getAttribute('data-g') + '"]');
        var willOpen = !grid.classList.contains('open');
        wrapEl.querySelectorAll('.mm-grid.open').forEach(function (g) { g.classList.remove('open'); });
        wrapEl.querySelectorAll('.mm-group.open').forEach(function (h) { h.classList.remove('open'); h.setAttribute('aria-expanded', 'false'); });
        if (willOpen) { grid.classList.add('open'); head.classList.add('open'); head.setAttribute('aria-expanded', 'true'); }
      });
    });
    /* swipe left to close the slider drawer; tap empty area (overlay) also closes */
    var drawer = wrapEl.querySelector('.mm-drawer'), startX = null, dx = 0;
    drawer.addEventListener('touchstart', function (e) { startX = e.touches[0].clientX; dx = 0; }, { passive: true });
    drawer.addEventListener('touchmove', function (e) {
      if (startX == null) return;
      dx = e.touches[0].clientX - startX;
      if (dx < 0) { drawer.classList.add('dragging'); drawer.style.transform = 'translateX(' + dx + 'px)'; }
    }, { passive: true });
    drawer.addEventListener('touchend', function () {
      drawer.classList.remove('dragging'); drawer.style.transform = '';
      if (dx < -70) close();
      startX = null; dx = 0;
    });
  }
  function teardown() {
    document.body.classList.remove('mm-on');
    if (bottomEl) { bottomEl.remove(); bottomEl = null; }
    if (wrapEl) { wrapEl.remove(); wrapEl = null; }
    if (burgerEl) { burgerEl.remove(); burgerEl = null; }
    document.body.style.overflow = ''; lastSig = '';
  }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
  window.addEventListener('hashchange', function () { close(); setTimeout(build, 60); });
  var pending = null;
  new MutationObserver(function () {
    if (pending) return;
    pending = setTimeout(function () { pending = null; build(); }, 80);
  }).observe(document.documentElement, { childList: true, subtree: true });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build); else build();
})();
