/* Kryo Pay — consistent copy-icon button beside every copyable thing.
   Covers: API keys, webhook/site URLs, payment/invoice/referral/team links,
   wallet numbers, refs, TrxID/TxID, crypto addresses, UID, coupon/referral
   codes, pairing/device keys, download links, code snippets. */
(function () {
'use strict';
var COPY_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8" y="8" width="14" height="14" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>';
var CHECK_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';
function lang() { try { return localStorage.getItem('lang') || 'bn'; } catch (e) { return 'bn'; } }
function label() { return lang() === 'en' ? 'Copy' : 'কপি করুন'; }
function copiedLabel() { return lang() === 'en' ? 'Copied' : 'কপি হয়েছে'; }
function toast(msg) {
  var x = document.querySelector('#toast'), i = document.querySelector('#toast-i'), t = document.querySelector('#toast-t');
  if (x && t) { if (i) i.innerHTML = CHECK_SVG; t.textContent = msg; x.classList.add('show'); setTimeout(function () { x.classList.remove('show'); }, 1800); }
}
function writeClipboard(v) {
  v = String(v == null ? '' : v);
  if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(v);
  return new Promise(function (res, rej) {
    var a = document.createElement('textarea'); a.value = v; a.style.position = 'fixed'; a.style.opacity = '0';
    document.body.appendChild(a); a.select();
    try { document.execCommand('copy'); res(); } catch (e) { rej(e); }
    a.remove();
  });
}
function feedback(btn) {
  if (!btn || btn.dataset.copyBusy) return;
  btn.dataset.copyBusy = '1';
  var old = btn.innerHTML, oldTitle = btn.title;
  btn.classList.add('copied'); btn.innerHTML = CHECK_SVG; btn.title = copiedLabel(); btn.setAttribute('aria-label', copiedLabel());
  toast(copiedLabel());
  setTimeout(function () { btn.classList.remove('copied'); btn.innerHTML = old; btn.title = oldTitle; btn.setAttribute('aria-label', label()); delete btn.dataset.copyBusy; }, 1600);
}
function doCopy(v, btn) { if (!v) { toast(lang() === 'en' ? 'Nothing to copy yet' : 'কপি করার মতো কিছু নেই'); return; } writeClipboard(v).then(function () { feedback(btn); }).catch(function () { toast(lang() === 'en' ? 'Copy failed' : 'কপি হয়নি'); }); }
function makeBtn(getValue) {
  var b = document.createElement('button');
  b.type = 'button'; b.className = 'copybtn'; b.innerHTML = COPY_SVG + '<span>' + label() + '</span>';
  b.title = label(); b.setAttribute('aria-label', label());
  b.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); doCopy(typeof getValue === 'function' ? getValue() : getValue, b); });
  return b;
}
window.KryoCopy = { copy: doCopy, button: makeBtn, svg: COPY_SVG };

/* Existing [data-copy] buttons: keep them, just add copied feedback.
   app.js handles the click (toast); we only swap the icon to a check. */
document.addEventListener('click', function (e) {
  var c = e.target.closest && e.target.closest('[data-copy]');
  if (c && !c.classList.contains('copybtn')) {
    var old = c.innerHTML;
    if (!c.dataset.copyBusy) { c.dataset.copyBusy = '1'; c.classList.add('copied'); setTimeout(function () { c.classList.remove('copied'); delete c.dataset.copyBusy; }, 1600); }
  }
}, true);

