// Static checks: mobile bottom nav + glass drawer in both builds.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..', '..');
let pass = 0, fail = 0;
const ok = (c, name) => { c ? pass++ : fail++; console.log((c ? 'PASS ' : 'FAIL ') + name); };
for (const dir of ['vercel/public', 'ui-infinityfree']) {
  const js = fs.readFileSync(path.join(root, dir, 'mobilemenu.js'), 'utf8');
  const css = fs.readFileSync(path.join(root, dir, 'mobilemenu.css'), 'utf8');
  const html = fs.readFileSync(path.join(root, dir, 'app.html'), 'utf8');
  ok(html.includes('mobilemenu.css') && html.includes('mobilemenu.js'), dir + ' linked in app.html');
  ok(js.includes('mm-bottom') && js.includes('mm-plus') && js.includes('mm-more'), dir + ' bottom nav + centre + More');
  ok(js.includes('mm-drawer') && js.includes('mm-search') && js.includes('filter('), dir + ' drawer + search');
  ok((js.match(/প্রধান|টাকা ও দোকান|টুলস|সাপোর্ট ও সেটিংস/g) || []).length >= 4, dir + ' 4 cleaner groups BN');
  ok(js.includes('aria-expanded') && js.includes('groupHtml') && js.includes('openG'), dir + ' accordion one group open');
  ok(!js.includes("['invoices']), pick(list, ['wallet'") && js.includes('user: Home, Links'), dir + ' fewer bottom items (5 user / 4 admin)');
  ok(js.includes('isAdmin') && js.includes("'stats'") && js.includes("'overview'"), dir + ' user + admin variants');
  ok(js.includes('aria-current') && js.includes("classList.contains('on')"), dir + ' active state');
  ok(js.includes('touchstart') && js.includes('dx < -70') && js.includes('Escape') && js.includes('mm-overlay'), dir + ' swipe/Esc/overlay close');
  ok(js.includes('MutationObserver'), dir + ' picks up module-added menu items');
  ok(css.includes('@media(max-width:820px)') && css.includes('safe-area-inset-bottom'), dir + ' mobile-only + safe-area');
  ok(css.includes('backdrop-filter:blur(30px)') && css.includes('blur(42px)'), dir + ' stronger glass blur bottom+drawer');
  ok(css.includes('rgba(255,255,255,.34)') && css.includes('background:rgba(255,255,255,.14);backdrop-filter:blur(42px)'), dir + ' bottom glass + drawer white 14% blur42');
  ok(css.includes('.mm-grid{display:none') && css.includes('.mm-grid.open{display:grid}'), dir + ' collapsed groups hidden');
  const glass = fs.readFileSync(path.join(root, dir, 'glass.css'), 'utf8');
  ok(glass.includes('.topbar{') && glass.includes('rgba(255,255,255,.30)') && glass.includes('blur(34px) saturate(1.95)'), dir + ' header transparent strong blur');
  ok(glass.includes('rgba(255,255,255,.28)!important'), dir + ' marketing nav transparent');
  ok(css.includes('body.dark .mm-drawer') && css.includes('prefers-reduced-motion'), dir + ' dark + reduced motion');
  ok(css.includes('.menubar{display:none!important}'), dir + ' old menubar hidden on mobile');
}
const a = fs.readFileSync(path.join(root, 'vercel/public/mobilemenu.js'), 'utf8');
const b = fs.readFileSync(path.join(root, 'ui-infinityfree/mobilemenu.js'), 'utf8');
ok(a === b, 'both builds identical js');
for (const dir of ['vercel/public', 'ui-infinityfree']) {
  const js = fs.readFileSync(path.join(root, dir, 'mobilemenu.js'), 'utf8');
  const css = fs.readFileSync(path.join(root, dir, 'liquid.css'), 'utf8');
  ok(js.includes('mm-brand') && js.includes('assets/brand/logo-mark.png') && js.includes('mm-foot'), dir + ' polished brand header + footer');
  ok(css.includes('Mobile menu professional polish') && css.includes('grid-template-columns:1fr') && css.includes('min-height:49px'), dir + ' clean single-column menu rows');
  ok(css.includes('rgba(255,255,255,.15)') && css.includes('saturate(1.45)'), dir + ' calm 15% white glass');
}
for (const dir of ['vercel/public', 'ui-infinityfree']) {
  const js = fs.readFileSync(path.join(root, dir, 'mobilemenu.js'), 'utf8');
  const css = fs.readFileSync(path.join(root, dir, 'liquid.css'), 'utf8');
  ok(js.includes('GROUP_META') && js.includes('mm-gicon') && js.includes('mm-gtext') && js.includes('mm-gcount') && js.includes('mm-gchev'), dir + ' professional group rows icon/title/count/chevron');
  ok(js.includes('টি অপশন') && js.includes('options'), dir + ' group count pill BN/EN');
  ok(css.includes('Mobile menu group rows') && css.includes('min-height:64px') && css.includes('.mm-gicon{') && css.includes('border-radius:19px'), dir + ' glass group card rows');
  ok(css.includes('.mm-group.open .mm-gchev svg{transform:rotate(0deg)}') && css.includes('body.dark .mm-group'), dir + ' chevron alignment + dark group rows');
}
console.log(`\n${pass}/${pass + fail} PASS`);
process.exit(fail ? 1 : 0);
