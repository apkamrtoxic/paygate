/* Kryo Pay v18 clean URLs: /users/dashboard /users/login /admin/users /docs /pricing /p/<id>
   No app.html, no hash, no .html visible. Internal modules read virtual hash via KP_LOC. */
(function () {
  var MAP = { p: 'c', i: 'invoice', pay: 'pay', s: 'shop', sub: 'subscribe', r: 'receipt', sandbox: 'sandbox-pay' };
  var REV = { c: 'p', invoice: 'i', shop: 's', subscribe: 'sub', receipt: 'r', 'sandbox-pay': 'sandbox' };
  var USER = ['dashboard','login','register','verify','forgot','reset','team','features','tools3','growth','digital','insights','sixth','premium','premium2','page-builder','queues','subscriptions','diff','import','commerce-suite','commerce-os','limit-intelligence','webhooks','api-keys','security','disputes','splits','escrow','accounting','pos','dunning','trust-settings','priority-support','routing','sdk','risk','failover','repeat','dynamic-qr','credit-score','biometric','offline-pos','inventory','ai-support','protection','stores-report','v7','v7-telegram','v7-report','v7-fraud','v7-countdown','v7-leaderboard','v7-guide','status-v7','v13','v14','v13-invoice','fee-calculator','setup-assistant','free-tools','design-studio','trust-center','tools'];
  var STATIC = ['features','bkash-payment-gateway','nagad-payment-gateway','rocket-payment-gateway','upay-payment-gateway','bangla-qr','payment-link','invoice','woocommerce','payment-api','guides','pricing','docs','services','solutions','about','contact','faq','terms','privacy','refund'];
  var ADMIN_MOD = ['features','tools3','growth','digital','insights','sixth','map'];
  function toClean(route) {
    var v = String(route || '').replace(/^#/, '');
    if (!v || v === '/') v = '/dashboard';
    if (v[0] !== '/') v = '/' + v;
    var q = '', qi = v.indexOf('?');
    if (qi > -1) { q = v.slice(qi); v = v.slice(0, qi); }
    var seg = v.split('/').filter(Boolean);
    if (!seg.length) seg = ['dashboard'];
    if (seg[0] === 'users' || seg[0] === 'admin') return '/' + seg.join('/') + q;
    if (REV[seg[0]]) seg[0] = REV[seg[0]];
    else if (seg[0].indexOf('admin-') === 0) seg = ['admin', seg[0].slice(6)].concat(seg.slice(1));
    else if (USER.indexOf(seg[0]) > -1) seg = ['users'].concat(seg);
    return '/' + seg.join('/') + q;
  }
  function virtualHash() {
    var path = location.pathname.replace(/\/+$/, '') || '/';
    if (path === '/' || path === '/app.html' || path === '/index.html') return '#/dashboard' + location.search;
    var m = path.match(/^\/(p|i|pay|s|sub|r|sandbox)\/(.+)$/);
    if (m) return '#/' + MAP[m[1]] + '/' + m[2] + location.search;
    m = path.match(/^\/users\/(.+)$/);
    if (m) return '#/' + m[1] + location.search;
    if (path === '/users') return '#/dashboard' + location.search;
    m = path.match(/^\/admin\/([a-z0-9-]+)$/);
    if (m && ADMIN_MOD.indexOf(m[1]) > -1) return '#/admin-' + m[1] + location.search;
    return '#' + path + location.search;
  }
  (function compat() {
    var h = location.hash;
    if (h && h.indexOf('#/') === 0) { history.replaceState(null, '', toClean(h)); return; }
    if (/\.html$/.test(location.pathname)) {
      var name = location.pathname.replace(/^\//, '').replace(/\.html$/, '');
      if (name === 'app' || name === 'index') { if (name === 'app') history.replaceState(null, '', '/users/dashboard' + location.search); }
      else history.replaceState(null, '', '/' + name + location.search);
      return;
    }
    /* bare old clean routes -> /users/... */
    var seg = location.pathname.split('/').filter(Boolean);
    if (seg.length && STATIC.indexOf(seg[0]) === -1 && USER.indexOf(seg[0]) > -1) history.replaceState(null, '', toClean(location.pathname + location.search));
  })();
  var loc = {};
  Object.defineProperty(loc, 'hash', {
    get: virtualHash,
    set: function (v) {
      var clean = toClean(v);
      if (clean !== location.pathname + location.search) history.pushState(null, '', clean);
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    }
  });
  window.KP_LOC = loc;
  window.KP_CLEAN = toClean;
  window.addEventListener('popstate', function () { window.dispatchEvent(new HashChangeEvent('hashchange')); });
  var APP = /^\/(users|admin|demo|p|i|pay|s|sub|r|sandbox|c|invoice|receipt|shop|subscribe|promo|catalog|course|event|donate|book|cod|emi|track|trust|delivery|dshop|dproduct|manage-sub|waorder|fbpay|pricealert|recurring|status|blog|checkout|thanks|v13-customer)(\/|$|\?)/;
  document.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target.closest && e.target.closest('a[href]');
    if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
    var href = a.getAttribute('href') || '';
    if (!document.getElementById('root')) return;
    if (href.indexOf('#/') === 0) { e.preventDefault(); loc.hash = href; return; }
    var url;
    try { url = new URL(href, location.origin); } catch (x) { return; }
    if (url.origin !== location.origin) return;
    if (APP.test(url.pathname)) { e.preventDefault(); loc.hash = url.pathname + url.search; window.scrollTo(0, 0); }
  });
  try {
    var c = document.querySelector('link[rel="canonical"]');
    if (!c) { c = document.createElement('link'); c.rel = 'canonical'; document.head.appendChild(c); }
    c.href = location.origin + location.pathname;
  } catch (e) {}
})();
