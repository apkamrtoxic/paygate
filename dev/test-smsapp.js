'use strict';
// Device key modal (no alert/prompt for secrets) + SMS app v2 source + pairing exchange.
const fs=require('fs'),path=require('path');
let pass=0,fail=0;const ok=(n,c,x)=>{if(c){pass++;console.log('PASS',n);}else{fail++;console.log('FAIL',n,x?String(x).slice(0,200):'');}};
for(const[label,dir]of[['vercel','../public'],['ui','../../ui-infinityfree']]){
 const read=f=>fs.readFileSync(path.join(__dirname,dir,f),'utf8');
 const app=read('app.js'),css=read('style.css');
 ok(label+' secret modal exists',app.includes('function showSecretModal')&&app.includes('secret-modal')&&css.includes('.secret-card'));
 ok(label+' device key modal+copy',/showSecretModal\(t\('ডিভাইস key'/.test(app)&&app.includes('secret-copy'));
 ok(label+' no alert/prompt for keys',!/alert\(/.test(app)&&!/prompt\([^)]*API key/.test(app));
 ok(label+' modal close esc/backdrop',app.includes("e.key === 'Escape'")&&app.includes('e.target === ov'));
 ok(label+' app v3.0 label',app.includes('Android · v3.0'));
 ok(label+' sms source zip present',fs.existsSync(path.join(__dirname,dir,'downloads/kryo-pay-sms-app-v3-source.zip')));
}
const src=path.join(__dirname,'../../sms-app');
for(const f of['README-Bangla.txt','app/build.gradle','app/src/main/AndroidManifest.xml','app/src/main/java/com/kryo/paysms/MainActivity.java','app/src/main/java/com/kryo/paysms/SmsReceiver.java','app/src/main/java/com/kryo/paysms/SenderFilter.java','app/src/main/java/com/kryo/paysms/ApiClient.java'])
 ok('source '+f,fs.existsSync(path.join(src,f)));
const main=fs.readFileSync(path.join(src,'app/src/main/java/com/kryo/paysms/MainActivity.java'),'utf8');
const gradle=fs.readFileSync(path.join(src,'app/build.gradle'),'utf8');
ok('version 3.0 code3',gradle.includes("versionName '3.0'")&&gradle.includes('versionCode 3'));
ok('pairing+battery+filter UI',main.includes('Pairing code')||main.includes('pairing code')&&main.includes('ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS')&&main.includes('Sender filter'));
const B='http://localhost:'+(process.env.PORT||3456);
async function req(p,body,headers){const r=await fetch(B+p,{method:'POST',headers:{'Content-Type':'application/json',...(headers||{})},body:JSON.stringify(body||{})});let j={};try{j=await r.json();}catch(e){}return{status:r.status,j};}
(async()=>{
 let r=await req('/api/register',{name:'SMS Test',email:'sms'+Date.now()+'@test.com',phone:'01700000000',pass:'password123',pass2:'password123',terms:true});
 const H={Authorization:'Bearer '+r.j.token};ok('register',!!r.j.token,r.j);
 r=await req('/api/devices',{name:'Pair Phone'},H);const oldKey=r.j.apiKey,id=r.j.id;ok('device created',!!oldKey,r.j);
 r=await req('/api/devices/pair-code',{id},H);const code=r.j.pairingCode;ok('pair code',!!code,r.j);
 r=await req('/api/devices/pair',{pairingCode:code});const newKey=r.j.apiKey;
 ok('pair exchange new key',r.j.connected&&!!newKey&&newKey!==oldKey,r.j);
 r=await req('/api/device_connect',{}, {'X-Device-Key':oldKey});ok('old key rotated out',r.status===401,r);
 r=await req('/api/device_connect',{}, {'X-Device-Key':newKey});ok('new key connects',r.j.connected===true,r.j);
 r=await req('/api/devices/pair',{pairingCode:code});ok('pair code one-time',r.status===401,r);
 r=await req('/api/devices/pair',{pairingCode:'000000'});ok('bad pair code 401',r.status===401,r);
 console.log(`\n${pass}/${pass+fail} PASS`);process.exit(fail?1:0);
})().catch(e=>{console.error(e);process.exit(1);});
