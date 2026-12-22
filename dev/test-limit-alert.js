'use strict';
// Limit reminder: warn merchant (popup/notif/Telegram), never hide/block method.
const B='http://localhost:'+(process.env.PORT||3461); let pass=0,fail=0;
const ok=(n,c,x)=>{c?(pass++,console.log('PASS',n)):(fail++,console.log('FAIL',n,JSON.stringify(x||'').slice(0,300)));};
async function req(m,p,b,h){const r=await fetch(B+p,{method:m,headers:{'Content-Type':'application/json',...(h||{})},body:b?JSON.stringify(b):undefined});let j={};try{j=await r.json();}catch{}return{status:r.status,j};}
(async()=>{
  const em='lim'+Date.now()+'@test.bd';
  let r=await req('POST','/api/register',{name:'Limit Shop',email:em,phone:'01700000000',pass:'password123',pass2:'password123',terms:true});
  const H={Authorization:'Bearer '+r.j.token}; ok('register',!!r.j.token,r.j);
  r=await req('POST','/api/settings',{wallets:{bkash:{number:'01711111111',type:'Personal',limitDay:100,limitMonth:1000}}},H);
  ok('wallet+limit save',r.j.ok,r.j);
  r=await req('POST','/api/payments',{amount:90},H); const ref1=r.j.ref;
  r=await req('POST','/api/payment/method',{ref:ref1,method:'bkash'}); ok('select bkash 90',r.j.ok,r.j);
  r=await req('GET','/api/me',null,H);
  ok('me limitAlerts near 90%',(r.j.limitAlerts||[]).some(a=>a.key==='bkash'&&a.level==='near'&&a.pct>=80),r.j.limitAlerts);
  await new Promise(s=>setTimeout(s,300));
  r=await req('GET','/api/notifications',null,H);
  ok('notification center limit reminder',(r.j.notifications||[]).some(n=>n.type==='limit'),r.j.notifications);
  // exceed limit: method must still be selectable (not hidden/blocked), with full warning
  r=await req('POST','/api/payments',{amount:50},H); const ref2=r.j.ref;
  r=await req('GET','/api/payment?ref='+ref2);
  const bk=(r.j.methods||[]).find(m=>m.key==='bkash');
  ok('checkout still shows bkash + full warning',!!bk&&bk.configured&&bk.limitWarning==='full'&&!!bk.number,bk);
  r=await req('POST','/api/payment/method',{ref:ref2,method:'bkash'});
  ok('select at full limit NOT blocked',r.j.ok===true&&r.status===200,r);
  r=await req('GET','/api/me',null,H);
  ok('me limitAlerts full',(r.j.limitAlerts||[]).some(a=>a.key==='bkash'&&a.level==='full'),r.j.limitAlerts);
  console.log(`\n${pass}/${pass+fail} PASS`); process.exit(fail?1:0);
})();
