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
  doc.querySelectorAll('[data-brand]').forEach(function (e) { e.textContent = CFG.brand || 'Kryo Pay'; });
  var c = CFG.contact || {};
  doc.querySelectorAll('[data-c]').forEach(function (e) {
    var k = e.dataset.c, v = c[k]; if (!v || /todo|your-domain|example\.com/i.test(String(v))) { e.closest('[data-cwrap]') && (e.closest('[data-cwrap]').style.display = 'none'); return; }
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
    e.preventDefault();
    var d = Object.fromEntries(new FormData(f));
    var note = doc.getElementById('cnote'); if (!note) { note = doc.createElement('p'); note.id = 'cnote'; f.appendChild(note); }
    var lang = html.lang || 'bn';
    if (!d.name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.email || '') || (d.message || '').trim().length < 5) {
      note.style.color = '#dc2626'; note.textContent = lang === 'en' ? 'Please enter your name, a valid email and a message.' : 'নাম, সঠিক ইমেইল ও বার্তা দিন।'; return;
    }
    note.style.color = '#64748b'; note.textContent = lang === 'en' ? 'Sending…' : 'পাঠানো হচ্ছে…';
    var apiBase = (window.PG_API || '').replace(/\/$/, '');
    fetch(apiBase + '/api/contact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error((lang === 'en' ? j.error : (j.error_bn || j.error)) || 'Error'); return j; }); })
      .then(function () { note.style.color = '#16a34a'; note.textContent = lang === 'en' ? 'Message sent. We will reply soon.' : 'বার্তা পাঠানো হয়েছে। শীঘ্রই উত্তর দেব।'; f.reset(); })
      .catch(function (x) { note.style.color = '#dc2626'; note.textContent = x.message; });
  });
}
function reveal() { doc.documentElement.classList.add('js-rv'); setTimeout(function(){doc.querySelectorAll('.rv').forEach(function(e){e.classList.add('in')})},900);
  var els = doc.querySelectorAll('.rv'); if (!('IntersectionObserver' in window)) { els.forEach(function (e) { e.classList.add('in'); }); return; }
  var io = new IntersectionObserver(function (en) { en.forEach(function (x) { if (x.isIntersecting) { x.target.classList.add('in'); io.unobserve(x.target); } }); }, { threshold: .01, rootMargin: '0px 0px 60px 0px' });
  els.forEach(function (e, i) { e.style.transitionDelay = (i % 3) * 90 + 'ms'; io.observe(e); });
}
doc.addEventListener('keydown', function (e) { if (e.key === 'Escape') { var sm = doc.getElementById('site-menu'); if (sm) sm.hidden = true; var n = doc.querySelector('.nav nav'); if (n) n.classList.remove('open'); } });
doc.addEventListener('click', function (e) {
  var l = e.target.closest('[data-setlang]'); if (l) { setLang(l.dataset.setlang); e.preventDefault(); }
  var bg = e.target.closest('.burger');
  if (bg) {
    if (window.innerWidth > 1020) { /* desktop: hamburger opens site menu panel (language inside) */
      var sm = doc.getElementById('site-menu');
      if (sm) { sm.hidden = !sm.hidden; bg.setAttribute('aria-expanded', sm.hidden ? 'false' : 'true'); }
    } else { /* mobile: hamburger opens nav menu (language options at its bottom) */
      var n = doc.querySelector('.nav nav'); var open = n.classList.toggle('open');
      bg.setAttribute('aria-expanded', open ? 'true' : 'false');
    }
  } else if (!e.target.closest('.site-menu')) {
    var sm2 = doc.getElementById('site-menu'); if (sm2) sm2.hidden = true;
    var bg2 = doc.querySelector('.burger'); if (bg2) bg2.setAttribute('aria-expanded', 'false');
  }
  var na = e.target.closest('.nav nav a');
  if (na && !na.hasAttribute('data-setlang')) doc.querySelector('.nav nav').classList.remove('open');
});
function addDocsLink() {
  var nav = doc.querySelector('.nav nav');
  if (nav && !nav.querySelector('a[href="docs.html"]')) {
    var a = doc.createElement('a'); a.href = 'docs.html';
    if (/docs\.html$/.test(location.pathname)) a.className = 'on';
    a.innerHTML = bl('ডকস', 'Docs');
    var login = nav.querySelector('.mnav-login');
    if (login) nav.insertBefore(a, login); else nav.appendChild(a);
  }
  doc.querySelectorAll('footer .fg > div').forEach(function (col) {
    var faq = col.querySelector('a[href="faq.html"]');
    if (faq && !col.querySelector('a[href="docs.html"]')) {
      var d = doc.createElement('a'); d.href = 'docs.html'; d.innerHTML = bl('ডকুমেন্টেশন', 'Documentation');
      faq.parentNode.insertBefore(d, faq.nextSibling);
    }
  });
}
function setBilingual(el, bn, en) {
  if (!el) return;
  var b = el.querySelector('[data-l="bn"]'), e = el.querySelector('[data-l="en"]');
  if (b && bn) b.textContent = bn;
  if (e && en) e.textContent = en;
  if (!b && !e && (bn || en)) el.textContent = (html.lang === 'en' ? (en || bn) : (bn || en));
}
function applyContent(c) {
  if (!c || typeof c !== 'object') return;
  setBilingual(doc.querySelector('.hero h1'), c.homeTitleBn, c.homeTitle);
  setBilingual(doc.querySelector('.hero .lead'), c.homeSubBn, c.homeSub);
  var plans = doc.getElementById('plans');
  if (plans && (c.pricingNote || c.pricingNoteBn)) {
    var note = doc.getElementById('pricing-note');
    if (!note) {
      note = doc.createElement('p'); note.id = 'pricing-note';
      note.style.cssText = 'text-align:center;color:#64748b;margin-top:18px';
      plans.parentNode.insertBefore(note, plans.nextSibling);
    }
    note.innerHTML = bl(esc(c.pricingNoteBn || c.pricingNote || ''), esc(c.pricingNote || c.pricingNoteBn || ''));
  }
  var faqBox = doc.querySelector('.faq:not(.faq-home)');
  if (faqBox && c.faq) {
    var items = [];
    if (Array.isArray(c.faq)) items = c.faq.map(function (it) {
      if (!it || typeof it !== 'object') return null;
      return {
        q: it.qBn || it.questionBn || it.titleBn || '', qEn: it.q || it.question || it.title || '',
        a: it.aBn || it.answerBn || '', aEn: it.a || it.answer || ''
      };
    }).filter(function (it) { return it && (it.q || it.qEn) && (it.a || it.aEn); });
    else if (typeof c.faq === 'string' && c.faq.trim()) items = [{ q: '', qEn: '', a: c.faq, aEn: c.faq, plain: true }];
    if (items.length) {
      faqBox.innerHTML = items.map(function (it) {
        var q = it.plain ? bl('প্রশ্নোত্তর', 'FAQ') : bl(esc(it.q || it.qEn), esc(it.qEn || it.q));
        var a = bl(esc(it.a || it.aEn).replace(/\n/g, '<br>'), esc(it.aEn || it.a).replace(/\n/g, '<br>'));
        return '<details><summary>' + q + '<i class="ico" data-ic="plus" data-s="20"></i></summary><div class="a">' + a + '</div></details>';
      }).join('');
      icons();
    }
  }
}

