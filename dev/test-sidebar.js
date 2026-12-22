// Static checks: neutral links, desktop left sidebar, mobile hamburger + left slider drawer.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..', '..');
let pass = 0, fail = 0;
const ok = (c, name) => { c ? pass++ : fail++; console.log((c ? 'PASS ' : 'FAIL ') + name); };
for (const dir of ['vercel/public', 'ui-infinityfree']) {
  const css = fs.readFileSync(path.join(root, dir, 'sidebar.css'), 'utf8');
  const mm = fs.readFileSync(path.join(root, dir, 'mobilemenu.css'), 'utf8');
  const js = fs.readFileSync(path.join(root, dir, 'mobilemenu.js'), 'utf8');
  const html = fs.readFileSync(path.join(root, dir, 'app.html'), 'utf8');
  ok(html.includes('sidebar.css'), dir + ' sidebar.css linked');
  ok(css.includes('a{color:#1f2937') && !css.includes('a{color:#4f46e5'), dir + ' neutral link color (no blue)');
  ok(css.includes('@media(min-width:821px)') && css.includes('position:fixed;left:14px'), dir + ' desktop left sidebar fixed');
  ok(css.includes('body:has(>#root>.menubar){padding-left:256px}'), dir + ' content shifted for sidebar');
  ok(css.includes('flex-direction:column') && css.includes('overflow-y:auto'), dir + ' full menu column scrolls');
  ok(css.includes('.menu-item.on{background:#111827'), dir + ' active item neutral black');
  ok(mm.includes('.mm-burger i{') && mm.includes('width:18px;height:2px'), dir + ' 3-line hamburger styles');
  ok(js.includes("burgerEl.innerHTML = '<i></i><i></i><i></i>'") && js.includes('burgerEl.onclick = open'), dir + ' hamburger opens drawer');
  ok(mm.includes('transform:translateX(-106%)') && mm.includes('.mm-drawer-wrap.open .mm-drawer{transform:translateX(0)}'), dir + ' left slider drawer');
  ok(js.includes("querySelector('.mm-overlay').onclick = close"), dir + ' tap empty area closes');
  ok(js.includes('dx < -70'), dir + ' swipe left closes');
}
const a = fs.readFileSync(path.join(root, 'vercel/public/sidebar.css'), 'utf8');
const b = fs.readFileSync(path.join(root, 'ui-infinityfree/sidebar.css'), 'utf8');
ok(a === b, 'both builds identical sidebar.css');
console.log(`\n${pass}/${pass + fail} PASS`);
process.exit(fail ? 1 : 0);
