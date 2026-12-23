/* Kryo Pay homepage: animated checkout mockup, count-up stats, real testimonials only */
(function () {
  'use strict';
  var doc = document, reduced = false;
  try { reduced = matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
  function bl(bn, en) { return '<span data-l="bn">' + bn + '</span><span data-l="en">' + en + '</span>'; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>\"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  /* Animated checkout mockup: method cycles, progress fills, success pops */
  var mock = doc.querySelector('.mock');
  if (mock) {
    var tiles = Array.prototype.slice.call(mock.querySelectorAll('.mm span'));
    var names = ['bKash', 'Nagad', 'Rocket', 'Upay'];
    var label = mock.querySelector('.mock-method b');
    var bar = mock.querySelector('.mock-progress i');
    var steps = Array.prototype.slice.call(mock.querySelectorAll('.mock-steps span'));
    var amt = mock.querySelector('.mamt b');
    var amounts = ['৳ 1,250.00', '৳ 499.00', '৳ 2,750.00', '৳ 850.00'];
    var i = 1;
    function frame() {
      tiles.forEach(function (t, k) { t.classList.toggle('sel', k === i); });
      if (label) label.textContent = names[i] || '';
      if (amt) amt.textContent = amounts[i] || amounts[0];
      if (bar) bar.style.width = [42, 68, 88, 100][i] + '%';
      steps.forEach(function (s, k) { s.classList.toggle('on', k <= Math.min(2, i)); });
      mock.classList.toggle('done', i === 3);
      i = (i + 1) % 4;
    }
    frame();
    if (!reduced && tiles.length) setInterval(frame, 1900);
    if (!reduced && matchMedia('(pointer:fine)').matches) {
      var wrap = mock.parentNode;
      wrap.addEventListener('pointermove', function (e) {
        var r = wrap.getBoundingClientRect();
        var x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
        mock.style.transform = 'rotateY(' + (x * 7) + 'deg) rotateX(' + (-y * 7) + 'deg)';
      });
      wrap.addEventListener('pointerleave', function () { mock.style.transform = ''; });
    }
  }

  /* Count-up capability stats when visible */
  var nums = doc.querySelectorAll('.capstat b[data-count]');
  function countUp(el) {
    var target = Number(el.dataset.count) || 0, suffix = el.dataset.suffix || '';
    if (reduced || !target) { el.textContent = target + suffix; return; }
    var t0 = null;
    function tick(ts) {
      if (!t0) t0 = ts;
      var p = Math.min(1, (ts - t0) / 1100);
      el.textContent = Math.round(target * (1 - Math.pow(1 - p, 3))) + suffix;
      if (p < 1) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (en) {
      en.forEach(function (x) { if (x.isIntersecting) { countUp(x.target); io.unobserve(x.target); } });
    }, { threshold: .4 });
    nums.forEach(function (n) { io.observe(n); });
  } else nums.forEach(countUp);

  /* Testimonials: only real ones the admin added — section stays hidden otherwise */
  var tsec = doc.getElementById('testimonials'), tgrid = doc.getElementById('testimonial-grid');
  if (tsec && tgrid) {
    var apiBase = (window.PG_API || '').replace(/\/+$/, '');
    fetch(apiBase + '/api/d5-public/content')
      .then(function (r) { if (!r.ok) throw new Error('x'); return r.json(); })
      .then(function (j) {
        var list = (j && Array.isArray(j.testimonials) ? j.testimonials : [])
          .filter(function (x) { return x && x.name && x.text; }).slice(0, 6);
        if (!list.length) return;
        tgrid.innerHTML = list.map(function (x) {
          var stars = Math.max(1, Math.min(5, Number(x.stars) || 5));
          return '<div class="tcard"><div class="stars">' + svgIcon('star',15).repeat(stars) + '</div><p>“' +
            esc(x.text) + '”</p><b>' + esc(x.name) + '</b>' +
            (x.shop ? '<small>' + esc(x.shop) + '</small>' : '') + '</div>';
        }).join('');
        tsec.hidden = false;
      })
      .catch(function () { /* no testimonials yet — keep hidden, never fake */ });
  }
})();