function addDemoLink() {
  var nav = doc.querySelector('.nav nav');
  if (nav && !nav.querySelector('a[href="app.html#/demo"]')) {
    var a = doc.createElement('a'); a.href = 'app.html#/demo';
    a.innerHTML = bl('ডেমো', 'Demo');
    var login = nav.querySelector('.mnav-login');
    if (login) nav.insertBefore(a, login); else nav.appendChild(a);
  }
  doc.querySelectorAll('footer .fg > div').forEach(function (col) {
    var faq = col.querySelector('a[href="faq.html"]');
    if (faq && !col.querySelector('a[href="app.html#/demo"]')) {
      var d = doc.createElement('a'); d.href = 'app.html#/demo';
      d.innerHTML = bl('ডেমো দেখুন', 'Watch demo');
      faq.parentNode.insertBefore(d, faq.nextSibling);
    }
  });
}
function waFloat(num) {
  var digits = String(num || '').replace(/[^\d]/g, '');
  var old = doc.getElementById('wa-float');
  if (digits.length < 7) { if (old) old.remove(); return; }
  if (old) { old.href = 'https://wa.me/' + digits; return; }
  var a = doc.createElement('a');
  a.id = 'wa-float'; a.className = 'wa-float';
  a.href = 'https://wa.me/' + digits;
  a.target = '_blank'; a.rel = 'noopener';
  a.setAttribute('aria-label', 'WhatsApp');
  a.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.5 8.5 0 0 1-12.4 7.5L3 21l2-5.4A8.5 8.5 0 1 1 21 11.5z"/><path d="M9.5 8.5c.3 2.8 3.2 5.7 6 6l1.5-1.5 2.5 1c-.3 1.6-1.6 2.5-3.2 2.3C11.6 15.7 8.3 12.4 7.7 7.7 7.5 6.1 8.4 4.8 10 4.5l1 2.5-1.5 1.5z" fill="currentColor" stroke="none"/></svg>' +
    bl('WhatsApp-এ সহায়তা', 'WhatsApp support');
  doc.body.appendChild(a);
}
function fmtStat(v) {
  if (v == null || v === '') return '';
  var n = Number(v);
  if (isFinite(n)) { if (n <= 0) return ''; return n.toLocaleString('en-US'); }
  return String(v).trim();
}
function applyStats(stats) {
  var sec = doc.getElementById('stats');
  if (!sec) return;
  var st = (stats && typeof stats === 'object') ? stats : {};
  var shown = false;
  [['stat-merchants', st.merchants], ['stat-processed', st.processed]].forEach(function (pair) {
    var el = doc.getElementById(pair[0]);
    var box = doc.getElementById(pair[0] + '-box');
    var val = fmtStat(pair[1]);
    if (el) el.textContent = val;
    if (box) box.style.display = val ? '' : 'none';
    if (val) shown = true;
  });
  sec.hidden = !shown;
  if (shown) sec.querySelectorAll('.rv').forEach(function (e) { e.classList.add('in'); });
}

