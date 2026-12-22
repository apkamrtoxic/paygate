'use strict';
// Homepage premium: hero logo5, animated mockup, official methods wall,
// capability stats, bento features, pricing, honest testimonials, FAQ, BN/EN.
const fs = require('fs'), path = require('path');
const B = 'http://localhost:' + (process.env.PORT || 3473);
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS', n); } else { fail++; console.log('FAIL', n, x || ''); } };
(async () => {
  const pub = path.join(__dirname, '..', 'public');
  const ui = path.join(__dirname, '..', '..', 'ui-infinityfree');
  const idx = fs.readFileSync(path.join(pub, 'index.html'), 'utf8');
  const idxUi = fs.readFileSync(path.join(ui, 'index.html'), 'utf8');
  ok('both builds same homepage', idx === idxUi);
  ok('home.css+home.js linked', idx.includes('home.css') && idx.includes('home.js'));
  ok('hero logo5 brand', idx.includes('hero-brand') && idx.includes('assets/brand/logo-mark.svg') && idx.includes('Made by Kryo'));
  ok('animated mockup parts', ['mock-progress', 'mock-steps', 'mock-method', 'live-dot', 'chip c3', 'chip c4'].every(k => idx.includes(k)));
  const wall = (idx.match(/assets\/methods\//g) || []).length;
  ok('official methods wall 35+', wall >= 35, wall);
  ok('banks in wall', ['bank_islami', 'bank_city', 'bank_sonali', 'bank_dbbl', 'bank_brac', 'bank_ific'].every(k => idx.includes(k)));
  ok('capability stats', idx.includes('capstats') && idx.includes('data-count="35"'));
  ok('bento features', idx.includes('id="more-features"') && idx.includes('ডিজিটাল প্রোডাক্ট') && idx.includes('Digital products') === false || idx.includes('Sell digital products'));
  ok('pricing section + plans mount', idx.includes('id="home-pricing"') && idx.includes('id="plans"'));
  ok('testimonials hidden until real', idx.includes('id="testimonials" hidden'));
  ok('how-it-works + faq kept', idx.includes('id="how"') && idx.includes('id="faq"'));
  ok('BN/EN pairs present', (idx.match(/data-l="bn"/g) || []).length > 60 && (idx.match(/data-l="en"/g) || []).length > 60);
  const css = fs.readFileSync(path.join(pub, 'home.css'), 'utf8');
  ok('liquid glass + mobile + reduced motion', css.includes('backdrop-filter:blur(26px)') && css.includes('@media(max-width:640px)') && css.includes('prefers-reduced-motion'));
  const js = fs.readFileSync(path.join(pub, 'home.js'), 'utf8');
  ok('mockup cycle + countup + real testimonials fetch', js.includes('setInterval(frame') && js.includes('countUp') && js.includes('/api/d5-public/content'));
  // every local asset referenced by homepage exists in both builds
  const refs = [...new Set([...idx.matchAll(/(?:src|href)="(assets\/[^"]+|home\.(?:css|js))"/g)].map(m => m[1]))];
  ok('all homepage assets exist (vercel)', refs.every(r => fs.existsSync(path.join(pub, r))), refs.filter(r => !fs.existsSync(path.join(pub, r))).join(','));
  ok('all homepage assets exist (ui)', refs.every(r => fs.existsSync(path.join(ui, r))), refs.filter(r => !fs.existsSync(path.join(ui, r))).join(','));
  // live local server serves homepage + assets
  for (const p of ['/', '/home.css', '/home.js', '/assets/methods/bank_islami.png', '/assets/brand/logo-mark.svg']) {
    const r = await fetch(B + p);
    ok('serves ' + p, r.status === 200, r.status);
    await r.text();
  }
  const home = await (await fetch(B + '/')).text();
  ok('served homepage is premium version', home.includes('hero-brand') && home.includes('home-pricing'));
  console.log(`\n${pass}/${pass + fail} PASS`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
