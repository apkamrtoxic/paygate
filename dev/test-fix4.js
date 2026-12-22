'use strict';
const fs=require('fs'),path=require('path');
const B='http://localhost:'+(process.env.PORT||3471);let pass=0,fail=0;
const ok=(n,c,x)=>{if(c){pass++;console.log('PASS',n)}else{fail++;console.log('FAIL',n,x?JSON.stringify(x).slice(0,300):'')}};
async function req(m,p,b,h){const r=await fetch(B+p,{method:m,headers:{'Content-Type':'application/json',...(h||{})},body:b?JSON.stringify(b):undefined});let j={};try{j=await r.json()}catch{}return{status:r.status,j}}
(async()=>{
 const rnd=Date.now().toString(36);
 let r=await req('POST','/api/register',{name:'Fix Shop',email:'fix'+rnd+'@test.bd',phone:'01711111111',pass:'password123',pass2:'password123',terms:true});
 const UH={Authorization:'Bearer '+r.j.token};ok('register',!!r.j.token,r.j);
 r=await req('GET','/api/me',null,UH);
 ok('2 business name in settings',r.j.settings.businessName==='Fix Shop',r.j.settings);
 ok('2 business name in profile',r.j.user.businessName==='Fix Shop',r.j.user);
 // settings like frontend: wallets without bank + separate bank fields, cellfin, banglaqr enabled
 r=await req('POST','/api/settings',{businessName:'Fix Shop',wallets:{bkash:{number:'01711111111',type:'Personal'},cellfin:{number:'01811111111',type:'Personal'},banglaqr:{number:'',type:'Bangla QR',enabled:true}},bank:{bankName:'Test Bank',accountNumber:'1234567890',branch:'Dhaka',accountName:'Fix Shop'}},UH);
 ok('settings save bank separate',r.j.ok,r.j);
 r=await req('GET','/api/me',null,UH);
 ok('bank persisted',r.j.settings.bankName==='Test Bank'&&r.j.settings.bankAccountNumber==='1234567890',r.j.settings);
 r=await req('POST','/api/payments',{amount:50},UH);const ref=r.j.ref;ok('payment create',!!ref,r.j);
 r=await req('GET','/api/payment?ref='+ref);
 const ms=r.j.methods||[];const get=k=>ms.find(x=>x.key===k);
 ok('2 merchant name checkout',r.j.merchant==='Fix Shop',r.j.merchant);
 ok('3 bank selectable configured',get('bank')&&get('bank').configured&&get('bank').bankName==='Test Bank'&&get('bank').branch==='Dhaka'&&get('bank').accountNumber==='1234567890',get('bank'));
 ok('3 cellfin selectable configured',get('cellfin')&&get('cellfin').configured&&get('cellfin').number==='01811111111',get('cellfin'));
 ok('3 banglaqr method listed',!!get('banglaqr')&&get('banglaqr').mtype==='Bangla QR',get('banglaqr'));
 ok('3 six MFS kept',['bkash','nagad','rocket','upay','tap','okwallet'].every(k=>get(k)),ms.map(x=>x.key));
 let m=await req('POST','/api/payment/method',{ref,method:'bank'});ok('3 bank method accept',m.j.ok,m.j);
 r=await req('POST','/api/payments',{amount:60},UH);const ref2=r.j.ref;
 m=await req('POST','/api/payment/method',{ref:ref2,method:'cellfin'});ok('3 cellfin method accept',m.j.ok,m.j);
 // admin global QR then banglaqr configured
 const AH={'x-admin-pass':process.env.ADMIN_PASSWORD||'test-admin'};
 r=await req('POST','/api/admin/login',{password:process.env.ADMIN_PASSWORD||'test-admin'});
 const ATH={Authorization:'Bearer '+r.j.token};
 const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=';
 r=await req('POST','/api/admin/settings',{banglaQr:png,supportEmail:'support@fixshop.bd'},ATH);
 ok('admin QR+email save',r.j.ok,r.j);
 r=await req('GET','/api/config');
 ok('1 admin support email in config',r.j.supportEmail==='support@fixshop.bd',r.j);
 ok('1 whatsapp/telegram config',!!r.j.supportWhatsapp&&!!r.j.supportTelegram,r.j);
 r=await req('POST','/api/payments',{amount:70},UH);const ref3=r.j.ref;
 r=await req('GET','/api/payment?ref='+ref3);const bq=(r.j.methods||[]).find(x=>x.key==='banglaqr');
 ok('3 banglaqr configured with global QR',bq&&bq.configured&&!!bq.qr&&!bq.number,bq);
 m=await req('POST','/api/payment/method',{ref:ref3,method:'banglaqr'});ok('3 banglaqr method accept',m.j.ok,m.j);
 // static checks footer/title
 const pub=path.join(__dirname,'..','public');
 const cfg=fs.readFileSync(path.join(pub,'site-config.js'),'utf8');
 const site=fs.readFileSync(path.join(pub,'site.js'),'utf8');
 const app=fs.readFileSync(path.join(pub,'app.js'),'utf8');
 ok('1 no TODO email placeholder',!/TODO-support/.test(cfg)&&/todo\|your-domain/.test(site));
 ok('1 site reads admin support',/supportEmail/.test(site)&&/supportWhatsapp/.test(site));
 ok('4 titles per route',/setTitle\('অ্যাডমিন', 'Admin'\)/.test(app)&&/settings: \['সেটিংস', 'Settings'\]/.test(app)&&/setTitle\('চেকআউট', 'Checkout'\)/.test(app));
 console.log(`\n${pass}/${pass+fail} PASS`);process.exit(fail?1:0);
})();
