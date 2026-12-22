'use strict';
// Register terms checkbox alignment: one flex row, native-size checkbox, clean BN/EN wrap.
const fs = require('fs'), path = require('path');
let pass = 0, fail = 0;
const ok = (n, c) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n); } };
for (const [label, dir] of [['vercel', '../public'], ['ui', '../../ui-infinityfree']]) {
  const js = fs.readFileSync(path.join(__dirname, dir, 'app.js'), 'utf8');
  const css = fs.readFileSync(path.join(__dirname, dir, 'style.css'), 'utf8');
  const glass = fs.readFileSync(path.join(__dirname, dir, 'glass.css'), 'utf8');
  ok(label + ' terms row markup', js.includes('<label class="terms-check"><input type="checkbox" name="terms" required><span class="terms-text">'));
  ok(label + ' BN+EN terms text/links', js.includes("t('আমি', 'I accept the')") && js.includes('terms.html') && js.includes('privacy.html') && js.includes("t('মেনে নিচ্ছি', '')"));
  ok(label + ' no old inline squeezed row', !js.includes('name="terms" required style="margin-top:3px"'));
  ok(label + ' checkbox native size (not 100%)', /input\[type=checkbox\],input\[type=radio\]\{width:18px;height:18px;min-width:18px;padding:0/.test(css));
  ok(label + ' flex row + wrapping text', css.includes('.terms-check{display:flex;align-items:flex-start;gap:10px;width:100%') && css.includes('.terms-text{flex:1 1 auto;min-width:0'));
  ok(label + ' mobile terms rule', css.includes('@media(max-width:480px){.terms-check'));
  ok(label + ' glass excludes checkbox', glass.includes('input[type=checkbox],input[type=radio]{background:none!important'));
  ok(label + ' switch override still after glass exception', glass.indexOf('.sw input{position:absolute') > glass.indexOf('checkbox/radio keep native'));
  for (const f of ['digital5.css', 'features4.css', 'features.css']) {
    const c = fs.readFileSync(path.join(__dirname, dir, f), 'utf8');
    ok(label + ' ' + f + ' checkbox size', c.includes('checkbox/radio native size inside'));
  }
}
console.log(`\n${pass}/${pass + fail} PASS`);
process.exit(fail ? 1 : 0);
