'use strict';
// Kryo Pay mobile app v3: /api/mobile sync + manage (device key & user token), SMS pause, app source.
const fs=require('fs'),path=require('path');
let pass=0,fail=0;const ok=(n,c,x)=>{if(c){pass++;console.log('PASS',n);}else{fail++;console.log('FAIL',n,x?JSON.stringify(x).slice(0,250):'');}};
const src=path.join(__dirname,'../../sms-app');
const main=fs.readFileSync(path.join(src,'app/src/main/java/com/kryo/paysms/MainActivity.java'),'utf8');
const api=fs.readFileSync(path.join(src,'app/src/main/java/com/kryo/paysms/ApiClient.java'),'utf8');
const gradle=fs.readFileSync(path.join(src,'app/build.gradle'),'utf8');
const manifest=fs.readFileSync(path.join(src,'app/src/main/AndroidManifest.xml'),'utf8');
ok('app v3.0 code3',gradle.includes("versionName '3.0'")&&gradle.includes('versionCode 3'));
ok('logo icon+label',manifest.includes('@drawable/logo_mark')&&manifest.includes('android:label="Kryo Pay"'));
ok('logo file',fs.existsSync(path.join(src,'app/src/main/res/drawable-nodpi/logo_mark.png')));
ok('BN/EN toggle',main.includes('lang()')&&main.includes('বাংলা')&&main.includes('English'));
ok('tabs home/payments/links/sms/more',['renderHome','renderPayments','renderLinks','renderSms','renderMore'].every(f=>main.includes(f)));
ok('login+pairing+device key',main.includes('ApiClient.login')&&main.includes('ApiClient.pair')&&main.includes('dk_'));
ok('approve/reject+copy/share',main.includes('paymentAct')&&main.includes('ClipboardManager')&&main.includes('ACTION_SEND'));
ok('pause/resume',main.includes('smsPause')&&main.includes('paused'));
ok('api client mobile endpoints',['/api/mobile/sync','/api/mobile/payment-act','/api/mobile/link','/api/mobile/sms-pause'].every(x=>api.includes(x)));
const B='http://localhost:'+(process.env.PORT||3456);
async function req(p,method,body,headers){const r=await fetch(B+p,{method:method||'GET',headers:{'Content-Type':'application/json',...(headers||{})},body:body?JSON.stringify(body):undefined});let j={};try{j=await r.json();}catch(e){}return{status:r.status,j};}
(async()=>{
 let r=await req('/api/register','POST',{name:'Mobile Test',email:'mob'+Date.now()+'@test.com',phone:'01700000000',pass:'password123',pass2:'password123',terms:true});
 const H={Authorization:'Bearer '+r.j.token};ok('register',!!r.j.token,r.j);
 r=await req('/api/devices','POST',{name:'Mob Phone'},H);const dk=r.j.apiKey,devId=r.j.id;ok('device',!!dk,r.j);
 const DH={'X-Device-Key':dk};
 // create payment via mobile link (device auth)
 r=await req('/api/mobile/link','POST',{amount:500,note:'Mobile test'},DH);
 ok('mobile link device auth',r.j.ok&&!!r.j.link,r.j);const ref=r.j.ref;
 // invoice via web
 r=await req('/api/invoices','POST',{customer:'Karim',amount:900},H);ok('invoice',!!r.j.invoice,r.j);
 // sync via device key
 r=await req('/api/mobile/sync','GET',null,DH);
 ok('sync device',r.j.ok&&r.j.via==='device'&&r.j.stats&&r.j.payments.length>=1&&r.j.invoices.length>=1&&Array.isArray(r.j.links)&&Array.isArray(r.j.notifications)&&Array.isArray(r.j.smsLog)&&r.j.devices.length>=1,r.j.stats);
 ok('sync no secrets',!JSON.stringify(r.j).includes('apiKeyHash')&&!JSON.stringify(r.j).includes(dk));
 // sync via user token
 r=await req('/api/mobile/sync','GET',null,H);ok('sync user token',r.j.ok&&r.j.via==='user',r.j);
 // no auth
 r=await req('/api/mobile/sync','GET',null,{});ok('sync no auth 401',r.status===401,r);
 r=await req('/api/mobile/sync','GET',null,{'X-Device-Key':'dk_wrongwrongwrong'});ok('sync bad key 401',r.status===401,r);
 // wallet set + method select + submit trx -> verifying
 await req('/api/settings','POST',{wallets:{bkash:{number:'01712345678',type:'Personal'}}},H);
 r=await req('/api/payment/method','POST',{ref,method:'bkash'});ok('method select',r.j.ok,r.j);
 r=await req('/api/payment/submit','POST',{ref,sender:'01712345678',trx:'MOBTRX1234'});
 ok('submit verifying',r.j.status==='verifying',r.j);
 r=await req('/api/mobile/sync','GET',null,DH);
 const pay=r.j.payments.find(p=>p.ref===ref);ok('payment in sync',!!pay,pay);
 // approve via mobile
 r=await req('/api/mobile/payment-act','POST',{ref,act:'paid'},DH);
 ok('mobile approve',r.j.ok&&r.j.payment.status==='paid',r.j);
 r=await req('/api/mobile/payment-act','POST',{ref,act:'failed'},DH);
 ok('approve again 409',r.status===409,r);
 // reject flow
 r=await req('/api/mobile/link','POST',{amount:200},H);const ref2=r.j.ref;ok('mobile link user auth',r.j.ok,r.j);
 r=await req('/api/mobile/payment-act','POST',{ref:ref2,act:'failed'},H);
 ok('mobile reject',r.j.ok&&r.j.payment.status==='failed',r.j);
 // other user cannot act
 r=await req('/api/register','POST',{name:'Other',email:'mob2'+Date.now()+'@test.com',phone:'01700000001',pass:'password123',pass2:'password123',terms:true});
 const H2={Authorization:'Bearer '+r.j.token};
 r=await req('/api/mobile/link','POST',{amount:300},DH);const ref3=r.j.ref;
 r=await req('/api/mobile/payment-act','POST',{ref:ref3,act:'paid'},H2);
 ok('other user blocked 404',r.status===404,r);
 // SMS pause: webhook ignored while paused
 r=await req('/api/mobile/sms-pause','POST',{paused:true},DH);
 ok('pause on',r.j.ok&&r.j.smsPaused===true,r.j);
 r=await req('/api/sms/webhook','POST',{from:'bKash',message:'You have received Tk 300.00 from 01712345678. TrxID MOBPAUSE1'},DH);
 ok('webhook ignored paused',r.j.ignored===true&&r.j.paused===true,r.j);
 r=await req('/api/mobile/sms-pause','POST',{paused:false},DH);
 ok('pause off',r.j.ok&&r.j.smsPaused===false,r.j);
 r=await req('/api/sms/webhook','POST',{from:'bKash',message:'You have received Tk 300.00 from 01712345678. TrxID MOBPAUSE1'},DH);
 ok('webhook stored after resume',r.j.stored===true||r.j.duplicate===true,r.j);
 r=await req('/api/mobile/sync','GET',null,DH);
 ok('sms log synced',r.j.smsLog.length>=1&&r.j.stats.todayPaid>=500,r.j.stats);
 console.log(`\n${pass}/${pass+fail} PASS`);process.exit(fail?1:0);
})().catch(e=>{console.error(e);process.exit(1);});