function applyMethods(methods, count) {
  var wall = doc.getElementById('methods-wall');
  var list = Array.isArray(methods) ? methods.filter(function (m) { return m && m.name; }) : [];
  var seen = {}; list = list.filter(function (m) { var k = String(m.key || m.name).toLowerCase(); if (seen[k]) return false; seen[k] = 1; return true; });
  /* Static wall lists 39 methods: never let a smaller enabled-method
     count from the API drop the headline below 39+. */
  var shown = Math.max(39, Number(count) || 0, list.length);
  var cnt = doc.getElementById('methods-count');
  if (cnt) cnt.textContent = shown + '+';
  var cap = doc.querySelector('.capstat b[data-count]'); if (cap) { cap.dataset.count = shown; cap.dataset.suffix = '+'; cap.textContent = shown + '+'; }
  if (!wall || !list.length) return;
  wall.innerHTML = '';
  list.forEach(function (m) {
    var span = doc.createElement('span');
    if (m.logo) { var img = doc.createElement('img'); img.src = m.logo; img.alt = m.name; img.loading = 'eager'; img.decoding = 'async';
      img.onerror = function () { span.classList.add('mtxt'); span.textContent = m.name; };
      span.appendChild(img);
    } else { span.classList.add('mtxt'); span.textContent = m.name; }
    wall.appendChild(span);
  });
}
function loadContent() {
  function go() {
    var apiBase = (window.PG_API || '').replace(/\/+$/, '');
    fetch(apiBase + '/api/config')
      .then(function (r) { if (!r.ok) throw new Error('config'); return r.json(); })
      .then(function (j) { if (j && j.site) { CFG.brand = String(j.site); ['data-title-bn','data-title-en'].forEach(function (k) { var v = doc.body.getAttribute(k); if (v) doc.body.setAttribute(k, v.split('Kryo Pay').join(CFG.brand)); }); if (doc.title) doc.title = doc.title.split('Kryo Pay').join(CFG.brand); } applyContent(j && (j.content || j));
        if (j) { var c = CFG.contact = CFG.contact || {};
          if (j.supportWhatsapp) c.whatsapp = j.supportWhatsapp;
          waFloat(('supportWhatsapp' in j) ? j.supportWhatsapp : c.whatsapp);
          applyStats(j.stats); applyMethods(j.methods, j.methodsCount);
          if (j.supportTelegram) c.telegram = String(j.supportTelegram).replace(/^@/, '');
          c.email = (j.supportEmail && !/todo|your-domain|example\.com/i.test(j.supportEmail)) ? j.supportEmail : '';
          doc.querySelectorAll('[data-cwrap]').forEach(function (e) { e.style.display = ''; });
          fillConfig(); }
      })
      .catch(function () { /* keep existing static text */ });
  }
  if (typeof window.PG_API === 'undefined') {
    var s = doc.createElement('script'); s.src = 'config.js';
    s.onload = go; s.onerror = go; doc.head.appendChild(s);
  } else go();
}
try { if (localStorage.getItem('theme') === 'dark') doc.body.classList.add('dark'); } catch (e) {}
function signedInHeader() {
  var tok = ''; try { tok = localStorage.getItem('tok') || ''; } catch (e) {}
  if (!tok) return;
  doc.querySelectorAll('.nav a[href="app.html#/login"], footer a[href="app.html#/login"]').forEach(function (a) { a.href = 'app.html#/dashboard'; a.innerHTML = bl('ড্যাশবোর্ড', 'Dashboard'); });
  doc.querySelectorAll('.nav a[href="app.html#/register"], footer a[href="app.html#/register"]').forEach(function (a) {
    a.href = '#'; a.innerHTML = bl('লগআউট', 'Log out');
    a.addEventListener('click', function (e) { e.preventDefault(); try { localStorage.removeItem('tok'); } catch (x) {} location.href = 'index.html'; });
  });
}
fillConfig(); signedInHeader(); addDemoLink(); waFloat((CFG.contact || {}).whatsapp); applyStats(null); icons(); setLang((function () { try { return localStorage.getItem('lang') || 'bn'; } catch (e) { return 'bn'; } })()); icons(); addDocsLink(); reveal(); loadContent();
})();
