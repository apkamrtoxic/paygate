// Static checks: water liquid glass layer in both builds (drawer/cards much more transparent).
const fs=require('fs'),path=require('path');const root=path.join(__dirname,'..','..');let pass=0,fail=0;
const ok=(c,n)=>{c?pass++:fail++;console.log((c?'PASS ':'FAIL ')+n)};
for(const dir of['vercel/public','ui-infinityfree']){
  const css=fs.readFileSync(path.join(root,dir,'liquid.css'),'utf8');
  const app=fs.readFileSync(path.join(root,dir,'app.html'),'utf8');
  const idx=fs.readFileSync(path.join(root,dir,'index.html'),'utf8');
  ok(app.includes('liquid.css')&&app.indexOf('liquid.css')>app.indexOf('sidebar.css'),dir+' liquid loads last in app.html');
  ok(idx.includes('liquid.css')&&idx.indexOf('liquid.css')>idx.indexOf('home.css'),dir+' liquid loads last in index.html');
  ok(css.includes('--glass:rgba(255,255,255,.26)'),dir+' card glass opacity .26 (was .55)');
  ok(css.includes('.mm-drawer{')&&css.includes('rgba(255,255,255,.15),rgba(255,255,255,.12) 42%')&&css.includes('blur(42px) saturate(2.15)'),dir+' drawer white 12-15% + blur42 saturate2.15');
  ok(css.includes('.mm-search,.mm-close{background:rgba(255,255,255,.14)')&&css.includes('.mm-item.on{color:#0f172a;background:rgba(255,255,255,.15)'),dir+' drawer search/active white 14-15%');
  ok(css.includes('.mm-drawer::before')&&css.includes('radial-gradient(130% 55%'),dir+' drawer specular sheen');
  ok(css.includes('inset 0 1px 0 rgba(255,255,255,.95)')&&css.includes('inset -1px 0 0 rgba(255,255,255,.65)'),dir+' glass edge highlights');
  ok(css.includes('.mm-overlay{background:rgba(15,23,42,.16)'),dir+' overlay lighter .16');
  ok(css.includes('.mm-bottom{')&&css.includes('blur(38px) saturate(2.1)'),dir+' bottom nav clear glass');
  ok(css.includes('.card,.stat')&&css.includes('blur(32px) saturate(2.05)'),dir+' cards blur32 saturate2.05');
  ok(css.includes('.mm-item{color:#182136')&&css.includes('.mm-head b{color:#141b2e'),dir+' drawer text dark readable');
  ok(css.includes('body.dark .mm-drawer')&&css.includes('prefers-reduced-transparency'),dir+' dark + reduced-transparency fallback');
  ok(!/\.mm-drawer\{[^}]*\.58/.test(css),dir+' no old milky .58 drawer');
}
const a=fs.readFileSync(path.join(root,'vercel/public/liquid.css'),'utf8'),b=fs.readFileSync(path.join(root,'ui-infinityfree/liquid.css'),'utf8');
ok(a===b,'both builds identical liquid.css');
console.log(`\n${pass}/${pass+fail} PASS`);process.exit(fail?1:0);