/* ---- auto-enhance: add an icon button beside copyable values ---- */
var URL_RE = /^(https?:\/\/|www\.)\S+$/i;
var KEY_RE = /^(ak_|dk_|sk_|pk_|whsec_|xox|ghp_)[A-Za-z0-9_\-]{6,}$/;
var REF_RE = /^(INV|P|REF|TXN|ORD)[A-Z0-9\-]{5,}$/i;
var PHONE_RE = /^(\+?880|0)?1[3-9]\d{8}$/;
var ADDR_RE = /^(0x[a-fA-F0-9]{20,}|T[A-Za-z0-9]{25,}|bc1[a-z0-9]{20,}|[13][a-km-zA-HJ-NP-Z1-9]{25,}|[A-Za-z0-9_\-]{24,})$/;
var CODE_RE = /^(?=.*[A-Z])(?=.*[0-9])[A-Z0-9][A-Z0-9\-_]{3,31}$/; /* letter+digit codes only: no amounts/dates/status words */
var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
function looksCopyable(text) {
  var s = String(text || '').trim();
  if (!s || s.length < 4 || s.length > 500) return false;
  if (/[•*]{3,}/.test(s)) return false; /* masked keys: nothing real to copy */
  if (/\s/.test(s)) return /^POST\s+https?:\/\//i.test(s) || /^GET\s+https?:\/\//i.test(s);
  if (/^(X-[A-Za-z-]+|Content-Type|Authorization)$/.test(s)) return false;
  return URL_RE.test(s) || EMAIL_RE.test(s) || KEY_RE.test(s) || REF_RE.test(s) || PHONE_RE.test(s.replace(/[\s-]/g, '')) || ADDR_RE.test(s) || CODE_RE.test(s);
}
function cleanValue(text) {
  var s = String(text || '').trim();
  var m = s.match(/^(?:POST|GET)\s+(https?:\/\/\S+)$/i); if (m) return m[1];
  if (PHONE_RE.test(s.replace(/[\s-]/g, ''))) return s.replace(/[^0-9+]/g, '');
  return s;
}
function hasCopyNear(el) {
  var p = el.parentElement;
  for (var i = 0; i < 3 && p; i++, p = p.parentElement) {
    if (p.querySelector(':scope > .copybtn, :scope > [data-copy], :scope > .copy')) return true;
    if (p.classList && (p.classList.contains('keyrow') || p.classList.contains('row') || p.classList.contains('webhook-row'))) {
      return !!p.querySelector('.copybtn,[data-copy],.copy');
    }
  }
  return false;
}
function enhance(root) {
  if (!root || !root.querySelectorAll) return;
  /* code / mono / number displays */
  root.querySelectorAll('code, .num, .mono, [data-copyable]').forEach(function (el) {
    if (el.dataset.copyDone || el.closest('pre, .codebox, button, a, .v7-copyrow')) return; /* v7 rows carry their own visible copy button */
    var text = el.getAttribute('data-copyable') || el.textContent;
    if (!looksCopyable(text) || hasCopyNear(el)) { el.dataset.copyDone = '1'; return; }
    el.dataset.copyDone = '1';
    el.insertAdjacentElement('afterend', makeBtn(function () { return cleanValue(el.getAttribute('data-copyable') || el.textContent); }));
  });
  root.querySelectorAll('td').forEach(function (td) {
    if (td.dataset.copyDone || td.children.length) return;
    var text = td.textContent.trim();
    if (!looksCopyable(text)) { td.dataset.copyDone = '1'; return; }
    td.dataset.copyDone = '1'; td.classList.add('has-copybtn-cell');
    td.appendChild(makeBtn(function () { return cleanValue(text); }));
  });
  /* inputs holding copyable values (webhook URL, wallet number/address/UID, links) */
  root.querySelectorAll('input').forEach(function (inp) {
    if (inp.dataset.copyDone) return;
    var type = (inp.type || 'text').toLowerCase();
    if (['password', 'hidden', 'checkbox', 'radio', 'file', 'submit', 'button'].includes(type)) return;
    if (!inp.readOnly || !inp.value || !inp.value.trim()) return; /* whitelist: readonly actual values only, never editable/placeholder fields */
    var hint = ((inp.id || '') + ' ' + (inp.name || '') + ' ' + (inp.className || '')).toLowerCase();
    if (!looksCopyable(inp.value.trim()) && !/(link|url|key|code|address|uid|ref|webhook|number|wallet|token|secret)/.test(hint)) return; /* no copy beside readonly name/amount/date */
    inp.dataset.copyDone = '1';
    if (inp.parentElement && inp.parentElement.querySelector(':scope > .copybtn')) return;
    /* button sits immediately beside the value: wrap input+button in a
       flex row, never append to a form/field container (orphan button). */
    var wrap = document.createElement('span');
    wrap.className = 'copywrap';
    inp.parentNode.insertBefore(wrap, inp);
    wrap.appendChild(inp);
    wrap.appendChild(makeBtn(function () { return inp.value.trim(); }));
  });
  /* standalone links whose text/href is a shareable link (payment/invoice/referral/download) */
  root.querySelectorAll('a[href]').forEach(function (a) {
    if (a.dataset.copyDone) return;
    var href = a.getAttribute('href') || '';
    var txt = (a.textContent || '').trim();
    if (!/^https?:\/\//i.test(txt)) return; /* whitelist: link text itself is the copyable URL; never back/nav/button links */
    if (a.closest('.menu,.nav,nav,.side,.topbar,header,footer,.mhead')) return;
    if (a.classList.contains('chg') || a.classList.contains('back')) return;
    a.dataset.copyDone = '1';
    if (hasCopyNear(a)) return;
    a.insertAdjacentElement('afterend', makeBtn(function () { return new URL(a.getAttribute('href'), location.href).href; }));
  });
}
window.KryoCopy.looksCopyable = looksCopyable; window.KryoCopy.cleanValue = cleanValue;
var scheduled = false;
function schedule() {
  if (scheduled) return; scheduled = true;
  requestAnimationFrame(function () { scheduled = false; enhance(document); });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', schedule); else schedule();
new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true });
})();
