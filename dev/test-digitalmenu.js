// Static checks: Digital Product prominent in main user menu + mobile drawer, both builds.
const fs=require('fs'),path=require('path');const root=path.join(__dirname,'..','..');
let pass=0,fail=0;const ok=(c,n)=>{c?pass++:fail++;console.log((c?'PASS ':'FAIL ')+n);};
for(const dir of ['vercel/public','ui-infinityfree']){
  const app=fs.readFileSync(path.join(root,dir,'app.js'),'utf8');
  const mm=fs.readFileSync(path.join(root,dir,'mobilemenu.js'),'utf8');
  const d5=fs.readFileSync(path.join(root,dir,'digital5.js'),'utf8');
  const css=fs.readFileSync(path.join(root,dir,'digital5.css'),'utf8');
  const menu=app.slice(app.indexOf('const USER_MENU'),app.indexOf('const ADMIN_MENU'));
  ok(menu.includes("['digital', 'download', 'ডিজিটাল পণ্য', 'Digital products']"),dir+' digital in USER_MENU BN/EN with icon');
  ok(menu.indexOf("'digital'")>menu.indexOf("'shop'")&&menu.indexOf("'digital'")<menu.indexOf("'coupons'"),dir+' digital prominent after payment page');
  ok(app.includes("id === 'digital' ? '#/digital'"),dir+' menu href #/digital');
  ok(app.includes("section === 'digital'"),dir+' dashboard/digital redirects');
  ok(mm.includes("'shop', 'digital'"),dir+' mobile drawer Main group has digital');
  ok(mm.includes("'ডিজিটাল পণ্য': 'ডিজিটাল'"),dir+' mobile short label');
  ok(!d5.includes("a.textContent = '📦"),dir+' no duplicate emoji nav injection');
  ok(d5.includes('d5-head')&&d5.includes('d5-back')&&css.includes('.d5-head'),dir+' professional seller header shell');
}
console.log(`\n${pass}/${pass+fail} PASS`);process.exit(fail?1:0);
