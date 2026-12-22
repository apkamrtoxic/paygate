'use strict';
// bd1b-inside equivalent features: verify modes/unique/fee/manual SMS/telegram/wallet/store key/quick link
const http = require('http');
let tgHits = 0;
const tg = http.createServer((req, res) => { tgHits++; let b=''; req.on('data',c=>b+=c); req.on('end',()=>{ res.setHeader('Content-Type','application/json'); res.end(JSON.stringify({ok:true,result:{}})); }); });
const B = 'http://localhost:' + (process.env.PORT || 3472); let pass=0, fail=0;
const ok=(n,c,x)=>{ if(c){pass++;console.log('PASS',n);}else{fail++;console.log('FAIL',n,x?JSON.stringify(x).slice(0,350):'');} };
async function req(m,p,b,h){ const r=await fetch(B+p,{method:m,headers:{'Content-Type':'application/json',...(h||{})},body:b?JSON.stringify(b):undefined}); let j={}; try{j=await r.json();}catch{} return {status:r.status,j}; }
(async()=>{
 await new Promise(r=>tg.listen(3999,r));
 const rnd=Date.now().toString(36);
 let r=await req('POST','/api/register',{name:'Inside Shop',email:'in'+rnd+'@test.bd',phone:'01711111111',pass:'password123',pass2:'password123',terms:true});
 const H={Authorization:'Bearer '+r.j.token}; ok('register',!!r.j.token,r.j);
 r=await req('POST','/api/settings',{verifyMode:'trx',verifyWindowMin:30,telegramBotToken:'123456:ABCDEFGHIJKLMNOPQRSTUVWXYZabcd',telegramChatId:'999001',telegramNotify:true,
  wallets:{bkash:{number:'01711111111',type:'Personal',feePercent:2,feeBearer:'customer',verifyMode:'unique',design:'d5'},
           nagad:{number:'01811111111',type:'Personal',feePercent:1,feeBearer:'merchant',verifyMode:'sender'},
           rocket:{number:'01911111111',type:'Personal',verifyMode:'trx'}}},H);
 ok('settings verify/telegram/wallets',r.j.ok,r.j);
 r=await req('GET','/api/me',null,H);
 ok('me settings masked telegram + window',r.j.settings.verifyWindowMin===30&&r.j.settings.hasTelegramBot&&!JSON.stringify(r.j).includes('ABCDEFGHIJKLMNOPQRSTUVWXYZ')&&r.j.balance===0,r.j.settings);
 ok('wallet fee/mode/design persisted',r.j.settings.wallets.bkash.feePercent===2&&r.j.settings.wallets.bkash.verifyMode==='unique'&&r.j.settings.wallets.bkash.design==='d5',r.j.settings.wallets.bkash);
 r=await req('POST','/api/telegram/test',{},H); ok('telegram test mock',r.j.ok&&tgHits>=1,r.j);

 // unique amount + customer fee
 r=await req('POST','/api/payments',{amount:100},H); const ref1=r.j.ref;
 ok('window 30min expiry',!!ref1,r.j);
 r=await req('GET','/api/payment?ref='+ref1);
 ok('expiry ~30min',r.j.expiresAt-Date.now()>29*60000&&r.j.verifyWindowMin===30,r.j.expiresAt-Date.now());
 const bk=(r.j.methods||[]).find(x=>x.key==='bkash');
 ok('method fee/mode/design exposed',bk&&bk.feePercent===2&&bk.verifyMode==='unique'&&bk.design==='d5',bk);
 r=await req('POST','/api/payment/method',{ref:ref1,method:'bkash'});
 ok('unique+fee payAmount 102.01',r.j.payAmount===102.01&&r.j.feeAmount===2&&r.j.uniqueSuffix===0.01,r.j);
 r=await req('GET','/api/payment?ref='+ref1);
 ok('checkout payAmount/design',r.j.payAmount===102.01&&r.j.design==='d5'&&r.j.baseAmount===100,r.j);
 r=await req('POST','/api/payment/submit',{ref:ref1});
 ok('unique submit no sender/trx',r.j.status==='verifying',r.j);
 r=await req('POST','/api/sms/manual',{text:'You have received Tk 102.01 from 01712345678. TrxID ABC123XYZ9. Balance Tk 500.',gateway:'bkash'},H);
 ok('manual SMS parse+match unique',r.j.ok&&r.j.parsed.amount===102.01&&r.j.matchedRef===ref1&&r.j.status==='paid',r.j);
 r=await req('GET','/api/sms/stored?q=ABC123XYZ9',null,H);
 ok('stored SMS search',r.j.items&&r.j.items.length===1&&r.j.items[0].gateway==='bkash'&&r.j.items[0].source==='manual',r.j);

 // sender mode + merchant fee (payAmount = base)
 r=await req('POST','/api/payments',{amount:50},H); const ref2=r.j.ref;
 r=await req('POST','/api/payment/method',{ref:ref2,method:'nagad'});
 ok('merchant fee payAmount=base',r.j.payAmount===50&&r.j.feeAmount===0.5&&r.j.verifyMode==='sender',r.j);
 r=await req('POST','/api/payment/submit',{ref:ref2});
 ok('sender mode requires sender',r.status===422,r);
 r=await req('POST','/api/payment/submit',{ref:ref2,sender:'01899999999'});
 ok('sender submit verifying',r.j.status==='verifying',r.j);
 r=await req('POST','/api/sms/manual',{text:'Cash In Tk 50.00 from 01899999999 TrxID SND1234567',gateway:'nagad'},H);
 ok('sender auto match',r.j.matchedRef===ref2&&r.j.status==='paid',r.j);

 // trx mode
 r=await req('POST','/api/payments',{amount:70},H); const ref3=r.j.ref;
 await req('POST','/api/payment/method',{ref:ref3,method:'rocket'});
 r=await req('POST','/api/payment/submit',{ref:ref3,sender:'01712345678'});
 ok('trx mode requires trx',r.status===422,r);
 r=await req('POST','/api/payment/submit',{ref:ref3,sender:'01712345678',trx:'TRX9876543'});
 ok('trx submit verifying',r.j.status==='verifying',r.j);
 r=await req('POST','/api/sms/manual',{text:'You have received Tk 70 from 01712345678. TrxID TRX9876543',gateway:'rocket'},H);
 ok('trx auto match',r.j.matchedRef===ref3&&r.j.status==='paid',r.j);
 ok('telegram notified paid/pending',tgHits>=3,tgHits);

 // wallet topup + admin approve (no double) + buy plan + adjust + ledger
 r=await req('POST','/api/wallet/topup',{amount:600},H);
 ok('topup request + checkout',r.j.ok&&!!r.j.id&&!!r.j.checkoutUrl,r.j); const topId=r.j.id;
 r=await req('POST','/api/admin/login',{password:process.env.ADMIN_PASSWORD||'test-admin'});
 const AH={Authorization:'Bearer '+r.j.token}; ok('admin login',!!r.j.token,r.j);
 r=await req('GET','/api/admin/topups',null,AH);
 ok('admin topups list',r.j.topups&&r.j.topups.some(x=>String(x.id)===String(topId)),r.j.topups);
 r=await req('POST','/api/admin/topups/act',{id:topId,act:'approve'},AH);
 ok('admin approve credits 600',r.j.ok&&r.j.balance===600,r.j);
 r=await req('POST','/api/admin/topups/act',{id:topId,act:'approve'},AH);
 ok('approve again no double credit',r.j.balance===600,r.j);
 r=await req('POST','/api/plan/buy-balance',{plan:'starter'},H);
 ok('buy starter from balance',r.j.ok&&r.j.price===499&&r.j.balance===101,r.j);
 r=await req('POST','/api/admin/wallet-adjust',{email:'in'+rnd+'@test.bd',amount:50,note:'bonus'},AH);
 ok('admin adjust +50',r.j.ok&&r.j.balance===151,r.j);
 r=await req('GET','/api/wallet',null,H);
 ok('wallet ledger',r.j.balance===151&&r.j.ledger.length>=3&&r.j.topups.length>=1,r.j);

 // store fields + per-store API key
 r=await req('POST','/api/stores',{name:'Branch One',businessName:'Inside Branch',domain:'shop.example.com',whatsapp:'8801711111111',supportEmail:'help@example.com'},H);
 const storeId=r.j.store&&r.j.store.id; ok('store create brand fields',!!storeId&&r.j.store.domain==='shop.example.com'&&r.j.store.whatsapp==='8801711111111',r.j);
 const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=';
 r=await req('POST','/api/stores/save',{id:storeId,logo:png,wallets:{bkash:{number:'01722222222',type:'Personal'}}},H);
 ok('store logo save',r.j.store&&!!r.j.store.logo,r.j);
 r=await req('POST','/api/stores/apikey',{id:storeId},H);
 const sk=r.j.apiKey; ok('store api key issued',!!sk&&sk.startsWith('sk_'),r.j);
 r=await req('POST','/api/create',{amount:10},{'X-API-Key':sk});
 const sref=r.j.ref; ok('store key create payment',!!sref,r.j);
 r=await req('GET','/api/verify?ref='+sref,null,{'X-API-Key':sk});
 ok('store key verify scoped',r.j.ref===sref&&String(r.j.storeId)===String(storeId),r.j);
 r=await req('POST','/api/create',{amount:10,store_id:'999999'},{'X-API-Key':sk});
 ok('store key mismatch 403',r.status===403,r);
 r=await req('POST','/api/stores/apikey',{id:storeId},H); const sk2=r.j.apiKey;
 r=await req('POST','/api/create',{amount:10},{'X-API-Key':sk});
 ok('old store key dead after reset',r.status===401,r);
 r=await req('POST','/api/stores/apikey',{id:storeId,action:'revoke'},H);
 r=await req('POST','/api/create',{amount:10},{'X-API-Key':sk2});
 ok('revoked store key dead',r.status===401,r);

 // quick link + list
 r=await req('POST','/api/links/quick',{amount:25,note:'Quick'},H);
 ok('quick link create',r.j.ok&&!!r.j.link,r.j);
 r=await req('GET','/api/links',null,H);
 ok('links list',r.j.links&&r.j.links.length>=1,r.j.links);

 // admin method fee/mode/design
 r=await req('POST','/api/admin/method-save',{key:'upay',feePercent:1.5,feeBearer:'merchant',verifyMode:'sender',design:'d7'},AH);
 ok('admin method save fee/mode/design',r.j.ok,r.j);
 r=await req('GET','/api/admin/methods',null,AH);
 const up=(r.j.methods||[]).find(x=>x.key==='upay');
 ok('admin method fields exposed',up&&up.feePercent===1.5&&up.verifyMode==='sender'&&up.design==='d7',up);
 await req('POST','/api/admin/method-save',{key:'upay',feePercent:0,feeBearer:'customer',verifyMode:'trx',design:''},AH);


 // crypto rate/addresses/QR/api hashed/verify queue
 const trc='T'+'A'.repeat(33), bep='0x'+'a'.repeat(40);
 r=await req('POST','/api/settings',{cryptoRate:125,wallets:{binance:{uid:'12345678',trc20:trc,bep20:bep,rate:120},bybit:{uid:'87654321'}},
   cryptoApi:{binance:{apiKey:'readonlykey1234',apiSecret:'readonlysecret99'}}},H);
 ok('crypto settings save',r.j.ok,r.j);
 r=await req('POST','/api/settings',{wallets:{binance:{uid:'12345678',trc20:'bad-address'}}},H);
 ok('bad TRC20 rejected',r.status===422,r);
 r=await req('POST','/api/settings',{wallets:{binance:{uid:'12345678',bep20:'0x123'}}},H);
 ok('bad BEP20 rejected',r.status===422,r);
 r=await req('GET','/api/me',null,H);
 ok('crypto api hashed never exposed',r.j.settings.cryptoApi.binance.hasApiKey&&!JSON.stringify(r.j).includes('readonlykey1234')&&!JSON.stringify(r.j).includes('readonlysecret99'),r.j.settings.cryptoApi);
 r=await req('POST','/api/payments',{amount:1200},H); const cref=r.j.ref;
 r=await req('GET','/api/payment?ref='+cref);
 const bm=(r.j.methods||[]).find(x=>x.key==='binance');
 ok('crypto addresses+rate+auto QR',bm&&bm.cryptoRate===120&&bm.addresses.length===3&&bm.addresses.every(a=>a.qr&&a.address),bm);
 r=await req('POST','/api/payment/method',{ref:cref,method:'binance'});
 ok('usdt amount 1200/120=10',r.j.usdtAmount===10&&r.j.cryptoRate===120,r.j);
 r=await req('POST','/api/crypto/verify',{payment_id:cref,tx_hash:'Order123456789',network:'UID'});
 ok('crypto verify manual queue honest',r.j.ok&&r.j.status==='verifying'&&r.j.verified===false&&r.j.manual===true,r.j);
 r=await req('GET','/api/config');
 ok('config cryptoRate default/admin',r.j.cryptoRate===120,r.j.cryptoRate);
 r=await req('POST','/api/admin/settings',{cryptoRate:121},AH);
 ok('admin crypto rate save',r.j.ok&&Number(r.j.global.cryptoRate)===121,r.j.global&&r.j.global.cryptoRate);
 await req('POST','/api/admin/settings',{cryptoRate:120},AH);

 console.log(`\n${pass}/${pass+fail} PASS`); tg.close(); process.exit(fail?1:0);
})().catch(e=>{console.error(e);process.exit(1);});
