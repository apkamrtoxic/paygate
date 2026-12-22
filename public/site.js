(function () {
'use strict';
var CFG = window.SITE_CONFIG || {};
var doc = document, html = doc.documentElement;
function setLang(l) {
  html.lang = l; try { localStorage.setItem('lang', l); } catch (e) { /* ignore */ }
  doc.querySelectorAll('[data-setlang]').forEach(function (a) { a.classList.toggle('on', a.dataset.setlang === l); });
  doc.querySelectorAll('[data-ph-bn]').forEach(function (e) { e.placeholder = l === 'en' ? e.dataset.phEn : e.dataset.phBn; });
  var t = doc.body.getAttribute('data-title-' + l); if (t) doc.title = t;
}
function icons() {
  doc.querySelectorAll('[data-ic]').forEach(function (e) {
    if (e.firstChild) return; var s = e.dataset.s || 22, p = (window.ICONS || {})[e.dataset.ic] || '';
    e.innerHTML = '<svg width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>';
  });
}
function bl(bn, en) { return '<span data-l="bn">' + bn + '</span><span data-l="en">' + en + '</span>'; }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
function fillConfig() {
  doc.querySelectorAll('[data-brand]').forEach(function (e) { e.textContent = CFG.brand || 'MyPay'; });
  var c = CFG.contact || {};
  doc.querySelectorAll('[data-c]').forEach(function (e) {
    var k = e.dataset.c, v = c[k]; if (!v) { e.closest('[data-cwrap]') && (e.closest('[data-cwrap]').style.display = 'none'); return; }
    if (k === 'email') { e.href = 'mailto:' + v; e.textContent = v; }
    else if (k === 'phone') { e.href = 'tel:' + String(v).replace(/[^\d+]/g, ''); e.textContent = v; }
    else if (k === 'whatsapp') { e.href = 'https://wa.me/' + v; e.textContent = '+' + v; }
    else if (k === 'telegram') { e.href = 'https://t.me/' + v; e.textContent = '@' + v; }
  });
  doc.querySelectorAll('[data-addr]').forEach(function (e) { e.innerHTML = bl(esc(c.address_bn || ''), esc(c.address_en || '')); });
  var P = doc.getElementById('plans');
  if (P && CFG.plans) P.innerHTML = CFG.plans.map(function (p) {
    return '<div class="plan' + (p.popular ? ' pop' : '') + ' rv">' + (p.popular ? '<span class="badgep">' + bl('জনপ্রিয়', 'Most popular') + '</span>' : '') +
      '<h3>' + bl(esc(p.name_bn), esc(p.name_en)) + '</h3><div class="d">' + bl(esc(p.desc_bn), esc(p.desc_en)) + '</div>' +
      '<div class="pr">' + esc(CFG.currency || '৳') + esc(p.price) + ' <small>' + bl(esc(p.period_bn), esc(p.period_en)) + '</small></div>' +
      '<ul>' + p.features_bn.map(function (f, i) { return '<li><i class="ico" data-ic="check" data-s="18"></i><span>' + bl(esc(f), esc(p.features_en[i] || f)) + '</span></li>'; }).join('') + '</ul>' +
      '<a class="btn ' + (p.popular ? 'pri' : 'sec') + ' lg" href="app.html#/register">' + bl('রেজিস্টার করুন', 'Register') + '</a></div>';
  }).join('');
  var f = doc.getElementById('cform');
  if (f) f.addEventListener('submit', function (e) {
    e.preventDefault(); var d = new FormData(f), to = (CFG.contact || {}).email || '';
    var sub = encodeURIComponent((d.get('subject') || 'Message') + ' — ' + (d.get('name') || '')), body = encodeURIComponent((d.get('message') || '') + '\n\n' + (d.get('name') || '') + ' · ' + (d.get('email') || ''));
    location.href = 'mailto:' + to + '?subject=' + sub + '&body=' + body;
  });
}
function reveal() {
  var els = doc.querySelectorAll('.rv'); if (!('IntersectionObserver' in window)) { els.forEach(function (e) { e.classList.add('in'); }); return; }
  var io = new IntersectionObserver(function (en) { en.forEach(function (x) { if (x.isIntersecting) { x.target.classList.add('in'); io.unobserve(x.target); } }); }, { threshold: .12 });
  els.forEach(function (e, i) { e.style.transitionDelay = (i % 3) * 90 + 'ms'; io.observe(e); });
}
doc.addEventListener('click', function (e) {
  var l = e.target.closest('[data-setlang]'); if (l) { setLang(l.dataset.setlang); e.preventDefault(); }
  if (e.target.closest('.burger')) { var n = doc.querySelector('.nav nav'); n.classList.toggle('open'); }
  if (e.target.closest('.nav nav a')) doc.querySelector('.nav nav').classList.remove('open');
});
fillConfig(); icons(); setLang((function () { try { return localStorage.getItem('lang') || 'bn'; } catch (e) { return 'bn'; } })()); icons(); reveal();
})();
