(function () {
'use strict';
const H = () => window.PGH;
const IDS = ['d1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7', 'd8', 'd9', 'd10'];
const NAMES = () => { const t = H().t; return { d1: t('রসিদ', 'Receipt'), d2: t('সবুজ হিরো', 'Green hero'), d3: t('মিনিমাল', 'Minimal'), d4: t('ডার্ক প্রিমিয়াম', 'Dark premium'), d5: t('টাইমলাইন', 'Timeline'), d6: t('টিকিট', 'Ticket'), d7: t('অরোরা গ্লাস', 'Aurora glass'), d8: t('বোল্ড পোস্টার', 'Bold poster'), d9: t('পেস্টেল পার্টি', 'Pastel party'), d10: t('ব্যাংক অ্যাপ', 'Bank app') }; };
const BODY = { d1: '#e4f4ee', d2: '#f1f5f9', d3: '#fff', d4: '#070b17', d5: '#f1f5f9', d6: '#0f766e', d7: '#14123a', d8: '#10b981', d9: '#fdf2f8', d10: '#f4f6fa' };
const SAMPLE = () => ({ amount: 500, ref: 'P7B20C9E5A13', trx: '8N7A6D5EX', paidAt: Date.now(), via: 'auto', merchant: 'Kryo Pay', method: { name: 'Nagad', logo: 'assets/logos/nagad.png' }, sender: '01712345678', returnUrl: '', createdAt: Date.now() - 240000 });
const chk = () => '<svg class="draw" viewBox="0 0 52 52"><circle class="c" cx="26" cy="26" r="24"/><path class="t" d="M14 27l8 8 16-17"/></svg>';
const tick = () => '<svg class="tickonly" viewBox="0 0 52 52"><path class="t" d="M12 27l9 9 19-20"/></svg>';

function ctxOf(c) {
  const { t, esc, fmt, ic, asset } = H(); const loc = H().lang === 'en' ? 'en-GB' : 'bn-BD';
  const dt = new Date(c.paidAt || Date.now());
  const when = dt.toLocaleString(loc, { day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' });
  const time = dt.toLocaleTimeString(loc, { hour: 'numeric', minute: '2-digit' });
  const dtc = new Date(c.createdAt || c.created || Date.now() - 240000), timeC = dtc.toLocaleTimeString(loc, { hour: 'numeric', minute: '2-digit' });
  const mname = c.method ? c.method.name : '', mlogo = c.method && c.method.logo ? asset(c.method.logo) : '';
  const meth = `<span class="mini">${mlogo ? `<img src="${esc(mlogo)}" alt="">` : ''}${esc(mname)}</span>`;
  const snd = String(c.sender || '').replace(/\D/g, ''); const masked = snd.length >= 10 ? snd.slice(0, 5) + '•••' + snd.slice(-3) : '';
  const rowsA = [[t('পেমেন্ট মাধ্যম', 'Payment method'), meth], [t('রেফারেন্স', 'Reference'), esc(c.ref)]]
    .concat(c.trx ? [['Transaction ID', esc(c.trx)]] : []).concat([[t('সময়', 'Date & time'), esc(when)]]);
  const rows = rowsA.map(r => `<div class="row"><span>${r[0]}</span><b>${r[1]}</b></div>`).join('');
  return { t, esc, fmt, ic, c, when, time, timeC, meth, masked, rows, rowsA, amt: '৳ ' + fmt(c.amount), amt0: '৳ ' + Math.round(c.amount),
    auto: c.via === 'auto' ? t('অটো মিলেছে', 'Matched automatically') : t('যাচাই করা হয়েছে', 'Verified'), mname,
    title: t('পেমেন্ট সফল হয়েছে', 'Payment successful'), sub: t('আপনার টাকা সফলভাবে পাওয়া গেছে', 'Your payment was received'),
    brand: `<a class="brand" href="index.html"><img class="logo-mark" src="assets/brand/logo-mark.png" alt="" width="38" height="38">Kryo Pay</a>`, lang: H().langSwitch(),
    btnR: `<button type="button" class="btn b1" data-rcpt>${ic('download', 18)}${t('রসিদ', 'Receipt')}</button>`,
    btnD: c.__done !== false ? `<a class="btn b2" data-done href="${esc(c.returnUrl || '#/dashboard')}">${t('সম্পন্ন', 'Done')} ${ic('arrow', 18)}</a>` : '' };
}
const D = {
  d1: x => `<div class="cz d1">${x.lang}<div class="top">${x.brand}</div><div class="rc"><div class="seal">${chk()}</div><h2>${x.title}</h2><div class="sub">${x.sub}</div><div class="amt">${x.amt}</div>
<div class="pill"><span>${x.ic('zap', 14)}${x.auto}</span></div><div class="perf"></div>${x.rows}<div class="perf"></div><div class="row"><span>${x.t('মোট পরিশোধ', 'Total paid')}</span><b style="font-size:17px">${x.amt}</b></div></div><div class="acts">${x.btnR}${x.btnD}</div></div>`,
  d2: x => `<div class="cz d2"><div class="hero2">${x.lang}<div class="hh">${x.brand}</div><div class="glass"><div class="inner">${tick()}</div></div><h2>${x.t('পেমেন্ট সফল!', 'Payment successful!')}</h2><div class="amt">${x.amt}</div></div>
<div class="sheet"><div class="chip">${x.ic('zap', 18)}${x.t('টাকা এসেছে, মিলে গেছে', 'Money received and matched')}</div><div class="tiles">
<div class="tile" style="animation-delay:.5s"><small>${x.ic('wallet', 14)}${x.t('মাধ্যম', 'Method')}</small><b>${x.meth}</b></div><div class="tile" style="animation-delay:.6s"><small>${x.ic('clock', 14)}${x.t('সময়', 'Time')}</small><b>${x.esc(x.time)}</b></div>
<div class="tile" style="animation-delay:.7s"><small>${x.ic('list', 14)}${x.t('রেফারেন্স', 'Reference')}</small><b>${x.esc(x.c.ref)}</b></div><div class="tile" style="animation-delay:.8s"><small>${x.ic('key', 14)}Trx ID</small><b>${x.esc(x.c.trx || '—')}</b></div></div>
<div style="height:18px"></div><div class="acts" style="flex-direction:column;padding:0">${x.btnR.replace('b1', 'b1 one')}${x.btnD.replace('b2', 'b2 one')}</div></div></div>`,
  d3: x => `<div class="cz d3">${x.lang}<div class="top">${x.brand}</div><div class="big">${chk()}</div><h2>${x.title}</h2><div class="cap">${x.esc(x.mname)} · ${x.esc(x.when)}</div><div class="amt">${x.amt0}</div>
<div class="list"><div class="row"><span>${x.t('রেফারেন্স', 'Reference')}</span><b>${x.esc(x.c.ref)}</b></div>${x.c.trx ? `<div class="row"><span>Transaction ID</span><b>${x.esc(x.c.trx)}</b></div>` : ''}<div class="row"><span>${x.t('অবস্থা', 'Status')}</span><b style="color:#16a34a">${x.t('নিশ্চিত', 'Confirmed')}</b></div></div>
<div class="btns">${x.btnD.replace('b2', 'b2 one')}<button type="button" class="link" data-rcpt>${x.ic('download', 16)}${x.t('রসিদ ডাউনলোড', 'Download receipt')}</button></div></div>`,
  d4: x => `<div class="cz d4">${x.lang}<div class="top">${x.brand}<span class="live"><i></i>${x.t('নিশ্চিত', 'Confirmed')}</span></div><div class="ring"><div class="core">${tick()}</div></div><h2>${x.title}</h2><div class="amt">${x.amt}</div>
<div class="glassbox">${x.rows}</div><div class="acts">${x.btnR}${x.btnD}</div></div>`,
  d5: x => { const it = (a, b, d) => `<div class="it" style="animation-delay:${d}s"><span class="dot">${x.ic('check', 14, 'x')}</span><b>${a}</b><small>${b}</small></div>`;
    return `<div class="cz d5">${x.lang}<div class="top">${x.brand}</div><div class="banner"><div class="bt"><div class="bi">${tick()}</div><div><h2>${x.t('পেমেন্ট সফল', 'Payment successful')}</h2><small>${x.auto} · ${x.esc(x.time)}</small></div></div><div class="amt">${x.amt}</div></div>
<div class="card5"><h3>${x.t('পেমেন্টের ধাপ', 'Payment steps')}</h3><div class="tl">${it(x.t('মাধ্যম বাছাই', 'Method chosen'), `${x.esc(x.mname)} · ${x.esc(x.timeC)}`, .3)}${it(x.t('পেমেন্ট জমা', 'Payment submitted'), `${x.masked ? x.t('আপনার নম্বর ', 'Your number ') + x.esc(x.masked) : ''}`, .45)}${it(x.t('টাকা যাচাই', 'Money verified'), `${x.t('SMS মিলিয়ে নিশ্চিত · ', 'Confirmed by SMS match · ')}${x.esc(x.time)}`, .6)}${it(x.t('নিশ্চিত', 'Confirmed'), x.c.trx ? 'Trx ' + x.esc(x.c.trx) : x.esc(x.c.ref), .75)}</div></div>
<div class="sum"><div class="row"><span>${x.t('রেফারেন্স', 'Reference')}</span><b>${x.esc(x.c.ref)}</b></div><div class="row"><span>${x.t('মাধ্যম', 'Method')}</span><b>${x.meth}</b></div></div><div class="acts">${x.btnR}${x.btnD}</div></div>`; },
  d6: x => `<div class="cz d6">${x.lang}<div class="top">${x.brand}</div><div class="tkt"><div class="t1"><div class="stamp">${tick()}</div><h2>${x.t('পেমেন্ট সফল', 'PAYMENT SUCCESSFUL')}</h2><div class="amt">${x.amt}</div></div><div class="tp"></div>
<div class="t2">${x.rows}<div class="barcode"></div><div class="bn">${x.esc(x.c.ref)}</div></div></div><div class="acts">${x.btnR}${x.btnD}</div></div>`,
  d7: x => `<div class="cz d7"><div class="au"><i></i><i></i><i></i></div>${x.lang}<div class="top">${x.brand}</div><div class="gc"><div class="orb">${tick()}</div><h2>${x.title}</h2><div class="amt">${x.amt}</div>${x.rows}</div><div class="acts">${x.btnR}${x.btnD}</div></div>`,
  d8: x => `<div class="cz d8">${x.lang}<div class="top">${x.brand}</div><div class="sticker">${tick()}</div><h2>${x.t('পেমেন্ট<br>সফল!', 'PAYMENT<br>DONE!')}</h2><div class="amt">${x.amt0}</div>
<div class="bx">${x.rowsA.map((r, i) => `<div class="it" style="animation-delay:${.5 + i * .1}s"><span>${r[0]}</span><b>${r[1]}</b></div>`).join('')}</div><div class="acts" style="display:flex;gap:10px">${x.btnR}${x.btnD}</div></div>`,
  d9: x => `<div class="cz d9">${x.lang}<div class="top">${x.brand}</div><div style="position:relative"><span class="sp" style="left:22%;top:14px">${x.ic('zap', 20)}</span><span class="sp" style="right:20%;top:40px;animation-delay:.6s">${x.ic('zap', 16)}</span><span class="sp" style="left:30%;top:104px;animation-delay:1.1s">${x.ic('zap', 14)}</span><div class="hb">${chk()}</div></div>
<h2>${x.t('ধন্যবাদ!', 'Thank you!')}</h2><div class="cap">${x.title}</div><div class="amt">${x.amt}</div><div class="tl9"><div class="t9" style="animation-delay:.8s"><small>${x.t('মাধ্যম', 'Method')}</small><b>${x.meth}</b></div><div class="t9" style="animation-delay:.9s"><small>${x.t('সময়', 'Time')}</small><b>${x.esc(x.time)}</b></div>
<div class="t9" style="animation-delay:1s"><small>${x.t('রেফারেন্স', 'Reference')}</small><b>${x.esc(x.c.ref)}</b></div><div class="t9" style="animation-delay:1.1s"><small>Trx ID</small><b>${x.esc(x.c.trx || '—')}</b></div></div><div class="acts">${x.btnR}${x.btnD}</div></div>`,
  d10: x => `<div class="cz d10">${x.lang}<div class="bar10"><b>${x.t('পেমেন্টের বিবরণ', 'Payment details')}</b></div><div class="hd"><div class="pr"><svg class="ringsvg" viewBox="0 0 100 100"><circle class="bg10" cx="50" cy="50" r="46"/><circle class="fg10" cx="50" cy="50" r="46"/></svg><div class="ck">${tick()}</div></div>
<span class="st">${x.ic('check', 14, 'x')}${x.t('সফল', 'Successful')}</span><div class="amt">${x.amt}</div><div class="cap">${x.esc(x.when)}</div></div>
<div class="grp"><div class="li"><span class="bub">${x.ic('wallet', 18)}</span><div><small>${x.t('পেমেন্ট মাধ্যম', 'Payment method')}</small><b>${x.meth}</b></div></div><div class="li"><span class="bub">${x.ic('list', 18)}</span><div><small>${x.t('রেফারেন্স', 'Reference')}</small><b>${x.esc(x.c.ref)}</b></div></div>
${x.c.trx ? `<div class="li"><span class="bub">${x.ic('key', 18)}</span><div><small>Transaction ID</small><b>${x.esc(x.c.trx)}</b></div></div>` : ''}<div class="li"><span class="bub">${x.ic('zap', 18)}</span><div><small>${x.t('যাচাই', 'Verification')}</small><b>${x.auto}</b></div></div></div><div class="acts">${x.btnR}${x.btnD}</div></div>`
};
const render = (id, c) => (D[id] || D.d3)(ctxOf(c));
const CONF = ['d1', 'd2', 'd3', 'd8', 'd9'];
function confetti(el, id) {
  const cols = ['#22c55e', '#4f46e5', '#f59e0b', '#ec4899', '#06b6d4'], y = { d1: 170, d2: 200, d3: 150, d8: 120, d9: 150 }[id] || 160;
  for (let i = 0; i < 30; i++) { const d = document.createElement('i'); d.className = 'cf'; d.style.left = '50%'; d.style.top = y + 'px'; const a = Math.random() * Math.PI * 2, r = 80 + Math.random() * 190; d.style.background = cols[i % 5]; d.style.setProperty('--x', Math.cos(a) * r + 'px'); d.style.setProperty('--y', (Math.sin(a) * r - 20) + 'px'); d.style.setProperty('--r', (Math.random() * 720 - 360) + 'deg'); d.style.animationDelay = (.7 + Math.random() * .25) + 's'; el.appendChild(d); }
}
async function receipt(c) {
  const t = H().t, fmt = H().fmt, x = ctxOf(c); try { await document.fonts.ready; } catch (e) { /* ignore */ }
  const W = 900, rows = x.rowsA.map(r => [r[0], r[0] === t('পেমেন্ট মাধ্যম', 'Payment method') ? x.mname : String(r[1]).replace(/<[^>]*>/g, '').replace(/&amp;/g, '&')]);
  const Hh = 640 + rows.length * 86, cv = document.createElement('canvas'); cv.width = W; cv.height = Hh; const g = cv.getContext('2d'); const F = "'Hind Siliguri','Inter',system-ui,sans-serif";
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, Hh); g.fillStyle = '#f0fdf4'; g.fillRect(0, 0, W, 330);
  g.fillStyle = '#16a34a'; g.beginPath(); g.arc(W / 2, 130, 70, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 12; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); g.moveTo(W / 2 - 30, 132); g.lineTo(W / 2 - 8, 156); g.lineTo(W / 2 + 34, 108); g.stroke();
  g.textAlign = 'center'; g.fillStyle = '#0f172a'; g.font = `700 44px ${F}`; g.fillText(x.title, W / 2, 262); g.font = `800 76px ${F}`; g.fillStyle = '#16a34a'; g.fillText('৳ ' + fmt(c.amount), W / 2, 372);
  g.textAlign = 'left'; let y = 450; rows.forEach(r => { g.strokeStyle = '#e2e8f0'; g.lineWidth = 2; g.beginPath(); g.moveTo(70, y - 44); g.lineTo(W - 70, y - 44); g.stroke(); g.fillStyle = '#64748b'; g.font = `500 28px ${F}`; g.fillText(r[0], 70, y); g.fillStyle = '#0f172a'; g.font = `600 30px ${F}`; g.textAlign = 'right'; g.fillText(r[1], W - 70, y); g.textAlign = 'left'; y += 86; });
  g.textAlign = 'center'; g.fillStyle = '#94a3b8'; g.font = `500 24px ${F}`; g.fillText('Kryo Pay · ' + (c.merchant ? c.merchant + ' · ' : '') + x.auto, W / 2, Hh - 50);
  const a = document.createElement('a'); a.href = cv.toDataURL('image/png'); a.download = 'Receipt-' + c.ref + '.png'; a.click();
}
function bind(root, c, id, thumb) {
  if (thumb) return;
  root.querySelectorAll('[data-rcpt]').forEach(b => b.onclick = () => receipt(c));
  const d = root.querySelector('[data-done]'); if (d && !c.returnUrl && !localStorage.getItem('tok')) d.remove();
  if (CONF.includes(id)) confetti(root.querySelector('.cz'), id);
}
function show(c, designId) {
  const id = IDS.includes(designId) ? designId : 'd3'; const rt = document.getElementById('root');
  rt.innerHTML = render(id, c); document.body.style.background = BODY[id]; document.body.classList.add('cz-on');
  document.documentElement.lang = H().lang; bind(rt, c, id); window.scrollTo(0, 0);
}
function reset() { if (document.body.classList.contains('cz-on')) { document.body.style.background = ''; document.body.classList.remove('cz-on'); } }
function fitThumbs(scope) { (scope || document).querySelectorAll('.thumb').forEach(th => { const s = th.querySelector('.ts'); s.style.transform = `scale(${th.clientWidth / 460})`; }); }
function thumbHtml(id) { return `<div class="thumb"><div class="ts">${render(id, Object.assign(SAMPLE(), { __done: false }))}</div></div>`; }
function preview(id) {
  const m = document.createElement('div'); m.className = 'pvm'; m.innerHTML = `<button class="pvx">${H().ic('x', 16)}${H().t('বন্ধ করুন', 'Close')}</button>${render(id, SAMPLE())}`;
  document.body.appendChild(m); m.querySelector('.pvx').onclick = () => m.remove(); m.addEventListener('click', e => { if (e.target === m) m.remove(); }); bind(m, SAMPLE(), id);
}
window.CZ = { IDS, NAMES, SAMPLE, show, reset, render, thumbHtml, fitThumbs, preview };
})();
