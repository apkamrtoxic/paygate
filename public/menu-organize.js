/* Menu overload organizer: primary items stay visible, secondary items
   collapse behind one "More" toggle on desktop sidebar. Mobile drawer
   (mobilemenu.js) already groups; it reads all a.menu-item regardless. */
(function () {
  'use strict';
  var PRIMARY = ['overview', 'paymethods', 'new', 'links', 'invoices', 'shop', 'digital',
    'page-builder', 'wallet', 'premium', 'commerce-os', 'settings', 'p', 'stats'];
  var bn = function () { return (localStorage.getItem('lang') || 'bn') !== 'en'; };
  function idOf(a) {
    var href = a.getAttribute('href') || '';
    if (href === 'docs.html') return 'docs';
    return href.replace(/^#\/(dashboard|admin)\/?/, '').replace(/^#\//, '').split(/[/?#]/)[0] || 'overview';
  }
  function organize() {
    if (window.innerWidth <= 820) return;
    var nav = document.querySelector('.menubar .menu-items');
    if (!nav || nav.dataset.organized === location.hash + nav.children.length) return;
    var links = [].slice.call(nav.querySelectorAll('a.menu-item'));
    if (links.length < 14) return;
    nav.dataset.organized = location.hash + nav.children.length;
    var secondary = links.filter(function (a) {
      return PRIMARY.indexOf(idOf(a)) < 0 && !a.classList.contains('on');
    });
    if (secondary.length < 4) return;
    var expanded = sessionStorage.getItem('menuMore') === '1';
    secondary.forEach(function (a) { a.classList.toggle('menu-secondary-hidden', !expanded); });
    var btn = nav.querySelector('.menu-more-btn');
    if (!btn) {
      btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'menu-more-btn';
      btn.onclick = function () {
        var ex = sessionStorage.getItem('menuMore') === '1';
        sessionStorage.setItem('menuMore', ex ? '0' : '1');
        nav.dataset.organized = '';
        organize();
      };
      nav.appendChild(btn);
    }
    btn.textContent = expanded
      ? (bn() ? 'কম দেখান' : 'Show less')
      : (bn() ? 'আরও ' + secondary.length + 'টি অপশন' : 'More (' + secondary.length + ')');
    nav.appendChild(btn);
  }
  setInterval(organize, 1200);
  window.addEventListener('hashchange', function () { setTimeout(organize, 400); });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', organize);
  else organize();
})();
/* Visible label above every input that only had a placeholder/title/aria.
   Fixes: no duplicate when a <label> already precedes the field (or its
   .field/.copywrap wrapper), label goes ABOVE the wrapper (never inside the
   icon .field, which mis-centred the icon), and flex/grid row fields get a
   column wrapper so the label sits above instead of beside the input.
   Table cells keep their column header as the visible label. */
(function () {
  'use strict';
  function humanize(name) {
    return String(name || '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_]/g, ' ')
      .replace(/\b\w/g, function (c) { return c.toUpperCase(); });
  }
  function hasVisibleLabel(inp, anchor) {
    if (inp.closest('label')) return true;
    if (inp.id && document.querySelector('label[for="' + CSS.escape(inp.id) + '"]')) return true;
    var prev = anchor.previousElementSibling;
    if (prev && (prev.tagName === 'LABEL' || prev.classList.contains('auto-label') ||
        prev.classList.contains('lb') || prev.classList.contains('l'))) return true;
    if (inp.closest('td,th')) return true; /* th is the visible label */
    if (inp.closest('.cmdk,.fx-palette,.mm-search')) return true; /* palette/search placeholder is the instruction */
    return false;
  }
  function labelInputs() {
    document.querySelectorAll('input, textarea, select').forEach(function (inp) {
      if (inp.dataset.autoLabeled) return;
      var type = (inp.type || 'text').toLowerCase();
      if (['hidden', 'checkbox', 'radio', 'submit', 'button'].indexOf(type) >= 0) { inp.dataset.autoLabeled = '1'; return; }
      /* anchor = wrapper the label must sit above, not the raw input */
      var anchor = inp;
      var par = inp.parentElement;
      if (par && (par.classList.contains('field') || par.classList.contains('copywrap'))) anchor = par;
      if (hasVisibleLabel(inp, anchor)) { inp.dataset.autoLabeled = '1'; return; }
      var text = (inp.getAttribute('aria-label') || inp.getAttribute('placeholder') ||
        inp.title || humanize(inp.name || inp.id)).trim();
      if (!text) { inp.dataset.autoLabeled = '1'; return; }
      inp.dataset.autoLabeled = '1';
      var lab = document.createElement('label');
      lab.className = 'auto-label';
      lab.textContent = text.replace(/\s*\*$/, '') + (/\*/.test(text) ? ' *' : '');
      if (inp.id) lab.htmlFor = inp.id;
      var host = anchor.parentElement;
      if (!host) return;
      var disp = '';
      try { disp = getComputedStyle(host).display; } catch (e) {}
      var rowLike = (disp === 'flex' || disp === 'inline-flex' || disp === 'grid') &&
        host.children.length > 1 && !host.classList.contains('auto-field');
      if (rowLike) {
        var wrap = document.createElement('span');
        wrap.className = 'auto-field';
        host.insertBefore(wrap, anchor);
        wrap.appendChild(lab);
        wrap.appendChild(anchor);
      } else {
        host.insertBefore(lab, anchor);
      }
    });
  }
  setInterval(labelInputs, 1500);
  window.addEventListener('hashchange', function () { setTimeout(labelInputs, 500); });
})();
/* Preserve sidebar scroll + expanded state across route re-renders. */
(function () {
  'use strict';
  var saved = 0;
  function nav() { return document.querySelector('.menubar .menu-items'); }
  function bind() {
    var n = nav(); if (!n || n.dataset.scrollBound) return;
    n.dataset.scrollBound = '1';
    if (saved) n.scrollTop = saved;
    n.addEventListener('scroll', function () { saved = n.scrollTop; sessionStorage.setItem('menuScroll', String(saved)); }, { passive: true });
    var active = n.querySelector('a.menu-item.on');
    if (active) {
      var r = active.getBoundingClientRect(), nr = n.getBoundingClientRect();
      if (r.top < nr.top || r.bottom > nr.bottom) active.scrollIntoView({ block: 'nearest' });
      saved = n.scrollTop;
    }
  }
  saved = Number(sessionStorage.getItem('menuScroll') || 0);
  setInterval(bind, 600);
  window.addEventListener('hashchange', function () { setTimeout(bind, 350); setTimeout(bind, 900); });
})();
/* Loading watchdog: never infinite লোড হচ্ছে — error + retry after 8s. */
(function () {
  'use strict';
  var since = 0, lastHash = '';
  setInterval(function () {
    var root = document.getElementById('root');
    if (!root) return;
    var txt = (root.textContent || '').trim();
    var loading = /^(লোড হচ্ছে|Loading)/.test(txt) && txt.length < 80;
    if (location.hash !== lastHash) { lastHash = location.hash; since = Date.now(); }
    if (!loading) { since = Date.now(); return; }
    if (Date.now() - since > 8000 && !document.getElementById('load-watchdog')) {
      var bn = (localStorage.getItem('lang') || 'bn') !== 'en';
      var d = document.createElement('div');
      d.id = 'load-watchdog';
      d.style.cssText = 'max-width:520px;margin:18px auto;padding:20px;border-radius:18px;background:rgba(255,255,255,.75);backdrop-filter:blur(18px);text-align:center';
      d.innerHTML = '<b>' + (bn ? 'লোড হতে দেরি হচ্ছে' : 'Loading is taking too long') + '</b><p>' +
        (bn ? 'ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।' : 'Check your connection and try again.') +
        '</p><button type="button" onclick="location.reload()" style="width:auto;padding:11px 22px;border-radius:99px">' +
        (bn ? 'আবার চেষ্টা করুন' : 'Retry') + '</button>';
      root.appendChild(d);
    }
  }, 1000);
})();
